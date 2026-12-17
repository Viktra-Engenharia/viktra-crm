"""Rules of parcelas, payments, cobranças, costs and cash flow (system design §4.3, §4.7 and §4.8)."""
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.core.models import TeamMember
from apps.money import services as money
from apps.money.models import AdvanceApproval, Installment, Payment, Purchase, QuoteCost
from apps.money.services import InstallmentInput, MoneyError
from apps.projects import services as projects
from apps.projects.models import NoticeKind
from apps.sales import services as sales
from apps.sales.models import Status
from tests.projects.factories import make_project, make_won_quote

pytestmark = pytest.mark.django_db

PRICE = 2_850_000


def day(offset=0):
    return timezone.localdate() + timedelta(days=offset)


@pytest.fixture
def ana(make_member):
    return make_member("ana", "diretoria")


@pytest.fixture
def bia(make_member):
    return make_member("bia", "cobranca")


@pytest.fixture
def edu(make_member):
    return make_member("edu")


@pytest.fixture
def quote(ana):
    return make_won_quote(ana)


@pytest.fixture
def open_quote(ana):
    return make_won_quote(ana, status=Status.OPEN, closed_on=None, contract_signed_on=None, contract_signed_by=None)


@pytest.fixture
def notices(monkeypatch):
    """The notices belong to the projects app: here we only see what money asks of it."""
    sent = []
    monkeypatch.setattr(projects, "raise_notice",
                        lambda actor, project, kind, text, *, subject="": sent.append((project, kind, text, subject)))
    monkeypatch.setattr(projects, "withdraw_notices",
                        lambda actor, project, kind, *, subject="": sent.append((project, kind, "retirado", subject)))
    return sent


def reload(obj):
    return type(obj)._base_manager.get(pk=obj.pk)


def save_plan(actor, quote, *parts):
    """parts: (value, due date) or (value, due date, the parcela being kept)."""
    return money.save_payment_plan(actor, reload(quote), reload(quote).version,
                                   [InstallmentInput("pix", value, due, *kept) for value, due, *kept in parts])


def pay(actor, installment, value, paid_on=None):
    return money.register_payment(actor, installment, reload(installment).version, value=value,
                                  paid_on=paid_on or day(), method="pix")


def refused(match):
    return pytest.raises(MoneyError, match=match)


def test_split_value_never_loses_a_centavo():
    assert money.split_value(10_000, 3) == [3_334, 3_333, 3_333]
    assert sum(money.split_value(PRICE + 7, 11)) == PRICE + 7
    with refused("de 1 a 60"):
        money.split_value(100, 0)
    with refused("menor que um centavo"):
        money.split_value(2, 3)


def test_plan_adds_up_to_the_quote_value_and_is_numbered_by_due_date(edu, open_quote):
    with refused(r"As parcelas somam R\$ 100,00 e o orçamento é R\$ 28.500,00"):
        save_plan(edu, open_quote, (10_000, day()))
    seen = open_quote.version
    saved = save_plan(edu, open_quote, (PRICE - 500_000, day(30)), (500_000, day()))
    assert [(p.code, p.value) for p in saved] == [("ORC-001/P1", 500_000), ("ORC-001/P2", PRICE - 500_000)]
    assert money.plan_total(open_quote) == PRICE
    assert reload(open_quote).version == seen + 1
    with pytest.raises(StaleObject):
        money.save_payment_plan(edu, open_quote, seen, [])


def test_after_winning_with_parcelas_only_who_collects_changes_the_forma(edu, bia, quote):
    first, = save_plan(edu, quote, (PRICE, day()))  # a won quote without parcelas: anyone informs them
    with refused("só Cobrança e Diretoria"):
        save_plan(edu, quote, (PRICE, day(5), first))
    assert not money.installments_of(edu, quote)
    assert list(money.installments_of(bia, quote)) == [first]
    with refused("precisa ter forma de pagamento"):
        save_plan(bia, quote)
    changed, = save_plan(bia, quote, (PRICE, day(5), first))
    assert (changed.pk, changed.code, changed.due_date) == (first.pk, first.code, day(5))


def test_parcela_with_payment_is_kept_and_a_removed_one_is_archived(bia, quote):
    first, second = save_plan(bia, quote, (1_000_000, day()), (PRICE - 1_000_000, day(30)))
    payment = pay(bia, first, 400_000)
    with refused("já tem pagamento registrado"):
        save_plan(bia, quote, (PRICE, day(30), second))
    with refused("já tem pagamento registrado"):
        save_plan(bia, quote, (300_000, day(), first), (PRICE - 300_000, day(30), second))
    money.reverse_payment(bia, payment, payment.version)
    with refused("pagamento estornado no histórico"):
        save_plan(bia, quote, (PRICE, day(30), second))
    save_plan(bia, quote, (PRICE, day(), first))
    assert reload(second).is_archived


