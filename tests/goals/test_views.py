"""The Metas screen: one test per rule. The rules themselves are in test_services.py."""
import json
import re
from datetime import date, datetime

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.core.templatetags.fmt import money
from apps.goals import services
from apps.goals.models import Goal, Indicator, PeriodKind
from apps.money.models import Installment, Payment, PaymentMethod
from apps.people.models import Lead
from apps.sales.catalogs import Origin, Sector
from tests.conftest import PROFILES
from tests.people.factories import make_lead
from tests.projects.factories import make_won_quote

pytestmark = pytest.mark.django_db

TODAY = date(2026, 3, 13)  # a Friday: 10 of March's 22 business days are gone, 13 are left with today
JANUARY, FEBRUARY, MARCH, APRIL = (date(2026, month, 1) for month in (1, 2, 3, 4))
OPEN = ["metas", "metas_rows"]
OF_ONE = ["goal_items", "goal_history"]
DIRECTOR = ["goal_new", "goal_copy"]
DIRECTOR_OF_ONE = ["goal_edit", "goal_archive", "goal_restore"]


@pytest.fixture(autouse=True)
def today(monkeypatch):
    real = timezone.localdate
    monkeypatch.setattr(timezone, "localdate",
                        lambda value=None, timezone=None: TODAY if value is None else real(value, timezone))


@pytest.fixture
def dora(make_member):
    return make_member("dora", "diretoria", name="Dora Exemplo")


@pytest.fixture
def edu(make_member):
    return make_member("edu", name="Edu Exemplo")


@pytest.fixture
def client_of_dora(login_as, dora):
    return login_as(dora)


def make_goal(actor, indicator=Indicator.NEW_LEADS, target=10, start=MARCH, kind=PeriodKind.MONTH, **fields):
    return services.create_goal(actor, indicator=indicator, period_kind=kind, period_start=start, target=target,
                                **fields)


def make_leads(responsible, count, day=date(2026, 3, 5)):
    for _ in range(count):
        lead = make_lead(responsible)
        Lead.all_objects.filter(pk=lead.pk).update(
            created_at=timezone.make_aware(datetime(day.year, day.month, day.day, 12)))


def url(route, goal=None, **query):
    address = reverse(route, args=[goal.pk] if goal else [])
    return address + ("?" + "&".join(f"{key}={value}" for key, value in query.items()) if query else "")


def body(response, status=200):
    assert response.status_code == status, response.status_code
    return response.content.decode()


def rows(client, **query):
    return body(client.get(url("metas_rows", **query)))


def block(html, goal):
    """The line of one goal, as text."""
    found = re.search(rf'<article class="meta" data-goal="{goal.pk}">(.*?)</article>', html, re.S)
    assert found, f"goal {goal.pk} not shown"
    return re.sub(r"[ \n]+", " ", re.sub(r"<[^>]+>", " ", found[1]))  # the no-break space of R$ stays


def saved(response):
    assert response.status_code == 204, response.content.decode()
    return json.loads(response["HX-Trigger"])["ui:saved"]["message"]


def refused(response):
    return body(response, 422)


def data(**fields):
    return {"indicator": Indicator.SALES, "member": "", "period": "month:2026-03-01", "target": "5",
            "sector": "", "origin": "", **fields}


@pytest.mark.parametrize("profile", PROFILES)
def test_everyone_sees_and_only_diretoria_defines(login_as, make_member, dora, profile):
    goal = make_goal(dora)
    client = login_as(make_member("maria", profile=profile))
    for route in OPEN:
        body(client.get(url(route)))
    for route in OF_ONE:
        body(client.get(url(route, goal)))
    director = profile == "diretoria"
    for route in DIRECTOR + DIRECTOR_OF_ONE:
        address = url(route, goal if route in DIRECTOR_OF_ONE else None)
        response = client.get(address)
        assert (response.status_code == 403) != director, route
        if not director:
            assert client.post(address, data()).status_code == 403
    html = body(client.get(url("metas")))
    for text in ["+ Nova meta", "Copiar de fev/26"]:
        assert (text in html) == director, text
    line = block(html, goal)
    assert "O que contou (0)" in line and "Histórico" in line
    assert ("Editar" in line) == ("Arquivar" in line) == director
    assert Goal.objects.count() == 1


