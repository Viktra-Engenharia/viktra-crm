"""Rules of contacts, tasks and Retomar contato (system design §4.1, §4.4 and §4.5). The views only call these.

expected_version is the version the person saw: anything newer raises StaleObject.
The reunião de entrega is booked and held in the project (apps.projects.services).
"""
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, time, timedelta
from functools import wraps
from typing import Any

from django.db import transaction
from django.db.models import Case, Exists, OuterRef, Prefetch, Q, QuerySet, Subquery, When
from django.utils import timezone

from apps.core.audit import StaleObject, use_actor
from apps.core.models import AREAS, TeamMember
from apps.people.models import Client, Lead
from apps.projects import services as projects
from apps.projects.models import NoticeEvent, NoticeKind, Project
from apps.sales.models import Quote, Stage
from apps.sales.models import Status as QuoteStatus
from apps.sales.selectors import lost_prospects
from apps.work.models import MEETING_KINDS, Contact, ContactKind, Task, TaskStatus


NOT_SIGNED_IN = "Entre de novo para continuar."
DELIVERY_IN_PROJECT = "A reunião de entrega é registrada no projeto."
# §4.10: quote without reply.
DAYS_WITHOUT_REPLY = 7


class WorkError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class FollowUps:
    leads: tuple[Lead, ...]
    prospects: tuple[Client, ...]
    quotes: tuple[Quote, ...]


def _operation(rule):
    """One rule: an active person, one transaction, every save stamped with who did it."""
    @wraps(rule)
    def run(actor, *args, **kwargs):
        with transaction.atomic():
            member = TeamMember.objects.filter(pk=getattr(actor, "pk", None), active=True).first()
            if member is None:
                raise WorkError(NOT_SIGNED_IN)
            with use_actor(member):
                return rule(member, *args, **kwargs)
    return run


def _current(model, pk, expected_version):
    """The row as it is now, locked, provided the person saw this version of it."""
    record = model.all_objects.select_for_update().get(pk=pk)
    if record.version != expected_version:
        raise StaleObject()
    return record


def _live_task(task, expected_version):
    task = _current(Task, task.pk, expected_version)
    if task.is_archived:
        raise WorkError("Essa tarefa está arquivada.")
    return task


def _archive(record, reason):
    if not reason.strip():
        raise WorkError("Informe o motivo para arquivar.")
    record.archive(reason)


def _active_person(person):
    stored = TeamMember.objects.filter(pk=getattr(person, "pk", None), active=True).first()
    if stored is None:
        raise WorkError("O responsável precisa ser uma pessoa ativa da equipe. "
                        "Escolha outra pessoa em Responsável.")
    return stored


def _active_people(people):
    wanted = {person.pk for person in people}
    found = list(TeamMember.objects.filter(pk__in=wanted, active=True))
    if len(found) != len(wanted):
        raise WorkError("Os participantes da Viktra precisam ser pessoas ativas da equipe.")
    return found


def _check_what(what):
    what = what.strip()
    if not what:
        raise WorkError("Escreva o que precisa ser feito.")
    if len(what) > 200:
        raise WorkError("O que fazer pode ter no máximo 200 caracteres. Escreva menos.")
    return what


def _check_deadline(deadline):
    if deadline is None:
        raise WorkError("Informe o prazo da tarefa.")
    if deadline < timezone.localdate():
        raise WorkError("O prazo não pode ser antes de hoje.")


def _lock_person(lead, client):
    """The lead or the prospect of a new record, locked so that no conversion runs past it."""
    if lead is not None:
        lead = Lead.all_objects.select_for_update(no_key=True).get(pk=lead.pk)
        converted = Client.all_objects.filter(lead=lead).first()
        if converted is not None:
            raise WorkError(f"Este lead já virou o prospect {converted.psp_code}. Use o prospect.")
        if lead.is_archived:
            raise WorkError("Este lead está arquivado. Desarquive antes.")
    if client is not None:
        client = Client.all_objects.select_for_update(no_key=True).get(pk=client.pk)
        if client.is_archived:
            raise WorkError("Este prospect ou cliente está arquivado. Desarquive antes.")
    return lead, client


def _quotes_of(client, quotes):
    """The quotes to link, all of the contact's prospect."""
    wanted = {quote.pk for quote in quotes}
    found = list(Quote.all_objects.filter(pk__in=wanted))
    if wanted and (client is None or any(quote.client_id != client.pk for quote in found)):
        raise WorkError("Só dá para ligar orçamentos do mesmo prospect ou cliente do contato.")
    if any(quote.is_archived for quote in found):
        raise WorkError("Há um orçamento arquivado na lista. Desarquive antes de ligar.")
    return found


