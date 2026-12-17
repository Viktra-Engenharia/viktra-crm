"""Leads, prospects and clients (system design §3.2 and §4.1)."""
from django.db import models
from django.db.models import Q

from apps.core.codes import next_code
from apps.core.models import ArchivableModel, AuditedModel
from apps.sales.catalogs import Origin, Sector


class PersonType(models.TextChoices):
    INDIVIDUAL = "individual", "PF"
    COMPANY = "company", "PJ"


class Lead(ArchivableModel, AuditedModel):
    """A contact not yet qualified. Once a prospect points to it, it leaves every list."""

    code = models.CharField("código", max_length=12, unique=True, editable=False)
    name = models.CharField("nome", max_length=120)
    person_type = models.CharField("pessoa", max_length=10, choices=PersonType.choices,
                                   default=PersonType.INDIVIDUAL)
    phone = models.CharField("telefone", max_length=30, blank=True)
    email = models.EmailField("e-mail", blank=True)
    city = models.CharField("cidade", max_length=80, blank=True)
    origin = models.CharField("origem", max_length=20, choices=Origin.choices)
    interest = models.CharField("interesse", max_length=20, choices=Sector.choices, blank=True)
    responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável", on_delete=models.PROTECT,
                                    related_name="leads")
    next_contact = models.DateField("próximo contato", null=True, blank=True)
    note = models.TextField("observações", blank=True)

    class Meta:
        verbose_name = "lead"
        verbose_name_plural = "leads"
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(condition=Q(person_type__in=PersonType.values),
                                   name="people_lead_person_type_valid"),
            models.CheckConstraint(condition=Q(origin__in=Origin.values), name="people_lead_origin_valid"),
            models.CheckConstraint(condition=Q(interest="") | Q(interest__in=Sector.values),
                                   name="people_lead_interest_valid"),
        ]

    def __str__(self):
        return f"{self.code} · {self.name}"

    def save(self, *args, **kwargs):
        if self._state.adding and not self.code:
            self.code = next_code("LEAD")
        super().save(*args, **kwargs)


class Client(ArchivableModel, AuditedModel):
    """Prospect, and client once it has a CLI code: one record, two codes."""

    psp_code = models.CharField("código de prospect", max_length=12, unique=True, editable=False)
    cli_code = models.CharField("código de cliente", max_length=12, blank=True, editable=False)
    lead = models.OneToOneField(Lead, verbose_name="veio do lead", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="client")
    name = models.CharField("nome", max_length=120)
    person_type = models.CharField("pessoa", max_length=10, choices=PersonType.choices,
                                   default=PersonType.INDIVIDUAL)
    document = models.CharField("CPF/CNPJ", max_length=20, blank=True)
    phone = models.CharField("telefone", max_length=30, blank=True)
    email = models.EmailField("e-mail", blank=True)
    city = models.CharField("cidade", max_length=80, blank=True)
    address = models.CharField("endereço", max_length=200, blank=True)
    origin = models.CharField("origem", max_length=20, choices=Origin.choices)
    responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável", on_delete=models.PROTECT,
                                    related_name="clients")
    note = models.TextField("observações", blank=True)

    class Meta:
        verbose_name = "prospect ou cliente"
        verbose_name_plural = "prospects e clientes"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["cli_code"], condition=~Q(cli_code=""),
                                    name="people_client_cli_code_unique"),
            models.CheckConstraint(condition=Q(person_type__in=PersonType.values),
                                   name="people_client_person_type_valid"),
            models.CheckConstraint(condition=Q(origin__in=Origin.values), name="people_client_origin_valid"),
        ]

    def __str__(self):
        return f"{self.cli_code or self.psp_code} · {self.name}"

    @property
    def is_client(self):
        return bool(self.cli_code)

    def save(self, *args, **kwargs):
        if self._state.adding and not self.psp_code:
            self.psp_code = next_code("PSP")
        super().save(*args, **kwargs)
