"""Rules of parcelas, payments, cobranças, costs and cash flow (system design §4.7 and §4.8).

The views only call these. Money is in centavos. expected_version is the version the person saw: anything newer
raises StaleObject. Cobrança and Diretoria handle payments and cobranças; only Diretoria sees costs and cash.
"""
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import wraps

from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.db import transaction
from django.db.models import F, Prefetch, Q, QuerySet, Sum
from django.utils import timezone

from apps.core.audit import StaleObject, save_checked, use_actor
from apps.core.models import TeamMember
from apps.core.permissions import can_collect, can_see_costs
from apps.core.templatetags.fmt import money as shown  # "R$" never breaks away from the number
from apps.money.models import AdvanceApproval, Installment, Payment, PaymentMethod, Purchase, QuoteCost
from apps.projects.models import NoticeKind, Project
from apps.sales.models import Quote, Status

BILLING_WINDOW_DAYS = 7  # §4.10
MAX_INSTALLMENTS = 60

PLAN_LOCKED = "Depois do orçamento ganho, só Cobrança e Diretoria mudam a forma de pagamento."
COSTS_RESTRICTED = "Só a Diretoria vê e registra custos."


class MoneyError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class InstallmentInput:
    method: str
    value: int
    due_date: date
    installment: Installment | None = None  # the parcela being kept; None creates one


@dataclass(frozen=True)
class Receipts:
    """What came in and is still to come of one won quote."""

    state: str  # "none" (no parcelas), "unpaid", "partial" or "paid"
    paid: int
    balance: int
    overdue: int  # part of the balance already past its due date
    late: int  # how many parcelas are overdue


@dataclass(frozen=True)
class CashLine:
    on: date
    description: str
    value: int  # positive is an entry, negative an exit
    balance: int


@dataclass(frozen=True)
class CashFlow:
    lines: tuple[CashLine, ...]
    shortfall: int  # 0 when there is no falta de caixa
    shortfall_on: date | None
    overdue: int  # late parcelas, left out of the balance
    incomplete: tuple[str, ...]  # why the forecast is incomplete


def _brl(value: int) -> str:
    reais, centavos = divmod(abs(value), 100)
    return f"{'-' if value < 0 else ''}R$ {f'{reais:,}'.replace(',', '.')},{centavos:02d}"


def _amount(value) -> bool:
    return type(value) is int and value > 0


def _day(value) -> bool:
    return isinstance(value, date) and not isinstance(value, datetime)


def _past_day(value, missing: str, future: str) -> None:
    if not _day(value):
        raise MoneyError(missing)
    if value > timezone.localdate():
        raise MoneyError(future)


def _require(condition, message: str) -> None:
    if not condition:
        raise MoneyError(message)


def _as_stored(rule):
    """The permissions are those of the member as stored now; someone deactivated counts as nobody."""
    @wraps(rule)
    def run(actor, *args, **kwargs):
        member = actor and TeamMember.objects.filter(pk=actor.pk, active=True).first()
        return rule(member, *args, **kwargs)
    return run


def _lock_quote(pk: int) -> Quote:
    """Every change to the money of a quote takes this lock first, so two people go one at a time."""
    return Quote.all_objects.select_for_update(no_key=True).get(pk=pk)


def _lock_fresh(manager, obj, expected_version: int):
    """The record as it is now, locked; refused when it is newer than what the person saw."""
    fresh = manager.select_for_update().get(pk=obj.pk)
    if fresh.version != expected_version:
        raise StaleObject()
    return fresh


def _paid(installment: Installment) -> int:
    return Payment.objects.filter(installment=installment, reversed_on=None).aggregate(
        total=Sum("value", default=0))["total"]


def _money_moved(quote: Quote) -> bool:
    """A payment or a cobrança was ever recorded, even if the sale was cancelled and reopened."""
    # Reopening clears the cobrança, so it is looked up in the history.
    return (Installment.history.filter(quote_id=quote.pk, billed_on__isnull=False).exists()
            or Payment.objects.filter(installment__quote_id=quote.pk).exists())


def _notify(actor, quote: Quote, kind: str, text: str, subject: str) -> None:
    from apps.projects import services as projects  # projects asks this module for balances

    project = Project.objects.filter(quote=quote).first()
    if project:
        projects.raise_notice(actor, project, kind, text, subject=subject)