def _fill(contact, *, kind, happens_on, happens_at, text, client_participants, area):
    """§3.2: set the fields of a contact, refusing what the form may not say."""
    if kind not in ContactKind.values:
        raise WorkError("Escolha o tipo do contato na lista.")
    if area not in dict(AREAS):
        raise WorkError("Escolha a área: Comercial ou Pós-venda.")
    if happens_on is None:
        raise WorkError("Informe a data do contato.")
    text, client_participants = text.strip(), client_participants.strip()
    if len(client_participants) > 120:
        raise WorkError("Os participantes do cliente podem ter no máximo 120 caracteres. Escreva menos.")
    if kind not in MEETING_KINDS:
        if not text:
            raise WorkError("Escreva o que foi conversado.")
        if happens_on > timezone.localdate():
            raise WorkError("Ligação, mensagem, e-mail e “Outro” não podem ter data no futuro.")
    contact.kind, contact.happens_on, contact.happens_at, contact.area = kind, happens_on, happens_at, area
    contact.text, contact.client_participants = text, client_participants


def _lock_meeting_project(contact):
    """For a reunião de entrega, its project, locked and not frozen; None for the other contacts."""
    found = Contact.all_objects.filter(pk=contact.pk, kind=ContactKind.DELIVERY_MEETING).first()
    if found is None:
        return None
    project = Project.all_objects.select_for_update(no_key=True).select_related("site").get(pk=found.project_id)
    if project.is_archived or project.site.is_archived:
        raise WorkError("O projeto ou a obra desta reunião de entrega está arquivado. Desarquive antes.")
    return project


@_operation
def record_contact(actor: TeamMember, *, kind: str, happens_on: date, lead: Lead | None = None,
                   client: Client | None = None, project: Project | None = None, quotes: Iterable[Quote] = (),
                   happens_at: time | None = None, text: str = "", team: Iterable[TeamMember] = (),
                   client_participants: str = "", area: str = "comercial",
                   seen_notices: Iterable[NoticeEvent] = ()) -> Contact:
    """§3.2 and §4.6: one contact; only meetings may be future.

    seen_notices are the ones the form showed: only those the actor may see are resolved.
    """

    if kind == ContactKind.DELIVERY_MEETING:
        raise WorkError(DELIVERY_IN_PROJECT)
    if (lead is None) == (client is None):
        raise WorkError("Escolha o lead ou o prospect do contato.")
    lead, client = _lock_person(lead, client)
    seen = list(seen_notices)
    # Projects are locked before the contact takes its code, the same order as booking a meeting.
    wanted = {event.project_id for event in seen} | ({project.pk} if project else set())
    locked = {row.pk: row for row in Project.all_objects.select_for_update(of=("self",), no_key=True)
              .select_related("site").filter(pk__in=wanted).order_by("pk")}
    if project is not None:
        project = locked[project.pk]
        if client is None or project.site.client_id != client.pk:
            raise WorkError("O projeto precisa ser do mesmo prospect ou cliente do contato.")
        if project.is_archived:
            raise WorkError("Este projeto está arquivado. Desarquive antes de registrar o contato.")
    contact = Contact(lead=lead, client=client, project=project, registered_by=actor)
    _fill(contact, kind=kind, happens_on=happens_on, happens_at=happens_at, text=text,
          client_participants=client_participants, area=area)
    team, quotes = _active_people(team), _quotes_of(client, quotes)
    contact.save()
    for person in team:
        contact.participants.create(member=person)
    for quote in quotes:
        contact.quote_links.create(quote=quote)
    # Only a conversation that already happened tells the client anything.
    if contact.text and contact.happens_on <= timezone.localdate():
        for row in locked.values():
            if row.site.client_id == getattr(client, "pk", None) and project in (None, row):
                projects.resolve_notices(actor, row, [event for event in seen if event.project_id == row.pk])
    return contact


