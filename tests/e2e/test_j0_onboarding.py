"""J0: a person joins the team, uses the CRM from a phone, and leaves."""
import re

from playwright.sync_api import expect

from tests.e2e import seeds
from tests.e2e.pages import FirstPasswordPage, LoginPage, Shell, TeamPage


def test_j0_1_person_joins_signs_in_on_a_phone_and_is_deactivated(as_member, phone, make_member):
    director = seeds.director(make_member)
    name, username = seeds.NEWCOMER["name"], seeds.NEWCOMER["username"]

    # The director creates the person on Equipe e acessos.
    team = TeamPage(as_member(director))
    team.open()
    expect(team.heading).to_be_visible()
    temporary = team.create(name, username)
    expect(team.row(name)).to_contain_text("Aguardando primeiro acesso")

    # The person signs in on a phone and must replace the temporary password.
    login = LoginPage(phone)
    login.open()
    login.sign_in(username, temporary)
    first = FirstPasswordPage(phone)
    expect(first.heading).to_be_visible()
    first.choose(seeds.CHOSEN_PASSWORD)

    # Home, then the menu.
    shell = Shell(phone)
    expect(shell.title).to_have_text("Painel")
    expect(shell.title).to_be_in_viewport()
    expect(shell.menu).to_be_hidden()
    shell.open_menu()
    expect(shell.menu_button).to_have_attribute("aria-expanded", "true")
    expect(shell.menu).to_be_visible()
    expect(shell.menu).to_contain_text(name)
    expect(shell.link("Trocar senha")).to_be_visible()
    expect(shell.link("Equipe e acessos")).to_have_count(0)

    # The director deactivates them while the phone is still open.
    team.open()
    expect(team.row(name)).to_contain_text("Ativa")
    team.deactivate(name)
    expect(team.notice(f"{name} foi desativada")).to_be_visible()
    expect(team.row(name)).to_contain_text("Desativada")

    # The person's next click goes to the login.
    shell.link("Trocar senha").tap()
    expect(phone).to_have_url(re.compile(r"/entrar\?next="))
    expect(login.heading).to_be_visible()
