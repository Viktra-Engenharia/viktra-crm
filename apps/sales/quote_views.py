"""The page of one quote (system design §4.2 and §4.3). Reads here; every write is a call to services.py,
checklists.py or money."""
from functools import partial

from django.db.models import Prefetch
from django.http import Http404
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale, can_collect
from apps.core.screens import STALE, as_id, dialog, history_rows, posted_version, refusal, saved
from apps.core.templatetags.fmt import date_br, money as brl
from apps.money import services as money
from apps.projects.models import Project
from apps.sales import checklists, quote_forms, services
from apps.sales.catalogs import ServiceType
from apps.sales.models import ChecklistTemplate, Quote, QuoteChecklistItem, QuoteValue, Stage, Status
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
    member = request.member
    collects = can_collect(member)
    tab = request.GET.get("aba")
    tab = tab if tab in TABS or (tab == "pagamento" and collects) else TABS[0]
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
        "contract_status": services.contract_status(quote), "collects": collects,
        "estimates": services.estimates_of(quote), "may_estimate": services.why_not_estimate(quote) is None,
        "plan_summary": money.summary_of(member, quote),
        "may_plan": money.why_not_change_plan(member, quote) is None,
        "can_cancel_sale": quote.status == Status.WON and not archived and can_cancel_sale(member),
    }
    if tab == "pagamento":
        lines = money.statement_of(member, quote)
        total, paid = sum(p.value for p in lines), sum(p.paid for p in lines)
        content.update(parcelas=lines, plan_total=total, paid=paid, balance=max(0, quote.value - paid),
                       plan_differs=bool(lines) and total != quote.value)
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
                why = why_not(quote)
                if why:  # a second tap of Ganhar, say: what the other save did is the answer
                    return refusal(request, heading, why)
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


def quote_rating(request, pk):
    def write(member, quote, version, changes):
        services.update_quote(member, quote, version, **changes)
        return "Prioridade e temperatura salvas." if "temperature" in changes else "Prioridade salva."
    negotiating = _quote(pk).stage == Stage.NEGOTIATING
    return _quote_dialog(
        request, pk, "Prioridade e temperatura" if negotiating else "Prioridade", quote_forms.RatingForm,
        why_not=services.why_blocked, write=write,
        note="" if negotiating else "A temperatura (interesse do cliente) é registrada quando o orçamento "
                                    "está Em negociação. Use “Mover etapa” para levá-lo até lá.")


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
    error, form = None, quote_forms.ArchiveForm(request.POST if request.method == "POST" else None)
    if form.is_valid():
        try:
            services.archive_quote(request.member, quote, posted_version(request), **form.cleaned_data)
        except StaleObject:
            quote, error = _quote(pk), STALE
        except services.SalesError as refused:
            error = str(refused)
        else:
            return saved(f"{quote.code} arquivado.")
    return dialog(request, "sales/quote/archive_form.html", {
        "title": title, "version": quote.version, "form": form, "won": quote.status == Status.WON}, error=error)


@require_POST
def quote_restore(request, pk):
    """The page's button posts here; the dialog only opens when something stops the restore."""
    quote = _quote(pk)
    responsible = TeamMember.objects.filter(pk=as_id(request.POST.get("responsible", ""))).first()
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


# --- the sale: contract, forma de pagamento, Ganhar and Cancelar venda ---

def quote_contract(request, pk):
    def write(member, quote, version, changes):
        services.save_contract(member, quote, version, **changes)
        return "Dados do contrato salvos."
    return _quote_dialog(request, pk, "Dados do contrato", quote_forms.ContractForm, why_not=_why_not_open,
                         write=write, template="sales/quote/contract_form.html")


def quote_plan(request, pk):
    """The forma de pagamento. "Adicionar" and "Remover" only change the dialog; "Salvar" writes."""
    quote = _quote(pk)
    title = f"Forma de pagamento · {quote.code}"
    why = money.why_not_change_plan(request.member, quote)
    if not why and not quote.value:
        why = "Informe o valor do orçamento antes de combinar o pagamento."
    if why:
        return refusal(request, title, why)
    current = list(money.installments_of(request.member, quote))
    version, error = quote.version, None
    if request.method != "POST":
        form = quote_forms.PlanForm.of(quote, current)
    else:
        form = quote_forms.PlanForm(request.POST, quote=quote)
        version = posted_version(request)
        removed = as_id(request.POST.get("remove"))
        try:
            if removed is not None:
                form = form.removing(removed)
            elif request.POST.get("step") == "add":
                form = form.adding()
            else:
                parcelas = form.to_save(current)
                if parcelas is not None:
                    money.save_payment_plan(request.member, quote, version, parcelas)
                    return saved("Forma de pagamento salva.")
        except StaleObject:
            quote = _quote(pk)
            current = list(money.installments_of(request.member, quote))
            form, version, error = quote_forms.PlanForm.of(quote, current), quote.version, STALE
        except money.MoneyError as refused:
            error = str(refused)
    return dialog(request, "sales/quote/plan_form.html", {
        "title": title, "form": form, "quote": quote, "version": version}, error=error)


