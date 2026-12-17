"""Goals: the rules the database enforces (system design §4.9)."""
from datetime import date

import pytest

from apps.goals.models import Goal, Indicator, PeriodKind
from apps.sales.catalogs import Origin, Sector
from tests.projects.factories import assert_refused

pytestmark = pytest.mark.django_db


def make_goal(**fields):
    return Goal.objects.create(**{"indicator": Indicator.SALES, "period_kind": PeriodKind.MONTH,
                                  "period_start": date(2026, 3, 1), "target": 5, **fields})


@pytest.mark.parametrize("changes, constraint", [
    ({"indicator": "other"}, "goals_goal_indicator_valid"),
    ({"period_kind": "week"}, "goals_goal_period_starts_right"),
    ({"period_start": date(2026, 3, 2)}, "goals_goal_period_starts_right"),
    ({"period_kind": PeriodKind.QUARTER}, "goals_goal_period_starts_right"),
    ({"period_kind": PeriodKind.YEAR}, "goals_goal_period_starts_right"),
    ({"target": 0}, "goals_goal_target_positive"),
    ({"sector": "other"}, "goals_goal_sector_allowed"),
    ({"indicator": Indicator.CONTACTS, "sector": Sector.SOLAR}, "goals_goal_sector_allowed"),
    ({"origin": "radio"}, "goals_goal_origin_allowed"),
    ({"indicator": Indicator.CONTACTS, "origin": Origin.EVENT}, "goals_goal_origin_allowed"),
])
def test_goal_rules(changes, constraint):
    assert_refused(constraint, make_goal(), **changes)


def test_one_live_company_goal_per_key(make_member):
    make_goal()
    make_goal(member=make_member("ana"))
    make_goal(sector=Sector.SOLAR)
    assert_refused("goals_goal_once", make_goal(target=9, origin=Origin.EVENT), origin="")
