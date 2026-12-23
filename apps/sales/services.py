"""Rules of quotes, winning and cancelling (system design §4.1 to §4.3). The views only call these.

Money is in centavos. expected_version is the version the person saw: anything newer raises StaleObject.
Every operation locks the quote row first; winning and cancelling then lock the client and the site, in this order.
"""
from datetime import date
from functools import wraps
from typing import Any

from django.db import transaction
from django.db.models import Exists, OuterRef, QuerySet
from django.utils import timezone

from apps.core.audit import StaleObject, save_checked, use_actor
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale
from apps.money.services import MoneyError, clear_billing, plan_total, save_payment_plan, split_plan
from apps.people.models import Client, Lead
from apps.people.services import (PeopleError, acting_member, check_fields, convert_lead, ensure_client_code,
                                  release_client_code)
from apps.projects.models import Project
from apps.projects.services import ProjectError, archive_cancelled_project, create_project
from apps.sales.catalogs import SECTOR_TYPES
from apps.sales.checklists import create_items
from apps.sales.models import LossClass, Priority, Quote, QuoteValue, Stage, Status, Temperature
from apps.sales.selectors import lost_prospects
from apps.sites.models import Site
from apps.sites.services import ensure_work_code

EDITABLE = {"title", "sector", "service_type", "responsible", "site", "origin", "stage", "priority", "temperature",
            "value", "drive_link", "sent_on", "strategy"}
SENT_DATE_MISSING = "Informe a data em que o orçamento foi enviado ao cliente (hoje ou antes)."
ESTIMATE_GONE = "Este valor foi removido deste orçamento."


class SalesError(Exception):
    """A rule refused the change; the message is shown to the person."""


def _operation(rule):
    """One rule: an active person, one transaction, every save stamped with who did it."""
    @wraps(rule)
    def run(actor, *args, **kwargs):
        with transaction.atomic():
            me = acting_member(actor)
            with use_actor(me):
                return rule(me, *args, **kwargs)
    return run


def why_blocked(quote: Quote, *, open_only: bool = False) -> str | None:
    """Why the quote takes no change (or none that asks for em andamento); None if it does."""
    if quote.is_archived:
        return "Este orçamento está arquivado. Desarquive antes de mexer nele."
    if open_only and quote.status != Status.OPEN:
        return f"Isto só se faz com o orçamento em andamento. Este está {quote.get_status_display().lower()}."
    return None


def why_not_reopen(quote: Quote) -> str | None:
    if quote.status == Status.OPEN:
        return "Este orçamento já está em andamento."
    if quote.status == Status.WON:
        return "Um orçamento ganho não se reabre: use Cancelar venda."
    return why_blocked(quote)


def why_not_win(quote: Quote) -> str | None:
    project = Project.objects.filter(quote=quote).first()
    if quote.status == Status.WON and project:
        return f"Este orçamento já foi ganho: gerou o projeto {project.code}."
    return why_blocked(quote, open_only=True)


def why_not_cancel_sale(actor: TeamMember, quote: Quote) -> str | None:
    """§4.3: Admin or Diretoria only, and only a won quote."""
    if not can_cancel_sale(actor):
        return "Só Admin e Diretoria cancelam uma venda."
    return why_blocked(quote) or (None if quote.status == Status.WON else "Só uma venda ganha pode ser cancelada.")


def why_not_estimate(quote: Quote, estimate: QuoteValue | None = None) -> str | None:
    """Why the estimated values (or this one) take no change. Won and cancelled keep them as they were."""
    if quote.status in (Status.WON, Status.CANCELLED) and not quote.is_archived:
        return f"Os valores estimados de um orçamento {quote.get_status_display().lower()} não mudam."
    why = why_blocked(quote)
    if not why and estimate and not QuoteValue.objects.filter(pk=estimate.pk, quote=quote).exists():
        return ESTIMATE_GONE
    return why


def why_not_remove_estimate(quote: Quote, estimate: QuoteValue) -> str | None:
    """The favourite is what the lists show: it only goes when it is the last one."""
    why = why_not_estimate(quote, estimate)
    if why:
        return why
    live = QuoteValue.objects.filter(quote=quote)
    if live.filter(pk=estimate.pk, favorite=True).exists() and live.count() > 1:
        return "Marque outro valor como favorito antes."
    return None


def estimates_of(quote: Quote) -> list[QuoteValue]:
    """The live estimated values, each with the `name` the screens show."""
    estimates = list(QuoteValue.objects.filter(quote=quote))
    for number, estimate in enumerate(estimates, start=1):
        estimate.name = estimate.label or f"Valor {number}"
    return estimates


