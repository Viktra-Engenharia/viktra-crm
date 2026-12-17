"""Sign in, sign out, temporary password and lockout (system design §5)."""
from datetime import timedelta

import pytest
from django.contrib.auth import SESSION_KEY
from django.contrib.auth.models import User
from django.urls import reverse
from django.utils import timezone

from tests.conftest import PASSWORD

NEW_PASSWORD = "outra-senha-bem-longa-456"
TWELVE_HOURS = 12 * 60 * 60
THIRTY_DAYS = 30 * 24 * 60 * 60


def sign_in(client, username, password=PASSWORD, next_url=None, keep=False, **extra):
    data = {"username": username, "password": password}
    if keep:
        data["keep"] = "on"
    if next_url is not None:
        data["next"] = next_url
    return client.post(reverse("login"), data, **extra)


def signed_in(client):
    return SESSION_KEY in client.session


def change_password(client, new=NEW_PASSWORD, repeat=None, old=None):
    data = {"new_password1": new, "new_password2": new if repeat is None else repeat}
    if old is not None:
        data["old_password"] = old
    return client.post(reverse("password"), data)


@pytest.mark.django_db
def test_anonymous_redirected(client):
    response = client.get("/?area=posvenda")
    assert response.status_code == 302
    assert response.url == f"{reverse('login')}?next=/%3Farea%3Dposvenda"
    assert client.get(reverse("password")).url.startswith(reverse("login"))
    assert client.get("/nao-existe").status_code == 302


def test_login_page_is_open_and_has_no_menu(client, db):
    response = client.get(reverse("login"))
    assert response.status_code == 200
    html = response.content.decode()
    assert "Manter conectado" in html
    assert 'id="menu"' not in html


@pytest.mark.django_db
def test_health_open(client):
    assert client.get("/health").status_code == 200


@pytest.mark.django_db
def test_htmx_anonymous_gets_hx_redirect_without_form(client):
    response = client.get("/", headers={"HX-Request": "true",
                                        "HX-Current-URL": "http://testserver/?area=posvenda"})
    assert response["HX-Redirect"] == f"{reverse('login')}?next=/%3Farea%3Dposvenda"
    assert response.content == b""
    assert "Location" not in response


def test_sign_in_reaches_the_start_page(client, make_member):
    make_member("maria")
    response = sign_in(client, "maria")
    assert (response.status_code, response.url) == (302, reverse("home"))
    assert client.get("/").status_code == 200
    assert client.get(reverse("login")).url == reverse("home")
    assert client.get(reverse("login") + "?next=" + reverse("login")).url == reverse("home")


def test_typed_username_is_lowercased(client, make_member):
    make_member("maria")
    assert sign_in(client, "  MaRiA ").status_code == 302
    assert signed_in(client)


def test_wrong_password_stays_on_the_form(client, make_member):
    make_member("maria")
    response = sign_in(client, "maria", "errada")
    assert response.status_code == 200
    assert "Usuário ou senha incorretos." in response.content.decode()
    assert not signed_in(client)


def test_sidebar_shows_who_is_signed_in(login_as, make_member):
    html = login_as(make_member("maria", profile="diretoria", name="Maria Silva")).get("/").content.decode()
    assert "Maria Silva" in html
    assert "Diretoria" in html
    assert f'href="{reverse("password")}"' in html
    assert f'action="{reverse("logout")}"' in html


def test_sign_out_only_by_post(login_as, make_member):
    client = login_as(make_member("maria"))
    assert client.get(reverse("logout")).status_code == 405
    assert signed_in(client)
    response = client.post(reverse("logout"))
    assert response.url == reverse("login")
    assert not signed_in(client)


@pytest.mark.django_db
def test_sign_out_after_the_session_ended_does_not_come_back_to_it(client):
    assert client.post(reverse("logout")).url == reverse("login")


def test_must_change_password(login_as, make_member):
    client = login_as(make_member("maria", must_change_password=True))
    for url in ("/", reverse("login"), "/nao-existe"):
        assert client.get(url).url == reverse("password"), url
    htmx = client.get("/", headers={"HX-Request": "true"})
    assert htmx["HX-Redirect"] == reverse("password")
    assert htmx.content == b""
    page = client.get(reverse("password"))
    assert page.status_code == 200
    html = page.content.decode()
    assert "Crie sua senha" in html
    assert 'name="old_password"' not in html
    assert f'action="{reverse("logout")}"' in html
    assert client.post(reverse("logout")).url == reverse("login")


def test_password_change_releases_access(client, make_member):
    member = make_member("maria", must_change_password=True)
    sign_in(client, "maria", keep=True)
    response = change_password(client)
    assert (response.status_code, response.url) == (302, reverse("home"))
    member.refresh_from_db()
    assert member.must_change_password is False
    assert member.history.first().history_user == member
    assert member.user.check_password(NEW_PASSWORD)
    assert signed_in(client)
    assert client.session.get_expiry_age() == THIRTY_DAYS
    assert client.get("/").status_code == 200


