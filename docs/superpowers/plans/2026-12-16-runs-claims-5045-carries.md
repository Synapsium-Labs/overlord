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
- Departures are written in the task note as `D-TBD-<short-slug>` with their reason; the coordinator allocates numbers.

## Review Focus

1. **A claim whose lease ends while its Break sheet is open.** The sheet is open from before the lease end; the person presses Break
   after it. Expected: no door call, the lapsed sentence in the sheet, a re-read, and the row reads lapsed. Task 1 pins it.
2. **The browser clock behind the server's.** The console decides lapsed by its own clock; a browser clock behind the server's can
   still send a break the server records as broken, and one ahead says "lapsed" for a claim the server still holds. Only the door
   can close that window (out of scope; named in the task note as a follow-up for the coordinator). Task 1's comment says so.
3. **A run that stops pending.** When its dispatch lands or stalls the row leaves the 1 s clock for the 30 s clock, whose value can be
   up to 30 s older; a minute-ladder word on that row may step back once. Task 2 pins that the row still draws its new state at once
   (the run object changes), and the note records the step-back as accepted.
4. **StrictMode's mount, unmount, mount.** The app runs under `<StrictMode>` (`src/main.tsx`), so the first mount's reads are aborted
   at once. Expected: no suite shows "could not be read"; every run is read again and shows its suite. Task 3 pins it.
5. **A narrow width with a short path.** The wrap assertion must not demand two lines from a path that fits. Task 5 asserts it on the
   long fixture path only, at the widths where it is wider than its row (measured, recorded in the note).

---

### Task 1: A claim past its lease is never broken from the console, and turns lapsed when its lease ends (item 3, defect)

**Files:**
- Modify: `pwa/src/ledgers/claimsTable.ts` (one new decider)
- Modify: `pwa/src/ledgers/ClaimsPanel.tsx` (`submit`)
- Modify: `pwa/src/ledgers/RunsClaimsTab.tsx` (the lease-end redraw)
- Test: `pwa/test/runs-claims-tab.test.tsx` (the `the tab` describe), `pwa/test/claims-table.test.ts`

**Interfaces:**
- Produces: `nextLeaseEnd(rows: readonly ProgrammeClaim[]): number | null` in `claimsTable.ts`: the smallest `claim.expiresAt` of the
  rows whose `word` is `'active'`, or `null` when none is.
- Consumes: `breakable(c: ClaimSummary, now: number): boolean` (`claimsTable.ts`, unchanged), `BREAK_REFUSAL_TEXT.lapsed`.

- [ ] **Step 1: Write the failing tests**

In `runs-claims-tab.test.tsx`, `describe('the tab')`, with fake timers for `setTimeout`, `clearTimeout`, `setInterval`,
`clearInterval` and `Date` installed before render (`vi.setSystemTime(NOW)`), and promises flushed with
`await vi.advanceTimersByTimeAsync(n)`:

- `'a Break pressed after the claim\'s lease has passed calls no door, says it had lapsed and reads the list again'`: claim 87,
  `expiresAt: NOW + 5_000`; open its sheet at t = 0; advance 40 s; press the sheet's Break. Assert `breakClaim` was called 0 times,
  the sheet's `role="alert"` text is `BREAK_REFUSAL_TEXT.lapsed`, and the claims reader was called 2 times. (Main: called once and
  the status says "Claim #87 broken".)
- `'a claim turns lapsed when its lease ends, not at the next clock tick'`: claim 87, `expiresAt: NOW + 5_000`; advance 6 s. Assert
  `li[data-claim="87"]` has `data-word="lapsed"`, its `.prc-expiry` reads `Lease: lapsed`, and there is no `Break claim 87` button.
  (Main: still `active` with Break until the 30 s tick.)

In `claims-table.test.ts`: `nextLeaseEnd` answers the earliest active row's `expiresAt` from three rows (active at +5 s, active at
+2 s, lapsed at -1 s) and `null` for no active row.

