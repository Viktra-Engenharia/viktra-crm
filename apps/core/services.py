"""Excluir definitivamente a lead, a prospect or client, a quote or a site, with everything that hangs from it.

The one exception to "nothing is deleted": the rows and their history leave the database, and only a
DeletionRecord (kind, code, who, when) stays. Admin and Diretoria only. Whatever has money registered is not
deleted. Codes are never handed out again.
"""
import hashlib
from dataclasses import dataclass

from django.db import transaction
from django.db.models import Q

from apps.core.audit import StaleObject, use_actor
from apps.core.models import DeletionRecord
from apps.core.permissions import can_delete
from apps.core.screens import as_id
from apps.core.templatetags.fmt import date_br
from apps.money.models import AdvanceApproval, Installment, Payment, Purchase, QuoteCost
from apps.people.models import Client, Lead
from apps.people.services import acting_member, release_client_code
from apps.projects.models import NoticeEvent, Project, ProjectNote, ProjectStage, StageActivity
from apps.sales.models import Quote, QuoteChecklistItem, QuoteValue, Status
from apps.sites.models import Site
from apps.sites.services import release_work_code
from apps.work.models import Contact, ContactKind, ContactParticipant, ContactQuote, Task

MODELS = {"lead": Lead, "client": Client, "quote": Quote, "site": Site}
# Children before what they point to, so that no on_delete=PROTECT is in the way.
DELETE_ORDER = (Task, ContactParticipant, ContactQuote, Contact, NoticeEvent, ProjectNote, StageActivity, ProjectStage,
                Installment, Purchase, AdvanceApproval, QuoteCost, QuoteValue, QuoteChecklistItem, Project, Quote,
                Site, Client, Lead)
# What never changes quote.
OF_A_QUOTE = (ContactQuote, Installment, Purchase, AdvanceApproval, QuoteCost, QuoteValue, QuoteChecklistItem)
# Every relation that points to one of those, each handled in _scope (a Payment refuses the deletion). A test
# compares this with the models: a new relation has to be decided there before it is listed here.
RELATIONS = (
    "people.Client.lead", "sites.Site.client", "sales.Quote.client", "sales.Quote.site",
    "sales.QuoteValue.quote", "sales.QuoteChecklistItem.quote",
    "projects.Project.quote", "projects.Project.site", "projects.ProjectStage.project",
    "projects.StageActivity.stage", "projects.ProjectNote.project", "projects.NoticeEvent.project",
    "money.Installment.quote", "money.Payment.installment", "money.QuoteCost.quote", "money.Purchase.quote",
    "money.AdvanceApproval.quote",
    "work.Contact.lead", "work.Contact.client", "work.Contact.project", "work.Contact.quotes",
    "work.ContactParticipant.contact", "work.ContactQuote.contact", "work.ContactQuote.quote",
    "work.Task.lead", "work.Task.client", "work.Task.quote", "work.Task.project", "work.Task.contact",
)

ONLY_ADMIN = "Só Admin e Diretoria excluem definitivamente."
GONE = "Este registro não existe mais. Recarregue a página."


class DeletionError(Exception):
    """A rule refused the deletion; the message is shown to the person."""


@dataclass(frozen=True)
class Group:
    """One kind of thing that goes together; `items` names them, and is empty when the count says enough."""

    label: str
    count: int
    items: tuple[str, ...] = ()


@dataclass(frozen=True)
class Preview:
    """What one deletion would take, as the dialog shows it."""

    name: str  # "Orçamento ORC-001"
    heading: str  # with the name of the record
    code: str  # the one kept in the DeletionRecord
    version: int
    seen: str  # changes when what is in scope changes
    groups: tuple[Group, ...]
    kept: tuple[str, ...]  # contacts that stay and lose the link
    released: tuple[str, ...]  # CLI and OBR codes that stop being valid
    won: bool  # a won sale goes, so goals of past months change
    blockers: tuple[str, ...]
    gone: dict  # kind -> ids, to know whether the page on screen still exists

    def ids(self, kind: str) -> set[int]:
        return self.gone.get(kind, set())


