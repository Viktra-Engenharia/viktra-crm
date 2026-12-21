"""Rules of empreendimentos and obras (system design §4.1 and §4.3)."""
import pytest
from django.core.exceptions import PermissionDenied

from apps.core.audit import StaleObject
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


def update(actor, site, version, **fields):
    return services.update_site(actor, site, version, **{
        "site_type": SiteType.COMMERCIAL, "address": "Rua Nova, 2", "city": "Ibaté", **fields})


def test_update_site_keeps_owner_and_codes(ana, make_member, prospect):
    bia = make_member("bia")
    site = create(ana, prospect)
    services.ensure_work_code(ana, site)
    stored = update(bia, site, 2, address="  Rua Nova, 2 ", city=" Ibaté ")
    assert (stored.address, stored.city, stored.site_type) == ("Rua Nova, 2", "Ibaté", SiteType.COMMERCIAL)
    assert (stored.client, stored.emp_code, stored.obr_code, stored.version, stored.updated_by) == (
        prospect, "EMP-001", "OBR-001", 3, bia)


@pytest.mark.parametrize("fields, message", [
    ({"address": " "}, "Informe o endereço do novo local."),
    ({"city": ""}, "Informe a cidade."),
    ({"site_type": "other"}, "Tipo"),
])
def test_update_refuses_bad_data(ana, prospect, fields, message):
    site = create(ana, prospect)
    with pytest.raises(services.SiteError, match=message):
        update(ana, site, 1, **fields)
    assert Site.objects.get().version == 1


def test_archive_and_restore(ana, make_member, prospect):
    bia = make_member("bia")
    site = create(ana, prospect)
    with pytest.raises(services.SiteError, match="motivo"):
        services.archive_site(bia, site, 1, reason="  ")
    with pytest.raises(services.SiteError, match="não está arquivado"):
        services.restore_site(bia, site, 1)
    stored = services.archive_site(bia, site, 1, reason="Cadastro duplicado")
    assert (stored.is_archived, stored.archived_by, stored.archive_reason, stored.version) == (
        True, bia, "Cadastro duplicado", 2)
    with pytest.raises(services.SiteError, match="já está arquivado"):
        services.archive_site(bia, site, 2, reason="De novo")
    with pytest.raises(services.SiteError, match="arquivado. Desarquive antes de editar"):
        update(bia, site, 2)
    stored = services.restore_site(bia, site, 2)
    assert (stored.is_archived, stored.archive_reason, stored.version, stored.updated_by) == (False, "", 3, bia)


def test_a_stale_version_changes_nothing(ana, prospect):
    site = create(ana, prospect)
    update(ana, site, 1)
    with pytest.raises(StaleObject):
        update(ana, site, 1)
    with pytest.raises(StaleObject):
        services.archive_site(ana, site, 1, reason="Teste")
    services.archive_site(ana, site, 2, reason="Teste")
    with pytest.raises(StaleObject):
        services.restore_site(ana, site, 2)
    assert Site.all_objects.get().version == 3


def test_an_inactive_person_may_not_change_a_site(ana, make_member, prospect):
    caio = make_member("caio", active=False)
    site = create(ana, prospect)
    with pytest.raises(PermissionDenied):
        update(caio, site, 1)
    with pytest.raises(PermissionDenied):
        services.archive_site(caio, site, 1, reason="Teste")
    with pytest.raises(PermissionDenied):
        services.restore_site(caio, site, 1)
