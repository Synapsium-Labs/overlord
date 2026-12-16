# Run notice provenance, second slice: the task note (desktop polish wave 254)

The worker's note for ticket notice-provenance-second-slice. It builds sections 2 to 4 of the design
`docs/superpowers/specs/2026-12-15-run-notice-provenance-design.md` from the plan
`docs/superpowers/plans/2026-12-16-run-notice-provenance-second-slice.md`. Section 5's producers are not this wave's. Each
claim says whether it was **measured** (read on the tree or in a test run by this wave) or **inferred**.

The plan was amended once, before any source edit, in its own commit **`768aca45fc`** ("go with changes": the review's
M1 to M4, S1 to S7 and N1 to N4, Decisions 8 and 9, the held-file order). The original plan commit is `f9e3cb7050`.

## 1. What landed

| Piece | Where | Basis |
|---|---|---|
| The notice words `admission-wake`, `stall`, `landing`, `turn-report` (`RUN_NOTICE_WORDS`, `RunNoticeWord`, `isRunNoticeWord`), with the kebab scan's union | `server/src/coord/rundefs.ts`, `server/test/mail-routes.test.ts` | Measured |
| `'recipient-changed'` on `STALL_WRITE_MISSES`' existing line (the file's growth cap holds) | `server/src/coord/stall.ts` | Measured |
| The evidence table gains `notice TEXT NOT NULL DEFAULT 'admission-wake'`: no CHECK, no rename; an older row reads as the admission wake | `server/src/coord/schema.ts`, the slot in §6 | Measured: the upgrade file's four cases |
| The writer renamed `insertRunNoticeMail(mailId, runId, program, eventId, notice)`; its port member in its sorted place; the old name kept only as history prose | `store.ts`, `ports.ts` | Measured |
| `bindRunNoticeMailTx(coord, notice, mailId, run, eventId)`: the one helper every producer calls inside its own transaction; it throws when the row is not written | `server/src/coord/rundefsTx.ts` | Measured: census, fault cases |
| The observation writer checks the recipient: `active` and `episode` take `expect?: ObservedRunExpect`; `observedRunMatches` replaces `admissionCandidateMatches`; the order is run-gone, recipient-changed, duplicate | `store.ts` | Measured |
| `insertStallObservation(runId, detail, at, expect?)` (Decision 8, M2: the watcher port census keeps the stall notice there) | `store.ts` | Measured |
| The stall notice (`queueStallNotice`, required `recipient: 'claimedBy' \| 'sessionId'`) and the landing notice (`queueLandingNoticeTx`, episode predicate with `claimedBy`) bind evidence | `rundefsTx.ts` | Measured |
| Every caller handles the new word: `applyStall`, `applyStallSession`, `sweepBriefs`, `checksDeliver` (`held = true`), `tellCoordinator`; the landing cue answers `{kind:'no-send', reason:'recipient-changed'}` (`LandingControlNoSendReason`) | `watch.ts`, `sleepLane.ts`, `landingControlTx.ts`, `landingNext.ts` | Measured: the lanes file |
| The turn report binds evidence after `insertSystemMailTx` and before `supersedeTurnReports`; the expectation only when `run.claimedBy` is set (Decision 7) | `server/src/coord/turnReportTx.ts` | Measured |
| The helper's callers census: exactly `admissionWakeTx.ts`, `rundefsTx.ts`, `turnReportTx.ts`, each list red against the previous (M1) | `single-definition/admission-wake-mail.test.ts` | Measured |
| New tests: `run-notice-provenance.test.ts` (characterisation, then the transaction cases), `-upgrade`, `-faults`, `-lanes`, and the shared helper `runNoticeFixture.ts` | `server/test/` | Measured |

A refused turn report still answers `send`, as `run-gone` does today (N3): the door's answer does not change, and nothing is
written. Measured by the claimant-changed case, which reads both the answer and the row counts.

## 2. Red first (measured)

| Task | Red before the change | Green after |
|---|---|---|
| 1 | the characterisation pins today's behaviour, so it is green on the base by design; the kebab scan was not run red first, so §3's mutant (o) measures it | 4 cases |
| 2 | the upgrade file 4 of 4 red (no entry adds the column); the census red, `[]` against `[admissionWakeTx.ts]` | census 7 of 7, upgrade 4 |
| 3 | `run-notice-provenance.test.ts` 6 of 15 red (the mismatch cases answered `recorded` or `duplicate`); the census 3 red | 15, census green |
| 4 | the census red (`[admissionWakeTx.ts]` against `+rundefsTx.ts`); transaction cases 8 of 26 red; faults 10 of 10; lanes 12 of 12 | all green |
| 5 | the census red (lacking `turnReportTx.ts`); 13 cases red (five report faults, five door faults, the evidence row, the claimant change) | all green |
| 6 fix | `update-stall`'s `'stall'` one-home row red (§4, `stall-word-two-vocabularies`) | 128 of 128 |

