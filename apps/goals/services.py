"""Rules of goals (system design §4.9). The views only call these.

Money targets are in centavos. expected_version is the version the person saw: anything newer raises StaleObject.
Only Diretoria creates, edits, copies and archives goals (§4.8).
"""
from dataclasses import dataclass
from datetime import date
from typing import Any

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.goals.models import Goal


class GoalError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Progress:
    done: int
    expected_by_today: int


def create_goal(actor: TeamMember, *, indicator: str, period_kind: str, period_start: date, target: int,
                member: TeamMember | None = None, sector: str = "", origin: str = "") -> Goal:
    """§4.9: a goal of the company (member None) or of one person."""
    raise NotImplementedError


def update_goal(actor: TeamMember, goal: Goal, expected_version: int, **changes: Any) -> Goal:
    """§4.9: edit one goal; other periods do not change."""
    raise NotImplementedError


def archive_goal(actor: TeamMember, goal: Goal, expected_version: int, *, reason: str) -> Goal:
    """§1: archive, never delete."""
    raise NotImplementedError


def restore_goal(actor: TeamMember, goal: Goal, expected_version: int) -> Goal:
    """§1: bring an archived goal back."""
    raise NotImplementedError


def copy_month(actor: TeamMember, from_start: date, to_start: date) -> list[Goal]:
    """§4.9: copy the monthly goals to another month, skipping the ones it already has."""
    raise NotImplementedError


def goals_in_month(actor: TeamMember, month_start: date) -> QuerySet[Goal]:
    """§4.9 and §4.8: goals of the month, its quarter and year; Valor recebido only for who sees receipts."""
    raise NotImplementedError


def goal_progress(actor: TeamMember, goal: Goal, today: date) -> Progress:
    """§4.9: what the CRM counted and where the pace, in business days, should be."""
    raise NotImplementedError