- [ ] **Step 2: Run them and see them fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-tab.test.tsx test/claims-table.test.ts`
Expected: the two tab cases FAIL as described above; the `nextLeaseEnd` case FAILS on a missing export.

- [ ] **Step 3: Implement**

- `claimsTable.ts`: add `nextLeaseEnd` (signature above).
- `ClaimsPanel.tsx`, `submit`: before taking the in-flight slot, if `!breakable(c, Date.now())`, set the sheet's refusal to
  `BREAK_REFUSAL_TEXT.lapsed` when the sheet is open on `c` (else say `breakRefusedWords(c.id, BREAK_REFUSAL_TEXT.lapsed)` through
  `sayOrHold`), call `onReload()` and return without calling the door. A short comment says the console's clock decides, and that
  the window between the two clocks closes only at the door (a follow-up for the coordinator, not this wave).
- `RunsClaimsTab.tsx`: keep the 30 s `useNow`; add a lease-end clock: a state `leaseNow` and an effect keyed on
  `nextLeaseEnd(rows)` that sets a `setTimeout` for `end - Date.now() + 1` ms (clamped at 0) to `setLeaseNow(Date.now())`, cleared
  on change and unmount. The `now` handed to `programmeClaimsOf` is `Math.max(now, leaseNow)`. Compute the rows once with the 30 s
  clock to find the end, then with the combined one; never loop.

- [ ] **Step 4: Run the tests and see them pass**

Same command. Expected: PASS, and the whole of both files passes.

- [ ] **Step 5: Mutants (record each in the task note)**

M1a: remove the press-time `breakable` check, and the first tab case goes red. M1b: hand `now` alone to `programmeClaimsOf` (drop
`leaseNow`), and the second tab case goes red. Run each mutant with the worker skill's mutation runner (`mutation-run.py`
beside the coordinator skill's references, `--help`), which builds mutants in memory and removes its own temp tree.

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

- [ ] **Step 1: Write the failing test**

`'with a dispatch pending, a 1 s tick draws the pending row only, and the 30 s tick draws every live row'`: six live runs, run 6
`state: 'planned'` with `dispatchStartedAt: NOW - 10_000`; fake `setInterval`, `clearInterval` and `Date`. Clear the
`runRowFacts` mock, step 1 s at a time for 29 s: each step draws run 6 at least once and runs 1 to 5 zero times, and run 6's
`.prc-dispatch` text moves each step. Then one more step to 30 s: each of runs 1 to 5 is drawn at least once.
Measured on main: 6 row draws per 1 s tick (180 per 30 s); the expected figures at the tip are 1 per 1 s tick and 6 at the 30 s tick.

- [ ] **Step 2: Run it and see it fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-tab.test.tsx -t "a 1 s tick draws the pending row only"`
Expected: FAIL, run 1 drawn again by a 1 s tick.

- [ ] **Step 3: Implement**

In `RunsPanel`: `const slowNow = useNow(30_000); const fastNow = useNow(1_000, anyDispatchPending(open));` and the `row` factory
hands `nowMs={e.row.live && isDispatchPending(e.row.run) ? fastNow : slowNow}`. Nothing else reads the panel's clock (measured:
only `Row` and `Notes` read it). Update the `Row` memo's doc comment to name the two clocks.

- [ ] **Step 4: Run it and see it pass**

Same command, then the whole file. Expected: PASS.

- [ ] **Step 5: Mutant M2**

Hand `fastNow` to every row, and the case goes red (run 1 drawn by a 1 s tick). Record it in the note.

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

- `'leaving aborts every read still in flight and starts none'`: six wanted runs, a reader that records each signal and never
  settles; unmount. Assert 4 signals were handed out, all 4 are `aborted`, and no fifth read started. (Main: the reader gets no
  signal.)
- `'under StrictMode every run is read again after the first mount\'s reads are aborted, and none shows failed'`: render the hook's
  host inside `<StrictMode>` with a reader that rejects with an `AbortError` when its signal aborts and otherwise answers green.
  Assert every wanted run settles to the green suite read, never `failed`.

