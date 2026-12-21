"""Test-only stand-ins for the screens of the menu, so its links can be checked before they exist."""
from django.shortcuts import render
from django.urls import include, path

# The Pós-venda screens, still to be built. The Comercial ones are the real ones.
SCREENS = ["pv_painel", "clientes", "projetos", "obras", "fluxo"]


def screen(request):
    return render(request, "home.html")


urlpatterns = [
    path("", include("config.urls")),
    *[path(f"t/{name}", screen, name=name) for name in SCREENS],
]
