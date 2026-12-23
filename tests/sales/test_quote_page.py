"""The page of one quote: one test per rule of the screen. The rules themselves are in test_services.py."""
import json
import re
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.core.templatetags.fmt import money
from apps.sales import services
from apps.sales.catalogs import GENERIC_CHECKLIST, Sector, ServiceType
from apps.sales.models import ChecklistTemplate, LossClass, Quote, Stage, Status, Temperature
from apps.work import services as work_services
from apps.work.models import ContactKind
from tests.conftest import PROFILES
from tests.people.factories import make_client
from tests.sales.test_services import act, agree, fresh, make_site, new_quote, sign, win

pytestmark = pytest.mark.django_db

PAGE_ROUTES = ["orcamento", "orcamento_linhas", "quote_edit", "quote_drive", "quote_strategy", "quote_freeze",
               "quote_lose", "quote_reopen", "quote_archive", "quote_restore", "checklist_add", "quote_contract",
               "quote_plan", "quote_win", "quote_cancel_sale", "quote_rating"]
ITEM_ROUTES = ["checklist_mark", "checklist_remove"]


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


@pytest.fixture
def prospect(ana):
    return make_client(ana, name="Marina Exemplo", phone="(16) 90000-0002")


@pytest.fixture
def quote(ana, prospect):
    return new_quote(ana, client=prospect, title="Solar na casa", value=2_850_000)


def today():
    return timezone.localdate()


def later(days):
    return (today() + timedelta(days=days)).isoformat()


def url(route, record, **query):
    address = reverse(route, args=[getattr(record, "pk", record)])
    return address + "".join(f"?{name}={value}" for name, value in query.items())


def page(web, quote, tab=None):
    response = web.get(url("orcamento", quote, **({"aba": tab} if tab else {})))
    assert response.status_code == 200
    return response.content.decode()


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    assert response.status_code == 422
    return response.content.decode()


def offers(html, route, quote):
    """Whether the page has a button for that dialog."""
    return f'"{url(route, quote)}"' in html


def form_data(quote, **changes):
    quote = fresh(quote)
    return {"version": quote.version, "title": quote.title, "service_type": quote.service_type,
            "value": "28.500,00", "priority": quote.priority, "stage": quote.stage, "temperature": quote.temperature,
            "sent_on": "", "responsible": quote.responsible_id, "site": quote.site_id or "", "origin": quote.origin,
            "drive_link": quote.drive_link, "strategy": quote.strategy, **changes}


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_page(login_as, make_member, quote, profile):
    web = login_as(make_member("maria", profile=profile))
    for route in ["orcamento", "orcamento_linhas", "quote_edit", "quote_drive", "quote_strategy", "quote_freeze",
                  "quote_lose", "quote_archive", "checklist_add"]:
        assert web.get(url(route, quote)).status_code == 200, route
    assert web.get(url("checklist_template", quote.service_type)).status_code == 200


def test_signed_out_gets_nothing(client, quote):
    item = quote.checklist.first()
    addresses = [url(route, quote) for route in PAGE_ROUTES] + [url(route, item) for route in ITEM_ROUTES]
    for address in [*addresses, url("checklist_template", quote.service_type)]:
        for response in (client.get(address), client.post(address, {"version": 1})):
            assert response.status_code == 302 and response.url.startswith(reverse("login")), address
    assert fresh(quote).version == quote.version and fresh(item).version == item.version


def test_an_unknown_quote_or_type_is_not_found(web):
    assert web.get(url("orcamento", 999)).status_code == 404
    assert web.get(url("checklist_template", "outro")).status_code == 404


def test_the_page_shows_the_quote(web, ana, quote):
    type(ana).objects.filter(pk=ana.pk).update(last_area="posvenda")
    html = page(web, quote)
    for text in ["ORC-001 · Solar na casa", "Marina Exemplo", "PSP-001", "(16) 90000-0002",
                 "Energia Solar · Fotovoltaico residencial", "Valor estimado", money(2_850_000), "a definir",
                 "Ana Exemplo", "Ainda não definida"]:
        assert text in html, text
    # A quote page belongs to Comercial, wherever the person was.
    assert re.search(r'class="on" aria-current="true">Comercial', html)