def contract_status(quote: Quote) -> str:
    """§4.3: a preparar, preparado, enviado, assinado."""
    if quote.contract_signed_on:
        return "assinado"
    if quote.contract_sent_on:
        return "enviado"
    return "preparado" if quote.contract_prepared_on else "a preparar"


def _lock_seen(quote: Quote, expected_version: int) -> Quote:
    """The quote as it is now, locked, provided the person saw this version of it."""
    current = Quote.all_objects.select_for_update(no_key=True).get(pk=quote.pk)
    if current.version != expected_version:
        raise StaleObject()
    return current


def _refuse(why: str | None) -> None:
    if why:
        raise SalesError(why)


def _lock(quote: Quote, expected_version: int) -> Quote:
    """Like _lock_seen, for the changes an archived quote does not take."""
    current = _lock_seen(quote, expected_version)
    _refuse(why_blocked(current))
    return current


def _lock_open(quote: Quote, expected_version: int) -> Quote:
    current = _lock_seen(quote, expected_version)
    _refuse(why_blocked(current, open_only=True))
    return current


def _check(quote: Quote) -> None:
    """What every saved quote must satisfy, said in words before the database refuses it."""
    quote.title = quote.title.strip()
    if not quote.title:
        raise SalesError("Informe o título.")
    if quote.service_type not in SECTOR_TYPES.get(quote.sector, []):
        raise SalesError("Escolha o setor e um tipo desse setor.")
    if type(quote.value) is not int or quote.value < 0:
        raise SalesError("Confira o valor: ele não pode ser negativo.")
    if quote.status == Status.WON and not quote.value:
        raise SalesError("Um orçamento ganho precisa ter um valor maior que zero.")
    for name in ("drive_link", "contract_link"):
        link = (getattr(quote, name) or "").strip()
        if link and not link.startswith("https://"):
            raise SalesError("O link precisa começar com https://")
        setattr(quote, name, link)
    check_fields(quote, SalesError)


def _save(quote: Quote, expected_version: int) -> Quote:
    _check(quote)
    return save_checked(quote, expected_version)


def _responsible(member: TeamMember | None) -> TeamMember:
    stored = member and TeamMember.objects.filter(pk=member.pk, active=True).first()
    if not stored:
        raise SalesError("O responsável precisa ser uma pessoa ativa da equipe. "
                         "Escolha outra pessoa em Responsável.")
    return stored


def _own_site(client_id: int, site: Site) -> Site:
    stored = Site.all_objects.filter(pk=site.pk, client_id=client_id).first()
    if stored is None:
        raise SalesError("O local precisa ser um empreendimento deste prospect ou cliente.")
    if stored.is_archived:
        raise SalesError("Este empreendimento está arquivado. Desarquive ou escolha outro local.")
    return stored


def _not_future(day: date | None, message: str) -> None:
    if day and day > timezone.localdate():
        raise SalesError(message)


def _set_stage(quote: Quote, stage: str, temperature: str, sent_on: date | None) -> None:
    """§4.2: temperature only in Em negociação; the sent date is never assumed.

    sent_on None keeps the stored date; a date is only taken in Em negociação or to correct one already there.
    """
    if stage not in Stage.values:
        raise SalesError("Escolha a etapa na lista.")
    _not_future(sent_on, SENT_DATE_MISSING)
    if sent_on and (quote.sent_on or stage == Stage.NEGOTIATING):
        quote.sent_on = sent_on
    if stage != Stage.NEGOTIATING:
        temperature = ""
    else:
        entering = quote.stage != Stage.NEGOTIATING
        temperature = temperature or ("" if entering else quote.temperature)
        # A closed quote that was already there may have none.
        required = entering or temperature or quote.status == Status.OPEN
        if required and temperature not in Temperature.values:
            raise SalesError("Escolha a temperatura: Quente, Morno ou Frio.")
        if not quote.sent_on:
            raise SalesError(SENT_DATE_MISSING)
    quote.stage, quote.temperature = stage, temperature


def _brl(value: int) -> str:
    reais, centavos = divmod(value, 100)
    return f"R$ {reais:,}".replace(",", ".") + f",{centavos:02d}"


