"""The estimated values of a quote: several, one of them the favourite, which is Quote.value."""
import pytest
from django.urls import reverse

from apps.core.audit import StaleObject
from apps.core.templatetags.fmt import money as brl
from apps.sales import services
from apps.sales.models import LossClass, QuoteValue, Status
from apps.sales.services import SalesError
from tests.sales.test_quote_page import (ana, offers, page, prospect, quote, refused, saved,  # noqa: F401
                                         url, web)
from tests.sales.test_services import VALUE, act, cancel, fresh, make_site, new_quote, today

pytestmark = pytest.mark.django_db

OTHER = 4_100_000
DIALOGS = ["estimate_edit", "estimate_favorite", "estimate_remove"]


def add(actor, quote, value=OTHER, label=""):
    return act(services.add_estimate, actor, quote, value=value, label=label)


def rows(quote):
    return [(e.label, e.value, e.favorite) for e in QuoteValue.objects.filter(quote=quote)]


def stored(estimate):
    return QuoteValue.all_objects.get(pk=estimate.pk)


# --- the rules ---

def test_the_first_value_added_keeps_the_current_one_as_the_favourite(ana, quote):
    add(ana, quote, label=" Com bateria ")
    assert rows(quote) == [("", VALUE, True), ("Com bateria", OTHER, False)]
    assert (fresh(quote).value, fresh(quote).version) == (VALUE, quote.version + 1)


def test_on_a_quote_without_value_the_first_one_is_the_favourite(ana, prospect):
    quote = new_quote(ana, client=prospect, value=0)
    add(ana, quote)
    assert rows(quote) == [("", OTHER, True)]
    assert fresh(quote).value == OTHER
    with pytest.raises(SalesError, match="maior que zero"):
        add(ana, quote, value=0)


def test_the_quote_value_is_the_favourite_one(ana, quote):
    other = add(ana, quote)
    first = QuoteValue.objects.get(quote=quote, favorite=True)
    act(services.set_favorite_estimate, ana, quote, other)
    assert (fresh(quote).value, [favorite for _, _, favorite in rows(quote)]) == (OTHER, [False, True])
    act(services.update_estimate, ana, quote, other, value=5_000_000, label="Maior")
    assert fresh(quote).value == 5_000_000
    act(services.update_estimate, ana, quote, first, value=100_000, label="Menor")
    assert fresh(quote).value == 5_000_000


def test_a_value_typed_on_the_quote_changes_the_favourite_one(ana, quote):
    add(ana, quote)
    act(services.update_quote, ana, quote, value=3_000_000)
    assert rows(quote) == [("", 3_000_000, True), ("", OTHER, False)]
    act(services.record_drive_file, ana, quote, drive_link="https://drive.google.com/x", value=3_500_000)
    assert rows(quote)[0] == ("", 3_500_000, True)
    with pytest.raises(SalesError, match="valores estimados"):
        act(services.update_quote, ana, quote, value=0)
    with pytest.raises(SalesError, match="valores estimados"):
        act(services.record_drive_file, ana, quote, drive_link="https://drive.google.com/x", value=0)
    assert (fresh(quote).value, rows(quote)[0]) == (3_500_000, ("", 3_500_000, True))


def test_the_favourite_is_removed_only_when_it_is_the_last(ana, quote):
    other = add(ana, quote)
    favorite = QuoteValue.objects.get(quote=quote, favorite=True)
    with pytest.raises(SalesError, match="Marque outro valor como favorito antes."):
        act(services.remove_estimate, ana, quote, favorite)
    act(services.remove_estimate, ana, quote, other)
    assert stored(other).is_archived and fresh(quote).value == VALUE
    act(services.remove_estimate, ana, quote, favorite)
    assert rows(quote) == [] and fresh(quote).value == VALUE
    assert QuoteValue.all_objects.count() == 2
    with pytest.raises(SalesError, match="removido"):
        act(services.set_favorite_estimate, ana, quote, other)


def test_an_estimate_of_another_quote_or_an_old_page_is_refused(ana, prospect, quote):
    other = add(ana, quote)
    second = new_quote(ana, client=prospect)
    with pytest.raises(SalesError):
        act(services.set_favorite_estimate, ana, second, other)
    with pytest.raises(StaleObject):
        services.add_estimate(ana, quote, quote.version, value=OTHER)
    assert len(rows(quote)) == 2


def estimate_calls(actor, quote, estimate):
    yield lambda: add(actor, quote)
    yield lambda: act(services.set_favorite_estimate, actor, quote, estimate)
    yield lambda: act(services.update_estimate, actor, quote, estimate, value=1, label="")
    yield lambda: act(services.remove_estimate, actor, quote, estimate)


