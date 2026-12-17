"""Rules of empreendimentos and obras (system design §4.1 and §4.3). The views only call these."""
from apps.core.models import TeamMember
from apps.people.models import Client
from apps.sites.models import Site


class SiteError(Exception):
    """A rule refused the change; the message is shown to the person."""


def create_site(actor: TeamMember, *, client: Client, site_type: str, address: str, city: str) -> Site:
    """§4.1: register an empreendimento of a prospect or client."""
    raise NotImplementedError


def ensure_work_code(actor: TeamMember, site: Site) -> str:
    """§4.1 and §4.3: give the OBR code at the first win; returns the existing one afterwards."""
    raise NotImplementedError