@pytest.mark.parametrize("route", OPEN + OF_ONE + DIRECTOR + DIRECTOR_OF_ONE)
def test_signed_out_and_deactivated_get_nothing(client, login_as, make_member, dora, route):
    goal = make_goal(dora)
    address = url(route, goal if route in OF_ONE + DIRECTOR_OF_ONE else None)

    def refused_everywhere():
        for response in (client.get(address), client.post(address, data(version=1, reason="x"))):
            assert response.status_code in (302, 403), response.status_code
        goal.refresh_from_db()
        assert (Goal.all_objects.count(), goal.version, goal.is_archived) == (1, 1, False)

    refused_everywhere()
    login_as(make_member("caio", "diretoria", active=False))
    refused_everywhere()


@pytest.mark.parametrize("query, label, previous, following, current", [
    ("", "março de 2026", "2026-02", "2026-04", True),
    ("?mes=2025-12", "dezembro de 2025", "2025-11", "2026-01", False),
    ("?mes=2026-13", "março de 2026", "2026-02", "2026-04", True),
    ("?mes=abc", "março de 2026", "2026-02", "2026-04", True),
    ("?mes=0000-01", "março de 2026", "2026-02", "2026-04", True),
    ("?mes=9999-12", "março de 2026", "2026-02", "2026-04", True),
])
def test_the_month_comes_from_the_address(client_of_dora, query, label, previous, following, current):
    html = body(client_of_dora.get(url("metas") + query))
    assert label in html
    assert f'href="/metas?mes={previous}"' in html and f'href="/metas?mes={following}"' in html
    assert ("Mês atual" in html) != current


def test_an_empty_month_says_what_to_do(client_of_dora, login_as, edu):
    html = rows(client_of_dora, mes="2026-04")
    assert "Nenhuma meta para abril de 2026." in html and "Copiar de mar/26" in html
    assert "A Diretoria define as metas." in rows(login_as(edu), mes="2026-04")


def test_one_card_per_owner_company_first_then_me(login_as, make_member, dora, edu):
    gone = make_member("bia", name="Bia Exemplo")
    for member in (gone, dora, edu, None):
        make_goal(dora, member=member)
    gone.active = False
    gone.save()
    html = rows(login_as(edu))
    owners = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", found)).strip()
              for found in re.findall(r'<h2 class="goal-owner">(.*?)</h2>', html, re.S)]
    assert owners == ["Empresa", "Edu Exemplo você", "Bia Exemplo desativado", "Dora Exemplo"]


def test_a_goal_says_how_it_goes(client_of_dora, dora, edu):
    make_leads(edu, 2)
    behind = make_goal(dora, target=20)  # 10 of 22 days: 10 expected
    on_pace = make_goal(dora, target=4, member=edu)
    reached = make_goal(dora, Indicator.NEW_LEADS, target=2, kind=PeriodKind.QUARTER, start=JANUARY)
    filtered = make_goal(dora, Indicator.SALES, sector=Sector.SOLAR, origin=Origin.EVENT,
                         kind=PeriodKind.YEAR, start=JANUARY)
    html = rows(client_of_dora)
    line = block(html, behind)
    for text in ["Novos leads", "Abaixo do ritmo", "10%", "2 de 20 · faltam 18 em 13 dias úteis",
                 "O que contou (2)"]:
        assert text in line, text
    assert "No ritmo" in block(html, on_pace) and "50%" in block(html, on_pace)
    line = block(html, reached)
    assert "Meta batida" in line and "trimestre" in line and "faltam" not in line
    line = block(html, filtered)
    for text in ["Energia Solar", "origem: Evento", " ano "]:
        assert text in line, text
    assert 'style="left:45.45%"' in html  # where it should be today
    # Ordered by group of the indicator, then month, quarter, year.
    assert html.index(f'data-goal="{behind.pk}"') < html.index(f'data-goal="{reached.pk}"') \
        < html.index(f'data-goal="{filtered.pk}"')


