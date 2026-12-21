"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Quotes are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "orcamentos": "member",
    "orcamentos_rows": "member",
    "orcamentos_tabs": "member",
    "quote_new": "member",
    "quote_new_sites": "member",
    "quote_move": "member",
}
