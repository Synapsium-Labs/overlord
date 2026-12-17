# Settings debug carries: the task note (desktop polish wave 265, run 6200)

The note for wave 265, which closes what one wave can of review 4499's six follow-ups of wave 214 (the Debug section in
Settings, note `settings-debug.md`). It was written by the wave's worker for the coordinator to fold into the ledger. The
plan is `docs/superpowers/plans/2026-12-16-settings-debug-carries.md`. Every follow-up was measured on `main` at
`7a330d6fd2`, the wave's base. Each figure below says whether it was **measured** (read on the tree, or from a test run in
this wave) or **inferred**.

## 1. What changed for a person

- **Automation says where its moved cards went.** The first line of Settings › Automation now reads "Shadow lanes, Test box
  and Work in transcript folders are now in Debug.", followed by an **Open Debug** link. The line comes before Stall watch,
  the first card. An item written before wave 214 tells a person to open `/settings/automation` and find the Test box there.
  That person now lands one tap from the card. The link stays inside the console: an ordinary click goes to Debug, and a
  modified click is left to the browser. The words are built from the three cards' own titles (`AUTOMATION_MOVED_TEXT`,
  `pwa/src/fleet/settingsText.ts`), in the shape Security already uses for its moved Linear cards (`SECURITY_MOVED_TEXT`,
  D-8932). The link's target is the path the untrusted-build item itself writes (`UNTRUSTED_BUILD_SETTINGS_PATH`,
  `shared/ledgers.ts`).
- **Every word that places a Debug card now says Debug.** Five places were fixed:
  - the deploy example (`deploy/ccrc.env.example`, the Test box keys);
  - three places in the manual: the transcript-work doctor row, the box settings sentence and the test box section's
    opening;
  - and, in fix round 1, the refusal a person meets when The Overlord cannot start because a lane is not live
    (`overlord-lanes-unarmed`, `pwa/src/lib/refusalWords.ts`): "Set it live in Settings, on the Shadow lanes card." now
    reads "Set it live on the Shadow lanes card, in Settings › Debug." (review 6219, F7, ruled in scope).

  One census holds them, `server/test/debug-card-places.test.ts`. It reads the shipped trees, the manual and the deploy
  examples for a Debug card placed on its old page. It also counts, once each, the fifteen place words that name Debug
  (eleven from the build, four added in fix round 1).
- **The Debug doors fail by name.** If a door's route row is missing, or has no path, or its "Go to" command is missing,
  the console now throws an error that names the door (`debugDoorOf`, `pwa/src/screens/settings/DebugSection.tsx`). Before,
  the same case threw an unnamed `TypeError` while loading the module.

Nothing else moved. No stored item is rewritten. No server route, wire field or migration changes, and no Settings card
moves. `pwa/src/lib/routes.ts` and `shared/settingsCatalogue.ts` are not edited (call 6035).

## 2. The six follow-ups: measured on `7a330d6fd2`, and their outcome

