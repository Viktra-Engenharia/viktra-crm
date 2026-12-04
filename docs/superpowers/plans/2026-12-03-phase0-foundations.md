# Phase 0 — Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running, themed, audited Django skeleton on the office PC — code allocator, "Quem é você?" actor, brand base template, nightly backup with a tested restore, and a Windows start-up service — ready for the Phase 1 pipeline plan.

**Architecture:** One Django project (`config`) with a `core` app holding everything cross-cutting (codes, actor/audit, theme, backup, health). SQLite in WAL mode; server-rendered templates; vendored static assets; waitress behind Task Scheduler. Domain apps arrive in Phase 1.

**Tech Stack:** Python — the newest version that Django 6.1 officially supports (3.15.2 is installed; verify in Task 1, else use 3.14/3.13 through the `py` launcher), Django ≥ 6.1 < 6.2, django-simple-history, whitenoise, waitress, cryptography (off-site backup encryption), pytest, pytest-django, factory-boy. HTMX, Alpine.js, SortableJS vendored from npm.

**Spec:** `docs/system-design.md` (§2 Architecture and Foundations, §3.1 Codes, §5 Reliability, §7 UI & brand). Phase 1 plan: `docs/superpowers/plans/2026-12-03-phase1-pipeline.md`.

## Global Constraints

- Repo root is `C:\Users\Viktra escritorio\viktra-crm` (existing folder; `docs/`, `presentation/`, `dist/`, `system-design-workspace/` already there — ignore the last three in git). Run commands from the root with the venv at `.venv` active.
- Django project package `config`; apps under `apps/` (`apps/core`, later `apps/crm`, …). Code, identifiers and comments in **English**; all user-visible text in **Portuguese (pt-BR)**.
- `LANGUAGE_CODE = "pt-br"`, `TIME_ZONE = "America/Sao_Paulo"`, `USE_TZ = True`. "Today" is always `timezone.localdate()`. Weeks run **Monday–Sunday**.
- SQLite: `journal_mode=WAL`, `busy_timeout=5000`, `foreign_keys=ON`, `transaction_mode=IMMEDIATE`. No Docker, no PostgreSQL, no CDN: fonts and JS are vendored under `static/`.
- Codes are system-allocated, never typed, never reused: `LEAD/PSP/CLI/EMP/OBR/ORC-###` (zero-padded to 3, grows past 999), per-obra `OBR-###-PRO-##` (width 2), sub-records `<parent>/<letter><n>` (e.g. `CLI-058/M3`). There is no `OPO` (no "Oportunidade") and no `CTR` (the contract is a step of the Projeto) — see `mockup/GLOSSARIO.md`.
- Domain words follow `mockup/GLOSSARIO.md`; English names: `Lead` (Lead, disappears when it becomes a prospect), `Client` (Prospect/Cliente), `Site` (Empreendimento/Obra), `Quote` + `QuoteVersion` (Orçamento), `Project` (Projeto).
- **Nothing is deleted:** domain models archive and restore (Task 4 `ArchivableModel`).
- **No login, no roles.** Attribution only through the "Quem é você?" picker (signed cookie `crm_actor`).
- Brand tokens verbatim from the landing page: navy `#0e1e48`, navy-2 `#0e2855`, orange `#fc6e00`, orange-ink `#b84f00`, paper `#f7f7f7`, ink `#222222`, muted `#5b6275`, muted-dark `#c4cbe0`, line `#dddddd`; status extension danger `#b3261e`, ok `#1f7a4d`. Fonts Oswald (500/600/700, uppercase headings/nav/numbers) and Montserrat (400/600/700, body). **`border-radius: 0`, no shadows, no gradients**; primary buttons have the slanted right edge; orange is never text on paper (use orange-ink).
- No real client data in code, tests, fixtures or docs: use invented names such as "Maria Exemplo da Silva".
- Backups: keep 30 daily DB copies; the app must keep working if the external/extra or off-site backup destination is missing. Anything written to the **off-site** folder (a cloud-synced folder) is **encrypted**; the key never lives only on the office PC.
- A stale or failed backup is shown to everyone as a banner in the app (no e-mail credentials to manage).
- Development is not expected to be usable by the team before the phase that delivers each feature (owner decision, 2026-12-03); exit checks are tests, drills and a walkthrough, not adoption targets.

