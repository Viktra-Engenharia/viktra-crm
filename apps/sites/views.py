"""The Empreendimentos screen (system design §4.1). Reads and filters here; every write is a call to services.py."""
import unicodedata

from django.shortcuts import get_object_or_404, render
from django.views.decorators.http import require_POST

from apps.core.audit import StaleObject
from apps.core.live import live_response, live_version
from apps.core.screens import STALE, as_id, dialog, history_rows, posted_version, refusal, saved
from apps.sites import services
from apps.sites.forms import SiteForm
from apps.sites.models import Site, SiteType

HISTORY_FIELDS = ["client", "site_type", "address", "city", "obr_code"]


def _fold(text):
    """Without case and accents, so that "ibate" finds "Ibaté"."""
    plain = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in plain if not unicodedata.combining(c))


def _matches(site, params):
    query = params.get("q", "").strip()
    owner = site.client
    if query and _fold(query) not in _fold(f"{site.emp_code} {site.obr_code} {site.address} {site.city} "
                                           f"{owner.name} {owner.psp_code} {owner.cli_code}"):
        return False
    status = params.get("status")
    if status and (status == "obra") != site.is_work:
        return False
    if params.get("site_type") and site.site_type != params["site_type"]:
        return False
    return not params.get("city") or site.city == params["city"]


def _site_list(params):
    """The newest first; "de M" counts before the filters other than Arquivados."""
    base = Site.all_objects.all()
    if params.get("archived") != "all":
        base = base.filter(archived_at__isnull=params.get("archived") != "only")
    found = list(base.select_related("client").order_by("-pk"))
    return {"sites": [site for site in found if _matches(site, params)], "total": len(found)}


def _selects(params):
    cities = sorted(set(Site.all_objects.values_list("city", flat=True)), key=_fold)
    selects = [
        ("status", "Situação", "Todos", [("emp", "Ainda sem serviço fechado"), ("obra", "Já é obra")]),
        ("site_type", "Tipo", "Todos", SiteType.choices),
        ("city", "Cidade", "Todas", [(city, city) for city in cities]),
        ("archived", "Arquivados", "Ocultar", [("only", "Só arquivados"), ("all", "Mostrar todos")]),
    ]
    return [{"name": name, "label": label, "empty": empty, "options": options, "value": params.get(name, "")}
            for name, label, empty, options in selects]


def sites(request):
    version = live_version()  # before the rows are read
    return render(request, "sites/sites.html", {
        "live_version": version, "q": request.GET.get("q", ""), "selects": _selects(request.GET),
        **_site_list(request.GET)})


def sites_rows(request):
    return live_response(request, "sites/_site_rows.html", lambda: _site_list(request.GET))


def _site(pk):
    return get_object_or_404(Site.all_objects, pk=pk)


def _code(site):
    return site.obr_code or site.emp_code


def _site_form(request, form, *, site=None, version=None, error=None):
    return dialog(request, "sites/site_form.html", {
        "title": f"Editar {_code(site)}" if site else "Novo empreendimento", "form": form, "site": site,
        "version": version}, error=error)


def site_new(request):
    if request.method != "POST":
        owner = as_id(request.GET.get("client"))  # asked from the prospect's page
        return _site_form(request, SiteForm(initial={"client": owner}))
    form = SiteForm(request.POST)
    if not form.is_valid():
        return _site_form(request, form)
    try:
        site = services.create_site(request.member, **form.cleaned_data)
    except services.SiteError as refused:
        return _site_form(request, form, error=str(refused))
    return saved(f"{site.emp_code} criado.")


def site_edit(request, pk):
    site = _site(pk)
    if site.is_archived:
        return refusal(request, f"Editar {_code(site)}", "Este local está arquivado. Desarquive antes de editar.")
    if request.method != "POST":
        return _site_form(request, SiteForm(site=site), site=site, version=site.version)
    form = SiteForm(request.POST, site=site)
    version = posted_version(request)
    if not form.is_valid():
        return _site_form(request, form, site=site, version=version)
    try:
        services.update_site(request.member, site, version, **form.cleaned_data)
    except StaleObject:
        site = _site(pk)
        return _site_form(request, SiteForm(site=site), site=site, version=site.version, error=STALE)
    except services.SiteError as refused:
        return _site_form(request, form, site=site, version=version, error=str(refused))
    return saved("Alterações salvas.")


def site_history(request, pk):
    site = _site(pk)
    return dialog(request, "ui/history.html", {
        "title": f"Histórico · {_code(site)}", "rows": history_rows(site, HISTORY_FIELDS)})


def site_archive(request, pk):
    site = _site(pk)
    title = f"Arquivar o local {_code(site)}"
    if site.is_archived:
        return refusal(request, title, "Este local já está arquivado.")
    error, reason = None, request.POST.get("reason", "")
    if request.method == "POST":
        try:
            services.archive_site(request.member, site, posted_version(request), reason=reason)
        except StaleObject:
            site, error = _site(pk), STALE
        except services.SiteError as refused:
            error = str(refused)
        else:
            return saved(f"{_code(site)} arquivado.")
    return dialog(request, "sites/site_archive.html", {
        "title": title, "version": site.version, "reason": reason}, error=error)


@require_POST
def site_restore(request, pk):
    """The row's button posts here; the dialog only opens when something stops the restore."""
    site = _site(pk)
    try:
        services.restore_site(request.member, site, posted_version(request))
    except StaleObject:
        error = STALE
    except services.SiteError as refused:
        error = str(refused)
    else:
        return saved(f"{_code(site)} desarquivado.")
    site = _site(pk)
    return dialog(request, "sites/site_restore.html", {
        "title": f"Desarquivar {_code(site)}", "version": site.version}, error=error)