@_as_stored
def installments_of(actor: TeamMember, quote: Quote) -> QuerySet[Installment]:
    """§4.7 and §4.8: the parcelas the actor may see."""
    installments = Installment.objects.filter(quote=quote)
    if can_collect(actor):
        return installments
    # Who only informs the forma sees it while they may still change it.
    informing = (actor is not None
                 and Quote.objects.filter(pk=quote.pk, status=Status.OPEN).exists() and not _money_moved(quote))
    return installments if informing else installments.none()


def split_value(total: int, times: int) -> list[int]:
    """§4.7: em x vezes in whole centavos, the remainder one centavo each from the first."""
    _require(1 <= times <= MAX_INSTALLMENTS, f"Informe em quantas vezes (de 1 a {MAX_INSTALLMENTS}).")
    _require(total >= times, "Cada parcela ficaria menor que um centavo: confira o valor.")
    base, rest = divmod(total, times)
    return [base + (index < rest) for index in range(times)]


def monthly_dates(first: date, times: int) -> list[date]:
    """§4.7: the same day each month, or its last day when the month is shorter."""
    _require(_day(first) and first.year <= 9000, "Confira o primeiro vencimento.")
    dates = []
    for later in range(times):
        years, month = divmod(first.month - 1 + later, 12)
        year, month = first.year + years, month + 1
        dates.append(date(year, month, min(first.day, monthrange(year, month)[1])))
    return dates


def split_plan(method: str, total: int, times: int, first: date) -> list[InstallmentInput]:
    """§4.7: `total` in `times` monthly parcelas of one forma, to be saved by save_payment_plan."""
    return [InstallmentInput(method, value, due)
            for value, due in zip(split_value(total, times), monthly_dates(first, times))]


@_as_stored
def why_not_change_plan(actor: TeamMember, quote: Quote) -> str | None:
    """§4.7 and §4.8: why the actor cannot change the forma de pagamento; None if they can."""
    if actor is None:
        return "Entre com a sua conta para continuar."
    current = Quote.all_objects.get(pk=quote.pk)
    if current.is_archived or current.status not in (Status.OPEN, Status.WON):
        return "Só dá para combinar o pagamento de um orçamento em andamento ou ganho."
    locked = ((current.status == Status.WON and Installment.objects.filter(quote=current).exists())
              or _money_moved(current))
    return PLAN_LOCKED if locked and not can_collect(actor) else None


@_as_stored
def summary_of(actor: TeamMember, quote: Quote) -> str:
    """The forma de pagamento in one line, by forma; empty when there is none the actor may see."""
    totals = {}
    for p in installments_of(actor, quote).order_by("due_date", "pk"):
        times, value = totals.get(p.method, (0, 0))
        totals[p.method] = times + 1, value + p.value
    return " + ".join(f"{PaymentMethod(method).label} {times}x {shown(value)}"
                      for method, (times, value) in totals.items())


@_as_stored
def statement_of(actor: TeamMember, quote: Quote) -> list[Installment]:
    """§4.7 and §4.8: the parcelas with `paid` and `state`, only for who may collect."""
    if not can_collect(actor):
        return []
    found = list(Installment.objects.filter(quote=quote).order_by("due_date", "pk").annotate(
        paid=Sum("payments__value", filter=Q(payments__reversed_on__isnull=True), default=0)))
    status, today = Quote.all_objects.values_list("status", flat=True).get(pk=quote.pk), timezone.localdate()
    for p in found:
        if p.paid >= p.value:
            p.state = "Paga"
        elif status == Status.WON and p.due_date < today:
            p.state = "Vencida"
        else:
            p.state = "Paga em parte" if p.paid else "A vencer"
    return found