def _carry_to_favorite(quote: Quote, before: int) -> None:
    """While not won, Quote.value is the favourite's: a value typed on the quote changes that one too."""
    if quote.value == before or quote.status == Status.CANCELLED:
        return
    favorite = QuoteValue.objects.filter(quote=quote, favorite=True).first()
    if favorite is None:
        return
    if not quote.value:
        raise SalesError("O valor não pode ficar zerado enquanto há valores estimados. "
                         "Remova os valores estimados antes.")
    favorite.value = quote.value
    favorite.save()


@_operation
def create_quote(actor: TeamMember, *, title: str, sector: str, service_type: str, responsible: TeamMember,
                 client: Client | None = None, lead: Lead | None = None, site: Site | None = None,
                 origin: str = "", stage: str = Stage.NEW, priority: str = Priority.MEDIUM,
                 temperature: str = "", value: int = 0, drive_link: str = "", sent_on: date | None = None,
                 strategy: str = "") -> Quote:
    """§4.1 and §4.2: open a quote for a prospect; given a lead instead, convert it first."""
    if (client is None) == (lead is None):
        raise SalesError("Escolha o prospect (ou o lead) do orçamento.")
    if lead is not None:
        try:
            owner = convert_lead(actor, lead, lead.version)
        except PeopleError as refused:
            raise SalesError(str(refused)) from None
    else:
        owner = Client.all_objects.get(pk=client.pk)
    if owner.is_archived:
        raise SalesError("Este cadastro está arquivado. Desarquive antes de criar um orçamento.")
    quote = Quote(client=owner, title=title, sector=sector, service_type=service_type,
                  responsible=_responsible(responsible), site=_own_site(owner.pk, site) if site else None,
                  origin=origin or owner.origin, priority=priority, value=value, drive_link=drive_link,
                  strategy=strategy.strip())
    _set_stage(quote, stage, temperature, sent_on)
    _check(quote)
    quote.save()
    create_items(actor, quote)
    return quote


@_operation
def update_quote(actor: TeamMember, quote: Quote, expected_version: int, **changes: Any) -> Quote:
    """§4.2: edit an open or closed quote, keeping the stage, temperature and sent date rules."""
    if changes.keys() - EDITABLE:
        raise SalesError("Este campo não pode ser alterado por aqui.")
    quote = _lock(quote, expected_version)
    # The project and the parcelas were born from these three.
    if quote.status == Status.WON and any(name in changes and changes[name] != getattr(quote, name)
                                          for name in ("value", "sector", "service_type")):
        raise SalesError("O valor, o setor e o tipo de um orçamento ganho não mudam. "
                         "Para corrigir, cancele a venda e ganhe de novo.")
    service_type, value = quote.service_type, quote.value
    # A dialog without that field (the strategy one) has to say where it is.
    if "responsible" not in changes and quote.status == Status.OPEN and not quote.responsible.active:
        raise SalesError(f"{quote.responsible.name} não está mais na equipe. "
                         "Troque o responsável em “Editar dados” antes de salvar.")
    responsible = changes.pop("responsible", quote.responsible)
    # A closed quote may keep someone who has left.
    if quote.status == Status.OPEN or getattr(responsible, "pk", None) != quote.responsible_id:
        quote.responsible = _responsible(responsible)
    site = changes.pop("site", quote.site)
    if getattr(site, "pk", None) != quote.site_id:
        if quote.status == Status.WON:
            raise SalesError("O local de um orçamento ganho não muda. "
                             "Para corrigir, cancele a venda e ganhe de novo.")
        quote.site = _own_site(quote.client_id, site) if site else None
    _set_stage(quote, changes.pop("stage", quote.stage), changes.pop("temperature", ""),
               changes.pop("sent_on", None))
    for name, new in changes.items():
        setattr(quote, name, new.strip() if isinstance(new, str) else new)
    _save(quote, expected_version)
    _carry_to_favorite(quote, value)
    if quote.service_type != service_type:
        create_items(actor, quote)
    return quote


@_operation
def move_stage(actor: TeamMember, quote: Quote, expected_version: int, stage: str, *, temperature: str = "",
               sent_on: date | None = None) -> Quote:
    """§4.2: drag or Mover etapa; entering Em negociação asks temperature and, if not sent yet, the sent date."""
    quote = _lock_open(quote, expected_version)
    if stage == quote.stage:
        return quote
    # A quote already sent is not asked again nor counted again.
    _set_stage(quote, stage, temperature, None if quote.sent_on else sent_on)
    return _save(quote, expected_version)


