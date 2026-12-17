from datetime import date, datetime, timezone as dt_timezone

import pytest
from django.db import connection
from django.utils import timezone
from django.utils.formats import date_format

from tests.core.settings_probe import read_setting, run


@pytest.mark.django_db
def test_postgres_engine():
    assert connection.vendor == "postgresql"
    assert connection.pg_version // 10000 == 17


def test_locale(settings):
    assert settings.TIME_ZONE == "America/Sao_Paulo"
    assert date_format(date(2026, 3, 5), "SHORT_DATE_FORMAT") == "05/03/2026"
    assert date_format(date(2026, 12, 17), "l") == "Quinta-feira"


def test_local_date_after_21h(monkeypatch):
    # 2026-12-31 23:30 in São Paulo is already 2027 in UTC.
    moment = datetime(2027, 1, 1, 2, 30, tzinfo=dt_timezone.utc)
    monkeypatch.setattr(timezone, "now", lambda: moment)
    assert timezone.localdate() == date(2026, 12, 31)


def test_no_secret_key_fallback_outside_debug():
    result = run(["-c", "import config.settings"], CRM_SECRET_KEY="")
    assert result.returncode != 0
    assert "CRM_SECRET_KEY" in result.stderr


def test_database_url_is_required():
    result = run(["-c", "import config.settings"], DATABASE_URL="")
    assert result.returncode != 0
    assert "DATABASE_URL" in result.stderr


def test_debug_is_off_unless_asked():
    assert read_setting("s.DEBUG") is False
    assert read_setting("s.DEBUG", CRM_DEBUG="1") is True


def test_guard_refuses_remote_database_host():
    result = run(["-c", "import config.settings_test"],
                 DATABASE_URL="postgres://user@db.example.com:5432/postgres")
    assert result.returncode != 0
    assert "db.example.com" in result.stderr


def test_remote_database_requires_ssl():
    options = "s.DATABASES['default'].get('OPTIONS', {}).get('sslmode')"
    assert read_setting(options, DATABASE_URL="postgres://u@db.example.com/x") == "require"
    assert read_setting(options) is None
