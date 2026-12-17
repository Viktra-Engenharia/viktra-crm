"""Projects, their etapas, observations and client notices (system design §3.2, §4.3, §4.5 and §4.6)."""
from django.db import models
from django.db.models import F, Q

from apps.core.codes import next_project_code
from apps.core.models import ArchivableModel, AuditedModel
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import TYPE_OF_SECTOR, empty_or_https, https_link


class Status(models.TextChoices):
    AWAITING_SCHEDULE = "awaiting_schedule", "Aguardando agendamento"
    SCHEDULED = "scheduled", "Agendada"
    IN_PROGRESS = "in_progress", "Em andamento"
    DONE = "done", "Concluída"


class RoofType(models.TextChoices):
    CERAMIC = "ceramic", "Cerâmica"
    FIBER_CEMENT = "fiber_cement", "Fibrocimento"
    METAL = "metal", "Metálico"
    SLAB = "slab", "Laje"
    GROUND = "ground", "Solo"
    NOT_APPLICABLE = "not_applicable", "Não se aplica"


class StageKind(models.TextChoices):
    """The contract and the six etapas, in the order the screens show them."""

    CONTRACT = "contract", "Assinatura do contrato"
    SURVEY = "survey", "Levantamento técnico"
    MATERIALS = "materials", "Compra e recebimento de materiais"
    INFRASTRUCTURE = "infrastructure", "Execução de infraestrutura"
    INSTALLATION = "installation", "Instalação e acabamento"
    TESTING = "testing", "Testes e conferência"
    HANDOVER = "handover", "Entrega ao cliente"


class NoticeKind(models.TextChoices):
    SALE = "sale", "Venda fechada"
    BILLING = "billing", "Cobrança"
    PURCHASE = "purchase", "Compra"
    MATERIALS_FORECAST = "materials_forecast", "Previsão de materiais"
    SCHEDULING = "scheduling", "Agendamento"
    DEADLINE = "deadline", "Prazo"
    INSTALLATION = "installation", "Instalação"
    DELIVERY_MEETING = "delivery_meeting", "Reunião de entrega"


class Project(ArchivableModel, AuditedModel):
    """One sold service carried out at an obra, born from a won quote. The contract stays on the quote."""

    code = models.CharField("código", max_length=24, unique=True, editable=False)
    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                              related_name="projects")
    site = models.ForeignKey("sites.Site", verbose_name="obra", on_delete=models.PROTECT, related_name="projects")
    sector = models.CharField("setor", max_length=20, choices=Sector.choices)
    service_type = models.CharField("tipo", max_length=30, choices=ServiceType.choices)
    status = models.CharField("situação", max_length=20, choices=Status.choices, default=Status.AWAITING_SCHEDULE)
    value = models.PositiveBigIntegerField("valor (centavos)")
    technical_responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável técnico", null=True,
                                              blank=True, on_delete=models.PROTECT, related_name="projects")
    scheduled_on = models.DateField("agendado para", null=True, blank=True)
    completed_on = models.DateField("concluído em", null=True, blank=True)

    consumer_unit = models.CharField("unidade consumidora (UC)", max_length=40, blank=True)
    utility = models.CharField("concessionária", max_length=80, blank=True)
    service_entrance = models.CharField("padrão de entrada", max_length=80, blank=True)
    roof = models.CharField("telhado", max_length=20, choices=RoofType.choices, blank=True)
    site_contact = models.CharField("contato no local", max_length=120, blank=True)
    capacity = models.CharField("potência / capacidade", max_length=80, blank=True)
    equipment = models.TextField("equipamentos", blank=True)
    warranty = models.CharField("garantias", max_length=200, blank=True)
    photos_link = https_link("link das fotos")
    art_link = https_link("link da ART")
    homologation_link = https_link("link da homologação")

    class Meta:
        verbose_name = "projeto"
        verbose_name_plural = "projetos"
        ordering = ["-created_at"]
        constraints = [
            # A double click or two people give one project; a cancelled sale archives it and may be won again.
            models.UniqueConstraint(fields=["quote"], condition=Q(archived_at__isnull=True),
                                    name="projects_project_one_per_quote"),
            models.CheckConstraint(condition=TYPE_OF_SECTOR, name="projects_project_type_of_sector"),
            models.CheckConstraint(condition=Q(status__in=Status.values), name="projects_project_status_valid"),
            models.CheckConstraint(condition=Q(value__gt=0), name="projects_project_value_positive"),
            models.CheckConstraint(condition=Q(roof="") | Q(roof__in=RoofType.values),
                                   name="projects_project_roof_valid"),
            models.CheckConstraint(condition=~Q(status=Status.SCHEDULED) | Q(scheduled_on__isnull=False),
                                   name="projects_project_scheduled_has_date"),
            models.CheckConstraint(
                condition=Q(status=Status.DONE, completed_on__isnull=False)
                | ~Q(status=Status.DONE) & Q(completed_on__isnull=True),
                name="projects_project_done_matches_completed_on"),
            models.CheckConstraint(condition=empty_or_https("photos_link"), name="projects_project_photos_link_https"),
            models.CheckConstraint(condition=empty_or_https("art_link"), name="projects_project_art_link_https"),
            models.CheckConstraint(condition=empty_or_https("homologation_link"),
                                   name="projects_project_homologation_link_https"),
        ]

    def __str__(self):
        return f"{self.code} · {self.get_service_type_display()}"

    def save(self, *args, **kwargs):
        if self._state.adding and not self.code:
            if not self.site.obr_code:
                raise ValueError("A obra ainda não tem código OBR.")
            self.code = next_project_code(self.site.obr_code)
        super().save(*args, **kwargs)


