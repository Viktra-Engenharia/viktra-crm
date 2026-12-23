"""J3: Excluir definitivamente on a phone (375 px), from a record's page to its list.

The screens do not have the button yet, so the journey puts one on the page, written as they will write it.
"""
from playwright.sync_api import expect

from apps.sales import services
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote
from tests.e2e.conftest import PHONE
from tests.e2e.seeds import director
from tests.e2e.test_j1_leads import overflow, small_targets
from tests.people.factories import make_client

BUTTON = """url => {
  const button = document.createElement("button");
  button.className = "btn ghost";
  button.textContent = "Excluir";
  button.setAttribute("hx-get", url);
  button.setAttribute("hx-target", "#ui-dialog");
  document.querySelector("main").prepend(button);
  htmx.process(button);
}"""


def test_j3_1_a_quote_is_deleted_from_its_page(as_member, make_member):
    dora = director(make_member)
    prospect = make_client(dora, name="Marina Exemplo")
    quote = services.create_quote(dora, title="Solar na casa", sector=Sector.SOLAR,
                                  service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=dora, client=prospect,
                                  value=2_850_000)
    page = as_member(dora, **PHONE)
    dialog = page.get_by_role("dialog")
    page.goto(f"/orcamentos/{quote.pk}")

    page.evaluate(BUTTON, f"/excluir/quote/{quote.pk}")
    page.get_by_role("button", name="Excluir", exact=True).tap()
    expect(dialog.get_by_text("Não dá para desfazer.")).to_be_visible()
    assert overflow(page) == 0
    assert dialog.evaluate("box => box.scrollWidth - box.clientWidth") == 0
    assert small_targets(dialog) == []

    dialog.get_by_role("button", name="Excluir definitivamente").tap()
    expect(page.get_by_role("status").filter(has_text="Orçamento ORC-001 excluído definitivamente.")).to_be_visible()
    expect(page).to_have_url(f"{page.url.split('/orcamentos')[0]}/orcamentos")
    expect(dialog).to_be_hidden()
    assert not Quote.all_objects.exists()