def test_periods_that_are_over_or_not_started(client_of_dora, dora):
    over = make_goal(dora, start=FEBRUARY)
    ahead = make_goal(dora, start=APRIL)
    line = block(rows(client_of_dora, mes="2026-02"), over)
    assert "Não batida" in line and "faltam" not in line
    html = rows(client_of_dora, mes="2026-04")
    assert "Ainda não começou" in block(html, ahead) and "<s " not in html


def test_money_goals_are_written_in_reais(client_of_dora, dora):
    make_won_quote(dora, value=123_456, sent_on=date(2026, 3, 5))
    goal = make_goal(dora, Indicator.VALUE_WON, target=10_000_000)
    line = block(rows(client_of_dora), goal)
    assert f"{money(123_456)} de {money(10_000_000)} · faltam {money(9_876_544)}" in line
    assert "O que contou (1)" in line


def test_the_last_six_months_of_monthly_goals(client_of_dora, dora, edu):
    make_leads(edu, 3, date(2026, 2, 10))
    make_leads(edu, 1)
    make_goal(dora, target=2, start=FEBRUARY, member=edu)
    make_goal(dora, target=4, member=edu)
    make_goal(dora, target=99, kind=PeriodKind.YEAR, start=JANUARY)  # not monthly
    html = rows(client_of_dora)
    table = html.split('class="metas-hist"')[1].split("</table>")[0]
    heads = re.findall(r"<th[^>]*>(.*?)</th>", table)
    assert heads == ["Meta", "out/25", "nov/25", "dez/25", "jan/26", "fev/26", "mar/26"]
    cells = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", cell)).strip()
             for cell in re.findall(r"<td[^>]*>(.*?)</td>", table, re.S)]
    assert cells[0] == "Edu Exemplo · Novos leads"
    assert cells[1:] == ["—", "—", "—", "—", "150% ✓", "25% em curso"]


def test_the_catalog_says_how_the_crm_counts(client_of_dora):
    html = body(client_of_dora.get(url("metas")))
    catalog = html.split('class="goal-catalog"')[1].split("</details>")[0]
    for indicator in Indicator:
        assert indicator.label in catalog, indicator
    assert "Arquivados não contam" in catalog and "Ligação, WhatsApp e e-mail não contam" in catalog


def test_receipts_are_hidden_from_who_does_not_collect(login_as, make_member, dora, edu):
    quote = make_won_quote(dora)
    parcela = Installment.objects.create(quote=quote, method=PaymentMethod.PIX, value=900, due_date=TODAY)
    Payment.objects.create(installment=parcela, value=777, paid_on=TODAY, method=PaymentMethod.PIX,
                           registered_by=dora)
    goal = make_goal(dora, Indicator.VALUE_RECEIVED, target=555_500)
    changed = make_goal(dora, Indicator.VALUE_RECEIVED, target=444_400, member=edu)
    services.update_goal(dora, changed, 1, indicator=Indicator.VALUE_WON, target=300_000)

    client = login_as(edu)
    for html in (body(client.get(url("metas"))), rows(client)):
        assert "Valor recebido" not in html and money(555_500) not in html and f'data-goal="{goal.pk}"' not in html
    for address in (url("goal_items", goal), url("goal_history", goal), url("goal_history", changed)):
        assert client.get(address).status_code == 403, address

    client = login_as(make_member("bia", "cobranca"))
    assert money(555_500) in rows(client) and "Valor recebido" in body(client.get(url("metas")))
    assert money(777) in body(client.get(url("goal_items", goal)))
    assert money(444_400) in body(client.get(url("goal_history", changed)))


