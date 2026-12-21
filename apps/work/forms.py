"""The forms of the dialogs. They only turn text into values; the rules are in services.py."""
from django import forms

from apps.core.models import TeamMember
from apps.work.models import ContactKind

# A lead has had no sale yet: the ways of talking the Leads screen offers.
LEAD_KINDS = [ContactKind.CALL, ContactKind.WHATSAPP, ContactKind.EMAIL, ContactKind.MEETING]


def _date(label, **options):
    return forms.DateField(label=label, widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"),
                           **options)


class ContactForm(forms.Form):
    kind = forms.ChoiceField(label="Como foi o contato")
    happens_on = _date("Data")
    text = forms.CharField(label="O que foi conversado", required=False, widget=forms.Textarea(attrs={"rows": 4}))
    next_contact = _date("Próximo contato", required=False)

    def __init__(self, data=None, *, lead=None, **kwargs):
        super().__init__(data, **kwargs)
        if lead is None:
            del self.fields["next_contact"]
        # The reunião de entrega is booked in the project.
        kinds = LEAD_KINDS if lead else [kind for kind in ContactKind if kind != ContactKind.DELIVERY_MEETING]
        self.fields["kind"].choices = [(kind.value, kind.label) for kind in kinds]


class TaskForm(forms.Form):
    what = forms.CharField(label="O que fazer", required=False, widget=forms.TextInput(
        attrs={"maxlength": 200, "placeholder": "Ex.: validar a solução técnica"}))
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(), empty_label=None)
    deadline = _date("Prazo")

    def __init__(self, data=None, **kwargs):
        super().__init__(data, **kwargs)
        self.fields["responsible"].queryset = TeamMember.objects.filter(active=True)
