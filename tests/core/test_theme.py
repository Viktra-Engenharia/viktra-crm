"""Base page, menu, phone layout and the installable app."""
import json
import re
import struct
from html.parser import HTMLParser

import pytest
from django.contrib.staticfiles import finders
from django.core.management import call_command
from whitenoise.media_types import MediaTypes

from apps.core.context_processors import nav
from apps.core.models import TeamMember
from tests.core.settings_probe import ROOT

COMERCIAL = ["Painel", "Orçamentos", "Leads", "Cadastros"]
POS_VENDA = ["Painel", "Clientes", "Projetos", "Obras"]


class Tags(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.found = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.found.append((tag, dict(attrs)))


@pytest.fixture
def signed_in(login_as, make_member):
    return login_as(make_member("maria"))


def page(client, url="/"):
    response = client.get(url)
    assert response.status_code == 200
    return Tags(response.content.decode())


def manifest():
    return json.loads((ROOT / "static/manifest.webmanifest").read_text(encoding="utf-8"))


def test_static_references_resolve(signed_in):
    references = [
        value
        for _, attrs in page(signed_in).found
        for name, value in attrs.items()
        if name in ("href", "src") and (value or "").startswith("/static/")
    ]
    assert references
    missing = [r for r in references if not finders.find(r.removeprefix("/static/"))]
    assert missing == []


def test_production_collectstatic_finds_every_file_the_css_names(settings, tmp_path):
    settings.STATIC_ROOT = tmp_path
    settings.STORAGES = {
        **settings.STORAGES,
        "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
    }
    call_command("collectstatic", interactive=False, verbosity=0)
    assert (tmp_path / "staticfiles.json").is_file()


def test_no_external_urls_in_templates_or_css():
    files = [*ROOT.glob("templates/**/*.html"), *ROOT.glob("static/css/*.css"),
             *ROOT.glob("static/js/*.js"), ROOT / "static/manifest.webmanifest"]
    assert len(files) > 3
    external = re.compile(r"""(https?:)?//[\w-]+\.[\w-]+""")
    assert [f.name for f in files if external.search(f.read_text(encoding="utf-8"))] == []


def test_manifest_has_name_icons_192_512_and_standalone():
    data = manifest()
    assert data["name"] == "Viktra CRM"
    assert data["display"] == "standalone"
    sizes = set()
    for icon in data["icons"]:
        png = (ROOT / "static" / icon["src"]).read_bytes()
        width, height = struct.unpack(">II", png[16:24])
        assert icon["sizes"] == f"{width}x{height}"
        sizes.add(width)
    assert sizes == {192, 512}


@pytest.mark.parametrize("area, labels", [("comercial", COMERCIAL), ("posvenda", POS_VENDA)])
def test_menu_labels_per_area(rf, area, labels):
    context = nav(rf.get("/", {"area": area}))
    assert context["area"] == area
    assert [item["label"] for item in context["nav_items"]] == labels


def test_only_the_director_sees_the_project_flow(rf):
    request = rf.get("/", {"area": "posvenda"})
    request.member = TeamMember(is_diretoria=True, last_area="posvenda")
    assert nav(request)["nav_items"][-1]["label"] == "Fluxo dos projetos"


@pytest.mark.parametrize("area, labels", [
    ("comercial", ["Painel", "Orçamentos", "Leads"]),
    ("posvenda", ["Painel", "Projetos", "Clientes"]),
])
def test_phone_shortcuts_per_area(rf, area, labels):
    assert [item["label"] for item in nav(rf.get("/", {"area": area}))["shortcuts"]] == labels


@pytest.mark.parametrize("url, opened", [("/", False), ("/leads", False), ("/prospects", True),
                                         ("/empreendimentos", True), ("/metas", True)])
def test_cadastros_is_closed_unless_the_page_is_one_of_them(signed_in, url, opened):
    [group] = [attrs for tag, attrs in page(signed_in, url).found
               if tag == "details" and attrs.get("class") == "nav-group"]
    assert ("open" in group) is opened


def test_unknown_area_falls_back_to_comercial(rf):
    assert nav(rf.get("/", {"area": "x"}))["area"] == "comercial"


def test_menu_button_present(signed_in):
    tags = page(signed_in).found
    [button] = [a for t, a in tags if t == "button" and a.get("id") == "menu-btn"]
    assert button["aria-expanded"] == "false"
    assert button["aria-controls"] == "menu"
    assert [a for _, a in tags if a.get("id") == "menu"]


def test_manifest_is_served_as_a_manifest(settings):
    types = MediaTypes(extra_types=getattr(settings, "WHITENOISE_MIMETYPES", {}))
    assert types.get_type("manifest.webmanifest") == "application/manifest+json"
