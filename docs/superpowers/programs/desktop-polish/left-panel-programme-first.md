# Wave 250: the fleet list leads with programmes

Task note for desktop-polish wave 250, the completion plan's Task 6q (ticket `left-panel-programme-first`). The plan is
`docs/superpowers/plans/2026-12-15-left-panel-programme-first.md`, revision 4 (`38708136d8`), written before any source edit
and revised after the coordinator's calls 5802, 5803, 5809, 5810 and 5812.

Until this wave the fleet list was a list of project cards, and a programme was a box inside the card of its coordinator's
project. Now, when any programme has an open run, Refined's list draws three groups: **Needs you**, **Programmes**, and
**Not in a programme**, which holds today's project cards and starts closed. A fleet with no open programme draws exactly
today's list. Instrument keeps its two modes: its Status view now also draws a programme that has no box (orphaned, or a
coordinator's second one), and its Project mode stays by repository.

## 1. In short

- **One model decides each row's card and parent, for both skins.** `programmePanel` (`pwa/src/fleet/programmePanel.ts`)
  reads the one fleet tree (`fleetTree`, D-5527) and the boxes built from it (`fleetBoxes`, the box-and-members step lifted
  out of the Status view in Task 1), and answers which programmes are drawn, in what order, with which rows, and what is
  left for the quiet group. It places no row by a rule of its own: a programme draws the rows its box already holds.
  Instrument's Status view (`statusView`) reads the same boxes and takes the panel's orphaned and second programmes as its
  `others`.
- **A row per programme**, from the board's open programmes (`openCards`): led by a live or dead coordinator's box, a
  coordinator's second programme (its kicker only), or an orphan with no box at all (its kicker only).
- **The bar and the count read the programmes read the console already makes** (`GET /api/programmes`, through
  `usePrograms`): "3 of 8 waves done", the bar at that share. Before the read lands, the frame's waves, as today. No server
  field was added. The read is made once per fleet screen, by `FleetProgrammesRead` (`pwa/src/screens/`), which hands it down
  through `FleetProgrammesProvider`'s own contexts (`pwa/src/fleet/FleetProgrammes.tsx`), so a new answer redraws only the
  progress readouts, never the list. No `fleet/` file imports from `screens/` (ARCH-05).
- **One definition each, extended, not copied:** the programme hue (`fleetHues`), the stall words (`movementWords`,
  `motionState`), the box order (`boxOrder`, now calling `programmeOrder`), the Needs-you meaning (a row that asks), the
  footer fold (`foldRows`), the no-sessions split (`splitNoSessions`).
- **The box kicker** (`BoxKicker`, `pwa/src/fleet/ProgrammeBox.tsx`) is shared by a box and a no-box row
  (`ProgrammeRowKicker`): title, the waiting chip, progress, the repositories the programme works in (`reposOf`, the box's
  own project first), and, for a no-box row, its coordinator words and last move.
- **Folds are kept in the fleet's fold set** (`foldState.ts`): `::programmes` (presence = closed) and `::no-programme`
  (presence = open). No new storage key. The view hold's key gains one `|#lead:` segment; with the projects lead it is
  today's byte for byte.

## 2. The rulings

- **Calls 5802 and 5803:** one row per programme from the board's open programmes, not a partial tree; no per-programme
  plan read; a row in no programme that asks the operator is drawn in Needs you, as the Status view does.
- **Calls 5809 and 5810:** the quiet group's facts are rebuilt from what is left; a dead coordinator's asking worker makes
  its programme need you; an orphan's wording; abroad lines a drawn programme already lists are dropped; the read is mounted
  once by the screen; Instrument's Status view also draws orphaned and second programmes.
- **Call 5812:** decision 9 not taken: a programme needs you when a row it draws asks; there is no "bound session" arm.

## 3. Departures

