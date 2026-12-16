# The Work map lists every run that worked on a ticket: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief.

**Goal:** each ticket row of the programme screen's Work map draws one pill per run that worked on the ticket, oldest
first, instead of at most two (the run the ticket names and its last failed run).

**Ticket:** `programme-screen-ticket-run-history`, desktop-polish completion plan Task 6r
(`2026-11-23-desktop-polish-completion.md`), wave 251, run 6102. The ticket has no GitHub issue.

**Spec:** §3.2 of [`2026-12-03-programme-work-map-design.md`](../specs/2026-12-03-programme-work-map-design.md), ticket row:
"one pill per run that worked on it, "W225 #4753 done", coloured by the run's state and opening the run". Approved as written
by goal change 186 (the operator, 2026-12-04). §6 asks each delivery wave for pictures.

**Revision:** the first draft (`c854e05d8e`) was reviewed independently and ruled go with changes (the coordinator's call
5801). This revision folds the changes in: every run on the wire and the bound in the console only; the Runs & claims join and
its words in scope; today's run link kept when the history lacks it; the abandoned word; the bound in the single-definition
guard; one browser case with pictures; the pins in the behaviour commit; the added proof cases and mutants.

**Architecture:** the plan read already reads every work run of the programme with the key of the ticket it holds
(`CoordStore.programmeWorkRuns`, which joins `runs.ticketId` to `plan_tickets.key`, ordered by run id), and hands them to
the work map's one decider, `workMapOf` (`server/src/coord/workMap.ts`, L1). That decider gains each ticket's run history
and serves it on each work item as one new optional wire field, `runHistory`. The console reads that field through one
reader in `pwa/src/ledgers/workTree.ts` (L1), which the Work map's pills and the Runs & claims tab's ticket join both use;
the display bound lives beside it. No store, port, schema, route or API adapter changes.

**Tech stack:** TypeScript, vitest; `shared/plan.ts` (L0 wire types), `server/src/coord/workMap.ts` (L1),
`pwa/src/ledgers/*` and `pwa/src/fleet/runWords.ts` (L1 policy, L4 component), the pwa browser suite (playwright-core).

**Measured base:** `origin/main` at `6591da4a017e6d17fef16553cea11c95581cb83e` (2026-12-15).

## Where the run-to-ticket link is read from, and its bound

- **The link** is `runs.ticketId`: the ticket a work run opened on, written once by `attachTicketInTx`
  (`planStore.ts`, `UPDATE runs SET ticketId = ? WHERE id = ? AND ticketId IS NULL`) and never cleared. A failed run
  clears the ticket's own `plan_tickets.runId` (`onRunAdvancedInTx`), but keeps its `runs.ticketId`, so a ticket's
  past runs stay readable. Every writer of a ticket's `runId` sets that run's `ticketId` in the same transaction, so the
  ticket's current run is always among the runs that hold it. It reaches the decider as `WorkMapRun.ticketKey`, through
  `programmeWorkRuns`, which the plan read already calls (`workMapFacts.ts#workMapFactsOf`). This change adds no read.
- **Which runs:** the programme's work runs whose `ticketKey`, after the decider's existing fold (`canonical`: an auto
  ticket folded into the declared ticket its run is the evidence of, the auto ticket of a failed run handed on to the wave's
  next run included), is this ticket's key. Review runs hold no ticket and are not listed. Ordered by run id, ascending
  (oldest first), sorted by the decider itself, not trusted from the read's order.
- **The wire carries every such run.** Each run holds at most one ticket, so across all items the histories list each work
  run at most once: the plan read grows by at most one small entry per work run, a set it already reads whole.
- **The bound is the console's, for display only:** `TICKET_PILLS_MAX = 12` in `pwa/src/ledgers/workTree.ts`, registered
  in the single-definition guard. A row draws the newest 12 of its runs, oldest first, and "+n earlier" for the rest. The
  Runs & claims join reads the whole history, so a ticket's older runs still name it there.

## The wire (additive, no protocol change)

In `shared/plan.ts`, beside `WorkItemView`:

```ts
/** One work run that held a ticket, as the plan read names it (`runs.ticketId`). `closedBy` and `closeDetail` are the run's
 *  own (`RunSummary`), read ONLY through `closeWords`, so an abandoned run never reads "failed". */
export interface WorkItemRun { runId: number; wave: number; state: RunState; closedBy: RunClosedBy | null; closeDetail: string | null }
```

and on `WorkItemView`, after `lastFailedRunId`:

```ts
/** Every work run that held this ticket, oldest first. ABSENT from a server older than this field: the console then draws
 *  the run and last-failed pills as before. Read ONLY through `runHistoryOf` (`pwa/src/ledgers/workTree.ts`). */
runHistory?: WorkItemRun[];
```

A new server sends it on every plan item, `[]` for a ticket no run held, so "no run" and "an older server" never read the
same. The no-plan fallback's rows (`source: 'runs'`, one row per run) carry no `runHistory`: the tree is not drawn for
them. `lastFailedRunId` stays, unchanged, for an older console and for its two other readers in the Work map tab: the tree's
Failed filter (`workTree.ts`, `STATE_TEST.failed`) and the "last run failed" link of the no-plan list's row
(`WorkMapTab.tsx#RunRow`, drawn only for the `source: 'runs'` fallback). The first draft named that link as a fact of the
plan tree's rows; it is not, and the task note says so.

`WorkMapRun` (`workMap.ts`) adds `'closedBy' | 'closeDetail'` to its `Pick` of `RunSummary`: the plan read already reads
both columns (`RUN_ROW_COLUMNS`), and the test builder leaves them absent, read as null.

## Global constraints

- The repository is public: no private names, hosts, absolute paths or tracker ids in code, fixtures, commits, notes or
  the PR. The PR names the ticket key in words and cites no issue. Browser fixtures use neutral names.
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file), fixtures and
  pins included.
- Every test and typecheck runs through `ccrc test -- <command>` from inside its package, vitest with `--maxWorkers=2`, in
  the foreground, fixture HOMEs only. Never bare `npx vitest`. One local browser run is allowed, for Task 3's one case.
- Wire discipline: additive only, one reader per field on the console, no `FLEET_PROTO` bump.
- The pill tone table (`STATE_TONE` through `toneOf`) and the run link (`ctx.runHref`) keep their one definition. A run's
  word comes from `runStateWord` (`pwa/src/fleet/runWords.ts`), THE ONE STATE WORD a run's row draws: it asks `closeWords`
  first (an abandoned run reads "closed by you", never "failed") and reads an unknown state as `unknown` through `runState`,
  exactly as the runs frame's rows do today. Its parameter narrows from `RunSummary` to the fields it reads, so a history
  entry passes without a cast; no caller changes.
- The existing mutant strings in `server/test/sim/workMapSets.ts` keep matching `workMap.ts` byte for byte: do not edit the
  lines they name (`lastFailed`, the fold, `lastMoveOf`), and new code repeats none of their `old` texts (the harness
  refuses a mutant whose text occurs twice).
- Red first: each new case is run red against today's code before the code that makes it green, and each new rule has a
  mutant that turns a named case red; record both in the task note.
- Never edit a file another run holds. Live claim 10998 holds `server/src/coord/store.ts` and `ports.ts`, 11018
  `server/src/coord/schema.ts` and `pwa/src/lib/api.ts`, 11001 `server/test/sim/mutation-floors.json`: this plan touches
  none. Live claim 11033 (wave 252) holds `pwa/src/ledgers/runsClaimsWords.ts`: its one-sentence change goes to the holder
  as a peer packet first, and is edited only once the holder agrees or releases it.

## Files

