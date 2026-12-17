"""Leads, prospects and clients: codes and database rules (system design §3.1, §3.2, §4.1)."""
import pytest

from apps.people.models import Client, PersonType
from tests.people.factories import assert_refused, make_client, make_lead

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana")


def test_lead_code_is_given_once_and_never_reused(ana):
    first = make_lead(ana)
    first.archive("Cadastro duplicado")
    second = make_lead(ana)
    second.name = "Outro Nome"
    second.save()
    assert (first.code, second.code) == ("LEAD-001", "LEAD-002")


def test_lead_is_a_person_unless_said_otherwise(ana):
    assert make_lead(ana).person_type == PersonType.INDIVIDUAL
    assert make_lead(ana, person_type=PersonType.COMPANY).person_type == PersonType.COMPANY


def test_prospect_is_born_with_psp_and_without_cli(ana):
    first, second = make_client(ana), make_client(ana)
    assert [(c.psp_code, c.cli_code) for c in (first, second)] == [("PSP-001", ""), ("PSP-002", "")]


def test_phones_are_not_unique(ana):
    make_client(ana, phone="(16) 90000-0000")
    make_client(ana, phone="(16) 90000-0000")
    assert Client.objects.count() == 2


@pytest.mark.parametrize("field, value, constraint", [
    ("code", "LEAD-001", "code"),
    ("origin", "radio", "people_lead_origin_valid"),
    ("interest", "gas", "people_lead_interest_valid"),
    ("person_type", "other", "people_lead_person_type_valid"),
])
def test_lead_rules(ana, field, value, constraint):
    make_lead(ana)
    assert_refused(constraint, make_lead(ana), **{field: value})


@pytest.mark.parametrize("field, value, constraint", [
    ("psp_code", "PSP-001", "psp_code"),
    ("cli_code", "CLI-001", "people_client_cli_code_unique"),
    ("person_type", "other", "people_client_person_type_valid"),
    ("origin", "radio", "people_client_origin_valid"),
])
def test_client_rules(ana, field, value, constraint):
    make_client(ana, cli_code="CLI-001")
    assert_refused(constraint, make_client(ana), **{field: value})


def test_a_lead_becomes_only_one_prospect(ana):
    lead = make_lead(ana)
    make_client(ana, lead=lead)
    assert_refused("lead_id", make_client(ana), lead=lead)
