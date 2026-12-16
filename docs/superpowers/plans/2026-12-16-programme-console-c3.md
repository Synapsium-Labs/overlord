# Programme console C3: the Decisions tab and the asks measure — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A programme's coordinator calls live on one tab, Decisions, with the asks measure beside them; the calls leave Waiting on you.

**Architecture:** One read-only route, `GET /api/programmes/:slug/decisions`, answers the programme's calls of every class and the
asks measure; the measure is decided by one pure reader (L1) over the item rows one store read hands it (L3). The console draws
the tab from that read and the waiting frame (L4), with its words and groups in one pure module (L1). The call's address keeps
its form (`callPath`, `/waiting?call=<id>`) and the Waiting route replaces it with the Decisions tab of the call's programme.

**Tech Stack:** TypeScript, Fastify, `node:sqlite`, React, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-programme-console-design.md` §5.3 (Decisions), §5.4 items 2 and 3, §6 calls 7 and 8.

## Global Constraints

- No coord.db migration: the read uses `coordinator_calls`, `operator_items` and `operator_item_events` as they stand.
- The new route is session-gated only (no box token, not EXEMPT): `LEDGER_OPERATOR_DOORS` and CLAUDE.md's box-token bullet name it.
- No deviations on the Decisions tab (§6 call 8). The side panel, the nav, History and the work map are untouched; Waiting on
  you loses its calls and nothing else.
- Header words, verbatim: "Coordinators decide alone and record it here. You see every big call and can overturn it."

## The asks measure (§5.4 item 3)

Over the programme's items the operator was shown (`operatorShownAt`, the hold rule) and raised in the last 7 days:

| Figure | Rule |
|---|---|
| raised | every such item |
| answered | an operator `tick`, `act` or `decline` in its history |
| sent back | withdrawn by an operator `withdraw` event ("Decide this yourself") |
| withdrawn | withdrawn, neither answered nor sent back |

**C2's marker is not on main.** "Decide this yourself" is C2's act, and no door writes an operator `withdraw` today (the
transition table gives `withdraw` to the coordinator). So `sentBack` reads 0 and every withdrawn item counts as withdrawn until
C2 lands; C2 makes its act's event match `isSentBack` (or changes that one predicate) and the measure follows.

## Tasks

### Task 1: the read (server)

**Files:** `shared/ledgers.ts` (wire types, window), `server/src/coord/asksMeasure.ts` (new, L1), `server/src/coord/ledgersStore.ts`
(`askFactsSince`), `server/src/coord/coordCallsStore.ts` (`programmeCalls`), `server/src/coord/store.ts` (delegates),
`server/src/coord/ledgersRoutes.ts` (the route), `server/test/box-token-census.test.ts`, `CLAUDE.md`.

- [ ] Failing tests: `asks-measure.test.ts` (each figure, the window edge, a held item settled in its hold, an operator withdraw
  counts as sent back) and `programme-decisions-route.test.ts` (every class, per-class limit, other programmes left out, the
  measure, a bad slug 400, no coord 503-class `not-configured`).
- [ ] Implement; census list and bullet name `/api/programmes/:slug/decisions`.

### Task 2: the Decisions tab (pwa)

**Files:** `pwa/src/ledgers/decisionsWords.ts` (new, L1), `pwa/src/ledgers/DecisionsTab.tsx` (new, L4), `pwa/src/ledgers/useCallActs.tsx`
(moved out of `WaitingScreen.tsx`), `pwa/src/ledgers/ProgrammeScreen.tsx` (the tab), `pwa/src/lib/api.ts` (`programmeDecisions`).

- [ ] Failing tests: words (groups, measure line, end proposal pick) and the tab (header, big calls first with Seen and Overturn…,
  routine folded, block listed, end proposal link, the measure line, a failed read said, the named call marked and its fold open).
- [ ] Implement. Seen and Overturn… use the existing doors (`api.markCallSeen`, `api.correctDigest`) and `OverturnSheet`.

### Task 3: calls leave Waiting on you, and the call's address redirects

**Files:** `pwa/src/ledgers/WaitingScreen.tsx`, `pwa/src/ledgers/WaitingRoutes.tsx`, `pwa/src/ledgers/callWords.ts`,
`pwa/src/ledgers/ledgerWords.ts`, `pwa/src/lib/routes.ts` (`programme-tab` row, `decisionsPath`), `pwa/src/app.tsx`.

- [ ] Failing tests: Waiting draws no call group and no call on the trail; `/waiting?call=7` replaces to
  `/programmes/prog-a/decisions?call=7`; a call in neither list says so on Waiting; `/programmes/<slug>/decisions` opens the tab.
- [ ] Implement; delete the Waiting call parts and their tests, moving the act tests to the tab's suite.

## Deviations found

None.
