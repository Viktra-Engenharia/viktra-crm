from playwright.sync_api import Page


class LoginPage:
    def __init__(self, page: Page):
        self.page = page
        self.heading = page.get_by_role("heading", name="Entrar")
        self.username = page.get_by_label("Usuário", exact=True)
        self.password = page.get_by_label("Senha", exact=True)
        self.submit = page.get_by_role("button", name="Entrar")

    def open(self):
        self.page.goto("/entrar")

    def sign_in(self, username, password):
        self.username.fill(username)
        self.password.fill(password)
        self.submit.click()
