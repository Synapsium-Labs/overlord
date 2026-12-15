# The Left Panel Led by Programmes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The fleet list leads with programmes, repositories inside them, and answers at a glance which coordinators need the operator, which programmes are stalled, how close each is to done and how much it has done (desktop-polish completion plan Task 6q, ticket `left-panel-programme-first`).

**Architecture:** One new pure model, `programmePanel` (L1), composes what already exists: `fleetTree` places every row (unchanged), the programme boxes (`programmeBoxes`) make each coordinator's open work one unit, and the box-and-members step that Instrument's Status view already runs is lifted out of `statusView` into `fleetBoxes`, so both skins read one derivation. The rows a box does not draw go back through `fleetTree` itself, so a session in no programme lands on the card it lands on today. The bar and the count read the plan read the Programme screen already makes (`GET /api/programmes/:slug/plan`, its `work` counts), one read per open programme held once in the fleet chrome; with no plan they fall back to the waves the box shows today. No server change, no change to `pwa/src/lib/api.ts`.

**Tech Stack:** TypeScript, React, the PWA's vitest (jsdom) suites, the Chrome browser suite (`vitest.browser.config.ts`), `@overlord/ui` primitives.

**Spec:** `docs/superpowers/specs/2026-11-29-session-overview-card-design.md` §2.6 "The left panel, next"; goal change 134 (the operator, 2026-11-30) in `docs/superpowers/programs/desktop-polish.md`; completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md` Task 6q; the ledger entry "2026-12-15: the closeout reconciliation begins".

## Global Constraints

- One model decides each row's card and parent for both skins (`fleetTree`, D-5527). Programmes become the top level through it and through the box model, never through a second placement rule.
- A session with no programme renders where it does today: on its project card, now inside a quiet group.
- The bar and the count read facts the console already fetches. No new server field; no edit to `pwa/src/lib/api.ts` (held under claim 11018).
- Box hues (`fleetHues`), the stall words (`movementWords`, `motionState`) and the Needs-you meaning (`boxNeeds`, `operatorAsk`) keep their one definition; this plan extends them and copies none.
- A fold never hides an operator-facing row (the rollup's rule 5, D-6088).
- Pictures in this plan, the tests and the PR use neutral fixtures only: projects `project-a`, `project-b`, `project-c`, lane `lane-a`, programmes `billing`, `search-index`, `port-api`.
- Every test and typecheck runs through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the foreground.
- Each new rule gets a case that is red before the change, and a mutation proof (`mutation-run.py`, the coordinator references' tool) that removing the rule turns a named case red. Red and green evidence go in the task note.

## What the panel looks like

Refined, a desk width, a fleet with three open programmes and one plain session (neutral fixture):

```
Needs you · 1
 ┃ ⚙ billing   2 waiting on you   Spec        ▓▓▓░░░░░ 3 of 8 done
 ┃   project-a · project-b
 ┃ ● coord-a      working                     moved 4m ago
 ┃ └─ ▸ 3 workers · 1 needs you
 ┃ └─ ◐ worker-b2  needs you · a question
Programmes · 2
 ┃ ⚙ search-index                             wave 4
 ┃   project-a
 ┃ ● coord-s      idle                        no move 2h 10m · awaiting review
 ┃ ⚙ port-api                                 ▓▓▓▓▓▓░░ 6/8 waves
 ┃   project-b
 ┃ ● coord-p      working                     moved just now
