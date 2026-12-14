# Settings S2 (`settings-2`): the planner, Check and Apply

Programme effortless-install, wave 17, run 5963. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S2. Base `2c89336080` (S1 merged). This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| Text fixes (F4, F5, F6, F7, F11 first half, F12) | the plan, `settings-1.md` | Done |
| Must-closes (review 5961 F1, F2, F3, F4, F8, F9, F10, F11, round 2's F10; S1's F13, F16, F17) | `shared/settingsDoc.ts`, `server/src/settings/readings.ts`, the planner (F13, F16, F17), `server/test/settings-doc-check.test.ts`, `server/test/settings-route.test.ts` | Done |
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
  changed by a python rewrite, before the file-tools rule was re-read. Task 3's implementation was drafted before its
  tests; red was measured afterwards by deleting the module (32 and 20 cases red) and by one mutant per branch, all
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
