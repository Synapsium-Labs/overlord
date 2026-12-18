# Runs & claims review 5045 carries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the five items the first review of the programme's Runs & claims tab (review 5045, wave 235) left to the coordinator,
as measured on main `99c8bd7af3`: one defect (a claim past its lease can still be broken from the console and is recorded
broken), two costs (the pending-dispatch clock and suite reads left running), and two proof gaps (the Break refusal table and the
long-path wrap assertion).

**Architecture:** Every change is in the PWA's Runs & claims tab (`pwa/src/ledgers/`) and its tests. Decisions stay in the L1
deciders (`claimsTable.ts`, `runsClaimsWords.ts`); the panels (L4) only call them and own their timers. No route, server field,
store, polling or paging change; the Mail panel is not touched.

**Tech Stack:** React 19, TypeScript, vitest + jsdom (`pwa/test`), vitest + playwright-core Chrome (`pwa/browser`).

**Spec:** the wave brief (desktop-polish wave 259, ticket `runs-claims-review-5045-carries`), the measured report mailed to the
coordinator on 2026-12-16, and `docs/superpowers/programs/desktop-polish/programme-runs-claims.md` ("Carried by the coordinator, not
this round"). Earlier notes on the same tab: `runs-claims-carries.md` (wave 252) and `finished-reread-keeps-rows.md` (wave 253).

**Amended** after the independent plan review (go with changes, call 5971): Must fix 1 to 7 and Should fix 1 to 7 are folded in
below; Task 5 carries the measured correction of its line count. **Amended again** in fix round 1 (review 6197, rulings of
2026-12-16: F2 in Task 1, F3 and F4 in Task 2, the rename D-9863) and fix round 2 (review 6216, rulings of 2026-12-17: N1 and N3 in
Task 1, the records in Tasks 2 and 3); each amendment says so where it stands.

## Global Constraints

- Scope: the five items, in the PWA's Runs & claims tab and its words, and the tests that hold them. No route, server field, store or
  polling change. Paging stays as on main: what Show more draws, when a page is read and what a press counts.
- Not edited while wave 251's claim stands: `pwa/src/fleet/runWords.ts`, `pwa/src/ledgers/runsTable.ts`, `workTree.ts`,
  `workTreeWords.ts`, `WorkMapTab.tsx`, `programmeWork.css`. They may be imported, never changed.
- Proof is red first: each defect fix has a case red on main and green at the tip, and a named mutant of the guard that turns it
  red; each proof gap closed has a mutant the new case kills. Render-count guards count renders (calls of `runRowFacts`, the
  existing counter in `pwa/test/runs-claims-tab.test.tsx`), never timings.
- Fixtures: made-up values only (`lane-a`, `project-a`, `prog-a`). The repository is public: no private names, hosts, absolute
  paths or tracker ids anywhere.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground. Browser cases run with a short `TMPDIR` under `~/.cc-tmp/` (Chrome's socket path is too long under the session's own).
- No scratch file enters the work tree. A throwaway config or probe lives in the session's temp root and is never committed.
- Departures are written in the task note as `D-TBD-<short-slug>` with their reason; the coordinator allocates numbers.

## Review Focus

1. **A claim whose lease ends while its Break sheet is open.** The sheet is open from before the lease end; the person presses Break
   after it, with no newer read. Expected: no door call, the lapsed sentence in the sheet, a re-read, and the row reads lapsed.
   Task 1 pins it.
2. **A lease renewed while the sheet is open.** The server renews the live claims of a running holder, so a lease that "ends" under
   an open sheet is usually renewed by the next read. Expected: the press judges the freshest row for that claim, not the sheet's
   snapshot, and calls the door. Task 1 pins it.
3. **The browser clock behind the server's.** The console decides lapsed by its own clock; a browser clock behind the server's can
   still send a break the server records as broken, and one ahead says "lapsed" for a claim the server still holds. Only the door
   can close that window (out of scope; named in the task note as a residual, with the server door change as the way to close it if
   the operator asks). Task 1's comment says so.
4. **A run whose dispatch lands, or stalls.** A row whose dispatch lands leaves the 1 s clock for the 30 s clock, whose value can be
   up to 30 s older; a minute-ladder word on that row may step back once (accepted, recorded in the note). Its new state is drawn at
   once, because the run object changes: Task 2 pins that. A stalled dispatch stays pending (`isDispatchPending` is
   `dispatchWindow(run, 0).phase !== 'none'`, true for `stalled`), so a stalled row keeps the 1 s clock for good, as the whole panel
   does on main. That is main's definition, kept and recorded in the note, not changed here (`runWords.ts` is wave 251's).
