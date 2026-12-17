"""Rules of contacts, tasks and Retomar contato (system design §4.1, §4.4 and §4.5). The views only call these.

expected_version is the version the person saw: anything newer raises StaleObject.
The reunião de entrega is booked and held in the project (apps.projects.services).
"""
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, time
from typing import Any

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.people.models import Client, Lead
from apps.projects.models import NoticeEvent, Project
from apps.sales.models import Quote
from apps.work.models import Contact, Task


class WorkError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class FollowUps:
    leads: tuple[Lead, ...]
    prospects: tuple[Client, ...]
    quotes: tuple[Quote, ...]


def record_contact(actor: TeamMember, *, kind: str, happens_on: date, lead: Lead | None = None,
                   client: Client | None = None, project: Project | None = None, quotes: Iterable[Quote] = (),
                   happens_at: time | None = None, text: str = "", team: Iterable[TeamMember] = (),
                   client_participants: str = "", area: str = "comercial",
                   seen_notices: Iterable[NoticeEvent] = ()) -> Contact:
    """§3.2 and §4.6: one contact; only meetings may be future.

    seen_notices are the ones the form showed: only those the actor may see are resolved.
    """
    raise NotImplementedError


def update_contact(actor: TeamMember, contact: Contact, expected_version: int, *, area: str | None = None,
                   **changes: Any) -> Contact:
    """§3.2: edit a contact, its team and its linked quotes, all of the same prospect."""
    raise NotImplementedError


def archive_contact(actor: TeamMember, contact: Contact, expected_version: int, *, reason: str) -> Contact:
    """§1: archive, never delete."""
    raise NotImplementedError


def restore_contact(actor: TeamMember, contact: Contact, expected_version: int) -> Contact:
    """§1: bring an archived contact back."""
    raise NotImplementedError


def carry_lead_records(actor: TeamMember, lead: Lead, client: Client) -> None:
    """§4.1: inside the conversion, move the lead's contacts and tasks to the new prospect."""
    raise NotImplementedError


def create_task(actor: TeamMember, *, what: str, responsible: TeamMember, deadline: date, lead: Lead | None = None,
                client: Client | None = None, quote: Quote | None = None, project: Project | None = None,
                contact: Contact | None = None) -> Task:
    """§3.2: the actor asks someone, or oneself; at most one link, the deadline not in the past."""
    raise NotImplementedError


def start_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§3.2: A fazer to Em andamento."""
    raise NotImplementedError


def complete_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§3.2: Concluída, keeping who and when."""
    raise NotImplementedError


def reopen_task(actor: TeamMember, task: Task, expected_version: int, *, reason: str) -> Task:
    """§3.2: a done task goes back to A fazer, with a reason."""
    raise NotImplementedError


def reassign_task(actor: TeamMember, task: Task, expected_version: int, *, responsible: TeamMember,
                  deadline: date) -> Task:
    """§3.2: pass an open task to another person or change its deadline."""
    raise NotImplementedError


def acknowledge_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§4.4: Ok, vi, by who asked, on a done task."""
    raise NotImplementedError


def mark_new_tasks_seen(actor: TeamMember) -> list[int]:
    """§4.4: opening Hoje, the tasks new to the actor become seen; returns their ids."""
    raise NotImplementedError


def archive_task(actor: TeamMember, task: Task, expected_version: int, *, reason: str) -> Task:
    """§1: archive, never delete."""
    raise NotImplementedError


def restore_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§1: bring an archived task back."""
    raise NotImplementedError


def tasks_for(actor: TeamMember) -> QuerySet[Task]:
    """§4.4: the live tasks the actor has to do."""
    raise NotImplementedError


def tasks_requested_by(actor: TeamMember) -> QuerySet[Task]:
    """§4.4: asked of others, open or done and not yet seen."""
    raise NotImplementedError


def task_alert_count(actor: TeamMember) -> int:
    """§4.4: the menu number: new, late, or done that the actor asked and has not seen."""
    raise NotImplementedError


def follow_ups_due(actor: TeamMember, today: date) -> FollowUps:
    """§4.4: the Retomar contato card of the Comercial Hoje."""
    raise NotImplementedError
