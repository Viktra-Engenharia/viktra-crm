"""Equipe e acessos: accounts, temporary passwords and the director rules (system design §4.8 and §5)."""
import re
from io import StringIO
from threading import Barrier, Thread

import pytest
from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.core.exceptions import PermissionDenied
from django.core.management import CommandError, call_command
from django.db import OperationalError, connection
from django.urls import reverse

from apps.core import accounts
from apps.core.management.commands import create_first_admin
from apps.core.models import TeamMember
from tests.conftest import PASSWORD
from tests.core.test_login import sign_in

TEMPORARY = re.compile(r'class="pw-once">([^<]+)<')


def shown_password(response):
    found = TEMPORARY.search(response.content.decode())
    assert found, "no temporary password on the page"
    return found.group(1)


def edit(client, member, **flags):
    member.refresh_from_db()
    data = {"name": flags.pop("name", member.name), "version": member.version}
    data.update({key: "on" for key, value in flags.items() if value})
    return client.post(reverse("team_edit", args=[member.pk]), data, follow=True)


def set_active(client, member, active):
    return client.post(reverse("team_access", args=[member.pk]), {"active": "1" if active else "0"}, follow=True)


def reset(client, member):
    return client.post(reverse("team_reset", args=[member.pk]), follow=True)


def state(member):
    member.refresh_from_db()
    member.user.refresh_from_db()
    return (member.name, member.is_admin, member.is_cobranca, member.is_diretoria, member.active,
            member.must_change_password, member.user.password)


@pytest.mark.parametrize("profile", ["equipe", "cobranca"])
def test_equipe_cannot_open_or_post(login_as, make_member, profile):
    target = make_member("alvo")
    client = login_as(make_member("maria", profile=profile))
    before = state(target)
    addresses = [reverse("team"), reverse("team_new"),
                 *[reverse(name, args=[target.pk]) for name in ("team_edit", "team_reset", "team_access")]]
    data = {"name": "Intrusa", "username": "intrusa", "active": "0", "is_admin": "on"}
    for address in addresses:
        assert client.get(address).status_code == 403, address
        assert client.post(address, data).status_code == 403, address
    assert state(target) == before
    assert not User.objects.filter(username="intrusa").exists()
    assert "Equipe e acessos" not in client.get("/").content.decode()


@pytest.mark.parametrize("profile", ["admin", "diretoria"])
def test_admin_and_diretoria_open_the_screen(login_as, make_member, profile):
    make_member("joao", profile="cobranca", name="João Souza")
    client = login_as(make_member("maria", profile=profile))
    assert f'href="{reverse("team")}"' in client.get("/").content.decode()
    html = client.get(reverse("team")).content.decode()
    for text in ("Equipe e acessos", "João Souza", "joao", "Cobrança", "Ativa", "Último acesso"):
        assert text in html
    assert client.get(reverse("team_new")).status_code == 200


def test_temporary_password_shown_once_and_must_change(client, login_as, make_member):
    admin = make_member("ana", profile="admin")
    login_as(admin)
    response = client.post(reverse("team_new"), {"name": " Bia Lima ", "username": " Bia.Lima "})
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    temporary = shown_password(response)
    assert len(temporary) >= 10
    member = TeamMember.objects.get(user__username="bia.lima")
    assert (member.name, member.profile_label, member.must_change_password) == ("Bia Lima", "Equipe", True)
    assert member.created_by == admin
    assert member.user.password != temporary and member.user.check_password(temporary)
    # Gone afterwards: not on the screen, not in the session, not in the history.
    assert temporary not in client.get(reverse("team")).content.decode()
    assert all(temporary not in str(s.get_decoded()) for s in Session.objects.all())
    assert temporary not in str(list(member.history.values()))
    assert temporary not in str(client.cookies)
    client.logout()
    assert sign_in(client, "bia.lima", temporary).status_code == 302
    assert client.get("/").url == reverse("password")


@pytest.mark.parametrize("name, username", [
    ("", "nova"), ("Nova <b>", "nova"), ("x" * 61, "nova"), ("Empresa", "nova"), ("ANA", "nova"),
    ("Nova", "no"), ("Nova", "com espaço"), ("Nova", "ANA"),
])
def test_bad_new_account_is_refused(login_as, make_member, name, username):
    client = login_as(make_member("ana", profile="admin"))
    response = client.post(reverse("team_new"), {"name": name, "username": username})
    assert response.status_code == 200
    assert 'role="alert"' in response.content.decode()
    assert User.objects.count() == 1