def test_what_counted_is_listed_newest_first(client_of_dora, dora, edu):
    make_leads(edu, 1, date(2026, 3, 2))
    make_leads(edu, 1, date(2026, 3, 9))
    goal = make_goal(dora)
    html = body(client_of_dora.get(url("goal_items", goal)))
    assert "O que contou · Novos leads" in html
    assert html.index("09/03/2026") < html.index("LEAD-002") < html.index("02/03/2026") < html.index("LEAD-001")
    empty = body(client_of_dora.get(url("goal_items", make_goal(dora, Indicator.SALES))))
    assert "Nada ainda." in empty


def test_the_form_offers_indicators_people_and_periods(client_of_dora, make_member):
    make_member("leo", name="Leo Exemplo", active=False)
    html = body(client_of_dora.get(url("goal_new", mes="2026-09")))
    for group in ["Prospecção", "Funil", "Fechamento", "Financeiro", "Pós-venda"]:
        assert f'<optgroup label="{group}">' in html, group
    assert "Empresa (todos juntos)" in html and "Dora Exemplo" in html and "Leo Exemplo" not in html
    # Around today, and the month being looked at, which comes chosen.
    for value in ["month:2026-02-01", "month:2026-06-01", "quarter:2026-01-01", "quarter:2026-04-01",
                  "year:2026-01-01", "year:2027-01-01"]:
        assert f'value="{value}"' in html, value
    assert 'value="month:2026-09-01" selected' in html and "month:2026-07-01" not in html
    assert "Como conta" in html


@pytest.mark.parametrize("indicator, typed, stored", [
    (Indicator.VALUE_WON, "10.000,50", 1_000_050),
    (Indicator.VALUE_WON, "10000", 1_000_000),
    (Indicator.VALUE_WON, "1.500", 150_000),
    (Indicator.VALUE_WON, "0,05", 5),
    (Indicator.SALES, "12", 12),
    (Indicator.SALES, "1.500", 1_500),
])
def test_a_goal_is_created_with_its_target(client_of_dora, dora, indicator, typed, stored):
    message = saved(client_of_dora.post(url("goal_new"), data(indicator=indicator, target=typed)))
    assert message == "Meta criada."
    goal = Goal.objects.get()
    assert (goal.indicator, goal.target, goal.member, goal.period_kind, goal.period_start, goal.created_by) == (
        indicator, stored, None, PeriodKind.MONTH, MARCH, dora)


@pytest.mark.parametrize("indicator, typed", [
    (Indicator.VALUE_WON, "1500.50"), (Indicator.VALUE_WON, "1,500.00"), (Indicator.VALUE_WON, "10,5"),
    (Indicator.VALUE_WON, "-5"), (Indicator.VALUE_WON, "R$ 5"), (Indicator.SALES, "2,00"),
    (Indicator.SALES, "1.5"), (Indicator.SALES, "doze"), (Indicator.SALES, ""),
])
def test_a_target_typed_another_way_is_refused(client_of_dora, indicator, typed):
    html = refused(client_of_dora.post(url("goal_new"), data(indicator=indicator, target=typed)))
    assert 'class="field-error"' in html
    assert not Goal.all_objects.exists()


@pytest.mark.parametrize("fields, message", [
    ({"indicator": Indicator.NEW_LEADS, "sector": Sector.SOLAR}, "Este indicador não tem filtro de setor."),
    ({"indicator": Indicator.CONTACTS, "origin": Origin.EVENT}, "Este indicador não tem filtro de origem."),
    ({"target": "0"}, "Informe um alvo maior que zero."),
    ({"target": "9" * 19}, "Alvo"),
])
def test_the_service_refusals_are_shown(client_of_dora, fields, message):
    assert message in refused(client_of_dora.post(url("goal_new"), data(**fields)))
    assert not Goal.all_objects.exists()