@dataclass
class _Scope:
    root: object
    rows: dict  # model -> what is deleted, in DELETE_ORDER
    unlinked: list  # contacts that stay
    clients: list  # surviving prospects or clients whose CLI code goes
    sites: list  # surviving sites whose OBR code goes
    blockers: list


def _member(actor):
    me = acting_member(actor)
    if not can_delete(me):
        raise DeletionError(ONLY_ADMIN)
    return me


def _roots(kind, pk):
    """The leads, prospects, sites and quotes the deletion starts from, as querysets."""
    leads, clients = Lead.all_objects.none(), Client.all_objects.none()
    sites, quotes = Site.all_objects.none(), Quote.all_objects.none()
    if kind == "lead":
        leads = Lead.all_objects.filter(pk=pk)
    elif kind == "client":
        clients = Client.all_objects.filter(pk=pk)
        leads = Lead.all_objects.filter(client__pk=pk)
        sites = Site.all_objects.filter(client_id=pk)
        quotes = Quote.all_objects.filter(Q(client_id=pk) | Q(site__in=sites))
    elif kind == "site":
        sites = Site.all_objects.filter(pk=pk)
        quotes = Quote.all_objects.filter(site_id=pk)
    else:
        quotes = Quote.all_objects.filter(pk=pk)
    return leads, clients, sites, quotes


def _projects_of(sites, quotes):
    # A cancelled sale leaves an archived project at its site even if the quote later moves to another.
    return Project.all_objects.filter(Q(quote__in=quotes) | Q(site__in=sites))


def _lock(kind, pk):
    """Quotes first, as money and winning do, then the person, the place, the lead and the projects."""
    leads, clients, sites, quotes = _roots(kind, pk)
    projects = _projects_of(sites, quotes)
    for model, wanted in (
        (Quote, Q(pk__in=quotes.values("pk")) | Q(pk__in=projects.values("quote_id"))),
        (Client, Q(pk__in=clients.values("pk")) | Q(pk__in=quotes.values("client_id"))),
        (Site, Q(pk__in=sites.values("pk")) | Q(pk__in=quotes.values("site_id"))
         | Q(pk__in=projects.values("site_id"))),
        (Lead, Q(pk__in=leads.values("pk"))),
        (Project, Q(pk__in=projects.values("pk"))),
    ):
        list(model.all_objects.select_for_update().filter(wanted).order_by("pk").values_list("pk", flat=True))


def _losing_client_codes(quotes, projects, going):
    """Survivors whose sales all go with these (the rule of cancel_sale)."""
    quote_ids, project_ids = [quote.pk for quote in quotes], [project.pk for project in projects]
    lost = ({quote.client_id for quote in quotes if quote.status == Status.WON}
            | {project.quote.client_id for project in projects if not project.is_archived})
    return [client for client in Client.all_objects.filter(pk__in=lost - going).exclude(cli_code="")
            if not Quote.all_objects.filter(client=client, status=Status.WON).exclude(pk__in=quote_ids).exists()
            and not Project.objects.filter(quote__client=client).exclude(pk__in=project_ids).exists()]


def _losing_work_codes(quotes, projects, going):
    quote_ids, project_ids = [quote.pk for quote in quotes], [project.pk for project in projects]
    lost = ({quote.site_id for quote in quotes if quote.status == Status.WON}
            | {project.site_id for project in projects if not project.is_archived})
    return [site for site in Site.all_objects.filter(pk__in=lost - going).exclude(obr_code="")
            if not Quote.all_objects.filter(site=site, status=Status.WON).exclude(pk__in=quote_ids).exists()
            and not Project.objects.filter(site=site).exclude(pk__in=project_ids).exists()]


def _money_blockers(quotes, projects):
    blockers = []
    wanted = Q(pk__in=[quote.pk for quote in quotes]) | Q(pk__in=[project.quote_id for project in projects])
    for quote in Quote.all_objects.filter(wanted).order_by("pk"):
        why = []
        if Payment.objects.filter(installment__quote=quote).exists():
            why.append("pagamento registrado (estornado também conta)")
        if Purchase.all_objects.filter(quote=quote, actual_value__isnull=False).exists():
            why.append("compra de material já feita")
        if why:
            blockers.append(f"{quote.code}: tem {' e '.join(why)}.")
    return blockers


