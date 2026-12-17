"""Rules of projects, etapas and notices (system design §4.3 to §4.6 and §4.8)."""
from datetime import date, time, timedelta

import pytest
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.core.models import TeamMember
from apps.money import services as money
from apps.projects import services
from apps.projects.models import NoticeKind, Project, ProjectStage, StageKind, Status
from apps.projects.services import ProjectError
from apps.sales.catalogs import ServiceType
from apps.sales.models import Status as QuoteStatus
from apps.work.models import Contact, ContactKind, Task
from tests.projects.factories import DAY, make_won_quote

pytestmark = pytest.mark.django_db


def today():
    return timezone.localdate()


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def bia(make_member):
    return make_member("bia")


@pytest.fixture
def project(ana):
    return services.create_project(ana, make_won_quote(ana))


def stage_of(project, kind):
    return ProjectStage.objects.get(project=project, kind=kind)


def fresh(record):
    return type(record)._base_manager.get(pk=record.pk)


def mark(actor, project, kind, done=True):
    stage = stage_of(project, kind)
    return services.mark_stage(actor, stage, stage.version, done=done)


def schedule(actor, project, on=None):
    return services.schedule_project(actor, project, fresh(project).version,
                                     scheduled_on=on or today() + timedelta(days=5))


def status_to(actor, project, status):
    return services.set_status(actor, project, fresh(project).version, status)


def close_every_stage(actor, project):
    for kind in StageKind.values[1:]:
        mark(actor, project, kind)


def texts(actor, kind=None):
    return [event.text for event in services.pending_notices(actor) if kind in (None, event.kind)]


# --- birth and cancelling (§4.3) ---

def test_a_won_quote_becomes_a_project_with_the_contract_done_and_six_open(ana, bia):
    quote = make_won_quote(ana)
    project = services.create_project(bia, quote)

    assert (project.code, project.value, project.status) == ("OBR-001-PRO-01", quote.value,
                                                             Status.AWAITING_SCHEDULE)
    assert project.technical_responsible == ana
    assert project.created_by == bia
    stages = list(project.stages.all())
    assert [stage.kind for stage in stages] == StageKind.values
    assert (stages[0].done, stages[0].done_on, stages[0].done_by) == (True, DAY, ana)
    assert not any(stage.done for stage in stages[1:])
    assert texts(ana, NoticeKind.SALE) == [f"Venda fechada: {quote.code} virou o projeto OBR-001-PRO-01"]


def test_project_needs_a_won_quote_with_an_obra_code(ana):
    open_quote = make_won_quote(ana, status=QuoteStatus.OPEN, closed_on=None)
    with pytest.raises(ProjectError, match="ganho"):
        services.create_project(ana, open_quote)

    quote = make_won_quote(ana)
    quote.site.obr_code = ""
    quote.site.save()
    with pytest.raises(ProjectError, match="OBR"):
        services.create_project(ana, quote)
    assert not Project.objects.exists()


def test_a_double_click_gives_one_project(ana, project):
    with pytest.raises(ProjectError, match=project.code):
        services.create_project(ana, project.quote)
    assert Project.objects.count() == 1


def test_an_inactive_person_neither_acts_nor_takes_a_project(ana, make_member):
    gone = make_member("caio", active=False)
    with pytest.raises(ProjectError, match="Entre de novo"):
        services.create_project(gone, make_won_quote(ana))
    with pytest.raises(ProjectError, match="pessoa ativa"):
        services.create_project(ana, make_won_quote(ana), technical_responsible=gone)


def test_a_new_project_gets_the_examples_and_the_conference_items_of_its_type(ana):
    project = services.create_project(ana, make_won_quote(ana))
    names = [a.name for a in stage_of(project, StageKind.SURVEY).activities.all()]
    assert names == ["Visita no local", "Projeto elétrico", "Homologação na concessionária"]
    testing = {a.name: a.is_conference for a in stage_of(project, StageKind.TESTING).activities.all()}
    assert testing["Vistoria da concessionária"] is False
    assert testing["Aterramento medido"] is True

    # A conference item with the name of an example activity appears once, as a conference item.
    services.save_conference_template(ana, ServiceType.SOLAR_RESIDENTIAL, None, ["ativação do sistema"])
    other = services.create_project(ana, make_won_quote(ana))
    testing = [(a.name, a.is_conference) for a in stage_of(other, StageKind.TESTING).activities.all()]
    assert testing == [("Vistoria da concessionária", False), ("ativação do sistema", True)]