@transaction.atomic
@_as_stored
def save_payment_plan(actor: TeamMember, quote: Quote, expected_version: int,
                      installments: list[InstallmentInput]) -> list[Installment]:
    """§4.7: parcelas adding up to the quote value; after winning with them, only Cobrança and Diretoria.

    expected_version is the quote's, and saving bumps it.
    """
    _require(actor, "Entre com a sua conta para continuar.")
    with use_actor(actor):
        quote = _lock_quote(quote.pk)
        if quote.version != expected_version:
            raise StaleObject()
        _require(not quote.is_archived and quote.status in (Status.OPEN, Status.WON),
                 "Só dá para combinar o pagamento de um orçamento em andamento ou ganho.")
        current = {p.pk: p for p in Installment.objects.select_for_update().filter(quote=quote)}
        refused = why_not_change_plan(actor, quote)
        _require(not refused, refused)
        _require(len(installments) <= MAX_INSTALLMENTS,
                 f"A forma de pagamento pode ter até {MAX_INSTALLMENTS} parcelas.")
        _require(installments or quote.status != Status.WON, "Um orçamento ganho precisa ter forma de pagamento.")
        _require(quote.value > 0 or not installments,
                 "Informe o valor do orçamento antes de combinar o pagamento.")
        kept = {}
        for number, item in enumerate(installments, start=1):
            _require(item.method in PaymentMethod.values, f"Escolha a forma da parcela {number}.")
            _require(_amount(item.value) and _day(item.due_date),
                     f"Confira o valor e o vencimento da parcela {number}.")
            if item.installment is not None:
                _require(item.installment.pk in current,
                         "As parcelas mudaram enquanto esta janela estava aberta. Feche e abra de novo.")
                _require(item.installment.pk not in kept, f"A parcela {number} aparece mais de uma vez.")
                kept[item.installment.pk] = item
        total = sum(item.value for item in installments)
        _require(not installments or total == quote.value,
                 f"As parcelas somam {_brl(total)} e o orçamento é {_brl(quote.value)}.")

        removed = [p for pk, p in current.items() if pk not in kept]
        for p in removed:
            if p.payments.exists():
                _require(not _paid(p), f"A parcela {p.code} já tem pagamento registrado.")
                raise MoneyError(f"A parcela {p.code} tem um pagamento estornado no histórico "
                                 "e não pode ser removida.")
        for pk, item in kept.items():
            _require(item.value >= _paid(current[pk]), f"A parcela {current[pk].code} já tem pagamento registrado.")

        for p in removed:
            p.archive("Forma de pagamento refeita")
        for pk, item in kept.items():
            p = current[pk]
            if (p.method, p.value, p.due_date) != (item.method, item.value, item.due_date):
                p.method, p.value, p.due_date = item.method, item.value, item.due_date
                p.save()
        # Codes are never reused, so only the new ones are numbered by due date.
        for item in sorted((i for i in installments if i.installment is None), key=lambda i: i.due_date):
            Installment.objects.create(quote=quote, method=item.method, value=item.value, due_date=item.due_date)
        save_checked(quote, expected_version)
    return list(Installment.objects.filter(quote=quote))


def plan_total(quote: Quote) -> int:
    """§4.3: sum of the live parcelas, compared with the closed value before winning."""
    return Installment.objects.filter(quote=quote).aggregate(total=Sum("value", default=0))["total"]


@transaction.atomic
@_as_stored
def register_payment(actor: TeamMember, installment: Installment, expected_version: int, *, value: int,
                     paid_on: date, method: str) -> Payment:
    """§4.7: only on won quotes, partial allowed, never above the balance nor in the future."""
    _require(can_collect(actor), "Só Cobrança e Diretoria registram recebimentos.")
    with use_actor(actor):
        quote = _lock_quote(installment.quote_id)
        fresh = _lock_fresh(Installment.all_objects, installment, expected_version)
        _require(not fresh.is_archived, "Parcela não encontrada.")
        _require(quote.status == Status.WON, "Só orçamento ganho recebe pagamento.")
        _require(not quote.is_archived, "Este orçamento está arquivado: o pagamento é só para consulta.")
        _require(plan_total(quote) == quote.value,
                 "As parcelas não batem com o valor do orçamento. "
                 "Ajuste a forma de pagamento antes de registrar.")
        _require(_amount(value), "Informe o valor recebido.")
        balance = fresh.value - _paid(fresh)
        _require(value <= balance, f"O valor passa do saldo da parcela ({_brl(balance)}).")
        _past_day(paid_on, "Informe a data do recebimento.", "A data do recebimento não pode ser futura.")
        _require(method in PaymentMethod.values, "Escolha a forma do pagamento.")
        payment = Payment.objects.create(installment=fresh, value=value, paid_on=paid_on, method=method,
                                         registered_by=actor)
        # The balance changed: whoever still sees the old one must reload.
        save_checked(fresh, expected_version)
    return payment