@pytest.mark.parametrize("new, repeat", [
    ("curta-123", None),          # fewer than 10 characters
    (NEW_PASSWORD, "diferente-mesmo-789"),
    (PASSWORD, None),             # the temporary one again
])
def test_new_password_rules(login_as, make_member, new, repeat):
    member = make_member("maria", must_change_password=True)
    response = change_password(login_as(member), new, repeat)
    assert response.status_code == 200
    assert 'role="alert"' in response.content.decode()
    member.refresh_from_db()
    assert member.must_change_password is True
    assert member.user.check_password(PASSWORD)


def test_voluntary_change_asks_for_the_current_password(login_as, make_member):
    member = make_member("maria")
    client = login_as(member)
    assert 'name="old_password"' in client.get(reverse("password")).content.decode()
    assert change_password(client, old="errada").status_code == 200
    member.user.refresh_from_db()
    assert member.user.check_password(PASSWORD)
    assert change_password(client, old=PASSWORD).url == reverse("home")
    member.user.refresh_from_db()
    assert member.user.check_password(NEW_PASSWORD)


def test_sixth_attempt_locked(client, make_member):
    make_member("maria")
    make_member("joao")
    for attempt in range(5):
        # A different address, browser and spelling each time: only the username counts.
        sign_in(client, "Maria" if attempt % 2 else "maria", "errada",
                REMOTE_ADDR=f"10.0.0.{attempt}", HTTP_USER_AGENT=f"navegador-{attempt}")
    response = sign_in(client, "maria", REMOTE_ADDR="10.0.0.99", HTTP_USER_AGENT="outro")
    assert response.status_code == 429
    assert "Muitas tentativas" in response.content.decode()
    assert not signed_in(client)
    assert sign_in(client, "joao").status_code == 302


def test_lock_ends_after_15_minutes(client, make_member):
    from axes.models import AccessAttempt

    make_member("maria")
    for _ in range(5):
        sign_in(client, "maria", "errada")
    AccessAttempt.objects.update(attempt_time=timezone.now() - timedelta(minutes=14))
    assert sign_in(client, "maria").status_code == 429
    # Trying while locked does not push the end further away.
    AccessAttempt.objects.update(attempt_time=timezone.now() - timedelta(minutes=16))
    assert sign_in(client, "maria").status_code == 302


def test_success_clears_the_wrong_attempts(client, make_member):
    make_member("maria")
    for _ in range(2):
        for _ in range(4):
            sign_in(client, "maria", "errada")
        assert sign_in(client, "maria").status_code == 302
        client.post(reverse("logout"))


@pytest.mark.parametrize("keep, seconds", [(False, TWELVE_HOURS), (True, THIRTY_DAYS)])
def test_session_length(client, make_member, keep, seconds):
    make_member("maria")
    sign_in(client, "maria", keep=keep)
    assert client.session.get_expiry_age() == seconds


def test_inactive_member_cannot_enter(client, make_member):
    member = make_member("maria")
    member.active = False
    member.save()
    response = sign_in(client, "maria")
    assert response.status_code == 200
    assert "Usuário ou senha incorretos." in response.content.decode()
    assert not signed_in(client)


@pytest.mark.django_db
def test_user_without_team_member_cannot_enter(client):
    user = User.objects.create_user("solto", password=PASSWORD)
    assert sign_in(client, "solto").status_code == 200
    assert not signed_in(client)
    client.force_login(user)
    assert client.get("/").url.startswith(reverse("login"))
    assert not signed_in(client)


def test_deactivation_ends_an_open_session(login_as, make_member):
    member = make_member("maria")
    client = login_as(member)
    assert client.get("/").status_code == 200
    member.active = False
    member.save()
    assert client.get("/").url.startswith(reverse("login"))
    assert not signed_in(client)


@pytest.mark.parametrize("next_url, target", [
    ("/?area=posvenda", "/?area=posvenda"),
    ("https://malicioso.example/", "/"),
    ("//malicioso.example/", "/"),
    ("javascript:alert(1)", "/"),
])
def test_next_url_is_local_only(client, make_member, next_url, target):
    make_member("maria")
    assert sign_in(client, "maria", next_url=next_url).url == target


def test_new_password_cannot_resemble_the_username(login_as, make_member):
    member = make_member("mariasilva", must_change_password=True)
    response = change_password(login_as(member), "mariasilva12")
    assert response.status_code == 200
    assert 'role="alert"' in response.content.decode()


def test_five_wrong_current_passwords_sign_out(login_as, make_member):
    client = login_as(make_member("maria"))
    for _ in range(4):
        assert change_password(client, old="errada").status_code == 200
    assert signed_in(client)
    assert change_password(client, old="errada").url == reverse("login")
    assert not signed_in(client)
