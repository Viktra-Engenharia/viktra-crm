"""Live list regions: the data version and the 204 that keeps an unchanged list still (system design §2.4)."""
from datetime import date

import pytest
from django.db import transaction
from django.template import Context, Template
from django.test import RequestFactory
from django.utils import timezone

from apps.core.live import current_version, live_response, live_version
from tests.testapp.models import Widget

NAMES = "{% for widget in widgets %}<li>{{ widget.name }}</li>{% endfor %}"


@pytest.fixture
def names_template(settings):
    settings.TEMPLATES = [{
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "OPTIONS": {"loaders": [("django.template.loaders.locmem.Loader", {"names.html": NAMES})]},
    }]
    return "names.html"


@pytest.mark.django_db
def test_rollback_does_not_bump(django_capture_on_commit_callbacks):
    before = current_version()
    with django_capture_on_commit_callbacks(execute=True):
        with pytest.raises(RuntimeError), transaction.atomic():
            Widget.objects.create(name="Desfeito")
            raise RuntimeError
    assert current_version() == before

    with django_capture_on_commit_callbacks(execute=True):
        widget = Widget.objects.create(name="Gravado")
    assert current_version() == before + 1
    with django_capture_on_commit_callbacks(execute=True):
        widget.delete()
    assert current_version() == before + 2


@pytest.mark.django_db
def test_unchanged_is_204_with_one_query(django_assert_num_queries):
    request = RequestFactory().get("/lista", {"v": live_version()})

    def context():
        raise AssertionError("the rows must not be read when nothing changed")

    with django_assert_num_queries(1):
        response = live_response(request, "names.html", context)
    assert (response.status_code, response.content) == (204, b"")


@pytest.mark.django_db
def test_changed_renders_new_version(names_template, django_capture_on_commit_callbacks):
    shown = live_version()
    with django_capture_on_commit_callbacks(execute=True):
        Widget.objects.create(name="Novo")
    request = RequestFactory().get("/lista", {"v": shown})
    response = live_response(request, names_template, {"widgets": Widget.objects.all()})
    assert (response.status_code, response.content) == (200, b"<li>Novo</li>")
    assert response["X-Live-Version"] == live_version() != shown


@pytest.mark.django_db
def test_live_region_tag_output():
    version = live_version()
    html = Template(
        '{% load live %}<div {% live_region url %}></div><ul {% live_region url interval=60 include="#filtros" %}></ul>'
    ).render(Context({"url": "/lista?a=1&b=2"}))
    common = f'hx-get="/lista?a=1&amp;b=2" hx-target="this" hx-swap="innerHTML" hx-sync="queue last" data-live="{version}"'
    assert html == (
        f'<div {common} hx-trigger="every 20s, live:refresh"></div>'
        f'<ul {common} hx-trigger="every 60s, live:refresh" hx-include="#filtros"></ul>'
    )
    # A view that read its rows before rendering says which version they are.
    given = Template("{% load live %}{% live_region '/x' %}").render(Context({"live_version": 7}))
    assert 'data-live="7"' in given


@pytest.mark.django_db
def test_a_new_day_renders_again_without_any_write(names_template, monkeypatch):
    """Rows such as "today" and "overdue" change at midnight although nobody saved anything."""
    monkeypatch.setattr(timezone, "localdate", lambda: date(2030, 3, 10))
    shown = live_version()
    monkeypatch.setattr(timezone, "localdate", lambda: date(2030, 3, 11))
    request = RequestFactory().get("/lista", {"v": shown})
    response = live_response(request, names_template, {"widgets": []})
    assert response.status_code == 200
    assert response["X-Live-Version"] == live_version() != shown
