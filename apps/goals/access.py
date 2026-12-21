"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Everyone sees the goals; only Diretoria defines them (system design §4.8). services.py hides Valor recebido.
ROUTES = {
    "metas": "member",
    "metas_rows": "member",
    "metas_minhas": "member",
    "goal_items": "member",
    "goal_history": "member",
    "goal_new": "director",
    "goal_copy": "director",
    "goal_edit": "director",
    "goal_archive": "director",
    "goal_restore": "director",
}