@transaction.atomic
@_as_stored
def reverse_payment(actor: TeamMember, payment: Payment, expected_version: int) -> Payment:
    """§4.7: estornar; the payment stays and its value is open again."""
    _require(can_collect(actor), "Só Cobrança e Diretoria registram recebimentos.")
    with use_actor(actor):
        _lock_quote(payment.installment.quote_id)
        installment = Installment.all_objects.select_for_update().get(pk=payment.installment_id)
        fresh = _lock_fresh(Payment.objects, payment, expected_version)
        _require(fresh.reversed_on is None, "Esse pagamento já foi estornado.")
        fresh.reversed_on, fresh.reversed_by = timezone.localdate(), actor
        save_checked(fresh, expected_version)
        installment.save()
    return fresh


def outstanding_balance(quote: Quote) -> int:
    """§4.5 and §4.7: what is still to receive, without reversed payments."""
    current = Quote.all_objects.values("status", "value").get(pk=quote.pk)
    if current["status"] != Status.WON:  # a cancelled sale is no longer collected
        return 0
    paid = Payment.objects.filter(installment__quote_id=quote.pk, reversed_on=None).aggregate(
        total=Sum("value", default=0))["total"]
    return max(0, current["value"] - paid)


@_as_stored
def receipts_of(actor: TeamMember, quotes) -> dict[int, Receipts]:
    """§4.7 and §4.8: the receipts of won quotes by quote pk, in one query; nothing for who may not collect."""
    if not can_collect(actor):
        return {}
    parcelas = {}
    for p in (Installment.objects.filter(quote__in=quotes)
              .annotate(paid=Sum("payments__value", filter=Q(payments__reversed_on__isnull=True), default=0))):
        parcelas.setdefault(p.quote_id, []).append(p)
    today, found = timezone.localdate(), {}
    for quote in quotes:
        own = parcelas.get(quote.pk, [])
        paid = sum(p.paid for p in own)
        late = [p.value - p.paid for p in own if p.due_date < today and p.value > p.paid]
        state = "paid" if paid >= quote.value else "partial" if paid else "unpaid" if own else "none"
        found[quote.pk] = Receipts(state, paid, max(0, quote.value - paid), sum(late), len(late))
    return found


@transaction.atomic
@_as_stored
def record_billing(actor: TeamMember, installment: Installment, expected_version: int, *, billed_on: date,
                   link: str = "") -> Installment:
    """§4.6 and §4.7: record the cobrança of an open parcela of a won quote and raise the notice."""
    _require(can_collect(actor), "Só Cobrança e Diretoria registram cobranças.")
    with use_actor(actor):
        quote = _lock_quote(installment.quote_id)
        fresh = _lock_fresh(Installment.all_objects, installment, expected_version)
        _require(quote.status == Status.WON and not quote.is_archived and not fresh.is_archived,
                 "Só orçamento ganho e não arquivado tem cobrança.")
        _require(fresh.value > _paid(fresh), "Essa parcela já está paga: não há o que cobrar.")
        _past_day(billed_on, "Informe a data da cobrança.", "A data da cobrança não pode ser futura.")
        link = (link or "").strip()
        if link:
            invalid = "O link da cobrança precisa começar com https:// e ser um endereço válido."
            _require(link.startswith("https://") and len(link) <= 500, invalid)
            try:
                URLValidator(schemes=["https"])(link)
            except ValidationError:
                raise MoneyError(invalid) from None
        fresh.billed_on, fresh.billed_by, fresh.billing_link = billed_on, actor, link
        save_checked(fresh, expected_version)
        # No amount nor link: the notice is read on the project.
        _notify(actor, quote, NoticeKind.BILLING, f"Cobrança da parcela {fresh.code} registrada",
                f"billing:{fresh.pk}")
    return fresh


@transaction.atomic
@_as_stored
def clear_billing(actor: TeamMember, quote: Quote) -> None:
    """§4.3: a reopened cancelled sale is billed again when won; the history keeps the old cobranças."""
    _require(actor, "Entre com a sua conta para continuar.")
    with use_actor(actor):
        _lock_quote(quote.pk)
        for p in Installment.objects.select_for_update().filter(quote=quote, billed_on__isnull=False):
            p.billed_on, p.billed_by, p.billing_link = None, None, ""
            p.save()


