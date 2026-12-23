"""The Orçamentos screen (system design §4.2). Reads and filters here; every write is a call to services.py."""
from django.contrib import messages
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils import timezone

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.permissions import can_collect
from apps.core.screens import STALE, as_id, dialog, posted_version, refusal, saved
from apps.money import services as money
from apps.people.listing import responsibles, searched, selects
from apps.people.models import Client, Lead
from apps.sales import services
from apps.sales.catalogs import SECTOR_TYPES, Sector
from apps.sales.models import Priority, Quote, Stage, Status, Temperature
from apps.sales.quote_list_forms import MoveForm, QuoteForm

PAYMENTS = [("none", "Sem forma de pagamento"), ("unpaid", "Nada pago"), ("partial", "Pago parcialmente"),
            ("paid", "Pago"), ("late", "Com parcela vencida")]
# ?aba= -> the rows partial; anything else is the list of the quotes em andamento.
TABS = {"": "sales/_quote_rows.html", "kanban": "sales/_quote_board.html", "ganhos": "sales/_quote_won.html"}
SECTOR_OF_TYPE = {kind: sector for sector, kinds in SECTOR_TYPES.items() for kind in kinds}


def _tab(params):
    tab = params.get("aba", "")
    return tab if tab in TABS else ""


def _matches(quote, params):
    client, site = quote.client, quote.site
    place = f"{site.emp_code} {site.obr_code} {site.address} {site.city}" if site else ""
    text = f"{quote.code} {quote.title} {client.name} {client.psp_code} {client.cli_code} {place}"
    if not searched(params.get("q", "").strip(), phone=client.phone, text=text):
        return False
    for name, value in [("responsible", str(quote.responsible_id)), ("sector", quote.sector),
                        ("priority", quote.priority), ("temperature", quote.temperature),
                        ("who", "cli" if client.is_client else "psp")]:
        if params.get(name) and params[name] != value:
            return False
    return True


def _quote_list(params, member):
    """The tab's quotes: by stage then value, or the won ones newest first; "de M" counts before the filters."""
    tab = _tab(params)
    won = tab == "ganhos"
    found = Quote.objects.filter(status=Status.WON if won else Status.OPEN).select_related(
        "client", "site", "responsible")
    found = list(found.prefetch_related("projects") if won else found)
    if won:
        found.sort(key=lambda q: (q.closed_on, q.pk), reverse=True)
    else:
        found.sort(key=lambda q: (Stage.values.index(q.stage), -q.value, q.pk))
    quotes = [quote for quote in found if _matches(quote, params)]
    context = {"quotes": quotes, "total": len(found)}
    if won:
        context.update(_won_totals(quotes, params, member))
    elif tab == "kanban":
        columns = [{"label": stage.label, "value": stage.value, "quotes": [q for q in quotes if q.stage == stage]}
                   for stage in Stage]
        for column in columns:
            column["sum"] = sum(quote.value for quote in column["quotes"])
        context["columns"] = columns
    return context


def board(member, mine):
    """The Kanban of the start page: every open quote, or only the person's."""
    return _quote_list({"aba": "kanban", "responsible": str(member.pk) if mine else ""}, member)


def _won_totals(quotes, params, member):
    """§4.8: who may not collect gets neither the receipts nor a filter that would give them away."""
    collects = can_collect(member)
    if collects:
        receipts = money.receipts_of(member, quotes)
        payment = params.get("payment")
        for quote in quotes:
            quote.receipts = receipts[quote.pk]
        if payment == "late":
            quotes = [quote for quote in quotes if quote.receipts.late]
        elif payment:
            quotes = [quote for quote in quotes if quote.receipts.state == payment]
    totals = {"quotes": quotes, "collects": collects, "closed_total": sum(quote.value for quote in quotes)}
    if collects:
        totals.update({f"{name}_total": sum(getattr(quote.receipts, name) for quote in quotes)
                       for name in ("paid", "balance", "overdue")})
    return totals


def _selects(params, member):
    rows = [("responsible", "Responsável", "Todos", responsibles("quotes")),
            ("sector", "Setor", "Todos", Sector.choices),
            ("priority", "Prioridade", "Todas", Priority.choices),
            ("temperature", "Temperatura", "Todas", Temperature.choices),
            ("who", "Quem", "Todos", [("psp", "Nunca fechou"), ("cli", "Já é cliente")])]
    if _tab(params) == "ganhos" and can_collect(member):
        rows.insert(4, ("payment", "Pagamento", "Todos", PAYMENTS))
    return selects(params, rows)


def _tab_links(tab):
    quotes = Quote.objects.all()
    counts = [("", "Em andamento", quotes.filter(status=Status.OPEN).count()), ("kanban", "Kanban", None),
              ("ganhos", "Ganhos", quotes.filter(status=Status.WON).count())]
    paused = services.prospects_with_frozen_quote().count() + services.lost_prospects().count()
    return {"tabs": [{"key": key, "label": label, "count": count, "on": key == tab} for key, label, count in counts],
            "paused": paused}


def quotes(request):
    version = live_version()  # before the rows are read
    tab = _tab(request.GET)
    return render(request, "sales/quotes.html", {
        "live_version": version, "q": request.GET.get("q", ""), "aba": tab, "rows_template": TABS[tab],
        "selects": _selects(request.GET, request.member), **_tab_links(tab),
        **_quote_list(request.GET, request.member)})


def quotes_rows(request):
    return live_response(request, TABS[_tab(request.GET)], lambda: _quote_list(request.GET, request.member))