def test_editing_keeps_who_left_and_guards_the_version(client_of_dora, dora, edu):
    goal = make_goal(dora, Indicator.VALUE_WON, target=1_000_050, member=edu, sector=Sector.POOL)
    edu.active = False
    edu.save()
    html = body(client_of_dora.get(url("goal_edit", goal)))
    assert 'value="10.000,50"' in html and "Edu Exemplo" in html and 'value="month:2026-03-01" selected' in html
    form = data(indicator=Indicator.VALUE_WON, member=edu.pk, target="20.000", sector=Sector.POOL, version=1)
    assert saved(client_of_dora.post(url("goal_edit", goal), form)) == "Meta atualizada."
    goal.refresh_from_db()
    assert (goal.target, goal.member, goal.version) == (2_000_000, edu, 2)

    html = refused(client_of_dora.post(url("goal_edit", goal), {**form, "target": "1"}))
    assert "Outra pessoa alterou este registro." in html
    assert 'value="20.000"' in html and 'name="version" value="2"' in html
    html = refused(client_of_dora.post(url("goal_edit", goal), {**form, "target": "x", "version": 2}))
    assert 'name="version" value="2"' in html

    services.archive_goal(dora, goal, 2, reason="Teste")
    assert "arquivada" in refused(client_of_dora.get(url("goal_edit", goal)))


def test_archiving_needs_a_reason_and_can_be_undone_by_diretoria(client_of_dora, login_as, dora, edu):
    goal = make_goal(dora)
    assert "Motivo" in body(client_of_dora.get(url("goal_archive", goal)))
    html = refused(client_of_dora.post(url("goal_archive", goal), {"version": 1, "reason": " "}))
    assert "Informe o motivo para arquivar." in html
    html = refused(client_of_dora.post(url("goal_archive", goal), {"version": 9, "reason": "Teste"}))
    assert "Outra pessoa alterou este registro." in html
    assert saved(client_of_dora.post(url("goal_archive", goal), {"version": 1, "reason": "Revista"})) \
        == "Meta arquivada."
    assert "já está arquivada" in refused(client_of_dora.get(url("goal_archive", goal)))

    html = rows(client_of_dora)
    assert "Ver arquivadas (1)" in html and f'data-goal="{goal.pk}"' not in html
    html = rows(client_of_dora, mes="2026-03", arquivadas="1")
    assert "Revista" in block(html, goal) and "Desarquivar" in block(html, goal)
    page = body(client_of_dora.get(url("metas", mes="2026-03", arquivadas="1")))
    assert "mes=2026-03&amp;arquivadas=1" in page  # the refresh keeps both

    assert "Outra pessoa" in refused(client_of_dora.post(url("goal_restore", goal), {"version": 1}))
    assert client_of_dora.get(url("goal_restore", goal)).status_code == 405
    assert saved(client_of_dora.post(url("goal_restore", goal), {"version": 2})) == "Meta desarquivada."
    assert not Goal.objects.get().is_archived

    services.archive_goal(dora, goal, 3, reason="Teste")
    html = rows(login_as(edu), arquivadas="1")
    assert "arquivadas" not in html.lower() and f'data-goal="{goal.pk}"' not in html


def test_copying_the_previous_month(client_of_dora, dora):
    message = saved(client_of_dora.post(url("goal_copy", mes="2026-03")))
    assert message == "Não há metas mensais em fevereiro de 2026 para copiar."
    make_goal(dora, start=FEBRUARY)
    message = saved(client_of_dora.post(url("goal_copy", mes="2026-03")))
    assert message == "1 meta(s) copiada(s) de fevereiro de 2026. Ajuste os alvos se precisar."
    assert Goal.objects.filter(period_start=MARCH).count() == 1
    message = saved(client_of_dora.post(url("goal_copy", mes="2026-03")))
    assert message == "Nada a copiar: as metas de fevereiro de 2026 já estão em março de 2026."
    assert client_of_dora.get(url("goal_copy", mes="2026-03")).status_code == 405