@_operation
def record_drive_file(actor: TeamMember, quote: Quote, expected_version: int, *, drive_link: str, value: int,
                      sent_on: date | None = None, temperature: str = "") -> Quote:
    """§4.2: save link and value; with a sent date the quote moves to Em negociação."""
    quote = _lock_open(quote, expected_version)
    drive_link = (drive_link or "").strip()
    if not drive_link:
        raise SalesError("Informe o link do orçamento no Drive (começa com https://).")
    before = quote.value
    quote.drive_link, quote.value = drive_link, value
    if sent_on or quote.stage == Stage.NEGOTIATING:
        # The first sent date stays: a new file of a sent quote is not a new sending.
        _set_stage(quote, Stage.NEGOTIATING if sent_on else quote.stage, temperature,
                   None if quote.sent_on else sent_on)
    _save(quote, expected_version)
    _carry_to_favorite(quote, before)
    return quote


@_operation
def freeze_quote(actor: TeamMember, quote: Quote, expected_version: int, *, resume_on: date,
                 note: str = "") -> Quote:
    """§4.2: freeze, with a resume date."""
    quote = _lock_open(quote, expected_version)
    if not resume_on:
        raise SalesError("Informe a data para retomar.")
    quote.status, quote.resume_on, quote.status_note = Status.FROZEN, resume_on, note.strip()
    return _save(quote, expected_version)


@_operation
def lose_quote(actor: TeamMember, quote: Quote, expected_version: int, *, loss_class: str, note: str = "",
               resume_on: date | None = None) -> Quote:
    """§4.2: mark as lost, with a loss class and optionally a resume date."""
    quote = _lock_open(quote, expected_version)
    if loss_class not in LossClass.values:
        raise SalesError("Escolha a classificação da perda.")
    quote.status, quote.loss_class, quote.status_note = Status.LOST, loss_class, note.strip()
    quote.resume_on, quote.closed_on = resume_on, timezone.localdate()
    return _save(quote, expected_version)


@_operation
def reopen_quote(actor: TeamMember, quote: Quote, expected_version: int, *, responsible: TeamMember,
                 temperature: str = "") -> Quote:
    """§4.2 and §4.3: back to em andamento with an active responsável; a cancelled sale loses its signature."""
    quote = _lock_seen(quote, expected_version)
    _refuse(why_not_reopen(quote))
    if quote.status == Status.CANCELLED:
        quote.contract_signed_on = quote.contract_signed_by = None
        clear_billing(actor, quote)
    quote.status, quote.loss_class, quote.status_note = Status.OPEN, "", ""
    quote.resume_on = quote.closed_on = None
    quote.responsible = _responsible(responsible)
    # A cancelled sale left its closed value here.
    favorite = QuoteValue.objects.filter(quote=quote, favorite=True).first()
    if favorite:
        quote.value = favorite.value
    _set_stage(quote, quote.stage, temperature, None)
    _save(quote, expected_version)
    # The list of the type may have changed while the items were read only.
    create_items(actor, quote)
    return quote


@_operation
def archive_quote(actor: TeamMember, quote: Quote, expected_version: int, *, reason: str) -> Quote:
    """§0 and §4.3: archive, never delete. A won quote is only hidden: its sale and project stay."""
    quote = _lock_seen(quote, expected_version)
    if quote.is_archived:
        raise SalesError("Este orçamento já está arquivado.")
    if not reason.strip():
        raise SalesError("Informe o motivo para arquivar.")
    quote.archive(reason)
    return quote


@_operation
def restore_quote(actor: TeamMember, quote: Quote, expected_version: int, *,
                  responsible: TeamMember | None = None) -> Quote:
    """§0: bring an archived quote back; an open one needs someone active to look after it."""
    quote = _lock_seen(quote, expected_version)
    if not quote.is_archived:
        raise SalesError("Este orçamento não está arquivado.")
    if responsible is not None:
        quote.responsible = _responsible(responsible)
    elif quote.status == Status.OPEN and not quote.responsible.active:
        raise SalesError(f"{quote.responsible.name} não está mais na equipe. Escolha quem assume o orçamento.")
    quote.restore()
    # The list of the type may have changed while it was archived.
    create_items(actor, quote)
    return quote


