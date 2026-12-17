"""Goals (system design §4.9). The CRM counts what was done; nobody types it."""
from django.db import models
from django.db.models import Q

from apps.core.models import ArchivableModel, AuditedModel
from apps.sales.catalogs import Origin, Sector


class Indicator(models.TextChoices):
    NEW_LEADS = "new_leads", "Novos leads"
    CONVERSIONS = "conversions", "Leads que viraram prospect"
    CONTACTS = "contacts", "Contatos registrados"
    FOLLOW_UPS = "follow_ups", "Follow-ups realizados"
    TECHNICAL_VISITS = "technical_visits", "Visitas técnicas feitas"
    QUOTES_SENT = "quotes_sent", "Orçamentos enviados"
    VALUE_SENT = "value_sent", "Valor orçado enviado"
    VALUE_WON = "value_won", "Valor fechado"
    SALES = "sales", "Vendas fechadas"
    VALUE_RECEIVED = "value_received", "Valor recebido"
    AFTER_SALES_MEETINGS = "after_sales_meetings", "Reuniões de pós-venda"
    COMPLETED_PROJECTS = "completed_projects", "Projetos concluídos"


class PeriodKind(models.TextChoices):
    MONTH = "month", "Mês"
    QUARTER = "quarter", "Trimestre"
    YEAR = "year", "Ano"


# Targets of these are in centavos.
MONEY_INDICATORS = [Indicator.VALUE_SENT, Indicator.VALUE_WON, Indicator.VALUE_RECEIVED]
# What is counted from a quote has both a setor and an origin.
QUOTE_INDICATORS = [Indicator.QUOTES_SENT, Indicator.VALUE_SENT, Indicator.VALUE_WON, Indicator.SALES,
                    Indicator.VALUE_RECEIVED]
SECTOR_INDICATORS = [*QUOTE_INDICATORS, Indicator.COMPLETED_PROJECTS]
ORIGIN_INDICATORS = [*QUOTE_INDICATORS, Indicator.NEW_LEADS, Indicator.CONVERSIONS]


class Goal(ArchivableModel, AuditedModel):
    """A target of one indicator, for the company or one person, in one period."""

    indicator = models.CharField("indicador", max_length=30, choices=Indicator.choices)
    # Empty means the company.
    member = models.ForeignKey("core.TeamMember", verbose_name="de quem", null=True, blank=True,
                               on_delete=models.PROTECT, related_name="goals")
    period_kind = models.CharField("período", max_length=10, choices=PeriodKind.choices)
    period_start = models.DateField("início do período")
    target = models.PositiveBigIntegerField("alvo")
    sector = models.CharField("setor", max_length=20, choices=Sector.choices, blank=True)
    origin = models.CharField("origem", max_length=20, choices=Origin.choices, blank=True)

    class Meta:
        verbose_name = "meta"
        verbose_name_plural = "metas"
        ordering = ["-period_start", "indicator", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(indicator__in=Indicator.values), name="goals_goal_indicator_valid"),
            # Also refuses a period kind outside the list.
            models.CheckConstraint(
                condition=Q(period_start__day=1)
                & (Q(period_kind=PeriodKind.MONTH)
                   | Q(period_kind=PeriodKind.QUARTER, period_start__month__in=[1, 4, 7, 10])
                   | Q(period_kind=PeriodKind.YEAR, period_start__month=1)),
                name="goals_goal_period_starts_right"),
            models.CheckConstraint(condition=Q(target__gt=0), name="goals_goal_target_positive"),
            models.CheckConstraint(
                condition=Q(sector="") | Q(sector__in=Sector.values, indicator__in=SECTOR_INDICATORS),
                name="goals_goal_sector_allowed"),
            models.CheckConstraint(
                condition=Q(origin="") | Q(origin__in=Origin.values, indicator__in=ORIGIN_INDICATORS),
                name="goals_goal_origin_allowed"),
            models.UniqueConstraint(
                fields=["indicator", "member", "period_kind", "period_start", "sector", "origin"],
                condition=Q(archived_at__isnull=True), nulls_distinct=False, name="goals_goal_once"),
        ]

    def __str__(self):
        return f"{self.get_indicator_display()} · {self.period_start:%m/%Y}"
