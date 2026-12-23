"""J2: a list of records is searched by typing part of the name, on a phone (375 px)."""
from playwright.sync_api import expect

from apps.people import services as people
from apps.sales.catalogs import Origin, ServiceType
from apps.sales.models import Quote
from apps.sites import services as sites
from tests.e2e.conftest import PHONE
from tests.e2e.pages.search import listed
from tests.e2e.test_j1_leads import overflow, small_targets


def test_j2_4_the_prospect_is_found_by_part_of_the_name(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    for name in ("Antônio Exemplo", "Márcia Conceição Exemplo"):
        prospect = people.create_prospect(ana, name=name, responsible=ana, origin=Origin.REFERRAL)
    sites.create_site(ana, client=prospect, site_type="residential", address="Rua das Flores, 10",
                      city="Cidade Exemplo")
    page = as_member(ana, **PHONE)
    page.goto("/orcamentos")
    page.get_by_role("button", name="+ Orçamento", exact=True).tap()
    dialog = page.get_by_role("dialog")
    client = dialog.get_by_label("Prospect ou cliente", exact=True)
    place = dialog.get_by_label("Local (empreendimento ou obra)", exact=True)
    listbox = dialog.get_by_role("listbox")
    expect(client).to_have_role("combobox")

    client.fill("ninguém")
    expect(dialog.get_by_text("Nada encontrado")).to_be_visible()
    # Esc closes the list only; the half-typed text gives way to what is chosen.
    client.press("Escape")
    expect(listbox).to_be_hidden()
    expect(dialog).to_be_visible()
    expect(client).to_have_value("")

    client.fill("conceicao marcia")  # no accents, any order
    expect(listbox.get_by_role("option")).to_have_count(1)
    assert small_targets(dialog) == []
    assert overflow(page) == 0
    assert dialog.evaluate("box => box.scrollWidth - box.clientWidth") == 0
    listbox.get_by_role("option").tap()
    expect(client).to_have_value("Márcia Conceição Exemplo · PSP-002")

    # Her places came; this one is chosen with the keyboard.
    listed(place, "Rua das Flores")
    place.fill("flores")
    place.press("Enter")
    expect(place).to_have_value("EMP-001 · Rua das Flores, 10")

    client.fill("anto")  # half typed and left: back to the chosen one
    dialog.get_by_label("Título").tap()
    expect(client).to_have_value("Márcia Conceição Exemplo · PSP-002")
    expect(place).to_have_value("EMP-001 · Rua das Flores, 10")

    dialog.get_by_label("Título").fill("Boiler 400 L")
    dialog.get_by_label("Setor e tipo").select_option(ServiceType.BOILER)
    dialog.get_by_role("button", name="Criar orçamento").tap()
    expect(page.get_by_role("heading", level=1)).to_have_text("ORC-001 · Boiler 400 L")
    quote = Quote.objects.select_related("client", "site").get()
    assert (quote.client.name, quote.site.address) == ("Márcia Conceição Exemplo", "Rua das Flores, 10")