@_operation
def update_contact(actor: TeamMember, contact: Contact, expected_version: int, *, area: str | None = None,
                   **changes: Any) -> Contact:
    """§3.2: edit a contact, its team and its linked quotes, all of the same prospect."""

    allowed = {"kind", "happens_on", "happens_at", "text", "team", "client_participants", "quotes"}
    if changes.keys() - allowed:
        raise WorkError("Este campo não pode ser alterado por aqui.")
    contact = _current(Contact, contact.pk, expected_version)
    if contact.is_archived:
        raise WorkError("Este contato está arquivado. Desarquive antes de editar.")
    if ContactKind.DELIVERY_MEETING in (contact.kind, changes.get("kind")):
        raise WorkError(DELIVERY_IN_PROJECT)
    team, quotes = changes.pop("team", None), changes.pop("quotes", None)
    fields = {name: getattr(contact, name)
              for name in ("kind", "happens_on", "happens_at", "text", "client_participants", "area")}
    fields.update(changes)
    if area is not None:
        fields["area"] = area
    _fill(contact, **fields)
    if team is not None:
        current = {link.member_id: link for link in contact.participants.all()}
        wanted = {person.pk: person for person in team}
        added = _active_people(person for pk, person in wanted.items() if pk not in current)
        # The link rows go away; their history stays.
        contact.participants.exclude(member_id__in=wanted).delete()
        for person in added:
            contact.participants.create(member=person)
    if quotes is not None:
        current = set(contact.quote_links.values_list("quote_id", flat=True))
        wanted = {quote.pk: quote for quote in quotes}
        added = _quotes_of(contact.client, [quote for pk, quote in wanted.items() if pk not in current])
        contact.quote_links.exclude(quote_id__in=wanted).delete()
        for quote in added:
            contact.quote_links.create(quote=quote)
    contact.save()
    return contact


@_operation
def archive_contact(actor: TeamMember, contact: Contact, expected_version: int, *, reason: str) -> Contact:
    """§1: archive, never delete."""

    project = _lock_meeting_project(contact)
    contact = _current(Contact, contact.pk, expected_version)
    if contact.is_archived:
        raise WorkError("Este contato já está arquivado.")
    _archive(contact, reason)
    if project is not None and not contact.satisfaction:
        pending = NoticeEvent.objects.filter(project=project, subject=projects.DELIVERY, resolved_at__isnull=True)
        if pending.exists():
            projects.raise_notice(actor, project, NoticeKind.DEADLINE,
                                  "Reunião de entrega desmarcada, sem data por enquanto", subject=projects.DELIVERY)
    return contact


@_operation
def restore_contact(actor: TeamMember, contact: Contact, expected_version: int) -> Contact:
    """§1: bring an archived contact back."""

    project = _lock_meeting_project(contact)
    contact = _current(Contact, contact.pk, expected_version)
    if not contact.is_archived:
        raise WorkError("Este contato não está arquivado.")
    unheld = project is not None and not contact.satisfaction
    if unheld and project.contacts.filter(kind=ContactKind.DELIVERY_MEETING, satisfaction="").exists():
        raise WorkError("Este projeto já tem uma reunião de entrega marcada. Arquive a outra antes de desarquivar "
                        "esta.")
    contact.restore()
    if unheld:
        at = f"{contact.happens_on:%d/%m}" + (f" às {contact.happens_at:%H:%M}" if contact.happens_at else "")
        projects.raise_notice(actor, project, NoticeKind.DELIVERY_MEETING, f"Reunião de entrega marcada para {at}",
                              subject=projects.DELIVERY)
    return contact


def carry_lead_records(actor: TeamMember, lead: Lead, client: Client) -> None:
    """§4.1: inside the conversion, move the lead's contacts and tasks to the new prospect."""
    with transaction.atomic(), use_actor(actor):
        for model in (Contact, Task):
            for record in model.all_objects.select_for_update().filter(lead_id=lead.pk):
                record.lead, record.client = None, client
                record.save()


