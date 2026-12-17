"""Invented records shared by the tests of people, sites and sales."""
import pytest
from django.db import IntegrityError, transaction

from apps.people.models import Client, Lead
from apps.sales.catalogs import Origin


def make_lead(responsible, **fields):
    return Lead.objects.create(**{"name": "Lead Exemplo", "origin": Origin.INSTAGRAM,
                                  "responsible": responsible, **fields})


def make_client(responsible, **fields):
    return Client.objects.create(**{"name": "Prospect Exemplo", "origin": Origin.REFERRAL,
                                    "responsible": responsible, **fields})


def assert_refused(constraint, record, **changes):
    """The database itself refuses the change, whoever makes it."""
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        type(record).all_objects.filter(pk=record.pk).update(**changes)
