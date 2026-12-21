"""The Congelados and Perdidos tabs of Leads (system design §4.1). Which prospect is where: apps/sales."""
from datetime import date, timedelta

from django.db.models import Count, Prefetch, Q
from django.utils import timezone

from apps.people.listing import fold, responsibles, searched, selects
from apps.people.services import open_leads
from apps.sales import services as sales
from apps.sales.catalogs import Sector
from apps.sales.models import LossClass, Quote, Status

# tab: (who is in it, which of their quotes it shows)
TABS = {
    "congelados": (sales.prospects_with_frozen_quote, [Status.FROZEN]),
    "perdidos": (sales.lost_prospects, [Status.LOST, Status.CANCELLED]),
}


def chosen(params):
    return params.get("aba") if params.get("aba") in TABS else "leads"


def tab_links(tab):
    counts = [("leads", "Leads", open_leads().count()),
              *((key, key.capitalize(), people().count()) for key, (people, _) in TABS.items())]
    return {"tabs": [{"key": key, "label": label, "count": count, "on": key == tab}
                     for key, label, count in counts]}


def _resumes(day, choice, today):
    """The Retomar filter, on the date the row shows; "30" includes what is already due."""
    if choice == "now":
        return day is not None and day <= today
    if choice == "30":
        return day is not None and day <= today + timedelta(days=30)
    return choice != "none" or day is None


def _label(quote):
    """What a lost row calls the quote; a frozen one has no label."""
    if quote.status == Status.FROZEN:
        return ""
    return quote.get_loss_class_display() if quote.status == Status.LOST else quote.get_status_display()


def _matches(prospect, params, today):
    quotes = (f"{q.code} {q.title} {_label(q)} {q.status_note}" for q in prospect.paused)
    text = " ".join([prospect.psp_code, prospect.cli_code, prospect.name, *quotes])
    if not searched(params.get("q", "").strip(), phone=prospect.phone, text=text):
        return False
    loss = params.get("loss")
    if chosen(params) == "perdidos" and loss and loss not in [q.loss_class for q in prospect.paused]:
        return False
    if not _resumes(prospect.resume_on, params.get("resume"), today):
        return False
    if params.get("sector") and params["sector"] not in [q.sector for q in prospect.paused]:
        return False
    return not params.get("responsible") or str(prospect.responsible_id) == params["responsible"]


def paused_list(params):
    """The first to resume on top, those without a date last; "de M" counts before the filters."""
    tab = chosen(params)
    people, statuses = TABS[tab]
    quotes = Quote.objects.filter(status__in=statuses).order_by("pk")
    today = timezone.localdate()
    going_on = Count("quotes", filter=Q(quotes__status=Status.OPEN, quotes__archived_at__isnull=True))
    found = list(people().select_related("responsible").annotate(going_on=going_on)
                 .prefetch_related(Prefetch("quotes", queryset=quotes, to_attr="paused")))
    for prospect in found:
        prospect.resume_on = min((q.resume_on for q in prospect.paused if q.resume_on), default=None)
    found.sort(key=lambda p: (p.resume_on or date.max, fold(p.name), p.pk))
    return {"tab": tab, "prospects": [p for p in found if _matches(p, params, today)], "total": len(found),
            "today": today}


def paused_selects(params):
    rows = [("resume", "Retomar", "Qualquer data",
             [("now", "Já está na hora"), ("30", "Nos próximos 30 dias"), ("none", "Sem data")]),
            ("sector", "Setor", "Todos", Sector.choices),
            ("responsible", "Responsável", "Todos", responsibles("clients"))]
    if chosen(params) == "perdidos":
        rows.insert(1, ("loss", "Classificação da perda", "Todas", LossClass.choices))
    return selects(params, rows)
