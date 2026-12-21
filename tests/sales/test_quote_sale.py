"""The sale on the quote page: contract, forma de pagamento, Ganhar and Cancelar venda. One test per rule of
the screen; the rules themselves are in test_services.py and tests/money."""
from datetime import date

import pytest
from django.urls import reverse

from apps.core.templatetags.fmt import money as brl
from apps.money import services as money
from apps.money.models import Installment
from apps.projects.models import Project
from apps.sales import services
from apps.sales.models import LossClass, Status
from tests.sales.test_quote_page import (ana, later, offers, page, prospect, quote, refused, saved,  # noqa: F401
                                         today, url, web)
from tests.sales.test_services import VALUE, act, cancel, fresh, make_site, won

pytestmark = pytest.mark.django_db


@pytest.fixture
def site(prospect):
    return make_site(prospect)


def parcelas(quote):
    return [(p.method, p.value, p.due_date) for p in Installment.objects.filter(quote=quote).order_by("due_date")]


# --- contract ---

def test_the_contract_dialog_records_each_step_and_the_card_says_where_it_is(web, ana, quote):
    address = url("quote_contract", quote)
    assert "a preparar" in page(web, quote) and offers(page(web, quote), "quote_contract", quote)
    steps = [("preparado", {"prepared_on": later(0)}), ("enviado", {"sent_on": later(0)}),
             ("assinado", {"signed_on": later(0)})]
    data = {"model": "Contrato padrão", "link": "https://drive.google.com/contrato"}
    for status, step in steps:
        data.update(step, version=fresh(quote).version)
        assert saved(web.post(address, data)) == "Dados do contrato salvos."
        assert f">{status}</span>" in page(web, quote), status
    stored = fresh(quote)
    assert (stored.contract_model, stored.contract_signed_on, stored.contract_signed_by) == (
        "Contrato padrão", today(), ana)

    assert "não pode ser futura" in refused(web.post(address, {"version": stored.version,
                                                               "signed_on": later(1)}))
    act(services.lose_quote, ana, quote, loss_class=LossClass.PRICE)
    assert not offers(page(web, quote), "quote_contract", quote)
    assert "em andamento" in refused(web.get(address))


# --- forma de pagamento ---

def split_data(quote, **changes):
    return {"version": fresh(quote).version, "rows": "0", "add-method": "boleto", "add-total": "",
            "add-times": "3", "add-first": "2030-01-31", **changes}


def rows_data(quote, *rows, **changes):
    data = {"version": fresh(quote).version, "rows": str(len(rows)), "add-method": "pix", "add-total": "",
            "add-times": "1", "add-first": later(0)}
    for index, (method, value, due, *pk) in enumerate(rows):
        data.update({f"p{index}-method": method, f"p{index}-value": value, f"p{index}-due_date": due,
                     f"p{index}-installment": pk[0] if pk else ""})
    return {**data, **changes}


def test_the_payment_dialog_splits_removes_and_saves_the_parcelas(web, quote):
    address = url("quote_plan", quote)
    assert offers(page(web, quote), "quote_plan", quote)
    html = web.post(address, split_data(quote, step="add")).content.decode()
    # Centavos of the split, month by month from the first date, never past the end of a month.
    for text in ['name="rows" value="3"', 'value="9.500"', "2030-01-31", "2030-02-28", "2030-03-31"]:
        assert text in html, text
    assert not parcelas(quote), "adding only fills the dialog"

    html = web.post(address, rows_data(quote, ("pix", "10.000", "2030-01-10"), ("boleto", "18.500", "2030-02-10"),
                                       remove="0")).content.decode()
    assert 'name="rows" value="1"' in html and 'name="p0-value" value="18.500"' in html

    assert "somam" in refused(web.post(address, rows_data(quote, ("pix", "10.000", later(0)))))
    assert saved(web.post(address, rows_data(quote, ("pix", "10.000", "2030-01-10"),
                                             ("boleto", "18.500", "2030-02-10")))) == "Forma de pagamento salva."
    assert parcelas(quote) == [("pix", 1_000_000, date(2030, 1, 10)), ("boleto", 1_850_000, date(2030, 2, 10))]
    assert f"Pix 1x {brl(1_000_000)} + Boleto 1x {brl(1_850_000)}" in page(web, quote)


def test_saving_with_only_the_split_filled_makes_the_parcelas(web, quote):
    saved(web.post(url("quote_plan", quote), split_data(quote)))
    assert [value for _, value, _ in parcelas(quote)] == [950_000, 950_000, 950_000]


@pytest.mark.parametrize("profile,collects", [("equipe", False), ("admin", False), ("cobranca", True),
                                              ("diretoria", True)])
def test_the_parcelas_of_a_won_quote_are_only_for_who_collects(login_as, make_member, ana, quote, site, profile,
                                                              collects):
    won(ana, quote, site)
    web = login_as(make_member("maria", profile=profile))
    html = page(web, quote)
    assert ("?aba=pagamento" in html) == collects
    assert offers(html, "quote_plan", quote) == collects
    tab = page(web, quote, "pagamento")
    rows = web.get(url("orcamento_linhas", quote, aba="pagamento")).content.decode()
    for seen in [html, tab, rows, page(web, quote, "evolucao")]:
        assert collects or ("Pix 1x" not in seen and "ORC-001/P1" not in seen)
    assert ("ORC-001/P1" in tab and "A vencer" in tab and "Pix 1x" in tab) == collects
    if not collects:
        html = refused(web.get(url("quote_plan", quote)))
        assert "só Cobrança e Diretoria" in html and "ORC-001/P1" not in html


