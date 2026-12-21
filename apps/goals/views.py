"""The Metas screen (system design §4.9). Reads and layout here; every write is a call to services.py."""
import re
from datetime import date
from urllib.parse import urlencode

from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.permissions import can_define_goals
from apps.core.screens import STALE, dialog, history_rows, posted_version, refusal, saved
from apps.core.templatetags.fmt import money
from apps.goals import services
from apps.goals.catalog import CATALOG, filters_of, month_label, period_label, shift_month, short_month
from apps.goals.forms import GoalForm
from apps.goals.models import MONEY_INDICATORS, Goal

HISTORY_FIELDS = ["indicator", "member", "period_kind", "period_start", "sector", "origin", "target"]
INDICATOR_ORDER = {indicator: position for position, indicator in enumerate(CATALOG)}


def _month(request):
    """The month of ?mes=YYYY-MM; this one when missing or bad."""
    found = re.fullmatch(r"(20[0-9]{2})-(0[1-9]|1[0-2])", request.GET.get("mes", ""))
    return date(int(found[1]), int(found[2]), 1) if found else timezone.localdate().replace(day=1)


def _key(month):
    return f"{month:%Y-%m}"


def _amount(goal, value):
    return money(value) if goal.indicator in MONEY_INDICATORS else str(value)


def _percent(done, target):
    """Rounded, halves up."""
    return (200 * done + target) // (2 * target)


def _line(goal, progress, today):
    """Everything one goal shows."""
    pace = services.goal_pace(goal, today)
    done, target = progress.done, goal.target
    if done >= target:
        tone, status = "ok", "Meta batida"
    elif pace.phase == "past":
        tone, status = "alta", "Não batida"
    elif pace.phase == "future":
        tone, status = "cold", "Ainda não começou"
    elif done >= progress.expected_by_today:
        tone, status = "ok", "No ritmo"
    else:
        tone, status = "media", "Abaixo do ritmo"
    left = ""
    if pace.phase == "current" and done < target:
        days = "1 dia útil" if pace.days_left == 1 else f"{pace.days_left} dias úteis"
        # The weekend that closes a period leaves none.
        when = f"em {days}" if pace.days_left else "e não há mais dias úteis"
        left = f" · faltam {_amount(goal, target - done)} {when}"
    percent = _percent(done, target)
    return {"goal": goal, "tone": tone, "status": status, "percent": percent, "width": min(100, percent),
            "done": _amount(goal, done), "target": _amount(goal, target), "left": left, "count": progress.records,
            # Text, so that the decimal comma of pt-BR does not reach the style attribute.
            "mark": f"{100 * pace.elapsed:.2f}%" if 0 < pace.elapsed < 1 else ""}


def _in_card(goal):
    """By group and indicator; then month, quarter, year."""
    return INDICATOR_ORDER[goal.indicator], services.PERIOD_MONTHS[goal.period_kind], goal.pk


def _by_owner(goal):
    """The company first, then people by name."""
    return goal.member is not None, goal.member.name if goal.member else ""


def _owners(member, board, today):
    """One card per owner: the company, then who is looking, then the others."""
    cards = {}
    for goal in sorted(board.goals,
                       key=lambda goal: (goal.member is not None, goal.member != member, _by_owner(goal))):
        cards.setdefault(goal.member, []).append(goal)
    return [{"name": owner.name if owner else "Empresa", "is_me": owner == member,
             "inactive": owner is not None and not owner.active,
             "lines": [_line(goal, board.progress[goal.pk], today) for goal in sorted(found, key=_in_card)]}
            for owner, found in cards.items()]


def _last_months(board, months, today):
    """§4.9: the monthly goals of several months side by side; None where there was no goal."""
    same = {}
    for goal in board.monthly:
        same.setdefault((goal.member_id, goal.indicator, goal.sector, goal.origin), {})[goal.period_start] = goal

    def cell(goal):
        if goal is None:
            return None
        done = board.progress[goal.pk].done
        phase, reached = services.goal_pace(goal, today).phase, done >= goal.target
        return {"percent": _percent(done, goal.target), "reached": reached,
                "missed": phase == "past" and not reached, "running": phase == "current" and not reached}

    lines = [{"goal": next(iter(found.values())), "cells": [cell(found.get(one)) for one in months]}
             for found in same.values()]
    lines.sort(key=lambda line: (_by_owner(line["goal"]), _in_card(line["goal"])[0], line["goal"].sector,
                                 line["goal"].origin))
    return {"heads": [short_month(one) for one in months], "lines": lines}


def _board(request, month):
    """The part of the screen that refreshes itself."""
    member, today = request.member, timezone.localdate()
    months = [shift_month(month, i) for i in range(-5, 1)]
    board = services.month_board(member, month, months, today)
    may_define = can_define_goals(member)
    show_archived = may_define and request.GET.get("arquivadas") == "1"
    return {
        "owners": _owners(member, board, today), "history": _last_months(board, months, today),
        "may_define": may_define, "mes": _key(month), "month_label": month_label(month),
        "previous_short": short_month(shift_month(month, -1)), "indicators": board.indicators,
        "archived_count": len(board.archived), "show_archived": show_archived,
        "archived": [{"goal": goal, "period": period_label(goal.period_kind, goal.period_start)}
                     for goal in board.archived] if show_archived else [],
    }


def my_goals_context(member):
    """The person's goals of this month, quarter and year, for the start page; the Pós-venda ones are not there."""
    today = timezone.localdate()
    found = services.goals_in_month(member, today.replace(day=1)).filter(member=member)
    return {"may_define": can_define_goals(member), "lines": [
        _line(goal, services.goal_progress(member, goal, today), today)
        for goal in sorted(found, key=_in_card) if CATALOG[goal.indicator].group != "Pós-venda"]}