def test_the_actions_follow_the_status(web, ana, quote):
    html = page(web, quote)
    for route in ["quote_drive", "quote_lose", "quote_freeze", "quote_edit", "quote_archive", "quote_strategy"]:
        assert offers(html, route, quote), route
    assert not offers(html, "quote_reopen", quote) and f"{reverse('contact_new')}?quote={quote.pk}" in html

    act(services.lose_quote, ana, quote, loss_class=LossClass.PRICE, note="Fechou mais barato")
    html = page(web, quote)
    assert offers(html, "quote_reopen", quote) and "Fechou mais barato" in html and "Perdidos" in html
    for route in ["quote_drive", "quote_lose", "quote_freeze"]:
        assert not offers(html, route, quote), route

    act(services.archive_quote, ana, quote, reason="Cadastro em dobro")
    html = page(web, quote)
    assert offers(html, "quote_restore", quote) and "Cadastro em dobro" in html
    for route in ["quote_edit", "quote_archive", "quote_reopen", "quote_strategy"]:
        assert not offers(html, route, quote), route
    assert reverse("task_new") not in html and reverse("contact_new") not in html


def test_edit_writes_through_the_service_with_the_value_in_reais(web, ana, quote, prospect):
    site = make_site(prospect)
    data = form_data(quote, title="Solar 8 kWp", value="31.000,50", site=site.pk,
                     service_type=ServiceType.BOILER)
    assert saved(web.post(url("quote_edit", quote), data)) == "Alterações salvas."
    stored = fresh(quote)
    assert (stored.title, stored.value, stored.site, stored.updated_by) == ("Solar 8 kWp", 3_100_050, site, ana)
    assert (stored.sector, stored.service_type) == (Sector.CLIMATE, ServiceType.BOILER)


def test_a_refused_edit_keeps_what_was_typed_and_writes_nothing(web, quote):
    address = url("quote_edit", quote)
    html = refused(web.post(address, form_data(quote, value="28500.5", title="Novo título")))
    assert "Escreva o valor em reais" in html and "Novo título" in html
    html = refused(web.post(address, form_data(quote, stage=Stage.NEGOTIATING)))
    assert "Escolha a temperatura" in html
    assert fresh(quote).version == quote.version


def test_a_stale_edit_shows_the_stored_values(web, ana, quote):
    data = form_data(quote, title="Do formulário antigo")
    act(services.update_quote, ana, quote, title="Do colega")
    html = refused(web.post(url("quote_edit", quote), data))
    assert "Outra pessoa alterou este registro." in html and 'value="Do colega"' in html
    assert f'name="version" value="{fresh(quote).version}"' in html and fresh(quote).title == "Do colega"


def test_a_won_quote_keeps_value_type_and_site(web, ana, quote, prospect):
    site = make_site(prospect)
    sign(ana, quote)
    agree(ana, quote)
    win(ana, quote, site)
    data = form_data(quote, value="1,00", service_type=ServiceType.BOILER, site="", title="Solar entregue")
    saved(web.post(url("quote_edit", quote), data))
    stored = fresh(quote)
    assert (stored.title, stored.value, stored.service_type, stored.site) == (
        "Solar entregue", 2_850_000, ServiceType.SOLAR_RESIDENTIAL, site)
    html = page(web, quote)
    assert "Ganho em" in html and "OBR-001-PRO-01" in html and offers(html, "quote_edit", quote)


def drive_data(quote, **changes):
    return {"version": fresh(quote).version, "drive_link": "https://drive.google.com/exemplo", "value": "30.000",
            "sent": "on", "sent_on": later(0), "temperature": Temperature.WARM, **changes}


