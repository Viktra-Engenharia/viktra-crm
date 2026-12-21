"""The Hoje block of the Comercial start page (system design §4.4): what it shows. Rules are in services.py."""
from django.db.models import Q
from django.urls import reverse
from django.utils import timezone

from apps.work import services
from apps.work.models import Task, TaskStatus


def follow_up_rows(member, today):
    """The lines of Retomar contato, the longest waiting first."""
    due = services.follow_ups_due(member, today)
    rows = []

    def add(since, tag, name, href, detail):
        rows.append({"days": (today - since).days, "tag": tag, "name": name, "href": href, "detail": detail})

    for lead in due.leads:
        add(lead.next_contact, "Lead", lead.name, f"{reverse('leads')}?q={lead.code}",
            f"próximo contato em {lead.next_contact:%d/%m/%Y}")
    for prospect in due.prospects:
        add(prospect.resume_on, "Perdido" if prospect.lost else "Congelado", prospect.name,
            f"{reverse('prospects')}?q={prospect.psp_code}", f"retomar desde {prospect.resume_on:%d/%m/%Y}")
    for quote in due.quotes:
        add(quote.sent_on, quote.code, quote.client.name, reverse("orcamento", args=[quote.pk]),
            f"enviado há {(today - quote.sent_on).days} dias, sem retorno")
    return sorted(rows, key=lambda row: -row["days"])


def activities(member, new):
    """The person's tasks: those linked to a record, then the personal ones, each with Para mim and Pedi para outros.

    `new` are the ids that were new to the person when the page was opened: they keep the "nova" tag during the
    visit, and those someone else concluded stay in the list for it.
    """
    related = ("requested_by", "responsible", "done_by", "lead", "client", "quote__client", "project")
    mine = list(services.tasks_for(member).select_related(*related))
    mine += Task.objects.filter(pk__in=new, responsible=member, status=TaskStatus.DONE).filter(
        ~Q(done_by=member)).select_related(*related)
    asked = list(services.tasks_requested_by(member).select_related(*related))
    today = timezone.localdate()
    for task in mine + asked:
        _describe(task, member, today, new)
    groups = []
    for key, title, empty, linked in [
            ("cliente", "Atividades de cliente", "Nenhuma atividade de cliente para você.", True),
            ("pessoais", "Atividades pessoais", "Nenhuma atividade pessoal para você.", False)]:
        found = [task for task in mine if bool(task.links) == linked]
        groups.append({"key": key, "title": title, "empty": empty, "mine": found,
                       "open": sum(task.open for task in found),
                       "asked": [task for task in asked if bool(task.links) == linked]})
    return groups


def _describe(task, member, today, new):
    """What a task's row says beyond its fields."""
    task.open = task.status != TaskStatus.DONE
    task.mine = task.responsible_id == member.pk
    task.late_days = max((today - task.deadline).days, 0) if task.open else 0
    task.is_new = task.open and task.mine and (task.pk in new or not task.seen_by_responsible)
    task.to_confirm = not task.open and task.requested_by_id == member.pk and not task.seen_by_requester
    task.links = _links(task)


def _links(task):
    """(kind, text, address or None, archived) of the linked record; a quote also leads to its prospect."""
    def person(client):
        kind = "Cliente" if client.is_client else "Prospect"
        return (kind, f"{client.name} ({client.cli_code or client.psp_code})",
                f"{reverse('prospects')}?q={client.psp_code}", client.is_archived)

    if task.lead:
        return [("Lead", f"{task.lead.name} ({task.lead.code})", f"{reverse('leads')}?q={task.lead.code}",
                 task.lead.is_archived)]
    if task.client:
        return [person(task.client)]
    if task.quote:
        return [person(task.quote.client), ("Orçamento", f"{task.quote.code} · {task.quote.title}",
                                            reverse("orcamento", args=[task.quote.pk]), task.quote.is_archived)]
    if task.project:  # the project has no page yet
        return [("Projeto", task.project.code, None, task.project.is_archived)]
    return []
