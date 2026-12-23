"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Leads and prospects are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "leads": "member",
    "leads_rows": "member",
    "leads_tabs": "member",
    "lead_new": "member",
    "lead_edit": "member",
    "lead_convert": "member",
    "lead_history": "member",
    "lead_archive": "member",
    "lead_restore": "member",
    "prospects": "member",
    "prospects_rows": "member",
    "prospect_new": "member",
    "prospect": "member",
    "prospect_rows": "member",
    "prospect_edit": "member",
    "prospect_history": "member",
}
