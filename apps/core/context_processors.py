"""The menu of the two areas and the phone shortcuts (system design §7)."""
from functools import cache

from django.urls import NoReverseMatch, reverse

from apps.core import access
from apps.core.backup_status import last_backup_info
from apps.core.models import TeamMember
from apps.core.permissions import can_delete, can_manage_team
from apps.work.services import task_alert_count

# Each item is (key, label, route name); it gets a link once a route with that name exists. An item with a list
# in place of the route is a group, collapsed unless the page is one of its items.
AREAS = {
    "comercial": {
        "label": "Comercial",
        "items": [("painel", "Painel", "home"), ("orcamentos", "Orçamentos", "orcamentos"),
                  ("leads", "Leads", "leads"),
                  ("cadastros", "Cadastros", [("prospects", "Prospects", "prospects"),
                                              ("empreendimentos", "Empreendimentos", "empreendimentos"),
                                              ("metas", "Metas", "metas")])],
        "shortcuts": ["painel", "orcamentos", "leads"],
    },
    "posvenda": {
        "label": "Pós-venda",
        "items": [("painel", "Painel", "pv_painel"), ("clientes", "Clientes", "clientes"),
                  ("projetos", "Projetos", "projetos"), ("obras", "Obras", "obras"),
                  ("fluxo", "Fluxo dos projetos", "fluxo")],
        "shortcuts": ["painel", "projetos", "clientes"],
    },
}


def _links(items):
    """The items that are links, those of a group included."""
    for item in items:
        yield from _links(item[2]) if isinstance(item[2], list) else [item]


# The start page is left out: it serves both sides, so it keeps the one the person was in.
ROUTE_AREAS = {route: area for area, value in AREAS.items()
               for _, _, route in _links(value["items"]) if route != "home"}
# The page of one record belongs to the menu item of its list.
DETAIL_PAGES = {"orcamento": "orcamentos", "prospect": "prospects"}
# Who will be able to open a screen that has no route yet; once it exists, its access.py decides.
PLANNED = {"fluxo": "director"}


def screen_url(route):
    try:
        return reverse(route)
    except NoReverseMatch:
        return None


def _current_route(request):
    match = request.resolver_match
    current = match.view_name if match else None
    return DETAIL_PAGES.get(current, current)


def current_area(request):
    """The side the person is on: the one asked for, else that of the page, else the last one."""
    area = request.GET.get("area")
    if area not in AREAS:
        member = getattr(request, "member", None)
        area = ROUTE_AREAS.get(_current_route(request)) or getattr(member, "last_area", None)
    return area if area in AREAS else "comercial"


def nav(request):
    member = getattr(request, "member", None)
    match = request.resolver_match
    current, area = _current_route(request), current_area(request)
    # A refused page does not move the person. update() keeps this out of their history.
    if member and member.last_area != area and access.allows(member, access.level_of(match)):
        TeamMember.objects.filter(pk=member.pk).update(last_area=area)
        member.last_area = area

    def link(key, label, route):
        url = screen_url(route)
        level = access.routes().get(route) if url else PLANNED.get(route, "member")
        if level != "member" and not access.allows(member, level):
            return None
        # The start page is the Comercial panel, and stands in for the Pós-venda one until it exists.
        if key == "painel" and (route == "home" or url is None):
            route, url = "home", f"{reverse('home')}?area={area}"
        # Only the Comercial panel lists the tasks the badge counts.
        return {"key": key, "label": label, "url": url, "home": key == "painel", "active": current == route,
                "alerts": key == "painel" and area == "comercial"}

    items = []
    for key, label, route in AREAS[area]["items"]:
        if isinstance(route, list):
            children = [child for child in (link(*item) for item in route) if child]
            if children:
                items.append({"key": key, "label": label, "children": children,
                              "active": any(child["active"] for child in children)})
        elif item := link(key, label, route):
            items.append(item)
    by_key = {item["key"]: item for item in items}
    return {
        "manage_team": can_manage_team(member),
        "can_delete": can_delete(member),
        "area": area,
        "area_label": AREAS[area]["label"],
        "areas": [{"key": key, "label": value["label"]} for key, value in AREAS.items()],
        "nav_items": items,
        # Called by the template, so pages without the menu skip the query; once for the menu and the shortcut.
        "task_alerts": cache(lambda: task_alert_count(member) if member else 0),
        "shortcuts": [by_key[key] for key in AREAS[area]["shortcuts"] if key in by_key],
    }


def backup(request):
    """The function, not its result: the banner calls it, so pages that never render it skip the query."""
    return {"backup": last_backup_info}