| File | Change |
|---|---|
| `shared/plan.ts` | `WorkItemRun`, `WorkItemView.runHistory?` |
| `server/src/coord/workMap.ts` | `WorkMapRun` picks the close facts; `workMapOf` fills `runHistory` on each plan item |
| `server/test/workMapCases.ts` | new cases (run against the real file and every mutant) |
| `server/test/sim/workMapSets.ts` | new mutants for the history rule (floor stays 1: every mutant killed) |
| `server/test/fixtures/work-map-facts/characterization.json` | each plan item gains its `runHistory`, derived from the case's runs |
| `server/test/overlord-other-lanes-pin.test.ts` | the `plan show` pin's two items gain `"runHistory":[]` |
| `server/test/single-definition/ledgers-console.test.ts` | `runHistoryOf` and `TICKET_PILLS_MAX` declared in `workTree.ts` alone |
| `pwa/src/fleet/runWords.ts` | `runStateWord`'s parameter narrowed to the fields it reads |
| `pwa/src/ledgers/workTree.ts` | `TICKET_PILLS_MAX`, `runHistoryOf` (the one reader), `pillsOf` over it, `TreeTicket.earlierRuns` |
| `pwa/src/ledgers/runsTable.ts` | `ticketsByRun` joins over `runHistoryOf`; its header and doc comment follow |
| `pwa/src/ledgers/runsClaimsWords.ts` | `NO_TICKET_TITLE.none` and its doc comment (claim 11033: peer packet first) |
| `pwa/src/ledgers/workTreeWords.ts` | `earlierRunsWords(n)` |
| `pwa/src/ledgers/WorkMapTab.tsx` | draws "+n earlier" after the pills |
| `pwa/src/ledgers/programmeWork.css` | `.pw-map .pw-earlier` joins the muted secondary-ink selector group |
| `pwa/test/work-tree.test.ts`, `pwa/test/runs-table.test.ts`, `pwa/test/work-map-tab.test.tsx` | new cases |
| `pwa/browser/programme-work-page.browser.test.ts` | one busy-ticket case at a phone and a desk width, both skins, pictures |
| `docs/superpowers/programs/desktop-polish/6r-ticket-run-history.md` | the task note (new file) |

## Review focus

1. **A run that held a ticket, then failed, and the ticket was taken again by a new run:** both runs are listed, the failed
   one first; its pill reads "failed" in the failed tone even when the runs frame no longer carries it. (H1, P2.)
2. **An auto ticket folded into a declared ticket, including one handed on to the wave's next run:** every run that held
   it is listed under the declared ticket, and the folded auto ticket (not drawn) lists nothing. (H4, H4b.)
3. **An abandoned run, or a state this build does not know:** the pill reads "closed by you" (never "failed") and
   "unknown", in the tones the runs frame's rows use. (P7, P8.)
4. **A busy ticket past the bound:** 12 pills, the newest, oldest first, and "+n earlier"; never 13; its pills wrap inside
   the row at a phone width and nothing scrolls sideways. (P4, T1, the browser case.)
5. **A malformed or older answer:** a `runHistory` that is not an array of entries with a numeric `runId` and `wave` reads
   as an older server's, so the row draws today's pills and nothing throws; a history that lacks the ticket's current run
   still draws that run's link. (P5, P6.)

---

### Task 1: the server decides each ticket's run history

**Files:** `shared/plan.ts`, `server/src/coord/workMap.ts`, `server/test/workMapCases.ts`, `server/test/sim/workMapSets.ts`,
`server/test/fixtures/work-map-facts/characterization.json`, `server/test/overlord-other-lanes-pin.test.ts`.

**Interfaces:**
- Produces: `WorkItemRun`, `WorkItemView.runHistory?: WorkItemRun[]` (`shared/plan.ts`), set by `workMapOf` on every item of
  a `plan`, `declared-empty` or `ended` view, never on the `runs` fallback's rows.

- [ ] **Step 1: add the types** (`shared/plan.ts`, as in "The wire" above; `RunState` and `RunClosedBy` imported as types
  from `./api.js`), and `'closedBy' | 'closeDetail'` on `WorkMapRun`'s `Pick`.
