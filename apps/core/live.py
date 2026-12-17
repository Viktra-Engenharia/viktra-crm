"""Live list regions: part of a page refreshes itself when someone else changes data (system design §2.4).

How to use it in a screen ("como usar")

1. Put the rows in a partial template and include it inside an element that carries the tag:

       {% load live %}
       {% url "leads_rows" as rows_url %}
       <div {% live_region rows_url include="#filtros" %}>{% include "people/_lead_rows.html" %}</div>

   interval is in seconds: 20 by default for lists, interval=60 for dashboard widgets. include is a CSS
   selector of the filters, sent with each refresh; changing one refreshes at once. Keep them outside the region.

2. The partial's view answers with live_response, and its route is declared in the app's access.py:

       return live_response(request, "people/_lead_rows.html", lambda: {"leads": filtered_leads(request.GET)})

   A callable context runs only when something changed. `v` is taken: no filter may have that name.

3. A full-page view that reads the region's rows before rendering (a list, a sum) puts
   "live_version": live_version() in the context first, so a change made in between is not missed.

The region holds still while a field in it has the focus, or it has an open <details> or <dialog>, a dragged card or the attribute
data-live-hold. htmx.trigger(region, "live:refresh") refreshes it now.

Saving or deleting any AuditedModel raises the version. QuerySet.update() and bulk_create() send no signal,
so do not write with them anything a list shows.

htmx here is version 4: attributes reach children only when written with ":inherited", and 4xx/5xx answers
are swapped into the page like any other.
"""
from django.apps import apps
from django.db import transaction
from django.db.models import F
from django.db.models.signals import post_delete, post_save
from django.http import HttpResponse
from django.shortcuts import render
from django.utils import timezone

from apps.core.models import AuditedModel, DataVersion


def current_version() -> int:
    return DataVersion.objects.filter(pk=1).values_list("version", flat=True).first() or 0


def live_version() -> str:
    """What a region shows: the data version and the day, so "today" and "overdue" turn over at midnight."""
    return f"{current_version()}-{timezone.localdate():%Y%m%d}"


def bump_version():
    row = DataVersion.objects.filter(pk=1)
    if not row.update(version=F("version") + 1):
        DataVersion.objects.bulk_create([DataVersion(pk=1)], ignore_conflicts=True)
        row.update(version=F("version") + 1)


def _written(sender, using, **kwargs):
    # After the commit, so a rolled back write changes nothing and the row is never held by a long transaction.
    # robust: the data is already saved; failing here must not look to the person like a failed save.
    transaction.on_commit(bump_version, using=using, robust=True)


def watch_writes():
    """Called once, when the apps are ready. Only audited models, so the others keep their fast delete."""
    for model in apps.get_models():
        if issubclass(model, AuditedModel):
            post_save.connect(_written, sender=model, dispatch_uid="live_version")
            post_delete.connect(_written, sender=model, dispatch_uid="live_version")


def live_response(request, template, context) -> HttpResponse:
    """204 when the request's `v` is the current version; otherwise the partial, with the version it shows."""
    # Read before the rows: a write in between is picked up by the next refresh.
    version = live_version()
    if request.GET.get("v") == version:
        return HttpResponse(status=204)
    response = render(request, template, context() if callable(context) else context)
    response["X-Live-Version"] = version
    return response
