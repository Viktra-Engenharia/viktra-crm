"""Rules of quotes, winning and cancelling (system design §4.1 to §4.3)."""
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.money import services as money
from apps.people.models import Client
from apps.projects.models import NoticeEvent, NoticeKind, Project, StageKind
from apps.sales import services
from apps.sales.catalogs import GENERIC_CHECKLIST, Sector, ServiceType
from apps.sales.models import ChecklistTemplate, LossClass, Quote, Stage, Status, Temperature
from apps.sales.services import SalesError
from apps.sites.models import Site, SiteType
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db

VALUE = 2_850_000


def today():
    return timezone.localdate()


def tomorrow():
    return today() + timedelta(days=1)


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def chefe(make_member):
    return make_member("chefe", "diretoria")


@pytest.fixture
def prospect(ana):
    return make_client(ana)


@pytest.fixture
def site(prospect):
    return make_site(prospect)


@pytest.fixture
def quote(ana, prospect):
    return new_quote(ana, client=prospect)


def make_site(client):
    return Site.objects.create(client=client, site_type=SiteType.RESIDENTIAL, address="Rua Exemplo, 1",
                               city="Cidade Exemplo")


def new_quote(actor, **fields):
    return services.create_quote(actor, **{
        "title": "Solar 6 kWp", "sector": Sector.SOLAR, "service_type": ServiceType.SOLAR_RESIDENTIAL,
        "responsible": actor, "value": VALUE, **fields})


def fresh(record):
    return type(record)._base_manager.get(pk=record.pk)


def act(service, actor, quote, *args, **kwargs):
    """Call the service as someone who has just opened the quote."""
    return service(actor, quote, fresh(quote).version, *args, **kwargs)


def sign(actor, quote):
    return act(services.save_contract, actor, quote, signed_on=today())


def agree(actor, quote, value=VALUE):
    money.save_payment_plan(actor, quote, fresh(quote).version,
                            [money.InstallmentInput("pix", value, today())])


def win(actor, quote, site, **kwargs):
    return act(services.win_quote, actor, quote, **{"closed_value": VALUE, "site": site, **kwargs})


def won(actor, quote, site):
    sign(actor, quote)
    agree(actor, quote)
    return win(actor, quote, site)


def cancel(actor, quote, reason="Cliente desistiu da obra"):
    return act(services.cancel_sale, actor, quote, reason=reason)


# --- opening a quote (§4.1 and §4.2) ---

def test_a_quote_of_a_prospect_starts_open_with_its_origin(ana, prospect, quote):
    assert (quote.code, quote.status, quote.stage) == ("ORC-001", Status.OPEN, Stage.NEW)
    assert (quote.origin, quote.created_by, quote.sent_on) == (prospect.origin, ana, None)


def test_the_first_quote_converts_the_lead_and_a_refused_one_does_not(ana, monkeypatch):
    carried = []
    monkeypatch.setattr("apps.work.services.carry_lead_records", lambda *args: carried.append(args))
    lead = make_lead(ana)
    with pytest.raises(SalesError, match="tipo"):
        new_quote(ana, lead=lead, service_type=ServiceType.BOILER)
    assert not Client.objects.exists()

    quote = new_quote(ana, lead=fresh(lead))
    assert quote.client.lead == lead
    assert len(carried) == 2  # the refused attempt was rolled back
    with pytest.raises(SalesError, match=quote.client.psp_code):
        new_quote(ana, lead=fresh(lead))


def test_the_place_and_the_responsible_must_be_valid(ana, prospect, make_member):
    other = make_site(make_client(ana, name="Outro Exemplo"))
    with pytest.raises(SalesError, match="deste prospect"):
        new_quote(ana, client=prospect, site=other)
    with pytest.raises(SalesError, match="pessoa ativa"):
        new_quote(ana, client=prospect, responsible=make_member("caio", active=False))
    assert not Quote.objects.exists()


# --- stages, temperature and sent date (§4.2) ---

def test_entering_negotiation_asks_temperature_and_the_sent_date(ana, quote):
    with pytest.raises(SalesError, match="temperatura"):
        act(services.move_stage, ana, quote, Stage.NEGOTIATING, sent_on=today())
    with pytest.raises(SalesError, match="enviado"):
        act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT)
    with pytest.raises(SalesError, match="enviado"):
        act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=tomorrow())

    sent = today() - timedelta(days=3)
    moved = act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=sent)
    assert (moved.temperature, moved.sent_on) == (Temperature.HOT, sent)

    back = act(services.move_stage, ana, quote, Stage.AWAITING_SEND)
    assert (back.temperature, back.sent_on) == ("", sent)
    again = act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.COLD, sent_on=today())
    assert again.sent_on == sent  # already sent: not asked nor counted again


