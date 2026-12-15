# The Left Panel Led by Programmes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The fleet list leads with programmes, repositories inside them, and answers at a glance which coordinators need the operator, which programmes are stalled, how close each is to done and how much it has done (desktop-polish completion plan Task 6q, ticket `left-panel-programme-first`).

**Architecture:** One new pure model, `programmePanel` (L1), composes what already exists. The rows are the board's: one per open programme, from `openCards` (the owner the Runs board already uses). Placement stays `fleetTree`'s (unchanged): the panel takes the WHOLE tree and only lifts whole subtrees out of it into a programme, so every row left behind keeps the card and the parent the full tree gives it. The box-and-members step Instrument's Status view runs is lifted out of `statusView` into `fleetBoxes`, so both skins read one derivation of a coordinator's members. The bar and the count read the one fleet-wide programmes read the board owns (`usePrograms`, `GET /api/programmes`: waves done, current wave, wave count), held by the fleet list in a context of its own, outside the chrome's memoised value; before it lands, or from an older server, they keep the waves the box shows today. No server change, no change to `pwa/src/lib/api.ts`.

**Tech Stack:** TypeScript, React, the PWA's vitest (jsdom) suites, the Chrome browser suite (`vitest.browser.config.ts`), `@overlord/ui` primitives.

**Spec:** `docs/superpowers/specs/2026-11-29-session-overview-card-design.md` §2.6 "The left panel, next"; goal change 134 (the operator, 2026-11-30) in `docs/superpowers/programs/desktop-polish.md`; completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md` Task 6q; the ledger entry "2026-12-15: the closeout reconciliation begins". Rulings on this plan: coordinator calls 5802 and 5803 (revision 2).

## Global Constraints

- One model decides each row's card and parent for both skins (`fleetTree`, D-5527). Programmes become the top level through it and through the box model, never through a second placement rule: the panel moves whole subtrees of the full tree, and never runs `fleetTree` over part of the fleet.
- One row per open programme, from `openCards` (`pwa/src/screens/usePrograms.ts`), whatever its coordinator's state: alive, measured dead, archived, released or missing, and a coordinator's second programme too.
- A session with no programme renders where it does today: on its project card, now inside a quiet group. A row in no programme that asks the operator is drawn in Needs you, as the Status view already draws it.
- The bar and the count read the programmes read the board already owns (`usePrograms`). No new server field, no per-programme read, no edit to `pwa/src/lib/api.ts` (held under claim 11018), and no progress value in the fleet chrome's memoised value.
- Box hues (`fleetHues`), the stall words (`movementWords`, `motionState`) and the Needs-you meaning (`boxNeeds`, `operatorAsk`, `programmeWaitingCount`) keep their one definition; this plan extends them and copies none.
- A fold never hides an operator-facing row (the rollup's rule 5, D-6088), a stalled programme, or the session the operator has open.
- Pictures in this plan, the tests and the PR use neutral fixtures only: projects `project-a`, `project-b`, `project-c`, lane `lane-a`, programmes `billing`, `search-index`, `port-api`.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, with the package's own binary (`./node_modules/.bin/vitest run --maxWorkers=2 …`, `./node_modules/.bin/tsc …`), in the foreground; never a bare global runner.
- Each new rule gets a case that is red before the change, and a mutation proof (`mutation-run.py`, the coordinator references' tool) that removing the rule turns a named case red. Red and green evidence go in the task note.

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
 ┃   project-a
 ┃ ○ coordinator gone                         no move 2h 10m
 ┃ ⚙ port-api                                 ▓▓▓▓▓▓░░ 6 of 8 waves done
 ┃   project-b
 ┃ ● coord-p      working                     moved just now
 ┃ ⚙ docs-sweep                               2 waves done
 ┃   project-b · coordinated by coord-p, under port-api
▸ Not in a programme · 1
```

Opened, the quiet group holds today's project cards with only the rows no programme draws, then the existing "projects with no sessions" disclosure. A phone draws the same order in one column; the kicker wraps (title and chip, then the bar and its words, then the repositories).

Instrument keeps its Status view's groups (Needs you, Programmes, then the buckets over rows in no programme), which already lead with programmes; its boxes gain the same bar, words and repositories. Its Project mode keeps today's cards by repository, as an explicit choice.

## What each row reads