@_operation
def save_contract(actor: TeamMember, quote: Quote, expected_version: int, *, model: str = "", link: str = "",
                  prepared_on: date | None = None, sent_on: date | None = None,
                  signed_on: date | None = None) -> Quote:
    """§4.3: record the contract while the quote is open; dates never future and in order."""
    quote = _lock_open(quote, expected_version)
    _not_future(prepared_on, "A data de preparo não pode ser futura. Corrija a data de preparo.")
    _not_future(sent_on, "A data de envio não pode ser futura. Corrija a data de envio.")
    _not_future(signed_on, "A data da assinatura não pode ser futura. Corrija a data de assinatura.")
    if sent_on and not prepared_on:
        raise SalesError("Informe a data de preparo antes da data de envio.")
    if sent_on and sent_on < prepared_on:
        raise SalesError("A data de envio não pode ser antes da data de preparo. Corrija a data de envio.")
    if signed_on and any(day and day > signed_on for day in (prepared_on, sent_on)):
        raise SalesError("A data da assinatura não pode ser antes do preparo nem do envio. "
                         "Corrija a data de assinatura.")
    if signed_on != quote.contract_signed_on:
        quote.contract_signed_by = actor if signed_on else None
    quote.contract_model, quote.contract_link = model.strip(), link
    quote.contract_prepared_on, quote.contract_sent_on, quote.contract_signed_on = prepared_on, sent_on, signed_on
    return _save(quote, expected_version)


# --- the estimated values: several, one of them the favourite, which is Quote.value ---

def _lock_estimates(quote: Quote, expected_version: int) -> Quote:
    current = _lock_seen(quote, expected_version)
    _refuse(why_not_estimate(current))
    return current


def _own_estimate(quote: Quote, estimate: QuoteValue) -> QuoteValue:
    """The estimate as it is now, provided it is still one of this quote's."""
    _refuse(why_not_estimate(quote, estimate))
    return QuoteValue.objects.get(pk=estimate.pk)


def _store_estimate(estimate: QuoteValue) -> QuoteValue:
    if type(estimate.value) is not int or estimate.value <= 0:
        raise SalesError("Informe um valor maior que zero.")
    estimate.label = estimate.label.strip()
    check_fields(estimate, SalesError)
    estimate.save()
    return estimate


@_operation
def add_estimate(actor: TeamMember, quote: Quote, expected_version: int, *, value: int,
                 label: str = "") -> QuoteValue:
    """The first one added to a quote with a value keeps that value too, as the favourite."""
    quote = _lock_estimates(quote, expected_version)
    first = not QuoteValue.objects.filter(quote=quote).exists()
    if first and quote.value:
        _store_estimate(QuoteValue(quote=quote, value=quote.value, favorite=True))
        first = False
    estimate = _store_estimate(QuoteValue(quote=quote, value=value, label=label, favorite=first))
    if first:
        quote.value = value
    _save(quote, expected_version)
    return estimate


@_operation
def set_favorite_estimate(actor: TeamMember, quote: Quote, expected_version: int,
                          estimate: QuoteValue) -> QuoteValue:
    quote = _lock_estimates(quote, expected_version)
    chosen = _own_estimate(quote, estimate)
    # The old star goes out first: the database allows one.
    for other in QuoteValue.objects.filter(quote=quote, favorite=True).exclude(pk=chosen.pk):
        other.favorite = False
        other.save()
    chosen.favorite = True
    chosen.save()
    quote.value = chosen.value
    _save(quote, expected_version)
    return chosen


@_operation
def update_estimate(actor: TeamMember, quote: Quote, expected_version: int, estimate: QuoteValue, *,
                    value: int, label: str = "") -> QuoteValue:
    quote = _lock_estimates(quote, expected_version)
    chosen = _own_estimate(quote, estimate)
    chosen.value, chosen.label = value, label
    _store_estimate(chosen)
    if chosen.favorite:
        quote.value = chosen.value
    _save(quote, expected_version)
    return chosen


@_operation
def remove_estimate(actor: TeamMember, quote: Quote, expected_version: int, estimate: QuoteValue) -> None:
    """Archived, never deleted. Removing the last one leaves the quote's value as it is."""
    quote = _lock_estimates(quote, expected_version)
    _refuse(why_not_remove_estimate(quote, estimate))
    QuoteValue.objects.get(pk=estimate.pk).archive("Valor removido do orçamento")
    _save(quote, expected_version)


def missing_to_win(quote: Quote, closed_value: int) -> list[str]:
    """§4.3: what the win dialog still has to show (signature, parcelas adding up to the closed value)."""
    current = Quote.all_objects.get(pk=quote.pk)
    missing = []
    if not current.contract_signed_on:
        missing.append("o contrato assinado")
    total = plan_total(current)
    if not total:
        missing.append("a forma de pagamento")
    elif total != closed_value:
        # Without the current sum: not everyone may see the parcelas (§4.8).
        missing.append(f"a forma de pagamento somando {_brl(closed_value)}")
    return missing


