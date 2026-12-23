"""Rules of empreendimentos and obras (system design §4.1 and §4.3). The views only call these."""
from django.core.exceptions import PermissionDenied
from django.db import transaction

from apps.core.audit import StaleObject, save_checked, use_actor
from apps.core.codes import next_code
from apps.core.models import TeamMember
from apps.core.permissions import can_cancel_sale
from apps.people.models import Client
from apps.people.services import acting_member, check_fields
from apps.sites.models import Site


class SiteError(Exception):
    """A rule refused the change; the message is shown to the person."""


def _place(address, city):
    address, city = address.strip(), city.strip()
    if not address:
        raise SiteError("Informe o endereço do novo local.")
    if not city:
        raise SiteError("Informe a cidade.")
    return address, city


def create_site(actor: TeamMember, *, client: Client, site_type: str, address: str, city: str) -> Site:
    """§4.1: register an empreendimento of a prospect or client."""
    address, city = _place(address, city)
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


def release_work_code(actor: TeamMember, site: Site) -> None:
    """§4.3: remove the OBR code when the site's only sale is deleted for good; the caller has checked that
    nothing else holds it."""
    with transaction.atomic():
        me = acting_member(actor)
        if not can_cancel_sale(me):
            raise PermissionDenied
        stored = Site.all_objects.select_for_update().get(pk=site.pk)
        if stored.obr_code:
            stored.obr_code = ""
            with use_actor(me):
                stored.save()


def _locked_site(site, expected_version):
    """The site as it is now, locked, in the version the person saw."""
    stored = Site.all_objects.select_for_update(no_key=True).get(pk=site.pk)
    if stored.version != expected_version:
        raise StaleObject()
    return stored


def update_site(actor: TeamMember, site: Site, expected_version: int, *, site_type: str, address: str,
                city: str) -> Site:
    """§3.2: edit the type and address; the owner and the codes are not edited."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = _locked_site(site, expected_version)
        if stored.is_archived:
            raise SiteError("Este local está arquivado. Desarquive antes de editar.")
        stored.site_type = site_type
        stored.address, stored.city = _place(address, city)
        check_fields(stored, SiteError)
        with use_actor(me):
            return save_checked(stored, expected_version)


def archive_site(actor: TeamMember, site: Site, expected_version: int, *, reason: str) -> Site:
    """§0 and §3.2: archive, never delete. Its projects pause while it is archived."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = _locked_site(site, expected_version)
        if stored.is_archived:
            raise SiteError("Este local já está arquivado.")
        if not reason.strip():
            raise SiteError("Informe o motivo para arquivar.")
        with use_actor(me):
            stored.archive(reason)
    return stored


def restore_site(actor: TeamMember, site: Site, expected_version: int) -> Site:
    """§0: bring an archived site back."""
    with transaction.atomic():
        me = acting_member(actor)
        stored = _locked_site(site, expected_version)
        if not stored.is_archived:
            raise SiteError("Este local não está arquivado.")
        with use_actor(me):
            stored.restore()
    return stored
