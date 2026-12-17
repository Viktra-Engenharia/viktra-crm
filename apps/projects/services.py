"""Rules of projects, etapas and client notices (system design §4.3 to §4.6). The views only call these.

expected_version is the version the person saw: anything newer raises StaleObject. A project that is archived,
or whose obra is archived, has its etapas, schedule, delivery meeting and conclusion frozen.
Every change locks the project row first, so nobody concludes a project while another person reopens an etapa.
"""
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, time
from functools import wraps
from typing import Any

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import QuerySet
from django.utils import timezone

from apps.core.audit import StaleObject, use_actor
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale, can_collect, can_see_costs
from apps.money import services as money
from apps.projects.models import (ConferenceTemplate, NoticeEvent, NoticeKind, Project, ProjectNote, ProjectStage,
                                  StageActivity, StageKind, Status)
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import Quote
from apps.sales.models import Status as QuoteStatus
from apps.work.models import Contact, ContactKind, Satisfaction, TaskStatus

NOT_SIGNED_IN = "Entre de novo para continuar."
INACTIVE_PERSON = "O responsável precisa ser uma pessoa ativa da equipe. Escolha outra pessoa em Responsável."
# Subjects of the notices that have one pending event at a time.
SCHEDULE, MATERIALS, INSTALLATION = "schedule", "materials", "installation"
DELIVERY = "delivery_meeting"
MONTHS = ("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")
TECHNICAL_FIELDS = ("consumer_unit", "utility", "service_entrance", "roof", "site_contact", "capacity",
                    "equipment", "warranty", "photos_link", "art_link", "homologation_link")

# Starting examples only, until engineering sends the real lists (§3.3).
ACTIVITY_EXAMPLES = {
    Sector.SOLAR: {
        StageKind.SURVEY: ["Visita no local", "Projeto elétrico", "Homologação na concessionária"],
        StageKind.TESTING: ["Vistoria da concessionária", "Ativação do sistema"],
    },
    Sector.CLIMATE: {StageKind.INSTALLATION: ["Instalação hidráulica", "Instalação elétrica"]},
    Sector.POOL: {StageKind.SURVEY: ["Dimensionamento"]},
    Sector.ELECTRICAL: {StageKind.SURVEY: ["Projeto / ART"]},
}
CONFERENCE_EXAMPLES = {
    ServiceType.SOLAR_RESIDENTIAL: [
        "Módulos fixados e sem danos", "Cabos e conexões CC conferidos", "Inversor ligado e no Wi-Fi",
        "Aterramento medido", "Cliente orientado sobre o aplicativo"],
    ServiceType.SOLAR_COMMERCIAL: [
        "Módulos e estrutura fixados", "Conexões CC conferidas", "Inversor e proteções testados",
        "Aterramento e SPDA conferidos", "Monitoramento funcionando"],
    ServiceType.SOLAR_RURAL: [
        "Estrutura firme no solo ou no telhado", "Cabos protegidos do tempo", "Inversor e proteções testados",
        "Aterramento medido", "Monitoramento funcionando"],
    ServiceType.SOLAR_STORAGE: [
        "Baterias fixadas e ventiladas", "Cabos e proteções conferidos", "Inversor híbrido configurado",
        "Teste de queda de energia feito", "Cliente orientado sobre o uso"],
    ServiceType.BOILER: [
        "Reservatório sem vazamentos", "Válvula de segurança testada", "Aquecimento na temperatura certa",
        "Isolamento térmico conferido"],
    ServiceType.SOLAR_HEATER: [
        "Placas fixadas e sem vazamentos", "Circulação de água testada", "Isolamento das tubulações conferido",
        "Reservatório e válvulas testados", "Cliente orientado sobre o uso"],
    ServiceType.POOL_HEATING: [
        "Trocador de calor sem vazamentos", "Circulação de água testada", "Temperatura combinada alcançada",
        "Comandos e proteções conferidos"],
    ServiceType.POOL_AUTOMATION: [
        "Comandos respondem pelo aplicativo", "Bomba e filtro ligam e desligam",
        "Iluminação e acionamentos testados", "Cliente orientado sobre o uso"],
    ServiceType.ELECTRICAL_UPGRADE: [
        "Quadro identificado e organizado", "Disjuntores e DRs testados", "Aterramento medido",
        "Circuitos sem aquecimento", "Documentos da adequação separados"],
    ServiceType.SERVICE_ENTRANCE: [
        "Caixa e poste firmes", "Aterramento medido", "Disjuntor geral conferido",
        "Padrão aceito pela concessionária"],
    ServiceType.MAINTENANCE: [
        "Defeito corrigido e testado", "Conexões reapertadas", "Quadro limpo e identificado",
        "Cliente avisado do que foi feito"],
    ServiceType.EV_CHARGER: [
        "Circuito dedicado conferido", "Proteções e DR testados", "Carga de teste no veículo",
        "Aterramento medido", "Cliente orientado sobre o uso"],
}


