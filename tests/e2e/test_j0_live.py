"""J0: the team list of one director keeps up with what another one does, without reloading.

The page's clock is Playwright's, so the 20 s between refreshes pass at once.
"""
import re

from django.conf import settings
from django.contrib.sessions.models import Session
from playwright.sync_api import expect

from tests.e2e import seeds
from tests.e2e.pages import LoginPage, TeamPage

NEXT_REFRESH = 21_000  # ms: just past the list's interval
NAME, USERNAME = seeds.NEWCOMER["name"], seeds.NEWCOMER["username"]


def two_directors(as_member, make_member):
    """A's team screen, and B's with a clock the test moves. The clock goes in before the page loads."""
    first = TeamPage(as_member(seeds.director(make_member)))
    second = TeamPage(as_member(seeds.director(make_member, seeds.SECOND_DIRECTOR)))
    second.page.clock.install()
    second.open()
    expect(second.heading).to_be_visible()
    first.open()
    return first, second


def refresh_requests(page):
    """Grows with each refresh the list asks for."""
    asked = []
    page.on("request", lambda request: "/equipe/linhas" in request.url and asked.append(request.url))
    return asked


def test_j0_2_a_new_person_shows_on_another_open_list(as_member, make_member):
    first, second = two_directors(as_member, make_member)
    second.page.evaluate("window.notReloaded = true")
    expect(second.row(NAME)).to_have_count(0)

    first.create(NAME, USERNAME)
    second.page.clock.fast_forward(NEXT_REFRESH)

    expect(second.row(NAME)).to_contain_text("Aguardando primeiro acesso")
    assert second.page.evaluate("window.notReloaded"), "the page was reloaded"
    # The actions of a row that arrived with the refresh work like the others.
    second.deactivate(NAME)
    expect(second.notice(f"{NAME} foi desativada")).to_be_visible()
    expect(second.row(NAME)).to_contain_text("Desativada")


def test_j0_3_the_list_holds_still_while_a_menu_is_open(as_member, make_member):
    first, second = two_directors(as_member, make_member)
    own = second.row(seeds.DIRECTOR["name"])
    own.get_by_text("Ações").click()
    edit = own.get_by_role("link", name="Editar")
    expect(edit).to_be_visible()
    asked = refresh_requests(second.page)

    first.create(NAME, USERNAME)
    second.page.clock.fast_forward(NEXT_REFRESH)
    second.page.wait_for_timeout(500)  # time for an answer to arrive, had the list asked

    assert asked == []
    expect(second.row(NAME)).to_have_count(0)
    expect(edit).to_be_visible()

    # Closed: the focus left on its button does not hold the list, only a menu, a form or typing does.
    own.get_by_text("Ações").click()
    expect(edit).to_be_hidden()
    second.page.clock.fast_forward(NEXT_REFRESH)

    expect(second.row(NAME)).to_be_visible()


def test_j0_5_the_list_holds_still_while_the_person_types_in_it(as_member, make_member):
    first, second = two_directors(as_member, make_member)
    second.page.evaluate("""() => {
        const field = document.createElement('input');
        field.setAttribute('aria-label', 'Campo de teste');
        document.querySelector('[data-live]').prepend(field);
    }""")
    second.page.get_by_label("Campo de teste").fill("ainda escrevendo")
    asked = refresh_requests(second.page)

    first.create(NAME, USERNAME)
    second.page.clock.fast_forward(NEXT_REFRESH)
    second.page.wait_for_timeout(500)

    assert asked == []
    expect(second.page.get_by_label("Campo de teste")).to_have_value("ainda escrevendo")


def test_j0_4_a_lost_session_takes_the_open_list_to_the_login(as_member, make_member):
    _, second = two_directors(as_member, make_member)
    cookie = next(c for c in second.page.context.cookies() if c["name"] == settings.SESSION_COOKIE_NAME)
    deleted, _per_model = Session.objects.filter(session_key=cookie["value"]).delete()
    assert deleted == 1

    second.page.clock.fast_forward(NEXT_REFRESH)

    expect(second.page).to_have_url(re.compile(r"/entrar\?next=/equipe$"))
    expect(LoginPage(second.page).heading).to_be_visible()
