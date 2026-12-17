"""Rules of empreendimentos and obras (system design §4.1 and §4.3). The views only call these."""
from django.db import transaction

from apps.core.audit import use_actor
from apps.core.codes import next_code
from apps.core.models import TeamMember
from apps.people.models import Client
from apps.people.services import acting_member, check_fields
from apps.sites.models import Site


class SiteError(Exception):
    """A rule refused the change; the message is shown to the person."""


def create_site(actor: TeamMember, *, client: Client, site_type: str, address: str, city: str) -> Site:
    """§4.1: register an empreendimento of a prospect or client."""
    address, city = address.strip(), city.strip()
    if not address:
        raise SiteError("Informe o endereço do novo local.")
    if not city:
        raise SiteError("Informe a cidade.")
    with transaction.atomic():
        me = acting_member(actor)
        owner = Client.all_objects.select_for_update().get(pk=client.pk)
        if owner.is_archived:
            raise SiteError("Este cadastro está arquivado. Desarquive antes de criar um empreendimento.")
        site = Site(client=owner, site_type=site_type, address=address, city=city)
        check_fields(site, SiteError)
        with use_actor(me):
            site.save()
    return site


def ensure_work_code(actor: TeamMember, site: Site) -> str:
    """§4.1 and §4.3: give the OBR code at the first win; returns the existing one afterwards."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = Site.all_objects.select_for_update().get(pk=site.pk)
        if not stored.obr_code:
            stored.obr_code = next_code("OBR")
            with use_actor(me):
                stored.save()
    # The caller's object must not write the old empty code back.
    site.refresh_from_db(fields=["obr_code", "version", "updated_by", "updated_at"])
    return site.obr_code