def test_the_drive_file_moves_to_negotiation_only_with_a_sent_date(ana, quote):
    link = "https://drive.google.com/exemplo"
    saved = act(services.record_drive_file, ana, quote, drive_link=link, value=100)
    assert (saved.stage, saved.drive_link, saved.value, saved.sent_on) == (Stage.NEW, link, 100, None)
    with pytest.raises(SalesError, match="https"):
        act(services.record_drive_file, ana, quote, drive_link="http://exemplo.com", value=100)
    with pytest.raises(SalesError, match="temperatura"):
        act(services.record_drive_file, ana, quote, drive_link=link, value=100, sent_on=today())

    sent = act(services.record_drive_file, ana, quote, drive_link=link, value=200, sent_on=today(),
               temperature=Temperature.WARM)
    assert (sent.stage, sent.sent_on, sent.value) == (Stage.NEGOTIATING, today(), 200)


def test_editing_keeps_the_rules_and_refuses_stale_or_outside_fields(ana, quote):
    seen = quote.version
    edited = services.update_quote(ana, quote, seen, title="Solar 8 kWp", strategy="Aguarda o banco")
    assert (edited.title, edited.version) == ("Solar 8 kWp", seen + 1)
    with pytest.raises(StaleObject):
        services.update_quote(ana, quote, seen, title="Outro")
    with pytest.raises(SalesError, match="não pode ser alterado"):
        act(services.update_quote, ana, quote, status=Status.WON)
    with pytest.raises(SalesError, match="temperatura"):
        act(services.update_quote, ana, quote, stage=Stage.NEGOTIATING, sent_on=today())


def test_a_won_quote_keeps_its_place(ana, prospect, quote, site):
    won(ana, quote, site)
    assert act(services.update_quote, ana, quote, title="Solar 8 kWp", site=site).title == "Solar 8 kWp"
    with pytest.raises(SalesError, match="local"):
        act(services.update_quote, ana, quote, site=make_site(prospect))


# --- frozen, lost and reopened (§4.1 and §4.2) ---

def test_freezing_needs_a_date_and_losing_a_class(ana, quote):
    with pytest.raises(SalesError, match="retomar"):
        act(services.freeze_quote, ana, quote, resume_on=None)
    with pytest.raises(SalesError, match="classificação"):
        act(services.lose_quote, ana, quote, loss_class="")

    lost = act(services.lose_quote, ana, quote, loss_class=LossClass.PRICE, note="Achou caro")
    assert (lost.status, lost.closed_on, lost.status_note) == (Status.LOST, today(), "Achou caro")
    with pytest.raises(SalesError, match="em andamento"):
        act(services.freeze_quote, ana, quote, resume_on=tomorrow())


def test_reopening_asks_an_active_responsible_and_the_temperature(ana, quote, make_member):
    act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=today())
    act(services.freeze_quote, ana, quote, resume_on=tomorrow())
    Quote.objects.filter(pk=quote.pk).update(temperature="")
    with pytest.raises(SalesError, match="pessoa ativa"):
        act(services.reopen_quote, ana, quote, responsible=make_member("caio", active=False))
    with pytest.raises(SalesError, match="temperatura"):
        act(services.reopen_quote, ana, quote, responsible=ana)

    reopened = act(services.reopen_quote, ana, quote, responsible=ana, temperature=Temperature.WARM)
    assert (reopened.status, reopened.resume_on, reopened.temperature) == (Status.OPEN, None, Temperature.WARM)


def test_the_leads_tabs_of_frozen_and_lost_prospects(ana, chefe):
    frozen, lost, mixed, client = (make_client(ana, name=f"Exemplo {n}") for n in range(4))
    act(services.freeze_quote, ana, new_quote(ana, client=frozen), resume_on=tomorrow())
    for owner in (lost, mixed, client):
        act(services.lose_quote, ana, new_quote(ana, client=owner), loss_class=LossClass.PRICE)
    new_quote(ana, client=mixed)
    sold = new_quote(ana, client=client)
    won(ana, sold, make_site(client))
    fresh(sold).archive("Só para esconder")

    assert list(services.prospects_with_frozen_quote()) == [frozen]
    assert list(services.lost_prospects()) == [lost]


# --- contract and winning (§4.3) ---