class ProjectStage(AuditedModel):
    """An etapa of a project. The seven are created with it and are never removed, only marked."""

    project = models.ForeignKey(Project, verbose_name="projeto", on_delete=models.PROTECT, related_name="stages")
    kind = models.CharField("etapa", max_length=20, choices=StageKind.choices)
    # Empty means the technical responsável of the project.
    responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável", null=True, blank=True,
                                    on_delete=models.PROTECT, related_name="project_stages")
    deadline = models.DateField("prazo", null=True, blank=True)
    done = models.BooleanField("feita", default=False)
    done_on = models.DateField("feita em", null=True, blank=True)
    done_by = models.ForeignKey("core.TeamMember", verbose_name="marcada por", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="+")
    na_reason = models.CharField("motivo de não se aplicar", max_length=200, blank=True)
    na_on = models.DateField("não se aplica desde", null=True, blank=True)
    na_by = models.ForeignKey("core.TeamMember", verbose_name="não se aplica marcado por", null=True, blank=True,
                              on_delete=models.PROTECT, related_name="+")
    ordered_on = models.DateField("pedido em", null=True, blank=True)
    expected_on = models.DateField("previsão de entrega", null=True, blank=True)
    received_on = models.DateField("recebido em", null=True, blank=True)

    class Meta:
        verbose_name = "etapa do projeto"
        verbose_name_plural = "etapas do projeto"
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["project", "kind"], name="projects_stage_once"),
            models.CheckConstraint(condition=Q(kind__in=StageKind.values), name="projects_stage_kind_valid"),
            models.CheckConstraint(
                condition=Q(done=False, done_on__isnull=True, done_by__isnull=True)
                | Q(done=True, done_on__isnull=False, done_by__isnull=False),
                name="projects_stage_done_by_and_on"),
            models.CheckConstraint(condition=~Q(kind=StageKind.CONTRACT) | Q(done=True),
                                   name="projects_stage_contract_done"),
            models.CheckConstraint(
                condition=Q(na_reason="", na_on__isnull=True, na_by__isnull=True)
                | ~Q(na_reason="") & Q(na_on__isnull=False, na_by__isnull=False),
                name="projects_stage_na_complete"),
            # The contract is always done, so this also keeps it applicable.
            models.CheckConstraint(condition=Q(na_reason="") | Q(done=False),
                                   name="projects_stage_na_only_on_open_work"),
            models.CheckConstraint(
                condition=Q(kind=StageKind.MATERIALS)
                | Q(ordered_on__isnull=True, expected_on__isnull=True, received_on__isnull=True),
                name="projects_stage_material_dates_only_in_materials"),
            models.CheckConstraint(
                condition=Q(ordered_on__isnull=True) | Q(received_on__isnull=True)
                | Q(received_on__gte=F("ordered_on")),
                name="projects_stage_received_after_ordered"),
        ]

    def __str__(self):
        return self.get_kind_display()


