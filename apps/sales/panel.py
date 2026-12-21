"""The Comercial start page (system design §4.10): my goals, Hoje, the two charts and the quote Kanban.

Each block refreshes itself through the route of its own app. Todos / Meus (?ver=meus) is for the charts and the
Kanban only.
"""
from django.shortcuts import render
from django.urls import reverse
from django.utils import timezone

from apps.core.context_processors import current_area
from apps.core.live import live_response, live_version
from apps.core.templatetags.fmt import money
from apps.goals.views import my_goals_context
from apps.sales.models import Quote, Stage, Status, Temperature
from apps.sales.quote_list import board
from apps.work import services as work
from apps.work import today_block

MONTHS = ("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")
SHOWN_MONTHS = 6
TEMPERATURE_COLORS = {Temperature.HOT: "--t-quente", Temperature.WARM: "--t-morno", Temperature.COLD: "--t-frio"}


def _short(cents):
    """"30 mil", "1,2 mi": the reais of an axis mark or of a column."""
    reais = cents / 100
    for size, word in ((1_000_000, " mi"), (1_000, " mil"), (1, "")):
        if reais >= size or size == 1:
            return f"{reais / size:.1f}".removesuffix(".0").replace(".", ",") + word


def _scale(highest):
    """Four or five round marks from zero up to the highest column, in centavos."""
    target = -(-max(highest, 1000_00) // 4)
    base = 10 ** (len(str(target)) - 1)
    step = next(k for k in (base, 2 * base, 5 * base // 2, 5 * base, 10 * base) if k >= target)
    top = -(-max(highest, step) // step) * step
    return top, range(0, top + 1, step)


def stacked_columns(series, today):
    """One column per month the quote was opened (the older ones go in the first), one part per series.

    series: [(name, CSS colour, quotes)], from the bottom of a column up. None when there is no quote.
    """
    if not any(quotes for _, _, quotes in series):
        return None
    months = [divmod(today.year * 12 + today.month - SHOWN_MONTHS + i, 12) for i in range(SHOWN_MONTHS)]
    names = [f"{MONTHS[month]}/{year % 100:02d}" for year, month in months]
    first = months[0][0] * 12 + months[0][1]
    cells = [[[] for _ in series] for _ in months]  # [month][series] -> quotes
    for position, (_, _, quotes) in enumerate(series):
        for quote in quotes:
            opened = timezone.localtime(quote.created_at)
            index = opened.year * 12 + opened.month - 1 - first
            if index < 0:
                names[0] = f"até {MONTHS[months[0][1]]}/{months[0][0] % 100:02d}"
            cells[min(max(index, 0), SHOWN_MONTHS - 1)][position].append(quote)
    values = [[sum(quote.value for quote in quotes) for quotes in month] for month in cells]
    totals = [sum(month) for month in values]
    top, marks = _scale(max(totals))

    def percent(cents):
        return f"{100 * cents / top:.3f}%"  # text: pt-BR would write a comma in the style attribute

    columns = []
    for name, found, month, total in zip(names, cells, values, totals):
        parts = []
        for (label, color, _), quotes, value in zip(series, found, month):
            if value:
                count = f"{len(quotes)} orçamento{'s' if len(quotes) > 1 else ''}"
                parts.append({"color": color, "grow": value, "label": f"{name} · {label}: {count}, {money(value)}"})
        columns.append({"name": name, "total": _short(total) if total else "", "height": percent(total),
                        "parts": parts})
    return {"months": columns, "ticks": [{"label": _short(mark), "bottom": percent(mark)} for mark in marks],
            "legend": [{"name": name, "color": color, "count": len(quotes),
                        "value": sum(quote.value for quote in quotes)} for name, color, quotes in series]}


def _mine(request):
    return request.GET.get("ver") == "meus"


def _charts(member, mine):
    """§4.10: the temperature of the negotiations and the open quotes by stage."""
    quotes = Quote.objects.filter(status=Status.OPEN)
    if mine:
        quotes = quotes.filter(responsible=member)
    quotes = list(quotes)
    today = timezone.localdate()
    return {
        "temperature": stacked_columns(
            [(temperature.label, f"var({TEMPERATURE_COLORS[temperature]})",
              [q for q in quotes if q.stage == Stage.NEGOTIATING and q.temperature == temperature])
             for temperature in Temperature], today),
        "stages": stacked_columns(
            [(stage.label, f"var(--e{number})", [q for q in quotes if q.stage == stage])
             for number, stage in enumerate(Stage, 1)], today),
    }


def home(request):
    """The start page. Pós-venda has no panel yet."""
    if current_area(request) != "comercial":
        return render(request, "home.html")
    member, mine = request.member, _mine(request)
    # §4.4: seeing the Hoje block, the new tasks become seen. Before the version, which their saving raises.
    new = work.mark_new_tasks_seen(member)
    version = live_version()  # before the rows are read
    query = "?ver=meus" if mine else ""
    tasks_query = "?novas=" + ",".join(map(str, new)) if new else ""
    return render(request, "sales/panel/page.html", {
        "live_version": version, "mine": mine,
        "tasks_url": reverse("hoje_tarefas") + tasks_query,
        "charts_url": reverse("painel_graficos") + query,
        "board_url": reverse("painel_kanban") + query,
        "follow_ups": today_block.follow_up_rows(member, timezone.localdate()),
        "groups": today_block.activities(member, new),
        **my_goals_context(member),
        **_charts(member, mine),
        **board(member, mine),
    })


def charts(request):
    return live_response(request, "sales/panel/_charts.html", lambda: _charts(request.member, _mine(request)))


def kanban(request):
    return live_response(request, "sales/_quote_board.html", lambda: board(request.member, _mine(request)))
