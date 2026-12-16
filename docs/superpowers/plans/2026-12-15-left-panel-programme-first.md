# The Left Panel Led by Programmes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The fleet list leads with programmes, repositories inside them, and answers at a glance which coordinators need the operator, which programmes are stalled, how close each is to done and how much it has done (desktop-polish completion plan Task 6q, ticket `left-panel-programme-first`).

**Architecture:** One new pure model, `programmePanel` (L1), composes what already exists. The rows are the board's: one per open programme, from `openCards` (the owner the Runs board already uses). Placement stays `fleetTree`'s (unchanged): the panel takes the WHOLE tree and only lifts rows out of it into a programme or Needs you, then rebuilds each rest card's group facts from the sessions left in it with the existing grouping step, so every row left behind keeps the card and the parent the full tree gives it and every card fact reads what is left. The box-and-members step Instrument's Status view runs is lifted out of `statusView` into `fleetBoxes`, so both skins read one derivation of a coordinator's members, and both skins draw the panel's programme rows. The bar and the count read the one fleet-wide programmes read the board owns (`usePrograms`, `GET /api/programmes`: waves done, current wave, wave count), held once per fleet screen in a context of its own, outside the chrome's memoised value; before it lands, or from an older server, they keep the waves the box shows today. No server change, no change to `pwa/src/lib/api.ts`.

**Tech Stack:** TypeScript, React, the PWA's vitest (jsdom) suites, the Chrome browser suite (`vitest.browser.config.ts`), `@overlord/ui` primitives.

**Spec:** `docs/superpowers/specs/2026-11-29-session-overview-card-design.md` §2.6 "The left panel, next"; goal change 134 (the operator, 2026-11-30) in `docs/superpowers/programs/desktop-polish.md`; completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md` Task 6q; the ledger entry "2026-12-15: the closeout reconciliation begins". Rulings on this plan: coordinator calls 5802 and 5803 (revision 2), 5809 and 5810 (revision 3), 5812 (revision 4).

## Global Constraints

- One model decides each row's card and parent for both skins (`fleetTree`, D-5527). Programmes become the top level through it and through the box model, never through a second placement rule: the panel lifts rows out of the full tree, and never runs `fleetTree` over part of the fleet.
- One row per open programme, from `openCards` (`pwa/src/screens/usePrograms.ts`), whatever its coordinator's state: alive, measured dead, unknown, archived, released or missing, and a coordinator's second programme too, in both skins.
- A session with no programme renders where it does today: on its project card, now inside a quiet group. A row in no programme that asks the operator is drawn in Needs you, as the Status view already draws it.
- The bar and the count read the programmes read the board already owns (`usePrograms`). No new server field, no per-programme read, no edit to `pwa/src/lib/api.ts` (held under claim 11018), and no progress value in the fleet chrome's memoised value.
- Box hues (`fleetHues`), the stall words (`movementWords`, `motionState`), the coordinator's presence words (`coordinatorGoneOf`, `coordinatorFactWord`) and the Needs-you meaning (`boxNeeds`, `operatorAsk`) keep their one definition; this plan extends them and copies none. `pwa/src/fleet/runWords.ts` is read, not edited (it is under another wave's claim).
- A fold never hides an operator-facing row (the rollup's rule 5, D-6088), a stalled programme, or the session the operator has open, in either skin: Refined's Programmes section and Instrument's Status Programmes group both draw `programmesKept` when closed (fix round 1, call 5885). A paused fleet hiding a programme behind a closed fold is intended: a pause is the operator's own act, and a programme then reads paused, not stalled.
- A programme reads stalled at its own threshold with no frame (fix round 1, F1): the clock wakes at each open programme's stall boundary, its runs with no claimant included, beside the boxes' own wakes, which do not change.
- Pictures in this plan, the tests and the PR use neutral fixtures only: projects `project-a`, `project-b`, `project-c`, lane `lane-a`, programmes `billing`, `search-index`, `port-api`, `docs-sweep`.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, with the package's own binary (`./node_modules/.bin/vitest run --maxWorkers=2 …`, `./node_modules/.bin/tsc …`), in the foreground; never a bare global runner.
- Each new rule gets a case that is red before the change, and a mutation proof (`mutation-run.py`, the coordinator references' tool) that removing the rule turns a named case red. Red and green evidence go in the task note.
- Before the first edit of each task, read the claims again (`ccrc-api claims list --project ccrc-pwa`) and claim only the files that task changes.

## What the panel looks like

Refined, a desk width, a fleet with four open programmes, one asking plain session and one plain session (neutral fixture):

```
Needs you · 2
 ┃ ⚙ billing   2 waiting on you   Spec        ▓▓▓░░░░░ 3 of 8 waves done
 ┃   project-a · project-b
 ┃ ● coord-a      working                     moved 4m ago
 ┃ └─ ▸ 3 workers · 1 needs you
 ┃ └─ ◐ worker-b2  needs you · a question
 ┃ ◐ plain-c      needs you · a permission     project-c
Programmes · 3
 ┃ ⚙ search-index                             wave 4
 ┃   project-a · coordinator gone              no move 2h 10m
 ┃ ⚙ port-api                                 ▓▓▓▓▓▓░░ 6 of 8 waves done
 ┃   project-b
 ┃ ● coord-p      working                     moved just now
 ┃ ⚙ docs-sweep                               2 waves done
 ┃   project-b · coordinated by coord-p, under port-api
