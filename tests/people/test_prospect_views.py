"""The Prospects screen: one test per rule. The rules themselves are in test_services.py."""
import json
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.people import services
from apps.people.models import Client
from apps.sales import services as sales
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import LossClass, Stage, Temperature
from apps.work import services as work_services
from tests.conftest import PROFILES
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db

ROUTES = ["prospects", "prospects_rows", "prospect_new", "prospect_edit", "prospect_history"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def client_of_ana(login_as, ana):
    return login_as(ana)


def url(route, prospect=None):
    return reverse(route, args=[prospect.pk] if prospect else [])


def data(ana, **fields):
    return {"name": "Carlos Teste", "person_type": "individual", "phone": "(16) 90000-0001",
            "origin": Origin.REFERRAL, "responsible": ana.pk, **fields}


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422
    return response.content.decode()


def rows(client, **filters):
    response = client.get(url("prospects_rows"), filters)
    assert response.status_code == 200
    return response.content.decode()


def quote(actor, prospect, **fields):
    return sales.create_quote(actor, **{
        "title": "Solar 6 kWp", "sector": Sector.SOLAR, "service_type": ServiceType.SOLAR_RESIDENTIAL,
        "responsible": actor, "client": prospect, **fields})


def make_customer(ana, **fields):
    prospect = make_client(ana, **fields)
    services.ensure_client_code(ana, prospect)
    return prospect


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_screen(login_as, make_member, profile):
    member = make_member("maria", profile=profile)
    client, prospect = login_as(member), make_client(member)
    for route in ["prospects", "prospects_rows", "prospect_new"]:
        assert client.get(url(route)).status_code == 200
    for route in ["prospect_edit", "prospect_history"]:
        assert client.get(url(route, prospect)).status_code == 200


@pytest.mark.parametrize("route", ROUTES)
def test_signed_out_gets_nothing(client, ana, route):
    prospect = make_client(ana)
    address = url(route, prospect if route in ("prospect_edit", "prospect_history") else None)
    for response in (client.get(address), client.post(address, {"version": 1})):
        assert response.status_code == 302 and response.url.startswith(reverse("login"))
    prospect.refresh_from_db()
    assert (prospect.version, Client.all_objects.count()) == (1, 1)


def test_the_menu_links_the_screen(client_of_ana):
    html = client_of_ana.get(url("prospects")).content.decode()
    assert f'href="{url("prospects")}" class=" on"' in html


def test_list_has_prospects_and_clients_ordered_by_name_without_archived(client_of_ana, ana):
    make_client(ana, name="Zeca Teste")
    customer = make_customer(ana, name="Álvaro Teste", person_type="company", city="Ibaté")
    make_client(ana, name="Marina Teste").archive("Teste")
    html = rows(client_of_ana)
    assert html.index("Álvaro Teste") < html.index("Zeca Teste") and "Marina Teste" not in html
    customer.refresh_from_db()
    assert "2 de 2" in html and html.count("Já é cliente") == 1
    assert customer.psp_code in html and customer.cli_code in html and "PJ · Indicação" in html


def test_every_filter_narrows_the_list(client_of_ana, ana, make_member):
    bia = make_member("bia", name="Bia Exemplo")
    first = make_client(ana, name="Primeira Teste", city="Ibaté", phone="(16) 97777-1234")
    make_customer(bia, name="Segunda Teste", origin=Origin.EVENT, email="segunda@exemplo.test")
    quote(ana, first)
    first.refresh_from_db()
    for filters, found in [
            ({"q": "ibate"}, "Primeira"), ({"q": "7771234"}, "Primeira"), ({"q": first.psp_code}, "Primeira"),
            ({"q": "segunda@"}, "Segunda"), ({"q": "cli-"}, "Segunda"), ({"status": "cli"}, "Segunda"),
            ({"status": "psp"}, "Primeira"), ({"responsible": bia.pk}, "Segunda"),
            ({"origin": Origin.EVENT}, "Segunda"), ({"quote": "with"}, "Primeira"),
            ({"quote": "without"}, "Segunda")]:
        html = rows(client_of_ana, **filters)
        assert "1 de 2" in html and f"{found} Teste" in html, filters
    html = client_of_ana.get(url("prospects"), {"q": "ibate"}).content.decode()
    assert 'value="ibate"' in html and "1 de 2" in html, "the filters survive a reload"


def test_open_quotes_are_counted_and_added_up_with_their_temperatures(client_of_ana, ana):
    prospect = make_client(ana)
    quote(ana, prospect, value=1_000_000, stage=Stage.NEGOTIATING, temperature=Temperature.HOT,
          sent_on=timezone.localdate())
    quote(ana, prospect, value=250_050)
    lost = quote(ana, prospect, value=999_900)
    sales.lose_quote(ana, lost, lost.version, loss_class=LossClass.PRICE)
    html = rows(client_of_ana)
    assert "2 · R$\xa012.500,50" in html and "Quente" in html
    assert "perdido" not in html.lower(), "one quote still open: the prospect is not lost"


def test_frozen_and_lost_prospects_are_tagged(client_of_ana, ana):
    frozen, lost = make_client(ana, name="Fria Teste"), make_client(ana, name="Outra Teste")
    one = quote(ana, frozen)
    sales.freeze_quote(ana, one, one.version, resume_on=timezone.localdate() + timedelta(days=30))
    two = quote(ana, lost)
    sales.lose_quote(ana, two, two.version, loss_class=LossClass.PRICE)
    html = rows(client_of_ana)
    assert ">Congelado<" in html and ">Perdido<" in html


def test_last_contact_ignores_what_is_still_booked(client_of_ana, ana):
    prospect = make_client(ana)
    today = timezone.localdate()
    work_services.record_contact(ana, client=prospect, kind="whatsapp", happens_on=today - timedelta(days=2),
                                 text="Pediu preço")
    work_services.record_contact(ana, client=prospect, kind="meeting", happens_on=today + timedelta(days=4))
    html = rows(client_of_ana)
    assert "há 2 dias" in html and "em 4 dias" not in html


def test_each_row_offers_its_actions(client_of_ana, ana):
    prospect = make_client(ana)
    html = rows(client_of_ana)
    for address in [url("prospect_edit", prospect), url("prospect_history", prospect),
                    f'{reverse("contact_new")}?client={prospect.pk}', f'{reverse("task_new")}?client={prospect.pk}']:
        assert address in html, address


def test_create_closes_the_dialog_with_a_notice(client_of_ana, ana):
    message = saved(client_of_ana.post(url("prospect_new"), data(ana, document="000.000.000-00")))
    prospect = Client.objects.get()
    assert message == f"Carlos Teste cadastrado como {prospect.psp_code}."
    assert (prospect.name, prospect.document, prospect.created_by) == ("Carlos Teste", "000.000.000-00", ana)


def test_a_refused_form_comes_back_filled_with_the_message(client_of_ana, ana, make_member):
    html = refused(client_of_ana.post(url("prospect_new"), data(ana, email="sem-arroba")))
    assert 'value="Carlos Teste"' in html
    gone = make_member("caio", active=False)
    refused(client_of_ana.post(url("prospect_new"), data(ana, responsible=gone.pk)))
    assert not Client.all_objects.exists()


def test_possible_duplicate_is_warned_once_before_saving(client_of_ana, ana):
    lead = make_lead(ana, name="Carlos Lead", phone="(16) 90000-0001")
    html = refused(client_of_ana.post(url("prospect_new"), data(ana)))
    assert "Possível duplicado" in html and lead.code in html and "mesmo telefone" in html
    assert not Client.objects.exists()
    saved(client_of_ana.post(url("prospect_new"), data(ana, seen=lead.code)))
    prospect = Client.objects.get()
    # Editing something else does not ask again, and the record is never a duplicate of itself.
    saved(client_of_ana.post(url("prospect_edit", prospect), data(ana, city="Ibaté", version=prospect.version)))
    make_client(ana, name="Outra Pessoa", phone="(16) 98888-0002")
    html = refused(client_of_ana.post(url("prospect_edit", prospect),
                                      data(ana, phone="(16) 98888-0002", version=prospect.version + 1)))
    assert "Outra Pessoa" in html and f'<span class="code">{prospect.psp_code}</span>' not in html


def test_a_stale_edit_shows_the_current_values_and_changes_nothing(client_of_ana, ana):
    prospect = make_client(ana, name="Carlos Teste")
    services.update_prospect(ana, prospect, prospect.version, city="Ibaté")
    html = refused(client_of_ana.post(url("prospect_edit", prospect), data(ana, name="Carlos Antigo", version=1)))
    assert "Outra pessoa alterou este registro. Confira os dados e salve de novo." in html
    assert 'value="Ibaté"' in html and 'name="version" value="2"' in html and "Carlos Antigo" not in html
    prospect.refresh_from_db()
    assert (prospect.name, prospect.version) == ("Carlos Teste", 2)


def test_an_archived_prospect_takes_no_edit(client_of_ana, ana):
    prospect = make_client(ana)
    prospect.archive("Teste")
    assert "arquivado" in refused(client_of_ana.get(url("prospect_edit", prospect)))


def test_history_says_who_changed_what(client_of_ana, ana):
    prospect = services.create_prospect(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT)
    services.update_prospect(ana, prospect, 1, city="Ibaté", address="Rua Exemplo, 1")
    html = client_of_ana.get(url("prospect_history", prospect)).content.decode()
    for text in ["Ana Exemplo", "Cidade", "Ibaté", "Endereço", "Rua Exemplo, 1"]:
        assert text in html, text
