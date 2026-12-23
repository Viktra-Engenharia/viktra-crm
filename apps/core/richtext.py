"""Formatted free text (observações, estratégia, conversa): bold, italic, underline and lists.

A value is plain text, or MARK followed by HTML. Nothing from the input is copied into that HTML: only the
tags named here are written again, without attributes, and every piece of text is escaped. That happens when
a value is saved and again before it reaches a screen or the editor (static/js/rich.js).
"""
from html.parser import HTMLParser

from django import forms
from django.utils.html import escape
from django.utils.safestring import mark_safe

MARK = "<!--rich-->"
FORMAT = {"b": "b", "strong": "b", "i": "i", "em": "i", "u": "u", "ul": "ul", "ol": "ol", "li": "li"}
BLOCKS = {"div": "div", "p": "div", "ul": "ul", "ol": "ol", "li": "li"}
HIDDEN = {"script", "style", "template", "title"}  # what is inside them is not text


class _Rebuild(HTMLParser):
    """Writes the input again, keeping only what is allowed, as HTML and as plain text."""

    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.out, self.text, self.open = [], [], []
        self.formatted, self.hidden = False, 0
        self.feed(source)
        self.close()
        while self.open:
            self.out.append(f"</{self.open.pop()}>")

    def _break(self):
        if self.text and not self.text[-1].endswith("\n"):
            self.text.append("\n")

    def handle_starttag(self, tag, attrs):
        if tag in HIDDEN:
            self.hidden += 1
        elif tag == "br":
            self.out.append("<br>")
            self.text.append("\n")
        elif name := FORMAT.get(tag) or BLOCKS.get(tag):
            if tag in BLOCKS:
                self._break()
            if tag == "li":
                self.text.append("- ")
            self.formatted = self.formatted or tag in FORMAT
            self.out.append(f"<{name}>")
            self.open.append(name)

    def handle_endtag(self, tag):
        if tag in HIDDEN:
            self.hidden = max(0, self.hidden - 1)
            return
        name = FORMAT.get(tag) or BLOCKS.get(tag)
        if name not in self.open:
            return
        while True:
            closed = self.open.pop()
            self.out.append(f"</{closed}>")
            if closed == name:
                break
        if tag in BLOCKS:
            self._break()

    def handle_data(self, data):
        if not self.hidden:
            self.out.append(escape(data))
            self.text.append(data.replace("\xa0", " "))

    @property
    def html(self):
        return "".join(self.out)

    @property
    def plain(self):
        return "".join(self.text).strip()


def _rebuilt(value):
    """None for plain text."""
    return _Rebuild(value.removeprefix(MARK)) if value.startswith(MARK) else None


def clean_rich(value):
    """What is stored: safe HTML after MARK, or plain text when there is no formatting at all."""
    value = (value or "").replace("\r\n", "\n").strip()
    rebuilt = _rebuilt(value)
    if rebuilt is None:
        return value
    if not rebuilt.plain:
        return ""
    # Text that begins with the mark stays HTML: as plain text the next reading would take it for markup.
    keeps_html = rebuilt.formatted or rebuilt.plain.startswith(MARK)
    return MARK + rebuilt.html if keeps_html else rebuilt.plain


def rich_html(value):
    """For a screen."""
    value = value or ""
    rebuilt = _rebuilt(value)
    return mark_safe(rebuilt.html if rebuilt else str(escape(value)).replace("\n", "<br>"))


def plain_text(value):
    """For lists, searches and the history."""
    value = value or ""
    rebuilt = _rebuilt(value)
    return rebuilt.plain if rebuilt else value


class RichTextArea(forms.Textarea):
    """A textarea that static/js/rich.js turns into an editor."""

    def __init__(self, attrs=None):
        super().__init__({"data-rich": True, **(attrs or {})})

    def format_value(self, value):
        return clean_rich(value) if value else ""


class RichTextField(forms.CharField):
    def __init__(self, *, rows=3, **kwargs):
        kwargs.setdefault("widget", RichTextArea(attrs={"rows": rows}))
        super().__init__(**kwargs)

    def clean(self, value):
        return clean_rich(super().clean(value))