def test_payment_is_partial_and_never_above_the_balance_nor_in_the_future(edu, bia, quote):
    first, = save_plan(bia, quote, (PRICE, day()))
    with refused("Só Cobrança e Diretoria"):
        pay(edu, first, 1)
    with refused("não pode ser futura"):
        pay(bia, first, 1, paid_on=day(1))
    seen = reload(first).version
    pay(bia, first, 1_000_000)
    with pytest.raises(StaleObject):  # a double click, or two people looking at the same balance
        money.register_payment(bia, first, seen, value=1_000_000, paid_on=day(), method="pix")
    with refused(r"passa do saldo da parcela \(R\$ 18.500,00\)"):
        pay(bia, first, 1_850_001)
    assert money.outstanding_balance(quote) == 1_850_000


def test_payment_only_on_won_quotes_with_a_plan_that_adds_up(bia, ana, open_quote, quote):
    first, = save_plan(bia, open_quote, (PRICE, day()))
    with refused("Só orçamento ganho recebe pagamento"):
        pay(bia, first, 100)
    other, = save_plan(bia, quote, (PRICE, day()))
    type(quote).objects.filter(pk=quote.pk).update(value=PRICE + 1)
    with refused("não batem com o valor"):
        pay(bia, other, 100)


def test_reversed_payment_stays_and_its_value_is_open_again(bia, quote):
    first, = save_plan(bia, quote, (PRICE, day()))
    payment = pay(bia, first, PRICE)
    seen = payment.version
    reversed_one = money.reverse_payment(bia, payment, seen)
    assert (reversed_one.reversed_on, reversed_one.reversed_by) == (day(), bia)
    assert Payment.objects.count() == 1
    assert money.outstanding_balance(quote) == PRICE
    with pytest.raises(StaleObject):
        money.reverse_payment(bia, payment, seen)


def test_cancelled_sale_has_nothing_left_to_receive(bia, quote):
    save_plan(bia, quote, (PRICE, day()))
    type(quote).objects.filter(pk=quote.pk).update(status=Status.CANCELLED, status_note="Desistiu")
    assert money.outstanding_balance(quote) == 0


def test_billing_an_open_parcela_raises_the_notice(edu, bia, quote, notices):
    project = make_project(quote)
    first, second = save_plan(bia, quote, (1_000_000, day()), (PRICE - 1_000_000, day(30)))

    def bill(actor, installment, **fields):
        return money.record_billing(actor, installment, reload(installment).version,
                                    **{"billed_on": day(), **fields})

    with refused("Só Cobrança e Diretoria"):
        bill(edu, first)
    with refused("não pode ser futura"):
        bill(bia, first, billed_on=day(1))
    with refused("https://"):
        bill(bia, first, link="http://example.com/b")
    billed = bill(bia, first, link=" https://example.com/b ")
    assert (billed.billed_by, billed.billing_link) == (bia, "https://example.com/b")
    assert notices == [(project, NoticeKind.BILLING, "Cobrança da parcela ORC-001/P1 registrada",
                        f"billing:{first.pk}")]
    pay(bia, second, PRICE - 1_000_000)
    with refused("já está paga"):
        bill(bia, second)


def test_pending_billings_are_overdue_or_due_in_7_days_unbilled_and_open(edu, bia, quote, notices):
    parts = save_plan(bia, quote, (100, day(-3)), (200, day(7)), (300, day(7)), (400, day(1)),
                      (PRICE - 1_000, day(8)))
    by_value = {p.value: p for p in parts}
    pay(bia, by_value[400], 400)
    money.record_billing(bia, by_value[300], by_value[300].version, billed_on=day())
    assert [p.value for p in money.pending_billings(bia)] == [100, 200]
    assert not money.pending_billings(edu)


@pytest.mark.parametrize("call", [
    lambda who, q: money.save_estimate(who, q, None, estimated=1),
    lambda who, q: money.plan_purchase(who, q, description="Cabos", planned_value=1, planned_on=day()),
    lambda who, q: money.cash_flow(who, q),
    lambda who, q: money.authorize_advance(who, q, reason="x", seen_shortfall=1, seen_shortfall_on=day()),
])
def test_only_diretoria_sees_costs_and_cash(bia, quote, call):
    with refused("Diretoria"):
        call(bia, quote)


