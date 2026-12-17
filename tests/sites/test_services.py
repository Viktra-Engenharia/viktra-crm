"""Rules of empreendimentos and obras (system design §4.1 and §4.3)."""
import pytest
from django.core.exceptions import PermissionDenied

from apps.sites import services
from apps.sites.models import Site, SiteType
from tests.people.factories import make_client

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def prospect(ana):
    return make_client(ana)


def create(actor, client, **fields):
    return services.create_site(actor, **{"client": client, "site_type": SiteType.RURAL,
                                          "address": "Sítio Exemplo, km 2", "city": "Cidade Exemplo", **fields})


def test_create_site(ana, prospect):
    site = create(ana, prospect, address="  Rua Exemplo, 1 ")
    assert (site.emp_code, site.obr_code, site.address, site.created_by) == ("EMP-001", "", "Rua Exemplo, 1", ana)


@pytest.mark.parametrize("fields, message", [
    ({"address": " "}, "Informe o endereço do novo local."),
    ({"city": ""}, "Informe a cidade."),
    ({"site_type": "other"}, "Tipo"),
])
def test_bad_data_is_refused_with_a_message(ana, prospect, fields, message):
    with pytest.raises(services.SiteError, match=message):
        create(ana, prospect, **fields)


def test_no_new_site_for_an_archived_prospect(ana, prospect):
    prospect.archive("Cadastro duplicado")
    with pytest.raises(services.SiteError, match="arquivado"):
        create(ana, prospect)
    assert not Site.all_objects.exists()


def test_an_inactive_person_may_do_nothing(make_member, prospect):
    with pytest.raises(PermissionDenied):
        create(make_member("caio", active=False), prospect)


def test_work_code_is_given_once(ana, make_member, prospect):
    bia = make_member("bia")
    site = create(ana, prospect)
    stale = Site.objects.get(pk=site.pk)
    assert services.ensure_work_code(bia, site) == "OBR-001"
    assert services.ensure_work_code(bia, stale) == "OBR-001"
    assert (site.obr_code, site.version, stale.obr_code) == ("OBR-001", 2, "OBR-001")
    assert Site.objects.get().updated_by == bia
