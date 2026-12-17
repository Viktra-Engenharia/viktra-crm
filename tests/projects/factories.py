"""Invented won quotes and projects shared by the tests of projects and money."""
from datetime import date

import pytest
from django.db import IntegrityError, transaction

from apps.projects.models import Project
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote, Status
from apps.sites.models import Site, SiteType
from tests.people.factories import make_client

DAY = date(2026, 3, 10)


def make_won_quote(responsible, **fields):
    client = make_client(responsible)
    number = Site.objects.count() + 1
    site = Site.objects.create(client=client, site_type=SiteType.RESIDENTIAL, address="Rua Exemplo, 1",
                               city="Cidade Exemplo", obr_code=f"OBR-{number:03d}")
    return Quote.objects.create(**{
        "client": client, "site": site, "title": "Solar 6 kWp", "sector": Sector.SOLAR,
        "service_type": ServiceType.SOLAR_RESIDENTIAL, "origin": client.origin, "responsible": responsible,
        "status": Status.WON, "value": 2_850_000, "contract_signed_on": DAY, "contract_signed_by": responsible,
        "closed_on": DAY, **fields})


def make_project(quote, **fields):
    return Project.objects.create(**{"quote": quote, "site": quote.site, "sector": quote.sector,
                                     "service_type": quote.service_type, "value": quote.value, **fields})


def assert_refused(constraint, record, **changes):
    """The database itself refuses the change, whoever makes it."""
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        type(record)._base_manager.filter(pk=record.pk).update(**changes)
