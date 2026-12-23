from playwright.sync_api import Page


class ProspectPage:
    """The page of one prospect: its data, tasks and tabs, and the dialog every action opens."""

    def __init__(self, page: Page):
        self.page = page
        self.main = page.locator("main")
        self.dialog = page.get_by_role("dialog")
        self.tabs = page.get_by_role("navigation", name="Abas do prospect")
        self.search = page.get_by_label("Buscar nos contatos")

    def button(self, name, scope=None):
        return (scope or self.main).get_by_role("button", name=name, exact=True)

    def tab(self, name):
        return self.tabs.get_by_role("link", name=name)
