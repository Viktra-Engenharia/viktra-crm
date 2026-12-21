"""The "Registrar contato" and "+ Tarefa" dialogs: one test per rule. The rules themselves are in test_services.py."""
import json
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.people import services as people_services
from apps.people.models import Lead
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import Quote
from apps.work import services
from apps.work.models import Contact, ContactKind, Task
from tests.conftest import PROFILES
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db

ROUTES = ["contact_new", "task_new"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def client_of_ana(login_as, ana):
    return login_as(ana)


@pytest.fixture
def lead(ana):
    return make_lead(ana, name="Carlos Teste")


def url(route, **target):
    query = "&".join(f"{name}={record.pk}" for name, record in target.items())
    return reverse(route) + (f"?{query}" if query else "")


def make_quote(member, client=None):
    client = client or make_client(member, name="Marina Exemplo")
    return Quote.objects.create(client=client, responsible=member, title="Sistema fotovoltaico", sector=Sector.SOLAR,
                                service_type=ServiceType.SOLAR_RESIDENTIAL,
                                origin=Origin.REFERRAL)


def later(days):
    return (timezone.localdate() + timedelta(days=days)).isoformat()


def contact_data(**fields):
    return {"kind": ContactKind.CALL, "happens_on": later(0), "text": "Vai mandar a conta de luz",
            "next_contact": later(3), "version": 1, **fields}


def task_data(member, **fields):
    return {"what": "Ligar de volta", "responsible": member.pk, "deadline": later(1), **fields}


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422
    return response.content.decode()


@pytest.mark.parametrize("profile", PROFILES)
@pytest.mark.parametrize("route", ROUTES)
def test_every_profile_opens_the_dialogs(login_as, make_member, profile, route):
    member = make_member("maria", profile=profile)
    assert login_as(member).get(url(route, lead=make_lead(member))).status_code == 200


@pytest.mark.parametrize("route", ROUTES)
def test_signed_out_gets_nothing(client, lead, ana, route):
    address = url(route, lead=lead)
    data = contact_data() if route == "contact_new" else task_data(ana)
    for response in (client.get(address), client.post(address, data)):
        assert response.status_code == 302 and response.url.startswith(reverse("login"))
    assert (Contact.objects.count(), Task.objects.count()) == (0, 0)


@pytest.mark.parametrize("route", ROUTES)
@pytest.mark.parametrize("query", ["?lead=999", "?lead=abc", "?client=999"])
def test_no_such_target_is_not_found(client_of_ana, lead, route, query):
    assert client_of_ana.get(reverse(route) + query).status_code == 404


def test_a_contact_needs_a_target(client_of_ana):
    assert client_of_ana.get(reverse("contact_new")).status_code == 404


@pytest.mark.parametrize("route", ROUTES)
def test_two_targets_are_not_found(client_of_ana, ana, lead, route):
    assert client_of_ana.get(url(route, lead=lead, client=make_client(ana))).status_code == 404


def test_contact_of_a_lead_moves_the_next_contact(client_of_ana, ana, lead):
    address = url("contact_new", lead=lead)
    html = client_of_ana.get(address).content.decode()
    assert "Carlos Teste" in html and f'value="{later(3)}"' in html
    assert ContactKind.DELIVERY_MEETING not in html and ContactKind.AFTER_SALES not in html
    assert saved(client_of_ana.post(address, contact_data())) == "Contato registrado."
    contact = Contact.objects.get()
    assert (contact.lead, contact.text, contact.registered_by) == (lead, "Vai mandar a conta de luz", ana)
    assert Lead.objects.get().next_contact.isoformat() == later(3)


def test_an_empty_next_contact_clears_it(client_of_ana, ana):
    lead = make_lead(ana, next_contact=timezone.localdate())
    saved(client_of_ana.post(url("contact_new", lead=lead), contact_data(next_contact="")))
    assert Lead.objects.get().next_contact is None


def test_a_refused_contact_keeps_what_was_typed_and_writes_nothing(client_of_ana, lead):
    address = url("contact_new", lead=lead)
    assert "Escreva o que foi conversado." in refused(client_of_ana.post(address, contact_data(text="")))
    html = refused(client_of_ana.post(address, contact_data(happens_on=later(2))))
    assert "não podem ter data no futuro" in html and "Vai mandar a conta de luz" in html
    assert Contact.objects.count() == 0
    assert Lead.objects.get().next_contact is None


def test_a_stale_lead_shows_the_stored_date_and_writes_nothing(client_of_ana, ana, lead):
    people_services.update_lead(ana, lead, lead.version, next_contact=timezone.localdate() + timedelta(days=10))
    address = url("contact_new", lead=lead)
    html = refused(client_of_ana.post(address, contact_data()))
    assert "Outra pessoa alterou este registro." in html and f'value="{later(10)}"' in html
    assert 'name="version" value="2"' in html and "Vai mandar a conta de luz" in html
    assert Contact.objects.count() == 0
    saved(client_of_ana.post(address, contact_data(version=2)))


def test_contact_of_a_client_and_of_a_quote(client_of_ana, ana):
    quote = make_quote(ana)
    address = url("contact_new", client=quote.client)
    assert "next_contact" not in client_of_ana.get(address).content.decode()
    saved(client_of_ana.post(address, contact_data(kind=ContactKind.AFTER_SALES)))
    saved(client_of_ana.post(url("contact_new", quote=quote), contact_data()))
    first, second = Contact.objects.order_by("pk")
    assert (first.client, first.lead, list(first.quotes.all())) == (quote.client, None, [])
    assert (second.client, list(second.quotes.all())) == (quote.client, [quote])


@pytest.mark.parametrize("route", ROUTES)
def test_a_lead_that_takes_no_more_records_says_why(client_of_ana, ana, lead, route):
    people_services.convert_lead(ana, lead, lead.version)
    address = url(route, lead=lead)
    assert "já virou o prospect PSP-001" in refused(client_of_ana.get(address))
    data = contact_data() if route == "contact_new" else task_data(ana)
    assert "já virou o prospect PSP-001" in refused(client_of_ana.post(address, data))
    assert (Contact.objects.count(), Task.objects.count()) == (0, 0)


def test_task_for_oneself_and_for_another(client_of_ana, make_member, ana, lead):
    bia = make_member("bia", name="Bia Exemplo")
    address = url("task_new", lead=lead)
    html = client_of_ana.get(address).content.decode()
    assert f'value="{later(1)}"' in html and f'<option value="{ana.pk}" selected>' in html
    assert saved(client_of_ana.post(address, task_data(ana))) == "Tarefa criada."
    assert saved(client_of_ana.post(address, task_data(bia))) == "Tarefa pedida a Bia Exemplo."
    assert [(t.lead, t.requested_by, t.responsible) for t in Task.objects.order_by("pk")] == [
        (lead, ana, ana), (lead, ana, bia)]


def test_task_of_a_client_and_of_a_quote_has_one_link(client_of_ana, ana):
    quote = make_quote(ana)
    saved(client_of_ana.post(url("task_new", client=quote.client), task_data(ana)))
    saved(client_of_ana.post(url("task_new", quote=quote), task_data(ana)))
    assert [(t.client, t.quote) for t in Task.objects.order_by("pk")] == [(quote.client, None), (None, quote)]


def test_a_refused_task_keeps_what_was_typed(client_of_ana, ana, lead):
    address = url("task_new", lead=lead)
    html = refused(client_of_ana.post(address, task_data(ana, deadline=later(-1))))
    assert "O prazo não pode ser antes de hoje." in html and "Ligar de volta" in html
    assert "Escreva o que precisa ser feito." in refused(client_of_ana.post(address, task_data(ana, what=" ")))
    assert Task.objects.count() == 0


def test_the_lead_row_has_the_buttons_and_its_open_tasks(client_of_ana, ana, lead):
    services.create_task(ana, what="Ligar de volta", responsible=ana, deadline=timezone.localdate(), lead=lead)
    done = services.create_task(ana, what="Já resolvida", responsible=ana, deadline=timezone.localdate(), lead=lead)
    services.complete_task(ana, done, done.version)
    html = client_of_ana.get(reverse("leads_rows")).content.decode()
    assert url("contact_new", lead=lead) in html and url("task_new", lead=lead) in html
    assert "Ligar de volta" in html and "Já resolvida" not in html

    people_services.archive_lead(ana, lead, lead.version, reason="Teste")
    html = client_of_ana.get(reverse("leads_rows"), {"archived": "only"}).content.decode()
    assert url("contact_new", lead=lead) not in html and url("task_new", lead=lead) not in html


def test_a_meeting_booked_ahead_shows_on_the_lead_row(client_of_ana, lead):
    saved(client_of_ana.post(url("contact_new", lead=lead),
                             contact_data(kind=ContactKind.MEETING, happens_on=later(5))))
    html = client_of_ana.get(reverse("leads_rows")).content.decode()
    day = (timezone.localdate() + timedelta(days=5)).strftime("%d/%m/%Y")
    assert f"Reunião marcada para {day}" in html
