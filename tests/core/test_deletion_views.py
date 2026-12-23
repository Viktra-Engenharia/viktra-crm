"""The Excluir definitivamente dialog: one test per rule of the screen. The rules are in test_deletion.py."""
import json

import pytest
from django.urls import reverse

from apps.core.models import DeletionRecord
from apps.core.screens import STALE
from apps.money import services as money
from apps.money.models import Installment, Payment
from apps.people import services as people
from apps.people.models import Lead
from apps.sales.models import Quote
from tests.core.test_deletion import everything, fresh
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db
BUTTON = "Excluir definitivamente</button>"


@pytest.fixture
def dora(make_member):
    return make_member("dora", "diretoria", name="Dora Exemplo")


@pytest.fixture
def web(login_as, dora):
    return login_as(dora)


def address(kind, record):
    return reverse("delete_record", args=[kind, getattr(record, "pk", record)])


def open_dialog(web, kind, record, status=200):
    response = web.get(address(kind, record))
    assert response.status_code == status, response.content.decode()
    return response


def confirm(web, kind, record, shown, **headers):
    data = {"version": shown.context["preview"].version, "seen": shown.context["preview"].seen}
    return web.post(address(kind, record), data, **headers)


def notice(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]


@pytest.mark.parametrize("profile", ["equipe", "cobranca"])
def test_the_route_is_only_for_admin_and_diretoria(login_as, make_member, profile):
    lead = make_lead(make_member("ana"))
    web = login_as(make_member("caio", profile))
    assert web.get(address("lead", lead)).status_code == 403
    assert web.post(address("lead", lead), {"version": lead.version, "seen": "x"}).status_code == 403
    assert Lead.objects.exists()
    assert web.get(reverse("leads")).context["can_delete"] is False

    web = login_as(make_member("bia", "admin"))
    assert web.get(address("lead", lead)).status_code == 200
    assert web.get(reverse("leads")).context["can_delete"] is True


def test_the_dialog_says_all_that_goes(web, dora):
    made = everything(dora)
    html = open_dialog(web, "client", made["client"]).content.decode()
    client, quote, site, project = made["client"], made["quote"], made["site"], made["project"]
    for text in [
        client.cli_code, client.psp_code, "Marina Exemplo", made["lead"].code, quote.code, "Solar 6 kWp",
        site.emp_code, site.obr_code, project.code, made["contact"].code, made["meeting"].code,
        "Ligar para Marina", Installment.objects.get().code, "Valores estimados", "Itens da checklist",
        "Compras de material", "Custos estimados", "Avisos ao cliente", "Atividades", "Observações de projeto",
        "Não dá para desfazer", "histórico", "metas e totais de meses passados", "Arquivar", BUTTON, "Cancelar",
    ]:
        assert text in html, text
    assert Quote.objects.exists(), "opening the dialog deletes nothing"


def test_the_dialog_of_a_quote_says_what_stays(web, dora):
    made = everything(dora)
    html = open_dialog(web, "quote", made["quote"]).content.decode()
    for text in ["Continuam no cadastro", made["contact"].code, made["on_site"].code,
                 f"código de cliente {made['client'].cli_code}", f"código de obra {made['site'].obr_code}"]:
        assert text in html, text


def test_money_registered_shows_why_and_no_button(web, dora):
    made = everything(dora)
    parcela = Installment.objects.get()
    money.register_payment(dora, parcela, parcela.version, value=100, paid_on=made["quote"].closed_on,
                           method="pix")
    shown = open_dialog(web, "quote", made["quote"], status=422)
    html = shown.content.decode()
    assert f"{made['quote'].code}: " in html and "pagamento" in html and BUTTON not in html
    response = confirm(web, "quote", made["quote"], shown)
    assert response.status_code == 422 and BUTTON not in response.content.decode()
    assert Payment.objects.exists() and Quote.objects.exists()


def test_confirming_deletes_and_says_so(web, dora):
    lead = make_lead(dora)
    shown = open_dialog(web, "lead", lead)
    response = confirm(web, "lead", lead, shown, HTTP_HX_CURRENT_URL="http://testserver/leads?q=ex")
    assert notice(response) == {"message": f"Lead {lead.code} excluído definitivamente."}
    assert not Lead.all_objects.exists() and DeletionRecord.objects.count() == 1


@pytest.mark.parametrize("kind, page", [("quote", "quote"), ("client", "quote")])
def test_from_the_page_of_what_is_gone_the_person_goes_to_its_list(web, dora, kind, page):
    made = everything(dora)
    for purchase in made["quote"].purchases.all():
        assert purchase.actual_value is None
    shown = open_dialog(web, kind, made[kind])
    response = confirm(web, kind, made[kind], shown,
                       HTTP_HX_CURRENT_URL=f"http://testserver/orcamentos/{made[page].pk}?aba=checklist")
    assert notice(response)["goto"] == reverse("orcamentos")


def test_a_stale_dialog_is_refused_and_shown_again(web, dora):
    lead = make_lead(dora)
    shown = open_dialog(web, "lead", lead)
    people.update_lead(dora, lead, lead.version, city="Outra Cidade")
    response = confirm(web, "lead", lead, shown)
    assert response.status_code == 422 and STALE in response.content.decode()
    assert response.context["preview"].version == fresh(lead).version
    assert Lead.objects.exists()
    assert notice(confirm(web, "lead", lead, response))


def test_what_no_longer_exists(web):
    assert "não existe mais" in open_dialog(web, "site", 999, status=422).content.decode()
    assert "não existe mais" in open_dialog(web, "site", 10 ** 30, status=422).content.decode()
    assert web.get("/excluir/team/1").status_code == 404


@pytest.mark.parametrize("profile, shown", [("diretoria", True), ("admin", True), ("equipe", False), ("cobranca", False)])
def test_the_screens_offer_deletion_only_to_who_may_delete(login_as, make_member, profile, shown):
    member = make_member("quem", profile)
    lead, prospect = make_lead(member), make_client(member)
    pages = login_as(member)

    for address, target in (("/leads", f"/excluir/lead/{lead.pk}"), ("/prospects", f"/excluir/client/{prospect.pk}"),
                            (f"/prospects/{prospect.pk}", f"/excluir/client/{prospect.pk}")):
        assert (target in pages.get(address).content.decode()) is shown, address

