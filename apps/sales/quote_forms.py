"""The forms of the quote page. They only turn text into values; the rules are in services.py."""
import re
from datetime import timedelta

from django import forms
from django.db.models import Q
from django.utils import timezone

from apps.core.models import TeamMember
from apps.core.richtext import RichTextArea, RichTextField
from apps.core.screens import as_id
from apps.core.templatetags.fmt import money
from apps.money import services as money_services
from apps.money.models import Installment, PaymentMethod
from apps.projects.models import Project
from apps.sales.catalogs import SECTOR_TYPES, Origin, ServiceType
from apps.sales.models import LossClass, Priority, Stage, Status, Temperature
from apps.sales.services import SENT_DATE_MISSING, estimates_of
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
    return RichTextField(label="Estratégia de fechamento (opcional)", required=False, widget=RichTextArea(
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
                      empty_label="A definir", widget=forms.Select(attrs={"data-search": True}))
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


class ConfirmForm(_ActionForm):
    """A dialog with no fields: its note says what "confirmar" does."""


class EstimateForm(_ActionForm):
    label = forms.CharField(label="Descrição (opcional)", max_length=80, required=False, widget=forms.TextInput(
        attrs={"placeholder": "Ex.: com bateria"}))
    # Not required here: the service says in words that the value is missing.
    value = MoneyField(label="Valor (R$)", required=False)

    def __init__(self, data=None, *, quote, estimate=None, **kwargs):
        if estimate:
            estimate.refresh_from_db()  # after STALE the dialog shows what is stored
            kwargs["initial"] = {"label": estimate.label, "value": MoneyField.typed(estimate.value)}
        super().__init__(data, quote=quote, **kwargs)


class StrategyForm(_ActionForm):
    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"temperature": quote.temperature, "strategy": quote.strategy}
        super().__init__(data, quote=quote, **kwargs)
        if quote.stage == Stage.NEGOTIATING:
            self.fields["temperature"] = _temperature()
        self.fields["strategy"] = _strategy()


class RatingForm(_ActionForm):
    """What the tags of the page and of the list open. The temperature only exists in Em negociação."""

    priority = forms.ChoiceField(label="Prioridade (para a Viktra)", choices=Priority.choices)

    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"priority": quote.priority, "temperature": quote.temperature}
        super().__init__(data, quote=quote, **kwargs)
        if quote.stage == Stage.NEGOTIATING:
            self.fields["temperature"] = _temperature()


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


# --- the sale: contract, forma de pagamento, Ganhar and Cancelar venda ---

class ContractForm(_ActionForm):
    model = forms.CharField(label="Modelo do contrato", max_length=120, required=False, widget=forms.TextInput(
        attrs={"placeholder": "Ex.: contrato padrão de instalação"}))
    link = forms.CharField(label="Link do contrato (opcional)", max_length=500, required=False,
                           widget=forms.TextInput(attrs={"type": "url", "placeholder": "https://…"}))
    prepared_on = _date("Preparado em", required=False)
    sent_on = _date("Enviado em", required=False)
    signed_on = _date("Assinado em", required=False)

    def __init__(self, data=None, *, quote, **kwargs):
        kwargs["initial"] = {"model": quote.contract_model, "link": quote.contract_link,
                             "prepared_on": quote.contract_prepared_on, "sent_on": quote.contract_sent_on,
                             "signed_on": quote.contract_signed_on}
        super().__init__(data, quote=quote, **kwargs)


class PlanRowForm(forms.Form):
    """One parcela in the forma de pagamento dialog."""

    installment = forms.IntegerField(required=False, widget=forms.HiddenInput)
    method = forms.ChoiceField(label="Forma", choices=PaymentMethod.choices)
    value = MoneyField(label="Valor (R$)")
    due_date = _date("Vencimento")


def _times(**options):
    return forms.IntegerField(label="Em quantas vezes", required=False, min_value=1,
                              max_value=money_services.MAX_INSTALLMENTS, **options)


def _first_due():
    return timezone.localdate() + timedelta(days=DAYS_FROZEN)


class SplitForm(forms.Form):
    """"Adicionar": a value split into monthly parcelas of one forma."""

    method = forms.ChoiceField(label="Forma", required=False, choices=[CHOOSE, *PaymentMethod.choices])
    total = MoneyField(label="Valor total (R$)", required=False)
    times = _times()
    first = _date("Primeiro vencimento")