def test_won_keeps_the_values_and_cancelled_reopens_on_the_favourite_one(ana, make_member, quote, prospect):
    other = add(ana, quote)
    chefe = make_member("chefe", "diretoria")
    act(services.set_favorite_estimate, ana, quote, other)
    before = rows(quote)
    act(services.win_filling_in, ana, quote, closed_value=VALUE, site=make_site(prospect), signed_on=today(),
        plan=("pix", 1, today()))
    assert (fresh(quote).value, rows(quote)) == (VALUE, before)
    for call in estimate_calls(ana, quote, other):
        with pytest.raises(SalesError, match="ganho"):
            call()

    cancel(chefe, quote)
    act(services.update_quote, ana, quote, value=VALUE + 7_000)
    assert rows(quote) == before
    for call in estimate_calls(ana, quote, other):
        with pytest.raises(SalesError, match="cancelado"):
            call()
    act(services.reopen_quote, ana, quote, responsible=ana)
    assert (fresh(quote).status, fresh(quote).value) == (Status.OPEN, OTHER)

    act(services.archive_quote, ana, quote, reason="teste")
    for call in estimate_calls(ana, quote, other):
        with pytest.raises(SalesError, match="arquivado"):
            call()


# --- the quote page ---

def estimates_url(route, record):
    return reverse(route, args=[record.pk])


def test_the_card_lists_the_values_and_stars_the_favourite(web, ana, quote):
    html = page(web, quote)
    assert "Valores estimados" in html and offers(html, "estimate_add", quote) and "Favoritar" not in html
    other = add(ana, quote, label="Com bateria")
    html = page(web, quote)
    for text in ["Valor 1", "Com bateria", brl(OTHER), 'aria-label="Favorito"', "Favoritar Com bateria",
                 "Editar Valor 1", "Remover Valor 1"]:
        assert text in html, text
    assert "Favoritar Valor 1" not in html
    assert all(offers(html, route, other) for route in DIALOGS)


def test_the_dialogs_add_favourite_edit_and_remove(web, ana, quote):
    address = url("estimate_add", quote)
    assert "entra na lista como favorito" in web.get(address).content.decode()
    data = {"version": quote.version, "label": "Com bateria", "value": "41.000"}
    assert saved(web.post(address, data)) == "Valor adicionado."
    assert "Outra pessoa alterou" in refused(web.post(address, data))
    assert "maior que zero" in refused(web.post(address, {"version": fresh(quote).version, "value": ""}))

    other = QuoteValue.objects.get(label="Com bateria")
    address = estimates_url("estimate_favorite", other)
    assert web.get(address).status_code == 405
    assert "Outra pessoa alterou" in refused(web.post(address, {"version": quote.version}))
    assert saved(web.post(address, {"version": fresh(quote).version})) == "Valor favorito alterado."
    assert fresh(quote).value == OTHER

    address = estimates_url("estimate_edit", other)
    assert 'value="41.000"' in web.get(address).content.decode()
    data = {"version": fresh(quote).version, "label": "Com bateria", "value": "42.000"}
    assert saved(web.post(address, data)) == "Valor salvo."
    assert fresh(quote).value == 4_200_000

    assert "Marque outro valor" in refused(web.get(estimates_url("estimate_remove", other)))
    first = QuoteValue.objects.get(quote=quote, favorite=False)
    address = estimates_url("estimate_remove", first)
    assert "Valor 1" in web.get(address).content.decode()
    assert saved(web.post(address, {"version": fresh(quote).version})) == "Valor removido."
    assert "removido" in refused(web.get(estimates_url("estimate_edit", first)))


def test_a_closed_quote_shows_the_values_without_buttons(web, ana, quote):
    other = add(ana, quote)
    act(services.lose_quote, ana, quote, loss_class=LossClass.PRICE)
    assert offers(page(web, quote), "estimate_add", quote)  # only won, cancelled and archived are read only
    act(services.archive_quote, ana, quote, reason="teste")
    html = page(web, quote)
    assert brl(OTHER) in html and not offers(html, "estimate_add", quote)
    assert not any(offers(html, route, other) for route in DIALOGS)
    assert "arquivado" in refused(web.get(url("estimate_add", quote)))
    assert "arquivado" in refused(web.post(estimates_url("estimate_favorite", other),
                                           {"version": fresh(quote).version}))


def test_the_win_dialog_shows_the_values_as_a_hint(web, ana, quote, prospect):
    make_site(prospect)
    assert "Valores estimados" not in web.get(url("quote_win", quote)).content.decode()
    add(ana, quote, label="Com bateria")
    html = web.get(url("quote_win", quote)).content.decode()
    assert "Valores estimados" in html and f"Com bateria {brl(OTHER)}" in html


def test_signed_out_gets_no_estimate_dialog(client, ana, quote):
    other = add(ana, quote)
    addresses = [url("estimate_add", quote)] + [estimates_url(route, other) for route in DIALOGS]
    for address in addresses:
        for response in (client.get(address), client.post(address, {"version": 1})):
            assert response.status_code == 302 and response.url.startswith(reverse("login")), address
    assert len(rows(quote)) == 2
