# Settings S2 (`settings-2`): the planner, Check and Apply

Programme effortless-install, wave 17, run 5963. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S2. Base `2c89336080` (S1 merged). This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| Text fixes (F4, F5, F6, F7, F11 first half, F12) | the plan, `settings-1.md` | Done |
| Must-closes (review 5961 F1, F2, F3, F4, F8, F9, F10, F11, round 2's F10; S1's F13, F16, F17) | `shared/settingsDoc.ts`, `server/src/settings/readings.ts`, the planner (F13, F16, F17), `server/test/settings-doc-check.test.ts`, `server/test/settings-route.test.ts` | Done, except review 5961's F8 through the composition root, which had no `buildServer` case until fix round 2 (review 5989's A4) |
| F15's mechanical arm | `server/test/single-definition/late-census.test.ts` | Done |
| 1. Roll idle's default | `shared/switches.ts`, `server/test/switches.test.ts` | Moved to S3, its first task (call 5572); reverted here |
| 2. Roll idle, the proving writer | `server/src/coord/rollIdleDecide.ts` (L1, C4), `server/src/coord/rollIdleAct.ts` (L4, C4), the roll idle door in `server/src/coord/routes.ts`, its reader in `readings.ts`, `server.ts`, the architecture spec's two C4 rows, `server/test/settings-roll-idle-writer.test.ts` | Done |
| 3. The planner, direction and ports | `server/src/settings/{ports,planner,direction}.ts`, `server/test/settings-{planner,direction}.test.ts` | Done |
| 4. Check and Apply | `server/src/settings/applyRoutes.ts`, `shared/refusal.ts`, `server.ts`, `auth/gate.ts` (its docstring count), the auth-gate and box-token censuses, `fastify-l4.data.ts`, `CLAUDE.md`, `server/test/settingsApplyFixture.ts`, `settings-apply-{route,stale,serial}.test.ts`, `settings-writers-census.test.ts` | Done |
| 5. The editor | `pwa/src/screens/settings/EditAsJsonSection.tsx`, `editAsJsonWords.ts`, `pwa/src/lib/api.ts`, `pwa/test/edit-as-json.test.tsx`, the box's reason in `pwa/test/control-census.test.ts` | Done |

## Deviations

D-9689, D-9690 and D-9691 were issued to this wave.

- **D-9689:** the check's one new problem word, `too-large` (the text over 256 KiB, or a value nested deeper than 12
  keys), refused before the walk. Defined in the plan.
- **D-9690:** `settingDirection` takes the change's concrete path after its entry, and `planSettings`'s input takes an
  optional `maskedLive`; `OwnerCheck` is declared in `planner.ts` and re-exported by `ports.ts`. Defined in the plan.
- **D-9691:** a body that sets one key more than once plans every line for it `refused` (`repeated-key`), and a changes
  line's `from` reads `null` as the default on both sides of the `moved` test. From the S2 per-task review (Opus), whose
  finding 1 reproduced the collapse: two changes to one path were checked, stepped up and written by the last one.
  Defined in the plan.

## Measured pins

| Pin | Base | Now |
|---|---|---|
| `auth-gate.test.ts`'s `ROUTES.length` | 423 | 425 (Plan and Apply) |
| `auth/gate.ts`'s docstring count | 420 | 422 |
| `FLAG_AWARE` | sixty-one | sixty-two (Apply; Plan answers dark) |
| `ccrc-api` rows | 131 | 131 (untouched: the settings CLI's row is S6's) |
| Lane total | 135 | 135 (untouched: neither door is a box-token lane) |

## The writer contract S3, S4, S6 and S7 rely on

- **The port** (`server/src/settings/ports.ts`, L2): `SettingWriter { check(change), stepUp(change), write(change, actor) }`.
  `check` answers `OwnerCheck { refusal: {word, detail} | null, warning: string | null }` and never writes. `write` answers
  `WriteResult`: `applied`, `unchanged`, `refused {word, detail}`, `moved {detail}` or `unmeasured {why}`. A writer keeps
  every distinction it receives: an unreadable row is `unmeasured`, never `moved` or `unchanged`.
