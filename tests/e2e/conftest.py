"""Browser journeys: the real server, a real database and Chromium. Run with `python -m pytest tests/e2e`."""
import os

# Playwright's sync API keeps an event loop running in the test thread, and Django refuses ORM calls
# there without this. Set here only, so the unit run keeps the protection.
os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")

import pytest
from django.conf import settings
from django.test import Client
from playwright.sync_api import Page

PHONE = {"viewport": {"width": 375, "height": 800}, "has_touch": True, "is_mobile": True}


@pytest.fixture(scope="session")
def base_url():
    """Stands in for pytest-playwright's own, whose definition pytest 9.2 warns about.

    Each context gets the live server's address in `new_page`.
    """
    return None


@pytest.fixture
def new_page(live_server, new_context):
    """A page in its own browser context: cookies are never shared between people.

    `new_context` is pytest-playwright's: it closes the context and takes the failure screenshot.
    """
    def make(**options) -> Page:
        return new_context(base_url=live_server.url, locale="pt-BR", **options).new_page()
    return make


@pytest.fixture
def as_member(new_page, live_server):
    """`as_member(member)` is a page already signed in as that member; `**PHONE` for a phone."""
    def make(member, **options) -> Page:
        client = Client()
        client.force_login(member.user)
        page = new_page(**options)
        page.context.add_cookies([{
            "name": settings.SESSION_COOKIE_NAME,
            "value": client.cookies[settings.SESSION_COOKIE_NAME].value,
            "url": live_server.url,
        }])
        return page
    return make


@pytest.fixture
def phone(new_page) -> Page:
    """A signed-out phone: 375 px wide, touch."""
    return new_page(**PHONE)
