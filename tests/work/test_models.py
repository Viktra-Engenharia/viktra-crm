"""Contacts and tasks: codes and the rules the database enforces (system design §3, §4.1, §4.5)."""
from datetime import date

import pytest
from django.utils import timezone

from apps.work.models import Contact, ContactKind, ContactParticipant, ContactQuote, Satisfaction, Task, TaskStatus
from tests.people.factories import make_client, make_lead
from tests.projects.factories import assert_refused, make_project, make_won_quote

pytestmark = pytest.mark.django_db

DAY = date(2026, 3, 10)


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def quote(ana):
    return make_won_quote(ana)


@pytest.fixture
def project(quote):
    return make_project(quote)


@pytest.fixture
def make_contact(ana, quote):
    def make(**fields):
        return Contact.objects.create(**{
            "client": quote.client, "kind": ContactKind.CALL, "happens_on": DAY, "text": "Conversa de exemplo",
            "registered_by": ana, **fields})
    return make


@pytest.fixture
def make_task(ana):
    def make(**fields):
        return Task.objects.create(**{"what": "Tarefa de exemplo", "requested_by": ana, "responsible": ana,
                                      "deadline": DAY, **fields})
    return make


def test_contact_code_is_numbered_inside_its_parent(ana, make_contact):
    prospect, lead = make_client(ana), make_lead(ana)
    assert [make_contact(client=prospect).code, make_contact(client=prospect).code] == [
        f"{prospect.psp_code}/C1", f"{prospect.psp_code}/C2"]
    assert make_contact(client=None, lead=lead).code == f"{lead.code}/C1"
    prospect.cli_code = "CLI-900"
    assert make_contact(client=prospect).code == "CLI-900/C1"


DELIVERY = {"kind": ContactKind.DELIVERY_MEETING}


@pytest.mark.parametrize("changes, constraint", [
    ({"code": "X/C1"}, "code"),
    ({"client": None}, "work_contact_of_lead_or_client"),
    ({"kind": "other_thing"}, "work_contact_kind_valid"),
    ({"area": "other"}, "work_contact_area_valid"),
    ({"text": ""}, "work_contact_text_unless_meeting"),
    ({"satisfaction": Satisfaction.SATISFIED}, "work_contact_satisfaction_only_in_delivery"),
    (DELIVERY, "work_contact_delivery_has_project"),
])
def test_contact_rules(make_contact, changes, constraint):
    make_contact(code="X/C1")
    assert_refused(constraint, make_contact(), **changes)


def test_contact_area_starts_as_comercial(make_contact):
    assert make_contact().area == "comercial"
    assert make_contact(area="posvenda").area == "posvenda"


def test_delivery_meeting_rules(make_contact, project):
    held = make_contact(**DELIVERY, project=project, satisfaction=Satisfaction.SATISFIED)
    open_one = make_contact(**DELIVERY, project=project, text="")
    assert_refused("work_contact_satisfaction_valid", held, satisfaction="other")
    assert_refused("work_contact_held_delivery_has_notes", held, text="")
    assert_refused("work_contact_one_open_delivery", held, satisfaction="")
    assert open_one.pk


def test_project_link_needs_a_client(ana, make_contact, project):
    contact = make_contact(client=None, lead=make_lead(ana))
    assert_refused("work_contact_project_needs_client", contact, project=project)


def test_contact_people_and_quotes_are_linked_once(ana, quote, make_contact):
    contact = make_contact()
    contact.team.add(ana, through_defaults={})
    contact.quotes.add(quote, through_defaults={})
    other = ContactParticipant.objects.create(contact=make_contact(), member=ana)
    assert_refused("work_participant_once", other, contact=contact)
    other = ContactQuote.objects.create(contact=make_contact(), quote=quote)
    assert_refused("work_contact_quote_once", other, contact=contact)


def test_valid_tasks_are_accepted(make_task, quote, project, make_contact):
    make_task()
    make_task(quote=quote, contact=make_contact())
    make_task(project=project, status=TaskStatus.DONE, done_at=timezone.now(), done_by=project.quote.responsible)
    assert Task.objects.count() == 3


@pytest.mark.parametrize("changes, constraint", [
    ({"what": ""}, "work_task_has_what"),
    ({"status": "other"}, "work_task_status_valid"),
    ({"status": TaskStatus.DONE}, "work_task_done_matches_status"),
])
def test_task_rules(make_task, changes, constraint):
    assert_refused(constraint, make_task(), **changes)


def test_task_has_at_most_one_link(make_task, quote):
    assert_refused("work_task_one_link", make_task(quote=quote), client=quote.client)
