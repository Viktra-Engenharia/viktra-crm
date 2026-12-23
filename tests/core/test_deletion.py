"""Excluir definitivamente: one test per rule of apps/core/services.py."""
from datetime import timedelta

import pytest
from django.apps import apps
from django.utils import timezone

from apps.core import services as deletion
from apps.core.audit import StaleObject
from apps.core.live import current_version
from apps.core.models import DeletionRecord
from apps.money import services as money
from apps.money.models import AdvanceApproval, Installment, Payment, Purchase, QuoteCost
from apps.people import services as people
from apps.people.models import Client, Lead
from apps.projects import services as projects
from apps.projects.models import NoticeEvent, Project, ProjectNote, ProjectStage, StageActivity
from apps.sales.models import Quote, QuoteChecklistItem, QuoteValue
from apps.sites.models import Site
from apps.work import services as work
from apps.work.models import Contact, ContactKind, ContactParticipant, ContactQuote, Task
from tests.people.factories import make_client, make_lead
from tests.sales.test_services import VALUE, cancel, fresh, make_site, new_quote, won

pytestmark = pytest.mark.django_db

# What a deletion never takes: the team, the counters, the team's own lists and the trace of the deletion.
NOT_PEOPLE_DATA = {"core.TeamMember", "core.HistoricalTeamMember", "core.CodeCounter", "core.DataVersion",
                   "core.BackupRun", "core.DeletionRecord", "goals.Goal", "goals.HistoricalGoal",
                   "sales.ChecklistTemplate", "sales.HistoricalChecklistTemplate", "projects.ConferenceTemplate",
                   "projects.HistoricalConferenceTemplate"}


@pytest.fixture
def dora(make_member):
    return make_member("dora", "diretoria")


def today():
    return timezone.localdate()


def erase(actor, kind, record):
    """As someone who has just opened the dialog and confirmed."""
    seen = deletion.preview(actor, kind, record.pk)
    return deletion.delete_record(actor, kind, record.pk, seen.version, seen.seen)


def rows(model, **filters):
    """Rows now and in the history."""
    return model._base_manager.filter(**filters).count() + model.history.filter(
        **{name.replace("pk", "id", 1) if name.startswith("pk") else name: value
           for name, value in filters.items()}).count()


def task(actor, **links):
    return work.create_task(actor, what="Ligar para Marina", responsible=actor, deadline=today(), **links)


def talk(actor, **fields):
    return work.record_contact(actor, **{"kind": ContactKind.CALL, "happens_on": today(), "text": "Conversa",
                                         "team": [actor], **fields})


def book(actor, project):
    return projects.book_delivery_meeting(actor, project, happens_on=today() + timedelta(days=5),
                                          happens_at=timezone.datetime(2030, 1, 1, 10, 0).time(), team=[actor])


def everything(dora, name="Marina Exemplo"):
    """A lead that became a prospect, with one of every kind of record that hangs from a sale."""
    lead = people.create_lead(dora, name=name, responsible=dora, origin="instagram", phone="16 90000-0001")
    talk(dora, lead=lead)
    task(dora, lead=fresh(lead))
    client = people.convert_lead(dora, fresh(lead), fresh(lead).version)
    site = make_site(client)
    quote = new_quote(dora, client=client)
    won(dora, quote, site)
    project = Project.objects.get(quote=quote)
    QuoteValue.objects.create(quote=quote, value=VALUE, favorite=True)
    cost = QuoteCost.objects.create(quote=quote, estimated=1000)
    Purchase.objects.create(quote=quote, description="Inversor", planned_value=1000, planned_on=today())
    AdvanceApproval.objects.create(quote=quote, reason="Obra urgente", shortfall=10, authorized_by=dora)
    projects.add_note(dora, project, "Portão azul")
    contact = talk(dora, client=fresh(client), quotes=[fresh(quote)])
    on_site = talk(dora, client=fresh(client), project=fresh(project))
    meeting = book(dora, project)
    tasks = [task(dora, quote=fresh(quote)), task(dora, project=fresh(project)), task(dora, client=fresh(client)),
             task(dora, contact=fresh(contact)), task(dora, client=fresh(client), contact=fresh(meeting))]
    assert cost and QuoteChecklistItem.objects.filter(quote=quote).exists() and project.notices.exists()
    return {"lead": lead, "client": fresh(client), "site": fresh(site), "quote": fresh(quote), "project": project,
            "contact": contact, "on_site": on_site, "meeting": meeting, "tasks": tasks}