def test_cancelling_the_sale_archives_the_project(ana, make_member, project):
    boss = make_member("dora", "diretoria")
    with pytest.raises(ProjectError, match="Admin e Diretoria"):
        services.archive_cancelled_project(ana, project.quote, reason="Desistiu")

    services.archive_cancelled_project(boss, project.quote, reason="Desistiu")

    archived = fresh(project)
    assert (archived.archive_reason, archived.archived_by) == ("Venda cancelada: Desistiu", boss)
    assert texts(boss, NoticeKind.PURCHASE) == []
    # Winning the reopened quote again creates a new project.
    assert services.create_project(ana, project.quote).code == "OBR-001-PRO-02"


# --- technical data, schedule and situação (§3.2 and §4.5) ---

def test_technical_data_is_edited_over_the_version_seen(ana, bia, project):
    seen = project.version
    saved = services.update_project(ana, project, seen, technical_responsible=bia, consumer_unit=" 123 ",
                                    photos_link="https://drive.google.com/exemplo")
    assert (saved.technical_responsible, saved.consumer_unit) == (bia, "123")
    with pytest.raises(StaleObject):
        services.update_project(bia, project, seen, utility="Outra")


@pytest.mark.parametrize("changes, message", [
    ({"photos_link": "http://drive.google.com/x"}, "https"),
    ({"roof": "other"}, "telhado"),
    ({"technical_responsible": None}, "pessoa ativa"),
    ({"value": 1}, "não pode ser alterado"),
])
def test_refused_technical_data(ana, project, changes, message):
    with pytest.raises(ProjectError, match=message):
        services.update_project(ana, project, project.version, **changes)


def test_scheduling_and_rescheduling_keep_one_pending_notice(ana, project):
    saved = schedule(ana, project, date(2027, 1, 12))
    assert (saved.status, saved.scheduled_on) == (Status.SCHEDULED, date(2027, 1, 12))
    assert texts(ana, NoticeKind.SCHEDULING) == ["Instalação agendada para 12 jan 2027"]

    schedule(ana, project, date(2027, 2, 3))
    assert texts(ana, NoticeKind.SCHEDULING) == []
    assert texts(ana, NoticeKind.DEADLINE) == ["Instalação reagendada para 03 fev 2027"]


def test_situacao_by_hand(ana, project):
    with pytest.raises(ProjectError, match="Concluir"):
        status_to(ana, project, Status.DONE)
    with pytest.raises(ProjectError, match="data"):
        status_to(ana, project, Status.SCHEDULED)

    schedule(ana, project)
    saved = status_to(ana, project, Status.AWAITING_SCHEDULE)
    assert saved.scheduled_on is None
    assert texts(ana, NoticeKind.DEADLINE) == ["Instalação desmarcada, sem data por enquanto"]


# --- etapas (§4.5) ---

def test_only_infrastructure_or_installation_start_a_scheduled_project(ana, project):
    schedule(ana, project)
    stage = mark(ana, project, StageKind.SURVEY)
    assert (stage.done_on, stage.done_by) == (today(), ana)
    assert fresh(project).status == Status.SCHEDULED
    mark(ana, project, StageKind.INFRASTRUCTURE)
    assert fresh(project).status == Status.IN_PROGRESS


def test_the_installation_notice_leaves_when_the_mark_is_undone(ana, project):
    mark(ana, project, StageKind.INSTALLATION)
    assert texts(ana, NoticeKind.INSTALLATION) == ["Instalação concluída"]
    stage = mark(ana, project, StageKind.INSTALLATION, done=False)
    assert (stage.done, stage.done_on, stage.done_by) == (False, None, None)
    assert texts(ana, NoticeKind.INSTALLATION) == []


def test_a_stage_changed_by_someone_else_is_not_overwritten(ana, bia, project):
    seen = stage_of(project, StageKind.SURVEY)
    mark(bia, project, StageKind.SURVEY)
    with pytest.raises(StaleObject):
        services.mark_stage(ana, seen, seen.version, done=True)


def test_the_contract_stage_is_never_unmarked(ana, project):
    with pytest.raises(ProjectError, match="Cancelar venda"):
        mark(ana, project, StageKind.CONTRACT, done=False)