| Fact | Question | Read from (already fetched) | Rule |
|---|---|---|---|
| Which programmes have a row | 1, 2 | `openCards(runs, null)` over the live runs frame: one per programme with an open run | Task 4 |
| Group (Needs you / Programmes) | 1 | the programme's state: a led programme's box state (`boxState` over `boxNeeds`, `operatorAsk`); otherwise needs when `programmeWaitingCount` > 0 or one of its workers asks, else `motionState` | Task 4 |
| Order within a group | 1, 2 | `boxOrder`'s ranks: needs, stalled, moving and paused; longest quiet first | unchanged ranks |
| Stall word | 2 | `movementWords` over the move, `stallQuietMs`, the coord pause (`useBoxClock`) | unchanged |
| Waiting chip | 1 | `programmeWaitingCount` over the `waiting` frame | unchanged |
| Bar and count | 3, 4 | the programme's `ProgrammeRow` in `usePrograms`' answer: `waves.done` of `waveOf`; else the frame's waves (`progressWords`) | Task 2 |
| Repositories | — | the programme's open runs' `project`, the box's own project first | Task 3 |
| Coordinator and workers | 1 | `fleetBoxes` members and the head's subtree in the full tree, folded by the rollup's worker fold | Task 4, Task 6 |

## Review Focus

- A fleet with no open programme (most installs) must draw exactly today's list: no group heads, no quiet group (Task 6, case `no programme: today's cards, byte for byte`).
- Every row of the full tree is drawn exactly once, and a row left in the quiet group keeps the card, depth and parent the full tree gives it (Task 4, property case `the panel partitions the full tree`), including a dead coordinator's pending spawn (`a dead coordinator's spawn goes with its head`).
- A programme whose coordinator is gone, archived, released or missing, and a coordinator's second programme, has a row, ranked by its own stall (Task 4, `an orphaned programme has a row`, `a second programme has a row`).
- A stored fold never hides a stalled programme, an asking row or the open session (Task 6, `a stalled programme shows through a closed Programmes fold`, `an asking row is in Needs you`, `the open session holds the quiet group open`).
- A programmes read that has not landed, fails, comes from an older server, or answers an ending for a programme the frame still holds open must leave the waves readout as it is today, never a zero bar (Task 2, `no row: frame waves`, `ended row: frame waves`).

---

### Task 1: Lift the box-and-members step out of `statusView` (`fleetBoxes`)

A move, characterization first. Today's Status view behaviour is the pin: `test/status-groups.test.ts` and `test/status-programmes.test.tsx` stay green unchanged through the move commit. (Go given in call 5803; building.)

**Files:**
- Create: `pwa/src/fleet/programmePanel.ts`
- Modify: `pwa/src/fleet/statusGroups.ts` (`statusView` calls `fleetBoxes`)
- Test: `pwa/test/programme-panel.test.ts`

**Interfaces:**
- Produces, in `programmePanel.ts`:
  ```ts
  export interface BoxMember { readonly session: FleetSession; readonly hue: ProgHue | undefined }
  export interface FleetBox {
    readonly view: ProgrammeBoxView; readonly state: BoxState; readonly project: string;
    /** Every member: its children on its own card, then its far workers, each in its card's order. Empty for a gone box. */
    readonly members: readonly BoxMember[];
    readonly gone: boolean;
  }
  export function fleetBoxes(
    tree: readonly FleetTreeGroup[], coordOf: (id: string) => FleetSession | null, frameSeen: boolean, clock: BoxClock,
  ): { readonly boxes: readonly FleetBox[]; readonly drawn: ReadonlySet<string> }
  ```
  `boxes` in `boxOrder`; `drawn` is every head and every member id. `BoxClock` and `NO_CLOCK` move here from `statusGroups.ts` and are re-exported there, so no importer changes.