@_as_stored
def pending_billings(actor: TeamMember) -> QuerySet[Installment]:
    """§4.4 and §4.10: overdue or due within 7 days, with balance and not yet billed."""
    if not can_collect(actor):
        return Installment.objects.none()
    until = timezone.localdate() + timedelta(days=BILLING_WINDOW_DAYS)
    return (Installment.objects
            .filter(quote__status=Status.WON, quote__archived_at__isnull=True, billed_on__isnull=True,
                    due_date__lte=until)
            .annotate(paid=Sum("payments__value", filter=Q(payments__reversed_on__isnull=True), default=0))
            .filter(value__gt=F("paid"))
            .select_related("quote", "quote__client")
            .order_by("due_date", "quote__code", "pk"))


def _open_costs(actor, quote_pk: int) -> Quote:
    """The locked quote, when the actor may change its costs."""
    _require(can_see_costs(actor), COSTS_RESTRICTED)
    quote = _lock_quote(quote_pk)
    closed = {Status.LOST: "perdido", Status.FROZEN: "congelado", Status.CANCELLED: "cancelado"}
    state = "arquivado" if quote.is_archived else closed.get(quote.status)
    _require(state is None, f"Este orçamento está {state}: os custos são só para consulta.")
    return quote


def _refuse_if_done(quote: Quote) -> None:
    _require(not QuoteCost.objects.filter(quote=quote, purchases_done=True).exists(), "Reabra as compras antes.")


def _open_purchase(actor, purchase: Purchase, expected_version: int) -> tuple[Quote, Purchase]:
    quote = _open_costs(actor, purchase.quote_id)
    fresh = _lock_fresh(Purchase.all_objects, purchase, expected_version)
    _refuse_if_done(quote)
    return quote, fresh


def _planned_fields(description: str, planned_value: int, planned_on: date) -> dict:
    description = (description or "").strip()
    _require(description, "Descreva a compra.")
    _require(len(description) <= 120, "A descrição pode ter até 120 caracteres.")
    _require(_amount(planned_value), "Informe o valor previsto da compra (maior que zero).")
    _require(_day(planned_on), "Informe a data prevista da compra.")
    return {"description": description, "planned_value": planned_value, "planned_on": planned_on}


@transaction.atomic
@_as_stored
def save_estimate(actor: TeamMember, quote: Quote, expected_version: int | None, *,
                  estimated: int | None) -> QuoteCost:
    """§4.7: the estimated material cost; None is not informed (version None when no record exists)."""
    with use_actor(actor):
        quote = _open_costs(actor, quote.pk)
        cost = QuoteCost.objects.select_for_update().filter(quote=quote).first()
        if expected_version is None:
            # The form showed "não informado": only a value or a conclusion since then is a conflict.
            stale = cost is not None and (cost.estimated is not None or cost.purchases_done)
        else:
            stale = cost is None or cost.version != expected_version
        if stale:
            raise StaleObject()
        _refuse_if_done(quote)
        _require(estimated is None or (type(estimated) is int and estimated >= 0),
                 "O custo estimado não pode ser negativo.")
        if cost is None:
            return QuoteCost.objects.create(quote=quote, estimated=estimated)
        if cost.estimated != estimated:
            cost.estimated = estimated
            cost.save()
    return cost


@transaction.atomic
@_as_stored
def set_purchases_done(actor: TeamMember, cost: QuoteCost, expected_version: int, *, done: bool) -> QuoteCost:
    """§4.7: compras concluídas of a won quote, with no planned purchase left; or reopen them."""
    with use_actor(actor):
        quote = _open_costs(actor, cost.quote_id)
        fresh = _lock_fresh(QuoteCost.objects, cost, expected_version)
        _require(not done or quote.status == Status.WON, "Só orçamento ganho tem compras concluídas.")
        if fresh.purchases_done == done:
            return fresh
        if done:
            purchases = Purchase.objects.filter(quote=quote)
            planned = purchases.filter(actual_on__isnull=True).count()
            _require(not planned, f"Ainda há {planned} compra(s) prevista(s): registre ou arquive antes.")
            _require(purchases.exists(), "Registre ao menos uma compra realizada antes de concluir.")
        fresh.purchases_done = done
        fresh.purchases_done_on = timezone.localdate() if done else None
        fresh.purchases_done_by = actor if done else None
        save_checked(fresh, expected_version)
    return fresh


