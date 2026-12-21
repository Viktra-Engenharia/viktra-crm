"""Rules of goals (system design §4.8 and §4.9)."""
from datetime import date, datetime

import pytest
from django.core.exceptions import PermissionDenied
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.goals import services as goals
from apps.goals.models import MONEY_INDICATORS, Goal, Indicator, PeriodKind
from apps.goals.services import GoalError, Progress
from apps.money.models import Installment, Payment, PaymentMethod
from apps.people.models import Client, Lead
from apps.projects.models import Status as ProjectStatus
from apps.sales.catalogs import Origin, Sector
from apps.sales.models import Status
from apps.work.models import Contact, ContactKind, ContactParticipant, ContactQuote, Satisfaction
from tests.people.factories import make_client, make_lead
from tests.projects.factories import make_project, make_won_quote

pytestmark = pytest.mark.django_db

MARCH = date(2026, 3, 1)
APRIL = date(2026, 4, 1)
TODAY = date(2026, 3, 13)  # a Friday: the 10th of March's 22 business days


@pytest.fixture
def ana(make_member):
    return make_member("ana", "diretoria")


@pytest.fixture
def bia(make_member):
    return make_member("bia", "cobranca")


@pytest.fixture
def edu(make_member):
    return make_member("edu")


def goal(actor, indicator, target=10, start=MARCH, kind=PeriodKind.MONTH, **fields):
    return goals.create_goal(actor, indicator=indicator, period_kind=kind, period_start=start, target=target,
                             **fields)


def done(actor, indicator, **fields):
    found = Goal.objects.filter(indicator=indicator, **{k: fields.get(k, "") for k in ("sector", "origin")},
                                member=fields.get("member")).first() or goal(actor, indicator, **fields)
    return goals.goal_progress(actor, found, TODAY).done


def created_on(record, day):
    moment = timezone.make_aware(datetime(day.year, day.month, day.day, 22, 30))
    type(record).all_objects.filter(pk=record.pk).update(created_at=moment)


def test_only_diretoria_defines_goals(ana, make_member):
    admin = make_member("caio", "admin")
    with pytest.raises(PermissionDenied):
        goal(admin, Indicator.SALES)
    saved = goal(ana, Indicator.SALES)
    assert saved.created_by == ana
    with pytest.raises(PermissionDenied):
        goals.update_goal(admin, saved, saved.version, target=5)
    with pytest.raises(PermissionDenied):
        goals.archive_goal(admin, saved, saved.version, reason="não vale")
    with pytest.raises(PermissionDenied):
        goals.copy_month(admin, MARCH, APRIL)


@pytest.mark.parametrize("fields, message", [
    ({"target": 0}, "alvo maior que zero"),
    ({"start": date(2026, 3, 2)}, "início do período"),
    ({"kind": PeriodKind.QUARTER}, "início do período"),
    ({"sector": Sector.SOLAR}, "não tem filtro de setor"),
    ({"origin": "unknown"}, "Origem"),
])
def test_a_goal_that_makes_no_sense_is_refused(ana, fields, message):
    with pytest.raises(GoalError, match=message):
        goal(ana, Indicator.NEW_LEADS, **fields)


def test_the_same_goal_exists_once_and_only_live_ones_count(ana):
    first = goal(ana, Indicator.SALES)
    with pytest.raises(GoalError, match="já existe"):
        goal(ana, Indicator.SALES)
    goals.archive_goal(ana, first, first.version, reason="errada")
    goal(ana, Indicator.SALES)
    first.refresh_from_db()
    with pytest.raises(GoalError, match="já existe"):
        goals.restore_goal(ana, first, first.version)


def test_edit_archive_and_restore_guard_the_version(ana):
    saved = goal(ana, Indicator.SALES)
    seen = saved.version
    saved = goals.update_goal(ana, saved, seen, target=4)
    assert saved.target == 4
    with pytest.raises(StaleObject):
        goals.update_goal(ana, saved, seen, target=7)
    saved = goals.archive_goal(ana, saved, saved.version, reason="revista")
    assert saved.archived_by == ana and not Goal.objects.exists()
    with pytest.raises(GoalError, match="arquivada"):
        goals.update_goal(ana, saved, saved.version, target=9)
    assert not goals.restore_goal(ana, saved, saved.version).is_archived


