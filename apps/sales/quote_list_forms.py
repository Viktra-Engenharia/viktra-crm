"""The dialogs of the Orçamentos screen. They only turn text into values; the rules are in services.py."""
from django import forms
from django.urls import reverse
from django.utils import timezone

from apps.core.models import TeamMember
from apps.core.screens import as_id
from apps.people.models import Client
from apps.sales.catalogs import SECTOR_TYPES
from apps.sales.models import Priority, Stage, Temperature
from apps.sales.quote_forms import MoneyField
from apps.sites.models import Site

TEMPERATURES = [("", "— escolha —"), *Temperature.choices]


def _sent_on():
    return forms.DateField(label="Enviado ao cliente em", required=False, initial=timezone.localdate,
                           widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"))


def _not_after_today(form):
    """The date picker stops at today; the server checks again (system design §4.2)."""
    if "sent_on" in form.fields:
        form.fields["sent_on"].widget.attrs["max"] = timezone.localdate().isoformat()


class MoveForm(forms.Form):
    stage = forms.ChoiceField(label="Etapa", choices=Stage.choices)
    temperature = forms.ChoiceField(label="Temperatura (interesse do cliente)", choices=TEMPERATURES,
                                    required=False)
    sent_on = _sent_on()

    def __init__(self, data=None, *, quote, **kwargs):
        super().__init__(data, **kwargs)
        if quote.sent_on:  # already sent: not asked again nor counted again
            del self.fields["sent_on"]
        _not_after_today(self)


class QuoteForm(forms.Form):
    client = forms.ModelChoiceField(label="Prospect ou cliente", queryset=Client.objects.none(),
                                    empty_label="— escolha —", widget=forms.Select(attrs={"data-search": True}))
    site = forms.ModelChoiceField(label="Local (empreendimento ou obra)", queryset=Site.objects.none(),
                                  required=False, empty_label="— a definir —",
                                  widget=forms.Select(attrs={"data-search": True}))
    title = forms.CharField(label="Título", max_length=120,
                            widget=forms.TextInput(attrs={"placeholder": "Ex.: Solar 8 kWp residência"}))
    # One field for the pair: the types already come grouped by their setor.
    service = forms.ChoiceField(label="Setor e tipo", choices=[("", "— escolha —"), *(
        (sector.label, [(kind.value, kind.label) for kind in kinds]) for sector, kinds in SECTOR_TYPES.items())])
    stage = forms.ChoiceField(label="Etapa", choices=Stage.choices, initial=Stage.NEW)
    priority = forms.ChoiceField(label="Prioridade (para a Viktra)", choices=Priority.choices,
                                 initial=Priority.MEDIUM)
    temperature = forms.ChoiceField(label="Temperatura (interesse do cliente)", choices=TEMPERATURES,
                                    required=False)
    sent_on = _sent_on()
    value = MoneyField(label="Valor (R$)", required=False, widget=forms.TextInput(
        attrs={"inputmode": "decimal", "autocomplete": "off", "placeholder": "estimado, até enviar"}))
    drive_link = forms.CharField(label="Link do orçamento no Drive (opcional)", max_length=500, required=False,
                                 widget=forms.TextInput(attrs={"type": "url",
                                                               "placeholder": "https://drive.google.com/…"}))
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(), empty_label=None)
    strategy = forms.CharField(label="Estratégia de fechamento (opcional)", required=False,
                               widget=forms.Textarea(attrs={"rows": 2}))

    def __init__(self, data=None, *, lead=None, **kwargs):
        super().__init__(data, **kwargs)
        self.fields["responsible"].queryset = TeamMember.objects.filter(active=True)
        _not_after_today(self)
        if lead is not None:  # a lead has no prospect to choose nor places yet
            del self.fields["client"], self.fields["site"]
            return
        # Choosing who it is for brings their places (templates/sales/_quote_sites.html).
        self.fields["client"].widget.attrs.update({
            "hx-get": reverse("quote_new_sites"), "hx-target": "#quote-site", "hx-trigger": "change"})
        self.fields["client"].queryset = Client.objects.order_by("name", "pk")
        self.fields["client"].label_from_instance = lambda c: f"{c.name} · {c.cli_code or c.psp_code}"
        self.chosen = Client.objects.filter(pk=as_id(self["client"].value())).first()
        if self.chosen:
            self.fields["site"].queryset = Site.objects.filter(client=self.chosen)
            if self.chosen.responsible.active:  # the new quote starts with who looks after the prospect
                self.initial["responsible"] = self.chosen.responsible_id
