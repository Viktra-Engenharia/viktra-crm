"""The backup age: the banner on every page when the last good backup is late, and /health."""
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.backup_status import last_backup_info
from apps.core.models import BackupRun


def backup(hours_ago, ok=True):
    return BackupRun.objects.create(finished_at=timezone.now() - timedelta(hours=hours_ago), ok=ok)


@pytest.fixture
def signed_in(login_as, make_member):
    return login_as(make_member("maria"))


ALERT = 'role="alert"'
NONE_TEXT = "Nenhum backup registrado ainda."
LATE_TEXT = "Backup atrasado: avise a Diretoria."


@pytest.mark.django_db
def test_no_backup_shows_banner(signed_in):
    response = signed_in.get("/")
    html = response.content.decode()
    assert response.status_code == 200
    assert ALERT in html
    assert NONE_TEXT in html


@pytest.mark.django_db
def test_25h_no_banner_27h_banner(signed_in):
    backup(25)
    assert ALERT not in signed_in.get("/").content.decode()

    BackupRun.objects.all().delete()
    backup(27)
    html = signed_in.get("/").content.decode()
    assert ALERT in html
    assert LATE_TEXT in html


@pytest.mark.django_db
def test_failed_run_does_not_count(signed_in):
    backup(30)
    backup(1, ok=False)
    assert last_backup_info()["age_hours"] == pytest.approx(30.0, abs=0.1)
    html = signed_in.get("/").content.decode()
    assert LATE_TEXT in html


@pytest.mark.django_db
def test_health_reports_age(client):
    backup(3)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["last_backup_age_hours"] == pytest.approx(3.0, abs=0.1)


@pytest.mark.django_db
def test_health_age_is_null_without_backup(client):
    assert client.get("/health").json()["last_backup_age_hours"] is None
