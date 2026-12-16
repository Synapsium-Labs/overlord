# Programme console C7: tracker links per project, Jira link-out and Keryx inside Overlord

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a project says which tracker its tickets live in (`linear | jira | keryx | none`, and for Jira and Keryx the base
address and the project key); a plan ticket may carry its tracker key; a ticket's name opens the ticket itself: a Keryx ticket
rendered inside Overlord in a drawer with "Open in Keryx ↗", a Linear issue or a Jira issue in a new tab, else the brief.

**Design:** `docs/superpowers/specs/2026-12-15-programme-console-design.md` §5.3a and §6's wave C7. Builds on Projects P1 and
P2 (`2026-12-16-projects-p1.md`, `2026-12-16-projects-p2.md`).

**Architecture.**

| Piece | Owner | Ring |
|---|---|---|
| The tracker vocabulary: `PRODUCT_TRACKERS`, `ProductTrackerLink`, the key grammars, the link-out address, the Keryx answer | `shared/products.ts` | L0 |
| A project's tracker link: `products.trackerKind`, `trackerBase`, `trackerProjectKey` | `productsStore.ts`, its one writer (`setSources`; `mergeProducts` keeps the chosen side's with `trackerOf`) | L3 |
| Its door: `POST /api/products/:id/sources` takes `trackerLink: {kind, base?, projectKey?}` beside `pool` and `tracker` | `productsDoor.ts#parseSources` (L1), `productsRoutes.ts` (L4) | L1 / L4 |
| A plan ticket's tracker key: `plan_tickets.trackerKey`, set by `plan put` and `plan ticket-add` (`trackerKey`, absent keeps, null clears) | `planPolicy.ts` (parse, diff), `planStore.ts` (the ticket writer) | L1 / L3 |
| The plan read's `tracker` (`{product, link}`, the programme's project's) and each ticket's `trackerKey` | `GET /api/programmes/:slug/plan`, `workMapFacts.ts#planViewOf` | L4 / L3 |
| What a ticket's name opens | `pwa/src/ledgers/ticketTargetWords.ts#ticketTargetOf` | L1 |
| The Keryx read: whether to read (`keryxReadOf`), the port (`KeryxTicketPort`, declared by its consumer), the HTTP adapter | `keryxRead.ts` (L1), `productsRoutes.ts` (port, L4), `keryxHttp.ts` (L3) | L1 / L3 / L4 |
| `GET /api/products/:id/keryx/tickets/:key`, session-gated, no box token | `productsRoutes.ts` | L4 |
| The Keryx drawer, and the ticket names that open it (the epic page, the work map) | `KeryxDrawer.tsx`, `EpicBody.tsx`, `WorkMapTab.tsx` | L4 |
| Settings › Projects: the tracker, its base address and project key | `ProjectsSection.tsx`, `projectsWords.ts` | L4 / L1 |

**The reader's order** (`ticketTargetOf(ticket, tracker)`): Keryx (the project's tracker is Keryx, its link is whole and the
ticket's key is in its project: rendered in the drawer) → Linear (the ticket's binding has an address) → Jira (the project's
tracker is Jira, whole, and the key is in its project: `<base>/browse/<KEY>`) → the brief, with a note when a key or a binding
stands that cannot be opened. A project with no tracker set reads `linear` (today's behaviour). The tracker kind decides only
Jira and Keryx: a Linear binding opens wherever it stands, below a Keryx ticket.

**The Keryx port's contract** (`KeryxTicketPort.read(base, key)`): `{kind:'ticket', ticket:{key, title, description, status,
url, comments:[{author, body, at}]}}` or `{kind:'unreachable', why}`. The route answers 200 with `KeryxTicketAnswer`: the
ticket, or `unconfigured` (the project's tracker is not Keryx, or its link is not whole, or the key is not in its project) or
`unreachable` (the read failed, timed out, was refused, or answered a body the adapter cannot read), each with the link out when
one can be made. No credential: Keryx's API is read without one until its shape is known.

## Tasks

### Task 1: the project's tracker link (red first)
- [x] `products-store.test.ts`: an unset link reads `linear`; `setSources` writes and clears it; a merge keeps the chosen side's.
- [x] `products-routes.test.ts`: the door takes `trackerLink`; a bad kind, base or project key is `bad-request`.
- [x] The migration (D-9816), `productsStore.ts`, `productsDoor.ts`.

### Task 2: the ticket's tracker key (red first)
- [x] `plan-tracker-key.test.ts`: `plan ticket-add` and `plan put` record it, a put that omits it keeps it, null clears it, a
  key that is not a tracker key is `plan-bad-body`; the plan read carries it and the programme's tracker.

### Task 3: the reader (red first)
- [x] `pwa/test/ticket-target-words.test.ts`: the order, each fallback and its note.

### Task 4: the Keryx read (red first)
- [x] `keryx-read.test.ts`: the L1 decision, the adapter over a fake fetch (a ticket, a refusal, a timeout, a body it cannot
  read, an oversized body), the route (unconfigured, unreachable, the ticket, unknown product, a bad key).
- [x] Box-token census and auth gate: the eighth project door.

### Task 5: the console
- [x] `pwa/test/keryx-drawer.test.tsx`, `pwa/test/settings-projects.test.tsx`: the drawer's three answers; the tracker card.
- [x] The epic page's and the work map's ticket names open the ticket by the reader; C5's copy of it is gone.

### Task 6: guards
- [x] growth-check, rings, single-definition, deviation-refs, dtbd, anchors, citations, box-token census, auth gate, tsc
  (server, pwa), `node .github/ci/ledger-guard.mjs`.

## Deviations found

- **D-9816** — the tracker link needs a migration: three columns on `products` (`trackerKind`, `trackerBase`,
  `trackerProjectKey`) and one on `plan_tickets` (`trackerKey`), in one slot. No settings table holds per-project values, and
  the link is the project's own fact with the project's one writer, so a second store beside `products` would be a second
  writer. The slot is positional, 186, behind Kit wave 18's 185 on `main`; whoever lands later renumbers (`reslot.py`'s idiom).
- **D-9817** — Keryx's API is not known, so the adapter's read path (`<base>/api/tickets/<KEY>`), the fields it reads (title,
  description, status, url, comments) and the link out (`<base>/tickets/<KEY>`) are this wave's assumption, each spelled once
  (`keryxHttp.ts#KERYX_TICKET_API_PATH`, `shared/products.ts#trackerTicketHref`). A Keryx ticket key takes Jira's grammar
  (`ABC-12`). Every read that does not answer that shape is `unreachable`, so the drawer shows the link out, which is the
  design's answer until Keryx's API is reachable. No credential is sent.
- **D-9818** — the ticket-name reader for Linear and the brief was wave C5's (`liveChipWords.ts#ticketTargetOf`, pull request
  #5107). This wave builds the one reader (`ticketTargetWords.ts#ticketTargetOf`) with C5's two answers and their notes word for
  word, plus Jira and Keryx, and, C5 having merged first, deletes C5's copy: the work map's and the epic page's ticket names ask
  the one reader, a Keryx ticket's name opens the Keryx drawer (which each of those two surfaces hosts), a Jira ticket's name opens
  its issue in a new tab, and C5's reader cases moved their import and stand unchanged.