class ProjectError(Exception):
    """A rule refused the change; the message is shown to the person."""


@dataclass(frozen=True)
class Pending:
    blockers: tuple[str, ...]
    warnings: tuple[str, ...]


def _stored_member(actor):
    """The actor as stored now, or None: an old object may hide a deactivation or a lost profile."""
    return TeamMember.objects.filter(pk=getattr(actor, "pk", None), active=True).first()


def _operation(rule):
    """One rule: an active person, one transaction, every save stamped with who did it."""
    @wraps(rule)
    def run(actor, *args, **kwargs):
        with transaction.atomic():
            me = _stored_member(actor)
            if me is None:
                raise ProjectError(NOT_SIGNED_IN)
            with use_actor(me):
                return rule(me, *args, **kwargs)
    return run


def _check_version(record, expected_version):
    if record.version != expected_version:
        raise StaleObject()


def _current(model, pk, expected_version):
    """The row as it is now, locked, provided the person saw this version of it."""
    record = model._base_manager.select_for_update().get(pk=pk)
    _check_version(record, expected_version)
    return record


def _lock_project(pk, action=""):
    """Lock the project and its obra; with an action, refuse it when either is archived.

    no_key: whoever just inserted a contact or task pointing here does not deadlock with another doing the same.
    """
    project = Project.all_objects.select_for_update(no_key=True).select_related("site").get(pk=pk)
    if action and project.is_archived:
        raise ProjectError(f"Este projeto está arquivado. Desarquive antes de {action}.")
    if action and project.site.is_archived:
        raise ProjectError(f"A obra deste projeto está arquivada. Desarquive a obra antes de {action}.")
    return project


def _open_stage(stage, expected_version):
    project = _lock_project(stage.project_id, "mexer nas etapas")
    return project, _current(ProjectStage, stage.pk, expected_version)


def _open_activity(activity, expected_version):
    _lock_project(activity.stage.project_id, "mexer nas etapas")
    current = StageActivity.all_objects.select_for_update().get(pk=activity.pk)
    if current.is_archived:
        raise ProjectError("Atividade não encontrada nesta etapa.")
    _check_version(current, expected_version)
    return current


def _lock_notes(project_id):
    """Observações stop only with the project archived, not with its obra."""
    project = _lock_project(project_id)
    if project.is_archived:
        raise ProjectError("Este projeto está arquivado. Desarquive antes de mexer nas observações.")
    return project


def _correct_notice(actor, project, subject, text):
    """The reported datum was undone: rewrite the pending notice about it, if there is one."""
    if NoticeEvent.objects.filter(project=project, subject=subject, resolved_at__isnull=True).exists():
        raise_notice(actor, project, NoticeKind.DEADLINE, text, subject=subject)


def _day(value):
    return f"{value.day:02d} {MONTHS[value.month - 1]} {value.year}"


def _reais(cents):
    return f"R$ {cents // 100:,}".replace(",", ".") + f",{cents % 100:02d}"


def _fold(text):
    """Without accents and case, to tell whether two names are the same."""
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char)).casefold()


def _meeting_state(project):
    meetings = list(project.contacts.filter(kind=ContactKind.DELIVERY_MEETING).order_by("happens_on", "happens_at"))
    booked = next((meeting for meeting in meetings if not meeting.satisfaction), None)
    if booked:
        at = f"{booked.happens_on:%d/%m}" + (f" às {booked.happens_at:%H:%M}" if booked.happens_at else "")
        return f" (reunião de entrega marcada para {at}, ainda não realizada)"
    if meetings:
        return " (reunião de entrega já realizada: marque a etapa como feita)"
    return " (sem reunião de entrega marcada)"


