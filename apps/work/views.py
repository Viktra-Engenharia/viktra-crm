"""The "Registrar contato" and "+ Tarefa" dialogs (system design §4.4 to §4.6), opened from any screen.

The address says whom it is about: ?lead=, ?client= or ?quote=. Every write is a call to a service.
"""
from datetime import timedelta

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.core.screens import STALE, as_id, dialog, posted_version, refusal, saved
from apps.people import services as people
from apps.people.models import Client, Lead
from apps.sales.models import Quote
from apps.work import services
from apps.work.forms import ContactForm, TaskForm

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


def task_new(request):
    kind, record = _target(request)
    name, about = _label(kind, record)
    closed = _closed(kind, record)
    if closed:
        return refusal(request, f"Nova tarefa · {name}", closed)
    error = None
    if request.method != "POST":
        form = TaskForm(initial={"responsible": request.member.pk,
                                 "deadline": timezone.localdate() + timedelta(days=1)})
    else:
        form = TaskForm(request.POST)
        if form.is_valid():
            try:
                task = services.create_task(request.member, **form.cleaned_data, **{kind: record})
            except services.WorkError as refused:
                error = str(refused)
            else:
                return saved("Tarefa criada." if task.responsible_id == request.member.pk
                             else f"Tarefa pedida a {task.responsible.name}.")
    return dialog(request, "work/task_form.html", {
        "title": f"Nova tarefa · {name}", "about": about, "form": form}, error=error)