def test_estimate_tells_empty_from_zero(ana, quote):
    cost = money.save_estimate(ana, quote, None, estimated=None)
    assert cost.estimated is None
    zero = money.save_estimate(ana, quote, cost.version, estimated=0)
    assert zero.estimated == 0
    with pytest.raises(StaleObject):
        money.save_estimate(ana, quote, cost.version, estimated=5)
    with pytest.raises(StaleObject):  # the form still showed "não informado"
        money.save_estimate(ana, quote, None, estimated=5)


@pytest.fixture
def planned(ana, quote):
    return money.plan_purchase(ana, quote, description="Módulos e inversor", planned_value=900_000,
                               planned_on=day(10))


def test_purchase_is_planned_edited_and_only_becomes_actual_once_won(ana, open_quote, quote, planned, notices):
    early = money.plan_purchase(ana, open_quote, description="Cabos", planned_value=1, planned_on=day())
    with refused("Só orçamento ganho"):
        money.record_purchase(ana, early, early.version, actual_value=1, actual_on=day())
    edited = money.update_purchase(ana, planned, planned.version, description="Módulos",
                                   planned_value=950_000, planned_on=day(3))
    with refused("não pode ser futura"):
        money.record_purchase(ana, edited, edited.version, actual_value=1, actual_on=day(1))
    project = make_project(quote)
    bought = money.record_purchase(ana, edited, edited.version, actual_value=940_000, actual_on=day())
    assert (bought.actual_value, bought.bought_by) == (940_000, ana)
    assert notices == [(project, NoticeKind.PURCHASE, "Material do projeto comprado", f"purchase:{bought.pk}")]
    with refused("desfaça o registro antes"):
        money.update_purchase(ana, bought, bought.version, description="x", planned_value=1, planned_on=day())
    with refused("desfaça o registro antes"):
        money.archive_purchase(ana, bought, bought.version, reason="x")


def test_undone_purchase_is_planned_again_and_archived_one_leaves_the_accounts(ana, planned, notices):
    bought = money.record_purchase(ana, planned, planned.version, actual_value=1, actual_on=day())
    with refused("motivo"):
        money.undo_purchase(ana, bought, bought.version, reason=" ")
    back = money.undo_purchase(ana, bought, bought.version, reason="Valor digitado errado")
    assert (back.actual_value, back.actual_on, back.bought_by) == (None, None, None)
    assert back.history.first().history_change_reason == "Valor digitado errado"
    money.archive_purchase(ana, back, back.version, reason="Cliente forneceu")
    assert not Purchase.objects.exists() and Purchase.all_objects.count() == 1


def test_compras_concluidas_need_nothing_planned_and_freeze_the_purchases(ana, quote, planned, notices):
    cost = money.save_estimate(ana, quote, None, estimated=900_000)
    with refused("1 compra"):
        money.set_purchases_done(ana, cost, cost.version, done=True)
    money.record_purchase(ana, planned, planned.version, actual_value=1, actual_on=day())
    done = money.set_purchases_done(ana, cost, cost.version, done=True)
    assert (done.purchases_done, done.purchases_done_by) == (True, ana)
    with refused("Reabra"):
        money.plan_purchase(ana, quote, description="Cabos", planned_value=1, planned_on=day())
    with refused("Reabra"):
        money.save_estimate(ana, quote, done.version, estimated=1)
    assert not money.set_purchases_done(ana, done, done.version, done=False).purchases_done


def test_cash_flow_runs_the_balance_and_warns_of_the_shortfall(ana, bia, quote, planned, notices):
    _, first, _ = save_plan(bia, quote, (500_000, day()), (350_000, day(-2)), (2_000_000, day(40)))
    pay(bia, first, 500_000)
    money.plan_purchase(ana, quote, description="Estrutura", planned_value=100_000, planned_on=day(-5))
    money.save_estimate(ana, quote, None, estimated=1_200_000)
    flow = money.cash_flow(ana, quote)
    assert [(line.on, line.value, line.balance) for line in flow.lines] == [
        (day(), 500_000, 500_000),
        (day(), -100_000, 400_000),  # a purchase still planned in the past counts today
        (day(10), -900_000, -500_000),
        (day(40), 2_000_000, 1_500_000),
    ]
    assert (flow.shortfall, flow.shortfall_on, flow.overdue) == (500_000, day(10), 350_000)
    assert flow.incomplete == ("faltam R$ 2.000,00 de compras sem data",)


