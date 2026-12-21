"""The menu links by route name, hides what the person may not open and remembers the area."""
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.core import access
from apps.core.context_processors import nav
from apps.core.models import TeamMember
from apps.work.models import Task
from tests.core.menu_urls import SCREENS

COMERCIAL = ["orcamentos", "leads", "prospects", "empreendimentos", "metas"]
POS_VENDA = ["pv_painel", "clientes", "projetos", "obras", "fluxo"]


@pytest.fixture
def declared(monkeypatch):
    for name in SCREENS:
        monkeypatch.setitem(access.routes(), name, "director" if name == "fluxo" else "member")


def menu(rf, area, **flags):
    request = rf.get("/", {"area": area})
    request.member = TeamMember(last_area=area, **flags)
    return nav(request)


def leaves(context):
    """The links of the menu, those inside a group included."""
    return [leaf for item in context["nav_items"] for leaf in item.get("children") or [item]]


def urls(context):
    return [item["url"] for item in leaves(context)]


@pytest.mark.urls("tests.core.menu_urls")
def test_menu_links_to_the_screens_that_exist(rf, declared):
    comercial = menu(rf, "comercial", is_diretoria=True)
    assert urls(comercial) == [f"{reverse('home')}?area=comercial", *map(reverse, COMERCIAL)]
    assert urls(menu(rf, "posvenda", is_diretoria=True)) == list(map(reverse, POS_VENDA))


@pytest.mark.urls("apps.core.urls")
def test_screens_without_a_route_stay_disabled(rf):
    for area, disabled in (("comercial", 5), ("posvenda", 4)):
        assert urls(menu(rf, area, is_diretoria=True)) == [f"{reverse('home')}?area={area}", *[None] * disabled]


@pytest.mark.urls("tests.core.menu_urls")
def test_items_the_person_may_not_open_are_hidden(rf, declared, monkeypatch):
    monkeypatch.setitem(access.routes(), "leads", "collect")
    comercial = menu(rf, "comercial")
    assert "Leads" not in [item["label"] for item in leaves(comercial)]
    assert [item["label"] for item in comercial["shortcuts"]] == ["Painel", "Orçamentos"]
    assert reverse("fluxo") not in urls(menu(rf, "posvenda", is_cobranca=True, is_admin=True))


@pytest.mark.urls("tests.core.menu_urls")
def test_last_area_is_remembered(login_as, make_member, declared):
    member = make_member("maria")
    client = login_as(member)
    history = member.history.count()

    def area_of(url):
        return client.get(url).context["area"]

    assert area_of("/") == "comercial"
    assert area_of("/?area=posvenda") == "posvenda"
    assert area_of("/") == "posvenda"          # the start page belongs to neither side
    assert area_of(reverse("leads")) == "comercial"
    assert area_of(reverse("password")) == "comercial"
    response = client.get(reverse("clientes"))
    assert response.context["area"] == "posvenda"
    assert [item["label"] for item in response.context["nav_items"] if item["active"]] == ["Clientes"]
    client.get(reverse("leads"))
    assert client.get(reverse("fluxo")).status_code == 403
    member.refresh_from_db()
    # A refused page changes nothing, and switching sides leaves no history.
    assert (member.last_area, member.version, member.history.count()) == ("comercial", 1, history)


def late_task(member):
    Task.objects.create(what="Ligar", responsible=member, requested_by=member,
                        deadline=timezone.localdate() - timedelta(days=1))


def test_the_task_badge_is_asked_again_after_a_saved_action(login_as, make_member):
    member = make_member("maria")
    client = login_as(member)
    page = client.get("/").content.decode()
    assert f'hx-get="{reverse("task_alerts")}" hx-trigger="ui:saved from:document"' in page
    assert client.get(reverse("task_alerts")).content.decode().strip() == ""
    late_task(member)
    assert "1 tarefa pede" in client.get(reverse("task_alerts")).content.decode()


def test_pos_venda_has_no_task_badge(login_as, make_member):
    member = make_member("maria")
    late_task(member)
    client = login_as(member)
    assert "tarefa pede" in client.get("/?area=comercial").content.decode()
    assert "tarefa pede" not in client.get("/?area=posvenda").content.decode()
