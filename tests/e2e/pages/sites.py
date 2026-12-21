import re

from playwright.sync_api import Page


class SitesPage:
    """Empreendimentos: the list with its filters, and the dialog every action opens."""

    def __init__(self, page: Page):
        self.page = page
        self.heading = page.get_by_role("heading", name="Empreendimentos", level=1)
        self.dialog = page.get_by_role("dialog")
        self.search = page.get_by_label("Buscar")
        self.filters_button = page.get_by_role("button", name=re.compile("Filtros|Fechar filtros"))
        self.new_button = page.get_by_role("button", name="+ Novo empreendimento")

    def open(self, query=""):
        self.page.goto(f"/empreendimentos{query}")

    def row(self, text):
        return self.page.get_by_role("row").filter(has_text=text)

    def notice(self, text):
        return self.page.get_by_role("status").filter(has_text=text)

    def field(self, label):
        """A field of the open dialog: the filters behind it have some of the same names."""
        return self.dialog.get_by_label(label, exact=True)

    def button(self, name):
        return self.dialog.get_by_role("button", name=name, exact=True)

    def edit(self, text):
        self.row(text).get_by_role("button", name="Editar").click()

    def more(self, text, action):
        row = self.row(text)
        row.get_by_text("Mais").click()
        row.get_by_role("button", name=action).click()