def test_a_new_or_changed_deadline_raises_a_notice(ana, bia, make_member, project):
    def edit(responsible, deadline):
        stage = stage_of(project, StageKind.SURVEY)
        return services.edit_stage(ana, stage, stage.version, responsible=responsible, deadline=deadline)

    assert edit(bia, date(2027, 1, 12)).responsible == bia
    assert texts(ana, NoticeKind.DEADLINE) == ["Prazo da etapa Levantamento técnico definido: 12 jan 2027"]
    edit(bia, None)
    assert texts(ana, NoticeKind.DEADLINE) == ["Prazo da etapa Levantamento técnico mudou: sem prazo"]
    with pytest.raises(ProjectError, match="pessoa ativa"):
        edit(make_member("caio", active=False), None)


def test_not_applicable_needs_a_reason_and_can_be_undone(ana, project):
    def not_applicable(kind, reason):
        stage = stage_of(project, kind)
        return services.mark_not_applicable(ana, stage, stage.version, reason=reason)

    for reason, message in [("  ", "motivo"), ("x" * 201, "200 caracteres")]:
        with pytest.raises(ProjectError, match=message):
            not_applicable(StageKind.SURVEY, reason)
    with pytest.raises(ProjectError, match="contrato"):
        not_applicable(StageKind.CONTRACT, "Sem contrato")
    mark(ana, project, StageKind.MATERIALS)
    with pytest.raises(ProjectError, match="já foi feita"):
        not_applicable(StageKind.MATERIALS, "Sem material")

    stage = not_applicable(StageKind.SURVEY, "Sem visita")
    assert (stage.na_reason, stage.na_by, stage.na_on) == ("Sem visita", ana, today())
    stage = services.undo_not_applicable(ana, stage, stage.version)
    assert (stage.na_reason, stage.na_by, stage.na_on) == ("", None, None)


def test_material_dates_and_the_forecast_notice(ana, project):
    def save(ordered_on=None, expected_on=None, received_on=None):
        stage = stage_of(project, StageKind.MATERIALS)
        return services.save_material_dates(ana, stage, stage.version, ordered_on=ordered_on,
                                            expected_on=expected_on, received_on=received_on)

    with pytest.raises(ProjectError, match="antes do pedido"):
        save(ordered_on=date(2027, 1, 10), received_on=date(2027, 1, 9))
    save(expected_on=date(2027, 1, 20))
    assert texts(ana, NoticeKind.MATERIALS_FORECAST) == [
        "Previsão de entrega dos materiais informada: 20 jan 2027"]
    save(expected_on=date(2027, 1, 25))
    assert texts(ana, NoticeKind.DEADLINE) == ["Previsão de entrega dos materiais mudou para 25 jan 2027"]
    save()
    assert texts(ana, NoticeKind.DEADLINE) == ["Materiais: previsão retirada, sem data por enquanto"]

    survey = stage_of(project, StageKind.SURVEY)
    with pytest.raises(ProjectError, match="materiais"):
        services.save_material_dates(ana, survey, survey.version, ordered_on=DAY, expected_on=None,
                                     received_on=None)


def test_late_stages_are_open_ones_of_live_projects(ana, project):
    def with_deadline(owner, kind, days):
        stage = stage_of(owner, kind)
        return services.edit_stage(ana, stage, stage.version, responsible=None,
                                   deadline=today() + timedelta(days=days))

    late = with_deadline(project, StageKind.SURVEY, -2)
    with_deadline(project, StageKind.MATERIALS, 0)
    with_deadline(project, StageKind.INFRASTRUCTURE, -3)
    mark(ana, project, StageKind.INFRASTRUCTURE)
    archived = services.create_project(ana, make_won_quote(ana))
    with_deadline(archived, StageKind.SURVEY, -1)
    archived.archive("Teste")
    assert list(services.late_stages()) == [late]


