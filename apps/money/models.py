"""Parcelas, payments, cobranças and material costs of a quote (system design §3.2 and §4.7).

Money is in centavos. All of it belongs to the quote, so it can be agreed before the project exists.
"""
from django.db import models
from django.db.models import Q

from apps.core.codes import next_child_code
from apps.core.models import ArchivableModel, AuditedModel
from apps.sales.models import empty_or_https, https_link


class PaymentMethod(models.TextChoices):
    PIX = "pix", "Pix"
    BOLETO = "boleto", "Boleto"
    CREDIT_CARD = "credit_card", "Cartão de crédito"
    DEBIT_CARD = "debit_card", "Cartão de débito"
    TRANSFER = "transfer", "Transferência"
    CASH = "cash", "Dinheiro"
    CHECK = "check", "Cheque"
    FINANCING = "financing", "Financiamento"


class Installment(ArchivableModel, AuditedModel):
    """A parcela of a quote's forma de pagamento, with its latest cobrança. Removing it archives it."""

    code = models.CharField("código", max_length=24, unique=True, editable=False)
    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                              related_name="installments")
    method = models.CharField("forma", max_length=20, choices=PaymentMethod.choices)
    value = models.PositiveBigIntegerField("valor (centavos)")
    due_date = models.DateField("vencimento")
    # A new cobrança replaces these; the history keeps the previous one.
    billed_on = models.DateField("cobrada em", null=True, blank=True)
    billed_by = models.ForeignKey("core.TeamMember", verbose_name="cobrada por", null=True, blank=True,
                                  on_delete=models.PROTECT, related_name="+")
    billing_link = https_link("link da cobrança")

    class Meta:
        verbose_name = "parcela"
        verbose_name_plural = "parcelas"
        ordering = ["due_date", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(value__gt=0), name="money_installment_value_positive"),
            models.CheckConstraint(condition=Q(method__in=PaymentMethod.values),
                                   name="money_installment_method_valid"),
            models.CheckConstraint(
                condition=Q(billed_on__isnull=True, billed_by__isnull=True)
                | Q(billed_on__isnull=False, billed_by__isnull=False),
                name="money_installment_billed_by_and_on"),
            models.CheckConstraint(condition=Q(billing_link="") | Q(billed_on__isnull=False),
                                   name="money_installment_link_only_when_billed"),
            models.CheckConstraint(condition=empty_or_https("billing_link"),
                                   name="money_installment_billing_link_https"),
        ]

    def __str__(self):
        return self.code

    def save(self, *args, **kwargs):
        if self._state.adding and not self.code:
            self.code = next_child_code(self.quote.code, "P")
        super().save(*args, **kwargs)


class Payment(AuditedModel):
    """A baixa. It is never deleted or archived: a wrong one is reversed (estornada)."""

    installment = models.ForeignKey(Installment, verbose_name="parcela", on_delete=models.PROTECT,
                                    related_name="payments")
    value = models.PositiveBigIntegerField("valor (centavos)")
    paid_on = models.DateField("recebido em")
    method = models.CharField("forma", max_length=20, choices=PaymentMethod.choices)
    registered_by = models.ForeignKey("core.TeamMember", verbose_name="registrado por", on_delete=models.PROTECT,
                                      related_name="+")
    reversed_on = models.DateField("estornado em", null=True, blank=True)
    reversed_by = models.ForeignKey("core.TeamMember", verbose_name="estornado por", null=True, blank=True,
                                    on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "baixa"
        verbose_name_plural = "baixas"
        ordering = ["paid_on", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(value__gt=0), name="money_payment_value_positive"),
            models.CheckConstraint(condition=Q(method__in=PaymentMethod.values), name="money_payment_method_valid"),
            models.CheckConstraint(
                condition=Q(reversed_on__isnull=True, reversed_by__isnull=True)
                | Q(reversed_on__isnull=False, reversed_by__isnull=False),
                name="money_payment_reversed_by_and_on"),
        ]

    def __str__(self):
        return f"{self.installment.code} · {self.paid_on:%d/%m/%Y}"


class QuoteCost(AuditedModel):
    """The estimated material cost of a quote (empty is not informed, zero is zero) and compras concluídas."""

    quote = models.OneToOneField("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                                 related_name="cost")
    estimated = models.PositiveBigIntegerField("custo estimado (centavos)", null=True, blank=True)
    purchases_done = models.BooleanField("compras concluídas", default=False)
    purchases_done_on = models.DateField("compras concluídas em", null=True, blank=True)
    purchases_done_by = models.ForeignKey("core.TeamMember", verbose_name="compras concluídas por", null=True,
                                          blank=True, on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "custo do orçamento"
        verbose_name_plural = "custos dos orçamentos"
        constraints = [
            models.CheckConstraint(
                condition=Q(purchases_done=False, purchases_done_on__isnull=True, purchases_done_by__isnull=True)
                | Q(purchases_done=True, purchases_done_on__isnull=False, purchases_done_by__isnull=False),
                name="money_cost_purchases_done_by_and_on"),
        ]

    def __str__(self):
        return f"Custo de {self.quote.code}"


class Purchase(ArchivableModel, AuditedModel):
    """A material purchase: planned, then actual once value and date are recorded."""

    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                              related_name="purchases")
    description = models.CharField("descrição", max_length=120)
    planned_value = models.PositiveBigIntegerField("valor previsto (centavos)")
    planned_on = models.DateField("prevista para")
    actual_value = models.PositiveBigIntegerField("valor real (centavos)", null=True, blank=True)
    actual_on = models.DateField("comprada em", null=True, blank=True)
    bought_by = models.ForeignKey("core.TeamMember", verbose_name="compra registrada por", null=True, blank=True,
                                  on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "compra"
        verbose_name_plural = "compras"
        ordering = ["planned_on", "pk"]
        constraints = [
            models.CheckConstraint(condition=~Q(description=""), name="money_purchase_has_description"),
            models.CheckConstraint(condition=Q(planned_value__gt=0), name="money_purchase_planned_value_positive"),
            models.CheckConstraint(
                condition=Q(actual_value__isnull=True, actual_on__isnull=True, bought_by__isnull=True)
                | Q(actual_value__isnull=False, actual_on__isnull=False, bought_by__isnull=False),
                name="money_purchase_actual_complete"),
            models.CheckConstraint(condition=Q(actual_value__isnull=True) | Q(actual_value__gt=0),
                                   name="money_purchase_actual_value_positive"),
            models.CheckConstraint(condition=Q(archived_at__isnull=True) | Q(actual_on__isnull=True),
                                   name="money_purchase_archived_only_planned"),
        ]

    def __str__(self):
        return self.description


class AdvanceApproval(AuditedModel):
    """Avanço autorizado: a director goes ahead despite falta de caixa. It blocks nothing and is kept as is."""

    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                              related_name="advances")
    reason = models.CharField("justificativa", max_length=500)
    shortfall = models.PositiveBigIntegerField("falta de caixa autorizada (centavos)")
    authorized_by = models.ForeignKey("core.TeamMember", verbose_name="autorizado por", on_delete=models.PROTECT,
                                      related_name="+")

    class Meta:
        verbose_name = "avanço autorizado"
        verbose_name_plural = "avanços autorizados"
        ordering = ["created_at", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(shortfall__gt=0), name="money_advance_shortfall_positive"),
            models.CheckConstraint(condition=~Q(reason=""), name="money_advance_has_reason"),
        ]

    def __str__(self):
        return f"{self.quote.code} · avanço autorizado"