def test_contract_dates_are_past_and_in_order(ana, quote, chefe):
    with pytest.raises(SalesError, match="futura"):
        act(services.save_contract, ana, quote, signed_on=tomorrow())
    with pytest.raises(SalesError, match="preparo"):
        act(services.save_contract, ana, quote, sent_on=today())
    with pytest.raises(SalesError, match="assinatura"):
        act(services.save_contract, ana, quote, prepared_on=today(), signed_on=today() - timedelta(days=1))

    sign(ana, quote)
    kept = act(services.save_contract, chefe, quote, model="Instalação", signed_on=today())
    assert (kept.contract_signed_by, kept.contract_model) == (ana, "Instalação")
    cleared = act(services.save_contract, ana, quote)
    assert (cleared.contract_signed_on, cleared.contract_signed_by) == (None, None)


@pytest.mark.parametrize("signed, plan, missing", [
    (True, None, "forma de pagamento"),
    (False, VALUE, "contrato assinado"),
    (True, VALUE - 1, "somando R\\$ 28.500,00"),
])
def test_neither_the_signature_nor_the_parcelas_alone_win(ana, quote, site, signed, plan, missing):
    if signed:
        sign(ana, quote)
    if plan:
        Quote.objects.filter(pk=quote.pk).update(value=plan)
        agree(ana, quote, plan)
    with pytest.raises(SalesError, match=missing):
        win(ana, quote, site)
    assert len(services.missing_to_win(quote, VALUE)) == 1
    assert fresh(quote).status == Status.OPEN and not Project.objects.exists()


def test_winning_gives_the_codes_one_project_and_the_notice(ana, chefe, prospect, quote, site):
    assert prospect.document == ""  # a missing CPF/CNPJ does not block
    sign(ana, quote)
    agree(ana, quote)
    seen = fresh(quote).version
    services.win_quote(chefe, quote, seen, closed_value=VALUE, site=site, technical_responsible=chefe)
    with pytest.raises(StaleObject):  # double click
        services.win_quote(chefe, quote, seen, closed_value=VALUE, site=site)
    with pytest.raises(SalesError, match="ganho"):
        win(ana, quote, site)

    sold = fresh(quote)
    assert (sold.status, sold.value, sold.site, sold.closed_on) == (Status.WON, VALUE, site, today())
    assert (fresh(site).obr_code, fresh(prospect).cli_code) == ("OBR-001", "CLI-001")
    project = Project.objects.get()
    assert (project.quote, project.value, project.technical_responsible) == (quote, VALUE, chefe)
    assert project.stages.get(kind=StageKind.CONTRACT).done
    assert NoticeEvent.objects.get().kind == NoticeKind.SALE


def test_a_refused_project_leaves_nothing_half_done(ana, prospect, quote, site, make_member):
    sign(ana, quote)
    agree(ana, quote)
    with pytest.raises(SalesError, match="pessoa ativa"):
        win(ana, quote, site, technical_responsible=make_member("caio", active=False))
    assert fresh(quote).status == Status.OPEN
    assert (fresh(site).obr_code, fresh(prospect).cli_code) == ("", "")


# --- cancelling (§4.3) ---

def test_only_admin_or_diretoria_cancel_with_a_reason(ana, chefe, make_member, quote, site):
    won(ana, quote, site)
    with pytest.raises(SalesError, match="Admin e Diretoria"):
        cancel(ana, quote)
    with pytest.raises(SalesError, match="motivo"):
        cancel(chefe, quote, reason="  ")
    assert cancel(make_member("adm", "admin"), quote).status == Status.CANCELLED


def test_cancelling_archives_the_project_and_removes_the_only_cli(ana, chefe, prospect, quote, site):
    won(ana, quote, site)
    cancel(chefe, quote)
    project = Project.all_objects.get()
    assert project.is_archived and project.archived_by == chefe
    assert fresh(prospect).cli_code == ""
    assert money.outstanding_balance(quote) == 0
    assert list(services.lost_prospects()) == [prospect]


def test_another_sale_keeps_the_cli_even_when_hidden(ana, chefe, prospect, quote, site):
    won(ana, quote, site)
    other = new_quote(ana, client=prospect)
    won(ana, other, site)
    fresh(other).archive("Só para esconder")
    cancel(chefe, quote)
    assert fresh(prospect).cli_code == "CLI-001"


