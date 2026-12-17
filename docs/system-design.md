# Viktra CRM — System Design (v0.15)

> **Status:** **design closed.** All defaults accepted by the owner on 2026-12-03 (including: meeting notes visible to everyone, client-side meeting participants recorded by name). Implementation plans: `docs/superpowers/plans/`. Visual reference: the HTML mockup in `mockup/`. **Vocabulary:** `mockup/GLOSSARIO.md` is the source of truth for every domain word; this document, the plans, the screens and the code follow it.
>
> **2026-12-16 (v0.4 prototype): supersedes the older text below where they disagree.** (1) Comercial menu: Painel · Hoje · Orçamentos · Leads · Prospects · Empreendimentos · Metas. (2) Quote stages: Novo · Aguardando informações · Aguardando orçamento · Aguardando envio · Em negociação; temperature exists only in *Em negociação* (asked on entry, cleared on exit), and marking a quote as sent moves it there. (3) Quotes no longer have *próxima ação* or its deadline (use tasks); leads keep their next-contact date. (4) *Reunião* becomes *Contato* (call, message, e-mail, meeting, visit and so on), one collection that can link several quotes; a follow-up counts once per contact. (5) A task may have no link; the link to a prospect and/or quote (also lead or project) is optional; *Da equipe* is removed. (6) Orçamentos is a list, not a Kanban, and has no stage funnel. (7) Comercial *Hoje* shows only the logged user's tasks (client activities and personal activities); client notices remain on pós-venda *Hoje*. (8) Comercial *Painel*: my goals, today's tasks, stacked bar of negotiation temperature, stacked bar of quotes by stage and the quote Kanban; *Precisa de intervenção* is removed. (9) Prototype storage key `viktra-crm-prototipo-v12`. (10) The two Painel charts are stacked columns by the month each quote was opened (last 6 months), height in R$.
>
> **v0.15 (2026-12-14): decisions from prototype versions V0.1 to V0.3 that the real system must carry.** Taken from the code of the mockup (`mockup/assets/`), the reference for the screens until Phase 2. Where this note and an older section disagree, this note wins.
> - **Profiles and what each sees.** Every account uses both areas. *Equipe*: normal work. *Cobrança*: payment forms, parcelas, baixas, estornos, cobranças, the *Cobranças a fazer* list on pós-venda Hoje, the parcela alert and the recebimentos. *Admin*: accounts and team passwords, except directors' accounts and *Cobrança* passwords; no goals. *Diretoria*: everything *Cobrança* sees, plus cost data, cash flow, *avanço autorizado* and the purchase notices; defines goals (this supersedes the v0.9 and v0.11 wording that gave *Admin* the goals); grants and removes the *Diretoria* and *Cobrança* profiles, changes directors' accounts and resets the passwords of directors and of *Cobrança*; there is always at least one active director. Once a quote is won with parcelas, only *Cobrança* and *Diretoria* change the payment form. Restricted history rows follow the same rule.
> - **Next action, tasks and follow-ups.** The *próxima ação* (text and date) is required on every open quote and is not a task. A *tarefa* is a request between people (a fazer, em andamento, concluída); the requester confirms with *Ok, vi*; a task can be passed to someone else. Meeting action items become tasks. A *follow-up* is a contact on a quote that already had one; the first contact is not a follow-up, and the two counts are never added together.
> - **Parcelas with cobrança.** Parcelas belong to the quote (v0.14). A cobrança is recorded per parcela with date, who and link; a new one replaces the previous one and the history keeps it; only won quotes with a balance; the system sends nothing. *Cobranças a fazer* lists the parcelas overdue or due soon that are not yet charged; recording one removes the line. An overdue parcela of a won quote raises an *Alta* alert in Comercial, visible only to *Cobrança* and *Diretoria*.
> - **Estimated cost x purchases, cash flow, director's decision.** Per quote: one *custo estimado* set by *Diretoria* (empty means "not informed", zero is zero). *Compras previstas* (value and date) become *compras realizadas*; a favourable difference shows only after the purchases are marked concluded, an overspend shows at once. Materials only: no labour, no item list, no supplier in any notice. *Fluxo do projeto*: entries (parcelas received and to receive) and exits (purchases) by date with a running balance; *falta de caixa* is the lowest balance from today on, with its date; overdue parcelas stay out of the balance. A director may record *avanço autorizado* with a written reason, name, date and shortfall; it blocks nothing, and the warning returns if the shortfall grows beyond the authorised amount. Only *Diretoria* sees this block.
> - **Projeto stages (etapas).** Every project has the contract (step 1) and six fixed etapas, in any order: Levantamento técnico · Compra e recebimento de materiais · Execução de infraestrutura · Instalação e acabamento · Testes e conferência · Entrega ao cliente. Each has a responsável (defaults to the project's), an optional prazo, activities inside it, and *Não se aplica* with a written reason (up to 200 characters; never for the contract; never on a done etapa; undoable). The materials etapa records dates only (pedido, previsão de entrega, recebimento; recebimento not before pedido). An etapa with a passed prazo appears in *Etapas atrasadas* on pós-venda Hoje (*Meus* filter available). Only marking *Execução de infraestrutura* or *Instalação e acabamento* moves a project from *Agendada* to *Em andamento*, and only with the contract signed. New service type: *Armazenamento de energia* under Energia Solar.
> - **Itens de conferência.** Each service type has a model list, editable by the team (Projetos, *Modelos de conferência*). A new project receives a copy in the *Testes e conferência* etapa; the project can add and remove items (removal stays in the history). Existing projects do not change. The example lists are provisional until engineering confirms them.
> - **Contract.** Four situations: *a preparar*, *preparado*, *enviado*, *assinado*. Fields: model, link (http or https), prepared and sent dates (not in the future; sent not before prepared), signature date (not in the future, not before prepared or sent). Only the signature releases scheduling; sending does not. Signing marks the contract etapa as done.
> - **Avisar o cliente.** Venda fechada, contrato, cobrança, compra, previsão de entrega, agendamento, mudança de prazo, instalação concluída and reunião de entrega each add an event to the project's single pending notice, addressed to the client's *responsável pelo relacionamento*. One registered contact (ligação, WhatsApp, e-mail or visita, with its text) clears all pending events of the project and is stored in the client's history. Cobrança events are visible only to *Cobrança* and *Diretoria*; purchase events only to *Diretoria*. The system never sends anything to the client.
> - **Reunião de entrega.** Booked from the project's *Entrega ao cliente* etapa and held in the project, not in the general meeting form. Requires at least one Viktra member; client participants are free text. One open booking per project; rescheduling is allowed until it is held. Holding it requires notes (up to 2000 characters) and satisfaction (*Satisfeito*, *Satisfeito com ressalvas*, *Insatisfeito*); recording it marks the *Entrega ao cliente* etapa as done.
> - **Concluding a project.** Refused while any etapa is neither done nor *Não se aplica*. Open tasks linked to the project, and an outstanding balance (only for *Cobrança* and *Diretoria*), require confirmation. Overdue parcelas keep alerting afterwards.
> - **Prototype only.** The prototype's browser storage key is now `v10`: data saved by earlier prototype versions in a browser no longer appears. Prototype data stays in each browser, so a hidden field only demonstrates a rule; the real protection is enforced by the server (§5).
>
> **v0.14 (owner, 2026-12-10): payments belong to the orçamento, plus checklist and notes.** Decisions taken while building the mockup. (1) **Parcelas belong to the Quote, not the Projeto** (code `ORC-203/P3`). A parcela has a forma (Pix, boleto, cartão…), a value and a due date; each parcela receives one or more **baixas** (value, date, forma, who), so part-payments and mixed forms work. A wrong baixa is never deleted: it is **estornada** (kept, struck through, with who and when). The forma can be agreed while the quote is open or won; baixas only once it is **won**; the parcelas must add up to the quote value (compared in integer cents). (2) **Project situação** drops *Aguardando contrato* and *Cancelado*: the four values are *Aguardando agendamento · Agendada · Em andamento · Concluída*. The **contract stays mandatory**: it is still step 1 and scheduling is refused until `contrato_assinado_em` is set; "contratos para assinar" is now "projects without a contract". A cancelled project is an **archived** one, with the reason. (3) **Parcela vencida** moves from Pós-venda to **Comercial**, severity **Alta**: the payment belongs to the quote. (4) **Metas:** the target stays fixed (set by Admin); the **realized** moves with each baixa (and drops on an estorno) and a **previsto** (parcelas due until the end of the period) is shown. New indicator **Valor recebido** (group *Financeiro*) next to *Valor fechado*: selling and receiving are different things. (5) Each Quote has a **checklist** per type (setor + tipo; the model lists are empty until defined, items can be added by hand) and the Project's *Observações técnicas* field is replaced by an **Observações** tab. The *Alterações* tab is now *Evolução*. Comercial menu order: Painel · Hoje · Leads · Orçamentos · Prospects · Empreendimentos · Metas. Out of scope: invoices, boleto/Pix issuing, interest and fines, bank reconciliation.
>
> **v0.13 (2026-12-08): browser-journey tests.** After studying how a senior developer's monorepo (Karlbruder) tests whole user journeys in a real browser, the project adds a second test layer next to `pytest`: **Playwright for Python journeys** against Django's `live_server`, run as their own CI job (new **§8.1**). Nothing in the product changes. Phase 0 gains a harness task (plan Task 8), Phase 1 a list of Comercial journeys (plan Task 20), and Phase 2's pós-venda journeys are deliberately written **after** each pós-venda flow's spec closes, because those flows are expected to become more specific.
>
> **v0.12 (owner, 2026-12-07): a warmer ("solarized") light theme.** Pure white was harsh on the eyes, so the light theme's page and cards move to warm cream (`--bg #f8f2e5`, `--surface #fdf9f0`, warm hairlines), see §7. Navy, orange, type and shapes are unchanged; the dark theme is unchanged; printing stays on white paper. The cream is as warm as it can be while orange-ink text keeps 4.5:1.
>
> **v0.11 (owner, 2026-12-07): configurable goals (metas).** A goal (`Goal`) = **indicator** + **who** (the company or one member) + **period** (month, quarter or year) + **target** + optional **filter** (setor, origem). Only indicators the CRM counts by itself from what the team already records: *Prospecção* — new leads, leads converted to prospect, contacts logged, technical visits held; *Funil* — quotes sent (count) and value sent; *Fechamento* — closed value and deals won; *Pós-venda* — after-sales meetings held and projects completed. Credit goes to the quote/lead responsável, to whoever logged the contact, to the meeting participants, or to the project's technical responsável. Each period keeps its own goals (editing December never rewrites November), so the history shows who hit each one; Admin creates, edits, archives and **copies last month's goals**. Progress shows the expected pace for today (business days). Conversion rate and average ticket are deliberately **not** goals (too noisy at a few deals a month / reward refusing small jobs); an effort goal goes with a result goal. New **Metas** screen; the dashboards show the viewer's goals and the company's.
>
> **v0.10 (owner, 2026-12-07): no versions inside the orçamento.** Until Viktra has its own quote generator, the quote document (spreadsheet, PDF) is made outside the CRM and kept in the company's Google Drive. The `Quote` stores only its **value**, a **Drive link** (`drive_link`, https only) and the date it was **sent** (`sent_on`); `QuoteVersion` is dropped. Winning asks for the **closed value** (prefilled) and the site; value and link changes are kept by the history. A generator with versions and equipment options is a later feature.
>
> **v0.9 (owner, 2026-12-07): on the internet, with login, and our own backup.**
> - **The office-PC server is dropped.** Django runs on **Render** (web service; free plan to start, the Starter plan, about US$7/month, when the ~1 min wake-up after 15 idle minutes bothers the team). The database is **PostgreSQL on Supabase** (free plan); attachments go to **Supabase Storage** (private bucket). App and database sit in the **same region (US East / Virginia)**: Render has no Brazilian region, and a page makes dozens of queries, so they must not cross the equator (~1 ms per query instead of ~120 ms). SQLite, waitress, the Windows service, firewall/LAN rules and Tailscale drop out. **Hostnet** keeps only the domain: an optional `crm.<domain>` CNAME points to Render (free HTTPS).
> - **Login replaces "Quem é você?"** (§5): accounts created by an Admin (no self-signup), two profiles, **Equipe** and **Admin**, lockout after repeated wrong passwords, HTTPS only. **Everyone uses both areas (Comercial and Pós-venda)** and sees every record; an account is never tied to one area (owner, 2026-12-07), and login opens the area the person used last. Admin also guards the admin screens.
> - **Our own backup, independent of the providers** (§5): a daily job in a private GitHub repository dumps the database and the files, **encrypts** them and stores them in the company's Google Drive (30 daily + 12 monthly). The app shows a banner when the last one is older than 26 h; a restore drill is a go-live gate. The daily job also keeps the free Supabase project from pausing.
> - **Lists refresh themselves** (§2.1) every 20 s **while the browser tab is visible**; dashboard widgets every 60 s. A refresh that finds nothing new costs one tiny query and sends nothing back.
> - **Real usage:** 1–5 people at a time (fewer during the day), about 100–150 clients.
>
> **v0.8 (owner, 2026-12-04): Lead → Prospect → Cliente.**
> - New entity **Lead** (`LEAD-###`): a contact not yet qualified (name, phone, origin, interest, responsável, next contact, contacts made). It becomes a Prospect with *Virar prospect* or when its first orçamento is created (an orçamento exists only for a prospect). **Unlike Prospect → Cliente, the lead disappears:** its data and contacts move to the new `Client` (which records "veio do LEAD-031"), and it leaves every list.
> - The **Leads futuros** screen becomes **Leads**, with three tabs: **Leads** (the `LEAD` records), **Congelados** (prospects with at least one frozen orçamento) and **Perdidos** (prospects whose orçamentos were all lost). The last two list **prospects, not orçamentos**; both are derived, not stored.
>
> **v0.7 (ubiquitous-language glossary + the engineer's answers, 2026-12-04):**
> - **No more "Oportunidade" / `Deal` / `OPO`.** The **Orçamento** (`Quote`, `ORC-###`) is the sale itself, from first contact to closing, and keeps its priced proposals as **versions** v1, v2… (`QuoteVersion`).
> - **The orçamento *generates* a Projeto when won;** it does not turn into one. Two other records *change name* instead, and neither disappears: **Prospect → also Cliente** (`PSP` + `CLI`) and **Empreendimento → also Obra** (`EMP` + `OBR`, one `Site` record). Converted records stay in the commercial lists with a **"Já é cliente" / "Já é obra"** mark, so a seller never treats a returning client as a first contact; a returning client's new orçamento reuses the same record.
> - **Empreendimento = a place** (one address of one client). The old meaning (a condominium grouping many clients) is dropped. A Site stores only **tipo** (Residencial/Comercial/Rural/Industrial) and **address with map link**; technical data (UC, concessionária, padrão de entrada, telhado, potência, equipamentos…) moves into the **Projeto**.
> - **The contract is an activity inside the Projeto**, done by pós-venda: the first step of every project, new situação **Aguardando contrato**, and no scheduling before it is recorded. The separate `Contract` entity and the `CTR` code are gone.
> - New: **Prioridade** (Alta/Média/Baixa, importance to Viktra; separate from temperatura), **Metas** (R$ sold per month, company and per seller), **Leads futuros** screen (lost + frozen orçamentos; a loss needs a **classification**), **Arquivar** on every record instead of deleting, additive (AND) filters, and two areas in the UI (**Comercial** and **Pós-venda**).
> - Still open: the list of etapas per service (engineer: later) and equipment options (kits) inside a version.
>
> **v0.6 (plan review):** the team is not expected to run the business on the system before each feature's phase, so Phase 1 exits on tests + walkthrough and the adoption target moves to Phase 2; the existing client list is imported in Phase 2; off-site backups are encrypted and a stale backup shows a banner in the app; the code lives in a private git remote; attachments are served by the app; LGPD export/anonymize and an archived-client restore are in Phase 1; Python version is verified against Django's support table before building.
>
> **v0.5 (CEO request): a meeting history per client** — scheduled and held meetings with notes the CEO adds after each one, action items that become tasks, full-text search, and a client timeline. See F11, §3.6 and the new dashboard items in §4.
>
> **What changed in v0.4 (since v0.3)**
> - **You are the solo developer, and nothing from the old Contract Builder is reused or migrated.** The stack becomes **Django + HTMX** (§2); Alembic, FastAPI and React drop out.
> - **Visual identity follows the Viktra landing page** ("Obra em campo": navy `#0e1e48`, orange `#fc6e00`, Oswald + Montserrat) — §7.
> - **A dashboard is a first-class feature** — §4. It answers: how many clients, services done this week/month/year, prospects ready to become clients, clients that need the most attention, plus the extras I judged useful.
> - Contract *document generation* is deferred (templates arrive later); contract *tracking* stays in the sale chain.
>
> **Recommendation in one line:** a boring Django monolith on Render with PostgreSQL on Supabase, behind a login, with our own encrypted daily backup, organised as **Lead → Prospect / Empreendimento → Orçamento (versions)** in the commercial area and **Cliente → Obra → Projeto (contract first)** in pós-venda, where winning an orçamento is the one event that generates the Projeto and turns the prospect into a client and the empreendimento into an obra, with a **Hoje + dashboard** home screen per area that makes the team want to log contacts. Scale is irrelevant; adoption, duplicates, backups and account security are the real risks.

---

## 0. Inputs and decisions

### 0.1 What the spreadsheets showed (measured)
`1. CRM.xlsx`: 4 lead tabs, 169 leads. **158/169 have no address**; **108/184 rows have no VA**; **8/66 VA codes repeat**; **13/166 phone numbers are shared** by more than one name; *Status* mixes funnel stage (Novo, Em Negociação) with parked states (Congelado, Sem Retorno, Perdido, Nutrição); **próximo contato drives the daily work** (many rows say "retomar em janeiro"). `4. Cadastro Clientes.xlsx`: contracts (60-column rows), a client registry with Drive/Canva folders, and a payments sheet.

### 0.2 The engineer's templates (`0.1 Clientes`, `0.2 Obras`, `0.3 Projetos`)
Design input from the engineer who helped with the sketch; they are a schema proposal (one example row, no data to import).
- **Cliente** `CLI-###`: reference name, *prospect de origem*, responsável principal/secundário (função, telefone, e-mail).
- **Obra** `OBR-###`: cliente, empreendimento de origem, tipo (Residencial/Comercial/Rural/Industrial), map link, address split into rua…CEP.
- **Projeto** `OBR-###-PRO-##`: Setor, Tipo, Atividade, obra, orçamento de origem, situação, dates, description.
- Codes were pre-listed in the sheets — a hand-kept counter like the old `Nº VA` tab. The system allocates codes instead.

### 0.3 Decisions (cumulative)
| Topic | Decision |
|---|---|
| Developer / stack | **Solo developer.** Django 6.1 (move to the 6.2 LTS when it ships) on the newest Python that Django officially supports — 3.15 is installed but must be confirmed in Django's support table, otherwise 3.14/3.13 via the `py` launcher + HTMX/Alpine, **PostgreSQL** (Supabase). Old Contract Builder: **not reused, not migrated**. |
| Hosting | **Render** (Django, US East) + **Supabase** (PostgreSQL + Storage, US East), free plans to start; Render Starter when the wake-up delay bothers. Code in the public repository `Viktra-Engenharia/viktra-crm` (no secrets, no real data); a push to `main` that passes the tests deploys. |
| Access | **Internet, login required.** Accounts created by an Admin; profiles Equipe / Admin; everyone uses both areas; every action is attributed to the logged-in person. (Until v0.8: office LAN, no login, a "Quem é você?" picker.) |
| Backup | **Ours, daily, encrypted, in the company's Google Drive**, made by a scheduled job outside the app; the providers' own backups are not relied on. |
| Live lists | Lists refresh every 20 s and dashboard widgets every 60 s, only while the tab is visible (§2.1). |
| Vocabulary | `mockup/GLOSSARIO.md` (v0.8). "Oportunidade", "Proposta Comercial" and "Leads futuros" are not used. |
| Codes | One code per domain object (§3.1): `LEAD`, `PSP`, `CLI`, `EMP`, `OBR`, `ORC`, `OBR-###-PRO-##`. |
| Lead | A contact not yet qualified (`LEAD-###`). Becomes a Prospect by *Virar prospect* or by creating its first orçamento; then it **disappears** from every list and only the Prospect remains (with "veio do LEAD-…"). A lead that goes nowhere is archived. |
| Areas | **Comercial:** Painel · Hoje · Prospects · Orçamentos · Leads · Empreendimentos. **Pós-venda:** Painel · Hoje · Clientes · Projetos · Obras. Same data, different lists. |
| Structure | **Site** = Empreendimento (`EMP`, a place of one client) that becomes also an **Obra** (`OBR`) at its first won orçamento; an obra holds many **Projetos** (each service: Solar, Boiler…). A Projeto can also be created directly on an obra (service agreed without an orçamento, e.g. maintenance). |
| Prospect/Client | One record, two codes: `PSP-###` when the lead is qualified (or at a direct registration), `CLI-###` added at the first won orçamento. It stays in Prospects with a **"Já é cliente"** mark; a new orçamento for a client reuses the record. |
| Orçamento | One record per sale (`ORC-###`) with a **value** and a **link to its document in the company's Google Drive** (no versions since v0.10). Stage Novo → Contato feito → Visita técnica → Orçamento enviado → Negociação; status aberta · congelada · ganha · perdida. Site optional until it is won. **Winning** asks for the closed value and the site. |
| Leads (screen) | Tabs **Leads** (`Lead` records), **Congelados** (prospects with ≥ 1 frozen orçamento; resume date required on the freeze) and **Perdidos** (prospects whose orçamentos were **all** lost; classification required, resume date optional). The last two are **derived lists of prospects**. Reopening an orçamento sends it back to the board and the prospect leaves the tab. |
| Prioridade / Temperatura | Prioridade Alta/Média/Baixa = importance **to Viktra**; temperatura Quente/Morno/Frio = **the client's** interest. Both on the orçamento. |
| Metas | Configurable goals (v0.11): indicator + who (company or member) + period (month/quarter/year) + target + optional setor/origem filter, from a fixed catalog of indicators the CRM counts itself (§3.2 decision 11). |
| Contract | The first etapa of the Projeto (not an activity), done by pós-venda (signed date + file; see v0.15 for model, link and dates). |
| Projeto situação | Aguardando agendamento · Agendada · Em andamento · Concluída. Scheduling requires the contract (step 1); a project without one is listed as "sem contrato". A cancelled project is an **archived** one, with the reason. |
| Site fields | Tipo + address (with map link) only; technical data lives on the Projeto. |
| Delete | **Nothing is deleted:** every record can be archived (who, when, why) and restored. |
| Filters | List filters combine with AND. |
| Services | One pipeline for all Tipos; contract document templates per Tipo **later** (boiler secondary). |
| Setor → Tipo | Dependent catalogs (§3.3); Boiler under Climatização; *Manutenção* is only an Atividade. |
| Existing contracts | Not important: ignored. |
| Look | Viktra landing-page identity (§7). |

---

## 1. Requirements & Capacity

**Functional** (phase in §8):
| # | Capability | Replaces | Phase |
|---|---|---|---|
| F1 | Prospects/Clientes (+ responsáveis) with duplicate warning and the "Já é cliente" mark; Empreendimentos (Site: tipo + address) in Phase 1; Obra/Projeto in Phase 2 | sheets 0.1–0.3, Cadastro Geral | 1–2 |
| F2 | **Leads** (capture, contact log, *Virar prospect*) and the **Orçamento** pipeline: etapa, status, prioridade, temperatura, responsável, origem, próximo contato, value + Drive link; interaction timeline; Leads screen tabs Congelados / Perdidos (prospects) | CRM / Backlog / Prospectar tabs | 1 |
| F3 | **Hoje** (overdue + due today) and **Dashboard** (§4), per area | scanning dates in sheets | 1, grows each phase |
| F4 | **Winning an orçamento** (closed value + site) generates the Projeto, turns the empreendimento into an obra and the prospect into a client, in one transaction; **Metas** | Gerar Contrato columns | 2 |
| F5 | Contract as the **first etapa of the Projeto** (pós-venda): signed date + uploaded signed file; a project with no signed contract cannot be scheduled and is listed as "sem contrato" | FECHADOS columns | 2 |
| F6 | Parcelas (installments) and receivables, per **Orçamento**: forma, value and due date per parcela; baixas (part-payments) and estornos; Valor recebido goal | Controle Financeiro | 3 |
| F7 | Etapas: the contract plus six fixed etapas for every Tipo (v0.15); the activities and conferência items per Tipo are still to be defined by engineering | FECHADOS columns | 2 (contract step + free list), 3 (lists per Tipo) |
| F8 | Contract **document generation** per Tipo (DOCX/PDF, values in words) | AutoCrat + Docs | 4, when templates arrive |
| F9 | After-sales: maintenance and warranty reminders | — | 4 |
| F10 | Optional import of the open leads from the legacy tabs (dry-run + review) | — | 1 (optional) |
| F11 | **Meeting history per client** (CEO request): schedule meetings, add notes afterwards, decisions, action items → tasks, attachments, search, printable history | WhatsApp/memory/paper notes | 1 |

**Non-functional:** office hours, reachable from any network (office, phone, home); recover in ≤ 4 h; RPO ≤ 24 h; strong consistency; p95 < 500 ms server time (plus ~150 ms of internet round trip from Brazil); every change records *who* and *when*; a change made by one person shows on the others' open lists within ~20 s.

**Capacity:** **1–5 people at a time** (fewer during the day), ~100–150 clients, ~600 leads and ~40 contracts a year → ~40 MB/yr of rows (+ files), far below the free database's 500 MB. Live lists: 5 people × 3 refreshes a minute × 8 h ≈ 7,000 small requests a day (< 1 per second), most answered "nothing new". Dashboard queries run over thousands of rows. **No cache, queue, replica or extra services.**

---

## 2. Architecture — Django modular monolith

```mermaid
flowchart LR
  U["Browsers (office, phones, home): HTMX + Alpine pages, login"]
  subgraph Render["Render — US East (Virginia)"]
    subgraph Web["Web service — gunicorn"]
      subgraph Django["Django project"]
        A1["core: codes, actor, audit, settings"]
        A2["crm: leads, clients, responsibles, quotes, interactions, meetings, tasks, targets"]
        A3["sites: sites (EMP/OBR), projects + steps"]
        A4["documents: contract generation (Phase 4)"]
        A5["finance: installments"]
        A6["dashboard: queries + widgets"]
        A7["catalogs: setor, tipo, atividade, origem"]
      end
    end
  end
  subgraph Supa["Supabase — US East"]
    DB[("PostgreSQL")]
    FS[["Storage: private bucket (contracts, uploads)"]]
  end
  subgraph GH["GitHub"]
    REPO["viktra-crm (public): code + tests"]
    BK["viktra-crm-backup (private): daily backup job"]
  end
  GD[["Company Google Drive: encrypted backups"]]
  U -->|HTTPS| Django
  Django --> DB
  Django --> FS
  REPO -->|push to main, tests green → deploy| Web
  BK -->|pg_dump + files| DB
  BK --> FS
  BK -->|age-encrypted| GD
  BK -->|"backup row (banner)"| DB
```

**Stack and why**
| Piece | Choice | Reason |
|---|---|---|
| Framework | Django 6.1, Python version per §0.3 | forms, validation, migrations, admin for catalogs, ORM aggregations for the dashboard, all built in; one language; conventional layout is easy for AI agents to extend with tests |
| UI | Server-rendered templates + **HTMX** (partial updates) + **Alpine.js** (small interactions) + **SortableJS** (kanban) | no Node build, no second codebase; each dashboard widget can load as its own partial |
| DB | **PostgreSQL on Supabase** (free plan, US East), reached through Supabase's **session pooler** (IPv4) with `sslmode=require`, `CONN_MAX_AGE=60` and health checks | managed, shared by every user over the internet; real row locks for the code allocator; full-text search in Portuguese (`unaccent` + `portuguese` config) |
| Hosting | **Render** web service (US East): `gunicorn`, build = install + `collectstatic`, start = `migrate` + gunicorn, health check `/health`; free plan sleeps after 15 idle minutes (first request ~1 min), Starter (~US$7/month) never sleeps | no server to administer; deploy = `git push`; HTTPS and an optional custom domain (`crm.<domain>` CNAME at Hostnet) included |
| Files | **Supabase Storage**, private bucket, via `django-storages` (S3 protocol); always served through a Django view that checks the login | Render's disk is wiped on every restart |
| Login | `django.contrib.auth` + `django-axes` (lockout) | built in, well understood; no e-mail server needed (an Admin resets passwords) |
| Audit | `django-simple-history` | per-model "who/what/when" without hand-written audit tables |
| Other | `django-filter` (lists), `openpyxl` (optional lead import), `rapidfuzz` (duplicate names), `whitenoise` (static), `gunicorn` (server), `psycopg` + `dj-database-url` (database), `pytest-django` + `factory-boy` (tests), `pytest-playwright` (browser journeys, §8.1) | small, boring, maintained |
| Fonts/JS assets | **Vendored** in the app's static files (Oswald, Montserrat, HTMX, Alpine, SortableJS) | no third-party CDN to trust or wait for |
| Development | Local **PostgreSQL** on the developer PC for runserver and tests; **GitHub Actions** runs two jobs on every push, each with a PostgreSQL service: the fast `pytest` suite and the browser journeys (§8.1); Render deploys only after both pass | tests run against the same database engine as production |
| Charts | Server-rendered SVG/CSS bars (a handful of simple charts); add a chart library only if a real need appears | fewer moving parts |
| Locale | `LANGUAGE_CODE="pt-br"`, `TIME_ZONE="America/Sao_Paulo"`, Brazilian number/date formats | week/month boundaries and "hoje" must match the office clock |
| Code language | English identifiers (`Client`, `Site`, `Quote`, `Project`…); Portuguese UI labels | glossary: `mockup/GLOSSARIO.md`, codes in §3.1 |

**Foundations (Phase 0, before features):** the public repository (already created) + CI running `pytest` on every push + a pre-commit hook · Django project and app skeleton on PostgreSQL · **code allocator** (`CodeCounter` row locked inside a transaction → `LEAD/PSP/CLI/EMP/OBR/ORC`, and per-obra `PRO-##`; never reused) · **login, team members and the Admin profile**, actor (`created_by/updated_by`, history user = the logged-in person) · archivable base model (archive/restore with who, when, why) · brand theme/base template (§7) · **live lists** (§2.1) · deploy to Render + Supabase with HTTPS and production security settings · **our own encrypted daily backup to Google Drive**, with a **restore drill** · runbook. Uploaded files are served by a Django view (login checked), never by public URLs.

**Why Render + Supabase (and not the office PC, Hostnet or a VPS):** no machine in the office has to stay on, and nobody has to administer a server; both have free plans that fit 1–5 users, and both run standard Django and PostgreSQL, so moving elsewhere is a database copy plus a deploy, not a rewrite. Hostnet's shared hosting is built for PHP sites and a VPS would make the solo developer a system administrator; Hostnet keeps the domain. **Costs:** US$0 to start; Render Starter ~US$7/month when the wake-up delay bothers; Supabase Pro (~US$25/month) only if the database passes 500 MB or managed point-in-time recovery becomes worth it. **Data location (LGPD):** data is stored in the US; Render and Supabase are listed as operators in the privacy note. If the team later wants the data in Brazil, the same code moves to a host with a São Paulo region (e.g. Fly.io `gru`, paid) plus Supabase São Paulo; app and database must move together.

### 2.1 Live lists (owner request, v0.9)
- Every list (Prospects, Orçamentos board and list, Leads tabs, Hoje, Empreendimentos, Reuniões; in Phase 2 Clientes, Projetos, Obras) wraps its results in a **live region** that reloads itself **every 20 s**, and every dashboard widget **every 60 s** — **only while the browser tab is visible**; coming back to the tab refreshes at once.
- **Cheap when nothing changed:** a single `DataVersion` number goes up on every save, archive or restore. Each refresh sends the version it is showing; if it is still current the server answers `204 No Content` after one tiny query, and nothing is redrawn.
- **Never in the user's way:** a refresh is skipped while the person is typing inside the region, has a form or menu open in it, or is dragging a kanban card. Filters live outside the region and are sent with each refresh, so the list stays filtered.
- No WebSockets or push service: polling a few thousand times a day is trivial for this size, and it works on Render's plans without extra parts.

---

## 3. Data Model, APIs & Flows

### 3.1 Codes (system-allocated, never typed)
| Object (EN → PT) | Code | Example | Notes |
|---|---|---|---|
| `Lead` → Lead | `LEAD-###` at capture | LEAD-031 | disappears when it becomes a prospect; the prospect keeps the code as its origin |
| `Client` → Prospect / Cliente | `PSP-###` when the lead is qualified; `CLI-###` added at the first won orçamento | LEAD-031 → PSP-160 → CLI-071 | one record, two codes |
| `Site` → Empreendimento / Obra | `EMP-###` at creation; `OBR-###` added at the first won orçamento on that site | EMP-038 → OBR-113 | one record, two codes |
| `Quote` → Orçamento | `ORC-###` | ORC-203 | the sale itself; its document lives in the Drive |
| `Project` → Projeto | `OBR-###-PRO-##` | OBR-113-PRO-01 | counter per obra |
| sub-records | parent + seq | `ORC-203/P3` parcela (of the orçamento) · `OBR-113-PRO-01/E4` etapa · `ORC-203/I12` interação · `CLI-058/M3` reunião (prospects: `PSP-142/M1`) | |

### 3.2 Model
```mermaid
erDiagram
  LEAD |o--o| CLIENT : "virou prospect (the lead leaves every list)"
  CLIENT ||--o{ RESPONSIBLE : "principal / secundário + função"
  CLIENT ||--o{ SITE : "empreendimentos / obras"
  CLIENT ||--o{ QUOTE : "orçamentos"
  QUOTE }o--o| SITE : "local (required to win)"
  QUOTE |o--o| PROJECT : "gera (when won)"
  SITE ||--o{ PROJECT : "OBR-n-PRO-k"
  QUOTE ||--o{ INTERACTION : timeline
  QUOTE ||--o{ TASK : "próx. contato / to-dos"
  PROJECT ||--o{ STEP : "1st = Assinatura do contrato"
  QUOTE ||--o{ INSTALLMENT : "forma de pagamento (ORC-203/P3)"
  INSTALLMENT ||--o{ PAYMENT : baixas
  PROJECT ||--o{ ATTACHMENT : "contrato, ART, fotos"
  SITE ||--o{ LINK : "Drive / Canva / files"
  CLIENT ||--o{ MEETING : "meeting history"
  MEETING }o--o| QUOTE : "about (optional)"
  MEETING }o--o| SITE : "held at (optional)"
  MEETING }o--o| PROJECT : "about (optional)"
  MEETING ||--o{ TASK : "action items"
  MEETING ||--o{ ATTACHMENT : "photos, PDFs, links"
  TEAM_MEMBER |o--o{ GOAL : "meta (member null = empresa)"

  LEAD { string code string nome string tipo "PF|PJ" string telefone string email string cidade string origem string interesse "setor or blank" date proximo_contato text obs datetime converted_at }
  CLIENT { string from_lead "LEAD code or blank" string code_prospect string code_client "null until first win" datetime became_client_at string nome string tipo "PF|PJ" string cpf_cnpj string origem }
  RESPONSIBLE { string nome string funcao int ordem string telefone string email }
  SITE { string code_emp string code_obr "null until first win" datetime became_obra_at string tipo "Residencial|Comercial|Rural|Industrial" string link_mapa string rua string numero string complemento string bairro string cidade string uf string cep }
  QUOTE { string code string setor_tipo string etapa string status "aberta|congelada|ganha|perdida" string prioridade "alta|media|baixa" string temperatura date proximo_contato date retomar_em string classificacao_perda string nota_perda decimal valor string drive_link date enviado_em datetime ganho_em }
  PROJECT { string code string setor string tipo string atividade string situacao "aguardando_agendamento|agendada|em_andamento|concluido" decimal valor string responsavel_tecnico date contrato_assinado_em datetime agendado_para date concluido_em string uc string concessionaria string padrao_entrada string telhado string contato_local string potencia text equipamentos text garantias text obs }
  STEP { int ordem string nome bool feito datetime feito_em string feito_por }
  INSTALLMENT { int seq string forma decimal valor date vence_em }
  PAYMENT { decimal valor date recebido_em string forma string por datetime estornado_em string estornado_por }
  GOAL { string indicador "catalog key" string periodo "2026-12|2026-T4|2026" decimal alvo string setor "optional" string origem "optional" }
  MEETING { string code "CLI-058/M3" string status "agendada|realizada|cancelada" string tipo "obra|escritorio|visita_tecnica|video|telefone" datetime agendada_para datetime realizada_em string titulo text notas text decisoes date proxima_reuniao }
  ATTACHMENT { string nome string arquivo_ou_url }
```
Every entity above also carries `archived_at`, `archived_by`, `archive_reason` (§3.2 decision 8).

**Decisions and their evidence**
0. **Lead is its own small entity, and conversion moves it.** *Virar prospect* (or the first orçamento) creates the `Client` with the lead's data, moves the lead's contacts into interactions of that client, stores `from_lead`, and stamps the lead `converted_at` + `converted_to`. Users never see a converted lead again (every manager and list excludes it): this is how "the lead disappears" while the audit trail keeps where the prospect came from. Duplicate checks look at leads and clients together.
1. **The Orçamento is the sale, from qualification to closing** (no address/VA at the start). Pipeline fields live on `Quote`; *Congelado* → `status=congelada` + `retomar_em` (required); *Perdido* → `status=perdida` + `classificacao_perda` (required: Preço · Escolheu concorrente · Desistiu do serviço · Sem retorno do cliente · Sem viabilidade técnica · Financiamento negado · Outro) + optional `retomar_em`; `etapa` keeps where it stopped. The prospect then appears in the Leads screen (Congelados if any quote is frozen; Perdidos if all are lost). `valor` is an estimate until the quote is sent (`enviado_em`), then the value of the document in the Drive.
2. **The Site is optional until "won"**; winning requires one (pick or create — address mandatory then).
3. **Client = account with Responsáveis** (principal/secundário + função); phones/e-mails are **not unique** (13/166 shared) → duplicate *warning*, never a block. CPF/CNPJ unique where present.
4. **Prospect and Client are one record; Empreendimento and Obra are one record** → no copy on conversion, and converted records stay in the commercial lists with a "Já é cliente" / "Já é obra" mark.
5. **Quote → Project is 1 → 0..1:** an orçamento covers one service (one Setor/Tipo) and generates one Projeto; Solar + Boiler for the same client are two orçamentos. A Projeto created directly on an obra has no quote. `valor` feeds funnel value and metas; the document itself (items, equipment) stays in the Drive file behind `drive_link` until Viktra has its own quote generator.
6. **The contract lives in the Projeto:** step *Assinatura do contrato* (date, who) plus the signed file as an attachment. Document generation (docxtpl-style merge, Phase 4) freezes a client snapshot inside the generated file, so editing the Client later never changes a generated contract.
7. **Derived, never stored:** full Site address, a Project's client (via Site), "Já é cliente" (`code_client` set), "Já é obra" (`code_obr` set), the achieved value of every goal, amounts in words.
8. **Money** `Decimal(12,2)` BRL; **archive instead of delete** on every entity (restore screen; LGPD anonymize stays the only destructive path); `simple-history` on Client, Site, Quote (so earlier values and links are kept), Project, Step, Installment, Payment, Meeting.
9. Indexes: `quote(responsavel, status, proximo_contato)` (Hoje), `quote(status, retomar_em)` (Congelados / Perdidos tabs), `lead(responsavel, proximo_contato) where converted_at is null`, `installment(vence_em)`, `payment(installment, estornado_em)`, `project(situacao, concluido_em)` (dashboard), normalized phone/CPF keys for duplicate checks, `meeting(client, realizada_em desc)` for the timeline, and a PostgreSQL **full-text (GIN) index** over meeting title, notes and decisions (`portuguese` config, accent-insensitive through `unaccent`).
10. **Meeting is its own entity, not a flavour of Interaction.** An Interaction is a one-line contact log (call, WhatsApp) that moves the next-contact date; a Meeting is a structured encounter with participants, long notes, decisions and action items. Both appear in one client timeline.
11. **Goals count, they are never typed in.** The indicator catalog is code (one query per indicator over existing tables, filtered by period, credited person and optional setor/origem), not data: adding an indicator is a code change with a test. `Goal` stores only the target; `(indicador, member, periodo, setor, origem)` is unique among active goals. "Copy last month" duplicates monthly goals that do not exist yet. Pace = target × business days elapsed ÷ business days in the period.

### 3.3 Catalogs (editable data, seeded)
| Setor | Tipos |
|---|---|
| Solar | On-Grid · Off-Grid · Híbrido |
| Elétrica | Elétrico · Carregador |
| Hidráulica | Bomba |
| Climatização | Ar Condicionado · Boiler |
| Automação | Automação |
| Piscina | Piscina |

*Atividade*: Implantação · Expansão · Reforma · Adequação · Substituição · Manutenção. *Tipo de empreendimento*: Residencial · Comercial · Rural · Industrial. *Etapa da venda* (orçamento): Novo → Contato feito → Visita técnica → Orçamento enviado → Negociação. *Prioridade*: Alta · Média · Baixa. *Classificação da perda*: see §3.2 decision 1. *Origem*: Indicação · Base de clientes · Instalação · Evento · (others). Legacy sheets also list CFTV, Limpeza and CPFL — add if still sold. *Etapas da obra*: the same six after the contract, for every Tipo (v0.15); the activities and conferência items per Tipo are provisional until engineering defines them.

### 3.4 Winning an orçamento (the one atomic operation)
On an open Quote: *Ganhar* + the **closed value** (prefilled with `valor`) + the **site** (pick one of the client's sites or create a new empreendimento — address mandatory now). **One transaction:** Quote → `ganha`, `valor` = closed value, `ganho_em` · if the Site has no `code_obr`, allocate `OBR-###` and set `became_obra_at` (it becomes an obra) · if the Client has no `code_client`, allocate `CLI-###` and set `became_client_at` (it becomes a client) · create the Project `OBR-###-PRO-##` with Setor/Tipo from the quote, `valor` = the closed value, situação **Aguardando agendamento** (no contract yet), link back to the quote · create its Steps (*Assinatura do contrato* first, then the six fixed etapas, v0.15) · history rows. The screen ends with a message listing every conversion ("O ORC-201 gerou o projeto OBR-113-PRO-01. EMP-038 virou a obra OBR-113; PSP-142 agora também é CLI-071."). Everything lives in one database, so no saga/outbox. Double-click or two users → the quote's one-to-one link to its Project returns the same result.

**Afterwards, in pós-venda:** marking *Assinatura do contrato* (with the signed file) sets `contrato_assinado_em` and makes the Project schedulable; *Agendar* and any later situação are refused until then. Cancelling is archiving the Project, with the reason.

### 3.5 Main operations
Create lead with duplicate check · log lead contact · lead → prospect · create prospect directly · create empreendimento · create orçamento (site optional) · set value + Drive link + sent date · log interaction + set next contact (one form, one transaction) · freeze / lose (classification) / reopen · **create/schedule meeting, save notes, create action items** · Hoje · win orçamento · sign contract · schedule · mark steps · archive / restore anything · create / edit / copy / archive metas · register baixa / estornar baixa (idempotent) · dashboard widgets (each a GET returning an HTML partial).

### 3.6 Meeting history (CEO request)
**Goal:** for every client, a chronological record of meetings and the notes the CEO (or anyone) writes after each one, easy to write on the spot and easy to find later.

| Aspect | Design |
|---|---|
| Entity | `Meeting`, code `CLI-058/M3` (client code + counter; prospects `PSP-142/M1`). Belongs to a **Client** (required); optionally linked to a Quote, Site and/or Project, so a meeting can be shown on any of those pages. Can be archived. |
| Lifecycle | `agendada` → `realizada` (or `cancelada`). A meeting can be created **in advance** (date, kind, participants) and the notes filled in **afterwards**; saving notes marks it `realizada`. A past meeting can also be created directly as `realizada`. |
| Fields | date/time · kind (na obra, escritório, visita técnica, videochamada, telefone) · **internal participants** (people from the name list) · **client participants** (that client's responsáveis, plus free text for others) · optional title · **notas** (long text, plain text with simple Markdown) · **decisões** · `proxima_reuniao` · attachments (photos, PDFs, Drive links). |
| Action items | Each *próximo passo* typed in the meeting becomes a **Task** (owner + due date) linked to the meeting; it shows in **Hoje** and on the client page. A `proxima_reuniao` date also updates the Quote's next-contact date. |
| Where it appears | Client page: a **Reuniões** tab and a **Linha do tempo** (meetings, interactions, quote, project and contract events, newest first). Quote, Site and Project pages show their linked meetings. A global **Reuniões** list filters by client, person, period and kind. |
| Search | **Full-text search over notes and decisions** (PostgreSQL full-text, accent-insensitive): "what did we agree with Maria about the roof?" Results link to the meeting. |
| Print/export | A print-friendly view of one client's meeting history (browser print/PDF), for the CEO. |
| Entry experience | Minimum to save: date, kind, notes. One screen, large text area, works on a phone on any network (native dictation works); written by the logged-in CEO, so notes carry his name. |
| History | Every edit to notes is kept (`simple-history`), so nothing is silently overwritten. |
| Nudge | A past meeting with **no notes** appears on the dashboard (*Reuniões sem anotações*) and raises a low-severity attention alert after 1 day. |
| Out of scope | Audio recording, automatic transcription or AI summaries (no AI, no recurring cost); calendar sync (can be added later as an `.ics` export). |
| Privacy | **All notes are visible to every logged-in user** (owner decision, 2026-12-03). Since v0.9 accounts exist, so private notes for the CEO would now be a small addition (a "privada" flag readable only by its author and Admins) if he asks. |

---

## 4. Dashboard (home screen)

**Principles:** answer "what do I do now and how are we doing" in one screen; **every number is a link** to the filtered list behind it; a **Todos / Meus** switch ("Meus" = the logged-in person); each widget is its own HTMX partial and live region (loads at once, then every 60 s while the tab is visible, §2.1), so one slow query never blocks the page; all queries are plain ORM aggregations over indexed columns (thousands of rows — no caching, no materialized tables). Weeks run Monday–Sunday in `America/Sao_Paulo`.

Each area has its own Painel and Hoje (same data, different questions):

```
COMERCIAL ─ Painel
┌───────────────────────────────────────────────────────────────────────┐
│ HOJE: 7 atrasados · 4 para hoje                         [Todos | Meus] │
├──────────────┬──────────────┬──────────────┬──────────────────────────┤
│ Leads        │ Orçamentos   │ Ganhos no mês│ Prospects                │
│ para contatar│ em andamento │ R$ · % meta  │ para retomar             │
├──────────────┴──────────────┴──────────────┴──────────┬───────────────┤
│ Prontos para fechar (prioridade, temperatura, marca   │ ATENÇÃO       │
│ "Já é cliente")                                       │ MÁXIMA        │
├───────────────────────────────────────────────────────┤               │
│ Metas (as minhas e as da empresa, com o ritmo)        │               │
├──────────────────────────────┬────────────────────────┴───────────────┤
│ Funil por etapa + conversão  │ Origem · Carga por responsável         │
├──────────────────────────────┴────────────────────────────────────────┤
│ Prospects para retomar (14 dias)     │ Reuniões da semana / sem notas │
└───────────────────────────────────────────────────────────────────────┘

PÓS-VENDA ─ Painel
┌───────────────────────────────────────────────────────────────────────┐
│ HOJE: contratos para assinar · projetos para agendar · instalações    │
├──────────────┬──────────────┬──────────────┬──────────────────────────┤
│ Clientes     │ Projetos em  │ Aguardando   │ A receber vencido        │
│ +N este mês  │ andamento    │ contrato     │ (Phase 3)                │
├──────────────┴──────────────┴──────────────┴──────────┬───────────────┤
│ Serviços concluídos   [Semana | Mês | Ano]            │ ATENÇÃO       │
│ por Setor / Tipo + comparação com o período anterior  │ MÁXIMA        │
├───────────────────────────────────────────────────────┤ (clientes)    │
│ Agenda de instalações da semana │ Projetos parados    │               │
└───────────────────────────────────────────────────────────────────────┘
```

### 4.1 What you asked for — exact definitions
| Widget | Definition | Source |
|---|---|---|
| **Total de clientes** | Clients with a `CLI-###` code, not archived; sub-line: *+N este mês* (`became_client_at` in the month) | `Client` |
| **Serviços concluídos** | Count of **Projects** with situação *Concluída* and `concluido_em` in the selected week / month / year; broken down by Setor/Tipo; delta vs the previous period (*"+3 vs mês passado"*); "Semana / Mês / Ano" tabs | `Project` (Phase 2+) |
| **Prontos para fechar** | **Open orçamentos** whose `etapa` is *Orçamento enviado* or *Negociação* (prospect or client; clients carry the "Já é cliente" mark); show value, Drive link, days since it was sent, prioridade, temperatura; sorted hot first, then longest since sent. Companion tile *Prospects ativos* = clients without `CLI` with an open orçamento | `Quote` |
| **Clientes que precisam de atenção máxima** | Rule-based alert list (§4.2): one row per client with the **worst reason**, severity, days late, responsável and a *Registrar contato* button | rules below |
| **Metas** | The viewer's goals and the company's valid today (month, plus quarter/year goals that contain it), except after-sales ones (those sit on the pós-venda Painel): % bar with a pace mark, "x de y · faltam z em N dias úteis", status (no ritmo / abaixo do ritmo / batida); link to the **Metas** screen (all members, history of the last 6 months, indicator catalog) | `Goal` + the indicator's source tables (Phase 2) |

### 4.2 Attention rules (thresholds editable in a settings screen)
| Rule | Area | Condition | Severity |
|---|---|---|---|
| Parcela vencida | **Comercial** | parcela of a won quote past `vence_em` with a balance (value minus non-estornado baixas) | **Alta** |
| Projeto sem agendamento | Pós-venda | situação *Aguardando agendamento* more than **7 days** after the contract is signed | **Alta** |
| Follow-up atrasado de orçamento quente | Comercial | open quote, next contact before today and temperatura *Quente* | **Alta** |
| Projeto sem contrato assinado | Pós-venda | no `contrato_assinado_em` more than **5 days** after the win | Média |
| Etapa parada | Pós-venda | a Step pending with no change for more than **10 days** | Média |
| Orçamento enviado sem retorno | Comercial | quote sent (`enviado_em`) more than **7 days** ago with no interaction since | Média |
| Prospect para retomar | Comercial | prospect in the Congelados or Perdidos tab whose earliest `retomar_em` is on or before today | Baixa |
| Pós-venda sem contato | Pós-venda | **30 days** after *Concluída* with no interaction (Phase 4) | Baixa |
| Reunião sem anotações | both | meeting held more than **1 day** ago with empty notes | Baixa |

Each alert shows its reason **in words** (e.g. "Parcela vencida há 12 dias"), never by colour alone. A client with several alerts appears once, ordered by highest severity, then days late. Archived records never raise alerts.

### 4.3 Extra widgets I judged useful
1. **Hoje** (overdue + today) at the very top — the daily engine of the sheets. Comercial Hoje adds **leads para contatar** (no date, overdue or today); Pós-venda Hoje adds **contratos para assinar** and **projetos para agendar**.
2. **Prospects para retomar:** prospects in the Congelados / Perdidos tabs whose earliest `retomar_em` falls in the next 14 days (the sheets are full of "retomar em janeiro").
3. **Funil por etapa:** open quotes per etapa with count and total value (`valor`); **conversion rate** (won ÷ (won + lost), last 90 days) and **average days lead → won**.
4. **Origem dos negócios:** quotes and win rate per origem (is Indicação really the best channel?).
5. **Carga por responsável:** open quotes and overdue follow-ups per person (João, Andrey, Jessica…).
6. **Operação:** Projects by situação and the **installation agenda for the week**.
7. **Financeiro:** *a receber vencido*, *a receber nos próximos 30 dias*, *recebido no mês*.
8. **Vendido no mês / ano** vs the previous period, and **ticket médio** (closed value of won quotes).
9. **Classificação das perdas:** count per loss classification (Preço, Escolheu concorrente…) — what to fix or ignore; links to Leads → Perdidos filtered.
10. **Higiene de dados:** **% of open quotes with a future next-contact date** (the adoption metric; target ≥ 95%) and count of probable duplicates waiting for review.
11. **Reuniões da semana:** meetings scheduled for the next 7 days (client, kind, time, participants) and a count of meetings held this month.
12. **Reuniões sem anotações:** meetings already held with empty notes — one click opens the notes form. Also useful: clients with **no meeting or contact in the last N days** (default 90) among those with open quotes.

### 4.4 Phasing
| Phase | Dashboard content (because the data exists) |
|---|---|
| 1 | Comercial: Hoje (with **leads para contatar**) · Leads / Orçamentos em andamento / Prospects ativos totals · prontos para fechar · funil · origem · prospects para retomar · classificação das perdas · carga por responsável · higiene de dados · attention rules for quotes · **reuniões da semana · reuniões sem anotações** |
| 2 | **Metas** · ganhos no mês · Clientes totals · pós-venda Painel and Hoje (contratos para assinar, projetos para agendar) · **serviços concluídos** · project/contract alerts |
| 3 | Financeiro · Operação/agenda · installment and step alerts |
| 4 | Pós-venda alerts (maintenance/warranty) |

---

## 5. Reliability, Security, Observability

| Failure | User sees | Mitigation |
|---|---|---|
| Render down or the deploy broke | system down or error page | Render keeps the previous deploy: roll back with one click; deploys only happen after the tests pass |
| Free web service asleep | first page takes ~1 min | expected on the free plan; Starter (~US$7/month) removes it |
| Supabase project paused or lost | system down | the daily backup job keeps it active; restore our own backup into a new Supabase project (RTO ≤ 4 h); **rehearse before go-live** |
| A provider changes or ends its free plan | warning e-mail, then downtime | standard Django/PostgreSQL: move with a backup restore + deploy elsewhere |
| Bad migration or mass edit | wrong data | backup before each risky deploy; `simple-history` to inspect/revert rows |
| Office internet down | no access from the office | use a phone's mobile data; the data is safe in the cloud |
| Accidental deletion | record missing | nothing is deleted: archive + "Arquivados" filter with *Desarquivar* on every list |

**Login and security (v0.9, the system is on the internet):**
- Every page needs a login except `/health`, the login page and static files. **No self-signup:** an Admin creates each account (name, user name, Admin or not) with a temporary password that must be changed at the first login; a forgotten password is reset by an Admin (no e-mail server to run). "Manter conectado neste aparelho" keeps a session for 30 days; otherwise it ends after 12 h.
- **Profiles (v0.15):** *Equipe*, *Cobrança*, *Admin* and *Diretoria*. **Everyone uses both areas** (Comercial and Pós-venda); the account stores only the area used last, which opens at the next login. *Admin* manages accounts and the team, except directors' accounts and the passwords of *Cobrança*; catalogs, attention thresholds and LGPD export/anonymize stay with *Admin*. Metas are defined by *Diretoria*. Everyone sees and edits the ordinary records; restricted data (cobranças, recebimentos, custos, avisos de cobrança e de compra) is shown by profile, and the server must enforce it in the real system.
- **Lockout** after 5 wrong passwords for 15 minutes (`django-axes`); passwords of at least 10 characters checked against common ones; HTTPS only (HSTS, secure cookies, CSRF trusted origins); `manage.py check --deploy` clean.
- **Secrets** live only in Render's and GitHub's secret settings, never in the public repository; the repository holds only code, tests, docs and invented data.
- LGPD: a short privacy and retention note (what is stored, where — US, by Render and Supabase — and for how long) and the "export/anonymize this person" routine (Phase 1).

**Our own backup (owner decision, v0.9):**
- A **private** repository `Viktra-Engenharia/viktra-crm-backup` holds one scheduled GitHub Actions job (daily, 03:00 Brasília): `pg_dump` of the database (read-only backup role) + a copy of the Storage bucket → one archive **encrypted with `age`** to a public key → uploaded to the company's **Google Drive** (`rclone`); keeps **30 daily + 12 monthly** copies. The private key that decrypts them lives only in the owner's password manager and on paper — never in GitHub, Render or Supabase.
- At the end, the job writes a row into `BackupRun` (when, ok, size). The app shows a **red banner on every page** when the last successful backup is older than 26 h, so a silent failure is seen by everyone.
- **Restore drill** (go-live gate, then every 3 months): download a copy from the Drive, decrypt, restore into a fresh database (a second free Supabase project or the developer's local PostgreSQL), start the app against it and compare row counts.

**Observability (you are the only operator):** `/health` (database reachable, age of the last backup) used by Render's health check; Render's logs and e-mail alerts for failed deploys; GitHub's e-mail when the backup job fails; the backup banner. Product metric on the dashboard: % of open orçamentos with a future next contact.

---

## 6. Trade-offs
| Decision | Chosen | Alternative (cost) | Revisit when |
|---|---|---|---|
| Framework | **Django + HTMX** | FastAPI + React (two codebases; forms/validation/admin hand-built); Next.js + Prisma (more code, weaker pt-BR tooling) | you need a mobile/offline app or a public API |
| Database | **PostgreSQL on Supabase** (since v0.9) | SQLite on an office PC (no login needed on a LAN, but one machine to keep alive and no access from outside) | the database passes 500 MB (Supabase Pro) |
| Hosting | **Render + Supabase, US East, free plans first** | office PC (always-on machine, single point of failure); Hostnet shared hosting (PHP-oriented); a VPS (server administration); Fly.io São Paulo + Supabase São Paulo (data in Brazil, ~US$5/month, no free plan) | the wake-up delay bothers (Render Starter), or the data must stay in Brazil |
| Live lists | **polling every 20 s while the tab is visible, 204 when nothing changed** | WebSockets/Server-Sent Events (instant, but another moving part) | many more users, or changes must appear within a second |
| Prospect/Client, Empreendimento/Obra | **one record, two codes**, kept in the commercial lists with a mark | two tables each (duplicates on conversion; the seller loses the history) | — |
| Sale unit | **one Orçamento** | Oportunidade + separate Orçamentos (two records and two words for one sale; the glossary dropped "oportunidade") | several quotes per sale must be compared side by side |
| Quote content | **value + link to the document in the Drive** (v0.10) | versions inside the CRM (v0.7–v0.9); a quote generator with items and a product catalog | Viktra builds its own quote generator, or "which module model sells most" becomes a question |
| Contract | **an activity (step + file) inside the Projeto; generation in Phase 4** | a separate Contract entity with its own status (a second lifecycle for one signature) | contracts need their own approvals or amendments |
| Access | **login, profiles Equipe / Admin, both areas for everyone** (since v0.9) | no login on the office LAN (v0.8 and earlier) | staff who shouldn't see money (per-profile hiding), or two-step login |
| Dashboard data | **live aggregation** | caching/materialized tables (premature at this size) | page > 1 s |
| Off-the-shelf CRM (Twenty, EspoCRM, Odoo) | **no** — the code hierarchy, Hoje/attention logic and quote-to-contract chain are exactly what they do worst | faster start, less control | time-to-value outranks fit |

---

## 7. UI & brand (from the Viktra landing page, "Obra em campo")

Source: `viktra-landing/docs/design/DESIGN.md` and `src/styles/global.css`. The CRM reuses the **tokens, type and shape language**, not the landing's decorative bands (V-cuts, hatch, outlined numerals), which would cost density on data screens.

| Token | Value | CRM use | Contrast rule from the brand guide |
|---|---|---|---|
| `--c-navy` | `#0e1e48` | sidebar, headings, table headers, text on orange | 15.1:1 on paper; 5.7:1 on orange |
| `--c-navy-2` | `#0e2855` | raised surfaces on navy (sidebar hover, dark cards) | |
| `--c-orange` | `#fc6e00` | primary buttons, active nav marker, key numbers **on navy**, fills | **never as text on paper** (2.7:1) |
| `--c-orange-ink` | `#b84f00` | orange *text* on light backgrounds (eyebrows, links, small alerts) | 4.7:1 on paper |
| `--c-paper` | `#f7f7f7` | landing page background (the CRM's light theme uses the warm `--bg` below) | |
| `--c-white` | `#ffffff` | printing only (the CRM's light theme uses the warm `--surface` below) | |
| `--bg` (CRM) | `#f8f2e5` | page background, light theme: warm cream, easier on the eyes than white (v0.12) | orange-ink on it 4.5:1: **do not darken further** |
| `--surface` (CRM) | `#fdf9f0` | cards, forms, modals, light theme (v0.12) | orange-ink 4.8:1, muted 6.2:1 |
| `--c-ink` | `#222222` | body text | |
| `--c-muted` | `#5b6275` | secondary text | `#919191` is decorative only |
| `--c-line` | `#dddddd` | hairlines | |

- **Type:** **Oswald** (500–700, uppercase) for headings, nav, KPI numbers and button labels; **Montserrat** (400/600) for body, forms and tables. Both **self-hosted** (`@fontsource` files copied to Django static) with Latin + Latin-ext for pt-BR accents; Oswald multi-line headings with accents need `line-height ≈ 1.22`.
- **Shape:** `border-radius: 0`, **no shadows or gradients**; primary buttons keep the **slanted right edge** (`clip-path`, with inset focus ring); list markers use the **inverted-triangle** from the logo; the sidebar uses `Logo Branca comTriangulo.svg` (from `Downloads/Logos Viktra`).
- **Layout:** navy left sidebar (modules, then the logged-in name with *Sair*), cream content area (`--bg`), cream cards (`--surface`) with 1 px warm hairlines (`#e2d8c3`), dense tables at 16 px body size; dashboard KPI numbers in Oswald 700.
- **Status colours (a deliberate, small extension of the brand):** the guide forbids extra accent colours for the landing, but a CRM needs status. Use **orange-ink = atenção/média**, and add two semantic tokens only for chips: **danger `#b3261e`** (alta, vencido) and **ok `#1f7a4d`** (concluído/recebido). Chips always carry a text label ("Vencido há 12 dias"); colour is never the only signal.
- **Charts:** navy `#0e1e48`, orange `#fc6e00`, slate `#5b6275`, light `#c4cbe0` — distinguished by lightness as well as hue; values written on the bars.
- **Accessibility:** keep the guide's contrast table; visible focus on every control (inset outline for clipped buttons); minimum 44 px targets for primary actions on touch.

---

## 8. Roadmap (one developer; estimates to re-baseline after Phase 1)
| Phase | Scope | Exit check |
|---|---|---|
| **0 Foundations (~1.5–2.5 wks)** | CI, Django skeleton on PostgreSQL, code allocator, **login + team + Admin profile** + history, archivable base model, brand theme/base template with the two areas, **live lists**, **browser-journey harness + route access table (§8.1)**, **deploy to Render + Supabase**, **our encrypted daily backup to Google Drive** + restore drill, runbook | the app answers over HTTPS with a login; restore drill passes; two simultaneous "new code" requests never collide; journey job green and gating the deploy |
| **1 Comercial + dashboard v1 (~3–4 wks)** | Prospect/Responsible CRUD with duplicate warning and "Já é cliente" mark, archive/restore, LGPD export/anonymize, **Empreendimentos** (Site: tipo + address), **Orçamento** with value, Drive link, prioridade and temperatura, Interaction, **Leads** (capture → prospect; tabs Congelados / Perdidos), **Meeting history (§3.6)**, Task, **Hoje**, kanban, client timeline, comercial dashboard v1 (§4.4), optional lead import, **Comercial journeys J1.1–J1.7 (§8.1)**; **checkpoint 1a** walkthrough before the dashboard | tests and journeys green; restore drill repeated; walkthrough with the team and the CEO (meeting notes from his phone); feedback recorded here. Not expected to replace the sheets yet (owner decision). |
| **2 Win + pós-venda (~3–4 wks)** | **Winning an orçamento** (§3.4: Obra, Cliente and Projeto in one transaction), Project with technical data, contract step + signed file, scheduling, Steps (free list until the per-Tipo lists exist), Obras/Clientes/Projetos lists, **Metas**, catalogs, **import of the existing client list** (`Cadastro Clientes.xlsx`, dry-run + review, CLI codes), pós-venda Painel/Hoje, dashboard v2 (services done, metas, project/contract alerts), **journeys for the win transaction and the contract-first rule; other pós-venda journeys only once that flow's spec is closed (§8.1)** | an orçamento goes lead → won → contract signed → scheduled without re-typing; 2 weeks of parallel use with the sheets; ≥ 95% of open orçamentos have a next contact; lead sheets then read-only |
| **3 Money + operation (~2–3 wks)** | Installments, Steps per Tipo, installation agenda, dashboard v3 | FECHADOS and Controle Financeiro sheets retired |
| **4 Documents + after-sales (when templates arrive)** | per-Tipo contract generation, maintenance/warranty reminders | per template: generated sample matches the reference |

**Working method:** vertical slices, each with `pytest` tests (code allocator, duplicate detection, the win transaction and every dashboard definition get tests first); the design doc is the spec; cheaper agents implement one slice at a time from a written brief, and each slice is reviewed before the next.

### 8.1 Test layers and browser journeys (v0.13)

| Layer | Tool | Proves | Runs |
|---|---|---|---|
| Fast tests | `pytest`, `pytest-django`, `factory-boy`, Django test client | services, models, transitions, permissions, queries, dashboard numbers | every commit (pre-commit hook) and CI job `unit` |
| Route access table | `tests/core/test_route_access.py` | every named URL declares who may open it (public / member / admin) and the response matches for anonymous, Equipe and Admin | with the fast tests |
| Browser journeys | `pytest-playwright` (Chromium) against `live_server` | what only a browser sees: JavaScript, HTMX swaps, drag and drop, two people at once, a phone screen, a full multi-screen story | CI job `journeys`; on demand locally (`-m e2e`) |

**Rules (adapted from the Karlbruder monorepo):**
1. **A journey earns its place only for what the test client cannot see.** A rule a service function can prove stays a fast test; this keeps journeys few and fast (target: the whole job under ~5 minutes).
2. **Seeds are code.** Each journey builds the rows it needs with its own seed function (factories) and gets a clean database; journeys never share rows or depend on order, so any one can run alone.
3. **Separate people, separate browser contexts.** Equipe and Admin (or two Equipe members) never share cookies; reload after the other person acts and assert what is *persisted*, not only what the first screen showed.
4. **Page objects.** One class per screen; locators by role and label, with the Portuguese text written once. A label or layout change edits one file, in the same commit as the change.
5. **Evidence, not proof.** Journeys save a few numbered screenshots at meaningful states (`tests/e2e/…` → `e2e-artifacts/`, uploaded by CI, never committed, invented data only). Assertions prove behaviour; screenshots let a person (or the CEO) see it.
6. **Never a remote database.** Any test run aborts if the database host is not local; journeys run against a throw-away PostgreSQL, never Supabase.
7. **No automatic reruns.** A flaky journey is fixed or deleted. Because Render deploys only after CI passes, a flaky journey would block a fix; keep journeys few and deterministic (a fake clock, never real 20-second waits).

**Pós-venda is expected to change; the tests are built for that.** The post-sale flows (Projeto, Steps per Tipo, scheduling, installation) will become more specific, and the per-Tipo step lists are explicitly "later". So:
- **Spec first, journey second.** No pós-venda browser journey is written until that flow's section here is closed. Until then pós-venda rules are protected by fast service tests only, which are cheap to rewrite.
- **Test invariants, not the checklist.** What is stable and worth a journey: winning an orçamento creates the Obra, Cliente and Projeto in one transaction and is idempotent; the contract is the first Step; nothing can be scheduled before the contract is recorded. The content of each Tipo's step list is **data** (catalog): journeys read it from the catalog and are parametrized by Tipo, so adding or changing a Tipo changes data, not tests.
- **Few journeys, one per flow family.** One happy path per family of services plus the invariants above; edge cases go to service tests.
- **Page objects absorb layout churn**, and `tests/e2e/JOURNEYS.md` maps each journey to the design section it protects, so when a pós-venda section changes you know which journeys to update. Pós-venda journeys carry `@pytest.mark.posvenda`.

**Deliberately not copied from Karlbruder:** Docker Compose per run (the test database and `live_server` already give a disposable stack, and the stack is one Django process), TypeScript tests, a Mailpit inbox (no e-mail server), an S3 emulator (tests use local file storage; the private bucket is checked by hand at deploy, Phase 0 Task 6), and the per-journey plan files. **Deferred:** Playwright's planner / generator / healer AI agents. They need an exploration stack, a Node-based setup and a human reviewing every proposal; revisit in Phase 2, once the pós-venda screens exist, and only for drafting journeys, never for silently "healing" failures (a healer cannot tell a stale test from a real bug).

**Success metrics:** median time to log a contact < 30 s · 0 duplicate Clients after week 4 · ≥ 95% open orçamentos with next contact · restore < 4 h · dashboard loads < 1 s.

---

## 9. Risks, open questions, next steps
**Risks:** (1) **Adoption** — Hoje and the dashboard must be the page people open first; (2) **providers and free plans** — our own backup and the restore drill are go-live gates, and nothing ties the code to Render or Supabase; (3) **personal data on the internet** — login, lockout, HTTPS, secrets outside the public repository (§5); (4) **scope creep toward ERP** — Steps stay a checklist; (5) **solo bus-factor** — keep the design doc, tests and a short runbook (install, backup, restore) in the repo; (6) **browser journeys that rot or flake** — few journeys, page objects, a fake clock, no reruns, and pós-venda journeys only after their spec closes (§8.1).

**Decided questions (kept for the record; all defaults accepted on 2026-12-03):**
1. **"Services done" = Projects with situação *Concluída*, dated by `concluido_em`** (not signed contracts, not installations scheduled). OK?
2. **"Prospects standing by to be turned into clients" = open orçamentos *enviado* or in *Negociação*** (ready to close; since v0.7 clients asking for a new service appear too, with the "Já é cliente" mark), with a separate tile for all active prospects.
3. **Attention thresholds** (7 days to schedule after signing, 5 days unsigned, 7 days quote without reply, 10 days stuck step): keep these defaults, editable in a settings screen?
4. **Meeting notes visible to everyone on the network** (consistent with "no login")? If the CEO wants some notes private, we would need accounts or a per-note password, which breaks the no-login decision. Default: visible to all. *(Since v0.9 there is a login: still visible to every logged-in user; private notes are now a small optional addition, §3.6.)*
5. **Who writes meeting notes?** Assumed: mainly the CEO, sometimes the team, always as the person picked in "Quem é você?" (since v0.9: the logged-in person). Should meetings also record **client-side participants** by name (yes by default)?

**Engineer's answers (2026-12-04), folded into v0.7:** one ORC with versions · a returning client reuses the prospect record with the "Já é cliente" mark · "locais" = the new Empreendimento · prioridade separate from temperatura · metas in R$ per month (company + seller) · a Leads futuros screen (since v0.8: the **Leads** screen) · perdidos and congelados both go there, perdidos with a classification (since v0.8 the tabs list **prospects**) · filters combine with AND · the contract is a pós-venda activity inside the projeto · etapas lists: later · site fields = tipo + address with map, the rest goes to the projeto · archive instead of delete.

**Still open:** etapas per service (engineering) · a quote generator of our own (versions, equipment options) — until then the document lives in the Drive.

**Next:** create the Render and Supabase accounts (owner), then execute the Phase 0 and Phase 1 plans in `docs/superpowers/plans/` (tests first, one task at a time).