def test_advance_is_authorized_against_the_shortfall_the_director_saw(ana, quote, planned):
    with refused("A falta mudou"):
        money.authorize_advance(ana, quote, reason="Entrada combinada", seen_shortfall=1, seen_shortfall_on=day())
    with refused("justificativa"):
        money.authorize_advance(ana, quote, reason=" ", seen_shortfall=900_000, seen_shortfall_on=day(10))
    advance = money.authorize_advance(ana, quote, reason="Entrada combinada", seen_shortfall=900_000, seen_shortfall_on=day(10))
    assert (advance.shortfall, advance.authorized_by) == (900_000, ana)
    with refused("já está autorizada"):
        money.authorize_advance(ana, quote, reason="De novo", seen_shortfall=900_000, seen_shortfall_on=day(10))
    assert AdvanceApproval.objects.count() == 1
    assert QuoteCost.objects.count() == 0 and Installment.objects.count() == 0  # it blocks and changes nothing


def test_compras_concluidas_reopen_on_a_quote_back_in_progress(ana, quote, planned, notices):
    cost = money.save_estimate(ana, quote, None, estimated=1)
    money.record_purchase(ana, planned, planned.version, actual_value=1, actual_on=day())
    done = money.set_purchases_done(ana, cost, cost.version, done=True)
    type(quote).objects.filter(pk=quote.pk).update(status=Status.OPEN, closed_on=None)
    assert not money.set_purchases_done(ana, done, done.version, done=False).purchases_done


def test_reopening_a_cancelled_sale_clears_the_cobranca_and_keeps_the_history(ana, edu, bia, quote, notices):
    first, = save_plan(bia, quote, (PRICE, day()))
    money.record_billing(bia, first, first.version, billed_on=day(), link="https://example.com/b")
    type(quote).objects.filter(pk=quote.pk).update(status=Status.CANCELLED, status_note="Desistiu")
    sales.reopen_quote(ana, quote, reload(quote).version, responsible=ana)
    cleared = reload(first)
    assert (cleared.billed_on, cleared.billed_by, cleared.billing_link) == (None, None, "")
    assert cleared.history.filter(billed_on=day()).exists()
    with refused("só Cobrança e Diretoria"):  # a cobrança was once recorded: the forma stays locked
        save_plan(edu, quote, (PRICE, day(5), first))
    type(quote).objects.filter(pk=quote.pk).update(status=Status.WON, closed_on=day(), contract_signed_on=day(),
                                                    contract_signed_by=ana)
    assert list(money.pending_billings(bia)) == [first]


def authorize(actor, quote):
    seen = money.cash_flow(actor, quote)
    return money.authorize_advance(actor, quote, reason="x", seen_shortfall=seen.shortfall,
                                   seen_shortfall_on=seen.shortfall_on)


def test_advance_of_a_cancelled_sale_does_not_count_for_the_new_one(ana, quote, planned):
    old = make_project(quote)
    authorize(ana, quote)
    old.archive("Venda cancelada")
    make_project(quote)
    authorize(ana, quote)
    assert AdvanceApproval.objects.count() == 2


def test_advance_is_refused_when_the_shortfall_moved_to_another_date(ana, quote, planned):
    with refused("A falta mudou"):
        money.authorize_advance(ana, quote, reason="x", seen_shortfall=900_000, seen_shortfall_on=day(20))


def test_undoing_one_purchase_withdraws_its_own_notice(ana, quote, planned):
    project = make_project(quote)
    other = money.plan_purchase(ana, quote, description="Cabos", planned_value=1, planned_on=day())
    money.record_purchase(ana, other, other.version, actual_value=1, actual_on=day())
    bought = money.record_purchase(ana, planned, planned.version, actual_value=1, actual_on=day())
    money.undo_purchase(ana, bought, bought.version, reason="engano")
    pending = projects.pending_notices(ana).filter(project=project, kind=NoticeKind.PURCHASE)
    assert [event.subject for event in pending] == [f"purchase:{other.pk}"]


def test_permissions_come_from_the_member_as_stored_now(ana, bia, quote):
    first, = save_plan(bia, quote, (PRICE, day()))
    TeamMember.objects.filter(pk=bia.pk).update(active=False)
    TeamMember.objects.filter(pk=ana.pk).update(is_diretoria=False)
    with refused("Só Cobrança e Diretoria"):
        pay(bia, first, 1)
    with refused("Diretoria"):
        money.cash_flow(ana, quote)
    assert not money.installments_of(bia, quote)
    assert not money.pending_billings(bia)
