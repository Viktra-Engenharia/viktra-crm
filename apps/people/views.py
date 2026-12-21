"""The Leads screen (system design §4.1). Reads and filters here; every write is a call to services.py."""
import re
import unicodedata

from django.db.models import F, Prefetch, Q
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.models import TeamMember
from apps.core.screens import STALE, dialog, history_rows, posted_version, refusal, saved
from apps.people import services
from apps.people.forms import LeadForm
from apps.people.models import Client, Lead
from apps.sales.catalogs import Origin, Sector
from apps.work.models import Contact, Task, TaskStatus

HISTORY_FIELDS = ["name", "person_type", "phone", "email", "city", "origin", "interest", "responsible",
                  "next_contact", "note"]


def _fold(text):
    """Without case and accents, so that "ibate" finds "Ibaté"."""
    plain = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in plain if not unicodedata.combining(c))


def _matches(lead, params, today):
    query = params.get("q", "").strip()
    if query:
        digits = re.sub(r"\D", "", query)
        by_phone = len(digits) >= 3 and digits in re.sub(r"\D", "", lead.phone)
        if not by_phone and _fold(query) not in _fold(f"{lead.code} {lead.name} {lead.city} {lead.note}"):
            return False
    contact, day = params.get("contact"), lead.next_contact
    if contact == "now" and day and day > today:
        return False
    if contact == "future" and not (day and day > today):
        return False
    if contact == "none" and day:
        return False
    if params.get("origin") and lead.origin != params["origin"]:
        return False
    if params.get("interest") and (lead.interest or "none") != params["interest"]:
        return False
    return not params.get("responsible") or str(lead.responsible_id) == params["responsible"]


def _lead_list(params):
    """The open leads by next contact, those without a date first; "de M" counts before the other filters."""
    today = timezone.localdate()
    base = Lead.all_objects.filter(client__isnull=True)
    if params.get("archived") != "all":
        base = base.filter(archived_at__isnull=params.get("archived") != "only")
    talks = Contact.objects.filter(happens_on__lte=today).order_by("-happens_on", "-pk")
    booked = Contact.objects.filter(happens_on__gt=today).order_by("happens_on", "pk")  # only meetings can be
    tasks = Task.objects.exclude(status=TaskStatus.DONE).select_related("responsible")
    found = list(base.select_related("responsible")
                 .prefetch_related(Prefetch("contacts", queryset=talks, to_attr="talks"),
                                   Prefetch("contacts", queryset=booked, to_attr="booked"),
                                   Prefetch("tasks", queryset=tasks, to_attr="open_tasks"))
                 .order_by(F("next_contact").asc(nulls_first=True), "pk"))
    return {"leads": [lead for lead in found if _matches(lead, params, today)], "total": len(found),
            "today": today}


def _selects(params):
    people = TeamMember.objects.filter(Q(active=True) | Q(leads__isnull=False)).distinct()
    selects = [
        ("contact", "Próximo contato", "Qualquer",
         [("now", "Atrasado, hoje ou sem data"), ("future", "Mais para frente"), ("none", "Sem data")]),
        ("origin", "Origem", "Todas", Origin.choices),
        ("interest", "Interesse", "Todos", [*Sector.choices, ("none", "Ainda não sabe")]),
        ("responsible", "Responsável", "Todos", [(person.pk, person.name) for person in people]),
        ("archived", "Arquivados", "Ocultar", [("only", "Só arquivados"), ("all", "Mostrar todos")]),
    ]
    return [{"name": name, "label": label, "empty": empty, "options": options, "value": params.get(name, "")}
            for name, label, empty, options in selects]


def leads(request):
    version = live_version()  # before the rows are read
    return render(request, "people/leads.html", {
        "live_version": version, "q": request.GET.get("q", ""), "selects": _selects(request.GET),
        **_lead_list(request.GET)})


def leads_rows(request):
    return live_response(request, "people/_lead_rows.html", lambda: _lead_list(request.GET))


def _lead(pk):
    return get_object_or_404(Lead.all_objects.select_related("responsible"), pk=pk)


def _closed(lead):
    """Why the lead takes no more changes, for a row that was still on someone's screen; None if it does."""
    converted = Client.all_objects.filter(lead=lead).first()
    if converted is not None:
        return f"Este lead já virou o prospect {converted.psp_code} e saiu da lista de Leads."
    if lead.is_archived:
        return "Este lead está arquivado. Desarquive antes."
    return None


def _duplicates(data, seen, lead=None):
    """§3.2: what to warn about before saving; nothing once the person has seen all of it."""
    if lead is not None and (data["name"], data["phone"]) == (lead.name, lead.phone):
        return []
    found = []
    for duplicate in services.possible_duplicates(data["name"], data["phone"], exclude_lead=lead):
        record = duplicate.record
        if isinstance(record, Lead):
            code, kind = record.code, "lead"
        else:
            code, kind = record.psp_code, "já é cliente" if record.is_client else "já é prospect"
        found.append({"code": code, "name": record.name, "kind": kind, "phone": record.phone,
                      "reasons": " e ".join(duplicate.reasons)})
    return found if {d["code"] for d in found} - set(seen.split(",")) else []