def quotes_tabs(request):
    """The counts on the tabs, apart from the rows: the filters do not change them."""
    return live_response(request, "sales/_quote_tabs.html", lambda: _tab_links(_tab(request.GET)))


def _quote(pk):
    return get_object_or_404(Quote.all_objects.select_related("client"), pk=pk)


def _cannot_move(quote):
    """Why the quote takes no new stage, for a row that was still on someone's screen; None if it does."""
    if quote.is_archived:
        return "Este orçamento está arquivado. Desarquive antes de mexer nele."
    if quote.status != Status.OPEN:
        return ("A etapa só muda com o orçamento em andamento. "
                f"Este está {quote.get_status_display().lower()}.")
    return None


def _move_form(request, quote, form, *, version, error=None):
    return dialog(request, "sales/quote_move.html", {
        "title": f"Mover etapa · {quote.code}", "quote": quote, "form": form, "version": version}, error=error)


def quote_move(request, pk):
    quote = _quote(pk)
    closed = _cannot_move(quote)
    if closed:
        return refusal(request, f"{quote.code} · {quote.title}", closed)
    current = {"stage": quote.stage, "temperature": quote.temperature}
    if request.method != "POST":
        return _move_form(request, quote, MoveForm(quote=quote, initial=current), version=quote.version)
    version = posted_version(request)
    form = MoveForm(request.POST, quote=quote)
    if not form.is_valid():
        return _move_form(request, quote, form, version=version)
    data = form.cleaned_data
    entering = data["stage"] == Stage.NEGOTIATING and quote.stage != Stage.NEGOTIATING
    error = STALE if version != quote.version else None
    if not error and entering and "temperature" not in request.POST:
        # A card dropped on Em negociação: ask what entering it needs before saying anything is wrong.
        return _move_form(request, quote, MoveForm(quote=quote, initial={"stage": data["stage"]}), version=version)
    if not error:
        try:
            moved = services.move_stage(request.member, quote, version, data["stage"],
                                        temperature=data["temperature"], sent_on=data.get("sent_on"))
        except StaleObject:
            error = STALE
        except services.SalesError as refused:
            return _move_form(request, quote, form, version=version, error=str(refused))
        else:
            return saved(f"{moved.code} movido para “{moved.get_stage_display()}”.")
    quote = _quote(pk)
    current = {"stage": quote.stage, "temperature": quote.temperature}
    return _move_form(request, quote, MoveForm(quote=quote, initial=current), version=quote.version, error=error)


def _lead(request):
    """?lead= when the quote is asked from the Leads screen; None for a prospect's or client's."""
    pk = as_id(request.GET.get("lead"))
    return None if pk is None else get_object_or_404(Lead.all_objects, pk=pk)


def _lead_closed(lead):
    converted = Client.all_objects.filter(lead=lead).first()
    if converted is not None:
        return f"Este lead já virou o prospect {converted.psp_code}. Crie o orçamento em Orçamentos."
    if lead.is_archived:
        return "Este lead está arquivado. Desarquive antes."
    return None


def _quote_form(request, form, *, lead, version=None, error=None):
    title = f"Novo orçamento · {lead.name}" if lead else "Novo orçamento"
    return dialog(request, "sales/quote_form.html", {
        "title": title, "form": form, "lead": lead, "version": version}, error=error)


def quote_new(request):
    lead = _lead(request)
    closed = lead and _lead_closed(lead)
    if closed:
        return refusal(request, f"Novo orçamento · {lead.name}", closed)
    if request.method != "POST":
        initial = {"responsible": request.member.pk}
        if not lead and (chosen := as_id(request.GET.get("client"))):  # asked from the prospect's page
            initial["client"] = chosen
        if lead:
            if lead.responsible.active:
                initial["responsible"] = lead.responsible_id
            if lead.interest:  # start on the first type of what the lead asked about
                initial["service"] = SECTOR_TYPES[lead.interest][0]
        return _quote_form(request, QuoteForm(lead=lead, initial=initial), lead=lead,
                           version=lead and lead.version)
    form = QuoteForm(request.POST, lead=lead)
    version = lead and posted_version(request)
    if not form.is_valid():
        return _quote_form(request, form, lead=lead, version=version)
    data = dict(form.cleaned_data)
    service = data.pop("service")
    if lead:
        lead.version = version  # the conversion is refused if the lead changed since the person saw it
    try:
        quote = services.create_quote(request.member, lead=lead, sector=SECTOR_OF_TYPE[service],
                                      service_type=service, **data)
    except StaleObject:
        lead = _lead(request)
        return _quote_form(request, form, lead=lead, version=lead.version, error=STALE)
    except services.SalesError as refused:
        return _quote_form(request, form, lead=lead, version=version, error=str(refused))
    message = f"{quote.code} criado na etapa “{quote.get_stage_display()}”."
    if lead:
        message += f" {lead.code} virou o prospect {quote.client.psp_code}."
    # As in the prototype, the browser goes to the new quote; the message waits for that page.
    messages.success(request, message)
    response = HttpResponse(status=204)
    response["HX-Redirect"] = reverse("orcamento", args=[quote.pk])
    return response


def quote_new_sites(request):
    """The places and the responsável of the prospect just chosen in the new quote dialog."""
    form = QuoteForm(initial={"client": request.GET.get("client"), "responsible": request.member.pk})
    return render(request, "sales/_quote_prospect.html", {"form": form})
