"""J2: from the contract to the won quote and back, on a phone (375 px). Saving never reloads."""
import re

from django.utils import timezone
from playwright.sync_api import expect

from apps.money.models import Installment
from apps.projects.models import Project
from apps.sales import services
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote, Status
from apps.sites.models import Site, SiteType
from tests.e2e.conftest import PHONE
from tests.e2e.seeds import director
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets
from tests.people.factories import make_client


def test_j2_3_from_the_contract_to_the_won_quote_and_its_cancellation(as_member, make_member):
    dora = director(make_member)
    prospect = make_client(dora, name="Marina Exemplo")
    Site.objects.create(client=prospect, site_type=SiteType.RESIDENTIAL, address="Rua Exemplo, 1",
                        city="Cidade Exemplo")
    quote = services.create_quote(dora, title="Solar na casa", sector=Sector.SOLAR,
                                  service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=dora, client=prospect,
                                  value=2_850_000)
    today = timezone.localdate().isoformat()
    page = as_member(dora, **PHONE)
    dialog = page.get_by_role("dialog")
    main = page.locator("main")

    def button(name, scope=main):
        return scope.get_by_role("button", name=name, exact=True)

    def notice(text):
        return page.get_by_role("status").filter(has_text=text)

    def fits():
        assert overflow(page) == 0
        assert dialog.evaluate("box => box.scrollWidth - box.clientWidth") == 0
        assert small_targets(dialog) == []

    page.goto(f"/orcamentos/{quote.pk}")
    assert overflow(page) == 0 and small_targets(main) == []
    marked(page)

    button("Dados do contrato").tap()
    dialog.get_by_label("Modelo do contrato").fill("Contrato padrão")
    dialog.get_by_label("Preparado em").fill(today)
    dialog.get_by_label("Enviado em").fill(today)
    fits()
    button("Salvar", dialog).tap()
    expect(notice("Dados do contrato salvos.")).to_be_visible()
    expect(main.get_by_text("enviado", exact=True)).to_be_visible()

    # Ganhar says what is missing and takes it there.
    button("Ganhar").tap()
    expect(dialog.get_by_text("falta", exact=True)).to_have_count(2)
    dialog.get_by_label("Valor fechado (R$)").fill("27.000")
    button("Confirmar ganho", dialog).tap()
    expect(dialog.get_by_role("alert")).to_contain_text("o contrato assinado e a forma de pagamento")
    dialog.get_by_label("Contrato assinado em").fill(today)
    dialog.get_by_label("Forma das parcelas").select_option("pix")
    dialog.get_by_label("Em quantas vezes").fill("2")
    fits()
    button("Confirmar ganho", dialog).tap()
    expect(notice("Ganho! ORC-001 gerou o projeto OBR-001-PRO-01.")).to_be_visible()
    expect(dialog).to_be_hidden()
    expect(button("Ganhar")).to_have_count(0)
    expect(main.get_by_text("Pix 2x")).to_be_visible()

    # The forma de pagamento: one parcela out, the rest back as a boleto, saved only at the end.
    button("Editar").tap()
    button("Remover a parcela 2", dialog).tap()
    expect(dialog.get_by_role("group")).to_have_count(1)
    dialog.locator("[name=add-method]").select_option("boleto")
    button("Adicionar", dialog).tap()
    expect(dialog.get_by_role("group")).to_have_count(2)
    fits()
    button("Salvar", dialog).tap()
    expect(notice("Forma de pagamento salva.")).to_be_visible()
    expect(main.get_by_text(re.compile("Pix 1x .* Boleto 1x"))).to_be_visible()
    assert not_reloaded(page), "the page was reloaded"

    main.get_by_role("link", name="Pagamento", exact=True).tap()
    expect(main.get_by_text("ORC-001/P3")).to_be_visible()
    assert overflow(page) == 0
    marked(page)

    main.get_by_text("Mais ▾").tap()
    button("Cancelar venda").tap()
    expect(dialog).to_contain_text("OBR-001-PRO-01")
    dialog.get_by_label("Motivo").fill("Ganho marcado por engano")
    fits()
    button("Cancelar venda", dialog).tap()
    expect(notice("Venda ORC-001 cancelada.")).to_be_visible()
    expect(button("Reabrir")).to_be_visible()
    assert not_reloaded(page), "the page was reloaded"

    assert (Quote.objects.get().status, Project.objects.count()) == (Status.CANCELLED, 0)
    assert sorted(p.method for p in Installment.objects.all()) == ["boleto", "pix"]