| FU | Measured on main | Outcome |
|---|---|---|
| FU1 | **Defect.** An item written before wave 214 links `/settings/automation`. That page draws 14 cards, none of them Test box, with no word "Test box" and no link to Debug. Measured in jsdom and in real Chrome over the production build. | **Built** (Task 1). The live count of open items still naming `/settings/automation` is **unmeasured**: the item list of the programme that raises them refused this run (`not-your-programme`). The population is **inferred** to be small. The item is raised once for each build whose capture is given up, it is not raised again while open, and every item raised since wave 214 names `/settings/debug`. |
| FU2 | **Wording.** The deploy example's Test box line and three places in the manual. Beyond the review: the settings catalogue's Shadow lanes place, `AT_SHADOW_LANES`, which the settings planner shows a person. | **Built** (Task 2), except the catalogue line. That line is skipped by name in the census and carried (§7). |
| FU3, FU4 | **Wording.** The wave 214 note's §8 figures and its opening sentence on fix round 1 still stand as written. | **Corrected here** (§3). The old note is not edited. |
| FU5a | **Proof gap.** Of the six Debug place words in source, only the capture push was pinned. | **Closed** (Task 2): the census's positive table, P1 to P11. |
| FU5b | **Proof gap.** The door-click case found each door by a title-prefix pattern (`^${title}`). | **Closed** (Task 3): the case reads the exact `.settings-index-name` text of `[data-diagnostic="<id>"]`. |
| FU5c | **No longer reproduces.** `pwa/test/settings-frame.test.tsx` line 113 pins `` `${s.title} · Settings · Overlord` ``, and line 514 pins `'The Overlord · Settings · Overlord'`. | Nothing to build. |
| FU6a | **Proof gap.** A renamed door route made the suites that load the Debug page fail at import with an unnamed `TypeError`, and the type check was silent. Measured again in fix round 1 over 53 pwa files (§3): 18 suites fail at import, 14 cases are red in 5 more, and one more file fails at file level. An earlier text said three suites. | **Runtime half built** (Task 3): named errors, three cases, three mutants. **Typing stays open:** the door ids are still a hand-written union. Typing them from the route ids needs the route table's ids as literal types, which they are not today (`Route.id` is `string`), and the route table is not edited in this wave (call 6035). Carried (§7). |
| FU6b | **Covered.** `server/test/untrustedBuildItemCases.ts` line 52 pins the step's whole sentence ("on the Debug page" beside the constant's path), and `server/test/approval-untrusted-build.test.ts` runs it. | Nothing to build. |
| FU6c | **Wording.** UB-9's replacement text in the untrusted-build mutation set said "Open Settings › Automation and find". | **Built** (Task 2). It now names Debug, and P11 holds it. The untrusted-build set in the mutation floors still kills UB-9 (measured: the set's case in `server/test/sim/mutation-floors.test.ts`, 1 passed). |

## 3. Corrections to the wave 214 note (FU3, FU4)

The wave 214 note is unchanged since it merged (re-read at `7a330d6fd2`). Its three mutants were **measured again in fix
round 1** (review 6219, F1), each alone on `7a330d6fd2`, over one named file set. An earlier text of this section copied
review 4499's figures for M4 and M5 without naming a file set, and they did not reproduce. These replace them.

**The file set (53 files under `pwa/test/`).** The 49 files `vitest related src/screens/settings/DebugSection.tsx` lists
on `7a330d6fd2`: accounts-one-poll, app-detail-boundary, app-docs-boundary, app-lazy, app-pane-reset-timing, app,
auth-door, auth-login, auth-passkey, auth-resume-banner, box-settings-card, box-token-card, command-layer, danger-buttons,
delegation-adopt-section, docs-folders-tab, docs-folders, docs-own-tab, docs-tab-links, face-mark,
fleet-characterization, fleet-empty-projects, instrument-list, instrument-shell, linear-section, machinery-menu,
main-bootstrap, overview-card, overview-handle, overview-timers-workstate, phone-bar, refined-phone, refined-shell,
render-fanout, run-detail, settings-debug, settings-frame, settings-integrations, settings-screen, settings-security,
settings-updates, skin-boot, skin-switch, status-programmes, tap-targets, update-indicator, update-sweep-line,
w7-session-path and whats-new-sheet. Plus the four of the reviewer's eleven that vitest does not relate: command-registry,
untrusted-build-item-link, overlord-place and settings-last-view. Unmutated, 1910 cases ran and 1 was red:
`auth-resume-banner`'s 360 px banner case, which went red and green across the runs with no mutant in its path (a load
flake, not counted below).

- **§8, M4** (the Test box line removed from `DebugSection.tsx`): **5 cases red in 3 files**, not 3. `settings-debug` 3
  (the mount-order case, the untrusted-build path case and the exactly-once case), `box-settings-card` 1 ("is the fourth
  card on Debug") and `settings-frame` 1 (the scope-and-purpose census). No file failed at import.
- **§8, M5's pattern** (the door's command id written by a pattern, not read from `GO_TO`). With `go-settings-${id}`:
  **9 cases red in 3 files**: `settings-debug` 3, `settings-frame` 4 and `command-layer` 2. With `go-${id}`: 0 cases red,
  because that pattern spells both doors' real command ids (`go-reader-lab`, `go-measure-highlighting`), so it is an
  equivalent mutant on today's table, not a survivor.