5. **StrictMode's mount, unmount, mount.** The app runs under `<StrictMode>` (`src/main.tsx`), so the first mount's reads are aborted
   at once. Expected: no suite shows "could not be read"; every run is read again and shows its suite, never more than four reads
   live at once. Task 3 pins it.
6. **A narrow width with a short path.** The wrap assertion must not demand two lines from a path that fits. Task 5 asserts it only
   where the path's one-line width is wider than its claim row's content width, and asserts that the fixture is that wide at 390
   and 768 px.

---

### Task 1: A claim past its lease is never broken from the console, and turns lapsed when its lease ends (item 3, defect)

**Files:**
- Modify: `pwa/src/ledgers/claimsTable.ts` (one new decider; a second, `pressRefusalOf`, since fix round 1)
- Modify: `pwa/src/ledgers/ClaimsPanel.tsx` (`submit`, a ref to the latest rows)
- Modify: `pwa/src/ledgers/RunsClaimsTab.tsx` (the lease-end redraw)
- Test: `pwa/test/runs-claims-tab.test.tsx` (the `the tab` describe), `pwa/test/claims-table.test.ts`

**Interfaces:**
- Produces: `nextLeaseEnd(rows: readonly ProgrammeClaim[]): number | null` in `claimsTable.ts`: the smallest `claim.expiresAt` of the
  rows whose `word` is `'active'`, or `null` when none is. The caller hands it rows drawn with the clock the rows are drawn with, so
  every row it sees as active has `expiresAt` after that clock.
- Produces (fix round 1, review F2): `pressRefusalOf(c: ClaimSummary): string` in `claimsTable.ts`: `BREAK_REFUSAL_TEXT.released`
  for a released row, `.broken` for a broken one, `.lapsed` for a lapsed row or a live one, `.ended` for any other state.
- Consumes: `breakable(c: ClaimSummary, now: number): boolean` (`claimsTable.ts`, unchanged), `BREAK_REFUSAL_TEXT.lapsed`.

- [ ] **Step 1: Write the failing tests**

In `runs-claims-tab.test.tsx`, `describe('the tab')`, with fake timers for `setTimeout`, `clearTimeout`, `setInterval`,
`clearInterval` and `Date` installed before render (`vi.setSystemTime(NOW)`), and promises flushed with
`await vi.advanceTimersByTimeAsync(n)`. The claims reader is re-read by the 30 s poll (`CLAIMS_POLL_MS`) inside these cases, so a
read count is asserted as a difference, never as a total.

- `'a Break pressed after the claim\'s lease has passed calls no door, says it had lapsed and reads the list again'`: claim 87,
  `expiresAt: NOW + 5_000`, the same answer on every read; open its sheet at t = 0; advance 40 s; note the claims reader's call
  count; press the sheet's Break. Assert `breakClaim` was called 0 times, the sheet's `role="alert"` text is
  `BREAK_REFUSAL_TEXT.lapsed`, and the claims reader was called exactly once more than before the press. (Main: the door is called
  once and the status says "Claim #87 broken".)
