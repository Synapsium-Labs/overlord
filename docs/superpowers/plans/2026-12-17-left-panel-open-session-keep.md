# The Open-Session Keep of the Programmes Fold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A closed Programmes group of Instrument's Status view never hides the box that draws the open session, whatever the box's state (K1, review 6283 F1), and the fold store's storage key has one definition, which the browser helper imports (K2, review 6306 F1). Desktop polish wave 270, ticket `left-panel-review-6283-6306-carries`.

**Architecture:** `statusKept` (`pwa/src/fleet/statusGroups.ts`, L1) gains the session the operator has open and keeps a box entry when that box draws it, read from what the box draws (its coordinator, then its tray), the same list the group's `seen` set is built from. One small pure helper, `boxDraws`, becomes that list's one derivation, and `statusView`'s `seen` reads it too. The panel model (`programmePanel`) and its ranking do not change. `foldState.ts` exports its storage key, and the browser helper imports it in place of its literal.

**Tech Stack:** TypeScript, React, the PWA's vitest (jsdom) cases.

**Spec:** `docs/superpowers/specs/2026-11-29-session-overview-card-design.md` §2.6 "The left panel, next"; wave 250's plan `docs/superpowers/plans/2026-12-15-left-panel-programme-first.md` (its Global Constraints, "a fold never hides … the session the operator has open, in either skin") and task note `docs/superpowers/programs/desktop-polish/left-panel-programme-first.md`; the operator's ruling on item 1309 (build the open-session keep first in the closeout waves, with its own review); coordinator call 6314 (K2 joins this wave).

## Measured on main (2c97a461c1, the base)

Measured with two throwaway probe case files over the panel model's and the rendered list's fixture shapes (mail 66597, `measured`).

- **K1, defect, Instrument only.** `billing`, `coord-a` measured dead, `k1` asking on `coord-a`'s own card, runs moved a minute ago, `coord-a` open: the Status box reads `moving`, gone, in Programmes, the group's `seen` is `[coord-a]`; the panel ranks `billing` `needs` (rows `coord-a`, `k1`), so `programmesKept` is empty and `statusKept` answers `[]`. Under the paused clock the box reads `paused`: `[]` again. Five hours quiet the box is `stalled` and kept by the stalled rule (F3). Rendered: Instrument, `status::programmes` stored closed, `/s/coord-a`: the group says `· 2`, draws no programme, and `coord-a` is drawn nowhere. Refined with `::programmes` closed draws `billing` in Needs you (held open) with `coord-a` in it: no hole there.
- Every other box that draws the open session is kept on main: a live box (moving, paused, its coordinator idle or done; the open session its coordinator, an own-card child or a far member) through the panel's set; a hibernated coordinator's box with an asking child is `needs`, held open; a gone box whose own-card workers do not ask ranks alike in both models and is kept. A gone box heads none of its workers, so it draws only its coordinator.
- **K2, proof gap.** `ccrc.fleet-folded.v1` is defined once in shipped code (`foldState.ts`, module-private `KEY`, read and written only by `loadFolded` and `saveFolded`). `pwa/browser/quietGroupOpen.ts` holds a second literal (`FOLDED_STORE_KEY`) and writes it; four browser suites import the helper (`delegation-rows`, `refined-phone`, `row-fit`, `sidebar-polish`). Hermetic cases open the quiet group by its head and use no key. The literal in unit cases is a deliberate pin of the stored format (the storage-key census and a few stored-contents asserts) and stays.

## Global Constraints

