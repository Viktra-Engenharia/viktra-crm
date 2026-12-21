"""The Congelados and Perdidos tabs of the Leads screen. Which prospect is where is tested in tests/sales."""
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.people.services import ensure_client_code
from apps.sales import services as sales
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import LossClass
from tests.people.factories import make_client, make_lead
from tests.sales.test_services import cancel, make_site, won

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def client_of_ana(login_as, ana):
    return login_as(ana)


def today():
    return timezone.localdate()


def quote(actor, prospect, **fields):
    return sales.create_quote(actor, **{
        "title": "Solar 6 kWp", "sector": Sector.SOLAR, "service_type": ServiceType.SOLAR_RESIDENTIAL,
        "responsible": actor, "client": prospect, "value": 2_850_000, **fields})


def frozen(actor, prospect, days=30, **fields):
    record = quote(actor, prospect, **fields)
    return sales.freeze_quote(actor, record, record.version, resume_on=today() + timedelta(days=days),
                              note="Esperando a safra")


def lost(actor, prospect, loss_class=LossClass.PRICE, resume_on=None, **fields):
    record = quote(actor, prospect, **fields)
    return sales.lose_quote(actor, record, record.version, loss_class=loss_class, resume_on=resume_on)


def page(client, **query):
    response = client.get(reverse("leads"), query)
    assert response.status_code == 200
    return response.content.decode()


def rows(client, tab, **filters):
    response = client.get(reverse("leads_rows"), {"aba": tab, **filters})
    assert response.status_code == 200
    return response.content.decode()


def test_the_tabs_are_links_with_counts_and_leads_is_the_default(client_of_ana, ana):
    make_lead(ana, name="Carlos Lead")
    frozen(ana, make_client(ana, name="Fria Teste"))
    for name in ["Perdida Um", "Perdida Dois"]:
        lost(ana, make_client(ana, name=name))
    for query in [{}, {"aba": "outra"}]:
        html = page(client_of_ana, **query)
        assert "Carlos Lead" in html and "Fria Teste" not in html
    for text in ["Leads (1)", "Congelados (1)", "Perdidos (2)", f'href="{reverse("leads")}?aba=perdidos"']:
        assert text in html, text
    tabs = client_of_ana.get(reverse("leads_tabs"), {"aba": "congelados"})
    assert tabs.status_code == 200 and 'aria-current="page">Congelados (1)' in tabs.content.decode()
    html = page(client_of_ana, aba="congelados")
    assert "Fria Teste" in html and "Carlos Lead" not in html and 'name="aba" value="congelados"' in html
    assert f'href="{reverse("leads")}" class=" on"' in html, "the menu stays highlighted"


def test_signed_out_gets_no_tabs(client):
    response = client.get(reverse("leads_tabs"))
    assert response.status_code == 302 and response.url.startswith(reverse("login"))


def test_frozen_rows_show_the_frozen_quotes_and_when_to_resume(client_of_ana, ana):
    prospect = make_client(ana, name="Fria Teste", phone="(16) 90000-0009")
    record = frozen(ana, prospect, days=30)
    other = quote(ana, prospect, title="Boiler em andamento")
    html = rows(client_of_ana, "congelados")
    for text in [prospect.psp_code, "(16) 90000-0009", record.code, "Solar 6 kWp", "R$\xa028.500,00",
                 f"{record.resume_on:%d/%m/%Y}", "em 30 dias", "Ana Exemplo", "Esperando a safra",
                 f'{reverse("contact_new")}?client={prospect.pk}', f'{reverse("task_new")}?client={prospect.pk}']:
        assert text in html, text
    assert other.code not in html and "1 de 1" in html


@pytest.mark.parametrize("tab", ["congelados", "perdidos"])
def test_each_quote_of_the_row_can_be_reopened(client_of_ana, ana, tab):
    record = (frozen if tab == "congelados" else lost)(ana, make_client(ana))
    html = rows(client_of_ana, tab)
    for route in ["orcamento", "quote_reopen"]:
        assert f'"{reverse(route, args=[record.pk])}"' in html, route


def test_lost_rows_show_the_classification_and_cancelled_ones(client_of_ana, ana):
    prospect = make_client(ana, name="Perdida Teste")
    record = lost(ana, prospect, LossClass.COMPETITOR, resume_on=today() - timedelta(days=1))
    html = rows(client_of_ana, "perdidos")
    assert record.code in html and "Escolheu concorrente" in html and "na hora" in html