- [ ] **Step 1: Run the two Status view suites on the unchanged tree and record the counts.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/status-groups.test.ts test/status-programmes.test.tsx` — PASS.
- [ ] **Step 2: Write `fleetBoxes` cases** in `programme-panel.test.ts` over a fixture built with `fleetTree`: a box's members are its own-card children then its far workers in card order; a gone box (its coordinator's presence `dead`) has `members: []` and its workers are not in `drawn`; `drawn` holds every head; a coordinator that claims no open run has no box; boxes in `boxOrder`. Run: FAIL (`fleetBoxes` is not exported).
- [ ] **Step 3: Move the computation** (the `cards`, `heads`, `gone`, `members` and state lines of `statusView`) into `fleetBoxes` unchanged; `statusView` keeps only its tray filter (`operatorAsk` or selected) and its groups. Run Step 1's command and the new file: PASS, counts equal.
- [ ] **Step 4: Commit** `refactor(fleet): lift the box-and-members step out of the Status view (left-panel-programme-first)`.

### Task 2: Progress from the programmes read (`programmeProgress`)

Revised by call 5802: no plan read. The count and the bar read the board's own programmes read; the Work map's words are not touched.

**Files:**
- Modify: `pwa/src/fleet/programmeBoxes.ts` (beside `progressWords`)
- Test: `pwa/test/programme-box.test.ts`

**Interfaces:**
- Produces: `export function programmeProgress(row: ProgrammeRow | undefined, frame: ProgrammeBoxView['progress']): { text: string; share: number | null } | null` in `programmeBoxes.ts`.
  - `row` present, `row.ending === null`, `row.waveOf > 0`: `text = '<done> of <waveOf> waves done'` (`1 of 8 waves done` singular-safe: the noun stays `waves`, as `progressWords` writes it), `share = min(1, waves.done / waveOf)`; with `waves.failed > 0` the text adds ` · <failed> failed`.
  - `row` present, `ending === null`, no `waveOf`, `waves.done > 0`: `text = '<done> waves done'` (`1 wave done` for one), `share = null`.
  - Otherwise (`row` undefined: not landed, failed, older server, or the read has no row for the slug; an ending set while the frame holds an open run; no declared total and nothing done): `progressWords(frame)` unchanged.
  - The row is the ANSWER's row for the slug (`answer.programmes`), never `openCards`' derived stand-in, whose `done` reads zero for unknown.

- [ ] **Step 1: Write the failing cases:** `row: 3 of 8 waves done` (`waves.done = 3`, `waveOf = 8` → text `3 of 8 waves done`, share 0.375); `row with a failure` (`· 1 failed`); `the clamp` (`done = 9`, `waveOf = 8` → share 1); `row, no total` (`done = 2` → `2 waves done`, share null; `done = 1` → `1 wave done`); `no row: frame waves` (row undefined, frame `{wave: 3, waveOf: 6}` → `3/6 waves`, 0.5); `ended row: frame waves` (ending set → `3/6 waves`); `empty row: frame waves` (no `waveOf`, `done = 0` → frame words); `no row, no wave: null`. Run: FAIL.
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
- Produces: `export const reposWords = (repos: readonly string[], except: string | null): string | null` — the repositories less `except`, joined by ` · `; null when none is left. The panel passes `except = null` (it keeps the box's own project, call 5803); the Status view and a box drawn on its own project card pass that card's project, which their kicker already names.

- [ ] **Step 1: Write the failing cases:** a box on `project-a` claiming runs in `project-b` and `project-a` → `['project-a', 'project-b']`; a box whose runs are all in `project-c` → `['project-c']`; `reposOf` of runs in `project-c`, `project-b` with `first = null` → `['project-b', 'project-c']`; `reposWords(['project-a','project-b'], 'project-a')` → `'project-b'`; `reposWords(['project-a'], 'project-a')` → null; `reposWords(['project-a','project-b'], null)` → `'project-a · project-b'`. Run: FAIL.
- [ ] **Step 2: Implement.** Run `test/programme-box.test.ts`, `test/programme-box-card.test.tsx`, `test/status-*.test.ts*`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): a programme box names the repositories its runs work in`.

### Task 4: The panel model (`programmePanel`)

**Files:**
- Modify: `pwa/src/fleet/programmePanel.ts`
- Modify: `pwa/src/fleet/rollup.ts` (export the worker fold)
- Test: `pwa/test/programme-panel.test.ts`

