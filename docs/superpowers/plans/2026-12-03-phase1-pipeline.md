# Phase 1 — Comercial: Leads, Prospects, Orçamentos, Meeting History and Dashboard v1 Implementation Plan

> **Superseded on 2026-12-17** by `2026-12-17-desenvolvimento-e-deploy.md`. Do not execute; kept for reference.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the lead spreadsheets with the **Comercial** area of the CRM: **leads** that become prospects (and then disappear), prospects with responsáveis, duplicate warnings and the "Já é cliente" mark; empreendimentos (sites); **orçamentos** with value, a link to the document in the company's Drive, prioridade and temperatura (kanban + list); the **Leads** screen (leads + prospects congelados / perdidos); contact log; **meeting history per client** (CEO request); the **Hoje** list, the attention engine and the comercial **Dashboard v1**.

**Architecture:** Four Django apps on the Phase 0 skeleton — `catalogs` (lists), `crm` (leads, clients, quotes, interactions, meetings, tasks, timeline), `sites` (Site = Empreendimento/Obra; `Project` arrives in Phase 2) and `dashboard` (Hoje, attention rules, widget queries and views). Business rules live in service modules (`quotes.py`, `meetings.py`, `duplicates.py`, `leads.py`), views stay thin. Each dashboard widget is its own HTMX partial.

**Tech Stack:** Django ≥ 6.1, PostgreSQL (Supabase; full-text search with `unaccent` + `portuguese`), django-storages (attachments in Supabase Storage), django-simple-history, django-filter, rapidfuzz, openpyxl (import task only), pytest, pytest-django, factory-boy; HTMX, Alpine.js, SortableJS (vendored in Phase 0).

**Spec:** `docs/system-design.md` v0.9 (§0.3 decisions, §2.1 live lists, §3.1 codes, §3.2 model, §3.6 Meeting history, §4 Dashboard, §7 UI) and the glossary `mockup/GLOSSARIO.md` (every domain word). Prerequisite: Phase 0 plan complete (`docs/superpowers/plans/2026-12-03-phase0-foundations.md`).

## Global Constraints

- Everything in the Phase 0 plan's Global Constraints still applies (English code, **Portuguese UI text**, `pt-br`/`America/Sao_Paulo`, PostgreSQL, vendored assets, brand tokens, no rounded corners/shadows/gradients, no real client data, **no secrets in the public repository**, **login required on every page**).
- **Vocabulary from `mockup/GLOSSARIO.md`:** Lead = `Lead`; Prospect/Cliente = `Client`; Empreendimento/Obra = `Site`; Orçamento = `Quote` (value + Drive link; **no versions**, design v0.10); Projeto = `Project` (Phase 2). The words "Oportunidade", "Deal", "Proposta Comercial" and "Leads futuros" appear nowhere in code or UI.
- Codes (never typed, never reused): `LEAD-###` at lead capture, `PSP-###` at client creation (from a lead or direct), `CLI-###` at the first won orçamento (`promote_to_client()` — Phase 2 calls it), `EMP-###` at site creation (`OBR-###` added in Phase 2), `ORC-###` quotes, sub-records `ORC-203/I12` (interaction), `CLI-058/M3` or `PSP-142/M1` (meeting). A meeting's code is **immutable** even if the client is promoted later.
- **Lead → Prospect: the lead disappears.** A converted lead (`converted_at` set) is excluded from every manager, list, count, Hoje item and alert; only the `Client` remains, showing "veio do LEAD-…". This is the opposite of the next rule.
- **Converted records never leave the commercial lists:** a client with `code_client` stays in Prospects with the chip **"Já é cliente"**, and its quote cards/pages show the banner *"Já é cliente desde dd/mm/aaaa. Não é o primeiro contato."* A new orçamento for a client reuses the same `Client`.
- Weeks run **Monday–Sunday** in `America/Sao_Paulo`; "today" is `timezone.localdate()`; functions take `today`/`now` parameters so tests control the clock.
- **Every dashboard number is a link** to the filtered list behind it; every widget is a separate HTMX partial and a **live region** (Phase 0 Task 5, `interval=60`); a **Todos / Meus** switch (`?escopo=meus|todos`, "meus" = the logged-in person, `request.actor`). Queries are live ORM aggregations — no cache.
- **Live lists (owner request, v0.9):** the results of every list page in this plan — Prospects (Task 6), Empreendimentos (Task 7), the Orçamentos board and list (Task 10), the three Leads tabs (Task 11), Reuniões (Task 13) and Hoje (Task 15) — sit inside `{% live_region … interval=20 include="#filtros" %}` and their partial views return `live_response(...)`. Filters and forms stay **outside** the region. Each of those tasks adds one test `test_<list>_is_live_region` (the partial answers `204` for the current version and re-renders after a change). The kanban sets `document.body.dataset.dragging` while a card is being dragged.
- Quote rules: an **open** quote created in the UI must have a next-contact date; `ganha` is reserved for Phase 2 and no Phase 1 code may set it; **congelada requires `resume_on`**; **perdida requires `loss_class`** (one of `LOSS_CLASSES`), `resume_on` optional; the site is optional in Phase 1 (required to win, Phase 2) and must belong to the quote's client.
- **Nothing is deleted:** every model inherits `ArchivableModel` (Phase 0); every list has an *Arquivados* filter (`arquivados=ocultar|so|todos`, default `ocultar`) and every detail page an *Arquivar / Desarquivar* action. Archived records never appear in Hoje, the dashboard or alerts. LGPD anonymize is the only destructive path.
- **Filters combine with AND.**
- Phones are **not unique**; duplicates warn, never block. CPF/CNPJ is unique when present; an invalid check digit warns but saves.
- Attention statuses, prioridade and temperatura are always written in words (e.g. "Follow-up atrasado há 3 dias", "Alta"), never by colour alone.
- **Browser journeys follow the Phase 0 harness (Task 8, design §8.1).** Screens keep their visible labels stable; when a label or layout does change, the screen's page object under `tests/e2e/pages/` changes in the same commit. Journeys are listed in Task 20. **Every new URL name must be added to `ROUTE_ACCESS` in `tests/core/test_route_access.py`** (public / member / admin) in the task that creates the route, or the suite fails.
- No AI features, no audio recording, no calendar sync.
- The team is **not** expected to run the business on this build (owner decision, 2026-12-03): winning, clients, projects and metas arrive in Phase 2. Do not add stop-gap "mark as won" flows; the dashboard shows those widgets' empty states until then.
- Screen labels and the **Comercial** nav follow the HTML mockup in `mockup/` (Painel · Hoje · Prospects · Orçamentos · Leads · Empreendimentos).

## Review Focus

