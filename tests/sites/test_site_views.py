"""The Empreendimentos screen: one test per rule. The rules themselves are in test_services.py."""
import json

import pytest
from django.urls import reverse

from apps.sites import services
from apps.sites.models import Site, SiteType
from tests.conftest import PROFILES
from tests.people.factories import make_client

pytestmark = pytest.mark.django_db

PLAIN = ["empreendimentos", "empreendimentos_rows", "site_new"]
OF_ONE = ["site_edit", "site_history", "site_archive", "site_restore"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def client_of_ana(login_as, ana):
    return login_as(ana)


def make_site(actor, owner=None, **fields):
    return services.create_site(actor, **{
        "client": owner or make_client(actor), "site_type": SiteType.RESIDENTIAL, "address": "Rua Exemplo, 1",
        "city": "Cidade Exemplo", **fields})


def url(route, site=None):
    return reverse(route, args=[site.pk] if site else [])


def data(owner, **fields):
    return {"client": owner.pk, "address": "Rua Exemplo, 9", "city": "Ibaté", "site_type": SiteType.RURAL,
            **fields}


def rows(client, **filters):
    response = client.get(url("empreendimentos_rows"), filters)
    assert response.status_code == 200
    return response.content.decode()


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_screen(login_as, make_member, profile):
    member = make_member("maria", profile=profile)
    client, site = login_as(member), make_site(member)
    for route in PLAIN:
        assert client.get(url(route)).status_code == 200
    for route in ["site_edit", "site_history", "site_archive"]:
        assert client.get(url(route, site)).status_code == 200
    assert client.post(url("site_restore", site), {"version": 0}).status_code == 422


@pytest.mark.parametrize("route", [*PLAIN, *OF_ONE])
def test_signed_out_and_deactivated_get_nothing(client, login_as, make_member, ana, route):
    site, owner = make_site(ana), make_client(ana)
    address = url(route, site if route in OF_ONE else None)

    def refused_everywhere():
        for response in (client.get(address), client.post(address, data(owner))):
            assert response.status_code in (302, 403), response.status_code
        assert Site.all_objects.count() == 1
        site.refresh_from_db()
        assert (site.version, site.is_archived) == (1, False)

    refused_everywhere()
    login_as(make_member("caio", active=False))
    refused_everywhere()


def test_list_shows_the_newest_first_with_owner_and_marks(client_of_ana, ana):
    prospect = make_client(ana, name="Marina Prospect")
    make_site(ana, prospect, address="Rua Antiga, 1")
    work = make_site(ana, make_client(ana, name="Carlos Cliente", cli_code="CLI-001"), address="Rua Nova, 2")
    services.ensure_work_code(ana, work)
    html = rows(client_of_ana)
    assert html.index("Rua Nova, 2") < html.index("Rua Antiga, 1")
    for text in ["2 de 2", "EMP-001", "OBR-001", "Já é obra", "Já é cliente", "CLI-001", prospect.psp_code,
                 "Marina Prospect", "Residencial"]:
        assert text in html, text


def test_filters(client_of_ana, ana):
    make_site(ana, make_client(ana, name="Marina Prospect"), address="Sítio Exemplo", city="Ibaté",
              site_type=SiteType.RURAL)
    work = make_site(ana, make_client(ana, name="Carlos Prospect"), address="Avenida Teste, 5")
    services.ensure_work_code(ana, work)
    gone = make_site(ana, address="Rua Arquivada, 3")
    gone.archive("Cadastro duplicado")
    for filters, found, count in [
        ({"q": "ibate"}, "Sítio", "1 de 2"), ({"q": "marina"}, "Sítio", "1 de 2"),
        ({"q": "emp-002"}, "Avenida", "1 de 2"), ({"q": "obr-001"}, "Avenida", "1 de 2"),
        ({"q": "PSP-002"}, "Avenida", "1 de 2"), ({"status": "obra"}, "Avenida", "1 de 2"),
        ({"status": "emp"}, "Sítio", "1 de 2"), ({"site_type": SiteType.RURAL}, "Sítio", "1 de 2"),
        ({"city": "Ibaté"}, "Sítio", "1 de 2"), ({"archived": "only"}, "Arquivada", "1 de 1"),
        ({"archived": "all", "q": "arquivada"}, "Arquivada", "1 de 3"),
    ]:
        html = rows(client_of_ana, **filters)
        assert count in html and found in html, filters
    html = client_of_ana.get(url("empreendimentos"), {"q": "ibate"}).content.decode()
    assert 'value="ibate"' in html and "1 de 2" in html, "the filters survive a reload"
    assert "Nenhum empreendimento com esses filtros." in rows(client_of_ana, q="nada disso")


def test_empty_list(client_of_ana):
    assert "Nenhum empreendimento aqui ainda." in rows(client_of_ana)


def test_create_closes_the_dialog_with_a_notice(client_of_ana, ana):
    owner = make_client(ana)
    response = client_of_ana.post(url("site_new"), data(owner))
    assert response.status_code == 204, response.content.decode()
    site = Site.objects.get()
    assert json.loads(response["HX-Trigger"])["ui:saved"]["message"] == f"{site.emp_code} criado."
    assert (site.client, site.address, site.city, site.site_type, site.created_by) == (
        owner, "Rua Exemplo, 9", "Ibaté", SiteType.RURAL, ana)


def test_a_refused_form_comes_back_filled(client_of_ana, ana):
    owner, gone = make_client(ana), make_client(ana, name="Arquivado Teste")
    gone.archive("Teste")
    for fields in [{"city": "   "}, {"client": gone.pk}]:
        response = client_of_ana.post(url("site_new"), data(owner, **fields))
        assert response.status_code == 422
        assert 'value="Rua Exemplo, 9"' in response.content.decode()
    assert not Site.all_objects.exists()
    assert "Arquivado Teste" not in client_of_ana.get(url("site_new")).content.decode()


def test_a_rule_of_the_service_is_shown(client_of_ana, ana, monkeypatch):
    def refuse(*args, **kwargs):
        raise services.SiteError("Este cadastro está arquivado.")

    monkeypatch.setattr(services, "create_site", refuse)
    response = client_of_ana.post(url("site_new"), data(make_client(ana)))
    assert response.status_code == 422 and "Este cadastro está arquivado." in response.content.decode()


def test_history_tells_who_changed_what(client_of_ana, ana):
    site = make_site(ana)
    services.ensure_work_code(ana, site)
    html = client_of_ana.get(url("site_history", site)).content.decode()
    assert "criado" in html and "Ana Exemplo" in html and "Código de obra" in html and "OBR-001" in html


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422
    return response.content.decode()


def test_edit_changes_type_and_address_but_not_the_owner(client_of_ana, ana):
    site, other = make_site(ana), make_client(ana, name="Outro Dono")
    html = client_of_ana.get(url("site_edit", site)).content.decode()
    assert 'value="Rua Exemplo, 1"' in html and 'name="version" value="1"' in html and 'name="client"' not in html
    assert saved(client_of_ana.post(url("site_edit", site), data(other, version=1))) == "Alterações salvas."
    site.refresh_from_db()
    assert (site.address, site.city, site.site_type, site.version) == ("Rua Exemplo, 9", "Ibaté", SiteType.RURAL, 2)
    assert site.client != other
    assert "Informe a cidade" not in refused(client_of_ana.post(url("site_edit", site), {"version": 2}))


def test_a_stale_edit_shows_the_current_values(client_of_ana, ana):
    site = make_site(ana)
    services.update_site(ana, site, 1, site_type=SiteType.RURAL, address="Rua Atual, 3", city="Ibaté")
    html = refused(client_of_ana.post(url("site_edit", site), data(site.client, version=1)))
    assert "Outra pessoa alterou este registro. Confira os dados e salve de novo." in html
    assert 'value="Rua Atual, 3"' in html and 'name="version" value="2"' in html and "Rua Exemplo, 9" not in html


def test_archive_asks_the_reason_and_restore_brings_it_back(client_of_ana, ana):
    site = make_site(ana)
    assert "motivo" in refused(client_of_ana.post(url("site_archive", site), {"version": 1, "reason": " "}))
    message = saved(client_of_ana.post(url("site_archive", site), {"version": 1, "reason": "Duplicado"}))
    assert message == "EMP-001 arquivado."
    assert "Rua Exemplo, 1" not in rows(client_of_ana)
    html = rows(client_of_ana, archived="only")
    assert "Desarquivar" in html and ">Editar<" not in html and ">Arquivar<" not in html
    for route in ["site_edit", "site_archive"]:
        assert "arquivado" in refused(client_of_ana.get(url(route, site)))
    assert "Outra pessoa alterou" in refused(client_of_ana.post(url("site_restore", site), {"version": 1}))
    assert client_of_ana.get(url("site_restore", site)).status_code == 405
    assert saved(client_of_ana.post(url("site_restore", site), {"version": 2})) == "EMP-001 desarquivado."
    html = rows(client_of_ana)
    assert ">Editar<" in html and ">Arquivar<" in html
    assert "não está arquivado" in refused(client_of_ana.post(url("site_restore", site), {"version": 3}))


def test_a_forged_version_is_refused_not_a_crash(client_of_ana, ana):
    site = make_site(ana)
    refused(client_of_ana.post(url("site_archive", site), {"version": "²", "reason": "Teste"}))


def test_archiving_warns_what_stops_with_the_site(client_of_ana, ana):
    html = client_of_ana.get(url("site_archive", make_site(ana))).content.decode()
    assert "os projetos da obra ficam parados" in html and "não podem ser ganhos" in html
