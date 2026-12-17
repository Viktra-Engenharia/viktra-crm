# Viktra CRM — Development and Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the real CRM on the internet at zero cost and build it in phases, each one deployed and usable.

**Architecture:** One Django project at the repository root, next to `mockup/`. Render (Virginia) runs it; Supabase (`us-east-1`) is the PostgreSQL database; a private repository backs it up daily to Google Drive.

**Tech Stack:** Python 3.14, Django 6.1.x, psycopg 3, dj-database-url, django-simple-history, django-axes, django-filter, rapidfuzz, whitenoise, gunicorn, pytest, pytest-django, factory-boy, pytest-playwright, HTMX 4.x, Alpine.js, SortableJS (all vendored).

**Spec:** `docs/system-design.md` v0.16. Screens: `mockup/`. Words: `mockup/GLOSSARIO.md`. Supersedes the 2026-12-03 plans.

**Scope of this document:** the roadmap (all phases), the deploy procedure and the tasks of **Phase 0**. The tasks of each later phase are written in their own plan when the previous phase is deployed, against the code that then exists.

## Global Constraints

- The repository is **public**: no secret, connection string, `.env` or real data is ever committed. Settings read the environment; `.env.example` lists names only.
- Code, identifiers and comments in English; every visible text in pt-BR. `LANGUAGE_CODE="pt-br"`, `TIME_ZONE="America/Sao_Paulo"`, "today" is `timezone.localdate()`, weeks run Monday–Sunday.
- PostgreSQL everywhere (Docker locally, service container in CI, Supabase in production), configured only by `DATABASE_URL`. Same major version as the Supabase project.
- Tests never connect to a database whose host is not local.
- Nothing is deleted: archive and restore. People are foreign keys.
- Profiles Equipe, Cobrança, Admin, Diretoria; restrictions enforced on the server.
- No file uploads; external files are `https` links.
- Every screen works at 375 px wide with touch; menu collapsed on phones.
- Zero cost: no paid plan, add-on or card without the owner's decision.
- Commits without any AI attribution line.

## Review Focus

1. Two people saving at once (same quote, same code prefix): no duplicate code, no silent overwrite → Tasks 3, 6.
2. A restricted value reaching a profile that may not see it through history, search or an error page → Task 4 (access table) and every later phase.
3. A request after the free instance slept, or a session that expired inside a live region: whole page goes to login, nothing half-drawn → Tasks 4, 6.
4. The backup failing without anyone noticing: banner after 26 h → Task 8.
5. Dates around midnight in São Paulo (UTC is already tomorrow): "hoje" is the office date → Task 1.

---

## Roadmap

Each phase ends deployed, with its tests green and a walkthrough on a computer and a phone.

| Phase | Delivers | Ready when |
|---|---|---|
| **0 Foundations** | login, profiles, theme, phone layout, PWA, live lists, deploy, backup | the team logs in from a phone; a backup restores |
| **1 Comercial** | leads, prospects, empreendimentos, orçamentos (stages, sent date, freeze, lose), contacts, tasks, generic checklists, Hoje with *Retomar contato*, painel with charts and Kanban | a lead goes to a sent quote without re-typing; the team starts using Comercial in parallel with the sheets |
| **2 Pós-venda** | win and cancel a sale, projects, etapas, contract, scheduling, client notices, reunião de entrega, pós-venda Hoje and painel | a sale goes from win to concluded project |
| **3 Money and goals** | parcelas, baixas, cobranças, costs, cash flow, avanço autorizado, metas, restricted alerts | the financial sheets are no longer needed |
| **4 Switch-over** | export/anonymise a person, manual migration of open leads, clients and works, two weeks in parallel, sheets read-only | the CRM is the only place people write |
| Later | document generation, maintenance reminders, push notifications, uploads | decided one by one |

Order inside phases 1–3: models and rules with tests first, then screens, then the browser journey. Each screen is compared with its prototype page.

**No real data enters before:** Task 8's restore drill passed **and** the privacy note exists.

---

## Deploy procedure