- **`write` re-reads.** A live value that is no longer the change's `from` answers `moved`; `from: null` is the catalogue
  entry's default (for a switch row, the row's `default`), read exactly as the planner reads it. The roll idle writer (`rollIdleAct.ts#rollIdleWriters`) is the worked example: its check is the door's own
  decider, and its write goes through the door's own act, so the door and Apply cannot drift.
- **Registration** is `registerSettingWriters(settingWriters, <your map>)` in `server.ts`, keyed by the catalogue path.
  It throws, before adding any, on a path the catalogue does not name, a path whose entry is not `writable`, or a path
  registered twice. `settings-writers-census.test.ts` pins the same.
- **The serialiser:** Apply holds `coordRoutes.serial` only to re-plan, and calls every `write` outside it, so a writer
  whose act takes the hold (as a coordination door's does) never nests it (`settings-apply-serial.test.ts`).
- **The actor:** `write` receives the account gate's `RecordedActor` (`identity.operator`). A writer that records a feed
  row names `actor.subject`.
- **Step-up:** a line asks it when its class confirms (`widening`, `spend`) or the writer's `stepUp(change)` says so,
  even for a narrowing. Apply asks it once for the whole run.
- **Direction** (`direction.ts`, L1): a writer never restates its owner's rule. Rung, model class and account set go
  through `authorityAgainstFold`, then `authorityDirection`; a decision row through the journal's fold first, then the
  decision model's read; a side neither can measure is `unmeasured`, which the planner refuses with the step-up asked.

## Residuals

- **The authority view's composition (for S7).** `server.ts` folds `authorityFold` over the journal's verified records,
  and an unreadable journal folds as no record, so the direction falls back to the declared defaults. The owner doors
  still re-check when S7's writers call them, so a widening is not let through. S7 should pass an unreadable fold
  through as `unmeasured`.
- **A held key's object value (fail-closed, for the writer waves).** `secretUnder` scans a changed object value under a
  placeholder key with the key spelt out, not as `HELD`, so a token-shaped id the live document holds, with an object
  value changed under it, is refused `secret-shape`. No writable object entry sits under a placeholder in S2; the first
  wave that registers one should scan it as `HELD`.
- **A mark whose reader recovered (review 6005's F7 (2), a known limit).** An export holding a `{"unreadable":true}`
  mark, pasted after that value's reader recovered, answers `bad-document` (`bad-value`) at the next Check, not `stale`:
  the mark is accepted only where the live value is the same mark. The person re-exports.
- **Apply after the step-up is a second tap.** The editor runs Apply through `useStepUp(...).runAct`, as the Flows and
  Docs settings pages do: a `step-up-required` refusal shows the step once, and the person taps Apply again, because
  that hook retries nothing by rule. Paste runs Check on the pasted text (spec Table 6).
- **One surviving mutant, equivalent:** M1, the key arm of `keyHoldsSecret` deleted. The value arm and the path mask
  catch every key the key arm caught in the cases, because a secret-shaped key is also scanned as path text.
- **Process slips, reported:** the first must-close test block was appended with a shell heredoc, and one import was
  changed by a python rewrite, before the file-tools rule was re-read. Task 3's tests and code landed together, in one
  commit, so no red was seen before the code. Deleting the module afterwards does not red the cases one by one: the two
  test files fail to load (corrected in fix round 2, review 5989's A6). One mutant per branch was run, and every one was
  killed. The editor's subagent used one `sed -i`. `consolidation-path-guard.test.ts` was not run before the first push,
  which is how the PR's first fast run went red.

## Fix round 1 (call 5572): Task 1 leaves this PR

The first fast run at `56f8f83e73` was red on one case: `consolidation-path-guard.test.ts` (D-5855) refuses a diff that
touches `shared/switches.ts` beside a `pwa/` path. That guard is another programme's rule, as the delegation programme's
2026-11-08 split already ruled, so Task 1's commit `32efc2be08` is reverted here and S3 carries it as its first task.

- **What the interim means.** Until S3 lands, the `roll-idle-targets` row's default reads `coordinators`, while the
  default in force is `all`. The settings document therefore shows a seeded row as `all`, not `null`, and a `null` there
  means `coordinators`.
- **One rule for null, found by the revert.** The planner reads a `null` `from` as the switch row's default, and the
  roll idle writer's `decideRollWrite` read it as `CLAUDE_ROLL_TARGETS_DEFAULT`. With the row reverted, those two
  disagreed: a stored `coordinators`, which the document spells `null`, was refused `moved` at Apply. A route test
  reproduced it (red: `the setting is coordinators now`). `decideRollWrite` now reads `null` as the switch row's default,
  the planner's rule, through `ROLL_IDLE_SWITCH`, the one server spelling of the row's name. The two agree before and
  after S3.
- **Tests that held the corrected default** now derive it from the row: the reader's seed case, the planner's
  null-from case and the decider's cases. They stay green across S3's change.

## Fix round 2 (review 5989, the coordinator's rulings)

Code in `3a3299a183` (the check and the planner), `91d032966e` (the one reader and the census by the parser) and
`7913bb2ca6` (the editor); this text and the plan's amendments in the head commit. No new D-number: D-9689 and D-9690 are
amended. Each mutant below was made by hand in the tree, run, seen red, and reverted with the file tools.

| Item | Commit | Pin | Mutant, and what went red |
|---|---|---|---|
| F1 | `3a3299a183` | `settings-doc-check` "F1: a mark at a key whose live value is the same mark is accepted…" and "…refused"; `settings-route` "review 5989 F1: the export the composition root answers…" (marks at a secret, `fleet.approvalsOnSingleBox`, a retiring row and `projects`; one value changed is one change, one plan line) | a mark always `bad-value`: the two accept cases red |
| F2 | `3a3299a183` | `settings-planner` "a typed from never comes back" (3 cases, `checkDocumentText` then `planSettings`); `settings-apply-route` "a passphrase in a refused line of a paste is nowhere in the 409 has-refused body" | the secrets `from` check removed, and `line()` always carrying `from`/`to`: six cases red across both files |
| F3 | `3a3299a183` | `settings-doc-check`: one refusal case per cap (key length, key count, path segments and characters), the problem cap with `more`, and two timing cases at the 256 KiB cap for the reviewer's two shapes, each under 2 s | `tooWide` removed: the three cap cases red, and the timing cases run unbounded (the batch passed 580 s); the problem cap removed: the widest-shape case red |
| F4 | `3a3299a183` | `settings-planner` "an unreadable live value is unmeasured" (a changes body and a paste, `retiring.automation.rollIdle`) | the unmeasured branch removed: both red |
| F5 | `91d032966e` | `late-census` "one reader of 'null means the entry's default'" (a CONTROL, no second spelling in the lane, the six callers, and the roll idle entry's default equal to `SWITCHES['roll-idle-targets'].default`) | `decideRollWrite` re-deriving `from === null ? SWITCHES[ROLL_IDLE_SWITCH].default : from`: two cases red (`rollIdleDecide.ts@3251` named; the caller check misses `documentValue`) |
| F6 | `91d032966e` | `late-census` "CONTROL (review 5989 F6): a long run of backslashes in a class is read at once" | closed by removal: the text pattern code scanning flagged is gone with F7 |
| F7 | `91d032966e` | `late-census` CONTROL cases after `return`, `!`, `&&`, `||`, `?`, `[` and as an arrow body | the reviewer's `looksLikeKey` appended to `shared/settingsDoc.ts`: the closed-list case red (8 expressions where the list holds 6; corrected by review 6005's F5 (iv), re-run below) |
| F8 | head | the plan's D-9690 amendment, section 3's signature and rule, S4's caller note, S6's note | text only |
| F9 | PR body | the Collisions section's `server/src/server.ts` line | text only |
| F10 | head | Table 4's row names S3, moved from S2, call 5572 | text only |
| F11 | `7913bb2ca6` | the step-up case waits for the sentence to clear | 5 of 5 foreground runs of `pwa/test/edit-as-json.test.tsx` green under `ccrc test`, at load about 10 |
| A1 | `7913bb2ca6` | `edit-as-json` "a sign-in again reads the document again and keeps the text the person typed" | the sign-in listener bound to the replacing read: red |
| A2 | `3a3299a183` | `settings-writers-census` "Apply is handed the one map registerSettingWriters fills…", with four CONTROL cases | `writers: new Map<string, SettingWriter>()` in `server.ts`: red (run by the subagent, `server.ts` restored, diff empty) |
| A3 | `3a3299a183` | `settings-apply-route` "a text under the check's character cap reaches the check whatever its bytes, and one over it gets too-large, never a 413" | `SETTINGS_BODY_MAX = 512 * 1024`: red, `413` for a text at the cap |
| A4 | `3a3299a183` | `settings-route` "F8 through the composition root: buildServer with no coordination store answers the boxes unreadable" | a composition that answers the boxes `{}` with no store: red, `expected {} to deeply equal { unreadable: true }` (run by the subagent) |
| A5 | head | S7's must-close in the plan | text only, carried |
| A6 | head | the corrected Task 3 sentence above | text only |
| A7 | `91d032966e` | `rollIdleDecide.ts`'s docstring | text only |
| A8 | `3a3299a183` | `settings-doc-check` "A8: a problem in the second copy of a repeated key is placed at the second copy" | the first copy kept: red |

- **A3's factor is 6, not the ruling's 3.** The body is the text inside a JSON string, and `JSON.stringify` writes a
  control character or a lone surrogate as a six-byte `\u` escape. With 3, a text of such characters under the cap gets a
  413; with 6, the test's `'\u0001'` text at the cap reaches the check (`not-json`) and one over it gets `too-large`.
- **A fifth spelling, and a claim for it.** `server/src/settings/compose.ts` (S1's export) also read a default itself in
  `defaultOf`, which F5's guard would catch, so it now calls `documentValue` too, under claim 10912.
- **The 409 body (F2)** follows from the lines: a refused line carries path, verdict and why, so the has-refused body holds
  no pasted value. The planner's header says so, and "no line Apply does not write echoes a value" is now true of it.
- **Load, not breaks:** before the push, eight single-definition cases and one ring census hook timed out under load
  (20 s and 60 s), and each file passed alone with a longer bound. No work, as the ruling said of the five scanner
  timeouts.

## Fix round 3 (review 6005, the last round)

Code and tests in `88683b5d95`; this text, the plan's amendments and the PR body's Collisions line in the head commit.
No new D-number: D-9689 is amended again. Each mutant below was made by hand in the tree with the file tools, run, seen
red, and reverted; a grep of `shared/settingsDoc.ts` found none left.

| Item | Commit | Pin | Mutant, and what went red |
|---|---|---|---|
| F1 (1) caps before the masker | `88683b5d95` | `settings-doc-check` "(b) a huge key before the depth refusal is refused by the key cap, naming the object that holds it, never the key" (N = 32 000 and N at the size cap) | (1) the tip's recursive depth refusal put back before the one text pass: red, the refusal names `[REDACTED]` (the whole deep path, masked) where it should name `password=` |
| F1 (2) a key's own path | `88683b5d95` | `settings-doc-check` "a key's own path of 32 segments is read, and one of 33 is refused…" and "…of 1024 characters is read, and one of 1025…" | `>` to `>=` on the key path's segments, and on its characters: each red at its own case |
| F1 (3) a bounded refusal path | `88683b5d95` | the (b) case above, and (a)'s two reviewer shapes refused at `accounts` | as (1) |
| F1 (4) the scan is linear | `88683b5d95` | `settings-doc-scaling` (new file): the hostile shape at N = 15 and 2N = 30 segments a chain, 128 chains, time ratio and the masker's call ratio each under 3 | (2) `keyHoldsSecret` rescanning its ancestors (`holdsSecret(key) \|\| pathHoldsSecret(path)`): red on the call ratio, 3.39 (81 570 to 276 570 calls); its time ratio stays under 3 (2.92, 2.95), because the 32-segment cap bounds the rescan, which is why the test counts the calls too |
| F1 shapes (a) to (e) | `88683b5d95` | one timing case each, under 2 s, at the widest the caps admit | the reviewer's (a) 13 s and 17 s, and (b) 16.5 s, at the tip; now (a) and (b) are refused in about 1 ms, and the widest admitted shapes walk in under 0.4 s each (vitest: (a) 365 ms, (d) 325 ms, the rest under 300 ms) |
| F1 JWT across two keys | `88683b5d95` | `settings-doc-check` "a JWT split across two keys is refused secret-shape, either way it is split, and changesOf returns no path carrying it" | not a mutant: the same two shapes run against the tip's `shared/` tree (a scratch `git archive` of `605dd3292c`) answer `secret-shape` with no leak, as they do now |
| F1 title | `88683b5d95` | the F3 timing case retitled "a key at the key cap holding children up to the key count…" | title only |
| F2 | head | S4's must-close in the plan, beside A5's in S7 | text only, carried |
| F3 | head | section 3: `PlanLine`'s optional `from`/`to` and the verdicts that carry them, the planner's order sentence, `too-large` in `DocProblem` | text only |
| F4 | `88683b5d95` | `settings-doc-check` "F4: a deep copy of a repeated key answers too-large, never a thrown RangeError" and "F4: a dropped copy within the caps is read past…"; `settings-apply-route` "a deep dropped copy of a repeated key is refused bad-document too-large by Check and Apply, never a 500" | the shape run against the tip's tree: `RangeError: Maximum call stack size exceeded`; the one pass's depth check removed: the F4 case and S2's F10 depth case red (the path cap then refuses 20 levels deeper) |
| F5 (i) | `88683b5d95` + head | `late-census` "CONTROL (review 6005 F5 i): …a bound row, in brackets, and destructured"; S3's, S4's and S7's census line in the plan | the tip's scan reads none of the three spellings (none is a property access on `SWITCHES[…]`), so each new CONTROL is red under it |
| F5 (ii) | `88683b5d95` | the four boundary cases: key 256/257, a key's path 32/33 and 1024/1025, a changes path 32/33 and 1024/1025 | five `>` to `>=` mutants (key length, key path characters and segments, changes path characters and segments): each red at its case |
| F5 (iii) | `88683b5d95` | `late-census`: the file's text with each line appended is not its closed list | the old assertion compared two lists that always differ; the new one reds if the scan misses an appended literal |
| F5 (iv) | `88683b5d95` | `late-census`: the list holds 6 and the file with the mutant holds 8 | the reviewer's `looksLikeKey` appended to `shared/settingsDoc.ts`, re-run: the closed-list case red, 8 expressions where the list holds 6 |
| F5 (v) | `88683b5d95` | the describe retitled "S2: the fix round of review 5989 on the paste check" | title only |
| F5 (vi) | `88683b5d95` | `settings-apply-route` "an export holding a masked value round-trips through Check and Apply with the real masker" (the fixture takes the answer hook's `SHAPE_ONLY_MASKER`) | the identity masker in its place: red, the masked value plans a line of its own |
| F6 | `88683b5d95` + head | `settings-apply-route`'s retitled case, with a 413 at twice the cap; the plan's D-9689 wording and "keeps the first 100" | text, and the 413 case |
| F7 (2) | head | the Residuals line above | text only |
| F7 (3) | PR body | the Collisions line for `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | text only |

- **The scaling test's two times**, best of five under `ccrc test`: N 42.1 ms and 2N 83.8 ms (ratio 1.99), with 16 034
  and 30 554 masker calls (1.91); a second run read 42.1 ms and 90.4 ms. With mutant (2): 121.6 ms and 354.9 ms, and
  81 570 and 276 570 calls.
- **The bounded window.** A key's own path is scanned once at that key, and it is at most 1024 characters, so the scan's
  work at a key grows with its path, not with the text; what the test counts is calls, which grow with the keys.
- **`maskedPath`'s census case** now also passes over `indexOf`, which the one-pass mask uses to find the first masked
  segment.