## Review Focus

1. Two simultaneous requests for the same code prefix never get the same code (threads on a real file DB).
2. A backup taken while another connection is writing restores into a fresh folder with identical row counts.
3. A request with a missing, tampered or inactive-member `crm_actor` cookie goes to the picker; `/health`, `/static/…`, the picker and team pages never redirect (first run has zero team members).
4. The extra or off-site backup destination being unplugged does not crash the backup; `/health` and the banner report it; the 31st backup prunes the oldest; an off-site file restores only with the right key.
5. Code counters past 999 (`PSP-1000`) and a first-ever allocation racing on `get_or_create` do not raise or truncate.

---

### Task 1: Repo, Django skeleton, SQLite settings, health

**Files:**
- Create: `.gitignore`, `requirements.txt`, `requirements-dev.txt`, `pytest.ini`, `scripts/hooks/pre-commit`, `manage.py`, `config/__init__.py`, `config/settings.py`, `config/settings_test.py`, `config/urls.py`, `config/wsgi.py`, `apps/__init__.py`, `apps/core/{__init__,apps,urls,views}.py`
- Test: `tests/core/test_settings.py`, `tests/core/test_health.py`

**Interfaces:**
- Produces: settings `DATA_DIR` (env `CRM_DATA_DIR`, default `BASE_DIR/"data"`), `MEDIA_ROOT = DATA_DIR/"media"`, `BACKUP_DIR` (env `CRM_BACKUP_DIR`, default `DATA_DIR/"backups"`), `BACKUP_EXTRA_DIR` (env `CRM_BACKUP_EXTRA_DIR`, default `None`), `BACKUP_OFFSITE_DIR` (env `CRM_BACKUP_OFFSITE_DIR`, default `None`), `BACKUP_KEY_FILE` (env `CRM_BACKUP_KEY_FILE`, default `DATA_DIR/"backup.key"`), `BACKUP_KEEP = 30`, `BACKUP_MAX_AGE_HOURS = 26`. `GET /health` → JSON `{"status": "ok", "db": true, "last_backup_age_hours": null, "backup_extra_ok": null, "backup_offsite_ok": null}`.
- `config.settings_test` imports `config.settings`, points `DATABASES["default"]["TEST"]["NAME"]` at a **file** (`BASE_DIR/".pytest-db.sqlite3"`) so WAL and threads behave like production, and sets `MEDIA_ROOT`/`DATA_DIR` to a temp dir. `pytest.ini`: `DJANGO_SETTINGS_MODULE = config.settings_test`, `testpaths = tests`.

- [ ] **Step 0: Pick the Python version.** Check the "What Python version can I use with Django?" table in the Django docs and the 6.1.x release notes. If Python 3.15 is listed for 6.1, use it; otherwise run `py -0` and create the venv with the newest listed version (`py -3.14 -m venv .venv`, or 3.13). Record the choice in `RUNBOOK.md` (Task 6).
- [ ] **Step 1: Initialise the repo and environment.** `git init`; `.gitignore` covers `.venv/`, `data/`, `.pytest-db.sqlite3*`, `__pycache__/`, `staticfiles/`, `dist/`, `system-design-workspace/`, `presentation/`, `*.pyc`. Ask the owner to create a **private** remote repository (e.g. GitHub) and add it as `origin`; push after every task's commit (the solo developer's off-PC copy of the code). Add `scripts/hooks/pre-commit` (runs `python -m pytest -q`, blocks the commit on failure) and enable it with `git config core.hooksPath scripts/hooks`. Create `.venv`, then `requirements.txt` (`Django>=6.1,<6.2`, `django-simple-history`, `django-filter`, `whitenoise`, `waitress`, `rapidfuzz`, `openpyxl`, `cryptography`) and `requirements-dev.txt` (`-r requirements.txt`, `pytest`, `pytest-django`, `factory-boy`); `pip install -r requirements-dev.txt`, then pin exact installed versions in both files. Run `django-admin startproject config .`.
- [ ] **Step 2: Write the failing tests.**