**Interfaces:**
- Consumes: `fleetBoxes` (Task 1), `fleetTree`'s full tree, `CardProgramme` (type only, from `usePrograms.ts`; the caller runs `openCards`), `motionState`, `boxOrder`'s ranks, `operatorAsk`, `RollupPrefs`.
- Produces: `rollup.ts` exports `foldChildren` (unchanged body) as `export function foldRows(rows: readonly FleetRow[], open: ReadonlySet<string>, selectedId: string | null): RolledRow[]`; `rollupCard` calls it.
- Produces, in `programmePanel.ts`:
  ```ts
  export type PanelProgrammeKind = 'led' | 'second' | 'orphan';
  export interface PanelProgramme {
    readonly card: CardProgramme;            // the board's card: slug, title, open runs
    readonly kind: PanelProgrammeKind;
    /** led: the box whose lead programme this is. second: the box that leads another of its coordinator's programmes. orphan: null. */
    readonly box: FleetBox | null;
    readonly state: BoxState;
    /** The head's card in the full tree (led only): the row renderer's context. */
    readonly treeCard: FleetTreeGroup | null;
    /** led: the head's row, its whole subtree on its card (sessions and spawns), then its far members, folded by `foldRows`. Else []. */
    readonly rows: readonly RolledRow[];
    /** led: `box.view.abroad` less every run whose worker is drawn in `rows`. Else []. */
    readonly abroad: readonly RunSummary[];
    readonly repos: readonly string[];       // reposOf(card.open, box?.project ?? null)
  }
  export interface PanelLone { readonly project: string; readonly rows: readonly FleetRow[] } // an asking rest row and its subtree
  export interface ProgrammePanel {
    /** 'projects' when no open programme: the list is today's, unchanged. */
    readonly lead: 'programmes' | 'projects';
    readonly needs: readonly PanelProgramme[];
    /** Rows in no programme that ask the operator, each with its subtree, in the tree's order (decision 6, call 5802). */
    readonly needsLone: readonly PanelLone[];
    readonly programmes: readonly PanelProgramme[];
    /** The full tree less every subtree drawn above. Every row keeps its card, depth and parent. */
    readonly rest: readonly FleetTreeGroup[];
    readonly restCount: number;                // the rest's live rows at depth 0
    /** The open session is in the rest: the quiet group is held open. */
    readonly restHeld: boolean;
  }
  export function programmePanel(
    cards: readonly CardProgramme[], tree: readonly FleetTreeGroup[], boxes: ReturnType<typeof fleetBoxes>,
    waiting: (slug: string) => number, clock: BoxClock, prefs: RollupPrefs, selectedId: string | null,
  ): ProgrammePanel
  ```
