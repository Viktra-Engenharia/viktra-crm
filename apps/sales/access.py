"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Quotes and their checklists are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "orcamento": "member",
    "orcamento_linhas": "member",
    "quote_edit": "member",
    "quote_drive": "member",
    "quote_strategy": "member",
    "quote_freeze": "member",
    "quote_lose": "member",
    "quote_reopen": "member",
    "quote_archive": "member",
    "quote_restore": "member",
    "checklist_add": "member",
    "checklist_mark": "member",
    "checklist_remove": "member",
    "checklist_template": "member",
}
