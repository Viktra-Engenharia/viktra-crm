"""Who is acting, and the guard against two people overwriting each other."""
from contextlib import contextmanager
from contextvars import ContextVar

from django.db import transaction

_actor = ContextVar("actor", default=None)


@contextmanager
def use_actor(member):
    """Every save inside the block is stamped with this TeamMember (the request middleware uses it)."""
    token = _actor.set(member)
    try:
        yield member
    finally:
        _actor.reset(token)


def get_actor():
    return _actor.get()


def history_user(instance=None, request=None, **kwargs):
    """django-simple-history asks here who made the change."""
    return get_actor()


class StaleObject(Exception):
    """Someone else saved the record after this person opened it."""

    message = "Outra pessoa alterou este registro enquanto você editava. Recarregue a página e confira."

    def __str__(self):
        return self.message


def save_checked(obj, expected_version: int):
    """Save obj only if nobody changed it since it was read at expected_version."""
    with transaction.atomic():
        current = type(obj).all_objects if hasattr(type(obj), "all_objects") else type(obj)._base_manager
        locked = current.select_for_update().only("version").get(pk=obj.pk)
        if locked.version != expected_version:
            raise StaleObject()
        obj.version = expected_version
        obj.save()
    return obj