class StageActivity(ArchivableModel, AuditedModel):
    """An atividade or, in Testes e conferência, a conference item. Retirar archives it."""

    stage = models.ForeignKey(ProjectStage, verbose_name="etapa", on_delete=models.PROTECT, related_name="activities")
    name = models.CharField("atividade", max_length=120)
    is_conference = models.BooleanField("item de conferência", default=False)
    done = models.BooleanField("feita", default=False)
    done_on = models.DateField("feita em", null=True, blank=True)
    done_by = models.ForeignKey("core.TeamMember", verbose_name="feita por", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "atividade"
        verbose_name_plural = "atividades"
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["stage", "name"], condition=Q(archived_at__isnull=True),
                                    name="projects_activity_name_once"),
            models.CheckConstraint(
                condition=Q(done=False, done_on__isnull=True, done_by__isnull=True)
                | Q(done=True, done_on__isnull=False, done_by__isnull=False),
                name="projects_activity_done_by_and_on"),
        ]

    def __str__(self):
        return self.name


class ProjectNote(ArchivableModel, AuditedModel):
    """One observação of a project; who and when come from the audit fields."""

    project = models.ForeignKey(Project, verbose_name="projeto", on_delete=models.PROTECT, related_name="notes")
    text = models.TextField("observação")

    class Meta:
        verbose_name = "observação do projeto"
        verbose_name_plural = "observações do projeto"
        ordering = ["-created_at"]
        constraints = [models.CheckConstraint(condition=~Q(text=""), name="projects_note_has_text")]

    def __str__(self):
        return self.text[:60]


class NoticeEvent(ArchivableModel, AuditedModel):
    """One thing to tell the client. The unresolved events of a project are its single pending notice."""

    project = models.ForeignKey(Project, verbose_name="projeto", on_delete=models.PROTECT, related_name="notices")
    kind = models.CharField("tipo", max_length=20, choices=NoticeKind.choices)
    # Never carries amounts, suppliers or billing links: visibility is by kind.
    text = models.CharField("aviso", max_length=200)
    # The datum the event reports (schedule date, one etapa's deadline): one pending event each.
    subject = models.CharField("assunto", max_length=60, blank=True)
    resolved_at = models.DateTimeField("resolvido em", null=True, blank=True)
    resolved_by = models.ForeignKey("core.TeamMember", verbose_name="resolvido por", null=True, blank=True,
                                    on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "aviso ao cliente"
        verbose_name_plural = "avisos ao cliente"
        ordering = ["created_at", "pk"]
        constraints = [
            models.CheckConstraint(condition=Q(kind__in=NoticeKind.values), name="projects_notice_kind_valid"),
            models.CheckConstraint(condition=~Q(text=""), name="projects_notice_has_text"),
            models.CheckConstraint(
                condition=Q(resolved_at__isnull=True, resolved_by__isnull=True)
                | Q(resolved_at__isnull=False, resolved_by__isnull=False),
                name="projects_notice_resolved_by_and_at"),
            models.UniqueConstraint(
                fields=["project", "subject"],
                condition=~Q(subject="") & Q(resolved_at__isnull=True, archived_at__isnull=True),
                name="projects_notice_one_pending_per_subject"),
        ]

    def __str__(self):
        return self.text


class ConferenceTemplate(AuditedModel):
    """The team's conference items of one service type, copied into new projects. [] means no items."""

    service_type = models.CharField("tipo", max_length=30, choices=ServiceType.choices, unique=True)
    items = models.JSONField("itens", default=list, blank=True)

    class Meta:
        verbose_name = "modelo de conferência"
        verbose_name_plural = "modelos de conferência"
        ordering = ["service_type"]
        constraints = [
            models.CheckConstraint(condition=Q(service_type__in=ServiceType.values),
                                   name="projects_conference_template_type_valid"),
        ]

    def __str__(self):
        return self.get_service_type_display()
