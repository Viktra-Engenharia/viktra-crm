"""The Comercial start page (system design §4.10): one test per rule. Hoje is in tests/work, the goals in tests/goals."""
from datetime import datetime, timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.sales import panel
from apps.sales.models import Quote, Temperature
from tests.conftest import PROFILES
from tests.people.factories import make_client
from tests.sales.test_quote_list_views import make_quote

pytestmark = pytest.mark.django_db

BLOCKS = ["painel_graficos", "painel_kanban"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


@pytest.fixture
def two_owners(ana, make_member):
    bia = make_member("bia", name="Bia Exemplo")
    client = make_client(ana, name="Carlos Teste")
    make_quote(ana, client, title="Orçamento da Ana", value=100_000_00)
    make_quote(bia, client, title="Orçamento da Bia", value=50_000_00)
    return ana, bia


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_page_and_its_blocks(login_as, make_member, profile):
    client = login_as(make_member("maria", profile=profile))
    assert client.get(reverse("home")).status_code == 200
    assert [client.get(reverse(route)).status_code for route in BLOCKS] == [200, 200]


def test_the_blocks_come_in_order_with_the_new_quote_button(web):
    html = web.get(reverse("home")).content.decode()
    marks = ["+ Orçamento", "Minhas metas", ">Hoje</h2>", "Temperatura das negociações", "Orçamentos por etapa",
             "Ver lista"]
    positions = [html.index(mark) for mark in marks]
    assert positions == sorted(positions)
    assert reverse("quote_new") in html and "js/kanban.js" in html


def test_pos_venda_has_no_panel_yet(web):
    html = web.get(reverse("home") + "?area=posvenda").content.decode()
    assert "Sistema em construção" in html and "Minhas metas" not in html


def test_meus_narrows_the_charts_and_the_kanban_only(web, two_owners):
    for route in BLOCKS:
        everything = web.get(reverse(route)).content.decode()
        mine = web.get(reverse(route) + "?ver=meus").content.decode()
        if route == "painel_kanban":
            assert "Orçamento da Bia" in everything and "Orçamento da Bia" not in mine
        else:
            assert "150.000,00" in everything and "150.000,00" not in mine and "100.000,00" in mine
    page = web.get(reverse("home") + "?area=comercial&ver=meus")
    assert [quote.title for column in page.context["columns"] for quote in column["quotes"]] == ["Orçamento da Ana"]
    assert reverse("painel_kanban") + "?ver=meus" in page.content.decode()


def test_the_columns_are_by_opening_month_and_stacked_by_series(ana):
    client = make_client(ana)
    today = timezone.localdate()
    old, recent, unpriced = (make_quote(ana, client, title=f"Orçamento {n}", value=value)
                             for n, value in enumerate([30_000_00, 10_000_00, 0]))
    Quote.objects.filter(pk=old.pk).update(created_at=timezone.make_aware(datetime(today.year - 2, 1, 15, 12)))
    quotes = list(Quote.objects.order_by("pk"))
    chart = panel.stacked_columns([("Quente", "red", quotes[:1]), ("Frio", "blue", quotes[1:])], today)
    first, *_, last = chart["months"]
    assert len(chart["months"]) == 6 and first["name"].startswith("até ")
    assert [part["color"] for part in first["parts"]] == ["red"]
    assert [part["color"] for part in last["parts"]] == ["blue"]  # the one without value adds no height
    assert [(row["name"], row["count"], row["value"]) for row in chart["legend"]] == [
        ("Quente", 1, 30_000_00), ("Frio", 2, 10_000_00)]
    assert chart["months"][0]["height"] == "100.000%" and chart["ticks"][-1]["label"] == "30 mil"
    assert panel.stacked_columns([("Quente", "red", [])], today) is None


def test_only_open_quotes_make_the_charts(ana, web):
    make_quote(ana, make_client(ana), value=10_000_00)
    charts = web.get(reverse("painel_graficos")).context
    assert charts["temperature"] is None  # nothing in negotiation yet
    assert [(row["name"], row["count"]) for row in charts["stages"]["legend"]][0] == ("Novo", 1)
    assert [label for _, label in Temperature.choices] == ["Quente", "Morno", "Frio"]
