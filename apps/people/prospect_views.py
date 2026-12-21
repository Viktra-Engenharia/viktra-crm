"""The Prospects screen (system design §4.1): prospects and clients, one record. Every write is a service call."""
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404, render
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.screens import STALE, dialog, history_rows, posted_version, refusal, saved
from apps.people import services
from apps.people.forms import ProspectForm
from apps.people.listing import duplicate_warning, fold, responsibles, searched, selects
from apps.people.models import Client
from apps.sales import services as sales
from apps.sales.catalogs import Origin
from apps.sales.models import Quote, Status
from apps.work.models import Contact

HISTORY_FIELDS = ["cli_code", "name", "person_type", "document", "phone", "email", "city", "address", "origin",
                  "responsible", "note"]


def _matches(prospect, params):
    text = f"{prospect.psp_code} {prospect.cli_code} {prospect.name} {prospect.city} {prospect.email}"
    if not searched(params.get("q", "").strip(), phone=prospect.phone, text=text):
        return False
    status, quote = params.get("status"), params.get("quote")
    if status and (status == "cli") != prospect.is_client:
        return False
    if quote and (quote == "with") != bool(prospect.open_quotes):
        return False
    if params.get("origin") and prospect.origin != params["origin"]:
        return False
    return not params.get("responsible") or str(prospect.responsible_id) == params["responsible"]


def _prospect_list(params):
    """By name, without the archived ones; "de M" counts before the filters."""
    talks = Contact.objects.filter(happens_on__lte=timezone.localdate()).order_by("-happens_on", "-pk")
    quotes = Quote.objects.filter(status=Status.OPEN).order_by("pk")
    found = list(Client.objects.select_related("responsible")
                 .prefetch_related(Prefetch("contacts", queryset=talks, to_attr="talks"),
                                   Prefetch("quotes", queryset=quotes, to_attr="open_quotes")))
    found.sort(key=lambda p: (fold(p.name), p.pk))
    frozen = set(sales.prospects_with_frozen_quote().values_list("pk", flat=True))
    lost = set(sales.lost_prospects().values_list("pk", flat=True))
    for prospect in found:
        prospect.frozen, prospect.lost = prospect.pk in frozen, prospect.pk in lost
        prospect.open_total = sum(quote.value for quote in prospect.open_quotes)
    return {"prospects": [p for p in found if _matches(p, params)], "total": len(found)}


def _selects(params):
    return selects(params, [
        ("status", "Situação", "Todos", [("psp", "Nunca fechou"), ("cli", "Já é cliente")]),
        ("responsible", "Responsável", "Todos", responsibles("clients")),
        ("origin", "Origem", "Todas", Origin.choices),
        ("quote", "Orçamento aberto", "Tanto faz", [("with", "Com"), ("without", "Sem")]),
    ])


def prospects(request):
    version = live_version()  # before the rows are read
    return render(request, "people/prospects.html", {
        "live_version": version, "q": request.GET.get("q", ""), "selects": _selects(request.GET),
        **_prospect_list(request.GET)})


def prospects_rows(request):
    return live_response(request, "people/_prospect_rows.html", lambda: _prospect_list(request.GET))


def _prospect(pk):
    return get_object_or_404(Client.all_objects.select_related("responsible"), pk=pk)


def _code(prospect):
    return prospect.cli_code or prospect.psp_code


def _prospect_form(request, form, *, prospect=None, version=None, duplicates=(), error=None):
    seen = ",".join(d["code"] for d in duplicates) if duplicates else request.POST.get("seen", "")
    title = f"Editar {_code(prospect)} · {prospect.name}" if prospect else "Novo prospect"
    return dialog(request, "people/prospect_form.html", {
        "title": title, "form": form, "prospect": prospect, "version": version, "duplicates": duplicates,
        "seen": seen}, error=error)


def prospect_new(request):
    if request.method != "POST":
        return _prospect_form(request, ProspectForm(initial={"responsible": request.member.pk}))
    form = ProspectForm(request.POST)
    if not form.is_valid():
        return _prospect_form(request, form)
    duplicates = duplicate_warning(form.cleaned_data, request.POST.get("seen", ""))
    if duplicates:
        return _prospect_form(request, form, duplicates=duplicates)
    try:
        prospect = services.create_prospect(request.member, **form.cleaned_data)
    except services.PeopleError as refused:
        return _prospect_form(request, form, error=str(refused))
    return saved(f"{prospect.name} cadastrado como {prospect.psp_code}.")


def prospect_edit(request, pk):
    prospect = _prospect(pk)
    if prospect.is_archived:
        return refusal(request, f"{_code(prospect)} · {prospect.name}",
                       "Este cadastro está arquivado. Desarquive antes de editar.")
    if request.method != "POST":
        return _prospect_form(request, ProspectForm(prospect=prospect), prospect=prospect,
                              version=prospect.version)
    form = ProspectForm(request.POST, prospect=prospect)
    version = posted_version(request)
    if not form.is_valid():
        return _prospect_form(request, form, prospect=prospect, version=version)
    duplicates = duplicate_warning(form.cleaned_data, request.POST.get("seen", ""), prospect)
    if duplicates:
        return _prospect_form(request, form, prospect=prospect, version=version, duplicates=duplicates)
    try:
        services.update_prospect(request.member, prospect, version, **form.cleaned_data)
    except StaleObject:
        prospect = _prospect(pk)
        return _prospect_form(request, ProspectForm(prospect=prospect), prospect=prospect,
                              version=prospect.version, error=STALE)
    except services.PeopleError as refused:
        return _prospect_form(request, form, prospect=prospect, version=version, error=str(refused))
    return saved("Alterações salvas.")


def prospect_history(request, pk):
    prospect = _prospect(pk)
    return dialog(request, "ui/history.html", {
        "title": f"Histórico · {prospect.name}", "rows": history_rows(prospect, HISTORY_FIELDS)})