▸ Not in a programme · 1
```

Opened, the quiet group holds today's project cards with only the rows no programme draws, then the existing "projects with no sessions" disclosure. A phone draws the same order in one column; the kicker wraps (title and chip, then the bar and its words, then the repositories).

Instrument keeps its Status view's groups (Needs you, Programmes, then the buckets over rows in no programme), which already lead with programmes; its boxes gain the same bar, words and repositories. Its Project mode keeps today's cards by repository, as an explicit choice.

## What each row reads

| Fact | Question | Read from (already fetched) | Rule |
|---|---|---|---|
| Group (Needs you / Programmes) | 1 | the box's state (`boxState` over `boxNeeds`, `operatorAsk`) | needs → Needs you; every other state → Programmes |
| Order within a group | 1, 2 | `boxOrder` | unchanged: needs, stalled, moving and paused; longest quiet first |
| Stall word | 2 | `movementWords` over `runLastMove`, `stallQuietMs`, the coord pause (`useBoxClock`) | unchanged |
| Waiting chip | 1 | `programmeWaitingCount` over the `waiting` frame | unchanged |
| Bar | 3 | the plan read's `work.counts` (`done` of the counted groups); else the declared waves (`programWave`) | Task 2 |
| Count words | 4 | the Work map's `headline` ("3 of 8 done · 1 failed", "38 work runs done"); else `progressWords` | Task 2 |
| Repositories | — | the box's claimed open runs' `project` (`RunSummary.project`) | Task 3 |
| Coordinator and workers | 1 | `fleetBoxes` members: children on its card and far workers, folded by the rollup's worker fold | Task 4, Task 6 |

## Review Focus

- A fleet with no open programme (most installs) must draw exactly today's list: no group heads, no quiet group (Task 6, case `no programme: today's cards, byte for byte`).
- A worker of a drawn programme must appear once, in its programme, never again on its project card in the quiet group, including a spawn still being dispatched (Task 4, cases `a far worker is drawn once` and `a drawn box's spawn is not in the rest`).
- A row in the quiet group that asks the operator must never be hidden by the group's fold (Task 6, case `an asking row holds the quiet group open`).
- A plan read that fails, is unreadable, or comes from an older server must leave the waves readout as it is today, never a zero bar (Task 2 and Task 5, cases `plan unreadable: waves`, `older server: waves`).
- A programme whose coordinator is measured dead keeps its box, and its workers stay rows of their own cards with the orphan marker, as in Status view today (Task 4, case `a gone box keeps no members`).

---

### Task 1: Lift the box-and-members step out of `statusView` (`fleetBoxes`)

A move, characterization first. Today's Status view behaviour is the pin: `test/status-groups.test.ts` and `test/status-programmes.test.tsx` stay green unchanged through the move commit.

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

- [ ] **Step 1: Run the two Status view suites on the unchanged tree and record the counts.** `ccrc test -- npx vitest run --maxWorkers=2 test/status-groups.test.ts test/status-programmes.test.tsx` — PASS.
- [ ] **Step 2: Write `fleetBoxes` cases** in `programme-panel.test.ts` over a fixture built with `fleetTree`: a box's members are its own-card children then its far workers in card order; a gone box (its coordinator's presence `dead`) has `members: []` and its workers are not in `drawn`; `drawn` holds every head; a box whose coordinator is not a row has no box. Run: FAIL (`fleetBoxes` is not exported).
- [ ] **Step 3: Move the computation** (the `cards`, `heads`, `gone`, `members` and state lines of `statusView`) into `fleetBoxes` unchanged; `statusView` keeps only its tray filter (`operatorAsk` or selected) and its groups. Run Step 1's command and the new file: PASS, counts equal.
- [ ] **Step 4: Commit** `refactor(fleet): lift the box-and-members step out of the Status view (left-panel-programme-first)`.

### Task 2: Progress from the plan (`programmeProgress`)