**Accounts (owner; the developer never types the owner's passwords):**

| Service | What | State |
|---|---|---|
| Supabase | project in `us-east-1`, free | created |
| Render | account linked to the `Viktra-Engenharia` GitHub organisation | account created; GitHub link pending |
| GitHub | private repository `viktra-crm-backup` | to create |
| Google Drive | backup folder, authorised once for `rclone` | folder created; authorisation pending |

**First deploy (Task 7):** Supabase → turn the Data API off, copy the *session pooler* string → Render Blueprint from `render.yaml` → paste `DATABASE_URL?sslmode=require` in Render → deploy → `create_first_admin` run from the developer PC with `DATABASE_URL` set for that one command → log in from a phone.

**Every later change:** branch → tests locally → push → CI (`unit`, `journeys`) → merge to `main` → Render deploys after CI passes → open `/health` and one screen. Risky migration: run the backup job by hand first.

**Rollback:** Render → *Rollback* to the previous deploy. A migration that changed data is undone by restoring the backup into a new database and pointing `DATABASE_URL` at it.

**Secrets:**

| Name | Lives in |
|---|---|
| `DATABASE_URL`, `CRM_SECRET_KEY`, `CRM_ALLOWED_HOSTS`, `CRM_CSRF_TRUSTED_ORIGINS` | Render |
| backup database URL, `AGE_RECIPIENT`, `RCLONE_CONFIG` | Actions secrets of the private backup repository |
| `age` private key | owner's password manager and paper only |

---

## Phase 0 tasks

File map: `config/` (settings, urls) · `apps/core/` (codes, accounts, audit, access, live, backup status, health) · `templates/`, `static/` · `tests/core/`, `tests/e2e/` · `render.yaml`, `RUNBOOK.md` · `scripts/backup/`.

### Task 1: Django skeleton, CI and health

**Files:** Create `requirements.txt`, `requirements-dev.txt`, `pytest.ini`, `.env.example`, `manage.py`, `config/{settings,settings_test,urls,wsgi}.py`, `apps/core/{apps,urls,views}.py`, `.github/workflows/tests.yml`; Modify `.gitignore` · Test `tests/conftest.py`, `tests/core/test_settings.py`, `tests/core/test_health.py`

**Produces:** environment `DATABASE_URL` (required), `CRM_SECRET_KEY`, `CRM_DEBUG`, `CRM_ALLOWED_HOSTS`, `CRM_CSRF_TRUSTED_ORIGINS`; `GET /health` → `{"status": "ok", "db": true, "last_backup_age_hours": null}`, `503` without database.

- [x] Install Python 3.14, create `.venv`; start PostgreSQL with Docker using the Supabase major version; write `.env`.
- [x] Write tests: `test_postgres_engine`, `test_locale`, `test_no_secret_in_settings_file`, `test_health_ok`, `test_health_503_when_db_down`, `test_local_date_after_21h` (clock at 2026-12-31 23:30 São Paulo → `localdate()` is 31/12), `test_guard_refuses_remote_database_host`.
- [x] Run `python -m pytest` → FAIL. Implement. Run → PASS.
- [x] Add the CI job `unit` with a PostgreSQL service; pin every dependency version.
- [x] Commit `chore: django skeleton, ci and health`; push; Actions green.

**Done 2026-12-17.** Differences from the text above: the Python version is pinned in `.python-version`;
a database host that is not local gets `sslmode=require` from the settings; `RENDER_EXTERNAL_HOSTNAME`
fills the allowed host and CSRF origin, so Render only asks for `DATABASE_URL`. `render.yaml` and
`tests/core/test_deploy_settings.py` (Task 7) were written now, so the Render service can be created early.

### Task 2: Theme, phone layout and PWA

**Files:** Create `static/css/{tokens,app}.css`, `static/fonts/`, `static/vendor/`, `static/img/`, `static/manifest.webmanifest`, `templates/base.html`, `apps/core/context_processors.py` · Test `tests/core/test_theme.py`

**Consumes:** `mockup/assets/style.css` and logo. **Produces:** `base.html` blocks `title`, `content`; `nav(request) -> {"area": "comercial"|"posvenda", "nav_items": [...], "shortcuts": [...]}` with the menu and the phone shortcuts of `mockup/assets/app.js` (`AREAS`, `ATALHOS`). The phone layer (top bar, bottom bar, card tables, filters button, full-screen dialogs) is the `telefone` section of `style.css`; table cells get `data-l` from the template, not from script.

- [x] Tests: `test_static_references_resolve`, `test_no_external_urls_in_templates_or_css`, `test_manifest_has_name_icons_192_512_and_standalone`, `test_menu_labels_per_area`, `test_menu_button_present` (`aria-expanded="false"`, controls the menu).
- [x] Run → FAIL. Implement from the prototype's style; below 821 px the bottom bar and *Menu* replace the sidebar (system design §7). Run → PASS.
- [x] Check by eye at 375 px and 1280 px, light and dark: page title visible without scrolling on the phone.
- [x] Commit `feat(core): brand theme, phone menu and pwa manifest`.

**Done 2026-12-17.** Screens that do not exist yet are in the menu without a link. The area comes from
`?area=` until Task 4 stores it per person. Table-to-card, filter and dialog rules are already in
`static/css/app.css`; they get their first use with the Phase 1 screens. No vendored JavaScript yet:
HTMX, Alpine and SortableJS come in with the first task that needs each.

### Task 3: Codes, audit and archive

**Files:** Create `apps/core/{models,codes,audit}.py`, `tests/testapp/` · Test `tests/core/test_codes.py`, `tests/core/test_audit.py`

**Produces:** `next_code(prefix: str) -> str` (`"PSP-001"`, grows past 999) · `next_child_code(parent: str, letter: str) -> str` (`"CLI-058/C1"`) · `next_project_code(obra: str) -> str` (`"OBR-103-PRO-01"`) · abstract `AuditedModel` (`created_at/by`, `updated_at/by`, `version: int`) and `ArchivableModel` (`objects` excludes archived, `all_objects`, `archive(reason)`, `restore()`) · `use_actor(member)`, `get_actor()` · `save_checked(obj, expected_version: int)` raising `StaleObject`.

- [ ] Tests: `test_sequence_and_padding`, `test_grows_past_999`, `test_child_codes_per_parent`, `test_project_code`, `test_8_threads_80_distinct_codes` (`transaction=True`), `test_actor_stamped_and_in_history`, `test_archive_hides_and_restore_brings_back`, `test_stale_version_refused_and_nothing_written`.
- [ ] Run → FAIL. Implement with `select_for_update` on a `CodeCounter` row. Run → PASS. Commit `feat(core): codes, audit, archive and stale-write guard`.

### Task 4: Login, four profiles and the access table

**Files:** Create `apps/core/{accounts,access,middleware,forms}.py`, templates `login`, `password`, `team` · Test `tests/core/test_login.py`, `test_team.py`, `test_route_access.py`

**Consumes:** `TeamMember` used by Task 3. **Produces:** `TeamMember(user, name, is_admin, is_cobranca, is_diretoria, active, last_area, must_change_password)` · `can_collect(m)` (Cobrança or Diretoria), `can_see_costs(m)` (Diretoria), `can_manage_team(m)`, `can_cancel_sale(m)` (Admin or Diretoria) · `ROUTE_ACCESS: dict[url_name, "public"|"member"|"team"|"collect"|"director"]` · command `create_first_admin --name --username` (creates an active Diretoria).

Rules: spec §4.8 and §5 (temporary password changed at first login, ≥ 10 characters, lock after 5 failures for 15 min, 12 h session or 30 days, HTMX redirect by `HX-Redirect`).

- [ ] Tests: `test_anonymous_redirected`, `test_htmx_anonymous_gets_hx_redirect_without_form`, `test_must_change_password`, `test_sixth_attempt_locked`, `test_session_length`, `test_admin_cannot_change_director_account_or_cobranca_password`, `test_only_director_grants_diretoria_and_cobranca`, `test_last_active_director_cannot_be_removed`, `test_every_named_route_is_declared`, `test_route_matrix_anonymous_and_four_profiles`.
- [ ] Run → FAIL. Implement. Run → PASS. Commit `feat(core): login, profiles and route access table`.

### Task 5: Browser journeys

**Files:** Create `tests/e2e/{conftest,seeds}.py`, `tests/e2e/pages/`, `test_j0_onboarding.py`; Modify `tests.yml` (job `journeys`)

**Produces:** fixture `as_member(member) -> Page` (own browser context), fixture `phone` (375×800, touch).

- [ ] Journey J0.1: director creates a person → that person signs in on a phone context, changes the password, sees the Painel, opens the menu → director deactivates → next click goes to login.
- [ ] Run → FAIL; write the page objects (locators by role and label) → PASS.
- [ ] CI job `journeys`, no automatic reruns, screenshots as 7-day artifacts. Commit `test(e2e): journey harness and onboarding`.

### Task 6: Live lists

**Files:** Create `apps/core/live.py`, `apps/core/templatetags/live.py`, `static/js/live.js` · Test `tests/core/test_live.py`, `tests/e2e/test_j0_live.py`

**Produces:** `current_version() -> int` (bumped on commit of any `AuditedModel` write) · `live_response(request, template, context) -> HttpResponse` (`204` when `v` is current) · `{% live_region url interval=20 include="#filtros" %}`.

- [ ] Tests: `test_rollback_does_not_bump`, `test_unchanged_is_204_with_one_query`, `test_changed_renders_new_version`; journey: A's change appears to B after 21 s of fake time; focus inside the region blocks the swap; session deleted → whole page to login.
- [ ] Run → FAIL. Implement (check the HTMX 4 attribute and event names in its docs before writing `live.js`). Run → PASS. Commit `feat(core): live list regions`.

### Task 7: First deploy

**Files:** Create `render.yaml`, `RUNBOOK.md`; Modify `config/settings.py` · Test `tests/core/test_deploy_settings.py`

**Produces:** the public URL.

`render.yaml`: one web service, `plan: free`, `region: virginia`, `healthCheckPath: /health`, build `pip install -r requirements.txt && python manage.py collectstatic --noinput`, start `python manage.py migrate --noinput && gunicorn config.wsgi --workers 2 --timeout 60`, `PYTHON_VERSION` 3.14.x, secrets as `sync: false` or `generateValue`, deploy after CI checks pass.

- [ ] Tests: `test_check_deploy_clean` (`check --deploy --fail-level WARNING` with production-like variables), `test_render_yaml_has_no_secret_values`, `test_no_debug_page_on_500`.
- [ ] Run → FAIL. Implement. Run → PASS.
- [ ] Owner: create the Render account; in Supabase turn **Data API off**. Follow *First deploy* above.
- [ ] Verify: `/health` ok; `/` goes to login; login on a phone on mobile data; *Add to home screen* works; a request to the Supabase REST URL returns no data.
- [ ] `RUNBOOK.md` (≤ 100 lines): setup, deploy, rollback, accounts, free-plan limits, secrets. Commit `feat(ops): deploy to render and supabase`.

### Task 8: Backup, banner and restore drill

**Files:** Create `apps/core/backup_status.py`, `scripts/backup/{backup,restore}.sh`, `.github/workflows/backup.yml` in the private repository · Test `tests/core/test_backup_status.py`, `tests/ops/test_backup_scripts.py`

**Produces:** `BackupRun(finished_at, ok, db_bytes, detail)`, `last_backup_info(now=None) -> {"age_hours": float|None}`, banner on every page when older than 26 h, `last_backup_age_hours` in `/health`.

- [ ] Tests: `test_no_backup_shows_banner`, `test_25h_no_banner_27h_banner`, `test_failed_run_does_not_count`, `test_roundtrip_same_row_counts`, `test_archive_is_encrypted`, `test_wrong_key_leaves_target_untouched`, `test_restore_refuses_non_empty_database`, `test_keeps_30_daily_12_monthly`, `test_failure_writes_no_ok_row`.
- [ ] Run → FAIL. Implement (`pg_dump --format=custom` → `age` → `rclone`; cron `0 6 * * *`). Run → PASS.
- [ ] Owner: create the private repository, generate the `age` key pair (private key to the password manager and paper), authorise `rclone`. Run the job once by hand.
- [ ] Restore drill into the local Docker database; record date and row counts in `RUNBOOK.md`. Commit `feat(ops): encrypted daily backup and restore drill`.

## Phase 0 exit check

All tests green in CI · login from a phone on the public URL · fifth wrong password locks · two people see each other's changes within ~20 s · one scheduled backup ran and restored · `git log -p` shows no secret. Then write the Phase 1 plan.