def test_copy_month_skips_what_is_there_and_who_left(ana, edu, make_member):
    gone = make_member("leo")
    goal(ana, Indicator.SALES, target=3)
    goal(ana, Indicator.NEW_LEADS, target=20, member=edu)
    goal(ana, Indicator.CONTACTS, member=gone)
    goal(ana, Indicator.SALES, kind=PeriodKind.YEAR, start=date(2026, 1, 1))
    goal(ana, Indicator.SALES, start=APRIL, target=8)
    gone.active = False
    gone.save()

    copied = goals.copy_month(ana, MARCH, APRIL)

    assert [(g.indicator, g.member, g.target, g.period_start) for g in copied] == [
        (Indicator.NEW_LEADS, edu, 20, APRIL)]
    assert goals.copy_month(ana, MARCH, APRIL) == []


def test_goals_of_a_month_include_its_quarter_and_year_and_hide_receipts(ana, bia, edu):
    month = goal(ana, Indicator.SALES)
    quarter = goal(ana, Indicator.NEW_LEADS, kind=PeriodKind.QUARTER, start=date(2026, 1, 1))
    year = goal(ana, Indicator.CONTACTS, kind=PeriodKind.YEAR, start=date(2026, 1, 1))
    received = goal(ana, Indicator.VALUE_RECEIVED)
    goal(ana, Indicator.SALES, start=APRIL)

    assert set(goals.goals_in_month(edu, MARCH)) == {month, quarter, year}
    assert set(goals.goals_in_month(bia, MARCH)) == {month, quarter, year, received}
    with pytest.raises(PermissionDenied):
        goals.goal_progress(edu, received, TODAY)
    edu.active = False
    edu.save()
    with pytest.raises(PermissionDenied):
        goals.goals_in_month(edu, MARCH)


@pytest.mark.parametrize("today, expected", [
    (date(2026, 2, 27), 0),
    (date(2026, 3, 1), 0),   # Sunday, nothing expected yet
    (date(2026, 3, 13), 10),  # 10 of 22 business days
    (date(2026, 3, 15), 10),  # the weekend adds nothing
    (date(2026, 4, 1), 22),
])
def test_pace_uses_business_days(ana, today, expected):
    assert goals.goal_progress(ana, goal(ana, Indicator.SALES, target=22), today) == Progress(0, expected)


def test_new_leads_and_conversions(ana, edu):
    lead = make_lead(edu, origin=Origin.WEBSITE)
    converted = make_lead(ana)
    client = make_client(edu, lead=converted)
    direct = make_client(edu)  # registered directly: not a conversion
    old = make_lead(edu)
    archived = make_lead(edu)
    Lead.all_objects.filter(pk=archived.pk).update(archived_at=timezone.now())
    for record in (lead, converted, client, direct, archived):
        created_on(record, TODAY)
    created_on(old, date(2026, 2, 28))

    assert done(ana, Indicator.NEW_LEADS) == 2
    assert done(ana, Indicator.NEW_LEADS, member=edu) == 1
    assert done(ana, Indicator.NEW_LEADS, origin=Origin.WEBSITE) == 1
    assert done(ana, Indicator.CONVERSIONS) == 1
    assert done(ana, Indicator.CONVERSIONS, member=edu) == 1
    assert Client.objects.count() == 2


def contact(by, client, day, kind=ContactKind.CALL, team=(), quotes=(), **fields):
    saved = Contact.objects.create(**{"client": client, "kind": kind, "happens_on": day, "text": "Conversa",
                                      "registered_by": by, **fields})
    for member in team:
        ContactParticipant.objects.create(contact=saved, member=member)
    for quote in quotes:
        ContactQuote.objects.create(contact=saved, quote=quote)
    return saved


def test_contacts_follow_ups_visits_and_after_sales_meetings(ana, edu):
    quote, other = make_won_quote(ana), make_won_quote(ana)
    client = quote.client
    contact(ana, client, date(2026, 2, 20), quotes=[quote])  # first of the quote, before the period
    contact(edu, client, date(2026, 3, 2), quotes=[quote, other])  # follow-up, counted once
    contact(edu, client, date(2026, 3, 3), ContactKind.TECHNICAL_VISIT, team=[ana])
    contact(edu, client, date(2026, 3, 20), ContactKind.TECHNICAL_VISIT, team=[ana])  # only booked
    contact(edu, client, date(2026, 3, 4), ContactKind.MEETING, team=[ana, edu], area="posvenda")
    contact(edu, client, date(2026, 3, 5), area="posvenda")  # a call is not a meeting
    project = make_project(quote)
    delivery = contact(edu, client, date(2026, 3, 6), ContactKind.DELIVERY_MEETING, team=[edu], area="posvenda",
                       project=project, text="")  # booked, not held

    assert done(ana, Indicator.CONTACTS) == 4
    assert done(ana, Indicator.CONTACTS, member=edu) == 4
    assert done(ana, Indicator.FOLLOW_UPS) == 1
    assert done(ana, Indicator.TECHNICAL_VISITS, member=ana) == 1
    assert done(ana, Indicator.TECHNICAL_VISITS, member=edu) == 0
    assert done(ana, Indicator.AFTER_SALES_MEETINGS) == 1

    Contact.objects.filter(pk=delivery.pk).update(text="Entregue", satisfaction=Satisfaction.SATISFIED)
    assert done(ana, Indicator.AFTER_SALES_MEETINGS) == 2