Every commit is green on its own (M1), so each task's red census, cases and source share one commit.

## 3. Deletion-sensitive proof, by hand (measured)

Each mutant was one edit, a run of the named files, and `git checkout` of the file. There were 21 mutants, all 21 went red,
and none survived. P, F and L are the three `run-notice-provenance*` files (61 green before).

| id | edit | red after |
|---|---|---|
| a | `observedRunMatches`: the claimant comparison always equal | 16 (P, L) |
| b | the worker comparison always equal | 4 |
| c | the programme comparison always equal | 2 |
| d | `expect` dropped from `queueStallNotice` | 9 |
| e | `expect` dropped from `queueLandingNoticeTx` | 4 |
| f | `expect` dropped from `turnReportAct` | 1 |
| g1 | the admission wake's bind deleted | 10 (`admission-wake-provenance`; P, F and L do not exercise the wake) |
| g2 | the stall bind deleted | 15 |
| g3 | the landing bind deleted | 13 |
| g4 | the turn report's bind deleted | 12 |
| h | the helper's throw on false deleted | 5 |
| i | `held = true` on `recipient-changed` in `checksDeliver` deleted | 1 (the checks edge; `checksEnd` has no held path) |
| j | the cue's mapping changed to `episode-changed` | 1 |
| k1 to k3 | the stall, landing and turn report binds pass `'admission-wake'` | 13, 12, 12 |
| k4 | the admission wake passes `'stall'` | 1 |
| l | the duplicate check moved ahead of the recipient check (S6) | 1 |
| m | a worker notice sent with `'claimedBy'` (S6) | 43 |
| n | the cue's mapping changed to `duplicate` (S6) | 1 |
| o | the `isRunNoticeWord` union removed from the kebab scan | 1 (`mail-routes`: "admission-wake is not a declared code") |

The stall literal scan's new exemptions (§4) have two mutants of their own: a stray `const X = 'stall';` in `rundefsTx.ts`
turns the one-home row and the live check red (2), and an exemption regex that no longer finds the bind call turns the live
check, the CONTROL and the row red (3).

## 4. Departures

Each is defined in the plan's Deviations found section, numbered by the coordinator for this wave.

- D-9855, landing-cue-fault-fences (Decision 9, M3): the spec's Fault row says the next pass sends once. A throw inside the
  landing cue's apply sets the landing fence, so the next apply answers `landing-fenced` until the journal is replayed, which
  only boot does. The faults file proves `landing-db-apply`, then `landing-fenced`, then, after a replay, one cue with one
  evidence row, using a BEFORE INSERT and an AFTER INSERT trigger on the evidence table. Measured.
