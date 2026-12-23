"""Quotes and their checklists (system design §3.2, §4.2 and §4.3)."""
from functools import reduce
from operator import or_

from django.core.validators import URLValidator
from django.db import models
from django.db.models import F, Q

from apps.core.codes import next_code
from apps.core.models import ArchivableModel, AuditedModel
from apps.sales.catalogs import SECTOR_TYPES, Origin, Sector, ServiceType


class Stage(models.TextChoices):
    NEW = "new", "Novo"
    AWAITING_INFO = "awaiting_info", "Aguardando informações"
    AWAITING_QUOTE = "awaiting_quote", "Aguardando orçamento"
    AWAITING_SEND = "awaiting_send", "Aguardando envio"
    NEGOTIATING = "negotiating", "Em negociação"


class Status(models.TextChoices):
    OPEN = "open", "Em andamento"
    FROZEN = "frozen", "Congelado"
    LOST = "lost", "Perdido"
    WON = "won", "Ganho"
    CANCELLED = "cancelled", "Cancelado"


class Priority(models.TextChoices):
    HIGH = "high", "Alta"
    MEDIUM = "medium", "Média"
    LOW = "low", "Baixa"


class Temperature(models.TextChoices):
    HOT = "hot", "Quente"
    WARM = "warm", "Morno"
    COLD = "cold", "Frio"


class LossClass(models.TextChoices):
    PRICE = "price", "Preço"
    COMPETITOR = "competitor", "Escolheu concorrente"
    GAVE_UP = "gave_up", "Desistiu do serviço"
    NO_REPLY = "no_reply", "Sem retorno do cliente"
    NOT_FEASIBLE = "not_feasible", "Sem viabilidade técnica"
    FINANCING_DENIED = "financing_denied", "Financiamento negado"
    OTHER = "other", "Outro"


CLOSED_STATUSES = [Status.WON, Status.LOST, Status.CANCELLED]
TYPE_OF_SECTOR = reduce(or_, (Q(sector=sector, service_type__in=types) for sector, types in SECTOR_TYPES.items()))


def https_link(label):
    return models.URLField(label, max_length=500, blank=True, validators=[URLValidator(schemes=["https"])])


def empty_or_https(field):
    return Q(**{field: ""}) | Q(**{f"{field}__startswith": "https://"})


class Quote(ArchivableModel, AuditedModel):
    """The sale of one service, from the first contact to the close. Money is in centavos."""

    code = models.CharField("código", max_length=12, unique=True, editable=False)
    client = models.ForeignKey("people.Client", verbose_name="prospect ou cliente", on_delete=models.PROTECT,
                               related_name="quotes")
    site = models.ForeignKey("sites.Site", verbose_name="local", null=True, blank=True, on_delete=models.PROTECT,
                             related_name="quotes")
    title = models.CharField("título", max_length=120)
    sector = models.CharField("setor", max_length=20, choices=Sector.choices)
    service_type = models.CharField("tipo", max_length=30, choices=ServiceType.choices)
    origin = models.CharField("origem", max_length=20, choices=Origin.choices)
    responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável", on_delete=models.PROTECT,
                                    related_name="quotes")
    stage = models.CharField("etapa", max_length=20, choices=Stage.choices, default=Stage.NEW)
    status = models.CharField("status", max_length=20, choices=Status.choices, default=Status.OPEN)
    priority = models.CharField("prioridade", max_length=10, choices=Priority.choices, default=Priority.MEDIUM)
    temperature = models.CharField("temperatura", max_length=10, choices=Temperature.choices, blank=True)
    value = models.PositiveBigIntegerField("valor (centavos)", default=0)
    drive_link = https_link("link do orçamento no Drive")
    sent_on = models.DateField("enviado ao cliente em", null=True, blank=True)
    strategy = models.TextField("estratégia de fechamento", blank=True)

    contract_model = models.CharField("modelo do contrato", max_length=120, blank=True)
    contract_link = https_link("link do contrato")
    contract_prepared_on = models.DateField("contrato preparado em", null=True, blank=True)
    contract_sent_on = models.DateField("contrato enviado em", null=True, blank=True)
    contract_signed_on = models.DateField("contrato assinado em", null=True, blank=True)
    contract_signed_by = models.ForeignKey("core.TeamMember", verbose_name="assinatura registrada por", null=True,
                                           blank=True, on_delete=models.PROTECT, related_name="+")

    loss_class = models.CharField("classificação da perda", max_length=20, choices=LossClass.choices, blank=True)
    # Loss detail, freeze reason or cancellation reason, according to the status.
    status_note = models.CharField("motivo", max_length=200, blank=True)
    resume_on = models.DateField("retomar em", null=True, blank=True)
    closed_on = models.DateField("fechado em", null=True, blank=True)

    class Meta:
        verbose_name = "orçamento"
        verbose_name_plural = "orçamentos"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(condition=TYPE_OF_SECTOR, name="sales_quote_type_of_sector"),
            models.CheckConstraint(condition=Q(stage__in=Stage.values), name="sales_quote_stage_valid"),
            models.CheckConstraint(condition=Q(priority__in=Priority.values), name="sales_quote_priority_valid"),
            models.CheckConstraint(condition=Q(origin__in=Origin.values), name="sales_quote_origin_valid"),
            models.CheckConstraint(
                condition=Q(temperature="") | Q(stage=Stage.NEGOTIATING, temperature__in=Temperature.values),
                name="sales_quote_temperature_only_in_negotiation"),
            models.CheckConstraint(
                condition=Q(temperature__in=Temperature.values) | ~Q(status=Status.OPEN, stage=Stage.NEGOTIATING),
                name="sales_quote_open_negotiation_has_temperature"),
            models.CheckConstraint(condition=~Q(stage=Stage.NEGOTIATING) | Q(sent_on__isnull=False),
                                   name="sales_quote_negotiation_has_sent_date"),
            # Also refuses a status outside the list.
            models.CheckConstraint(
                condition=Q(status__in=[Status.OPEN, Status.FROZEN], closed_on__isnull=True)
                | Q(status__in=CLOSED_STATUSES, closed_on__isnull=False),
                name="sales_quote_closed_date_matches_status"),
            models.CheckConstraint(condition=~Q(status=Status.WON) | Q(contract_signed_on__isnull=False),
                                   name="sales_quote_won_is_signed"),
            models.CheckConstraint(
                condition=Q(contract_signed_on__isnull=True, contract_signed_by__isnull=True)
                | Q(contract_signed_on__isnull=False, contract_signed_by__isnull=False),
                name="sales_quote_contract_signed_by_and_on"),
            models.CheckConstraint(condition=~Q(status=Status.WON) | Q(value__gt=0),
                                   name="sales_quote_won_has_value"),
            models.CheckConstraint(condition=~Q(status=Status.WON) | Q(site__isnull=False),
                                   name="sales_quote_won_has_site"),
            models.CheckConstraint(condition=~Q(status=Status.FROZEN) | Q(resume_on__isnull=False),
                                   name="sales_quote_frozen_has_resume_date"),
            models.CheckConstraint(condition=~Q(status=Status.LOST) | Q(loss_class__in=LossClass.values),
                                   name="sales_quote_lost_has_loss_class"),
            models.CheckConstraint(condition=Q(loss_class="") | Q(loss_class__in=LossClass.values),
                                   name="sales_quote_loss_class_valid"),
            models.CheckConstraint(condition=~Q(status=Status.CANCELLED) | ~Q(status_note=""),
                                   name="sales_quote_cancelled_has_reason"),
            models.CheckConstraint(condition=empty_or_https("drive_link"), name="sales_quote_drive_link_https"),
            models.CheckConstraint(condition=empty_or_https("contract_link"),
                                   name="sales_quote_contract_link_https"),
            models.CheckConstraint(
                condition=Q(contract_sent_on__isnull=True)
                | Q(contract_prepared_on__isnull=False, contract_sent_on__gte=F("contract_prepared_on")),
                name="sales_quote_contract_sent_after_prepared"),
            models.CheckConstraint(
                condition=Q(contract_signed_on__isnull=True)
                | (Q(contract_prepared_on__isnull=True) | Q(contract_signed_on__gte=F("contract_prepared_on")))
                & (Q(contract_sent_on__isnull=True) | Q(contract_signed_on__gte=F("contract_sent_on"))),
                name="sales_quote_contract_signed_last"),
        ]

    def __str__(self):
        return f"{self.code} · {self.title}"

    def save(self, *args, **kwargs):
        if self._state.adding and not self.code:
            self.code = next_code("ORC")
        super().save(*args, **kwargs)


