# Viktra CRM — Phone layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Every prototype screen is comfortable on a phone: content on the first screen, no sideways reading, everything reachable by thumb.

**Architecture:** One responsive layer on the existing screens (no separate mobile pages): CSS in `mockup/assets/style.css` plus three small pieces of JS (bottom bar, table labels, moving a Kanban card without dragging). The desktop layout does not change.

**Spec:** `docs/system-design.md` §7. The real system (Phase 0, Task 2) copies this.

## Measured before (390 × 844)

- Menu, user block and prototype banner take the first ~770 px: no screen shows content on open.
- All 12 tables scroll sideways (up to 1000 px wide); `equipe.html` also scrolls the whole page.
- Up to 55 controls under 40 px high on one screen.
- The Kanban only moves cards by mouse drag.

## Global Constraints

- Breakpoints: phone navigation at ≤ 820 px; card tables, full-screen windows and compact header at ≤ 700 px.
- Touch targets 44 px (40 px for small buttons); form fields 16 px text, so the phone does not zoom.
- Visible text in pt-BR; same colours, type and square corners as today.
- No new library.

## Decisions

- **Bottom bar with three shortcuts plus Menu**, per area: Comercial = Hoje, Orçamentos, Leads; Pós-venda = Hoje, Projetos, Clientes. *Hoje* comes first because adoption depends on it (§9). Everything else is in Menu, which keeps the current sidebar content.
- **Tables become one card per row**, each value labelled with its column. The goal history grid stays a scrolling table (it is a matrix).
- **Kanban:** columns swipe one at a time and each card gets *Mover etapa*, which goes through the same rule as dragging (temperature, sent date).
- **Windows fill the screen**, with the confirm button always visible.
- **Filters:** only the search field shows; the others open with *Filtros*, which says how many are in use.

## Tasks

- [x] **1. Navigation** — `app.js` (`layout`): top bar, bottom bar, Menu open/close (also by Esc); `tarefas.js`: badge on the bottom-bar Hoje. Check: at 390 px the page title is within the first 200 px on every screen; at 1280 px nothing changes.
- [x] **2. Tables** — `app.js` (`rotularTabelas`, observed on `#page`), `style.css`. Check: no table is wider than the screen.
- [x] **3. Touch and density** — `style.css`: targets, fields, windows, header, filters, stepper, rows, action bar. Check: no control under 40 px on the measured screens; no page scrolls sideways.
- [x] **4. Kanban by touch** — `kanban.js`: *Mover etapa*. Check: moving a card to *Em negociação* on a phone asks temperature and sent date.
- [x] **5. Verify and record** — screenshots of every screen, `npm run test:mock`, full suite compared with the previous result, §7 of the system design and Phase 0 Task 2 updated.

## Out of scope

Offline use, push notifications, a native app, and installing the prototype as a PWA (the PWA belongs to the real system).

## Result (390 × 844)

Page content starts 160–300 px from the top (was ~770); no table scrolls sideways and no page scrolls sideways; the only control under 40 px left is the prototype's own "Restaurar dados de exemplo".
