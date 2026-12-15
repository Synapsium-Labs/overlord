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
by goal change 186 (the operator, 2026-12-04).

**Architecture:** the plan read already reads every work run of the programme with the key of the ticket it holds
(`CoordStore.programmeWorkRuns`, which joins `runs.ticketId` to `plan_tickets.key`, ordered by run id), and hands them to
the work map's one decider, `workMapOf` (`server/src/coord/workMap.ts`, L1). That decider gains each ticket's run history
and serves it on each work item as one new optional wire field, `runHistory`. The console reads that field through one
reader in `pwa/src/ledgers/workTree.ts` (L1), which the Work map's pills and the Runs & claims tab's ticket join both use.
No store, port, schema, route or API adapter changes.

**Tech stack:** TypeScript, vitest; `shared/plan.ts` (L0 wire types), `server/src/coord/workMap.ts` (L1),
`pwa/src/ledgers/*` (L1 policy, L4 component).

**Measured base:** `origin/main` at `6591da4a017e6d17fef16553cea11c95581cb83e` (2026-12-15).

## Where the run-to-ticket link is read from, and its bound

- **The link** is `runs.ticketId`: the ticket a work run opened on, written once by `attachTicketInTx`
  (`planStore.ts`, `UPDATE runs SET ticketId = ? WHERE id = ? AND ticketId IS NULL`) and never cleared. A failed run
  clears the ticket's own `plan_tickets.runId` (`onRunAdvancedInTx`), but keeps its `runs.ticketId`, so a ticket's
  past runs stay readable. It reaches the decider as `WorkMapRun.ticketKey`, through `programmeWorkRuns`, which the plan
  read already calls (`workMapFacts.ts#workMapFactsOf`). This change adds no read.
- **Which runs:** the programme's work runs whose `ticketKey`, after the decider's existing fold (`canonical`: an auto
  ticket folded into the declared ticket its run is the evidence of), is this ticket's key; plus the ticket's own
  `runId` when it is one of the work runs and not already listed. Review runs hold no ticket and are not listed.
  Ordered by run id, ascending (oldest first).
- **The bound:** `WORK_ITEM_RUNS_MAX = 12` runs per ticket, defined once in `shared/plan.ts` beside the type. A ticket
  with more keeps its 12 newest, still oldest first, and `earlier` counts the older ones left out; the console draws
  that count as "+n earlier" after the pills. The read's cost does not change (every work run is read today); the bound
  holds the wire at most 12 run entries per ticket however busy one ticket gets.

## The wire (additive, no protocol change)

In `shared/plan.ts`, beside `WorkItemView`:

```ts
/** One work run that held a ticket, as the plan read names it (`runs.ticketId`). */
export interface WorkItemRun { runId: number; wave: number; state: RunState }
/** The most runs one ticket's `runHistory` lists: its newest ones; `earlier` counts the rest. */
export const WORK_ITEM_RUNS_MAX = 12;
```

and on `WorkItemView`, after `lastFailedRunId`:

```ts
/** Every work run that held this ticket, oldest first, at most `WORK_ITEM_RUNS_MAX` (its newest), and how many older ones
 *  were left out. ABSENT from a server older than this field: the console then draws the run and last-failed pills as before. */
runHistory?: { runs: WorkItemRun[]; earlier: number };
```

A new server sends it on every plan item, `{ runs: [], earlier: 0 }` for a ticket no run held, so "no run" and "an older
server" never read the same. The no-plan fallback's rows (`source: 'runs'`, one row per run) carry no `runHistory`: the
tree is not drawn for them. `lastFailedRunId` stays, unchanged, for its other reader (the "last run failed" fact in
`WorkMapTab.tsx`) and for an older console.

## Global constraints

- The repository is public: no private names, hosts, absolute paths or tracker ids in code, fixtures, commits, notes or
  the PR. The PR names the ticket key in words and cites no issue.
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file), fixtures and
  pins included.
