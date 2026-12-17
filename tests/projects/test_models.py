"""Projects, etapas and notices: codes and the rules the database enforces (system design §4.3, §4.5, §4.6)."""
from datetime import date

import pytest
from django.db import IntegrityError, transaction

from apps.projects.models import (ConferenceTemplate, NoticeEvent, NoticeKind, Project, ProjectNote, ProjectStage,
                                  StageActivity, StageKind, Status)
from apps.sales.catalogs import ServiceType
from tests.projects.factories import DAY, assert_refused, make_project, make_won_quote

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def project(ana):
    return make_project(make_won_quote(ana))


@pytest.fixture
def make_stage(project):
    def make(kind=StageKind.SURVEY, **fields):
        return ProjectStage.objects.create(project=project, kind=kind, **fields)
    return make


def refuses_creation(constraint, create):
    with pytest.raises(IntegrityError, match=constraint), transaction.atomic():
        create()


def test_project_code_is_numbered_inside_the_obra(ana, project):
    assert project.code == "OBR-001-PRO-01"
    project.archive("Venda cancelada")
    assert make_project(project.quote).code == "OBR-001-PRO-02"
    assert make_project(make_won_quote(ana)).code == "OBR-002-PRO-01"


def test_project_needs_the_obra_code(ana):
    quote = make_won_quote(ana)
    quote.site.obr_code = ""
    with pytest.raises(ValueError, match="OBR"):
        make_project(quote)


def test_one_live_project_per_quote(project):
    refuses_creation("projects_project_one_per_quote", lambda: make_project(project.quote))


def test_a_project_is_born_only_from_a_quote(ana):
    quote = make_won_quote(ana)
    refuses_creation("quote_id", lambda: Project.objects.create(
        site=quote.site, sector=quote.sector, service_type=quote.service_type, value=quote.value))


def test_valid_project_states_are_accepted(ana):
    for status, dates in [(Status.SCHEDULED, {"scheduled_on": DAY}), (Status.IN_PROGRESS, {}),
                          (Status.DONE, {"completed_on": DAY})]:
        make_project(make_won_quote(ana), status=status, **dates)
    assert Project.objects.count() == 3


@pytest.mark.parametrize("changes, constraint", [
    ({"code": "OBR-002-PRO-01"}, "code"),
    ({"service_type": ServiceType.BOILER}, "projects_project_type_of_sector"),
    ({"status": "other"}, "projects_project_status_valid"),
    ({"value": 0}, "projects_project_value_positive"),
    ({"roof": "other"}, "projects_project_roof_valid"),
    ({"status": Status.SCHEDULED}, "projects_project_scheduled_has_date"),
    ({"status": Status.DONE}, "projects_project_done_matches_completed_on"),
    ({"completed_on": DAY}, "projects_project_done_matches_completed_on"),
])
def test_project_rules(ana, project, changes, constraint):
    make_project(make_won_quote(ana))
    assert_refused(constraint, project, **changes)


FILE_LINKS = ["photos_link", "art_link", "homologation_link"]


@pytest.mark.parametrize("field", FILE_LINKS)
def test_project_file_links_are_https(project, field):
    Project.objects.filter(pk=project.pk).update(**{field: "https://drive.google.com/exemplo"})
    assert_refused(f"projects_project_{field}_https", project, **{field: "http://drive.google.com/x"})


def test_one_stage_of_each_kind(make_stage):
    make_stage()
    refuses_creation("projects_stage_once", make_stage)


def test_contract_stage_is_born_done(make_stage, ana):
    refuses_creation("projects_stage_contract_done", lambda: make_stage(StageKind.CONTRACT))
    make_stage(StageKind.CONTRACT, done=True, done_on=DAY, done_by=ana)


NA = {"na_reason": "Não há obra civil", "na_on": DAY}


@pytest.mark.parametrize("kind, changes, constraint", [
    (StageKind.SURVEY, {"kind": "other"}, "projects_stage_kind_valid"),
    (StageKind.SURVEY, {"done": True}, "projects_stage_done_by_and_on"),
    (StageKind.SURVEY, {"na_reason": "Sem motivo de quem"}, "projects_stage_na_complete"),
    (StageKind.SURVEY, {"ordered_on": DAY}, "projects_stage_material_dates_only_in_materials"),
    (StageKind.MATERIALS, {"ordered_on": DAY, "received_on": date(2026, 3, 9)},
     "projects_stage_received_after_ordered"),
])
def test_stage_rules(make_stage, kind, changes, constraint):
    assert_refused(constraint, make_stage(kind), **changes)


@pytest.mark.parametrize("kind", [StageKind.CONTRACT, StageKind.SURVEY])
def test_not_applicable_never_for_the_contract_or_a_done_stage(make_stage, ana, kind):
    stage = make_stage(kind, done=True, done_on=DAY, done_by=ana)
    assert_refused("projects_stage_na_only_on_open_work", stage, na_by=ana, **NA)


def test_activity_rules(make_stage):
    stage = make_stage()
    activity = StageActivity.objects.create(stage=stage, name="Visita no local")
    assert_refused("projects_activity_done_by_and_on", activity, done=True)
    refuses_creation("projects_activity_name_once",
                     lambda: StageActivity.objects.create(stage=stage, name="Visita no local"))
    activity.archive("Retirada da etapa")
    StageActivity.objects.create(stage=stage, name="Visita no local")


def test_note_has_text(project):
    refuses_creation("projects_note_has_text", lambda: ProjectNote.objects.create(project=project, text=""))


def make_notice(project, **fields):
    return NoticeEvent.objects.create(**{"project": project, "kind": NoticeKind.SALE, "text": "Venda fechada",
                                         **fields})


@pytest.mark.parametrize("changes, constraint", [
    ({"kind": "other"}, "projects_notice_kind_valid"),
    ({"text": ""}, "projects_notice_has_text"),
    ({"resolved_at": "2026-03-10T12:00:00Z"}, "projects_notice_resolved_by_and_at"),
])
def test_notice_rules(project, changes, constraint):
    assert_refused(constraint, make_notice(project), **changes)


def test_one_pending_notice_per_subject(project, ana):
    subject = {"kind": NoticeKind.SCHEDULING, "subject": "schedule"}
    first = make_notice(project, **subject)
    make_notice(project)
    make_notice(project)
    refuses_creation("projects_notice_one_pending_per_subject", lambda: make_notice(project, **subject))
    first.resolved_at, first.resolved_by = "2026-03-10T12:00:00Z", ana
    first.save()
    make_notice(project, **subject)


@pytest.mark.parametrize("service_type, constraint", [
    (ServiceType.BOILER, "service_type"),
    ("other", "projects_conference_template_type_valid"),
])
def test_one_conference_template_per_type(service_type, constraint):
    ConferenceTemplate.objects.create(service_type=ServiceType.BOILER, items=["Item de exemplo"])
    refuses_creation(constraint, lambda: ConferenceTemplate.objects.create(service_type=service_type, items=[]))