**Files:**
- Modify: `pwa/src/fleet/programmeBoxes.ts` (beside `progressWords`)
- Modify: `pwa/src/ledgers/workMapWords.ts` (export the headline's counted total)
- Test: `pwa/test/programme-box.test.ts`

**Interfaces:**
- Produces: `export const workCountedTotal: (c: WorkMapView['counts']) => number` in `workMapWords.ts` (today's private `countedIn`, renamed and exported; `headline` reads it).
- Produces: `export function programmeProgress(work: WorkMapView | null, waves: ProgrammeBoxView['progress']): { text: string; share: number | null } | null` in `programmeBoxes.ts`.
  - `work` with `source` from the plan, `end === null` and a counted total above 0: `text = headline(work)`, `share = min(1, counts.done / workCountedTotal(counts))`.
  - `work` with `source === 'runs'`: `text = headline(work)` (the count, "38 work runs done"); `share` is the waves' share when the programme declared a total, else null.
  - `work` null, `declared-empty`, an ended plan, or a counted total of 0: `progressWords(waves)` unchanged.

- [ ] **Step 1: Write the failing cases:** `plan: 3 of 8 done` (`counts.done = 3`, counted 8 → text `3 of 8 done`, share 0.375); `plan with a failure` (text carries `· 1 failed`, share counts only the counted groups); `runs fallback` (text `38 work runs done`, share from `{wave: 3, waveOf: 6}` = 0.5); `plan unreadable: waves` (work null → `3/6 waves`, 0.5); `declared-empty: waves`; `no wave, no plan: null`. Run: FAIL.
- [ ] **Step 2: Implement** both exports; `headline` reads `workCountedTotal`. Run the new cases and `test/work-map*.test.ts*`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): a programme's progress from its plan, waves when there is none`.

### Task 3: The repositories a programme touches

**Files:**
- Modify: `pwa/src/fleet/programmeBoxes.ts` (`ProgrammeBoxView.repos`, set in `programmeBoxes`)
- Test: `pwa/test/programme-box.test.ts`

**Interfaces:**
- Produces: `ProgrammeBoxView.repos: readonly string[]`: the distinct `project` of every run the box claims (here and far), the box's own card's project first when it is among them, the rest in alphabetical order.
- Produces: `export const reposWords = (repos: readonly string[], except: string | null): string | null` — the repositories less `except`, joined by ` · `; null when none is left.

- [ ] **Step 1: Write the failing cases:** a box on `project-a` claiming runs in `project-b` and `project-a` → `['project-a', 'project-b']`; a box whose runs are all in `project-c` → `['project-c']`; `reposWords(['project-a','project-b'], 'project-a')` → `'project-b'`; `reposWords(['project-a'], 'project-a')` → null. Run: FAIL.
- [ ] **Step 2: Implement.** Run `test/programme-box.test.ts`, `test/programme-box-card.test.tsx`, `test/status-*.test.ts*`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): a programme box names the repositories its runs work in`.

### Task 4: The panel model (`programmePanel`)

**Files:**
- Modify: `pwa/src/fleet/programmePanel.ts`
- Modify: `pwa/src/fleet/rollup.ts` (export the worker fold)
- Test: `pwa/test/programme-panel.test.ts`

**Interfaces:**
- Consumes: `fleetBoxes` (Task 1), `fleetTree`, `RollupPrefs`.
- Produces: `rollup.ts` exports `foldChildren` (unchanged body) as `export function foldRows(rows: readonly FleetRow[], open: ReadonlySet<string>, selectedId: string | null): RolledRow[]`; `rollupCard` calls it.
- Produces, in `programmePanel.ts`:
  ```ts
  export interface PanelProgramme {
    readonly box: FleetBox;
    /** The box's card in the whole tree: its runs, claimed runs and live rows are the row renderer's context. */
    readonly card: FleetTreeGroup;
    /** The head then its members at depth 1 (own-card children, spawns included, then far workers), folded by `foldRows`. */
    readonly rows: readonly RolledRow[];
    /** `box.view.abroad` less every run whose worker is a member (a member is drawn as a row). */
    readonly abroad: readonly RunSummary[];
  }
  export interface ProgrammePanel {
    /** 'projects' when no box is drawn: the list is today's, unchanged. */
    readonly lead: 'programmes' | 'projects';
    readonly needs: readonly PanelProgramme[];
    readonly programmes: readonly PanelProgramme[];
    /** `fleetTree` over the sessions no live box draws, less spawns a drawn head claims, abroad less runs a drawn head claims. */
    readonly rest: readonly FleetTreeGroup[];
    /** The rest's live rows at depth 0. */
    readonly restCount: number;
    /** A row of the rest asks the operator (`operatorAsk`): the quiet group is held open. */
    readonly restHeld: boolean;
  }
  export function programmePanel(
    sessions: FleetSession[], projects: readonly string[], runs: readonly RunSummary[], acks: Acks,
    tree: readonly FleetTreeGroup[], coordOf: (id: string) => FleetSession | null, frameSeen: boolean, clock: BoxClock,
    prefs: RollupPrefs, selectedId: string | null,
  ): ProgrammePanel
  ```
  A gone box is drawn (its head alone) and its workers stay in the rest, as in the Status view.

- [ ] **Step 1: Write the failing cases** over `fleetTree` fixtures:
  - `no programme: lead projects` — a fleet with no open run: `lead === 'projects'`, `rest` equals `fleetTree(...)` deep.
  - `needs and programmes split by state` — a box whose worker asks → `needs`; a box past `stallQuietMs` → `programmes`, first (stalled is not Needs you).
  - `a far worker is drawn once` — a coordinator on `project-a` with a worker on `project-b`: the worker is in the programme's `rows`, and in no `rest` card's rows or sessions.
  - `a drawn box's spawn is not in the rest` — a pending dispatch claimed by a drawn head is in `rows`, not in a rest card.
  - `a gone box keeps no members` — its workers are rows of their own cards in `rest`.
  - `a session in no programme stays on its card` — a plain row on `project-c` is in the rest card `project-c`; an idle coordinator with no open run is too.
  - `the tray folds as a card's does` — four workers fold into one summary row unless `prefs.openChildren` names the head; an asking worker stays drawn.
  - `restHeld` true exactly when a rest row asks the operator.
  Run: FAIL.
