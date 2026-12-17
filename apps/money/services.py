"""Rules of parcelas, payments, cobranças, costs and cash flow (system design §4.7 and §4.8).

The views only call these. Money is in centavos. expected_version is the version the person saw: anything newer
raises StaleObject. Cobrança and Diretoria handle payments and cobranças; only Diretoria sees costs and cash.
"""
from dataclasses import dataclass
from datetime import date

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.money.models import AdvanceApproval, Installment, Payment, Purchase, QuoteCost
from apps.sales.models import Quote


class MoneyError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class InstallmentInput:
    method: str
    value: int
    due_date: date
    installment: Installment | None = None  # the parcela being kept; None creates one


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


def installments_of(actor: TeamMember, quote: Quote) -> QuerySet[Installment]:
    """§4.7 and §4.8: the parcelas the actor may see."""
    raise NotImplementedError


def split_value(total: int, times: int) -> list[int]:
    """§4.7: em x vezes in whole centavos, the remainder one centavo each from the first."""
    raise NotImplementedError


def save_payment_plan(actor: TeamMember, quote: Quote, expected_version: int,
                      installments: list[InstallmentInput]) -> list[Installment]:
    """§4.7: parcelas adding up to the quote value; after winning with them, only Cobrança and Diretoria.

    expected_version is the quote's, and saving bumps it.
    """
    raise NotImplementedError


def plan_total(quote: Quote) -> int:
    """§4.3: sum of the live parcelas, compared with the closed value before winning."""
    raise NotImplementedError


def register_payment(actor: TeamMember, installment: Installment, expected_version: int, *, value: int,
                     paid_on: date, method: str) -> Payment:
    """§4.7: only on won quotes, partial allowed, never above the balance nor in the future."""
    raise NotImplementedError


def reverse_payment(actor: TeamMember, payment: Payment, expected_version: int) -> Payment:
    """§4.7: estornar; the payment stays and its value is open again."""
    raise NotImplementedError


def outstanding_balance(quote: Quote) -> int:
    """§4.5 and §4.7: what is still to receive, without reversed payments."""
    raise NotImplementedError


def record_billing(actor: TeamMember, installment: Installment, expected_version: int, *, billed_on: date,
                   link: str = "") -> Installment:
    """§4.6 and §4.7: record the cobrança of an open parcela of a won quote and raise the notice."""
    raise NotImplementedError


def pending_billings(actor: TeamMember) -> QuerySet[Installment]:
    """§4.4 and §4.10: overdue or due within 7 days, with balance and not yet billed."""
    raise NotImplementedError


def save_estimate(actor: TeamMember, quote: Quote, expected_version: int | None, *,
                  estimated: int | None) -> QuoteCost:
    """§4.7: the estimated material cost; None is not informed (version None when no record exists)."""
    raise NotImplementedError


def set_purchases_done(actor: TeamMember, cost: QuoteCost, expected_version: int, *, done: bool) -> QuoteCost:
    """§4.7: compras concluídas of a won quote, with no planned purchase left; or reopen them."""
    raise NotImplementedError


def plan_purchase(actor: TeamMember, quote: Quote, *, description: str, planned_value: int,
                  planned_on: date) -> Purchase:
    """§4.7: register a planned purchase."""
    raise NotImplementedError


def update_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, description: str,
                    planned_value: int, planned_on: date) -> Purchase:
    """§4.7: edit a purchase still planned."""
    raise NotImplementedError


def record_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, actual_value: int,
                    actual_on: date) -> Purchase:
    """§4.6 and §4.7: a planned purchase of a won quote becomes actual and raises the notice."""
    raise NotImplementedError


def undo_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, reason: str) -> Purchase:
    """§4.7: back to planned, keeping the reason in the history."""
    raise NotImplementedError


def archive_purchase(actor: TeamMember, purchase: Purchase, expected_version: int, *, reason: str) -> Purchase:
    """§4.7: drop a planned purchase from the accounts without deleting it."""
    raise NotImplementedError


def cash_flow(actor: TeamMember, quote: Quote) -> CashFlow:
    """§4.7: entries and exits by date with the running balance and the falta de caixa."""
    raise NotImplementedError


def authorize_advance(actor: TeamMember, quote: Quote, *, reason: str, seen_shortfall: int) -> AdvanceApproval:
    """§4.7: avanço autorizado by a director, refused if the falta changed since seen; blocks nothing."""
    raise NotImplementedError
