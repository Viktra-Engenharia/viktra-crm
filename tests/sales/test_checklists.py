"""Rules of the quote checklist and its models per service type (system design §3.3)."""
import pytest

from apps.core.audit import StaleObject
from apps.sales import checklists
from apps.sales.catalogs import GENERIC_CHECKLIST, ServiceType
from apps.sales.checklists import ChecklistError
from apps.sales.models import ChecklistTemplate, QuoteChecklistItem, Status
from tests.projects.factories import make_won_quote

pytestmark = pytest.mark.django_db

SOLAR = ServiceType.SOLAR_RESIDENTIAL


@pytest.fixture
def edu(make_member):
    return make_member("edu")


@pytest.fixture
def quote(edu):
    return make_won_quote(edu, status=Status.OPEN, closed_on=None, contract_signed_on=None, contract_signed_by=None)


def names(quote):
    return [item.name for item in QuoteChecklistItem.objects.filter(quote=quote)]


def test_a_quote_starts_from_the_generic_list_only_once(edu, quote):
    checklists.create_items(edu, quote)
    checklists.create_items(edu, quote)
    assert names(quote) == list(GENERIC_CHECKLIST)
    assert all(item.from_template and item.created_by == edu for item in quote.checklist.all())


@pytest.mark.parametrize("items, kept", [([], []), ([" Conta de luz ", "", "conta de luz"], ["Conta de luz"])])
def test_the_team_list_replaces_the_generic_one(edu, quote, items, kept):
    checklists.save_template(edu, SOLAR, None, items)
    checklists.create_items(edu, quote)
    assert checklists.template_items(SOLAR) == kept and names(quote) == kept


def test_saving_a_list_keeps_what_was_marked_or_added_by_hand(edu, quote):
    checklists.create_items(edu, quote)
    marked = quote.checklist.get(name=GENERIC_CHECKLIST[0])
    checklists.mark_item(edu, marked, marked.version, done=True)
    checklists.add_item(edu, quote, "Laudo do telhado")

    checklists.save_template(edu, SOLAR, None, ["Conta de luz"])

    assert names(quote) == [GENERIC_CHECKLIST[0], "Laudo do telhado", "Conta de luz"]


def test_a_removed_item_does_not_come_back(edu, quote):
    checklists.create_items(edu, quote)
    item = quote.checklist.get(name=GENERIC_CHECKLIST[1])
    checklists.remove_item(edu, item, item.version)
    checklists.create_items(edu, quote)
    assert GENERIC_CHECKLIST[1] not in names(quote)
    assert QuoteChecklistItem.all_objects.get(pk=item.pk).archived_by == edu


def test_marking_records_who_and_when_and_guards_the_version(edu, quote):
    item = checklists.add_item(edu, quote, "Fotos do telhado")
    seen = item.version
    item = checklists.mark_item(edu, item, seen, done=True)
    assert item.done_by == edu and item.done_on
    with pytest.raises(StaleObject):
        checklists.mark_item(edu, item, seen, done=False)
    item = checklists.mark_item(edu, item, item.version, done=False)
    assert item.done_by is None and item.done_on is None


@pytest.mark.parametrize("name, message", [("  ", "Escreva o item"), ("x" * 121, "120"),
                                           ("fotos DO telhado", "já tem")])
def test_an_item_needs_a_new_short_name(edu, quote, name, message):
    checklists.add_item(edu, quote, "Fotos do telhado")
    with pytest.raises(ChecklistError, match=message):
        checklists.add_item(edu, quote, name)


@pytest.mark.parametrize("status, fields, word", [
    (Status.LOST, {"loss_class": "price"}, "perdido"),
    (Status.FROZEN, {"resume_on": "2026-05-01", "closed_on": None}, "congelado"),
])
def test_a_stopped_quote_has_a_read_only_checklist(edu, status, fields, word):
    stopped = make_won_quote(edu, status=status, **fields)
    checklists.create_items(edu, stopped)
    assert names(stopped) == []
    with pytest.raises(ChecklistError, match=word):
        checklists.add_item(edu, stopped, "Item")


def test_the_list_of_a_type_is_not_overwritten_and_inactive_people_change_nothing(edu, quote):
    template = checklists.save_template(edu, SOLAR, None, ["A"])
    with pytest.raises(StaleObject):
        checklists.save_template(edu, SOLAR, None, ["B"])
    checklists.save_template(edu, SOLAR, template.version, ["C"])
    assert ChecklistTemplate.objects.get().items == ["C"]
    edu.active = False
    edu.save()
    with pytest.raises(ChecklistError, match="Entre de novo"):
        checklists.add_item(edu, quote, "Item")