def test_drive_link_of_a_sent_quote_moves_it_to_negotiation(web, quote):
    address = url("quote_drive", quote)
    assert "+ Link do Drive" in page(web, quote)
    assert "Escolha a temperatura" in refused(web.post(address, drive_data(quote, temperature="")))
    assert "Informe a data em que o orçamento foi enviado" in refused(
        web.post(address, drive_data(quote, sent_on="")))
    assert "https://" in refused(web.post(address, drive_data(quote, drive_link="http://exemplo.test")))
    assert fresh(quote).version == quote.version

    assert saved(web.post(address, drive_data(quote))) == "Orçamento salvo e marcado como enviado."
    stored = fresh(quote)
    assert (stored.stage, stored.temperature, stored.sent_on, stored.value) == (
        Stage.NEGOTIATING, Temperature.WARM, today(), 3_000_000)
    html = page(web, quote)
    assert "Atualizar orçamento" in html and "Drive ↗" in html and "Quente" not in html
    # Sent once: the dialog does not ask for the sending again.
    assert 'name="sent"' not in web.get(address).content.decode()


def test_drive_link_without_sending_only_saves_link_and_value(web, quote):
    data = drive_data(quote)
    del data["sent"]
    assert saved(web.post(url("quote_drive", quote), data)) == "Link do orçamento salvo."
    stored = fresh(quote)
    assert (stored.stage, stored.sent_on, stored.value) == (Stage.NEW, None, 3_000_000)


def test_strategy_asks_the_temperature_only_in_negotiation(web, ana, quote):
    address = url("quote_strategy", quote)
    assert 'name="temperature"' not in web.get(address).content.decode()
    saved(web.post(address, {"version": fresh(quote).version, "strategy": "Esperar a conta de luz"}))
    assert fresh(quote).strategy == "Esperar a conta de luz"

    act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.COLD, sent_on=today())
    assert 'name="temperature"' in web.get(address).content.decode()
    saved(web.post(address, {"version": fresh(quote).version, "strategy": "Ligar", "temperature": Temperature.HOT}))
    assert (fresh(quote).temperature, fresh(quote).strategy) == (Temperature.HOT, "Ligar")


def test_freeze_asks_the_resume_date(web, quote):
    address = url("quote_freeze", quote)
    assert f'value="{later(30)}"' in web.get(address).content.decode()
    refused(web.post(address, {"version": quote.version, "resume_on": ""}))
    message = saved(web.post(address, {"version": quote.version, "resume_on": later(10), "note": "Em janeiro"}))
    assert message.startswith("ORC-001 congelado até ")
    html = page(web, quote)
    assert "Em janeiro" in html and "Congelados" in html and offers(html, "quote_reopen", quote)
    assert "só se faz com o orçamento em andamento" in refused(web.get(address))


def test_lose_asks_the_loss_class(web, quote):
    address = url("quote_lose", quote)
    refused(web.post(address, {"version": quote.version, "loss_class": ""}))
    message = saved(web.post(address, {"version": quote.version, "loss_class": LossClass.GAVE_UP}))
    assert message == ("ORC-001 perdido. Todos os orçamentos do prospect foram perdidos: "
                       "ele foi para Leads → Perdidos.")
    assert (fresh(quote).status, fresh(quote).loss_class) == (Status.LOST, LossClass.GAVE_UP)


def test_reopen_asks_an_active_responsible_and_the_temperature(web, ana, make_member, quote):
    bia = make_member("bia", name="Bia Exemplo")
    address = url("quote_reopen", quote)
    assert "já está em andamento" in refused(web.get(address))
    act(services.update_quote, ana, quote, responsible=bia, stage=Stage.NEGOTIATING, temperature=Temperature.COLD,
        sent_on=today())
    act(services.lose_quote, ana, quote, loss_class=LossClass.PRICE)
    type(bia).objects.filter(pk=bia.pk).update(active=False)

    html = web.get(address).content.decode()
    assert "Bia Exemplo</option>" not in html and 'name="temperature"' in html
    data = {"version": fresh(quote).version, "responsible": ana.pk, "temperature": Temperature.HOT}
    assert saved(web.post(address, data)) == "ORC-001 reaberto."
    assert (fresh(quote).status, fresh(quote).responsible) == (Status.OPEN, ana)


