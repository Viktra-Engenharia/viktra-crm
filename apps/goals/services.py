"""Rules of goals (system design §4.9). The views only call these.

Money targets are in centavos. expected_version is the version the person saw: anything newer raises StaleObject.
Only Diretoria creates, edits, copies and archives goals (§4.8).
The CRM counts what was done from the records; archived ones do not count, except a won quote and its
project, which archiving only hides (§4.3).
"""
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, OuterRef, Q, QuerySet, Sum
from django.utils import timezone

from apps.core.audit import StaleObject, save_checked, use_actor
from apps.core.models import TeamMember
from apps.core.permissions import can_collect, can_define_goals
from apps.goals.models import ORIGIN_INDICATORS, SECTOR_INDICATORS, Goal, Indicator, PeriodKind
from apps.money.models import Payment
from apps.people.models import Client, Lead
from apps.people.services import acting_member, check_fields
from apps.projects.models import Project
from apps.projects.models import Status as ProjectStatus
from apps.sales.models import Quote, Status
from apps.work.models import MEETING_KINDS, Contact, ContactKind, ContactQuote

PERIOD_MONTHS = {PeriodKind.MONTH: 1, PeriodKind.QUARTER: 3, PeriodKind.YEAR: 12}
# What makes two goals the same one.
KEY_FIELDS = ("indicator", "member", "period_kind", "period_start", "sector", "origin")
EDITABLE_FIELDS = (*KEY_FIELDS, "target")
REPEATED = "Essa meta já existe neste período. Edite a que já está lá."


class GoalError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Progress:
    done: int
    expected_by_today: int
    records: int = field(default=0, compare=False)  # how many counted: what goal_items lists


@dataclass(frozen=True)
class Pace:
    """Where today is in the period, in business days."""

    phase: str  # "future", "current" or "past"
    elapsed: float  # the part of the business days already gone, today included
    days_left: int  # business days from today to the end, today included


@dataclass(frozen=True)
class Item:
    """One record that counted."""

    day: date
    text: str
    value: int | None = None  # centavos, only when the indicator is money


@dataclass(frozen=True)
class Board:
    """What the screen of a month shows."""

    goals: list[Goal]  # of the month, its quarter and year
    monthly: list[Goal]  # of the months compared
    archived: list[Goal]  # of the month, its quarter and year, only for who may bring them back
    progress: dict[int, Progress]  # of goals and monthly, by goal pk
    indicators: list[str]  # those the person may hear of


def create_goal(actor: TeamMember, *, indicator: str, period_kind: str, period_start: date, target: int,
                member: TeamMember | None = None, sector: str = "", origin: str = "") -> Goal:
    """§4.9: a goal of the company (member None) or of one person."""
    with transaction.atomic():
        me = _director(actor)
        goal = Goal(indicator=indicator, period_kind=period_kind, period_start=period_start, target=target,
                    member=member, sector=sector, origin=origin)
        _check(goal, new_member=True)
        with use_actor(me):
            _store(goal.save)
    return goal


def update_goal(actor: TeamMember, goal: Goal, expected_version: int, **changes: Any) -> Goal:
    """§4.9: edit one goal; other periods do not change."""
    unknown = changes.keys() - set(EDITABLE_FIELDS)
    if unknown:
        raise TypeError(f"Fields a goal does not let change: {', '.join(sorted(unknown))}")
    with transaction.atomic():
        me = _director(actor)
        stored = _locked(goal, expected_version)
        if stored.is_archived:
            raise GoalError("Esta meta está arquivada. Desarquive antes de editar.")
        member_before = stored.member_id
        before = [getattr(stored, field) for field in EDITABLE_FIELDS]
        for field, value in changes.items():
            setattr(stored, field, value)
        if before != [getattr(stored, field) for field in EDITABLE_FIELDS]:
            _check(stored, new_member=stored.member_id != member_before)
            with use_actor(me):
                _store(lambda: save_checked(stored, expected_version))
    return stored


def archive_goal(actor: TeamMember, goal: Goal, expected_version: int, *, reason: str) -> Goal:
    """§1: archive, never delete."""
    with transaction.atomic():
        me = _director(actor)
        stored = _locked(goal, expected_version)
        if stored.is_archived:
            raise GoalError("Esta meta já está arquivada.")
        if not (reason or "").strip():
            raise GoalError("Informe o motivo para arquivar.")
        with use_actor(me):
            stored.archive(reason)
    return stored