def test_only_director_grants_diretoria_and_cobranca(login_as, make_member):
    admin = make_member("ana", profile="admin")
    person = make_member("joao")
    client = login_as(admin)
    for flag in ("is_diretoria", "is_cobranca"):
        assert "Só a Diretoria" in edit(client, person, **{flag: True}).content.decode()
        response = client.post(reverse("team_new"), {"name": "Nova", "username": "nova", flag: "on"})
        assert "Só a Diretoria" in response.content.decode()
    assert state(person)[2:4] == (False, False)
    assert not User.objects.filter(username="nova").exists()
    assert 'name="is_diretoria"' not in client.get(reverse("team_edit", args=[person.pk])).content.decode()
    # Editing without those boxes keeps what the person has.
    person.is_cobranca = True
    person.save()
    edit(client, person, name="João Novo", is_admin=True)
    assert state(person)[:4] == ("João Novo", True, True, False)

    client.force_login(make_member("dora", profile="diretoria").user)
    edit(client, person, is_diretoria=True, is_cobranca=True)
    assert state(person)[1:4] == (False, True, True)
    edit(client, person)
    assert state(person)[1:4] == (False, False, False)
    client.post(reverse("team_new"), {"name": "Nova", "username": "nova", "is_diretoria": "on"})
    assert TeamMember.objects.get(user__username="nova").is_diretoria


def test_admin_cannot_change_director_account_or_cobranca_password(login_as, make_member):
    admin = make_member("ana", profile="admin")
    director = make_member("dora", profile="diretoria")
    make_member("davi", profile="diretoria")
    collector = make_member("caio", profile="cobranca")
    client = login_as(admin)
    before = state(director), state(collector)
    edit(client, director, name="Outro Nome", is_diretoria=True)
    reset(client, director)
    set_active(client, director, False)
    reset(client, collector)
    assert (state(director), state(collector)) == before
    assert client.get(reverse("team_edit", args=[director.pk])).status_code == 302
    director.active = False
    director.save()
    set_active(client, director, True)
    assert state(director)[4] is False
    html = client.get(reverse("team")).content.decode()
    assert reverse("team_reset", args=[collector.pk]) not in html
    assert reverse("team_edit", args=[director.pk]) not in html
    assert reverse("team_edit", args=[collector.pk]) in html

    client.force_login(make_member("duda", profile="diretoria").user)
    set_active(client, director, True)
    assert state(director)[4] is True
    assert shown_password(reset(client, collector))


def test_deactivate_and_reactivate_keep_the_account(client, login_as, make_member):
    admin = make_member("ana", profile="admin")
    person = make_member("joao")
    login_as(admin)
    set_active(client, person, False)
    assert state(person)[4] is False and person.user.is_active is False
    assert "Desativada" in client.get(reverse("team")).content.decode()
    assert "Reative" in reset(client, person).content.decode()
    set_active(client, person, True)
    assert state(person)[4] is True and person.user.is_active is True
    assert [h.active for h in person.history.all()][:2] == [True, False]


def test_nobody_changes_their_own_access(login_as, make_member):
    director = make_member("dora", profile="diretoria")
    make_member("davi", profile="diretoria")
    client = login_as(director)
    set_active(client, director, False)
    assert state(director)[4] is True
    # The own boxes are disabled in the form, so they do not arrive: nothing changes.
    edit(client, director, name="Dora Lima", is_cobranca=True)
    assert state(director)[:5] == ("Dora Lima", False, True, True, True)
    assert "próprio" in edit(client, director, is_admin=True).content.decode()
    assert state(director)[1] is False


def test_last_active_director_cannot_be_removed(login_as, make_member):
    director = make_member("dora", profile="diretoria")
    make_member("velho", profile="diretoria", active=False)
    client = login_as(director)
    assert "ao menos um diretor" in set_active(client, director, False).content.decode()
    with pytest.raises(accounts.AccountError, match="ao menos um diretor"):
        accounts.update_account(director, director.pk, director.name, is_diretoria=False)
    assert state(director)[3:5] == (True, True)


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("change", [
    lambda actor, target: accounts.set_active(actor, target.pk, False),
    lambda actor, target: accounts.update_account(actor, target.pk, target.name, is_diretoria=False),
])
def test_two_directors_at_once_leave_one(make_member, change):
    first, second = make_member("dora", profile="diretoria"), make_member("davi", profile="diretoria")
    barrier, refused = Barrier(2, timeout=10), []

    def run(actor, target):
        try:
            barrier.wait()
            change(actor, target)
        except (accounts.AccountError, PermissionDenied) as error:
            refused.append(error)
        finally:
            connection.close()

    threads = [Thread(target=run, args=pair) for pair in ((first, second), (second, first))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=20)
    assert len(refused) == 1
    assert TeamMember.objects.filter(is_diretoria=True, active=True).count() == 1


