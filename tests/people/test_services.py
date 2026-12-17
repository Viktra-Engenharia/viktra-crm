"""Rules of leads, prospects and clients (system design §3.2 and §4.1)."""
from datetime import date

import pytest
from django.core.exceptions import PermissionDenied

from apps.core.audit import StaleObject
from apps.people import services
from apps.people.models import Client, Lead, PersonType
from apps.sales.catalogs import Origin, Sector
from apps.work import services as work_services
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def bia(make_member):
    return make_member("bia")


@pytest.fixture
def carried(monkeypatch):
    """Contacts and tasks belong to apps.work: here only the call is checked."""
    calls = []
    monkeypatch.setattr(work_services, "carry_lead_records", lambda *args: calls.append(args))
    return calls


def test_create_lead_records_who_did_it(ana, bia):
    lead = services.create_lead(ana, name="  Carlos Teste ", responsible=bia, origin=Origin.INSTAGRAM,
                                interest=Sector.SOLAR)
    assert (lead.code, lead.name, lead.responsible, lead.created_by) == ("LEAD-001", "Carlos Teste", bia, ana)


def test_create_prospect_directly(ana):
    client = services.create_prospect(ana, name="Loja Teste", responsible=ana, origin=Origin.REFERRAL,
                                      person_type=PersonType.COMPANY)
    assert (client.psp_code, client.cli_code, client.lead, client.created_by) == ("PSP-001", "", None, ana)


@pytest.mark.parametrize("create", [services.create_lead, services.create_prospect])
@pytest.mark.parametrize("fields, message", [
    ({"name": "   "}, "Informe o nome."),
    ({"origin": "radio"}, "Origem"),
    ({"email": "sem-arroba"}, "E-mail"),
])
def test_bad_data_is_refused_with_a_message(ana, create, fields, message):
    with pytest.raises(services.PeopleError, match=message):
        create(ana, **{"name": "Carlos Teste", "responsible": ana, "origin": Origin.EVENT, **fields})


@pytest.mark.parametrize("create", [services.create_lead, services.create_prospect])
def test_responsible_must_be_active(ana, make_member, create):
    gone = make_member("caio", active=False)
    with pytest.raises(services.PeopleError, match="pessoa ativa da equipe"):
        create(ana, name="Carlos Teste", responsible=gone, origin=Origin.EVENT)


def test_an_inactive_person_may_do_nothing(ana, make_member):
    gone = make_member("caio", active=False)
    with pytest.raises(PermissionDenied):
        services.create_lead(gone, name="Carlos Teste", responsible=ana, origin=Origin.EVENT)


def test_duplicates_by_phone_and_similar_name(ana):
    client = make_client(ana, name="José Pereira Lima", phone="(16) 99999-0001")
    lead = make_lead(ana, name="Jose Pereira")
    typo = make_lead(ana, name="Joze Pereyra Lima")
    make_lead(ana, name="Outra Pessoa", phone="(16) 98888-0002")
    make_lead(ana, name="José Pereira").archive("Cadastro duplicado")

    found = services.possible_duplicates("jose pereira lima", "+55 16 99999-0001")
    assert {d.record: d.reasons for d in found} == {
        client: ("mesmo telefone", "nome parecido"), lead: ("nome parecido",), typo: ("nome parecido",)}
    assert services.possible_duplicates("jose pereira lima", exclude_lead=lead, exclude_client=client) \
        == [services.Duplicate(typo, ("nome parecido",))]
    assert services.possible_duplicates("", "123") == []


def test_a_converted_lead_is_not_reported_twice(ana):
    lead = make_lead(ana, name="Marta Teste")
    client = make_client(ana, name="Marta Teste", lead=lead)
    assert [d.record for d in services.possible_duplicates("Marta Teste")] == [client]


def test_open_leads_leaves_out_archived_and_converted(ana):
    open_lead = make_lead(ana)
    make_lead(ana).archive("Sem interesse")
    converted = make_lead(ana)
    make_client(ana, lead=converted).archive("Cadastro errado")
    assert list(services.open_leads()) == [open_lead]


def test_convert_lead_copies_the_data_and_carries_the_records(ana, bia, carried):
    lead = make_lead(bia, name="Rita Teste", phone="(16) 90000-0003", city="Cidade Exemplo", note="Telhado novo",
                     person_type=PersonType.COMPANY)
    client = services.convert_lead(ana, lead, lead.version)
    assert (client.lead, client.name, client.phone, client.city, client.note, client.person_type,
            client.origin, client.responsible, client.created_by) == (
        lead, "Rita Teste", "(16) 90000-0003", "Cidade Exemplo", "Telhado novo", PersonType.COMPANY,
        lead.origin, bia, ana)
    assert carried == [(ana, lead, client)]
    lead.refresh_from_db()
    assert (lead.version, lead.updated_by) == (2, ana)