def _pending(actor, project):
    blockers = []
    for stage in project.stages.all():
        if stage.done or stage.na_reason:
            continue
        line = f"Falta concluir a etapa «{stage.get_kind_display()}»"
        blockers.append(line + (_meeting_state(project) if stage.kind == StageKind.HANDOVER else ""))
    warnings = [f"Tarefa aberta: {task.what} (com {task.responsible.name})"
                for task in project.tasks.exclude(status=TaskStatus.DONE).select_related("responsible")]
    quote = project.quote
    if can_collect(actor) and quote.status == QuoteStatus.WON and not quote.is_archived:
        balance = money.outstanding_balance(quote)
        if balance > 0:
            warnings.append(f"Saldo a receber: {_reais(balance)}")
    return Pending(tuple(blockers), tuple(warnings))


@_operation
def create_project(actor: TeamMember, quote: Quote, *, technical_responsible: TeamMember | None = None) -> Project:
    """§4.3: inside the winning transaction, one project with the contract etapa done and the six open."""
    quote = (Quote.all_objects.select_for_update(of=("self",), no_key=True)
             .select_related("site", "responsible", "contract_signed_by").get(pk=quote.pk))
    if quote.status != QuoteStatus.WON:
        raise ProjectError("Só um orçamento ganho gera um projeto.")
    if not quote.site.obr_code:
        raise ProjectError("A obra ainda não tem código OBR.")
    existing = Project.objects.filter(quote=quote).first()
    if existing:
        raise ProjectError(f"Este orçamento já gerou o projeto {existing.code}.")
    technical = technical_responsible or quote.responsible
    if not technical.active:
        raise ProjectError(INACTIVE_PERSON)

    project = Project.objects.create(quote=quote, site=quote.site, sector=quote.sector,
                                     service_type=quote.service_type, value=quote.value,
                                     technical_responsible=technical)
    items = conference_items(project.service_type)
    listed = {_fold(item) for item in items}
    for kind in StageKind:
        signed = {}
        if kind == StageKind.CONTRACT:
            signed = {"done": True, "done_on": quote.contract_signed_on, "done_by": quote.contract_signed_by}
        stage = ProjectStage.objects.create(project=project, kind=kind, **signed)
        conference = items if kind == StageKind.TESTING else []
        for name in ACTIVITY_EXAMPLES[project.sector].get(kind, []):
            if not (conference and _fold(name) in listed):
                StageActivity.objects.create(stage=stage, name=name)
        for name in conference:
            StageActivity.objects.create(stage=stage, name=name, is_conference=True)
    raise_notice(actor, project, NoticeKind.SALE, f"Venda fechada: {quote.code} virou o projeto {project.code}")
    return project


@_operation
def archive_cancelled_project(actor: TeamMember, quote: Quote, *, reason: str) -> None:
    """§4.3: Cancelar venda archives the quote's project; the caller has checked the profile."""
    if not can_cancel_sale(actor):
        raise ProjectError("Só Admin e Diretoria cancelam uma venda.")
    reason = reason.strip()
    if not reason:
        raise ProjectError("Escreva o motivo do cancelamento.")
    for project in Project.objects.select_for_update(no_key=True).filter(quote_id=quote.pk):
        project.archive(f"Venda cancelada: {reason}")
        # A meeting not held will not happen; one already held stays in the history.
        for meeting in project.contacts.filter(kind=ContactKind.DELIVERY_MEETING, satisfaction=""):
            meeting.archive(f"Venda cancelada: {reason}")


@_operation
def update_project(actor: TeamMember, project: Project, expected_version: int, **changes: Any) -> Project:
    """§3.2: edit the technical responsável and the technical data."""
    if changes.keys() - {"technical_responsible", *TECHNICAL_FIELDS}:
        raise ProjectError("Este campo não pode ser alterado por aqui.")
    project = _lock_project(project.pk)
    _check_version(project, expected_version)
    for name, value in changes.items():
        if name == "technical_responsible":
            if value != project.technical_responsible and (value is None or not value.active):
                raise ProjectError(INACTIVE_PERSON)
        else:
            value = (value or "").strip()
            field = Project._meta.get_field(name)
            try:
                field.clean(value, project)
            except ValidationError as error:
                if name.endswith("_link"):
                    detail = "o link precisa começar com https:// e ser um endereço válido."
                else:
                    detail = " ".join(error.messages)
                raise ProjectError(f"Confira o campo {field.verbose_name}: {detail}") from None
        setattr(project, name, value)
    project.save()
    return project