```python
# tests/core/test_settings.py
def test_sqlite_pragmas(db):
    with connection.cursor() as c:
        assert c.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
        assert c.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
        assert c.execute("PRAGMA foreign_keys").fetchone()[0] == 1
def test_locale():
    assert settings.LANGUAGE_CODE == "pt-br" and settings.TIME_ZONE == "America/Sao_Paulo" and settings.USE_TZ
# tests/core/test_health.py
def test_health_without_backup(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json() == {"status": "ok", "db": True, "last_backup_age_hours": None, "backup_extra_ok": None, "backup_offsite_ok": None}
```
- [ ] **Step 3: Run `python -m pytest tests/core -v`.** Expected: FAIL (no settings/urls yet).
- [ ] **Step 4: Implement.** In `config/settings.py`: env-driven `DATA_DIR`, SQLite `NAME=DATA_DIR/"crm.sqlite3"` with `OPTIONS={"init_command": "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;", "transaction_mode": "IMMEDIATE", "timeout": 5}`, `INSTALLED_APPS` = Django contrib (no `admin`/`auth` login flows needed beyond what Django requires; keep `django.contrib.staticfiles`, `messages`, `sessions`, `contenttypes`, `auth`), `simple_history`, `apps.core`; `WhiteNoiseMiddleware`; `STATIC_ROOT=BASE_DIR/"staticfiles"`, `STATICFILES_DIRS=[BASE_DIR/"static"]`, `TEMPLATES DIRS=[BASE_DIR/"templates"]`. `apps/core/views.py::health(request) -> JsonResponse` (the backup fields return `None` until Task 5). Route `""` to a temporary 200 placeholder only if Task 3 is not done.
- [ ] **Step 5: Run `python -m pytest tests/core -v` → PASS; `python -W error::DeprecationWarning manage.py check` → no issues; commit** `chore: django skeleton with sqlite wal settings and health endpoint` **and push to `origin`**.

---

### Task 2: Code allocator

**Files:**
- Create: `apps/core/models.py` (`CodeCounter`), `apps/core/codes.py`, migration
- Test: `tests/core/test_codes.py`

**Interfaces:**
- Produces in `apps/core/codes.py`:
  - `next_code(prefix: str) -> str` — `"PSP"` → `"PSP-001"`, then `"PSP-002"`; width 3, grows past 999 (`"PSP-1000"`).
  - `next_child_code(parent_code: str, letter: str) -> str` — `("CLI-058", "M")` → `"CLI-058/M1"`, `"CLI-058/M2"`; counters independent per parent+letter; no padding.
  - `next_project_code(obra_code: str) -> str` — `"OBR-103"` → `"OBR-103-PRO-01"` (width 2, grows).
- `CodeCounter(key: CharField(unique, max_length=64), last_value: PositiveIntegerField(default=0))`.

- [ ] **Step 1: Write failing tests:** `test_sequence_and_padding` (`next_code("PSP")` yields `PSP-001`, `PSP-002`; prefixes independent); `test_grows_past_999` (set `last_value=999` → `"PSP-1000"`); `test_child_codes_independent_per_parent` (`CLI-058/M1`, `CLI-058/M2`, `CLI-059/M1`, and letter `I` separate from `M`); `test_project_code_width_two`; `@pytest.mark.django_db(transaction=True) test_threads_never_collide` — 8 threads × 10 calls to `next_code("ORC")`, each thread calls `connection.close()` in `finally`; assert 80 distinct codes and no exception (covers the first-allocation `get_or_create` race).
- [ ] **Step 2: Run `python -m pytest tests/core/test_codes.py -v`** → FAIL.
- [ ] **Step 3: Implement** a private `_allocate(key: str) -> int` inside `transaction.atomic()`: `select_for_update().get_or_create(key=key)`, increment, `save(update_fields=["last_value"])`; catch `IntegrityError` from a racing first insert and retry once. Public functions format on top of it.
- [ ] **Step 4: Run tests → PASS. Commit** `feat(core): transactional code allocator`.

---

### Task 3: Brand theme and base template

**Files:**
- Create: `static/css/tokens.css`, `static/css/app.css`, `static/fonts/` (copied woff2 + `fonts.css`), `static/vendor/{htmx.min.js,alpine.min.js,Sortable.min.js}`, `static/img/logo-branca.svg`, `templates/base.html`, `apps/core/context_processors.py`, `templates/core/home_placeholder.html`
- Modify: `config/settings.py` (context processor), `config/urls.py` (route `""` name `painel`)
- Test: `tests/core/test_theme.py`

