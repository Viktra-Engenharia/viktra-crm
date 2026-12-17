"""Parcelas, payments, cobranças and costs: codes and the rules the database enforces (system design §4.7)."""
import pytest
from django.db import IntegrityError, transaction

from apps.money.models import AdvanceApproval, Installment, Payment, PaymentMethod, Purchase, QuoteCost
from tests.projects.factories import DAY, assert_refused, make_won_quote

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana", "diretoria")


@pytest.fixture
def quote(ana):
    return make_won_quote(ana)


@pytest.fixture
def make_installment(quote):
    def make(**fields):
        return Installment.objects.create(**{"quote": quote, "method": PaymentMethod.PIX, "value": 100_000,
                                             "due_date": DAY, **fields})
    return make


def refuses_creation(constraint, create):
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        create()


def test_installment_code_is_numbered_inside_the_quote_and_never_reused(ana, quote, make_installment):
    first, second = make_installment(), make_installment()
    assert [first.code, second.code] == ["ORC-001/P1", "ORC-001/P2"]
    second.archive("Forma de pagamento refeita")
    assert make_installment().code == "ORC-001/P3"
    assert make_installment(quote=make_won_quote(ana)).code == "ORC-002/P1"


@pytest.mark.parametrize("changes, constraint", [
    ({"code": "ORC-001/P2"}, "code"),
    ({"value": 0}, "money_installment_value_positive"),
    ({"method": "other"}, "money_installment_method_valid"),
    ({"billed_on": DAY}, "money_installment_billed_by_and_on"),
    ({"billing_link": "https://example.com/b"}, "money_installment_link_only_when_billed"),
    ({"billing_link": "http://example.com/b"}, "money_installment_billing_link_https"),
])
def test_installment_rules(make_installment, changes, constraint):
    first = make_installment()
    make_installment()
    assert_refused(constraint, first, **changes)


@pytest.mark.parametrize("changes, constraint", [
    ({"value": 0}, "money_payment_value_positive"),
    ({"method": "other"}, "money_payment_method_valid"),
    ({"reversed_on": DAY}, "money_payment_reversed_by_and_on"),
])
def test_payment_rules(ana, make_installment, changes, constraint):
    payment = Payment.objects.create(installment=make_installment(), value=50_000, paid_on=DAY,
                                     method=PaymentMethod.PIX, registered_by=ana)
    assert_refused(constraint, payment, **changes)


def test_one_cost_record_per_quote_and_empty_estimate_differs_from_zero(ana, quote):
    cost = QuoteCost.objects.create(quote=quote)
    assert cost.estimated is None
    assert_refused("money_cost_purchases_done_by_and_on", cost, purchases_done=True)
    refuses_creation("quote_id", lambda: QuoteCost.objects.create(quote=quote, estimated=0))


@pytest.fixture
def purchase(quote):
    return Purchase.objects.create(quote=quote, description="Módulos e inversor", planned_value=900_000,
                                   planned_on=DAY)


@pytest.mark.parametrize("changes, constraint", [
    ({"description": ""}, "money_purchase_has_description"),
    ({"planned_value": 0}, "money_purchase_planned_value_positive"),
    ({"actual_value": 1}, "money_purchase_actual_complete"),
])
def test_purchase_rules(purchase, changes, constraint):
    assert_refused(constraint, purchase, **changes)


def test_actual_purchase_has_value_and_is_not_archived(ana, purchase):
    actual = {"actual_on": DAY, "bought_by": ana}
    assert_refused("money_purchase_actual_value_positive", purchase, actual_value=0, **actual)
    assert_refused("money_purchase_archived_only_planned", purchase, actual_value=1,
                   archived_at="2026-03-10T12:00:00Z", **actual)


@pytest.mark.parametrize("changes, constraint", [
    ({"shortfall": 0}, "money_advance_shortfall_positive"),
    ({"reason": ""}, "money_advance_has_reason"),
])
def test_advance_rules(ana, quote, changes, constraint):
    advance = AdvanceApproval.objects.create(quote=quote, reason="Entrada combinada", shortfall=10_000,
                                             authorized_by=ana)
    assert_refused(constraint, advance, **changes)