@_operation
def create_task(actor: TeamMember, *, what: str, responsible: TeamMember, deadline: date, lead: Lead | None = None,
                client: Client | None = None, quote: Quote | None = None, project: Project | None = None,
                contact: Contact | None = None) -> Task:
    """§3.2: the actor asks someone, or oneself; at most one link, the deadline not in the past."""

    what = _check_what(what)
    responsible = _active_person(responsible)
    _check_deadline(deadline)
    if sum(link is not None for link in (lead, client, quote, project)) > 1:
        raise WorkError("Ligue a tarefa a um registro só: lead, prospect ou cliente, orçamento ou projeto.")
    lead, client = _lock_person(lead, client)
    for model, record, name in ((Quote, quote, "orçamento"), (Project, project, "projeto")):
        if record is not None and (model.all_objects.select_for_update(of=("self",), no_key=True)
                                   .get(pk=record.pk).is_archived):
            raise WorkError(f"Este {name} está arquivado. Desarquive antes de criar a tarefa.")
    if contact is not None:
        contact = Contact.all_objects.select_for_update(of=("self",), no_key=True).get(pk=contact.pk)
        if contact.is_archived:
            raise WorkError("Este contato está arquivado. Desarquive antes de criar o item de ação.")
        owners = [(lead and lead.pk, contact.lead_id), (client and client.pk, contact.client_id),
                  (quote and quote.client_id, contact.client_id),
                  (project and project.site.client_id, contact.client_id)]
        if any(linked is not None and linked != owner for linked, owner in owners):
            raise WorkError("O registro ligado precisa ser do mesmo lead ou prospect do contato.")
    return Task.objects.create(
        what=what, requested_by=actor, responsible=responsible, deadline=deadline, lead=lead, client=client,
        quote=quote, project=project, contact=contact, seen_by_responsible=responsible.pk == actor.pk)


@_operation
def start_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§3.2: A fazer to Em andamento."""

    task = _live_task(task, expected_version)
    if task.status == TaskStatus.IN_PROGRESS:
        raise WorkError("Essa tarefa já está em andamento.")
    if task.status == TaskStatus.DONE:
        raise WorkError("Essa tarefa já foi concluída. Reabra para voltar a trabalhar nela.")
    task.status = TaskStatus.IN_PROGRESS
    if task.responsible_id == actor.pk:
        task.seen_by_responsible = True
    task.save()
    return task


@_operation
def complete_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§3.2: Concluída, keeping who and when."""

    task = _live_task(task, expected_version)
    if task.status == TaskStatus.DONE:
        raise WorkError("Essa tarefa já está concluída.")
    task.status, task.done_at, task.done_by = TaskStatus.DONE, timezone.now(), actor
    task.seen_by_responsible = task.responsible_id == actor.pk
    task.seen_by_requester = task.requested_by_id in (actor.pk, task.responsible_id)
    task.save()
    return task


@_operation
def reopen_task(actor: TeamMember, task: Task, expected_version: int, *, reason: str) -> Task:
    """§3.2: a done task goes back to A fazer, with a reason."""

    task = _live_task(task, expected_version)
    if task.status != TaskStatus.DONE:
        raise WorkError("Só dá para reabrir uma tarefa concluída.")
    reason = reason.strip()
    if not reason:
        raise WorkError("Escreva o motivo para reabrir a tarefa.")
    if len(reason) > 200:
        raise WorkError("O motivo pode ter no máximo 200 caracteres. Escreva um motivo mais curto.")
    task.status, task.done_at, task.done_by, task.reopen_reason = TaskStatus.TODO, None, None, reason
    task.seen_by_responsible = task.responsible_id == actor.pk
    task.seen_by_requester = False
    task.save()
    return task


@_operation
def reassign_task(actor: TeamMember, task: Task, expected_version: int, *, responsible: TeamMember,
                  deadline: date) -> Task:
    """§3.2: pass an open task to another person or change its deadline."""

    task = _live_task(task, expected_version)
    if task.status == TaskStatus.DONE:
        raise WorkError("Reabra a tarefa antes de passar para outra pessoa.")
    responsible = _active_person(responsible)
    _check_deadline(deadline)
    changed = responsible.pk != task.responsible_id
    if not changed and deadline == task.deadline:
        raise WorkError("Escolha outra pessoa ou outro prazo.")
    if changed:
        task.responsible, task.status = responsible, TaskStatus.TODO
        task.seen_by_responsible = responsible.pk == actor.pk
    task.deadline = deadline
    task.save()
    return task


@_operation
def update_task(actor: TeamMember, task: Task, expected_version: int, *, what: str, deadline: date) -> Task:
    """§4.4: change what an open task asks for or until when. A late one keeps its deadline unless changed."""

    task = _live_task(task, expected_version)
    if task.status == TaskStatus.DONE:
        raise WorkError("Reabra a tarefa antes de editar.")
    what = _check_what(what)
    if deadline is None or deadline != task.deadline:
        _check_deadline(deadline)
    if (what, deadline) != (task.what, task.deadline):
        task.what, task.deadline = what, deadline
        task.save()
    return task


