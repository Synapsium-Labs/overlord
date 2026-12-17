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
- **Every word that places a Debug card now says Debug.** Four places were fixed:
  - the deploy example (`deploy/ccrc.env.example`, the Test box keys);
  - three places in the manual: the transcript-work doctor row, the box settings sentence and the test box section's
    opening.

  One census holds them, `server/test/debug-card-places.test.ts`. It reads the shipped trees, the manual and the deploy
  examples for a Debug card placed on its old page. It also counts, once each, the eleven place words that name Debug.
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
| FU6a | **Proof gap.** A renamed door route made three suites fail at import with an unnamed `TypeError`, and the type check was silent. | **Runtime half built** (Task 3): named errors, three cases, three mutants. **Typing stays open:** the door ids are still a hand-written union. Typing them from the route ids needs the route table's ids as literal types, which they are not today (`Route.id` is `string`), and the route table is not edited in this wave (call 6035). Carried (§7). |
| FU6b | **Covered.** `server/test/untrustedBuildItemCases.ts` line 52 pins the step's whole sentence ("on the Debug page" beside the constant's path), and `server/test/approval-untrusted-build.test.ts` runs it. | Nothing to build. |
| FU6c | **Wording.** UB-9's replacement text in the untrusted-build mutation set said "Open Settings › Automation and find". | **Built** (Task 2). It now names Debug, and P11 holds it. The untrusted-build set in the mutation floors still kills UB-9 (measured: the set's case in `server/test/sim/mutation-floors.test.ts`, 1 passed). |

## 3. Corrections to the wave 214 note (FU3, FU4)

These are review 4499's measurements. This wave re-read the wave 214 note at `7a330d6fd2` and found it unchanged since it
merged, so each correction still stands:

- **§8, M4** turned 4 cases red in 2 files, not 3.
- **§8, M5's pattern.** The mutant rewrote the door's command id. With `go-${id}`, the mutant survives; with
  `go-settings-${id}`, 5 cases kill it.
- **§8, M6** turned 2 cases red in 2 files, not 1.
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
| The words case: the note names the three moved cards and Debug | red (`TypeError`: `AUTOMATION_MOVED_TEXT` imports as `undefined`, see §6, D-9868) | green |
| An item written before the move links `/settings/automation`, and that page draws no Test box | **green on main** (the ground case, not counted) | green |
| The first line says where the moved cards went, before the first card heading | red (`the pointer line` is null) | green |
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

- **D-9868 (red is a type error).** Tasks 1 and 3 said a test file importing a missing export would fail to load. In vitest, a
  missing named export imports as `undefined`, so the file loads and each new case fails with a `TypeError`. The red runs
  record that, per case (§4). The red-first claim is unchanged: each case was red before its cure.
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