- Every test and typecheck runs through `ccrc test -- <command>` from inside its package, vitest with `--maxWorkers=2`, in
  the foreground, fixture HOMEs only. Never bare `npx vitest`.
- Wire discipline: additive only, one reader per field on the console, no `FLEET_PROTO` bump.
- The pill tone table (`STATE_TONE` through `toneOf`) and the run link (`ctx.runHref`) keep their one definition; the word a
  pill shows for a run the frames do not name comes from `RUN_WORD` (`pwa/src/fleet/runWords.ts`) through `runState`, the
  one total door into it.
- The existing mutant strings in `server/test/sim/workMapSets.ts` keep matching `workMap.ts` byte for byte: do not edit the
  lines they name (`lastFailed`, the fold, `lastMoveOf`).
- Red first: each new case is run red against today's code before the code that makes it green, and each new rule has a
  mutant that turns a named case red; record both in the task note.
- Never edit a file another run holds. At planning, live claim 10998 holds `server/src/coord/store.ts` and `ports.ts`,
  live claim 11018 holds `server/src/coord/schema.ts` and `pwa/src/lib/api.ts`, live claim 11001 holds
  `server/test/sim/mutation-floors.json`. This plan touches none of the five.

## Files

| File | Change |
|---|---|
| `shared/plan.ts` | `WorkItemRun`, `WORK_ITEM_RUNS_MAX`, `WorkItemView.runHistory?` |
| `server/src/coord/workMap.ts` | `workMapOf` fills `runHistory` on each plan item |
| `server/test/workMapCases.ts` | new cases (run against the real file and every mutant) |
| `server/test/sim/workMapSets.ts` | new mutants for the history rule (floor stays 1: every mutant killed) |
| `server/test/fixtures/work-map-facts/characterization.json` | each plan item gains its `runHistory` (intended change, own commit) |
| `server/test/overlord-other-lanes-pin.test.ts` | the `plan show` pin's two items gain `"runHistory":{"runs":[],"earlier":0}` |
| `pwa/src/ledgers/workTree.ts` | `runHistoryOf` (the one reader), `pillsOf` over it, `TreeTicket.earlierRuns` |
| `pwa/src/ledgers/runsTable.ts` | `ticketsByRun` joins over `runHistoryOf` too |
| `pwa/src/ledgers/workTreeWords.ts` | `earlierRunsWords(n)` |
| `pwa/src/ledgers/WorkMapTab.tsx` | draws "+n earlier" after the pills |
| `pwa/src/ledgers/programmeWork.css` | `.pw-map .pw-earlier` joins the muted secondary-ink selector group |
| `pwa/test/work-tree.test.ts`, `pwa/test/runs-table.test.ts`, `pwa/test/work-map-tab.test.tsx` | new cases |
| `docs/superpowers/programs/desktop-polish/6r-ticket-run-history.md` | the task note (new file) |

## Review focus

1. **A run that held a ticket, then failed, and the ticket was taken again by a new run:** both runs are listed, the failed
   one first; the pill of the failed run reads "failed" in the failed tone even when the runs frame no longer carries it.
   (Task 1 case H2, Task 2 case P2.)
2. **An auto ticket folded into a declared ticket:** the run that did the work is listed under the declared ticket, and the
   folded auto ticket (not drawn) lists nothing. (Task 1 case H4.)
3. **A ticket held by a run that is not among the programme's work runs** (the decider's existing `state-unknown` arm):
   listed by neither path, so no pill invents its state; today's code draws the current-run pill with null facts. Kept
   as today: the ticket's `runId` is added to the history only when it is a work run. (Task 1 case H5.)
4. **A busy ticket past the bound:** 12 pills, the newest, oldest first, and "+n earlier"; never 13. (Task 1 H3, Task 2 P4,
   Task 3 T1.)
5. **A malformed `runHistory`** (not an object with a `runs` array and a numeric `earlier`): read as an older server's
   answer, so the row draws today's pills and nothing throws. (Task 2 case P5.)

---

### Task 1: the server decides each ticket's run history