- `'a Break pressed after the sheet\'s snapshot lapsed but a newer read renewed the lease calls the door'`: claim 87, first answer
  `expiresAt: NOW + 5_000`, every later answer `expiresAt: NOW + 45 * MIN`; open its sheet at t = 0; advance 40 s (the 30 s poll
  brings the renewed row); press the sheet's Break. Assert `breakClaim` was called once with 87 and no `role="alert"` refusal is
  drawn. (Green on main, which never checks; it is the guard against judging the snapshot, mutant M1c.)
- `'a claim turns lapsed when its lease ends, not at the next clock tick'`: claim 87, `expiresAt: NOW + 5_000`; advance 6 s. Assert
  `li[data-claim="87"]` has `data-word="lapsed"`, its `.prc-expiry` reads `Lease: lapsed`, and there is no `Break claim 87` button.
  Then, in a fresh render of the same claim, advance 2 s (its lease timer still armed), unmount and assert `vi.getTimerCount()` is
  0. (Main: still `active` with Break until the 30 s tick.)
- `'two claims whose leases end inside one clock window both turn lapsed when each ends'`: claims 87 and 88, `expiresAt` `NOW +
  5_000` and `NOW + 10_000`; advance 11 s. Assert both rows have `data-word="lapsed"` and neither has a Break button. (Red on main,
  and red against a lease timer keyed on rows drawn with the 30 s clock, mutant M1b.)

In `claims-table.test.ts`: `nextLeaseEnd` answers the earliest active row's `expiresAt` from three rows (active at +5 s, active at
+2 s, lapsed at -1 s) and `null` for no active row.

Added in fix round 1 (review F2), red at c37a549b1f:
- In `claims-table.test.ts`, `pressRefusalOf` answers the released, broken and lapsed sentences for those rows and the lapsed one for
  a live row past its lease.
- In the tab, two decider cases (`it.each`, released and broken): a read that carries the claim released or broken, a shape today's
  server does not send (its project read carries live rows inside their lease and lapsed rows only), calls no door, says that
  state's sentence and reads the list again.

Added in fix round 2 (review 6216):
- N1, red at b3c3116651: `'a Break pressed after the claim dropped out of the read asks the door and says its sentence (released)'`.
  The first read carries claim 87 live with `expiresAt: NOW + 5_000`, every later read carries it in neither list, and the door
  refuses `claim-terminal` with state `released`; past the snapshot's lease, the press calls the door once and the sheet says
  `BREAK_REFUSAL_TEXT.released`.