@_operation
def acknowledge_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§4.4: Ok, vi, by who asked, on a done task."""

    task = _live_task(task, expected_version)
    if task.requested_by_id != actor.pk:
        raise WorkError("Só quem pediu a tarefa confirma que viu a conclusão.")
    if task.status != TaskStatus.DONE:
        raise WorkError("A tarefa ainda não foi concluída.")
    if not task.seen_by_requester:
        task.seen_by_requester = True
        task.save()
    return task


@_operation
def mark_new_tasks_seen(actor: TeamMember) -> list[int]:
    """§4.4: opening Hoje, the tasks new to the actor become seen; returns their ids."""

    new = list(Task.objects.select_for_update().filter(responsible=actor, seen_by_responsible=False))
    for task in new:
        task.seen_by_responsible = True
        task.save()
    return [task.pk for task in new]


@_operation
def archive_task(actor: TeamMember, task: Task, expected_version: int, *, reason: str) -> Task:
    """§1: archive, never delete."""

    task = _live_task(task, expected_version)
    _archive(task, reason)
    return task


@_operation
def restore_task(actor: TeamMember, task: Task, expected_version: int) -> Task:
    """§1: bring an archived task back."""

    task = _current(Task, task.pk, expected_version)
    if not task.is_archived:
        raise WorkError("Essa tarefa não está arquivada.")
    task.restore()
    return task


def tasks_for(actor: TeamMember) -> QuerySet[Task]:
    """§4.4: the live tasks the actor has to do."""
    return (Task.objects.filter(responsible=actor).exclude(status=TaskStatus.DONE)
            .select_related("requested_by", "lead", "client", "quote", "project"))


def tasks_requested_by(actor: TeamMember) -> QuerySet[Task]:
    """§4.4: asked of others, open or done and not yet seen."""
    done = Q(status=TaskStatus.DONE)
    return (Task.objects.filter(~done | Q(seen_by_requester=False), requested_by=actor).exclude(responsible=actor)
            .select_related("responsible", "done_by", "lead", "client", "quote", "project")
            .order_by(Case(When(done, then=0), default=1), "deadline", "pk"))


def task_alert_count(actor: TeamMember) -> int:
    """§4.4: the menu number: new, late, or done that the actor asked and has not seen."""
    done = Q(status=TaskStatus.DONE)
    new = Q(responsible=actor, seen_by_responsible=False)
    late = ~done & Q(deadline__lt=timezone.localdate()) & (Q(responsible=actor) | Q(requested_by=actor))
    unseen = done & Q(requested_by=actor, seen_by_requester=False)
    return Task.objects.filter(new | late | unseen).count()


def follow_ups_due(actor: TeamMember, today: date) -> FollowUps:
    """§4.4: the Retomar contato card of the Comercial Hoje."""
    leads = Lead.objects.filter(client__isnull=True, responsible=actor, next_contact__lte=today)
    contacted = Contact.objects.filter(happens_on__lte=today)

    paused = []
    latest = contacted.filter(client=OuterRef("pk")).order_by("-happens_on").values("happens_on")[:1]
    mine = Client.objects.filter(responsible=actor).annotate(last_contact=Subquery(latest)).prefetch_related(
        Prefetch("quotes", queryset=Quote.objects.all(), to_attr="live_quotes"))
    lost_ones = set(lost_prospects().filter(responsible=actor).values_list("pk", flat=True))
    for client in mine:
        frozen = [quote for quote in client.live_quotes if quote.status == QuoteStatus.FROZEN]
        lost = client.pk in lost_ones
        holding = frozen or (client.live_quotes if lost else [])
        # The latest date already due: a contact after an earlier one does not answer it.
        resume_on = max((quote.resume_on for quote in holding if quote.resume_on and quote.resume_on <= today),
                        default=None)
        if resume_on and not (client.last_contact and client.last_contact >= resume_on):
            client.resume_on, client.lost = resume_on, not frozen  # said on the card
            paused.append((resume_on, client.pk, client))

    since_sent = contacted.filter(quotes=OuterRef("pk"), happens_on__gt=OuterRef("sent_on"))
    quotes = (Quote.objects.filter(
        responsible=actor, client__archived_at__isnull=True, status=QuoteStatus.OPEN, stage=Stage.NEGOTIATING,
        sent_on__lt=today - timedelta(days=DAYS_WITHOUT_REPLY))
        .exclude(Exists(since_sent)).select_related("client").order_by("sent_on", "pk"))
    return FollowUps(tuple(leads.order_by("next_contact", "pk")),
                     tuple(client for _, _, client in sorted(paused, key=lambda row: row[:2])), tuple(quotes))
