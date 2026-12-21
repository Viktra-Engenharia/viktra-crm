"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Contacts and tasks are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "contact_new": "member",
    "task_new": "member",
}
