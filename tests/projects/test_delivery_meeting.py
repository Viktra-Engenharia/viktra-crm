"""Reunião de entrega (system design §4.5 and §4.6)."""
from datetime import time, timedelta

import pytest
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.projects import services
from apps.projects.models import NoticeKind, StageKind
from apps.projects.services import ProjectError
from apps.work import services as work
from apps.work.models import ContactKind, Satisfaction
from tests.projects.factories import make_won_quote

pytestmark = pytest.mark.django_db

AT = time(14, 30)


def days(number):
    return timezone.localdate() + timedelta(days=number)


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def project(ana):
    return services.create_project(ana, make_won_quote(ana))


def book(actor, project, on=None, **fields):
    return services.book_delivery_meeting(actor, project, happens_on=on or days(2), happens_at=AT,
                                          **{"team": [actor], **fields})


def hold(actor, meeting, **fields):
    return services.hold_delivery_meeting(actor, meeting, meeting.version, **{
        "notes": "Tudo conferido", "satisfaction": Satisfaction.SATISFIED, **fields})


def notices(actor):
    return [(event.kind, event.text) for event in services.pending_notices(actor).filter(subject="delivery_meeting")]


def handover(project):
    return project.stages.get(kind=StageKind.HANDOVER)


def test_booking_creates_one_open_meeting_and_a_notice(ana, project):
    with pytest.raises(ProjectError, match="pelo menos uma pessoa"):
        book(ana, project, team=[])
    meeting = book(ana, project, client_participants="Pessoa Exemplo")
    assert (meeting.kind, meeting.area, meeting.client, meeting.registered_by) == (
        ContactKind.DELIVERY_MEETING, "posvenda", project.quote.client, ana)
    assert list(meeting.team.all()) == [ana]
    assert notices(ana) == [(NoticeKind.DELIVERY_MEETING, f"Reunião de entrega marcada para {days(2):%d/%m} às 14:30")]
    with pytest.raises(ProjectError, match="já tem uma reunião"):
        book(ana, project)


def test_an_archived_project_takes_no_meeting(ana, project):
    project.archive("Venda cancelada")
    with pytest.raises(ProjectError, match="arquivado"):
        book(ana, project)


def test_rescheduling_replaces_the_notice_and_refuses_a_stale_screen(ana, project):
    meeting = book(ana, project)
    with pytest.raises(ProjectError, match="já está marcada"):
        services.reschedule_delivery_meeting(ana, meeting, meeting.version, happens_on=days(2), happens_at=AT)
    moved = services.reschedule_delivery_meeting(ana, meeting, meeting.version, happens_on=days(3), happens_at=AT)
    assert moved.happens_on == days(3)
    assert notices(ana) == [(NoticeKind.DEADLINE, f"Reunião de entrega reagendada para {days(3):%d/%m} às 14:30")]
    with pytest.raises(StaleObject):
        services.reschedule_delivery_meeting(ana, meeting, meeting.version, happens_on=days(4), happens_at=AT)


@pytest.mark.parametrize("on, fields, message", [
    (days(1), {}, "depois de hoje"),
    (days(0), {"notes": " "}, "anotações"),
    (days(0), {"satisfaction": ""}, "Satisfeito"),
])
def test_holding_refusals(ana, project, on, fields, message):
    meeting = book(ana, project, on=on)
    with pytest.raises(ProjectError, match=message):
        hold(ana, meeting, **fields)


def test_holding_marks_the_handover_done_and_cannot_be_repeated(ana, project):
    meeting = hold(ana, book(ana, project, on=days(0)))
    assert (meeting.text, meeting.satisfaction) == ("Tudo conferido", Satisfaction.SATISFIED)
    assert handover(project).done
    with pytest.raises(ProjectError, match="já foi realizada"):
        hold(ana, meeting)
    with pytest.raises(ProjectError, match="já foi realizada"):
        services.reschedule_delivery_meeting(ana, meeting, meeting.version, happens_on=days(3), happens_at=AT)


def test_holding_leaves_a_not_applicable_handover_alone(ana, project):
    stage = handover(project)
    services.mark_not_applicable(ana, stage, stage.version, reason="Cliente dispensou")
    hold(ana, book(ana, project, on=days(0)))
    assert not handover(project).done


def test_archiving_the_open_meeting_corrects_the_notice(ana, project):
    meeting = book(ana, project)
    meeting = work.archive_contact(ana, meeting, meeting.version, reason="Cliente desmarcou")
    assert notices(ana) == [(NoticeKind.DEADLINE, "Reunião de entrega desmarcada, sem data por enquanto")]
    book(ana, project)
    with pytest.raises(work.WorkError, match="já tem uma reunião"):
        work.restore_contact(ana, meeting, meeting.version)


# --- review findings ---

def test_cancelling_the_sale_archives_the_booked_meeting(ana, project, make_member):
    meeting = book(ana, project)
    services.archive_cancelled_project(make_member("chefe", "diretoria"), project.quote, reason="Desistiu")
    meeting.refresh_from_db()
    assert meeting.is_archived
