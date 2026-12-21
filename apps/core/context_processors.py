"""The menu of the two areas and the phone shortcuts (system design §7)."""
from django.urls import NoReverseMatch, reverse

from apps.core import access
from apps.core.backup_status import last_backup_info
from apps.core.models import TeamMember
from apps.core.permissions import can_manage_team

# Each item is (key, label, route name); it gets a link once a route with that name exists.
AREAS = {
    "comercial": {
        "label": "Comercial",
        "items": [("painel", "Painel", "home"), ("hoje", "Hoje", "hoje"),
                  ("orcamentos", "Orçamentos", "orcamentos"), ("leads", "Leads", "leads"),
                  ("prospects", "Prospects", "prospects"),
                  ("empreendimentos", "Empreendimentos", "empreendimentos"), ("metas", "Metas", "metas")],
        "shortcuts": ["hoje", "orcamentos", "leads"],
    },
    "posvenda": {
        "label": "Pós-venda",
        "items": [("painel", "Painel", "pv_painel"), ("hoje", "Hoje", "pv_hoje"),
                  ("clientes", "Clientes", "clientes"), ("projetos", "Projetos", "projetos"),
                  ("obras", "Obras", "obras"), ("fluxo", "Fluxo dos projetos", "fluxo")],
        "shortcuts": ["hoje", "projetos", "clientes"],
    },
}
# The start page is left out: it serves both sides, so it keeps the one the person was in.
ROUTE_AREAS = {route: area for area, value in AREAS.items()
               for _, _, route in value["items"] if route != "home"}
# The page of one record belongs to the menu item of its list.
DETAIL_PAGES = {"orcamento": "orcamentos"}
# Who will be able to open a screen that has no route yet; once it exists, its access.py decides.
PLANNED = {"fluxo": "director"}


def screen_url(route):
    try:
        return reverse(route)
    except NoReverseMatch:
        return None


def nav(request):
    member = getattr(request, "member", None)
    match = request.resolver_match
    current = match.view_name if match else None
    current = DETAIL_PAGES.get(current, current)
    area = request.GET.get("area")
    if area not in AREAS:
        area = ROUTE_AREAS.get(current) or getattr(member, "last_area", None)
    if area not in AREAS:
        area = "comercial"
    # A refused page does not move the person. update() keeps this out of their history.
    if member and member.last_area != area and access.allows(member, access.level_of(match)):
        TeamMember.objects.filter(pk=member.pk).update(last_area=area)
        member.last_area = area

    items = []
    for key, label, route in AREAS[area]["items"]:
        url = screen_url(route)
        level = access.routes().get(route) if url else PLANNED.get(route, "member")
        if level != "member" and not access.allows(member, level):
            continue
        # The start page is the Comercial panel, and stands in for the Pós-venda one until it exists.
        if key == "painel" and (route == "home" or url is None):
            route, url = "home", f"{reverse('home')}?area={area}"
        items.append({"key": key, "label": label, "url": url,
                      "home": key == "painel", "active": current == route})
    by_key = {item["key"]: item for item in items}
    return {
        "manage_team": can_manage_team(member),
        "area": area,
        "area_label": AREAS[area]["label"],
        "areas": [{"key": key, "label": value["label"]} for key, value in AREAS.items()],
        "nav_items": items,
        "shortcuts": [by_key[key] for key in AREAS[area]["shortcuts"] if key in by_key],
    }


def backup(request):
    """The function, not its result: the banner calls it, so pages that never render it skip the query."""
    return {"backup": last_backup_info}