def _scope(kind, pk) -> _Scope:
    pk = as_id(pk)
    root = pk and MODELS[kind].all_objects.filter(pk=pk).first()
    if not root:
        raise DeletionError(GONE)
    leads, clients, sites, quotes = (list(found.order_by("pk")) for found in _roots(kind, pk))
    projects = list(_projects_of(sites, quotes).select_related("quote").order_by("pk"))
    blockers = _money_blockers(quotes, projects)
    if kind == "lead":
        converted = Client.all_objects.filter(lead=root).first()
        if converted is not None:
            blockers.append(f"Este lead virou o prospect {converted.psp_code}. "
                            "Para apagar tudo, exclua o prospect.")

    # A reunião de entrega cannot exist without its project; other contacts of a project are about the person.
    contacts = list(Contact.all_objects.filter(
        Q(lead__in=leads) | Q(client__in=clients) | Q(project__in=projects, kind=ContactKind.DELIVERY_MEETING),
    ).order_by("pk"))
    unlinked = list(Contact.all_objects.filter(Q(quotes__in=quotes) | Q(project__in=projects))
                    .exclude(pk__in=[contact.pk for contact in contacts]).distinct().order_by("pk"))
    tasks = Task.all_objects.filter(Q(lead__in=leads) | Q(client__in=clients) | Q(quote__in=quotes)
                                    | Q(project__in=projects) | Q(contact__in=contacts))
    stages = list(ProjectStage.objects.filter(project__in=projects))

    rows = {
        Task: tasks,
        ContactParticipant: ContactParticipant.objects.filter(contact__in=contacts),
        ContactQuote: ContactQuote.objects.filter(Q(contact__in=contacts) | Q(quote__in=quotes)),
        Contact: contacts,
        NoticeEvent: NoticeEvent.all_objects.filter(project__in=projects),
        ProjectNote: ProjectNote.all_objects.filter(project__in=projects),
        StageActivity: StageActivity.all_objects.filter(stage__in=stages),
        ProjectStage: stages,
        Installment: Installment.all_objects.filter(quote__in=quotes),
        Purchase: Purchase.all_objects.filter(quote__in=quotes),
        AdvanceApproval: AdvanceApproval.objects.filter(quote__in=quotes),
        QuoteCost: QuoteCost.objects.filter(quote__in=quotes),
        QuoteValue: QuoteValue.all_objects.filter(quote__in=quotes),
        QuoteChecklistItem: QuoteChecklistItem.all_objects.filter(quote__in=quotes),
        Project: projects,
        Quote: quotes,
        Site: sites,
        Client: clients,
        Lead: leads,
    }
    return _Scope(
        root=root, rows={model: list(rows[model]) for model in DELETE_ORDER}, unlinked=unlinked,
        clients=_losing_client_codes(quotes, projects, {client.pk for client in clients}),
        sites=_losing_work_codes(quotes, projects, {site.pk for site in sites}), blockers=blockers)


def _named(record):
    """What the record is called, and the code kept when it is deleted."""
    if isinstance(record, Lead):
        return f"Lead {record.code}", record.name, record.code
    if isinstance(record, Client):
        word, code = ("Cliente", record.cli_code) if record.is_client else ("Prospect", record.psp_code)
        return f"{word} {code}", " · ".join(filter(None, [record.name, record.is_client and record.psp_code])), \
            record.psp_code
    if isinstance(record, Quote):
        return f"Orçamento {record.code}", f"{record.title} · {record.client.name}", record.code
    work = f"obra {record.obr_code} · " if record.is_work else ""
    return f"Empreendimento {record.emp_code}", f"{work}{record.address}, {record.city}", record.emp_code


