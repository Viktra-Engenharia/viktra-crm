"""The Hoje block of the start page: the Retomar contato card and the person's tasks (system design §4.4)."""
import json
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.work import services, today_block
from apps.work.models import Task, TaskStatus
from tests.people.factories import make_client, make_lead

pytestmark = pytest.mark.django_db


def day(number):
    return timezone.localdate() + timedelta(days=number)


@pytest.fixture
def ana(make_member):
    return make_member("ana", name="Ana Exemplo")


@pytest.fixture
def bia(make_member):
    return make_member("bia", name="Bia Exemplo")


@pytest.fixture
def web(login_as, ana):
    return login_as(ana)


def ask(actor, responsible, what="Tarefa de exemplo", **fields):
    return services.create_task(actor, **{"what": what, "responsible": responsible, "deadline": day(1), **fields})


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def html_of(web, route, query=""):
    return web.get(reverse(route) + query).content.decode()


def fresh(task):
    return Task.all_objects.get(pk=task.pk)


def post(web, route, task, **data):
    return web.post(reverse(route, args=[task.pk]), {"version": fresh(task).version, **data})


# --- Retomar contato ---

def test_the_card_is_hidden_when_empty_and_shows_five_the_longest_waiting_first(web, ana):
    assert "Retomar contato" not in html_of(web, "hoje_retomar")
    for number in range(7):
        make_lead(ana, name=f"Lead Teste {number}", next_contact=day(-number))
    rows = today_block.follow_up_rows(ana, day(0))
    assert [row["name"] for row in rows] == [f"Lead Teste {number}" for number in range(6, -1, -1)]
    assert rows[0]["href"].startswith(reverse("leads") + "?q=LEAD-")
    shown, collapsed = html_of(web, "hoje_retomar").split("<details")
    assert shown.count('class="row"') == 5 and collapsed.count('class="row"') == 2
    assert "Ver mais 2" in collapsed


# --- the tasks ---

def test_the_tasks_are_split_by_link_and_by_who_does_them(web, ana, bia):
    ask(ana, ana, "Ligar para o Carlos", lead=make_lead(ana, name="Carlos Teste"))
    ask(bia, ana, "Organizar a mesa")
    ask(ana, bia, "Conferir a planilha")
    ask(bia, bia, "Coisa só da Bia")
    client, personal = today_block.activities(ana, [])
    assert [task.what for task in client["mine"]] == ["Ligar para o Carlos"]
    assert [task.what for task in personal["mine"]] == ["Organizar a mesa"]
    assert [task.what for task in personal["asked"]] == ["Conferir a planilha"]
    html = html_of(web, "hoje_tarefas")
    assert "Coisa só da Bia" not in html and "Carlos Teste" in html


def test_opening_the_page_marks_the_new_ones_and_keeps_the_tag_for_the_visit(web, ana, bia):
    task = ask(bia, ana)
    done = ask(bia, ana, "Feita pela Bia")
    services.complete_task(bia, done, done.version)
    page = web.get(reverse("home"))
    assert fresh(task).seen_by_responsible
    url = f"{reverse('hoje_tarefas')}?novas={task.pk},{done.pk}"
    assert url in page.content.decode()
    html = web.get(url).content.decode()
    assert ">nova</span>" in html and "Feita pela Bia" in html
    assert "Feita pela Bia" not in html_of(web, "hoje_tarefas")


def test_the_row_posts_start_conclude_and_ok(web, ana, bia):
    task = ask(ana, ana)
    assert saved(post(web, "task_start", task)) == "Tarefa iniciada."
    assert saved(post(web, "task_complete", task)) == "Tarefa concluída."
    assert fresh(task).status == TaskStatus.DONE
    asked = ask(ana, bia)
    services.complete_task(bia, asked, asked.version)
    assert "Ok, vi" in html_of(web, "hoje_tarefas")
    assert saved(post(web, "task_ack", asked)) == "Confirmado."
    assert fresh(asked).seen_by_requester


def test_a_refused_or_stale_row_post_says_why_and_writes_nothing(web, ana):
    task = ask(ana, ana)
    response = web.post(reverse("task_complete", args=[task.pk]), {"version": 99})
    assert response.status_code == 422 and "Outra pessoa alterou" in response.content.decode()
    response = post(web, "task_ack", task)
    assert response.status_code == 422 and "ainda não foi concluída" in response.content.decode()
    assert web.get(reverse("task_complete", args=[task.pk])).status_code == 405
    assert fresh(task).status == TaskStatus.TODO


def test_edit_pass_reopen_and_archive_go_through_their_dialogs(web, ana, bia):
    task = ask(ana, ana, "Ligar de volta")
    assert "Ligar de volta" in html_of_task(web, "task_edit", task)
    assert saved(post(web, "task_edit", task, what="Ligar amanhã", deadline=day(2))) == "Tarefa atualizada."
    assert (fresh(task).what, fresh(task).deadline) == ("Ligar amanhã", day(2))
    assert saved(post(web, "task_pass", task, responsible=bia.pk, deadline=day(3))) \
        == "Tarefa passada para Bia Exemplo."
    assert fresh(task).responsible == bia
    services.complete_task(bia, fresh(task), fresh(task).version)
    assert saved(post(web, "task_reopen", task, reason="Faltou o anexo")) == "Tarefa reaberta."
    response = post(web, "task_archive", task, reason="")
    assert response.status_code == 422
    assert saved(post(web, "task_archive", task, reason="Não precisa mais")) == "Tarefa arquivada."
    assert not Task.objects.filter(pk=task.pk)
    assert "arquivada" in html_of_task(web, "task_edit", task, status=422)


def html_of_task(web, route, task, status=200):
    response = web.get(reverse(route, args=[task.pk]))
    assert response.status_code == status
    return response.content.decode()


def test_a_new_task_needs_no_link_and_takes_one(web, ana):
    lead = make_lead(ana, name="Carlos Teste")
    prospect = make_client(ana, name="Marina Exemplo")
    html = html_of(web, "task_new")
    assert f'value="lead:{lead.pk}"' in html and f'value="client:{prospect.pk}"' in html
    data = {"what": "Sem vínculo", "responsible": ana.pk, "deadline": day(1)}
    saved(web.post(reverse("task_new"), data))
    saved(web.post(reverse("task_new"), {**data, "what": "Com lead", "link": f"lead:{lead.pk}"}))
    assert [task.lead for task in Task.objects.order_by("pk")] == [None, lead]
    assert web.post(reverse("task_new"), {**data, "link": "lead:999"}).status_code == 422


def test_the_menu_number_sits_next_to_painel(web, ana, bia):
    assert 'class="badge"' not in html_of(web, "leads")
    ask(bia, ana)
    assert html_of(web, "leads").count('aria-label="1 tarefa pede atenção"') == 2  # side menu and phone shortcut