def test_a_cancelled_sale_is_won_again_with_a_new_signature(ana, chefe, quote, site):
    won(ana, quote, site)
    cancel(chefe, quote)
    reopened = act(services.reopen_quote, ana, quote, responsible=ana)
    assert (reopened.status, reopened.contract_signed_on, reopened.closed_on) == (Status.OPEN, None, None)
    with pytest.raises(SalesError, match="contrato assinado"):
        win(ana, quote, site)

    sign(ana, quote)
    win(ana, quote, site)
    assert (Project.objects.count(), Project.all_objects.count()) == (1, 2)


# --- the checklist follows the quote (§3.3) ---

def test_a_new_quote_gets_its_checklist_and_a_new_type_changes_it(ana, quote):
    def names():
        return [item.name for item in quote.checklist.filter(archived_at=None)]

    assert names() == list(GENERIC_CHECKLIST)

    ChecklistTemplate.objects.create(service_type=ServiceType.SOLAR_RURAL, items=["Conta de luz rural"])
    act(services.update_quote, ana, quote, service_type=ServiceType.SOLAR_RURAL)
    assert names() == ["Conta de luz rural"]


# --- review findings ---

def test_value_sector_and_type_of_a_won_quote_do_not_change(ana, quote, site):
    won(ana, quote, site)
    for changes in ({"value": VALUE + 1}, {"service_type": ServiceType.SOLAR_RURAL},
                    {"sector": Sector.CLIMATE, "service_type": ServiceType.BOILER}):
        with pytest.raises(SalesError, match="orçamento ganho"):
            act(services.update_quote, ana, quote, **changes)
    act(services.update_quote, ana, quote, title="Novo título", value=VALUE)


def test_a_new_drive_file_keeps_the_first_sent_date(ana, quote):
    first = today() - timedelta(days=40)
    act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=first)
    act(services.move_stage, ana, quote, Stage.NEW)
    act(services.record_drive_file, ana, quote, drive_link="https://example.com/a", value=VALUE,
        sent_on=today(), temperature=Temperature.HOT)
    assert (fresh(quote).stage, fresh(quote).sent_on) == (Stage.NEGOTIATING, first)


def test_reopening_brings_the_checklist_up_to_date(ana, quote):
    act(services.freeze_quote, ana, quote, resume_on=tomorrow())
    ChecklistTemplate.objects.create(service_type=quote.service_type, items=["Item novo"])
    act(services.reopen_quote, ana, quote, responsible=ana)
    assert [item.name for item in quote.checklist.filter(archived_at=None)] == ["Item novo"]


# --- archiving (§1 and §4.3) ---

def test_archiving_needs_a_reason_and_hides_the_quote_from_every_change(ana, quote):
    with pytest.raises(SalesError, match="motivo"):
        act(services.archive_quote, ana, quote, reason=" ")
    seen = fresh(quote).version
    act(services.archive_quote, ana, quote, reason="Cadastro em dobro")
    assert not Quote.objects.exists()
    assert (fresh(quote).archived_by, fresh(quote).archive_reason) == (ana, "Cadastro em dobro")
    with pytest.raises(StaleObject):
        services.restore_quote(ana, quote, seen)
    with pytest.raises(SalesError, match="já está arquivado"):
        act(services.archive_quote, ana, quote, reason="De novo")
    with pytest.raises(SalesError, match="Desarquive"):
        act(services.update_quote, ana, quote, title="Outro")


def test_archiving_a_won_quote_only_hides_it(ana, quote, site):
    won(ana, quote, site)
    act(services.archive_quote, ana, quote, reason="Obra antiga")
    stored = fresh(quote)
    assert stored.status == Status.WON and Project.objects.get().quote == stored
    assert fresh(stored.client).cli_code

    act(services.restore_quote, ana, quote)
    assert Quote.objects.get().status == Status.WON
    with pytest.raises(SalesError, match="não está arquivado"):
        act(services.restore_quote, ana, quote)


def test_restoring_an_open_quote_needs_someone_still_on_the_team(ana, make_member, prospect):
    bia = make_member("bia", name="Bia Exemplo")
    quote = new_quote(ana, client=prospect, responsible=bia)
    act(services.archive_quote, ana, quote, reason="Parado")
    type(bia).objects.filter(pk=bia.pk).update(active=False)
    ChecklistTemplate.objects.create(service_type=quote.service_type, items=["Conta de luz"])

    with pytest.raises(SalesError, match="Bia Exemplo não está mais na equipe"):
        act(services.restore_quote, ana, quote)
    act(services.restore_quote, ana, quote, responsible=ana)
    assert Quote.objects.get().responsible == ana
    # The list of its type may have changed while it was archived.
    assert [item.name for item in quote.checklist.filter(archived_at=None)] == ["Conta de luz"]
