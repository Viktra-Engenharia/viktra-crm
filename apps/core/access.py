"""Who may open each route. Every app declares {url name: level} in its access.py; anything else is denied."""
from functools import cache
from importlib import import_module

from django.apps import apps
from django.core.exceptions import ImproperlyConfigured
from django.utils.module_loading import module_has_submodule

from apps.core.permissions import can_collect, can_delete, can_manage_team, can_see_costs

# Level: may this member (None when not signed in) open it?
RULES = {
    "public": lambda member: True,
    "member": lambda member: member is not None and member.active,
    "team": can_manage_team,
    "collect": can_collect,
    "director": can_see_costs,
    "delete": can_delete,
}

# The core's own routes.
ROUTES = {
    "home": "member",
    "health": "public",
    "login": "public",
    "logout": "member",
    "password": "member",
    "task_alerts": "member",
    "team": "team",
    "team_rows": "team",
    "team_new": "team",
    "team_edit": "team",
    "team_reset": "team",
    "team_access": "team",
    "delete_record": "delete",
}


@cache
def routes():
    """The core's routes and those of every app, by URL name."""
    merged = dict(ROUTES)
    for config in apps.get_app_configs():
        if config.name.startswith("apps.") and config.name != "apps.core" \
                and module_has_submodule(config.module, "access"):
            declared = import_module(f"{config.name}.access").ROUTES
            repeated = merged.keys() & declared.keys()
            if repeated:
                raise ImproperlyConfigured(f"Route declared twice: {', '.join(sorted(repeated))}")
            merged.update(declared)
    return merged


def level_of(match):
    """The declared level of a resolved route; None when it has no name or was not declared."""
    if match is None or not match.url_name:
        return None
    # view_name carries the namespace, so "other:home" is not taken for "home".
    return routes().get(match.view_name)


def allows(member, level):
    rule = RULES.get(level)
    return rule is not None and bool(rule(member))
