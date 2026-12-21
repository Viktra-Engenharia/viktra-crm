"""J2: the page of one quote on a phone (375 px). Saving never reloads; only the tabs load the page again."""
import re

from playwright.sync_api import expect

from apps.sales import services
from apps.sales.catalogs import Origin, Sector, ServiceType
from apps.sales.models import Quote, Stage, Status, Temperature
from apps.work.models import Contact, Task
from tests.e2e.conftest import PHONE
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets
from tests.people.factories import make_client


def test_j2_1_a_quote_from_the_drive_link_to_the_archive_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    prospect = make_client(ana, name="Marina Exemplo", origin=Origin.EVENT)
    quote = services.create_quote(ana, title="Solar na casa", sector=Sector.SOLAR,
                                  service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=ana, client=prospect)
    page = as_member(ana, **PHONE)
    dialog = page.get_by_role("dialog")
    main = page.locator("main")

    def button(name, scope=main):
        return scope.get_by_role("button", name=name, exact=True)

    def notice(text):
        return page.get_by_role("status").filter(has_text=text)

    def more(action):
        main.get_by_text("Mais ▾").tap()
        expect(button(action)).to_be_in_viewport()
        assert overflow(page) == 0
        button(action).tap()
        expect(dialog).to_be_visible()

    page.goto(f"/orcamentos/{quote.pk}")
    expect(page.get_by_role("heading", level=1)).to_have_text("ORC-001 · Solar na casa")
    assert overflow(page) == 0 and small_targets(main) == []
    marked(page)

    # Drive link: the temperature and the date are asked only for what was sent to the client.
    button("+ Link do Drive").tap()
    dialog.get_by_label("Link do orçamento no Drive").fill("https://drive.google.com/exemplo")
    dialog.get_by_label("Valor (R$)").fill("28.500,00")
    dialog.get_by_label("Já foi enviado ao cliente").uncheck()
    expect(dialog.get_by_label("Temperatura")).to_be_hidden()
    dialog.get_by_label("Já foi enviado ao cliente").check()
    dialog.get_by_label("Temperatura").select_option(Temperature.WARM)
    assert overflow(page) == 0
    button("Salvar", dialog).tap()
    expect(notice("marcado como enviado")).to_be_visible()
    expect(dialog).to_be_hidden()
    expect(button("Atualizar orçamento")).to_be_visible()
    expect(main.get_by_text("Morno", exact=True).first).to_be_visible()

    # "Editar dados": leaving Em negociação hides the temperature.
    more("Editar dados")
    expect(dialog.get_by_label("Temperatura")).to_be_visible()
    dialog.get_by_label("Etapa").select_option(Stage.NEW)
    expect(dialog.get_by_label("Temperatura")).to_be_hidden()
    button("Cancelar", dialog).tap()

    # A contact and a task, with the dialogs the other screens use.
    button("Registrar contato").tap()
    dialog.get_by_label("O que foi conversado").fill("Pediu para parcelar")
    button("Registrar contato", dialog).tap()
    expect(notice("Contato registrado.")).to_be_visible()
    expect(main.get_by_text("Pediu para parcelar")).to_be_visible()
    button("+ Tarefa").tap()
    dialog.get_by_label("O que fazer").fill("Validar a solução")
    button("Criar tarefa", dialog).tap()
    expect(main.get_by_text("Validar a solução")).to_be_visible()
    assert (list(Contact.objects.get().quotes.all()), Task.objects.get().quote) == ([quote], quote)

    # Freeze and reopen: the actions follow the status without reloading.
    more("Congelar")
    button("Congelar", dialog).tap()
    expect(notice("ORC-001 congelado até")).to_be_visible()
    expect(button("Atualizar orçamento")).to_have_count(0)
    button("Reabrir").tap()
    dialog.get_by_label("Temperatura").select_option(Temperature.HOT)
    button("Reabrir", dialog).tap()
    expect(notice("ORC-001 reaberto.")).to_be_visible()
    expect(button("Atualizar orçamento")).to_be_visible()
    assert not_reloaded(page), "the page was reloaded"

    # Checklist: one tap marks and one more unmarks; add and remove an item.
    main.get_by_role("link", name=re.compile("^Checklist")).tap()
    expect(main.get_by_role("link", name="Checklist (0/5)")).to_be_visible()
    marked(page)
    first = main.get_by_role("checkbox").first
    first.tap()
    expect(main.get_by_role("link", name="Checklist (1/5)")).to_be_visible()
    expect(first).to_be_checked()
    first.tap()
    expect(main.get_by_role("link", name="Checklist (0/5)")).to_be_visible()
    button("+ Adicionar item").tap()
    dialog.get_by_label("Item").fill("Laudo do telhado")
    button("Adicionar", dialog).tap()
    expect(main.get_by_role("link", name="Checklist (0/6)")).to_be_visible()
    # The whole line of an item is what gets tapped, not only its box.
    # Read in the page: the list may refresh itself between finding the line and measuring it.
    page.wait_for_function("() => document.querySelector('main .check-item')?.getBoundingClientRect().height >= 44")
    assert overflow(page) == 0
    assert [target for target in small_targets(main) if 'type="checkbox"' not in target] == []
    button("Retirar Laudo do telhado").tap()
    button("Retirar item", dialog).tap()
    expect(main.get_by_role("link", name="Checklist (0/5)")).to_be_visible()
    button("Editar lista padrão").tap()
    dialog.get_by_label("Itens, um por linha").fill("Conta de luz")
    button("Salvar lista", dialog).tap()
    expect(main.get_by_role("link", name="Checklist (0/1)")).to_be_visible()
    assert not_reloaded(page), "the page was reloaded"

    # Archive with a reason and bring it back.
    more("Arquivar")
    dialog.get_by_label("Motivo").fill("Cadastro de teste")
    button("Arquivar", dialog).tap()
    expect(notice("ORC-001 arquivado.")).to_be_visible()
    expect(main.get_by_text("Cadastro de teste")).to_be_visible()
    expect(main.get_by_role("checkbox")).to_be_disabled()
    button("Desarquivar").tap()
    expect(notice("ORC-001 desarquivado.")).to_be_visible()
    expect(main.get_by_role("checkbox")).to_be_enabled()

    main.get_by_role("link", name="Evolução").tap()
    expect(main.get_by_role("row").filter(has_text="Arquivado").first).to_be_visible()
    assert overflow(page) == 0

    stored = Quote.objects.get()
    assert (stored.status, stored.temperature, stored.value) == (Status.OPEN, Temperature.HOT, 2_850_000)
