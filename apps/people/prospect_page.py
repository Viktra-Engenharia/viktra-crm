"""The page of one prospect or client (mockup/cliente.html). Reads only; every write is a dialog of its own app."""
import re

from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404, render
from django.utils import timezone

from apps.core.live import live_response, live_version
from apps.core.richtext import plain_text
from apps.core.screens import history_rows
from apps.people.listing import fold
from apps.people.models import Client
from apps.people.prospect_views import HISTORY_FIELDS
from apps.projects.models import Project
from apps.sales import services as sales
from apps.sales.models import Quote, Status
from apps.sites.models import Site
from apps.sites.views import HISTORY_FIELDS as SITE_HISTORY_FIELDS
from apps.work.models import MEETING_KINDS, Contact, ContactKind, Task, TaskStatus

TABS = ["orcamentos", "contatos", "empreendimentos", "evolucao", "linha"]
DONE_TASKS_SHOWN = 3


def _person(pk):
    return get_object_or_404(
        Client.all_objects.select_related("responsible", "lead", "archived_by"), pk=pk)


def _tab(params):
    tab = params.get("tab")
    return tab if tab in TABS else TABS[0]


def _head(prospect):
    """The data, the tasks and the tabs with their counts."""
    today = timezone.localdate()
    contacts = Contact.objects.filter(client=prospect)
    tasks = Task.objects.filter(Q(client=prospect) | Q(quote__client=prospect)).select_related(
        "responsible", "requested_by", "quote")
    open_tasks = list(tasks.exclude(status=TaskStatus.DONE))
    done_tasks = list(tasks.filter(status=TaskStatus.DONE).order_by("-done_at")[:DONE_TASKS_SHOWN])
    content = {
        "today": today,
        "tel": re.sub(r"[^\d+]", "", prospect.phone),
        "last_talk": contacts.filter(happens_on__lte=today).order_by("-happens_on", "-pk").first(),
        "frozen": sales.prospects_with_frozen_quote().filter(pk=prospect.pk).exists(),
        "lost": sales.lost_prospects().filter(pk=prospect.pk).exists(),
        "tasks": open_tasks + done_tasks, "open_tasks": len(open_tasks),
        "contact_count": contacts.count(), "site_count": Site.objects.filter(client=prospect).count(),
    }
    if prospect.is_client:
        won = Quote.all_objects.filter(client=prospect, status=Status.WON)  # hidden sales count too
        content.update(won=won.count(), since=min((quote.closed_on for quote in won), default=None),
                       projects=Project.objects.filter(site__client=prospect).count())
    return content


def _contacts_of(prospect):
    quotes = Prefetch("quotes", queryset=Quote.all_objects.order_by("pk"))
    return list(Contact.objects.filter(client=prospect).select_related("registered_by").prefetch_related(quotes))


def _found(contact, query):
    """Without case and accents: what was talked, how, who registered it and the linked quotes."""
    text = " ".join([contact.code, contact.get_kind_display(), plain_text(contact.text),
                     contact.client_participants, contact.registered_by.name,
                     *(f"{quote.code} {quote.title}" for quote in contact.quotes.all())])
    return fold(query) in fold(text)


def _sites(prospect):
    open_quotes = Prefetch("quotes", queryset=Quote.objects.filter(status=Status.OPEN), to_attr="open_quotes")
    found = list(Site.objects.filter(client=prospect).prefetch_related(open_quotes).order_by("emp_code"))
    return sorted(found, key=lambda site: not site.is_work)  # the obras first


def _history(prospect):
    """The person and their places, archived ones included, newest first."""
    rows = history_rows(prospect, HISTORY_FIELDS)
    for site in Site.all_objects.filter(client=prospect):
        code = site.obr_code or site.emp_code
        rows += [{**row, "field": f"{code} · {row['field']}"} for row in history_rows(site, SITE_HISTORY_FIELDS)]
    return sorted(rows, key=lambda row: row["at"], reverse=True)


def _frozen_on(quote):
    """The day the current freeze began: a frozen quote has no date of its own for it."""
    since = None
    for version in quote.history.order_by("history_date", "history_id"):
        since = (since or version.history_date) if version.status == Status.FROZEN else None
    return timezone.localdate(since or quote.updated_at)


def _timeline(prospect):
    """Newest first. On the same day the entry as lead is the oldest, then the record itself."""
    events = [{"day": c.happens_on, "rank": 2, "kind": "contact", "record": c} for c in _contacts_of(prospect)]
    for quote in Quote.objects.filter(client=prospect).exclude(status=Status.OPEN):
        day = _frozen_on(quote) if quote.status == Status.FROZEN else quote.closed_on
        events.append({"day": day, "rank": 2, "kind": "quote", "record": quote})
    events.append({"day": timezone.localdate(prospect.created_at), "rank": 1, "kind": "created"})
    if prospect.lead:
        events.append({"day": timezone.localdate(prospect.lead.created_at), "rank": 0, "kind": "lead"})
    return sorted(events, key=lambda event: (event["day"], event["rank"]), reverse=True)


def _body(prospect, tab, params):
    """What the chosen tab shows."""
    if tab == "contatos":
        contacts, query = _contacts_of(prospect), params.get("q", "").strip()
        found = [contact for contact in contacts if not query or _found(contact, query)]
        return {"contacts": found, "total": len(contacts), "meeting_kinds": MEETING_KINDS,
                "delivery": ContactKind.DELIVERY_MEETING, "today": timezone.localdate()}
    if tab == "empreendimentos":
        return {"sites": _sites(prospect)}
    if tab == "evolucao":
        return {"rows": _history(prospect)}
    if tab == "linha":
        return {"events": _timeline(prospect)}
    quotes = Quote.objects.filter(client=prospect).select_related("site").order_by("-pk")
    return {"quotes": sorted(quotes, key=lambda quote: quote.status != Status.OPEN)}


def _context(prospect, tab):
    return {"prospect": prospect, "tab": tab, "archived": prospect.is_archived}


def prospect(request, pk):
    version = live_version()  # before the rows are read
    person, tab = _person(pk), _tab(request.GET)
    return render(request, "people/prospect/page.html", {
        "live_version": version, "q": request.GET.get("q", ""), **_context(person, tab), **_head(person),
        **_body(person, tab, request.GET)})


def prospect_rows(request, pk):
    """The page refreshes in two parts, with the search box between them: the head, and ?part=tab."""
    person, tab = _person(pk), _tab(request.GET)
    if request.GET.get("part") == "tab":
        return live_response(request, "people/prospect/_body.html",
                             lambda: {**_context(person, tab), **_body(person, tab, request.GET)})
    return live_response(request, "people/prospect/_head.html",
                         lambda: {**_context(person, tab), **_head(person)})