def restore_goal(actor: TeamMember, goal: Goal, expected_version: int) -> Goal:
    """§1: bring an archived goal back."""
    with transaction.atomic():
        me = _director(actor)
        stored = _locked(goal, expected_version)
        if not stored.is_archived:
            raise GoalError("Esta meta não está arquivada.")
        if _twins(stored).exists():
            raise GoalError(REPEATED)
        with use_actor(me):
            _store(stored.restore)
    return stored


def copy_month(actor: TeamMember, from_start: date, to_start: date) -> list[Goal]:
    """§4.9: copy the monthly goals to another month, skipping the ones it already has.

    Goals of someone who was deactivated are not copied.
    """
    if from_start.day != 1 or to_start.day != 1:
        raise GoalError("Escolha o mês de origem e o mês de destino.")
    created = []
    with transaction.atomic():
        me = _director(actor)
        source = Goal.objects.filter(period_kind=PeriodKind.MONTH, period_start=from_start).filter(
            Q(member=None) | Q(member__active=True)).order_by("pk")
        with use_actor(me):
            for goal in source:
                copy = Goal(target=goal.target, **{field: getattr(goal, field) for field in KEY_FIELDS})
                copy.period_start = to_start
                if _twins(copy).exists():
                    continue
                try:
                    with transaction.atomic():
                        copy.save()
                except IntegrityError:  # someone else created it meanwhile
                    continue
                created.append(copy)
    return created


def goals_in_month(actor: TeamMember, month_start: date) -> QuerySet[Goal]:
    """§4.9 and §4.8: goals of the month, its quarter and year; Valor recebido only for who sees receipts."""
    me = acting_member(actor)
    return _visible(me, Goal.objects.filter(_of_month(month_start)))


def monthly_goals(actor: TeamMember, month_starts: list[date]) -> QuerySet[Goal]:
    """§4.9 and §4.8: the monthly goals of several months, to compare one month with another."""
    me = acting_member(actor)
    return _visible(me, Goal.objects.filter(period_kind=PeriodKind.MONTH, period_start__in=month_starts))


def month_board(actor: TeamMember, month_start: date, months: list[date], today: date) -> Board:
    """§4.9 and §4.8: everything the screen of a month shows, checking the actor once and counting each goal once."""
    me = acting_member(actor)
    goals = list(_visible(me, Goal.objects.filter(_of_month(month_start))).select_related("member"))
    monthly = list(_visible(me, Goal.objects.filter(period_kind=PeriodKind.MONTH, period_start__in=months))
                   .select_related("member"))
    archived = list(Goal.all_objects.filter(_of_month(month_start), archived_at__isnull=False)
                    .select_related("member", "archived_by").order_by("-archived_at")) if can_define_goals(me) else []
    distinct = {goal.pk: goal for goal in [*goals, *monthly]}
    return Board(goals, monthly, archived, {pk: _progress(me, goal, today) for pk, goal in distinct.items()},
                 _indicators(me))


def visible_indicators(actor: TeamMember) -> list[str]:
    """§4.8: the indicators the person may hear of."""
    return _indicators(acting_member(actor))


def may_see_history(actor: TeamMember, goal: Goal) -> bool:
    """§4.8: a goal that was ever of Valor recebido keeps those values in its history."""
    me = acting_member(actor)
    return can_collect(me) or not goal.history.filter(indicator=Indicator.VALUE_RECEIVED).exists()


def goal_progress(actor: TeamMember, goal: Goal, today: date) -> Progress:
    """§4.9: what the CRM counted and where the pace, in business days, should be."""
    return _progress(acting_member(actor), goal, today)


def goal_items(actor: TeamMember, goal: Goal, today: date) -> list[Item]:
    """§4.9: the records behind the number of goal_progress, newest first."""
    _may_count(acting_member(actor), goal)
    start, end = _period(goal)
    records, money = _records(goal, start, end - timedelta(days=1), today)
    items = [Item(*_described(goal, record), getattr(record, money) if money else None)
             for record in records.order_by("-pk")]
    return sorted(items, key=lambda item: item.day, reverse=True)


def goal_pace(goal: Goal, today: date) -> Pace:
    """§4.9: how much of the goal's period is gone and how many business days are left."""
    start, end = _period(goal)
    if today < start:
        return Pace("future", 0, 0)
    if today >= end:
        return Pace("past", 1, 0)
    total = _business_days(start, end)
    return Pace("current", _business_days(start, today + timedelta(days=1)) / total, _business_days(today, end))


def _director(actor):
    me = acting_member(actor)
    if not can_define_goals(me):
        raise PermissionDenied("Só a Diretoria cria, edita, copia e arquiva metas.")
    return me