def test_reset_clears_lockout(client, login_as, make_member):
    make_member("maria")
    admin = make_member("ana", profile="admin")
    for _ in range(5):
        sign_in(client, "maria", "errada")
    assert sign_in(client, "maria").status_code == 429
    login_as(admin)
    assert "Bloqueada por tentativas" in client.get(reverse("team")).content.decode()
    member = TeamMember.objects.get(user__username="maria")
    temporary = shown_password(reset(client, member))
    assert "Bloqueada por tentativas" not in client.get(reverse("team")).content.decode()
    assert state(member)[5] is True
    assert not member.user.check_password(PASSWORD)
    client.logout()
    assert sign_in(client, "maria", temporary).status_code == 302


def test_reset_of_the_own_password_keeps_the_page(login_as, make_member):
    client = login_as(make_member("dora", profile="diretoria"))
    response = client.post(reverse("team_reset", args=[TeamMember.objects.get().pk]))
    assert shown_password(response)
    assert client.get("/").url == reverse("password")


def test_stale_edit_is_refused(login_as, make_member):
    person = make_member("joao")
    client = login_as(make_member("ana", profile="admin"))
    response = client.post(reverse("team_edit", args=[person.pk]),
                           {"name": "Velho", "version": person.version - 1}, follow=True)
    assert "Outra pessoa alterou" in response.content.decode()
    assert state(person)[0] == "Joao"


def test_forged_version_is_refused_not_a_crash(login_as, make_member):
    person = make_member("joao")
    client = login_as(make_member("ana", profile="admin"))
    response = client.post(reverse("team_edit", args=[person.pk]), {"name": "Velho", "version": "²"}, follow=True)
    assert "Outra pessoa alterou" in response.content.decode()


def first_admin(**options):
    out = StringIO()
    call_command("create_first_admin", stdout=out, **options)
    return out.getvalue()


@pytest.mark.django_db
def test_create_first_admin_and_refuses_second(client):
    output = first_admin(name="Dora Lima", username="Dora")
    member = TeamMember.objects.get()
    assert (member.user.username, member.is_diretoria, member.active, member.must_change_password) \
        == ("dora", True, True, True)
    temporary = re.search(r"Senha provisória: (\S+)", output).group(1)
    assert len(temporary) >= 10 and member.user.check_password(temporary)
    assert output.count(temporary) == 1
    with pytest.raises(CommandError, match="diretor ativo"):
        first_admin(name="Outra", username="outra")
    assert User.objects.count() == 1
    assert sign_in(client, "dora", temporary).status_code == 302


@pytest.mark.django_db
def test_create_first_admin_validates(make_member):
    make_member("maria")
    with pytest.raises(CommandError, match="já existe"):
        first_admin(name="Outra", username="maria")
    assert User.objects.count() == 1


def test_reactivation_does_not_bring_an_old_session_back(client, login_as, make_member):
    admin = make_member("ana", profile="admin")
    person = make_member("joao")
    sign_in(client, "joao")
    old = client.cookies[settings.SESSION_COOKIE_NAME].value
    accounts.set_active(admin, person.pk, False)
    accounts.set_active(admin, person.pk, True)
    assert not Session.objects.filter(session_key=old).exists()
    assert client.get("/").url.startswith(reverse("login"))


@pytest.mark.django_db
def test_create_first_admin_explains_a_database_failure(monkeypatch):
    def unreachable(name, username):
        raise OperationalError("connection to postgres://dono:segredo@servidor failed")

    monkeypatch.setattr(create_first_admin, "create_first_director", unreachable)
    with pytest.raises(CommandError, match="banco de dados") as refused:
        first_admin(name="Dora Lima", username="dora")
    assert "segredo" not in str(refused.value)
    assert refused.value.__suppress_context__