- The rules, each with its case:
  - **Kind.** A programme is `led` when a box's lead slug (`box.view.slug`) is it; `second` when a box claims one of its open runs and leads another (`box.view.more > 0`); else `orphan` (no box: the coordinator is archived, released or missing). A gone box (measured dead) still leads its programme: `led`, its head drawn.
  - **What a led programme draws.** The head's row and its whole subtree on its card in the FULL tree (its depth-1 rows, sessions and spawns, in the tree's order), then, for a live box only, its far members (`box.members` not on its card). A gone box draws its head and its subtree on its card, and no far rows: its far workers stay in the rest with the orphan marker. This is the change to how Refined draws a dead coordinator's workers (named in the task note): today they sit on the head's project card under the head; now they sit under the head in its programme's row, with the same orphan marker.
  - **Second and orphan programmes draw no session row**: a second programme's kicker names its coordinator and the programme it is drawn under; an orphan's names `coordinator gone`; their workers stay where the tree puts them.
  - **State.** led: `box.state`. Otherwise `needs` when `waiting(slug) > 0` or a session bound to one of its open runs asks (`operatorAsk`), else `motionState(card.row.lastMoveAt, clock.now, clock.quietMs, clock.paused)`. Ordered by `boxOrder`'s ranks, then the longest quiet first; ties by title.
  - **Needs-lone.** A rest row at depth 0 that asks the operator is lifted with its subtree into `needsLone`; a depth-1 rest row that asks is lifted alone (its parent stays). The Status view draws the same rows in its Needs you group.
  - **Rest.** The full tree, each card's `rows` less every lifted row; a card's `abroad` less runs a live drawn head claims; a card left with no live row goes, as `splitNoSessions` decides today, to the no-sessions section (hence decision 7's title). `fleetTree` is never re-run.
- [ ] **Step 1: Write the failing cases** over full-tree fixtures:
  - `no programme: lead projects` — no open run: `lead === 'projects'`, `rest` deep-equals the tree.
  - `the panel partitions the full tree` — a property case over a generated fleet (several coordinators alive, dead and missing; workers here and far; pending spawns; asking rows; plain rows): every row of the tree is drawn exactly once across `needs`, `programmes`, `needsLone` and `rest`, and every rest row has the card, depth and parent (the row above it at depth 0) the full tree gives it.
  - `a dead coordinator's spawn goes with its head` — a dead head with a pending spawn on its card: the spawn is in its programme's `rows` under the head, not lost and not in the rest.
  - `a far worker of a live head is drawn once`; `a far worker of a dead head stays in the rest`.
  - `an orphaned programme has a row` — runs claimed by a coordinator that is no row: `kind 'orphan'`, ranked stalled first when quiet past the threshold, its workers in the rest.
  - `a second programme has a row` — one coordinator claims `billing` (3 runs) and `docs-sweep` (1 run): `billing` is `led` with the head, `docs-sweep` is `second` with `box` set and no rows.
  - `needs and programmes split by state`; `stalled is a programme, not Needs you`.
  - `an asking plain row is in Needs you` — lifted into `needsLone`, gone from its rest card, and its card stays for its other rows.
  - `a session abroad` — a plain session working away from its home card stays where the tree puts it.
  - `the tray folds as a card's does` — four workers fold into one summary unless `prefs.openChildren` names the head; an asking worker stays drawn.
  - `restHeld` true exactly when `selectedId` is a rest row.
  Run: FAIL.
- [ ] **Step 2: Implement.** Run: PASS, and `test/fleetTree.test.ts`, `test/fleet-rollup-render.test.tsx`, `test/status-*.test.ts*` PASS.
- [ ] **Step 3: Commit** `feat(fleet): the panel model, one row per programme over the one fleet tree`.

### Task 5: The fleet list holds the board's programmes read

**Files:**
- Create: `pwa/src/fleet/FleetProgrammes.tsx`
- Test: `pwa/test/fleet-programmes-read.test.tsx`

**Interfaces:**
- Produces: `export function FleetProgrammesProvider({ store, read?, children })`, which calls `usePrograms({ read, live: <the runs frame's active runs>, seen: <runs heard> })` once and provides its `answer` in a context of its own (not the fleet chrome's value); and `export function useFleetProgramme(slug: string): ProgrammeRow | undefined` (undefined outside a provider, with no answer, or with no row for the slug).
- The list mounts the provider once around itself (Task 6), so one read per run-state change, as the Runs board makes, never one per programme. The Runs board keeps its own `usePrograms`; when both are on screen the console reads `GET /api/programmes` twice per change (named in the task note; sharing the board's holder is a follow-up, not this wave).
- [ ] **Step 1: Write the failing cases** with a stubbed reader: one read on mount; a frame that moves no run's state → no read; a run's state change → one read; a failed read after a good one keeps the good rows; outside a provider `useFleetProgramme` answers undefined; a leaf reading one slug re-renders on a new answer while a sibling list row does not (render counts). Run: FAIL.
- [ ] **Step 2: Implement.** Run the file and `test/fleet-screen.test.tsx`, `test/fleet-list-memo.test.tsx`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): the fleet list reads the board's programmes once`.

### Task 6: Draw it — the box kicker, the shared row renderer, and Refined's list

**Files:**
- Modify: `pwa/src/fleet/ProgrammeBox.tsx`, `pwa/src/fleet/programmeBox.css`
- Create: `pwa/src/fleet/cardRows.tsx` (moved from `ProjectCard.tsx`)
- Modify: `pwa/src/fleet/ProjectCard.tsx`, `pwa/src/fleet/FleetCards.tsx`, `pwa/src/fleet/foldState.ts`, `pwa/src/fleet/rollup.ts` (`noSessionsTitle`), `pwa/src/fleet/fleet.css`, `pwa/src/skins/instrument/FleetTable.tsx`
- Test: `pwa/test/fleet-programme-lead.test.tsx`, `pwa/test/programme-box-card.test.tsx`

**Interfaces:**
- Produces: `cardRows.tsx` exports `cardRows(ctx: CardRowsContext): CardRows`, with `CardRowsContext` the values `ProjectCard`'s `line`, `rowBody`, `nested`, `summaryLine`, `abroadLine` close over today (project, runs, live sessions, coordOf, frameSeen, roster, poolOf, selectedId, onOpen, onActions, onToggleChildren, nowMs) and `CardRows` those five drawers plus `PendingSpawn`. A move: `ProjectCard` calls it, and its suites pass unchanged in that commit.
- Produces: `ProgrammeBox` draws `BoxProgress` (a leaf reading `useFleetProgramme(slug)` through `programmeProgress`, so the card's memo holds) in place of `progressWords`, and a `.pg-repos` line (`reposWords(repos, except)`; the panel passes `null`). `.pg-project` keeps its class and meaning. A second or orphan programme draws the same box kicker with no coordinator row: `coordinated by <coordinator>, under <lead title>` or `coordinator gone`.
- Produces: `FleetCards({ selectedId, onOpen, lead = 'programmes' })`; `FleetTable`'s project mode passes `lead="projects"`. Both mount `FleetProgrammesProvider` once.
- Produces in `foldState.ts`: `PROGRAMMES_FOLD_KEY = '::programmes'` (presence means closed; the group starts open) and `NO_PROGRAMME_FOLD_KEY = '::no-programme'` (presence means open; the group starts closed). Neither can name a project (no project name starts with `:`).
- Produces: `noSessionsTitle(quiet, held, other = false)`, `other` writing `N projects with no other sessions`.

Layout (Refined, `lead === 'programmes'` and `programmePanel(...).lead === 'programmes'`): three sections in this DOM order, each a `section.fleet-lead` with a `BareRow.fleet-lead-head` (chevron, label, ` · count`):
1. **Needs you** (`statusGroupLabel('attention')`): its programmes, then its lone asking rows (each with its project named), drawn when it has either, held open (`aria-disabled`, the sr-only words Instrument's held head uses).
2. **Programmes** (`statusGroupLabel('programmes')`), drawn when it has one, open unless `PROGRAMMES_FOLD_KEY` is stored. Closed, it still draws every stalled programme (a stored fold never hides one); its count stays the whole group's.
3. **Not in a programme** (`restCount`), closed unless `NO_PROGRAMME_FOLD_KEY` is stored or `restHeld`; its body is today's cards over `rest` (`splitNoSessions` over `rest`, the no-sessions section inside it with `other = true`).

A led programme is a `ProgrammeBox` drawn with `cardRows` over its `treeCard` (runs = the card's runs and claimed runs), its tray `trayOf(rows, coordinatorId)`, its `abroad` from the panel. With `lead === 'projects'` from either source the list is today's, unchanged. The view hold (`useHoldView`) key gains one segment, `|#lead:` then each section's open state and each programme's slug and drawn row count; with `lead === 'projects'` the key is today's, byte for byte.

Keyboard order is the DOM order: each group head, then per programme its title door, waiting chip, Spec link, the coordinator row's controls, its tray rows and footer toggle; the lone asking rows; then the quiet group's head, its cards in tree order, the no-sessions toggle. No tab index or roving focus is added.

- [ ] **Step 1: Move the row renderer** into `cardRows.tsx`; run `test/project-card.test.tsx`, `test/programme-box-card.test.tsx`, `test/fleet-rollup-render.test.tsx`, `test/fleet-list-memo.test.tsx`: PASS unchanged. Commit `refactor(fleet): the card's row renderer in a module of its own`.
- [ ] **Step 2: Write the failing kicker cases** in `programme-box-card.test.tsx`: under a provider whose answer has `billing` at 3 done of 8, the kicker reads `3 of 8 waves done` and the bar's width is `38%`; outside a provider it reads `3/6 waves` as today; the repos line reads `project-a · project-b` in the panel and `project-b` on `project-a`'s own card; a second programme's kicker names its coordinator and lead. Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): the box kicker reads the board's progress and names its repositories`.
- [ ] **Step 3: Write the failing list cases** in `fleet-programme-lead.test.tsx` (Refined `FleetScreen` over `fleetFixture.ts`): `no programme: today's cards, byte for byte` (the list's markup equals the `lead="projects"` render); `group order`; `stalled is a programme, not Needs you`; `a stalled programme shows through a closed Programmes fold`; `an asking row is in Needs you`; `a far worker is drawn once`; `an orphaned programme has a row`; `the quiet group starts closed and remembers`; `the open session holds the quiet group open`; `the view hold` (a run that moves under a held view does not reorder the drawn programmes until release, and the key equals today's with `lead === 'projects'`); `Instrument project mode stays by project`; `keyboard order` (the focusable elements in document order match the list above). Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): Refined's list leads with programmes (left-panel-programme-first)`.
- [ ] **Step 4: Run the whole pwa suite** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`. A case whose fixture has an open run may now find its programme above the cards in Refined: update each such case to the new place in its own commit, naming the cases and why; any other red is a defect to fix.

### Task 7: Browser cases, both skins, phone and desk

**Files:**
- Create: `pwa/browser/fleet-programme-lead.browser.test.ts`
- Modify (only where Task 6 moved Refined's boxes): `pwa/browser/programme-box.browser.test.ts`

- [ ] **Step 1: Write the cases** over the production build (`serveDist`, `openApp`), a fixture of `billing` (coordinator on `project-a`, a worker on `project-b` that asks), `search-index` (its coordinator missing, stalled past the quiet time), `port-api` (declared 8 waves, 6 done) and `docs-sweep` (the `port-api` coordinator's second programme), a plain session on `project-c`, and `/api/programmes` answering those rows. Refined and Instrument (Status mode, its default), each at 390 and 1280: the groups in order; the bar drawn at its share; no sideways scroll; the kicker inside its box; group heads at the 44 px tap floor under a coarse pointer; the quiet group closed and its toggle opening today's cards. With `CCRC_SHOTS` set, one picture per skin and width, outside the work tree.
- [ ] **Step 2: Run** `CCRC_CHROME=<chrome> ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-programme-lead.browser.test.ts browser/programme-box.browser.test.ts browser/instrument-desk.browser.test.ts browser/fleet-empty-projects.browser.test.ts`: PASS.
- [ ] **Step 3: Commit** `test(fleet): the programme-led list in a real Chrome, both skins, phone and desk`.

### Task 8: Mutation proofs, the task note, one push, one draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/left-panel-programme-first.md`

- [ ] **Step 1: Run the mutants** with `mutation-run.py`, each named case red: Needs you takes stalled programmes → `stalled is a programme, not Needs you`; the closed-fold stalled exception removed → `a stalled programme shows through a closed Programmes fold`; the `lead === 'projects'` guard removed → `no programme: today's cards, byte for byte`; a gone head's subtree left in the rest → `a dead coordinator's spawn goes with its head`; far members drawn for a dead head → `a far worker of a dead head stays in the rest`; the orphan kind dropped → `an orphaned programme has a row`; the second kind dropped → `a second programme has a row`; the needs-lone lift removed → `an asking plain row is in Needs you`; `restHeld` ignored → `the open session holds the quiet group open`; the quiet group's default flipped to open → `the quiet group starts closed and remembers`; project mode given `lead="programmes"` → `Instrument project mode stays by project`; the row arm of `programmeProgress` removed → `row: 3 of 8 waves done`; the ending check removed → `ended row: frame waves`; the empty-row check removed → `empty row: frame waves`; the clamp removed → `the clamp`; the repos order reversed → the repos case; the provider's standing key replaced by a constant → the re-read case.
- [ ] **Step 2: Write the task note:** what was built, the rulings (calls 5802, 5803), every D-TBD departure with its reason, the red and green evidence of each case, the mutants, the pictures' paths in words, the change to how Refined draws a dead coordinator's workers, and the second holder of the programmes read.
- [ ] **Step 3: Run the guards that read the browser folder and the whole tree** (`test/typecheck-tests`, pwa `tsc --noEmit`, the ui `themes:check` if a token moved), then push once and open one draft PR from `ws/polish-left-panel-250` naming the ticket in words, no issue cited.

## Decisions (revision 2, after calls 5802 and 5803)

1. **A row per programme** (changed by call 5802), from `openCards`: led by a live or dead coordinator's box, a coordinator's second programme, or an orphan whose coordinator is archived, released or missing.
2. **The bar and count read the board's programmes read** (changed by call 5802): `usePrograms` once in the fleet list, in a context of its own; no per-programme read, no server field. Waves done of declared waves; the frame's waves before the read lands.
3. **Stalled programmes rank first in Programmes**, never in Needs you (accepted); a departure from the spec's sketch, written `D-TBD-stalled-in-programmes` in the task note, naming call 5802. A stored Programmes fold never hides one.
4. **Instrument's Status view keeps one box per coordinator and its groups; its Project mode stays by repository** (accepted). An orphaned or second programme shows there as it does today (the box's `more`, its workers in the buckets); bringing the Status view onto the panel's programme rows is a follow-up, not this wave.
5. **A fleet with no open programme draws today's list unchanged** (accepted).
6. **A row in no programme that asks the operator is drawn in Needs you** (changed by call 5802), as the Status view does.
7. **The no-sessions section inside the quiet group is titled "N projects with no other sessions"** (accepted).
8. **The open session holds the quiet group open**; the repositories line keeps the box's own project (call 5803).

## Deviations found

None yet. A departure is written in the task note as `D-TBD-<slug>` with its reason and named in the wave-done; `D-TBD-stalled-in-programmes` (decision 3) is owed there.
