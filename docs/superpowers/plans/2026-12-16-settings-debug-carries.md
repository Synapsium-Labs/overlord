# Settings debug carries (desktop polish wave 265) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close what this wave can of review 4499's six follow-ups of wave 214 (the Debug section in Settings): a person who
follows an old link to Automation is told where the moved cards went, every operator-readable word that places a Debug card
names Debug and is held by a case, and the Debug doors fail by name.

**Architecture:** One pointer line on Automation, in the shape Security already uses for its moved Linear cards
(`SECURITY_MOVED_TEXT`, D-8932), linking the path constant the untrusted-build item itself writes. One census in the server
suite, a sibling of `manual-pointers.test.ts` sharing its file loader and comment test, that reads the shipped trees, the manual
and the deploy examples for a Debug card placed on its old page, and pins each place word that names Debug. Three words in the
manual, one in the deploy example, one in a mutant's replacement text. The Debug doors keep their lookup at module load and
gain named errors, as `startLine.ts`'s `routePathOf` already does. No stored item is rewritten; no route, wire field,
migration or Settings card moves; the route table is not touched.

**Tech Stack:** TypeScript, React, vitest (jsdom for pwa, node for server).

**Spec:** the brief of run 6200 (programme desktop-polish, wave 265, ticket `settings-debug-review-4499-carries`); review 4499's
"Follow-up" section (kept outside the tree, under the repository's shared git directory, never copied in); the wave 214 task note
`docs/superpowers/programs/desktop-polish/settings-debug.md`; the measurement mailed as `measured` (mail 65182), base
`7a330d6fd2`; the coordinator's scope ruling (call 6031), its answers (call 6035) and the plan review's changes (call 6036).

## Global Constraints

- Keep what wave 214 settled: one Debug section, the five cards it holds (Shadow lanes, Test box, Work in transcript folders,
  Box settings, Permission prompts), its two doors, and their order.
- No stored item rewritten; no server route, wire field or migration; no Settings card moved; `pwa/src/lib/routes.ts` not edited
  (call 6035: every screen and the palette read it, too wide for a closing wave).
- `shared/settingsCatalogue.ts` is not edited: its Shadow lanes place (`AT_SHADOW_LANES`) and the case that pins its old text
  move together in the settings S3 run's pull request (call 6035). The census skips that one line by name, with the reason.
- Red first: each defect has a case red on `main` and green at the tip, and a named mutant of the cure that turns it red; each
  proof gap closed has a mutant the new assertion kills. A case green on `main` is never counted among the red-first cases.
  Figures before and after, per case, go in the task note.
- Fixtures use made-up values only, neutral names such as `lane-a` and `project-a`. The repository is public.
- Source comments that name the old pages are history and stay (CLAUDE.md: read D-refs as history, don't delete them).
- Tests run only through `ccrc test -- <command>` from inside the package, vitest with `--maxWorkers=2`, in the foreground.
  Mutants run in the scratch clone under this session's temp root, never in the worktree.
- No existing file under `docs/superpowers/programs/` or `docs/superpowers/plans/` is edited; corrections to the wave 214 note
  go into the new task note.

## Review Focus

1. A person who opens an item written before wave 214 lands on Automation: the line must be visible without scrolling past
   fourteen cards, so it is drawn first on the page, before Stall watch (Task 1 asserts it precedes the first card heading).
2. The pointer's link is an in-console navigation: an ordinary click lands on Debug, a modified click is left to the browser
   (Task 1 asserts both).
3. A Debug card placed on its old page in a remedy, a place word or the manual, in any of the forms the tree uses
   (`Settings › Automation › Shadow lanes`, `Settings, Automation, Shadow lanes`, `Settings › Automation's **Test box**`,
   `Test box card (Settings, Automation)`): the census reds on each form (Task 2's guard-on-guard case); a phrasing outside
   those forms, or one split across lines, is held by the positive table, whose needles are counted over whitespace-collapsed
   text.
4. A comment line in a code file names an old page as history: the census leaves it alone; a `#` line in a deploy example or a
   line of the manual is what a person reads, so it is read (Task 2's guard-on-guard case).
5. A door route renamed, removed or left without a path, or its "Go to" command gone: the error names the door and what is
   missing, asserted as the whole message (Task 3).

---

### Task 1: Automation says where its moved cards went (FU1)

**Files:**
- Modify: `pwa/src/fleet/settingsText.ts` (after `SETTINGS_CARDS`, beside `SECURITY_MOVED_TEXT`)
- Modify: `pwa/src/screens/settings/AutomationSection.tsx`
- Test: `pwa/test/settings-debug.test.tsx`

**Interfaces:**
- Produces: `AUTOMATION_MOVED_TEXT = { note, link: 'Open Debug' } as const`, exported from `settingsText.ts`, whose `note` is
  built from the three cards' own titles (C10): `` `${shadowLanes.title}, ${testbox.title} and ${transcripts.title} are now in Debug.` ``
  over `SETTINGS_CARDS.automation`, which reads today `Shadow lanes, Test box and Work in transcript folders are now in Debug.`
  The section's name stays a literal: `SETTINGS_SECTIONS` lives in `lib/routes.ts` as a list, and reading one title from it
  needs a find-or-throw here, which is not direct; a case holds the word to that list instead. Doc comment in
  `SECURITY_MOVED_TEXT`'s shape (an item written before polish wave 214 names `/settings/automation`).
- Produces: on the Automation page, first, before its first card:
  `<p className="settings-note" data-automation-moved="">{note}{' '}<TextLink href={UNTRUSTED_BUILD_SETTINGS_PATH} onClick={inAppClick(UNTRUSTED_BUILD_SETTINGS_PATH)}>{link}</TextLink></p>`.
  The path is `shared/ledgers.ts`'s `UNTRUSTED_BUILD_SETTINGS_PATH`, the constant the untrusted-build item writes and whose doc
  comment already names the old items this line serves; Security's line links `LINEAR_PROJECTS_SETTINGS_PATH` the same way. So
  the pointer adds no third find-in-routes-or-throw (C5). A JSX comment in Security's words says why the line is there and that
  it goes once no open item names the old path.

- [ ] **Step 1: Write the words case, run it red, add the constant.** In a new
  `describe('FU1: an old link to Automation', …)`:
  `it('the pointer\'s words, and the section they name is Debug\'s')`:
  `expect(AUTOMATION_MOVED_TEXT).toEqual({ note: 'Shadow lanes, Test box and Work in transcript folders are now in Debug.', link: 'Open Debug' })`;
  the note ends with `` ` ${SETTINGS_SECTIONS.find((s) => s.id === 'debug')?.title}.` ``; and the note contains each of
  `SETTINGS_CARDS.automation.shadowLanes.title`, `.testbox.title`, `.transcripts.title`.
  Run `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/settings-debug.test.tsx`: the file fails to
  load (no export). Record that as the file's red, not as a per-case figure. Add the constant; the file is green.
- [ ] **Step 2: Write the line's cases**:
  - `it('an item written before the move links /settings/automation, and that page draws no Test box (green on main: the defect\'s ground)')`:
    `matchRoute('/settings/automation')?.route.id` is `'settings-automation'`; with `reads()`, `renderSettings('automation')`,
    `await settle()`, no `h3` named `SETTINGS_CARDS.automation.testbox.title`. Not a red-first case (C12).
  - `it('Automation\'s first line says where its moved cards went, and links the page that mounts the Test box card')`: find
    `[data-automation-moved]`; its text contains `AUTOMATION_MOVED_TEXT.note`; its one link
    (`getByRole('link', { name: AUTOMATION_MOVED_TEXT.link })`) has `href` equal to `UNTRUSTED_BUILD_SETTINGS_PATH` (the path
    whose page the existing case proves mounts the Test box card); the line comes before the first `h3` in document order
    (`compareDocumentPosition` has `DOCUMENT_POSITION_FOLLOWING` for the heading).
  - `it('the pointer is an in-console link: an ordinary click lands on Debug, a modified one is left to the browser')`: as the
    door-click case does, `navigate('/settings/automation')`, render the screen; a `metaKey` click is not prevented and the path
    stays; an ordinary click lands on `/settings/debug`.
- [ ] **Step 3: Run, expect red per case**: the same command; the second and third new cases fail, the first passes, every other
  case passes. Record each case's result.
- [ ] **Step 4: Implement** the line as above.
- [ ] **Step 5: Run green**, the same file, then the readers of Automation's page and of `settingsText.ts`:
  `test/settings-screen.test.tsx test/settings-frame.test.tsx test/settings-security.test.tsx test/tap-targets.test.tsx test/control-census.test.ts test/markup-census.test.ts test/literal-census.test.ts test/role-census.test.ts`
  and `npx tsc --noEmit` (through `ccrc test --`). If a census or a card-order pin counts the new `<p>`, stop and report: the
  control and markup census files are held by another programme's run, and the coordinator settles their timing.
- [ ] **Step 6: Mutants** (scratch clone, each alone, the settings-debug file run each time, results per case): M1 the `<p>`
  removed; M2 the link's `href` set to `/settings/automation`; M3 the Test box title dropped from the note's list; M4 the line
  moved after the last card; M4b the link's `onClick` removed. Each must red at least one FU1 case.
- [ ] **Step 7: Commit** — `feat(settings): Automation says where its moved cards went (desktop polish wave 265, FU1)`.

### Task 2: every place word that names a Debug card says Debug, and a census holds them (FU2, FU5a, FU6c)

**Files:**
- Create: `server/test/shippedTexts.ts`
- Modify: `server/test/manual-pointers.test.ts` (imports the shared parts; its cases unchanged)
- Create: `server/test/debug-card-places.test.ts`
- Modify: `deploy/ccrc.env.example` (the Test box line, about line 740)
- Modify: `docs/manual/README.md` (three places: the `transcript_work` doctor row; the box settings record paragraph,
  "Settings › Updates shows it per node / in a read-only **Box settings** card", which sits on two lines; the test box paragraph,
  "Settings › Automation's **Test box** card (TB10)")
- Modify: `server/test/sim/approvalEnvelopeSets.ts` (UB-9's replacement text only)

**Interfaces:**
- Produces (C6): `server/test/shippedTexts.ts` exports `ROOT`, `SHIPPED = ['ccd', 'deploy', 'install.sh', 'pwa/src', 'ui/src', 'shared', 'server/src', 'agent/src'] as const`,
  `COMMENT_LINE = /^\s*(?:#|\/\/|\*|\/\*)/`, `readTexts(files: readonly string[]): readonly { file: string; text: string }[]`
  (today's loader in `manual-pointers.test.ts`: regular files only, a file with a NUL byte skipped) and
  `codeLineHits(file: string, text: string, pattern: RegExp): string[]` (`<file>:<line>` for each non-comment line matching).
  Each test keeps its own one-line `execFileSync('git', ['ls-files', '-z', '--', ...SHIPPED], …)` call and hands the names to
  `readTexts`: CI's fast plan picks a whole-tree guard by finding that call in the test's own source (`.github/ci/fast-plan.mjs`,
  `TREE_READER`), so moving the call into the helper would drop both tests from every pull request's run. A comment in the
  helper says so.
- Consumes: `MANUAL_PATH` from `server/test/manualText.ts` (so CI's manual readers include the census).
- Produces: the census. Shipped code files are read through `codeLineHits`; every line of `MANUAL_PATH` and each
  `deploy/*.example` is read whole, where a `#` line is what a person reads. The root `README.md` is not read: it names no
  Settings page and no card (C11).
  `CARDS = ['Shadow lanes', 'Test box', 'Work in transcript folders', 'Box settings', 'Permission prompts']`,
  `OLD = ['Automation', 'Updates', 'Security']`, one `PLACE` regex built from them with two forms:
  `Settings(?: ›|,) <OLD>(?:'s \*\*| › |, )<CARD>` and `<CARD>\*{0,2} card \(Settings(?: ›|,) <OLD>\)`.
  `SKIPPED = [{ file: 'shared/settingsCatalogue.ts', line: "const AT_SHADOW_LANES = 'Settings › Automation › Shadow lanes';" }]`,
  matched on the whole trimmed line, with the reason in a comment: the settings S3 run's held case pins that text, and the word
  and its pin move together in that run's pull request (call 6035). A header comment says why the card list is hand-kept (the
  titles live in the pwa's `SETTINGS_CARDS`, which a server test does not import) and names the census's known width (a place
  split across a line, and phrasings outside the two forms, are held by the positive table only).

- [ ] **Step 1: Move the shared parts** into `shippedTexts.ts` and point `manual-pointers.test.ts` at them, the `git ls-files`
  call staying in the test. Run `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/manual-pointers.test.ts`
  green before and after (its three cases unchanged); commit on its own:
  `test(manual-pointers): share the shipped-file loader and comment test (desktop polish wave 265)`.
- [ ] **Step 2: Write the failing census** `server/test/debug-card-places.test.ts`,
  `describe('a Debug card is placed on Debug, in every word a person reads', …)`:
  - `it('the scan read the shipped trees, the manual and the deploy examples')`: more than 1000 files; among them
    `ccd/ccrc-doctor-checks`, `shared/settingsCatalogue.ts`, `deploy/ccrc.env.example` and `MANUAL_PATH`. Green on main.
  - `it('no line a person reads places a Debug card on Automation, Updates or Security')`: hits as `<file>:<line>`, less
    `SKIPPED`, equal `[]`. Red on main with exactly `deploy/ccrc.env.example:<n>` and `docs/manual/README.md:<n>`.
  - `it('the one skipped line is the catalogue\'s Shadow lanes place, and nothing else is skipped')`: `SKIPPED` has one entry,
    and that line is in `shared/settingsCatalogue.ts`'s text, or the place is already Debug there (either way green: the skip is
    harmless after S3 lands, and the note carries its removal).
  - `it('each place form is a hit, its Debug form and a code comment are not (the guard on the guard)')`: hits —
    `const AT = 'Settings › Automation › Shadow lanes';`, `'(Settings, Automation, Shadow lanes)'`,
    `Settings › Automation's **Test box** card (TB10)`, `# The Test box card (Settings, Automation) writes`,
    `Settings › Updates › Box settings`, `Settings › Security › Permission prompts`; passes — each with Debug in place of the old
    section, and `// D-8274: Settings › Automation › Shadow lanes, the one card` read as a code file's comment. The same `#` line
    read as a deploy example is a hit. Green on main.
  - `it('every place word that names a Debug card names Debug')`: a table of `{ file, needle, count }`, each counted exactly as
    `split(needle).length - 1` over the file's text with every run of whitespace collapsed to one space (C2: the manual's Box
    settings sentence sits on two lines):
    P1 `shared/coordinatorAdvisor.ts` `(Settings › Debug › Shadow lanes)` 1; P2 `shared/plainAutoMemory.ts`
    `(Settings › Debug › Shadow lanes)` 1; P3 `server/src/continuity/quiz.ts` `(Settings, Debug, Shadow lanes)` 1;
    P4 `server/src/buildCaptureLane.ts` `Settings › Debug › Test box` 1; P5 `ccd/ccrc-doctor-checks`
    `Test box card (Settings › Debug)` 1; P6 `ccd/ccrc-doctor-checks` `(Settings › Debug › Shadow lanes)` 1;
    P7 `deploy/ccrc.env.example` `Test box card (Settings, Debug)` 1; P8 `MANUAL_PATH`
    `Settings › Debug › Work in transcript folders` 1; P9 `MANUAL_PATH`
    `Settings › Debug shows it per node in a read-only **Box settings** card` 1; P10 `MANUAL_PATH`
    `Settings › Debug's **Test box** card` 1; P11 `server/test/sim/approvalEnvelopeSets.ts` `` `Open Settings › Debug and find `` 1.
    Red on main (P7 to P11 count 0).
- [ ] **Step 3: Run, expect red**: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/debug-card-places.test.ts`:
  the second and fifth cases red, the others green. Record each.
- [ ] **Step 4: Fix the words**: the deploy example's line reads `# The Test box card (Settings, Debug) writes …` (the rest
  unchanged); the manual's three places take the needles above, the rest of each sentence and its line breaks unchanged (the
  transcript row ends `… shown in Settings › Debug › Work in transcript folders (D-7898)`; the Box settings sentence changes
  `Updates` to `Debug` only); UB-9's `new` text reads `` '`Open Settings › Debug and find' `` (FU6c: the mutant still unlinks the
  step, it only stops naming the old page).
- [ ] **Step 5: Run green**: the census; `test/manual-pointers.test.ts`; the guards that read these files, each that exists:
  `test/manual-links.test.ts test/manual-readers.test.ts test/anchors.test.ts test/docs-parity.test.ts test/docs-budget.test.ts`;
  the readers of a catalogue place (C9), though this wave does not edit the catalogue:
  `test/settings-planner.test.ts test/settings-apply-route.test.ts test/settings-doc-check.test.ts test/settings-catalogue-census.test.ts`;
  `test/approval-untrusted-build.test.ts` and the mutation floors' untrusted-build set (`test/sim/mutation-floors.test.ts`,
  narrowed with `-t` to the set holding UB-9 if the file allows it), which must still kill UB-9; and the server type check of
  the tests (`npx tsc --noEmit -p test/tsconfig.tests.json`).
- [ ] **Step 6: Mutants** (scratch clone, each alone, the census run each time, results per case). One per positive needle (C4),
  each putting that line's place back to its old page: MP1 to MP11 for P1 to P11 (MP9 back to `Updates`, the others to
  `Automation`); each must red the positive table, and the note records which also red the second case. Then the guard's own:
  M5 the comment skip applied to the deploy examples too (guard-on-guard case red); M6 `SKIPPED` widened to match any line of
  `shared/settingsCatalogue.ts` (the skip case red); M7 the whitespace collapse removed (P9 red at the tip).
- [ ] **Step 7: Commit** — `fix(settings): every word that places a Debug card says Debug, held by one census (desktop polish wave 265, FU2, FU5 and FU6)`.

### Task 3: the Debug doors fail by name, and the click case reads the exact title (FU6a runtime half, FU5b)

**Files:**
- Modify: `pwa/src/screens/settings/DebugSection.tsx` (`doorOf`)
- Test: `pwa/test/settings-debug.test.tsx`

**Interfaces:**
- Produces: `export function debugDoorOf(id: DebugDoorId, routes: readonly Route[] = ROUTES, goTo: readonly { id: string; path: string }[] = GO_TO): DebugDoor`
  with `export type DebugDoorId = 'reader-lab' | 'measure-highlighting'` and `DebugDoor = { id; title; href; commandId }` (the
  fields today's `doorOf` returns). A missing route row, or one whose `path` is `null`, throws
  `Error('DebugSection: no route row with a path for the door ' + id)`; a missing palette command throws
  `Error('DebugSection: no "Go to" command for ' + path + ', the door ' + id)`. `DEBUG_DOORS` is built from it as today. Match
  `GO_TO`'s element type if it is narrower than the parameter type above. The door ids stay a hand-written union: typing them
  from the route ids needs the route table's ids as literal types, which they are not today (`Route.id` is `string`, and the
  table spreads a mapped list), and the route table is not edited in this wave (call 6035).

- [ ] **Step 1: Write the failing cases**, each asserting the whole message (`toThrow(new Error(<message>))`):
  - `it('a door whose route row is gone fails by name, not as an undefined read')`:
    `debugDoorOf('reader-lab', ROUTES.filter((r) => r.id !== 'reader-lab'))` throws
    `DebugSection: no route row with a path for the door reader-lab`.
  - `it('a door whose route row has no path fails by name')`: the same with the `reader-lab` row replaced by
    `{ ...row, path: null }`; the same message.
  - `it('a door whose "Go to" command is gone fails by name')`:
    `debugDoorOf('measure-highlighting', ROUTES, GO_TO.filter((g) => g.path !== '/settings/measure-highlighting'))` throws
    `DebugSection: no "Go to" command for /settings/measure-highlighting, the door measure-highlighting`.
  - The door-click case finds each door by `[data-diagnostic="<id>"]` inside `[data-debug-doors]` and expects its
    `.settings-index-name` text to be exactly the door's title, in place of `new RegExp(`^${d.title}`)`; `DOORS` gains each
    door's `id`.
- [ ] **Step 2: Run, expect red**: the file fails to load (no export); record it as the file's red. Per-case figures come from
  the mutants in Step 5.
- [ ] **Step 3: Implement** `debugDoorOf` as above.
- [ ] **Step 4: Run green**: `test/settings-debug.test.tsx test/command-layer.test.tsx test/command-registry.test.ts test/settings-frame.test.tsx`, and `npx tsc --noEmit`.
- [ ] **Step 5: Mutants** (scratch clone, each alone, results per case): M8 the route lookup back to a bare non-null read (`!`)
  with no throw (route-gone case red); M9 the path check deleted (path-null case red: the error then names the "Go to" lookup);
  M10 the "Go to" lookup back to a bare non-null read (command-gone case red); M11 Reader lab's route title changed to
  `Reader laboratory` in `routes.ts` (in the scratch clone only), recorded per case on main and at the tip: at the tip the
  door-click case is red; on main it was green (review 4499 FU5b). Name in the note every case M11 turns red, in every file run.
- [ ] **Step 6: Commit** — `fix(settings): the Debug doors fail by name, and their click case reads the exact title (desktop polish wave 265, FU6 and FU5b)`.

### Task 4: the task note, the gates, one push

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/settings-debug-carries.md`

- [ ] **Step 1: Write the note**: what changed for a person; each follow-up's measure on `7a330d6fd2` and its outcome:
  - FU1 defect, built. The live count of open items still naming `/settings/automation` was unreadable (the item list of the
    programme that raises them refused this run, `not-your-programme`); the population is small because the item is raised
    once per build whose capture is given up and is never rebuilt while open, and every item raised since wave 214 names
    `/settings/debug`.
  - FU2 wording, built: the deploy example, the manual's three places, the census. The catalogue's Shadow lanes place is
    skipped by name and carried (below).
  - FU3 and FU4 corrections to the wave 214 note, written here: M4 red 4 in 2 files, not 3; M5's pattern, with `go-${id}`
    surviving and `go-settings-${id}` killed by 5; M6 red 2 in 2 files, not 1; F1's red-first also reds a server case; fix round
    1 also changed `DebugSection`'s `doorOf`.
  - FU5a and FU5b proof gaps, closed (the positive table; the exact-title door case).
  - FU5c no longer reproduces: at `7a330d6fd2`, `pwa/test/settings-frame.test.tsx` line 113 pins
    `` `${s.title} · Settings · Overlord` `` and line 514 `'The Overlord · Settings · Overlord'`.
  - FU6a: the runtime half built (named errors, three cases, three mutants); typing the door ids from the route ids stays
    open, because the route ids are plain strings today and the route table was not edited (call 6035). Not closed.
  - FU6b covered: at `7a330d6fd2`, `server/test/untrustedBuildItemCases.ts` line 52 pins the step's whole sentence, run by
    `server/test/approval-untrusted-build.test.ts`.
  - FU6c built: UB-9's replacement text names Debug, held by P11; the mutant still killed.
  - Carries: the catalogue's `AT_SHADOW_LANES` to Debug with its pin in the settings S3 run's held case (that run's pull
    request; if it declines, a later wave takes it, and the census's `SKIPPED` entry goes then); typing the door ids from the
    route ids.
  Then the red-first and green figures per case (a case green on main named as such, never counted red-first); the mutants
  M1 to M11, M4b and MP1 to MP11 with the cases each turned red; any departure as `D-TBD-<slug>` with its reason; the
  evidence list.
- [ ] **Step 2: Gates before the push**: the whole-tree guards (server `single-definition/*`, `rings/*`, the word censuses,
  `growth-check`, `topology-clean --local`, `ci-ledger-guard`, `deviation-refs` after `git fetch origin main`, `dtbd`,
  `oss-metadata`, `citations`, `anchors`) and the private-name scan; the pwa and server type checks; every file this plan
  touched.
- [ ] **Step 3: Commit the note**, push once, open one draft PR from `ws/polish-settings-debug-265` naming the ticket in words;
  measure the fingerprint and send `wave-done`.

## Deviations found

Each departure is written here and in the task note; the coordinator issued the numbers (D-9868 to D-9870).

- **D-9868** — red is a failed case, not a failed load. Tasks 1 and 3 said the test file fails to load on the missing
  export. In vitest a missing named export imports as `undefined`, so the file loads and each new case fails on its own.
  Task 1's three red cases: the words case and the first-line case fail as an `AssertionError`, the in-console-link case
  as a `TypeError` (reading `link` of `undefined`). Task 3's three fail as a `TypeError` (`debugDoorOf is not a
  function`). The red runs record each kind, per case (measured again in fix round 1). Each case was still red before its
  cure.
- **D-9869** — the census's hit functions. Task 2's census keeps its reading rule and its skip in two small functions of the test
  file, `readHits` and `skippedHits`, which its cases call, so that M5 and M6 have a target; the plan had them inline.
- **D-9870** — the helper move rewires its caller. The helper move commit also points `manual-pointers.test.ts`'s `pointerHits` at
  the shared `codeLineHits` and its loader at `readTexts`, beyond an import swap; its own `git ls-files` call stays, and its
  three cases are green before and after.