def left_over():
    """Every table that still has a row, apart from those no deletion touches."""
    return {model._meta.label: model._base_manager.count() for model in apps.get_models()
            if model._meta.app_config.name.startswith("apps.") and model._meta.label not in NOT_PEOPLE_DATA
            and model._base_manager.exists()}


@pytest.mark.parametrize("profile", ["equipe", "cobranca"])
def test_only_admin_and_diretoria_delete(make_member, dora, profile):
    other = make_member("caio", profile)
    lead = make_lead(dora)
    with pytest.raises(deletion.DeletionError, match="Só Admin e Diretoria"):
        deletion.preview(other, "lead", lead.pk)
    with pytest.raises(deletion.DeletionError, match="Só Admin e Diretoria"):
        deletion.delete_record(other, "lead", lead.pk, lead.version, "x")
    assert Lead.objects.exists()

    erase(make_member("bia", "admin"), "lead", lead)
    assert not Lead.all_objects.exists()


def test_a_prospect_takes_everything_with_it_history_included(dora):
    made = everything(dora)
    psp_code, cli_code = made["client"].psp_code, made["client"].cli_code
    erase(dora, "client", made["client"])

    assert left_over() == {}
    trace = DeletionRecord.objects.get()
    assert (trace.kind, trace.code, trace.deleted_by) == ("client", psp_code, dora)
    again = make_client(dora)
    assert again.psp_code > psp_code and cli_code  # codes are never reused


def test_a_quote_goes_and_the_person_and_the_contacts_stay(dora):
    made = everything(dora)
    quote, project, client = made["quote"], made["project"], made["client"]
    stages = list(ProjectStage.objects.filter(project=project).values_list("pk", flat=True))
    erase(dora, "quote", quote)

    for model in (QuoteValue, QuoteCost, Purchase, AdvanceApproval, Installment, QuoteChecklistItem):
        assert rows(model, quote_id=quote.pk) == 0, model
    assert rows(Quote, pk=quote.pk) == 0 and rows(Project, pk=project.pk) == 0
    for model in (ProjectStage, ProjectNote, NoticeEvent):
        assert rows(model, project_id=project.pk) == 0, model
    assert rows(StageActivity, stage_id__in=stages) == 0
    assert rows(ContactQuote, quote_id=quote.pk) == 0
    # Only the tasks of the quote, of the project and of the meeting go.
    gone = [made["tasks"][0], made["tasks"][1], made["tasks"][4]]
    assert rows(Task, pk__in=[row.pk for row in gone]) == 0
    # The lead's one, the client's one and the action item of a conversation that stays.
    assert Task.objects.count() == 3 and Task.objects.filter(pk=made["tasks"][3].pk).exists()
    assert Task.objects.filter(client=client).count() == 2
    # The conversations about the person stay; the reunião de entrega cannot exist without the project.
    assert rows(Contact, pk=made["meeting"].pk) == 0 and rows(ContactParticipant, contact_id=made["meeting"].pk) == 0
    assert fresh(made["on_site"]).project_id is None
    assert Contact.objects.filter(client=client).count() == 3  # the lead's one too
    assert Site.objects.filter(pk=made["site"].pk).exists()
    assert DeletionRecord.objects.get().code == quote.code


def test_the_cli_and_obr_codes_go_with_the_only_sale(dora):
    client = make_client(dora)
    site, other_site = make_site(client), make_site(client)
    first, second = new_quote(dora, client=client), new_quote(dora, client=client)
    won(dora, first, site)
    won(dora, second, other_site)
    cli_code = fresh(client).cli_code

    erase(dora, "quote", first)
    assert fresh(client).cli_code == cli_code, "another sale holds it"
    assert fresh(site).obr_code == "" and fresh(other_site).obr_code != ""

    erase(dora, "quote", second)
    assert fresh(client).cli_code == "" and fresh(other_site).obr_code == ""


def test_a_site_takes_its_quotes_and_projects(dora):
    made = everything(dora)
    other = new_quote(dora, client=made["client"])
    erase(dora, "site", made["site"])

    assert rows(Site, pk=made["site"].pk) == 0
    assert rows(Quote, pk=made["quote"].pk) == 0 and rows(Project, pk=made["project"].pk) == 0
    assert list(Quote.objects.all()) == [other]
    assert fresh(made["client"]).cli_code == ""
    assert DeletionRecord.objects.get().code == made["site"].emp_code


def test_a_site_takes_the_cancelled_project_left_there_and_keeps_the_quote_that_moved(dora):
    client = make_client(dora)
    old, new = make_site(client), make_site(client)
    quote = new_quote(dora, client=client)
    won(dora, quote, old)
    cancel(dora, quote)
    Quote.objects.filter(pk=quote.pk).update(site=new)

    erase(dora, "site", old)

    assert not Project.all_objects.exists()
    assert Quote.objects.get().pk == quote.pk


