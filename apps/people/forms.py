"""The forms of the screens. They only turn text into values; the rules are in services.py."""
from django import forms
from django.db.models import Q

from apps.core.models import TeamMember
from apps.people.models import PersonType
from apps.sales.catalogs import Origin, Sector


class LeadForm(forms.Form):
    name = forms.CharField(label="Nome", max_length=120)
    person_type = forms.ChoiceField(label="Pessoa", choices=PersonType.choices, initial=PersonType.INDIVIDUAL)
    phone = forms.CharField(label="Telefone", max_length=30, required=False,
                            widget=forms.TextInput(attrs={"type": "tel"}))
    email = forms.EmailField(label="E-mail", required=False)
    city = forms.CharField(label="Cidade", max_length=80, required=False)
    origin = forms.ChoiceField(label="Origem", choices=Origin.choices, initial=Origin.INSTAGRAM)
    interest = forms.ChoiceField(label="Interesse", choices=[("", "Ainda não sabe"), *Sector.choices],
                                 required=False)
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(), empty_label=None)
    next_contact = forms.DateField(label="Próximo contato", required=False,
                                   widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"))
    note = forms.CharField(label="Observações", required=False, widget=forms.Textarea(attrs={"rows": 3}))

    def __init__(self, data=None, *, lead=None, **kwargs):
        if lead is not None:
            kwargs["initial"] = {name: getattr(lead, name) for name in self.base_fields}
        super().__init__(data, **kwargs)
        # Someone who has left may stay on their lead; nobody new without being active.
        current = lead.responsible_id if lead else None
        self.fields["responsible"].queryset = TeamMember.objects.filter(Q(active=True) | Q(pk=current))