@_operation
def win_quote(actor: TeamMember, quote: Quote, expected_version: int, *, closed_value: int, site: Site,
              technical_responsible: TeamMember | None = None) -> Quote:
    """§4.3: one transaction giving OBR and CLI, creating one project and raising the venda fechada notice."""
    quote = _lock_open(quote, expected_version)
    if type(closed_value) is not int or closed_value <= 0:
        raise SalesError("Informe o valor fechado.")
    if site is None:
        raise SalesError("Escolha o local do serviço.")
    client = Client.all_objects.select_for_update(no_key=True).get(pk=quote.client_id)
    if client.is_archived:
        raise SalesError("Este cadastro está arquivado. Desarquive antes de ganhar o orçamento.")
    place = _own_site(client.pk, site)
    missing = missing_to_win(quote, closed_value)
    if missing:
        raise SalesError(f"Para ganhar falta {' e '.join(missing)}.")
    # Raising anywhere below rolls back the codes too.
    ensure_client_code(actor, client)
    ensure_work_code(actor, place)
    quote.status, quote.value, quote.site = Status.WON, closed_value, place
    quote.closed_on = timezone.localdate()
    _save(quote, expected_version)
    try:
        create_project(actor, quote, technical_responsible=technical_responsible)
    except (ProjectError, MoneyError) as refused:
        raise SalesError(str(refused)) from None
    return quote


@_operation
def win_filling_in(actor: TeamMember, quote: Quote, expected_version: int, *, closed_value: int,
                   site: Site | None, technical_responsible: TeamMember | None = None,
                   signed_on: date | None = None, plan: tuple[str, int, date] | None = None) -> Quote:
    """§4.3: the win dialog, with what was missing filled in there. All of it is saved, or none.

    The closed value goes to the quote first: the parcelas have to add up to it. signed_on counts only for a
    contract not yet signed. A plan (forma, times, first due date) replaces the parcelas; None keeps them.
    """
    quote = _lock_open(quote, expected_version)
    if type(closed_value) is not int or closed_value <= 0:
        raise SalesError("Informe o valor fechado.")
    # Not through update_quote: winning allows a responsible who has left, whether or not the value changes.
    if quote.value != closed_value:
        quote.value = closed_value
        quote = _save(quote, quote.version)
    if signed_on and not quote.contract_signed_on:
        quote = save_contract(actor, quote, quote.version, model=quote.contract_model, link=quote.contract_link,
                              prepared_on=quote.contract_prepared_on, sent_on=quote.contract_sent_on,
                              signed_on=signed_on)
    if plan:
        method, times, first = plan
        try:
            save_payment_plan(actor, quote, quote.version, split_plan(method, closed_value, times, first))
        except MoneyError as refused:
            raise SalesError(str(refused)) from None
        quote = Quote.all_objects.get(pk=quote.pk)
    return win_quote(actor, quote, quote.version, closed_value=closed_value, site=site,
                     technical_responsible=technical_responsible)


@_operation
def cancel_sale(actor: TeamMember, quote: Quote, expected_version: int, *, reason: str) -> Quote:
    """§4.3: Admin or Diretoria only; archives the project, stops collection and may remove the CLI code."""
    if not can_cancel_sale(actor):
        raise SalesError("Só Admin e Diretoria cancelam uma venda.")
    reason = (reason or "").strip()
    if not reason:
        raise SalesError("Escreva o motivo do cancelamento.")
    quote = _lock(quote, expected_version)
    _refuse(why_not_cancel_sale(actor, quote))
    client = Client.all_objects.select_for_update(no_key=True).get(pk=quote.client_id)
    quote.status, quote.status_note = Status.CANCELLED, reason
    _save(quote, expected_version)
    try:
        archive_cancelled_project(actor, quote, reason=reason)
    except (ProjectError, MoneyError) as refused:
        raise SalesError(str(refused)) from None
    # An archived won quote is only hidden: it still makes this a client.
    if not (Quote.all_objects.filter(client=client, status=Status.WON).exists()
            or Project.objects.filter(quote__client=client).exists()):
        release_client_code(actor, client)
    return quote


def prospects_with_frozen_quote() -> QuerySet[Client]:
    """§4.1: the Congelados tab of Leads."""
    return Client.objects.filter(Exists(Quote.objects.filter(client=OuterRef("pk"), status=Status.FROZEN)))