def _lead_form(request, form, *, lead=None, version=None, duplicates=(), error=None):
    seen = ",".join(d["code"] for d in duplicates) if duplicates else request.POST.get("seen", "")
    return dialog(request, "people/lead_form.html", {
        "title": f"Editar {lead.code} · {lead.name}" if lead else "Novo lead", "form": form, "lead": lead,
        "version": version, "duplicates": duplicates, "seen": seen}, error=error)


def lead_new(request):
    if request.method != "POST":
        return _lead_form(request, LeadForm(initial={
            "responsible": request.member.pk, "next_contact": timezone.localdate()}))
    form = LeadForm(request.POST)
    if not form.is_valid():
        return _lead_form(request, form)
    duplicates = _duplicates(form.cleaned_data, request.POST.get("seen", ""))
    if duplicates:
        return _lead_form(request, form, duplicates=duplicates)
    try:
        lead = services.create_lead(request.member, **form.cleaned_data)
    except services.PeopleError as refused:
        return _lead_form(request, form, error=str(refused))
    return saved(f"{lead.name} cadastrado como {lead.code}.")


def lead_edit(request, pk):
    lead = _lead(pk)
    closed = _closed(lead)
    if closed:
        return refusal(request, f"{lead.code} · {lead.name}", closed)
    if request.method != "POST":
        return _lead_form(request, LeadForm(lead=lead), lead=lead, version=lead.version)
    form = LeadForm(request.POST, lead=lead)
    version = posted_version(request)
    if not form.is_valid():
        return _lead_form(request, form, lead=lead, version=version)
    duplicates = _duplicates(form.cleaned_data, request.POST.get("seen", ""), lead)
    if duplicates:
        return _lead_form(request, form, lead=lead, version=version, duplicates=duplicates)
    try:
        services.update_lead(request.member, lead, version, **form.cleaned_data)
    except StaleObject:
        lead = _lead(pk)
        return _lead_form(request, LeadForm(lead=lead), lead=lead, version=lead.version, error=STALE)
    except services.PeopleError as refused:
        return _lead_form(request, form, lead=lead, version=version, error=str(refused))
    return saved("Alterações salvas.")


def lead_convert(request, pk):
    lead = _lead(pk)
    title = f"Virar prospect · {lead.name}"
    closed = _closed(lead)
    if closed:
        return refusal(request, title, closed)
    error = None
    if request.method == "POST":
        try:
            client = services.convert_lead(request.member, lead, posted_version(request))
        except StaleObject:
            lead, error = _lead(pk), STALE
        except services.PeopleError as refused:
            error = str(refused)
        else:
            return saved(f"{lead.code} virou o prospect {client.psp_code} e saiu da lista de Leads.")
    return dialog(request, "people/lead_convert.html", {
        "title": title, "lead": lead, "version": lead.version, "contacts": lead.contacts.count()}, error=error)


def lead_history(request, pk):
    lead = _lead(pk)
    return dialog(request, "ui/history.html", {
        "title": f"Histórico · {lead.name}", "rows": history_rows(lead, HISTORY_FIELDS)})


def lead_archive(request, pk):
    lead = _lead(pk)
    title = f"Arquivar o lead {lead.name}"
    closed = _closed(lead)
    if closed:
        return refusal(request, title, closed)
    error, reason = None, request.POST.get("reason", "")
    if request.method == "POST":
        try:
            services.archive_lead(request.member, lead, posted_version(request), reason=reason)
        except StaleObject:
            lead, error = _lead(pk), STALE
        except services.PeopleError as refused:
            error = str(refused)
        else:
            return saved(f"{lead.name} arquivado.")
    return dialog(request, "people/lead_archive.html", {
        "title": title, "version": lead.version, "reason": reason}, error=error)


@require_POST
def lead_restore(request, pk):
    """The row's button posts here; the dialog only opens when something stops the restore."""
    lead = _lead(pk)
    chosen = request.POST.get("responsible", "")
    responsible = TeamMember.objects.filter(pk=chosen).first() if chosen.isdecimal() else None
    try:
        services.restore_lead(request.member, lead, posted_version(request), responsible=responsible)
    except StaleObject:
        error = STALE
    except services.PeopleError as refused:
        error = str(refused)
    else:
        return saved(f"{lead.name} desarquivado.")
    lead = _lead(pk)
    return dialog(request, "people/lead_restore.html", {
        "title": f"Desarquivar {lead.name}", "lead": lead, "version": lead.version,
        "people": TeamMember.objects.filter(active=True)}, error=error)
