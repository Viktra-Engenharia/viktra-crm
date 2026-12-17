"""Test-only routes, one per access level: most levels have no real screen yet."""
from django.http import HttpResponse
from django.urls import include, path


def ok(request):
    return HttpResponse("aberta")


urlpatterns = [
    path("", include("apps.core.urls")),
    *[path(f"t/{level}", ok, name=f"t_{level}")
      for level in ("public", "member", "team", "collect", "director")],
    path("t/undeclared", ok, name="t_undeclared"),
    path("t/unnamed", ok),
]