@pytest.mark.parametrize("frozen", ["project", "obra"])
def test_an_archived_project_or_obra_is_frozen(ana, project, frozen):
    stage = stage_of(project, StageKind.SURVEY)
    activity = stage.activities.first()
    (project if frozen == "project" else project.site).archive("Teste")
    version = fresh(project).version
    attempts = [
        lambda: services.mark_stage(ana, stage, stage.version, done=True),
        lambda: services.edit_stage(ana, stage, stage.version, responsible=None, deadline=DAY),
        lambda: services.mark_not_applicable(ana, stage, stage.version, reason="Sem visita"),
        lambda: services.mark_activity(ana, activity, activity.version, done=True),
        lambda: services.add_activity(ana, stage, "Nova"),
        lambda: services.schedule_project(ana, project, version, scheduled_on=DAY),
        lambda: services.set_status(ana, project, version, Status.IN_PROGRESS),
        lambda: services.conclude_project(ana, project, version),
    ]
    for attempt in attempts:
        with pytest.raises(ProjectError, match="arquivad"):
            attempt()


# --- concluding (§4.5) ---

def test_concluding_is_refused_while_a_stage_is_open(ana, project):
    pending = services.pending_to_conclude(ana, project)
    assert pending.blockers[0] == "Falta concluir a etapa «Levantamento técnico»"
    assert pending.blockers[-1] == "Falta concluir a etapa «Entrega ao cliente» (sem reunião de entrega marcada)"
    assert len(pending.blockers) == 6
    with pytest.raises(ProjectError, match="Não dá para concluir"):
        services.conclude_project(ana, project, project.version, confirmed=True)

    Contact.objects.create(client=project.site.client, project=project, kind=ContactKind.DELIVERY_MEETING,
                           area="posvenda", happens_on=date(2027, 1, 12), happens_at=time(9, 0), registered_by=ana)
    assert services.pending_to_conclude(ana, project).blockers[-1].endswith(
        "(reunião de entrega marcada para 12/01 às 09:00, ainda não realizada)")


def test_open_tasks_and_balance_ask_for_confirmation(ana, make_member, project, monkeypatch):
    collector = make_member("eva", "cobranca")
    monkeypatch.setattr(money, "outstanding_balance", lambda quote: 123_456)
    close_every_stage(ana, project)
    Task.objects.create(what="Enviar manual", requested_by=ana, responsible=ana, deadline=DAY, project=project)

    # The balance exists only for whoever collects.
    assert services.pending_to_conclude(ana, project).warnings == ("Tarefa aberta: Enviar manual (com Ana)",)
    assert services.pending_to_conclude(collector, project).warnings[-1] == "Saldo a receber: R$ 1.234,56"

    version = fresh(project).version
    with pytest.raises(ProjectError, match="Confirme"):
        services.conclude_project(ana, project, version)
    saved = services.conclude_project(ana, project, version, confirmed=True)
    assert (saved.status, saved.completed_on) == (Status.DONE, today())


def test_a_concluded_project_is_reopened_only_through_the_situacao(ana, project):
    close_every_stage(ana, project)
    services.conclude_project(ana, project, fresh(project).version)
    with pytest.raises(ProjectError, match="concluído"):
        mark(ana, project, StageKind.SURVEY, done=False)
    with pytest.raises(ProjectError, match="concluído"):
        schedule(ana, project)

    assert status_to(ana, project, Status.IN_PROGRESS).completed_on is None
    mark(ana, project, StageKind.SURVEY, done=False)


# --- activities and observações (§3.2 and §3.3) ---

def test_activities_are_added_marked_and_retired(ana, project):
    testing = stage_of(project, StageKind.TESTING)
    added = services.add_activity(ana, testing, "  Teste de carga ")
    assert (added.name, added.is_conference) == ("Teste de carga", True)
    with pytest.raises(ProjectError, match="já tem"):
        services.add_activity(ana, testing, "TESTE DE CARGA")
    with pytest.raises(ProjectError, match="Escreva"):
        services.add_activity(ana, testing, " ")

    marked = services.mark_activity(ana, added, added.version, done=True)
    assert (marked.done_on, marked.done_by) == (today(), ana)
    services.remove_activity(ana, marked, marked.version)
    assert fresh(marked).is_archived
    with pytest.raises(ProjectError, match="não encontrada"):
        services.mark_activity(ana, marked, fresh(marked).version, done=False)
    services.add_activity(ana, testing, "Teste de carga")


def test_observacoes_are_archived_and_restored_never_deleted(ana, project):
    with pytest.raises(ProjectError, match="Escreva"):
        services.add_note(ana, project, "  ")
    note = services.add_note(ana, project, "Portão azul na lateral")
    assert note.created_by == ana
    with pytest.raises(ProjectError, match="motivo"):
        services.archive_note(ana, note, note.version, reason="")

    note = services.archive_note(ana, note, note.version, reason="Repetida")
    assert (note.archived_by, note.archive_reason) == (ana, "Repetida")
    assert not services.restore_note(ana, note, note.version).is_archived

    project.archive("Teste")
    with pytest.raises(ProjectError, match="arquivado"):
        services.add_note(ana, project, "Outra")