@_operation
def schedule_project(actor: TeamMember, project: Project, expected_version: int, *, scheduled_on: date) -> Project:
    """§4.5: schedule or reschedule, moving Aguardando agendamento to Agendada."""
    project = _lock_project(project.pk, "agendar")
    _check_version(project, expected_version)
    if project.status == Status.DONE:
        raise ProjectError("Este projeto está concluído. Mude a situação antes de agendar.")
    if scheduled_on is None:
        raise ProjectError("Informe a data da instalação.")
    previous = project.scheduled_on
    if previous == scheduled_on and project.status != Status.AWAITING_SCHEDULE:
        return project
    project.scheduled_on = scheduled_on
    if project.status == Status.AWAITING_SCHEDULE:
        project.status = Status.SCHEDULED
    project.save()
    kind, verb = (NoticeKind.DEADLINE, "reagendada") if previous else (NoticeKind.SCHEDULING, "agendada")
    raise_notice(actor, project, kind, f"Instalação {verb} para {_day(scheduled_on)}", subject=SCHEDULE)
    return project


@_operation
def set_status(actor: TeamMember, project: Project, expected_version: int, status: str) -> Project:
    """§4.5: change the situação by hand; Concluída only through conclude_project."""
    project = _lock_project(project.pk, "mudar a situação")
    _check_version(project, expected_version)
    if status not in Status.values:
        raise ProjectError("Escolha a situação na lista.")
    if status == project.status:
        return project
    if status == Status.DONE:
        raise ProjectError("Para marcar como Concluída, use Concluir o projeto.")
    if status == Status.SCHEDULED and not project.scheduled_on:
        raise ProjectError("Para marcar como Agendada, informe a data da instalação em Agendar.")
    unscheduled = status == Status.AWAITING_SCHEDULE and project.scheduled_on is not None
    if unscheduled:
        project.scheduled_on = None
    project.status = status
    project.completed_on = None
    project.save()
    if unscheduled:
        _correct_notice(actor, project, SCHEDULE, "Instalação desmarcada, sem data por enquanto")
    return project


@_operation
def pending_to_conclude(actor: TeamMember, project: Project) -> Pending:
    """§4.5: open etapas block; open tasks and, for who collects, an outstanding balance only warn."""
    return _pending(actor, Project.all_objects.get(pk=project.pk))


@_operation
def conclude_project(actor: TeamMember, project: Project, expected_version: int, *,
                     confirmed: bool = False) -> Project:
    """§4.5: refused while an etapa is open; warnings need confirmed."""
    project = _lock_project(project.pk, "concluir")
    _check_version(project, expected_version)
    if project.status == Status.DONE:
        raise ProjectError("Este projeto já está concluído.")
    pending = _pending(actor, project)
    if pending.blockers:
        raise ProjectError(f"Não dá para concluir o projeto: {'; '.join(pending.blockers)}.")
    if pending.warnings and not confirmed:
        raise ProjectError("Há pendências abertas. Confirme para concluir mesmo assim.")
    project.status = Status.DONE
    project.completed_on = timezone.localdate()
    project.save()
    return project


@_operation
def mark_stage(actor: TeamMember, stage: ProjectStage, expected_version: int, *, done: bool) -> ProjectStage:
    """§4.5: mark or unmark an etapa; infraestrutura or instalação moves Agendada to Em andamento."""
    project, stage = _open_stage(stage, expected_version)
    if stage.done == done:
        return stage
    if stage.kind == StageKind.CONTRACT:
        raise ProjectError("O contrato assinado é condição da venda. Para desfazer, use Cancelar venda no orçamento.")
    if not done and project.status == Status.DONE:
        raise ProjectError("Este projeto está concluído: mude a situação antes de reabrir uma etapa.")
    stage.done = done
    stage.done_on, stage.done_by = (timezone.localdate(), actor) if done else (None, None)
    if done:
        stage.na_reason, stage.na_on, stage.na_by = "", None, None
    stage.save()
    starts_work = stage.kind in (StageKind.INFRASTRUCTURE, StageKind.INSTALLATION)
    if done and starts_work and project.status == Status.SCHEDULED:
        project.status = Status.IN_PROGRESS
        project.save()
    if stage.kind == StageKind.INSTALLATION:
        if done:
            raise_notice(actor, project, NoticeKind.INSTALLATION, "Instalação concluída", subject=INSTALLATION)
        else:
            withdraw_notices(actor, project, NoticeKind.INSTALLATION)
    return stage


