"""J1: the Metas screen on a phone (375 px) and on a computer, never reloading after a save."""
import re

from django.utils import timezone
from playwright.sync_api import expect

from apps.goals import services as goals
from apps.goals.catalog import month_label, shift_month, short_month
from apps.goals.models import Goal, Indicator, PeriodKind
from apps.people import services as people
from apps.sales.catalogs import Origin
from tests.e2e.conftest import PHONE
from tests.e2e.pages.goals import GoalsPage
from tests.e2e.seeds import director
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets


def small_links(scope):
    """The links drawn as buttons, which small_targets does not look at."""
    return scope.evaluate("""root => [...root.querySelectorAll("a.btn")]
        .filter(e => e.checkVisibility() && !e.closest("aside"))
        .filter(e => e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)
        .map(e => e.outerHTML.slice(0, 80))""")


def this_month():
    return timezone.localdate().replace(day=1)


def test_j1_12_the_director_sets_and_follows_a_goal_on_a_phone(as_member, make_member):
    dora = director(make_member)
    people.create_lead(dora, name="Carlos Teste", responsible=dora, origin=Origin.EVENT)
    screen = GoalsPage(as_member(dora, **PHONE))
    page = screen.page
    screen.open()
    expect(screen.heading).to_be_visible()
    expect(page.get_by_text(f"Nenhuma meta para {month_label(this_month())}.")).to_be_visible()
    assert small_targets(page.locator("main")) == []
    assert small_links(page.locator("main")) == []
    marked(page)

    # A new goal: the help follows the indicator, and a refusal stays in the dialog.
    screen.new_button.tap()
    expect(screen.dialog).to_be_visible()
    expect(screen.button("Criar meta")).to_be_in_viewport()
    assert small_targets(screen.dialog) == []
    expect(screen.dialog.get_by_text("Soma do valor dos orçamentos ganhos")).to_be_visible()
    screen.field("Indicador").select_option(Indicator.NEW_LEADS)
    expect(screen.dialog.get_by_text("Leads cadastrados no período")).to_be_visible()
    expect(screen.dialog.get_by_text("Soma do valor dos orçamentos ganhos")).to_be_hidden()
    expect(screen.field("Período")).to_have_value(f"month:{this_month().isoformat()}")
    screen.field("Alvo (quantidade ou R$)").fill("1,5")
    screen.button("Criar meta").tap()
    expect(screen.dialog).to_contain_text("Escreva um número inteiro")
    assert overflow(page) == 0
    screen.field("Alvo (quantidade ou R$)").fill("1")
    screen.button("Criar meta").tap()
    expect(screen.dialog).to_be_hidden()
    expect(screen.notice("Meta criada.")).to_be_visible()
    goal = screen.goal("Novos leads")
    expect(goal).to_contain_text("Meta batida")
    expect(goal).to_contain_text("1 de 1")
    expect(page.get_by_role("heading", name="Empresa")).to_be_visible()

    # What was counted.
    screen.action("Novos leads", "O que contou (1)").tap()
    expect(screen.dialog).to_contain_text("LEAD-001 · Carlos Teste")
    assert small_targets(screen.dialog) == []
    screen.button("Fechar").tap()
    expect(screen.dialog).to_be_hidden()

    # Someone else saves while the dialog is open: the stored values come back.
    screen.action("Novos leads", "Editar").tap()
    screen.field("Alvo (quantidade ou R$)").fill("8")
    goals.update_goal(dora, Goal.objects.get(), 1, target=4)
    screen.button("Salvar alterações").tap()
    expect(screen.dialog.get_by_role("alert")).to_contain_text("Outra pessoa alterou este registro.")
    expect(screen.field("Alvo (quantidade ou R$)")).to_have_value("4")
    screen.field("Alvo (quantidade ou R$)").fill("5")
    screen.button("Salvar alterações").tap()
    expect(screen.dialog).to_be_hidden()
    expect(screen.goal("Novos leads")).to_contain_text("1 de 5")

    screen.action("Novos leads", "Histórico").tap()
    expect(screen.dialog).to_contain_text("Cadastro")
    assert overflow(page) == 0
    screen.button("Fechar").tap()

    # A money goal, typed the Brazilian way. The six months scroll inside their own box.
    screen.new_button.tap()
    screen.field("Indicador").select_option(Indicator.VALUE_WON)
    screen.field("Alvo (quantidade ou R$)").fill("10.000,50")
    screen.button("Criar meta").tap()
    expect(screen.dialog).to_be_hidden()
    expect(screen.goal("Valor fechado")).to_contain_text(re.compile(r"R\$\s0,00 de R\$\s10\.000,50"))
    expect(page.get_by_role("heading", name="Últimos 6 meses")).to_be_visible()
    screen.about.tap()
    expect(page.get_by_text("Fora de propósito:")).to_be_visible()
    assert overflow(page) == 0
    assert small_targets(page.locator("main")) == []

    # Archive with a reason, find it among the archived and bring it back.
    screen.action("Valor fechado", "Arquivar").tap()
    screen.field("Motivo").fill("Meta revista")
    screen.button("Arquivar").tap()
    expect(screen.notice("Meta arquivada.")).to_be_visible()
    expect(screen.goal("Valor fechado")).to_have_count(0)
    assert not_reloaded(page), "the page was reloaded"

    page.get_by_role("link", name="Ver arquivadas (1)").tap()
    expect(screen.goal("Valor fechado")).to_contain_text("Meta revista")
    assert overflow(page) == 0
    assert small_targets(page.locator("main")) == []
    assert small_links(page.locator("main")) == []
    marked(page)
    screen.action("Valor fechado", "Desarquivar").tap()
    expect(screen.notice("Meta desarquivada.")).to_be_visible()
    expect(screen.goal("Valor fechado")).to_contain_text("O que contou (0)")

    # Next month, empty: copy this one into it.
    page.get_by_role("link", name="Próximo mês").tap()
    following = shift_month(this_month(), 1)
    expect(page.get_by_text(f"Nenhuma meta para {month_label(following)}.")).to_be_visible()
    marked(page)
    page.get_by_role("button", name=f"Copiar de {short_month(this_month())}").first.tap()
    expect(screen.notice("2 meta(s) copiada(s)")).to_be_visible()
    expect(screen.goal("Novos leads")).to_contain_text("Ainda não começou")
    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"
    page.get_by_role("link", name="Mês atual").tap()
    expect(screen.goal("Novos leads")).to_contain_text("1 de 5")