▸ Not in a programme · 1
```

`search-index` reads "coordinator gone" because the server's verdict on its newest open run says so (`coordinatorGoneOf`); a coordinator that is only missing from the fleet list reads its measured word, or its name, never "gone".

Opened, the quiet group holds today's project cards with only the rows no programme draws, then the existing "projects with no sessions" disclosure. A phone draws the same order in one column; the kicker wraps (title and chip, then the bar and its words, then the repositories).

Instrument keeps its Status view's groups (Needs you, Programmes, then the buckets over rows in no programme); its Needs you and Programmes groups now hold every open programme, the orphaned and second ones included, and its boxes gain the same bar, words and repositories. Its Project mode keeps today's cards by repository, as an explicit choice.

## What each row reads

| Fact | Question | Read from (already fetched) | Rule |
|---|---|---|---|
| Which programmes have a row | 1, 2 | `openCards(runs, null)` over the live runs frame: one per programme with an open run | Task 4 |
| Group (Needs you / Programmes) | 1 | the one needs rule (`programmeNeeds`): a row it draws asks; else `motionState` | Task 4 |
| Order within a group | 1, 2 | `programmeOrder` (`boxOrder`'s comparison): rank, then the oldest known last move first; else input order | Task 4 |
| Stall word | 2 | `movementWords` over the move, `stallQuietMs`, the coord pause (`useBoxClock`) | unchanged |
| Coordinator words (no box) | 1 | `coordinatorFactWord(coordinatorGoneOf…)` over its newest open run and `coordinatorPresence` | Task 4 |
| Waiting chip | 1 | `programmeWaitingCount` over the `waiting` frame | unchanged |
| Bar and count | 3, 4 | the programme's `ProgrammeRow` in `usePrograms`' answer: `waves.done` of `waveOf`; else the frame's waves (`progressWords`) | Task 2 |
| Repositories | — | the programme's open runs' `project`, the box's own project first | Task 3 |
| Coordinator and workers | 1 | `fleetBoxes` members and the head's subtree in the full tree, folded by the rollup's worker fold | Task 4, Task 6 |

## Review Focus

- A fleet with no open programme (most installs) must draw exactly today's list: no group heads, no quiet group (Task 6, case `no programme: today's cards, byte for byte`).
- Every row of the full tree is drawn exactly once, a row left in the quiet group keeps the card, depth and parent the full tree gives it, and a rest card's facts read only what is left in it (Task 4, `the panel partitions the full tree`, `a card emptied by the panel goes to the no-sessions section`, `a card whose asking row moved is not held`).
- A programme whose coordinator is gone, unknown, archived, released or missing, and a coordinator's second programme, has a row in both skins, ranked by its own stall and needs, worded by the measured presence (Task 4 and Task 4b).
- A stored fold never hides a stalled programme, an asking row or the open session (Task 4, `kept through a closed fold`; Task 6, `a stalled programme shows through a closed Programmes fold`, `the open session holds the quiet group open`).
- A programmes read that has not landed, fails, comes from an older server, or answers an ending for a programme the frame still holds open must leave the waves readout as it is today, never a zero bar (Task 2, `no row: frame waves`, `ended row: frame waves`).

---

### Task 1: Lift the box-and-members step out of `statusView` (`fleetBoxes`) — DONE

Built as a pure move (commit `50be0297e0`): the two Status view suites pass the same 57 cases before and after; `test/programme-panel.test.ts` holds the `fleetBoxes` cases.

**Interfaces (produced):** in `pwa/src/fleet/programmePanel.ts`, `BoxMember { session, hue }`, `FleetBox { view, state, project, members, gone }`, `fleetBoxes(tree, coordOf, frameSeen, clock): { boxes, drawn }`, `BoxClock`, `NO_CLOCK`; `statusGroups.ts` re-exports `BoxClock`.

### Task 2: Progress from the programmes read (`programmeProgress`)

Revised by call 5803: no plan read. The count and the bar read the board's own programmes read; the Work map's words are not touched.

**Files:**
- Modify: `pwa/src/fleet/programmeBoxes.ts` (beside `progressWords`)
- Test: `pwa/test/programme-box.test.ts`

**Interfaces:**
- Produces: `export function programmeProgress(row: ProgrammeRow | undefined, frame: ProgrammeBoxView['progress']): { text: string; share: number | null } | null` in `programmeBoxes.ts`.
  - `row` present, `row.ending === null`, `row.waveOf > 0`: `text = '<done> of <waveOf> waves done'`, `share = min(1, waves.done / waveOf)`; with `waves.failed > 0` the text adds ` · <failed> failed`.
  - `row` present, `ending === null`, no `waveOf`, `waves.done > 0`: `text = '<done> waves done'` (`1 wave done` for one), `share = null`.
  - Otherwise (`row` undefined: not landed, failed, older server, or the read has no row for the slug; an ending set while the frame holds an open run; no declared total and nothing done): `progressWords(frame)` unchanged.
  - The row is the ANSWER's row for the slug (`answer.programmes`), never `openCards`' derived stand-in, whose `done` reads zero for unknown.

- [ ] **Step 1: Write the failing cases:** `row: 3 of 8 waves done` (share 0.375); `row with a failure` (`· 1 failed`); `the clamp` (`done = 9`, `waveOf = 8` → share 1); `row, no total` (`2 waves done`, share null; `1 wave done`); `no row: frame waves` (`3/6 waves`, 0.5); `ended row: frame waves`; `empty row: frame waves`; `no row, no wave: null`. Run: FAIL.
- [ ] **Step 2: Implement.** Run the new cases and `test/programme-box*.test.ts*`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): a programme's progress from the board's programmes read, the frame's waves before it`.

No ticket-level share is proposed: waves done of declared waves answers "how close" and "how much" for every programme that declares its waves, and the frame's `wave N` answers the rest. A ticket share would need either the per-programme plan read or an additive server field; neither is in this plan.

### Task 3: The repositories a programme touches

**Files:**
- Modify: `pwa/src/fleet/programmeBoxes.ts` (`reposOf`, `ProgrammeBoxView.repos` set in `programmeBoxes`)
- Test: `pwa/test/programme-box.test.ts`

