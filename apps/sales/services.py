"""Rules of quotes, winning and cancelling (system design §4.1 to §4.3). The views only call these.

Money is in centavos. expected_version is the version the person saw: anything newer raises StaleObject.
"""
from datetime import date
from typing import Any

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.people.models import Client, Lead
from apps.sales.models import Priority, Quote, Stage
from apps.sites.models import Site


class SalesError(Exception):
    """A rule refused the change; the message is shown to the person."""


def create_quote(actor: TeamMember, *, title: str, sector: str, service_type: str, responsible: TeamMember,
                 client: Client | None = None, lead: Lead | None = None, site: Site | None = None,
                 origin: str = "", stage: str = Stage.NEW, priority: str = Priority.MEDIUM,
                 temperature: str = "", value: int = 0, drive_link: str = "", sent_on: date | None = None,
                 strategy: str = "") -> Quote:
    """§4.1 and §4.2: open a quote for a prospect; given a lead instead, convert it first."""
    raise NotImplementedError


def update_quote(actor: TeamMember, quote: Quote, expected_version: int, **changes: Any) -> Quote:
    """§4.2: edit an open or closed quote, keeping the stage, temperature and sent date rules."""
    raise NotImplementedError


def move_stage(actor: TeamMember, quote: Quote, expected_version: int, stage: str, *, temperature: str = "",
               sent_on: date | None = None) -> Quote:
    """§4.2: drag or Mover etapa; entering Em negociação asks temperature and, if not sent yet, the sent date."""
    raise NotImplementedError


def record_drive_file(actor: TeamMember, quote: Quote, expected_version: int, *, drive_link: str, value: int,
                      sent_on: date | None = None, temperature: str = "") -> Quote:
    """§4.2: save link and value; with a sent date the quote moves to Em negociação."""
    raise NotImplementedError


def freeze_quote(actor: TeamMember, quote: Quote, expected_version: int, *, resume_on: date,
                 note: str = "") -> Quote:
    """§4.2: freeze, with a resume date."""
    raise NotImplementedError


def lose_quote(actor: TeamMember, quote: Quote, expected_version: int, *, loss_class: str, note: str = "",
               resume_on: date | None = None) -> Quote:
    """§4.2: mark as lost, with a loss class and optionally a resume date."""
    raise NotImplementedError


def reopen_quote(actor: TeamMember, quote: Quote, expected_version: int, *, responsible: TeamMember,
                 temperature: str = "") -> Quote:
    """§4.2 and §4.3: back to em andamento with an active responsável; a cancelled sale loses its signature."""
    raise NotImplementedError


def save_contract(actor: TeamMember, quote: Quote, expected_version: int, *, model: str = "", link: str = "",
                  prepared_on: date | None = None, sent_on: date | None = None,
                  signed_on: date | None = None) -> Quote:
    """§4.3: record the contract while the quote is open; dates never future and in order."""
    raise NotImplementedError


def missing_to_win(quote: Quote, closed_value: int) -> list[str]:
    """§4.3: what the win dialog still has to show (signature, parcelas adding up to the closed value)."""
    raise NotImplementedError


def win_quote(actor: TeamMember, quote: Quote, expected_version: int, *, closed_value: int, site: Site,
              technical_responsible: TeamMember | None = None) -> Quote:
    """§4.3: one transaction giving OBR and CLI, creating one project and raising the venda fechada notice."""
    raise NotImplementedError


def cancel_sale(actor: TeamMember, quote: Quote, expected_version: int, *, reason: str) -> Quote:
    """§4.3: Admin or Diretoria only; archives the project, stops collection and may remove the CLI code."""
    raise NotImplementedError


def prospects_with_frozen_quote() -> QuerySet[Client]:
    """§4.1: the Congelados tab of Leads."""
    raise NotImplementedError


def lost_prospects() -> QuerySet[Client]:
    """§4.1: the Perdidos tab of Leads, prospects whose quotes are all lost or cancelled."""
    raise NotImplementedError
