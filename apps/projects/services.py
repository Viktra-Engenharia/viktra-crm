"""Rules of projects, etapas and client notices (system design §4.3 to §4.6). The views only call these.

expected_version is the version the person saw: anything newer raises StaleObject. A project that is archived,
or whose obra is archived, has its etapas, schedule, delivery meeting and conclusion frozen.
"""
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, time
from typing import Any

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.projects.models import ConferenceTemplate, NoticeEvent, Project, ProjectNote, ProjectStage, StageActivity
from apps.sales.models import Quote
from apps.work.models import Contact


class ProjectError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Pending:
    blockers: tuple[str, ...]
    warnings: tuple[str, ...]


def create_project(actor: TeamMember, quote: Quote, *, technical_responsible: TeamMember | None = None) -> Project:
    """§4.3: inside the winning transaction, one project with the contract etapa done and the six open."""
    raise NotImplementedError


def archive_cancelled_project(actor: TeamMember, quote: Quote, *, reason: str) -> None:
    """§4.3: Cancelar venda archives the quote's project; the caller has checked the profile."""
    raise NotImplementedError


def update_project(actor: TeamMember, project: Project, expected_version: int, **changes: Any) -> Project:
    """§3.2: edit the technical responsável and the technical data."""
    raise NotImplementedError


def schedule_project(actor: TeamMember, project: Project, expected_version: int, *, scheduled_on: date) -> Project:
    """§4.5: schedule or reschedule, moving Aguardando agendamento to Agendada."""
    raise NotImplementedError


def set_status(actor: TeamMember, project: Project, expected_version: int, status: str) -> Project:
    """§4.5: change the situação by hand; Concluída only through conclude_project."""
    raise NotImplementedError


def pending_to_conclude(actor: TeamMember, project: Project) -> Pending:
    """§4.5: open etapas block; open tasks and, for who collects, an outstanding balance only warn."""
    raise NotImplementedError


def conclude_project(actor: TeamMember, project: Project, expected_version: int, *,
                     confirmed: bool = False) -> Project:
    """§4.5: refused while an etapa is open; warnings need confirmed."""
    raise NotImplementedError


def mark_stage(actor: TeamMember, stage: ProjectStage, expected_version: int, *, done: bool) -> ProjectStage:
    """§4.5: mark or unmark an etapa; infraestrutura or instalação moves Agendada to Em andamento."""
    raise NotImplementedError


def edit_stage(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
               responsible: TeamMember | None, deadline: date | None) -> ProjectStage:
    """§3.2 and §4.6: responsável and prazo of an etapa; a new or changed prazo raises a notice."""
    raise NotImplementedError


def mark_not_applicable(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
                        reason: str) -> ProjectStage:
    """§4.5: needs a reason of up to 200 characters, never for the contract or a done etapa."""
    raise NotImplementedError


def undo_not_applicable(actor: TeamMember, stage: ProjectStage, expected_version: int) -> ProjectStage:
    """§4.5: open the etapa again."""
    raise NotImplementedError


def save_material_dates(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
                        ordered_on: date | None, expected_on: date | None,
                        received_on: date | None) -> ProjectStage:
    """§3.2 and §4.6: pedido, previsão and recebimento of the materials etapa; the previsão raises a notice."""
    raise NotImplementedError


def late_stages() -> QuerySet[ProjectStage]:
    """§4.4: etapas past their prazo and not closed, in live projects not concluded."""
    raise NotImplementedError


def book_delivery_meeting(actor: TeamMember, project: Project, *, happens_on: date, happens_at: time,
                          team: Iterable[TeamMember], client_participants: str = "") -> Contact:
    """§4.5: one open reunião de entrega per project, with a Viktra participant; raises a notice."""
    raise NotImplementedError


def reschedule_delivery_meeting(actor: TeamMember, meeting: Contact, expected_version: int, *, happens_on: date,
                                happens_at: time) -> Contact:
    """§4.5 and §4.6: move a meeting not yet held, raising a notice."""
    raise NotImplementedError


def hold_delivery_meeting(actor: TeamMember, meeting: Contact, expected_version: int, *, notes: str,
                          satisfaction: str) -> Contact:
    """§4.5: needs notes and satisfaction, never before the booked day; marks Entrega ao cliente done."""
    raise NotImplementedError


def add_activity(actor: TeamMember, stage: ProjectStage, name: str) -> StageActivity:
    """§3.3: add an atividade; in Testes e conferência it is a conference item."""
    raise NotImplementedError


def mark_activity(actor: TeamMember, activity: StageActivity, expected_version: int, *,
                  done: bool) -> StageActivity:
    """§3.2: mark or unmark, keeping who and when."""
    raise NotImplementedError


def remove_activity(actor: TeamMember, activity: StageActivity, expected_version: int) -> None:
    """§3.3: Retirar, archiving the atividade."""
    raise NotImplementedError


def add_note(actor: TeamMember, project: Project, text: str) -> ProjectNote:
    """§3.2: add an observação."""
    raise NotImplementedError


def archive_note(actor: TeamMember, note: ProjectNote, expected_version: int, *, reason: str) -> ProjectNote:
    """§3.2: an observação is archived, never deleted."""
    raise NotImplementedError


def restore_note(actor: TeamMember, note: ProjectNote, expected_version: int) -> ProjectNote:
    """§3.2: bring an archived observação back."""
    raise NotImplementedError


def conference_items(service_type: str) -> list[str]:
    """§3.3: the items a new project of this type receives, the starting examples if the team has no list."""
    raise NotImplementedError


def save_conference_template(actor: TeamMember, service_type: str, expected_version: int | None,
                             items: list[str]) -> ConferenceTemplate:
    """§3.3: edit the list of one type (version None when none exists); existing projects do not change."""
    raise NotImplementedError


def raise_notice(actor: TeamMember, project: Project, kind: str, text: str, *, subject: str = "") -> NoticeEvent:
    """§4.6: add an event to the project's pending notice, replacing the pending one of the same subject."""
    raise NotImplementedError


def withdraw_notices(actor: TeamMember, project: Project, kind: str) -> None:
    """§4.6: the marking was undone; archive the pending events of that kind."""
    raise NotImplementedError


def pending_notices(actor: TeamMember) -> QuerySet[NoticeEvent]:
    """§4.6 and §4.8: pending events the actor may see (cobrança and compra are restricted)."""
    raise NotImplementedError


def resolve_notices(actor: TeamMember, project: Project, events: Iterable[NoticeEvent]) -> int:
    """§4.6: a recorded contact resolves only the shown events its author can see; returns how many."""
    raise NotImplementedError