- D-9856, stall-word-two-vocabularies (found in Task 6's verification): `single-definition/update-stall.test.ts` pins
  `'stall'` as a quoted literal in `stall.ts` alone, where it is the stall watch's observation detail word. The spec also fixes
  `stall` as a run notice word (Decision 1), which `RUN_NOTICE_WORDS` and the stall bind call spell. The two are different
  vocabularies and neither derives from the other, so the scan exempts the notice word by name at its two homes (the array
  literal, and the bind call's notice argument), each exemption checked live. A copy anywhere else still trips. Measured.
- D-9857, slot-row-zero-based: the plan's slot row read the banner's slot, but `migration-slots.test.ts`'s `NEWEST_SLOTS` is keyed by
  the 0-based `MIGRATIONS` index, so the row is the slot less one (§6). A plan defect, corrected. Measured.
- D-9858, store-rundefs-import: one `RunNoticeWord` type import was added to `store.ts`'s existing `./rundefs.js` import,
  outside the store regions the plan names, because the writer's signature needs it. It is the only store line outside them;
  the own-lists section is untouched. Measured.
- D-9859, shared-notice-fixture: `server/test/runNoticeFixture.ts`, a test helper the plan does not name, holds the wrapped
  store (bound and unbound modes), the fault list and the landing fixtures that the three new test files share. Measured.

Two test edits go beyond argument changes. Both are consequences of the feature, not departures:
- `stop-done-working-idle.test.ts`'s F5 case deletes mail rows by hand, so it now deletes the evidence rows first, because of
  their foreign key.
- The helper census's CONTROL, which said `rundefsTx.ts` makes no call, now expects its one caller line.

Two process slips are recorded. Twice an implementer appended code to a tracked file with a shell heredoc instead of the
file tools: in Task 1, the `RUN_NOTICE_WORDS` append to `rundefs.ts`, and in Task 5, the turn report fault cases in the
faults file. The bytes are ordinary code that review read, and no other edit bypassed the file tools.

## 5. Verification (measured)

- Every file named in Tasks 1 to 5, plus the four others the wave touched: green, run in batches of three.
  `rings/watcher-store-port`, `brief-landed` and `mail-revive` timed out under load in earlier runs, and were green alone and in
  the final batch.
- The whole `test/single-definition/` directory, `run-session-census`, `coord-policy-rings`, `anchors` and `deviation-refs`:
  green once the stall-word fix was in. `advance-switches` timed out once under load and was green alone.
- `GROWTH_CHECK=1` with `growth-check` and `growth-caps`: 116 passed. `watch.ts` grows by one code line (`held = true`).
- `tsc --noEmit -p tsconfig.json`: clean. `-p test/tsconfig.tests.json`: only the agent package's known `ws` TS2307 and
  TS7006 lines, none from `server/`.

## 6. Held files, the absorb and the migration slot

The kit flows wave held the schema, the version pins and the slot list. This wave committed its migration locally and pushed
nothing until the coordinator relayed kit's merged commit (`e31d9f89eb`), whose migration took slot 185. This wave's
migration moves to the next free slot inside the absorb's merge commit, not before it, because a renumber on its own leaves
the pins red at a commit (M1). Run 6148's `watch.ts` hunk landed first, with consent. This wave kept out of its regions and
takes its main commit in the same absorb. Own-lists' store and ports were edited only in the predicate, the matcher, the
writer and its port member.

The absorb is one merge of main at `384beac8d5`, which holds kit (`e31d9f89eb`) and run 6148's change (`ca8db85ffc`), in the
merge commit `8c6fe5b11f`. Its conflicts were only the held lines: the schema's last entry, the `coord-db` pins and comments,
the slot list and the four rewind chains. `watch.ts` merged clean. Kit's lines were kept and this wave's put after them; in
the four rewind chains, which are undone newest first, this wave's line runs before kit's (the two touch different tables).

The migration slot as measured at push time: **186** (`user_version` 185 → 186; the count command prints 185 on main
`384beac8d5` and 186 on this branch). With it: `COORD_SCHEMA_VERSION` and `MIGRATIONS.length` pinned at 186 in three
places, the slot row `[185, 'ALTER TABLE admission_wake_mail ADD COLUMN notice']`, and `limit-samples-store`'s relative pin
`COORD_SCHEMA_VERSION - 61` (sixty-one replayed). The upgrade file finds the slot by its DDL, so it needed no edit.

After the absorb (measured on the merged tree):
- `tsc --noEmit -p tsconfig.json`: clean. `-p test/tsconfig.tests.json`: the agent package's known `ws` lines only.
- The migration, upgrade and census files (`coord-db`, `migration-slots`, the four rewind chains, the three upgrade files,
  the admission wake files, `run-session-census` and both single-definition files this wave touches): 15 files, 536 passed.
- Every test file this wave touches or its plan names, 32 files: green, in batches of eight.
- `GROWTH_CHECK=1` with `growth-check` and `growth-caps`: 75 passed, 3 skipped.
- `deviation-refs` (after a fetch of main), `dtbd`, `anchors`, `citations`, `topology-clean`, `oss-metadata`, and eight
  censuses (`coord-policy-rings`, `run-session-census`, `run-binding-census`, `stall-unattended-census`,
  `consolidation-census`, `landing-entry-census`, `watcher-quiet-census`, `ownership`): green.
- `test/single-definition/` and `test/rings/`: 16 files timed out at 20 s at a load average near 12, every failure a
  timeout and none an assertion; all 16 were green re-run four at a time.

The second absorb. After the push, programme console C7's tracker links landed on main (`7a330d6fd2`) at slot 186, and the
draft pull request read as conflicting. The conflict probe exited 1 on the same files, so this wave merged main again, in
`acb8f62fbf`, and moved its migration to **187** inside that merge commit (`user_version` 186 → 187; the count command prints
186 on main `7a330d6fd2` and 187 on this branch). With it: the three version pins at 187, a `MIGRATIONS[185]` comment line for
C7 beside this wave's `MIGRATIONS[186]`, the slot row `[186, 'ALTER TABLE admission_wake_mail ADD COLUMN notice']` after C7's
`[185, …]`, `limit-samples-store`'s relative pin `COORD_SCHEMA_VERSION - 62` (sixty-two replayed), and the four rewind chains
undoing 187, then 186 (C7's four columns), then 185. Measured on the merged tree: the server typecheck clean; the migration,
upgrade, notice and census files with C7's two new store tests, 15 files, 419 passed; both single-definition files this wave
touches, 135 passed.
