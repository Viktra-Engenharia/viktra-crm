"""The "Registrar contato" and "+ Tarefa" dialogs (system design §4.4 to §4.6), opened from any screen, and the
tasks of the Hoje block of the start page.

The address says whom a new record is about: ?lead=, ?client= or ?quote=; a task may have none. Every write is a
call to a service.
"""
from datetime import timedelta

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response
from apps.core.screens import STALE, as_id, dialog, posted_version, refusal, saved
from apps.people import services as people
from apps.people.models import Client, Lead
from apps.sales.models import Quote
from apps.work import services, today_block
from apps.work.forms import (ArchiveForm, ContactForm, EditTaskForm, NewTaskForm, PassTaskForm, ReopenForm,
                             TaskForm)
from apps.work.models import Contact, ContactKind, Task

TARGETS = {"lead": Lead, "client": Client, "quote": Quote}
NEXT_CONTACT_DAYS = 3


def _target(request):
    """("lead", record) from the query string: exactly one of TARGETS, archived ones included."""
    given = [name for name in TARGETS if name in request.GET]
    pk = as_id(request.GET[given[0]]) if len(given) == 1 else None
    if pk is None:
        raise Http404
    return given[0], get_object_or_404(TARGETS[given[0]].all_objects, pk=pk)


def _label(kind, record):
    if kind == "lead":
        return record.name, f"{record.code} · lead"
    if kind == "client":
        return record.name, record.cli_code or record.psp_code
    return record.client.name, f"{record.code} · {record.title}"


def _closed(kind, record):
    """Why the record takes nothing new, to say so before anything is typed; None if it does."""
    if kind == "lead":
        converted = Client.all_objects.filter(lead=record).first()
        if converted is not None:
            return f"Este lead já virou o prospect {converted.psp_code}. Use o prospect."
    if record.is_archived:
        return "Este registro está arquivado. Desarquive antes."
    return None


def contact_new(request):
    kind, record = _target(request)
    name, about = _label(kind, record)
    title = f"Registrar contato · {name}"
    closed = _closed(kind, record)
    if closed:
        return refusal(request, title, closed)
    lead = record if kind == "lead" else None
    today = timezone.localdate()
    version, error = lead.version if lead else None, None
    initial = {"happens_on": today, "next_contact": today + timedelta(days=NEXT_CONTACT_DAYS)}
    if request.method != "POST":
        form = ContactForm(lead=lead, initial=initial)
    else:
        form = ContactForm(request.POST, lead=lead)
        version = posted_version(request) if lead else None
        if form.is_valid():
            try:
                _record(request.member, kind, record, version, dict(form.cleaned_data))
            except StaleObject:
                # What was talked stays typed; the date is the one stored now.
                record.refresh_from_db()
                version, error = record.version, STALE
                form = ContactForm(lead=record, initial={
                    **request.POST.dict(), "next_contact": record.next_contact})
            except (services.WorkError, people.PeopleError) as refused:
                error = str(refused)
            else:
                return saved("Contato registrado.")
    return dialog(request, "work/contact_form.html", {
        "title": title, "about": about, "lead": lead, "form": form, "version": version}, error=error)


def _record(member, kind, record, version, data):
    """The contact and, for a lead, when to talk again: both or neither."""
    if kind == "lead":
        target = {"lead": record}
    elif kind == "client":
        target = {"client": record}
    else:
        target = {"client": record.client, "quotes": [record]}
    next_contact = data.pop("next_contact", None)
    with transaction.atomic():
        services.record_contact(member, **data, **target)
        if kind == "lead" and next_contact != record.next_contact:
            people.update_lead(member, record, version, next_contact=next_contact)


def _contact(pk):
    return get_object_or_404(Contact.all_objects.select_related("client", "lead"), pk=pk)


def contact_edit(request, pk):
    contact = _contact(pk)
    person = contact.client or contact.lead
    title = f"Editar contato · {contact.code}"
    why = None
    if contact.kind == ContactKind.DELIVERY_MEETING:
        why = services.DELIVERY_IN_PROJECT
    elif contact.is_archived or person.is_archived:
        why = "Este registro está arquivado. Desarquive antes."
    if why:
        return refusal(request, title, why)

    def stored(record):
        return ContactForm(initial={"kind": record.kind, "happens_on": record.happens_on, "text": record.text})

    version, error = contact.version, None
    if request.method != "POST":
        form = stored(contact)
    else:
        form = ContactForm(request.POST)
        version = posted_version(request)
        if form.is_valid():
            try:
                services.update_contact(request.member, contact, version, **form.cleaned_data)
            except StaleObject:
                contact = _contact(pk)
                form, version, error = stored(contact), contact.version, STALE
            except services.WorkError as refused:
                error = str(refused)
            else:
                return saved("Contato atualizado.")
    return dialog(request, "work/contact_edit.html", {
        "title": title, "about": person.name, "form": form, "version": version}, error=error)