def test_quotes_sales_and_projects(ana, edu):
    inside = date(2026, 3, 5)
    make_won_quote(ana, sent_on=inside, closed_on=inside, value=1_000)
    second = make_won_quote(edu, sent_on=inside, closed_on=date(2026, 4, 2), value=300)
    make_won_quote(ana, status=Status.CANCELLED, status_note="desistiu", closed_on=inside, sent_on=inside, value=50)
    make_project(second, status=ProjectStatus.DONE, completed_on=inside, technical_responsible=edu)

    assert done(ana, Indicator.QUOTES_SENT) == 3
    assert done(ana, Indicator.VALUE_SENT) == 1_350
    assert done(ana, Indicator.VALUE_SENT, member=edu) == 300
    assert done(ana, Indicator.SALES) == 1
    assert done(ana, Indicator.VALUE_WON, sector=Sector.SOLAR) == 1_000
    assert done(ana, Indicator.VALUE_WON, sector=Sector.POOL) == 0
    assert done(ana, Indicator.COMPLETED_PROJECTS, member=edu) == 1


def test_received_value_counts_payments_by_date_without_reversed_ones(ana, bia):
    quote = make_won_quote(ana)
    parcela = Installment.objects.create(quote=quote, method=PaymentMethod.PIX, value=900, due_date=TODAY)
    for value, day, reversed_on in ((100, date(2026, 3, 2), None), (200, date(2026, 2, 27), None),
                                    (400, date(2026, 3, 3), TODAY)):
        Payment.objects.create(installment=parcela, value=value, paid_on=day, method=PaymentMethod.PIX,
                               registered_by=bia, reversed_on=reversed_on,
                               reversed_by=bia if reversed_on else None)

    assert goals.goal_progress(bia, goal(ana, Indicator.VALUE_RECEIVED), TODAY).done == 100


def test_archiving_a_won_quote_or_its_project_only_hides_it(ana):
    sold = make_won_quote(ana, sent_on=date(2026, 3, 5))
    project = make_project(sold, status=ProjectStatus.DONE, completed_on=date(2026, 3, 12))
    installment = Installment.objects.create(quote=sold, method=PaymentMethod.PIX, value=sold.value,
                                             due_date=date(2026, 3, 12))
    Payment.objects.create(installment=installment, value=1_000, paid_on=date(2026, 3, 12),
                           method=PaymentMethod.PIX, registered_by=ana)
    # A cancelled sale and an archived quote never won stay out, with their projects.
    cancelled = make_won_quote(ana, status=Status.CANCELLED, status_note="desistiu", sent_on=None)
    dropped = make_project(cancelled, status=ProjectStatus.DONE, completed_on=date(2026, 3, 12))
    lost = make_won_quote(ana, status=Status.LOST, loss_class="price", sent_on=date(2026, 3, 5))
    for record in (sold, project, cancelled, dropped, lost):
        record.archive("limpeza")

    counted = {indicator: done(ana, indicator) for indicator in (
        Indicator.SALES, Indicator.VALUE_WON, Indicator.QUOTES_SENT, Indicator.VALUE_SENT,
        Indicator.VALUE_RECEIVED, Indicator.COMPLETED_PROJECTS)}

    assert list(counted.values()) == [1, sold.value, 1, sold.value, 1_000, 1]


def test_the_project_of_a_cancelled_sale_stays_out_after_winning_again(ana):
    quote = make_won_quote(ana)
    first = make_project(quote, status=ProjectStatus.DONE, completed_on=date(2026, 3, 12))
    first.archive("Venda cancelada: exemplo")
    make_project(quote)

    assert done(ana, Indicator.COMPLETED_PROJECTS) == 0


