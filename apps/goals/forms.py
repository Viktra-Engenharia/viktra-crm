"""The forms of the screens. They only turn text into values; the rules are in services.py."""
import re
from datetime import date

from django import forms
from django.db.models import Q
from django.utils import timezone

from apps.core.models import TeamMember
from apps.core.templatetags.fmt import money
from apps.goals.catalog import CATALOG, GROUPS, period_label, shift_month
from apps.goals.models import MONEY_INDICATORS, Indicator, PeriodKind
from apps.sales.catalogs import Origin, Sector

# Brazilian style: "10000", "10.000" or, for money, "10.000,50".
WHOLE = r"(\d{1,3}(?:\.\d{3})+|\d+)"
TYPED_MONEY = re.compile(WHOLE + r"(?:,(\d{2}))?", re.ASCII)
TYPED_COUNT = re.compile(WHOLE, re.ASCII)


def _value_of(kind, start):
    return f"{kind}:{start.isoformat()}"


def _period_of(value):
    """(kind, start) of what _value_of wrote; None for anything else."""
    kind, _, day = (value or "").partition(":")
    try:
        return (kind, date.fromisoformat(day)) if kind in PeriodKind.values else None
    except ValueError:
        return None


def _periods(*kept):
    """A few periods around today, plus the ones that must not be missing."""
    month = timezone.localdate().replace(day=1)
    quarter = month.replace(month=month.month - (month.month - 1) % 3)
    year = month.replace(month=1)
    found = {(PeriodKind.MONTH, shift_month(month, i)) for i in range(-1, 4)}
    found |= {(PeriodKind.QUARTER, shift_month(quarter, 3 * i)) for i in range(2)}
    found |= {(PeriodKind.YEAR, shift_month(year, 12 * i)) for i in range(2)}
    found |= {period for period in kept if period}
    return [(kind.label, [(_value_of(kind, start), period_label(kind, start).capitalize())
                          for found_kind, start in sorted(found, key=lambda period: period[1]) if found_kind == kind])
            for kind in PeriodKind]


class GoalForm(forms.Form):
    indicator = forms.ChoiceField(
        label="Indicador", initial=Indicator.VALUE_WON,
        choices=[(group, [(key.value, key.label) for key, about in CATALOG.items() if about.group == group])
                 for group in GROUPS])
    member = forms.ModelChoiceField(label="De quem", queryset=TeamMember.objects.none(), required=False,
                                    empty_label="Empresa (todos juntos)")
    period = forms.ChoiceField(label="Período")
    target = forms.CharField(label="Alvo (quantidade ou R$)", max_length=20,
                             widget=forms.TextInput(attrs={"inputmode": "decimal", "autocomplete": "off"}))
    sector = forms.ChoiceField(label="Só do setor (opcional)", required=False,
                               choices=[("", "Todos os setores"), *Sector.choices])
    origin = forms.ChoiceField(label="Só da origem (opcional)", required=False,
                               choices=[("", "Todas as origens"), *Origin.choices])

    def __init__(self, data=None, *, goal=None, month=None, **kwargs):
        if goal is not None:
            target = str(goal.target)
            if goal.indicator in MONEY_INDICATORS:
                target = money(goal.target).removeprefix("R$\xa0").removesuffix(",00")
            kwargs["initial"] = {
                "indicator": goal.indicator, "member": goal.member_id, "target": target, "sector": goal.sector,
                "origin": goal.origin, "period": _value_of(goal.period_kind, goal.period_start)}
        else:
            kwargs["initial"] = {"period": _value_of(PeriodKind.MONTH, month)}
        super().__init__(data, **kwargs)
        # Someone who has left may stay on their goal; nobody new without being active.
        current = goal.member_id if goal else None
        self.fields["member"].queryset = TeamMember.objects.filter(Q(active=True) | Q(pk=current))
        # The list is a shortcut, not a rule: what the person saw stays valid if the day turns meanwhile.
        self.fields["period"].choices = _periods(
            _period_of(self.initial["period"]), _period_of(data.get("period")) if data else None)

    def clean(self):
        cleaned = super().clean()
        if "period" in cleaned:
            cleaned["period_kind"], cleaned["period_start"] = _period_of(cleaned.pop("period"))
        typed, indicator = cleaned.get("target"), cleaned.get("indicator")
        if typed and indicator:
            is_money = indicator in MONEY_INDICATORS
            found = (TYPED_MONEY if is_money else TYPED_COUNT).fullmatch(typed)
            if not found:
                self.add_error("target", "Escreva o valor em reais, assim: 10000 ou 10.000,50." if is_money
                               else "Escreva um número inteiro, assim: 20.")
            else:
                whole = int(found[1].replace(".", ""))
                cleaned["target"] = whole * 100 + int(found[2] or 0) if is_money else whole
        return cleaned