def task_new(request):
    kind = record = about = None
    title, form_class = "Nova tarefa", NewTaskForm
    if any(name in request.GET for name in TARGETS):
        kind, record = _target(request)
        name, about = _label(kind, record)
        title, form_class = f"Nova tarefa · {name}", TaskForm
        closed = _closed(kind, record)
        if closed:
            return refusal(request, title, closed)
    error = None
    if request.method != "POST":
        form = form_class(initial={"responsible": request.member.pk,
                                   "deadline": timezone.localdate() + timedelta(days=1)})
    else:
        form = form_class(request.POST)
        if form.is_valid():
            data = dict(form.cleaned_data)
            if link := data.pop("link", ""):
                kind, pk = link.split(":")
                record = TARGETS[kind].all_objects.get(pk=pk)
            try:
                task = services.create_task(request.member, **data, **({kind: record} if record else {}))
            except services.WorkError as refused:
                error = str(refused)
            else:
                return saved("Tarefa criada." if task.responsible_id == request.member.pk
                             else f"Tarefa pedida a {task.responsible.name}.")
    return dialog(request, "work/task_form.html", {"title": title, "about": about, "form": form}, error=error)


# --- Hoje: the lists of the start page ---

def today_follow_ups(request):
    return live_response(request, "work/_follow_ups.html",
                         lambda: {"follow_ups": today_block.follow_up_rows(request.member, timezone.localdate())})


def today_tasks(request):
    new = [pk for pk in map(as_id, request.GET.get("novas", "").split(",")) if pk]
    return live_response(request, "work/_activities.html",
                         lambda: {"groups": today_block.activities(request.member, new)})


# --- what a task's row does ---

def _task(pk):
    return get_object_or_404(Task.all_objects.select_related("responsible"), pk=pk)


def _row_post(request, pk, service, title, message):
    """A button of the row: the dialog only opens to say why it was refused."""
    try:
        service(request.member, _task(pk), posted_version(request))
    except StaleObject:
        return refusal(request, title, STALE)
    except services.WorkError as refused:
        return refusal(request, title, str(refused))
    return saved(message)


@require_POST
def task_start(request, pk):
    return _row_post(request, pk, services.start_task, "Iniciar tarefa", "Tarefa iniciada.")


@require_POST
def task_complete(request, pk):
    return _row_post(request, pk, services.complete_task, "Concluir tarefa", "Tarefa concluída.")


@require_POST
def task_ack(request, pk):
    return _row_post(request, pk, services.acknowledge_task, "Ok, vi", "Confirmado.")


def _task_dialog(request, pk, title, form_class, *, write, submit, initial=lambda task: None):
    """The dialogs of a task: write(member, task, version, **typed) returns the message of what was saved."""
    task = _task(pk)
    if task.is_archived:
        return refusal(request, title, "Essa tarefa está arquivada.")
    version, error = task.version, None
    if request.method != "POST":
        form = form_class(initial=initial(task))
    else:
        form = form_class(request.POST)
        version = posted_version(request)
        if form.is_valid():
            try:
                return saved(write(request.member, task, version, **form.cleaned_data))
            except StaleObject:
                task = _task(pk)
                form, version, error = form_class(initial=initial(task)), task.version, STALE
            except services.WorkError as refused:
                error = str(refused)
    about = f"{task.what} · com {task.responsible.name}, prazo {task.deadline:%d/%m/%Y}"
    return dialog(request, "work/task_action.html", {
        "title": title, "about": about, "form": form, "version": version, "submit": submit}, error=error)


def task_edit(request, pk):
    def write(member, task, version, **typed):
        services.update_task(member, task, version, **typed)
        return "Tarefa atualizada."
    return _task_dialog(request, pk, "Editar tarefa", EditTaskForm, write=write, submit="Salvar",
                        initial=lambda task: {"what": task.what, "deadline": task.deadline})


def task_pass(request, pk):
    def write(member, task, version, **typed):
        task = services.reassign_task(member, task, version, **typed)
        return f"Tarefa passada para {task.responsible.name}."

    def initial(task):
        now = timezone.localdate()
        return {"deadline": task.deadline if task.deadline >= now else now + timedelta(days=1)}

    return _task_dialog(request, pk, "Passar para outra pessoa", PassTaskForm, write=write, submit="Passar",
                        initial=initial)


def task_reopen(request, pk):
    def write(member, task, version, **typed):
        services.reopen_task(member, task, version, **typed)
        return "Tarefa reaberta."
    return _task_dialog(request, pk, "Reabrir tarefa", ReopenForm, write=write, submit="Reabrir")


def task_archive(request, pk):
    def write(member, task, version, **typed):
        services.archive_task(member, task, version, **typed)
        return "Tarefa arquivada."
    return _task_dialog(request, pk, "Arquivar tarefa", ArchiveForm, write=write, submit="Arquivar")
