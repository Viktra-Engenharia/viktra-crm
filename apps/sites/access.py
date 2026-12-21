"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Empreendimentos are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "empreendimentos": "member",
    "empreendimentos_rows": "member",
    "site_new": "member",
    "site_edit": "member",
    "site_history": "member",
    "site_archive": "member",
    "site_restore": "member",
}