**Interfaces:**
- Produces `base.html` blocks `title`, `content`, `sidebar_extra`; context processor `nav(request) -> {"area": "comercial"|"posvenda", "nav_items": [NavItem(label, url|None, active: bool)]}` with **two areas**, as in the HTML mockup in `mockup/`: an area switch (**Comercial** / **Pós-venda**) at the top of the sidebar, remembered in the cookie `crm_area` (default `comercial`; `?area=posvenda` switches and sets it). Comercial labels **Painel, Hoje, Prospects, Orçamentos, Leads, Empreendimentos** → url names `painel, hoje, client_list, quote_board, lead_list, site_list`; Pós-venda labels **Painel, Hoje, Clientes, Projetos, Obras** → `pv_painel, pv_hoje, client_list_cli, project_list, obra_list` (most arrive in Phases 1–2). An item whose route does not exist yet has `url=None` and renders as a disabled `<span class="nav__item is-soon">`.
- CSS classes later tasks rely on: `.btn`, `.btn--primary` (slanted right edge via `clip-path`, inset focus ring), `.btn--ghost`, `.card`, `.kpi`, `.kpi__value` (Oswald 700), `.kpi__label`, `.table`, `.chip` with `.chip--alta | --media | --baixa | --ok` (always text + a leading marker), `.eyebrow`, `.stack`, `.row`, `.grid`, `.empty-state`.

