"""The Orçamentos list: one test per rule. The rules of the quotes themselves are in test_services.py."""
import json
import re
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.money import services as money
from apps.money.models import Installment
from apps.people import services as people
from apps.people.models import Client, Lead
from apps.sales import services
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import Priority, Quote, Stage, Temperature
from apps.sites.models import Site, SiteType
from tests.conftest import PROFILES
from tests.people.factories import make_client, make_lead
from tests.projects.factories import make_won_quote

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


@pytest.fixture
def prospect(ana):
    return make_client(ana, name="Carlos Teste")


def today():
    return timezone.localdate()


def url(route, record=None):
    return reverse(route, args=[record.pk] if record else [])


def make_quote(actor, client, **fields):
    return services.create_quote(actor, **{
        "client": client, "title": "Solar 6 kWp", "sector": Sector.SOLAR,
        "service_type": ServiceType.SOLAR_RESIDENTIAL, "responsible": actor, **fields})


def make_site(client, address="Rua Exemplo, 1"):
    return Site.objects.create(client=client, site_type=SiteType.RESIDENTIAL, address=address,
                               city="Cidade Exemplo")


def saved(response):
    """The message of a successful save: the dialog closes and the list refreshes (apps/core/screens.py)."""
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422, response.content.decode()
    return response.content.decode()


def created(web, response):
    """The message on the page of the new quote, where the browser is sent."""
    assert response.status_code == 204, response.content.decode()
    address = response["HX-Redirect"]
    assert address == url("orcamento", Quote.objects.latest("pk"))
    return re.search(r'role="status">([^<]*criado[^<]*)<', page(web.get(address)))[1]


def page(response):
    assert response.status_code == 200
    return response.content.decode().replace("\xa0", " ")


def rows(client, **params):
    return page(client.get(url("orcamentos_rows"), params))


def codes(html):
    """The quotes on screen, in order."""
    return list(dict.fromkeys(re.findall(r">(ORC-\d+)<", html)))


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_screen_and_its_dialogs(login_as, make_member, profile):
    member = make_member("maria", profile=profile)
    client, quote = login_as(member), make_quote(member, make_client(member))
    for route in ["orcamentos", "orcamentos_rows", "orcamentos_tabs"]:
        for tab in ["", "kanban", "ganhos"]:
            assert client.get(url(route), {"aba": tab}).status_code == 200
    for route in ["quote_new", "quote_new_sites"]:
        assert client.get(url(route)).status_code == 200
    assert client.get(url("quote_move", quote)).status_code == 200


def test_signed_out_gets_nothing(client, ana, prospect):
    quote = make_quote(ana, prospect)
    for address in [url("orcamentos"), url("orcamentos_rows"), url("quote_new"), url("quote_move", quote)]:
        for response in (client.get(address), client.post(address, {"version": 1, "stage": Stage.AWAITING_INFO})):
            assert response.status_code == 302 and response.url.startswith(reverse("login"))
    assert (Quote.objects.get().stage, Quote.objects.count()) == (Stage.NEW, 1)


def test_list_is_by_stage_then_value_and_filters_add_up(web, ana, make_member, prospect):
    bia = make_member("bia", name="Bia Exemplo")
    customer = make_won_quote(ana).client
    Client.objects.filter(pk=customer.pk).update(cli_code="CLI-001", name="Marina Exemplo")
    Quote.all_objects.all().delete()
    small = make_quote(ana, prospect, value=100_00)
    large = make_quote(ana, prospect, value=900_00, title="Boiler", sector=Sector.CLIMATE,
                       service_type=ServiceType.BOILER, priority=Priority.HIGH)
    talking = make_quote(bia, customer, value=5_000_00, stage=Stage.NEGOTIATING, temperature=Temperature.HOT,
                         sent_on=today(), site=make_site(customer, "Sítio das Flores"))
    services.freeze_quote(ana, make_quote(ana, prospect), 1, resume_on=today())

    html = page(web.get(url("orcamentos")))
    assert codes(html) == [large.code, small.code, talking.code]
    assert "3 de 3" in html and "R$ 900,00" in html
    assert f'href="/orcamentos/{large.pk}"' in html and "Já é cliente" in html
    for dialog in ("contact_new", "task_new"):
        assert f'{url(dialog)}?quote={large.pk}' in html
    assert f'{url("leads")}?aba=congelados' in html and "estão em Leads (1)" in html

    for filters, found in [({"q": "sitio das"}, [talking]), ({"q": "boiler"}, [large]),
                           ({"responsible": bia.pk}, [talking]), ({"sector": Sector.CLIMATE}, [large]),
                           ({"priority": Priority.HIGH}, [large]), ({"temperature": Temperature.HOT}, [talking]),
                           ({"who": "cli"}, [talking]), ({"who": "psp", "sector": Sector.SOLAR}, [small])]:
        html = rows(web, **filters)
        assert codes(html) == [quote.code for quote in found], filters
        assert f"{len(found)} de 3" in html