- [ ] **Step 2: Implement**, rest by calling `fleetTree` on `sessions.filter((s) => !drawn.has(s.id))` (the one placement rule), then dropping from each rest card the pending rows whose run's claimant is a drawn head and the abroad runs a drawn head claims. Run: PASS, and `test/fleetTree.test.ts`, `test/fleet-rollup-render.test.tsx`, `test/status-*.test.ts*` PASS.
- [ ] **Step 3: Commit** `feat(fleet): the panel model, programmes first over the one fleet tree`.

### Task 5: One read of each open programme's plan, held by the fleet chrome

**Files:**
- Create: `pwa/src/fleet/usePlanProgress.ts`
- Modify: `pwa/src/fleet/FleetChrome.tsx`
- Test: `pwa/test/plan-progress.test.tsx`

**Interfaces:**
- Produces: `export const PLAN_PROGRESS_MAX = 24;` and `export function usePlanProgress(store: FleetStore): ReadonlyMap<string, WorkMapView>` — one `api.plan(slug)` per distinct `program` of the open runs (sorted, at most `PLAN_PROGRESS_MAX`; past that, no read, and those programmes keep the waves), re-read when that slug's `planKey(slug, heardRuns, waiting)` moves; the view is `heldViewOf` over the outcome folded by `workReadNext`, so a failed or unreadable read keeps the last view and a slug with none has no entry.
- Produces: `FleetChromeValue.planProgress` and `export function useChromePlanProgressIfMounted(): ReadonlyMap<string, WorkMapView> | undefined` (the `useChromeLandingLinesIfMounted` pattern).

- [ ] **Step 1: Write the failing cases** with a stubbed `api.plan`: two open programmes → two reads; a runs frame that moves neither key → no read; a state change of one run → one read of that slug; a rejected read after a good one keeps the good view; a 25th programme is not read; outside a provider the reader answers `undefined`. Run: FAIL.
- [ ] **Step 2: Implement.** Run the file and `test/fleet-flows.test.tsx`, `test/fleet-screen.test.tsx`: PASS.
- [ ] **Step 3: Commit** `feat(fleet): the chrome reads each open programme's plan once`.

### Task 6: Draw it — the box kicker, the shared row renderer, and Refined's list

**Files:**
- Modify: `pwa/src/fleet/ProgrammeBox.tsx`, `pwa/src/fleet/programmeBox.css`
- Create: `pwa/src/fleet/cardRows.tsx` (moved from `ProjectCard.tsx`)
- Modify: `pwa/src/fleet/ProjectCard.tsx`, `pwa/src/fleet/FleetCards.tsx`, `pwa/src/fleet/foldState.ts`, `pwa/src/fleet/rollup.ts` (`noSessionsTitle`), `pwa/src/fleet/fleet.css`, `pwa/src/skins/instrument/FleetTable.tsx`
- Test: `pwa/test/fleet-programme-lead.test.tsx`, `pwa/test/programme-box-card.test.tsx`