def my_goals(request):
    return live_response(request, "goals/_mine.html", lambda: my_goals_context(request.member))


def _catalog(seen):
    """§4.8: only the indicators the person may hear of."""
    return [{"value": indicator.value, "name": indicator.label, "group": about.group, "credit": about.credit,
             "how": about.how, "filters": filters_of(indicator)}
            for indicator, about in CATALOG.items() if indicator in seen]


def metas(request):
    version = live_version()  # before the rows are read
    month = _month(request)
    query = {"mes": _key(month)}
    if request.GET.get("arquivadas") == "1":
        query["arquivadas"] = "1"
    board = _board(request, month)
    return render(request, "goals/metas.html", {
        "live_version": version, "rows_url": f"{reverse('metas_rows')}?{urlencode(query)}",
        "previous": _key(shift_month(month, -1)), "following": _key(shift_month(month, 1)),
        "current": month == timezone.localdate().replace(day=1), "catalog": _catalog(board["indicators"]),
        **board})


def metas_rows(request):
    return live_response(request, "goals/_board.html", lambda: _board(request, _month(request)))


def _goal(pk):
    return get_object_or_404(Goal.all_objects.select_related("member"), pk=pk)


def _name(goal):
    owner = goal.member.name if goal.member else "Empresa"
    return f"{owner} · {goal.get_indicator_display()} · {period_label(goal.period_kind, goal.period_start)}"


def _goal_form(request, form, *, goal=None, version=None, error=None):
    return dialog(request, "goals/goal_form.html", {
        "title": "Editar meta" if goal else "Nova meta", "form": form, "goal": goal, "version": version,
        "catalog": _catalog(services.visible_indicators(request.member))}, error=error)


def goal_new(request):
    month = _month(request)
    if request.method != "POST":
        return _goal_form(request, GoalForm(month=month))
    form = GoalForm(request.POST, month=month)
    if not form.is_valid():
        return _goal_form(request, form)
    try:
        services.create_goal(request.member, **form.cleaned_data)
    except services.GoalError as refused:
        return _goal_form(request, form, error=str(refused))
    return saved("Meta criada.")


def goal_edit(request, pk):
    goal = _goal(pk)
    if goal.is_archived:
        return refusal(request, "Editar meta", "Esta meta está arquivada. Desarquive antes de editar.")
    if request.method != "POST":
        return _goal_form(request, GoalForm(goal=goal), goal=goal, version=goal.version)
    form = GoalForm(request.POST, goal=goal)
    version = posted_version(request)
    if not form.is_valid():
        return _goal_form(request, form, goal=goal, version=version)
    try:
        services.update_goal(request.member, goal, version, **form.cleaned_data)
    except StaleObject:
        goal = _goal(pk)
        return _goal_form(request, GoalForm(goal=goal), goal=goal, version=goal.version, error=STALE)
    except services.GoalError as refused:
        return _goal_form(request, form, goal=goal, version=version, error=str(refused))
    return saved("Meta atualizada.")


@require_POST
def goal_copy(request):
    """"Copiar de <previous month>", into the month of ?mes."""
    month = _month(request)
    source = shift_month(month, -1)
    created = services.copy_month(request.member, source, month)
    if created:
        return saved(f"{len(created)} meta(s) copiada(s) de {month_label(source)}. Ajuste os alvos se precisar.")
    # Those of someone deactivated are never copied, so they do not count as "already there".
    if services.monthly_goals(request.member, [source]).exclude(member__active=False).exists():
        return saved(f"Nada a copiar: as metas de {month_label(source)} já estão em {month_label(month)}.")
    return saved(f"Não há metas mensais em {month_label(source)} para copiar.")


def goal_items(request, pk):
    goal = _goal(pk)
    return dialog(request, "goals/goal_items.html", {
        "title": f"O que contou · {goal.get_indicator_display()}", "name": _name(goal),
        "items": services.goal_items(request.member, goal, timezone.localdate())})


def _in_cents(version, name):
    """The target is money or a count, as the indicator that version had."""
    return name == "target" and version.indicator in MONEY_INDICATORS


def goal_history(request, pk):
    goal = _goal(pk)
    if not services.may_see_history(request.member, goal):
        raise PermissionDenied
    rows = history_rows(goal, HISTORY_FIELDS, in_cents=_in_cents, empty={"member": "Empresa"})
    return dialog(request, "ui/history.html", {"title": f"Histórico · {_name(goal)}", "rows": rows})


def goal_archive(request, pk):
    goal = _goal(pk)
    title = "Arquivar meta"
    if goal.is_archived:
        return refusal(request, title, "Esta meta já está arquivada.")
    error, reason = None, request.POST.get("reason", "")
    if request.method == "POST":
        try:
            services.archive_goal(request.member, goal, posted_version(request), reason=reason)
        except StaleObject:
            goal, error = _goal(pk), STALE
        except services.GoalError as refused:
            error = str(refused)
        else:
            return saved("Meta arquivada.")
    return dialog(request, "goals/goal_archive.html", {
        "title": title, "name": _name(goal), "version": goal.version, "reason": reason}, error=error)


@require_POST
def goal_restore(request, pk):
    """The row's button posts here; the dialog only opens when something stops the restore."""
    goal = _goal(pk)
    try:
        services.restore_goal(request.member, goal, posted_version(request))
    except StaleObject:
        error = STALE
    except services.GoalError as refused:
        error = str(refused)
    else:
        return saved("Meta desarquivada.")
    goal = _goal(pk)
    return dialog(request, "goals/goal_restore.html", {
        "title": "Desarquivar meta", "name": _name(goal), "version": goal.version}, error=error)
