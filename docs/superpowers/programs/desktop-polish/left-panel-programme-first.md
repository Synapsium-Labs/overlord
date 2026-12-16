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

- **`D-TBD-stalled-in-programmes`** (call 5802). The spec's sketch put a stalled programme in Needs you. A stall is not a
  question to the operator, so a stalled programme ranks first in Programmes instead, and a stored Programmes fold never
  hides one (`programmesKept`). The coordinator accepted it; the number is the coordinator's to mint.
- **How Refined draws a dead coordinator's workers changed.** Before, a gone coordinator's workers sat in its project
  card. Now the programme row draws its gone head and the head's own-card subtree; far members are drawn only for a live
  box, so a far worker of a dead head stays in the quiet group, drawn once.
- **"no coordinator"**: an orphan whose newest open run names no claimant reads "no coordinator" (a missing coordinator is
  not "coordinator gone", which needs the server's verdict or a measured absence).
- **The coordinator words wrap** instead of clipping, found in the browser pictures: at 1280 the 320 px column cut
  "coordinated by coord-p, under port-api" before the programme's name.
- **The read's other holders**: the Runs board and the Programme screen call `usePrograms` themselves, as before. The fleet
  list's read is a third call site of the same hook, not a second mechanism.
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
| 6.3 fixes | `ea102ab3aa`, `3d6c044b1c`, `281950ca63`, `a53582bc52` | the fleet-to-screens guard and the Archived-reader guard red | both green |
| 7, browser | `4ce6135d63`, `eb1d922134` | the wrap case red at 1280 in both skins on the old style | 71/71 |

Existing cases the new layout moved were updated in their own commits (`743f16b9ef` to `d18da6383c`), each naming why. Cases
about a project card's own behaviour open the quiet group, or render the cards' list where the programme above is
incidental; cases about a box find it in its new place.

The first whole pwa suite after the build: 837 of 839 files passed. Red: the browser-folder guard (the new browser file
did not serve the shared build by the guarded form) and a timing bound in the mockup policy suite, which passed alone (load);
the typecheck also found an unused constant in that browser file. Fixed in `bac1f50625`.

### Mutants

Each mutant was applied with the file tools to one file, the files holding its cases were run, and the file was restored
and its sha256 checked against the value taken before (the coordinator's mutation runner mutates Python modules, not
TypeScript). 39 mutants, the plan's list split where one rule lives in two places, plus one for the coordinator words' wrap:

| Rule | Mutant | Went red |
|---|---|---|
| a stalled programme is in Programmes, not Needs you | M1 | `a stalled programme shows through a closed Programmes fold`, the model's case |
| `programmesKept`: its stalled arm, its open-session arm | M2, M3 | `kept through a closed fold` (both), and the list's closed-fold case (M2) |
| a gone head's subtree goes with its head | M7 | `a dead coordinator's asking worker makes its programme need you` and others |
| the panel's one needs rule, not `fleetBoxes`' state | M8 | `a dead coordinator's asking worker…`, `every asking row shows once…` |
| an asking worker counted once | M9 | `group order`, and others |
| the footer counts far members | M10 (carried by the panel's fold now that `footerWords` takes the tray) | `the footer counts far members`, `the tray folds as a card does` |
| the order: no title tie, unknown moves, oldest known first | M11a, M11a2, M11d, M11b, M11c | `two boxes with no known move keep card order`, `equal programmes keep input order`, the view hold case |
| the no-box kicker's move | M12 | `the no-box kicker's move`, the led kicker case |
| no far members for a dead head | M13a (at `fleetBoxes`) | the gone-box cases, the Status view's dead-claimant cases |
| the rest's facts rebuilt; abroad subtracted (live head, rest cards) | M14, M15a, M15b | `a far worker is drawn once`, `a dead head's far run is drawn once`, `a card the panel did not touch…` |
| orphan and second rows; no needs of their own | M16, M17, M18 | `an orphaned programme has a row` (both skins), `a second programme draws…`, `a second or orphan programme needs nothing by itself` |
| "coordinator gone" only on a verdict or a measured absence | M19, M20 | `a missing coordinator is not gone`, `a server verdict of gone reads gone` |
| the needs-lone lift; `restHeld` and its Released and Archived arms | M21, M22, M23, M23b, M23c | `an asking row is in Needs you`, `the open session holds the quiet group open`, `restHeld` |
| progress: the row arm, the ending, an empty row, the clamp; the repositories' order | M25 to M29 | `row: 3 of 8 waves done`, `ended row`, `empty row`, `the clamp`, the repositories cases |
| the projects lead; the quiet group starts closed; Instrument's project mode | M4, M5, M6 | `lead="projects" over a fleet with an open programme…`, `the quiet group starts closed and remembers`, `Instrument project mode stays by project` |
| one programmes read, re-read on its key | M30, M31 | the re-read cases, `one call on mount, never one per programme` |
| the coordinator words wrap | B1 (browser) | `docs-sweep's coordinator words are drawn whole` at 1280, both skins |

The first pass left four alive. Three were one gap: the order cases' programmes all carried the fixture's one title, so a
title tie added to the box order or to the panel's sort could not move them; the cases now use three titles in neither
ascending nor descending order, and each tie, in both directions, turns a named case red (`326f875fe4`). M4 was caught
only by the Instrument case, because the Refined projects-lead case rendered without the screen's context and so had no
programme to lead with; it now renders under the open programme's card and goes red too (`d8de349e07`). The fourth, M13b
(the dead-head guard dropped in the panel alone), is equivalent: `fleetBoxes` gives a gone box no members, and the guard
upstream is M13a, killed. A second provider mounted in the projects-lead branch hung the files that do not stub the read,
so that variant was stopped and not counted; the one inside the programme-led list (M31) is killed.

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