def test_archive_takes_a_reason_and_says_a_won_quote_is_only_hidden(web, ana, quote, prospect):
    address = url("quote_archive", quote)
    assert "Cancelar venda" not in web.get(address).content.decode()
    refused(web.post(address, {"version": quote.version, "reason": " "}))
    assert saved(web.post(address, {"version": quote.version, "reason": "Em dobro"})) == "ORC-001 arquivado."
    for route in ["quote_edit", "quote_drive", "quote_freeze", "quote_archive"]:
        assert "arquivado" in refused(web.get(url(route, quote))), route
    restore = url("quote_restore", quote)
    assert web.get(restore).status_code == 405
    assert saved(web.post(restore, {"version": fresh(quote).version})) == "ORC-001 desarquivado."

    sign(ana, quote)
    agree(ana, quote)
    win(ana, quote, make_site(prospect))
    html = web.get(address).content.decode()
    assert "Arquivar só o esconde" in html and "Cancelar venda" in html


def test_restore_asks_who_takes_over_when_the_responsible_left(web, ana, make_member, prospect):
    bia = make_member("bia", name="Bia Exemplo")
    quote = new_quote(ana, client=prospect, responsible=bia)
    act(services.archive_quote, ana, quote, reason="Parado")
    type(bia).objects.filter(pk=bia.pk).update(active=False)
    address = url("quote_restore", quote)
    html = refused(web.post(address, {"version": fresh(quote).version}))
    assert "não está mais na equipe" in html and 'name="responsible"' in html
    saved(web.post(address, {"version": fresh(quote).version, "responsible": ana.pk}))
    assert Quote.objects.get().responsible == ana


def test_checklist_marking_keeps_who_and_when(web, ana, quote):
    item = quote.checklist.first()
    html = page(web, quote, "checklist")
    assert f"Checklist (0/{len(GENERIC_CHECKLIST)})" in html and url("checklist_mark", item) in html
    address = url("checklist_mark", item)
    assert saved(web.post(address, {"version": item.version, "done": "1"})) == "Item marcado."
    assert (fresh(item).done, fresh(item).done_by, fresh(item).done_on) == (True, ana, today())
    assert "Outra pessoa alterou" in refused(web.post(address, {"version": item.version, "done": "0"}))
    saved(web.post(address, {"version": fresh(item).version, "done": "0"}))
    assert not fresh(item).done
    assert web.get(address).status_code == 405


def test_checklist_items_are_added_and_removed(web, quote):
    address = url("checklist_add", quote)
    assert "já tem um item" in refused(web.post(address, {"name": GENERIC_CHECKLIST[0]}))
    assert saved(web.post(address, {"name": "Laudo do telhado"})) == "Item adicionado."
    item = quote.checklist.get(name="Laudo do telhado")
    remove = url("checklist_remove", item)
    assert "Laudo do telhado" in web.get(remove).content.decode()
    assert saved(web.post(remove, {"version": item.version})) == "Item retirado."
    assert "Laudo do telhado" not in page(web, quote, "checklist")


def test_the_default_list_of_the_type_is_edited_from_the_page(web, quote):
    address = url("checklist_template", quote.service_type)
    assert address in page(web, quote, "checklist")
    html = web.get(address).content.decode()
    assert GENERIC_CHECKLIST[0] in html and 'name="version"' not in html
    saved(web.post(address, {"items": "Conta de luz\r\n\r\nFotos do telhado\r\n"}))
    assert ChecklistTemplate.objects.get().items == ["Conta de luz", "Fotos do telhado"]
    assert [i.name for i in quote.checklist.filter(archived_at=None)] == ["Conta de luz", "Fotos do telhado"]
    # Saved by someone else meanwhile: the stored list comes back.
    html = refused(web.post(address, {"items": "Outra"}))
    assert "Outra pessoa alterou" in html and "Fotos do telhado" in html


def test_the_checklist_of_a_frozen_quote_is_read_only(web, ana, quote):
    item = quote.checklist.first()
    act(services.freeze_quote, ana, quote, resume_on=today() + timedelta(days=5))
    html = page(web, quote, "checklist")
    assert "a checklist é só para consulta" in html and "disabled" in html
    for address in [url("checklist_mark", item), url("checklist_add", quote),
                    url("checklist_template", quote.service_type)]:
        assert address not in html
    assert "só para consulta" in refused(web.get(url("checklist_add", quote)))
    assert "só para consulta" in refused(web.post(url("checklist_mark", item), {"version": 1, "done": "1"}))


