"""Contacts and tasks (system design §3.2, §4.4 to §4.6)."""
from functools import reduce
from operator import and_

from django.db import models
from django.db.models import Q

from apps.core.codes import next_child_code
from apps.core.models import AREAS, ArchivableModel, AuditedModel


class ContactKind(models.TextChoices):
    CALL = "call", "Ligação"
    WHATSAPP = "whatsapp", "WhatsApp"
    EMAIL = "email", "E-mail"
    MEETING = "meeting", "Reunião"
    TECHNICAL_VISIT = "technical_visit", "Visita técnica"
    QUOTE_PRESENTATION = "quote_presentation", "Apresentação de orçamento"
    AFTER_SALES = "after_sales", "Pós-venda"
    OTHER = "other", "Outro"
    DELIVERY_MEETING = "delivery_meeting", "Reunião de entrega"


# May be booked ahead, still without notes; the other kinds say what was talked.
MEETING_KINDS = [ContactKind.MEETING, ContactKind.TECHNICAL_VISIT, ContactKind.QUOTE_PRESENTATION,
                 ContactKind.AFTER_SALES, ContactKind.DELIVERY_MEETING]


class Satisfaction(models.TextChoices):
    SATISFIED = "satisfied", "Satisfeito"
    WITH_RESERVATIONS = "with_reservations", "Satisfeito com ressalvas"
    UNSATISFIED = "unsatisfied", "Insatisfeito"


class TaskStatus(models.TextChoices):
    TODO = "todo", "A fazer"
    IN_PROGRESS = "in_progress", "Em andamento"
    DONE = "done", "Concluída"


class Contact(ArchivableModel, AuditedModel):
    """One conversation, meeting or visit with a lead, or with a prospect or client."""

    code = models.CharField("código", max_length=24, unique=True, editable=False)
    lead = models.ForeignKey("people.Lead", verbose_name="lead", null=True, blank=True, on_delete=models.PROTECT,
                             related_name="contacts")
    client = models.ForeignKey("people.Client", verbose_name="prospect ou cliente", null=True, blank=True,
                               on_delete=models.PROTECT, related_name="contacts")
    project = models.ForeignKey("projects.Project", verbose_name="projeto", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="contacts")
    quotes = models.ManyToManyField("sales.Quote", verbose_name="orçamentos ligados", blank=True,
                                    through="ContactQuote", related_name="contacts")
    kind = models.CharField("tipo", max_length=20, choices=ContactKind.choices)
    area = models.CharField("área", max_length=10, choices=AREAS, default="comercial")
    happens_on = models.DateField("data")
    happens_at = models.TimeField("hora", null=True, blank=True)
    text = models.TextField("o que foi conversado", blank=True)
    # Who gets the goal credit; a lead's contacts keep it when carried to the prospect.
    registered_by = models.ForeignKey("core.TeamMember", verbose_name="registrado por", on_delete=models.PROTECT,
                                      related_name="+")
    team = models.ManyToManyField("core.TeamMember", verbose_name="participantes da Viktra", blank=True,
                                  through="ContactParticipant", through_fields=("contact", "member"),
                                  related_name="contacts")
    client_participants = models.CharField("participantes do cliente", max_length=120, blank=True)
    satisfaction = models.CharField("satisfação do cliente", max_length=20, choices=Satisfaction.choices,
                                    blank=True)

    class Meta:
        verbose_name = "contato"
        verbose_name_plural = "contatos"
        ordering = ["-happens_on", "-pk"]
        constraints = [
            # Virar prospect moves the contact from the lead to the client; the code stays.
            models.CheckConstraint(
                condition=Q(lead__isnull=False, client__isnull=True) | Q(lead__isnull=True, client__isnull=False),
                name="work_contact_of_lead_or_client"),
            models.CheckConstraint(condition=Q(project__isnull=True) | Q(client__isnull=False),
                                   name="work_contact_project_needs_client"),
            models.CheckConstraint(condition=Q(kind__in=ContactKind.values), name="work_contact_kind_valid"),
            models.CheckConstraint(condition=Q(area__in=[area for area, _ in AREAS]), name="work_contact_area_valid"),
            models.CheckConstraint(condition=Q(kind__in=MEETING_KINDS) | ~Q(text=""),
                                   name="work_contact_text_unless_meeting"),
            models.CheckConstraint(condition=Q(satisfaction="") | Q(satisfaction__in=Satisfaction.values),
                                   name="work_contact_satisfaction_valid"),
            models.CheckConstraint(condition=Q(satisfaction="") | Q(kind=ContactKind.DELIVERY_MEETING),
                                   name="work_contact_satisfaction_only_in_delivery"),
            models.CheckConstraint(
                condition=~Q(kind=ContactKind.DELIVERY_MEETING) | Q(project__isnull=False),
                name="work_contact_delivery_has_project"),
            models.CheckConstraint(condition=Q(satisfaction="") | ~Q(text=""),
                                   name="work_contact_held_delivery_has_notes"),
            models.UniqueConstraint(
                fields=["project"],
                condition=Q(kind=ContactKind.DELIVERY_MEETING, satisfaction="", archived_at__isnull=True),
                name="work_contact_one_open_delivery"),
        ]

    def __str__(self):
        return f"{self.code} · {self.get_kind_display()}"

    def save(self, *args, **kwargs):
        if self._state.adding and not self.code:
            parent = self.client.cli_code or self.client.psp_code if self.client_id else self.lead.code
            self.code = next_child_code(parent, "C")
        super().save(*args, **kwargs)


