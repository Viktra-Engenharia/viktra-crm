"""J1: the Prospects screen and the Congelados and Perdidos tabs, on a phone (375 px) and on a computer."""
import re
from datetime import timedelta

from django.utils import timezone
from playwright.sync_api import expect

from apps.people import services
from apps.people.models import Client
from apps.sales import services as sales
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import LossClass
from apps.work.models import Contact, Task
from tests.e2e.conftest import PHONE
from tests.e2e.pages import LeadsPage, ProspectPage, ProspectsPage
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets


def quote(actor, prospect, title):
    return sales.create_quote(actor, client=prospect, title=title, sector=Sector.SOLAR,
                              service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=actor, value=2_850_000)


def test_j1_8_a_prospect_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospects = ProspectsPage(as_member(ana, **PHONE))
    page = prospects.page
    prospects.open()
    expect(page.get_by_text("Nenhum prospect aqui ainda.")).to_be_visible()
    marked(page)

    prospects.new_button.tap()
    expect(prospects.dialog).to_be_visible()
    expect(prospects.button("Cadastrar prospect")).to_be_in_viewport()
    assert small_targets(prospects.dialog) == []
    assert overflow(page) == 0
    prospects.field("Nome").fill("Carlos Teste")
    prospects.field("Telefone").fill("(16) 90000-0001")
    prospects.button("Cadastrar prospect").tap()
    expect(prospects.notice("Carlos Teste cadastrado como PSP-001.")).to_be_visible()
    expect(page.get_by_text("1 de 1")).to_be_visible()

    # The same phone again: warned first, saved only if insisted.
    prospects.new_button.tap()
    prospects.field("Nome").fill("Marina Exemplo")
    prospects.field("Telefone").fill("(16) 90000-0001")
    prospects.button("Cadastrar prospect").tap()
    expect(prospects.dialog.get_by_role("alert")).to_contain_text("Possível duplicado")
    assert Client.objects.count() == 1
    prospects.button("Salvar mesmo assim").tap()
    expect(prospects.dialog).to_be_hidden()
    expect(page.get_by_text("2 de 2")).to_be_visible()

    # Someone else saves while the dialog is open.
    prospects.action("Carlos Teste", "Editar")
    prospects.field("Cidade").fill("Cidade Antiga")
    services.update_prospect(ana, Client.objects.get(name="Carlos Teste"), 1, city="Ibaté")
    prospects.button("Salvar alterações").tap()
    expect(prospects.dialog.get_by_role("alert")).to_contain_text("Outra pessoa alterou este registro.")
    expect(prospects.field("Cidade")).to_have_value("Ibaté")
    prospects.button("Salvar alterações").tap()
    expect(prospects.dialog).to_be_hidden()
    expect(prospects.row("Carlos Teste")).to_contain_text("Ibaté")

    prospects.action("Carlos Teste", "Registrar contato")
    prospects.field("O que foi conversado").fill("Vai mandar a conta de luz")
    prospects.button("Registrar contato").tap()
    expect(prospects.notice("Contato registrado.")).to_be_visible()
    expect(prospects.row("Carlos Teste")).to_contain_text("hoje")
    prospects.action("Carlos Teste", "+ Tarefa")
    prospects.field("O que fazer").fill("Preparar a simulação")
    prospects.button("Criar tarefa").tap()
    expect(prospects.notice("Tarefa criada.")).to_be_visible()
    client = Client.objects.get(name="Carlos Teste")
    assert (Contact.objects.get().client, Task.objects.get().client) == (client, client)

    prospects.more("Carlos Teste", "Histórico")
    expect(prospects.dialog).to_contain_text("Ibaté")
    assert overflow(page) == 0
    prospects.button("Fechar").tap()

    assert small_targets(page.locator("main")) == []
    prospects.search.fill("ibate")
    expect(page.get_by_text("1 de 2")).to_be_visible()
    prospects.filters_button.tap()
    page.get_by_label("Orçamento aberto").select_option("with")
    expect(page.get_by_text("Nenhum prospect com esses filtros.")).to_be_visible()

    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"


