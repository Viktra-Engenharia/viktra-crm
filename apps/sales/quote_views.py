"""The page of one quote (system design §4.2). Reads here; every write is a call to services.py or checklists.py."""
from django.db.models import Prefetch
from django.http import Http404
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.models import TeamMember
from apps.core.screens import STALE, dialog, history_rows, posted_version, refusal, saved
from apps.core.templatetags.fmt import date_br
from apps.projects.models import Project
from apps.sales import checklists, quote_forms, services
from apps.sales.catalogs import ServiceType
from apps.sales.models import ChecklistTemplate, Quote, QuoteChecklistItem, Stage, Status
from apps.work.models import MEETING_KINDS, Contact, Task, TaskStatus

TABS = ["contatos", "checklist", "evolucao"]
DONE_TASKS_SHOWN = 3
HISTORY_FIELDS = ["title", "sector", "service_type", "status", "stage", "temperature", "priority", "value",
                  "drive_link", "sent_on", "strategy", "responsible", "site", "origin", "loss_class", "status_note",
                  "resume_on", "closed_on", "contract_model", "contract_link", "contract_prepared_on",
                  "contract_sent_on", "contract_signed_on", "contract_signed_by"]


def _quote(pk):
    return get_object_or_404(
        Quote.all_objects.select_related("client", "site", "responsible", "archived_by"), pk=pk)


def _content(request, pk):
    """Everything the page shows. Later slices add their cards here."""
    quote = _quote(pk)
    client = quote.client
    tab = request.GET.get("aba")
    tab = tab if tab in TABS else TABS[0]
    archived = quote.is_archived
    current = Stage.values.index(quote.stage)

    tasks = Task.objects.filter(quote=quote).select_related("responsible", "requested_by")
    open_tasks = list(tasks.exclude(status=TaskStatus.DONE))
    done_tasks = list(tasks.filter(status=TaskStatus.DONE).order_by("-done_at")[:DONE_TASKS_SHOWN])
    contacts = list(Contact.objects.filter(quotes=quote).select_related("registered_by")
                    .prefetch_related(Prefetch("quotes", queryset=Quote.all_objects.order_by("pk"))))
    items = list(QuoteChecklistItem.objects.filter(quote=quote).select_related("done_by"))

    content = {
        "quote": quote, "client": client, "tab": tab, "today": timezone.localdate(), "archived": archived,
        "is_open": not archived and quote.status == Status.OPEN,
        "can_reopen": services.why_not_reopen(quote) is None,
        "stages": [(label, "done" if index < current else "cur" if index == current else "")
                   for index, label in enumerate(Stage.labels)],
        "tasks": open_tasks + done_tasks, "open_tasks": len(open_tasks),
        "contacts": contacts, "meeting_kinds": MEETING_KINDS,
        "items": items, "done_items": sum(item.done for item in items),
        "read_only": checklists.why_read_only(quote),
    }
    if quote.status == Status.WON:
        content["project"] = Project.all_objects.filter(quote=quote).order_by("-pk").first()
    if quote.status == Status.LOST:
        content["all_lost"] = services.lost_prospects().filter(pk=client.pk).exists()
    if client.is_client:
        content["client_projects"] = Project.objects.filter(site__client=client).count()
    if tab == "evolucao":
        content["rows"] = history_rows(quote, HISTORY_FIELDS)
    return content


def quote_page(request, pk):
    version = live_version()  # before the rows are read
    return render(request, "sales/quote/page.html", {"live_version": version, **_content(request, pk)})


def quote_rows(request, pk):
    return live_response(request, "sales/quote/_body.html", lambda: _content(request, pk))


# --- the dialogs of the quote ---

