"""J1: the Leads screen on a phone (375 px) and on a computer, never reloading after a save.

The lists refresh by themselves every 20 s; the expectations here wait 5 s, so what they see came from the save.
"""
import re

from playwright.sync_api import expect

from apps.people import services
from apps.people.models import Client, Lead
from apps.sales.catalogs import Origin
from tests.e2e.conftest import PHONE
from tests.e2e.pages import LeadsPage


def marked(page):
    page.evaluate("window.notReloaded = true")


def not_reloaded(page):
    return page.evaluate("window.notReloaded === true")


def small_targets(scope):
    """What can be tapped and is less than 44 px tall."""
    return scope.evaluate("""root => [...root.querySelectorAll("button, summary, input:not([type=hidden]), select, textarea")]
        .filter(e => e.checkVisibility() && !e.closest("aside") && e.getBoundingClientRect().height < 43.5)
        .map(e => e.outerHTML.slice(0, 80))""")


def overflow(page):
    return page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")


def test_j1_1_a_lead_from_start_to_prospect_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    leads = LeadsPage(as_member(ana, **PHONE))
    page = leads.page
    leads.open()
    expect(page.get_by_text("Nenhum lead aqui ainda.")).to_be_visible()
    marked(page)

    # New lead: the dialog fills the screen, with the confirm button in sight.
    leads.new_button.tap()
    expect(leads.dialog).to_be_visible()
    box = leads.dialog.bounding_box()
    assert (box["x"], box["width"]) == (0, 375)
    expect(leads.button("Cadastrar lead")).to_be_in_viewport()
    assert small_targets(leads.dialog) == []
    leads.field("Nome").fill("Carlos Teste")
    leads.field("Telefone").fill("(16) 90000-0001")
    leads.button("Cadastrar lead").tap()
    expect(leads.dialog).to_be_hidden()
    expect(leads.notice("Carlos Teste cadastrado como LEAD-001.")).to_be_visible()
    expect(leads.row("Carlos Teste")).to_contain_text("Hoje")
    expect(page.get_by_text("1 de 1")).to_be_visible()

    # The same phone again: warned first, saved only if insisted.
    leads.new_button.tap()
    leads.field("Nome").fill("Marina Exemplo")
    leads.field("Telefone").fill("(16) 90000-0001")
    leads.button("Cadastrar lead").tap()
    expect(leads.dialog.get_by_role("alert")).to_contain_text("Possível duplicado")
    expect(leads.dialog.get_by_role("alert")).to_contain_text("LEAD-001")
    assert Lead.objects.count() == 1
    leads.button("Salvar mesmo assim").tap()
    expect(leads.dialog).to_be_hidden()
    expect(page.get_by_text("2 de 2")).to_be_visible()

    # Someone else saves while the dialog is open: the current values come back, and saving again works.
    leads.edit("Carlos Teste")
    leads.field("Cidade").fill("Cidade Antiga")
    services.update_lead(ana, Lead.objects.get(name="Carlos Teste"), 1, city="Ibaté")
    leads.button("Salvar alterações").tap()
    expect(leads.dialog.get_by_role("alert")).to_contain_text("Outra pessoa alterou este registro.")
    expect(leads.field("Cidade")).to_have_value("Ibaté")
    leads.field("Observações").fill("Prefere WhatsApp")
    leads.button("Salvar alterações").tap()
    expect(leads.dialog).to_be_hidden()
    expect(leads.row("Carlos Teste")).to_contain_text("Prefere WhatsApp")

    # Only the search shows; the other filters open with their button.
    origin = page.get_by_label("Origem", exact=True)
    expect(origin).to_be_hidden()
    assert small_targets(page.locator("main")) == []
    leads.search.fill("ibate")
    expect(page.get_by_text("1 de 2")).to_be_visible()
    leads.filters_button.tap()
    origin.select_option(Origin.EVENT)
    expect(page.get_by_text("Nenhum lead com esses filtros.")).to_be_visible()
    expect(leads.filters_button).to_have_text("Fechar filtros")
    leads.filters_button.tap()
    expect(leads.filters_button).to_have_text("Filtros (1 em uso)")
    expect(page).to_have_url(re.compile(r"/leads\?q=ibate&origin=event$"))
    leads.filters_button.tap()
    origin.select_option("")
    leads.search.fill("")
    expect(page.get_by_text("2 de 2")).to_be_visible()
    leads.filters_button.tap()

    # History, archive with a reason, find it among the archived and bring it back.
    leads.more("Carlos Teste", "Histórico")
    expect(leads.dialog).to_contain_text("Prefere WhatsApp")
    assert overflow(page) == 0
    leads.button("Fechar").tap()
    expect(leads.dialog).to_be_hidden()
    leads.more("Carlos Teste", "Arquivar")
    leads.field("Motivo").fill("Desistiu")
    leads.button("Arquivar").tap()
    expect(leads.notice("Carlos Teste arquivado.")).to_be_visible()
    expect(leads.row("Carlos Teste")).to_have_count(0)
    leads.filters_button.tap()
    page.get_by_label("Arquivados").select_option("only")
    leads.row("Carlos Teste").get_by_role("button", name="Desarquivar").tap()
    expect(leads.notice("Carlos Teste desarquivado.")).to_be_visible()
    expect(leads.row("Carlos Teste")).to_have_count(0)
    page.get_by_label("Arquivados").select_option("")

    # Virar prospect: it leaves the list.
    leads.row("Carlos Teste").get_by_role("button", name="Virar prospect").tap()
    expect(leads.dialog).to_contain_text("sai da lista de Leads")
    leads.button("Virar prospect").tap()
    expect(leads.notice("LEAD-001 virou o prospect PSP-001")).to_be_visible()
    expect(leads.row("Carlos Teste")).to_have_count(0)
    assert Client.objects.get().lead.code == "LEAD-001"

    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"


def test_j1_2_the_list_updates_after_saving_on_a_computer(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    services.create_lead(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT)
    leads = LeadsPage(as_member(ana))
    page = leads.page
    leads.open("?origin=event")
    expect(page.get_by_label("Origem", exact=True)).to_have_value("event")
    expect(leads.filters_button).to_be_hidden()
    marked(page)

    # Escape and Cancelar leave nothing behind.
    leads.new_button.click()
    leads.field("Nome").fill("Desistência Teste")
    page.keyboard.press("Escape")
    expect(leads.dialog).to_be_hidden()
    leads.new_button.click()
    expect(leads.field("Nome")).to_have_value("")
    leads.button("Cancelar").click()
    expect(leads.dialog).to_be_hidden()

    leads.edit("Carlos Teste")
    leads.field("Nome").fill("Carlos Alterado")
    leads.button("Salvar alterações").click()
    expect(leads.dialog).to_be_hidden()
    expect(leads.row("Carlos Alterado")).to_be_visible()
    expect(leads.notice("Alterações salvas.")).to_be_visible()

    # The menu that opened the dialog must not hold the list still.
    leads.more("Carlos Alterado", "Arquivar")
    leads.field("Motivo").fill("Cadastro de teste")
    leads.button("Arquivar").click()
    expect(leads.row("Carlos Alterado")).to_have_count(0)
    assert not_reloaded(page), "the page was reloaded"