def test_a_lead_takes_its_contacts_and_tasks(dora):
    lead = make_lead(dora, name="Marina Exemplo")
    talk(dora, lead=lead)
    contact = talk(dora, lead=fresh(lead))
    task(dora, lead=fresh(lead))
    task(dora, contact=fresh(contact))
    keep = task(dora)

    erase(dora, "lead", lead)

    assert left_over() == {"work.Task": 1, "work.HistoricalTask": 1}
    assert list(Task.objects.all()) == [keep]


def test_a_lead_that_became_a_prospect_is_not_deleted_alone(dora):
    lead = make_lead(dora)
    client = people.convert_lead(dora, lead, lead.version)
    shown = deletion.preview(dora, "lead", lead.pk)
    assert client.psp_code in shown.blockers[0]
    with pytest.raises(deletion.DeletionError, match=client.psp_code):
        erase(dora, "lead", lead)
    assert Lead.objects.exists()


def refused_for_money(dora, made, word):
    before = left_over()
    for kind in ("quote", "site", "client"):
        record = made[kind]
        shown = deletion.preview(dora, kind, record.pk)
        assert made["quote"].code in shown.blockers[0] and word in shown.blockers[0], kind
        with pytest.raises(deletion.DeletionError, match=made["quote"].code):
            erase(dora, kind, record)
    assert left_over() == before
    assert not DeletionRecord.objects.exists()


def test_a_payment_blocks_even_when_reversed(dora):
    made = everything(dora)
    parcela = Installment.objects.get(quote=made["quote"])
    money.register_payment(dora, parcela, parcela.version, value=100, paid_on=today(), method="pix")
    payment = Payment.objects.get()
    money.reverse_payment(dora, payment, payment.version)
    refused_for_money(dora, made, "pagamento")


def test_a_purchase_already_made_blocks(dora):
    made = everything(dora)
    purchase = Purchase.objects.get()
    money.record_purchase(dora, purchase, purchase.version, actual_value=900, actual_on=today())
    refused_for_money(dora, made, "compra")


def test_a_change_after_the_dialog_was_opened_is_refused(dora):
    lead = make_lead(dora)
    seen = deletion.preview(dora, "lead", lead.pk)
    people.update_lead(dora, lead, lead.version, city="Outra Cidade")
    with pytest.raises(StaleObject):
        deletion.delete_record(dora, "lead", lead.pk, seen.version, seen.seen)

    # Something new linked to it was never shown to the person.
    seen = deletion.preview(dora, "lead", lead.pk)
    task(dora, lead=fresh(lead))
    with pytest.raises(StaleObject):
        deletion.delete_record(dora, "lead", lead.pk, seen.version, seen.seen)
    assert Lead.objects.exists() and Task.objects.exists()


def test_all_or_nothing(dora, monkeypatch):
    made = everything(dora)
    before = left_over()

    def broken(*args, **kwargs):
        raise RuntimeError

    monkeypatch.setattr(DeletionRecord.objects, "create", broken)
    with pytest.raises(RuntimeError):
        erase(dora, "client", made["client"])
    assert left_over() == before


def test_an_archived_record_may_be_deleted(dora):
    client = make_client(dora)
    client.archive("Teste")
    erase(dora, "client", client)
    assert not Client.all_objects.exists()


def test_the_lists_hear_of_a_deletion(dora, django_capture_on_commit_callbacks):
    lead = make_lead(dora)
    before = current_version()
    with django_capture_on_commit_callbacks(execute=True):
        erase(dora, "lead", lead)
    assert current_version() > before


def test_a_record_already_gone_is_refused(dora):
    with pytest.raises(deletion.DeletionError, match="não existe mais"):
        deletion.delete_record(dora, "quote", 999, 1, "x")


def test_every_relation_to_something_deletable_is_handled():
    """A new ForeignKey or ManyToMany to one of these fails here until _scope takes care of it."""
    history = {model.history.model for model in apps.get_models() if hasattr(model, "history")}
    found = {f"{model._meta.label}.{field.name}"
             for model in apps.get_models() if model not in history
             for field in [*model._meta.local_fields, *model._meta.local_many_to_many]
             if field.is_relation and field.related_model in deletion.DELETE_ORDER}
    assert found == set(deletion.RELATIONS)
    # And whatever points to them is itself deleted, unlinked or a reason to refuse.
    holders = {apps.get_model(path.rsplit(".", 1)[0]) for path in deletion.RELATIONS}
    assert holders <= {*deletion.DELETE_ORDER, Payment}
