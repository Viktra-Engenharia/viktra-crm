"""J1: the Empreendimentos screen on a phone (375 px) and on a computer, never reloading after a save."""
from playwright.sync_api import expect

from apps.people import services as people
from apps.sales.catalogs import Origin
from apps.sites.models import Site
from tests.e2e.conftest import PHONE
from tests.e2e.pages.search import pick
from tests.e2e.pages.sites import SitesPage
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets


def prospect(member, name="Marina Exemplo"):
    return people.create_prospect(member, name=name, responsible=member, origin=Origin.EVENT)


def test_j1_7_a_new_place_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    owner = prospect(ana)
    sites = SitesPage(as_member(ana, **PHONE))
    page = sites.page
    sites.open()
    expect(page.get_by_text("Nenhum empreendimento aqui ainda.")).to_be_visible()
    marked(page)

    sites.new_button.tap()
    expect(sites.dialog).to_be_visible()
    expect(sites.button("Criar empreendimento")).to_be_in_viewport()
    assert small_targets(sites.dialog) == []
    pick(sites.field("Prospect ou cliente dono do local"), "Marina Exemplo (PSP-001)")
    sites.field("Endereço").fill("Rua Exemplo, 10 – Centro")
    sites.field("Cidade").fill("Ibaté")
    sites.button("Criar empreendimento").tap()
    expect(sites.dialog).to_be_hidden()
    expect(sites.notice("EMP-001 criado.")).to_be_visible()
    expect(sites.row("Rua Exemplo, 10")).to_contain_text("Marina Exemplo")
    expect(page.get_by_text("1 de 1")).to_be_visible()
    assert Site.objects.get().city == "Ibaté"
    assert not_reloaded(page), "the page was reloaded"

    # The options of the city filter are those of when the page was opened.
    sites.open()
    marked(page)
    city = page.get_by_label("Cidade", exact=True)
    expect(city).to_be_hidden()
    assert small_targets(page.locator("main")) == []
    sites.search.fill("nada")
    expect(page.get_by_text("Nenhum empreendimento com esses filtros.")).to_be_visible()
    sites.search.fill("")
    expect(page.get_by_text("1 de 1")).to_be_visible()
    sites.filters_button.tap()
    city.select_option("Ibaté")
    page.get_by_label("Situação").select_option("obra")
    expect(page.get_by_text("Nenhum empreendimento com esses filtros.")).to_be_visible()
    page.get_by_label("Situação").select_option("")
    expect(page.get_by_text("1 de 1")).to_be_visible()

    # Edit, look at the history, archive with a reason, find it among the archived and bring it back.
    sites.row("Rua Exemplo, 10").get_by_role("button", name="Editar").tap()
    assert small_targets(sites.dialog) == []
    sites.field("Endereço").fill("Rua Exemplo, 12")
    sites.button("Salvar alterações").tap()
    expect(sites.dialog).to_be_hidden()
    expect(sites.notice("Alterações salvas.")).to_be_visible()

    sites.row("Rua Exemplo, 12").get_by_text("Mais").tap()
    sites.row("Rua Exemplo, 12").get_by_role("button", name="Histórico").tap()
    expect(sites.dialog).to_contain_text("Rua Exemplo, 12")
    assert overflow(page) == 0
    sites.button("Fechar").tap()
    expect(sites.dialog).to_be_hidden()
    sites.more("Rua Exemplo, 12", "Arquivar")
    sites.field("Motivo").fill("Cadastro duplicado")
    sites.button("Arquivar").tap()
    expect(sites.notice("EMP-001 arquivado.")).to_be_visible()
    expect(sites.row("Rua Exemplo, 12")).to_have_count(0)
    page.get_by_label("Arquivados").select_option("only")
    sites.row("Rua Exemplo, 12").get_by_role("button", name="Desarquivar").tap()
    expect(sites.notice("EMP-001 desarquivado.")).to_be_visible()
    expect(sites.row("Rua Exemplo, 12")).to_have_count(0)
    page.get_by_label("Arquivados").select_option("")
    expect(sites.row("Rua Exemplo, 12")).to_be_visible()

    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"


def test_j1_8_the_list_updates_after_saving_on_a_computer(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    owner = prospect(ana)
    sites = SitesPage(as_member(ana))
    page = sites.page
    sites.open()
    expect(sites.filters_button).to_be_hidden()
    marked(page)
    sites.new_button.click()
    pick(sites.field("Prospect ou cliente dono do local"), "Marina Exemplo (PSP-001)")
    sites.field("Endereço").fill("Rua Teste, 2")
    sites.button("Criar empreendimento").click()
    expect(sites.row("Rua Teste, 2")).to_contain_text("EMP-001")
    expect(sites.row("Rua Teste, 2")).to_contain_text("São Carlos")
    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"