def _quote_dialog(request, pk, title, form_class, *, why_not, write, template="sales/quote/form.html",
                  submit="Salvar", note=""):
    """The flow they share: write(member, quote, version, changes) returns the message of what was saved."""
    quote = _quote(pk)
    heading = f"{title} · {quote.code}"
    why = why_not(quote)
    if why:
        return refusal(request, heading, why)
    version, error = quote.version, None
    if request.method != "POST":
        form = form_class(quote=quote)
    else:
        form = form_class(request.POST, quote=quote)
        version = posted_version(request)
        if form.is_valid():
            try:
                return saved(write(request.member, quote, version, form.changes()))
            except StaleObject:
                quote = _quote(pk)
                form, version, error = form_class(quote=quote), quote.version, STALE
            except services.SalesError as refused:
                error = str(refused)
    return dialog(request, template, {"title": heading, "form": form, "quote": quote, "version": version,
                                      "submit": submit, "note": note}, error=error)


def _why_not_open(quote):
    return services.why_blocked(quote, open_only=True)


def quote_edit(request, pk):
    def write(member, quote, version, changes):
        services.update_quote(member, quote, version, **changes)
        return "Alterações salvas."
    return _quote_dialog(request, pk, "Editar dados", quote_forms.QuoteForm, why_not=services.why_blocked,
                         write=write, template="sales/quote/edit_form.html", submit="Salvar alterações")


def quote_drive(request, pk):
    def write(member, quote, version, changes):
        services.record_drive_file(member, quote, version, **changes)
        if changes["sent_on"]:
            return "Orçamento salvo e marcado como enviado."
        return "Orçamento atualizado." if quote.sent_on else "Link do orçamento salvo."
    return _quote_dialog(request, pk, "Orçamento no Drive", quote_forms.DriveForm, why_not=_why_not_open,
                         write=write, template="sales/quote/drive_form.html")


def quote_strategy(request, pk):
    def write(member, quote, version, changes):
        services.update_quote(member, quote, version, **changes)
        return "Estratégia salva."
    return _quote_dialog(request, pk, "Estratégia de fechamento", quote_forms.StrategyForm,
                         why_not=services.why_blocked, write=write)


def quote_freeze(request, pk):
    def write(member, quote, version, changes):
        quote = services.freeze_quote(member, quote, version, **changes)
        return f"{quote.code} congelado até {date_br(quote.resume_on)}. O prospect foi para Leads → Congelados."
    return _quote_dialog(
        request, pk, "Congelar", quote_forms.FreezeForm, why_not=_why_not_open, write=write, submit="Congelar",
        note="O prospect passa a aparecer em Leads → Congelados, com a data para retomar.")


def quote_lose(request, pk):
    def write(member, quote, version, changes):
        quote = services.lose_quote(member, quote, version, **changes)
        if services.lost_prospects().filter(pk=quote.client_id).exists():
            return (f"{quote.code} perdido. Todos os orçamentos do prospect foram perdidos: "
                    "ele foi para Leads → Perdidos.")
        return f"{quote.code} perdido."
    return _quote_dialog(
        request, pk, "Marcar como perdido", quote_forms.LoseForm, why_not=_why_not_open, write=write,
        submit="Confirmar perda",
        note="Se todos os orçamentos deste prospect forem perdidos, ele aparece em Leads → Perdidos.")


def quote_reopen(request, pk):
    def write(member, quote, version, changes):
        services.reopen_quote(member, quote, version, **changes)
        return f"{quote.code} reaberto."
    return _quote_dialog(request, pk, "Reabrir", quote_forms.ReopenForm, why_not=services.why_not_reopen,
                         write=write, submit="Reabrir")


def quote_archive(request, pk):
    quote = _quote(pk)
    title = f"Arquivar o orçamento {quote.code}"
    if quote.is_archived:
        return refusal(request, title, "Este orçamento já está arquivado.")
    error, reason = None, request.POST.get("reason", "")
    if request.method == "POST":
        try:
            services.archive_quote(request.member, quote, posted_version(request), reason=reason)
        except StaleObject:
            quote, error = _quote(pk), STALE
        except services.SalesError as refused:
            error = str(refused)
        else:
            return saved(f"{quote.code} arquivado.")
    return dialog(request, "sales/quote/archive_form.html", {
        "title": title, "version": quote.version, "reason": reason, "won": quote.status == Status.WON}, error=error)


