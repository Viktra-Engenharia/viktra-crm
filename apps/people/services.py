"""Rules of leads, prospects and clients (system design §4.1). The views only call these."""
import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from difflib import SequenceMatcher
from typing import Any

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import QuerySet
from django.utils.text import capfirst

from apps.core.audit import StaleObject, save_checked, use_actor
from apps.core.codes import next_code
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale
from apps.people.models import Client, Lead, PersonType
from apps.work import services as work_services

# Words that say nothing about who the person is.
COMMON_WORDS = {"das", "dos", "ltda"}
# From here up two whole names are taken as the same one typed differently.
SIMILAR_RATIO = 0.85


class PeopleError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Duplicate:
    record: Lead | Client
    reasons: tuple[str, ...]


def acting_member(actor: TeamMember) -> TeamMember:
    """The actor as stored now: someone just deactivated may do nothing."""
    member = TeamMember.objects.filter(pk=actor.pk, active=True).first()
    if member is None:
        raise PermissionDenied
    return member


def check_fields(record, error: type[Exception]) -> None:
    """Field by field validation of the model (required, choices, sizes, e-mail), as one message."""
    try:
        record.full_clean(validate_unique=False, validate_constraints=False)
    except ValidationError as refused:
        name, messages = next(iter(refused.message_dict.items()))
        label = capfirst(record._meta.get_field(name).verbose_name)
        raise error(f"{label}: {messages[0]}") from None


def _active_responsible(person):
    stored = TeamMember.objects.filter(pk=getattr(person, "pk", None), active=True).first()
    if stored is None:
        raise PeopleError("O responsável precisa ser uma pessoa ativa da equipe. "
                          "Escolha outra pessoa em Responsável.")
    return stored


def _create(actor, model, responsible, fields):
    fields = {key: value.strip() if isinstance(value, str) else value for key, value in fields.items()}
    if not fields["name"]:
        raise PeopleError("Informe o nome.")
    with transaction.atomic():
        me = acting_member(actor)
        record = model(responsible=_active_responsible(responsible), **fields)
        check_fields(record, PeopleError)
        with use_actor(me):
            record.save()
    return record


def _update(actor, model, record, expected_version, editable, changes):
    if changes.keys() - editable:
        raise PeopleError("Este campo não pode ser alterado por aqui.")
    with transaction.atomic():
        me = acting_member(actor)
        stored = model.all_objects.select_for_update(no_key=True).get(pk=record.pk)
        if stored.version != expected_version:
            raise StaleObject()
        if stored.is_archived:
            raise PeopleError("Este cadastro está arquivado. Desarquive antes de editar.")
        if model is Lead:
            converted = Client.all_objects.filter(lead=stored).first()
            if converted is not None:
                raise PeopleError(f"Este lead já virou o prospect {converted.psp_code}. Edite o prospect.")
        if "responsible" in changes:
            # Someone who has left may stay, but nobody new without being active.
            person = changes.pop("responsible")
            if person is None or person.pk != stored.responsible_id:
                stored.responsible = _active_responsible(person)
        for name, value in changes.items():
            setattr(stored, name, value.strip() if isinstance(value, str) else value)
        if not stored.name:
            raise PeopleError("Informe o nome.")
        check_fields(stored, PeopleError)
        with use_actor(me):
            return save_checked(stored, expected_version)


def update_lead(actor: TeamMember, lead: Lead, expected_version: int, **changes: Any) -> Lead:
    """§4.1: edit a lead still in the Leads tab, including when to contact it again."""
    return _update(actor, Lead, lead, expected_version, {
        "name", "person_type", "phone", "email", "city", "origin", "interest", "responsible", "next_contact",
        "note"}, changes)


def update_prospect(actor: TeamMember, client: Client, expected_version: int, **changes: Any) -> Client:
    """§4.1: edit the data of a prospect or client; the codes are not edited."""
    return _update(actor, Client, client, expected_version, {
        "name", "person_type", "document", "phone", "email", "city", "address", "origin", "responsible",
        "note"}, changes)


def _words(name):
    plain = unicodedata.normalize("NFKD", name.casefold()).encode("ascii", "ignore").decode()
    return plain.split()


def _digits(phone):
    return re.sub(r"\D", "", phone)


def _same(words, phone, record):
    reasons = []
    if len(phone) >= 8 and _digits(record.phone).endswith(phone[-8:]):
        reasons.append("mesmo telefone")
    other = _words(record.name)
    telling = [word for word in words if len(word) > 2 and word not in COMMON_WORDS]
    hits = sum(word in other for word in telling)
    if words and ((telling and hits >= min(2, len(telling)))
                  or SequenceMatcher(None, " ".join(words), " ".join(other)).ratio() >= SIMILAR_RATIO):
        reasons.append("nome parecido")
    return tuple(reasons)


