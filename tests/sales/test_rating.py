"""Priority and temperature are changed from where they are shown: the tags of the quote page and of the list."""
import pytest
from django.urls import reverse
from django.utils import timezone

from apps.sales import services
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote
from tests.people.factories import make_client

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


def make_quote(ana, **extra):
    return services.create_quote(ana, title="Solar na casa", sector=Sector.SOLAR,
                                 service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=ana,
                                 client=make_client(ana, name="Marina Exemplo"), value=2_850_000, **extra)


def negotiating(ana):
    return make_quote(ana, stage="negotiating", temperature="warm", sent_on=timezone.localdate())


def fresh(quote):
    return Quote.all_objects.get(pk=quote.pk)


def opens_rating(html, quote):
    return f'hx-get="{reverse("quote_rating", args=[quote.pk])}"' in html


def test_the_tags_of_the_page_and_of_the_list_open_the_dialog(web, ana):
    quote = negotiating(ana)
    assert opens_rating(web.get(reverse("orcamento", args=[quote.pk])).content.decode(), quote)
    assert opens_rating(web.get(reverse("orcamentos")).content.decode(), quote)


def test_an_archived_quote_offers_no_change(web, ana):
    quote = negotiating(ana)
    services.archive_quote(ana, quote, quote.version, reason="Cadastro em dobro")
    assert not opens_rating(web.get(reverse("orcamento", args=[quote.pk])).content.decode(), quote)


def test_in_negotiation_both_are_saved(web, ana):
    quote = negotiating(ana)
    response = web.post(reverse("quote_rating", args=[quote.pk]),
                        {"version": quote.version, "priority": "high", "temperature": "hot"})
    assert response.status_code == 204
    assert (fresh(quote).priority, fresh(quote).temperature) == ("high", "hot")


def test_before_negotiation_only_the_priority_is_asked_and_the_dialog_says_why(web, ana):
    quote = make_quote(ana)
    html = web.get(reverse("quote_rating", args=[quote.pk])).content.decode()
    assert 'name="priority"' in html and 'name="temperature"' not in html
    assert "Em negociação" in html
    response = web.post(reverse("quote_rating", args=[quote.pk]), {"version": quote.version, "priority": "low"})
    assert response.status_code == 204
    assert (fresh(quote).priority, fresh(quote).temperature) == ("low", "")
