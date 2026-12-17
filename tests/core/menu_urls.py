"""Test-only stand-ins for the screens of the menu, so its links can be checked before they exist."""
from django.shortcuts import render
from django.urls import include, path

SCREENS = ["hoje", "orcamentos", "leads", "prospects", "empreendimentos", "metas",
           "pv_painel", "pv_hoje", "clientes", "projetos", "obras", "fluxo"]


def screen(request):
    return render(request, "home.html")


urlpatterns = [
    path("", include("apps.core.urls")),
    *[path(f"t/{name}", screen, name=name) for name in SCREENS],
]
