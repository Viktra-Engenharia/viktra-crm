"""Rules of contacts, tasks and Retomar contato (system design §4.1, §4.4 and §4.6)."""
from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.people import services as people
from apps.projects import services as projects
from apps.projects.models import NoticeKind
from apps.sales.models import LossClass, Quote, Stage, Temperature
from apps.sales.models import Status as QuoteStatus
from apps.work import services
from apps.work.models import Contact, ContactKind, Task, TaskStatus
from apps.work.services import WorkError
from tests.people.factories import make_client, make_lead
from tests.projects.factories import make_won_quote

pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


def days(number):
    return today() + timedelta(days=number)


def fresh(record):
    return type(record)._base_manager.get(pk=record.pk)


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def bia(make_member):
    return make_member("bia")


@pytest.fixture
def quote(ana):
    return make_won_quote(ana)


@pytest.fixture
def project(ana, quote):
    return projects.create_project(ana, quote)


def call(actor, client, **fields):
    return services.record_contact(actor, **{"kind": ContactKind.CALL, "happens_on": today(), "client": client,
                                             "text": "Conversa de exemplo", **fields})


def ask(actor, responsible, **fields):
    return services.create_task(actor, **{"what": "Tarefa de exemplo", "responsible": responsible,
                                          "deadline": days(1), **fields})


# --- contacts ---

def test_a_contact_keeps_who_recorded_it_the_team_and_the_quotes(ana, bia, quote):
    contact = call(ana, quote.client, team=[bia], quotes=[quote])
    assert (contact.registered_by, contact.created_by) == (ana, ana)
    assert list(contact.team.all()) == [bia]
    assert list(contact.quotes.all()) == [quote]


@pytest.mark.parametrize("fields, message", [
    ({"text": "  "}, "o que foi conversado"),
    ({"happens_on": days(1)}, "futuro"),
    ({"kind": ContactKind.DELIVERY_MEETING}, "no projeto"),
    ({"client": None}, "lead ou o prospect"),
])
def test_contact_refusals(ana, quote, fields, message):
    with pytest.raises(WorkError, match=message):
        call(ana, fields.pop("client", quote.client), **fields)
    assert not Contact.objects.exists()


def test_only_meetings_may_be_future_and_without_notes(ana, quote):
    assert call(ana, quote.client, kind=ContactKind.MEETING, happens_on=days(3), text="").pk


def test_contact_quotes_and_project_belong_to_the_same_prospect(ana, quote, project):
    other = make_client(ana)
    with pytest.raises(WorkError, match="mesmo prospect"):
        call(ana, other, quotes=[quote])
    with pytest.raises(WorkError, match="mesmo prospect"):
        call(ana, other, project=project)


def test_contact_on_an_archived_project_is_refused(ana, quote, project):
    project.archive("Venda cancelada")
    with pytest.raises(WorkError, match="arquivado"):
        call(ana, quote.client, project=project)


def test_a_contact_resolves_only_the_shown_notices_its_author_sees(ana, quote, project):
    sale = projects.pending_notices(ana).get()
    later = projects.raise_notice(ana, project, NoticeKind.SCHEDULING, "Instalação agendada")
    hidden = projects.raise_notice(ana, project, NoticeKind.BILLING, "Cobrança registrada")
    call(ana, quote.client, project=project, seen_notices=[sale, hidden])
    assert fresh(sale).resolved_by == ana
    assert fresh(later).resolved_at is None
    assert fresh(hidden).resolved_at is None


def test_a_meeting_still_ahead_resolves_nothing(ana, quote, project):
    sale = projects.pending_notices(ana).get()
    call(ana, quote.client, kind=ContactKind.MEETING, happens_on=days(2), text="", seen_notices=[sale])
    assert fresh(sale).resolved_at is None


def test_editing_a_contact_changes_team_and_quotes_and_refuses_a_stale_screen(ana, bia, quote):
    contact = call(ana, quote.client, team=[ana], quotes=[quote])
    edited = services.update_contact(bia, contact, contact.version, text="Outro texto", team=[bia], quotes=[])
    assert (edited.text, list(edited.team.all()), list(edited.quotes.all())) == ("Outro texto", [bia], [])
    assert edited.updated_by == bia
    with pytest.raises(StaleObject):
        services.update_contact(ana, contact, contact.version, text="Texto velho")


