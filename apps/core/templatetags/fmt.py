"""{% load fmt %}: how every screen writes money and dates. An empty value is "—"."""
from datetime import datetime

from django import template
from django.utils import timezone

from apps.core.richtext import plain_text, rich_html

register = template.Library()
register.filter("rich", rich_html)
register.filter("plain", plain_text)


@register.filter
def money(cents):
    """Integer centavos to "R$ 1.234,56", with a no-break space after R$."""
    if cents is None or cents == "":
        return "—"
    reais, rest = divmod(abs(cents), 100)
    thousands = f"{reais:,}".replace(",", ".")
    return f"{'-' if cents < 0 else ''}R$\xa0{thousands},{rest:02d}"


def _day(value):
    """The date in the office clock."""
    return timezone.localtime(value).date() if isinstance(value, datetime) else value


@register.filter
def date_br(value):
    return f"{_day(value):%d/%m/%Y}" if value else "—"


@register.filter
def relative_day(value):
    """"hoje", "ontem", "amanhã", "há 3 dias", "em 2 dias"."""
    if not value:
        return "—"
    days = (_day(value) - timezone.localdate()).days
    words = {0: "hoje", -1: "ontem", 1: "amanhã"}
    return words.get(days) or (f"há {-days} dias" if days < 0 else f"em {days} dias")