# (model, label in the dialog, how each one is named; None shows only the count)
SHOWN = (
    (Lead, "Lead de origem", lambda lead: f"{lead.code} · {lead.name}"),
    (Quote, "Orçamentos", lambda quote: f"{quote.code} · {quote.title}"),
    (Site, "Empreendimentos", lambda site: f"{site.emp_code} · {site.address}, {site.city}"),
    (Project, "Projetos", str),
    (Contact, "Contatos", lambda c: f"{c.code} · {c.get_kind_display()} · {date_br(c.happens_on)}"),
    (Task, "Tarefas", str),
    (Installment, "Parcelas", str),
    (QuoteValue, "Valores estimados", None),
    (QuoteChecklistItem, "Itens da checklist", None),
    (QuoteCost, "Custos estimados", None),
    (Purchase, "Compras de material", None),
    (AdvanceApproval, "Avanços autorizados", None),
    (ProjectStage, "Etapas de projeto", None),
    (StageActivity, "Atividades", None),
    (ProjectNote, "Observações de projeto", None),
    (NoticeEvent, "Avisos ao cliente", None),
)


def _preview(scope: _Scope) -> Preview:
    name, about, code = _named(scope.root)
    groups = []
    for model, label, named in SHOWN:
        found = [row for row in scope.rows[model] if not (model is type(scope.root) and row.pk == scope.root.pk)]
        if found:
            groups.append(Group(label, len(found), tuple(named(row) for row in found) if named else ()))
    everything = [f"{model._meta.label}:{row.pk}" for model, found in scope.rows.items() for row in found]
    everything += [f"kept:{contact.pk}" for contact in scope.unlinked]
    gone = {kind: {row.pk for row in scope.rows[model]} for kind, model in MODELS.items()}
    return Preview(
        name=name, heading=f"{name} · {about}", code=code, version=scope.root.version,
        seen=hashlib.sha256(" ".join(sorted(everything)).encode()).hexdigest(),
        groups=tuple(groups), kept=tuple(contact.code for contact in scope.unlinked),
        released=tuple([f"código de cliente {client.cli_code}" for client in scope.clients]
                       + [f"código de obra {site.obr_code}" for site in scope.sites]),
        won=bool(scope.rows[Project]) or any(quote.status == Status.WON for quote in scope.rows[Quote]),
        blockers=tuple(scope.blockers), gone=gone)


def preview(actor, kind: str, pk) -> Preview:
    """What deleting would take, and why it cannot be done, if it cannot."""
    _member(actor)
    return _preview(_scope(kind, pk))


def delete_record(actor, kind: str, pk, expected_version: int, seen: str) -> Preview:
    """Delete everything the person was shown, in one transaction; returns what went.

    expected_version and seen come from the preview on screen: a record changed since, or something newly
    linked to it, raises StaleObject.
    """
    with transaction.atomic():
        me = _member(actor)
        if as_id(pk):
            _lock(kind, pk)
        scope = _scope(kind, pk)
        shown = _preview(scope)
        if (shown.version, shown.seen) != (expected_version, seen):
            raise StaleObject()
        if shown.blockers:
            raise DeletionError(" ".join(["Não dá para excluir.", *shown.blockers]))
        with use_actor(me):
            _delete(scope)
            for client in scope.clients:
                release_client_code(me, client)
            for site in scope.sites:
                release_work_code(me, site)
        DeletionRecord.objects.create(kind=kind, code=shown.code, deleted_by=me)
    return shown


def _delete(scope: _Scope) -> None:
    going = {model: [row.pk for row in found] for model, found in scope.rows.items()}
    for contact in scope.unlinked:
        if contact.project_id in going[Project]:
            contact.project = None
            contact.save()
    for model in DELETE_ORDER:
        # Through the collector, not a raw delete: the signal makes the lists on screen refresh.
        model._base_manager.filter(pk__in=going[model]).delete()
    # Last, because deleting writes one more history row. Links removed earlier are only in the history.
    for model in DELETE_ORDER:
        wanted = Q(id__in=going[model])
        # Rows of a quote or a contact that goes, even if they were removed long ago.
        if model in OF_A_QUOTE:
            wanted |= Q(quote_id__in=going[Quote])
        if model in (ContactQuote, ContactParticipant):
            wanted |= Q(contact_id__in=going[Contact])
        model.history.filter(wanted).delete()
