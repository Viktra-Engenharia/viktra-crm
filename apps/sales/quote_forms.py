"""The forms of the quote page. They only turn text into values; the rules are in services.py."""
import re
from datetime import timedelta

from django import forms
from django.db.models import Q
from django.utils import timezone

from apps.core.models import TeamMember
from apps.core.templatetags.fmt import money
from apps.sales.catalogs import SECTOR_TYPES, Origin, ServiceType
from apps.sales.models import LossClass, Priority, Stage, Status, Temperature
from apps.sales.services import SENT_DATE_MISSING
from apps.sites.models import Site

# Reais as typed here: "10000", "10.000" or "10.000,50".
TYPED_MONEY = re.compile(r"(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?", re.ASCII)
DAYS_FROZEN = 30
CHOOSE = ("", "— escolha —")


class MoneyField(forms.CharField):
    """Text in reais to integer centavos; empty is 0."""

    widget = forms.TextInput(attrs={"inputmode": "decimal", "autocomplete": "off"})

    def __init__(self, **kwargs):
        super().__init__(max_length=20, **kwargs)

    @staticmethod
    def typed(cents):
        return money(cents).removeprefix("R$\xa0").removesuffix(",00") if cents else ""

    def clean(self, value):
        value = super().clean(value).removeprefix("R$").strip()
        if not value:
            return 0
        found = TYPED_MONEY.fullmatch(value)
        if not found:
            raise forms.ValidationError("Escreva o valor em reais, assim: 10000 ou 10.000,50.")
        return int(found[1].replace(".", "")) * 100 + int(found[2] or 0)


class _SiteField(forms.ModelChoiceField):
    def label_from_instance(self, site):
        return f"{site.obr_code or site.emp_code} · {site.address}, {site.city}"


def _date(label, **options):
    return forms.DateField(label=label, widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"),
                           **options)


def _text(label, placeholder, **options):
    return forms.CharField(label=label, max_length=200, widget=forms.TextInput(
        attrs={"placeholder": placeholder}), **options)


def _link(label, **options):
    return forms.CharField(label=label, max_length=500, widget=forms.TextInput(
        attrs={"type": "url", "placeholder": "https://drive.google.com/…"}), **options)


def _temperature():
    return forms.ChoiceField(label="Temperatura", choices=[CHOOSE, *Temperature.choices], required=False)


def _strategy():
    return forms.CharField(label="Estratégia de fechamento (opcional)", required=False, widget=forms.Textarea(
        attrs={"rows": 3, "placeholder": "Ex.: cliente aprovou a solução e espera a condição de pagamento"}))


class QuoteForm(forms.Form):
    """"Editar dados". The sector comes with the type."""

    title = forms.CharField(label="Título", max_length=120)
    service_type = forms.ChoiceField(label="Setor e tipo", choices=[
        (sector.label, [(kind.value, kind.label) for kind in kinds]) for sector, kinds in SECTOR_TYPES.items()])
    value = MoneyField(label="Valor (R$)", required=False)
    priority = forms.ChoiceField(label="Prioridade (para a Viktra)", choices=Priority.choices)
    stage = forms.ChoiceField(label="Etapa", choices=Stage.choices)
    temperature = _temperature()
    sent_on = _date("Enviado ao cliente em", required=False)
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(), empty_label=None)
    site = _SiteField(label="Local (empreendimento ou obra)", queryset=Site.objects.none(), required=False,
                      empty_label="A definir")
    origin = forms.ChoiceField(label="Origem", choices=Origin.choices)
    drive_link = _link("Link do orçamento no Drive (opcional)", required=False)
    strategy = _strategy()

    def __init__(self, data=None, *, quote, **kwargs):
        kept = ("title", "service_type", "priority", "stage", "temperature", "origin", "drive_link", "strategy")
        kwargs["initial"] = {
            **{name: getattr(quote, name) for name in kept}, "value": MoneyField.typed(quote.value),
            "sent_on": quote.sent_on or timezone.localdate(), "responsible": quote.responsible_id,
            "site": quote.site_id}
        super().__init__(data, **kwargs)
        # Someone who has left, or an archived place, may stay on the quote.
        self.fields["responsible"].queryset = TeamMember.objects.filter(
            Q(active=True) | Q(pk=quote.responsible_id))
        self.fields["site"].queryset = Site.all_objects.filter(
            Q(client_id=quote.client_id, archived_at=None) | Q(pk=quote.site_id)).order_by("pk")
        if quote.status == Status.WON:  # the project was born from these
            for name in ("service_type", "value", "site"):
                self.fields[name].disabled = True

    def changes(self):
        chosen = ServiceType(self.cleaned_data["service_type"])
        sector = next(sector for sector, kinds in SECTOR_TYPES.items() if chosen in kinds)
        return {**self.cleaned_data, "sector": sector}


