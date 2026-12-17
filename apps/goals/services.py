"""Rules of goals (system design §4.9). The views only call these.

Money targets are in centavos. expected_version is the version the person saw: anything newer raises StaleObject.
Only Diretoria creates, edits, copies and archives goals (§4.8).
The CRM counts what was done from the records; archived ones do not count, except a won quote and its
project, which archiving only hides (§4.3).
"""
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q, QuerySet, Sum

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
    quarter = month_start.replace(month=month_start.month - (month_start.month - 1) % 3, day=1)
    goals = Goal.objects.filter(
        Q(period_kind=PeriodKind.MONTH, period_start=month_start.replace(day=1))
        | Q(period_kind=PeriodKind.QUARTER, period_start=quarter)
        | Q(period_kind=PeriodKind.YEAR, period_start=date(month_start.year, 1, 1)))
    return goals if can_collect(me) else goals.exclude(indicator=Indicator.VALUE_RECEIVED)


def goal_progress(actor: TeamMember, goal: Goal, today: date) -> Progress:
    """§4.9: what the CRM counted and where the pace, in business days, should be."""
    me = acting_member(actor)
    if goal.indicator == Indicator.VALUE_RECEIVED and not can_collect(me):
        raise PermissionDenied
    start = goal.period_start
    year, month = divmod(start.month - 1 + PERIOD_MONTHS[goal.period_kind], 12)
    end = date(start.year + year, month + 1, 1)  # first day after the period
    return Progress(_count(goal, start, end - timedelta(days=1), today), _expected(goal.target, start, end, today))


def _director(actor):
    me = acting_member(actor)
    if not can_define_goals(me):
        raise PermissionDenied("Só a Diretoria cria, edita, copia e arquiva metas.")
    return me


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
    """What counts for the goal between first and last, both included; money in centavos."""
    member = goal.member_id
    period = (first, last)

    def only(records, **filters):
        """Apply the person and the filters the goal actually has."""
        return records.filter(**{field: value for field, value in filters.items() if value})

    def quotes(date_field):
        return only(Quote.all_objects.filter(_counted(), **{f"{date_field}__range": period}),
                    responsible=member, sector=goal.sector, origin=goal.origin)

    def total(records, field):
        return records.aggregate(total=Sum(field, default=0))["total"]

    match goal.indicator:
        case Indicator.NEW_LEADS:
            return only(Lead.objects.filter(created_at__date__range=period),
                        responsible=member, origin=goal.origin).count()
        case Indicator.CONVERSIONS:
            return only(Client.objects.filter(lead__isnull=False, created_at__date__range=period),
                        responsible=member, origin=goal.origin).count()
        case Indicator.QUOTES_SENT:
            return quotes("sent_on").count()
        case Indicator.VALUE_SENT:
            return total(quotes("sent_on"), "value")
        case Indicator.SALES:
            return quotes("closed_on").filter(status=Status.WON).count()
        case Indicator.VALUE_WON:
            return total(quotes("closed_on").filter(status=Status.WON), "value")
        case Indicator.VALUE_RECEIVED:
            # Whatever the status: money received before a cancelled sale keeps counting (§4.3).
            payments = Payment.objects.filter(_counted("installment__quote__"), reversed_on=None,
                                              paid_on__range=period)
            return total(only(payments, installment__quote__responsible=member,
                              installment__quote__sector=goal.sector,
                              installment__quote__origin=goal.origin), "value")
        case Indicator.COMPLETED_PROJECTS:
            # A won quote's latest project counts even archived; earlier ones belong to cancelled sales.
            newer = Project.all_objects.filter(quote=OuterRef("quote"), pk__gt=OuterRef("pk"))
            projects = Project.all_objects.filter(
                Q(archived_at=None) | (Q(quote__status=Status.WON) & ~Exists(newer)),
                status=ProjectStatus.DONE, completed_on__range=period)
            return only(projects, technical_responsible=member, sector=goal.sector).count()

    # The rest counts contacts that already happened: a delivery meeting only booked is not one yet.
    happened = Contact.objects.filter(happens_on__lte=today, lead__archived_at=None).exclude(
        kind=ContactKind.DELIVERY_MEETING, satisfaction="")
    in_period = happened.filter(happens_on__range=period)

    match goal.indicator:
        case Indicator.CONTACTS:
            return only(in_period, registered_by=member).count()
        case Indicator.FOLLOW_UPS:
            earlier = ContactQuote.objects.filter(quote=OuterRef("quote"), contact__in=happened).filter(
                Q(contact__happens_on__lt=OuterRef("contact__happens_on"))
                | Q(contact__happens_on=OuterRef("contact__happens_on"), contact__lt=OuterRef("contact")))
            follows = ContactQuote.objects.filter(Exists(earlier), contact=OuterRef("pk"))
            return only(in_period.filter(Exists(follows)), registered_by=member).count()
        case Indicator.TECHNICAL_VISITS:
            return only(in_period.filter(kind=ContactKind.TECHNICAL_VISIT), participants__member=member).count()
        case Indicator.AFTER_SALES_MEETINGS:
            meetings = in_period.filter(area="posvenda", kind__in=MEETING_KINDS)
            return only(meetings, participants__member=member).count()
    raise GoalError("Indicador desconhecido.")