def _visible(member, goals):
    """§4.8: Valor recebido only for who sees receipts."""
    return goals if can_collect(member) else goals.exclude(indicator=Indicator.VALUE_RECEIVED)


def _indicators(member):
    return [indicator for indicator in Indicator if can_collect(member) or indicator != Indicator.VALUE_RECEIVED]


def _may_count(member, goal):
    """§4.8, for a member already checked by acting_member."""
    if goal.indicator == Indicator.VALUE_RECEIVED and not can_collect(member):
        raise PermissionDenied


def _progress(member, goal, today):
    _may_count(member, goal)
    start, end = _period(goal)
    done, records = _count(goal, start, end - timedelta(days=1), today)
    return Progress(done, _expected(goal.target, start, end, today), records)


def _of_month(month_start):
    quarter = month_start.replace(month=month_start.month - (month_start.month - 1) % 3, day=1)
    return (Q(period_kind=PeriodKind.MONTH, period_start=month_start.replace(day=1))
            | Q(period_kind=PeriodKind.QUARTER, period_start=quarter)
            | Q(period_kind=PeriodKind.YEAR, period_start=date(month_start.year, 1, 1)))


def _period(goal):
    """The first day of the goal's period and the first day after it."""
    start = goal.period_start
    year, month = divmod(start.month - 1 + PERIOD_MONTHS[goal.period_kind], 12)
    return start, date(start.year + year, month + 1, 1)


def _locked(goal, expected_version):
    """The goal as it is now, locked; refused when it is newer than what the person saw."""
    stored = Goal.all_objects.select_for_update().get(pk=goal.pk)
    if stored.version != expected_version:
        raise StaleObject()
    return stored


def _twins(goal):
    """The live goals that are the same as this one."""
    return Goal.objects.filter(**{field: getattr(goal, field) for field in KEY_FIELDS}).exclude(pk=goal.pk)


def _check(goal, *, new_member):
    if type(goal.target) is not int or goal.target <= 0:
        raise GoalError("Informe um alvo maior que zero.")
    check_fields(goal, GoalError)
    months = PERIOD_MONTHS[goal.period_kind]
    if goal.period_start.day != 1 or (goal.period_start.month - 1) % months:
        raise GoalError("O início do período é o primeiro dia do mês, do trimestre ou do ano.")
    if goal.sector and goal.indicator not in SECTOR_INDICATORS:
        raise GoalError("Este indicador não tem filtro de setor.")
    if goal.origin and goal.indicator not in ORIGIN_INDICATORS:
        raise GoalError("Este indicador não tem filtro de origem.")
    if new_member and goal.member and not TeamMember.objects.filter(pk=goal.member_id, active=True).exists():
        raise GoalError("A meta é da empresa ou de uma pessoa ativa da equipe. Escolha outra em De quem.")
    if _twins(goal).exists():
        raise GoalError(REPEATED)


def _store(save):
    """The database has the last word when two people create the same goal at once."""
    try:
        with transaction.atomic():
            save()
    except IntegrityError:
        raise GoalError(REPEATED) from None


def _counted(prefix=""):
    """Quotes that count: the live ones and the won ones, even archived."""
    return Q(**{f"{prefix}archived_at": None}) | Q(**{f"{prefix}status": Status.WON})


def _business_days(start, end):
    """Monday to Friday from start up to, not including, end."""
    return sum((start + timedelta(days=i)).weekday() < 5 for i in range((end - start).days))


