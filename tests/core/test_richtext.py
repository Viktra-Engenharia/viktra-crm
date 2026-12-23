"""Formatted free text: only a few tags survive, and nothing from the input is copied into the HTML."""
import pytest

from apps.core.richtext import MARK, RichTextField, clean_rich, plain_text, rich_html
from apps.core.screens import history_rows
from tests.people.factories import make_lead


def test_plain_text_stays_plain_and_is_escaped_on_screen():
    assert clean_rich("  a < b\r\nsegunda  ") == "a < b\nsegunda"
    assert rich_html("a < b\nsegunda") == "a &lt; b<br>segunda"


def test_formatting_is_kept_without_attributes():
    stored = clean_rich(MARK + '<div style="x" onclick="y()"><strong>Forte</strong> e <em>itálico</em></div>')
    assert stored == MARK + "<div><b>Forte</b> e <i>itálico</i></div>"
    assert rich_html(stored) == "<div><b>Forte</b> e <i>itálico</i></div>"


@pytest.mark.parametrize("attack", [
    '<b>ok</b><img src=x onerror=alert(1)>',
    '<b>ok</b><script>alert(1)</script>',
    '<b>ok</b><a href="javascript:alert(1)"></a>',
    '<b>ok</b><svg><style>p{}</style></svg><iframe src=//x></iframe>',
])
def test_anything_else_is_dropped(attack):
    assert clean_rich(MARK + attack) == MARK + "<b>ok</b>"


def test_text_that_looks_like_a_tag_is_escaped():
    assert clean_rich(MARK + "<b>&lt;img&gt;</b>") == MARK + "<b>&lt;img&gt;</b>"


def test_without_formatting_the_value_is_stored_as_plain_text():
    assert clean_rich(MARK + "linha um<div>linha&nbsp;dois</div>") == "linha um\nlinha dois"
    assert clean_rich(MARK + "<div><br></div>") == ""


def test_lists_and_unclosed_tags():
    stored = clean_rich(MARK + "<ul><li>um</li><li><b>dois")
    assert stored == MARK + "<ul><li>um</li><li><b>dois</b></li></ul>"
    assert plain_text(stored) == "- um\n- dois"


def test_a_stored_value_is_cleaned_again_before_reaching_the_screen_or_the_editor():
    dirty = MARK + '<b onmouseover="x">a</b><img src=x onerror=y>'
    assert rich_html(dirty) == "<b>a</b>"
    assert "onerror" not in RichTextField().widget.format_value(dirty)


def test_a_typed_mark_never_turns_into_markup_when_cleaned_again():
    typed = MARK + "&lt;!--rich--&gt;&lt;img src=x onerror=alert(1)&gt;"
    once = clean_rich(typed)
    assert clean_rich(once) == once
    assert "<img" not in once and "<img" not in RichTextField().widget.format_value(once)


def test_the_history_says_when_only_the_formatting_changed(make_member):
    lead = make_lead(make_member("ana"), note="igual")
    lead.note = MARK + "<b>igual</b>"
    lead.save()
    change = history_rows(lead, ["note"])[0]
    assert (change["before"], change["after"]) == ("igual", "formatação alterada")
