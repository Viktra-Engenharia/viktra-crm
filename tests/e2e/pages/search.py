"""The searchable lists (static/js/search-select.js): typed into and tapped, as a person does."""
from playwright.sync_api import expect


def listed(field, name):
    """Waits for the list that has it: htmx may still be bringing it."""
    expect(field.locator("xpath=preceding-sibling::select").locator("option", has_text=name)).to_have_count(1)


def pick(field, name):
    listed(field, name)
    field.fill(name)
    field.page.get_by_role("option", name=name, exact=True).click()
