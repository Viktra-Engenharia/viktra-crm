"""J1: the start page on a phone (375 px): the four blocks, a day's tasks, Todos / Meus and the new menu."""
from django.utils import timezone
from playwright.sync_api import expect

from apps.goals import services as goals
from apps.goals.models import Indicator, PeriodKind
from apps.people import services as people
from apps.sales import services as sales
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.work import services as work
from apps.work.models import Task, TaskStatus
from tests.e2e.conftest import PHONE
from tests.e2e.pages.search import pick
from tests.e2e.pages.shell import Shell
from tests.e2e.seeds import director
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets

BLOCKS = ["#painel-metas", "#painel-hoje", "#painel-graficos", "#painel-kanban"]


def test_j1_15_the_start_page_on_a_phone(as_member, make_member):
    dora = director(make_member)
    ana = make_member("ana", name="Ana Exemplo")
    bia = make_member("bia", name="Bia Exemplo")
    today = timezone.localdate()
    goals.create_goal(dora, indicator=Indicator.NEW_LEADS, period_kind=PeriodKind.MONTH,
                      period_start=today.replace(day=1), target=5, member=ana)
    lead = people.create_lead(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT, next_contact=today)
    prospect = people.create_prospect(ana, name="Marina Exemplo", responsible=ana, origin=Origin.REFERRAL)
    for title, owner in (("Boiler 400 L", ana), ("Solar 8 kWp", bia)):
        sales.create_quote(ana, client=prospect, title=title, sector=Sector.CLIMATE,
                           service_type=ServiceType.BOILER, responsible=owner, value=10_000_00)
    work.create_task(bia, what="Conferir a proposta", responsible=ana, deadline=today, lead=lead)
    asked = work.create_task(ana, what="Separar os documentos", responsible=bia, deadline=today)
    work.complete_task(bia, asked, asked.version)

    page = as_member(ana, **PHONE)
    shell = Shell(page)
    page.goto("/")
    expect(shell.title).to_have_text("Painel")
    tops = [page.locator(block).bounding_box()["y"] for block in BLOCKS]
    assert tops == sorted(tops), tops
    expect(page.locator("#painel-metas")).to_contain_text("1 de 5")
    expect(page.locator("#h-retomar")).to_contain_text("Carlos Teste")
    expect(page.locator("#w-etapas")).to_contain_text("Novo")
    assert overflow(page) == 0
    assert small_targets(page.locator("main")) == []
    marked(page)

    # The day's tasks: the new one, the answer to mine, then create, edit, pass and conclude.
    def task(what):
        return page.locator("#painel-hoje .tk").filter(has_text=what)

    def more(what, action):
        task(what).get_by_text("Mais").tap()
        task(what).get_by_role("button", name=action, exact=True).tap()

    def notice(text):
        return page.get_by_role("status").filter(has_text=text)

    dialog = page.get_by_role("dialog")

    expect(task("Conferir a proposta")).to_contain_text("nova")
    task("Separar os documentos").get_by_role("button", name="Ok, vi").tap()
    expect(task("Separar os documentos")).to_have_count(0)

    page.get_by_role("button", name="+ Tarefa").tap()
    dialog.get_by_label("O que fazer").fill("Ligar para a Marina")
    pick(dialog.get_by_label("Ligar a um registro (opcional)"), "Marina Exemplo · PSP-001")
    assert small_targets(dialog) == []
    dialog.get_by_role("button", name="Criar tarefa").tap()
    expect(notice("Tarefa criada.")).to_be_visible()
    expect(page.locator("#h-cliente")).to_contain_text("Ligar para a Marina")

    more("Ligar para a Marina", "Editar")
    dialog.get_by_label("O que fazer").fill("Ligar amanhã para a Marina")
    dialog.get_by_role("button", name="Salvar", exact=True).tap()
    expect(notice("Tarefa atualizada.")).to_be_visible()

    more("Ligar amanhã para a Marina", "Passar para outra pessoa")
    dialog.get_by_label("Passar para").select_option(label="Bia Exemplo")
    assert small_targets(dialog) == []
    assert overflow(page) == 0
    dialog.get_by_role("button", name="Passar", exact=True).tap()
    expect(notice("Tarefa passada para Bia Exemplo.")).to_be_visible()
    expect(task("Ligar amanhã para a Marina")).to_contain_text("para Bia Exemplo")

    task("Conferir a proposta").get_by_role("button", name="Concluir").tap()
    expect(task("Conferir a proposta")).to_have_count(0)
    assert Task.objects.get(what="Conferir a proposta").status == TaskStatus.DONE

    # Moving a card on the Kanban redraws the charts too.
    card = page.locator("#painel-kanban .kcard").filter(has_text="Boiler 400 L")
    card.get_by_role("button", name="Mover etapa").tap()
    dialog.get_by_label("Etapa").select_option("awaiting_send")
    dialog.get_by_role("button", name="Mover", exact=True).tap()
    expect(page.locator("#w-etapas .pilha-leg li").filter(has_text="Aguardando envio")).to_contain_text("10.000,00")
    assert not_reloaded(page), "the page was reloaded"

    page.get_by_role("button", name="+ Orçamento").tap()
    expect(dialog.get_by_label("Título")).to_be_visible()
    dialog.get_by_role("button", name="Cancelar").tap()

    # Todos / Meus: the charts and the Kanban only.
    expect(page.locator("#painel-kanban")).to_contain_text("Solar 8 kWp")
    page.get_by_role("link", name="Meus", exact=True).tap()
    expect(page.locator("#painel-kanban")).not_to_contain_text("Solar 8 kWp")
    expect(page.locator("#painel-kanban")).to_contain_text("Boiler 400 L")
    expect(page.locator("#painel-metas")).to_contain_text("1 de 5")
    assert overflow(page) == 0

    # The menu: Painel among the shortcuts, Cadastros closed until one of its pages is open.
    shortcuts = page.get_by_role("navigation", name="Atalhos")
    expect(shortcuts.get_by_role("link")).to_have_text(["Painel", "Orçamentos", "Leads"])
    shell.open_menu()
    expect(shell.link("Hoje")).to_have_count(0)
    expect(shell.link("Prospects")).to_be_hidden()
    shell.menu.get_by_text("Cadastros").tap()
    expect(shell.link("Empreendimentos")).to_be_visible()
    shell.link("Prospects").tap()
    expect(shell.title).to_have_text("Prospects")
    shell.open_menu()
    expect(shell.link("Metas")).to_be_visible()
    assert overflow(page) == 0