@_operation
def edit_stage(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
               responsible: TeamMember | None, deadline: date | None) -> ProjectStage:
    """§3.2 and §4.6: responsável and prazo of an etapa; a new or changed prazo raises a notice."""
    project, stage = _open_stage(stage, expected_version)
    if responsible is not None and responsible.pk != stage.responsible_id and not responsible.active:
        raise ProjectError(INACTIVE_PERSON)
    previous = stage.deadline
    if (stage.responsible_id, previous) == (getattr(responsible, "pk", None), deadline):
        return stage
    stage.responsible, stage.deadline = responsible, deadline
    stage.save()
    if deadline != previous:
        if previous is None:
            change = f"definido: {_day(deadline)}"
        else:
            change = f"mudou: novo prazo {_day(deadline)}" if deadline else "mudou: sem prazo"
        raise_notice(actor, project, NoticeKind.DEADLINE, f"Prazo da etapa {stage.get_kind_display()} {change}",
                     subject=f"deadline:{stage.kind}")
    return stage


@_operation
def mark_not_applicable(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
                        reason: str) -> ProjectStage:
    """§4.5: needs a reason of up to 200 characters, never for the contract or a done etapa."""
    _, stage = _open_stage(stage, expected_version)
    if stage.kind == StageKind.CONTRACT:
        raise ProjectError("O contrato não pode ser marcado como “Não se aplica”: ele libera o agendamento.")
    if stage.done:
        raise ProjectError("Esta etapa já foi feita. Desmarque a etapa antes de marcar “Não se aplica”.")
    if stage.na_reason:
        raise ProjectError("Esta etapa já está como “Não se aplica”.")
    reason = reason.strip()
    if not reason:
        raise ProjectError("Escreva o motivo de a etapa não se aplicar a este projeto.")
    if len(reason) > 200:
        raise ProjectError("O motivo pode ter no máximo 200 caracteres. Escreva um motivo mais curto.")
    stage.na_reason, stage.na_on, stage.na_by = reason, timezone.localdate(), actor
    stage.save()
    return stage


@_operation
def undo_not_applicable(actor: TeamMember, stage: ProjectStage, expected_version: int) -> ProjectStage:
    """§4.5: open the etapa again."""
    project, stage = _open_stage(stage, expected_version)
    if not stage.na_reason:
        raise ProjectError("Esta etapa não está como “Não se aplica”.")
    if project.status == Status.DONE:
        raise ProjectError("Este projeto está concluído: mude a situação antes de reabrir uma etapa.")
    stage.na_reason, stage.na_on, stage.na_by = "", None, None
    stage.save()
    return stage


@_operation
def save_material_dates(actor: TeamMember, stage: ProjectStage, expected_version: int, *,
                        ordered_on: date | None, expected_on: date | None,
                        received_on: date | None) -> ProjectStage:
    """§3.2 and §4.6: pedido, previsão and recebimento of the materials etapa; the previsão raises a notice."""
    project, stage = _open_stage(stage, expected_version)
    if stage.kind != StageKind.MATERIALS:
        raise ProjectError("Estas datas ficam só na etapa Compra e recebimento de materiais.")
    if ordered_on and received_on and received_on < ordered_on:
        raise ProjectError("O recebimento não pode ser antes do pedido. Corrija uma das duas datas.")
    previous = stage.expected_on
    if (stage.ordered_on, previous, stage.received_on) == (ordered_on, expected_on, received_on):
        return stage
    stage.ordered_on, stage.expected_on, stage.received_on = ordered_on, expected_on, received_on
    stage.save()
    if expected_on and expected_on != previous:
        kind, change = ((NoticeKind.DEADLINE, "mudou para") if previous
                        else (NoticeKind.MATERIALS_FORECAST, "informada:"))
        raise_notice(actor, project, kind, f"Previsão de entrega dos materiais {change} {_day(expected_on)}",
                     subject=MATERIALS)
    elif previous and not expected_on:
        _correct_notice(actor, project, MATERIALS, "Materiais: previsão retirada, sem data por enquanto")
    return stage


