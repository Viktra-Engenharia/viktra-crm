"""The pieces every screen shares (apps/core/screens.py and templates/ui)."""
from django import forms
from django.template.loader import render_to_string
from django.test import RequestFactory
from django.utils import timezone

from apps.core.screens import history_rows, posted_version
from apps.money.models import QuoteCost
from tests.projects.factories import make_won_quote


def changes(record, fields):
    return {row["field"]: (row["before"], row["after"]) for row in history_rows(record, fields)}


def test_history_shows_centavos_as_money(make_member):
    quote = make_won_quote(make_member("ana"), value=1_234_567)
    quote.value = 5
    quote.save()
    assert changes(quote, ["value"])["Valor"] == ("R$\xa012.345,67", "R$\xa00,05")


def test_history_shows_booleans_as_sim_and_nao(make_member):
    ana = make_member("ana")
    cost = QuoteCost.objects.create(quote=make_won_quote(ana))
    cost.purchases_done, cost.purchases_done_on, cost.purchases_done_by = True, timezone.localdate(), ana
    cost.save()
    assert changes(cost, ["purchases_done"])["Compras concluídas"] == ("não", "sim")


def test_a_forged_version_is_no_version():
    assert posted_version(RequestFactory().post("/", {"version": "²"})) == 0


class CrossFieldForm(forms.Form):
    name = forms.CharField(required=False)

    def clean(self):
        raise forms.ValidationError("As datas não combinam.")


def dialog_form(url, form=None):
    return render_to_string("ui/dialog_form.html", {"title": "Teste", "form": form},
                            request=RequestFactory().get(url))


def test_dialog_form_shows_the_errors_of_no_single_field():
    form = CrossFieldForm({})
    assert not form.is_valid()
    html = dialog_form("/x", form)
    assert "As datas não combinam." in html
    assert "Confira os campos marcados." not in html


def test_dialog_form_posts_back_with_the_query_string():
    html = dialog_form("/x?quote=3&tab=a")
    assert 'action="/x?quote=3&amp;tab=a"' in html
    assert 'hx-post="/x?quote=3&amp;tab=a"' in html