- N3, green by design (it pins the decider's default arm): `pressRefusalOf` of a state outside the four words is the `ended`
  sentence, as the `claimWord` case beside it is.

- [ ] **Step 2: Run them and see them fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-tab.test.tsx test/claims-table.test.ts`
Expected: the first, third and fourth tab cases FAIL as described above; the renewed-lease case PASSES; the `nextLeaseEnd` case
FAILS on a missing export.

- [ ] **Step 3: Implement**

- `claimsTable.ts`: add `nextLeaseEnd` (signature above).
- `ClaimsPanel.tsx`: hold the latest `claims` prop in a ref. In `submit`, before taking the in-flight slot, take the freshest row for
  `c.id` from that ref (the row whose `claim.id` is `c.id` when the ref holds rows) and take its `claim`, falling back to the sheet's
  snapshot `c`; call that `ClaimSummary` `fresh`. If `!breakable(fresh, Date.now())`, set the sheet's refusal to the sentence for
  `fresh`'s state, call `onReload()` and return without calling the door. (Amended in fix round 1, review F2: the sentence is
  `pressRefusalOf(fresh)`, an L1 decider in `claimsTable.ts` that answers the table's `released` and `broken` sentences for those
  states and `lapsed` only for a lapsed row or a live row past its lease; the plan first said `BREAK_REFUSAL_TEXT.lapsed` always,
  which named a released or broken claim "lapsed" where main's door gave the true sentence. Amended again in fix round 2, review
  N1: the tab's read never carries a released or broken row; such a claim drops out of it, and judging the sheet's snapshot then
  said "lapsed" once the snapshot's lease had passed. So when the latest rows are a list that holds no row for `c.id`, the press
  calls the door and shows its sentence, as main did; it judges `fresh` only when the read carries the claim, and the snapshot only
  when no list is held (the latest read failed). The `released` and `broken` arms of `pressRefusalOf` keep the decider total for a
  read shape the tab does not receive today.) No `sayOrHold` arm: `submit` is called only from the sheet open on `c`. A short comment says the console's
  clock decides, and that the window between the two clocks closes only at the door (a residual named in the task note).
- `RunsClaimsTab.tsx`: keep the 30 s `useNow`; add a state `expiryNow` (starting at 0; first written here as `leaseNow`, renamed
  because the delegation census allows that word in named PWA files only, D-9863). The drawn clock is
  `drawnNow = Math.max(now, expiryNow)`, handed to `programmeClaimsOf`, and the lease-end effect (its key named `soonestEnd`) is keyed on
  `nextLeaseEnd(rows drawn with drawnNow)`. With an end, it arms one `setTimeout` (its handle held in a `let` local of the effect,
  which every re-arm overwrites, so the cleanup clears whichever timer is pending) for `min(max(end - Date.now() + 1, 0), 2 ** 31 - 1)` ms. When it fires: if `Date.now() < end` (the timer and the wall
  clock are different clocks, and a clamped delay fires early), arm again for the time left; else `setExpiryNow(Date.now())`. Each
  fire moves the drawn clock past the end that armed it, so the key moves to the next later end and the effect never loops.

- [ ] **Step 4: Run the tests and see them pass**

Same command. Expected: PASS, and the whole of both files passes.

- [ ] **Step 5: Mutants (record each in the task note)**

- M1a: remove the press-time `breakable` check: the first tab case goes red.
- M1b: key the lease timer on rows drawn with the 30 s clock `now` (the plan's first design): the two-claim case goes red.
- M1c: judge the sheet's snapshot `c` instead of the freshest row: the renewed-lease case goes red.
- M1d: hand `now` alone to `programmeClaimsOf` (drop `expiryNow`): two cases go red, the third (a claim turns lapsed when its
  lease ends) and the two-claim case.
- M1e: leave the timer uncleared in the effect's cleanup: the third case's `vi.getTimerCount()` assertion goes red.
- F2m (fix round 1): `pressRefusalOf` answers the lapsed sentence for released and broken: the unit case and the two decider cases
  go red.
- N1m (fix round 2): judge the sheet's snapshot again when the read holds no row for the claim: the N1 case goes red.
- N3m (fix round 2): `pressRefusalOf`'s default arm answers the lapsed sentence: the N3 case goes red.

Run each with the mutation runner (`mutation-run.py` beside the coordinator skill's references, `--help`), which builds mutants in
memory and removes its own temp tree.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/claimsTable.ts pwa/src/ledgers/ClaimsPanel.tsx pwa/src/ledgers/RunsClaimsTab.tsx pwa/test/runs-claims-tab.test.tsx pwa/test/claims-table.test.ts
git commit -m "fix(programme): a claim past its lease is not broken from the console and turns lapsed with its lease"
```

### Task 2: Only a row whose dispatch is pending takes the 1 s clock (item 1, cost)

**Files:**
- Modify: `pwa/src/ledgers/RunsPanel.tsx` (the panel's clock and the `row` factory)
- Test: `pwa/test/runs-claims-tab.test.tsx` (beside the existing render-count case, `'Show more draws only the new rows…'`)

**Interfaces:**
- Consumes: `isDispatchPending(run)` and `anyDispatchPending(runs)` from `pwa/src/fleet/runWords.ts` (import only; that file is under
  wave 251's claim).

- [ ] **Step 1: Write the failing tests**

Each case fakes `setInterval`, `clearInterval` and `Date`, and passes a suite reader that never settles
(`vi.fn(() => new Promise<never>(() => {}))`, as the existing count case does), so no suite answer draws a row mid-count.

- `'with a dispatch pending, a 1 s tick draws the pending row only, and the 30 s tick draws every live row'`: six live runs, run 6
  `state: 'planned'` with `dispatchStartedAt: NOW - 10_000`. Clear the `runRowFacts` mock, step 1 s at a time for 29 s: each step
  draws run 6 at least once and runs 1 to 5 zero times, and run 6's `.prc-dispatch` text moves each step. Then one more step to 30 s:
  each of runs 1 to 5 is drawn at least once. Measured on main: 6 row draws per 1 s tick (180 per 30 s); expected at the tip: 1 per
  1 s tick and 6 at the 30 s tick.
- `'a run whose dispatch lands draws its new state at once and leaves the 1 s clock'`: the same six runs; rerender with run 6 at
  `state: 'working'`, advancing no timer. Assert run 6's `[data-col="state"]` reads `working` and the row has no `.prc-dispatch`
  note; then clear the mock and step 1 s five times: no row is drawn.
- `'with no dispatch pending the panel keeps no 1 s clock'`: six live runs, none pending; spy on `setInterval` before render.
  Assert no `setInterval` call has a delay of `1_000`.

Added in fix round 1:
- Review F3, red at c37a549b1f: `'a dispatch that turns pending after minutes of the 30 s clock is never drawn with the clock frozen
  at mount'`: every `runRowFacts` call for the run after it turns pending reads a clock no older than 30 s before the frame it turned
  pending in.
- Review F4, green at c37a549b1f by design: `'after a pending dispatch lands, no 1 s interval stands'`: a 1 s interval stands while
  the dispatch is pending, and none after it lands.

- [ ] **Step 2: Run them and see them fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-tab.test.tsx -t "1 s"`
Expected: the first case FAILS, run 1 drawn again by a 1 s tick. The other two PASS on main. The third guards the change (mutant
M2b). The second is Review Focus 4's pin, which the plan review asked for: no mutant of this wave's guard turns it red (a landed row
is drawn again whichever clock it moves to), and the note says so.

- [ ] **Step 3: Implement**

In `RunsPanel`: `const slowNow = useNow(30_000); const fastNow = useNow(1_000, anyDispatchPending(open));` and the `row` factory
hands `nowMs={e.row.live && isDispatchPending(e.row.run) ? fastNow : slowNow}` (amended in fix round 2, recording fix round 1's
review F3: the pending row is handed `Math.max(fastNow, slowNow)`, the later of the two clocks, because the 1 s clock stands still
while no dispatch is pending and may be older than the 30 s one in the frame a dispatch turns pending). Nothing else reads the panel's clock (measured:
only `Row` and `Notes` read it). Update the `Row` memo's doc comment to name the two clocks, and that a stalled dispatch is still
pending by `runWords.ts`' definition.

- [ ] **Step 4: Run them and see them pass**

Same command, then the whole file. Expected: PASS.

- [ ] **Step 5: Mutants**

- M2a: hand `fastNow` to every row: the first case goes red (run 1 drawn by a 1 s tick), and so does the older Show more case
  (corrected in fix round 2; the task note records the measured count at each tip).
- M2b: drop `active` from the 1 s `useNow`: the third case goes red.
- F3m (fix round 1): hand the pending row `fastNow` alone again: the F3 case goes red.
- F4m (fix round 1): latch the 1 s clock on once any dispatch was pending: the F4 case goes red, and no other.

Record each in the note.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/RunsPanel.tsx pwa/test/runs-claims-tab.test.tsx
git commit -m "perf(programme): only a pending dispatch's row redraws every second"
```

### Task 3: Leaving the tab aborts the suite reads still in flight (item 2, cost)

**Files:**
- Modify: `pwa/src/ledgers/useRunSuites.ts`
- Test: `pwa/test/run-suites.test.tsx`

**Interfaces:**
- Produces: `type ReadRunSignals = (id: number, signal: AbortSignal) => Promise<RunSignalsAnswer>`; the default reader is
  `(id, signal) => api.runSignals(id, { signal })` (`ReadOpts.signal` already exists in `pwa/src/lib/readLimit.ts`; `lib/api.ts`
  is not edited). Existing injected readers that take only the id keep working.

- [ ] **Step 1: Write the failing tests**

- `'leaving aborts every read still in flight and starts none'`: six wanted runs, a reader that records each signal, never settles
  on its own, and rejects with an `AbortError` when its signal aborts (or at once, if it arrives aborted); unmount and flush. Assert
  4 signals were handed out, all 4 are `aborted`, and the reader was called exactly 4 times. (Main: the reader gets no signal.)
- `'the production reader hands api.runSignals the signal, and leaving aborts it'`: render with no reader, `api.runSignals` mocked to
  a never-settling promise; assert each of its 4 calls has a second argument `{ signal }` with an `AbortSignal`, then unmount and
  assert each is `aborted`.
- `'under StrictMode every run is read again after the first mount\'s reads are aborted, and none shows failed'`: render the hook's
  host inside `<StrictMode>` with a reader that rejects with an `AbortError` when its signal aborts and otherwise answers green, and
  counts reads live at once (started, not settled, signal not aborted). Assert runs 1 to 4 are read twice (the first read aborted),
  runs 5 and 6 once, never more than 4 live reads at once, and every wanted run settles to the green suite read, never `failed`.

- [ ] **Step 2: Run them and see them fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/run-suites.test.tsx`
Expected: all three FAIL. The first two fail on the missing signal. The StrictMode case fails on its counts: on main the remount
reads runs 1 to 4 once only, because the first mount's four reads stay in `flying` and the pump finds no free slot. Record that red.
The case also guards the abort's own regressions (mutants M3b and M3e).

- [ ] **Step 3: Implement**

One `AbortController` per mount, held in a ref: created in the mount effect (so StrictMode's second mount gets a fresh one) and
aborted in its cleanup. The mount effect stays declared before the pump effect, so a remount has its new controller before the pump
runs. Each read takes the current controller's signal through the ref when it starts and keeps that signal. A read whose own
captured signal was aborted is dropped: it leaves `flying`, nothing is held for it, and only if the hook is mounted the pump runs
again, so the run is read anew under the current controller (judging by the read's own signal, not the ref's, is what stops an
aborted signal plus drop-and-pump from looping). Update the file's head comment ("ONE READ PER DRAWN WORK RUN…") with one sentence on
the abort.

- [ ] **Step 4: Run them and see them pass**

Same command. Expected: PASS. Then `test/runs-claims-tab.test.tsx` whole (its readers take one argument).

- [ ] **Step 5: Mutants**

- M3a: drop the abort in the cleanup: the first case goes red, and so do the production-reader and StrictMode cases (corrected in
  fix round 2; the task note records the measured count).
- M3b: hold an aborted read as `failed` instead of dropping it: the StrictMode case goes red.
- M3c: the default reader `(id) => api.runSignals(id)`, dropping the signal: the production-reader case goes red.
- M3d: pump again after a dropped read without checking `mounted`: the first case goes red (a fifth read starts; a runaway loop under
  the runner's timeout also counts as a kill).
- M3e: clear `flying` in the mount effect (a remount forgets the reads in flight): the StrictMode case goes red on its counts.

Record each.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/useRunSuites.ts pwa/test/run-suites.test.tsx
git commit -m "fix(programme): leaving the Runs & claims tab aborts its suite reads"
```

### Task 4: The refusal table's terminal arm is drawn from the shared claim states (item 4, proof gap)

**Files:**
- Modify: `pwa/src/ledgers/runsClaimsWords.ts` (`DOOR_WORDS`, `TERMINAL_STATES`, `BREAK_REFUSAL_TEXT`'s type)
- Test: `pwa/test/runs-claims-words.test.ts`

**Interfaces:**
- Consumes: `CLAIM_STATES`, `ClaimState` from `shared/api.ts` (L0, read only).

- [ ] **Step 1: Write the new case**

`'every claim state but live has a sentence of its own'`: for each `s` of `CLAIM_STATES` other than `'live'`,
`refused(409, { ok: false, error: 'claim-terminal', state: s })` is a string, is not `BREAK_REFUSAL_TEXT.ended`, and equals
`BREAK_REFUSAL_TEXT[s]`.

- [ ] **Step 2: Run it**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-words.test.ts`
Expected: PASS on main (a proof gap, not a defect); the kill is Step 5.

- [ ] **Step 3: Implement**

- `DOOR_WORDS` becomes `['unknown-claim', 'bad-request', 'not-configured', 'unauthenticated', 'foreign-origin'] as const`, declared
  above the table, and `type DoorWord = (typeof DOOR_WORDS)[number]`: one copy of the door words, with one comment line saying why
  they stay hand-kept (no shared list of the break door's words exists, and making one is a server change outside this wave).
- `TERMINAL_STATES` is derived: `CLAIM_STATES.filter((s): s is Exclude<ClaimState, 'live'> => s !== 'live')`.
- `BREAK_REFUSAL_TEXT` keeps its ten rows and its order, and is checked with
  `satisfies Record<Exclude<ClaimState, 'live'> | 'ended' | DoorWord | 'unsent', string>`, so a state added to the shared list is a
  compile error until it has a sentence, and an extra key is one too.

- [ ] **Step 4: Run the file and the typecheck**

`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-words.test.ts` and
`ccrc test -- ./node_modules/.bin/tsc --noEmit -p .`. Expected: PASS, no type errors.

- [ ] **Step 5: Mutant M4**

In memory, add `'expired'` to `CLAIM_STATES` in `shared/api.ts`: the new case goes red, the old hand-kept key list case stays green,
and `tsc --noEmit -p .` fails on `BREAK_REFUSAL_TEXT`'s `satisfies` (the item's own guard). Record all three outcomes and the compile
error's text. Restore at once. The note names `claimWord`'s hand-kept switch (`claimsTable.ts`, which fails safe to "ended") as a
follow-up.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/runsClaimsWords.ts pwa/test/runs-claims-words.test.ts
git commit -m "test(programme): the Break refusal table's terminal arm follows the shared claim states"
```

### Task 5: The long-path case asserts the path wraps (item 5, proof gap)

**Files:**
- Modify: `pwa/browser/programme-runs-tab.browser.test.ts` (the fit case, `'fits every row and panel, wraps a long path, …'`)

Measured on main (all 12 width, skin and theme combinations, line height 16px everywhere): 4 lines at 390 px, 2 at 768 and 2 at
1280, the same for both skins and both themes. The path is a block with `break-all` (`MONO_PATH`) laid out as a flex item, so
`getClientRects()` answers one rect at every width: lines are counted by height over line height.

- [ ] **Step 1: Change the measurement and add the assertions**

In the page's `evaluate`:
- `lineHeight = parseFloat(getComputedStyle(path).lineHeight)` and `lines = Math.round(path.getBoundingClientRect().height /
  lineHeight)`; drop the `|| '16'` fallback, which guards only an empty string (`'normal'` would give `NaN`).
- `room` = the claim row's content width: for `row = path.closest('li')`, `row.clientWidth` less its computed `padding-left` and
  `padding-right`. Not the path's own box, whose width equals the one-line width for a path that overflows unwrapped.
- `oneLine` = the width of a clone of the path appended beside it with inline `position:absolute; visibility:hidden;
  white-space:nowrap; width:max-content; max-width:none; display:block; overflow:visible`, then removed.

Assert, in this order:
1. `expect(Number.isFinite(m.path.lineHeight), 'the path has a numeric line height').toBe(true)`.
2. At 390 and 768 px: `expect(m.path.oneLine, 'the fixture path is wider than its row').toBeGreaterThan(m.path.room + 1)`, so a
   shrinking fixture fails as too short, never as a false "does not wrap".
3. Wherever `m.path.oneLine > m.path.room + 1`: `expect(m.path.lines, 'the long path wraps onto more than one line')
   .toBeGreaterThanOrEqual(2)`.
4. The existing `inside` assertion, kept.

- [ ] **Step 2: Run the case**

Run (short `TMPDIR`, see Global Constraints):
`TMPDIR=~/.cc-tmp/r259 ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 programme-runs-tab -t "fits every row"`
If the global setup's build passes its bound under load (measured: 3m29s against 170 s), build the dist once into the session temp
root and run with a throwaway config in that temp root (its `root` set to the package, its imports absolute, its global setup
providing the prebuilt dist); it never enters the work tree.
Expected: PASS at all 12 combinations. Record `lines`, `lineHeight`, `oneLine` and `room` for every combination in the note (the 4/2/2 lines
and 16px line height above are claims this step measures again).

- [ ] **Step 3: Mutant M5**

In a scratch copy of the case in the session temp root, inject `.prc-claims .prc-path { display: inline-block; max-width: 100%;
white-space: nowrap; overflow: hidden; text-overflow: ellipsis }` with `page.addStyleTag` before measuring: the wrap assertion goes
red and `inside` stays green. Record it. The scratch copy is deleted by its literal path.

- [ ] **Step 4: Commit**

```bash
git add pwa/browser/programme-runs-tab.browser.test.ts
git commit -m "test(programme): the Runs & claims fit case asserts the long path wraps"
```

### Task 6: The task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/runs-claims-5045-carries.md`

- [ ] **Step 1: Write the note**

For each item: what was measured on main (the figures from the measured report), what changed, the case that pins it (red on main
or killing its mutant), each mutant's outcome, and the figures at the tip (row draws per tick before and after; reads aborted at
unmount before and after; lines, one-line width and room for all 12 browser combinations). Name:
- the residual: the window between the browser's clock and the server's, which only the break door can close (the door could sweep,
  or refuse `claim-terminal` with `lapsed`, for a claim past its lease), the server change to make if the operator asks;
- main's definition kept: a stalled dispatch is still pending, so its row keeps the 1 s clock;
- the accepted step-back of a minute-ladder word when a row leaves the 1 s clock;
- why the door words stay hand-kept, and `claimWord`'s hand-kept switch as a follow-up.

List any departure as `D-TBD-<short-slug>`. No absolute paths, hosts or private names.

- [ ] **Step 2: Run the guards that read docs**

`cd ../server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/dtbd.test.ts test/anchors.test.ts test/deviation-refs.test.ts`.
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/programs/desktop-polish/runs-claims-5045-carries.md
git commit -m "docs(programme): task note for the Runs & claims review 5045 carries"
```

### Then

The whole pwa suite and typecheck once (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`,
`ccrc test -- ./node_modules/.bin/tsc --noEmit -p .`) and the browser file whole; one push with code, tests, plan and note; one
draft PR from `ws/polish-runs-claims-5045-259` that names the ticket key in words; wave-done after the PR's fast run.

## Deviations found

- **D-9854 (2026-12-16)** — `ts-mutants-by-hand` (wave 259): the coordinator's mutation runner builds mutants of Python modules
  only, so every TypeScript mutant of this plan (M1a to M1e, M2a and M2b, M3a to M3e, M4, M5) was applied by hand with the edit
  tool, then run, recorded and reverted. Each mutant's id and its result (killed, with the runner's red; M3d killed as a runaway
  loop stopped after 90 s) are listed in the task note, `docs/superpowers/programs/desktop-polish/runs-claims-5045-carries.md`.
- **D-9863 (2026-12-16)** — `clock-name-census` (wave 259, fix round 1, review F1): the lease-end clock of `RunsClaimsTab.tsx` is
  named `expiryNow`, and its key `soonestEnd`, not this plan's first `leaseNow`, because the delegation broker's closed scope
  census (`delegation-wave3.integration.test.ts`, section 8) allows the word `lease` in PWA code only in the files it names. A pure
  rename, found by the fast run on the merge of main; Task 1 now carries the new names, and the task note records the red.