- [ ] **Step 2: write the failing cases** in `WORK_MAP_CASES` (`server/test/workMapCases.ts`), with the file's builders
  (`run(id, state, over)` leaves `closedBy`/`closeDetail` absent; the history reads them as null):
  - **H1** "a ticket's run history lists every work run that held it, oldest first, whatever the read's order": ticket
    `t1` (`runId: 8`) and runs given as `[run(8,'working'), run(3,'failed'), run(5,'failed')]`, each `ticketKey: 't1'`;
    `item(v,'t1').runHistory` equals runs 3, 5, 8 as `{ runId, wave, state, closedBy: null, closeDetail: null }`.
  - **H2** "a ticket no run held has an empty history": `runHistory` equals `[]`; and a ticket back at not-started after
    runs 3 and 5 failed lists both, in that order.
  - **H3** "every run is on the wire, the bound is the console's": 15 failed runs (ids 1 to 15) on one ticket; the
    history lists all 15 in order.
  - **H4** "a folded auto ticket's run is listed under the ticket it folds into": run 7 done holds auto ticket `run-7`,
    declared ticket `t1` stores `{ runId: 7 }` evidence; `t1`'s history lists run 7, and no item for `run-7` exists.
  - **H4b** "an auto ticket handed on to the wave's next run folds with both its runs": runs 7 (failed) and 9 (done) both
    hold auto ticket `run-7`; `t1` stores `{ runId: 9 }` evidence; `t1`'s history lists 7 then 9.
  - **H5** "only this programme's work runs that hold the ticket are listed": a review run, a run with `ticketKey: null`
    and a run of another ticket are not in `t1`'s history.
  - **H6** "the no-plan fallback's rows carry no history": `'runHistory' in v.runs!.items[0]` is false.
  - **H7** "a run's close facts ride its entry": run 4 failed with `closedBy: 'operator'`, `closeDetail: 'abandon:owner-gone'`
    lists those two values.