@require_POST
def quote_restore(request, pk):
    """The page's button posts here; the dialog only opens when something stops the restore."""
    quote = _quote(pk)
    chosen = request.POST.get("responsible", "")
    responsible = TeamMember.objects.filter(pk=chosen).first() if chosen.isdecimal() else None
    try:
        services.restore_quote(request.member, quote, posted_version(request), responsible=responsible)
    except StaleObject:
        error = STALE
    except services.SalesError as refused:
        error = str(refused)
    else:
        return saved(f"{quote.code} desarquivado.")
    quote = _quote(pk)
    return dialog(request, "sales/quote/restore_form.html", {
        "title": f"Desarquivar {quote.code}", "quote": quote, "version": quote.version,
        "people": TeamMember.objects.filter(active=True)}, error=error)


# --- the checklist ---

def checklist_add(request, pk):
    quote = _quote(pk)
    title = f"Novo item da checklist · {quote.code}"
    why = checklists.why_read_only(quote)
    if why:
        return refusal(request, title, why)
    error = None
    form = quote_forms.ItemForm(request.POST if request.method == "POST" else None)
    if form.is_valid():
        try:
            checklists.add_item(request.member, quote, form.cleaned_data["name"])
        except checklists.ChecklistError as refused:
            error = str(refused)
        else:
            return saved("Item adicionado.")
    return dialog(request, "sales/quote/form.html", {"title": title, "form": form, "submit": "Adicionar"},
                  error=error)


def _item(pk):
    return get_object_or_404(QuoteChecklistItem.all_objects.select_related("quote"), pk=pk)


@require_POST
def checklist_mark(request, pk):
    """The checkbox posts here; the dialog only opens when the mark is refused."""
    item = _item(pk)
    done = request.POST.get("done") == "1"
    try:
        checklists.mark_item(request.member, item, posted_version(request), done=done)
    except StaleObject:
        return refusal(request, "Checklist", STALE)
    except checklists.ChecklistError as refused:
        return refusal(request, "Checklist", str(refused))
    return saved("Item marcado." if done else "Item desmarcado.")


def checklist_remove(request, pk):
    item = _item(pk)
    title = "Retirar item da checklist"
    why = checklists.why_read_only(item.quote)
    if why or item.is_archived:
        return refusal(request, title, why or "Este item já foi retirado da checklist.")
    error = None
    if request.method == "POST":
        try:
            checklists.remove_item(request.member, item, posted_version(request))
        except StaleObject:
            item, error = _item(pk), STALE
        except checklists.ChecklistError as refused:
            error = str(refused)
        else:
            return saved("Item retirado.")
    return dialog(request, "sales/quote/remove_form.html", {
        "title": title, "item": item, "version": item.version}, error=error)


def _stored_list(service_type):
    """(version or None, items) of the default list of one type."""
    template = ChecklistTemplate.objects.filter(service_type=service_type).first()
    return template.version if template else None, checklists.template_items(service_type)


def checklist_template(request, service_type):
    """The default list of one type, for every open and won quote of it."""
    if service_type not in ServiceType.values:
        raise Http404
    label = ServiceType(service_type).label
    version, items = _stored_list(service_type)
    error = None
    form = quote_forms.ChecklistTemplateForm(initial={"items": "\n".join(items)})
    if request.method == "POST":
        form = quote_forms.ChecklistTemplateForm(request.POST)
        version = posted_version(request) or None
        if form.is_valid():
            try:
                checklists.save_template(request.member, service_type, version,
                                         form.cleaned_data["items"].splitlines())
            except StaleObject:
                version, items = _stored_list(service_type)
                form, error = quote_forms.ChecklistTemplateForm(initial={"items": "\n".join(items)}), STALE
            except checklists.ChecklistError as refused:
                error = str(refused)
            else:
                return saved(f"Lista padrão de {label} salva.")
    return dialog(request, "sales/quote/template_form.html", {
        "title": f"Lista padrão · {label}", "form": form, "version": version}, error=error)
