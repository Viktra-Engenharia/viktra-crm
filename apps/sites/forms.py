"""The forms of the screens. They only turn text into values; the rules are in services.py."""
from django import forms

from apps.people.models import Client
from apps.sites.models import SiteType


class _OwnerField(forms.ModelChoiceField):
    def label_from_instance(self, client):
        return f"{client.name} ({client.cli_code or client.psp_code})"


class SiteForm(forms.Form):
    client = _OwnerField(label="Prospect ou cliente dono do local", queryset=Client.objects.all(),
                         empty_label="Escolha o dono do local", widget=forms.Select(attrs={"data-search": True}))
    address = forms.CharField(label="Endereço", max_length=200,
                              widget=forms.TextInput(attrs={"placeholder": "Rua, número – bairro"}))
    city = forms.CharField(label="Cidade", max_length=80, initial="São Carlos")
    site_type = forms.ChoiceField(label="Tipo", choices=SiteType.choices, initial=SiteType.RESIDENTIAL)

    def __init__(self, data=None, *, site=None, **kwargs):
        if site is not None:
            kwargs["initial"] = {name: getattr(site, name) for name in ("address", "city", "site_type")}
        super().__init__(data, **kwargs)
        if site is not None:
            del self.fields["client"]  # the owner is not edited