def test_kanban_has_one_column_per_stage_with_count_and_sum(web, ana, prospect):
    make_quote(ana, prospect, value=100_00, stage=Stage.AWAITING_INFO)
    make_quote(ana, prospect, value=250_50, stage=Stage.AWAITING_INFO)
    html = rows(web, aba="kanban")
    columns = html.split('class="col"')[1:]
    assert len(columns) == len(Stage)
    for column, stage in zip(columns, Stage):
        assert stage.label in column
    assert "R$ 350,50" in columns[1] and len(codes(columns[1])) == 2
    assert "R$ 0,00" in columns[0] and not codes(columns[0])


def test_won_quotes_total_and_receipts_are_only_for_who_collects(login_as, make_member, ana):
    bia = make_member("bia", "cobranca")
    quote = make_won_quote(ana, value=1_000_00)
    late = Installment.objects.create(quote=quote, method="pix", value=600_00,
                                      due_date=today() - timedelta(days=2))
    Installment.objects.create(quote=quote, method="pix", value=400_00, due_date=today() + timedelta(days=30))
    money.register_payment(bia, late, late.version, value=100_00, paid_on=today(), method="pix")
    other = make_won_quote(ana, value=500_00)

    html = rows(login_as(bia), aba="ganhos")
    for amount in ["Fechado", "R$ 1.500,00", "Recebido", "R$ 100,00", "A receber", "R$ 1.400,00", "Vencido",
                   "R$ 500,00", "Pago parcialmente", "1 vencida", "Sem forma de pagamento"]:
        assert amount in html, amount
    assert codes(rows(login_as(bia), aba="ganhos", payment="late")) == [quote.code]
    assert codes(rows(login_as(bia), aba="ganhos", payment="none")) == [other.code]

    html = rows(login_as(ana), aba="ganhos", payment="late")
    assert codes(html) == [other.code, quote.code] or codes(html) == [quote.code, other.code]
    assert "R$ 1.500,00" in html
    for secret in ["Recebido", "A receber", "Vencid", "Pago", "Pagamento", "vencida", "R$ 100,00"]:
        assert secret not in html, secret
    assert 'name="payment"' not in page(login_as(ana).get(url("orcamentos"), {"aba": "ganhos"}))


def test_rows_answer_only_when_something_changed(web, ana, prospect):
    make_quote(ana, prospect)
    version = web.get(url("orcamentos_rows"))["X-Live-Version"]
    assert web.get(url("orcamentos_rows"), {"v": version}).status_code == 204


def move(web, quote, **data):
    return web.post(url("quote_move", quote), {"version": quote.version, **data})


def test_entering_negotiation_asks_temperature_and_the_sent_date(web, ana, prospect):
    quote = make_quote(ana, prospect)
    html = page(web.get(url("quote_move", quote)))
    assert 'name="temperature"' in html and f'value="{today().isoformat()}"' in html
    assert f'max="{today().isoformat()}"' in html

    # A card dropped on the column sends the stage only: the dialog comes, with that stage chosen.
    html = page(move(web, quote, stage=Stage.NEGOTIATING))
    assert f'value="{Stage.NEGOTIATING}" selected' in html and 'role="alert"' not in html

    assert "temperatura" in refused(move(web, quote, stage=Stage.NEGOTIATING, temperature="",
                                         sent_on=today().isoformat()))
    refused(move(web, quote, stage=Stage.NEGOTIATING, temperature=Temperature.WARM,
                 sent_on=(today() + timedelta(days=1)).isoformat()))
    refused(move(web, quote, stage=Stage.NEGOTIATING, temperature=Temperature.WARM, sent_on=""))
    assert Quote.objects.get().stage == Stage.NEW

    message = saved(move(web, quote, stage=Stage.NEGOTIATING, temperature=Temperature.WARM,
                         sent_on=today().isoformat()))
    assert message == f"{quote.code} movido para “Em negociação”."
    quote.refresh_from_db()
    assert (quote.stage, quote.temperature, quote.sent_on) == (Stage.NEGOTIATING, Temperature.WARM, today())


def test_a_quote_already_sent_is_not_asked_the_date_again(web, ana, prospect):
    quote = make_quote(ana, prospect, stage=Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=today())
    saved(move(web, quote, stage=Stage.AWAITING_SEND))
    quote.refresh_from_db()
    assert 'name="sent_on"' not in page(web.get(url("quote_move", quote)))
    saved(move(web, quote, stage=Stage.NEGOTIATING, temperature=Temperature.COLD))
    quote.refresh_from_db()
    assert (quote.temperature, quote.sent_on) == (Temperature.COLD, today())