1. A lead with **only a name** (no phone, document, address, origin) can be created, shows up in Hoje, becomes a prospect, gets a quote, and the quote shows up in Hoje.
2. Two different clients sharing one phone number: creating the second warns and succeeds; the duplicate count on the dashboard increments.
3. Date boundaries: Sunday 23:30 local belongs to that week (not next Monday's); a quote due "today" is in Hoje at 23:30 local although it is already tomorrow in UTC; month rollover Dec → Jan; a prospect in Congelados whose earliest `resume_on` is today counts as "Já está na hora".
4. Meeting notes with accents, emoji and 50,000 characters save and are searchable (`reuniao` finds `reunião`, `telha` finds `telhado`); a query made only of punctuation returns an empty result, not a 500.
5. A kanban drop that arrives after someone edited the same quote changes only `stage`/`stage_position` and never overwrites other fields (same for `log_contact` and `set_document`).

---

### Task 1: Catalogs app and configuration page

**Files:**
- Create: `apps/catalogs/{__init__,apps,models,views,urls}.py`, migrations (schema + seed), `templates/catalogs/origins.html`, `templates/catalogs/settings_home.html`
- Modify: `config/settings.py`, `config/urls.py`
- Test: `tests/catalogs/test_catalogs.py`

**Interfaces:**
- Produces models: `Origin(name: unique, active: bool)`, `Sector(name: unique, order: int)`, `ServiceType(sector: FK Sector, name, order)` (unique together `(sector, name)`), `Activity(name: unique, order: int)`.
- Seed data migration: Origins *Indicação, Base de clientes, Instalação, Evento, Instagram, Site, Outros*; Sectors/ServiceTypes **Solar** (On-Grid, Off-Grid, Híbrido), **Elétrica** (Elétrico, Carregador), **Hidráulica** (Bomba), **Climatização** (Ar Condicionado, Boiler), **Automação** (Automação), **Piscina** (Piscina); Activities *Implantação, Expansão, Reforma, Adequação, Substituição, Manutenção*.
- URLs: `configuracoes/` (name `settings_home`, links to Equipe, Origens, Limiares), `configuracoes/origens/` (name `origin_list`: list, add, toggle active).

- [ ] **Step 1: Write failing tests:** `test_seed_service_types` (Solar → exactly {On-Grid, Off-Grid, Híbrido}; Climatização → {Ar Condicionado, Boiler}; no ServiceType named "Manutenção"); `test_seed_origins_and_activities`; `test_origin_add_and_toggle(client)` (POST adds "Feira"; POST toggle sets `active=False`; inactive origins are excluded from `Origin.objects.active()` — provide that queryset method); `test_settings_home_links`.
- [ ] **Step 2: Run `python -m pytest tests/catalogs -v`** → FAIL.
- [ ] **Step 3: Implement** the models, a seed data migration (`RunPython`, idempotent), the two views and templates extending `base.html`; add "Configurações" link at the bottom of the sidebar.
- [ ] **Step 4: Run tests → PASS. Commit** `feat(catalogs): origins, sectors, service types, activities`.

---

### Task 2: Normalizers (phone, document, name)

**Files:**
- Create: `apps/crm/__init__.py`, `apps/crm/apps.py`, `apps/crm/normalize.py`
- Test: `tests/crm/test_normalize.py`

**Interfaces — all in `apps/crm/normalize.py`, pure functions:**
- `normalize_phone(raw: str) -> str` — digits only, drops a leading `+55`/`55` when more than 11 digits, drops a leading `0`; returns `""` if fewer than 10 digits remain.
- `split_phones(raw: str) -> list[str]` — splits on newline, `/`, `;`, `,` and returns the non-empty normalized numbers in order.
- `format_phone(norm: str) -> str` — `"16992203030"` → `"(16) 99220-3030"`; 10 digits → `"(16) 3371-1234"`; anything else returned unchanged.
- `normalize_document(raw: str) -> str` — digits only.
- `is_valid_document(digits: str) -> bool` — CPF (11) or CNPJ (14) check digits; rejects all-same-digit values.
- `normalize_name(raw: str) -> str` — lowercase, accents stripped, whitespace collapsed.

- [ ] **Step 1: Write failing tests (parametrized):** `"(16) 99220-3030"`, `"+55 16 99220-3030"`, `"016 99220 3030"` → `"16992203030"`; `"(16) 3371-1234"` → `"1633711234"`; `"3030"` → `""`; `split_phones("16 99111-9080\n16 98177-0107")` → two numbers; `format_phone` both shapes; `is_valid_document("52998224725")` True (public test CPF), `"11111111111"` False, `"11444777000161"` True (valid CNPJ), `"12345678901"` False; `normalize_name("  José  da  SILVA ")` → `"jose da silva"`.
- [ ] **Step 2: Run `python -m pytest tests/crm/test_normalize.py -v`** → FAIL.
- [ ] **Step 3: Implement** with `unicodedata` NFKD for accents; no third-party libs.
- [ ] **Step 4: Run tests → PASS. Commit** `feat(crm): phone, document and name normalizers`.

---

### Task 3: Client and Responsible models

**Files:**
- Create: `apps/crm/models.py` (`Client`, `Responsible`), `apps/crm/choices.py`, migration
- Modify: `config/settings.py` (INSTALLED_APPS)
- Test: `tests/crm/test_client_models.py`, `tests/crm/factories.py` (`ClientFactory`, `ResponsibleFactory`, `TeamMemberFactory`)

**Interfaces:**
- `apps/crm/choices.py` (used by later tasks): `STAGES` (`novo` Novo, `contato_feito` Contato feito, `visita_tecnica` Visita técnica, `orcamento_enviado` Orçamento enviado, `negociacao` Negociação), `PRIORITIES` (`alta` Alta, `media` Média, `baixa` Baixa), `TEMPERATURES` (`quente` Quente, `morno` Morno, `frio` Frio), `LOSS_CLASSES` (`preco` Preço, `concorrente` Escolheu concorrente, `desistiu` Desistiu do serviço, `sem_retorno` Sem retorno do cliente, `sem_viabilidade` Sem viabilidade técnica, `financiamento` Financiamento negado, `outro` Outro) — all `TextChoices`.
- `Client(ArchivableModel)`: `code_prospect` (unique, set on first save via `next_code("PSP")`), `code_client` (unique, null), `became_client_at` (DateTime, null), `from_lead` (CharField, blank: the `LEAD-###` it came from), `name`, `kind` (`PF`/`PJ`, default `PF`), `cpf_cnpj` (digits only, `blank=True`), `email`, `notes`, `origin` (FK `catalogs.Origin`, null). Constraint: unique `cpf_cnpj` when non-empty and `archived_at IS NULL`. Managers from `ArchivableModel` (`objects` live only, `all_objects`); `Client.objects.by_code(code) -> Client` matches either code, raising `DoesNotExist`. Properties: `is_client` (the "Já é cliente" mark), `display_code` (`code_client or code_prospect`), `document_valid` (bool via `is_valid_document`), `primary_responsible`. Methods: `promote_to_client() -> str` (idempotent; allocates `next_code("CLI")`, sets `became_client_at`); `restore()` overrides the base to refuse (raise `ValidationError`) when a live client now holds the same document. `history = audited_history()`.
- `Responsible(AuditedModel)`: `client` FK (related `responsibles`), `name`, `role` (e.g. "Proprietário"), `order` (1 = principal, 2 = secundário…; unique with `client`), `phone`, `phone2`, `email`, plus computed `phone_norm`, `phone2_norm` on save.

- [ ] **Step 1: Write failing tests:** `test_code_assigned_on_create` (`PSP-001`, then `PSP-002`); `test_promote_is_idempotent` (`CLI-001` twice → same, `became_client_at` set once; `code_prospect` unchanged); `test_document_normalized_and_unique` (`"529.982.247-25"` stored as digits; second live client with the same digits fails `validate_constraints`; an archived one does not conflict; empty documents never conflict); `test_name_only_client_is_valid` (Review Focus 1); `test_two_clients_may_share_phone`; `test_archive_hides_from_objects_but_not_all_objects`; `test_restore_refused_when_document_taken`; `test_by_code_matches_prospect_and_client_code`; `test_responsible_order_unique_per_client`; `test_responsible_phone_normalized`; `test_history_records_actor` (inside `use_actor`).
- [ ] **Step 2: Run `python -m pytest tests/crm/test_client_models.py -v`** → FAIL.
- [ ] **Step 3: Implement** models, managers and migration; `Client.save()` normalizes `cpf_cnpj` and allocates the prospect code inside the same transaction.
- [ ] **Step 4: Run tests → PASS. Commit** `feat(crm): client and responsible models with codes`.

---

### Task 4: Lead model and conversion to prospect

**Files:**
- Create: `apps/crm/leads.py`; add `Lead`, `LeadContact` to `apps/crm/models.py`; migration
- Test: `tests/crm/test_leads.py`, `LeadFactory` in `tests/crm/factories.py`

**Interfaces:**
- `Lead(ArchivableModel)`: `code` (`next_code("LEAD")` on first save), `name`, `kind` (`PF`/`PJ`), `phone` (+ computed `phone_norm`), `email`, `city`, `origin` FK `catalogs.Origin` (null), `interest` FK `catalogs.Sector` (null = "Ainda não sabe"), `owner` FK `TeamMember` (null), `next_contact` (Date, null), `notes`, `converted_at` (DateTime, null), `converted_to` FK `Client` (null, PROTECT, `related_name="+"`). Managers: `Lead.objects` = live **and not converted**; `Lead.all_objects`. `history = audited_history()`.
- `LeadContact(AuditedModel)`: `lead` FK (related `contacts`), `channel` (`whatsapp | ligacao | email | visita | presencial | outro`), `summary`, `happened_at`.
- `apps/crm/leads.py`: `class LeadError(ValueError)`; `log_lead_contact(lead, *, channel: str, summary: str, next_contact: date | None = None) -> LeadContact` (blank summary → `LeadError`); `convert_lead(lead) -> Client` — one `transaction.atomic()`: refuses an archived or already converted lead; creates the `Client` (name, kind, email, origin, notes, `from_lead = lead.code`, `PSP-###`) with a principal `Responsible` (lead name and phone); copies every `LeadContact` into an `Interaction` of that client with no quote (Task 9); sets `converted_at`/`converted_to`; writes history rows on both; returns the client.

- [ ] **Step 1: Write failing tests:** `test_code_assigned_on_create` (`LEAD-001`); `test_name_only_lead_is_valid` (Review Focus 1); `test_log_lead_contact_moves_next_contact`; `test_convert_creates_prospect_with_lead_data` (`PSP-001`, `from_lead == "LEAD-001"`, responsável phone normalized); `test_converted_lead_disappears` (absent from `Lead.objects`, present in `Lead.all_objects` with `converted_to`); `test_convert_refused_twice_and_for_archived`; `test_convert_rolls_back_on_error` (force an error after the client insert → no client, lead not converted); `test_history_rows_on_both`.
- [ ] **Step 2: Run `python -m pytest tests/crm/test_leads.py -v`** → FAIL. **Step 3: Implement** (the contact copy runs after Task 9 adds `Interaction`; until then `convert_lead` leaves contacts on the lead, and Task 9 adds `test_convert_copies_contacts_to_interactions`). **Step 4: Run tests → PASS. Commit** `feat(crm): leads and conversion to prospect`.

---

### Task 5: Duplicate detection

**Files:**
- Create: `apps/crm/duplicates.py`
- Test: `tests/crm/test_duplicates.py`

**Interfaces:**
- Consumes: `Client`, `Responsible`, `Lead`, `normalize_*` (Tasks 2–4).
- Produces:
  - `DuplicateCandidate(record: Client | Lead, kind: Literal["cliente", "prospect", "lead"], reasons: tuple[str, ...], score: int)` (frozen dataclass); `reasons` ⊆ `{"documento", "telefone", "email", "nome_parecido"}`.
  - `find_duplicates(*, name: str = "", phones: Iterable[str] = (), document: str = "", email: str = "", exclude: Client | Lead | None = None) -> list[DuplicateCandidate]` — searches live clients **and** live, unconverted leads (a lead's phone via its `phone_norm`) — document match → score 100; phone match on any responsible's `phone_norm`/`phone2_norm` → 80; e-mail case-insensitive → 70; `rapidfuzz.fuzz.token_sort_ratio` of `normalize_name` values ≥ 90 → 60; score is the max of the matched reasons; sorted by score desc; archived records and converted leads ignored; empty inputs → `[]`.
  - `duplicate_phone_groups() -> int` — number of distinct normalized phones shared by ≥ 2 live clients.

- [ ] **Step 1: Write failing tests:** `test_document_match` (100, reason `documento`); `test_shared_phone_is_found_not_blocked` (Review Focus 2; formats `"(16) 99220-3030"` vs `"16992203030"` match); `test_name_similarity_ignores_case_and_accents` ("Maria Exemplo da Silva" vs "MARIA EXEMPLO DA SILVA"); `test_different_people_same_first_name_not_matched` ("Maria Exemplo" vs "Maria Fictícia Souza"); `test_lead_with_same_phone_is_found_with_kind_lead`; `test_converted_lead_ignored`; `test_exclude`; `test_archived_clients_ignored`; `test_empty_input_returns_empty_list`; `test_duplicate_phone_groups_counts_shared_numbers`.
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement** with indexed lookups first (document/phone/email exact), then `rapidfuzz.process.extract` over names (`limit=5`, `score_cutoff=90`). **Step 4: Run tests → PASS. Commit** `feat(crm): duplicate client detection`.

---

### Task 6: Prospect views (list, create with duplicate step, detail, edit, archive)

**Files:**
- Create: `apps/crm/forms.py`, `apps/crm/views/clients.py`, `apps/crm/urls.py`, templates `templates/crm/{client_list,client_form,client_detail,_duplicates,_client_mark}.html`
- Modify: `config/urls.py`
- Test: `tests/crm/test_client_views.py`

**Interfaces:**
- URL names/paths: `client_list` `prospects/` (nav **Prospects**), `client_list_cli` `clientes/` (pós-venda **Clientes**: only clients with `code_client`; shows its empty state until Phase 2), `client_create` `prospects/novo/`, `client_detail` `clientes/<str:code>/` (resolves either code), `client_edit` `clientes/<str:code>/editar/`, `client_archive` `clientes/<str:code>/arquivar/` (POST, optional `reason`), `client_restore` `clientes/<str:code>/restaurar/` (POST), `client_export` `clientes/<str:code>/exportar/` (GET, JSON download — LGPD access request), `client_anonymize` `clientes/<str:code>/anonimizar/` (POST, requires typing the client code to confirm — LGPD deletion request).
- Prospects list (**all** clients, prospects and clients): GET `q` (name, either code, phone digits, document digits), `situacao` = `todos|nunca_fechou|ja_cliente` (default `todos`), `com_orcamento=1` (has an open quote), `arquivados` = `ocultar|so|todos`; 50 per page; shows `code_prospect` (and `→ CLI-…` when promoted), name with the **"Já é cliente"** chip (`_client_mark.html`, reused by quote cards and pages), principal responsável phone formatted, number of open quotes.
- `Client.anonymize() -> None` — replaces name with `"Titular removido <code>"`, blanks document/e-mail/notes and every responsável's name/phones/e-mail, clears meeting `other_participants`; keeps codes, quotes and meeting dates so counts stay right; writes a history row. `export_client(client) -> dict` in `apps/crm/lgpd.py` (client, responsáveis, sites, quotes with versions, interactions, meetings with notes, tasks).
- Create form fields: name, kind, document, email, origin, principal responsável (name, role, phone). Flow: submit → `find_duplicates`; if any, re-render `_duplicates.html` with "Usar este cadastro" (link to the candidate; a client candidate shows "Já é cliente"; a lead candidate links to the Leads screen, where it can become a prospect) and "Criar mesmo assim" (resubmits with `confirm_duplicate=1`); nothing is saved before confirmation.
- Detail page: header with code chips (`LEAD-… →` when `from_lead`, `PSP-…` always, `→ CLI-…` when client), a *Congelado* / *Perdido* chip when the prospect is in those Leads tabs (Task 11 `prospect_pause`), and, for clients, the warning banner *"Já é cliente desde dd/mm/aaaa. Não é o primeiro contato."*; responsáveis; tabs *Orçamentos*, *Empreendimentos e obras*, *Reuniões*, *Linha do tempo*, *Alterações* (filled in by Tasks 7, 10, 13, 14); edit/archive actions.

- [ ] **Step 1: Write failing tests:** `test_list_search_by_formatted_phone` (`q="(16) 99220-3030"` finds the client whose responsável stored `16992203030`); `test_list_shows_clients_with_mark` (a promoted client is listed with "Já é cliente"); `test_list_filter_situacao_and_com_orcamento_combine` (AND); `test_clientes_list_only_cli`; `test_create_name_only_succeeds` (Review Focus 1); `test_create_with_duplicates_shows_candidates_and_saves_nothing`; `test_create_anyway_after_confirmation`; `test_invalid_cpf_saves_with_warning_message`; `test_duplicate_document_shows_error_not_500`; `test_detail_resolves_prospect_and_client_codes`; `test_detail_shows_not_first_contact_banner_for_clients`; `test_unknown_code_404`; `test_archive_hides_client`; `test_arquivados_filter_and_restore`; `test_restore_refused_when_document_taken` (message, not 500); `test_export_contains_all_related_records` (JSON, `Content-Disposition: attachment`); `test_anonymize_requires_typed_code_and_blanks_personal_fields` (codes and quote count unchanged); `test_edit_updates_fields_and_writes_history_row`.
- [ ] **Step 2: Run `python -m pytest tests/crm/test_client_views.py -v`** → FAIL.
- [ ] **Step 3: Implement** views with `django-filter` for the list; the responsável is created in the same transaction as the client; Portuguese labels and messages.
- [ ] **Step 4: Run tests → PASS; open `/prospects/` and create a name-only prospect in the browser. Commit** `feat(crm): prospect list, create, detail and archive`.

---

### Task 7: Site (Empreendimento) model and views

**Files:**
- Create: `apps/sites/{__init__,apps,models,forms,views,urls}.py`, migration, templates `templates/sites/{site_list,site_form,site_detail,_site_mark}.html`
- Modify: `config/settings.py`, `config/urls.py`, `templates/crm/client_detail.html` (tab *Empreendimentos e obras*)
- Test: `tests/sites/test_sites.py`, `tests/sites/factories.py` (`SiteFactory`)

**Interfaces:**
- `Site(ArchivableModel)`: `code_emp` (unique, `next_code("EMP")` on first save), `code_obr` (unique, null — set in Phase 2 when the first quote on it is won), `became_obra_at` (DateTime, null), `client` FK `crm.Client` (PROTECT, related `sites`), `kind` (`residencial|comercial|rural|industrial`, labels Residencial/Comercial/Rural/Industrial; required), `street`, `number`, `complement`, `district`, `city` (required), `state` (default `"SP"`), `zip_code`, `map_url` (URLField, blank). **No technical fields** (they belong to `Project`, Phase 2). `history = audited_history()`. Properties: `is_obra` (the "Já é obra" mark), `display_code` (`code_obr or code_emp`), `address_line` (derived), `map_link` (`map_url` or a Google Maps search link built from `address_line`). `Site.objects.by_code(code) -> Site` matches either code.
- URL names: `site_list` `empreendimentos/` (nav **Empreendimentos**; params `q` (code, address, city, client name/code), `situacao=todos|empreendimento|obra`, `com_orcamento=1`, `kind`, `city`, `arquivados`; filters AND), `site_create` `empreendimentos/novo/?client=<code>` (without `client`, the form first asks for the client), `site_detail` `empreendimentos/<str:code>/` (resolves EMP or OBR), `site_edit`, `site_archive`, `site_restore` (POST).
- Detail page: codes (`EMP-…`, `→ OBR-…` when obra), client link, address with "Abrir no mapa", kind; tabs *Orçamentos* (Task 10 fills), *Linha do tempo*, *Alterações*; actions Editar, **+ Orçamento** (links to `quote_create?client=…&site=…`), Arquivar. List rows show the "Já é obra" chip (`_site_mark.html`).

- [ ] **Step 1: Write failing tests:** `test_code_assigned_on_create` (`EMP-001`); `test_kind_and_city_required`; `test_address_line_and_map_link` (with and without `map_url`); `test_by_code_matches_emp_and_obr` (set `code_obr="OBR-001"` directly); `test_list_filters_combine` (situacao + kind + city); `test_list_shows_obra_mark`; `test_create_from_client_page_links_client`; `test_detail_404_for_unknown_code`; `test_archive_and_restore`; `test_client_detail_lists_sites_tab`.
- [ ] **Step 2: Run `python -m pytest tests/sites -v`** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(sites): empreendimentos with type, address and map link`.

---

### Task 8: Quote model with transition rules

**Files:**
- Create: `apps/crm/quotes.py`; add `Quote` to `apps/crm/models.py`; migration
- Test: `tests/crm/test_quotes.py`

**Interfaces:**
- `Quote(ArchivableModel)`: `code` (`next_code("ORC")`), `client` FK (PROTECT, related `quotes`), `site` FK `sites.Site` (null, PROTECT, related `quotes`), `service_type` FK `catalogs.ServiceType` (null), `title` (blank, e.g. "Solar 6 kWp telhado"), `stage` (`STAGES`, default `novo`), `stage_position` (int, default 0), `status` (`aberta | congelada | ganha | perdida`, default `aberta`), `priority` (`PRIORITIES`, default `media`), `temperature` (`TEMPERATURES`, default `morno`), `value` (Decimal(12,2), null; an estimate until `sent_on`), `drive_link` (URLField, blank; **https only**, validated), `sent_on` (Date, null), `owner` FK `TeamMember` (null), `origin` FK `catalogs.Origin` (null), `next_contact` (Date, null), `resume_on` (Date, null), `loss_class` (`LOSS_CLASSES`, blank), `loss_note` (blank), `last_contact_at` (DateTime, null), `notes`; `history = audited_history()`. Property `is_open`. Method `overdue_days(today: date) -> int` (0 if not overdue).
- `apps/crm/quotes.py`: `class QuoteError(ValueError)`; `create_quote(*, client, service_type, owner, priority: str, temperature: str, next_contact: date, site=None, origin=None, title="", value=None, drive_link="", stage="novo") -> Quote` (origin defaults to the client's); `move_stage(quote, stage: str, position: int | None = None) -> Quote`; `set_document(quote, *, drive_link: str, value: Decimal, sent_on: date | None = None) -> Quote` (the quote document is made outside the CRM and kept in the company's Drive; `drive_link` must be `https://…`; when `sent_on` is given and the stage is before `orcamento_enviado`, moves the stage there; refused on `ganha`/`perdida`; earlier values and links stay in the history); `set_site(quote, site) -> Quote` (site must belong to `quote.client`, else `QuoteError`); `freeze(quote, *, resume_on: date) -> Quote` (required); `lose(quote, *, loss_class: str, note: str = "", resume_on: date | None = None) -> Quote`; `reopen(quote, *, next_contact: date) -> Quote` (status `aberta`, clears `resume_on`, `loss_class`, `loss_note`); `set_next_contact(quote, day: date) -> Quote`; `create_quote_for_lead(lead, **create_quote_kwargs) -> Quote` (one transaction: `convert_lead` then `create_quote`, because an orçamento exists only for a prospect). All writes use `save(update_fields=[...])` of only the fields they own.

- [ ] **Step 1: Write failing tests:** `test_create_assigns_code_and_defaults` (`ORC-001`, priority `media`, temperature `morno`); `test_create_requires_next_contact` (Review Focus 1: a name-only *client* is allowed, the *quote* needs a date); `test_create_without_site_is_allowed`; `test_set_site_must_belong_to_client`; `test_set_document_moves_stage_when_sent` (stage `novo` → `orcamento_enviado` when `sent_on` is given; a quote already in `negociacao` stays there; without `sent_on` the stage does not move); `test_drive_link_must_be_https` (`http://…`, `javascript:…` and plain text raise); `test_value_and_link_changes_kept_in_history`; `test_freeze_requires_resume_on`; `test_lose_requires_valid_loss_class` (blank and unknown values raise); `test_lose_resume_on_optional`; `test_reopen_clears_pause_and_loss`; `test_move_stage_does_not_overwrite_other_fields` (load a stale instance, `Quote.objects.filter(pk=…).update(temperature="frio", next_contact=<other date>)`, call `move_stage(stale, "negociacao")` → DB keeps `frio` and the other date; Review Focus 5); `test_set_document_does_not_overwrite_other_fields` (same pattern); `test_create_quote_for_lead_converts_and_creates_atomically`; `test_won_is_never_set_by_phase1_services`; `test_operations_refused_on_won_or_lost` (move/freeze/set_document on `ganha` raise `QuoteError`); `test_overdue_days`.
- [ ] **Step 2: Run `python -m pytest tests/crm/test_quotes.py -v`** → FAIL. **Step 3: Implement** per the interfaces. **Step 4: Run tests → PASS. Commit** `feat(crm): quote model with transition services`.

---

### Task 9: Interaction and contact logging

**Files:**
- Modify: `apps/crm/models.py` (`Interaction`); migration
- Create: `apps/crm/contacts.py` (holds `log_contact`), view in `apps/crm/views/quotes.py`, template `templates/crm/_interaction_form.html`
- Test: `tests/crm/test_interactions.py`

**Interfaces:**
- `Interaction(ArchivableModel)`: `code` (`next_child_code(quote.code, "I")`, or `next_child_code(client.code_prospect, "I")` for contacts copied from a lead), `client` FK, `quote` FK (null: contacts made while it was a lead), `channel` (`whatsapp | ligacao | email | visita | presencial | outro`), `summary` (text), `happened_at` (DateTime, default now).
- `log_contact(quote: Quote, *, channel: str, summary: str, next_contact: date | None = None, happened_at: datetime | None = None) -> Interaction` — one `transaction.atomic()`: creates the interaction, sets `quote.last_contact_at = happened_at`, and when `next_contact` is given sets it; saves with `update_fields` only. Blank `summary` → `QuoteError`.
- View: `quote_log_contact` POST `orcamentos/<str:code>/contato/` (HTMX) → returns the refreshed timeline fragment.

- [ ] **Step 1: Write failing tests:** `test_code_is_child_of_quote` (`ORC-001/I1`, `/I2`); `test_log_contact_updates_quote_in_one_step` (`last_contact_at` set, `next_contact` moved); `test_log_contact_without_next_contact_keeps_existing`; `test_log_contact_does_not_clobber_concurrent_edit` (same stale-instance pattern as Task 8); `test_blank_summary_rejected`; `test_convert_copies_contacts_to_interactions` (Task 4); `test_log_contact_view_returns_fragment_and_updates` (HTMX header `HX-Request: true`).
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(crm): interactions and contact logging`.

---

### Task 10: Quote views (kanban, list, create, detail, Drive document, actions)

**Files:**
- Create: `apps/crm/views/quotes.py`, templates `templates/crm/{quote_board,quote_list,quote_form,quote_detail,_quote_card,_document_form}.html`, `static/js/board.js`
- Modify: `apps/crm/urls.py`, `templates/sites/site_detail.html` and `templates/crm/client_detail.html` (*Orçamentos* tabs)
- Test: `tests/crm/test_quote_views.py`

**Interfaces:**
- Consumes: `quotes.py` services (Task 8), `log_contact` (Task 9), `Client.objects.by_code`, `Site.objects.by_code`.
- URL names: `quote_board` `orcamentos/` (nav **Orçamentos**), `quote_list` `orcamentos/lista/`, `quote_create` `orcamentos/novo/?client=<code>&site=<code>`, `quote_detail` `orcamentos/<str:code>/`, `quote_move` `orcamentos/<str:code>/mover/` (POST `stage`, `position`), `quote_document` `orcamentos/<str:code>/documento/` (POST: `drive_link`, `value`, `sent_on`), `quote_freeze`, `quote_lose`, `quote_reopen`, `quote_archive`, `quote_restore` (POST).
- Board and list filters (shared, AND): `q` (code, client name/code, title), `owner` (TeamMember id or `me`), `sector`, `priority`, `temperature`, `quem=psp|cli` (prospect vs "já é cliente"), `arquivados`. `quote_list` adds the drill-down params `status`, `stage`, `overdue=1`, `sem_proximo=1` (Task 18 uses it), `client=<code>`, `site=<code>`.
- Board: one column per stage for **open** quotes; card shows client name with the "Já é cliente" chip, site code + city or *"Local a definir"*, service type, **priority chip (word)**, temperature chip (word), `value` (or "sem valor") and a 📎 mark when `drive_link` is set, next contact (`"Atrasado há 3 dias"` chip when overdue, in words), owner; drag-and-drop with SortableJS posts to `quote_move`. A link to **Leads → Congelados / Perdidos** (Task 11) sits above the board.
- Create form: client (preset by `?client=`), service type, title, priority, temperature, owner, origin (prefilled from the client), value (an estimate until sent), optional Drive link (https only), next contact (defaults to tomorrow, required), **site**: a select with the client's sites, *"A definir"*, and *"+ Novo empreendimento"*, which reveals kind + address fields (Alpine) and creates the Site in the same transaction.
- Detail: header with code, client (+ "Já é cliente" banner when it applies), site, service, priority, temperature, owner, value; actions **Abrir no Drive ↗** (when `drive_link` is set; `target=_blank`, `rel="noopener noreferrer"`), Editar, **+ Link do Drive** / *Atualizar orçamento* (`_document_form`: Drive link, value, "já foi enviado ao cliente" + date), Registrar contato, Congelar (resume date required), Perder (loss classification select required, note, optional resume date), Reabrir, Arquivar; info shows value ("estimado" until sent), the Drive link and the sent date; tabs *Contatos* (default) and *Alterações* (earlier values and links).

- [ ] **Step 1: Write failing tests:** `test_board_shows_only_open_quotes_in_stage_columns`; `test_board_filters_combine` (priority + temperature + `quem=cli` together); `test_card_shows_client_mark_and_site_or_a_definir`; `test_create_requires_next_contact_and_prefills_origin`; `test_create_with_new_site_creates_both_in_one_transaction` (an invalid site address saves neither); `test_create_with_other_clients_site_rejected`; `test_move_updates_stage_only` (Review Focus 5, stale-edit pattern through the view); `test_document_view_sets_link_value_and_sent` (link rendered with `rel="noopener noreferrer"`; a non-https link is refused with a Portuguese message); `test_list_filters` (each drill-down param, including `overdue=1` and `sem_proximo=1`); `test_freeze_form_requires_resume`; `test_lose_form_requires_loss_class`; `test_overdue_card_text_in_words` (contains `Atrasado há 3 dias`); `test_priority_and_temperature_written_in_words`; `test_client_and_site_tabs_list_their_quotes`; `test_archive_hides_quote_from_board`.
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** `board.js` initialises SortableJS per column and calls `htmx.ajax('POST', url, {values: {stage, position}})`. **Step 4: Run tests → PASS; drag a card in the browser at 1440 px and check 390 px (columns scroll horizontally). Commit** `feat(crm): quote kanban, list, versions and actions`.

---

### Task 11: Leads screen (leads, congelados, perdidos)

**Files:**
- Create: `apps/crm/views/leads.py`, templates `templates/crm/{lead_list,lead_form,_lead_row,_paused_prospect_row}.html`
- Modify: `apps/crm/leads.py`, `apps/crm/urls.py`
- Test: `tests/crm/test_lead_views.py`

**Interfaces:**
- In `apps/crm/leads.py`: `Pause(kind: Literal["congelado", "perdido"], quotes: list[Quote], resume_on: date | None)` (frozen); `prospect_pause(client) -> Pause | None` — live quotes only: `congelado` when ≥ 1 quote is `congelada` (resume_on = earliest of them); otherwise `perdido` when the client has ≥ 1 quote and **all** are `perdida` (resume_on = earliest non-null, may be `None`); otherwise `None`. `paused_prospects(*, kind: str, today: date, resume: str = "", loss_class: str = "", sector_id: int | None = None, owner: TeamMember | None = None, q: str = "") -> list[tuple[Client, Pause]]` — live clients annotated with `Count(..., filter=Q(...))` of frozen, lost and live quotes, filtered to the kind, then `resume` (`""` any, `"agora"` ≤ today, a number N ≤ today + N, `"sem_data"`), loss class (Perdidos), sector, owner, `q`; ordered by `resume_on` (nulls last). These lists are **derived**: nothing is stored on the client.
- URL names: `lead_list` `leads/` (nav **Leads**; `aba=leads|congelados|perdidos`, default `leads`); `lead_create` `leads/novo/` (duplicate step like `client_create`, across clients and leads); `lead_edit` `leads/<str:code>/editar/`; `lead_contact` `leads/<str:code>/contato/` (POST, HTMX); `lead_convert` `leads/<str:code>/virar-prospect/` (POST → `convert_lead`, redirect to `client_detail` with the message "LEAD-… virou o prospect PSP-… e saiu da lista de Leads"); `lead_quote` `leads/<str:code>/orcamento/` (the quote form; POST → `create_quote_for_lead`, redirect to `quote_detail`); `lead_archive`, `lead_restore` (POST). For a converted lead every URL redirects to its prospect.
- Aba **Leads**: filters `q` (name, code, phone digits, notes), `contato=agora|futuro|sem` (agora = no date, overdue or today), `origem`, `interesse` (sector id or `nenhum`), `owner`, `arquivados`; columns: code + "entrou há N dias", name/phone/city/notes, interest, origin, next contact (in words), last contact, owner; actions **Virar prospect**, **+ Orçamento**, Registrar contato, Arquivar.
- Abas **Congelados** / **Perdidos** — rows are **prospects, not quotes**: filters `q`, `retomar`, `perda` (Perdidos only), `setor`, `owner`; columns: prospect (name, codes, "Já é cliente" chip, phone, "também tem N orçamento(s) em andamento" when it applies), its frozen or lost quotes (code, title, value, classification and note, resume date, **Reabrir** → `quote_reopen`), earliest resume date in words, owner. Each tab shows its count in the switch.

- [ ] **Step 1: Write failing tests:** `test_tab_leads_lists_only_unconverted_live_leads`; `test_convert_view_removes_lead_and_redirects_to_prospect`; `test_lead_quote_converts_and_creates_quote`; `test_converted_lead_urls_redirect_to_prospect`; `test_create_lead_with_phone_of_a_prospect_warns`; `test_contato_agora_includes_no_date_overdue_and_today`; `test_prospect_with_one_frozen_quote_is_in_congelados` (also with another open quote, shown with "também tem 1 orçamento em andamento"); `test_prospect_in_perdidos_only_when_all_quotes_lost` (one lost + one open → not listed; reopening the only lost quote → leaves the tab); `test_prospect_without_quotes_in_neither_tab`; `test_archived_quotes_and_clients_ignored`; `test_resume_agora_includes_today_and_overdue` (Review Focus 3); `test_loss_class_filter`; `test_filters_combine`; `test_texts_in_words`.
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(crm): leads screen with leads, congelados and perdidos`.

---

### Task 12: Meeting, Task and Attachment models with services

**Files:**
- Modify: `apps/crm/models.py` (`Meeting`, `Task`, `Attachment`); migration
- Create: `apps/crm/meetings.py`
- Test: `tests/crm/test_meetings.py`

**Interfaces:**
- `Meeting(ArchivableModel)`: `code` (`next_child_code(client.display_code, "M")`, immutable), `client` FK, `quote` FK null, `site` FK `sites.Site` null, `kind` (`obra | escritorio | visita_tecnica | video | telefone`), `status` (`agendada | realizada | cancelada`), `scheduled_for` (DateTime, null), `held_at` (DateTime, null), `title`, `notes`, `decisions`, `next_meeting_on` (Date, null), `participants_team` M2M `TeamMember`, `participants_client` M2M `Responsible`, `other_participants` (CharField, blank); `history = audited_history()`. (Phase 2 adds `project` FK null.)
- `Task(ArchivableModel)`: `client` FK, `quote` FK null, `meeting` FK null, `title`, `due_date`, `assignee` FK `TeamMember` null, `done_at` (null), `notes`; `complete(now: datetime | None = None) -> None`.
- `Attachment(AuditedModel)`: `meeting` FK, `name`, `file` (FileField `upload_to="meetings/%Y/%m"`, blank), `url` (URLField, blank); `clean()` requires a file or a URL.
- `apps/crm/meetings.py`: `class MeetingError(ValueError)`; `@dataclass(frozen=True) ActionItem(title: str, due_date: date, assignee: TeamMember | None)`; `schedule_meeting(*, client, kind, scheduled_for: datetime, quote=None, site=None, participants_team=(), participants_client=(), other_participants="", title="") -> Meeting`; `record_meeting(meeting, *, notes: str, decisions: str = "", action_items: Sequence[ActionItem] = (), next_meeting_on: date | None = None, held_at: datetime | None = None) -> Meeting`; `create_past_meeting(*, client, kind, held_at: datetime, notes: str, **same_optionals) -> Meeting` (created directly `realizada`); `cancel_meeting(meeting) -> Meeting`; `meetings_without_notes(*, now: datetime, grace_days: int = 1) -> QuerySet[Meeting]` (live, status `agendada` and `scheduled_for < now - grace_days`).
- Rules: `record_meeting` requires non-blank `notes` (stripped) and a meeting that is `agendada`; it sets `realizada`, `held_at` (default now), creates one `Task` per action item linked to meeting/client/quote, and when `next_meeting_on` is given and a quote exists calls `quotes.set_next_contact`. `participants_client` and `site` must belong to the meeting's client. `cancel_meeting` only from `agendada`.

- [ ] **Step 1: Write failing tests:** `test_prospect_meeting_code_uses_psp_prefix` (`PSP-001/M1`); `test_code_immutable_after_promotion` (old meeting keeps `PSP-…`, a new one uses `CLI-…`); `test_record_requires_notes`; `test_record_creates_tasks_and_updates_quote_next_contact`; `test_record_only_from_agendada`; `test_cancel_only_from_agendada`; `test_create_past_meeting_is_realizada`; `test_large_unicode_notes_roundtrip` (50,000 chars with accents and emoji; Review Focus 4); `test_participants_client_must_belong_to_client`; `test_site_must_belong_to_client`; `test_attachment_requires_file_or_url`; `test_meetings_without_notes_boundary` (scheduled 25 h ago appears, 23 h ago does not; archived never); `test_task_complete`.
- [ ] **Step 2: Run `python -m pytest tests/crm/test_meetings.py -v`** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(crm): meetings, tasks, attachments and services`.

---

### Task 13: Meeting search (PostgreSQL full-text) and meeting views

**Files:**
- Create: migration `apps/crm/migrations/00xx_meeting_search.py`, `apps/crm/search.py`, `apps/crm/views/meetings.py`, templates `templates/crm/{meeting_list,meeting_form,meeting_detail}.html`, `static/js/meeting_form.js`
- Modify: `apps/crm/urls.py`
- Test: `tests/crm/test_meeting_search.py`, `tests/crm/test_meeting_views.py`

**Interfaces:**
- Migration `RunSQL`: `CREATE EXTENSION IF NOT EXISTS unaccent`; an `IMMUTABLE` wrapper function `crm_unaccent(text)` (calls `unaccent('unaccent', $1)`); a **GIN** expression index on `to_tsvector('portuguese', crm_unaccent(coalesce(title,'') || ' ' || coalesce(notes,'') || ' ' || coalesce(decisions,'')))`. Reverse drops the index and the function. No triggers: the expression index follows every insert, update and delete.
- `search_meetings(q: str) -> QuerySet[Meeting]` — tokens of `q` reduced to word characters, each as a prefix term (`telha:*`), joined with `&`, passed as a **parameter** to `to_tsquery('portuguese', crm_unaccent(%s))` and matched against the same expression as the index (a `RawSQL` annotation, so the index is used); blank/no-token query returns `Meeting.objects.none()`; ordered by `ts_rank` desc.
- URL names: `meeting_list` `reunioes/` (not in the nav, as in the mockup; reached from the client page and the dashboard; params `client`, `person`, `from`, `to`, `kind`, `status`, `q`, `sem_notas=1`, `arquivados`), `meeting_create` `reunioes/nova/?client=<code>&modo=agendar|registrar`, `meeting_detail` `reunioes/<path:code>/` (codes contain `/`), `meeting_notes` `reunioes/<path:code>/notas/` (record or edit notes), `meeting_cancel`, `meeting_archive`, `meeting_restore` (POST).
- Form: one screen, large textarea (≥ 12 rows), participants as checkboxes (team + **only that client's responsáveis**), optional quote and site (only that client's), repeating action-item rows (Alpine add/remove: title, due date, assignee), attachments (file or URL); minimum to save a registered meeting: date, kind, notes. Usable at 390 px.
- Attachment download: `attachment_download` `anexos/<int:pk>/` returns `FileResponse(attachment.file.open("rb"), as_attachment=False, filename=attachment.name)` (Django does not serve `MEDIA_ROOT` in production and whitenoise only serves static files); URL-only attachments redirect to their URL. Templates link here, never to `MEDIA_URL`. The file is read from the private Supabase Storage bucket (`default_storage`); the route requires a login like every page, so a file is never reachable by a public link.

- [ ] **Step 1: Write failing tests:** search — `test_accent_insensitive` ("Reunião sobre telhado" found by `reuniao`); `test_prefix` (`telha`); `test_update_reindexes` (edit notes, old word gone, new found); `test_delete_removes`; `test_punctuation_only_query_returns_empty` (Review Focus 4); `test_unaccent_extension_available`; `test_search_uses_the_gin_index` (`EXPLAIN` mentions the index name on a table with enough rows). Views — `test_list_filters_combine` (client + period + kind + q); `test_sem_notas_filter`; `test_register_meeting_creates_action_item_tasks`; `test_schedule_then_record_flow`; `test_notes_edit_creates_history_row`; `test_client_participants_limited_to_that_client`; `test_detail_resolves_code_with_slash`; `test_cancel`; `test_archive_hides_meeting_and_client_tab_toggle_shows_it`; `test_attachment_download_serves_file_with_debug_off` (`settings.DEBUG=False`, uploaded bytes returned); `test_attachment_url_redirects`; `test_attachment_unknown_pk_404`.
- [ ] **Step 2: Run both test files** → FAIL. **Step 3: Implement** (views thin over `meetings.py`; notes edit saves via model + history). **Step 4: Run tests → PASS; fill a meeting from the browser at 390 px width. Commit** `feat(crm): meeting forms, list and full-text search`.

---

### Task 14: Client timeline, meetings tab and print view

**Files:**
- Create: `apps/crm/timeline.py`, templates `templates/crm/{client_timeline,client_meetings,client_meetings_print}.html`
- Modify: `apps/crm/urls.py`, `static/css/app.css` (`@media print`), `templates/sites/site_detail.html` (*Linha do tempo* tab)
- Test: `tests/crm/test_timeline.py`

**Interfaces:**
- `TimelineEntry(kind: str, when: datetime, title: str, detail: str, code: str, url: str)` (frozen dataclass).
- `TIMELINE_SOURCES: list[Callable[[Client], Iterable[TimelineEntry]]]` — registry; Phase 1 registers sources for interactions (the client's, including contacts copied from its lead), the lead origin ("Entrou como lead LEAD-…" at the lead's creation date), meetings (any status), quote events (created; document sent, with value and Drive link; frozen/lost/reopened from history) and site events (created). Phase 2 appends win, project and contract events without changing this module's callers.
- `build_timeline(client: Client, site: Site | None = None) -> list[TimelineEntry]` — merged, newest first; with `site`, only entries tied to that site (its quotes, meetings held there).
- URL names: `client_timeline` `clientes/<str:code>/linha-do-tempo/`, `client_meetings` `clientes/<str:code>/reunioes/` (toggle *mostrar arquivadas*), `client_meetings_print` `clientes/<str:code>/reunioes/imprimir/` (all live meetings with notes, **oldest first**; print CSS hides sidebar and controls).

- [ ] **Step 1: Write failing tests:** `test_timeline_newest_first_mixed_sources`; `test_document_sent_appears`; `test_site_timeline_only_that_site`; `test_registered_extra_source_is_included` (append a fake source in the test, remove after); `test_empty_client_shows_empty_state`; `test_meetings_tab_lists_upcoming_and_past`; `test_print_view_has_all_notes_and_no_nav` (response lacks the sidebar nav labels and contains each meeting code and notes text).
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS; in the browser, print-preview a client's meeting history. Commit** `feat(crm): client and site timeline, printable meeting history`.

---

### Task 15: Hoje (Comercial)

**Files:**
- Create: `apps/dashboard/{__init__,apps,urls,views}.py`, `apps/dashboard/hoje.py`, `templates/dashboard/hoje.html`
- Modify: `config/settings.py`, `config/urls.py`
- Test: `tests/dashboard/test_hoje.py`

**Interfaces:**
- `HojeItem(kind: Literal["lead", "tarefa", "orcamento", "reuniao"], title: str, client: Client | None, lead: Lead | None, when: date | datetime, days_late: int, owner: TeamMember | None, url: str, is_client: bool, priority: str | None)` (frozen).
- `HojeItems(overdue: list[HojeItem], today: list[HojeItem])`.
- `hoje_items(*, today: date, owner: TeamMember | None = None) -> HojeItems` — sources (live records only): unconverted leads with no `next_contact` or `next_contact <= today` (a lead without a date reads "novo, sem data"; actions Registrar contato and Virar prospect); undone `Task`s with `due_date <= today`; **open** quotes with `next_contact <= today`; `agendada` meetings with local `scheduled_for` date `<= today` (past ones titled "Registrar anotações da reunião"). `overdue` ordered by `days_late` desc, then priority Alta first, then hot quotes first; `today` ordered by time/priority/temperature. `owner=None` = everyone.
- URL name `hoje` at `hoje/`; the view uses `timezone.localdate()` and `request.actor` for `?escopo=meus`. Quote rows show the "Já é cliente" chip and the priority word.
- URL name `task_complete` — POST `tarefas/<int:pk>/concluir/` (HTMX) calls `Task.complete()` and returns the refreshed Hoje list fragment; each task row in Hoje has a "Concluir" button and an "Arquivar" button.

- [ ] **Step 1: Write failing tests:** `test_each_source_appears` (lead, task, quote, meeting); `test_converted_lead_leaves_hoje`; `test_done_tasks_frozen_lost_and_archived_excluded`; `test_owner_filter`; `test_name_only_lead_with_quote_appears` (Review Focus 1); `test_task_complete_removes_it_from_hoje`; `test_local_midnight_boundary` (call the view with `timezone.localdate` patched to a date whose UTC date is the next day; a quote due that local date is in `today`; Review Focus 3); `test_ordering_priority_then_temperature`; `test_client_mark_shown`; `test_empty_state_message`.
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(dashboard): hoje list`.

---

> **Checkpoint 1a (after Task 15):** leads (and their conversion), prospects, empreendimentos, orçamentos with value and Drive link, the Congelados / Perdidos tabs, contact log, meetings and Hoje work end to end. Seed invented data, walk the team and the CEO through it next to the mockup, and note what they would change before building the dashboard (Tasks 16–18). Feedback that changes the plan is written back into this file first.

---

### Task 16: Attention engine and thresholds

**Files:**
- Create: `apps/dashboard/attention.py`, `apps/dashboard/models.py` (`AttentionThreshold`), migration with seed, templates `templates/dashboard/thresholds.html`
- Modify: `apps/dashboard/urls.py`, `apps/catalogs` settings page links
- Test: `tests/dashboard/test_attention.py`

**Interfaces:**
- `AttentionThreshold(key: unique, label, days: PositiveInteger)`; seed (key → days): `meeting_no_notes` 1, `no_recent_contact` 90, `quote_no_reply` 7, `project_no_contract` 5, `unscheduled_project` 7, `stuck_step` 10, `post_sale_gap` 30 (the last four are used from Phase 2 on). URL `configuracoes/limiares/` (name `threshold_list`): edit days (integers ≥ 0).
- `Alert(client: Client, rule: str, area: Literal["comercial", "posvenda"], severity: Literal["alta", "media", "baixa"], reason: str, days: int, owner: TeamMember | None)` (frozen).
- `attention_rule(key: str, severity: str, area: str)` decorator registering `fn(today: date, days: int) -> Iterable[AlertSeed]` in `RULES`; `compute_alerts(today: date, owner: TeamMember | None = None, area: str | None = None) -> list[Alert]` — **one alert per client** (the worst severity, then largest `days`), sorted severity then days desc; archived records never produce alerts.
- Phase 1 rules (all `comercial`, except meetings which count for both areas): `hot_quote_overdue` (alta; open quote, temperature `quente`, `next_contact < today`; reason `"Follow-up atrasado há N dias"`), `quote_no_reply` (média; open quote whose `sent_on` is more than `days` ago with no interaction since; reason `"Orçamento enviado há N dias sem retorno"`), `prospect_due` (baixa; client whose `prospect_pause` has `resume_on <= today`; reason `"Prospect congelado para retomar desde dd/mm"` or `"Prospect perdido para retomar desde dd/mm"`), `meeting_no_notes` (baixa; uses `meetings_without_notes`; reason `"Reunião de dd/mm sem anotações"`), `no_recent_contact` (baixa; client with an open quote and no interaction/meeting for `days`; reason `"Sem contato há N dias"`).

- [ ] **Step 1: Write failing tests:** one test per rule (positive and just-below-threshold negative); `test_one_alert_per_client_worst_wins`; `test_sorting`; `test_owner_filter_uses_quote_owner`; `test_area_filter`; `test_archived_records_never_alert`; `test_threshold_change_changes_outcome` (edit `no_recent_contact` days and recompute); `test_threshold_form_rejects_negative`; `test_reasons_are_text` (every reason contains letters and digits, never empty).
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS. Commit** `feat(dashboard): attention rules engine with editable thresholds`.

---

### Task 17: Dashboard queries

**Files:**
- Create: `apps/dashboard/periods.py`, `apps/dashboard/queries.py`
- Test: `tests/dashboard/test_periods.py`, `tests/dashboard/test_queries.py`

**Interfaces:**
- `periods.py`: `week_bounds(day: date) -> tuple[date, date]` (Monday..Sunday inclusive), `month_bounds(day) -> tuple[date, date]`, `year_bounds(day) -> tuple[date, date]`.
- `queries.py` (all take explicit `today`/`now`; `owner: TeamMember | None = None` where meaningful; live records only). Quote values come straight from `Quote.value` (no subquery; there are no versions).
  - `totals(*, today) -> Totals(leads_open: int, leads_to_contact: int, quotes_open: int, prospects_active: int, prospects_to_resume: int, clients: int, clients_new_month: int)` — leads = live unconverted leads (to contact = no date or `next_contact <= today`); prospects_active = clients without `code_client` having ≥ 1 open quote; prospects_to_resume = paused prospects with `resume_on <= today + 14`; clients/new month stay 0 until Phase 2 promotes anyone (the comercial painel does not show them).
  - `funnel(*, today, owner=None) -> Funnel(stages: list[StageCount(stage, label, count, value: Decimal)], won_90d: int, lost_90d: int, conversion_rate: float | None, avg_days_to_win: float | None)` — rates are `None` when the denominator is 0.
  - `by_origin(*, owner=None) -> list[OriginRow(origin: str, quotes: int, won: int, win_rate: float | None)]`.
  - `ready_to_close(*, today, owner=None) -> list[ReadyRow(quote, client, is_client: bool, stage, priority, temperature, value: Decimal | None, days_since_sent: int | None)]` — open quotes at `orcamento_enviado` or `negociacao` (prospects **and** clients), hot first, then Alta priority, then the longest since `sent_on`.
  - `prospects_to_resume(*, today, within_days: int = 14, owner=None) -> list[tuple[Client, Pause]]` — `paused_prospects` of both kinds with `resume_on <= today + within_days` (overdue included), soonest first.
  - `loss_breakdown(*, today, days: int = 90, owner=None) -> list[LossRow(loss_class, label, count)]` — quotes that became `perdida` in the last `days` (from history), by classification, largest first.
  - `workload(*, today) -> list[OwnerLoad(owner: TeamMember | None, open_quotes: int, overdue: int)]`.
  - `hygiene(*, today, owner=None) -> Hygiene(pct_with_future_contact: float | None, duplicate_groups: int)` — share of open quotes with `next_contact >= today`; `duplicate_groups` from `duplicate_phone_groups()`.
  - `meetings_week(*, now) -> MeetingsWeek(upcoming: list[Meeting], held_this_month: int)` — `agendada` within the next 7 days; `realizada` with `held_at` in the current month.
  - `meetings_missing_notes(*, now) -> list[Meeting]` — `meetings_without_notes(now=now, grace_days=0)`: every `agendada` meeting whose time has already passed (the widget lists them at once; the attention alert waits for the 1-day threshold).

- [ ] **Step 1: Write failing tests:** periods — Sunday 2026-12-06 → `(2026-11-30, 2026-12-06)`; Monday 2026-11-30 → same week; month rollover `month_bounds(date(2026,12,31))` → `(12-01, 12-31)` and the next day belongs to January; leap-year February; `year_bounds`. Queries (factories, each in a separate test): `test_totals_counts`; `test_prospects_active_excludes_clients_and_quotes_not_open`; `test_values_sum_quote_value_and_skip_null`; `test_funnel_counts_and_values_per_stage_and_none_rates_when_empty`; `test_by_origin_win_rate_none_without_quotes`; `test_ready_to_close_includes_clients_and_order`; `test_prospects_to_resume_window_inclusive_and_overdue`; `test_lead_counts_exclude_converted_and_archived`; `test_loss_breakdown`; `test_workload_groups_unassigned`; `test_hygiene_pct_and_duplicates` (Review Focus 2); `test_meetings_week_and_month_counts`; `test_meetings_missing_notes`; `test_owner_filter_applies`; `test_archived_excluded_everywhere`.
- [ ] **Step 2: Run both files** → FAIL. **Step 3: Implement** with ORM aggregations (`Count`, `Sum`, `Q(filter=...)`, `Subquery`); return plain dataclasses. **Step 4: Run tests → PASS. Commit** `feat(dashboard): period helpers and widget queries`.

---

### Task 18: Dashboard views (Painel comercial)

**Files:**
- Create: `apps/dashboard/widgets.py`, `templates/dashboard/{painel,widgets/*.html}`
- Modify: `apps/dashboard/views.py`, `apps/dashboard/urls.py`, `config/urls.py` (route `""` name `painel` now renders the comercial dashboard), `static/css/app.css` (KPI grid)
- Test: `tests/dashboard/test_painel.py`

**Interfaces:**
- Consumes: Tasks 11, 15–17.
- `GET /` (`painel`): page with the Hoje summary banner (`"7 atrasados · 4 para hoje"` linking to `hoje`), a Todos/Meus switch, and slots for the widgets below, each loaded at once and then kept fresh as a live region: `{% live_region painel_widget_url interval=60 include="#escopo" %}` (Phase 0 Task 5).
- `GET painel/<str:widget>/` (`painel_widget`) returns an HTML partial (no `<html>`), `widget` ∈ `kpis` (Leads with "N para contatar", Orçamentos em andamento, Prospects ativos, Prospects para retomar; *Ganhos no mês* and *Metas* are Phase 2 slots showing "Disponível na fase 2"), `atencao` (Atenção máxima: client name + code + "Já é cliente" chip, reason in words, responsável, "Registrar contato" link), `prontos` (Prontos para fechar: prioridade and temperatura in words, value, days since sent), `retomar` (Prospects para retomar — 14 dias), `funil` (counts and values per stage, conversão, dias médios), `origem`, `perdas` (Classificação das perdas), `carga`, `reunioes` (Reuniões da semana + Reuniões sem anotações with link to the notes form), `higiene`. Unknown widget → 404.
- Drill-down links: Orçamentos em andamento → `quote_list?status=aberta`; Prospects ativos → `client_list?situacao=nunca_fechou&com_orcamento=1`; Leads → `lead_list`; Prospects para retomar and `retomar` → `lead_list?aba=congelados&retomar=14` (and `aba=perdidos`); funnel stage counts → `quote_list?stage=…`; perdas → `lead_list?aba=perdidos&perda=<class>`; carga → `quote_list?owner=<id>&overdue=1`; sem anotações → `meeting_list?sem_notas=1`; hygiene gap → `quote_list?status=aberta&sem_proximo=1`.
- Visual rules: KPI numbers Oswald 700 navy; alerts as `.chip--alta|--media|--baixa` containing the word **Alta/Média/Baixa**; chart bars (funnel, perdas) drawn with CSS widths, values written on the bars.

- [ ] **Step 1: Write failing tests:** `test_every_widget_returns_partial_200` (parametrized over widget names; response has no `<html`); `test_painel_page_declares_all_widget_slots` (each widget is a live region with `interval=60`); `test_escopo_meus_filters_by_actor`; `test_every_kpi_is_a_link_and_all_links_resolve` (parse hrefs from `kpis`, `funil`, `retomar`, `perdas`, `carga`, `reunioes`; each GET → 200); `test_empty_database_renders_empty_states` (no exceptions, friendly text); `test_atencao_shows_reason_text_and_severity_word`; `test_unknown_widget_404`.
- [ ] **Step 2: Run `python -m pytest tests/dashboard/test_painel.py -v`** → FAIL. **Step 3: Implement** — each widget view is a function returning `render(request, "dashboard/widgets/<name>.html", context)` built from `queries.py`/`attention.py`; scope helper `owner_from_request(request) -> TeamMember | None`. **Step 4: Run the full suite `python -m pytest -v` → PASS; load `/` with ~30 seeded quotes (`python manage.py shell` script, invented data) and confirm it renders in < 1 s at 1440 and 390 px. Commit** `feat(dashboard): painel comercial with htmx widgets and drill-down links`.

---

### Task 19 (optional): Lead import from the legacy workbook

**Files:**
- Create: `apps/crm/importer.py`, `apps/crm/management/commands/import_leads.py`; add nullable `import_batch` (CharField) to `Lead`, `Client` and `Quote`; migration
- Test: `tests/crm/test_importer.py` (builds a **synthetic** workbook with openpyxl; never the real file)

**Interfaces:**
- `LeadRow(sheet: str, service: str, phones: list[str], name: str, owner_name: str, status: str, temperature: str, next_contact: date | None, notes: str, address: str, origin: str, va: str)`.
- `parse_lead_workbook(path: Path) -> list[LeadRow]` — reads tabs `CRM`, `BACKLOG CRM`, `Prospectar` (header on the 2nd row, as in the legacy file), ignores empty rows, splits multi-phone cells with `split_phones`.
- `map_status(status: str) -> tuple[stage, status, loss_class]`: `Novo`/`A Prospectar` → **a `Lead`, no quote** (`PRÓX. CONT.` → `next_contact`); the other statuses → a prospect with a quote: `No Processo` → `contato_feito/aberta`; `Em Negociação` → `negociacao/aberta`; `Congelado` and `Nutrição` → `novo/congelada`; `Sem Retorno` → `novo/perdida/sem_retorno`; `Perdido` → `novo/perdida/outro` (loss note "Importado da planilha"); unknown → `novo/aberta` plus a warning. Service text → `ServiceType` by name (`"Solar"` → On-Grid, `"Boiler"`, `"Piscina"`, `"Carregador Elétrico"` → Carregador, `"Elétrica"` → Elétrico; unknown → `None` with a warning). Temperature `Quente/Morno/Frio`; priority `media`. **No Site is created** (158/169 rows have no address): the address text goes into the quote's notes.
- `plan_import(rows: list[LeadRow]) -> ImportPlan` (dry run: counts of new leads, new clients, duplicates found via `find_duplicates` with the chosen resolution `new | reuse(client_code)`, quotes to create, warnings) and `apply_import(plan: ImportPlan, batch_id: str) -> ImportResult`; `rollback_import(batch_id: str) -> int` archives everything created in that batch. Command: `python manage.py import_leads <xlsx> [--apply] [--batch <id>]` (default is dry run); congelado/nutrição rows use the `PRÓX. CONT.` date as `resume_on` (today + 30 with a warning when empty); imported open quotes without a date get `next_contact = today + 7`.

- [ ] **Step 1: Write failing tests:** `test_parse_skips_empty_rows_and_splits_phones`; `test_status_mapping_table` (every mapping above); `test_dry_run_changes_nothing`; `test_shared_phone_rows_flagged_as_duplicates_not_merged_silently`; `test_novo_rows_become_leads_without_quotes`; `test_apply_creates_leads_clients_and_quotes_with_batch_id`; `test_rollback_archives_only_that_batch`; `test_congelado_uses_next_contact_as_resume_on`; `test_lost_rows_get_a_loss_class`; `test_unknown_status_warns_and_defaults`.
- [ ] **Step 2: Run tests** → FAIL. **Step 3: Implement.** **Step 4: Run tests → PASS; run the dry run against the real workbook only on the developer PC (never commit the workbook or its report — the repository is public) and read the report; `--apply` runs from the developer PC with `DATABASE_URL` pointing at production only **after a manual run of the backup job**. Commit** `feat(crm): optional lead importer with dry run and rollback`.

---

### Task 20: Comercial browser journeys

Uses the Phase 0 Task 8 harness (`tests/e2e/`). Write each journey **as soon as its screens exist** (J1.1 after Task 10, J1.4 after Tasks 12–13, J1.6 after Task 18), not all at the end; this task is the checklist Phase 1 cannot exit without. Rule from Phase 0: a journey covers only what the Django test client cannot see. Rules already proved by service tests (stage transitions, duplicate scoring, search ranking, dashboard numbers) are **not** repeated here.

**Files:**
- Create: `tests/e2e/pages/{prospects,quotes,leads,meetings,dashboard}.py`, `tests/e2e/test_j1_*.py` (one file per journey)
- Modify: `tests/e2e/seeds.py` (`seed_lead_only_name()`, `seed_two_clients_sharing_phone()`, `seed_board_with_quotes()`, `seed_client_with_meeting_history()`, `seed_painel_data()`), `tests/e2e/JOURNEYS.md`

**Journeys** (all marked `@pytest.mark.e2e` and `@pytest.mark.comercial`):
- **J1.1 A lead with only a name goes all the way.** Equipe creates a lead with just a name → it shows in *Hoje* → *Virar prospect* (the lead disappears from *Leads*, "veio do LEAD-…" shows on the prospect) → create an orçamento with value, Drive link and next contact → it shows in *Hoje*. (Review Focus 1.) Shots at lead created, prospect created, orçamento in *Hoje*.
- **J1.2 Duplicate phone warns, never blocks.** Creating a second client with an existing phone shows the warning step and still saves when confirmed.
- **J1.3 Kanban drop.** Dragging a card to another etapa changes only that quote's `etapa`; a quote edited by someone else (second context) while the first person drags keeps its other edits. (Review Focus 5; SortableJS only runs in a browser.)
- **J1.4 Freeze and lose forms.** *Congelar* will not submit without a return date; *Perdido* will not submit without a classification; the field appears and the message is in words; saved quotes then appear under the *Congelados* / *Perdidos* tabs.
- **J1.5 The CEO's phone.** In a **phone-sized context** (`playwright.devices["Pixel 7"]`) the CEO account opens a client, writes a meeting's notes with accents and an emoji, saves, and `reuniao` in the search box finds it as `reunião`. Shots: `01-notes-form-on-phone`, `02-search-result`.
- **J1.6 Every dashboard number leads somewhere.** On the Painel, clicking a KPI lands on the list filtered by that number and the list count equals the KPI; switching *Meus / Todos* changes the numbers for a member who owns some of the quotes.
- **J1.7 Prospects list is live for two people.** A creates a prospect; B, on the open Prospects list, sees it after 21 s of fast-forwarded time without reloading; B's filter box keeps what B typed.

- [ ] **Step 1: Write each journey and its seed first** (they fail because the page objects are missing), then the page objects; keep locators in the page objects only.
- [ ] **Step 2: Run `python -m pytest -m e2e -k j1 -v`** → PASS locally and in the `journeys` CI job. Open the screenshots of J1.1, J1.5 and J1.6 and read them against the mockup in `mockup/` (they double as the Checkpoint 1a walkthrough material).
- [ ] **Step 3: Update `tests/e2e/JOURNEYS.md`** (mark J1.1–J1.7 `written`). **Commit** `test(e2e): comercial journeys`.

---

## Phase 1 exit check
`python -m pytest` green **and the journey job (`-m e2e`) green in CI, J1.1–J1.7 written** · restore drill from the encrypted Google Drive copy repeated after the new migrations · walkthrough of every Comercial screen with invented data, logged in as two different people (desktop and a phone on mobile data), checking that each sees the other's changes on open lists within ~20 s · the CEO has written at least one meeting's notes from his phone · feedback from Checkpoint 1a and this walkthrough recorded in the design doc. Winning an orçamento, the pós-venda area, metas, parallel use with the sheets and the **≥ 95% next-contact** adoption target move to Phase 2.
