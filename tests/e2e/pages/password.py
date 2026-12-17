import re

from playwright.sync_api import Page


class FirstPasswordPage:
    """Where whoever signed in with a temporary password is held until choosing their own."""

    def __init__(self, page: Page):
        self.page = page
        self.heading = page.get_by_role("heading", name="Crie sua senha")
        self.new_password = page.get_by_label(re.compile("^Nova senha"))
        self.repeat = page.get_by_label("Repita a nova senha")
        self.submit = page.get_by_role("button", name="Salvar e entrar")

    def choose(self, password):
        self.new_password.fill(password)
        self.repeat.fill(password)
        self.submit.click()