- **§8, M6** (Box settings drawn for an empty node list: `nodes.length > 0 &&` removed in `DebugSection.tsx`): **2 cases
  red in 2 files**, not 1: `box-settings-card` 1 and `settings-debug` 1.
- **FU6a's renamed door route** (Reader lab's route id `reader-lab` written `reader-lab-x` in `routes.ts`, the path left):
  18 files fail at import, each with `TypeError: Cannot read properties of undefined (reading 'path')`: auth-door,
  auth-passkey, box-settings-card, box-token-card, command-layer, danger-buttons, delegation-adopt-section, docs-folders,
  linear-section, settings-debug, settings-frame, settings-integrations, settings-screen, settings-security,
  settings-updates, tap-targets, update-sweep-line and whats-new-sheet. 14 cases are red in files that load: `app` 6,
  `app-detail-boundary` 1, `app-docs-boundary` 1, `command-registry` 4 and `refined-phone` 2. `skin-switch` fails at file
  level with no failed case.
- **§8, F1's red-first** also turns a server case red, not only the pwa cases.
- **The opening sentence** says fix round 1 changed words only in `shared`, `server` and `ccd`, plus one path. Fix round 1
  also changed `DebugSection`'s `doorOf`.

## 4. Red first and green, per case

All runs used `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 …` from inside the package, unless a line says
otherwise. A case that was green on `main` is named as such, and it is not counted among the red-first cases.

### Task 1 (FU1): `pwa/test/settings-debug.test.tsx`, describe `FU1: an old link to Automation`

Red was measured on the worktree, before the constant and the line existed: 3 failed and 13 passed, of 16.

| Case | Before | After |
|---|---|---|
| The words case: the note names the three moved cards and Debug | red (`AssertionError`: expected `undefined` to deeply equal the words; `AUTOMATION_MOVED_TEXT` imports as `undefined`, see §6, D-9868) | green |
| An item written before the move links `/settings/automation`, and that page draws no Test box | **green on main** (the ground case, not counted) | green |
| The first line says where the moved cards went, before the first card heading | red (`AssertionError`: `the pointer line` is null) | green |
| The pointer is an in-console link: an ordinary click lands on Debug, a modified click is left to the browser | red (`TypeError` reading `link`) | green |

After: 16 of 16 passed. These readers also passed (measured):
- `settings-screen`, `settings-frame`, `settings-security` and `tap-targets`, run together: 423 passed.
- `markup-census`, `control-census`, `literal-census` and `role-census`, run together: 40 passed.
- The pwa `tsc --noEmit`: clean.

One combined run of all nine files, at load 14, had 8 of 9 files green. `markup-census`'s "reads markup at all" case timed
out at 5000 ms. That case parses the whole tree, and it passes alone, so this is **inferred** to be a load timeout.

### Task 2 (FU2, FU5a, FU6c): `server/test/debug-card-places.test.ts`

The helper move came first, as its own commit (`3502dc64cc`). `server/test/shippedTexts.ts` now holds the shipped-file
loader, the comment test and the line-hit function. `server/test/manual-pointers.test.ts` imports them and keeps its own
`git ls-files` call. Its 3 cases passed before the move and after it (measured). The census is a second commit.

Red was measured on the worktree with the words as `main` has them: 2 failed and 3 passed, of 5.

| Case | Before | After |
|---|---|---|
| 1. The scan reads the shipped trees, the manual and the deploy examples (breadth) | **green on main** (guard, not counted) | green |
| 2. No line a person reads places a Debug card on its old page, less `SKIPPED` | **red**: exactly `deploy/ccrc.env.example:740` and `docs/manual/README.md:7994` | green |
| 3. The one skip matches one line, the catalogue's `AT_SHADOW_LANES` | **green on main** (guard, not counted) | green |
| 4. Guard on the guard: each place form is a hit, its Debug twin is not, a code comment is not, and a deploy example's `#` line and a manual line are | **green on main** (guard, not counted) | green |
| 5. Every place word that names Debug is counted once, over whitespace-collapsed text (P1 to P11) | **red**: P7 to P11 counted 0, and P1 to P6 counted 1 | green |

