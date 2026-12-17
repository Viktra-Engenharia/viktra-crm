"""Who may open each route: the server denies whatever was not declared (system design §4.8)."""
import pytest
from django.urls import URLResolver, get_resolver, reverse

from apps.core import access
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale, can_collect, can_manage_team, can_see_costs
from tests.conftest import PROFILES

CHECKS = (can_collect, can_see_costs, can_manage_team, can_cancel_sale)
# Who gets in at each level.
ALLOWED = {
    "public": {"anonymous", "equipe", "cobranca", "admin", "diretoria"},
    "member": {"equipe", "cobranca", "admin", "diretoria"},
    "team": {"admin", "diretoria"},
    "collect": {"cobranca", "diretoria"},
    "director": {"diretoria"},
}


def routes_in(patterns, namespace=""):
    for pattern in patterns:
        if isinstance(pattern, URLResolver):
            inner = f"{namespace}{pattern.namespace}:" if pattern.namespace else namespace
            yield from routes_in(pattern.url_patterns, inner)
        else:
            yield (f"{namespace}{pattern.name}" if pattern.name else None), str(pattern.pattern)


def test_every_named_route_is_declared():
    found = list(routes_in(get_resolver("config.urls").url_patterns))
    assert {name for name, _ in found} >= {"home", "health", "login", "logout", "password"}
    assert [address for name, address in found if access.routes().get(name) not in access.RULES] == []


@pytest.mark.urls("tests.core.access_urls")
def test_undeclared_route_is_denied(login_as, make_member):
    client = login_as(make_member("ana", profile="diretoria"))
    for url in ("/t/undeclared", "/t/unnamed"):
        response = client.get(url)
        assert response.status_code == 403, url
        html = response.content.decode()
        assert "Acesso não permitido" in html
        assert "aberta" not in html
        assert client.post(url).status_code == 403, url
    assert client.get("/nao-existe").status_code == 404


@pytest.mark.urls("tests.core.access_urls")
@pytest.mark.parametrize("level", ALLOWED)
def test_route_matrix_anonymous_and_four_profiles(client, make_member, monkeypatch, level):
    url = f"/t/{level}"
    monkeypatch.setitem(access.routes(), f"t_{level}", level)
    for who in ["anonymous", *PROFILES]:
        client.logout()
        if who != "anonymous":
            client.force_login(make_member(who, profile=who).user)
        response = client.get(url)
        if who in ALLOWED[level]:
            assert (response.status_code, response.content) == (200, b"aberta"), who
        elif who == "anonymous":
            assert (response.status_code, response.url) == (302, f"{reverse('login')}?next={url}")
        else:
            assert response.status_code == 403, who


@pytest.mark.parametrize("flags, expected", [
    ({}, (False, False, False, False)),
    ({"is_cobranca": True}, (True, False, False, False)),
    ({"is_admin": True}, (False, False, True, True)),
    ({"is_diretoria": True}, (True, True, True, True)),
    ({"is_cobranca": True, "is_admin": True}, (True, False, True, True)),
])
def test_permissions_add_up(flags, expected):
    member = TeamMember(**flags)
    assert tuple(check(member) for check in CHECKS) == expected


def test_nobody_and_the_inactive_have_no_permission():
    inactive = TeamMember(is_admin=True, is_cobranca=True, is_diretoria=True, active=False)
    for check in CHECKS:
        assert check(None) is False
        assert check(inactive) is False
