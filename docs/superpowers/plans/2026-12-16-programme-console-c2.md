# Programme console C2: the Waiting tab, the bell, and "Decide this yourself" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw the one Waiting on you list on the programme screen's Waiting tab and at `/programmes/all/waiting`, turn the bar's
bell into the Waiting on you counter, and give every Waiting item but O1, O2 and O4 a "Decide this yourself" act.

**Spec:** `docs/superpowers/specs/2026-12-15-programme-console-design.md` §5.1 (the bell), §5.3 (Waiting on you), §5.4 item 1,
§5.6 (routes), §6 calls 6 and 7, anti-goal "two lists of the same thing" (D29). Calls stay where they are (call 7 is C3's).

**Architecture:** one list component (`WaitingScreen`, through one route body), two filters. The bell reads the count the
Waiting door already reads (`waitingItemsCount`) and opens the All programmes list. The new door decides in L1
(`decideYourselfPlan`, `server/src/coord/decideYourself.ts`, over `decideYourselfRefusal` in `shared/ledgers.ts`, which the
console asks too) and acts in L4 (one transaction: the item's withdraw by the operator, the system mail, the ruling's record).

## File structure

| File | Change |
|---|---|
| `shared/api.ts` | `shapeProgramSlug` refuses `all` (any case): it names the All programmes scope (§5.6). |
| `shared/ledgers.ts` | `withdraw` is the operator's too, from `open` only (`also`); `decideYourselfRefusal(item)`, the one rule of who is offered the act. |
| `shared/refusal.ts` | `yours-to-decide` (409): an item of class O1, O2 or O4 (or a class this build cannot read) is the operator's to decide. |
| `server/src/coord/decideYourself.ts` (new, L1) | the plan: refusal, or the coordinator, the withdraw note, the mail and the ruling's call. |
| `server/src/coord/ledgersRoutes.ts` | `POST /api/items/:id/decide-yourself`, the operator's door, synchronous, one transaction. |
| `server/src/server.ts` | hands the build stamp to the operator doors (the ruling's `build`). |
| `pwa/src/lib/routes.ts` | the `waiting` row moves to `/programmes/all/waiting`; `waiting-legacy` (`/waiting`) redirects; an item is under Waiting. |
| `pwa/src/ledgers/WaitingRoutes.tsx` | `WaitingList` (the route body, one programme filter or the URL's) and `WaitingRedirect`; the item page's act. |
| `pwa/src/ledgers/ProgrammeScreen.tsx` | the Waiting tab draws `WaitingList` filtered to the programme, replacing the link-out card. |
| `pwa/src/ledgers/ItemView.tsx` | "Decide this yourself" beside Mark done, offered by `decideYourselfRefusal`. |
| `pwa/src/fleet/WaitingBell.tsx` (new) | the bell: the Waiting count, opening the All programmes list. Instrument's and Refined's bars and the phone's fleet head draw it; the push switch stays in Settings › Notifications alone. |

## Tasks

- [ ] **T1 slug.** Test: `isProgramSlug('all')`, `'ALL'` false; `programme` row does not match `/programmes/all`. Then `shapeProgramSlug`.
- [ ] **T2 rule.** Test: `decideYourselfRefusal` answers null for an open `decide`/`value`/`do` item of class none, O3, O5 to O8,
  unclassed or with no class; `yours-to-decide` for O1, O2, O4, `unknown` and a secret; `not-open` for a checking or closed item
  and for one carrying an action. Transition test: the operator withdraws from `open` only. Then the code.
- [ ] **T3 door.** Server test (real server, fixture HOME): the door withdraws the item with the note, queues one system mail to
  the coordinator (subject, the item's title and why, "this was yours to decide; record the call and continue"), and records one
  `routine` call made by `operator` naming the item; refuses O1/O2/O4 `yours-to-decide`, a closed item `not-open`, no coordinator
  `no-coordinator`, an ended programme `programme-ended`, each writing nothing; a throw in the record rolls all three back. Box-token
  census: the door is in `LEDGER_OPERATOR_DOORS`, not EXEMPT, consults no box token.
- [ ] **T4 routes.** PWA tests: `/programmes/all/waiting` draws the list; `/waiting?programme=x` replaces to
  `/programmes/all/waiting?programme=x`; `/waiting/<id>` stays the item page, under Waiting.
- [ ] **T5 tab.** PWA test: the programme's Waiting tab draws the list's rows for its programme only, with their acts.
- [ ] **T6 act.** PWA test: the item page offers "Decide this yourself" on an O3 decide item, not on an O1, and calls the door.
- [ ] **T7 bell.** PWA test: the bar's bell prints the Waiting door's number and opens `/programmes/all/waiting`; Settings keeps the switch.
- [ ] **T8 guards.** growth-check, rings, single-definition, deviation-refs, dtbd, anchors, citations, box-token-census, tsc, ledger-guard.

## Calls made here

- **The ruling's record** is the closest existing shape: a `routine` call in `coordinator_calls`, `madeBy: 'operator'`, naming
  the item's run when it has one, `question` the item's title, `chosen` "Yours to decide: record the call and continue", `why`
  the item's why. No class `ruling` exists and adding one changes `CALL_CLASSES`, which the coordinator's door reads; the
  Decisions tab (C3) tells a ruling by `madeBy`.
- **The withdraw is the existing `withdraw` act by the `operator`**, not a new act: an older build reads the event as it reads
  any withdraw, so a rollback has nothing new to refuse. The asks measure (§5.4 item 3) counts these by actor.
- **Not offered** on an item carrying an action (its own controls answer it) or of a class this build cannot read (it may be
  O1, O2 or O4). Offered on an unclassed or classless item: the operator reads it before tapping.
- **The bell is a door, not a dropdown**: its list is the All programmes list, one tap away, so D29 holds.
- **The way back from an item opened on the Waiting tab** is the programme's page, as from the work map: the tab's own address
  (`/programmes/<slug>/<tab>`) is not in this wave.