def late_stages() -> QuerySet[ProjectStage]:
    """§4.4: etapas past their prazo and not closed, in live projects not concluded."""
    return (ProjectStage.objects
            .filter(done=False, na_reason="", deadline__lt=timezone.localdate(),
                    project__archived_at__isnull=True, project__site__archived_at__isnull=True)
            .exclude(project__status=Status.DONE)
            .select_related("project", "responsible")
            .order_by("deadline", "project__code", "pk"))


@_operation
def book_delivery_meeting(actor: TeamMember, project: Project, *, happens_on: date, happens_at: time,
                          team: Iterable[TeamMember], client_participants: str = "") -> Contact:
    """§4.5: one open reunião de entrega per project, with a Viktra participant; raises a notice."""
    project = _lock_project(project.pk, "mexer na reunião de entrega")
    if happens_on is None or happens_at is None:
        raise ProjectError("Informe a data e a hora da reunião de entrega.")
    wanted = {person.pk for person in team}
    people = list(TeamMember.objects.filter(pk__in=wanted, active=True))
    if not wanted:
        raise ProjectError("Escolha pelo menos uma pessoa da Viktra para a reunião.")
    if len(people) != len(wanted):
        raise ProjectError("A equipe da reunião só pode ter pessoas ativas. "
                           "Tire da lista a pessoa que não está ativa.")
    client_participants = client_participants.strip()
    if len(client_participants) > 120:
        raise ProjectError("Os participantes do cliente podem ter no máximo 120 caracteres. Escreva menos.")
    booked = project.contacts.filter(kind=ContactKind.DELIVERY_MEETING, satisfaction="").first()
    if booked:
        raise ProjectError(f"Este projeto já tem uma reunião de entrega marcada para {_day(booked.happens_on)}. "
                           "Para mudar a data, reagende a reunião.")
    meeting = Contact.objects.create(
        client=project.site.client, project=project, kind=ContactKind.DELIVERY_MEETING, area="posvenda",
        happens_on=happens_on, happens_at=happens_at, client_participants=client_participants, registered_by=actor)
    for person in people:
        meeting.participants.create(member=person)
    raise_notice(actor, project, NoticeKind.DELIVERY_MEETING,
                 f"Reunião de entrega marcada para {_meeting_time(happens_on, happens_at)}", subject=DELIVERY)
    return meeting


def _meeting_time(happens_on, happens_at):
    return f"{happens_on:%d/%m}" + (f" às {happens_at:%H:%M}" if happens_at else "")


def _open_meeting(meeting, expected_version):
    """The project and the meeting, locked, provided it can still change."""
    found = Contact.all_objects.filter(pk=meeting.pk, kind=ContactKind.DELIVERY_MEETING).first()
    if found is None:
        raise ProjectError("Reunião de entrega não encontrada neste projeto.")
    project = _lock_project(found.project_id, "mexer na reunião de entrega")
    current = _current(Contact, meeting.pk, expected_version)
    if current.is_archived:
        raise ProjectError("Esta reunião de entrega está arquivada.")
    return project, current


@_operation
def reschedule_delivery_meeting(actor: TeamMember, meeting: Contact, expected_version: int, *, happens_on: date,
                                happens_at: time) -> Contact:
    """§4.5 and §4.6: move a meeting not yet held, raising a notice."""
    project, meeting = _open_meeting(meeting, expected_version)
    if meeting.satisfaction:
        raise ProjectError("Esta reunião de entrega já foi realizada: não dá para reagendar.")
    if happens_on is None or happens_at is None:
        raise ProjectError("Informe a data e a hora da reunião de entrega.")
    if (meeting.happens_on, meeting.happens_at) == (happens_on, happens_at):
        raise ProjectError("A reunião já está marcada para essa data e hora. Escolha outra.")
    meeting.happens_on, meeting.happens_at = happens_on, happens_at
    meeting.save()
    raise_notice(actor, project, NoticeKind.DEADLINE,
                 f"Reunião de entrega reagendada para {_meeting_time(happens_on, happens_at)}", subject=DELIVERY)
    return meeting


