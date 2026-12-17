"""Rules of leads, prospects and clients (system design §4.1). The views only call these."""
from dataclasses import dataclass
from datetime import date

from django.db.models import QuerySet

from apps.core.models import TeamMember
from apps.people.models import Client, Lead, PersonType


class PeopleError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Duplicate:
    record: Lead | Client
    reasons: tuple[str, ...]


def possible_duplicates(name: str, phone: str = "", *, exclude_lead: Lead | None = None,
                        exclude_client: Client | None = None) -> list[Duplicate]:
    """§3.2: leads and prospects with the same phone or a similar name; a warning, never a block."""
    raise NotImplementedError


def create_lead(actor: TeamMember, *, name: str, responsible: TeamMember, origin: str, phone: str = "",
                email: str = "", city: str = "", interest: str = "", next_contact: date | None = None,
                note: str = "", person_type: str = PersonType.INDIVIDUAL) -> Lead:
    """§4.1: register a contact not yet qualified."""
    raise NotImplementedError


def open_leads() -> QuerySet[Lead]:
    """§4.1: the Leads tab, without archived leads and those already converted."""
    raise NotImplementedError


def create_prospect(actor: TeamMember, *, name: str, responsible: TeamMember, origin: str,
                    person_type: str = PersonType.INDIVIDUAL, document: str = "", phone: str = "",
                    email: str = "", city: str = "", address: str = "", note: str = "") -> Client:
    """§4.1: register an already qualified prospect directly."""
    raise NotImplementedError


def convert_lead(actor: TeamMember, lead: Lead, expected_version: int) -> Client:
    """§4.1: Virar prospect, once per lead, carrying its contacts and tasks."""
    raise NotImplementedError


def ensure_client_code(actor: TeamMember, client: Client) -> str:
    """§4.1 and §4.3: give the CLI code at the first win; returns the existing one afterwards."""
    raise NotImplementedError


def release_client_code(actor: TeamMember, client: Client) -> None:
    """§4.3: remove the CLI code after a cancelled sale; the caller has checked that nothing else holds it."""
    raise NotImplementedError