- [ ] **Step 2: Run them and see them fail**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/run-suites.test.tsx`
Expected: the first case FAILS (no signal). The second may pass on main, since main never aborts. It is the guard against
the abort's own regression, and its mutant is in Step 5.

- [ ] **Step 3: Implement**

One `AbortController` per mount: created in the mount effect (so StrictMode's second mount gets a fresh one), aborted in its
cleanup, and its signal handed to every read. A read whose signal was aborted is dropped: it leaves `flying`, nothing is held for
it, and if the hook is mounted the pump runs again, so the run is read anew. Update the file's head comment ("ONE READ PER DRAWN
WORK RUN…") with one sentence on the abort.

- [ ] **Step 4: Run them and see them pass**

Same command. Expected: PASS. Then `test/runs-claims-tab.test.tsx` whole (its readers take one argument).

- [ ] **Step 5: Mutants**

M3a: drop the abort in the cleanup, and the first case goes red. M3b: hold an aborted read as `failed` instead of dropping it, and
the StrictMode case goes red. Record both.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/useRunSuites.ts pwa/test/run-suites.test.tsx
git commit -m "fix(programme): leaving the Runs & claims tab aborts its suite reads"
```

### Task 4: The refusal table's terminal arm is drawn from the shared claim states (item 4, proof gap)

**Files:**
- Modify: `pwa/src/ledgers/runsClaimsWords.ts` (`TERMINAL_STATES`, `BREAK_REFUSAL_TEXT`'s type)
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

`TERMINAL_STATES` is derived: `CLAIM_STATES.filter((s): s is Exclude<ClaimState, 'live'> => s !== 'live')`.
`BREAK_REFUSAL_TEXT` keeps its ten rows and its order, and is checked with `satisfies Record<Exclude<ClaimState, 'live'> | 'ended'
| DoorWord | 'unsent', string>`, where `DoorWord` is the union of the five door words, so a state added to the shared list is
a compile error until it has a sentence. The door words stay a hand-kept list, with one comment line saying why: no shared list of
the break door's words exists, and making one is a server change outside this wave.

- [ ] **Step 4: Run the file and the typecheck**

`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/runs-claims-words.test.ts` and
`ccrc test -- ./node_modules/.bin/tsc --noEmit -p .`. Expected: PASS, no type errors.

- [ ] **Step 5: Mutant M4**

In memory, add `'expired'` to `CLAIM_STATES` in `shared/api.ts`: the new case goes red, and the old hand-kept key list case stays
green (record both outcomes). Restore at once.

- [ ] **Step 6: Commit**

```bash
git add pwa/src/ledgers/runsClaimsWords.ts pwa/test/runs-claims-words.test.ts
git commit -m "test(programme): the Break refusal table's terminal arm follows the shared claim states"
```

### Task 5: The long-path case asserts the path wraps (item 5, proof gap)

**Files:**
- Modify: `pwa/browser/programme-runs-tab.browser.test.ts` (the fit case, `'fits every row and panel, wraps a long path, …'`)

- [ ] **Step 1: Change the measurement and add the assertion**

Measure lines as `path.getClientRects().length` (one rect per line box of the inline path; no line-height parsing, whose
`'normal'` would be `NaN`), and the path's one-line width, from an off-screen clone with `white-space: nowrap`, against the claim
row's content width. Assert `expect(m.path.lines, 'the long path wraps onto more than one line').toBeGreaterThanOrEqual(2)`
wherever the one-line width exceeds the row, and assert that the fixture is that wide at 390 and 768 px (so the check cannot go
quiet). Keep the `inside` assertion.

- [ ] **Step 2: Run the case**

Run (short `TMPDIR`, see Global Constraints):
`TMPDIR=~/.cc-tmp/r259 ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 programme-runs-tab -t "fits every row"`
Expected: PASS at all 12 width, skin and theme combinations. Record lines per width in the note.

- [ ] **Step 3: Mutant M5**

In a scratch copy of the case, inject `.prc-claims .prc-path { display: inline-block; max-width: 100%; white-space: nowrap;
overflow: hidden; text-overflow: ellipsis }` with `page.addStyleTag` before measuring: the new assertion goes red and `inside` stays
green. Record it. The scratch copy is deleted by its literal path.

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
unmount before and after; lines per width). Name the follow-up for the coordinator: the break door could sweep, or refuse
`claim-terminal` with `lapsed`, for a claim past its lease, the only way to close the two-clock window. List any departure as
`D-TBD-<short-slug>`. No absolute paths, hosts or private names.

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