def test_contacts_tab_lists_what_was_talked_about_this_quote(web, ana, quote, prospect):
    assert "Nenhum contato registrado." in page(web, quote)
    other = new_quote(ana, client=prospect, title="Boiler", sector=Sector.CLIMATE, service_type=ServiceType.BOILER)
    work_services.record_contact(ana, kind=ContactKind.CALL, happens_on=today(), client=prospect,
                                 quotes=[quote, other], text="Pediu desconto")
    work_services.record_contact(ana, kind=ContactKind.CALL, happens_on=today(), client=prospect,
                                 text="Sem orçamento")
    html = page(web, quote)
    assert "Contatos (1)" in html and "Pediu desconto" in html and "PSP-001/C1" in html
    assert url("orcamento", other) in html and "Sem orçamento" not in html


def test_the_tasks_of_the_quote_are_listed(web, ana, make_member, quote):
    bia = make_member("bia", name="Bia Exemplo")
    work_services.create_task(ana, what="Validar a solução", responsible=bia, deadline=today(), quote=quote)
    html = page(web, quote)
    assert "Validar a solução" in html and "Bia Exemplo" in html and f"{reverse('task_new')}?quote={quote.pk}" in html


def test_evolution_shows_who_changed_what_with_money_in_reais(web, ana, quote):
    act(services.update_quote, ana, quote, value=3_100_000)
    html = page(web, quote, "evolucao")
    assert money(2_850_000) in html and money(3_100_000) in html and "Ana Exemplo" in html
    assert money(3_100_000) in web.get(url("orcamento_linhas", quote, aba="evolucao")).content.decode()


def test_a_sent_quote_moved_back_can_return_to_negotiation_with_the_drive_file(web, ana, quote):
    first = today() - timedelta(days=10)
    act(services.move_stage, ana, quote, Stage.NEGOTIATING, temperature=Temperature.HOT, sent_on=first)
    act(services.move_stage, ana, quote, Stage.AWAITING_SEND)
    html = web.get(url("quote_drive", quote)).content.decode()
    assert 'name="sent"' in html and 'name="temperature"' in html and 'name="sent_on"' not in html

    saved(web.post(url("quote_drive", quote), {
        "version": fresh(quote).version, "drive_link": "https://drive.google.com/exemplo", "value": "10.000",
        "sent": "on", "temperature": Temperature.WARM}))
    stored = fresh(quote)
    assert (stored.stage, stored.temperature, stored.sent_on) == (Stage.NEGOTIATING, Temperature.WARM, first)


def test_an_archive_reason_with_a_null_character_is_refused(web, quote):
    refused(web.post(url("quote_archive", quote), {"version": quote.version, "reason": "Parado\x00"}))
    assert not fresh(quote).is_archived


def test_edit_and_drive_take_the_value_typed_with_the_currency(web, quote):
    saved(web.post(url("quote_edit", quote), form_data(quote, value="R$ 10.000")))
    assert fresh(quote).value == 1_000_000
    saved(web.post(url("quote_drive", quote), {
        "version": fresh(quote).version, "drive_link": "https://drive.google.com/exemplo", "value": "R$ 12.000"}))
    assert fresh(quote).value == 1_200_000


def test_the_priority_of_the_page_is_the_tag_of_the_list(web, quote):
    status = page(web, quote).split('class="quote-status"')[1]
    assert re.search(r'<span class="tag navy" title="Prioridade: [^"]+">Prior\. média</span>', status)


def test_strategy_with_a_responsible_who_left_says_where_to_change_it(web, ana, make_member, prospect):
    bia = make_member("bia", name="Bia Exemplo")
    quote = new_quote(ana, client=prospect, responsible=bia)
    bia.active = False
    bia.save()
    html = refused(web.post(url("quote_strategy", quote), {"version": quote.version, "strategy": "Ligar"}))
    assert "Editar dados" in html and "em Responsável" not in html