def _win_message(quote, site_was_work, was_client):
    """What winning did, read after it."""
    won = _quote(quote.pk)
    project = Project.objects.get(quote=won)
    message = f"Ganho! {won.code} gerou o projeto {project.code}."
    if not site_was_work:
        message += f" {won.site.emp_code} virou a obra {won.site.obr_code}."
    if not was_client:
        message += f" {won.client.psp_code} agora também é {won.client.cli_code}."
    return message


def quote_win(request, pk):
    quote = _quote(pk)
    title = "Ganhar"
    if services.why_not_win(quote) is None and not quote_forms.places_of(quote).exists():
        return dialog(request, "sales/quote/win_no_site.html", {"title": f"{title} · {quote.code}"})

    def write(member, quote, version, changes):
        site, was_client = changes["site"], quote.client.is_client
        was_work = site is not None and site.is_work
        services.win_filling_in(member, quote, version, **changes)
        return _win_message(quote, was_work, was_client)
    return _quote_dialog(request, pk, title, partial(quote_forms.WinForm, member=request.member),
                         why_not=services.why_not_win, write=write, template="sales/quote/win_form.html",
                         submit="Confirmar ganho")


def quote_cancel_sale(request, pk):
    def write(member, quote, version, changes):
        services.cancel_sale(member, quote, version, **changes)
        return f"Venda {quote.code} cancelada."
    return _quote_dialog(request, pk, "Cancelar venda", quote_forms.CancelForm,
                         why_not=partial(services.why_not_cancel_sale, request.member), write=write,
                         template="sales/quote/cancel_form.html", submit="Cancelar venda")


# --- the estimated values ---

def estimate_add(request, pk):
    quote = _quote(pk)
    note = ""
    if quote.value and not services.estimates_of(quote):
        note = f"O valor atual do orçamento, {brl(quote.value)}, entra na lista como favorito."

    def write(member, quote, version, changes):
        services.add_estimate(member, quote, version, **changes)
        return "Valor adicionado."
    return _quote_dialog(request, pk, "Novo valor estimado", quote_forms.EstimateForm,
                         why_not=services.why_not_estimate, write=write, submit="Adicionar", note=note)


def _estimate(pk):
    return get_object_or_404(QuoteValue.all_objects.select_related("quote"), pk=pk)


def estimate_edit(request, pk):
    estimate = _estimate(pk)

    def write(member, quote, version, changes):
        services.update_estimate(member, quote, version, estimate, **changes)
        return "Valor salvo."
    return _quote_dialog(request, estimate.quote_id, "Editar valor estimado",
                         partial(quote_forms.EstimateForm, estimate=estimate),
                         why_not=partial(services.why_not_estimate, estimate=estimate), write=write)


@require_POST
def estimate_favorite(request, pk):
    """The button posts here; the dialog only opens when it is refused."""
    estimate = _estimate(pk)
    try:
        services.set_favorite_estimate(request.member, estimate.quote, posted_version(request), estimate)
    except StaleObject:
        return refusal(request, "Valor favorito", STALE)
    except services.SalesError as refused:
        return refusal(request, "Valor favorito", str(refused))
    return saved("Valor favorito alterado.")


def estimate_remove(request, pk):
    estimate = _estimate(pk)
    name = next((e.name for e in services.estimates_of(estimate.quote) if e.pk == estimate.pk), "")

    def write(member, quote, version, changes):
        services.remove_estimate(member, quote, version, estimate)
        return "Valor removido."
    return _quote_dialog(request, estimate.quote_id, "Remover valor estimado", quote_forms.ConfirmForm,
                         why_not=partial(services.why_not_remove_estimate, estimate=estimate), write=write,
                         submit="Remover", note=f"{name} ({brl(estimate.value)}) sai da lista. "
                                                "O histórico continua guardado.")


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