def test_a_contact_is_archived_with_a_reason_and_restored(ana, quote):
    contact = call(ana, quote.client)
    with pytest.raises(WorkError, match="motivo"):
        services.archive_contact(ana, contact, contact.version, reason=" ")
    archived = services.archive_contact(ana, contact, contact.version, reason="Repetido")
    assert not Contact.objects.exists()
    services.restore_contact(ana, archived, archived.version)
    assert Contact.objects.get() == contact


def test_converting_a_lead_carries_its_contacts_and_tasks(ana):
    lead = make_lead(ana)
    contact = services.record_contact(ana, kind=ContactKind.CALL, happens_on=today(), lead=lead, text="Primeira")
    task = ask(ana, ana, lead=lead)
    client = people.convert_lead(ana, lead, lead.version)
    contact, task = fresh(contact), fresh(task)
    assert (contact.lead, contact.client, contact.code) == (None, client, f"{lead.code}/C1")
    assert (task.lead, task.client) == (None, client)
    with pytest.raises(WorkError, match="virou o prospect"):
        services.record_contact(ana, kind=ContactKind.CALL, happens_on=today(), lead=lead, text="Tarde")


# --- tasks ---

@pytest.mark.parametrize("fields, message", [
    ({"what": " "}, "precisa ser feito"),
    ({"deadline": days(-1)}, "antes de hoje"),
])
def test_task_refusals(ana, fields, message):
    with pytest.raises(WorkError, match=message):
        ask(ana, ana, **fields)


def test_task_has_one_link_and_an_active_responsible(ana, quote, make_member):
    with pytest.raises(WorkError, match="um registro"):
        ask(ana, ana, client=quote.client, quote=quote)
    with pytest.raises(WorkError, match="pessoa ativa"):
        ask(ana, make_member("caio", active=False))


def test_task_lifecycle(ana, bia):
    task = ask(ana, bia)
    assert (task.requested_by, task.status, task.seen_by_responsible) == (ana, TaskStatus.TODO, False)
    task = services.start_task(bia, task, task.version)
    task = services.complete_task(bia, task, task.version)
    assert (task.status, task.done_by, task.seen_by_requester) == (TaskStatus.DONE, bia, False)
    assert list(services.tasks_requested_by(ana)) == [task]
    with pytest.raises(WorkError, match="Só quem pediu"):
        services.acknowledge_task(bia, task, task.version)
    task = services.acknowledge_task(ana, task, task.version)
    assert not services.tasks_requested_by(ana)
    with pytest.raises(WorkError, match="motivo"):
        services.reopen_task(ana, task, task.version, reason="")
    task = services.reopen_task(ana, task, task.version, reason="Faltou um anexo")
    assert (task.status, task.done_at, task.seen_by_responsible) == (TaskStatus.TODO, None, False)


def test_a_stale_task_screen_is_refused(ana, bia):
    task = ask(ana, bia)
    services.start_task(bia, task, task.version)
    with pytest.raises(StaleObject):
        services.complete_task(ana, task, task.version)


def test_passing_a_task_on(ana, bia):
    task = ask(ana, ana)
    with pytest.raises(WorkError, match="outra pessoa ou outro prazo"):
        services.reassign_task(ana, task, task.version, responsible=ana, deadline=task.deadline)
    task = services.start_task(ana, task, task.version)
    task = services.reassign_task(ana, task, task.version, responsible=bia, deadline=task.deadline)
    assert (task.responsible, task.status, task.seen_by_responsible) == (bia, TaskStatus.TODO, False)


def test_hoje_marks_new_tasks_as_seen_and_counts_what_needs_attention(ana, bia):
    new = ask(ana, bia)
    late = ask(ana, bia)
    Task.objects.filter(pk=late.pk).update(deadline=days(-1), seen_by_responsible=True)
    done = ask(bia, ana)
    services.complete_task(ana, done, done.version)
    assert services.task_alert_count(bia) == 3
    assert services.task_alert_count(ana) == 1  # the late one ana asked for
    assert services.mark_new_tasks_seen(bia) == [new.pk]
    assert services.task_alert_count(bia) == 2
    assert [task.pk for task in services.tasks_for(bia)] == [late.pk, new.pk]


def test_an_archived_task_leaves_the_lists_until_restored(ana):
    task = ask(ana, ana)
    task = services.archive_task(ana, task, task.version, reason="Não precisa mais")
    assert not services.tasks_for(ana)
    with pytest.raises(WorkError, match="arquivada"):
        services.complete_task(ana, task, task.version)
    services.restore_task(ana, task, task.version)
    assert services.tasks_for(ana).count() == 1


