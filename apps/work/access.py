"""Who may open each route of this app: {url name: level}. See apps/core/access.py."""
# Contacts and tasks are ordinary records: every profile works with them (system design §4.8).
ROUTES = {
    "contact_new": "member",
    "contact_edit": "member",
    "task_new": "member",
    "task_start": "member",
    "task_complete": "member",
    "task_ack": "member",
    "task_edit": "member",
    "task_pass": "member",
    "task_reopen": "member",
    "task_archive": "member",
    "hoje_retomar": "member",
    "hoje_tarefas": "member",
}