- Wave 250's rule holds: a fold never hides the session the operator has open, in either skin. Nothing else about a fold changes: no new fold rule, no new row, no new words at rest and no new spoken words.
- One placement model (`fleetTree`) and one derivation of a coordinator's members (`fleetBoxes`); the stalled keep (F3) stays; the quiet group stays closed by default; every row is drawn once; the panel's ranking (`programmePanel`, `programmesKept`) is unchanged; no new server field.
- The group's count stays the whole group's when closed (unchanged).
- One definition of the fold store's key: `foldState.ts`. The key's bytes do not change (`ccrc.fleet-folded.v1`), since a renamed key loses every device's stored folds.
- Fixtures use made-up values only: projects `project-a`, `project-b`, `project-c`, programmes `billing`, `port-api`, sessions named for their part.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, with the package's own binary (`./node_modules/.bin/vitest run --maxWorkers=2 …`, `./node_modules/.bin/tsc --noEmit`), in the foreground.
- Each cure has a case red on main and green at the tip, and a named mutant (`mutation-run.py`, the coordinator references' tool) it kills. Before and after figures go in the task note.
- Before the first source edit, read the claims again (`ccrc-api claims list --project ccrc-pwa`) and claim only the files this plan changes (the list under each task).

## Review Focus

1. A gone box whose own-card worker asks, its coordinator open, under the paused clock: kept (paused, not stalled). Task 1 Step 1 asserts it.
2. A live box whose open member sits in its tray only because it is open, with the panel's kept list empty: kept by the new arm alone, so an arm that compared the coordinator only would be caught. Task 1 Step 1 asserts it.
3. No open session (`selectedId` null) and an open session drawn by no box in the group: the closed group keeps exactly what it kept on main. Task 1 Step 1 asserts both.
4. The group's Mark all seen still acks exactly what the group draws after `seen` reads `boxDraws` (an unchanged list, coordinators first). The existing `status-programmes` door cases cover it; Task 1 Step 4 runs them.
5. The helper's stored set is the shape the store reads (a JSON array of strings), not only the same key. Task 2 Step 1 asserts it through `loadFolded`.

---

### Task 1: K1, a closed Programmes group keeps the box that draws the open session

**Files:**
- Modify: `pwa/src/fleet/statusGroups.ts` (`statusKept` and its docstring, `statusView`'s `seen`, new `boxDraws`)
- Modify: `pwa/src/skins/instrument/FleetTable.tsx` (the one `statusKept` call passes `selectedId`)
- Modify: `pwa/src/fleet/foldState.ts` (the `PROGRAMMES_FOLD_KEY` docstring names the Status view's keep beside the panel's; words only)
- Test: `pwa/test/programme-panel.test.ts`, `pwa/test/fleet-programme-lead.test.tsx`

**Interfaces:**
- Produces: `export function boxDraws(box: StatusBox): FleetSession[]`: the box's coordinator, then each tray row's session, in tray order.
- Produces: `export function statusKept(entries: readonly StatusProgramme[], kept: readonly PanelProgramme[], selectedId: string | null): StatusProgramme[]`. A box entry is kept when its state is `stalled`, or `kept` holds a led programme of the same coordinator (both unchanged), or `selectedId !== null` and `boxDraws(e.box)` holds a session with that id. A second or orphan entry is matched as today (it draws no session).

- [ ] **Step 1: Write the failing model case** in `programme-panel.test.ts`, in the Task 4b describe after the F3 case, named `statusKept: a closed Programmes group keeps a gone box that draws the open session, moving or paused (wave 270, K1)`. Over `billing()` with `coord-a` swapped `DEAD` and `k1` swapped `askOf('coord-a')`, runs as built (moved a minute ago), `selectedId: 'coord-a'`:

```ts
const { group, panel } = statusOf(dead, f.runs, { selectedId: 'coord-a' });
expect(group('programmes').boxes.find((b) => b.view.coordinatorId === 'coord-a')).toMatchObject({ gone: true, state: 'moving' });
expect(slugsOf(panel.needs)).toEqual(['billing']);
expect(panel.programmesKept).toEqual([]);
expect(statusKept(group('programmes').programmes, panel.programmesKept, 'coord-a').map(entryOf)).toEqual(['box:billing']);
// Paused: the same box, kept.
const p = statusOf(dead, f.runs, { selectedId: 'coord-a', clock: clock({ paused: true }) });
expect(statusKept(p.group('programmes').programmes, p.panel.programmesKept, 'coord-a').map(entryOf)).toEqual(['box:billing']);
// No open session, or one no box draws: what main keeps (nothing here).
expect(statusKept(group('programmes').programmes, panel.programmesKept, null)).toEqual([]);
expect(statusKept(group('programmes').programmes, panel.programmesKept, 'k1')).toEqual([]);
// A live box whose open child is in its tray only because it is open: kept by the open-session arm alone.
const live = statusOf(f.sessions, f.runs, { selectedId: 'k2' });
expect(statusKept(live.group('programmes').programmes, [], 'k2').map(entryOf)).toEqual(['box:billing']);
```

`dead` is `swap(swap(f.sessions, 'coord-a', DEAD), 'k1', askOf('coord-a'))` with `f = billing()`. The existing `statusKept` calls in this file (the F2 and F3 cases) pass the `selectedId` their `statusOf` call used (`o.selectedId ?? null`, `null` in F3).

Add a `boxDraws` case beside it: for the live `billing` box with `selectedId: 'k2'`, `boxDraws(box).map((s) => s.id)` is `['coord-a', 'k2']`, and the group's `seen` ids equal the concatenation of `boxDraws` over its boxes. The second line is a pin only: once `seen` reads `boxDraws` it holds by construction, so it is not counted as proof of the shared derivation; the existing `status-programmes` door cases carry that proof (go 66607, item 4).

- [ ] **Step 2: Write the failing rendered case** in `fleet-programme-lead.test.tsx`, inside `describe('a closed Programmes group (fix round 1, F2)')`, named `draws the gone box of the open dead coordinator, though its worker asks and it moves (wave 270, K1)`: a world `join({ sessions: billing(true).sessions with coord-a merged { status: 'dead', presence: 'dead', bucket: 'dead', lifecycle: 'orphan' }, runs: billing(true).runs }, portApi(), plainC())`; `closeIt()`; `navigate('/s/coord-a')`; `mountInstrument(…, 'status')`. Expect `group().querySelector('.ins-group-head')` `aria-expanded` `false`, `titles(group())` `['billing']`, `labels(group())` to contain `'coord-a'`, and the count `' · 2'`.

- [ ] **Step 3: Run both cases and see them fail on main.** From `pwa/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/programme-panel.test.ts test/fleet-programme-lead.test.tsx`. Expected: three new cases fail, the existing cases pass: the model case (the kept list `[]` where `['box:billing']` is expected), the `boxDraws` case (it throws, the import resolving `undefined` on main) and the rendered case (titles `[]`). Vitest runs no type check, so the third argument's type red does not show there; record it with `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json` in this step (go 66607, item 2). Record what actually happens, the red output's lines, in the task note.

- [ ] **Step 4: Implement** `boxDraws` and the new `statusKept` in `statusGroups.ts` per the Interfaces block; `statusView`'s `seen` reads `inBoxes.flatMap(boxDraws)` then the rows. Pass `selectedId` at the one call in `FleetTable.tsx` (the `statusKept(g.programmes, kept)` in the group body). Rewrite `statusKept`'s docstring to say what it does: a stalled box, any entry the panel's kept list holds, and any box that draws the open session, the last read from the box itself because a gone box's panel programme can rank Needs you for a worker's ask while the box sits in Programmes (K1, review 6283 F1). Fix both stale comments in `FleetTable.tsx`, the one above the call and the one above the panel memo near the top of the status table (it says the panel's `programmesKept` is what a closed Programmes group draws; go 66607, item 3), and the `PROGRAMMES_FOLD_KEY` docstring in `foldState.ts`, to name both keeps.

- [ ] **Step 5: Run the cases green**, then the neighbours: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/programme-panel.test.ts test/fleet-programme-lead.test.tsx test/status-programmes.test.tsx test/status-groups.test.ts test/instrument-list.test.tsx`, and `ccrc test -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json`. Expected: all pass, no type error.

- [ ] **Step 6: Mutation proof.** With `mutation-run.py`, mutants of `statusGroups.ts`: **K1-M1** the open-session arm removed (`statusKept` back to the two arms); **K1-M2** the arm compares `selectedId` to `e.box.view.coordinatorId` only. Each must turn a named case red (M1: both new cases; M2: the live-box line of the model case). Record the counts and the killing case per mutant in the task note. The optional rendered case for M2 (go 66607, item 5) is not taken: a live box's members are its programme's rows in the panel, so in any real world a live box that draws a non-coordinator open session is in the panel's kept list too, and no rendered world keeps it by the new arm alone; M2 dies in the model case, where the kept list is passed empty.

- [ ] **Step 7: Commit** `fix(fleet): a closed Programmes group keeps the box that draws the open session (desktop polish wave 270, K1)`.

### Task 2: K2, one definition of the fold store's key

**Files:**
- Modify: `pwa/src/fleet/foldState.ts` (`KEY` becomes the exported `FOLDED_STORE_KEY`, same bytes)
- Modify: `pwa/browser/quietGroupOpen.ts` (imports it; its literal and the comment calling the key unexported go)
- Create: `pwa/test/quiet-group-open-key.test.ts`

**Interfaces:**
- Produces: `export const FOLDED_STORE_KEY = 'ccrc.fleet-folded.v1';` in `foldState.ts`, the one definition, read by `loadFolded` and `saveFolded`.
- Consumes: `openQuietGroup(ctx: BrowserContext)` from `pwa/browser/quietGroupOpen.ts`, unchanged in signature.

- [ ] **Step 1: Write the failing case** `pwa/test/quiet-group-open-key.test.ts`, named `the browser helper stores the quiet group open under the key the fold store reads (wave 270, K2)`: a fake context whose `addInitScript(fn, arg)` records both; call `openQuietGroup(fake as unknown as BrowserContext)`; clear `localStorage`, run the recorded `fn(arg)` in jsdom; expect `loadFolded()` to equal `new Set([NO_PROGRAMME_FOLD_KEY])`. A second assertion imports `FOLDED_STORE_KEY` and expects `localStorage.getItem(FOLDED_STORE_KEY)` to be non-null after the script ran.

In the same file, a second case named `the fold store's key is spelled only in the fold store module (wave 270, K2)` (go 66607, item 1): read every `.ts`/`.tsx` file under `pwa/src` and `pwa/browser` (the storage-key census's "spelled by no source file" scan is the precedent: the key between quotes, backticks or apostrophes, as the census's regex builds it), and expect the files that spell it, as paths relative to `pwa/`, to equal `['src/fleet/foldState.ts']`. Unit cases under `pwa/test` stay outside the scanned roots, so their deliberate stored-format pins are untouched.

- [ ] **Step 2: Run it.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/quiet-group-open-key.test.ts`. Expected on main: the spelling scan is red for the real reason (it finds `browser/quietGroupOpen.ts` beside `src/fleet/foldState.ts`); the import of `FOLDED_STORE_KEY` resolves `undefined`, so the second assertion is red too. The `loadFolded` assertion is green on main because the literals agree today. Record the red.

- [ ] **Step 3: Implement**: export `FOLDED_STORE_KEY` from `foldState.ts` in place of `KEY` (its comment keeps "read and written through the one storage port"), and import it in `quietGroupOpen.ts` beside `NO_PROGRAMME_FOLD_KEY`; the helper's header says the key is imported from there.

- [ ] **Step 4: Run green**: the new case, `test/foldState.test.ts`, `test/w7-storage-keys.test.ts`, and the type check over `tsconfig.json` (which includes `browser/`). Expected: all pass; the census's key list is unchanged.

- [ ] **Step 5: Mutation proof.** Mutants: **K2-M1** the helper writes a literal of a new version (`'ccrc.fleet-folded.v2'`) in place of the import; **K2-M2** `FOLDED_STORE_KEY` moves to `v2` in `foldState.ts` while the helper keeps a literal `v1`. **K2-M3** the plain single-site revert of the cure: the helper goes back to its own literal `'ccrc.fleet-folded.v1'` in place of the import, the store unchanged. M1 and M2 must turn the helper case red; M3 must turn the spelling scan red (the helper case stays green under M3, since both copies spell v1, which is why the scan exists). Record all three in the task note.

- [ ] **Step 6: Commit** `refactor(fleet): the fold store's key has one definition, the browser helper imports it (desktop polish wave 270, K2)`.

### Task 3: The task note, the push and the draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/left-panel-open-session-keep.md`

- [ ] **Step 1:** Write the task note: what was measured (this plan's "Measured on main"), the red and green figures of each case, the mutants and their killers, the observation below under "Deviations found", and any `D-TBD-<slug>` departure.
- [ ] **Step 2:** From `pwa/`, run its full suite once: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`. Record that first full run's verdict for the wave-done `suite:` line; re-run a known load flake alone before calling it a break.
- [ ] **Step 3:** Commit the note; push once; open one draft PR from `ws/polish-open-session-keep-270` naming the ticket in words, with the measured hole, the cures and the mutants. Leave it a draft.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Keep by what the box draws (`boxDraws`), not by the panel's kept list alone | The two models rank a gone box apart by design (F3); the box is what the Status view draws, so the box answers whether it draws the open session. |
| 2 | `statusKept` takes `selectedId` as a parameter | It is the one input the keep lacks; the panel's set stays the panel's, and `StatusBox` grows no field. |
| 3 | `seen` reads `boxDraws` | One derivation of "what a box draws", so the keep and Mark all seen cannot drift apart. |
| 4 | The fold store's key is exported, not a writer function | The helper runs inside the page through `addInitScript`, where only data crosses; a writer function would be a second store path. |
| 5 | K2 is proven by a spelling scan over `pwa/src` and `pwa/browser` beside the helper case | While both copies spell the same key, a helper that returns to its own literal still writes what the store reads; only a scan sees the second definition, so it is red on main for the real reason and kills the plain revert (go 66607, item 1). |

## Deviations found

- **D-9929** (issued to this wave by the coordinator, mail 66646): the mutants of Task 1 Step 6 and Task 2 Step 5 are made by hand, not with `mutation-run.py`, which builds and runs Python modules only. Each mutant is one edit applied in a scratch clone of the branch under the session temp root (never in the worktree), its named cases run, and the clone restored before the next, as earlier waves did. The killing case and counts per mutant are in the task note.

- Observation, not in scope (for the coordinator to rule): in the Status view a stored-closed bucket group (for example Working) hides a lone open row (measured: `bill-far`, a lone row of a dead coordinator, open, not drawn). The line (`open && g.sessions.length > 0`) predates wave 250 (Task G3, 2026-10-30) and is a bucket fold, not the Programmes fold. This plan does not change it.