**Interfaces:**
- Produces: `export function reposOf(runs: readonly RunSummary[], first: string | null): readonly string[]` — the distinct `project` of the runs, `first` first when it is among them, the rest in alphabetical order.
- Produces: `ProgrammeBoxView.repos = reposOf(<every run the box claims, here and far>, <its card's project>)`.
- Produces: `export const reposWords = (repos: readonly string[], except: string | null): string | null` — the repositories less `except`, joined by ` · `; null when none is left.
- Which list each surface draws: a led programme in the panel and in the Status view draws `reposOf(card.open, box.project)` (its OWN programme's runs, the box's project first) with `except = null` (call 5803 keeps the box's own project); a box drawn inside its own project card (today's Refined card, Instrument's project mode) draws `view.repos` with `except` = that card's project, which the card already names; a second or orphan programme draws `reposOf(card.open, null)` with `except = null`.

- [ ] **Step 1: Write the failing cases:** a box on `project-a` claiming runs in `project-b` and `project-a` → `['project-a', 'project-b']`; a box whose runs are all in `project-c` → `['project-c']`; `reposOf` of runs in `project-c`, `project-b` with `first = null` → `['project-b', 'project-c']`; `reposWords(['project-a','project-b'], 'project-a')` → `'project-b'`; `reposWords(['project-a'], 'project-a')` → null; `reposWords(['project-a','project-b'], null)` → `'project-a · project-b'`. Run: FAIL.
- [ ] **Step 2: Implement.** Run `test/programme-box.test.ts`, `test/programme-box-card.test.tsx`, `test/status-*.test.ts*`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): a programme box names the repositories its runs work in`.

### Task 4: The panel model (`programmePanel`)

**Files:**
- Modify: `pwa/src/fleet/programmePanel.ts`
- Modify: `pwa/src/fleet/rollup.ts` (export the worker fold)
- Modify: `pwa/src/fleet/programmeBoxes.ts` (`programmeOrder`, which `boxOrder` calls; export the private `lead` as `leadFacts`; widen `movementWords`; `footerWords` counts far members)
- Test: `pwa/test/programme-panel.test.ts`

**Interfaces:**
- Consumes: `fleetBoxes` (Task 1), `fleetTree`'s full tree, `groupFleet` (the grouping step, for the rest cards' facts), `CardProgramme` (type only, from `usePrograms.ts`; the caller runs `openCards`), `motionState`, `operatorAsk`, `workerOf`, `cardAbroad`, `coordinatorPresence`, `coordinatorGoneOf`, `coordinatorFactWord`, `selectionHolder`, `RollupPrefs`.
- Produces in `programmeBoxes.ts`: `programmeOrder` (below; `boxOrder` calls it, so the rank table stays the one copy); `export type LeadFacts` and `export function leadFacts(runs: readonly RunSummary[]): LeadFacts` (today's private `lead` and its type, unchanged, so a programme with no box reads the same progress, waiting and title a box reads); `movementWords(b: Pick<ProgrammeBoxView, 'lastMoveAt' | 'waiting'>, state, now)` (its parameter widened, body unchanged), so a programme with no box words its move with the same function; `footerWords(b, tray)` counts the tray's drawn depth-1 rows when the tray is expanded (today it counts `b.children`, which holds no far member), so far members are counted in both states. As built (fix round 1, A6): `footerWords(tray)`, its unused view parameter dropped once it counted what the tray draws (`788bbdfea1`).
- Does NOT change `fleetBoxes` (Task 1): its gone-box state stays G3's rule from fix round 2 (review 1177), the coordinator's own ask only. The panel computes a led programme's state itself, by the one needs rule over what the panel draws.
- Produces in `rollup.ts`: `foldChildren` (unchanged body) exported as `export function foldRows(rows: readonly FleetRow[], open: ReadonlySet<string>, selectedId: string | null): RolledRow[]`; `rollupCard` calls it.
- Produces, in `programmePanel.ts`:
  ```ts
  export type PanelProgrammeKind = 'led' | 'second' | 'orphan';
  /** What a programme with no box view draws in its kicker (Task 6's `BoxKicker`). */
  export interface ProgrammeKickerFacts {
    readonly slug: string; readonly title: string; readonly hue: ProgHue | undefined;
    readonly frame: ProgrammeBoxView['progress'];            // leadFacts(card.open).progress
    readonly waiting: ProgrammeBoxView['waiting'];           // leadFacts(card.open).waiting
    readonly repos: readonly string[];
    /** `card.row.lastMoveAt`: worded by `movementWords({ lastMoveAt, waiting }, state, now)`, drawn by `BoxKicker` on its
     *  second line, right-aligned after the coordinator words, where a led box's coordinator row shows its move. */
    readonly lastMoveAt: number | null;
    /** second: `coordinated by <id>, under <lead title>`. orphan: `coordinator <coordinatorFactWord>` when it answers,
     *  else `coordinated by <claimedBy>`; null for led. */
    readonly coordinatorWords: string | null;
  }
  export interface PanelProgramme {
    readonly card: CardProgramme;
    readonly kind: PanelProgrammeKind;
    /** led: the box whose lead programme this is (live or dead head). second: the box that leads another of its
     *  coordinator's programmes. orphan: null. */
    readonly box: FleetBox | null;
    readonly state: BoxState;
    /** The move it sorts and stalls by: led `box.view.lastMoveAt` (every run its coordinator claims, the move `boxState`
     *  reads); otherwise `card.row.lastMoveAt`. */
    readonly lastMoveAt: number | null;
    readonly kicker: ProgrammeKickerFacts;
    /** led: the head's card in the full tree, the row renderer's context. Else null. */
    readonly treeCard: FleetTreeGroup | null;
    /** led: the head's row and its whole subtree on its card (sessions and spawns, depth 1), then, for a live box, its far
     *  members at depth 1, folded together by `foldRows` (so the footer's count includes them). Else []. */
    readonly rows: readonly RolledRow[];
    /** led: `box.view.abroad` less every run whose worker is drawn in `rows`. Else []. */
    readonly abroad: readonly RunSummary[];
  }
  export interface ProgrammePanel {
    /** 'projects' when no open programme: the list is today's, unchanged. */
    readonly lead: 'programmes' | 'projects';
    readonly needs: readonly PanelProgramme[];
    /** Rows in no programme that ask the operator, each lifted alone, in the tree's order (decision 6, call 5803). */
    readonly needsLone: readonly { readonly project: string; readonly row: FleetRow }[];
    readonly programmes: readonly PanelProgramme[];
    /** What a closed Programmes fold still draws: every stalled programme and any programme drawing the open session. */
    readonly programmesKept: readonly PanelProgramme[];
    /** The full tree less every lifted row, each card's group facts rebuilt from the sessions left in it. */
    readonly rest: readonly FleetTreeGroup[];
    readonly restCount: number;                // the rest's live rows at depth 0
    /** The open session is anywhere in the rest, its Released and Archived folds included (`selectionHolder`). */
    readonly restHeld: boolean;
  }
  export function programmePanel(
    cards: readonly CardProgramme[], sessions: FleetSession[], projects: readonly string[], acks: Acks,
    tree: readonly FleetTreeGroup[], boxes: ReturnType<typeof fleetBoxes>,
    coordOf: (id: string) => FleetSession | null, frameSeen: boolean,
    clock: BoxClock, prefs: RollupPrefs, selectedId: string | null,
  ): ProgrammePanel
  export function programmeNeeds(drawn: readonly FleetRow[]): boolean
  // in programmeBoxes.ts:
  export function programmeOrder(
    a: { readonly state: BoxState; readonly lastMoveAt: number | null }, b: { readonly state: BoxState; readonly lastMoveAt: number | null },
  ): number
  ```
- The rules, each with its case:
  - **Kind.** `led` when a box's lead slug (`box.view.lead.slug`) is the programme; `second` when a box claims one of its open runs and leads another; else `orphan` (no box: the coordinator is archived, released, missing, or a row nested under another coordinator's run). A gone box (measured dead) still leads its programme: `led`, its head drawn.
  - **A slug two boxes lead** (a hand-over in flight: two coordinators each claim open runs of it, and it is each one's lead) draws one `led` row per box, both titled the programme, in tree card order, so every head is drawn once; each row's `rows` are its own head's. The property case's generated fleets include it.
  - **What a led programme draws.** The head's row and its whole subtree on its card in the FULL tree (its depth-1 rows, sessions and spawns, in the tree's order); then, for a live box only, its far members (`box.members` not on its card), at depth 1; the fold (`foldRows`) runs over the lot, so the summary row and the footer count far members too. A gone box draws its head and its subtree on its card, and no far rows: its far workers stay in the rest with the orphan marker. This is the change to how Refined draws a dead coordinator's workers (named in the task note): today they sit on the head's project card under the head; now they sit under the head in its programme's row, with the same orphan marker.
  - **Second and orphan programmes draw no session row**; their kicker reads `ProgrammeKickerFacts`. An orphan's coordinator words come from `coordinatorFactWord` (`runDetailWords.ts`) over `coordinatorGoneOf` (`runWords.ts`): `coordinatorFactWord(newestOpenRun.coordinatorGone, presence)` with `presence = coordinatorPresence(run.claimedBy, coordOf(run.claimedBy), frameSeen)`, "coordinator gone" only when that reads gone; an unknown presence with no server verdict answers null, and the kicker then names the coordinator (`coordinated by <claimedBy>`).
  - **The one needs rule** (`programmeNeeds`, call 5812), for every kind and both skins: a programme needs you when a row it draws asks (`operatorAsk` over its drawn session rows). No bound-session arm. In the panel a led live box draws its head, subtree and far members, so it reads today's `boxNeeds` plus its members; a led gone box draws its head and its own-card subtree, so its own-card asking worker makes it need you there (inside the row, once); a second or orphan programme draws no row and never needs you by itself, and its asking worker shows once: inside the led row that draws it, or as a `needsLone` row.
  - **State.** `needs` by the one rule, else `motionState(lastMoveAt, clock.now, clock.quietMs, clock.paused)`.
  - **Order** (`programmeOrder`, in `programmeBoxes.ts`): `boxOrder`'s own comparison lifted onto `{ state, lastMoveAt }`, and `boxOrder` becomes a call of it (one comparator, one rank table): the rank; then, when both moves are known, the oldest first; otherwise 0, so a stable sort keeps the input order. The panel's input is `openCards`' order; the Status view's is its boxes in tree card order (as today, so its boxes keep today's drawn order), then the second and orphan rows. No title tie.
  - **Kept through a closed fold.** `programmesKept` = the Programmes group's stalled programmes, and any of its programmes whose `rows` hold the open session, in `programmeOrder`. Decided here, not in the list.
  - **Needs-lone.** A rest row that asks the operator is lifted alone into `needsLone`. No subtree arm: a row with children in the full tree is a box's head (every coordinator row that claims an open run is one), and every head is drawn by a programme, so a rest row has no child; the property case asserts it.
  - **Rest.** For each tree card: its rows less every lifted row; its `abroad` less the runs any drawn programme lists, through `cardAbroad` over every drawn box's view, whatever the head's presence; then its group facts (`sessions`, `attention`, `busy`, `unseen`, `pin`, `stranded`, `archived`, `released`, `elsewhere`) rebuilt by running `groupFleet` once over the sessions left in the rest (the sessions not lifted) and the same `projects` and `acks`, joined to the tree's cards by `project`, each card keeping the tree's `rows`, `runs`, `claimed` and `hues` and the tree's card order. A tree card with no rebuilt group (every session lifted, its project not in `projects`) takes the facts `groupFleet([], [project], acks)[0]` gives an empty project. A card left with no live session goes, as `quietCard` and `splitNoSessions` decide today, to the no-sessions section; a card whose asking row moved to Needs you reads `attention` false and is not pinned open. `fleetTree` is never re-run.
- [ ] **Step 0: Read the claims; claim** `programmePanel.ts`, `rollup.ts`, `programmeBoxes.ts`, `programme-panel.test.ts`.
- [ ] **Step 1: Write the failing cases** over full-tree fixtures:
  - `no programme: lead projects` — no open run: `lead === 'projects'`, `rest` deep-equals the tree.
  - `the panel partitions the full tree` — a property case over generated fleets (coordinators alive, dead, unknown and missing; a coordinator nested under another's run; workers here and far; pending spawns; asking rows; plain rows): every tree row is drawn exactly once across `needs`, `programmes`, `needsLone` and `rest`; every rest row keeps its card, depth and parent; no rest row has a child lifted away.
  - `a card emptied by the panel goes to the no-sessions section` — a card holding only a far worker of a live box: `splitNoSessions(rest, …)` lists it in the section.
  - `a card whose asking row moved is not held` — its rest card reads `attention` false, `rollupCard(...).pinnedOpen` false, and `selectionHolder` does not name it.
  - `a dead coordinator's spawn goes with its head` — the spawn is in its programme's `rows` under the head.
  - `a dead coordinator's asking worker makes its programme need you` — a gone head whose own-card worker asks: the programme is in `needs` with the worker in its `rows`, and the worker is not in `needsLone`; `fleetBoxes` still reads that gone box's state from its coordinator alone (Task 1's case unchanged).
  - `every asking row shows once under Needs you` — a property case over the same generated fleets: each asking session is either a `needsLone` row or inside the `rows` of exactly one programme in `needs`, never both, never twice.
  - `a far worker of a live head is drawn once`; `a far worker of a dead head stays in the rest`; `a dead head's far run is drawn once` (its rest card's `abroad` drops it).
  - `an orphaned programme has a row` — `kind 'orphan'`, ranked stalled first when quiet past the threshold.
  - `a missing coordinator is not gone` — no fleet row, no server verdict: the kicker names the coordinator, never "coordinator gone"; `a server verdict of gone reads gone` — `coordinatorGone: true` on its newest open run: "coordinator gone".
  - `a second programme has a row` — one coordinator claims `billing` (3 runs) and `docs-sweep` (1 run): `billing` is `led`, `docs-sweep` is `second`, worded `coordinated by coord-a, under billing`.
  - `a second or orphan programme needs nothing by itself` — `docs-sweep`'s worker asks: `docs-sweep` stays in `programmes` and the worker is drawn once, inside `billing`'s row (which needs you); an orphan's asking worker is a `needsLone` row and the orphan stays in `programmes`.
  - `stalled is a programme, not Needs you`; `programme order` (rank, then the oldest known move first); `equal programmes keep input order` (two with no known move in one rank keep `openCards`' order).
  - `the no-box kicker's move` — an orphan's `kicker.lastMoveAt` is its card's, worded `no move 2h 10m · awaiting review` when stalled with a waiting run.
  - `kept through a closed fold` — a stalled programme and a moving one holding the open session are in `programmesKept`; a moving one without it is not.
  - `an asking plain row is in Needs you`; `a session abroad` — a plain session working away from its home card stays where the tree puts it.
  - `the tray folds as a card's does` — four workers, two of them far, fold into one summary counting four unless `prefs.openChildren` names the head; an asking worker stays drawn.
  - `the footer counts far members` — that tray opened: `footerWords` reads `hide 4 workers`; folded with the two far members hidden it reads the summary's four.
  - `restHeld` — true when the open session is a rest row, in a rest card's Released fold, or in its Archived fold; false otherwise.
  Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS, and `test/fleetTree.test.ts`, `test/fleet-rollup-render.test.tsx`, `test/status-*.test.ts*`, `test/programme-box*.test.ts*` PASS.
- [ ] **Step 3: Commit** `feat(fleet): the panel model, one row per programme over the one fleet tree`.

### Task 4b: The Status view draws every programme (call 5810)

**Files:**
- Modify: `pwa/src/fleet/statusGroups.ts`, `pwa/src/fleet/programmePanel.ts` (if a helper the Status view reads moves there)
- Test: `pwa/test/programme-panel.test.ts` (the file of the `fleetBoxes` cases), `pwa/test/status-groups.test.ts`

**Interfaces:**
- Consumes: `PanelProgramme`, `programmeOrder` (Task 4).
- Produces: `statusView(sessions, tree, acks, selectedId, coordOf, frameSeen, clock = NO_CLOCK, others: readonly PanelProgramme[] = [])`. The second and orphan rows are passed in: the caller (`FleetTable`'s Status mode, Task 6) runs `programmePanel` once, with the `projects` and `prefs` it already holds, and passes its `needs` and `programmes` less the `led` ones. `statusView` takes no `projects` or `prefs`.
- Produces: `StatusViewGroup.programmes: readonly StatusProgramme[]`, with `type StatusProgramme = { kind: 'box'; box: StatusBox } | { kind: 'programme'; programme: PanelProgramme }`: every programme of the group, its boxes in today's order (tree card order through `boxOrder`, which calls `programmeOrder`), then each passed row, stable-sorted by `programmeOrder` over `{ state, lastMoveAt }`. `boxes` keeps the led ones; `count` = `programmes.length + sessions.length`. A second or orphan row draws no row, so by the one needs rule it never needs you: it goes to Programmes.
- Decision 9 is not taken (call 5812): the Status view's box states stay `fleetBoxes`' (G3's gone-box rule: a gone box reads only its coordinator's ask, its asking worker a lone row in Needs you). With no `others` the answer is 50be0297e0's, field for field, plus the new `programmes` field (its boxes only): the existing Status cases stay unchanged and pin it, and the four pinned Status cases and the recorded mutant stay as they are.
- The cases are model-only (the drawn case of a programme entry is Task 6's, after `BoxKicker` exists).
- [ ] **Step 0: Read the claims; claim** `statusGroups.ts`, `programmePanel.ts`, `programme-panel.test.ts`, `status-groups.test.ts`.
- [ ] **Step 1: Write the failing cases:** `an orphaned programme is in Programmes` (its place by `programmeOrder`); `a second programme is in Programmes`; `an orphan whose worker asks stays in Programmes, its worker a lone row in Needs you`; `two boxes with no known move keep card order` in `programmes`; `every asking row shows once under the Status view's Needs you` (the property case of Task 4, over the Status view's draws). Run: FAIL.
- [ ] **Step 2: Implement.** Run the Status suites, `test/programme-panel.test.ts`, `test/instrument-list.test.tsx`, `test/w7-bucket-orders.test.ts`: PASS, every existing case unchanged.
- [ ] **Step 3: Commit** `feat(fleet): the Status view draws every open programme, orphaned and second ones too`.

### Task 5: The fleet screen holds the board's programmes read

**Files** (as built; fix round 1, A2: the read moved to `screens/` so that no `fleet/` file imports from `screens/`, ARCH-05):
- Create: `pwa/src/fleet/FleetProgrammes.tsx` (the contexts and their readers only)
- Create: `pwa/src/screens/FleetProgrammesRead.tsx` (the read)
- Modify: `pwa/src/screens/usePrograms.ts` (`CardProgramme` moves to `pwa/src/fleet/programmePanel.ts` and is re-exported here, so every importer keeps working)
- Test: `pwa/test/fleet-programmes-read.test.tsx`

**Interfaces** (as built):
- Produces in `FleetProgrammes.tsx`: `export function FleetProgrammesProvider({ answer, cards, children })`, pure: it provides the programmes answer in one context and the open cards in another (not the fleet chrome's value), so a new answer re-renders only the readers of a programme, never the list; `export function useFleetProgramme(slug: string): ProgrammeRow | undefined` (undefined outside a provider, with no answer, or with no row for the slug); and `export function useFleetProgrammeCards(): readonly CardProgramme[] | undefined` (undefined outside a provider, which the list reads as no cards).
- Produces in `screens/FleetProgrammesRead.tsx`: `export function FleetProgrammesRead({ store, read?, children })`, which calls `usePrograms({ read, live: <the runs frame's active runs>, seen: <runs heard> })` once and `openCards(<active runs>, null)` (memoised on the active runs), and renders `FleetProgrammesProvider`.
- `FleetProgrammesRead` is mounted ONCE, by `FleetScreen` (`pwa/src/screens/FleetScreen.tsx`) around the list it draws (`FleetCards`, or the skin's `FleetList`, which in Instrument's project mode draws `FleetCards` inside it), so each skin and mode makes one read per run-state change, never one per programme (Task 6).
- The console's other holders of that read stay as they are: the Runs board (`RunsScreen`) and the Programme screen (`ProgrammeRuns`). With one of them on screen beside the list, the console reads `GET /api/programmes` twice per change (named in the task note; sharing one holder is a follow-up).
- [ ] **Step 1: Write the failing cases** with a stubbed reader: one read on mount; a frame that moves no run's state → no read; a run's state change → one read; a failed read after a good one keeps the good rows; outside a provider `useFleetProgramme` answers undefined; a leaf reading one slug re-renders on a new answer while a sibling does not (render counts). Run: FAIL.
- [ ] **Step 2: Implement.** Run the file and `test/fleet-screen.test.tsx`, `test/fleet-list-memo.test.tsx`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): the fleet list reads the board's programmes once`.

### Task 6: Draw it — the box kicker, the shared row renderer, and Refined's list

**Files:**
- Modify: `pwa/src/fleet/ProgrammeBox.tsx`, `pwa/src/fleet/programmeBox.css`
- Create: `pwa/src/fleet/cardRows.tsx` (moved from `ProjectCard.tsx`)
- Modify: `pwa/src/fleet/ProjectCard.tsx`, `pwa/src/fleet/FleetCards.tsx`, `pwa/src/fleet/foldState.ts`, `pwa/src/fleet/rollup.ts` (`noSessionsTitle`), `pwa/src/skins/instrument/FleetTable.tsx`, `pwa/src/screens/FleetScreen.tsx` (mount the read)
- The list's lead styles (`.fleet-lead*`, `.fleet-lone*`) go in `pwa/src/fleet/programmeBox.css`, which `FleetCards` imports, not in `fleet.css` (as built; fix round 1, A5): `fleet.css` is at its growth cap, and a stylesheet of their own would join the contrast audit's closed list of app sheets. They declare no colour.
- Test: `pwa/test/fleet-programme-lead.test.tsx`, `pwa/test/programme-box-card.test.tsx`

**Interfaces:**
- Produces: `cardRows.tsx` exports `cardRows(ctx: CardRowsContext): CardRows`, with `CardRowsContext` the values `ProjectCard`'s `line`, `rowBody`, `nested`, `summaryLine`, `abroadLine` close over today (project, runs, live sessions, coordOf, frameSeen, roster, poolOf, selectedId, onOpen, onActions, onToggleChildren, nowMs) and `CardRows` those five drawers plus `PendingSpawn`. A move: `ProjectCard` calls it, and its suites pass unchanged in that commit.
- Produces: `BoxKicker({ facts: ProgrammeKickerFacts, state, except })`, the kicker `ProgrammeBox` draws today (title door, hue, waiting chip, Spec link, stall word), now with `BoxProgress` (a leaf reading `useFleetProgramme(slug)` through `programmeProgress(row, facts.frame)`, so the card's memo holds) and a `.pg-repos` line (`reposWords(facts.repos, except)`), and the coordinator words when `facts.coordinatorWords` is set. `ProgrammeBox` draws it from its view's facts; a second or orphan programme draws it alone. `.pg-project` keeps its class and meaning.
- Produces: `FleetCards({ selectedId, onOpen, lead = 'programmes' })`; `FleetTable`'s project mode passes `lead="projects"`; its Status mode draws `StatusViewGroup.programmes`, a `programme` entry through `BoxKicker`.
- Produces in `foldState.ts`: `PROGRAMMES_FOLD_KEY = '::programmes'` (presence means closed; the group starts open) and `NO_PROGRAMME_FOLD_KEY = '::no-programme'` (presence means open; the group starts closed). Neither can name a project (no project name starts with `:`).
- Produces: `noSessionsTitle(quiet, held, other = false)`, `other` writing `N projects with no other sessions`.

Layout (Refined, `lead === 'programmes'` and `programmePanel(...).lead === 'programmes'`): three sections in this DOM order, each a `section.fleet-lead` with a `BareRow.fleet-lead-head` (chevron, label, ` · count`):
1. **Needs you** (`statusGroupLabel('attention')`): its programmes, then the `needsLone` rows (each with its project named), drawn when it has either, held open (`aria-disabled`, the sr-only words Instrument's held head uses).
2. **Programmes** (`statusGroupLabel('programmes')`), drawn when it has one, open unless `PROGRAMMES_FOLD_KEY` is stored. Closed, it draws `programmesKept` only; its count stays the whole group's.
3. **Not in a programme** (`restCount`), closed unless `NO_PROGRAMME_FOLD_KEY` is stored or `restHeld`; its body is today's cards over `rest` (`splitNoSessions` over `rest`, the no-sessions section inside it with `other = true`).

A led programme is a `ProgrammeBox` drawn with `cardRows` over its `treeCard` (runs = the card's runs and claimed runs), its tray `trayOf(rows, coordinatorId)`, its `abroad` from the panel. With `lead === 'projects'` from either source the list is today's, unchanged. The view hold (`useHoldView`) key gains one segment, `|#lead:` then each section's open state and each programme's slug and drawn row count; with `lead === 'projects'` the key is today's, byte for byte.

Keyboard order is the DOM order: each group head, then per programme its title door, waiting chip, Spec link, the coordinator row's controls, its tray rows and footer toggle; the lone asking rows; then the quiet group's head, its cards in tree order, the no-sessions toggle. No tab index or roving focus is added.

- [ ] **Step 0: Read the claims; claim** the files above.
- [ ] **Step 1: Move the row renderer** into `cardRows.tsx`; run `test/project-card.test.tsx`, `test/programme-box-card.test.tsx`, `test/fleet-rollup-render.test.tsx`, `test/fleet-list-memo.test.tsx`: PASS unchanged. Commit `refactor(fleet): the card's row renderer in a module of its own`.
- [ ] **Step 2: Write the failing kicker cases** in `programme-box-card.test.tsx`: under a provider whose answer has `billing` at 3 done of 8, the kicker reads `3 of 8 waves done` and the bar's width is `38%`; outside a provider it reads `3/6 waves` as today; the repos line reads `project-a · project-b` in the panel and `project-b` on `project-a`'s own card; a second programme's kicker names its coordinator and lead; an orphan's reads `coordinator gone` only with the server's verdict. Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): the box kicker reads the board's progress and names its repositories`.
- [ ] **Step 3: Write the failing list cases** in `fleet-programme-lead.test.tsx` (Refined `FleetScreen` over `fleetFixture.ts`): `no programme: today's cards, byte for byte` (the list's markup equals the `lead="projects"` render); `group order`; `stalled is a programme, not Needs you`; `a stalled programme shows through a closed Programmes fold`; `an asking row is in Needs you`; `a far worker is drawn once`; `an orphaned programme has a row`; `the quiet group starts closed and remembers`; `the open session holds the quiet group open` (a rest row, and a row in a rest card's Released fold); `the view hold` (as built, fix round 1, A6: the hold, `useHoldView`, is scroll anchoring keyed on what the list draws and never freezes order; its key gains one `|#lead:` segment naming each section's open state and each drawn programme's slug and row count, and equals today's with `lead === 'projects'`); `Instrument project mode stays by project`; `one programmes read in each skin and mode` (a stubbed reader counts one call on mount for Refined, Instrument Status mode and Instrument project mode); `keyboard order` (the focusable elements in document order match the list above). Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): Refined's list leads with programmes (left-panel-programme-first)`.
- [ ] **Step 4: Run the whole pwa suite** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`. A case whose fixture has an open run may now find its programme above the cards in Refined: update each such case to the new place in its own commit, naming the cases and why; any other red is a defect to fix.

### Task 7: Browser cases, both skins, phone and desk

**Files:**
- Create: `pwa/browser/fleet-programme-lead.browser.test.ts`
- Modify (only where Task 6 moved Refined's boxes): `pwa/browser/programme-box.browser.test.ts`

- [ ] **Step 0: Read the claims; claim** the two files.
- [ ] **Step 1: Write the cases** over the production build (`serveDist`, `openApp`), a fixture of `billing` (coordinator on `project-a`, a worker on `project-b` that asks), `search-index` (its newest open run carrying the server's `coordinatorGone: true`, stalled past the quiet time), `port-api` (declared 8 waves, 6 done) and `docs-sweep` (the `port-api` coordinator's second programme), a plain session on `project-c`, and `/api/programmes` answering those rows. Refined and Instrument (Status mode, its default), each at 390 and 1280: the groups in order; the bar drawn at its share; no sideways scroll; the kicker inside its box; group heads at the 44 px tap floor under a coarse pointer; the quiet group closed and its toggle opening today's cards. With `CCRC_SHOTS` set, one picture per skin and width, outside the work tree.
- [ ] **Step 2: Run** `CCRC_CHROME=<chrome> ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-programme-lead.browser.test.ts browser/programme-box.browser.test.ts browser/instrument-desk.browser.test.ts browser/fleet-empty-projects.browser.test.ts`: PASS.
- [ ] **Step 3: Commit** `test(fleet): the programme-led list in a real Chrome, both skins, phone and desk`.

### Task 8: Mutation proofs, the task note, one push, one draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/left-panel-programme-first.md`

- [ ] **Step 1: Run the mutants** with `mutation-run.py`, each named case red:
  - Needs you takes stalled programmes → `stalled is a programme, not Needs you`; the stalled arm of `programmesKept` removed → `kept through a closed fold` and `a stalled programme shows through a closed Programmes fold`; its open-session arm removed → `kept through a closed fold`.
  - the `lead === 'projects'` guard removed → `no programme: today's cards, byte for byte`; the quiet group's default flipped to open → `the quiet group starts closed and remembers`; project mode given `lead="programmes"` → `Instrument project mode stays by project`.
  - a gone head's subtree left in the rest → `a dead coordinator's spawn goes with its head`; the panel's led state read from `fleetBoxes` (the coordinator only, for a gone head) → `a dead coordinator's asking worker makes its programme need you`; an asking worker counted both in a programme and in `needsLone` → `every asking row shows once under Needs you`; `footerWords` back on `b.children` → `the footer counts far members`; `boxOrder` not calling `programmeOrder`'s input-order tie (a title tie added) → `equal programmes keep input order` and `two boxes with no known move keep card order`; the no-box kicker's move dropped → `the no-box kicker's move`; far members drawn for a dead head → `a far worker of a dead head stays in the rest`.
  - the rest cards' fact rebuild dropped → `a card emptied by the panel goes to the no-sessions section` and `a card whose asking row moved is not held`; each abroad subtraction dropped (a live head's, a dead head's) → `a far worker of a live head is drawn once`, `a dead head's far run is drawn once`.
  - the orphan kind dropped → `an orphaned programme has a row` (both skins); the second kind dropped → `a second programme has a row`; a needs arm added for rows a programme does not draw → `a second or orphan programme needs nothing by itself`.
  - "coordinator gone" for any missing coordinator → `a missing coordinator is not gone`; the server verdict ignored → `a server verdict of gone reads gone`.
  - the needs-lone lift removed → `an asking plain row is in Needs you`; `restHeld` ignored → `the open session holds the quiet group open`; its Released and Archived arms dropped → `restHeld`.
  - `programmeOrder`'s known-before-unknown or title tie removed → `programme order`.
  - the row arm of `programmeProgress` removed → `row: 3 of 8 waves done`; the ending check removed → `ended row: frame waves`; the empty-row check removed → `empty row: frame waves`; the clamp removed → `the clamp`; the repos order reversed → the repos case; the provider's standing key replaced by a constant → the re-read case; a second provider mounted by `FleetCards` → `one programmes read in each skin and mode`.
- [ ] **Step 2: Write the task note:** what was built, the rulings (calls 5802, 5803, 5809, 5810, 5812), every departure with its reason, the red and green evidence of each case, the mutants, the pictures' paths in words, the change to how Refined draws a dead coordinator's workers, any process slip in the build (a tree edit not made through the file tools), and the read's other holders (the Runs board and the Programme screen).
- [ ] **Step 3: Run the guards that read the browser folder and the whole tree** (`test/typecheck-tests`, pwa `tsc --noEmit`, the ui `themes:check` if a token moved), then push once and open one draft PR from `ws/polish-left-panel-250` naming the ticket in words, no issue cited.

### Fix round 1 (review run 6131 at `dd0c68c782`; calls 5885 and 5886)

**F1, a programme stalls at its own threshold.** A second programme, and an orphan whose runs have no claimant, take their
state from `motionState(card.row.lastMoveAt, clock.now, …)`, but the clock wakes only at the roll's boundaries and at each
claimant's box boundary (`nextStallBoundary`: per claimant, the newest move over all its runs, runs with no claimant
skipped). A second programme older than its lead, and a claimant-less orphan, cross their threshold with no wake, read
moving, and a closed Programmes fold hides them. The design:
- `pwa/src/fleet/programmeBoxes.ts` gains `nextProgrammeStallBoundary(runs, lastMoveOf, now, quietMs, paused): number | null`:
  per open programme (the runs grouped by `program`, runs with no claimant included), its last move (the newest
  `lastMoveOf` over its runs, which is what the fleet's cards read as `row.lastMoveAt`: `openCards(<active runs>, null)`
  takes the newest `runLastMove` over the programme's open runs) plus `quietMs`, the earliest still ahead of `now`; `null`
  with no threshold, under the operator's pause, or with none ahead.
- `nextStallBoundary` is unchanged, so every box keeps its wake. Its outputs are characterized first (a case pinning
  today's answers over boxes, claimant-less runs and a coordinator's two programmes), green on the old code.
- `useRollupClock` takes the earliest of the three boundaries: the roll's, the boxes', and the programmes'. `useBoxClock`
  is unchanged: its `boxNow` keys on `roll.next`, which now also moves at a programme's boundary.
- Cases: the boundary function (a second programme older than its lead; a claimant-less orphan; paused; no quiet time;
  past boundaries); and in the list, with fake timers and a closed Programmes fold, a second programme crossing its
  threshold while its lead keeps moving, and a claimant-less orphan crossing its own, each then drawn through the closed
  fold. Each goes red when the programme boundary is dropped from the clock.

**F2, the never-hide rule binds Instrument's Status view (call 5885).** `pwa/src/fleet/statusGroups.ts` gains
`statusKept(entries: readonly StatusProgramme[], kept: readonly PanelProgramme[]): StatusProgramme[]`: a box entry is kept
when a led programme in `kept` is that box's (same coordinator); a second or orphan entry when it is one of `kept`.
`FleetTable` draws, for a closed Programmes group, `statusKept(group.programmes, panel.programmesKept)` (the panel it
already runs, with the open session). Cases: a closed Status Programmes group still draws a stalled box, a stalled orphan
and a programme drawing the open session, and draws nothing else; the mutant (a closed group draws nothing) turns them
red.

**Minor.** A1: an older-server case with open runs (runs without `lastMoveAt` or `coordinatorGone`), drawn programme-led
from the runs frame. A3: the list's "Not in a programme" calls `NO_PROGRAMME_WORD` (`ledgers/ledgerWords.ts`), and this
wave's two held-open words are constants in `pwa/src/fleet/rollup.ts` that `FleetCards` and `FleetTable` call; the copy in
`ProjectCardHead.tsx`, which predates this wave and is outside its files, stays. A9: a released coordinator joins the
presence cases' coordinator kinds. The progress docstring names the plan's four no-bar conditions only, and a case pins a
landed row with zero done of eight as a 0% bar.

## Decisions (revision 4, after calls 5802, 5803, 5809, 5810 and 5812)

Built so far: Task 1 (`50be0297e0`), Task 3 (`82047f03d7`), Task 5 (`5ca769ff54`), Task 2 (`2068dc59f7`).

1. **A row per programme** (changed by call 5803), from `openCards`: led by a live or dead coordinator's box, a coordinator's second programme, or an orphan with no box; in both skins (call 5810).
2. **The bar and count read the board's programmes read** (changed by call 5803): `usePrograms` once per fleet screen, mounted by `FleetScreen`, in a context of its own; no per-programme read, no server field. Waves done of declared waves; the frame's waves before the read lands.
3. **Stalled programmes rank first in Programmes**, never in Needs you (accepted); a departure from the spec's sketch, D-9831, naming call 5802. A stored Programmes fold never hides one (`programmesKept`).
4. **Instrument's Status view draws every open programme** (changed by call 5810): its Needs you and Programmes groups take the panel's orphaned and second programmes beside its boxes (Task 4b). Its Project mode stays by repository.
5. **A fleet with no open programme draws today's list unchanged** (accepted).
6. **A row in no programme that asks the operator is drawn in Needs you** (changed by call 5803), as the Status view does.
7. **The no-sessions section inside the quiet group is titled "N projects with no other sessions"** (accepted).
8. **The open session holds the quiet group open**, wherever in the rest it is; the repositories line keeps the box's own project (call 5803).
9. **One needs rule for every programme, by what it draws** (call 5812, replacing revision 3's decision 9, which is not taken): a programme needs you when a row it draws asks; no bound-session arm, so no ask is counted twice in Needs you. The Status view keeps G3's gone-box rule (review 1177): its gone box reads only its coordinator's ask, and its asking worker is a lone row in Needs you.

## Deviations found

- **D-9831**: a stalled programme ranks first in Programmes, never in Needs you (decision 3, call 5802). The spec's sketch put a stalled programme in Needs you; a stall is not a question to the operator, so it ranks first in Programmes instead, and a stored Programmes fold never hides one (`programmesKept`), in either skin (fix round 1, call 5885).
- **D-9833**: the waves readout reads waves done of declared waves from the programmes read (`GET /api/programmes`), not the programme's plan (call 5886). Completion plan Task 6q asks the bar and the count to read "the programme's plan and runs", and the spec asks for done against planned from the plan and a count of what has landed. This wave reads no plan, for the reason call 5803 gives (no per-programme read; the console already fetches the programmes read): so there is no count of what has landed, and a programme with no declared total gets a count and no bar. It narrows Task 6q.