def test_j1_13_the_team_only_follows_on_a_computer(as_member, make_member):
    dora = director(make_member)
    edu = make_member("edu", name="Edu Exemplo")
    for indicator, member in ((Indicator.NEW_LEADS, edu), (Indicator.VALUE_RECEIVED, None)):
        goals.create_goal(dora, indicator=indicator, period_kind=PeriodKind.MONTH, period_start=this_month(),
                          target=3, member=member)
    screen = GoalsPage(as_member(edu))
    page = screen.page
    screen.open()
    expect(page.get_by_role("heading", name="Edu Exemplo você")).to_be_visible()
    expect(screen.goal("Novos leads")).to_contain_text("0 de 3")
    expect(page.get_by_text("Valor recebido")).to_have_count(0)
    expect(screen.new_button).to_have_count(0)
    expect(screen.copy_button).to_have_count(0)
    expect(screen.action("Novos leads", "Editar")).to_have_count(0)
    assert overflow(page) == 0
    marked(page)

    # A record that counts shows up after saving elsewhere, on the next refresh of the list.
    people.create_lead(edu, name="Marina Exemplo", responsible=edu, origin=Origin.EVENT)
    page.evaluate("htmx.trigger(document.querySelector('[data-live]'), 'live:refresh')")
    expect(screen.goal("Novos leads")).to_contain_text("1 de 3")
    assert not_reloaded(page), "the page was reloaded"


def test_j1_14_a_long_word_in_the_reason_does_not_widen_the_phone(as_member, make_member):
    dora = director(make_member)
    goal = goals.create_goal(dora, indicator=Indicator.NEW_LEADS, period_kind=PeriodKind.MONTH,
                             period_start=this_month(), target=3)
    goals.archive_goal(dora, goal, goal.version, reason="x" * 120)
    screen = GoalsPage(as_member(dora, **PHONE))
    page = screen.page
    screen.open("?arquivadas=1")
    expect(screen.goal("Novos leads")).to_contain_text("x" * 120)
    assert overflow(page) == 0
    screen.action("Novos leads", "Histórico").tap()
    expect(screen.dialog).to_contain_text("x" * 120)
    assert screen.dialog.evaluate("box => box.scrollWidth - box.clientWidth") == 0
