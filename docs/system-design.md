# Viktra CRM — System Design (v0.17)

> **Status:** rules confirmed by the owner on 2026-12-17. This document describes the system to be built; older decisions are in the git history.
> **References:** screens = the HTML prototype in `mockup/` · vocabulary = `mockup/GLOSSARIO.md` (source of truth for every domain word) · build order = `docs/superpowers/plans/2026-12-17-desenvolvimento-e-deploy.md`.
> Where the prototype and this document disagree, fix one of them; do not guess.

**In one line:** a Django monolith on Render with PostgreSQL on Supabase (both in US East, free plans), behind a login, with our own encrypted daily backup, used from computers and phones through the browser.

---

## 0. Decisions

| Topic | Decision |
|---|---|
| Developer | Solo developer, working with AI agents |
| Stack | Django 6.1.x (move to 6.2 LTS after April 2027) · **Python 3.14** · HTMX 4.x + Alpine.js + SortableJS, vendored · PostgreSQL |
| Hosting | **Render** web service, Virginia · **Supabase** PostgreSQL, `us-east-1` (project already created) |
| Cost | **Zero to start.** Paid upgrades only when a free limit actually bothers (§2.3) |
| Files | **No uploads.** Every file (quote, contract, photos, ART) lives in the company's Google Drive; the CRM stores an `https` link |
| Devices | Responsive web, installable as a PWA. No native app, no offline mode, no push notifications in the first version |
| Delete | Records are archived (who, when, why) and restored. Leads, prospects, quotes and sites may also be deleted for good (§4.11, owner's decision, 23/12/2026) |
| Data | Migration is manual, typed into the screens. No spreadsheet importer |
| Repository | Public `Viktra-Engenharia/viktra-crm`: code, tests, docs and invented data only. No secrets, no real data |

---

## 1. Requirements

**Functional:** leads and prospects · empreendimentos and obras · orçamentos with stages, contacts and tasks · winning and cancelling a sale · projects with contract and etapas · client notices · parcelas, baixas, cobranças, material costs and cash flow · goals · two areas (Comercial, Pós-venda), each with a *Painel* that holds *Hoje* · access by profile.

**Non-functional:** reachable from any network; recover in ≤ 4 h; RPO ≤ 24 h; strong consistency; server time p95 < 500 ms; every change records who and when; a change shows on colleagues' open lists within ~20 s; usable on a 375 px wide phone screen.

**Size:** 1–5 people at a time, ~100–150 clients, ~600 leads and ~40 contracts a year. Far inside the 500 MB free database. No cache, queue, replica or extra service.

---

## 2. Architecture

```mermaid
flowchart LR
  U["Browsers: computers and phones"]
  subgraph R["Render (Virginia)"]
    D["Django: gunicorn + whitenoise"]
  end
  subgraph S["Supabase (us-east-1)"]
    DB[("PostgreSQL")]
  end
  subgraph GH["GitHub"]
    REPO["viktra-crm (public): code + CI"]
    BK["viktra-crm-backup (private): daily job"]
  end
  GD[["Company Google Drive"]]
  U -->|HTTPS| D
  D -->|session pooler, TLS| DB
  REPO -->|main, tests green| D
  BK -->|pg_dump| DB
  BK -->|age-encrypted| GD
  U -.->|links to files| GD
```

### 2.1 Stack

| Piece | Choice | Why |
|---|---|---|
| Framework | Django | rules, permissions, forms, migrations and audit in one Python codebase |
| UI | server templates + HTMX + Alpine + SortableJS | no Node build and no second codebase; SortableJS also drags by touch |
| Database | Supabase PostgreSQL through the **session pooler** (IPv4), `sslmode=require`, `CONN_MAX_AGE=60`, health checks | managed, real row locks for code allocation |
| Login | `django.contrib.auth` + `django-axes` | no e-mail server needed |
| Audit | `django-simple-history` | who, what and when per model |
| Other | `django-filter`, `rapidfuzz` (duplicate names), `whitenoise`, `gunicorn`, `psycopg`, `dj-database-url` | small and maintained |
| Tests | `pytest`, `pytest-django`, `factory-boy`, `pytest-playwright` | §8 |
| Charts | CSS/SVG bars rendered on the server | a handful of charts need no library |
| Locale | `pt-br`, `America/Sao_Paulo` | "hoje", weeks and months follow the office clock |

**Why not a Supabase-native app** (JavaScript front end + RLS + Supabase Auth): the rules are transactional (payments, estornos, winning a sale) and the visibility rules are per field and per profile. In Django they live in one place and are easy to test; in RLS they would be spread across SQL policies and edge functions. Supabase is used as PostgreSQL only.

### 2.2 Supabase rules
- **Turn off the Data API** in the project settings. Django connects straight to PostgreSQL; an enabled API would expose the tables to anyone holding the public key.
- The database password lives only in Render's and GitHub's secret settings and in the owner's password manager.
- Supabase Auth, Storage and Realtime are not used.

### 2.3 Free plan limits and when to pay

| Limit | Effect | Upgrade when |
|---|---|---|
| Render free sleeps after 15 idle minutes | the next page takes about 1 minute | it bothers the team → Starter, US$7/month |
| Render free: 750 instance-hours a month | enough for one service | — |
| Supabase free: no automatic backup | we rely on our own (§5) | point-in-time recovery becomes worth it |
| Supabase free pauses after 1 week without use | the daily backup job keeps it active | — |
| Supabase free: 500 MB | years of use at this size | near 400 MB → Pro, from US$25/month |

App and database must stay in the same region. If latency from Brazil ever matters, both move together to São Paulo.

### 2.4 Live lists
Lists reload every 20 s and dashboard widgets every 60 s, only while the tab is visible. A single `DataVersion` number goes up on every write; a refresh sends the version it shows and gets `204` when nothing changed. A refresh is skipped while the person is typing, has a form or menu open in the region, or is dragging a card.

---

## 3. Domain

### 3.1 Codes (allocated by the system, never reused)
`LEAD-###` · `PSP-###` (prospect) · `CLI-###` (added at the first won quote) · `EMP-###` (place) · `OBR-###` (added at the first won quote there) · `ORC-###` · `OBR-###-PRO-##` · parcela `ORC-203/P3` · contact `CLI-058/C3`.

### 3.2 Records
| Record | Main fields | Notes |
|---|---|---|
| Lead | name, PF/PJ, phone, e-mail, city, origin, interest, responsável, next contact, note | leaves every list when it becomes a prospect |
| Client (Prospect/Cliente) | codes, name, PF/PJ, document, phone, e-mail, city, address, origin, responsável, note | one record, two codes; phones are not unique (duplicate warning, never a block) |
| Site (Empreendimento/Obra) | codes, type (Residencial/Comercial/Rural/Industrial), address, city | one record, two codes |
| Quote (Orçamento) | title, setor, tipo, stage, status, prioridade, temperature, value (the favourite of its estimated values), Drive link, sent date, strategy, responsável, origin, site, checklist, contract (model, link, dates, signature), loss or freeze data | the sale itself; no versions |
| Project | setor, tipo, situação, value, technical responsável, contract, schedule date, technical data, https links to photos, ART and homologação, observations | born only from a won quote |
| Etapa | name, done, by, when, responsável, deadline, activities, *Não se aplica* reason | materials etapa also has pedido, previsão and recebimento dates |
| Contact | code, client, kind, area (comercial or pós-venda), date, text, who, team, client participants, linked quotes, project, satisfaction | one collection for calls, messages, meetings and visits |
| Task | what, asked by, responsible, deadline, status, optional link | |
| Parcela / Baixa | forma, value, due date, cobrança / value, date, forma, who, estorno | belong to the quote |
| Cost | estimated value per quote; planned and actual purchases | materials only |
| Goal | indicator, who, period, target, optional setor/origin | |
| Checklist models | per service type: quote checklist and conference items | editable by the team |
| History | every change | rows about money follow the same visibility as the data |

People are foreign keys, never names copied into records.

### 3.3 Catalogs
| Setor | Tipos |
|---|---|
| Energia Solar | Fotovoltaico residencial · Fotovoltaico comercial · Fotovoltaico rural · Armazenamento de energia |
| Climatização | Boiler · Aquecedor solar |
| Piscina | Aquecimento de piscina · Automação |
| Elétrica | Adequação · Padrão de entrada · Manutenção · Carregador veicular |

- Quote stages: Novo · Aguardando informações · Aguardando orçamento · Aguardando envio · Em negociação.
- Quote status: aberta · congelada · perdida · ganha · cancelada.
- Loss class: Preço · Escolheu concorrente · Desistiu do serviço · Sem retorno do cliente · Sem viabilidade técnica · Financiamento negado · Outro.
- Origin: Indicação · Base de clientes · Instalação · Evento · Instagram · Site.
- Payment formas: Pix · Boleto · Cartão de crédito · Cartão de débito · Transferência · Dinheiro · Cheque · Financiamento.
- Project situação: Aguardando agendamento · Agendada · Em andamento · Concluída.
- Etapas: Assinatura do contrato, then Levantamento técnico · Compra e recebimento de materiais · Execução de infraestrutura · Instalação e acabamento · Testes e conferência · Entrega ao cliente.

**Checklists are generic and customisable.** No process-specific list has been provided. Every service type starts from the same generic quote checklist; the team edits the list of each type on screen, and can add items to a single quote. Activities and conference items inside the etapas are starting examples, editable the same way.

---

## 4. Rules

### 4.1 Lead, prospect, client
- A quote exists only for a prospect. *Virar prospect* or the first quote converts the lead, carrying its contacts and tasks; the new record keeps "veio do LEAD-…".
- Prospect → client and empreendimento → obra happen at the first win. Both stay in the commercial lists marked "Já é cliente" / "Já é obra".
- *Leads* has three tabs: leads, frozen (prospects with a frozen quote) and lost (prospects whose quotes are all lost or cancelled).

### 4.2 Quotes
- Temperature (Quente/Morno/Frio) exists only in *Em negociação*: asked on entry, cleared on exit.
- **The sent date is never assumed.** Entering *Em negociação* by any path (drag, form, Drive link) asks for the date the quote was sent, prefilled with today, never in the future. A quote already sent is not asked again and is not counted again.
- Quotes have no "next action" field; follow-ups are tasks and contacts.
- A quote may hold several **estimated values** (optional description). One is the favourite, the one the client is most likely to close: until the quote is won, the quote's value *is* the favourite's, so lists, panel and goals read it. Winning keeps the estimates as they were.
- *Observações*, *Estratégia de fechamento* and *O que foi conversado* accept bold, italic, underline and lists. The server keeps only those, with no attributes.
- Freezing requires a resume date. Losing requires a loss class; a resume date is optional.
- Reopening requires an active responsável (and a temperature in *Em negociação*).

### 4.3 Winning and cancelling
- **A quote becomes a project only with the contract signed and a forma de pagamento whose parcelas add up to the closed value.** Both are checked on the server, inside the winning transaction; the dialog shows what is missing and lets the person fill it in.
- The contract is recorded on the quote before winning (a preparar → preparado → enviado → assinado; model, `https` link, dates never future and in order) and may be corrected while the quote is open. A won quote cannot lose its forma de pagamento or its signature.
- **Winning** (one transaction): closed value + site → quote `ganha`; site gets `OBR` if it has none; client gets `CLI` if it has none; a project is created with the contract etapa already done and the six etapas open; a "venda fechada" notice is raised. Double click or two people → one project.
- **A project is born only from a won quote.** Work from before the CRM is entered as a won quote.
- A missing CPF/CNPJ does **not** block winning (owner's decision, 17/12/2026); the prototype still asks for it.
- **Cancelar venda** (Admin or Diretoria, reason required): quote `cancelada`; its project is archived; parcelas stop being collected; recorded payments and purchases stay, and received money keeps counting; if the client has no other won quote and no active project, the CLI code is removed. Reopening the quote clears the signature (a new contract is needed) and allows winning again, which creates a new project.
- Archiving a won quote or its project only hides it, and the dialog says so.

### 4.4 Hoje and follow-up
*Hoje* is a block of each area's *Painel* (§4.10), not a screen or a menu item. The number of tasks that ask for attention (new, late, or concluded and not yet seen by who asked) sits next to *Painel* in the menu.

Comercial *Hoje* shows the logged-in person's tasks (linked to a record, then personal; each *Para mim* and *Pedi para outros*), where they are created, concluded, edited and passed on, and, above them, one compact **Retomar contato** card (hidden when empty; five lines visible, the rest collapsed):
1. leads whose next contact is today or earlier;
2. frozen or lost prospects whose resume date has arrived, until a contact is recorded on or after that date;
3. quotes sent more than 7 days ago with no contact since.

Pós-venda *Hoje*: tasks, *Avisar o cliente*, contracts to sign (open quotes with a contract started, or hot in negotiation and unsigned), projects to schedule, installations in 7 days, late etapas, and *Cobranças a fazer* (Cobrança and Diretoria).

### 4.5 Projects
- A project is born with the signed contract of its quote (§4.3), so nothing is ever scheduled without one.
- Only *Execução de infraestrutura* or *Instalação e acabamento* moves *Agendada* to *Em andamento*.
- *Não se aplica* needs a reason (≤ 200 characters), never for the contract or a done etapa, and can be undone.
- Reunião de entrega: booked and held in the project, needs a Viktra participant; holding it requires notes and satisfaction, and marks the etapa done.
- Concluding is refused while an etapa is open; open tasks and an outstanding balance ask for confirmation.

### 4.6 Avisar o cliente
Events (venda, cobrança, compra, previsão de materiais, agendamento, prazo, instalação, reunião de entrega) collect into one pending notice per project, addressed to the client's responsável. Cobrança events are visible only to Cobrança and Diretoria; purchase events only to Diretoria. **A recorded contact resolves only the events its author can see**; the rest stay pending for who can. The system sends nothing to the client.

### 4.7 Money
- Parcelas must add up to the quote value (integer cents). The forma may be agreed while open or won; payments only once won; after winning with parcelas, only Cobrança and Diretoria change the forma.
- A wrong payment is never deleted: it is reversed (*estornada*). Partial payments allowed.
- Cobrança: date, who, link; recording it removes the line from the pending list.
- Costs: one estimated value per quote (empty = not informed); planned purchases become actual ones. Cash flow lists entries and exits by date and warns of *falta de caixa*; a director may record *avanço autorizado* with a reason, which blocks nothing.
- Out of scope: invoices, boleto/Pix issuing, interest and fines, bank reconciliation.

### 4.8 Profiles
Accounts are created by Admin or Diretoria; there is no self-signup. Everyone uses both areas.

| Profile | Sees and does |
|---|---|
| Equipe | ordinary records and tasks |
| Cobrança | plus parcelas, payments, cobranças and receipts |
| Admin | plus accounts and team passwords (not directors' accounts or Cobrança passwords); cancels sales; deletes for good |
| Diretoria | everything, including costs, cash flow and *avanço autorizado*; defines goals; grants Diretoria and Cobrança; cancels sales; deletes for good. At least one active director |

The server enforces every restriction: restricted data is never sent to a profile that may not see it, including inside history, search and counts.

### 4.9 Goals
Indicator + who (company or person) + period (month, quarter, year) + target + optional setor/origin. Only what the CRM counts by itself: new leads, conversions, contacts, follow-ups, technical visits, quotes sent and value sent, closed value and sales, received value (Cobrança and Diretoria), after-sales meetings, completed projects. Pace uses business days.

### 4.10 Dashboards and alerts
- The *Painel* is the start page. Comercial, top to bottom: *Minhas metas*; two columns, *Hoje* (§4.4) on the left and the charts on the right (negotiation temperature and quotes by stage, stacked columns by opening month); the quote Kanban. A phone stacks them in that order. *Todos / Meus* applies to the charts and Kanban only; *+ Orçamento* is at the top.
- Pós-venda *Painel*, same shape: after-sales goals on top, *Hoje* beside project counts, completed services by period, alerts, meetings and projects short of cash (Diretoria), and at the bottom, instead of the Kanban, the 14-day installation schedule.
- Alert thresholds (days): contract pending 5 · not scheduled 7 · etapa stuck 10 · quote without reply 7 · meeting without notes 1 · after-sales without contact 30 · cobrança window 7.

### 4.11 Deleting for good
- Only Admin and Diretoria. Leads, prospects/clients, quotes and sites; everyone else archives.
- Everything linked goes too (quotes, sites, contacts, tasks, projects, parcelas), and the dialog lists it all before the button.
- **Refused when money is registered** in any of it: any payment (even reversed) or a purchase with a real cost.
- The history of the deleted rows goes too. What stays is one line with the code, who and when, without names, phones or values. Codes are not reused.
- It cannot be undone. Backups made before it still hold the data until they expire.

---

## 5. Security, backup, operation

- Login on every page except the login page, `/health` and static files. Temporary password changed at first login; a forgotten one is reset by an Admin. Passwords ≥ 10 characters; 5 wrong attempts lock for 15 minutes. "Manter conectado" lasts 30 days, otherwise 12 h.
- HTTPS only, HSTS, secure cookies, CSRF; `manage.py check --deploy` clean.
- **Backup:** a private repository runs a daily GitHub Actions job (03:00 Brasília): `pg_dump` → encrypted with `age` → Google Drive (`rclone`); 30 daily + 12 monthly. The decryption key exists only in the owner's password manager and on paper. The job writes a `BackupRun` row; a red banner appears when the last good backup is older than 26 h.
- **Restore drill** before go-live and every 3 months: restore a copy into a local database and compare row counts.
- **Monitoring:** `/health` (database and backup age) as Render's health check; e-mail from Render on failed deploys and from GitHub on a failed backup.
- **LGPD:** data is stored in the United States, with Supabase and Render as operators; a short privacy note records it. Export/anonymise a person is delivered before go-live with real data.

| Failure | Response |
|---|---|
| Bad deploy | roll back to the previous deploy in Render |
| Bad migration or mass edit | backup before risky deploys; history to inspect and revert |
| Supabase lost | restore the last backup into a new project (≤ 4 h) |
| Provider ends the free plan | standard Django + PostgreSQL: restore and deploy elsewhere |

---

## 6. Trade-offs

| Chosen | Alternative | Revisit when |
|---|---|---|
| Django + HTMX | FastAPI + React, or Supabase-native | a native app or public API is needed |
| US East, free plans | São Paulo (Cloud Run or Fly.io + Supabase) | latency bothers, or data must stay in Brazil |
| Responsive web + PWA | native app | offline work or push notifications become essential |
| Drive links | uploads in Supabase Storage | files must be restricted by profile |
| Polling | WebSockets | many more users |
| One record, two codes | separate tables | — |
| Own CRM | off-the-shelf | time-to-value outweighs fit |

---

## 7. UI and brand

From the Viktra landing page ("Obra em campo"), as implemented in `mockup/assets/style.css`.

- Colours: navy `#0e1e48`, orange `#fc6e00` (fills, never text on light), orange ink `#b84f00`, cream background `#f8f2e5`, surface `#fdf9f0`, danger `#b3261e`, ok `#1f7a4d`. Light and dark themes.
- Type: Oswald for headings and buttons, Montserrat for text, self-hosted. No rounded corners, shadows or gradients.
- Status is always written in words; colour is never the only signal. Visible focus; 44 px touch targets.
- **Menu** — Comercial: Painel, Orçamentos, Leads and the group *Cadastros* (Prospects, Empreendimentos, Metas), collapsed unless the page is one of them, the same for every profile. Pós-venda: Painel, Clientes, Projetos, Obras (and *Fluxo dos projetos* for Diretoria).
- **Phone** (same screens, another arrangement; as in the prototype):
  - ≤ 820 px: top bar; bottom bar with three shortcuts and *Menu* (Comercial: Painel, Orçamentos, Leads · Pós-venda: Painel, Projetos, Clientes); *Menu* covers the screen with everything else. Kanban columns swipe one at a time and each card has *Mover etapa*, which goes through the same rule as dragging.
  - ≤ 700 px: each table row becomes a card with every value labelled (the goal history grid keeps scrolling); only the search field shows, the other filters open with *Filtros*; dialogs fill the screen with the confirm button always visible; form fields use 16 px text.
- **PWA:** manifest, icons and standalone display, so it can be added to the home screen. No offline cache of data.

---

## 8. Tests and delivery

| Layer | Proves | Runs |
|---|---|---|
| `pytest` with PostgreSQL | rules, permissions, transactions, queries | every push |
| Access table | every URL declares who may open it, checked for anonymous and each profile | with `pytest` |
| Browser journeys (Playwright) | what only a browser shows: swaps, drag, two people, phone screen | CI job; few and deterministic |

- Tests never use a remote database. No automatic reruns: a flaky test is fixed or removed.
- Render deploys `main` only after CI passes.
- The repository is public: only invented data in code, seeds and screenshots.

**Success:** logging a contact takes under 30 s · no duplicate clients after week 4 · a restore under 4 h · dashboards under 1 s.

---

## 9. Risks and open points

**Risks:** adoption (*Hoje* must be the page people open first) · free plans changing · personal data on the internet · scope growing toward an ERP · a single developer (keep this document, tests and a runbook current).

**Open:** real checklists and etapa activities from engineering (start generic) · a custom domain · a quote generator of our own.
