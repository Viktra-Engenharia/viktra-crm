"""J1: from a lead's row, "Registrar contato" and "+ Tarefa", on a phone, never reloading."""
from datetime import timedelta

from django.utils import timezone
from playwright.sync_api import expect

from apps.people import services
from apps.sales.catalogs import Origin
from apps.work.models import Contact, Task
from tests.e2e.conftest import PHONE
from tests.e2e.pages import LeadsPage
from tests.e2e.test_j1_leads import marked, not_reloaded, overflow, small_targets


def test_j1_7_a_contact_and_a_task_from_the_lead_row_on_a_phone(as_member, make_member):
    ana = make_member("ana", name="Ana Exemplo")
    make_member("bia", name="Bia Exemplo")
    today = timezone.localdate()
    services.create_lead(ana, name="Carlos Teste", responsible=ana, origin=Origin.EVENT, next_contact=today)
    leads = LeadsPage(as_member(ana, **PHONE))
    page = leads.page
    leads.open()
    row = leads.row("Carlos Teste")
    expect(row).to_contain_text("Hoje")
    expect(row).to_contain_text("nenhum")
    marked(page)

    row.get_by_role("button", name="Registrar contato").tap()
    expect(leads.dialog).to_contain_text("LEAD-001 · lead")
    assert small_targets(leads.dialog) == []
    assert overflow(page) == 0

    # Refused: nothing is saved and the dialog keeps the choice.
    leads.field("Como foi o contato").select_option("whatsapp")
    leads.button("Registrar contato").tap()
    expect(leads.dialog.get_by_role("alert")).to_contain_text("Escreva o que foi conversado.")
    expect(leads.field("Como foi o contato")).to_have_value("whatsapp")
    assert Contact.objects.count() == 0

    leads.field("O que foi conversado").fill("Vai mandar a conta de luz")
    leads.button("Registrar contato").tap()
    expect(leads.dialog).to_be_hidden()
    expect(leads.notice("Contato registrado.")).to_be_visible()
    expect(row).to_contain_text("em 3 dias")
    expect(row).to_contain_text("WhatsApp")
    expect(row).to_contain_text("Vai mandar a conta de luz")

    row.get_by_role("button", name="+ Tarefa").tap()
    expect(leads.dialog).to_be_visible()
    assert small_targets(leads.dialog) == []
    assert overflow(page) == 0
    leads.field("O que fazer").fill("Preparar a simulação")
    leads.field("Responsável").select_option(label="Bia Exemplo")
    leads.field("Prazo").fill((today + timedelta(days=2)).isoformat())
    leads.button("Criar tarefa").tap()
    expect(leads.dialog).to_be_hidden()
    expect(leads.notice("Tarefa pedida a Bia Exemplo.")).to_be_visible()
    expect(row).to_contain_text("Preparar a simulação")
    assert Task.objects.get().lead.code == "LEAD-001"

    assert small_targets(page.locator("main")) == []
    assert overflow(page) == 0
    assert not_reloaded(page), "the page was reloaded"