@transaction.atomic
@_as_stored
def plan_purchase(actor: TeamMember, quote: Quote, *, description: str, planned_value: int,
                  planned_on: date) -> Purchase:
    """§4.7: register a planned purchase."""
    with use_actor(actor):
        quote = _open_costs(actor, quote.pk)
        _refuse_if_done(quote)
        return Purchase.objects.create(quote=quote, **_planned_fields(description, planned_value, planned_on))


@transaction.atomic
@_as_stored
def update_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, description: str,
                    planned_value: int, planned_on: date) -> Purchase:
    """§4.7: edit a purchase still planned."""
    with use_actor(actor):
        _, fresh = _open_purchase(actor, purchase, expected_version)
        _require(not fresh.is_archived, "Essa compra está arquivada e não se edita.")
        _require(fresh.actual_on is None, "Compra já realizada não se edita: desfaça o registro antes.")
        for field, value in _planned_fields(description, planned_value, planned_on).items():
            setattr(fresh, field, value)
        save_checked(fresh, expected_version)
    return fresh


@transaction.atomic
@_as_stored
def record_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, actual_value: int,
                    actual_on: date) -> Purchase:
    """§4.6 and §4.7: a planned purchase of a won quote becomes actual and raises the notice."""
    with use_actor(actor):
        quote, fresh = _open_purchase(actor, purchase, expected_version)
        _require(quote.status == Status.WON, "Só orçamento ganho registra compra realizada.")
        _require(not fresh.is_archived, "Essa compra está arquivada.")
        _require(fresh.actual_on is None, "Essa compra já está registrada como realizada.")
        _require(_amount(actual_value), "Informe o valor comprado (maior que zero).")
        _past_day(actual_on, "Informe a data da compra.", "A data da compra não pode ser futura.")
        fresh.actual_value, fresh.actual_on, fresh.bought_by = actual_value, actual_on, actor
        save_checked(fresh, expected_version)
        # Never the amount nor the supplier.
        _notify(actor, quote, NoticeKind.PURCHASE, "Material do projeto comprado", f"purchase:{fresh.pk}")
    return fresh


@transaction.atomic
@_as_stored
def undo_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, reason: str) -> Purchase:
    """§4.7: back to planned, keeping the reason in the history."""
    with use_actor(actor):
        quote, fresh = _open_purchase(actor, purchase, expected_version)
        _require(fresh.actual_on is not None, "Essa compra não está registrada como realizada.")
        reason = (reason or "").strip()
        _require(reason, "Diga o motivo de desfazer o registro da compra.")
        _require(len(reason) <= 100, "O motivo pode ter até 100 caracteres.")  # size of the history column
        fresh.actual_value = fresh.actual_on = fresh.bought_by = None
        fresh._change_reason = reason
        save_checked(fresh, expected_version)
        project = Project.objects.filter(quote=quote).first()
        if project:
            from apps.projects import services as projects

            projects.withdraw_notices(actor, project, NoticeKind.PURCHASE, subject=f"purchase:{fresh.pk}")
    return fresh


@transaction.atomic
@_as_stored
def archive_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, reason: str) -> Purchase:
    """§4.7: drop a planned purchase from the accounts without deleting it."""
    with use_actor(actor):
        _, fresh = _open_purchase(actor, purchase, expected_version)
        _require(not fresh.is_archived, "Essa compra já está arquivada.")
        _require(fresh.actual_on is None, "Compra realizada não se arquiva: desfaça o registro antes.")
        reason = (reason or "").strip()
        _require(reason, "Informe o motivo para arquivar.")
        _require(len(reason) <= 200, "O motivo pode ter até 200 caracteres.")
        fresh.archive(reason)
    return fresh


