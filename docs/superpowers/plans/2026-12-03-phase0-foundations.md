# Phase 0 — Foundations Implementation Plan

> **Superseded on 2026-12-17** by `2026-12-17-desenvolvimento-e-deploy.md`. Do not execute; kept for reference.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A themed, audited Django skeleton **on the internet behind a login**: code allocator, accounts (Equipe / Admin), brand base template, live lists, deploy to Render + Supabase, and **our own encrypted daily backup** with a tested restore. Ready for the Phase 1 pipeline plan.

**Architecture:** One Django project (`config`) with a `core` app holding everything cross-cutting (codes, accounts/actor/audit, theme, live regions, backup status, health). PostgreSQL (Supabase) in production and locally; server-rendered templates; vendored static assets served by whitenoise; gunicorn on Render. The backup job lives outside the app, in a private repository. Domain apps arrive in Phase 1.

**Tech Stack:** Python — the newest version that Django 6.1 officially supports (3.15.2 is installed; verify in Task 1, else 3.14/3.13 through the `py` launcher; Render's `PYTHON_VERSION` must match), Django ≥ 6.1 < 6.2, psycopg 3, dj-database-url, django-simple-history, django-axes, django-storages (S3), whitenoise, gunicorn, pytest, pytest-django, factory-boy, **pytest-playwright (Playwright for Python, Chromium) for browser journeys (Task 8)**. HTMX, Alpine.js, SortableJS vendored from npm. Backup job: GitHub Actions, `pg_dump` (PostgreSQL client matching the server's major version), `rclone`, `age`.

**Spec:** `docs/system-design.md` v0.9 (§0.3 decisions, §2 architecture and §2.1 live lists, §3.1 codes, §5 login, security and backup, §7 UI & brand). Phase 1 plan: `docs/superpowers/plans/2026-12-03-phase1-pipeline.md`.

## Global Constraints