def test_edit_an_open_task_keeping_an_overdue_deadline(ana):
    task = ask(ana, ana)
    Task.objects.filter(pk=task.pk).update(deadline=days(-2))
    task = services.update_task(ana, fresh(task), task.version, what="Outro texto", deadline=days(-2))
    assert (task.what, task.deadline) == ("Outro texto", days(-2))
    with pytest.raises(WorkError, match="antes de hoje"):
        services.update_task(ana, task, task.version, what="Outro texto", deadline=days(-1))
    with pytest.raises(WorkError, match="precisa ser feito"):
        services.update_task(ana, task, task.version, what="  ", deadline=days(1))
    task = services.complete_task(ana, task, task.version)
    with pytest.raises(WorkError, match="Reabra"):
        services.update_task(ana, task, task.version, what="Depois de feita", deadline=days(1))


# --- Retomar contato (§4.4) ---

def test_leads_due_are_the_persons_own_up_to_today(ana, bia):
    due = make_lead(ana, next_contact=today())
    make_lead(ana, next_contact=days(1))
    make_lead(bia, next_contact=today())
    assert services.follow_ups_due(ana, today()).leads == (due,)


@pytest.mark.parametrize("status, closed_on", [(QuoteStatus.FROZEN, None), (QuoteStatus.LOST, days(-30))])
def test_paused_prospects_stay_until_a_contact_from_the_resume_date_on(ana, status, closed_on):
    loss = {"loss_class": LossClass.PRICE} if status == QuoteStatus.LOST else {}
    quote = make_won_quote(ana, status=status, closed_on=closed_on, resume_on=days(-2), **loss)
    call(ana, quote.client, happens_on=days(-3))
    assert services.follow_ups_due(ana, today()).prospects == (quote.client,)
    call(ana, quote.client, happens_on=days(-2))
    assert services.follow_ups_due(ana, today()).prospects == ()


def test_quotes_sent_over_seven_days_ago_without_a_contact_since(ana):
    def sent(ago):
        return make_won_quote(ana, status=QuoteStatus.OPEN, closed_on=None, stage=Stage.NEGOTIATING,
                              temperature=Temperature.WARM, sent_on=days(-ago))
    quiet, recent = sent(8), sent(7)
    assert services.follow_ups_due(ana, today()).quotes == (quiet,)
    call(ana, quiet.client, quotes=[quiet])
    assert services.follow_ups_due(ana, today()).quotes == ()


# --- review findings ---

def test_the_latest_due_resume_date_counts(ana):
    first = make_won_quote(ana, status=QuoteStatus.FROZEN, closed_on=None, resume_on=days(-10))
    make_won_quote(ana, status=QuoteStatus.FROZEN, closed_on=None, resume_on=today())
    Quote.objects.exclude(pk=first.pk).update(client=first.client, site=first.site)
    call(ana, first.client, happens_on=days(-5))
    assert services.follow_ups_due(ana, today()).prospects == (first.client,)


@pytest.mark.parametrize("link", ["lead", "client", "quote", "project"])
def test_no_task_for_an_archived_record(ana, project, link):
    record = {"lead": lambda: make_lead(ana), "client": lambda: project.quote.client,
              "quote": lambda: project.quote, "project": lambda: project}[link]()
    record.archive("Teste")
    with pytest.raises(WorkError, match="arquivad"):
        ask(ana, ana, **{link: record})


def test_a_hidden_sale_keeps_a_prospect_out_of_retomar_contato_as_lost(ana):
    sold = make_won_quote(ana)
    lost = make_won_quote(ana, status=QuoteStatus.LOST, closed_on=days(-30), resume_on=days(-2),
                          loss_class=LossClass.PRICE)
    Quote.objects.filter(pk=lost.pk).update(client=sold.client, site=sold.site)
    sold.archive("Lançado em duplicidade")
    assert services.follow_ups_due(ana, today()).prospects == ()


def test_retomar_contato_does_not_query_once_per_paused_prospect(ana, django_assert_num_queries):
    def paused():
        make_won_quote(ana, status=QuoteStatus.FROZEN, closed_on=None, resume_on=days(-2))

    paused()
    with CaptureQueriesContext(connection) as one:
        services.follow_ups_due(ana, today())
    paused()
    paused()
    with django_assert_num_queries(len(one)):
        assert len(services.follow_ups_due(ana, today()).prospects) == 3
