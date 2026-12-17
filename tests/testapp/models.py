from django.db import models

from apps.core.models import ArchivableModel, AuditedModel


class Widget(ArchivableModel, AuditedModel):
    name = models.CharField(max_length=60)
