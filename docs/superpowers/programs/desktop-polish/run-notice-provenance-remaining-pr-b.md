# Run notice provenance, the remaining notices: PR B addendum (desktop polish wave 273)

The addendum to the task note of the first pull request, `run-notice-provenance-remaining.md` beside this file, which is not
edited. It covers PR B: plan Task 9 (the advance refusal, the end request withdraw and the end request decline) and plan
Task 12, five findings carried from the review of PR A (F1, F2, F3, F4 and F6; the review's F5 and F7 need no work). Plan:
`docs/superpowers/plans/2026-12-18-run-notice-provenance-remaining.md`. Spec:
`docs/superpowers/specs/2026-12-16-run-notice-provenance-remaining-design.md`.

- Base: main `784ab9b961` (PR A merged as #5281). The relay Task 9 waited for, the kit run's merge, is on that base.
- Plan edit first: `9465d863bd` adds Task 12, before any source edit. `92fa30d1aa` replaces a concrete deviation placeholder
  in Task 12's text with the meta form, so the placeholder guard stays green.
- Code head measured below: `f2bb9852ae`. Every commit after it on this branch changes only this file.

## 1. What landed

Each row was read in the diff `git diff 784ab9b961 f2bb9852ae`.

| Notice or finding | Where | What |
|---|---|---|
| `advance-refused` (Task 9) | `server/src/coord/routes.ts`, `advanceAct` | `queueSystemMail` gets a `send-unbound` binding to the run, `want` the run's `sessionId`, then `warnUnboundNotice`. The 409 body is unchanged. Net +3 lines. |
| `end-request-withdrawn` (Task 9) | `server/src/coord/ledgersRoutes.ts`, the coordinator's `move` | `sendRunNoticeTx` inside `moveItemWithMail`'s transaction, `send-unbound`, `want` the item's programme, `fromId: 'coordinator'`. The answer is kept in a local and logged after the move returns. |
| `end-request-declined` (Task 9) | `ledgersRoutes.ts`, the end request arm of `POST /api/items/:id/decline` | The same, `fromId: 'operator'`. The switch item's decline is not touched. |
| Census (Task 9) | `server/test/single-definition/admission-wake-mail.test.ts` | `ANCHOR_CALLERS` gains `server/src/coord/ledgersRoutes.ts` in code-unit order, with a CONTROL against PR A's list. |
| F1 | `server/src/coord/rundefsTx.ts` (comments), the plan (Task 4 Step 3, Task 10's mutation paragraph, D-9969), the spec's section 4 | Each now names the one changed answer of the in-transaction dedupe (section 4 below). No code change. |
| F2 | `server/src/coord/landingDoorsTx.ts`, `server/src/coord/store.ts` | `queueLandingDoorNoticesTx` hands each unbound answer out in a list. `writeLandingAuthority` logs them through `warnUnboundNotice` after its transaction returns. `LandingNoticeOutcome` has no new field. `store.ts` net +4 code lines. |
| F3 | `server/src/coord/rundefs.ts` (comment), `server/test/run-notice-anchor.test.ts` | The `RUN_NOTICE_WORDS` comment says two notice words are the brief's and the dispatch abandon's mail subject constants. The vocabulary test pins `'wave-brief'` and `'dispatch-abandoned'` as literals. |
| F4 | `server/test/run-notice-anchor-faults.test.ts` | Once the fault clears, the stale child fault case makes a second call through `reclaimChild` for the same, now-gone child. That call answers `gone`, makes no ccd call and writes no mail or evidence. |
| F6 | this file | Every figure below names its head and its files. |

No migration, no `run_events` row, no route word, projection, UI, setting or access grant: the diff touches no schema file, and
every route answers the body it answered before (the 409, 200 and 500 cases assert it).

## 2. Red first

- **Task 9:** the tests came before the source change, on `19194ce9cf` plus the new cases. Over
  `run-notice-anchor-producers`, `-items`, `-faults` and `single-definition/admission-wake-mail`, 4 files failed, with
  24 failed and 116 passed of 140. The failures were the 5 advance cases (no evidence written), the 9 non-baseline route faults
  (409 or 200 where 500 was expected), the 8 withdraw and decline cases (no evidence, a missing warn) and the 2 census
  cases (4 callers where 5 were expected). All three `baseline mail` fault cases were green. After `6ea2790271` the same
  4 files passed 140 of 140.
- **The route faults, characterised on main:** a disposable clone, detached at `784ab9b961`, with only the new faults file
  copied in. `-t "baseline mail: error response"` passed 4 cases (the existing end request raise baseline, plus the advance,
  withdraw and decline). With the mail insert made to throw, each route answers 500 and keeps nothing from the mail's
  transaction. The advance's `recordRejection` row stands (F-12), and the withdraw and decline leave the item unmoved. On
  the branch, the read fault and both evidence-trigger faults give the same outcome.
- **Task 9, fix rounds:** round 1 (`f7472ca269`) adds the outstanding-then-ack dedupe for `wave-advance-unmeasured`, a row
  the task review found half covered. Round 2 (`f2bb9852ae`) adds the warn-after-commit cases for the withdraw and the
  decline, which kill the two survivors W5 and D5 (section 3).
- **F2:** red before the change. The two cases in `run-notice-anchor-landing.test.ts` gave 2 failed and 18 passed
  (`expected [] to deeply equal [...]`). They are green after `e92dbfbee0`.
- **F3:** a pin of today's literals is green at once. Its red is the mutant (section 3), as Task 12 Step 1 asks.
- **F4:** the added assertions pin behaviour that already holds, so they were green at once. Their red is the mutant measured
  in section 3.

## 3. The mutation table

The plan's named runner runs Python only (D-9965, PR A's note), so every mutant was a file edit in a disposable clone under
the session temp root. The workspace was never mutated. Each mutant ran through the test wrapper with two workers, and each was
restored with `git checkout --`, with `git diff --exit-code` proving it (exit 0 every time).

**Task 9, clone at `3792de630a`.** Killer files: `run-notice-anchor-producers`, `-items`, `-faults` and
`single-definition/admission-wake-mail`, with a baseline of 140 of 140. W5 and D5 were re-measured at `f2bb9852ae` over
`run-notice-anchor-items` (30 cases).

| Mutant | Caught by | Failing |
|---|---|---|
| A1 advance: binding dropped | faults: advance refusal route faults (anchor fault after/before) | 8 |
| A2 advance: `want` column `sessionId` to `claimedBy` | faults, the bound cases, dedupe, the radar timing case | 6 |
| A3 advance: mode to `hold` | producers: the advance's changed-recipient case | 1 |
| A4 advance: warn removed | the same case | 1 |
| A5 advance: warn before the commit | not applicable: the advance's send opens its own transaction | n/a |
| W1 withdraw: anchor form replaced by the plain insert | faults: end request withdraw route faults | 7 |
| W2 withdraw: `want` `{program}` to `{}` | items: the withdrawn answer's programme compare | 1 |
| W3 withdraw: mode to `hold` | the same case | 1 |
| W4 withdraw: warn removed | items: no witness, one warn line; programme compare | 2 |
| W5 withdraw: warn moved into the move callback | SURVIVED at `3792de630a`; at `f2bb9852ae` caught by items: the withdrawn answer warns only after the item transaction commits (both failure values) | 2 of 30 |
| D1 decline: anchor form replaced by the plain insert | faults: end request decline route faults | 7 |
| D2 decline: `want` `{program}` to `{}` | items: the declined answer's programme compare | 1 |
| D3 decline: mode to `hold` | the same case | 1 |
| D4 decline: warn removed | items: no witness, one warn line; programme compare | 2 |
| D5 decline: warn moved into the move callback | SURVIVED at `3792de630a`; at `f2bb9852ae` caught by the declined answer's commit case (both failure values) | 2 of 30 |
| M6 `ledgersRoutes.ts` removed from `ANCHOR_CALLERS` | the census: names exactly the anchor caller files in code-unit order | 1 |

**Task 12.**

| Mutant | Clone head | File run | Caught by | Failing |
|---|---|---|---|---|
| F3: `WAVE_BRIEF_SUBJECT = 'wave-brief-x'` | `cb5b094d16` | `run-notice-anchor` (40) | the vocabulary's literal pin | 1 |
| F3: `DISPATCH_ABANDON_SUBJECT = 'dispatch-abandoned-x'` | `cb5b094d16` | the same | the same | 1 |
| F2 M-A: the log no longer calls `warnUnboundNotice` | `e92dbfbee0` | `run-notice-anchor-landing` (20) | both landing door warn cases | 2 |
| F2 M-B: the log moved inside the transaction | `e92dbfbee0` | the same | "only after the authority write committed" (`isTransaction` at the warn) | 1 |
| F4: `reclaimChild` tells the coordinator again when it meets a `gone` child | `f2bb9852ae` | `run-notice-anchor-faults` (60) | the four stale child notice fault cases (baseline, read, before, after) | 4 |

No mutant survives at `f2bb9852ae`.

## 4. Departures

- **D-9969 (F1).** Moving the outstanding-mail check into `queueSystemMail`'s transaction changed one answer. The spec's
  section 4, the plan (Task 4 Step 3 and Task 10) and PR A's note said it changed none. A duplicate sent from inside a
  caller's open transaction now reaches `BEGIN IMMEDIATE` and throws a nested-transaction error, where it used to answer
  `{queued: false}` with no `BEGIN`. No caller on main sends from inside an open transaction (PR A's caller audit, and the
  review of PR A read the question lane and parked-sender sites). `stall-store.test.ts` ("checks for outstanding mail inside
  its one transaction") pins the new answer, and it is the case that kills the dedupe moved back before the transaction.
  This PR corrects the code comment in `rundefsTx.ts`, the plan and the spec's section 4. **It corrects PR A's note here:**
  that note's section 5 sentence, "leaves the duplicate answer unchanged", should read "changes one answer, a duplicate
  sent from inside an open transaction, which now throws".
- **F4 needed no departure.** The second call was built through the executor (`reclaimChild`), so the plan's fallback
  placeholder was never used. The stand-in is a registry with no row for the child, which is how a finished reclaim leaves
  it. `child-reclaim.test.ts` ("a registry row that is gone is `gone`") measures the same `gone` arm.
- **Process slips**, reported apart from behaviour:
  - The Task 9 implementer appended one describe to `run-notice-anchor-producers.test.ts` with a shell heredoc instead of the
    file tools. Its content is what an Edit would have made.
  - The same implementer wrote one scratch redirect to the system temp directory instead of the session temp root.
  - The two Task 9 fix rounds got a scoped re-read by the controller rather than a dispatched re-review. Each was a
    test-only diff, of 14 and 40 lines. Round 2 was re-measured by its two mutants.
  - The SDD's in-session whole-branch review was not run, because the coordinator's review run is this wave's
    whole-branch gate.
- **Minor points the task reviews deferred to the review run.** None changes behaviour:
  - `writeLandingAuthority` calls the log inside its `try`. A throwing `console.warn` would misclassify a committed write.
  - No case rolls back a landing door write that had an unbound notice. The log runs only after the `tx` returns, and
    mutant M-B pins the commit side.
  - `landingDoorsTx.ts` declares `let q;` and relies on control-flow typing, a style point.
  - `ledgersRoutes.ts` keeps its answer local with a cast, as `endRequestRun` does.

## 5. Verification

Every figure is a run through `ccrc test --` from `server/`, vitest with `--maxWorkers=2`, in the foreground, at the head named.

All of the following were measured at `f2bb9852ae`:

- **The touched and related files: 17 files, 1,280 passed, 0 failed.** The files: `test/run-notice-anchor.test.ts` (40),
  `-producers` (38), `-items` (30), `-faults` (60), `-landing` (20), `test/single-definition/admission-wake-mail.test.ts`
  (16), `test/stall-store.test.ts` (70), `test/landing-writes.test.ts` (111), `test/landing-writes-act.test.ts` (6),
  `test/landing-writes-route.test.ts` (36), `test/advance-gate.test.ts` (53), `test/routes.test.ts` (129, run, not
  edited), `test/item-act.test.ts` (16), `test/ledgers-coordinator-routes.test.ts` (198), `test/coord-items.test.ts` (25),
  `test/coord-store.test.ts` (271), `test/child-reclaim.test.ts` (161). Load (1-minute) went from 12.9 to 4.5.
- **Both server typechecks:** `tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`, both exit 0.
- **The single-definition and rings guards** (`test/single-definition`, `test/rings`, `test/coord-policy-rings.test.ts`; 78
  files, the list rebuilt by `ls test/single-definition/*.test.ts test/rings/*.test.ts test/coord-policy-rings.test.ts`).
  The first run gave 69 files passed and 9 failed, with 2,185 tests passed, 10 skipped and 12 failed. Every failure was a
  timeout: twelve `Test timed out in 20000ms` and one `Hook timed out in 60000ms`, at load 5.7 to 10. The 9 files run again
  alone with `--testTimeout=120000 --hookTimeout=180000` passed 9 of 9, 240 tests. Those files were
  `rings/pwa-one-owner`, `rings/watcher-store-port`, `single-definition/advance-switches`, `single-definition/docs-ring`,
  `rings/outward-edges`, `rings/fastify-l4`, `single-definition/plan`, `rings/host-imports` and `rings/mjs-node`.
- **Growth, armed** (`ccrc test -- env GROWTH_CHECK=1 …`): `test/growth-check.test.ts` and `test/growth-caps.test.ts`
  passed 2 files, 117 tests, with `GROWTH_OVER: (none)`. `server/src/coord/store.ts` is +4 (6,383 to 6,387 code lines) and
  `server/src/coord/routes.ts` +3 (2,788 to 2,791). Every other listed file, `watch.ts` and `server.ts` among them, is +0.
  No cap file changed.
- **Merge probe:** after `git fetch origin`, `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`
  (main at `055060f4a6`) exited 0, a clean merge, so nothing was absorbed.

The document guards were measured at the pushed head, once this file was committed, after `git fetch origin`:
`test/dtbd.test.ts`, `test/deviation-refs.test.ts`, `test/citations.test.ts`, `test/anchors.test.ts` and
`test/ci-shards.test.ts`, 5 files. At `f2bb9852ae` they passed 94 tests. The figure at the pushed head is in the wave-done
mail, with that head's sha.

### PR A's note figures

The review of PR A (run 6394, at `cc9ced8d9b`) re-measured some of these. That review is the source for each "stands" below.

- **Stands:** the 89-test first-half baseline on `96ad42eeff` (4 files), reproduced exactly by the review.
- **Stands:** the 48 fault cases of `run-notice-anchor-faults.test.ts` at PR A's tip. PR B grows that file to 60 (section 5).
- **Stands:** the growth figures (watcher +5, store -2, stall file 1,512 of a 1,513 cap). PR B's growth figures are section 5's.
- **Stands:** the 203 tests across the deviation floor, placeholder, CI sharding, stall store, notice anchor, anchor and
  citation suites. The review reproduced it at the tip as ci-shards 45, the four document guards 49, stall-store 70 and
  run-notice-anchor 39. PR B's document guard figure replaces it for this head.
- **Replaced:** "1046 tests across 16 files". The file set is not named, so it cannot be reproduced. Section 5's 17-file set
  replaces it.
- **Replaced:** "211 passes across the ring, citation, anchor and deviation files". It is not reproducible at PR A's tip,
  and section 5's guard figures replace it.
- **Replaced:** "112/112 across the five focused files". It predates the fix round (157 at PR A's tip, by the review). At
  this head the five files hold 188: 40, 38, 30, 60 and 20.
- **Withdrawn:** the "67" and "54" fix-round figures, and the PR body's "1,138" and "211". Their file sets are not named, and no
  later figure stands in for them.
- **Not re-measured:** the 45 PWA landing vocabulary tests. PR B changes no file under `shared/` or `pwa/`.