def _expected(target, start, end, today):
    """Rounded up, so that reaching it means being on pace."""
    if today < start:
        return 0
    if today >= end:
        return target
    elapsed = _business_days(start, today + timedelta(days=1))
    return -(-target * elapsed // _business_days(start, end))


def _count(goal, first, last, today):
    """What counts for the goal between first and last, both included, and how many records that is.

    Money is in centavos. One query either way.
    """
    records, money = _records(goal, first, last, today)
    if not money:
        number = records.count()
        return number, number
    found = records.aggregate(total=Sum(money, default=0), number=Count("pk"))
    return found["total"], found["number"]


def _records(goal, first, last, today):
    """The records that count, and the field with their money ("" when each record counts as one)."""
    member = goal.member_id
    period = (first, last)

    def only(records, **filters):
        """Apply the person and the filters the goal actually has."""
        return records.filter(**{field: value for field, value in filters.items() if value})

    def quotes(date_field):
        return only(Quote.all_objects.filter(_counted(), **{f"{date_field}__range": period}),
                    responsible=member, sector=goal.sector, origin=goal.origin)

    match goal.indicator:
        case Indicator.NEW_LEADS:
            return only(Lead.objects.filter(created_at__date__range=period),
                        responsible=member, origin=goal.origin), ""
        case Indicator.CONVERSIONS:
            converted = Client.objects.select_related("lead").filter(lead__isnull=False)
            return only(converted.filter(created_at__date__range=period),
                        responsible=member, origin=goal.origin), ""
        case Indicator.QUOTES_SENT:
            return quotes("sent_on"), ""
        case Indicator.VALUE_SENT:
            return quotes("sent_on"), "value"
        case Indicator.SALES:
            return quotes("closed_on").filter(status=Status.WON), ""
        case Indicator.VALUE_WON:
            return quotes("closed_on").filter(status=Status.WON), "value"
        case Indicator.VALUE_RECEIVED:
            # Whatever the status: money received before a cancelled sale keeps counting (§4.3).
            payments = Payment.objects.select_related("installment__quote").filter(
                _counted("installment__quote__"), reversed_on=None, paid_on__range=period)
            return only(payments, installment__quote__responsible=member, installment__quote__sector=goal.sector,
                        installment__quote__origin=goal.origin), "value"
        case Indicator.COMPLETED_PROJECTS:
            # A won quote's latest project counts even archived; earlier ones belong to cancelled sales.
            newer = Project.all_objects.filter(quote=OuterRef("quote"), pk__gt=OuterRef("pk"))
            projects = Project.all_objects.select_related("quote__client").filter(
                Q(archived_at=None) | (Q(quote__status=Status.WON) & ~Exists(newer)),
                status=ProjectStatus.DONE, completed_on__range=period)
            return only(projects, technical_responsible=member, sector=goal.sector), ""

    # The rest counts contacts that already happened: a delivery meeting only booked is not one yet.
    happened = Contact.objects.select_related("lead", "client").prefetch_related("quotes").filter(
        happens_on__lte=today, lead__archived_at=None).exclude(kind=ContactKind.DELIVERY_MEETING, satisfaction="")
    in_period = happened.filter(happens_on__range=period)

    match goal.indicator:
        case Indicator.CONTACTS:
            return only(in_period, registered_by=member), ""
        case Indicator.FOLLOW_UPS:
            earlier = ContactQuote.objects.filter(quote=OuterRef("quote"), contact__in=happened).filter(
                Q(contact__happens_on__lt=OuterRef("contact__happens_on"))
                | Q(contact__happens_on=OuterRef("contact__happens_on"), contact__lt=OuterRef("contact")))
            follows = ContactQuote.objects.filter(Exists(earlier), contact=OuterRef("pk"))
            return only(in_period.filter(Exists(follows)), registered_by=member), ""
        case Indicator.TECHNICAL_VISITS:
            return only(in_period.filter(kind=ContactKind.TECHNICAL_VISIT), participants__member=member), ""
        case Indicator.AFTER_SALES_MEETINGS:
            meetings = in_period.filter(area="posvenda", kind__in=MEETING_KINDS)
            return only(meetings, participants__member=member), ""
    raise GoalError("Indicador desconhecido.")


def _described(goal, record):
    """The day a record counted on and what it is, in plain text."""
    match record:
        case Lead():
            return _local_day(record.created_at), f"{record.code} · {record.name}"
        case Client():
            return _local_day(record.created_at), f"{record.lead.code} → {record.psp_code} · {record.name}"
        case Contact():
            if record.lead:
                return record.happens_on, f"{record.get_kind_display()} · {record.lead.name} ({record.lead.code})"
            linked = ", ".join(sorted(quote.code for quote in record.quotes.all()))
            return record.happens_on, (f"{record.get_kind_display()} · {record.client.name}"
                                       f"{f' ({linked})' if linked else ''}")
        case Quote():
            sent = goal.indicator in (Indicator.QUOTES_SENT, Indicator.VALUE_SENT)
            return record.sent_on if sent else record.closed_on, f"{record.code} · {record.title}"
        case Payment():
            parcela = record.installment
            return record.paid_on, f"{parcela.code} · {record.get_method_display()} · {parcela.quote.title}"
        case Project():
            return record.completed_on, (f"{record.code} · {record.get_service_type_display()} · "
                                         f"{record.quote.client.name}")


def _local_day(moment):
    """In the office clock, as the __date filters that chose the record."""
    return timezone.localtime(moment).date()