- [ ] **Step 3: run them red.** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/work-map.test.ts`.
  Expected: H1 to H5 and H7 fail (`runHistory` undefined); H6 passes (it pins what stays).
- [ ] **Step 4: implement in `workMapOf`.** Before the items loop, one pass over `workRuns` builds a map from
  `canonical(r.ticketKey)` to that ticket's runs, for runs whose `ticketKey` is not null; each list is sorted by run id. The
  item literal gains `runHistory` after `lastFailedRunId`, the list mapped to `WorkItemRun` (`closedBy`/`closeDetail` as
  `?? null`), `[]` when the ticket has none. Leave every line the existing mutants name untouched, and repeat none of
  their texts.
- [ ] **Step 5: run green** (same command), then `test/plan-phases.test.ts`.
- [ ] **Step 6: mutants.** Add to `WORK_MAP_SET` in `server/test/sim/workMapSets.ts`, each with a comment naming the case
  it reds: **RH-1** the history pass removed (H1), **RH-2** `canonical(...)` dropped from the key (H4, H4b), **RH-3** the
  sort removed (H1), **RH-4** the sort reversed (H1, H2), **RH-5** the close facts fixed at null (H7), **RH-6** review runs
  admitted (the pass reads `input.runs` for `workRuns`; H5). Run
  `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/sim/mutation-floors.test.ts -t "workMap.ts#workMapOf"`;
  expected: every mutant killed. Record each mutant and the case that killed it in the task note.
- [ ] **Step 7: the pins move in the same commit.** Run `test/work-map-facts-characterization.test.ts` and
  `test/overlord-other-lanes-pin.test.ts` red. With the Edit tool, add each plan item's `runHistory` to
  `characterization.json`, derived from that case's runs in the test's own fixture (each work run whose ticket is the item's,
  after the fold, in id order), never pasted from the failure; then compare the derived values with the failure's to prove
  the derivation. Add `"runHistory":[]` after each `"lastFailedRunId":null` of the `plan show` pin. Run both green.
- [ ] **Step 8: commit** the code, cases, mutants and both pins together:
  `feat(work-map): the plan read lists every run that held a ticket (Task 6r)`.

### Task 2: the console's one reader, the bound, and the pills over it

**Files:** `pwa/src/fleet/runWords.ts`, `pwa/src/ledgers/workTree.ts`, `pwa/src/ledgers/runsTable.ts`,
`pwa/src/ledgers/runsClaimsWords.ts`, `server/test/single-definition/ledgers-console.test.ts`, `pwa/test/work-tree.test.ts`,
`pwa/test/runs-table.test.ts`.

**Interfaces:**
- Consumes: `WorkItemView.runHistory`, `WorkItemRun` (Task 1).
- Produces: `export const TICKET_PILLS_MAX = 12` and
  `export function runHistoryOf(it: WorkItemView): readonly WorkItemRun[] | null` in `workTree.ts` (null: the field is
  absent or malformed, read as an older server); `TreeTicket.earlierRuns: number` (0 with no history).
  `runStateWord(run: Pick<RunSummary, 'state' | 'closedBy' | 'closeDetail' | 'stuck' | 'waitsOn'>): string`.

- [ ] **Step 1: write the failing cases** in `describe('the run pills')` (`pwa/test/work-tree.test.ts`); the existing
  cases there stay as they are and pin the older server's answer:
  - **P1** "a ticket worked by three runs draws three pills, oldest first, with no current run of its own": item with
    `runId: null`, `lastFailedRunId: null`, `runHistory` runs 3 failed (W1), 5 failed (W2), 8 done (W3);
    `pills.map(p => p.runId)` equals `[3, 5, 8]` (today's code draws none, so the history alone passes it).
  - **P2** "a run the frames name takes the frame's facts; one they do not takes its own": the runs map holding run 8 as
    `{ wave: 3, state: 'stuck', word: 'stuck' }` only; the pills equal
    `[{runId:3,wave:1,word:'failed',state:'failed'},{runId:5,wave:2,word:'failed',state:'failed'},{runId:8,wave:3,word:'stuck',state:'stuck'}]`.
  - **P3** "a ticket with no run draws none, whatever its last failed run says": `runHistory: []`, `runId: null`,
    `lastFailedRunId: 9` draws `[]` (the history governs when present).
  - **P4** "the newest TICKET_PILLS_MAX are drawn, oldest first, and the rest counted": with 12 runs (ids 1 to 12) the pills
    are 1 to 12 and `earlierRuns` 0; with 13 runs (ids 1 to 13) the pills are 2 to 13 and `earlierRuns` 1; an item with no
    `runHistory` has `earlierRuns` 0.
  - **P5** "a malformed history reads as an older server's": `runHistory: { runs: [] }`, and an array whose entry lacks a
    numeric `wave`, each (cast) draw today's pills for the item's `runId` and `lastFailedRunId`, and `runHistoryOf`
    answers null for both.
  - **P6** "a history that lacks the ticket's current run keeps today's link for it": `runId: 20`, `runHistory` runs 3 and 5
    failed; the pills are 3, 5, then 20 drawn as today's current-run pill (the frame's facts, or the item's wave and null
    word and state). With 13 history runs and the current run missing, 11 history pills, then run 20; `earlierRuns` 2.
  - **P7** "an abandoned run is not drawn as failed": a history run, state `failed`, `closedBy: 'operator'`,
    `closeDetail: null`, not in the runs map, draws word `closed by you`, state `closed` (the runs rows' neutral tone; this
    read `failed` before review 6125, D-9832). **P7b**: the same run held by the runs frame takes the same fact and pill.
  - **P8** "a state this build does not know reads unknown, as the runs frame's rows do": state `'later-state'` (cast)
    draws word `unknown`, state `unknown`.
  - In `pwa/test/runs-table.test.ts`, **R1** "every run in a ticket's history joins that ticket": an item `T-4` with
    `runHistory` listing runs 20 and 21, `runId: null`; `ticketsByRun(...).get(20)` and `.get(21)` each equal
    `[{ key: 'T-4', epic: null }]`; with 13 runs listed, the oldest still joins (the join reads the whole history).
    **R2** with `runHistory` present, a `lastFailedRunId` not in it joins nothing, and the item's `runId` joins.
  - In `server/test/single-definition/ledgers-console.test.ts`, **S1** "the Work map's run-history reader and its display
    bound are declared in workTree.ts alone (Task 6r)": `holders(decl(name))` equals `['pwa/src/ledgers/workTree.ts']` for
    `runHistoryOf` and `TICKET_PILLS_MAX`.
- [ ] **Step 2: run them red.** `cd pwa && ccrc test -- npx vitest run --maxWorkers=2 test/work-tree.test.ts test/runs-table.test.ts`,
  and `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/single-definition/ledgers-console.test.ts`.
- [ ] **Step 3: implement.**
  - `runWords.ts`: narrow `runStateWord`'s parameter type to the `Pick` above. Its body does not change.
  - `runHistoryOf`: an array whose every entry is an object with a numeric `runId` and a numeric `wave` is the history;
    anything else answers null. (A non-string or unknown `state` is not malformed: `runState` reads it as `unknown`.)
  - `pillsOf`, with a history: drop nothing from the history but draw its newest `TICKET_PILLS_MAX`, or
    `TICKET_PILLS_MAX - 1` when the ticket's `runId` is not null and not in the history; each pill takes `wave`/`word`/`state`
    from `runs.get(runId)` when held, else `r.wave`, `runStateWord(r)` and `runState(r)`; then, when the current run was
    missing, today's current-run pill for it, last. `earlierRuns` is the history runs not drawn. Without a history, today's
    body unchanged and `earlierRuns` 0.
  - `ticketsByRun`: with a history, the item's run ids are the whole history's plus its `runId`; without one, today's pair.
    Correct `runsTable.ts`'s header line and `ticketsByRun`'s doc comment to say the join reads each ticket's run history.
  - `runsClaimsWords.ts` (held by claim 11033: send the holder the unified diff as a peer packet before the edit, and edit
    only once they agree or release it; the coordinator rules only on a silent holder): `none` becomes
    "The plan names no ticket this run worked on." and the doc comment above `NO_TICKET_TITLE` says the join reads each
    ticket's run history (an older server's answer: its current and last failed run).
  - The S1 case in `ledgers-console.test.ts`.
- [ ] **Step 4: run green**, then the pwa ledgers tests and the guard:
  `cd pwa && ccrc test -- npx vitest run --maxWorkers=2 test/work-tree.test.ts test/runs-table.test.ts test/work-map-tab.test.tsx test/programme-screen.test.tsx`
  and `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/single-definition/ledgers-console.test.ts`.
- [ ] **Step 5: mutation proof** with the coordinator references' `mutation-run.py` (in-memory mutants over `workTree.ts`
  and `runsTable.ts`, run against the two test files): the history branch of `pillsOf` removed (P1), the frame-first order
  swapped (P2), the "history governs" branch replaced by a union with `lastFailedRunId` (P3), the slice keeping the oldest
  `TICKET_PILLS_MAX` instead of the newest (P4), the current-run add-back removed (P6), `runHistoryOf`'s fallback to null
  removed (P5: the shape check answers the raw field), the numeric `wave` check removed (P5), `runStateWord` replaced by
  `RUN_WORD[runState(r)]` (P7), `ticketsByRun`'s history branch removed (R1). Record each in the task note.
- [ ] **Step 6: commit** `feat(work-map): one pill per run that worked on a ticket (Task 6r)`.

### Task 3: "+n earlier" on the row, the pictures, the task note, the gates

**Files:** `pwa/src/ledgers/workTreeWords.ts`, `pwa/src/ledgers/WorkMapTab.tsx`, `pwa/src/ledgers/programmeWork.css`,
`pwa/test/work-map-tab.test.tsx`, `pwa/browser/programme-work-page.browser.test.ts`,
`docs/superpowers/programs/desktop-polish/6r-ticket-run-history.md`.

**Interfaces:**
- Consumes: `TreeTicket.earlierRuns`, `TICKET_PILLS_MAX` (Task 2).
- Produces: `export const earlierRunsWords = (n: number): string` in `workTreeWords.ts`: `"+1 earlier run"`,
  `"+3 earlier runs"`.

- [ ] **Step 1: failing case T1** in `pwa/test/work-map-tab.test.tsx`: a ticket whose history lists 15 runs renders 12 run
  links, the newest, in order, and the text "+3 earlier runs" inside its `.pw-pills`; a ticket with 12 runs renders no
  such text. Run red.
- [ ] **Step 2: implement.** `WorkMapTab.tsx`'s ticket row draws `<span className="pw-earlier">{earlierRunsWords(n)}</span>`
  after the pills when `t.earlierRuns > 0`. Add `.pw-map .pw-earlier` to the secondary-ink selector group in
  `programmeWork.css` (no new token). Run T1 green, then `test/programme-screen.test.tsx` and any guard that reads
  `programmeWork.css`.
- [ ] **Step 3: the browser case** in `pwa/browser/programme-work-page.browser.test.ts`: `describe('a busy ticket draws its
  newest runs and wraps them in its row (Task 6r)')`, at 360 and 1280, in both skins (light theme), with the page's
  `WORK` fixture plus one ticket `t-6` whose `runHistory` lists 15 runs (neutral states: failed, done, working). It asserts
  12 pills and "+3 earlier runs" in that row, every pill inside the row's box, and no sideways scroll; it takes one picture
  per view (`busy-<skin>-<width>.png` under `CCRC_SHOTS`). Build the pwa once and run this file alone, locally:
  `cd pwa && CCRC_CHROME=<the local Chromium> ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/programme-work-page.browser.test.ts -t "busy ticket"`.
  The pictures stay out of the repository; the note says where they were taken and what they show.
- [ ] **Step 4: the task note**, a new file, opening with what this ticket builds; then the red-first evidence (each new
  case's red run and its green run, by commit), the mutants and the cases that killed them, the readers of the last failed
  run in the Work map tab by their symbols (`STATE_TEST.failed`, `WorkMapTab.tsx#RunRow`), every departure as `D-TBD-<slug>` with its reason, and what the ledger should
  learn. Commit with the row change: `feat(work-map): a busy ticket counts its earlier runs (Task 6r)`.
- [ ] **Step 5: the gates before the one push:** the pwa typecheck and suite, the server typecheck, the server tests that
  read the changed files (`work-map`, `plan-phases`, `work-map-facts-characterization`, `overlord-other-lanes-pin`,
  `mutation-floors -t workMap`), and the whole-tree guards (`single-definition`, `rings`, `deviation-refs`,
  `typecheck-tests`, `anchors`, `citations`, `topology-clean --local`). Push once; open one draft PR naming the ticket key
  in words; measure and send the wave-done.

## Rulings on the first draft's decisions (call 5801)

1. **The Runs & claims join** reads the same reader, in scope; its "none" title is corrected (Task 2).
2. **The bound** is 12 with "+n earlier", a display limit in the console only; the wire carries every run.
3. **Pictures** are owed in proportion: one busy-ticket case in the existing browser suite, phone and desk widths, both
   skins (Task 3, Step 3).
4. **The pins** move in the behaviour commit, their values derived from the fixture's runs (Task 1, Step 7).

## Deviations found

The coordinator issued the first five numbers (call 5841) and D-9832 (call 5857) for the departures the task note
`docs/superpowers/programs/desktop-polish/6r-ticket-run-history.md` gives in full. They are defined here because
`deviation-refs.test.ts` counts the definitions in this directory's plans only.

- **D-9822 (2026-12-16)** — `earlier-count-first` (wave 251): Task 3 put the "+n earlier runs" count after the pills. It
  goes before the oldest pill drawn, because the pills run oldest first and the count read after the newest as attached to
  it (the whole-branch review). The row case T1 and the browser case pin the order.
- **D-9823 (2026-12-16)** — `mutation-by-hand` (wave 251): the plan named the coordinator's mutation tool for the console
  mutants. It runs Python modules only, so the console mutants were applied and reverted by hand, each run through the
  fleet runner and the file compared with a clean copy after each revert.
- **D-9824 (2026-12-16)** — `plan-show-pin-derived` (wave 251): the plan said both `plan show` pin items gain an empty
  history. The pinned test's own worker run holds `t1`, so `t1` lists that run and `f1` is empty, derived from the fixture.
- **D-9825 (2026-12-16)** — `characterization-not-red-first` (wave 251): the characterization values were derived from the
  test's fixture before that file was run red; the green run against the derived values is the proof.
- **D-9826 (2026-12-16)** — `runs-claims-words-held-file` (wave 251): `pwa/src/ledgers/runsClaimsWords.ts` was held by
  another wave's claim. Its holder agreed in writing to the two-line edit, the only change made to it.
- **D-9832 (2026-12-16)** — `abandoned-pill-neutral-tone` (wave 251, review 6125 fix round 1): an abandoned run's pill
  takes the runs rows' neutral tone; P7 corrected. P7 as first written pinned the tone key `failed` (the danger tone),
  against Review focus 3 ("in the tones the runs frame's rows use") and P7's own title. The word stays "closed by you"; the
  tone key is `closed`, from one predicate shared with the runs rows (`runWords.ts#endedBySomeone`), on both the history pill
  and the frame-held fact, so one row never shows the same run in two tones.
