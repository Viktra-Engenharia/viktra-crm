from django.conf import settings
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone
from simple_history.models import HistoricalRecords

from apps.core.audit import get_actor, history_user

AREAS = [("comercial", "Comercial"), ("posvenda", "Pós-venda")]


class AuditedModel(models.Model):
    """Who created and last changed a record, its version, and its full history."""

    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey("core.TeamMember", null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="+")
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey("core.TeamMember", null=True, blank=True, on_delete=models.PROTECT,
                                   related_name="+")
    version = models.PositiveIntegerField(default=1)
    history = HistoricalRecords(inherit=True, user_model="core.TeamMember", get_user=history_user)

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        actor = get_actor()
        if self._state.adding:
            if actor is not None and self.created_by_id is None:
                self.created_by = actor
        else:
            self.version += 1
        if actor is not None:
            self.updated_by = actor
        if kwargs.get("update_fields") is not None:
            kwargs["update_fields"] = {*kwargs["update_fields"], "version", "updated_by", "updated_at"}
        super().save(*args, **kwargs)


class ActiveManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(archived_at__isnull=True)


class ArchivableModel(models.Model):
    """A record is archived (who, when, why) and can be restored.

    Only apps/core/services.py deletes for good: a lead, a prospect or client, a quote or a site, with what
    hangs from it.
    """

    archived_at = models.DateTimeField(null=True, blank=True)
    archived_by = models.ForeignKey("core.TeamMember", null=True, blank=True, on_delete=models.PROTECT,
                                    related_name="+")
    archive_reason = models.CharField(max_length=200, blank=True)

    objects = ActiveManager()
    all_objects = models.Manager()

    class Meta:
        abstract = True

    @property
    def is_archived(self):
        return self.archived_at is not None

    def archive(self, reason: str):
        reason = (reason or "").strip()
        if not reason:
            raise ValueError("Informe o motivo para arquivar.")
        self.archived_at = timezone.now()
        self.archived_by = get_actor()
        self.archive_reason = reason[:200]
        self.save()

    def restore(self):
        self.archived_at = None
        self.archived_by = None
        self.archive_reason = ""
        self.save()


class CodeCounter(models.Model):
    """The last number handed out in one code sequence ("PSP", "CLI-058/C", "OBR-103-PRO")."""

    prefix = models.CharField(max_length=40, unique=True)
    last = models.PositiveIntegerField(default=0)

    def __str__(self):
        return f"{self.prefix}: {self.last}"


class TeamMember(AuditedModel):
    """A person who logs in. Profiles add up: Equipe is the base, the flags grant more (system design §4.8)."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="member")
    name = models.CharField(max_length=60)
    is_admin = models.BooleanField(default=False)
    is_cobranca = models.BooleanField(default=False)
    is_diretoria = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    last_area = models.CharField(max_length=10, choices=AREAS, default="comercial")
    must_change_password = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(Lower("name"), name="core_teammember_name_ci")]

    def __str__(self):
        return self.name

    @property
    def username(self):
        return self.user.username

    @property
    def profile_label(self):
        """"Diretoria", "Cobrança", "Admin" in this order, joined by " · "; nothing extra is "Equipe"."""
        parts = []
        if self.is_diretoria:
            parts.append("Diretoria")
        elif self.is_cobranca:
            parts.append("Cobrança")
        if self.is_admin:
            parts.append("Admin")
        return " · ".join(parts) or "Equipe"


class DataVersion(models.Model):
    """One row whose number goes up on every write; live lists compare it (system design §2.4)."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    version = models.BigIntegerField(default=0)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="core_dataversion_single_row")]


class BackupRun(models.Model):
    """Written by the daily backup job; the banner warns when the last good one is too old (system design §5)."""

    finished_at = models.DateTimeField(db_index=True)
    ok = models.BooleanField()
    db_bytes = models.BigIntegerField(null=True, blank=True)
    detail = models.TextField(blank=True)

    class Meta:
        ordering = ["-finished_at"]


class DeletionRecord(models.Model):
    """The only trace of a permanent deletion: kind, code, who and when. Never names, contacts or values."""

    KINDS = [("lead", "Lead"), ("client", "Prospect ou cliente"), ("quote", "Orçamento"),
             ("site", "Empreendimento")]

    kind = models.CharField("tipo", max_length=10, choices=KINDS)
    code = models.CharField("código", max_length=24)
    deleted_by = models.ForeignKey(TeamMember, verbose_name="excluído por", on_delete=models.PROTECT,
                                   related_name="+")
    deleted_at = models.DateTimeField("excluído em", auto_now_add=True)

    class Meta:
        verbose_name = "exclusão definitiva"
        verbose_name_plural = "exclusões definitivas"
        ordering = ["-deleted_at"]
        constraints = [models.CheckConstraint(condition=models.Q(kind__in=["lead", "client", "quote", "site"]),
                                              name="core_deletionrecord_kind_valid")]

    def __str__(self):
        return f"{self.code} · {self.deleted_at:%d/%m/%Y}"
