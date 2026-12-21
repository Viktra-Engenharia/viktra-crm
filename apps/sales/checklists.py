"""Rules of the quote checklist and its model per service type (system design §3.3). The views only call these.

expected_version is the version the person saw: anything newer raises StaleObject.
Every change to a checklist locks the quote row first, so two people go one at a time.
Items of a lost, frozen, cancelled or archived quote are read only.
"""
import unicodedata

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.core.audit import StaleObject, use_actor
from apps.core.models import TeamMember
from apps.sales.catalogs import GENERIC_CHECKLIST, ServiceType
from apps.sales.models import ChecklistTemplate, Quote, QuoteChecklistItem, Status

EDITABLE_STATUSES = [Status.OPEN, Status.WON]
# The archive reason tells the two apart: only what a person removed stays out for good.
REMOVED = "Retirado do orçamento"
OUT_OF_LIST = "Saiu da lista padrão"
MAX_NAME = QuoteChecklistItem._meta.get_field("name").max_length


class ChecklistError(Exception):
    """A rule refused the change; the message is shown to the person."""


def template_items(service_type: str) -> list[str]:
    """§3.3: the team's list of this type, or the generic one while the team has none."""
    if service_type not in ServiceType.values:
        raise ChecklistError("Escolha um tipo de serviço da lista.")
    template = ChecklistTemplate.objects.filter(service_type=service_type).first()
    return list(template.items if template else GENERIC_CHECKLIST)


def create_items(actor: TeamMember, quote: Quote) -> list[QuoteChecklistItem]:
    """§3.3: give the quote the items of its type that it lacks; call it when a quote is created or changes type.

    Unmarked items that came from a list and are no longer on it leave; marked and hand-added ones stay.
    """
    _require_member(actor)
    with transaction.atomic(), use_actor(actor):
        stored = _lock_quote(quote.pk)
        if why_read_only(stored) is None:
            _sync(stored, template_items(stored.service_type))
        return list(QuoteChecklistItem.objects.filter(quote=stored))


def add_item(actor: TeamMember, quote: Quote, name: str) -> QuoteChecklistItem:
    """§3.3: add an item to this quote only."""
    _require_member(actor)
    name = name.strip()
    if not name:
        raise ChecklistError("Escreva o item.")
    _check_size(name)
    with transaction.atomic(), use_actor(actor):
        stored = _editable_quote(quote.pk)
        if any(_fold(item.name) == _fold(name) for item in QuoteChecklistItem.objects.filter(quote=stored)):
            raise ChecklistError("A checklist já tem um item com esse nome.")
        return QuoteChecklistItem.objects.create(quote=stored, name=name)


def mark_item(actor: TeamMember, item: QuoteChecklistItem, expected_version: int, *,
              done: bool) -> QuoteChecklistItem:
    """§3.3: mark or unmark, keeping who and when."""
    _require_member(actor)
    with transaction.atomic(), use_actor(actor):
        stored = _open_item(item, expected_version)
        if stored.done != done:
            stored.done = done
            stored.done_on, stored.done_by = (timezone.localdate(), actor) if done else (None, None)
            stored.save()
        return stored


def remove_item(actor: TeamMember, item: QuoteChecklistItem, expected_version: int) -> None:
    """§3.3: take an item off this quote, archiving it."""
    _require_member(actor)
    with transaction.atomic(), use_actor(actor):
        _open_item(item, expected_version).archive(REMOVED)


def save_template(actor: TeamMember, service_type: str, expected_version: int | None,
                  items: list[str]) -> ChecklistTemplate:
    """§3.3: save the list of one type (version None when none exists); an empty list means no items.

    Blank lines and repeated items are dropped. Open and won quotes of the type follow the new list.
    """
    _require_member(actor)
    if service_type not in ServiceType.values:
        raise ChecklistError("Escolha um tipo de serviço da lista.")
    unique = {}
    for item in items:
        if item.strip():
            unique.setdefault(_fold(item.strip()), item.strip())
    items = list(unique.values())
    for item in items:
        _check_size(item)
    with transaction.atomic(), use_actor(actor):
        template = ChecklistTemplate.objects.select_for_update().filter(service_type=service_type).first()
        if (template.version if template else None) != expected_version:
            raise StaleObject()
        if template is None:
            try:
                with transaction.atomic():
                    template = ChecklistTemplate.objects.create(service_type=service_type, items=items)
            except IntegrityError:  # someone else created the list meanwhile
                raise StaleObject() from None
        else:
            template.items = items
            template.save()
        quotes = Quote.objects.filter(service_type=service_type, status__in=EDITABLE_STATUSES)
        for quote in quotes.order_by("pk").select_for_update(no_key=True):
            _sync(quote, items)
    return template


def _require_member(actor):
    if actor is None or not TeamMember.objects.filter(pk=actor.pk, active=True).exists():
        raise ChecklistError("Entre de novo para continuar.")


def _fold(name):
    return unicodedata.normalize("NFKD", name.casefold()).encode("ascii", "ignore").decode()


def _check_size(name):
    if len(name) > MAX_NAME:
        raise ChecklistError(f"Cada item pode ter no máximo {MAX_NAME} caracteres. Escreva um item mais curto.")


def _lock_quote(pk):
    return Quote.all_objects.select_for_update(no_key=True).get(pk=pk)


def why_read_only(quote):
    """Why the checklist is read only; None while it may change."""
    if quote.is_archived:
        word = "arquivado"
    elif quote.status in EDITABLE_STATUSES:
        return None
    else:
        word = Status(quote.status).label.lower()
    return f"Este orçamento está {word}: a checklist é só para consulta."


def _editable_quote(pk):
    quote = _lock_quote(pk)
    why = why_read_only(quote)
    if why:
        raise ChecklistError(why)
    return quote


def _open_item(item, expected_version):
    """The item as it is now, with its quote locked, provided the person saw this version of it."""
    _editable_quote(item.quote_id)
    stored = QuoteChecklistItem.all_objects.get(pk=item.pk)
    if stored.version != expected_version:
        raise StaleObject()
    if stored.is_archived:
        raise ChecklistError("Este item já foi retirado da checklist.")
    return stored


def _sync(quote, names):
    wanted = {_fold(name) for name in names}
    present = set()
    for item in QuoteChecklistItem.objects.filter(quote=quote):
        if item.from_template and not item.done and _fold(item.name) not in wanted:
            item.archive(OUT_OF_LIST)
        else:
            present.add(_fold(item.name))
    removed = QuoteChecklistItem.all_objects.filter(quote=quote, archive_reason=REMOVED)
    present.update(_fold(item.name) for item in removed)
    for name in names:
        if _fold(name) not in present:
            QuoteChecklistItem.objects.create(quote=quote, name=name, from_template=True)