- **D-9831** (call 5802; defined in the plan's Deviations found). The spec's sketch put a stalled programme in Needs you.
  A stall is not a question to the operator, so a stalled programme ranks first in Programmes instead, and a stored
  Programmes fold never hides one (`programmesKept`), in either skin (fix round 1, call 5885). A paused fleet hiding a
  programme behind a closed fold is intended: a pause is the operator's own act, and the programme reads paused.
- **D-9833** (call 5886; defined in the plan's Deviations found). The waves readout reads waves done of declared waves from
  the programmes read, not the programme's plan, so there is no count of what has landed, and a programme with no declared
  total gets a count and no bar. It narrows completion plan Task 6q, for the reason call 5803 gives.
- **Task 5's interface as built** (review A2). The read lives in `pwa/src/screens/FleetProgrammesRead.tsx`, and
  `pwa/src/fleet/FleetProgrammes.tsx` holds only the provider (`{ answer, cards }`, pure) and its readers
  (`useFleetProgramme`, `useFleetProgrammeCards`), so that no `fleet/` file imports from `screens/` (ARCH-05). `CardProgramme`
  moved into `pwa/src/fleet/programmePanel.ts`, and `pwa/src/screens/usePrograms.ts`, which no task listed, re-exports it.
- **`footerWords(tray)` and the view hold as built** (review A6). Task 4 named `footerWords(b, tray)`; once it counted what
  the tray draws, the view went unused and was dropped (`788bbdfea1`). Task 6's view hold is scroll anchoring
  (`useHoldView`) and never freezes order, so its case pins the key, not an order held until release; the plan now says so.
- **The lead styles' place** (review A5). The `.fleet-lead*` and `.fleet-lone*` rules live in
  `pwa/src/fleet/programmeBox.css`, which `FleetCards` imports, not in `fleet.css` as Task 6 named: `fleet.css` was at its
  growth cap, and a stylesheet of their own would have joined the contrast audit's closed list of app sheets. `fleet.css`
  is main's.
- **How Refined draws a dead coordinator's workers changed.** Before, a gone coordinator's workers sat in its project
  card. Now the programme row draws its gone head and the head's own-card subtree; far members are drawn only for a live
  box, so a far worker of a dead head stays in the quiet group, drawn once.
- **"no coordinator"**: an orphan whose newest open run names no claimant reads "no coordinator" (a missing coordinator is
  not "coordinator gone", which needs the server's verdict or a measured absence).
- **The coordinator words wrap** instead of clipping, found in the browser pictures: at 1280 the 320 px column cut
  "coordinated by coord-p, under port-api" before the programme's name.
- **The read's other holders**: the Runs board and the Programme screen call `usePrograms` themselves, as before. The fleet
  list's read is a third call site of the same hook, not a second mechanism. Main's projects index store
  (`stores/projects.ts`, programme console C1, absorbed at the merge-queue ejection below) is a further holder: it reads
  `GET /api/programmes` through the api itself, beside its products and portfolio reads, so the fleet screen reads it twice
  per change whichever view the side panel draws: the fleet list's read wraps the panel, so it stays mounted while the panel
  draws the project tree, which reads nothing of it (last fix round, F2; call 6218 accepts that unused read, the price of
  one read that survives a switch between the tree and the repository cards). Sharing one holder is a follow-up.
- **The lead heads inherit the page ink**: a secondary ink for the count and the lone row's project label would need a row
  in the contrast audit; left for a later wave.
- **Nine existing card cases draw the projects lead.** Where a case is about a project card as such (a bracket never
  crosses cards, a folded card's key) and a programme box would lift its rows out of the card, its file stands in a
  pass-through for the screen's read, so the list is by project; its assertions are unchanged. The programme-led list has
  its own cases.

## 4. Evidence

Red first for every new rule; the red line of each task:

| Task | Commit | Red | Green |
|---|---|---|---|
| 1, `fleetBoxes` lifted | `50be0297e0` | (a move: the Status pin suites, 57 cases, unchanged before and after) | 6 new cases |
| 3, repositories | `82047f03d7` | 9 failed | green |
| 5, the read | `5ca769ff54` | the cases failed to import | 8/8 |
| 2, progress | `2068dc59f7` | 8 failed | green |
| 4, the panel model | `8cad4075f7`, `1da41b55f4` | 31 failed; review fixes each red first (5) | 37 + 5, a 400-seed property run |
| 4b, Status draws every programme | `7e2d879001` | 5 failed | 42 in the file; Status suites 23 + 34 unchanged |
| 6.2, the kicker | `653aa2cb0a` | 6 failed of 74 | 74 |
| 6.3, Refined's list | `12f340afe4` | 16 failed of 20 (the 4 that passed are the "today's list" pins) | 20 |
| 6.3 fixes | `ea102ab3aa`, `3d6c044b1c`, `281950ca63` | the fleet-to-screens guard and the Archived-reader guard red | both green |
| 6.3, a led programme's tray survives a frame | `a53582bc52` (a case only) | none: the case passed on first run, so no code changed | green |
| 7, browser | `4ce6135d63`, `eb1d922134` | the wrap case red at 1280 in both skins on the old style | 71/71 |
| fix 1, the boxes' wakes pinned first | `634d59c55d` | (characterization: 5 cases, green on the old code) | 65 in the box file |
| fix 1, F1, a stall wake per programme | `ee31ba4327` | 5 boundary cases (`not a function`) and 2 list wake cases (`expected [] to deeply equal [ 'docs-sweep' ]`) | 103 |
| fix 1, F2, Instrument's closed group keeps | `ff796bf516` | the `statusKept` case (`not a function`) and 2 Instrument cases (`expected [] …`) | 215 in 6 files |
| fix 1, A1, an older server's open runs | `c5b01f3e47` | (a pin: green on the current code, the read answering 404 and runs without the newer fields) | 26 |
| fix 1, A3, the group words' one owner | `d494c1505e` | (a refactor: 155 cases in 5 files unchanged) | 155 |
| fix 1, A9, a released coordinator | `c66b7afb0b` | (the property holds over 400 seeds with it; a coverage check that a seed makes one an orphan fires) | 47 |
| fix 1, a landed row with nothing done | `846e8f4157` | (a pin: `0 of 8 waves done`, share 0, green on the current code; the docstring narrowed) | 71 |

Existing cases the new layout moved were updated in their own commits (`743f16b9ef` to `d18da6383c`), each naming why. Cases
about a project card's own behaviour open the quiet group, or render the cards' list where the programme above is
incidental; cases about a box find it in its new place.

The first whole pwa suite after the build: 837 of 839 files passed. Red: the browser-folder guard (the new browser file
did not serve the shared build by the guarded form) and a timing bound in the mockup policy suite, which passed alone (load);
the typecheck also found an unused constant in that browser file. Fixed in `bac1f50625`.

Two server guards were red on this branch for a stretch, and the pwa suite cannot see them: the hibernation census from
`50be0297e0` (Task 1 moved the box step's dead comparison and its presence read out of `statusGroups.ts`) and the rings
table from `ea102ab3aa` (`screens/FleetProgrammesRead.tsx` was in no row). The PR's first fast run at `8ea5ec245d` found
both, with the growth cap on `fleet.css` and the placeholder guard; all four were fixed in `6855b4c2bf`, `dd0c68c782` and
`a9a9dec50d`. The server guards' evidence for each push is given beside the pwa evidence below.

Fix round 1, measured at `14196784b5` after a fetch of origin/main (the branch merges with it cleanly), on a box at load
average 8 to 27:
- pwa: the typecheck, no errors. The round's 13 files (the panel, list, box, Status, clock, memo, older-server and screen
  suites), 525 passed, 2 skipped (the measure-only cases). The whole suite: 817 of 839 files passed; the 22 red files are
  none of this round's and import none of its modules, and their reds are timeouts (`Test timed out in 5000ms`), timing
  bounds (`expected 1810 to be less than 1500`) and one `waitFor` at its 1 s default, which stayed red at load 13 to 22
  in re-runs, so the PR's fast run on a quiet runner is the arbiter for them.
- server, with one worker: the hibernation census, the rings totality, the ledgers and vocabulary single-definition
  files, 205 passed; anchors, growth caps, the placeholder guard, deviation refs and citations, 61 passed. The other ring
  scans and the growth check's end-to-end cases timed out at load 22 to 27 (`Test timed out in 20000ms`, no assertion
  failed); the fast run judges them.

### Mutants

Each mutant was applied with the file tools to one file, the files holding its cases were run, and the file was restored
and its sha256 checked against the value taken before (the coordinator's mutation runner mutates Python modules, not
TypeScript). The build round counted 39: 38 in TypeScript (M1 to M31 with the splits below; M24 was never assigned),
of which 37 were killed and one, M13b, is equivalent, and one in CSS, B1, killed in the browser. Fix round 1 adds M32 and
M33 and the last fix round M34 and M35, all killed, in the table. The case named is the one the runner printed red ("and others" where more went red); "model" is the
panel model's suite, "list" the list's, "box" the programme box's.

| Id | File | Mutation | Went red |
|---|---|---|---|
| M1 | `programmePanel.ts` | Needs you takes stalled programmes, and Programmes drops them | model `stalled is a programme, not Needs you`; list `stalled is a programme, not Needs you`, `a stalled programme shows through a closed Programmes fold` |
| M2 | `programmePanel.ts` | `programmesKept`'s stalled arm removed | model `kept through a closed fold`; list `a stalled programme shows through a closed Programmes fold` |
| M3 | `programmePanel.ts` | `programmesKept`'s open-session arm removed | model `kept through a closed fold` |
| M4 | `FleetCards.tsx` | the `lead === 'projects'` guard removed | list `lead="projects" over a fleet with an open programme is today's list…` (after `d8de349e07`), `Instrument project mode stays by project` |
| M5 | `FleetCards.tsx` | the quiet group starts open | list `the quiet group starts closed and remembers`, and others |
| M6 | `FleetTable.tsx` | Instrument's project mode given `lead="programmes"` | list `Instrument project mode stays by project` |
| M7 | `programmePanel.ts` | a gone head's subtree left in the rest | model `a dead coordinator's asking worker makes its programme need you`, `a dead coordinator's spawn goes with its head`, and others |
| M8 | `programmePanel.ts` | the led state read from `fleetBoxes` instead of the panel's needs rule | model `a dead coordinator's asking worker…`, `every asking row shows once under Needs you` |
| M9 | `programmePanel.ts` | an asking worker counted in a programme and in `needsLone` | list `group order: Needs you, Programmes, then the quiet group`, and others |
| M10 | `programmePanel.ts` | the footer counts the box's own rows only (far rows drawn after the fold) | model `the footer counts far members`, `the tray folds as a card does` |
| M11a | `programmeBoxes.ts` | `boxOrder` given an ascending title tie | model `two boxes with no known move keep card order` (after `326f875fe4`; re-measured in the last fix round, F6: the case this row named before stays green, as its fixture sorts orphans only) |
| M11a2 | `programmeBoxes.ts` | `boxOrder` given a descending title tie | model `two boxes with no known move keep card order` (after `326f875fe4`; re-measured as M11a) |
| M11b | `programmeBoxes.ts` | `programmeOrder` reads an unknown move as 0 | model `equal programmes keep input order` |
| M11c | `programmeBoxes.ts` | `programmeOrder`'s oldest-known-first tie removed | list `the view hold: the key carries the lead segment only when programmes lead, and moves with what they draw`, and others |
| M11d | `programmePanel.ts` | the panel's sort given a descending title tie | model `equal programmes keep input order` (after `326f875fe4`) |
| M12 | `programmePanel.ts` | the no-box kicker's move dropped | model `the no-box kicker's move`, `a led programme's kicker move is the row's move…` |
| M13a | `programmePanel.ts` | `fleetBoxes` gives a gone head its members | model `a coordinator measured dead is a gone box with no members…`, and the Status view's dead-claimant cases |
| M13b | `programmePanel.ts` | the panel's `box.gone ? [] :` guard dropped | none: equivalent (below) |
| M14 | `programmePanel.ts` | the rest cards' facts not rebuilt | list `a far worker is drawn once`; model `a card emptied by the panel goes to the no-sessions section`, and others |
| M15a | `programmePanel.ts` | a live head's abroad not less its drawn workers | model `a dead head's far run is drawn once` |
| M15b | `programmePanel.ts` | a rest card's `cardAbroad` subtraction dropped | model `a card the panel did not touch is the tree's own card`, `a dead head's far run is drawn once` |
| M16 | `programmePanel.ts` | the orphan kind dropped | list `an orphaned programme has a row`, `an orphaned programme draws in the Status view`, and others |
| M17 | `programmePanel.ts` | the second kind dropped | list `a second programme draws in the Status view beside its box`; model `a second programme has a row`, and others |
| M18 | `programmePanel.ts` | a needs arm for a programme that draws no row | model `a second or orphan programme needs nothing by itself` |
| M19 | `programmePanel.ts` | "coordinator gone" for any missing coordinator | model `a missing coordinator is not gone`; list `an orphaned programme has a row`, `an orphaned programme draws in the Status view` |
| M20 | `programmePanel.ts` | the server's gone verdict ignored | model `a server verdict of gone reads gone`; list `an orphaned programme has a row` |
| M21 | `programmePanel.ts` | the needs-lone lift removed | list `an asking row is in Needs you`, `group order…`, and others |
| M22 | `programmePanel.ts` | `restHeld` always false | model `restHeld: the open session is a rest row, or in a rest card's Released or Archived fold`; list `the open session holds the quiet group open` |
| M23 | `rollup.ts` | `selectionHolder`'s Released and Archived arms dropped | model `restHeld…`; list `the open session holds the quiet group open` |
| M23b | `rollup.ts` | `selectionHolder`'s Archived arm dropped | model `restHeld…` |
| M23c | `rollup.ts` | `selectionHolder`'s Released arm dropped | model `restHeld…`; list `the open session holds the quiet group open` |
| M25 | `programmeBoxes.ts` | `programmeProgress`'s row arm removed | box `row: 3 of 8 waves done`, `row with a failure…`, `the clamp…`, and the kicker's 38% case |
| M26 | `programmeBoxes.ts` | the ending check removed | box `ended row: frame waves` |
| M27 | `programmeBoxes.ts` | the empty-row check removed (`done >= 0`) | box `empty row: frame waves` |
| M28 | `programmeBoxes.ts` | the clamp removed | box `the clamp: more done than declared fills the bar and no more` |
| M29 | `programmeBoxes.ts` | `reposOf`'s order reversed | box `lists the box's own project first, then the others`, `names the distinct projects…` |
| M30 | `usePrograms.ts` | the programmes read's standing key made a constant | the read's `a run's state change reads once`, `a failed read after a good one keeps the good rows` |
| M31 | `FleetCards.tsx` | a second read mounted inside the programme-led list | list `Refined: one call on mount, never one per programme` |
| M32 (fix round 1, F1) | `useRollupClock.ts` | the programme boundary dropped from the clock (`null` in its place) | list, both wake cases (a second programme crossing its threshold while its lead keeps moving; a claimant-less orphan crossing its own): `expected [] to deeply equal [ 'docs-sweep' ]` |
| M33 (fix round 1, F2) | `FleetTable.tsx` | a closed Programmes group draws nothing again | list, both Instrument closed-group cases: `expected [] to deeply equal ['docs-sweep','search-index']` and the open-session case |
| M34 (last fix round, F3) | `statusGroups.ts` | `statusKept` keeps a box only when the panel's kept set holds it (the code at `fec7dda12a`) | model, the new gone-box case: `expected [] to deeply equal [ 'box:billing' ]`, and the F2 case's empty-kept line: `expected [] to deeply equal [ 'box:search-index' ]` |
| M35 (last fix round, F1) | `FleetScreen.tsx` | the read put back inside the side panel's fallback (the placement the ejection's merge first had) | list `answered, repositories view: one call`: `expected 2 to be 1`; the pending, tree-view and failed cases stay green, as the fallback mounts once on those paths |
| B1 | `programmeBox.css` | the coordinator line's wrap removed | browser, at 1280 in both skins: `docs-sweep's coordinator words are drawn whole` (an assertion inside `at 1280: Needs you, Programmes, then the quiet group…` in Refined and `at 1280: Needs you and Programmes hold the four programmes…` in Instrument) |

The first pass left four alive. Three were one gap: the order cases' programmes all carried the fixture's one title, so a
title tie added to the box order or to the panel's sort could not move them; the cases now use three titles in neither
ascending nor descending order, and each tie, in both directions, turns a named case red (`326f875fe4`). M4 was caught
only by the Instrument case, because the Refined projects-lead case rendered without the screen's context and so had no
programme to lead with; it now renders under the open programme's card and goes red too (`d8de349e07`). The fourth, M13b
(the dead-head guard dropped in the panel alone), is equivalent: `fleetBoxes` gives a gone box no members, and the guard
upstream is M13a, killed. A second provider mounted in the projects-lead branch hung the files that do not stub the read,
so that variant was stopped and not counted; the one inside the programme-led list (M31) is killed.

### The merge-queue ejection (dequeued, base `c63952739a`)

Main had landed programme console C1, whose side panel (`SidePanelList`) takes the fleet list as its fallback, in the
same lines of `FleetScreen.tsx` that mount this wave's read. The merge keeps both: the read sits around the side panel,
not inside its fallback, because the panel draws its fallback at two places in its tree and so remounts it when the
console index answers, and a read inside would read again. C1's projects index is a further holder of the programmes
read (section 3), so counting every call to the api counted two. The three "one programmes read" cases now count this
wave's reader alone: the list file hands `usePrograms` a reader that counts its calls and reads through the api as the
default does, and the index, which calls the api itself, never reaches that count (call 5968, ask 1263: the list file's
edit outside the ejection's named path). Mutants, each applied and restored by the file tools with the sha checked: the
read mounted twice in `FleetScreen.tsx` turns all three cases red (`expected 2 to be 1`); a read per programme drawn
in `FleetCards` turns the Refined case red (`expected 2 to be 1`; Instrument's modes do not draw that path).

The shape of that per-programme mutant, so its number reproduces (last fix round, F5): the ejection round's mutant was not
written down, and the review measured a hook call per kicker row on Refined at 2 and a read wrapping each of the fixture's
four drawn programmes at 5. Re-measured in the last fix round with one written shape: the line
`usePrograms({ live: [], seen: false });` added as the first line of `ProgrammeRowKicker` (`ProgrammeBox.tsx`, the component
both skins draw for a programme with no box of its own), and its import. One call per kicker drawn; the fixture draws one
kicker. Refined and Instrument Status read 2, Instrument project stays green, as it draws no kicker. The side-panel cases
read 2 when pending, on the tree view (it drew the list while pending) and when failed, and 3 on the repositories view (the
fallback remounts there). Applied and restored by the file tools, the sha checked.

### The last fix round (review 6181, operator item 1290, call 6218)

Main absorbed first (`8b0d3ec3a0`): the one conflict was the architecture spec's context rows, kept on both sides (main's
new C2 to C4 rows, this wave's `FleetProgrammesRead.tsx` in C1). F3: a closed Status Programmes fold now keeps every box the
box model reads stalled, whatever the panel's kept set says. A gone box is ranked by its coordinator's own ask only, so it
can stall while the panel puts its programme in Needs you for a worker's ask on its card; the panel's ranking is not changed.
The new gone-box case was red before the fix (M34), and the F2 case's empty-kept line now expects the stalled box. F1: four
side-panel cases (index pending, answered with the tree view, answered with the repositories view, failed), each mounting
with the index pending and moving it to its state, each counting the read at one. They are green at `fec7dda12a` too, whose
placement is right; M35, the old placement, turns the repositories case red. F4 and F7 are comments in the list file, F2,
F5 and F6 are in this note, and F8 is the PR description.

### The merge queue's browser red (call 6271)

The queue removed the PR at `cea8308fc0`: 31 cases in five browser suites this wave never touched (row-fit 4,
delegation-rows 6, refined-phone 12, sidebar-polish 2, chat-links 7). The pull request's own runs skip the browser steps,
so these ran for the first time in the queue. All 31 are red on the branch alone, without main, so they are this wave's,
not the merge's. The cause is the list's designed default, not a defect: with an open programme the list leads with
programmes and folds "Not in a programme" (the spec's quiet group, closed by default), and four suites wait for or measure
project cards and rows in no programme, which now sit in that closed group; and chat-links' `getByText('Waiting on')`
first matched a programme box's "1 waiting on you" badge, hidden on the phone's session view. Ask (answered: fix the five
suites, test setup only): one helper, `pwa/browser/quietGroupOpen.ts` (18 lines), stores the group open before the first
paint, its key imported from `foldState.ts`, and four suites' openers call it; chat-links waits for the chat's own
"Waiting on run". 17 lines added and 1 changed across the five suites, no product change. The 31 ran red before and
green after (57 cases in the filtered run), and the five suites and this wave's two browser files ran whole, 389 passed.

## 5. Pictures

Refined at 390 and 1280 and Instrument's Status view at 390 and 1280, from the browser file's fixture (`project-a` to
`project-c`, `lane-a`, programmes `billing`, `search-index`, `port-api`, `docs-sweep`), written by setting `CCRC_SHOTS` to a
folder outside the work tree; none is committed.

## 6. Process slips

- Task 3's implementer appended a test block to the programme box's test file with a shell heredoc (`cat >>`), not the file
  tools. The content was reviewed and kept.
- Task 6.3's implementer ran one `sed -i` on its own untracked scratch test file inside the work tree, and deleted it
  before staging; nothing it touched was committed.
- Step 4's implementer wrote a scratch test file inside the work tree and removed it by its literal path; it was never
  staged.
- Three implementers ran an empty `python3` heredoc that wrote nothing.