class ContactParticipant(AuditedModel):
    """One person of the team in a contact."""

    contact = models.ForeignKey(Contact, verbose_name="contato", on_delete=models.PROTECT,
                                related_name="participants")
    member = models.ForeignKey("core.TeamMember", verbose_name="pessoa", on_delete=models.PROTECT,
                               related_name="+")

    class Meta:
        verbose_name = "participante do contato"
        verbose_name_plural = "participantes do contato"
        constraints = [models.UniqueConstraint(fields=["contact", "member"], name="work_participant_once")]

    def __str__(self):
        return f"{self.contact.code} · {self.member}"


class ContactQuote(AuditedModel):
    """One quote a contact is about."""

    contact = models.ForeignKey(Contact, verbose_name="contato", on_delete=models.PROTECT,
                                related_name="quote_links")
    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", on_delete=models.PROTECT,
                              related_name="contact_links")

    class Meta:
        verbose_name = "orçamento do contato"
        verbose_name_plural = "orçamentos do contato"
        constraints = [models.UniqueConstraint(fields=["contact", "quote"], name="work_contact_quote_once")]

    def __str__(self):
        return f"{self.contact.code} · {self.quote.code}"


LINKS = ["lead", "client", "quote", "project"]
AT_MOST_ONE_LINK = reduce(and_, (
    Q(**{f"{a}__isnull": True}) | Q(**{f"{b}__isnull": True})
    for i, a in enumerate(LINKS) for b in LINKS[i + 1:]))


class Task(ArchivableModel, AuditedModel):
    """A request from one person to another, or to oneself, with a deadline and an optional link."""

    what = models.CharField("o que fazer", max_length=200)
    requested_by = models.ForeignKey("core.TeamMember", verbose_name="pedida por", on_delete=models.PROTECT,
                                     related_name="requested_tasks")
    responsible = models.ForeignKey("core.TeamMember", verbose_name="responsável", on_delete=models.PROTECT,
                                    related_name="tasks")
    deadline = models.DateField("prazo")
    status = models.CharField("situação", max_length=20, choices=TaskStatus.choices, default=TaskStatus.TODO)

    lead = models.ForeignKey("people.Lead", verbose_name="lead", null=True, blank=True, on_delete=models.PROTECT,
                             related_name="tasks")
    client = models.ForeignKey("people.Client", verbose_name="prospect ou cliente", null=True, blank=True,
                               on_delete=models.PROTECT, related_name="tasks")
    quote = models.ForeignKey("sales.Quote", verbose_name="orçamento", null=True, blank=True,
                              on_delete=models.PROTECT, related_name="tasks")
    project = models.ForeignKey("projects.Project", verbose_name="projeto", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="tasks")
    # The contact this is an action item of, besides the link above.
    contact = models.ForeignKey(Contact, verbose_name="contato", null=True, blank=True, on_delete=models.PROTECT,
                                related_name="tasks")

    done_at = models.DateTimeField("concluída em", null=True, blank=True)
    done_by = models.ForeignKey("core.TeamMember", verbose_name="concluída por", null=True, blank=True,
                                on_delete=models.PROTECT, related_name="+")
    reopen_reason = models.CharField("motivo da reabertura", max_length=200, blank=True)
    # The menu number: new to who does it, or done and not yet seen by who asked.
    seen_by_responsible = models.BooleanField("vista por quem faz", default=False)
    seen_by_requester = models.BooleanField("conclusão vista por quem pediu", default=False)

    class Meta:
        verbose_name = "tarefa"
        verbose_name_plural = "tarefas"
        ordering = ["deadline", "pk"]
        constraints = [
            models.CheckConstraint(condition=~Q(what=""), name="work_task_has_what"),
            models.CheckConstraint(condition=Q(status__in=TaskStatus.values), name="work_task_status_valid"),
            models.CheckConstraint(
                condition=Q(status=TaskStatus.DONE, done_at__isnull=False, done_by__isnull=False)
                | ~Q(status=TaskStatus.DONE) & Q(done_at__isnull=True, done_by__isnull=True),
                name="work_task_done_matches_status"),
            models.CheckConstraint(condition=AT_MOST_ONE_LINK, name="work_task_one_link"),
        ]

    def __str__(self):
        return self.what
