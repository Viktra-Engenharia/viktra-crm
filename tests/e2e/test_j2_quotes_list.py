"""J2: the Orçamentos screen, from a lead to a quote in negotiation, on a phone (375 px) and on a computer.

The lists refresh by themselves every 20 s; the expectations here wait 5 s, so what they see came from the save.
"""
from django.utils import timezone
from playwright.sync_api import expect

from apps.people import services as people
from apps.sales import services
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import Quote, Stage, Temperature
from apps.sites import services as sites
from apps.work.models import Task
from tests.e2e.conftest import PHONE
from tests.e2e.pages.search import pick
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets


def row(page, text):
    return page.get_by_role("row").filter(has_text=text)


def notice(page, text):
    return page.get_by_role("status").filter(has_text=text)


def field(page, label):
    return page.get_by_role("dialog").get_by_label(label, exact=True)


def confirm(page, name):
    return page.get_by_role("dialog").get_by_role("button", name=name, exact=True)


def column(page, stage):
    return page.locator(".col").filter(has=page.locator(f"[data-stage={stage}]"))


def test_j2_1_quotes_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    bia = make_member("bia", name="Bia Exemplo")
    prospect = people.create_prospect(ana, name="Marina Exemplo", responsible=bia, origin=Origin.REFERRAL)
    sites.create_site(ana, client=prospect, site_type="residential", address="Rua das Flores, 10",
                      city="Cidade Exemplo")
    people.create_lead(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT, interest=Sector.SOLAR)
    page = as_member(ana, **PHONE)

    # From the lead: the quote converts it.
    page.goto("/leads")
    row(page, "Carlos Teste").get_by_role("button", name="+ Orçamento").tap()
    expect(page.get_by_role("dialog")).to_contain_text("sai da lista de Leads")
    expect(field(page, "Setor e tipo")).to_have_value(ServiceType.SOLAR_RESIDENTIAL)
    expect(field(page, "Temperatura (interesse do cliente)")).to_be_hidden()
    assert small_targets(page.get_by_role("dialog")) == []
    field(page, "Título").fill("Solar 8 kWp")
    confirm(page, "Criar orçamento").tap()
    # The browser goes to the new quote.
    expect(page.get_by_role("heading", level=1)).to_have_text("ORC-001 · Solar 8 kWp")
    expect(notice(page, "LEAD-001 virou o prospect PSP-002.")).to_be_visible()
    page.goto("/leads")
    expect(row(page, "Carlos Teste")).to_have_count(0)

    # For a prospect, with one of its places.
    page.goto("/orcamentos")
    expect(row(page, "Solar 8 kWp")).to_contain_text("sem valor")
    page.get_by_role("button", name="+ Orçamento", exact=True).tap()
    pick(field(page, "Prospect ou cliente"), "Marina Exemplo · PSP-001")
    expect(field(page, "Responsável")).to_have_value(str(bia.pk))  # who looks after the prospect
    pick(field(page, "Local (empreendimento ou obra)"), "EMP-001 · Rua das Flores, 10")
    field(page, "Título").fill("Boiler 400 L")
    field(page, "Setor e tipo").select_option(ServiceType.BOILER)
    field(page, "Valor (R$)").fill("12.500")
    confirm(page, "Criar orçamento").tap()
    expect(page.get_by_role("heading", level=1)).to_have_text("ORC-002 · Boiler 400 L")
    page.goto("/orcamentos")
    marked(page)
    expect(page.get_by_text("2 de 2")).to_be_visible()
    expect(row(page, "Boiler 400 L")).to_contain_text("R$\xa012.500,00")
    assert overflow(page) == 0

    # Em negociação asks the temperature and the sent date, already today's.
    row(page, "Boiler 400 L").get_by_role("button", name="Mover etapa").tap()
    expect(field(page, "Enviado ao cliente em")).to_be_hidden()
    field(page, "Etapa").select_option(Stage.NEGOTIATING)
    expect(field(page, "Enviado ao cliente em")).to_have_value(timezone.localdate().isoformat())
    field(page, "Temperatura (interesse do cliente)").select_option(Temperature.HOT)
    assert small_targets(page.get_by_role("dialog")) == []
    confirm(page, "Mover").tap()
    expect(notice(page, "movido para “Em negociação”.")).to_be_visible()
    expect(row(page, "Boiler 400 L")).to_contain_text("Quente")

    page.get_by_role("button", name="Filtros").tap()
    page.get_by_label("Temperatura").select_option(Temperature.HOT)
    expect(page.get_by_text("1 de 2")).to_be_visible()
    page.get_by_label("Temperatura").select_option("")
    page.get_by_role("button", name="Fechar filtros").tap()
    expect(page.get_by_text("2 de 2")).to_be_visible()

    # The task dialog of the row, about this quote.
    row(page, "Boiler 400 L").get_by_text("Mais").tap()
    row(page, "Boiler 400 L").get_by_role("button", name="+ Tarefa").tap()
    field(page, "O que fazer").fill("Ligar sobre a proposta")
    confirm(page, "Criar tarefa").tap()
    expect(notice(page, "Tarefa criada.")).to_be_visible()
    assert Task.objects.get().quote.title == "Boiler 400 L"
    assert small_targets(page.locator("main")) == []
    assert not_reloaded(page), "the page was reloaded"

    # Kanban: on a phone the card moves by its button.
    page.get_by_role("link", name="Kanban").tap()
    expect(column(page, Stage.NEGOTIATING)).to_contain_text("Boiler 400 L")
    marked(page)
    column(page, Stage.NEW).get_by_role("button", name="Mover etapa").tap()
    field(page, "Etapa").select_option(Stage.AWAITING_QUOTE)
    confirm(page, "Mover").tap()
    expect(column(page, Stage.AWAITING_QUOTE)).to_contain_text("Solar 8 kWp")
    assert small_targets(page.locator("main")) == []
    assert overflow(page) == 0

    page.get_by_role("link", name="Ganhos (0)").tap()
    expect(page.get_by_text("Nenhum orçamento ganho ainda.")).to_be_visible()
    assert overflow(page) == 0


