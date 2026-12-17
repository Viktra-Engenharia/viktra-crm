"""The menu of the two areas and the phone shortcuts (system design §7)."""
from django.urls import reverse

# key, label. "Fluxo dos projetos" is for the Diretoria only.
AREAS = {
    "comercial": {
        "label": "Comercial",
        "items": [("painel", "Painel"), ("hoje", "Hoje"), ("orcamentos", "Orçamentos"), ("leads", "Leads"),
                  ("prospects", "Prospects"), ("empreendimentos", "Empreendimentos"), ("metas", "Metas")],
        "shortcuts": ["hoje", "orcamentos", "leads"],
    },
    "posvenda": {
        "label": "Pós-venda",
        "items": [("painel", "Painel"), ("hoje", "Hoje"), ("clientes", "Clientes"), ("projetos", "Projetos"),
                  ("obras", "Obras"), ("fluxo", "Fluxo dos projetos")],
        "shortcuts": ["hoje", "projetos", "clientes"],
    },
}
DIRECTOR_ONLY = {"fluxo"}


def nav(request):
    area = request.GET.get("area")
    if area not in AREAS:
        area = "comercial"
    director = getattr(getattr(request, "member", None), "is_diretoria", False)
    current = request.resolver_match.url_name if request.resolver_match else None
    items = []
    for key, label in AREAS[area]["items"]:
        if key in DIRECTOR_ONLY and not director:
            continue
        # Screens that do not exist yet have no address; only the start page does.
        url = f"{reverse('home')}?area={area}" if key == "painel" else None
        items.append({"key": key, "label": label, "url": url,
                      "home": key == "painel", "active": key == "painel" and current == "home"})
    by_key = {item["key"]: item for item in items}
    return {
        "area": area,
        "area_label": AREAS[area]["label"],
        "areas": [{"key": key, "label": value["label"]} for key, value in AREAS.items()],
        "nav_items": items,
        "shortcuts": [by_key[key] for key in AREAS[area]["shortcuts"]],
    }
