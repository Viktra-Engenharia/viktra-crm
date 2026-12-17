"""Codes allocated by the system and never reused (system design §3.1).

One CodeCounter row per sequence. The row is locked while the next number is taken,
so two people saving at the same moment never get the same code.
"""
from django.db import transaction

from apps.core.models import CodeCounter


def _next(key: str) -> int:
    with transaction.atomic():
        CodeCounter.objects.bulk_create([CodeCounter(prefix=key, last=0)], ignore_conflicts=True)
        counter = CodeCounter.objects.select_for_update().get(prefix=key)
        counter.last += 1
        counter.save(update_fields=["last"])
        return counter.last


def next_code(prefix: str) -> str:
    """"PSP" -> "PSP-001"; past 999 the number simply grows ("PSP-1000")."""
    return f"{prefix}-{_next(prefix):03d}"


def next_child_code(parent: str, letter: str) -> str:
    """Numbered inside its parent: contact "CLI-058/C3", parcela "ORC-203/P3"."""
    return f"{parent}/{letter}{_next(f'{parent}/{letter}')}"


def next_project_code(obra: str) -> str:
    """"OBR-103" -> "OBR-103-PRO-01"."""
    return f"{obra}-PRO-{_next(f'{obra}-PRO'):02d}"
