# Settings debug carries (desktop polish wave 265) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close review 4499's six follow-ups of wave 214 (the Debug section in Settings): a person who follows an old link to
Automation is told where the moved cards went, every operator-readable word that places a Debug card names Debug and is held
by a case, and the Debug doors fail by name.

**Architecture:** One pointer line on Automation, in the shape Security already uses for its moved Linear cards
(`SECURITY_MOVED_TEXT`, D-8932). One census in the server suite, a sibling of `manual-pointers.test.ts`, that reads the shipped
trees, the manual and the deploy examples for a Debug card placed on its old page, and pins each place word that names Debug.
One word in the settings catalogue, three in the manual, one in the deploy example. The Debug doors keep their lookup at module
load and gain a named error, as `startLine.ts`'s `routePathOf` already does. No stored item is rewritten; no route, wire field,
migration or Settings card moves.

**Tech Stack:** TypeScript, React, vitest (jsdom for pwa, node for server).

**Spec:** the brief of run 6200 (programme desktop-polish, wave 265, ticket `settings-debug-review-4499-carries`); review 4499's
"Follow-up" section (kept outside the tree, under the repository's shared git directory, never copied in); the wave 214 task note
`docs/superpowers/programs/desktop-polish/settings-debug.md`; the measurement mailed as `measured` (mail 65182), base
`7a330d6fd2`.

## Global Constraints

- Keep what wave 214 settled: one Debug section, the five cards it holds (Shadow lanes, Test box, Work in transcript folders,
  Box settings, Permission prompts), its two doors, and their order.
- No stored item rewritten; no server route, wire field or migration; no Settings card moved.
- Red first: each defect has a case red on `main` and green at the tip, and a named mutant of the cure that turns it red; each
  proof gap closed has a mutant the new assertion kills. Figures before and after go in the task note.
- Fixtures use made-up values only, neutral names such as `lane-a` and `project-a`. The repository is public.
- Source comments that name the old pages are history and stay (CLAUDE.md: read D-refs as history, don't delete them).
- Tests run only through `ccrc test -- <command>` from inside the package, vitest with `--maxWorkers=2`, in the foreground.
- No existing file under `docs/superpowers/programs/` or `docs/superpowers/plans/` is edited; corrections to the wave 214 note
  go into the new task note.

## Review Focus

1. A person who opens an item written before wave 214 lands on Automation: the line must be visible without scrolling past
   fourteen cards, so it is drawn first on the page, before Stall watch (Task 1 asserts it precedes the first card heading).
2. The pointer's link is an in-console navigation: an ordinary click lands on Debug, a modified click is left to the browser
   (Task 1 asserts both).
3. A Debug card placed on its old page in a remedy, a catalogue place or the manual, in any of the forms the tree uses
   (`Settings › Automation › Shadow lanes`, `Settings, Automation, Shadow lanes`, `Settings › Automation's **Test box**`,
   `Test box card (Settings, Automation)`): the census reds on each form (Task 2's guard-on-guard case).
4. A comment line in a code file names an old page as history: the census leaves it alone; a `#` line in a deploy example or a
   line of the manual is what a person reads, so it is read (Task 2's guard-on-guard case).
5. A door route renamed or removed: the error names the door and the missing row (Task 3).

---

### Task 1: Automation says where its moved cards went (FU1)

**Files:**
- Modify: `pwa/src/fleet/settingsText.ts` (beside `SECURITY_MOVED_TEXT`)
- Modify: `pwa/src/screens/settings/AutomationSection.tsx`
- Test: `pwa/test/settings-debug.test.tsx`

**Interfaces:**
- Produces: `AUTOMATION_MOVED_TEXT = { note: 'Shadow lanes, Test box and Work in transcript folders are now in Debug.', link: 'Open Debug' } as const`
  exported from `settingsText.ts`, with a doc comment in `SECURITY_MOVED_TEXT`'s shape (an item written before polish wave 214
  names `/settings/automation`).
- Produces: on the Automation page, first, before its first card: `<p className="settings-note" data-automation-moved="">{note}{' '}<TextLink href={debugPath} onClick={inAppClick(debugPath)}>{link}</TextLink></p>`,
  where `debugPath` is read from the route table (`ROUTES`, the row `settings-debug`) with a named throw if the row or its path
  is missing, as `startLine.ts`'s `routePathOf` does. A JSX comment in Security's words says why the line is there and that it
  goes once no open item names the old path.

- [ ] **Step 1: Write the failing test** in `settings-debug.test.tsx`, a new `describe('FU1: an old link to Automation', …)`:
  - `it('an item written before the move links /settings/automation, and that page points to the page that mounts the Test box card')`:
    render with `reads()`, `renderSettings('automation')`, `await settle()`. Expect `matchRoute('/settings/automation')?.route.id`
    to be `'settings-automation'`. Find `[data-automation-moved]`; expect its text to contain `AUTOMATION_MOVED_TEXT.note`, and
    the note to contain each of `SETTINGS_CARDS.automation.shadowLanes.title`, `.testbox.title`, `.transcripts.title`. Its one link
    (`getByRole('link', { name: AUTOMATION_MOVED_TEXT.link })`) has `href` equal to `UNTRUSTED_BUILD_SETTINGS_PATH` (the path whose
    page the existing case proves mounts the Test box card). Expect the line to come before the first `h3` in document order
    (`compareDocumentPosition` has `DOCUMENT_POSITION_FOLLOWING` for the heading).
  - `it('the pointer is an in-console link: an ordinary click lands on Debug, a modified one is left to the browser')`: as the
    door-click case does, `navigate('/settings/automation')`, render the screen; a `metaKey` click is not prevented and the path
    stays; an ordinary click lands on `/settings/debug`.
  - `it('the pointer\'s words', …)`: `expect(AUTOMATION_MOVED_TEXT).toEqual({ note: 'Shadow lanes, Test box and Work in transcript folders are now in Debug.', link: 'Open Debug' })`.

- [ ] **Step 2: Run, expect red** — `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/settings-debug.test.tsx`:
  the three new cases fail (no export, no line); every other case passes.

- [ ] **Step 3: Implement** the constant and the line as above.

- [ ] **Step 4: Run green**, the same file, then the readers of Automation's page and of `settingsText.ts`:
  `test/settings-screen.test.tsx test/settings-frame.test.tsx test/settings-security.test.tsx test/tap-targets.test.tsx test/control-census.test.ts test/markup-census.test.ts test/literal-census.test.ts test/role-census.test.ts`
  and `npx tsc --noEmit` (through `ccrc test --`). If a census or a card-order pin counts the new `<p>`, stop and report: the
  control and markup census files are held by another programme's run, and the coordinator settles their timing.

- [ ] **Step 5: Mutants**, each alone, restored with `git checkout -- <file>`, the settings-debug file run each time:
  M1 the `<p>` removed; M2 the link's `href` set to `/settings/automation`; M3 "Test box" dropped from the note; M4 the line moved
  after the last card. Each must red at least one FU1 case. Record the red counts.

- [ ] **Step 6: Commit** — `feat(settings): Automation says where its moved cards went (desktop polish wave 265, FU1)`.

### Task 2: every place word that names a Debug card says Debug, and a census holds them (FU2, FU5a)

**Files:**
- Create: `server/test/debug-card-places.test.ts`
- Modify: `shared/settingsCatalogue.ts` (`AT_SHADOW_LANES` only)
- Modify: `deploy/ccrc.env.example` (the Test box line, about line 740)
- Modify: `docs/manual/README.md` (three lines: the `transcript_work` doctor row; the box settings record paragraph,
  "Settings › Updates shows it per node in a read-only **Box settings** card"; the test box paragraph, "Settings › Automation's
  **Test box** card (TB10)")
- Test: `pwa/test/settings-debug.test.tsx` (one derived case for the catalogue)

**Interfaces:**
- Consumes: `MANUAL_PATH` from `server/test/manualText.ts` (so CI's manual readers include this file); `SETTINGS_CATALOGUE`
  from `shared/settingsCatalogue.ts` in the pwa case.
- Produces: the census, in `manual-pointers.test.ts`'s shape: `SHIPPED` code roots `['ccd', 'deploy', 'install.sh', 'pwa/src', 'ui/src', 'shared', 'server/src', 'agent/src']`
  read with `git ls-files`, a code file's whole-comment lines skipped (`COMMENT_LINE = /^\s*(?:#|\/\/|\*|\/\*)/`), and every line
  read of `README.md`, `MANUAL_PATH` and each `deploy/*.example`, where a `#` line is what a person reads.
  `CARDS = ['Shadow lanes', 'Test box', 'Work in transcript folders', 'Box settings', 'Permission prompts']`,
  `OLD = ['Automation', 'Updates', 'Security']`, and one `PLACE` regex built from them with two forms:
  `Settings(?: ›|,) <OLD>(?:'s \*\*| › |, )<CARD>` and `<CARD>\*{0,2} card \(Settings(?: ›|,) <OLD>\)`.
  A header comment says why the card list is hand-kept (the titles live in the pwa's `SETTINGS_CARDS`, which a server test does
  not import) and names its known width (a place split across a line, and phrasings outside the two forms, are not caught: the
  positive table holds those).

- [ ] **Step 1: Write the failing census** `server/test/debug-card-places.test.ts`, `describe('a Debug card is placed on Debug, in every word a person reads', …)`:
  - `it('the scan read the shipped trees, the manual and the deploy examples')`: more than 1000 files; among them
    `ccd/ccrc-doctor-checks`, `shared/settingsCatalogue.ts`, `deploy/ccrc.env.example` and `MANUAL_PATH`.
  - `it('no line a person reads places a Debug card on Automation, Updates or Security')`: hits as `<file>:<line>` equal `[]`.
    Red on main with exactly `deploy/ccrc.env.example:<n>`, `docs/manual/README.md:<n>` and `shared/settingsCatalogue.ts:<n>`.
  - `it('each place form is a hit, its Debug form and a code comment are not (the guard on the guard)')`: hits —
    `const AT = 'Settings › Automation › Shadow lanes';`, `'(Settings, Automation, Shadow lanes)'`,
    `Settings › Automation's **Test box** card (TB10)`, `# The Test box card (Settings, Automation) writes`,
    `Settings › Updates › Box settings`, `Settings › Security › Permission prompts`; passes — each with Debug in place of the old
    section, and `// D-8274: Settings › Automation › Shadow lanes, the one card` read as a code file's comment. The same `#` line
    read as a deploy example is a hit.
  - `it('every place word that names a Debug card names Debug')`: a table of `{ file, needle, count }`, each needle counted
    exactly (`split(needle).length - 1`):
    `shared/settingsCatalogue.ts` `'Settings › Debug › Shadow lanes'` 1; `shared/coordinatorAdvisor.ts` `(Settings › Debug › Shadow lanes)` 1;
    `shared/plainAutoMemory.ts` `(Settings › Debug › Shadow lanes)` 1; `server/src/continuity/quiz.ts` `(Settings, Debug, Shadow lanes)` 1;
    `server/src/buildCaptureLane.ts` `Settings › Debug › Test box` 1; `ccd/ccrc-doctor-checks` `Test box card (Settings › Debug)` 1 and
    `(Settings › Debug › Shadow lanes)` 1; `deploy/ccrc.env.example` `Test box card (Settings, Debug)` 1;
    `MANUAL_PATH` `Settings › Debug › Work in transcript folders` 1, `Settings › Debug shows it per node in a read-only **Box settings** card` 1,
    `Settings › Debug's **Test box** card` 1.
- [ ] **Step 2: Write the failing pwa case** in `settings-debug.test.tsx`:
  `it('every Settings place the settings catalogue names is a section, and a card it names is drawn there')`: for each distinct
  `place` of `SETTINGS_CATALOGUE` matching `/^Settings › ([^›]+?)(?: › (.+))?$/`, the section title is one of
  `SETTINGS_SECTIONS`' titles; where a card is named, `renderSettings(<that section's id>)` with `reads()` draws exactly one `h3`
  of that name. At least one place names a card (so the case cannot pass empty).
- [ ] **Step 3: Run, expect red**: the server census (`cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/debug-card-places.test.ts`)
  reds in its second and fourth cases, the others green; the pwa case reds on Shadow lanes not drawn on Automation.
- [ ] **Step 4: Fix the words**: `AT_SHADOW_LANES = 'Settings › Debug › Shadow lanes'`; the deploy example's line reads
  `# The Test box card (Settings, Debug) writes …` (the rest of the line unchanged); the manual's three lines take the needles
  above, the rest of each sentence unchanged (the transcript row ends `… shown in Settings › Debug › Work in transcript folders (D-7898)`).
- [ ] **Step 5: Run green**: the census, the pwa file, and the guards that read these files: server
  `test/manual-pointers.test.ts test/manual-links.test.ts test/manual-readers.test.ts test/anchors.test.ts test/settings-catalogue-census.test.ts test/settings-defaults-census.test.ts test/docs-parity.test.ts test/docs-budget.test.ts`
  (each that exists), and the server type check of the tests (`npx tsc --noEmit -p test/tsconfig.tests.json`).
- [ ] **Step 6: Mutants**, each alone, restored: M5 `AT_SHADOW_LANES` back to Automation (census and pwa case red); M6 the
  advisor's shadow line back to `Settings › Automation › Shadow lanes` (census red twice); M7 the quiz item's place back to
  `(Settings, Automation, Shadow lanes)`; M8 one doctor remedy back to `(Settings › Automation)`; M9 the census's comment skip
  applied to the deploy example too (the guard-on-guard case reds). Record red counts.
- [ ] **Step 7: Commit** — `fix(settings): every word that places a Debug card says Debug, held by one census (desktop polish wave 265, FU2 and FU5)`.

### Task 3: the Debug doors fail by name, and the click case reads the exact title (FU6, FU5b)

**Files:**
- Modify: `pwa/src/screens/settings/DebugSection.tsx` (`doorOf`)
- Test: `pwa/test/settings-debug.test.tsx`

**Interfaces:**
- Produces: `export function debugDoorOf(id: DebugDoorId, routes: readonly Route[] = ROUTES, goTo: readonly { id: string; path: string }[] = GO_TO): DebugDoor`
  with `export type DebugDoorId = 'reader-lab' | 'measure-highlighting'` and `DebugDoor = { id; title; href; commandId }` (the
  fields today's `doorOf` returns). A missing route row, or one with no path, throws
  `Error('DebugSection: no route row with a path for the door ' + id)`; a missing palette command throws
  `Error('DebugSection: no "Go to" command for ' + path + ', the door ' + id)`. `DEBUG_DOORS` is built from it as today. Match
  `GO_TO`'s element type if it is narrower than the parameter type above.

- [ ] **Step 1: Write the failing cases**:
  - `it('a door whose route row is gone fails by name, not as an undefined read')`:
    `expect(() => debugDoorOf('reader-lab', ROUTES.filter((r) => r.id !== 'reader-lab'))).toThrow('the door reader-lab')`.
  - `it('a door whose "Go to" command is gone fails by name')`:
    `expect(() => debugDoorOf('measure-highlighting', ROUTES, GO_TO.filter((g) => g.path !== '/settings/measure-highlighting'))).toThrow('the door measure-highlighting')`.
  - The door-click case finds each door by `[data-diagnostic="<id>"]` inside `[data-debug-doors]` and expects its
    `.settings-index-name` text to be exactly the door's title, in place of `new RegExp(`^${d.title}`)`; `DOORS` gains each
    door's `id`.
- [ ] **Step 2: Run, expect red**: the two new cases fail (no export).
- [ ] **Step 3: Implement** `debugDoorOf` as above.
- [ ] **Step 4: Run green**: `test/settings-debug.test.tsx test/command-layer.test.tsx test/command-registry.test.ts test/settings-frame.test.tsx`, and `npx tsc --noEmit`.
- [ ] **Step 5: Mutants**: M10 the route lookup back to a bare non-null read (`!`), the named-throw case red; M11 Reader lab's
  route title changed to `Reader laboratory` in `routes.ts`, the door-click case red (it was green on main: review 4499 FU5b).
  Record red counts.
- [ ] **Step 6: Commit** — `fix(settings): the Debug doors fail by name, and their click case reads the exact title (desktop polish wave 265, FU6 and FU5b)`.

### Task 4: the task note, the gates, one push

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/settings-debug-carries.md`

- [ ] **Step 1: Write the note**: what changed for a person; each follow-up's measure on `7a330d6fd2` and its outcome (FU1
  defect, built; FU2 wording plus the catalogue place, built; FU3 and FU4 corrections to the wave 214 note, written here, below;
  FU5a and FU5b proof gaps, closed; FU5c no longer reproduces, the rebrand rewrote the title pin; FU6a proof gap, closed; FU6b
  stands, held by the server's whole-sentence pin; FU6c, the sim mutation set's UB-9 replacement text, left: no one reads it and
  the mutant still unlinks the step); the red-first and green figures per case; the mutants M1 to M11 with their red counts; the
  corrections (M4 red 4 in 2 files, not 3; M5's pattern, with `go-${id}` surviving and `go-settings-${id}` killed by 5; M6 red 2
  in 2 files, not 1; F1's red-first also reds a server case; fix round 1 also changed `DebugSection`'s `doorOf`); any departure
  as `D-TBD-<slug>` with its reason; the evidence list.
- [ ] **Step 2: Gates before the push**: the whole-tree guards (server `single-definition/*`, `rings/*`, the word censuses,
  `growth-check`, `topology-clean --local`, `ci-ledger-guard`, `deviation-refs` after `git fetch origin main`, `dtbd`,
  `oss-metadata`, `citations`, `anchors`) and the private-name scan; the pwa and server type checks; every file this plan
  touched.
- [ ] **Step 3: Commit the note**, push once, open one draft PR from `ws/polish-settings-debug-265` naming the ticket in words;
  measure the fingerprint and send `wave-done`.

## Deviations found

None yet. A departure is written in the task note as `D-TBD-<slug>`; the coordinator allocates numbers.