# --- conference templates (§3.3) ---

def test_the_team_edits_the_conference_list_of_a_type(ana, project):
    assert "Aterramento medido" in services.conference_items(ServiceType.SOLAR_RESIDENTIAL)
    template = services.save_conference_template(ana, ServiceType.BOILER, None, [" Sem vazamentos "])
    assert template.items == ["Sem vazamentos"]
    assert services.conference_items(ServiceType.BOILER) == ["Sem vazamentos"]

    with pytest.raises(StaleObject):  # someone else created the list first
        services.save_conference_template(ana, ServiceType.BOILER, None, ["Outro"])
    for items, message in [(["A", "a"], "repetido"), ([""], "vazio"), (["x" * 121], "120")]:
        with pytest.raises(ProjectError, match=message):
            services.save_conference_template(ana, ServiceType.BOILER, template.version, items)
    services.save_conference_template(ana, ServiceType.BOILER, template.version, [])
    assert services.conference_items(ServiceType.BOILER) == []

    before = stage_of(project, StageKind.TESTING).activities.count()
    services.save_conference_template(ana, ServiceType.SOLAR_RESIDENTIAL, None, ["Só um"])
    assert stage_of(project, StageKind.TESTING).activities.count() == before


# --- avisar o cliente (§4.6 and §4.8) ---

def test_each_profile_sees_and_resolves_only_its_notices(ana, make_member, project):
    collector = make_member("eva", "cobranca")
    boss = make_member("dora", "diretoria")
    services.raise_notice(ana, project, NoticeKind.BILLING, "Cobrança enviada ao cliente")
    services.raise_notice(ana, project, NoticeKind.PURCHASE, "Materiais comprados")

    assert [e.kind for e in services.pending_notices(ana)] == ["sale"]
    assert [e.kind for e in services.pending_notices(collector)] == ["sale", "billing"]
    shown = list(services.pending_notices(boss))
    assert [e.kind for e in shown] == ["sale", "billing", "purchase"]

    assert services.resolve_notices(ana, project, shown) == 1
    assert [e.kind for e in services.pending_notices(boss)] == ["billing", "purchase"]
    assert fresh(shown[0]).resolved_by == ana
    # Only what was shown is resolved.
    assert services.resolve_notices(boss, project, shown[:2]) == 1
    assert [e.kind for e in services.pending_notices(boss)] == ["purchase"]


def test_a_repeated_notice_does_not_pile_up(ana, project):
    first = services.raise_notice(ana, project, NoticeKind.BILLING, "Cobrança enviada ao cliente")
    assert services.raise_notice(ana, project, NoticeKind.BILLING, "Cobrança enviada ao cliente") == first
    same = services.raise_notice(ana, project, NoticeKind.DEADLINE, "Data A", subject="x")
    assert services.raise_notice(ana, project, NoticeKind.DEADLINE, "Data A", subject="x") == same
    newer = services.raise_notice(ana, project, NoticeKind.DEADLINE, "Data B", subject="x")
    assert newer != same and fresh(same).is_archived

    # Archiving only hides: a cobrança of an archived project is recorded without failing.
    project.archive("Teste")
    assert services.raise_notice(ana, project, NoticeKind.BILLING, "Cobrança enviada ao cliente").pk
    assert texts(ana) == []


# --- review findings ---

def test_an_old_object_of_a_deactivated_or_demoted_member_does_not_act(ana, project, make_member):
    boss = make_member("chefe", "diretoria")
    services.raise_notice(ana, project, NoticeKind.PURCHASE, "Compra de exemplo")
    TeamMember.objects.filter(pk=boss.pk).update(is_diretoria=False)
    assert texts(boss, NoticeKind.PURCHASE) == []
    with pytest.raises(ProjectError, match="Só Admin"):
        services.archive_cancelled_project(boss, project.quote, reason="x")
    TeamMember.objects.filter(pk=ana.pk).update(active=False)
    assert texts(ana) == []
    with pytest.raises(ProjectError, match="Entre de novo"):
        services.add_note(ana, project, "x")