# --- Ganhar ---

def win_data(quote, site, **changes):
    return {"version": fresh(quote).version, "closed_value": "27.000", "site": site.pk if site else "",
            "technical_responsible": quote.responsible_id, "signed_on": later(0), "method": "pix", "times": "2",
            "first": later(0), **changes}


def test_the_win_dialog_shows_what_is_missing_and_takes_it_all_at_once(web, ana, quote, site):
    address = url("quote_win", quote)
    assert offers(page(web, quote), "quote_win", quote)
    html = web.get(address).content.decode()
    for text in ['name="closed_value"', 'name="signed_on"', 'name="method"', ">falta</span>", "PSP-001"]:
        assert text in html, text

    # One thing still missing: nothing of what was filled there is kept.
    assert "o contrato assinado" in refused(web.post(address, win_data(quote, site, signed_on="")))
    assert "a forma de pagamento" in refused(web.post(address, win_data(quote, site, method="")))
    stored = fresh(quote)
    assert (stored.value, stored.contract_signed_on, parcelas(quote)) == (VALUE, None, [])

    # The closed value is not the estimated one: it is stored first, and the parcelas add up to it.
    message = saved(web.post(address, win_data(quote, site)))
    assert message == ("Ganho! ORC-001 gerou o projeto OBR-001-PRO-01. EMP-001 virou a obra OBR-001. "
                       "PSP-001 agora também é CLI-001.")
    stored = fresh(quote)
    assert (stored.status, stored.value, stored.site, stored.contract_signed_on) == (
        Status.WON, 2_700_000, site, today())
    assert [value for _, value, _ in parcelas(quote)] == [1_350_000, 1_350_000]
    assert "OBR-001-PRO-01" in page(web, quote) and not offers(page(web, quote), "quote_win", quote)


def test_a_double_tap_on_ganhar_gives_one_project(web, quote, site):
    data = win_data(quote, site)
    saved(web.post(url("quote_win", quote), data))
    assert "já foi ganho" in refused(web.post(url("quote_win", quote), data))
    assert Project.objects.count() == 1


def test_without_an_empreendimento_the_win_dialog_says_so_and_links_to_the_list(web, quote):
    html = web.get(url("quote_win", quote)).content.decode()
    assert "não tem empreendimento" in html and f'href="{reverse("empreendimentos")}"' in html
    assert 'name="closed_value"' not in html


def test_who_cannot_change_the_parcelas_is_told_so_by_the_win_dialog(web, ana, make_member, quote, site):
    chefe = make_member("chefe", "diretoria")
    won(ana, quote, site)
    installment = Installment.objects.get()
    money.record_billing(chefe, installment, installment.version, billed_on=today())
    cancel(chefe, quote)
    act(services.reopen_quote, ana, quote, responsible=ana)
    html = web.get(url("quote_win", quote)).content.decode()
    assert 'name="method"' not in html and "só Cobrança e Diretoria" in html


# --- Cancelar venda ---

@pytest.mark.parametrize("profile,may", [("equipe", False), ("cobranca", False), ("admin", True),
                                         ("diretoria", True)])
def test_only_admin_and_diretoria_cancel_a_sale(login_as, make_member, ana, quote, site, profile, may):
    won(ana, quote, site)
    web = login_as(make_member("maria", profile=profile))
    address = url("quote_cancel_sale", quote)
    assert offers(page(web, quote), "quote_cancel_sale", quote) == may
    data = {"version": fresh(quote).version, "reason": "Ganho marcado por engano"}
    if not may:
        for response in (web.get(address), web.post(address, data)):
            assert "Só Admin e Diretoria" in refused(response)
        assert fresh(quote).status == Status.WON
        return
    html = web.get(address).content.decode()
    for text in ["OBR-001-PRO-01", "arquivado", "parcelas deixam de ser cobradas", "Nada é apagado"]:
        assert text in html, text
    assert "motivo" in refused(web.post(address, {**data, "reason": " "})).lower()
    assert saved(web.post(address, data)) == "Venda ORC-001 cancelada."
    assert (fresh(quote).status, Project.objects.count()) == (Status.CANCELLED, 0)
    assert "Ganho marcado por engano" in page(web, quote)


# --- review findings ---

def test_the_forma_starts_blank_and_nothing_is_saved_without_choosing_it(web, quote):
    address = url("quote_plan", quote)
    assert 'value="pix" selected' not in web.get(address).content.decode()
    for step in ({}, {"step": "add"}):
        assert "Escolha a forma de pagamento" in refused(web.post(address, split_data(quote, **{"add-method": ""}, **step)))
    assert not parcelas(quote)


def test_a_forma_chosen_on_ganhar_replaces_parcelas_that_already_add_up(web, quote, site):
    saved(web.post(url("quote_plan", quote), split_data(quote)))
    saved(web.post(url("quote_win", quote), win_data(quote, site, closed_value="28.500", method="pix", times="1")))
    assert [(method, value) for method, value, _ in parcelas(quote)] == [("pix", 2_850_000)]


def test_correcting_the_value_on_ganhar_accepts_a_responsible_who_left(web, make_member, ana, quote, site):
    bia = make_member("bia")
    act(services.update_quote, ana, quote, responsible=bia)
    bia.active = False
    bia.save()
    saved(web.post(url("quote_win", quote), win_data(quote, site, technical_responsible=ana.pk)))
    assert (fresh(quote).status, fresh(quote).value) == (Status.WON, 2_700_000)
