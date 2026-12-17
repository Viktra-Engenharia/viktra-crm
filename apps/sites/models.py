"""Empreendimentos and obras: one record, two codes (system design §3.2)."""
from django.db import models
from django.db.models import Q

from apps.core.codes import next_code
from apps.core.models import ArchivableModel, AuditedModel


class SiteType(models.TextChoices):
    RESIDENTIAL = "residential", "Residencial"
    COMMERCIAL = "commercial", "Comercial"
    RURAL = "rural", "Rural"
    INDUSTRIAL = "industrial", "Industrial"


class Site(ArchivableModel, AuditedModel):
    """An address of a prospect or client. It becomes an obra (OBR code) at its first won quote."""

    emp_code = models.CharField("código de empreendimento", max_length=12, unique=True, editable=False)
    obr_code = models.CharField("código de obra", max_length=12, blank=True, editable=False)
    client = models.ForeignKey("people.Client", verbose_name="prospect ou cliente", on_delete=models.PROTECT,
                               related_name="sites")
    site_type = models.CharField("tipo", max_length=20, choices=SiteType.choices)
    address = models.CharField("endereço", max_length=200)
    city = models.CharField("cidade", max_length=80)

    class Meta:
        verbose_name = "empreendimento"
        verbose_name_plural = "empreendimentos"
        ordering = ["emp_code"]
        constraints = [
            models.UniqueConstraint(fields=["obr_code"], condition=~Q(obr_code=""),
                                    name="sites_site_obr_code_unique"),
            models.CheckConstraint(condition=Q(site_type__in=SiteType.values), name="sites_site_type_valid"),
        ]

    def __str__(self):
        return f"{self.obr_code or self.emp_code} · {self.address}"

    @property
    def is_work(self):
        return bool(self.obr_code)

    def save(self, *args, **kwargs):
        if self._state.adding and not self.emp_code:
            self.emp_code = next_code("EMP")
        super().save(*args, **kwargs)
