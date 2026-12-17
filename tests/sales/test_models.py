"""Quotes: codes and the rules the database enforces (system design §3, §4.2, §4.3)."""
from datetime import date

import pytest
from django.db import IntegrityError, transaction

from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import ChecklistTemplate, LossClass, Quote, QuoteChecklistItem, Stage, Status, Temperature
from apps.sites.models import Site, SiteType
from tests.people.factories import assert_refused, make_client

pytestmark = pytest.mark.django_db

DAY = date(2026, 3, 10)


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def prospect(ana):
    return make_client(ana)


@pytest.fixture
def make_quote(ana, prospect):
    def make(**fields):
        return Quote.objects.create(**{
            "client": prospect, "title": "Solar 6 kWp", "sector": Sector.SOLAR,
            "service_type": ServiceType.SOLAR_RESIDENTIAL, "origin": prospect.origin,
            "responsible": ana, **fields})
    return make


@pytest.fixture
def site(prospect):
    return Site.objects.create(client=prospect, site_type=SiteType.RESIDENTIAL,
                               address="Rua Exemplo, 1", city="Cidade Exemplo")


def test_quote_code(make_quote):
    assert [make_quote().code, make_quote().code] == ["ORC-001", "ORC-002"]


def test_valid_closed_states_are_accepted(make_quote, site, ana):
    signed = {"contract_signed_on": DAY, "contract_signed_by": ana}
    won = {"site": site, "value": 2_850_000, "closed_on": DAY, **signed}
    make_quote(status=Status.WON, **won)
    make_quote(status=Status.CANCELLED, status_note="Cliente desistiu", **won)
    make_quote(status=Status.FROZEN, resume_on=DAY)
    make_quote(status=Status.LOST, loss_class=LossClass.PRICE, closed_on=DAY)
    make_quote(stage=Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=DAY,
               contract_prepared_on=DAY, contract_sent_on=DAY, **signed,
               drive_link="https://drive.google.com/exemplo", contract_link="https://example.com/c")
    assert Quote.objects.count() == 5


NEGOTIATING = {"stage": Stage.NEGOTIATING, "temperature": Temperature.HOT, "sent_on": DAY}
WON = {"status": Status.WON, "value": 100, "contract_signed_on": DAY, "closed_on": DAY}


@pytest.mark.parametrize("changes, constraint", [
    ({"code": "ORC-001"}, "code"),
    ({"service_type": ServiceType.BOILER}, "sales_quote_type_of_sector"),
    ({"stage": "other"}, "sales_quote_stage_valid"),
    ({"priority": "other"}, "sales_quote_priority_valid"),
    ({"origin": "radio"}, "sales_quote_origin_valid"),
    ({"temperature": Temperature.HOT}, "sales_quote_temperature_only_in_negotiation"),
    ({**NEGOTIATING, "temperature": ""}, "sales_quote_open_negotiation_has_temperature"),
    ({**NEGOTIATING, "sent_on": None}, "sales_quote_negotiation_has_sent_date"),
    ({"closed_on": DAY}, "sales_quote_closed_date_matches_status"),
    ({**WON, "contract_signed_on": None}, "sales_quote_won_is_signed"),
    ({**WON, "value": 0}, "sales_quote_won_has_value"),
    ({**WON, "site": None}, "sales_quote_won_has_site"),
    ({"status": Status.FROZEN}, "sales_quote_frozen_has_resume_date"),
    ({"status": Status.LOST, "closed_on": DAY}, "sales_quote_lost_has_loss_class"),
    ({"loss_class": "other_thing"}, "sales_quote_loss_class_valid"),
    ({"status": Status.CANCELLED, "closed_on": DAY}, "sales_quote_cancelled_has_reason"),
    ({"drive_link": "http://drive.google.com/x"}, "sales_quote_drive_link_https"),
    ({"contract_link": "ftp://example.com/x"}, "sales_quote_contract_link_https"),
    ({"contract_sent_on": DAY}, "sales_quote_contract_sent_after_prepared"),
    ({"contract_prepared_on": DAY, "contract_signed_on": date(2026, 3, 9)},
     "sales_quote_contract_signed_last"),
    ({"value": -1}, "value"),
])
def test_quote_rules(make_quote, site, changes, constraint):
    make_quote()
    quote = make_quote(site=site)
    if changes.get("contract_signed_on"):
        changes = {"contract_signed_by": quote.responsible, **changes}
    assert_refused(constraint, quote, **changes)


@pytest.mark.parametrize("field", ["contract_signed_on", "contract_signed_by"])
def test_signature_says_when_and_who(make_quote, ana, field):
    value = {"contract_signed_on": DAY, "contract_signed_by": ana}[field]
    assert_refused("sales_quote_contract_signed_by_and_on", make_quote(), **{field: value})


def make_item(quote, **fields):
    return QuoteChecklistItem.objects.create(**{"quote": quote, "name": "Fotos do local recebidas", **fields})


def test_checklist_item_done_says_who_and_when(make_quote):
    item = make_item(make_quote())
    assert_refused("sales_checklist_item_done_by_and_on", item, done=True)


def test_checklist_item_name_once_per_quote_until_archived(make_quote):
    quote = make_quote()
    first = make_item(quote)
    with pytest.raises(IntegrityError, match="sales_checklist_item_name_once"), transaction.atomic():
        make_item(quote)
    first.archive("Tipo do orçamento mudou")
    make_item(quote)
    assert quote.checklist.count() == 1


@pytest.mark.parametrize("service_type, constraint", [
    (ServiceType.BOILER, "service_type"),
    ("other", "sales_checklist_template_type_valid"),
])
def test_one_checklist_template_per_type(service_type, constraint):
    ChecklistTemplate.objects.create(service_type=ServiceType.BOILER, items=["Item de exemplo"])
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        ChecklistTemplate.objects.create(service_type=service_type, items=[])
