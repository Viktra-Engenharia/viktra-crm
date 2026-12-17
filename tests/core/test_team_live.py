"""The team list refreshes itself: its fragment answers only who may open Equipe e acessos (§2.4 and §5)."""
import pytest
from django.urls import reverse

from apps.core.live import current_version


@pytest.fixture
def director(make_member):
    return make_member("dora", profile="diretoria", name="Dora Exemplo")


def test_current_version_answers_204(login_as, director):
    response = login_as(director).get(reverse("team_rows"), {"v": current_version()})
    assert (response.status_code, response.content) == (204, b"")


def test_stale_version_answers_the_rows_alone(login_as, make_member, director):
    make_member("teo", name="Téo Teste")
    response = login_as(director).get(reverse("team_rows"), {"v": current_version() - 1})
    assert response.status_code == 200
    assert response["X-Live-Version"] == str(current_version())
    html = response.content.decode()
    assert "Téo Teste" in html and "Dora Exemplo" in html
    assert "csrfmiddlewaretoken" in html, "the row actions post forms"
    assert "<html" not in html and "Equipe e acessos" not in html


def test_the_page_points_its_list_at_the_fragment(login_as, director):
    html = login_as(director).get(reverse("team")).content.decode()
    assert f'hx-get="{reverse("team_rows")}"' in html
    assert f'data-live="{current_version()}"' in html


@pytest.mark.parametrize("profile", ["equipe", "cobranca"])
def test_fragment_is_refused_to_other_profiles(login_as, make_member, director, profile):
    response = login_as(make_member("maria", profile=profile)).get(reverse("team_rows"))
    assert response.status_code == 403
    assert "Dora Exemplo" not in response.content.decode()


def test_fragment_is_refused_signed_out(client, director):
    response = client.get(reverse("team_rows"))
    assert response.status_code == 302 and response.url.startswith(reverse("login"))
    # From the page's own refresh, the whole window goes to the login and comes back to the page.
    response = client.get(reverse("team_rows"), headers={
        "HX-Request": "true", "HX-Current-URL": "http://testserver/equipe"})
    assert (response.status_code, response.content) == (204, b"")
    assert response["HX-Redirect"] == f"{reverse('login')}?next=/equipe"
