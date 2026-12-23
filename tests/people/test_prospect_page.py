"""The page of one prospect: one test per rule of the screen."""
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.people import services
from apps.sales import services as sales
from apps.sales.catalogs import Sector, ServiceType
from apps.sales.models import LossClass
from apps.sites import services as sites
from apps.sites.models import SiteType
from apps.work import services as work
from apps.work.models import Contact
from tests.conftest import PROFILES
from tests.people.factories import make_client, make_lead
from tests.projects.factories import make_project, make_won_quote

pytestmark = pytest.mark.django_db


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


@pytest.fixture
def prospect(ana):
    return make_client(ana, name="Marina Exemplo", phone="(16) 90000-0002", note="Prefere de manhã")


def quote(actor, prospect, title="Solar na casa", **fields):
    return sales.create_quote(actor, client=prospect, title=title, sector=Sector.SOLAR,
                              service_type=ServiceType.SOLAR_RESIDENTIAL, responsible=actor, **fields)


def page(web, prospect, tab="", **params):
    response = web.get(reverse("prospect", args=[prospect.pk]), {"tab": tab, **params})
    assert response.status_code == 200
    return response.content.decode()


@pytest.mark.parametrize("profile", PROFILES)
def test_every_profile_opens_the_page_and_its_rows(login_as, make_member, profile):
    member = make_member("maria", profile=profile)
    client, prospect = login_as(member), make_client(member)
    for route in ["prospect", "prospect_rows"]:
        assert client.get(reverse(route, args=[prospect.pk])).status_code == 200


def test_header_shows_the_codes_the_data_and_the_buttons(web, ana):
    lead = make_lead(ana)
    prospect = make_client(ana, name="Marina Exemplo", lead=lead, phone="(16) 90000-0002", note="Prefere de manhã")
    html = page(web, prospect)
    for text in [lead.code, prospect.psp_code, "Prospect · nunca fechou", 'href="tel:', "Prefere de manhã",
                 reverse("prospect_edit", args=[prospect.pk]), f'{reverse("contact_new")}?client={prospect.pk}',
                 f'{reverse("quote_new")}?client={prospect.pk}', f'{reverse("site_new")}?client={prospect.pk}']:
        assert text in html, text
    services.ensure_client_code(ana, prospect)
    prospect.refresh_from_db()
    html = page(web, prospect)
    assert prospect.cli_code in html and "já é cliente" in html.lower()


def test_tasks_include_those_of_the_quotes(web, ana, prospect):
    tomorrow = timezone.localdate() + timedelta(days=1)
    record = quote(ana, prospect)
    work.create_task(ana, what="Ligar para Marina", responsible=ana, deadline=tomorrow, client=prospect)
    work.create_task(ana, what="Medir o telhado", responsible=ana, deadline=tomorrow, quote=record)
    work.create_task(ana, what="Tarefa de outra pessoa", responsible=ana, deadline=tomorrow,
                     client=make_client(ana))
    html = page(web, prospect)
    assert "Ligar para Marina" in html and "Medir o telhado" in html and "outra pessoa" not in html


def test_quotes_and_sites_tabs(web, ana, prospect):
    site = sites.create_site(ana, client=prospect, address="Rua Exemplo, 10", city="Ibaté",
                             site_type=SiteType.RURAL)
    record = quote(ana, prospect, site=site, value=2_850_000)
    html = page(web, prospect)
    for text in [reverse("orcamento", args=[record.pk]), "Solar na casa", "28.500,00", site.emp_code]:
        assert text in html, text
    html = page(web, prospect, "empreendimentos")
    for text in ["Empreendimentos (1)", "Rua Exemplo, 10", "Ibaté", "Rural", "1 orçamento em andamento"]:
        assert text in html, text


def test_contacts_tab_searches_and_links_quotes(web, ana, prospect):
    record = quote(ana, prospect)
    today = timezone.localdate()
    work.record_contact(ana, client=prospect, kind="call", happens_on=today, text="Falou de financiamento",
                        quotes=[record])
    work.record_contact(ana, client=prospect, kind="email", happens_on=today, text="Mandou a conta de luz")
    html = page(web, prospect, "contatos")
    assert "Contatos (2)" in html and "Ana Exemplo" in html and record.code in html
    html = page(web, prospect, "contatos", q="FINANCIAMÊNTO")
    assert "Falou de financiamento" in html and "conta de luz" not in html and "1 de 2" in html