Two of the census's hits are fixed lines that case 2 does not name. The manual's transcript-work row (P8) and its box
settings sentence (P9) were stale on `main`, but outside case 2's two forms. P8 has no card after the page, and P9 is split
across a line. Case 5 alone held them red.

After, 12 files passed in one run (333 tests): `debug-card-places` (5), `manual-pointers` (3), `manual-links`,
`manual-readers`, `anchors`, `docs-parity`, `docs-budget`, `settings-planner`, `settings-apply-route`, `settings-doc-check`,
`settings-catalogue-census` and `approval-untrusted-build`. The untrusted-build set's case in the mutation floors also
passed (1 passed).

### Task 3 (FU6a, FU5b): `pwa/test/settings-debug.test.tsx`

Red was measured on the worktree before `debugDoorOf` existed: 3 failed and 16 passed, of 19.

| Case | Before | After |
|---|---|---|
| A door whose route row is gone fails by name, not as an undefined read | red (`TypeError: debugDoorOf is not a function`) | green |
| A door whose route row has no path fails by name | red (same) | green |
| A door whose "Go to" command is gone fails by name | red (same) | green |
| The door-click case, now reading the exact title | **green on main** (proof gap: M11 below is its measure, not counted) | green |

After, these passed: `settings-debug`, `command-layer` and `command-registry` in one run (114 tests), and `settings-frame`
in a second run (34 tests). Both runs used `--testTimeout=60000`. Under load 20, `command-registry`'s "the palette's words
have one home" took 9 to 10 s, past the default 5 s. It is a tree scan this wave does not touch.

## 5. Mutants

Each mutant was run alone in a scratch clone under the session's temp root, and the clone was restored after each one.
None was run in the worktree.

