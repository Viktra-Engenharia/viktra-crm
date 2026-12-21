"""A number too long for int() or the database is refused like any other forged one, never a 500."""
import pytest
from django.urls import reverse

from apps.people import services
from apps.sales.catalogs import Origin

pytestmark = pytest.mark.django_db
HUGE = "9" * 5000


@pytest.fixture
def director(make_member):
    return make_member("dora", "diretoria")


@pytest.mark.parametrize("name, target", [("contact_new", "quote"), ("task_new", "lead")])
def test_dialog_target(login_as, director, name, target):
    assert login_as(director).get(reverse(name), {target: HUGE}).status_code == 404


def test_lead_restore_responsible(login_as, director):
    lead = services.create_lead(director, name="Lead Exemplo", phone="16999990000", origin=Origin.values[0],
                                responsible=director)
    services.archive_lead(director, lead, lead.version, reason="teste")
    lead.refresh_from_db()
    response = login_as(director).post(reverse("lead_restore", args=[lead.pk]),
                                       {"version": lead.version, "responsible": HUGE})
    assert response.status_code < 500


def test_team_edit_version(login_as, director):
    address = reverse("team_edit", args=[director.pk])
    assert login_as(director).post(address, {"name": "Dora", "version": HUGE}).status_code < 500