def test_j2_2_dragging_a_card_on_a_computer(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospect = people.create_prospect(ana, name="Marina Exemplo", responsible=ana, origin=Origin.REFERRAL)
    services.create_quote(ana, client=prospect, title="Boiler 400 L", sector=Sector.CLIMATE,
                          service_type=ServiceType.BOILER, responsible=ana)
    page = as_member(ana, viewport={"width": 1280, "height": 800})
    page.goto("/orcamentos?aba=kanban")
    marked(page)
    card = page.locator(".kcard").filter(has_text="Boiler 400 L")

    def drag_to(stage):
        card.drag_to(page.locator(f"[data-stage={stage}]"))

    drag_to(Stage.AWAITING_SEND)
    expect(notice(page, "movido para “Aguardando envio”.")).to_be_visible()
    expect(column(page, Stage.AWAITING_SEND)).to_contain_text("Boiler 400 L")

    # Giving up leaves the card where it was; the columns drawn again still take a drop.
    drag_to(Stage.NEGOTIATING)
    expect(field(page, "Etapa")).to_have_value(Stage.NEGOTIATING)
    confirm(page, "Cancelar").click()
    expect(column(page, Stage.AWAITING_SEND)).to_contain_text("Boiler 400 L")
    assert Quote.objects.get().stage == Stage.AWAITING_SEND

    drag_to(Stage.NEGOTIATING)
    field(page, "Temperatura (interesse do cliente)").select_option(Temperature.WARM)
    confirm(page, "Mover").click()
    expect(column(page, Stage.NEGOTIATING)).to_contain_text("Boiler 400 L")
    assert Quote.objects.get().sent_on == timezone.localdate()
    assert not_reloaded(page), "the page was reloaded"


def test_j2_3_the_menu_of_a_row_is_whole_on_a_narrow_computer(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospect = people.create_prospect(ana, name="Marina Exemplo", responsible=ana, origin=Origin.REFERRAL)
    services.create_quote(ana, client=prospect, title="Boiler 400 L", sector=Sector.CLIMATE,
                          service_type=ServiceType.BOILER, responsible=ana)
    page = as_member(ana, viewport={"width": 1000, "height": 1100})
    page.goto("/orcamentos")
    row(page, "Boiler 400 L").get_by_text("Mais").click()
    expect(row(page, "Boiler 400 L").get_by_role("button", name="+ Tarefa")).to_be_in_viewport(ratio=1)