class DriveForm(forms.Form):
    """"+ Link do Drive" and "Atualizar orçamento". The sending is asked while the quote is out of Em negociação;
    one already sent keeps its date."""

    drive_link = _link("Link do orçamento no Drive")
    value = MoneyField(label="Valor (R$)")

    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"drive_link": quote.drive_link, "value": MoneyField.typed(quote.value),
                             "sent": True, "sent_on": timezone.localdate()}
        super().__init__(data, **kwargs)
        self.sent_on = quote.sent_on
        if quote.sent_on is None or quote.stage != Stage.NEGOTIATING:
            self.fields["sent"] = forms.BooleanField(label="Já foi enviado ao cliente", required=False)
            self.fields["temperature"] = _temperature()
        if quote.sent_on is None:
            self.fields["sent_on"] = _date("Enviado ao cliente em", required=False)

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("sent") and "sent_on" in cleaned and not cleaned["sent_on"]:
            self.add_error("sent_on", SENT_DATE_MISSING)
        return cleaned

    def changes(self):
        data = self.cleaned_data
        sent = data.get("sent")
        return {"drive_link": data["drive_link"], "value": data["value"],
                "sent_on": (self.sent_on or data["sent_on"]) if sent else None,
                "temperature": data["temperature"] if sent else ""}


class _ActionForm(forms.Form):
    """The dialogs below take the quote and hand their fields to the service as they are."""

    def __init__(self, data=None, *, quote, **kwargs):
        super().__init__(data, **kwargs)

    def changes(self):
        return self.cleaned_data


class StrategyForm(_ActionForm):
    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"temperature": quote.temperature, "strategy": quote.strategy}
        super().__init__(data, quote=quote, **kwargs)
        if quote.stage == Stage.NEGOTIATING:
            self.fields["temperature"] = _temperature()
        self.fields["strategy"] = _strategy()


class ArchiveForm(forms.Form):
    # Not required here: the service says in words that the reason is missing.
    reason = forms.CharField(label="Motivo", max_length=200, required=False, widget=forms.TextInput(
        attrs={"required": True, "placeholder": "Ex.: cadastro duplicado"}))


class FreezeForm(_ActionForm):
    resume_on = _date("Retomar em")
    note = _text("Motivo (opcional)", "Ex.: retomar em janeiro", required=False)

    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"resume_on": timezone.localdate() + timedelta(days=DAYS_FROZEN)}
        super().__init__(data, quote=quote, **kwargs)


class LoseForm(_ActionForm):
    loss_class = forms.ChoiceField(label="Classificação da perda", choices=[CHOOSE, *LossClass.choices])
    note = _text("Detalhe (opcional)", "Ex.: fechou com outra empresa", required=False)
    resume_on = _date("Tentar de novo em (opcional)", required=False)


class ReopenForm(_ActionForm):
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(),
                                         empty_label=CHOOSE[1])

    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"responsible": quote.responsible_id, "temperature": quote.temperature}
        super().__init__(data, quote=quote, **kwargs)
        self.fields["responsible"].queryset = TeamMember.objects.filter(active=True)
        if quote.stage == Stage.NEGOTIATING:
            self.fields["temperature"] = _temperature()


class ItemForm(forms.Form):
    name = forms.CharField(label="Item", max_length=120, widget=forms.TextInput(
        attrs={"placeholder": "Ex.: laudo do telhado"}))


class ChecklistTemplateForm(forms.Form):
    items = forms.CharField(label="Itens, um por linha", required=False, widget=forms.Textarea(attrs={"rows": 8}))
