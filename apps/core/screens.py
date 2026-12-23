"""What every screen uses. The Leads screen (apps/people) is the example.

Como criar uma tela
1. access.py: declare {route name: level} for the page, its rows and every dialog route (same level).
2. Page: extends base.html; ui/page_header.html, then ui/filters.html (a GET form #filtros), then
   <div {% live_region rows_url include="#filtros" %}>{% include "<app>/_x_rows.html" %}</div>.
3. The page view puts "live_version": live_version() in the context before reading; the rows view answers
   live_response(request, partial, lambda: ...). Filter the rows from request.GET; never name a filter `v`.
4. Rows: "N de M" (p.count), empty state (p.empty), table.cartoes (table.mais with a menu), data-l on
   every td (td.sem-rotulo where the phone card needs no label); row actions in their own partial.
   Buttons: hx-get="..." hx-target="#ui-dialog". A button that posts from the row also has
   hx-disable="this", so that a double tap sends one request.
5. Form: a template that extends ui/dialog_form.html (blocks warning, fields, submit_label), fields drawn
   with ui/field.html. It posts to its own address. The view answers dialog(...) to show it (422 when
   refused) and saved("message") after writing: the dialog closes, lists refresh, the notice shows.
6. Writes only through the app's services. Edits send `version` (posted_version): a refused form keeps the
   version the person saw; on StaleObject show the stored values, their version and STALE.
7. A record that can no longer be changed: refusal(...). History: history_rows + ui/history.html.
8. {% load fmt %}: money, date_br, relative_day. Behaviour is in static/js/ui.js: no script per screen.
9. Tests: one view test per rule, and a journey in tests/e2e at 375 px.
"""
import json

from django.db import models
from django.http import HttpResponse
from django.shortcuts import render

from apps.core.richtext import plain_text
from apps.core.templatetags.fmt import date_br, money

CENTS = " (centavos)"  # how a money field's verbose_name ends
STALE = "Outra pessoa alterou este registro. Confira os dados e salve de novo."


def dialog(request, template, context, *, error=None):
    """Content of the dialog: 422 with an error, a warning (`duplicates`) or an invalid form."""
    form = context.get("form")
    refused = error or context.get("duplicates") or (form is not None and form.errors)
    return render(request, template, {**context, "error": error}, status=422 if refused else 200)


def refusal(request, title, message):
    """The dialog that only says why the action cannot be done."""
    return dialog(request, "ui/message.html", {"title": title}, error=message)


def saved(message, goto=None):
    """After a write. static/js/ui.js closes the dialog, refreshes the lists and shows the message.

    With `goto` (the page on screen no longer exists) it goes there and shows the message there.
    """
    response = HttpResponse(status=204)
    detail = {"message": message, **({"goto": goto} if goto else {})}
    response["HX-Trigger"] = json.dumps({"ui:saved": detail})
    return response


def as_id(text) -> int | None:
    """A number that came in a request; None when missing, forged or too long for int() and the database."""
    text = str(text or "")
    return int(text) if text.isdecimal() and len(text) <= 18 else None


def posted_version(request) -> int:
    """The version the person was looking at; 0, which no record has, when missing or forged."""
    return as_id(request.POST.get("version")) or 0


def _shown(field, value, cents=False, empty="—"):
    if value is None or value == "":
        return empty
    if field.is_relation:
        return str(field.related_model._base_manager.filter(pk=value).first() or "—")
    if isinstance(field, models.BooleanField):
        return "sim" if value else "não"
    if cents or field.verbose_name.endswith(CENTS):
        return money(value)
    if field.choices:
        return dict(field.flatchoices).get(value, value)
    if isinstance(field, models.DateField):
        return date_br(value)
    if isinstance(field, models.TextField):
        return plain_text(value)
    return str(value)


def history_rows(record, fields, *, in_cents=None, empty=None) -> list[dict]:
    """Who changed which of `fields` from what to what, newest first; also creation and archiving.

    List only fields the person may see: money follows the visibility of the data (system design §3.2).
    in_cents(version, name) says when a field whose name does not tell it holds centavos in that version.
    empty = {name: word} for a field where having no value means something.
    """
    meta = type(record)._meta
    rows, previous = [], None
    for version in record.history.select_related("history_user").order_by("history_date", "history_id"):
        changes = []
        if previous is None:
            changes.append(("Cadastro", "—", "criado"))
        else:
            for name in fields:
                field = meta.get_field(name)
                before, after = getattr(previous, field.attname), getattr(version, field.attname)
                if before != after:
                    label = str(field.verbose_name).removesuffix(CENTS)
                    old, new = (
                        _shown(field, value, bool(in_cents and in_cents(at, name)), (empty or {}).get(name, "—"))
                        for at, value in ((previous, before), (version, after)))
                    if old == new and isinstance(field, models.TextField):
                        new = "formatação alterada"
                    changes.append((label[:1].upper() + label[1:], old, new))
            was, archived = getattr(previous, "archived_at", None), getattr(version, "archived_at", None)
            if bool(was) != bool(archived):
                changes.append(("Arquivado", "sim" if was else "não",
                                f"sim · {version.archive_reason}" if archived else "não"))
        rows += [{"at": version.history_date, "who": version.history_user, "field": label, "before": before,
                  "after": after} for label, before, after in changes]
        previous = version
    return rows[::-1]
