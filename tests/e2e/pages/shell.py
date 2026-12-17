import re

from playwright.sync_api import Page


class Shell:
    """The frame of every signed-in screen: the page title and the menu."""

    def __init__(self, page: Page):
        self.page = page
        self.title = page.get_by_role("heading", level=1)
        # The same button reads "Menu" when closed and "Fechar" when open.
        self.menu_button = page.get_by_role("button", name=re.compile("^(Menu|Fechar)$"))
        self.menu = page.get_by_role("complementary")

    def open_menu(self):
        """Phone only: the button does not exist on a computer."""
        self.menu_button.tap()

    def link(self, name):
        return self.menu.get_by_role("link", name=name)