**Interfaces:**
- Produces: `cardRows.tsx` exports `cardRows(ctx: CardRowsContext): CardRows`, with `CardRowsContext` the values `ProjectCard`'s `line`, `rowBody`, `nested`, `summaryLine`, `abroadLine` close over today (project, runs, live sessions, coordOf, frameSeen, roster, poolOf, selectedId, onOpen, onActions, onToggleChildren, nowMs) and `CardRows` those five drawers plus `PendingSpawn`. A move: `ProjectCard` calls it, and its suites pass unchanged in that commit.
- Produces: `ProgrammeBox` draws `BoxProgress` (a leaf reading `useChromePlanProgressIfMounted()?.get(slug)` through `programmeProgress`, so the card's memo holds) in place of `progressWords`, and a `.pg-repos` line (`reposWords(view.repos, project)`), where `project` is `mode.project` in the Status view, the box's card in the panel, and the card itself inside a project card. `.pg-project` keeps its class and meaning.
- Produces: `FleetCards({ selectedId, onOpen, lead = 'programmes' })`; `FleetTable`'s project mode passes `lead="projects"`.
- Produces in `foldState.ts`: `PROGRAMMES_FOLD_KEY = '::programmes'` (presence means closed; the group starts open) and `NO_PROGRAMME_FOLD_KEY = '::no-programme'` (presence means open; the group starts closed). Neither can name a project (no project name starts with `:`).
- Produces: `noSessionsTitle(quiet, held, other = false)`, `other` writing `N projects with no other sessions`.

Layout (Refined, `lead === 'programmes'` and `programmePanel(...).lead === 'programmes'`): three sections in this DOM order, each a `section.fleet-lead` with a `BareRow.fleet-lead-head` (chevron, label, ` · count`):
1. **Needs you** (`statusGroupLabel('attention')`), drawn when it has a programme, held open (`aria-disabled`, the sr-only words Instrument's held head uses).
2. **Programmes** (`statusGroupLabel('programmes')`), drawn when it has one, open unless `PROGRAMMES_FOLD_KEY` is stored.
3. **Not in a programme** (`restCount`), closed unless `NO_PROGRAMME_FOLD_KEY` is stored or `restHeld`; its body is today's cards over `rest` (`splitNoSessions` over `rest`, the no-sessions section inside it with `other = true`).

Each programme is a `ProgrammeBox` drawn with `cardRows` over its `card` (runs = the card's runs and claimed runs), its tray `trayOf(rows, coordinatorId)`, its `abroad` from the panel. With `lead === 'projects'` from either source the list is today's, unchanged. The view hold (`useHoldView`) key gains one segment, `|#lead:` then each section's open state and each programme's coordinator id and drawn row count; with `lead === 'projects'` the key is today's, byte for byte.

Keyboard order is the DOM order: each group head, then per programme its title door, waiting chip, Spec link, the coordinator row's controls, its tray rows and footer toggle; then the quiet group's head, its cards in tree order, the no-sessions toggle. No tab index or roving focus is added.

- [ ] **Step 1: Move the row renderer** into `cardRows.tsx`; run `test/project-card.test.tsx`, `test/programme-box-card.test.tsx`, `test/fleet-rollup-render.test.tsx`, `test/fleet-list-memo.test.tsx`: PASS unchanged. Commit `refactor(fleet): the card's row renderer in a module of its own`.
- [ ] **Step 2: Write the failing kicker cases** in `programme-box-card.test.tsx`: with a provided plan view the kicker reads `3 of 8 done` and the bar's width is `38%`; outside a provider it reads `3/6 waves` as today; the repos line reads `project-b` for a box on `project-a` with a run in `project-b`, and is absent for a box whose runs are all on its card. Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): the box kicker reads the plan's progress and names its repositories`.
- [ ] **Step 3: Write the failing list cases** in `fleet-programme-lead.test.tsx` (Refined `FleetScreen` over `fleetFixture.ts`): `no programme: today's cards, byte for byte` (the list's markup equals the `lead="projects"` render); `group order` (Needs you, Programmes, Not in a programme); `stalled is a programme, not Needs you`; `a far worker is drawn once`; `the quiet group starts closed and remembers`; `an asking row holds the quiet group open`; `Instrument project mode stays by project`; `keyboard order` (the focusable elements in document order match the list above). Run: FAIL. Implement. Run: PASS. Commit `feat(fleet): Refined's list leads with programmes (left-panel-programme-first)`.
- [ ] **Step 4: Run the whole pwa suite** `ccrc test -- npx vitest run --maxWorkers=2`. A case whose fixture has an open run claimed by a session on the list may now find its box above the cards in Refined: update each such case to the new place in its own commit, naming the cases and why; any other red is a defect to fix.

### Task 7: Browser cases, both skins, phone and desk

**Files:**
- Create: `pwa/browser/fleet-programme-lead.browser.test.ts`
- Modify (only where Task 6 moved Refined's boxes): `pwa/browser/programme-box.browser.test.ts`

- [ ] **Step 1: Write the cases** over the production build (`serveDist`, `openApp`), a fixture of `billing` (coordinator on `project-a`, a worker on `project-b` that asks), `search-index` (stalled past the quiet time) and `port-api` (declared 8 waves), a plain session on `project-c`, `/api/programmes/billing/plan` answering counts of 3 done of 8 and the others answering no plan. Refined and Instrument (Status mode, its default), each at 390 and 1280: the groups in order; the bar drawn at its share; no sideways scroll; the kicker inside its box; group heads at the 44 px tap floor under a coarse pointer; the quiet group closed and its toggle opening today's cards. With `CCRC_SHOTS` set, one picture per skin and width, outside the work tree.
- [ ] **Step 2: Run** `CCRC_CHROME=<chrome> ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-programme-lead.browser.test.ts browser/programme-box.browser.test.ts browser/instrument-desk.browser.test.ts browser/fleet-empty-projects.browser.test.ts`: PASS.
- [ ] **Step 3: Commit** `test(fleet): the programme-led list in a real Chrome, both skins, phone and desk`.

### Task 8: Mutation proofs, the task note, one push, one draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/left-panel-programme-first.md`

- [ ] **Step 1: Run the mutants** with `mutation-run.py`, each named case red: Needs you takes stalled boxes → `stalled is a programme, not Needs you`; the `lead === 'projects'` guard removed → `no programme: today's cards, byte for byte`; the rest's `drawn` filter removed → `a far worker is drawn once`; the spawn filter removed → `a drawn box's spawn is not in the rest`; `restHeld` ignored → `an asking row holds the quiet group open`; the plan arm of `programmeProgress` removed → `plan: 3 of 8 done`; the waves fallback removed → `plan unreadable: waves`; the repos order reversed → the repos case; `planKey` replaced by a constant → the re-read case.
- [ ] **Step 2: Write the task note:** what was built, the decisions above, every D-TBD departure with its reason, the red and green evidence of each case, the mutants, the pictures' paths in words.
- [ ] **Step 3: Run the guards that read the browser folder and the whole tree** (`test/typecheck-tests`, pwa `tsc --noEmit`, the ui `themes:check` if a token moved), then push once and open one draft PR from `ws/polish-left-panel-250` naming the ticket in words, no issue cited.

## Decisions this plan makes (for the coordinator's review)

1. **A programme row is a coordinator's box**, the unit the boxes, hues and Status view already use. A programme with open runs whose coordinator is not a row of the fleet has no row; its workers stay where they are today, with the orphan marker.
2. **The bar reads each open programme's plan read**, one `GET /api/programmes/:slug/plan` per open programme (at most 24), re-read when its runs or items move. The alternative, one fleet-wide count on the server, would be a new field.
3. **Stalled programmes stay in Programmes**, ranked first, not in Needs you as the spec's sketch drew them: Needs you keeps its one meaning.
4. **Instrument's Status view is already led by programmes** and keeps its groups; its Project mode keeps today's cards by repository. Refined becomes led by programmes.
5. **A fleet with no open programme draws today's list unchanged.**
6. **A row in no programme that asks the operator stays on its card**, and holds the quiet group open, rather than moving to Needs you.
7. **The no-sessions section inside the quiet group is titled "N projects with no other sessions"**, since those projects may have sessions under a programme.

## Deviations found

None yet. A departure is written in the task note as `D-TBD-<slug>` with its reason and named in the wave-done.