- [ ] **Step 1: Vendor assets.** Copy Oswald `latin`/`latin-ext` 500/600/700 and Montserrat 400/600/700 `.woff2` from `C:\Users\Viktra escritorio\viktra-landing\node_modules\@fontsource\{oswald,montserrat}\files\` into `static/fonts/` and write `fonts.css` with `@font-face` + `unicode-range` (`font-display: swap`). In a temp folder run `npm pack htmx.org alpinejs sortablejs`, extract, and copy `htmx.min.js`, `cdn.min.js` (as `alpine.min.js`) and `Sortable.min.js` into `static/vendor/`. Copy `C:\Users\Viktra escritorio\Downloads\Logos Viktra\Logo Branca comTriangulo.svg` to `static/img/logo-branca.svg`.
- [ ] **Step 2: Write failing tests:**
  - `test_tokens_present`: `tokens.css` contains every brand/status hex listed in Global Constraints and both font-family variables.
  - `test_style_rules`: `app.css` contains `border-radius: 0` and matches no `box-shadow` or `gradient(`; `base.html`, `app.css`, `tokens.css`, `fonts.css` contain no `http://`/`https://` (except the SVG `xmlns`).
  - `test_all_static_refs_resolve`: every `{% static '…' %}` in `base.html` and every `url(...)` in `fonts.css` is found by `django.contrib.staticfiles.finders.find`.
  - `test_nav_labels(client)`: `GET /` → 200 and the body contains the six Comercial labels in order; `GET /?area=posvenda` → the five Pós-venda labels and sets `crm_area`; a later `GET /` keeps Pós-venda; labels without a route render with class `is-soon`.
- [ ] **Step 3: Run `python -m pytest tests/core/test_theme.py -v`** → FAIL.
- [ ] **Step 4: Implement.** `tokens.css` = the landing's `:root` tokens (copy `--c-*`, `--f-*`, `--ls-*` from `viktra-landing/src/styles/global.css` plus `--c-danger:#b3261e; --c-ok:#1f7a4d`). `base.html`: navy left sidebar (logo, nav, actor name + "Trocar" link to the picker once Task 4 exists), paper content area, `<html lang="pt-br">`, htmx/alpine `defer`. Headings/nav/KPI in Oswald uppercase; body Montserrat 16px.
- [ ] **Step 5: Run tests → PASS; start `python manage.py runserver`, open `/`, confirm sidebar renders at 1440 px and 390 px (stacked) with correct fonts. Commit** `feat(core): viktra brand theme and base layout`.

---

### Task 4: Team members, actor middleware, audit base

**Files:**
- Create: `apps/core/audit.py`, `apps/core/middleware.py`, `templates/core/who_are_you.html`, `templates/core/team.html`, `tests/testapp/{__init__,models,apps}.py` (test-only `Probe` model)
- Modify: `apps/core/models.py` (`TeamMember`), `apps/core/views.py`, `apps/core/urls.py`, `config/settings.py` (middleware), `config/settings_test.py` (add `tests.testapp`)
- Test: `tests/core/test_actor.py`, `tests/core/test_audit.py`

**Interfaces:**
- `TeamMember(name: CharField(unique), active: BooleanField(default=True))`.
- `apps/core/audit.py`:
  - `current_actor: ContextVar[TeamMember | None]`; `get_actor() -> TeamMember | None`; `use_actor(member) -> ContextManager[None]`.
  - `class AuditedModel(models.Model)` (abstract): `created_at`, `updated_at`, `created_by` and `updated_by` (FK `TeamMember`, `null=True`, `on_delete=SET_NULL`, `related_name="+"`); `save()` stamps `created_by` once and `updated_by` always from `get_actor()` and sets `self._history_user = get_actor()`.
  - `audited_history() -> HistoricalRecords` — a **new instance per call**, configured with `history_user_id_field=models.IntegerField(null=True)`, a getter returning the `TeamMember` (or `None`) and a setter storing its pk.
  - `class ArchivableModel(AuditedModel)` (abstract): `archived_at` (DateTime, null), `archived_by` (FK `TeamMember`, null, `SET_NULL`, `related_name="+"`), `archive_reason` (CharField, blank); managers `objects` (only `archived_at IS NULL`) and `all_objects`; `archive(reason: str = "") -> None` (stamps actor and time, `save(update_fields=…)`); `restore() -> None` (clears the three fields); property `is_archived`. Every domain model in later phases inherits it — "Arquivar" replaces delete everywhere.
- Middleware `ActorMiddleware`: reads `request.get_signed_cookie("crm_actor", default=None, salt="actor")`; valid active member → sets `request.actor` and the ContextVar for the request (reset afterwards); otherwise redirects to `/quem-e-voce/?next=<path>` — except HTMX requests (`HX-Request: true`), which get `204` with header `HX-Redirect: /quem-e-voce/?next=<HX-Current-URL path>` so the picker replaces the whole page instead of appearing inside a widget. Exempt prefixes: `/static/`, `/health`, `/quem-e-voce/`, `/equipe/`.
- URLs: `quem-e-voce/` (GET list active members; POST `member` sets the cookie, redirects to `next` or `/`), `equipe/` (GET list; POST adds a member; POST `toggle=<id>` flips `active`).

- [ ] **Step 1: Write failing tests:** `test_no_cookie_redirects_to_picker` (302 → `/quem-e-voce/?next=/`); `test_htmx_request_without_actor_gets_hx_redirect` (204, `HX-Redirect` header, no picker HTML in the body); `test_exempt_paths_never_redirect` (`/health`, `/quem-e-voce/`, `/equipe/` → 200, with zero members); `test_picker_sets_signed_cookie_and_redirects`; `test_tampered_cookie_redirects`; `test_inactive_member_cookie_redirects`; `test_actor_available_in_request_and_reset_after` (`get_actor()` is `None` after the response); `test_team_add_and_toggle`; in `test_audit.py`: `test_stamps_created_and_updated_by` (`Probe` saved inside `use_actor(a)`, then updated inside `use_actor(b)` → `created_by == a`, `updated_by == b`); `test_history_records_actor` (`probe.history.first().history_user_id == b.pk` and the getter returns `b`); `test_no_actor_leaves_fields_null`; `test_archive_hides_from_objects_and_restore_brings_back` (`ArchivedProbe(ArchivableModel)` archived inside `use_actor(a)` with reason "duplicado" → absent from `objects`, present in `all_objects`, `archived_by == a`; `restore()` → back in `objects`, fields cleared, two history rows).
- [ ] **Step 2: Run `python -m pytest tests/core/test_actor.py tests/core/test_audit.py -v`** → FAIL.
- [ ] **Step 3: Implement** the signatures above. `Probe(AuditedModel)` has one `name` field and `history = audited_history()`; `ArchivedProbe(ArchivableModel)` the same. The picker/team templates extend `base.html`; the sidebar shows the actor name with a "Trocar" link.
- [ ] **Step 4: Run the whole suite `python -m pytest -v` → PASS. Commit** `feat(core): team members, actor middleware and audited base model`.

---

### Task 5: Backup (local, extra, encrypted off-site), restore, health and warning banner

**Files:**
- Create: `apps/core/backup.py`, `apps/core/crypto.py`, `apps/core/management/__init__.py`, `apps/core/management/commands/{__init__,backup,restore_backup,backup_key}.py`, `templates/core/_backup_banner.html`
- Modify: `apps/core/views.py` (health fields), `apps/core/context_processors.py` (`backup_warning`), `templates/base.html` (include the banner), `config/settings.py` (context processor)
- Test: `tests/core/test_backup.py`, `tests/core/test_crypto.py`

**Interfaces:**
- `apps/core/crypto.py`: `load_or_create_key(path: Path) -> bytes` (Fernet key; creates the file once); `encrypt_file(src: Path, dst: Path, key: bytes) -> None`; `decrypt_file(src: Path, dst: Path, key: bytes) -> None` (raises `BackupKeyError` on a wrong key or a damaged file). Uses `cryptography.fernet` (files are a few MB, read whole into memory).
- `BackupResult` dataclass: `db_path: Path`, `media_path: Path | None`, `extra_ok: bool | None`, `offsite_ok: bool | None`, `pruned: int`.
- `run_backup(now: datetime | None = None) -> BackupResult` — writes `crm-YYYY-MM-DD.sqlite3` (via `sqlite3.Connection.backup`, never a file copy) and `media-YYYY-MM-DD.zip` (skipped if media empty) into `BACKUP_DIR`; copies both to `BACKUP_EXTRA_DIR` when set; writes **encrypted** copies (`*.enc`) to `BACKUP_OFFSITE_DIR` when set (a Google Drive/OneDrive-synced folder). Each destination failing → logged warning, its flag `False`, no exception. Prunes to `BACKUP_KEEP` newest per kind in every destination; writes `BACKUP_DIR/last_backup.json` `{"at": iso, "extra_ok": bool|None, "offsite_ok": bool|None}`.
- `restore(db_backup: Path, media_zip: Path | None, target_dir: Path, key_file: Path | None = None) -> None` — accepts plain or `.enc` files (decrypting with `key_file`); creates `target_dir/crm.sqlite3` and `target_dir/media/`; refuses a non-empty target.
- `last_backup_info() -> dict` → `{"age_hours": float | None, "extra_ok": bool | None, "offsite_ok": bool | None}` used by `/health`.
- `backup_warning(request) -> {"backup_warning": str | None}` — Portuguese text when the last backup is older than `BACKUP_MAX_AGE_HOURS`, never ran, or a configured destination failed (e.g. `"Último backup há 31 horas. Avise o responsável pelo sistema."`); `base.html` shows it as a full-width danger banner on every page.
- Management commands: `python manage.py backup`; `python manage.py restore_backup --db <file> [--media <zip>] [--key <file>] --target <dir>`; `python manage.py backup_key --show` (prints the key so the owner can store it in a password manager / on paper).

- [ ] **Step 1: Write failing tests** (use `transaction=True`, tmp dirs via `settings` fixture): `test_backup_creates_consistent_copy_while_writing` (a thread inserts `CodeCounter` rows in a loop during `run_backup`; the copy opens with `sqlite3` and `PRAGMA integrity_check` returns `ok`); `test_restore_roundtrip_row_counts` (restore into a fresh dir, open with `sqlite3`, `CodeCounter` count equals the source); `test_restore_refuses_non_empty_target`; `test_prune_keeps_30` (31 calls with consecutive `now` values → 30 DB files, oldest gone, `pruned == 1` on the last); `test_extra_dir_missing_does_not_raise` (point `BACKUP_EXTRA_DIR` at a non-existent drive path → `extra_ok is False`, main backup exists); `test_offsite_files_are_encrypted` (offsite file does not start with `SQLite format 3`); `test_restore_from_encrypted_offsite_copy` (row counts match); `test_wrong_key_refuses_restore` (`BackupKeyError`, target left empty); `test_key_created_once`; `test_health_reports_backup` (`last_backup_age_hours` is a float `< 0.1` right after a backup and both flags match); `test_banner_when_backup_stale_or_failed` (no backup → banner; fresh backup → none; `offsite_ok=False` → banner; age 27 h via `now` → banner).
- [ ] **Step 2: Run `python -m pytest tests/core/test_backup.py tests/core/test_crypto.py -v`** → FAIL.
- [ ] **Step 3: Implement** the signatures above; derive the live DB path from `settings.DATABASES["default"]["NAME"]`; media zip with `zipfile` (deflate).
- [ ] **Step 4: Run tests → PASS. Manual drill:** `python manage.py backup`, then restore **the encrypted off-site copy** with `python manage.py restore_backup --db <offsite>\crm-<date>.sqlite3.enc --key <key file copied from the password manager> --target C:\temp\restore-drill`, then run the app against it with `CRM_DATA_DIR=C:\temp\restore-drill` and confirm `/health` answers. Commit `feat(core): encrypted off-site backup, restore, health and warning banner`.

---

### Task 6: Serving, secrets, scheduled tasks and runbook

**Files:**
- Create: `scripts/serve.py`, `scripts/install_tasks.ps1`, `scripts/open_firewall.ps1`, `RUNBOOK.md`
- Modify: `config/settings.py` (secret key, allowed hosts, debug)
- Test: `tests/core/test_serve.py`

**Interfaces:**
- `get_or_create_secret_key(path: Path) -> str` (in `config/secret.py`) — reads `data/secret_key.txt`, or generates 64 url-safe random chars, writes it and returns it; used by settings unless `CRM_SECRET_KEY` is set.
- `lan_addresses() -> list[str]` in `scripts/serve.py` — non-loopback IPv4 addresses of this PC.
- Settings: `DEBUG` only if `CRM_DEBUG=1`; `ALLOWED_HOSTS` from `CRM_ALLOWED_HOSTS` (comma list, default `*` — acceptable because the firewall rule limits access to the private LAN).
- `scripts/serve.py` runs `waitress.serve(config.wsgi.application, host="0.0.0.0", port=int(os.environ.get("CRM_PORT", 8000)))` after printing `http://<addr>:<port>` for each LAN address.

- [ ] **Step 1: Write failing tests:** `test_secret_key_is_created_once` (first call creates a 64-char file, second call returns the same value); `test_secret_key_env_override`; `test_lan_addresses_are_ipv4_and_not_loopback`.
- [ ] **Step 2: Run `python -m pytest tests/core/test_serve.py -v`** → FAIL.
- [ ] **Step 3: Implement** the interfaces. `install_tasks.ps1` (self-elevating) registers two Task Scheduler tasks: **"Viktra CRM"** (at startup, runs `.venv\Scripts\python.exe scripts\serve.py`, restart on failure, run whether the user is logged on or not) and **"Viktra CRM Backup"** (daily 02:00, `python manage.py backup`). `open_firewall.ps1` adds an inbound TCP 8000 rule for the **Private** profile only. `RUNBOOK.md` (English, ≤ 80 lines): Python version chosen in Task 1 and why, install from scratch, start/stop, where data lives, setting `CRM_BACKUP_EXTRA_DIR`/`CRM_BACKUP_OFFSITE_DIR`, **storing the backup key outside the PC** (`backup_key --show` → password manager + printed copy; without it the off-site copy is useless), what the backup banner means, run/verify a backup, **restore drill steps** (from the off-site copy), reserve the PC's IP in the router, UPS note, phones (CEO's included) must use the **main** office Wi-Fi, not the guest network, never expose via Tailscale until a login exists.
- [ ] **Step 4: Run the full suite `python -m pytest -v` → PASS. Verify manually:** `python scripts/serve.py`, then `curl http://127.0.0.1:8000/health` returns `{"status":"ok",…}`; run `scripts/install_tasks.ps1` as admin, reboot, and confirm the app answers from another PC at `http://<LAN-IP>:8000/` (shows the picker). Commit `feat(ops): waitress service, scheduled backup and runbook`.

---

## Phase 0 exit check
`python -m pytest` green · restore drill from the **encrypted off-site copy** performed on a different folder and the app started from it · backup key stored outside the PC · another PC on the office LAN reaches the picker · `git log` shows one commit per task and `origin` has them all.
