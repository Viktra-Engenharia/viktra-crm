"""J2: several estimated values on a quote, on a phone (375 px): the favourite is what the list shows."""
from playwright.sync_api import expect

from apps.sales import services
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote
from tests.e2e.conftest import PHONE
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets
from tests.people.factories import make_client


def test_j2_the_favourite_value_is_the_one_on_the_quotes_list(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    quote = services.create_quote(ana, title="Solar na casa", sector=Sector.SOLAR,
                                  service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=ana,
                                  client=make_client(ana, name="Marina Exemplo"), value=2_850_000)
    page = as_member(ana, **PHONE)
    dialog = page.get_by_role("dialog")
    main = page.locator("main")
    card = main.locator(".quote-values")

    page.goto(f"/orcamentos/{quote.pk}")
    marked(page)
    card.get_by_role("button", name="+ Valor", exact=True).tap()
    dialog.get_by_label("Descrição (opcional)").fill("Com bateria")
    dialog.get_by_label("Valor (R$)").fill("41.000")
    assert overflow(page) == 0
    dialog.get_by_role("button", name="Adicionar", exact=True).tap()
    expect(dialog).to_be_hidden()
    expect(card.locator(".quote-value.fav")).to_contain_text("Valor 1")
    assert overflow(page) == 0 and small_targets(card) == []

    card.get_by_role("button", name="Favoritar Com bateria").tap()
    expect(card.locator(".quote-value.fav")).to_contain_text("Com bateria")
    expect(page.get_by_role("status").filter(has_text="Valor favorito alterado.")).to_be_visible()
    assert not_reloaded(page), "the page was reloaded"

    page.goto("/orcamentos")
    expect(main).to_contain_text("R$\xa041.000,00")
    assert overflow(page) == 0
    assert Quote.objects.get().value == 4_100_000