def test_moving_what_someone_else_changed_is_refused(web, ana, prospect):
    quote = make_quote(ana, prospect)
    services.update_quote(ana, quote, 1, title="Outro título")
    html = refused(web.post(url("quote_move", quote), {"version": 1, "stage": Stage.AWAITING_INFO}))
    assert "Outra pessoa alterou este registro." in html and 'name="version" value="2"' in html
    assert Quote.objects.get().stage == Stage.NEW


def test_a_closed_quote_does_not_move(web, ana, prospect):
    quote = make_quote(ana, prospect)
    services.freeze_quote(ana, quote, 1, resume_on=today())
    for response in (web.get(url("quote_move", quote)), move(web, quote, stage=Stage.AWAITING_INFO)):
        assert "em andamento" in refused(response)


def quote_data(ana, **fields):
    return {"title": "Solar 8 kWp", "service": ServiceType.SOLAR_RESIDENTIAL, "stage": Stage.NEW,
            "priority": Priority.MEDIUM, "responsible": ana.pk, "temperature": "",
            "sent_on": today().isoformat(), "value": "28.500,50", "drive_link": "", "strategy": "", **fields}


def test_new_quote_for_a_prospect(web, ana, prospect):
    site = make_site(prospect)
    response = web.post(url("quote_new"), quote_data(ana, client=prospect.pk, site=site.pk))
    quote = Quote.objects.get()
    assert created(web, response) == f"{quote.code} criado na etapa “Novo”."
    assert (quote.client, quote.site, quote.value, quote.sector, quote.sent_on) == (
        prospect, site, 2_850_050, Sector.SOLAR, None)


def test_a_refused_quote_keeps_what_was_typed_and_saves_nothing(web, ana, prospect):
    other = make_site(make_client(ana, name="Marina Exemplo"))
    assert "Confira" in refused(web.post(url("quote_new"), quote_data(ana, client=prospect.pk, site=other.pk)))
    html = refused(web.post(url("quote_new"), quote_data(ana, client=prospect.pk, value="12,5")))
    assert 'value="Solar 8 kWp"' in html and "10.000,50" in html
    refused(web.post(url("quote_new"), quote_data(ana, client=prospect.pk, drive_link="http://exemplo.test")))
    assert Quote.objects.count() == 0


def test_the_sites_of_the_chosen_prospect(web, ana, prospect):
    make_site(prospect, "Rua do Carlos, 2")
    make_site(make_client(ana, name="Marina Exemplo"), "Rua da Marina, 3")
    html = page(web.get(url("quote_new_sites"), {"client": prospect.pk}))
    assert "Rua do Carlos, 2" in html and "Rua da Marina, 3" not in html and "a definir" in html


def test_new_quote_for_a_lead_converts_it_and_only_if_saved(web, ana):
    lead = make_lead(ana, name="Carlos Teste")
    address = f"{url('quote_new')}?lead={lead.pk}"
    html = page(web.get(address))
    assert "sai da lista de Leads" in html and 'name="client"' not in html
    data = quote_data(ana, version=lead.version)

    refused(web.post(address, {**data, "title": "Solar", "stage": Stage.NEGOTIATING}))
    assert (Client.objects.count(), Lead.objects.get().version) == (0, 1)

    people.update_lead(ana, lead, lead.version, city="Ibaté")
    assert "Outra pessoa alterou este registro." in refused(web.post(address, data))

    message = created(web, web.post(address, {**data, "version": 2}))
    quote = Quote.objects.get()
    assert (quote.client.lead, quote.origin) == (lead, Origin.INSTAGRAM)
    assert lead.code in message and quote.client.psp_code in message
    assert "já virou o prospect" in refused(web.get(address))


def test_each_open_lead_offers_a_new_quote(web, ana):
    lead = make_lead(ana, name="Carlos Teste")
    assert f"{url('quote_new')}?lead={lead.pk}" in page(web.get(url("leads")))


def test_a_huge_number_in_the_request_is_not_an_error(web, ana, prospect):
    quote, huge = make_quote(ana, prospect), "9" * 5000
    refused(web.post(url("quote_move", quote), {"version": huge, "stage": Stage.AWAITING_INFO}))
    assert web.get(url("quote_new"), {"lead": huge}).status_code == 200
    assert web.get(url("quote_new_sites"), {"client": huge}).status_code == 200
    services.archive_quote(ana, quote, quote.version, reason="Parado")
    assert web.post(url("quote_restore", quote), {"version": 2, "responsible": huge}).status_code == 204


def test_the_responsible_starts_as_the_one_of_the_chosen_prospect(web, ana, make_member):
    bia = make_member("bia", name="Bia Exemplo")
    client = make_client(bia, name="Marina Exemplo")
    chosen = f'<option value="{bia.pk}" selected>'

    def swapped():
        html = page(web.get(url("quote_new_sites"), {"client": client.pk}))
        return html.split('id="quote-responsible" hx-swap-oob="true"')[1]

    assert chosen in swapped()
    bia.active = False
    bia.save()
    assert f'<option value="{ana.pk}" selected>' in swapped()