@_operation
def hold_delivery_meeting(actor: TeamMember, meeting: Contact, expected_version: int, *, notes: str,
                          satisfaction: str) -> Contact:
    """§4.5: needs notes and satisfaction, never before the booked day; marks Entrega ao cliente done."""
    project, meeting = _open_meeting(meeting, expected_version)
    if meeting.satisfaction:
        raise ProjectError("Esta reunião de entrega já foi realizada.")
    if meeting.happens_on > timezone.localdate():
        raise ProjectError(f"A reunião está marcada para {_day(meeting.happens_on)}, depois de hoje. Se ela já "
                           "aconteceu, reagende para a data em que aconteceu e depois registre.")
    notes = notes.strip()
    if not notes:
        raise ProjectError("Escreva as anotações da reunião de entrega: o que foi conferido e combinado "
                           "com o cliente.")
    if len(notes) > 2000:
        raise ProjectError("As anotações podem ter no máximo 2000 caracteres. Escreva menos.")
    if satisfaction not in Satisfaction.values:
        raise ProjectError("Escolha como o cliente ficou: Satisfeito, Satisfeito com ressalvas ou Insatisfeito.")
    meeting.text, meeting.satisfaction = notes, satisfaction
    meeting.save()
    stage = project.stages.get(kind=StageKind.HANDOVER)
    if not stage.done and not stage.na_reason:
        mark_stage(actor, stage, stage.version, done=True)
    return meeting


@_operation
def add_activity(actor: TeamMember, stage: ProjectStage, name: str) -> StageActivity:
    """§3.3: add an atividade; in Testes e conferência it is a conference item."""
    _lock_project(stage.project_id, "mexer nas etapas")
    name = name.strip()
    if not name:
        raise ProjectError("Escreva o nome da atividade.")
    if len(name) > 120:
        raise ProjectError("O nome da atividade pode ter no máximo 120 caracteres. Escreva um nome mais curto.")
    if any(_fold(other.name) == _fold(name) for other in StageActivity.objects.filter(stage_id=stage.pk)):
        raise ProjectError("Esta etapa já tem uma atividade com esse nome.")
    return StageActivity.objects.create(stage_id=stage.pk, name=name,
                                        is_conference=stage.kind == StageKind.TESTING)


@_operation
def mark_activity(actor: TeamMember, activity: StageActivity, expected_version: int, *,
                  done: bool) -> StageActivity:
    """§3.2: mark or unmark, keeping who and when."""
    activity = _open_activity(activity, expected_version)
    if activity.done != done:
        activity.done = done
        activity.done_on, activity.done_by = (timezone.localdate(), actor) if done else (None, None)
        activity.save()
    return activity


@_operation
def remove_activity(actor: TeamMember, activity: StageActivity, expected_version: int) -> None:
    """§3.3: Retirar, archiving the atividade."""
    _open_activity(activity, expected_version).archive("Retirada da etapa")


@_operation
def add_note(actor: TeamMember, project: Project, text: str) -> ProjectNote:
    """§3.2: add an observação."""
    project = _lock_notes(project.pk)
    text = text.strip()
    if not text:
        raise ProjectError("Escreva a observação.")
    return ProjectNote.objects.create(project=project, text=text)


@_operation
def archive_note(actor: TeamMember, note: ProjectNote, expected_version: int, *, reason: str) -> ProjectNote:
    """§3.2: an observação is archived, never deleted."""
    _lock_notes(note.project_id)
    note = _current(ProjectNote, note.pk, expected_version)
    if note.is_archived:
        raise ProjectError("Esta observação já está arquivada.")
    if not reason.strip():
        raise ProjectError("Informe o motivo para arquivar.")
    note.archive(reason)
    return note


@_operation
def restore_note(actor: TeamMember, note: ProjectNote, expected_version: int) -> ProjectNote:
    """§3.2: bring an archived observação back."""
    _lock_notes(note.project_id)
    note = _current(ProjectNote, note.pk, expected_version)
    if not note.is_archived:
        raise ProjectError("Esta observação não está arquivada.")
    note.restore()
    return note


def conference_items(service_type: str) -> list[str]:
    """§3.3: the items a new project of this type receives, the starting examples if the team has no list."""
    if service_type not in ServiceType.values:
        raise ProjectError("Escolha um tipo de serviço da lista.")
    template = ConferenceTemplate.objects.filter(service_type=service_type).first()
    return list(template.items if template else CONFERENCE_EXAMPLES[service_type])


