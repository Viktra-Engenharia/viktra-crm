"""How the screens write money and dates."""
from datetime import date, datetime, timedelta, timezone as tz

from apps.core.templatetags.fmt import date_br, money, relative_day


def test_money_from_integer_centavos():
    assert money(123456) == "R$\xa01.234,56"
    assert money(5) == "R$\xa00,05"
    assert money(-123456789) == "-R$\xa01.234.567,89"
    assert money(0) == "R$\xa00,00"
    assert money(None) == "—"


def test_dates_in_the_office_clock():
    today = date(2026, 12, 17)
    assert date_br(today) == "17/12/2026"
    # 01:00 UTC is still the evening before in São Paulo.
    assert date_br(datetime(2026, 12, 18, 1, 0, tzinfo=tz.utc)) == "17/12/2026"
    assert date_br(None) == "—"
    assert relative_day(None) == "—"


def test_relative_day(settings):
    from django.utils import timezone

    today = timezone.localdate()
    words = {0: "hoje", -1: "ontem", 1: "amanhã", -3: "há 3 dias", 2: "em 2 dias"}
    assert {n: relative_day(today + timedelta(days=n)) for n in words} == words
