"""{% live_region url interval=20 include="#filtros" %}: see apps/core/live.py."""
from django import template
from django.utils.html import format_html

from apps.core.live import current_version

register = template.Library()


@register.simple_tag(takes_context=True)
def live_region(context, url, interval=20, include=""):
    """The attributes that make an element refresh its content from url."""
    version = context.get("live_version")
    if version is None:
        version = current_version()
    attributes = format_html(
        'hx-get="{}" hx-target="this" hx-swap="innerHTML" hx-sync="queue last" data-live="{}"'
        ' hx-trigger="every {}s, live:refresh"', url, version, int(interval))
    if include:
        attributes += format_html(' hx-include="{}"', include)
    return attributes