**Files:** `shared/plan.ts`, `server/src/coord/workMap.ts`, `server/test/workMapCases.ts`, `server/test/sim/workMapSets.ts`,
`server/test/fixtures/work-map-facts/characterization.json`, `server/test/overlord-other-lanes-pin.test.ts`.

**Interfaces:**
- Produces: `WorkItemRun`, `WORK_ITEM_RUNS_MAX`, `WorkItemView.runHistory?: { runs: WorkItemRun[]; earlier: number }`
  (`shared/plan.ts`), set by `workMapOf` on every item of a `plan`, `declared-empty` or `ended` view, never on the `runs`
  fallback's rows.

- [ ] **Step 1: add the types** (`shared/plan.ts`, as in "The wire" above; `RunState` imported as a type from `./api.js`).
- [ ] **Step 2: write the failing cases** in `WORK_MAP_CASES` (`server/test/workMapCases.ts`), with the file's builders:
  - **H1** "a ticket's run history lists every work run that held it, oldest first": ticket `t1` held by runs 3 (failed),
    5 (failed) and 8 (working, the ticket's `runId`); `item(v,'t1').runHistory` equals
    `{ runs: [{runId:3,wave:3,state:'failed'},{runId:5,wave:5,state:'failed'},{runId:8,wave:8,state:'working'}], earlier: 0 }`.
  - **H2** "a ticket no run held has an empty history": `runHistory` equals `{ runs: [], earlier: 0 }`; and a ticket back
    at not-started after runs 3 and 5 failed lists both, in that order.
  - **H3** "past WORK_ITEM_RUNS_MAX the newest are kept, oldest first, and the rest counted": 15 failed runs (ids 1 to
    15) on one ticket; `runs.map(r => r.runId)` equals `[4..15]` and `earlier` is 3.
  - **H4** "a folded auto ticket's run is listed under the ticket it folds into": run 7 done holds auto ticket `run-7`,
    declared ticket `t1` stores `{ runId: 7 }` evidence; `t1`'s history lists run 7, and no item for `run-7` exists.
  - **H5** "only this programme's work runs are listed": a review run, a run with `ticketKey: null` and a run of
    another ticket are not in `t1`'s history; a ticket whose `runId` names a run missing from `runs` has `runs: []`.
  - **H6** "the no-plan fallback's rows carry no history": `v.runs!.items[0]` has no `runHistory` key
    (`'runHistory' in row` is false).
- [ ] **Step 3: run them red.** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/work-map.test.ts`.
  Expected: H1 to H5 fail (`runHistory` undefined); H6 passes (it pins what stays).
- [ ] **Step 4: implement in `workMapOf`.** Before the items loop, one pass over `workRuns` (already in id order) builds
  `Map<ticketKey, WorkMapRun[]>` keyed by `canonical(r.ticketKey)` for runs whose `ticketKey` is not null. Per item: that
  list, plus `runById.get(t.runId)` when not already in it, sorted by id; then `runs` = the last `WORK_ITEM_RUNS_MAX`
  mapped to `{ runId, wave, state }`, `earlier` = the count left out. Add `runHistory` to the item literal after
  `lastFailedRunId`. Leave every line the existing mutants name untouched.
- [ ] **Step 5: run green** (same command); then the whole `test/work-map.test.ts` and `test/plan-phases.test.ts`.
- [ ] **Step 6: mutants.** Add to `WORK_MAP_SET` in `server/test/sim/workMapSets.ts`, each with a comment naming the case
  it reds: **RH-1** the history pass removed (H1), **RH-2** `canonical(...)` dropped from the key (H4), **RH-3** the slice to
  `WORK_ITEM_RUNS_MAX` removed (H3), **RH-4** `earlier` fixed at 0 (H3), **RH-5** the sort reversed (H1), **RH-6** the
  `runId` union removed (a case: the ticket's `runId` run carries `ticketKey: null`, as an older row might, and is still
  listed; add it to H5 as **H5b**). Run `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/sim/mutation-floors.test.ts -t "workMap.ts#workMapOf"`;
  expected: every mutant killed. Record each mutant and the case that killed it in the task note.
- [ ] **Step 7: commit** `feat(work-map): the plan read lists every run that held a ticket (Task 6r)`.
- [ ] **Step 8: the pins move, as an intended behaviour change of its own.** Run
  `test/work-map-facts-characterization.test.ts` and `test/overlord-other-lanes-pin.test.ts` red; with the Edit tool,
  add each plan item's `runHistory` to `characterization.json` (the value the failure prints, item by item) and
  `"runHistory":{"runs":[],"earlier":0}` after each `"lastFailedRunId":null` in the `plan show` pin; run both green; commit
  `test(work-map): the characterization and the plan show pin carry runHistory (Task 6r)`.

### Task 2: the console's one reader, and the pills over it

**Files:** `pwa/src/ledgers/workTree.ts`, `pwa/src/ledgers/runsTable.ts`, `pwa/test/work-tree.test.ts`,
`pwa/test/runs-table.test.ts`.

**Interfaces:**
- Consumes: `WorkItemView.runHistory`, `WorkItemRun` (Task 1).
- Produces: `export function runHistoryOf(it: WorkItemView): { readonly runs: readonly WorkItemRun[]; readonly earlier: number } | null`
  in `workTree.ts` (null: the field is absent or malformed, read as an older server); `TreeTicket.earlierRuns: number`
  (0 with no history).

- [ ] **Step 1: write the failing cases** in `describe('the run pills')` (`pwa/test/work-tree.test.ts`); the existing
  cases there stay as they are and pin the older server's answer:
  - **P1** "a ticket worked by three runs draws three pills, oldest first": item with
    `runHistory: { runs: [3 failed W1, 5 failed W2, 8 working W3], earlier: 0 }`, `runId: 8`, `lastFailedRunId: null`;
    `pills.map(p => p.runId)` equals `[3, 5, 8]`.
  - **P2** "a run the frames name takes the frame's facts; one they do not takes the history's state and its RUN_WORD":
    with the runs map holding run 8 as `{ wave: 3, state: 'stuck', word: 'stuck' }` only, the pills equal
    `[{runId:3,wave:1,word:'failed',state:'failed'},{runId:5,wave:2,word:'failed',state:'failed'},{runId:8,wave:3,word:'stuck',state:'stuck'}]`.
  - **P3** "a ticket with no run draws none, whatever its last failed run says": `runHistory: { runs: [], earlier: 0 }`
    with `lastFailedRunId: 9` draws `[]` (the history governs when present).
  - **P4** "the earlier count rides the row": `earlier: 3` gives `earlierRuns: 3`; an item with no `runHistory` gives 0.
  - **P5** "a malformed history reads as an older server's": `runHistory: { runs: 'x' }` (cast) draws today's pills for
    that item's `runId` and `lastFailedRunId`, and `runHistoryOf` answers null.
  - In `pwa/test/runs-table.test.ts`, **R1** "a run in a ticket's history joins that ticket": an item `T-4` with
    `runHistory` listing runs 20 and 21 and `runId: null` gives `ticketsByRun(...).get(20)` equal to
    `[{ key: 'T-4', epic: null }]`; **R2** with `runHistory` present, a `lastFailedRunId` not in it joins nothing.
- [ ] **Step 2: run them red.** `cd pwa && ccrc test -- npx vitest run --maxWorkers=2 test/work-tree.test.ts test/runs-table.test.ts`.
- [ ] **Step 3: implement.** `runHistoryOf` checks the shape (an object, `runs` an array of objects with numeric
  `runId`, numeric `earlier`) and answers null otherwise. `pillsOf`: with a history, one pill per listed run in its order,
  `wave`/`word`/`state` from `runs.get(runId)` when held, else `r.wave`, `RUN_WORD[runState(r)]` and `runState(r)`; with
  none, today's body unchanged. `ticketsByRun`: with a history, the item's run ids are the history's; with none, today's
  pair. Import `RUN_WORD` and `runState` from `../fleet/runWords` (already imported for `runState`).
- [ ] **Step 4: run green**, then the whole pwa ledgers tests:
  `cd pwa && ccrc test -- npx vitest run --maxWorkers=2 test/work-tree.test.ts test/runs-table.test.ts test/work-map-tab.test.tsx test/programme-screen.test.tsx`.
- [ ] **Step 5: mutation proof** with the coordinator references' `mutation-run.py` (in-memory mutants over
  `workTree.ts` and `runsTable.ts`, run against the two test files): the history branch of `pillsOf` removed (P1 reds),
  the frame-first order swapped (P2), the "history governs" branch replaced by a union with `lastFailedRunId` (P3),
  `runHistoryOf`'s shape check removed (P5), `ticketsByRun`'s history branch removed (R1). Record each in the task note.
- [ ] **Step 6: commit** `feat(work-map): one pill per run that worked on a ticket (Task 6r)`.

### Task 3: "+n earlier" on the row, the task note, the gates

**Files:** `pwa/src/ledgers/workTreeWords.ts`, `pwa/src/ledgers/WorkMapTab.tsx`, `pwa/src/ledgers/programmeWork.css`,
`pwa/test/work-map-tab.test.tsx`, `docs/superpowers/programs/desktop-polish/6r-ticket-run-history.md`.

**Interfaces:**
- Consumes: `TreeTicket.earlierRuns` (Task 2).
- Produces: `export const earlierRunsWords = (n: number): string` in `workTreeWords.ts`: `"+1 earlier run"`,
  `"+3 earlier runs"`.

- [ ] **Step 1: failing case T1** in `pwa/test/work-map-tab.test.tsx`: a ticket whose history lists 12 runs with
  `earlier: 3` renders 12 run links in order and the text "+3 earlier runs" inside its `.pw-pills`; a ticket with
  `earlier: 0` renders no such text. Run red.
- [ ] **Step 2: implement.** `WorkMapTab.tsx`'s ticket row draws `<span className="pw-earlier">{earlierRunsWords(n)}</span>`
  after the pills when `t.earlierRuns > 0` (and the pills span when either is non-empty). Add `.pw-map .pw-earlier` to the
  secondary-ink selector group in `programmeWork.css` (no new token). Run T1 green, then the contrast and layout guards
  the pwa suite carries for this screen (`test/programme-screen.test.tsx`, and any `*hook-class*` guard that reads
  `programmeWork.css`).
- [ ] **Step 3: the task note**, a new file, opening with what this ticket builds; then the red-first evidence (each new
  case's red run and its green run, by commit), the mutants and the cases that killed them, every departure as
  `D-TBD-<slug>` with its reason, and what the ledger should learn. Commit.
- [ ] **Step 4: the gates before the one push:** the pwa typecheck and suite, the server typecheck, the server tests that
  read the changed files (`work-map`, `plan-phases`, `work-map-facts-characterization`, `overlord-other-lanes-pin`,
  `mutation-floors -t workMap`), and the whole-tree guards (`single-definition`, `rings`, `deviation-refs`,
  `typecheck-tests`, `anchors`, `citations`, `topology-clean --local`). Push once; open one draft PR naming the ticket key
  in words; measure and send the wave-done.

## Decisions for the coordinator

1. **The Runs & claims tab's ticket join** (`ticketsByRun`) moves onto the same reader, so its Ticket cell names the ticket
   for every run in a history, not only the current and last failed run. It is the same fact with one reader; cut Task 2's
   R1/R2 and the `runsTable.ts` edit if you rule it out of scope.
2. **The bound and its display:** 12 runs per ticket, the newest, with "+n earlier" for the rest. The spec is silent on a
   bound; the brief asks for one.
3. **No before/after pictures.** Spec §6 asked each delivery wave for fixture pictures at three widths in both skins; this
   brief says no browser. The change adds pills of an existing kind and one muted text span. Say if pictures are owed.