- Repo root is `C:\Users\Viktra escritorio\viktra-crm`, already a git repository pushed to the **public** `https://github.com/Viktra-Engenharia/viktra-crm` (branch `main`; GitHub Pages serves the mockup from it). Keep `mockup/`, `docs/`, `presentation/` as they are; Django code goes next to them. Run commands from the root with the venv at `.venv` active.
- **The repository is public:** no secret, password, connection string, key, `.env` file or real client data is ever committed. Settings read secrets from environment variables; `.env.example` lists the names with placeholder values. `.gitignore` already ignores `.env`.
- Django project package `config`; apps under `apps/` (`apps/core`, later `apps/crm`, …). Code, identifiers and comments in **English**; all user-visible text in **Portuguese (pt-BR)**.
- `LANGUAGE_CODE = "pt-br"`, `TIME_ZONE = "America/Sao_Paulo"`, `USE_TZ = True`. "Today" is always `timezone.localdate()`. Weeks run **Monday–Sunday**.
- **PostgreSQL everywhere** (production on Supabase; development and tests on a local PostgreSQL; CI on a PostgreSQL service container), configured from `DATABASE_URL`. No SQLite, no Docker, no CDN: fonts and JS are vendored under `static/`.
- Codes are system-allocated, never typed, never reused: `LEAD/PSP/CLI/EMP/OBR/ORC-###` (zero-padded to 3, grows past 999), per-obra `OBR-###-PRO-##` (width 2), sub-records `<parent>/<letter><n>` (e.g. `CLI-058/M3`). There is no `OPO` (no "Oportunidade") and no `CTR` (the contract is a step of the Projeto) — see `mockup/GLOSSARIO.md`.
- Domain words follow `mockup/GLOSSARIO.md`; English names: `Lead` (Lead, disappears when it becomes a prospect), `Client` (Prospect/Cliente), `Site` (Empreendimento/Obra), `Quote` (Orçamento: value + link to its document in the Drive; no versions), `Project` (Projeto).
- **Nothing is deleted:** domain models archive and restore (Task 4 `ArchivableModel`).
- **Login required on every page** except `/health`, `/entrar/` and `/static/`. No self-signup; an Admin creates accounts. Profiles: **Equipe** and **Admin** (group `Admin`). **Every account uses both areas** (Comercial and Pós-venda); an account is never tied to one area. Every saved row and history entry records the logged-in person (`TeamMember`).
- Brand tokens verbatim from the landing page: navy `#0e1e48`, navy-2 `#0e2855`, orange `#fc6e00`, orange-ink `#b84f00`, paper `#f7f7f7`, ink `#222222`, muted `#5b6275`, muted-dark `#c4cbe0`, line `#dddddd`; status extension danger `#b3261e`, ok `#1f7a4d`. Fonts Oswald (500/600/700, uppercase headings/nav/numbers) and Montserrat (400/600/700, body). **`border-radius: 0`, no shadows, no gradients**; primary buttons have the slanted right edge; orange is never text on paper (use orange-ink). **Light theme surfaces (design v0.12):** page `#f8f2e5`, cards/forms `#fdf9f0`, hairlines `#e2d8c3` (warm cream instead of white); printing stays white.
- No real client data in code, tests, fixtures or docs: use invented names such as "Maria Exemplo da Silva".
- **Live lists:** list results refresh every **20 s** and dashboard widgets every **60 s**, only while the tab is visible; an unchanged list answers `204` (Task 5).
- **Backups are ours:** daily, encrypted with `age` before leaving GitHub's runner, stored in the company's Google Drive, 30 daily + 12 monthly. The decryption key never lives in GitHub, Render or Supabase. A last successful backup older than **26 h** shows a banner to everyone.
- **Two test layers (design v0.13, §8.1).** Fast tests (`pytest`, Django test client, services, models) run on every commit and in the pre-commit hook. **Browser journeys** (`tests/e2e/`, marker `e2e`, Playwright against Django's `live_server`) run in CI as their own job and on demand locally. A journey earns its place only for what the test client cannot see (JavaScript, HTMX swaps, drag and drop, several people at once, a phone screen); a rule that a service function can prove stays a fast test. Journeys use invented data only, build it with their own seed function, and **never touch a database that is not local** (guard in `tests/conftest.py`, Task 8).
- Development is not expected to be usable by the team before the phase that delivers each feature (owner decision, 2026-12-03); exit checks are tests, drills and a walkthrough, not adoption targets.

## Review Focus

1. Two simultaneous requests for the same code prefix never get the same code (threads, each with its own PostgreSQL connection).
2. A request without a session, with an expired session or from an account marked inactive goes to `/entrar/`; an HTMX request gets `HX-Redirect` instead of a login form inside a widget; `/health` and `/static/…` never redirect; the 6th wrong password within 15 minutes locks the account.
3. A live region never replaces the list while the user is typing in it, has a form open in it or is dragging a card; an unchanged version answers `204` without rendering.
4. The backup job failing at any step (database unreachable, Drive full, wrong secret) writes no "ok" row, so the banner appears after 26 h; a backup restores into an empty database with identical row counts only with the right `age` key.
5. Code counters past 999 (`PSP-1000`) and a first-ever allocation racing on `get_or_create` do not raise or truncate.
6. Every URL name is declared in the route access table with who may open it; adding a route without declaring it fails the suite. No test run (fast or browser) ever connects to a database whose host is not local.
7. Journeys do not depend on each other or on leftover rows, and break only when behaviour breaks: locators use roles and labels held in one page object per screen, never CSS classes or positions.

---

### Task 1: Django skeleton on PostgreSQL, CI and health

**Files:**
- Create: `requirements.txt`, `requirements-dev.txt`, `pytest.ini`, `.env.example`, `scripts/hooks/pre-commit`, `.github/workflows/tests.yml`, `manage.py`, `config/__init__.py`, `config/settings.py`, `config/settings_test.py`, `config/urls.py`, `config/wsgi.py`, `apps/__init__.py`, `apps/core/{__init__,apps,urls,views}.py`
- Modify: `.gitignore` (add `.venv/`, `staticfiles/`, `.pytest_cache/`, `media/`)
- Test: `tests/core/test_settings.py`, `tests/core/test_health.py`

**Interfaces:**
- Settings from the environment (a local `.env` is loaded in development only, by a few lines in `settings.py`, never committed): `DATABASE_URL` (required), `CRM_SECRET_KEY` (required unless `CRM_DEBUG=1`), `CRM_DEBUG` (default off), `CRM_ALLOWED_HOSTS` (comma list), `CRM_CSRF_TRUSTED_ORIGINS` (comma list). `DATABASES["default"] = dj_database_url.parse(DATABASE_URL, conn_max_age=60, conn_health_checks=True)`; when the host is not local, `OPTIONS["sslmode"] = "require"`.
- `GET /health` → JSON `{"status": "ok", "db": true, "last_backup_age_hours": null}` (backup field filled in Task 7); `503` with `"db": false` when the database is unreachable. No login.
- `config.settings_test` imports `config.settings`, uses `DATABASE_URL` from the environment (local PostgreSQL; in CI the service container), sets fast password hashing and a temp `MEDIA_ROOT` with `FileSystemStorage` (Task 6 switches production storage). `pytest.ini`: `DJANGO_SETTINGS_MODULE = config.settings_test`, `testpaths = tests`.

- [ ] **Step 0: Pick the Python version.** Check the "What Python version can I use with Django?" table in the Django docs and the 6.1.x release notes. Use 3.15 if listed for 6.1, else the newest listed (`py -3.14 -m venv .venv`, or 3.13). Record it in `RUNBOOK.md` (Task 6) and later in Render's `PYTHON_VERSION`.
- [ ] **Step 1: Local PostgreSQL.** Install PostgreSQL (same major version as the Supabase project, see Task 6) on the developer PC with the official Windows installer; create role `crm` and database `crm_dev`; write `.env` with `DATABASE_URL=postgres://crm:<password>@localhost:5432/crm_dev` and `CRM_DEBUG=1`. The test database is created by pytest-django from the same server.
- [ ] **Step 2: Environment and hooks.** Create `.venv`, `requirements.txt` (`Django>=6.1,<6.2`, `psycopg[binary]`, `dj-database-url`, `django-simple-history`, `django-filter`, `django-axes`, `django-storages[s3]`, `whitenoise`, `gunicorn`, `rapidfuzz`, `openpyxl`) and `requirements-dev.txt` (`-r requirements.txt`, `pytest`, `pytest-django`, `factory-boy`); install, then pin exact versions in both files. `django-admin startproject config .`. Add `scripts/hooks/pre-commit` (runs `python -m pytest -q`, blocks the commit on failure) and `git config core.hooksPath scripts/hooks`.
- [ ] **Step 3: Write the failing tests.**

```python
# tests/core/test_settings.py
def test_postgres_engine():
    assert settings.DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"
def test_locale():
    assert settings.LANGUAGE_CODE == "pt-br" and settings.TIME_ZONE == "America/Sao_Paulo" and settings.USE_TZ
def test_no_secret_in_repo():
    # settings.py must not contain a literal secret key or connection string
    text = (settings.BASE_DIR / "config" / "settings.py").read_text(encoding="utf-8")
    assert "postgres://" not in text and "django-insecure" not in text
# tests/core/test_health.py
def test_health_without_backup(client, db):
    r = client.get("/health")
    assert r.status_code == 200 and r.json() == {"status": "ok", "db": True, "last_backup_age_hours": None}
```
- [ ] **Step 4: Run `python -m pytest tests/core -v`.** Expected: FAIL.
- [ ] **Step 5: Implement** the settings above (`INSTALLED_APPS`: `django.contrib.{auth,contenttypes,sessions,messages,staticfiles}`, `simple_history`, `axes`, `apps.core`; `WhiteNoiseMiddleware`; `STATIC_ROOT=BASE_DIR/"staticfiles"`, `STATICFILES_DIRS=[BASE_DIR/"static"]`, `TEMPLATES DIRS=[BASE_DIR/"templates"]`) and `apps/core/views.py::health(request) -> JsonResponse`.
- [ ] **Step 6: CI.** `.github/workflows/tests.yml`: on push and pull request; `services: postgres` (same major version, health-checked); set `DATABASE_URL` to the service; install `requirements-dev.txt`; run `python manage.py check` and `python -m pytest -q`.
- [ ] **Step 7: Run tests → PASS; `python -W error::DeprecationWarning manage.py check` → no issues. Commit** `chore: django skeleton on postgresql, ci and health endpoint` **and push**; confirm the Actions run is green.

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
- [ ] **Step 3: Implement** a private `_allocate(key: str) -> int` inside `transaction.atomic()`: `select_for_update().get_or_create(key=key)`, increment, `save(update_fields=["last_value"])`; catch `IntegrityError` from a racing first insert and retry once (inside a savepoint). Public functions format on top of it.
- [ ] **Step 4: Run tests → PASS. Commit** `feat(core): transactional code allocator`.

---

### Task 3: Brand theme and base template

**Files:**
- Create: `static/css/tokens.css`, `static/css/app.css`, `static/fonts/` (copied woff2 + `fonts.css`), `static/vendor/{htmx.min.js,alpine.min.js,Sortable.min.js}`, `static/img/logo-branca.svg`, `templates/base.html`, `apps/core/context_processors.py`, `templates/core/home_placeholder.html`
- Modify: `config/settings.py` (context processor), `config/urls.py` (route `""` name `painel`)
- Test: `tests/core/test_theme.py`

**Interfaces:**
- Produces `base.html` blocks `title`, `content`, `sidebar_extra`; context processor `nav(request) -> {"area": "comercial"|"posvenda", "nav_items": [NavItem(label, url|None, active: bool)]}` with **two areas**, as in the HTML mockup in `mockup/`: an area switch (**Comercial** / **Pós-venda**) at the top of the sidebar, remembered in the cookie `crm_area` (default: the logged-in member's `last_area` from Task 4, else `comercial`; `?area=posvenda` switches, sets the cookie and saves `member.last_area`). Comercial labels **Painel, Hoje, Prospects, Orçamentos, Leads, Empreendimentos** → url names `painel, hoje, client_list, quote_board, lead_list, site_list`; Pós-venda labels **Painel, Hoje, Clientes, Projetos, Obras** → `pv_painel, pv_hoje, client_list_cli, project_list, obra_list` (most arrive in Phases 1–2). An item whose route does not exist yet has `url=None` and renders as a disabled `<span class="nav__item is-soon">`.
- CSS classes later tasks rely on: `.btn`, `.btn--primary` (slanted right edge via `clip-path`, inset focus ring), `.btn--ghost`, `.card`, `.kpi`, `.kpi__value` (Oswald 700), `.kpi__label`, `.table`, `.chip` with `.chip--alta | --media | --baixa | --ok` (always text + a leading marker), `.eyebrow`, `.stack`, `.row`, `.grid`, `.empty-state`.

- [ ] **Step 1: Vendor assets.** Copy Oswald `latin`/`latin-ext` 500/600/700 and Montserrat 400/600/700 `.woff2` from `C:\Users\Viktra escritorio\viktra-landing\node_modules\@fontsource\{oswald,montserrat}\files\` into `static/fonts/` and write `fonts.css` with `@font-face` + `unicode-range` (`font-display: swap`). In a temp folder run `npm pack htmx.org alpinejs sortablejs`, extract, and copy `htmx.min.js`, `cdn.min.js` (as `alpine.min.js`) and `Sortable.min.js` into `static/vendor/`. Copy `mockup/assets/logo-branca.svg` to `static/img/logo-branca.svg`.
- [ ] **Step 2: Write failing tests:**
  - `test_tokens_present`: `tokens.css` contains every brand/status hex listed in Global Constraints and both font-family variables.
  - `test_style_rules`: `app.css` contains `border-radius: 0` and matches no `box-shadow` or `gradient(`; `base.html`, `app.css`, `tokens.css`, `fonts.css` contain no `http://`/`https://` (except the SVG `xmlns`).
  - `test_all_static_refs_resolve`: every `{% static '…' %}` in `base.html` and every `url(...)` in `fonts.css` is found by `django.contrib.staticfiles.finders.find`.
  - `test_nav_labels(client)` (logged in once Task 4 exists; until then the placeholder view is public): `GET /` → 200 and the body contains the six Comercial labels in order; `GET /?area=posvenda` → the five Pós-venda labels and sets `crm_area`; a later `GET /` keeps Pós-venda; labels without a route render with class `is-soon`.
- [ ] **Step 3: Run `python -m pytest tests/core/test_theme.py -v`** → FAIL.
- [ ] **Step 4: Implement.** `tokens.css` = the landing's `:root` tokens (copy `--c-*`, `--f-*`, `--ls-*` from `viktra-landing/src/styles/global.css` plus `--c-danger:#b3261e; --c-ok:#1f7a4d`). `base.html`: navy left sidebar (logo, area switch, nav, and at the bottom the logged-in name with *Sair* once Task 4 exists), paper content area, `<html lang="pt-br">`, htmx/alpine `defer`. Headings/nav/KPI in Oswald uppercase; body Montserrat 16px.
- [ ] **Step 5: Run tests → PASS; start `python manage.py runserver`, open `/`, confirm the sidebar renders at 1440 px and 390 px (stacked) with correct fonts. Commit** `feat(core): viktra brand theme and base layout`.

---

### Task 4: Login, team members and the Admin profile, actor, audit base

**Files:**
- Create: `apps/core/audit.py`, `apps/core/middleware.py`, `apps/core/accounts.py`, `apps/core/forms.py`, templates `templates/core/{login,change_password,team,team_member_form}.html`, `tests/testapp/{__init__,models,apps}.py` (test-only `Probe` models), `tests/core/factories.py` (`UserFactory`, `TeamMemberFactory`)
- Modify: `apps/core/models.py` (`TeamMember`), `apps/core/views.py`, `apps/core/urls.py`, `config/settings.py` (middleware, auth, axes, sessions), `config/settings_test.py` (add `tests.testapp`)
- Test: `tests/core/test_login.py`, `tests/core/test_team.py`, `tests/core/test_audit.py`

**Interfaces:**
- `TeamMember(user: OneToOneField(User, related_name="member"), name: CharField(unique), last_area: CharField(choices comercial|posvenda, default comercial), active: BooleanField(default=True), must_change_password: BooleanField(default=True))`. The rest of the system (owners, participants, assignees, history) keeps pointing at `TeamMember`; `request.actor` is `request.user.member`.
- Group `Admin` created by a data migration (no per-area groups: everyone uses both areas). `is_admin(member) -> bool`; decorator `admin_required(view)` → 403 page for non-admins.
- `apps/core/accounts.py`: `create_member(*, name: str, username: str, admin: bool = False) -> tuple[TeamMember, str]` returns the member and a **temporary password** (16 random url-safe characters, shown once to the Admin); `reset_password(member) -> str` (new temporary password, `must_change_password=True`, ends the member's sessions); `deactivate(member)` / `reactivate(member)` (inactive → `user.is_active=False`, sessions ended).
- `apps/core/audit.py`:
  - `current_actor: ContextVar[TeamMember | None]`; `get_actor() -> TeamMember | None`; `use_actor(member) -> ContextManager[None]`.
  - `class AuditedModel(models.Model)` (abstract): `created_at`, `updated_at`, `created_by` and `updated_by` (FK `TeamMember`, `null=True`, `on_delete=SET_NULL`, `related_name="+"`); `save()` stamps `created_by` once and `updated_by` always from `get_actor()` and sets `self._history_user = get_actor()`.
  - `audited_history() -> HistoricalRecords` — a **new instance per call**, configured with `history_user_id_field=models.IntegerField(null=True)`, a getter returning the `TeamMember` (or `None`) and a setter storing its pk.
  - `class ArchivableModel(AuditedModel)` (abstract): `archived_at` (DateTime, null), `archived_by` (FK `TeamMember`, null, `SET_NULL`, `related_name="+"`), `archive_reason` (CharField, blank); managers `objects` (only `archived_at IS NULL`) and `all_objects`; `archive(reason: str = "") -> None` (stamps actor and time, `save(update_fields=…)`); `restore() -> None` (clears the three fields); property `is_archived`. Every domain model in later phases inherits it — "Arquivar" replaces delete everywhere.
- Middleware (after `AuthenticationMiddleware` and `AxesMiddleware`): Django's `LoginRequiredMiddleware` with `LOGIN_URL="/entrar/"`; `health`, `login` and static are `login_not_required`. Then `ActorMiddleware`: for an authenticated user with an active `member`, sets `request.actor` and the ContextVar for the request (reset afterwards); a user without an active member is logged out and sent to `/entrar/`; `must_change_password` → redirect to `/senha/` (except `/senha/`, `/sair/`). **HTMX requests** (`HX-Request: true`) that would be redirected get `204` with header `HX-Redirect: <target>` so the login replaces the whole page instead of appearing inside a widget.
- Security settings: `django-axes` (`AXES_FAILURE_LIMIT = 5`, `AXES_COOLOFF_TIME = timedelta(minutes=15)`, lock by username + IP, `AXES_IPWARE_PROXY_COUNT = 1` for Render's proxy); `AUTH_PASSWORD_VALIDATORS` with `MinimumLengthValidator(min_length=10)` and `CommonPasswordValidator`; `SESSION_COOKIE_AGE = 12 h` unless "Manter conectado neste aparelho" is ticked (then 30 days, via `request.session.set_expiry`).
- URLs: `entrar/` (`login`; Portuguese form with *Manter conectado neste aparelho*; a locked account shows "Muitas tentativas. Tente de novo em 15 minutos."), `sair/` (POST), `senha/` (change password; clears `must_change_password`), `equipe/` (Admin: list, *+ Nova pessoa* → shows the temporary password once, *Redefinir senha*, *Desativar/Reativar*, Admin flag). `python manage.py create_first_admin --name … --username …` prints a temporary password (first deploy has no accounts).

- [ ] **Step 1: Write failing tests:** login — `test_anonymous_redirects_to_login` (302 → `/entrar/?next=/`); `test_htmx_anonymous_gets_hx_redirect` (204 + `HX-Redirect`, no form in the body); `test_health_and_login_page_need_no_login`; `test_login_then_page_sets_actor`; `test_must_change_password_forces_password_page`; `test_inactive_member_cannot_log_in_and_existing_session_ends`; `test_sixth_wrong_password_locks_for_15_minutes` (correct password refused while locked, accepted after the cool-off via a mocked clock); `test_remember_me_session_lasts_30_days_else_12_hours`; `test_actor_reset_after_request`. Team — `test_admin_creates_member_with_temporary_password` (password works once, then forces a change); `test_reset_password_ends_sessions`; `test_non_admin_gets_403_on_team_pages`; `test_create_first_admin_command`; `test_every_member_reaches_both_areas` (a non-admin opens Comercial and Pós-venda pages); `test_login_opens_last_area` (switch to Pós-venda, log out and in → `pv_painel`). Audit — `test_stamps_created_and_updated_by` (`Probe` saved inside `use_actor(a)`, updated inside `use_actor(b)`); `test_history_records_actor`; `test_no_actor_leaves_fields_null`; `test_archive_hides_from_objects_and_restore_brings_back` (`ArchivedProbe` archived with reason "duplicado" → absent from `objects`, present in `all_objects`, `archived_by == a`; `restore()` → back, fields cleared, two history rows).
- [ ] **Step 2: Run `python -m pytest tests/core/test_login.py tests/core/test_team.py tests/core/test_audit.py -v`** → FAIL.
- [ ] **Step 3: Implement** the interfaces above. Templates extend `base.html` (login uses a minimal variant without the sidebar).
- [ ] **Step 4: Run the whole suite `python -m pytest -v` → PASS. Commit** `feat(core): login, team members and admin profile, actor and audited base model`.

---

### Task 5: Live lists (data version and live regions)

**Files:**
- Create: `apps/core/live.py`, `apps/core/templatetags/live.py`, `static/js/live.js`, `templates/core/_live_region.html`
- Modify: `apps/core/models.py` (`DataVersion`), migration, `templates/base.html` (load `live.js`)
- Test: `tests/core/test_live.py`

**Interfaces:**
- `DataVersion(id=1, value: BigIntegerField)` — one row. `bump_version() -> None` runs `UPDATE … SET value = value + 1` through `transaction.on_commit` for every save, archive and restore of an `AuditedModel` subclass (connected in `CoreConfig.ready()` with `post_save`/`post_delete`), so a rolled-back write never bumps it. `current_version() -> int`.
- `live_response(request, template: str, context: dict) -> HttpResponse` — if the request carries `v` equal to `current_version()`, returns `HttpResponse(status=204)` without building the context's querysets (context values may be callables, evaluated only when rendering); otherwise renders the template with the current version in `data-version`.
- Template tag `{% live_region url interval=20 include="#filtros" %}…{% endlive_region %}` renders a wrapper `<div class="live" data-version="…" hx-get="{url}" hx-trigger="every {interval}s [liveReady(this)], visibilitychange[document.visibilityState==='visible'] from:document" hx-vals="js:{v: liveVersion(this)}" hx-include="{include}" hx-swap="outerHTML">`. `interval` is **20** for lists and **60** for dashboard widgets.
- `static/js/live.js`: `liveReady(el)` is false when `document.visibilityState !== "visible"`, the focused element is inside `el`, a `<details open>`, `<dialog open>` or `[data-live-pause]` element is inside `el`, or `document.body.dataset.dragging === "1"` (set by the kanban while dragging); `liveVersion(el)` returns `el.dataset.version`.

- [ ] **Step 1: Write failing tests:** `test_version_bumps_after_commit_only` (a save inside a rolled-back `atomic()` does not change the value); `test_archive_and_restore_bump`; `test_unchanged_version_returns_204_without_querying_context` (callable context not called; `django_assert_max_num_queries(1)`); `test_changed_version_renders_with_new_data_version`; `test_live_region_tag_output` (interval, `hx-include`, visibility condition present); `test_live_js_conditions` (a small Node-free check: the JS file contains the four pause conditions — keep it a string test, no browser in CI).
- [ ] **Step 2: Run `python -m pytest tests/core/test_live.py -v`** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests → PASS; manual check with two browsers logged in as two people on a demo list page: a change in one shows in the other within ~20 s; typing in the other's filter box is never interrupted; a hidden tab makes no requests (browser network panel). (Task 8 journey J0.3 later automates all but the hidden-tab check, which stays manual.) Commit** `feat(core): live list regions with data version`.

---

### Task 6: Hosting on Render + Supabase, file storage, security settings, runbook

**Files:**
- Create: `render.yaml`, `RUNBOOK.md`, `apps/core/storage.py` (if a subclass is needed)
- Modify: `config/settings.py` (production security, storage), `.env.example`
- Test: `tests/core/test_deploy_settings.py`

**Interfaces:**
- Production settings when `CRM_DEBUG` is off: `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`, `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_HSTS_SECONDS = 31536000` (start at 3600 for the first week), `SECURE_CONTENT_TYPE_NOSNIFF`, `X_FRAME_OPTIONS = "DENY"`, `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` from the environment (Render's `*.onrender.com` name, plus `crm.<domain>` if configured).
- Storage: `STORAGES["default"]` = `storages.backends.s3.S3Storage` with Supabase Storage's S3 endpoint (`https://<project-ref>.supabase.co/storage/v1/s3`), region from the project, bucket `crm-files` (**private**), `querystring_auth=True`, `default_acl=None`, `file_overwrite=False`; credentials from `CRM_S3_ACCESS_KEY_ID` / `CRM_S3_SECRET_ACCESS_KEY` / `CRM_S3_ENDPOINT` / `CRM_S3_REGION`. Files are always served through a logged-in Django view (Phase 1 Task 13), never by a public link. `STORAGES["staticfiles"]` = whitenoise `CompressedManifestStaticFilesStorage`.
- `render.yaml` (Blueprint): one web service, `runtime: python`, `region: virginia`, `plan: free`, `buildCommand: pip install -r requirements.txt && python manage.py collectstatic --noinput`, `startCommand: python manage.py migrate --noinput && gunicorn config.wsgi --workers 2 --timeout 60`, `healthCheckPath: /health`, env vars `PYTHON_VERSION` (Task 1), `CRM_SECRET_KEY` (`generateValue: true`), and `sync: false` for `DATABASE_URL`, `CRM_ALLOWED_HOSTS`, `CRM_CSRF_TRUSTED_ORIGINS` and the four `CRM_S3_*`. Auto-deploy only **after CI checks pass**.

- [ ] **Step 1: Owner creates the accounts** (the developer does not type the owner's passwords): a **Supabase** project in **East US (North Virginia)**, free plan (note its PostgreSQL major version for Task 1), a private Storage bucket `crm-files` and S3 access keys; a **Render** account connected to the GitHub organization. The developer copies the **session pooler** connection string (IPv4) into Render's `DATABASE_URL` with `?sslmode=require`.
- [ ] **Step 2: Write failing tests:** `test_check_deploy_is_clean` (`call_command("check", "--deploy", fail_level="WARNING")` with production-like env vars set in the test) ; `test_default_storage_is_s3_in_production_settings` (settings module reloaded with `CRM_DEBUG` off); `test_render_yaml_has_no_secret_values` (every secret var is `sync: false` or `generateValue`); `test_health_returns_503_when_db_down` (patched connection).
- [ ] **Step 3: Run `python -m pytest tests/core/test_deploy_settings.py -v`** → FAIL. **Step 4: Implement.**
- [ ] **Step 5: Deploy.** Push; create the Render service from `render.yaml`; fill the `sync: false` values in Render; wait for the deploy; run `python manage.py create_first_admin` from Render's shell (Starter) or locally with `DATABASE_URL` pointing at Supabase (free plan; delete the local copy of the URL afterwards). Verify: `https://<service>.onrender.com/health` returns `{"status":"ok",…}`; `/` redirects to `/entrar/`; log in from a phone on mobile data; an uploaded test file lands in the private bucket and is not reachable without login.
- [ ] **Step 6 (optional): Custom domain.** In Render add `crm.<domain>`; at **Hostnet**'s DNS panel create the CNAME Render shows; add the name to `CRM_ALLOWED_HOSTS` / `CRM_CSRF_TRUSTED_ORIGINS`.
- [ ] **Step 7: `RUNBOOK.md`** (English, ≤ 100 lines): Python version and why; local setup (PostgreSQL, `.env`, venv); where everything lives (GitHub, Render, Supabase, Google Drive) and who owns each account; deploy = push to `main` with green tests; rollback in Render; creating accounts and resetting passwords; what the backup banner means; restore drill steps (Task 7); the free plans' limits (Render sleep, Supabase 500 MB and 7-day pause) and when to upgrade; never commit secrets — the repository is public.
- [ ] **Step 8: Run the full suite → PASS. Commit** `feat(ops): render + supabase deploy, private file storage and security settings`.

---

### Task 7: Our own backup (encrypted, Google Drive), status banner and restore drill

**Files:**
- In this repository — create: `apps/core/backup_status.py`, `templates/core/_backup_banner.html`, `scripts/backup/backup.sh`, `scripts/backup/restore.sh`; modify: `apps/core/models.py` (`BackupRun`), migration, `apps/core/views.py` (health), `apps/core/context_processors.py`, `templates/base.html`
- In the **private** repository `Viktra-Engenharia/viktra-crm-backup` (created by the owner) — create: `.github/workflows/backup.yml` (checks out `scripts/backup/` from the public repository at run time, so the logic stays reviewed and tested here)
- Test: `tests/core/test_backup_status.py`, `tests/ops/test_backup_scripts.py`

**Interfaces:**
- `BackupRun(started_at, finished_at, ok: bool, db_bytes: BigInteger, files_count: int, detail: CharField(blank))` — written **only by the backup job** (database role `crm_backup`: read access to every table, `INSERT` on `core_backuprun` only; created by a migration-free SQL snippet in `RUNBOOK.md`, run once by the owner in Supabase's SQL editor).
- `last_backup_info(now: datetime | None = None) -> {"age_hours": float | None, "ok": bool | None}` (newest `ok=True` row); `/health` adds `last_backup_age_hours`.
- Context processor `backup_warning(request) -> {"backup_warning": str | None}`: Portuguese text when there is no successful backup or the newest is older than **26 h** (e.g. `"Último backup há 31 horas. Avise o responsável pelo sistema."`); `base.html` shows it as a full-width danger banner on every page.
- `scripts/backup/backup.sh` (bash, `set -euo pipefail`), env: `DATABASE_URL` (the `crm_backup` role), `S3_*` (read-only Storage keys), `AGE_RECIPIENT` (public key), `RCLONE_CONFIG` contents for the Drive remote, `DRIVE_PATH`. Steps: `pg_dump --format=custom --no-owner` → `rclone copy` of the bucket → `tar` both → `age -r "$AGE_RECIPIENT"` → `rclone copyto` to `DRIVE_PATH/diario/crm-YYYY-MM-DD.tar.age` (on the 1st of the month also `DRIVE_PATH/mensal/`) → delete daily copies beyond 30 and monthly beyond 12 → on success only, `psql` inserts the `BackupRun` row. Never echoes secrets; nothing unencrypted leaves the runner.
- `scripts/backup/restore.sh <file.tar.age> <age-key-file> <target DATABASE_URL> [<files dir>]`: decrypts, refuses a target database that already has tables, `pg_restore --no-owner`, extracts the files, prints row counts per table.
- `.github/workflows/backup.yml`: `schedule: cron "0 6 * * *"` (03:00 Brasília) + `workflow_dispatch`; installs the PostgreSQL client (same major as Supabase), `rclone`, `age`; runs `backup.sh` with the secrets above from the private repository's **Actions secrets**. GitHub e-mails the owner when it fails.

- [ ] **Step 1: Write failing tests:** status — `test_no_backup_shows_banner`; `test_fresh_backup_hides_banner`; `test_27_hour_old_backup_shows_banner` (via `now`); `test_failed_rows_are_ignored` (an `ok=False` row newer than an old ok row → banner); `test_health_reports_backup_age`. Scripts (`tests/ops`, run in CI where `pg_dump`, `age` and `rclone` are installed; skipped locally when missing) — `test_roundtrip_against_ci_postgres` (seed rows, run `backup.sh` with a local rclone remote pointing at a temp dir and a throwaway age key, run `restore.sh` into a second empty database, compare row counts); `test_backup_file_is_encrypted` (archive does not start with a tar or PostgreSQL header); `test_wrong_key_fails_and_target_untouched`; `test_restore_refuses_non_empty_target`; `test_retention_keeps_30_daily_and_12_monthly` (fake dated files); `test_failure_writes_no_ok_row` (unreachable database → exit ≠ 0, no row).
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement**; add `age`, `rclone` and the PostgreSQL client to the CI workflow so `tests/ops` runs there.
- [ ] **Step 4: Set up the real job (owner + developer).** Owner: create the private repository; generate the key pair with `age-keygen`, store the **private key** in the password manager and on paper, give the developer only the public key (`AGE_RECIPIENT`); authorize `rclone` for the company's Google account on the developer PC and paste the resulting config into the secret `RCLONE_CONFIG`; run the `crm_backup` role snippet in Supabase. Developer: add the workflow and the remaining secrets; run it once with *Run workflow*; confirm the file in Drive and that the banner disappears.
- [ ] **Step 5: Restore drill (go-live gate).** Download the newest copy from Drive; run `restore.sh` with the private key into a fresh database (a second free Supabase project or the local PostgreSQL); start `runserver` against it; log in and open a few pages; record the date and row counts in `RUNBOOK.md`. Repeat every 3 months.
- [ ] **Step 6: Run the full suite → PASS. Commit** `feat(ops): encrypted daily backup to google drive, status banner and restore drill`.

---

### Task 8: Browser-journey test harness (run it right after Task 5)

Numbered last so the cross-references above stay valid; do it **before Task 6**, so the first deploy is already gated by it.

**Files:**
- Create: `tests/conftest.py` (database guard), `tests/e2e/{__init__,conftest,seeds,urls}.py`, `tests/e2e/pages/{__init__,shell,login,team,probe}.py`, `tests/e2e/JOURNEYS.md`, `tests/e2e/README.md`, `tests/e2e/test_j0_onboarding.py`, `tests/e2e/test_j0_session_in_live_region.py`, `tests/e2e/test_j0_live_region_behaviour.py`, `tests/core/test_route_access.py`, `tests/testapp/{views,templates/probe_list.html}`
- Modify: `requirements-dev.txt` (`pytest-playwright`, pinned), `pytest.ini`, `.github/workflows/tests.yml`, `.gitignore` (`e2e-artifacts/`)

**Interfaces:**
- `pytest.ini`: markers `e2e`, `comercial`, `posvenda`; `addopts = -m "not e2e" --tracing=retain-on-failure --output=e2e-artifacts/raw`. So plain `python -m pytest` and the pre-commit hook stay fast; journeys run with `python -m pytest -m e2e`. The pre-commit hook keeps calling `python -m pytest -q`.
- `tests/conftest.py`: a session-start check that aborts the run when `DATABASES["default"]["HOST"]` is not `localhost`, `127.0.0.1` or `::1` (CI's PostgreSQL service is `localhost`). Applies to **every** test, not only journeys, because pytest-django creates a `test_…` database on whatever server `DATABASE_URL` names. There is no override flag.
- `tests/e2e/conftest.py`: sets `DJANGO_ALLOW_ASYNC_UNSAFE=true` (Playwright's sync API runs an event loop in the test thread, and Django refuses ORM calls there otherwise); fixture `urls` points `settings.ROOT_URLCONF` at `tests.e2e.urls` (the real `config.urls` plus a test-only **probe** page with a live region, backed by `tests/testapp`); fixture `as_member(member) -> Page` returns a **new browser context** (so two people never share cookies) already signed in by copying a Django session cookie (`Client().force_login(user, backend="django.contrib.auth.backends.ModelBackend")`, then `context.add_cookies` for `live_server.url`); `login_via_ui(page, username, password)` is used only by the journey that tests the login form itself; `shot(page, name)` saves `e2e-artifacts/<test>/NN-name.png` (numbered per test, full page) after assertions pass. Screenshots show invented data only and are never committed.
- `tests/e2e/seeds.py`: `FIXTURE_PASSWORD` (invented, test-only) and **one function per scenario** that builds its own rows with the Task 4 factories and returns a frozen dataclass of what the journey needs (`Team(admin, equipe_a, equipe_b)`, …). The database is flushed after each journey (pytest-django `live_server` is transactional), so journeys neither share nor leave rows behind. Later phases add `seed_lead_with_quote()`, `seed_won_project(tipo)`, … next to it.
- Page objects (`tests/e2e/pages/*.py`): one class per screen, methods named after what a person does (`TeamPage.create_member(name, username) -> str` returns the temporary password shown on screen). Locators are `get_by_role` / `get_by_label` / `get_by_text` with the Portuguese label written **once**, here; no CSS classes, no `nth`. When a label or layout changes, only the page object changes.
- `tests/core/test_route_access.py` (fast, Django test client, no browser): `ROUTE_ACCESS = {"login": "public", "health": "public", "painel": "member", "team": "admin", …}` keyed by URL name. `test_every_named_route_is_declared` walks `get_resolver()` and fails with "declare who may open `<name>`" for any named route missing from the table (Django's own admin and static routes excluded). `test_route_access_matrix` requests each parameterless route as anonymous, Equipe and Admin and compares with the table: `public` → 200 for everyone; `member` → anonymous `302` to `/entrar/`, Equipe and Admin `200`; `admin` → anonymous `302`, Equipe `403`, Admin `200`. A route that needs arguments declares a small `kwargs` factory in the table.

**Journeys** (each one a file, registered in `tests/e2e/JOURNEYS.md` with its roles and the spec it protects):
- **J0.1 Onboarding, two people.** Admin opens *Equipe*, adds a person and reads the temporary password; the new person, in a **second browser context**, signs in with it, is sent to *Senha*, chooses a new one and lands on the Painel in Comercial; Admin deactivates the person; the new person's next click goes to `/entrar/`. Shots: `01-admin-sees-temporary-password`, `02-forced-password-change`, `03-first-painel`, `04-after-deactivation`.
- **J0.2 Session ends inside a live region.** Signed-in person on the probe page; the session is deleted on the server; the clock advances 21 s (`page.clock.install()` before load, then `page.clock.fast_forward(21_000)`); the **whole page** goes to `/entrar/` and no login form is drawn inside the widget (the `HX-Redirect` rule of Task 4, which only a browser can prove).
- **J0.3 Live region behaviour (replaces the manual check in Task 5 step 4).** Two people on the probe list: a change made by A shows in B after 21 s of fast-forwarded time; an unchanged list answers `204` and the existing DOM node survives (an expando set on it is still there); with focus in an input **inside** the region, or a `<details>` open, or `body[data-dragging="1"]`, the region is not replaced.

- [ ] **Step 1: Write the failing tests** — `test_route_access.py` (with a table that omits one route, to see the "declare who may open" failure), the three journeys and the database guard (`test_guard_refuses_remote_host` calling the guard function with a fake settings dict).
- [ ] **Step 2: Install and run.** `pip install pytest-playwright` (pin the version in `requirements-dev.txt`), `python -m playwright install chromium`, then `python -m pytest -m e2e -v` → FAIL (page objects and probe not written). Open one failing run's trace once (`python -m playwright show-trace e2e-artifacts/raw/<test>/trace.zip`) so you know where it lives.
- [ ] **Step 3: Implement** the harness, page objects and probe view. Check once that `live_server` serves `/static/` (HTMX and `live.js` must load); if it does not, add `django.contrib.staticfiles` handling through pytest-django's `live_server_class` or a `StaticLiveServerTestCase`-style fixture. Verify the exact `page.clock` calls against the installed Playwright version.
- [ ] **Step 4: CI.** In `.github/workflows/tests.yml` keep the existing job as `unit` and add a parallel job `journeys` (same PostgreSQL service): `playwright install --with-deps chromium`, `python -m pytest -m e2e -q`, then `actions/upload-artifact` of `e2e-artifacts/` with `if: always()` and 7-day retention. **No automatic reruns** (they hide flaky tests; fix or delete the journey instead). Render's "auto-deploy after CI checks pass" must list both jobs.
- [ ] **Step 5: `tests/e2e/JOURNEYS.md` and `tests/e2e/README.md`.** `JOURNEYS.md` is a table: id · journey in one sentence · roles · phase · the design-doc section it protects · status (`written` / `waiting for spec`). It already lists the Phase 1 journeys (plan Task 20) and Phase 2 as `waiting for spec`; when a spec section changes, this table says which journeys to touch. `README.md` (≤ 60 lines): how to run all journeys, one journey (`-k j0_onboarding`), headed (`--headed --slowmo 300`), step through (`PWDEBUG=1`), open a trace, where screenshots land, the rule "a journey earns its place only for what the test client cannot see", and the rule "label or layout change → update the page object in the same commit".
- [ ] **Step 6: Run `python -m pytest -q` (fast, journeys excluded) and `python -m pytest -m e2e -q` → both PASS. Commit** `test(e2e): browser journey harness, route access table and first journeys`.

---

## Phase 0 exit check
`python -m pytest` green locally and in GitHub Actions · the app answers at the Render URL over HTTPS, every page asks for a login, and a phone on mobile data can log in · the 6th wrong password locks the account · two logged-in browsers see each other's changes within ~20 s · the backup job has run on schedule at least once, the file in Drive is encrypted, and the restore drill from it passed · the `age` private key is stored outside GitHub, Render and Supabase · no secret appears anywhere in the public repository (`git log -p | grep -i -E "postgres://|secret|password="` finds only placeholders and the invented test-fixture password) · the browser-journey job is green in GitHub Actions and Render deploys only after both jobs pass · `git log` shows one commit per task, all pushed.
