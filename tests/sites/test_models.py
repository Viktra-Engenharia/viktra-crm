"""Empreendimentos and obras: one record, two codes (system design §3.1, §3.2)."""
import pytest

from apps.sites.models import Site, SiteType
from tests.people.factories import assert_refused, make_client

pytestmark = pytest.mark.django_db


@pytest.fixture
def make_site(make_member):
    client = make_client(make_member("ana"))

    def make(**fields):
        return Site.objects.create(**{"client": client, "site_type": SiteType.RESIDENTIAL,
                                      "address": "Rua Exemplo, 1", "city": "Cidade Exemplo", **fields})
    return make


def test_site_is_born_with_emp_and_without_obr(make_site):
    first, second = make_site(), make_site()
    assert [(s.emp_code, s.obr_code) for s in (first, second)] == [("EMP-001", ""), ("EMP-002", "")]


@pytest.mark.parametrize("field, value, constraint", [
    ("emp_code", "EMP-001", "emp_code"),
    ("obr_code", "OBR-001", "sites_site_obr_code_unique"),
    ("site_type", "other", "sites_site_type_valid"),
])
def test_site_rules(make_site, field, value, constraint):
    make_site(obr_code="OBR-001")
    assert_refused(constraint, make_site(), **{field: value})