def test_what_is_listed_is_what_is_counted(ana, bia, edu):
    inside = date(2026, 3, 5)
    lead, converted = make_lead(edu), make_lead(ana)
    client = make_client(edu, lead=converted)
    for record in (lead, converted, client):
        created_on(record, inside)
    quote = make_won_quote(ana, sent_on=inside, closed_on=inside, value=1_000)
    make_won_quote(edu, sent_on=date(2026, 3, 9), closed_on=date(2026, 3, 9), value=300)
    contact(edu, quote.client, date(2026, 3, 2), quotes=[quote])
    contact(edu, quote.client, date(2026, 3, 3), ContactKind.TECHNICAL_VISIT, team=[ana, edu], quotes=[quote])
    contact(edu, quote.client, date(2026, 3, 4), ContactKind.MEETING, team=[ana, edu], area="posvenda")
    make_project(quote, status=ProjectStatus.DONE, completed_on=inside)
    parcela = Installment.objects.create(quote=quote, method=PaymentMethod.PIX, value=900, due_date=TODAY)
    for value in (100, 250):
        Payment.objects.create(installment=parcela, value=value, paid_on=inside, method=PaymentMethod.PIX,
                               registered_by=bia)

    for indicator in Indicator:
        found = goal(ana, indicator)
        progress = goals.goal_progress(bia, found, TODAY)
        counted = progress.done
        items = goals.goal_items(bia, found, TODAY)
        money = indicator in MONEY_INDICATORS
        assert counted > 0, indicator
        assert progress.records == len(items), indicator
        assert counted == (sum(item.value for item in items) if money else len(items)), indicator
        assert all((item.value is not None) == money and item.text for item in items), indicator
        days = [item.day for item in items]
        assert days == sorted(days, reverse=True), indicator


def test_items_name_the_record_and_follow_the_same_permission(ana, bia, edu):
    quote = make_won_quote(ana, sent_on=date(2026, 3, 5), value=1_000)
    sent = goal(ana, Indicator.VALUE_SENT)
    assert goals.goal_items(edu, sent, TODAY) == [
        goals.Item(date(2026, 3, 5), f"{quote.code} · Solar 6 kWp", 1_000)]
    with pytest.raises(PermissionDenied):
        goals.goal_items(edu, goal(ana, Indicator.VALUE_RECEIVED), TODAY)


@pytest.mark.parametrize("today, phase, gone, left", [
    (date(2026, 2, 27), "future", 0, 0),
    (date(2026, 3, 13), "current", 10 / 22, 13),  # today is still to be worked
    (date(2026, 3, 31), "current", 1, 1),
    (date(2026, 4, 1), "past", 1, 0),
])
def test_the_pace_of_a_period_in_business_days(ana, today, phase, gone, left):
    assert goals.goal_pace(goal(ana, Indicator.SALES), today) == goals.Pace(phase, gone, left)


def test_lists_of_goals_hide_receipts_and_archived_ones_are_for_diretoria(ana, bia, edu):
    sales = goal(ana, Indicator.SALES)
    received = goal(ana, Indicator.VALUE_RECEIVED, start=APRIL)
    goal(ana, Indicator.SALES, kind=PeriodKind.YEAR, start=date(2026, 1, 1))  # not monthly
    old = goal(ana, Indicator.VALUE_RECEIVED)
    goals.archive_goal(ana, old, old.version, reason="errada")

    assert set(goals.monthly_goals(edu, [MARCH, APRIL])) == {sales}
    assert set(goals.monthly_goals(bia, [MARCH, APRIL])) == {sales, received}
    board = goals.month_board(ana, MARCH, [MARCH, APRIL], TODAY)
    assert board.archived == [old] and set(board.monthly) == {sales, received}
    assert goals.month_board(bia, MARCH, [MARCH], TODAY).archived == []
    unseen = goals.month_board(edu, MARCH, [MARCH, APRIL], TODAY)
    assert unseen.monthly == [sales] and Indicator.VALUE_RECEIVED not in unseen.indicators
    assert set(unseen.progress) == {goal.pk for goal in [*unseen.goals, *unseen.monthly]}


def test_history_of_what_once_was_a_receipt_stays_restricted(ana, bia, edu):
    found = goal(ana, Indicator.VALUE_RECEIVED)
    assert goals.may_see_history(bia, found) and not goals.may_see_history(edu, found)
    found = goals.update_goal(ana, found, found.version, indicator=Indicator.VALUE_WON)
    assert not goals.may_see_history(edu, found)
    assert goals.may_see_history(edu, goal(ana, Indicator.SALES))
