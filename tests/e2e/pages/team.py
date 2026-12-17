from playwright.sync_api import Page


class TeamPage:
    """Equipe e acessos: the list, the new-person form and the actions of each row."""

    def __init__(self, page: Page):
        self.page = page
        self.heading = page.get_by_role("heading", name="Equipe e acessos", level=1)

    def open(self):
        self.page.goto("/equipe")

    def create(self, name, username):
        """Returns the temporary password, which the screen shows only this once."""
        self.page.get_by_role("link", name="+ Nova pessoa").click()
        self.page.get_by_label("Nome").fill(name)
        self.page.get_by_label("Usuário (para entrar)").fill(username)
        self.page.get_by_role("button", name="Salvar").click()
        # The password has no role or label of its own inside the "Conta criada" box.
        return self.page.get_by_role("status").locator(".pw-once").inner_text()

    def row(self, name):
        return self.page.get_by_role("row").filter(has_text=name)

    def deactivate(self, name):
        row = self.row(name)
        row.get_by_text("Ações").click()
        self.page.once("dialog", lambda dialog: dialog.accept())
        row.get_by_role("button", name="Desativar").click()

    def notice(self, text):
        return self.page.get_by_role("status").filter(has_text=text)
