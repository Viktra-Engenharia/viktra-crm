"""The lists that grow with the company are marked to be searched by name (static/js/search-select.js)."""
import re

from django.urls import reverse

from apps.people import services as people
from apps.sales import services
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sites import services as sites


def searchable(response):
    return re.findall(r'<select name="([^"]+)"[^>]*\bdata-search\b', response.content.decode())


def test_every_list_of_records_is_searchable(login_as, make_member):
    dora = make_member("dora", "diretoria")
    prospect = people.create_prospect(dora, name="Marina Exemplo", responsible=dora, origin=Origin.REFERRAL)
    sites.create_site(dora, client=prospect, site_type="residential", address="Rua Exemplo, 1",
                      city="Cidade Exemplo")
    quote = services.create_quote(dora, client=prospect, title="Boiler 400 L", sector=Sector.CLIMATE,
                                  service_type=ServiceType.BOILER, responsible=dora)
    web = login_as(dora)

    assert searchable(web.get(reverse("quote_new"))) == ["client", "site"]
    assert searchable(web.get(reverse("quote_new_sites"), {"client": prospect.pk})) == ["site"]
    assert searchable(web.get(reverse("quote_edit", args=[quote.pk]))) == ["site"]
    assert searchable(web.get(reverse("quote_win", args=[quote.pk]))) == ["site"]
    assert searchable(web.get(reverse("site_new"))) == ["client"]
    assert searchable(web.get(reverse("task_new"))) == ["link"]
