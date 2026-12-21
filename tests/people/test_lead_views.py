"""The Leads screen: one test per rule. The rules themselves are in test_services.py."""
import json
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.people import services
from apps.people.models import Client, Lead
from apps.sales.catalogs import Origin
from apps.work import services as work_services
from tests.conftest import PROFILES
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db

ROUTES = ["leads", "leads_rows", "lead_new", "lead_edit", "lead_convert", "lead_history", "lead_archive",
          "lead_restore"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def client_of_ana(login_as, ana):
    return login_as(ana)


def url(route, lead=None):
    return reverse(route, args=[lead.pk] if lead else [])


def data(ana, **fields):
    return {"name": "Carlos Teste", "person_type": "individual", "phone": "(16) 90000-0001",
            "origin": Origin.INSTAGRAM, "responsible": ana.pk, **fields}


def saved(response):
    """The message of a successful save: the dialog closes and the list refreshes (apps/core/screens.py)."""
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422
    return response.content.decode()


def rows(client, **filters):
    response = client.get(url("leads_rows"), filters)
    assert response.status_code == 200
    return response.content.decode()


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_screen(login_as, make_member, profile):
    member = make_member("maria", profile=profile)
    client, lead = login_as(member), make_lead(member)
    for route in ["leads", "leads_rows"]:
        assert client.get(url(route)).status_code == 200
    for route in ["lead_new"]:
        assert client.get(url(route)).status_code == 200
    for route in ["lead_edit", "lead_convert", "lead_history", "lead_archive"]:
        assert client.get(url(route, lead)).status_code == 200


@pytest.mark.parametrize("route", ROUTES)
def test_signed_out_gets_nothing(client, ana, route):
    lead = make_lead(ana, name="Carlos Teste")
    address = url(route, None if route in ("leads", "leads_rows", "lead_new") else lead)
    for response in (client.get(address), client.post(address, {"version": 1})):
        assert response.status_code == 302 and response.url.startswith(reverse("login"))
    lead.refresh_from_db()
    assert (lead.version, Lead.all_objects.count()) == (1, 1)


def test_list_is_ordered_by_next_contact_and_counts_the_filtered(client_of_ana, ana):
    today = timezone.localdate()
    make_lead(ana, name="Depois Teste", next_contact=today + timedelta(days=5), city="Ibaté")
    make_lead(ana, name="Atrasada Teste", next_contact=today - timedelta(days=3), phone="(16) 97777-1234")
    make_lead(ana, name="Sem Data Teste", origin=Origin.EVENT)
    html = rows(client_of_ana)
    assert html.index("Sem Data Teste") < html.index("Atrasada Teste") < html.index("Depois Teste")
    assert "3 de 3" in html and "há 3 dias" in html and "em 5 dias" in html
    for filters, found in [({"q": "ibate"}, "Depois"), ({"q": "7771234"}, "Atrasada"),
                           ({"contact": "future"}, "Depois"), ({"contact": "none"}, "Sem Data"),
                           ({"origin": Origin.EVENT}, "Sem Data")]:
        html = rows(client_of_ana, **filters)
        assert "1 de 3" in html and f"{found} " in html, filters
    html = client_of_ana.get(url("leads"), {"q": "ibate"}).content.decode()
    assert 'value="ibate"' in html and "1 de 3" in html, "the filters survive a reload"


def test_last_contact_shows_what_already_happened(client_of_ana, ana):
    lead = make_lead(ana)
    today = timezone.localdate()
    work_services.record_contact(ana, lead=lead, kind="whatsapp", happens_on=today - timedelta(days=2),
                                 text="Pediu preço de boiler")
    html = rows(client_of_ana)
    assert "WhatsApp · há 2 dias" in html and "Pediu preço de boiler" in html


def test_create_closes_the_dialog_with_a_notice(client_of_ana, ana):
    response = client_of_ana.post(url("lead_new"), data(ana))
    lead = Lead.objects.get()
    assert saved(response) == f"Carlos Teste cadastrado como {lead.code}."
    assert (lead.name, lead.created_by, lead.responsible) == ("Carlos Teste", ana, ana)


def test_a_refused_form_comes_back_filled_with_the_message(client_of_ana, ana, make_member):
    html = refused(client_of_ana.post(url("lead_new"), data(ana, email="sem-arroba")))
    assert 'value="Carlos Teste"' in html and "e-mail" in html.lower()
    gone = make_member("caio", active=False)
    refused(client_of_ana.post(url("lead_new"), data(ana, responsible=gone.pk)))
    assert not Lead.all_objects.exists()


def test_possible_duplicate_is_warned_once_before_saving(client_of_ana, ana):
    prospect = make_client(ana, name="Carlos Prospect", phone="(16) 90000-0001")
    html = refused(client_of_ana.post(url("lead_new"), data(ana)))
    assert "Possível duplicado" in html and prospect.psp_code in html and "mesmo telefone" in html
    assert f'name="seen" value="{prospect.psp_code}"' in html
    assert not Lead.objects.exists()
    saved(client_of_ana.post(url("lead_new"), data(ana, seen=prospect.psp_code)))
    lead = Lead.objects.get()
    # Editing something else does not ask again; a new phone that collides does.
    saved(client_of_ana.post(url("lead_edit", lead), data(ana, city="Ibaté", version=lead.version)))
    make_lead(ana, name="Outra Pessoa", phone="(16) 98888-0002")
    html = refused(client_of_ana.post(url("lead_edit", lead), data(ana, phone="(16) 98888-0002",
                                                                   version=lead.version + 1)))
    assert "Outra Pessoa" in html


def test_a_stale_edit_shows_the_current_values_and_changes_nothing(client_of_ana, ana):
    lead = make_lead(ana, name="Carlos Teste")
    services.update_lead(ana, lead, lead.version, city="Ibaté")
    html = refused(client_of_ana.post(url("lead_edit", lead), data(ana, name="Carlos Antigo", version=1)))
    assert "Outra pessoa alterou este registro. Confira os dados e salve de novo." in html
    assert 'value="Ibaté"' in html and 'name="version" value="2"' in html and "Carlos Antigo" not in html
    lead.refresh_from_db()
    assert (lead.name, lead.version) == ("Carlos Teste", 2)


def test_convert_takes_the_lead_off_the_list(client_of_ana, ana):
    lead = make_lead(ana, name="Carlos Teste")
    assert lead.code in client_of_ana.get(url("lead_convert", lead)).content.decode()
    message = saved(client_of_ana.post(url("lead_convert", lead), {"version": 1}))
    prospect = Client.objects.get()
    assert message == f"{lead.code} virou o prospect {prospect.psp_code} e saiu da lista de Leads."
    assert "Carlos Teste" not in rows(client_of_ana)
    assert "já virou o prospect" in refused(client_of_ana.post(url("lead_convert", lead), {"version": 1}))
    assert "já virou o prospect" in refused(client_of_ana.get(url("lead_edit", lead)))
    assert Client.objects.count() == 1


def test_archive_asks_the_reason_and_restore_brings_it_back(client_of_ana, ana):
    lead = make_lead(ana, name="Carlos Teste")
    assert "motivo" in refused(client_of_ana.post(url("lead_archive", lead), {"version": 1, "reason": " "}))
    saved(client_of_ana.post(url("lead_archive", lead), {"version": 1, "reason": "Cadastro duplicado"}))
    assert "Carlos Teste" not in rows(client_of_ana)
    html = rows(client_of_ana, archived="only")
    assert "Carlos Teste" in html and "Desarquivar" in html and "Virar prospect" not in html
    assert "Outra pessoa alterou" in refused(client_of_ana.post(url("lead_restore", lead), {"version": 1}))
    saved(client_of_ana.post(url("lead_restore", lead), {"version": 2}))
    assert "Carlos Teste" in rows(client_of_ana)


def test_history_says_who_changed_what(client_of_ana, ana):
    lead = services.create_lead(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT)
    lead = services.update_lead(ana, lead, 1, city="Ibaté", next_contact=timezone.localdate())
    services.archive_lead(ana, lead, 2, reason="Sem retorno")
    html = client_of_ana.get(url("lead_history", lead)).content.decode()
    for text in ["Ana Exemplo", "Cidade", "Ibaté", "Próximo contato", f"{timezone.localdate():%d/%m/%Y}",
                 "Arquivado", "Sem retorno"]:
        assert text in html, text


def test_restoring_the_lead_of_someone_gone_asks_who_takes_over(client_of_ana, ana, make_member):
    bia = make_member("bia", name="Bia Exemplo")
    lead = services.archive_lead(ana, make_lead(bia), 1, reason="Sem retorno")
    bia.active = False
    bia.save()
    html = refused(client_of_ana.post(url("lead_restore", lead), {"version": 2}))
    assert "Escolha quem assume" in html and f'<option value="{ana.pk}">Ana Exemplo</option>' in html
    saved(client_of_ana.post(url("lead_restore", lead), {"version": 2, "responsible": ana.pk}))
    assert Lead.objects.get().responsible == ana


@pytest.mark.parametrize("route, field", [("lead_archive", "version"), ("lead_restore", "responsible")])
def test_a_forged_number_is_refused_not_a_crash(client_of_ana, ana, route, field):
    lead = make_lead(ana)
    response = client_of_ana.post(url(route, lead), {"reason": "Teste", field: "²"})
    assert response.status_code == 422
