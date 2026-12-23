"""One object per screen. Elements are found by role and label, as a person finds them."""
from tests.e2e.pages.leads import LeadsPage
from tests.e2e.pages.login import LoginPage
from tests.e2e.pages.password import FirstPasswordPage
from tests.e2e.pages.prospect import ProspectPage
from tests.e2e.pages.prospects import ProspectsPage
from tests.e2e.pages.shell import Shell
from tests.e2e.pages.team import TeamPage

__all__ = ["FirstPasswordPage", "LeadsPage", "LoginPage", "ProspectPage", "ProspectsPage", "Shell", "TeamPage"]