def test_a_lead_is_converted_only_once(ana, carried):
    lead = make_lead(ana)
    services.convert_lead(ana, lead, lead.version)
    with pytest.raises(services.PeopleError, match="já virou o prospect PSP-001"):
        services.convert_lead(ana, lead, lead.version)
    assert Client.objects.count() == 1


def test_stale_or_archived_lead_is_not_converted(ana, carried):
    lead = make_lead(ana)
    seen = lead.version
    lead.save()
    with pytest.raises(StaleObject):
        services.convert_lead(ana, lead, seen)
    lead.archive("Sem interesse")
    with pytest.raises(services.PeopleError, match="arquivado"):
        services.convert_lead(ana, lead, lead.version)
    assert not Client.all_objects.exists()


def test_conversion_is_all_or_nothing(ana, monkeypatch):
    def fail(*args):
        raise work_services.WorkError("falhou")
    monkeypatch.setattr(work_services, "carry_lead_records", fail)
    lead = make_lead(ana)
    with pytest.raises(work_services.WorkError):
        services.convert_lead(ana, lead, lead.version)
    assert not Client.all_objects.exists()
    assert Lead.objects.get().version == 1


def test_client_code_is_given_once(ana, bia):
    client = make_client(ana)
    stale = Client.objects.get(pk=client.pk)
    assert services.ensure_client_code(bia, client) == "CLI-001"
    assert services.ensure_client_code(bia, stale) == "CLI-001"
    assert (client.cli_code, client.version, stale.cli_code) == ("CLI-001", 2, "CLI-001")
    client.refresh_from_db()
    assert (client.cli_code, client.updated_by) == ("CLI-001", bia)


def test_released_client_code_is_never_reused(ana, make_member):
    boss = make_member("dora", "diretoria")
    client = make_client(ana)
    services.ensure_client_code(ana, client)
    with pytest.raises(PermissionDenied):
        services.release_client_code(ana, client)
    services.release_client_code(boss, client)
    assert Client.objects.get().cli_code == ""
    assert services.ensure_client_code(ana, client) == "CLI-002"


# --- editing (review findings) ---

def test_a_lead_and_a_prospect_can_be_edited(ana, bia):
    lead, client = make_lead(ana), make_client(ana)
    lead = services.update_lead(ana, lead, lead.version, name=" Novo Nome ", responsible=bia,
                                next_contact=date(2030, 1, 2))
    assert (lead.name, lead.responsible, lead.next_contact, lead.updated_by) == (
        "Novo Nome", bia, date(2030, 1, 2), ana)
    client = services.update_prospect(ana, client, client.version, phone="(16) 99999-0002", responsible=bia)
    assert (client.phone, client.responsible) == ("(16) 99999-0002", bia)
    with pytest.raises(StaleObject):
        services.update_lead(ana, lead, lead.version - 1, note="x")
    with pytest.raises(services.PeopleError, match="não pode ser alterado"):
        services.update_prospect(ana, client, client.version, cli_code="CLI-999")


def test_archive_and_restore_a_lead(ana):
    lead = make_lead(ana)
    with pytest.raises(services.PeopleError, match="motivo"):
        services.archive_lead(ana, lead, lead.version, reason="  ")
    archived = services.archive_lead(ana, lead, lead.version, reason="Cadastro duplicado")
    assert (archived.is_archived, archived.archived_by, archived.archive_reason) == (True, ana, "Cadastro duplicado")
    assert lead not in services.open_leads()
    with pytest.raises(StaleObject):
        services.restore_lead(ana, lead, lead.version)
    with pytest.raises(services.PeopleError, match="já está arquivado"):
        services.archive_lead(ana, lead, archived.version, reason="De novo")
    restored = services.restore_lead(ana, lead, archived.version)
    assert not restored.is_archived and lead in services.open_leads()
    with pytest.raises(services.PeopleError, match="não está arquivado"):
        services.restore_lead(ana, lead, restored.version)


def test_restoring_the_lead_of_someone_gone_asks_who_takes_over(ana, bia):
    lead = services.archive_lead(ana, make_lead(bia), 1, reason="Sem retorno")
    bia.active = False
    bia.save()
    with pytest.raises(services.PeopleError, match="Escolha quem assume"):
        services.restore_lead(ana, lead, lead.version)
    restored = services.restore_lead(ana, lead, lead.version, responsible=ana)
    assert (restored.responsible, restored.is_archived) == (ana, False)


def test_a_converted_lead_is_not_archived(ana, carried):
    lead = make_lead(ana)
    services.convert_lead(ana, lead, lead.version)
    lead.refresh_from_db()
    with pytest.raises(services.PeopleError, match="já virou o prospect"):
        services.archive_lead(ana, lead, lead.version, reason="Sem retorno")
