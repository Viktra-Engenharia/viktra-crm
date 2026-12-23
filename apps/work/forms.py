"""The forms of the dialogs. They only turn text into values; the rules are in services.py."""
from django import forms

from apps.core.models import TeamMember
from apps.core.richtext import RichTextField
from apps.people.models import Client, Lead
from apps.sales.models import Quote
from apps.work.models import ContactKind

# A lead has had no sale yet: the ways of talking the Leads screen offers.
LEAD_KINDS = [ContactKind.CALL, ContactKind.WHATSAPP, ContactKind.EMAIL, ContactKind.MEETING]


def _date(label, **options):
    return forms.DateField(label=label, widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"),
                           **options)


class ContactForm(forms.Form):
    kind = forms.ChoiceField(label="Como foi o contato")
    happens_on = _date("Data")
    text = RichTextField(label="O que foi conversado", required=False, rows=4)
    next_contact = _date("Próximo contato", required=False)

    def __init__(self, data=None, *, lead=None, **kwargs):
        super().__init__(data, **kwargs)
        if lead is None:
            del self.fields["next_contact"]
        # The reunião de entrega is booked in the project.
        kinds = LEAD_KINDS if lead else [kind for kind in ContactKind if kind != ContactKind.DELIVERY_MEETING]
        self.fields["kind"].choices = [(kind.value, kind.label) for kind in kinds]


def _what():
    return forms.CharField(label="O que fazer", required=False, widget=forms.TextInput(
        attrs={"maxlength": 200, "placeholder": "Ex.: validar a solução técnica"}))


class TaskForm(forms.Form):
    what = _what()
    responsible = forms.ModelChoiceField(label="Responsável", queryset=TeamMember.objects.none(), empty_label=None)
    deadline = _date("Prazo")

    def __init__(self, data=None, **kwargs):
        super().__init__(data, **kwargs)
        self.fields["responsible"].queryset = TeamMember.objects.filter(active=True)


class NewTaskForm(TaskForm):
    """"+ Tarefa" with no record in sight: linking one is optional, and there is only one to choose."""

    link = forms.ChoiceField(label="Ligar a um registro (opcional)", required=False,
                             widget=forms.Select(attrs={"data-search": True}))

    def __init__(self, data=None, **kwargs):
        super().__init__(data, **kwargs)
        groups = [
            ("Lead", [(f"lead:{lead.pk}", f"{lead.name} · {lead.code}")
                      for lead in Lead.objects.filter(client__isnull=True)]),
            ("Prospect ou cliente", [(f"client:{client.pk}", f"{client.name} · {client.cli_code or client.psp_code}")
                                     for client in Client.objects.all()]),
            ("Orçamento", [(f"quote:{quote.pk}", f"{quote.code} · {quote.title} · {quote.client.name}")
                           for quote in Quote.objects.select_related("client")]),
        ]
        self.fields["link"].choices = [("", "— nenhum —"), *(group for group in groups if group[1])]


class EditTaskForm(forms.Form):
    what = _what()
    deadline = _date("Prazo")


class PassTaskForm(forms.Form):
    responsible = forms.ModelChoiceField(label="Passar para", queryset=TeamMember.objects.none(),
                                         empty_label="— escolha —")
    deadline = _date("Novo prazo")

    def __init__(self, data=None, **kwargs):
        super().__init__(data, **kwargs)
        self.fields["responsible"].queryset = TeamMember.objects.filter(active=True)


class ReopenForm(forms.Form):
    reason = forms.CharField(label="Motivo para reabrir", required=False, widget=forms.TextInput(
        attrs={"maxlength": 200, "placeholder": "Ex.: faltou anexar a planilha"}))


class ArchiveForm(forms.Form):
    reason = forms.CharField(label="Motivo", required=False, widget=forms.TextInput(attrs={"maxlength": 200}))