def _flow(quote: Quote) -> CashFlow:
    today = timezone.localdate()
    ahead = quote.status in (Status.OPEN, Status.WON)  # a closed sale keeps only what already happened
    entries, overdue, plan, committed = [], 0, [], 0  # entries: (date, forecast, description, value)
    received = Prefetch("payments", queryset=Payment.objects.filter(reversed_on=None))
    for p in Installment.objects.filter(quote=quote).prefetch_related(received):
        plan.append(p.value)
        label = f"parcela {p.code} ({p.get_method_display()})"
        rest = p.value
        for payment in p.payments.all():
            rest -= payment.value
            entries.append((payment.paid_on, False, f"Recebido: {label}", payment.value))
        if rest > 0 and ahead:
            if p.due_date < today:
                overdue += rest
            else:
                entries.append((p.due_date, True, f"A receber: {label}", rest))
    for purchase in Purchase.objects.filter(quote=quote):
        if purchase.actual_on:
            committed += purchase.actual_value
            entries.append((purchase.actual_on, False, f"Compra: {purchase.description}", -purchase.actual_value))
        elif ahead:
            committed += purchase.planned_value
            entries.append((max(purchase.planned_on, today), True, f"Compra prevista: {purchase.description}",
                            -purchase.planned_value))

    incomplete = []
    if ahead:
        cost = QuoteCost.objects.filter(quote=quote).first()
        if not (cost and cost.purchases_done):
            if cost is None or cost.estimated is None:
                incomplete.append("custo estimado não informado")
            elif cost.estimated > committed:
                incomplete.append(f"faltam {_brl(cost.estimated - committed)} de compras sem data")
        if not plan:
            incomplete.append("sem forma de pagamento")
        elif sum(plan) != quote.value:
            incomplete.append("as parcelas não batem com o valor do orçamento")

    # Same day: what happened before what is expected, entries before exits.
    entries.sort(key=lambda entry: (entry[0], entry[1], entry[3] < 0))
    lowest = sum(value for _, forecast, _, value in entries if not forecast)  # the balance today
    lowest_on, balance, lines = today, 0, []
    for on, forecast, description, value in entries:
        balance += value
        lines.append(CashLine(on, description, value, balance))
        if forecast and balance < lowest:
            lowest, lowest_on = balance, on
    shortfall = -lowest if ahead and lowest < 0 else 0
    return CashFlow(tuple(lines), shortfall, lowest_on if shortfall else None, overdue, tuple(incomplete))


@_as_stored
def cash_flow(actor: TeamMember, quote: Quote) -> CashFlow:
    """§4.7: entries and exits by date with the running balance and the falta de caixa."""
    _require(can_see_costs(actor), COSTS_RESTRICTED)
    return _flow(Quote.all_objects.get(pk=quote.pk))


@transaction.atomic
@_as_stored
def authorize_advance(actor: TeamMember, quote: Quote, *, reason: str, seen_shortfall: int,
                      seen_shortfall_on: date) -> AdvanceApproval:
    """§4.7: avanço autorizado by a director, refused if the falta changed since seen; blocks nothing."""
    _require(can_see_costs(actor), "Só a Diretoria autoriza o avanço.")
    with use_actor(actor):
        quote = _lock_quote(quote.pk)
        _require(quote.status == Status.WON and not quote.is_archived,
                 "Só orçamento ganho e não arquivado tem avanço autorizado.")
        flow = _flow(quote)
        _require(flow.shortfall, "Não há falta de caixa prevista: não é preciso autorizar.")
        _require((seen_shortfall, seen_shortfall_on) == (flow.shortfall, flow.shortfall_on),
                 f"A falta mudou para {_brl(flow.shortfall)} em {flow.shortfall_on:%d/%m/%Y} "
                 "enquanto esta janela estava aberta. Confira e autorize de novo.")
        reason = (reason or "").strip()
        _require(reason, "Escreva a justificativa para avançar mesmo com a falta de caixa.")
        _require(len(reason) <= 500, "A justificativa pode ter até 500 caracteres.")
        approvals = AdvanceApproval.objects.filter(quote=quote)
        project = Project.objects.filter(quote=quote).first()
        if project:  # those of a cancelled sale do not count for the new one
            approvals = approvals.filter(created_at__gt=project.created_at)
        last = approvals.order_by("-created_at", "-pk").first()
        _require(last is None or flow.shortfall > last.shortfall, "Essa falta de caixa já está autorizada.")
        return AdvanceApproval.objects.create(quote=quote, reason=reason, shortfall=flow.shortfall,
                                              authorized_by=actor)
