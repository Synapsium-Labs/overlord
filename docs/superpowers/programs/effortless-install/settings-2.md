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
| F7 | `91d032966e` | `late-census` CONTROL cases after `return`, `!`, `&&`, `||`, `?`, `[` and as an arrow body | the reviewer's `looksLikeKey` appended to `shared/settingsDoc.ts`: the closed-list case red (7 expressions, not 5) |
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
