# The open-session keep of the Programmes fold

**Task note** · 2026-12-17 · Programme desktop-polish · wave 270 · ticket `left-panel-review-6283-6306-carries` ·
[Plan](../../plans/2026-12-17-left-panel-open-session-keep.md)

Two carries from the reviews of wave 250 (the fleet list leads with programmes): review 6283 F1 (K1) and review 6306 F1
(K2). This wave measured each on main, then cured both. This note keeps the evidence: what was measured, what each cure's
cases read before and after, and the mutants that prove the cases pin the cures.

## Measured on main

Base: main `2c97a461c1`. Measured with two throwaway probe case files, removed before the plan was written.

| Carry | On main |
|---|---|
| K1 | A defect, in Instrument's Status view only. Programme `billing`, `coord-a` dead, its worker `k1` asking on `coord-a`'s own card, runs moved a minute ago, `coord-a` open. The Status box reads `moving` and gone, in Programmes. The panel ranks `billing` Needs you, so its kept list is empty and `statusKept` answers `[]`. Under the paused clock the box reads `paused`: `[]` again. Five hours quiet it is `stalled` and kept by the stalled rule (F3). Rendered with `status::programmes` stored closed and `/s/coord-a`: the group says `· 2`, draws no programme, and `coord-a` is drawn nowhere. Refined with `::programmes` closed draws `billing` in Needs you, held open, with `coord-a` in it: no hole there. |
| K2 | A proof gap. `ccrc.fleet-folded.v1` was defined once in shipped code (`foldState.ts`, a module-private `KEY`). The browser suites' helper `quietGroupOpen.ts` held a second literal and wrote it. The two agreed, so nothing failed; a new key version would have left four browser suites waiting on rows behind a closed group. |

Every other box that draws the open session was kept on main: a live box (through the panel's kept list), a hibernated
coordinator's box with an asking child (Needs you, held open), and a gone box whose own-card workers do not ask.

## The cures

- **K1.** `statusKept` takes the open session's id and also keeps a box entry that draws it, read from the box itself
  through `boxDraws` (the coordinator, then the tray). `boxDraws` is the one derivation of what a box draws: the group's
  `seen` list (what Mark all seen acks) reads it too. The panel model and its ranking are unchanged. The Instrument table
  passes the open session at its one call; its two comments and the Programmes fold key's docstring name both keeps.
- **K2.** `foldState.ts` exports `FOLDED_STORE_KEY`, same bytes, the key's one definition; the helper imports it.

## Evidence

### Red on main, green at the tip

| Case | On main | At the tip |
|---|---|---|
| `statusKept: a closed Programmes group keeps a gone box that draws the open session, moving or paused (wave 270, K1)` | red: `expected [] to deeply equal [ 'box:billing' ]` | green |
| `boxDraws: a box draws its coordinator, then its tray; the group acks what its boxes draw (wave 270, K1)` | red: `TypeError: boxDraws is not a function` | green |
| `draws the gone box of the open dead coordinator, though its worker asks and it moves (wave 270, K1)` (rendered, Instrument) | red: `expected [] to deeply equal [ 'billing' ]` | green |
| `the browser helper stores the quiet group open under the key the fold store reads (wave 270, K2)` | red: `the fold store exports its key: expected undefined to be 'ccrc.fleet-folded.v1'` | green |
| `the fold store's key is spelled only in the fold store module (wave 270, K2)` | red: the scan finds `browser/quietGroupOpen.ts` beside `src/fleet/foldState.ts` | green |

- K1 on main: `programme-panel` and `fleet-programme-lead`, 3 failed and 78 passed. The PWA type check over the red cases
  reported 13 errors: `boxDraws` not exported, the third argument of `statusKept` (`Expected 2 arguments, but got 3`) at
  each call, and the implicit `any` that followed from the missing export. Vitest runs no type check, so that red shows only
  in the type check.
- K2 on main: 2 failed of 2.
- The `boxDraws` case's second line, that the group's `seen` equals what its boxes draw then its rows, is a pin and not
  proof: it holds by construction once `seen` reads `boxDraws`. The existing `status-programmes` door cases carry the proof.
- At the tip: `programme-panel`, `fleet-programme-lead`, `status-programmes`, `status-groups` and `instrument-list`, 169
  passed of 169; `quiet-group-open-key`, `foldState` and the storage-key census, 47 passed of 47; the PWA type check clean.

### Mutants

Made by hand (D-9929), one at a time in a scratch clone at `d847c21d3f`, whose unmutated baseline passed 83 of 83 over
the three case files. The K1 mutants ran `programme-panel` and `fleet-programme-lead` (81 cases); the K2 mutants ran
`quiet-group-open-key` (2 cases). Each was restored and the clone checked clean before the next.

| Mutant | Edit | Result | Red |
|---|---|---|---|
| K1-M1 | `statusKept`'s open-session arm removed (back to the two arms of main) | killed, 2 failed, 79 passed | the model K1 case; the rendered K1 case |
| K1-M2 | the arm compares the open session to the box's coordinator only, not to what the box draws | killed, 1 failed, 80 passed | the model K1 case, at its live-box line (the only line whose open session is not the coordinator) |
| K2-M1 | the helper writes its own literal of a new version (`v2`) in place of the import | killed, 1 failed, 1 passed | the helper case |
| K2-M2 | the store's key moves to `v2` while the helper keeps a literal `v1` | killed, 2 failed | the helper case; the spelling scan |
| K2-M3 | the plain revert: the helper goes back to its own literal `v1`, the store unchanged | killed, 1 failed, 1 passed | the spelling scan (the helper case stays green, as both copies spell `v1`: why the scan exists) |

### The full run

One full PWA run after the build was complete, at `d847c21d3f` with this note in the tree: green, 862 files, 28628
cases passed, 1 expected failure, 2 skipped, no type errors (1895 s). The server's whole-tree guards (deviation
references against `origin/main`, the `D-TBD` scan, anchors, the delegation word census and the hibernation census)
passed, 94 of 94.

## Deviations found

- **D-9929** (defined in the plan): the mutants are made by hand, in a scratch clone of the branch under the session temp
  root, one at a time, the clone restored and checked clean after each, because the coordinator's mutation tool builds and
  runs Python modules only.
- Not taken: the optional rendered case for K1-M2 (go 66607, item 5). A live box's members are its programme's rows in
  the panel, so in any real world a live box that draws a non-coordinator open session is in the panel's kept list too,
  and no rendered world keeps it by the new arm alone. K1-M2 dies in the model case, where the kept list is passed empty.
  The rendered K1 case above is the plan's required one.
- Out of scope, recorded by the coordinator as a closeout row (call 6315): in the Status view a stored-closed bucket group
  (Working, for example) hides a lone open row. That line predates wave 250 and is a bucket fold, not the Programmes fold.
  This wave does not change it.
