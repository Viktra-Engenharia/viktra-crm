"""Where formatted text is typed and shown. The cleaning itself is in test_richtext.py."""
import pytest
from django.urls import reverse
from django.utils import timezone

from apps.core.richtext import MARK
from apps.people.forms import LeadForm, ProspectForm
from apps.sales.quote_forms import StrategyForm
from apps.sales.quote_list_forms import QuoteForm
from apps.work import services as work_services
from apps.work.forms import ContactForm
from apps.work.models import ContactKind
from tests.people.factories import make_client, make_lead
from tests.sales.test_services import new_quote

pytestmark = pytest.mark.django_db

BOLD = MARK + "Quer <b>parcelar</b><ul><li>em 3x</li></ul>"
SHOWN = "Quer <b>parcelar</b><ul><li>em 3x</li></ul>"


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


def test_the_free_text_fields_are_editors(ana):
    quote = new_quote(ana, client=make_client(ana))
    for field in [LeadForm().fields["note"], ProspectForm().fields["note"], ContactForm().fields["text"],
                  QuoteForm().fields["strategy"], StrategyForm(quote=quote).fields["strategy"]]:
        assert field.widget.attrs.get("data-rich")


def test_the_quote_page_shows_strategy_and_contacts_formatted(login_as, ana):
    prospect = make_client(ana)
    quote = new_quote(ana, client=prospect, strategy=BOLD)
    work_services.record_contact(ana, kind=ContactKind.CALL, happens_on=timezone.localdate(), client=prospect,
                                 quotes=[quote], text=BOLD)
    web = login_as(ana)
    assert SHOWN in web.get(reverse("orcamento", args=[quote.pk])).content.decode()
    assert SHOWN in web.get(reverse("orcamento", args=[quote.pk]) + "?aba=contatos").content.decode()


def test_the_lead_list_formats_the_note_and_searches_and_cuts_plain_text(login_as, ana):
    lead = make_lead(ana, note=BOLD)
    work_services.record_contact(ana, kind=ContactKind.CALL, happens_on=timezone.localdate(), lead=lead,
                                 text=MARK + "Falou de <i>irrigação</i>")
    web = login_as(ana)
    html = web.get(reverse("leads"), {"q": "quer parcelar"}).content.decode()
    assert SHOWN in html and "Falou de irrigação" in html and "&lt;" not in html
    assert lead.name not in web.get(reverse("leads"), {"q": "<b>"}).content.decode()