def test_rows_are_ordered_by_the_resume_date_with_none_last(client_of_ana, ana):
    lost(ana, make_client(ana, name="Sem Data Teste"))
    lost(ana, make_client(ana, name="Depois Teste"), resume_on=today() + timedelta(days=60))
    lost(ana, make_client(ana, name="Antes Teste"), resume_on=today() + timedelta(days=5))
    html = rows(client_of_ana, "perdidos")
    assert html.index("Antes Teste") < html.index("Depois Teste") < html.index("Sem Data Teste")


def test_search_responsible_and_loss_class_filter_the_tabs(client_of_ana, ana, make_member):
    bia = make_member("bia", name="Bia Exemplo")
    lost(ana, make_client(ana, name="Primeira Teste", phone="(16) 97777-1234"), title="Carregador na garagem")
    lost(bia, make_client(bia, name="Segunda Teste"), LossClass.GAVE_UP)
    for filters, found in [({"q": "7771234"}, "Primeira"), ({"q": "garagem"}, "Primeira"),
                           ({"q": "desistiu"}, "Segunda"), ({"responsible": bia.pk}, "Segunda"),
                           ({"loss": LossClass.PRICE}, "Primeira")]:
        html = rows(client_of_ana, "perdidos", **filters)
        assert "1 de 2" in html and f"{found} Teste" in html, filters
    assert 'name="loss"' in page(client_of_ana, aba="perdidos")
    assert 'name="loss"' not in page(client_of_ana, aba="congelados")


def test_empty_tabs_say_so(client_of_ana, ana):
    assert "Nenhum prospect com orçamento congelado." in rows(client_of_ana, "congelados")
    assert "Nenhum prospect perdido." in rows(client_of_ana, "perdidos")
    frozen(ana, make_client(ana))
    assert "Nenhum prospect com esses filtros." in rows(client_of_ana, "congelados", q="xyz")


@pytest.mark.parametrize("tab", ["congelados", "perdidos"])
def test_the_resume_filter_follows_the_date_on_the_row(client_of_ana, ana, tab):
    for name, days in [("Vencida", -1), ("Perto", 30), ("Longe", 31)]:
        prospect = make_client(ana, name=f"{name} Teste")
        if tab == "congelados":
            frozen(ana, prospect, days=days)
        else:
            lost(ana, prospect, resume_on=today() + timedelta(days=days))
    if tab == "perdidos":  # a frozen quote always has a date
        lost(ana, make_client(ana, name="Nunca Teste"))
    everyone = ["Vencida", "Perto", "Longe", "Nunca"]
    for choice, found in [("now", ["Vencida"]), ("30", ["Vencida", "Perto"]),
                          ("none", ["Nunca"] if tab == "perdidos" else [])]:
        html = rows(client_of_ana, tab, resume=choice)
        assert [name for name in everyone if f"{name} Teste" in html] == found, choice
    assert 'name="resume"' in page(client_of_ana, aba=tab)


@pytest.mark.parametrize("tab", ["congelados", "perdidos"])
def test_the_sector_filter_looks_at_the_quotes_on_the_row(client_of_ana, ana, tab):
    pause = frozen if tab == "congelados" else lost
    pause(ana, make_client(ana, name="Solar Teste"))
    pause(ana, make_client(ana, name="Piscina Teste"), sector=Sector.POOL, service_type=ServiceType.POOL_HEATING)
    html = rows(client_of_ana, tab, sector=Sector.POOL)
    assert "Piscina Teste" in html and "Solar Teste" not in html and "1 de 2" in html
    assert 'name="sector"' in page(client_of_ana, aba=tab)


def test_a_frozen_prospect_with_work_going_on_says_so(client_of_ana, ana):
    prospect = make_client(ana)
    frozen(ana, prospect)
    assert "em andamento" not in rows(client_of_ana, "congelados")
    quote(ana, prospect)
    quote(ana, prospect)
    assert "também tem 2 orçamento(s) em andamento" in rows(client_of_ana, "congelados")


def test_a_client_row_shows_both_codes(client_of_ana, ana):
    prospect = make_client(ana)
    code = ensure_client_code(ana, prospect)
    frozen(ana, prospect)
    html = rows(client_of_ana, "congelados")
    assert prospect.psp_code in html and code in html


def test_searching_the_status_on_the_row_finds_a_cancelled_quote(client_of_ana, ana, make_member):
    chefe = make_member("chefe", "diretoria")
    prospect = make_client(ana, name="Cancelada Teste")
    record = quote(ana, prospect)
    won(ana, record, make_site(prospect))
    cancel(chefe, record)
    lost(ana, make_client(ana, name="Perdida Teste"))
    html = rows(client_of_ana, "perdidos", q="cancelado")
    assert "Cancelada Teste" in html and "1 de 2" in html
