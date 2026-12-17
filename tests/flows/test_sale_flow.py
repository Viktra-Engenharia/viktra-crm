"""One sale from the lead to the delivery, and won again after a cancellation (system design §4.1 to §4.6).

Only real services, as the views will call them.
"""
from datetime import time

import pytest
from django.utils import timezone

from apps.money import services as money
from apps.people import services as people
from apps.projects import services as projects
from apps.projects.models import NoticeKind, Project, StageKind
from apps.sales import services as sales
from apps.sales.catalogs import GENERIC_CHECKLIST, Origin, Sector, ServiceType
from apps.sales.models import Status
from apps.sites import services as sites
from apps.sites.models import SiteType
from apps.work import services as work
from apps.work.models import ContactKind, Satisfaction

pytestmark = pytest.mark.django_db

VALUE = 2_850_000


@pytest.fixture
def ana(make_member):
    return make_member("ana")


@pytest.fixture
def chefe(make_member):
    return make_member("chefe", "diretoria")


def fresh(record):
    return type(record)._base_manager.get(pk=record.pk)


def act(service, actor, record, **kwargs):
    """Call the service as someone who has just opened the record."""
    return service(actor, record, fresh(record).version, **kwargs)


def sell(ana):
    """Lead with a contact, quote with checklist, contract, parcelas and win."""
    today = timezone.localdate()
    lead = people.create_lead(ana, name="Lead Exemplo", responsible=ana, origin=Origin.INSTAGRAM)
    contact = work.record_contact(ana, kind=ContactKind.CALL, happens_on=today, lead=lead, text="Pediu um orçamento")
    quote = sales.create_quote(ana, title="Solar 6 kWp", sector=Sector.SOLAR,
                               service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=ana, lead=fresh(lead),
                               value=VALUE)
    assert fresh(contact).client == quote.client
    assert [item.name for item in quote.checklist.all()] == list(GENERIC_CHECKLIST)

    site = sites.create_site(ana, client=quote.client, site_type=SiteType.RESIDENTIAL, address="Rua Exemplo, 1",
                             city="Cidade Exemplo")
    act(sales.save_contract, ana, quote, signed_on=today)
    act(money.save_payment_plan, ana, quote,
        installments=[money.InstallmentInput("pix", VALUE, today)])
    act(sales.win_quote, ana, quote, closed_value=VALUE, site=site)
    return fresh(quote), fresh(site)


def deliver(ana, project):
    """Book and hold the reunião de entrega."""
    meeting = projects.book_delivery_meeting(ana, project, happens_on=timezone.localdate(), happens_at=time(9),
                                             team=[ana])
    act(projects.hold_delivery_meeting, ana, meeting, notes="Sistema entregue e explicado",
        satisfaction=Satisfaction.values[0])


def assert_won(ana, quote, site, project):
    client = fresh(quote.client)
    assert quote.status == Status.WON
    assert client.cli_code.startswith("CLI-") and site.obr_code.startswith("OBR-")
    assert project.code.startswith(f"{site.obr_code}-PRO-")
    notice = projects.pending_notices(ana).get(project=project, kind=NoticeKind.SALE)
    assert quote.code in notice.text and project.code in notice.text


def test_a_lead_becomes_a_delivered_project(ana):
    quote, site = sell(ana)
    project = Project.objects.get(quote=quote)
    assert_won(ana, quote, site, project)

    deliver(ana, project)
    assert project.stages.get(kind=StageKind.HANDOVER).done


def test_a_cancelled_sale_is_reopened_and_won_again(ana, chefe):
    quote, site = sell(ana)
    first = Project.objects.get(quote=quote)
    deliver(ana, first)

    act(sales.cancel_sale, chefe, quote, reason="Cliente desistiu da obra")
    assert fresh(first).is_archived and not fresh(quote.client).cli_code
    assert not projects.pending_notices(ana).exists()

    reopened = act(sales.reopen_quote, ana, quote, responsible=ana)
    assert reopened.contract_signed_on is None
    act(sales.save_contract, ana, quote, signed_on=timezone.localdate())
    act(sales.win_quote, ana, quote, closed_value=VALUE, site=site)

    second = Project.objects.get(quote=quote)
    assert second.code != first.code
    assert_won(ana, fresh(quote), fresh(site), second)
    deliver(ana, second)