class QuoteValue(ArchivableModel, AuditedModel):
    """One of the estimated values of a quote. Quote.value carries the favourite one."""

    quote = models.ForeignKey(Quote, verbose_name="orçamento", on_delete=models.PROTECT, related_name="estimates")
    label = models.CharField("descrição", max_length=80, blank=True)
    value = models.PositiveBigIntegerField("valor (centavos)")
    favorite = models.BooleanField("favorito", default=False)

    class Meta:
        verbose_name = "valor estimado"
        verbose_name_plural = "valores estimados"
        ordering = ["pk"]
        constraints = [
            models.CheckConstraint(condition=Q(value__gt=0), name="sales_quotevalue_positive"),
            models.UniqueConstraint(fields=["quote"], condition=Q(favorite=True, archived_at=None),
                                    name="sales_quotevalue_one_favorite"),
        ]


class QuoteChecklistItem(ArchivableModel, AuditedModel):
    """One thing still to gather for a quote."""

    quote = models.ForeignKey(Quote, verbose_name="orçamento", on_delete=models.PROTECT, related_name="checklist")
    name = models.CharField("item", max_length=120)
    from_template = models.BooleanField("veio do modelo", default=False)
    done = models.BooleanField("feito", default=False)
    done_on = models.DateField("feito em", null=True, blank=True)
    done_by = models.ForeignKey("core.TeamMember", verbose_name="feito por", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "item da checklist"
        verbose_name_plural = "itens da checklist"
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["quote", "name"], condition=Q(archived_at__isnull=True),
                                    name="sales_checklist_item_name_once"),
            models.CheckConstraint(
                condition=Q(done=False, done_on__isnull=True, done_by__isnull=True)
                | Q(done=True, done_on__isnull=False, done_by__isnull=False),
                name="sales_checklist_item_done_by_and_on"),
        ]

    def __str__(self):
        return self.name


class ChecklistTemplate(AuditedModel):
    """The team's quote checklist of one service type. No row means the generic list; [] means no items."""

    service_type = models.CharField("tipo", max_length=30, choices=ServiceType.choices, unique=True)
    items = models.JSONField("itens", default=list, blank=True)

    class Meta:
        verbose_name = "modelo de checklist"
        verbose_name_plural = "modelos de checklist"
        ordering = ["service_type"]
        constraints = [
            models.CheckConstraint(condition=Q(service_type__in=ServiceType.values),
                                   name="sales_checklist_template_type_valid"),
        ]

    def __str__(self):
        return self.get_service_type_display()