def test_j1_9_the_frozen_and_lost_tabs_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    today = timezone.localdate()
    cold = services.create_prospect(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT,
                                    phone="(16) 90000-0001")
    gone = services.create_prospect(ana, name="Marina Exemplo", responsible=ana, origin=Origin.EVENT)
    record = quote(ana, cold, "Sistema solar para o sítio com um título bem comprido")
    sales.freeze_quote(ana, record, record.version, resume_on=today + timedelta(days=30))
    record = quote(ana, gone, "Carregador na garagem")
    sales.lose_quote(ana, record, record.version, loss_class=LossClass.PRICE)

    leads = LeadsPage(as_member(ana, **PHONE))
    page = leads.page
    leads.open()
    tabs = page.get_by_role("navigation", name="Abas de Leads")
    expect(tabs.get_by_role("link")).to_have_text(["Leads (0)", "Congelados (1)", "Perdidos (1)"])
    assert min(link.bounding_box()["height"] for link in tabs.get_by_role("link").all()) >= 43.5

    tabs.get_by_role("link", name="Congelados").tap()
    expect(leads.row("Carlos Teste")).to_contain_text("ORC-001")
    expect(leads.row("Carlos Teste")).to_contain_text("em 30 dias")
    assert small_targets(page.locator("main")) == []
    assert overflow(page) == 0
    marked(page)

    # The filters keep the tab, also in the address.
    leads.search.fill("xyz")
    expect(page.get_by_text("Nenhum prospect com esses filtros.")).to_be_visible()
    expect(page).to_have_url(f"{page.url.split('/leads')[0]}/leads?aba=congelados&q=xyz")
    leads.search.fill("")

    leads.row("Carlos Teste").get_by_role("button", name="Registrar contato").tap()
    leads.field("O que foi conversado").fill("Retomar depois da safra")
    leads.button("Registrar contato").tap()
    expect(leads.notice("Contato registrado.")).to_be_visible()

    # Someone else reopens the quote: the row and the count follow by themselves.
    frozen = cold.quotes.get()
    sales.reopen_quote(ana, frozen, frozen.version, responsible=ana)
    page.evaluate("document.querySelectorAll('[data-live]').forEach(r => htmx.trigger(r, 'live:refresh'))")
    expect(page.get_by_text("Nenhum prospect com orçamento congelado.")).to_be_visible()
    expect(tabs.get_by_role("link", name="Congelados")).to_have_text("Congelados (0)")
    assert not_reloaded(page), "the page was reloaded"

    tabs.get_by_role("link", name="Perdidos").tap()
    expect(leads.row("Marina Exemplo")).to_contain_text("Preço")
    assert overflow(page) == 0
    leads.filters_button.tap()
    page.get_by_label("Classificação da perda").select_option(LossClass.GAVE_UP)
    expect(page.get_by_text("Nenhum prospect com esses filtros.")).to_be_visible()
    assert overflow(page) == 0


def test_j1_10_both_screens_fit_a_computer(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospect = services.create_prospect(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT,
                                        phone="(16) 90000-0001", city="Ibaté")
    record = quote(ana, prospect, "Sistema solar para o sítio")
    screens = ProspectsPage(as_member(ana))
    page = screens.page
    screens.open()
    expect(screens.row("Carlos Teste")).to_contain_text("28.500,00")
    assert overflow(page) == 0
    sales.lose_quote(ana, record, record.version, loss_class=LossClass.PRICE)
    page.goto("/leads?aba=perdidos")
    expect(screens.row("Carlos Teste")).to_contain_text("sem data")
    assert overflow(page) == 0


def test_j1_11_the_page_of_a_prospect_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospect = services.create_prospect(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT,
                                        phone="(16) 90000-0001", city="Ibaté", email="carlos@exemplo.test")
    quote(ana, prospect, "Sistema solar para o sítio com um título bem comprido")
    prospects = ProspectsPage(as_member(ana, **PHONE))
    page = prospects.page
    prospects.open()
    prospects.open_record("Carlos Teste")
    record = ProspectPage(page)
    expect(page.get_by_role("heading", name="Carlos Teste", level=1)).to_be_visible()
    expect(record.main).to_contain_text("carlos@exemplo.test")
    expect(record.main).to_contain_text("Sistema solar para o sítio")
    assert overflow(page) == 0
    assert small_targets(record.main) == []

    record.tab("Contatos (0)").tap()
    expect(record.search).to_be_visible()
    marked(page)
    record.button("+ Contato").tap()
    record.dialog.get_by_label("O que foi conversado").fill("Vai mandar a conta de luz")
    record.button("Registrar contato", record.dialog).tap()
    expect(record.tab("Contatos (1)")).to_be_visible()
    expect(record.main).to_contain_text("Vai mandar a conta de luz")
    record.search.fill("nada disso")
    expect(record.main).to_contain_text("0 de 1")
    expect(page).to_have_url(re.compile(r"tab=contatos&q=nada"))
    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"

    for name in ["Empreendimentos (0)", "Evolução", "Linha do tempo"]:
        record.tab(name).tap()
        expect(record.tab(name)).to_have_attribute("aria-current", "page")
        assert overflow(page) == 0, name
