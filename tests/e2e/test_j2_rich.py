"""J2: formatted text on a phone (375 px): typed in the editor, shown on the page, kept when reopened."""
from playwright.sync_api import expect

from apps.sales import services
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote
from tests.e2e.conftest import PHONE
from tests.e2e.test_j1_leads import overflow, small_targets
from tests.people.factories import make_client


def test_j2_bold_in_the_strategy_is_saved_shown_and_edited_again(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    quote = services.create_quote(ana, title="Solar na casa", sector=Sector.SOLAR,
                                  service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=ana,
                                  client=make_client(ana), strategy="Ligar cedo\nLevar proposta")
    page = as_member(ana, **PHONE)
    page.goto(f"/orcamentos/{quote.pk}")
    dialog = page.get_by_role("dialog")
    edit = page.get_by_role("button", name="Editar estratégia", exact=True)
    editor = dialog.get_by_label("Estratégia de fechamento (opcional)", exact=True)
    bold = dialog.get_by_role("button", name="Negrito", exact=True)

    edit.tap()
    expect(editor).to_have_text("Ligar cedoLevar proposta")
    assert small_targets(dialog) == [] and overflow(page) == 0
    editor.fill("")
    dialog.get_by_text("Estratégia de fechamento (opcional)").tap()
    expect(editor).to_be_focused()
    page.keyboard.type("Oferecer ")
    bold.tap()
    expect(bold).to_have_attribute("aria-pressed", "true")
    page.keyboard.type("parcelamento")
    dialog.get_by_role("button", name="Salvar", exact=True).tap()
    expect(dialog).to_be_hidden()

    shown = page.locator("main .quote-strategy b")
    expect(shown).to_have_text("parcelamento")
    edit.tap()
    expect(editor.locator("b")).to_have_text("parcelamento")
    assert Quote.objects.get().strategy.startswith("<!--rich-->")