@_operation
def save_conference_template(actor: TeamMember, service_type: str, expected_version: int | None,
                             items: list[str]) -> ConferenceTemplate:
    """§3.3: edit the list of one type (version None when none exists); existing projects do not change."""
    if service_type not in ServiceType.values:
        raise ProjectError("Escolha um tipo de serviço da lista.")
    items = [item.strip() for item in items]
    if not all(items):
        raise ProjectError("Há um item vazio na lista. Escreva o item ou apague a linha.")
    if any(len(item) > 120 for item in items):
        raise ProjectError("Cada item pode ter no máximo 120 caracteres. Escreva itens mais curtos.")
    seen = set()
    for item in items:
        if _fold(item) in seen:
            raise ProjectError(f"O item “{item}” está repetido. Deixe cada item uma vez só.")
        seen.add(_fold(item))
    template = ConferenceTemplate.objects.select_for_update().filter(service_type=service_type).first()
    if template is None:
        if expected_version is not None:
            raise StaleObject()
        try:
            with transaction.atomic():
                return ConferenceTemplate.objects.create(service_type=service_type, items=items)
        except IntegrityError:  # someone else created the list meanwhile
            raise StaleObject() from None
    _check_version(template, expected_version)
    template.items = items
    template.save()
    return template


@_operation
def raise_notice(actor: TeamMember, project: Project, kind: str, text: str, *, subject: str = "") -> NoticeEvent:
    """§4.6: add an event to the project's pending notice, replacing the pending one of the same subject."""
    # An archived project still records it (a cobrança must not fail): pending_notices hides it.
    project = _lock_project(project.pk)
    text = text.strip()
    if kind not in NoticeKind.values or not text or len(text) > 200:
        raise ProjectError("O aviso precisa de um tipo conhecido e de um texto de até 200 caracteres.")
    pending = NoticeEvent.objects.filter(project=project, resolved_at__isnull=True)
    if subject:
        previous = pending.filter(subject=subject).first()
        if previous and (previous.kind, previous.text) == (kind, text):
            return previous
        if previous:
            previous.archive("Substituído por um aviso com o dado atual")
    else:
        # Without a subject, the same kind enters once a day.
        previous = pending.filter(kind=kind, subject="", created_at__date=timezone.localdate()).first()
        if previous:
            return previous
    return NoticeEvent.objects.create(project=project, kind=kind, text=text, subject=subject)


@_operation
def withdraw_notices(actor: TeamMember, project: Project, kind: str, *, subject: str = "") -> None:
    """§4.6: the marking was undone; archive the pending events of that kind, or only that subject's."""
    _lock_project(project.pk)
    events = NoticeEvent.objects.filter(project_id=project.pk, kind=kind, resolved_at__isnull=True)
    for event in events.filter(subject=subject) if subject else events:
        event.archive("Marcação desfeita")


def pending_notices(actor: TeamMember) -> QuerySet[NoticeEvent]:
    """§4.6 and §4.8: pending events the actor may see (cobrança and compra are restricted)."""
    events = NoticeEvent.objects.filter(
        resolved_at__isnull=True, project__archived_at__isnull=True, project__site__archived_at__isnull=True,
        project__site__client__archived_at__isnull=True)
    actor = _stored_member(actor)
    if actor is None:
        return events.none()
    hidden = [] if can_collect(actor) else [NoticeKind.BILLING]
    hidden += [] if can_see_costs(actor) else [NoticeKind.PURCHASE]
    return (events.exclude(kind__in=hidden).select_related("project__site__client")
            .order_by("created_at", "pk"))


@_operation
def resolve_notices(actor: TeamMember, project: Project, events: Iterable[NoticeEvent]) -> int:
    """§4.6: a recorded contact resolves only the shown events its author can see; returns how many."""
    _lock_project(project.pk)
    shown = pending_notices(actor).filter(project_id=project.pk, pk__in=[event.pk for event in events])
    now = timezone.now()
    resolved = 0
    for event in shown.select_for_update(of=("self",)):
        event.resolved_at, event.resolved_by = now, actor
        event.save()
        resolved += 1
    return resolved