| Mutant | Edit | Cases turned red |
|---|---|---|
| M1 | The pointer `<p>` removed | first-line case; in-console-link case (2 of 16) |
| M2 | Link `href` set to `/settings/automation` | first-line case (1 of 16) |
| M3 | Test box's title dropped from the note | words case (1 of 16) |
| M4 | The line moved after the last card | first-line case (1 of 16) |
| M4b | The link's `onClick` removed | in-console-link case (1 of 16) |
| MP1 | `shared/coordinatorAdvisor.ts`'s place (P1) back to Automation | census cases 2 and 5 |
| MP2 | `shared/plainAutoMemory.ts` (P2) | cases 2 and 5 |
| MP3 | `server/src/continuity/quiz.ts`'s `(Settings, Debug, Shadow lanes)` (P3) | cases 2 and 5 |
| MP4 | `server/src/buildCaptureLane.ts` (P4) | cases 2 and 5 |
| MP5 | `ccd/ccrc-doctor-checks`'s Test box remedy (P5) | cases 2 and 5 |
| MP6 | `ccd/ccrc-doctor-checks`'s Shadow lanes remedy (P6) | cases 2 and 5 |
| MP7 | `deploy/ccrc.env.example` (P7) | cases 2 and 5 |
| MP8 | The manual's transcript-work row back to `shown in Settings › Automation (D-7898)` | case 5 only (no card follows the page, so the form is outside case 2) |
| MP9 | The manual's box settings sentence back to `Updates` | case 5 only (split across a line, which case 2 does not read) |
| MP10 | The manual's Test box paragraph back to Automation | cases 2 and 5 |
| MP11 | UB-9's `new` text back to `Settings › Automation` | case 5 only (a test file is outside case 2's scan) |
| M5 | The comment skip applied to deploy examples too | case 4 only |
| M6 | The skip's matcher widened to any non-blank line | case 3 only (the skip matched 510 lines) |
| M7 | The whitespace collapse removed | case 5 only (P9 counted 0) |
| M12 | The deploy-example test back to top-level files only (`deploy/<name>.example`; the whole-branch review's fix, which reads `deploy/testbox/ccrc.env.example` and any other example in a subfolder whole) | case 4 only (1 of 5): its new subfolder line. Red on the worktree before the widening, the same case. |
| M8 | The route lookup back to a bare non-null read, with no throw | route-gone case (1 of 19) |
| M9 | The path check deleted | path-null case (1 of 19; the message then names the "Go to" lookup with `null`) |
| M10 | The "Go to" lookup back to a bare non-null read | command-gone case (1 of 19) |
| M11 | Reader lab's route title set to `Reader laboratory` (in `routes.ts`, in the clone only) | **At the tip, 5 cases red in 3 of 4 files.** `settings-debug` 3: the mount-order case, the `DEBUG_DOORS` case, and **the door-click case**. `command-registry` 1: the R19 measurement-page case. `settings-frame` 1: "Reader lab is a door on the Debug page, after its cards". `command-layer` 0. **On `main`, 4 cases red in 3 of 4 files**: the same cases, less the door-click case, which stayed green (its `^Reader lab` prefix matched). The only difference between `main` and the tip is the door-click case turning red: FU5b. |

## 6. Departures

The coordinator issued the numbers, D-9868 to D-9870, and each departure is also listed in the plan's Deviations found
section.

- **D-9868 (red is a failed case, not a failed load).** Tasks 1 and 3 said a test file importing a missing export would fail
  to load. In vitest, a missing named export imports as `undefined`, so the file loads and each new case fails on its own.
  The kind of red differs by case (measured again in fix round 1, §10): Task 1's words case and first-line case fail as an
  `AssertionError`, and its in-console-link case as a `TypeError` (reading `link` of `undefined`); Task 3's three cases
  fail as a `TypeError` (`debugDoorOf is not a function`). An earlier text of this entry said every case failed as a
  `TypeError`, which was wrong for two of Task 1's three. The red-first claim is unchanged: each case was red before its
  cure.
- **D-9869 (the census's hit functions).** The plan's census had its reading rule and its skip inline. For M5 and M6 to have a target
  a case calls, Task 2 put them in two small functions in the test file: `readHits` (how a file is read: a code file less
  its comment lines, a deploy example or the manual whole) and `skippedHits` (what `SKIPPED` matches). Cases 2, 3 and 4 call
  them.
- **D-9870 (the helper move rewires its caller).** The helper move commit did more than swap imports. `manual-pointers.test.ts`'s
  `pointerHits` now calls the shared `codeLineHits`, and its file loader is the shared `readTexts`; its `git ls-files` call
  stays in its own source, which CI's fast plan needs. Behaviour is identical: the 3 cases passed before and after
  (measured).

## 7. Carries

- **The catalogue's Shadow lanes place** (`AT_SHADOW_LANES` in `shared/settingsCatalogue.ts`, which the settings planner
  shows a person on Check and Apply) moves to Debug together with the case that pins its old text. Both move in the settings
  S3 run's pull request, which holds those files (call 6035). If that run declines, a later wave takes it. The census's
  case 3 accepts the line in either form, so it stays green when the word moves (written exactly
  `Settings › Debug › Shadow lanes`). Taking the `SKIPPED` entry out means deleting or rewriting case 3 in the same change,
  because case 3 reads `SKIPPED[0]`.
- **Typing the Debug door ids from the route ids** (FU6a's second half). This needs the route table's ids as literal types.
  Open until a wave may edit `pwa/src/lib/routes.ts`.

## 8. Evidence

- Plan: `docs/superpowers/plans/2026-12-16-settings-debug-carries.md` (approved at `47b16644b8`).
- Commits:
  - `4fe43c6bb4` (Task 1);
  - `3502dc64cc` and `712cf7fe54` (Task 2);
  - `3f9a937dec` (Task 3);
  - the note, with its review corrections and the issued numbers;
  - `067dd0e837`, the whole-branch review's fix (M12);
  - a gate fix: the census's guard case wrote its made-up code file's expected hit as a literal `.ts` name with `:1` after it, and the citation guard reads that as an added line citation. The case now names the file once, as a constant, and the citation guard is green.
- Reviews: each task had a task review, all approved; the whole branch had one review, whose fixes were re-reviewed, every finding addressed.

## 9. Gates before the push (measured)

At load 10 to 27, with the test slice's 12G cap killing a process in two runs, the whole-tree guards were run in batches:
- The citation, D-TBD, deviation, ledger-guard, metadata, anchor and topology guards, the census and the manual pointer census:
  10 of 10 files.
- `growth-check` and the touched docs and settings readers: 9 of 9 files.
- `single-definition`: 49 of 65 files green in the batch. The other 16 timed out at 20 s, and passed alone with a
  longer limit (1001 tests).
- `rings`: 11 of 12 files. `watcher-store-port`'s setup hook timed out at 60 s during a memory kill, and the file passed
  alone (23 tests).
- The pwa readers and censuses: 11 of 13 files. `markup-census` "reads markup at all" and `command-registry` "the
  palette's words have one home" timed out at 5 s, and passed with a 60 s limit at 9.7 s and 11.6 s. On `main`, in the
  scratch clone, the same two took 10.7 s and 13.1 s, so the slowness is the box's load, not this branch.
- The pwa type check passed (exit 0). The server test project's type check reported errors only in the agent package's
  sources, for the `ws` module, which is not installed in this worktree. It reported none in any file this branch touches.
- The private-name scan of every touched file and commit message found nothing. `git merge-tree` against `origin/main`
  is clean.
- FU1 was measured in a real browser over the production build. Pictures were taken and not committed.

## 10. Fix round 1 (review 6219, call 6096)

Review 6219 read the branch at `cf688613b4` and found one important and eight minor findings, and no code defect. Each was
fixed in this round. F1 to F3 are figures in this note and the plan, measured again (§2, §3, §4 and §6); F4 to F9 are new
cases and one sentence. Every new case was written red first: a case that holds a truth already on the branch was measured
red against the mutant it was written for, then green without it. Each mutant was made in the worktree, run, and undone
with `git checkout` before the commit; none is committed. Runs used `ccrc test -- ./node_modules/.bin/vitest run
--maxWorkers=2 --testTimeout=60000 …` from inside the package.

| Finding | Commit | Case | Mutant (written against) | Red | Green |
|---|---|---|---|---|---|
| F1 | this note | §3, M4 and M5 restated with their file set; M6 too | the wave 214 mutants, on `7a330d6fd2` | measured: M4 5 cases in 3 files, M5 9 in 3, M6 2 in 2 | n/a (a figure) |
| F2 | this note | §2, FU6a's count | Reader lab's route id renamed, on `7a330d6fd2` | measured: 18 files fail at import, 14 cases red in 5 more, 1 file red at file level | n/a (a figure) |
| F3 | plan and §6 | D-9868's kind of red | Task 1's test file over `7a330d6fd2`'s sources | measured: 3 of 16 red, 2 `AssertionError` and 1 `TypeError` | n/a (a figure) |
| F4 (a) | `d7c53aadbf` | `debug-card-places`, the guard on the guard: `Settings › Automation › Work in transcript folders` added | `CARDS` without `'Work in transcript folders'` | that case, 1 of 5 | 5 of 5 |
| F4 (b) | `d7c53aadbf` | the same case: `the Test box card (Settings › Automation)` added | `PLACE`'s card-before-page arm narrowed to the comma form, `\(Settings, (?:…)\)` | that case, 1 of 5 | 5 of 5 |
| F5 (a) | `c575f89800` | the breadth case of `debug-card-places` and of `manual-pointers`: one hand-written file under each shipped root (`ccd/ccrc`, `deploy/ccrc.env.example`, `install.sh`, `pwa/src/main.tsx`, `ui/src/index.ts`, `shared/api.ts`, `server/src/index.ts`, `agent/src/server.ts`) | `SHIPPED` without `ui/src` and `agent/src` | both breadth cases, 2 of 8 over the two files | 8 of 8 |
| F5 (b) | `c575f89800` | the same two cases: `ccd/compact-card.mjs` and `deploy/build-release.sh` | `readTexts` leaves out `.mjs` and `.sh` files | both breadth cases, 2 of 8 | 8 of 8 |
| F6, P12 | `69683b3e4c` | the positive table: the start line's `overlord-lanes-unarmed` link word, `The Shadow lanes card in Settings › Debug` (its row's `name` in the needle, as the word is on two rows) | that line's Debug written back as Automation | the table case, P12 only, 1 of 5 | 5 of 5 |
| F6, P13 | `69683b3e4c` | the start line's `baseline-missing` link word | that line's Debug written back as Automation | P13 only, 1 of 5 | 5 of 5 |
| F6, P14 | `69683b3e4c` | the manual's `**Shadow lanes** card, in Settings › Debug` | the manual's Debug written back as Automation | P14 only, 1 of 5 | 5 of 5 |
| F7, P15 | `69683b3e4c` | the refusal's `Set it live on the Shadow lanes card, in Settings › Debug.` | none: P15 was written before the sentence changed | P15 only (count 0), 1 of 5 | 5 of 5, with the new sentence |
| F8 | `4f991c74d1` | `settings-debug`, the words case: the Debug section's title from `SETTINGS_SECTIONS` holds the link (`Open <title>`) and the note's ending (`are now in <title>.`) | the Debug section's title written `Diagnostics` in `routes.ts` | 5 of 19: this case and the four that already pin the title | 19 of 19 |
| F9 | `c72b24d045` | `settings-debug`, the first-line case: in `section.settings-page`, the page title is the first child and the pointer the second, so nothing, heading or not, sits above it | a `<div />` drawn above the pointer in `AutomationSection.tsx` | that case, 1 of 19 | 19 of 19 |
| F9 | `c72b24d045` | the same case | M4 (the pointer drawn after Stall watch), kept | that case, 1 of 19 | 19 of 19 |

Two words on F7 and F9. F7: no test pinned the old sentence (a search for it found only the source). The suites that read
refusal words passed after the change: `refusal-literal-ratchet`, `refusal-words`, `refusal-words.characterization`,
`refusal-tables.w7`, `overlord-refusal-words` and `overlord-start-line`, 6 files, 79 cases. F9: Automation's section is
a fragment, so its elements are drawn straight into the Settings frame's page, after the frame's page title. "The
section's first rendered element" is therefore the page's first child after its title; the case says so, and it reads
the title by its class name.

**The round's review.** A task review (Sonnet, high) read the five commits against the findings and rulings: each of F4 to
F9 meets its ruling, quality approved, one minor note (the F9 case reads the title's class name; a rename of that class
reds it, which is acceptable).

**Runs after the round** (on the worktree, after the five commits):
- server: `debug-card-places`, `manual-pointers`, `citations`, `anchors` and the D-TBD guard: 5 files, 22 of 22 (load 11 to
  14).
- pwa: `settings-debug`, `settings-screen`, `refusal-literal-ratchet`, `refusal-words`, `overlord-start-line-part` and
  `overlord-start-line`: 6 files, 348 of 348.
- The pwa type check: exit 0. Its first run was killed by the test slice's memory cap (exit 137) while other sessions
  shared the slice, and passed on the one re-run.
- The measuring runs waited behind the fleet's heavy-slot queue (3 of 3 slots held, 11 waiting at one reading); the
  53-file baseline took most of an hour to run.

**Gates before the round's push** (measured, after the note's commit):
- The citation, D-TBD, deviation (against a freshly fetched `origin/main`), ledger-guard, metadata, anchor and topology
  guards, the Debug card census, the manual pointer census and the manual and docs readers (`manual-links`,
  `manual-readers`, `docs-parity`, `docs-budget`): 13 files, 321 of 321.
- The server test project's type check (`test/tsconfig.tests.json`): its first run waited 361 s for a heavy slot and then
  reported only the agent package's missing `ws` module, as before the round. With the agent's dependencies installed
  (git-ignored), the second run waited 14 s and passed with no error (exit 0). So the build's earlier agent errors were the
  worktree's missing install, not the branch.
- The pwa censuses (`markup-census`, `control-census`, `literal-census`, `role-census`), the refusal readers
  (`refusal-literal-ratchet`, `refusal-words`), `settings-debug` and `command-registry`: 8 files, 104 of 104.
- The private-name scan of the round's diff and commit messages found nothing. `git merge-tree` against `origin/main` is
  clean. No `D-TBD` marker is tracked.