class PlanForm:
    """The parcelas being typed and the split that adds more. Nothing is saved before "Salvar".

    A row is {installment, method, value in centavos, due_date}.
    """

    non_field_errors = ()

    def __init__(self, data=None, *, quote, rows=()):
        self.quote = quote
        if data is None:
            self.rows = [PlanRowForm(initial={**row, "value": MoneyField.typed(row["value"])}, prefix=f"p{index}")
                         for index, row in enumerate(rows)]
            self.total = sum(row["value"] for row in rows)
        else:
            count = min(as_id(data.get("rows")) or 0, money_services.MAX_INSTALLMENTS)
            self.rows = [PlanRowForm(data, prefix=f"p{index}") for index in range(count)]
            for row in self.rows:
                row.is_valid()  # fills cleaned_data with the fields that are right
            self.total = sum(row.cleaned_data.get("value", 0) for row in self.rows)
        self.missing = max(0, quote.value - self.total)
        self.over = max(0, self.total - quote.value)
        self.split = SplitForm(data, prefix="add", initial={
            "total": MoneyField.typed(self.missing), "times": 1, "first": _first_due()})

    @classmethod
    def of(cls, quote, installments):
        return cls(quote=quote, rows=[{"installment": p.pk, "method": p.method, "value": p.value,
                                       "due_date": p.due_date} for p in installments])

    @property
    def errors(self):
        return {form.add_prefix(name): error for form in (*self.rows, self.split) if form.is_bound
                for name, error in form.errors.items()}

    def _typed(self, without=None):
        """The rows typed, but one; None when some field of them is wrong."""
        kept = [row for index, row in enumerate(self.rows) if index != without]
        return [dict(row.cleaned_data) for row in kept] if all([row.is_valid() for row in kept]) else None

    def _added(self):
        """The rows of the split; None when some field of it is wrong. MoneyError when it cannot be done."""
        if not self.split.is_valid():
            return None
        data = self.split.cleaned_data
        total = data["total"] or self.missing
        if not total:
            raise money_services.MoneyError("As parcelas já somam o valor do orçamento.")
        if not data["method"]:
            raise money_services.MoneyError("Escolha a forma de pagamento.")
        return [{"installment": None, "method": p.method, "value": p.value, "due_date": p.due_date}
                for p in money_services.split_plan(data["method"], total, data["times"] or 1, data["first"])]

    def adding(self):
        """The dialog after "Adicionar"."""
        rows = self._typed()
        added = None if rows is None else self._added()
        if added is None:
            return self
        if len(rows) + len(added) > money_services.MAX_INSTALLMENTS:
            raise money_services.MoneyError(
                f"A forma de pagamento pode ter até {money_services.MAX_INSTALLMENTS} parcelas.")
        return PlanForm(quote=self.quote, rows=rows + added)

    def removing(self, index):
        rows = self._typed(without=index)
        return self if rows is None else PlanForm(quote=self.quote, rows=rows)

    def to_save(self, current):
        """What goes to save_payment_plan; None when some field is wrong.

        With nothing listed and nothing stored there is nothing to remove, so "Salvar" takes the split as filled.
        """
        rows = self._typed()
        if rows == [] and not current:
            rows = self._added()
        if rows is None:
            return None
        known = {p.pk: p for p in current}
        return [money_services.InstallmentInput(
            row["method"], row["value"], row["due_date"],
            known.get(row["installment"]) or (Installment(pk=row["installment"]) if row["installment"] else None))
            for row in rows]


class _TechnicalField(forms.ModelChoiceField):
    def label_from_instance(self, member):
        return member.name


def places_of(quote):
    return Site.all_objects.filter(client_id=quote.client_id, archived_at=None).order_by("pk")


class WinForm(forms.Form):
    """"Ganhar": the closed value, the place and whatever is still missing."""

    closed_value = MoneyField(label="Valor fechado (R$)", required=False)
    site = _SiteField(label="Local do serviço", queryset=Site.objects.none(), required=False, empty_label=CHOOSE[1],
                      widget=forms.Select(attrs={"data-search": True}))
    technical_responsible = _TechnicalField(label="Responsável técnico do projeto",
                                            queryset=TeamMember.objects.none(), empty_label=CHOOSE[1])

    def __init__(self, data=None, *, quote, member, **kwargs):
        places = places_of(quote)
        only = places[0].pk if len(places) == 1 else None
        kwargs["initial"] = {"closed_value": MoneyField.typed(quote.value), "site": quote.site_id or only,
                             "technical_responsible": quote.responsible_id if quote.responsible.active else None}
        super().__init__(data, **kwargs)
        self.fields["site"].queryset = places
        self.fields["technical_responsible"].queryset = TeamMember.objects.filter(active=True)
        self.signed_on_stored = quote.contract_signed_on
        if not quote.contract_signed_on:
            self.fields["signed_on"] = _date("Contrato assinado em", required=False)
        self.estimates = estimates_of(quote)
        total = money_services.plan_total(quote)
        self.plan_ok = bool(total) and total == quote.value
        self.locked = money_services.why_not_change_plan(member, quote)
        self.summary = money_services.summary_of(member, quote)
        if not self.locked:
            self.fields["method"] = forms.ChoiceField(label="Forma das parcelas", required=False,
                                                      choices=[CHOOSE, *PaymentMethod.choices])
            self.fields["times"] = _times(initial=1)
            self.fields["first"] = _date("Primeiro vencimento", required=False, initial=_first_due())

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("method") and not cleaned.get("first") and "first" not in self.errors:
            self.add_error("first", "Informe o primeiro vencimento.")
        return cleaned

    def changes(self):
        data = self.cleaned_data
        plan = (data["method"], data["times"] or 1, data["first"]) if data.get("method") else None
        return {"closed_value": data["closed_value"], "site": data["site"],
                "technical_responsible": data["technical_responsible"], "signed_on": data.get("signed_on"),
                "plan": plan}


class CancelForm(_ActionForm):
    # Not required here: the service says in words that the reason is missing.
    reason = forms.CharField(label="Motivo", max_length=200, required=False, widget=forms.TextInput(
        attrs={"required": True, "placeholder": "Ex.: ganho marcado por engano"}))

    def __init__(self, data=None, *, quote, **kwargs):
        super().__init__(data, quote=quote, **kwargs)
        self.project_code = Project.objects.filter(quote=quote).values_list("code", flat=True).first()