def test_history_and_timeline_tabs(web, ana):
    lead = make_lead(ana)
    prospect = make_client(ana, lead=lead)
    services.update_prospect(ana, prospect, 1, city="Ibaté")
    site = sites.create_site(ana, client=prospect, address="Rua Antiga", city="Ibaté", site_type=SiteType.RURAL)
    sites.update_site(ana, site, 1, address="Rua Nova", city="Ibaté", site_type=SiteType.RURAL)
    html = page(web, prospect, "evolucao")
    assert "Cidade" in html and f"{site.emp_code} · Endereço" in html and "Rua Nova" in html

    record = quote(ana, prospect, "Carregador")
    sales.lose_quote(ana, record, record.version, loss_class=LossClass.PRICE)
    record = quote(ana, prospect, "Usina")
    sales.freeze_quote(ana, record, record.version, resume_on=timezone.localdate() + timedelta(days=30))
    html = page(web, prospect, "linha").split("Abas do prospect")[1]  # the header names the lead too
    for text in ["Orçamento perdido", "Orçamento congelado", "Cadastro criado", "Entrou como lead"]:
        assert text in html, text
    assert html.index("Cadastro criado") < html.index("Entrou como lead")


def test_an_archived_person_takes_no_write(web, ana, prospect):
    work.record_contact(ana, client=prospect, kind="call", happens_on=timezone.localdate(), text="Oi")
    prospect.archive("Cadastro repetido")
    for tab in ["", "contatos", "empreendimentos"]:
        html = page(web, prospect, tab)
        assert "Cadastro repetido" in html
        for route in ["contact_new", "quote_new", "site_new", "task_new"]:
            assert reverse(route) not in html, route
        assert "/editar" not in html
    contact = Contact.objects.get()
    assert web.get(reverse("contact_edit", args=[contact.pk])).status_code == 422


def test_new_quote_and_new_site_come_with_the_person_chosen(web, make_member, prospect):
    bia = make_member("bia", name="Bia Exemplo")
    prospect.responsible = bia
    prospect.save()
    chosen = f'<option value="{prospect.pk}" selected>'
    html = web.get(f'{reverse("quote_new")}?client={prospect.pk}').content.decode()
    assert chosen in html and f'<option value="{bia.pk}" selected>' in html
    assert chosen in web.get(f'{reverse("site_new")}?client={prospect.pk}').content.decode()


def test_a_contact_is_edited_from_the_page(web, ana, prospect):
    contact = work.record_contact(ana, client=prospect, kind="call", happens_on=timezone.localdate(), text="Antes")
    address = reverse("contact_edit", args=[contact.pk])
    assert address in page(web, prospect, "contatos")
    assert "Antes" in web.get(address).content.decode()
    data = {"kind": "email", "happens_on": timezone.localdate().isoformat(), "text": "Depois",
            "version": contact.version}
    assert web.post(address, data).status_code == 204
    contact.refresh_from_db()
    assert (contact.kind, contact.text) == ("email", "Depois")
    stale = web.post(address, {**data, "text": "Atrasado"})
    assert stale.status_code == 422 and "Outra pessoa alterou" in stale.content.decode()
    refused = web.post(address, {**data, "text": "", "version": contact.version})
    assert refused.status_code == 422 and "Escreva o que foi conversado" in refused.content.decode()


def test_the_delivery_meeting_is_not_edited_here(web, ana):
    project = make_project(make_won_quote(ana))
    prospect = project.site.client
    contact = Contact.objects.create(client=prospect, project=project, kind="delivery_meeting",
                                     happens_on=timezone.localdate(), registered_by=ana)
    assert reverse("contact_edit", args=[contact.pk]) not in page(web, prospect, "contatos")
    response = web.get(reverse("contact_edit", args=[contact.pk]))
    assert response.status_code == 422 and "projeto" in response.content.decode()