def test_history_shows_money_targets_as_money(client_of_dora, dora):
    goal = make_goal(dora, Indicator.VALUE_WON, target=1_000_000)
    goal = services.update_goal(dora, goal, 1, target=2_000_050)
    html = body(client_of_dora.get(url("goal_history", goal)))
    assert money(1_000_000) in html and money(2_000_050) in html and "1000000" not in html

    count = make_goal(dora, Indicator.SALES, target=31)
    count = services.update_goal(dora, count, 1, target=47)
    html = body(client_of_dora.get(url("goal_history", count)))
    assert ">31<" in html and ">47<" in html and "R$" not in html

    # Before and after follow the indicator each one had.
    count = services.update_goal(dora, count, 2, indicator=Indicator.VALUE_SENT, target=123_400)
    html = body(client_of_dora.get(url("goal_history", count)))
    assert ">47<" in html and money(123_400) in html


def test_the_live_list_keeps_the_month(client_of_dora, dora):
    make_goal(dora, start=FEBRUARY)
    page = body(client_of_dora.get(url("metas", mes="2026-02")))
    assert 'hx-get="/metas/linhas?mes=2026-02"' in page
    response = client_of_dora.get(url("metas_rows", mes="2026-02"))
    version = response["X-Live-Version"]
    assert client_of_dora.get(url("metas_rows", mes="2026-02", v=version)).status_code == 204


def test_a_month_that_closes_on_a_weekend_has_no_business_day_left(client_of_dora, dora, monkeypatch):
    real = timezone.localdate
    saturday = date(2026, 5, 30)  # May ends on a Sunday
    monkeypatch.setattr(timezone, "localdate",
                        lambda value=None, timezone=None: saturday if value is None else real(value, timezone))
    goal = make_goal(dora, start=date(2026, 5, 1))
    line = block(rows(client_of_dora), goal)
    assert "0 de 10 · faltam 10 e não há mais dias úteis" in line
    assert "0 dias úteis" not in line


def test_history_calls_the_company_by_name(client_of_dora, dora, edu):
    goal = make_goal(dora)
    goal = services.update_goal(dora, goal, 1, member=edu)
    services.update_goal(dora, goal, 2, member=None)
    html = body(client_of_dora.get(url("goal_history", goal)))
    cells = re.findall(r'<td data-l="(De|Para)"[^>]*>(.*?)</td>', html)
    assert cells[:4] == [("De", "Edu Exemplo"), ("Para", "Empresa"), ("De", "Empresa"), ("Para", "Edu Exemplo")]


@pytest.mark.parametrize("route", ["metas", "metas_rows"])
def test_each_goal_costs_the_board_one_query(client_of_dora, dora, edu, route):
    def queries():
        with CaptureQueriesContext(connection) as captured:
            body(client_of_dora.get(url(route)))
        return len(captured)

    make_goal(dora)
    make_goal(dora, Indicator.VALUE_WON, start=FEBRUARY)
    client_of_dora.get(url(route))  # the first request of a session also writes it
    before = queries()
    # A card, a money card (number and sum), two cells of the six months, one in both and a year.
    make_goal(dora, member=edu)
    make_goal(dora, Indicator.VALUE_SENT)
    make_goal(dora, start=FEBRUARY)
    make_goal(dora, start=JANUARY)
    make_goal(dora, Indicator.SALES, kind=PeriodKind.YEAR, start=JANUARY)
    assert queries() == before + 5


def test_the_start_page_shows_my_goals_of_the_month(login_as, dora, edu):
    mine = [make_goal(dora, member=edu),
            make_goal(dora, Indicator.CONTACTS, member=edu, start=JANUARY, kind=PeriodKind.QUARTER)]
    others = [make_goal(dora), make_goal(dora, member=edu, start=FEBRUARY),
              make_goal(dora, Indicator.COMPLETED_PROJECTS, member=edu)]  # a Pós-venda goal
    client = login_as(edu)
    html = body(client.get(url("metas_minhas")))
    assert [goal.pk for goal in mine + others if f'data-goal="{goal.pk}"' in html] == [goal.pk for goal in mine]
    assert "Ver todas" in html and "Editar metas" not in html
    html = body(login_as(dora).get(url("metas_minhas")))
    assert "Editar metas" in html and "Você não tem meta para este mês" in html