def possible_duplicates(name: str, phone: str = "", *, exclude_lead: Lead | None = None,
                        exclude_client: Client | None = None) -> list[Duplicate]:
    """§3.2: leads and prospects with the same phone or a similar name; a warning, never a block."""
    words, digits = _words(name), _digits(phone)
    clients = Client.objects.all()
    if exclude_client is not None:
        clients = clients.exclude(pk=exclude_client.pk)
    leads = open_leads()
    if exclude_lead is not None:
        leads = leads.exclude(pk=exclude_lead.pk)
    found = (Duplicate(record, _same(words, digits, record)) for records in (clients, leads) for record in records)
    return [duplicate for duplicate in found if duplicate.reasons]


def create_lead(actor: TeamMember, *, name: str, responsible: TeamMember, origin: str, phone: str = "",
                email: str = "", city: str = "", interest: str = "", next_contact: date | None = None,
                note: str = "", person_type: str = PersonType.INDIVIDUAL) -> Lead:
    """§4.1: register a contact not yet qualified."""
    return _create(actor, Lead, responsible, {
        "name": name, "origin": origin, "phone": phone, "email": email, "city": city, "interest": interest,
        "next_contact": next_contact, "note": note, "person_type": person_type})


def open_leads() -> QuerySet[Lead]:
    """§4.1: the Leads tab, without archived leads and those already converted."""
    return Lead.objects.filter(client__isnull=True)


def create_prospect(actor: TeamMember, *, name: str, responsible: TeamMember, origin: str,
                    person_type: str = PersonType.INDIVIDUAL, document: str = "", phone: str = "",
                    email: str = "", city: str = "", address: str = "", note: str = "") -> Client:
    """§4.1: register an already qualified prospect directly."""
    return _create(actor, Client, responsible, {
        "name": name, "origin": origin, "person_type": person_type, "document": document, "phone": phone,
        "email": email, "city": city, "address": address, "note": note})


def convert_lead(actor: TeamMember, lead: Lead, expected_version: int) -> Client:
    """§4.1: Virar prospect, once per lead, carrying its contacts and tasks."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = Lead.all_objects.select_for_update().get(pk=lead.pk)
        already = Client.all_objects.filter(lead=stored).first()
        if already is not None:
            raise PeopleError(f"Este lead já virou o prospect {already.psp_code}.")
        if stored.is_archived:
            raise PeopleError("Este lead está arquivado. Desarquive antes de virar prospect.")
        with use_actor(me):
            # Also bumps the lead, so that a screen still showing it as a lead is stale.
            save_checked(stored, expected_version)
            client = Client.objects.create(
                lead=stored, name=stored.name, person_type=stored.person_type, phone=stored.phone,
                email=stored.email, city=stored.city, origin=stored.origin, responsible=stored.responsible,
                note=stored.note)
            work_services.carry_lead_records(me, stored, client)
    return client


def ensure_client_code(actor: TeamMember, client: Client) -> str:
    """§4.1 and §4.3: give the CLI code at the first win; returns the existing one afterwards."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = Client.all_objects.select_for_update(no_key=True).get(pk=client.pk)
        if not stored.cli_code:
            stored.cli_code = next_code("CLI")
            with use_actor(me):
                stored.save()
    # The caller's object must not write the old empty code back.
    client.refresh_from_db(fields=["cli_code", "version", "updated_by", "updated_at"])
    return client.cli_code


def release_client_code(actor: TeamMember, client: Client) -> None:
    """§4.3: remove the CLI code after a cancelled sale; the caller has checked that nothing else holds it."""
    with transaction.atomic():
        me = acting_member(actor)
        if not can_cancel_sale(me):
            raise PermissionDenied
        stored = Client.all_objects.select_for_update(no_key=True).get(pk=client.pk)
        if stored.cli_code:
            stored.cli_code = ""
            with use_actor(me):
                stored.save()
    client.refresh_from_db(fields=["cli_code", "version", "updated_by", "updated_at"])


def _locked_lead(lead, expected_version):
    """The lead as it is now, locked: still a lead, and in the version the person saw."""
    stored = Lead.all_objects.select_for_update(no_key=True).get(pk=lead.pk)
    converted = Client.all_objects.filter(lead=stored).first()
    if converted is not None:
        raise PeopleError(f"Este lead já virou o prospect {converted.psp_code}.")
    if stored.version != expected_version:
        raise StaleObject()
    return stored


def archive_lead(actor: TeamMember, lead: Lead, expected_version: int, *, reason: str) -> Lead:
    """§0 and §3.2: archive, never delete."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = _locked_lead(lead, expected_version)
        if stored.is_archived:
            raise PeopleError("Este lead já está arquivado.")
        if not reason.strip():
            raise PeopleError("Informe o motivo para arquivar.")
        with use_actor(me):
            stored.archive(reason)
    return stored


def restore_lead(actor: TeamMember, lead: Lead, expected_version: int, *,
                 responsible: TeamMember | None = None) -> Lead:
    """§0: bring an archived lead back, with someone active to look after it."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = _locked_lead(lead, expected_version)
        if not stored.is_archived:
            raise PeopleError("Este lead não está arquivado.")
        if responsible is not None:
            stored.responsible = _active_responsible(responsible)
        elif not stored.responsible.active:
            raise PeopleError(f"{stored.responsible.name} não está mais na equipe. Escolha quem assume o lead.")
        with use_actor(me):
            stored.restore()
    return stored
