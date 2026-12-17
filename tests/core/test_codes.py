"""Codes are allocated by the system and never reused (system design §3.1)."""
import threading

import pytest
from django.db import connection

from apps.core.codes import next_child_code, next_code, next_project_code
from apps.core.models import CodeCounter


@pytest.mark.django_db
def test_sequence_and_padding():
    assert [next_code("PSP") for _ in range(3)] == ["PSP-001", "PSP-002", "PSP-003"]
    assert next_code("LEAD") == "LEAD-001"


@pytest.mark.django_db
def test_grows_past_999():
    CodeCounter.objects.create(prefix="ORC", last=998)
    assert [next_code("ORC") for _ in range(2)] == ["ORC-999", "ORC-1000"]


@pytest.mark.django_db
def test_child_codes_per_parent():
    assert next_child_code("CLI-058", "C") == "CLI-058/C1"
    assert next_child_code("CLI-058", "C") == "CLI-058/C2"
    assert next_child_code("CLI-059", "C") == "CLI-059/C1"
    assert next_child_code("ORC-203", "P") == "ORC-203/P1"


@pytest.mark.django_db
def test_project_code():
    assert next_project_code("OBR-103") == "OBR-103-PRO-01"
    assert next_project_code("OBR-103") == "OBR-103-PRO-02"
    assert next_project_code("OBR-104") == "OBR-104-PRO-01"


@pytest.mark.django_db(transaction=True)
def test_8_threads_80_distinct_codes():
    codes, errors = [], []

    def work():
        try:
            for _ in range(10):
                codes.append(next_code("PSP"))
        except Exception as error:  # pragma: no cover - reported below
            errors.append(error)
        finally:
            connection.close()

    threads = [threading.Thread(target=work) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    assert sorted(codes) == [f"PSP-{n:03d}" for n in range(1, 81)]
