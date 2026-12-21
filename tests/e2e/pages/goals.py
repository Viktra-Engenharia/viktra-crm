from playwright.sync_api import Page


class GoalsPage:
    """Metas: the month, one card per owner and the dialog every action opens."""

    def __init__(self, page: Page):
        self.page = page
        self.heading = page.get_by_role("heading", name="Metas", level=1)
        self.dialog = page.get_by_role("dialog")
        self.new_button = page.get_by_role("button", name="+ Nova meta")
        self.copy_button = page.get_by_role("button", name="Copiar de")
        self.about = page.locator("summary", has_text="Como o CRM conta")

    def open(self, query=""):
        self.page.goto(f"/metas{query}")

    def goal(self, indicator):
        return self.page.get_by_role("article").filter(has_text=indicator)

    def notice(self, text):
        return self.page.get_by_role("status").filter(has_text=text)

    def field(self, label):
        return self.dialog.get_by_label(label, exact=True)

    def button(self, name):
        return self.dialog.get_by_role("button", name=name, exact=True)

    def action(self, indicator, name):
        return self.goal(indicator).get_by_role("button", name=name)
