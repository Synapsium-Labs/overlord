# Run notice provenance, the remaining notices: PR B addendum (desktop polish wave 273)

The addendum to the task note of the first pull request, `run-notice-provenance-remaining.md` beside this file, which is not
edited. It covers PR B: plan Task 9 (the advance refusal, the end request withdraw and the end request decline) and plan
Task 12, five findings carried from the review of PR A (F1, F2, F3, F4 and F6; the review's F5 and F7 need no work). Plan:
`docs/superpowers/plans/2026-12-18-run-notice-provenance-remaining.md`. Spec:
`docs/superpowers/specs/2026-12-16-run-notice-provenance-remaining-design.md`.

- Base: main `784ab9b961` (PR A merged as #5281). The relay Task 9 waited for, the kit run's merge, is on that base.
- Plan edit first: `9465d863bd` adds Task 12, before any source edit. `92fa30d1aa` replaces a concrete deviation placeholder
  in Task 12's text with the meta form, so the placeholder guard stays green.
- First push: `f06792bad3` (code head `f2bb9852ae`). Review run 6408 read it, and the coordinator ruled fix round 1
  (section 6). Fix round 1's push: `b987740bea` (code head `b867f4c601`). Review run 6424 read it, and the coordinator ruled
  fix round 2, the last (section 7).
- Code head measured below: `665542c03e`, fix round 2's last commit with a test in it. Every commit after it on this branch
  changes only this file. Sections 3 and 5 are measured at that one head; the earlier figures they replace are named there.

## 1. What landed

Each row was read in the diff `git diff 784ab9b961 665542c03e`.

| Notice or finding | Where | What |
|---|---|---|
| `advance-refused` (Task 9) | `server/src/coord/routes.ts`, `advanceAct` | `queueSystemMail` gets a `send-unbound` binding to the run, `want` the run's `sessionId`, then `warnUnboundNotice`. The 409 body is unchanged. Net +3 lines. |
| `end-request-withdrawn` (Task 9) | `server/src/coord/ledgersRoutes.ts`, the coordinator's `move` | `sendRunNoticeTx` inside `moveItemWithMail`'s transaction, `send-unbound`, `want` the item's programme, `fromId: 'coordinator'`. The answer is kept in a local and logged after the move returns. |
| `end-request-declined` (Task 9) | `ledgersRoutes.ts`, the end request arm of `POST /api/items/:id/decline` | The same, `fromId: 'operator'`. The switch item's decline is not touched. |
| Census (Task 9) | `server/test/single-definition/admission-wake-mail.test.ts` | `ANCHOR_CALLERS` gains `server/src/coord/ledgersRoutes.ts` in code-unit order, with a CONTROL against PR A's list. |
| F1 | `server/src/coord/rundefsTx.ts` (comments), the plan (Task 4 Step 3, Task 10's mutation paragraph, D-9969), the spec's section 4 | Each now names the one changed answer of the in-transaction dedupe (section 4 below). No code change. |
| F2 | `server/src/coord/landingDoorsTx.ts`, `server/src/coord/store.ts` | `queueLandingDoorNoticesTx` hands each unbound answer out in a list. `writeLandingAuthority` logs them through `warnUnboundNotice` after its `try`/`catch`/`finally` (fix round 1, F3), so only a committed write logs and a log can never fence it; a case with a throwing warn pins that (fix round 2). `LandingNoticeOutcome` has no new field. `store.ts` net +5 code lines. |
| F3 | `server/src/coord/rundefs.ts` (comment), `server/test/run-notice-anchor.test.ts` | The `RUN_NOTICE_WORDS` comment says two notice words are the brief's and the dispatch abandon's mail subject constants. The vocabulary test pins `'wave-brief'` and `'dispatch-abandoned'` as literals. |
| F4 | `server/test/run-notice-anchor-faults.test.ts` | Once the fault clears, the stale child fault case makes a second call through `reclaimChild` for the same, now-gone child. That call answers `gone`, makes no ccd call and writes no mail or evidence. The stand-in's ccd verbs include `ws-attic` (fix round 1, F2), so a told step reached on `gone` would call ccd and the no-call assertion can go red. A second case (fix round 2) has the act itself answer `gone` (the verb refuses `no-such-session`) on a stale request, and tells nobody. |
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
- **Fix round 1, the run id that is not the item id (review F1):** the new cases pin code that is already right, so their red
  is the four mutants that put the item's id where the run's belongs (O3, O9, O10, O11). In a clone, over
  `run-notice-anchor-items`, `-faults` and `-producers`, each mutant passed 128 of 128 with the first push's test files
  and failed 1 of 132 with the new cases (`38b00ce2f2`). Section 3 re-measures them at the round's head.
- **Fix round 1, the stale child's no-call assertion (review F2):** with `ws-attic` added to the stand-in, the told step
  placed in `reclaimChild`'s `answered` hook on `gone` fails 4 of 60 in `run-notice-anchor-faults` on the `calls` assertion
  (`expected [ [ 'ws-attic', '--session', … ] ] to deeply equal []`). Before, the stand-in could not call ccd there at all.
- **Fix round 2 (review 6424's F1 to F3):** the three new checks pin code that is already right, so their red is four
  mutants, measured in a clone over the six killer files of section 3. Each passed 208 of 208 at `b987740bea` (without the
  new checks) and fails at `665542c03e`:
  - F4c, the told step in `afterAct` on `gone`, fails 1 of 210: faults, "a reclaim whose act answers no-such-session is
    gone, and tells nobody (F4c)" (`50936725cd`).
  - M-D, the exact revert of `91a1eedf1a` (the log back inside the `try`, after the transaction returns), fails 1 of 210:
    landing, "a warn that throws escapes after the commit: the withdrawal stands and the landing line is not fenced"
    (`881bc54e5c`). At the old position the throw lands in the `catch`, which answers `landing-db-commit` and fences.
  - E1, the withdraw's ended mail given `item.id` for the run, and E2, the decline's given `id`, fail 2 of 210 each: items,
    "the run id is not the item id", bound and unbound, which now also assert the told mail's subject names the run
    (`665542c03e`).

## 3. The mutation table

The plan's named runner runs Python only (D-9965, PR A's note), so every mutant was a file edit in a disposable clone under
the session temp root. The workspace was never mutated. Each mutant ran through the test wrapper with two workers, and each was
restored with `git checkout --`, with `git diff --exit-code` proving it (exit 0 every time).

**Every row at one head, `665542c03e`** (fix round 2; fix round 1 first put every row at one head, review 6408's F5), in one
fresh clone. The killer set is the same six files for every row: `run-notice-anchor`, `-producers`, `-items`, `-faults`,
`-landing` and `single-definition/admission-wake-mail`, with a baseline of 210 of 210. "Failing" is failing of those 210.
Sources: `routes.ts` `advanceAct` (A), `ledgersRoutes.ts` the withdraw's `move` (W, O9, O10, E1) and the decline's end
request arm (D, O3, O11, E2), `store.ts` and `landingDoorsTx.ts` (F2), `childReclaim.ts` (F4).

| Mutant | Failing | Caught by |
|---|---|---|
| A1 advance: binding dropped | 8 | faults, advance refusal route faults: anchor fault after, before, read. producers: bound at awaiting-review, bound at working, the changed recipient, dedupe, the radar timing answer |
| A2 advance: `want` column `sessionId` to `claimedBy` | 6 | faults: anchor fault after, before. producers: bound at awaiting-review, bound at working, dedupe, radar timing |
| A3 advance: mode to `hold` | 1 | producers: the changed recipient |
| A4 advance: warn removed | 1 | producers: the changed recipient |
| A5 advance: warn before the commit | n/a | not applicable: the advance's send opens its own transaction |
| W1 withdraw: anchor form replaced by the plain insert | 10 | faults, withdraw route faults: anchor fault after, before, read. items, withdrawn: bound at working, no witness, programme compare, recipient not compared, run id not the item id (bound and unbound), warns only after commit (failure=false) |
| W2 withdraw: `want` `{program}` to `{}` | 3 | items, withdrawn: programme compare, run id not the item id (unbound), warns only after commit (failure=false) |
| W3 withdraw: mode to `hold` | 3 | the same three |
| W4 withdraw: warn removed | 4 | items, withdrawn: no witness, programme compare, run id not the item id (unbound), warns only after commit (failure=false) |
| W5 withdraw: warn moved into the move callback | 2 | items, withdrawn: warns only after the item transaction commits (failure=false and true) |
| D1 decline: anchor form replaced by the plain insert | 10 | faults, decline route faults: anchor fault after, before, read. items, declined: the same seven as W1 |
| D2 decline: `want` `{program}` to `{}` | 3 | items, declined: the same three as W2 |
| D3 decline: mode to `hold` | 3 | the same three |
| D4 decline: warn removed | 4 | items, declined: the same four as W4 |
| D5 decline: warn moved into the move callback | 2 | items, declined: warns only after the item transaction commits (failure=false and true) |
| M6 `ledgersRoutes.ts` removed from `ANCHOR_CALLERS` | 1 | the census: names exactly the anchor caller files in code-unit order |
| O3 decline warn names the item id (`id`) for `action.runId` | 1 | items, declined: run id not the item id, unbound (the warn line names the run) |
| O9 withdraw warn names `item.id` for `ending.runId` | 1 | items, withdrawn: run id not the item id, unbound |
| O10 withdraw binding `runId: item.id` | 1 | items, withdrawn: run id not the item id, bound (the evidence row names the run) |
| O11 decline binding `runId: id` | 1 | items, declined: run id not the item id, bound |
| F3a `WAVE_BRIEF_SUBJECT = 'wave-brief-x'` | 1 | anchor: the vocabulary's literal pin |
| F3b `DISPATCH_ABANDON_SUBJECT = 'dispatch-abandoned-x'` | 1 | anchor: the same pin |
| E1 withdraw: the ended mail names `item.id` for `ending.runId` | 2 | items, withdrawn: run id not the item id, bound and unbound (the told mail's subject names the run) |
| E2 decline: the ended mail names `id` for `action.runId` | 2 | items, declined: the same two |
| F2 M-A the landing log no longer calls `warnUnboundNotice` | 3 | landing: the changed recipient case, "only after the authority write committed", and "a warn that throws escapes after the commit" |
| F2 M-B the landing log moved inside the transaction (after the withdrawal's notices are queued), the call after the `finally` removed | 2 | landing: "only after the authority write committed" (`isTransaction` at the warn), and "a warn that throws escapes after the commit" |
| F2 M-C the landing log call in `store.ts` removed | 3 | landing: the same three as M-A |
| F2 M-D the log back inside the `try`, after the transaction returns (the exact revert of `91a1eedf1a`) | 1 | landing: "a warn that throws escapes after the commit: the withdrawal stands and the landing line is not fenced" |
| F4a the told step in `reclaimChild`'s `answered` hook, on `gone` | 4 | faults, the stale child notice faults: baseline mail, anchor fault read, before, after |
| F4b the told step in the `notice` hook, on `gone` | 4 | the same four |
| F4c the told step in `afterAct`, on `gone` | 1 | faults: "a reclaim whose act answers no-such-session is gone, and tells nobody (F4c)" |

31 rows. 30 mutants ran (A5 is not applicable), 30 are killed and none survives. The W1 and D1 mutants restore the plain insert
with a type cast, since the test run does not typecheck.

F4c is not equivalent, though fix round 1's table said it was. That table reasoned that `gone` is answered by the record read
before any act. But the act itself can answer `gone`: ccd's reclaim verb refuses `no-such-session` when the child was
purged under it, `childReclaimRefusal` reads that as `gone`, and the retire lane hands the act's outcome to `afterAct`
unfiltered. Under the mutant such a stale request would mail a stale-reclaimed notice for a reclaim that did not happen.
Review 6424 measured it surviving every case; fix round 2's case kills it.

**What this table replaces.** Fix round 1's table, at `b867f4c601` over 208 tests, had 28 rows and called F4c equivalent;
the counts that move here are F4c (0 to 1), M-A and M-C (2 to 3) and M-B (1 to 2), each by fix round 2's cases, and E1, E2
and M-D are new. The first push's table measured Task 9 at `3792de630a` (W5 and D5 at `f2bb9852ae`) over four files, and
Task 12 at three other heads over one file each. Against it: A1 to A4, W5, D5, M6, the two F3 rows and F2 M-A and M-B
(2 and 1) held the same counts in fix round 1's table. W1 and D1 went from 7 to 10, W2, W3, D2 and D3 from 1 to 3, and W4
and D4 from 2 to 4. That is because the warn-after-commit cases (which the first push measured for W5 and D5 only) and fix
round 1's run-id cases also catch them. The O rows and M-C were new in fix round 1. The first push's A1 row named only the
fault cases. Its F4 row, "`reclaimChild` tells the coordinator again when it meets a `gone` child", named no location; its
4 failing match F4a and F4b.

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
  it. `child-reclaim.test.ts` ("a registry row that is gone is `gone`") measures the same `gone` arm. Since fix round 1 the
  stand-in's ccd verbs include `ws-attic`, so the case's "no ccd call" half can go red too (section 2), and the mutant is
  named by the hook it lives in (section 3, F4a to F4c). Since fix round 2 a second case covers the other way to `gone`, the
  act's own refusal, which kills F4c.
- **Process slips**, reported apart from behaviour:
  - The Task 9 implementer appended one describe to `run-notice-anchor-producers.test.ts` with a shell heredoc instead of the
    file tools. Its content is what an Edit would have made.
  - The same implementer wrote one scratch redirect to the system temp directory instead of the session temp root.
  - The two Task 9 fix rounds got a scoped re-read by the controller rather than a dispatched re-review. Each was a
    test-only diff, of 14 and 40 lines. Round 2 was re-measured by its two mutants.
  - The SDD's in-session whole-branch review was not run, because the coordinator's review run is this wave's
    whole-branch gate.
  - Fix round 1's code and cases got one dispatched task review (spec compliance and quality, no findings); the
    whole-table mutation run is section 3.
  - Fix round 2's cases got one dispatched task review: spec compliance and quality approved, one minor point. The fence
    check in the throwing warn case reads the store's private fence field through a cast; the `toThrow` assertion is what
    kills M-D, and the landing read after it covers the fence too, so it was left as it is.
  - Fix round 1's table called F4c equivalent from reasoning, not from a case that reaches the act's `gone`; review 6408
    reasoned the same way, and review 6424 measured it live (section 3).
- **Minor points the task reviews deferred to the review run.** None changes behaviour:
  - Resolved in fix round 1 (the coordinator's ruling on the review's F3): `writeLandingAuthority` called the log inside its
    `try`, so a throwing `console.warn` would have fenced a committed write as `landing-db-commit`. The log now runs after
    the `try`/`catch`/`finally`. A log that threw there now leaves the call as a thrown error after the commit, rather than
    fence the line (Node's `console.warn` does not throw by default). Fix round 2 pins this with a case: with the warn
    throwing, the withdrawal's mail stands, the fence stays unset and a later landing read answers (section 3, M-D).
  - No case rolls back a landing door write that had an unbound notice. The log runs only after the `tx` returns, and
    mutant M-B pins the commit side.
  - `landingDoorsTx.ts` declares `let q;` and relies on control-flow typing, a style point.
  - `ledgersRoutes.ts` keeps its answer local with a cast, as `endRequestRun` does.

## 5. Verification

Every figure is a run through `ccrc test --` from `server/`, vitest with `--maxWorkers=2`, in the foreground, at the head named.

All of the following were measured at `665542c03e`, fix round 2's last commit with a test in it (no source file changed in
fix round 2):

- **The touched and related files: 17 files, 1,286 passed, 0 failed** (load 5.0 to 11.4; the test slice reported one
  process killed at its memory cap during the run, while a mutant run shared the slice, and the run exited 0). The files:
  `test/run-notice-anchor.test.ts` (40), `-producers` (38), `-items` (34), `-faults` (61), `-landing` (21), `test/single-definition/admission-wake-mail.test.ts`
  (16), `test/stall-store.test.ts` (70), `test/landing-writes.test.ts` (111), `test/landing-writes-act.test.ts` (6),
  `test/landing-writes-route.test.ts` (36), `test/advance-gate.test.ts` (53), `test/routes.test.ts` (129, run, not
  edited), `test/item-act.test.ts` (16), `test/ledgers-coordinator-routes.test.ts` (198), `test/coord-items.test.ts` (25),
  `test/coord-store.test.ts` (271), `test/child-reclaim.test.ts` (161).
- **Both server typechecks:** `tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json`, both exit 0.
- **The single-definition and rings guards, by vitest's filter form:** `vitest run test/single-definition test/rings
  test/coord-policy-rings.test.ts`. As a substring filter, `test/single-definition` also selects
  `test/single-definition-pin.test.ts`, so the run is 78 files: the 77 that `ls test/single-definition/*.test.ts
  test/rings/*.test.ts test/coord-policy-rings.test.ts` lists (64, 12 and 1), plus that pin file (review 6408's F4). The run,
  at load 5.0 to 7.9, passed all 78 files on its first run: 2,206 passed and 1 skipped of 2,207.
- **Growth, armed** (`ccrc test -- env GROWTH_CHECK=1 …`): `test/growth-check.test.ts` and `test/growth-caps.test.ts`
  passed 2 files, 117 of 117. In `git diff --numstat 784ab9b961 665542c03e`, `server/src/coord/store.ts` is 8 added and 3
  removed (net +5, the first push's +4 and fix round 1's `let`), and `server/src/coord/routes.ts` 6 and 3 (net +3). No cap
  file changed.
- **Merge probe:** after `git fetch origin`, `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`
  (main at `be44b736d0`) exited 0, a clean merge, so nothing was absorbed.

**Fix round 1's figures these replace** (measured at `b867f4c601`): the 17 files' 1,284 (now 1,286: the two new cases); the
guard run's first pass, at load 13.7 to 16.3, of 74 files passed and 4 failed, every failure a timeout, the 4 files then 206
of 207 together and `advance-switches` 53 of 53 alone; the merge probe against `1a9acf68ea`. Growth and the numstat are
unchanged. **The first push's figures** (measured at `f2bb9852ae`): the 17 files' 1,280; the guard run's "78 files" said to
be rebuilt by that `ls`, which lists 77 (the 78 was the filter form above; that run gave 12 timeouts in 9 files, all 9 green
alone, 240 tests, with longer timeouts); growth's store `+4`.

The document guards (`test/dtbd.test.ts`, `test/deviation-refs.test.ts`, `test/citations.test.ts`, `test/anchors.test.ts`
and `test/ci-shards.test.ts`) are measured at the pushed head, once this file is committed, after `git fetch origin`. Their
figure at the first push was 94; the figure at this round's pushed head is in the wave-done mail, with that head's sha.

### Two unbound system-mail closures, traced (review run 6408's tracing gap)

The review read these two closures only to their one-line bodies. Each is traced here to every caller. Neither runs inside
an open transaction, so neither can meet D-9969's changed answer, and no code changed.

- **The replay quiz's mail closure** (`server/src/server.ts`, `registerQuizRoutes`' `mail`): its callers are in
  `server/src/continuity/quizRoutes.ts`. The status route calls it directly in the handler (the stop mail and the waiting
  streak's mail), after reading the stored row and before its own write. `wakeBaseline` calls it inside a `try`, after a read,
  and `wakeBaseline` itself is called by the unattended confirm route and the status route, each after its store write has
  returned. No `tx` encloses any of these.
- **The renewal wiring's mail closure** (`server/src/continuity/renewalWiring.ts`, `run`'s `mail`): its one caller is
  `mailOnce` in `server/src/continuity/renewalActs.ts`, reached from `act` (the handover ask, the spot probe and the start
  probe) and from `noticeDegrade`, after `noteDegradeStay` has returned. `act` runs under `runRenewalActs`, which
  `server/src/watch.ts` calls as `await acts.run(pass.planned)`, an async pass outside any transaction.

### PR A's note figures

The review of PR A (run 6394, at `cc9ced8d9b`) re-measured some of these. That review is the source for each "stands" below.

- **Stands:** the 89-test first-half baseline on `96ad42eeff` (4 files), reproduced exactly by the review.
- **Stands:** the 48 fault cases of `run-notice-anchor-faults.test.ts` at PR A's tip. PR B grows that file to 61 (section 5).
- **Stands:** the growth figures (watcher +5, store -2, stall file 1,512 of a 1,513 cap). PR B's growth figures are section 5's.
- **Stands:** the 203 tests across the deviation floor, placeholder, CI sharding, stall store, notice anchor, anchor and
  citation suites. The review reproduced it at the tip as ci-shards 45, the four document guards 49, stall-store 70 and
  run-notice-anchor 39. PR B's document guard figure replaces it for this head.
- **Replaced:** "1046 tests across 16 files". The file set is not named, so it cannot be reproduced. Section 5's 17-file set
  replaces it.
- **Replaced:** "211 passes across the ring, citation, anchor and deviation files". It is not reproducible at PR A's tip,
  and section 5's guard figures replace it.
- **Replaced:** "112/112 across the five focused files". It predates the fix round (157 at PR A's tip, by the review). At
  this head (`665542c03e`) the five files hold 194: 40, 38, 34, 61 and 21.
- **Withdrawn:** the "67" and "54" fix-round figures, and the PR body's "1,138" and "211". Their file sets are not named, and no
  later figure stands in for them.
- **Not re-measured:** the 45 PWA landing vocabulary tests. PR B changes no file under `shared/` or `pwa/`.

## 6. Fix round 1

Review run 6408 read the first push (`f06792bad3`) and found the code right and the gaps in the proofs and the words. The
coordinator ruled every finding a fix. What changed, per finding:

| Finding | Commit | What changed |
|---|---|---|
| F1 (important): the withdraw and decline's run binding could not be killed, because every fixture's item id equalled its run id | `38b00ce2f2` | `run-notice-anchor-items.test.ts` gains two cases per answer, on a run whose id differs from its item's (an earlier run of another programme takes run 1). The bound case asserts the evidence row's `runId`; the unbound one asserts the warn line's `run #<n>`. O3, O9, O10 and O11 survived without them and are killed with them (sections 2 and 3). |
| F2: the stale child case's no-call assertion could not go red, and its mutant named no location | `b867f4c601` | The stand-in's ccd verbs include `ws-attic`, so a told step reached on `gone` calls ccd and the assertion reds (section 2). The mutant is named by its hook: F4a (`answered`) and F4b (`notice`) are killed. This round called F4c (`afterAct`) equivalent; it is not, and fix round 2 kills it (section 7). |
| F3 (the coordinator's ruling): the landing door's log ran inside `writeLandingAuthority`'s `try` | `91a1eedf1a` | The log runs after the `try`/`catch`/`finally`, so a throwing log can never fence a committed write. The "only after the authority write committed" case stands and M-B still turns it red, but that case holds at both positions of the log, so it pinned the first push's behaviour, not this move. Fix round 2's throwing warn case pins the move (M-D, section 7). `store.ts` +1 line. |
| F4: the guard figure's 78 files came from vitest's filter, not the `ls` that names 77 | this file, the PR body | Section 5 names the filter form and the 77 files it adds the pin file to. |
| F5: the mutation table mixed heads and mis-attributed A1 | this file | Every row re-run at `b867f4c601` over one six-file set, with each failing case named. Fix round 2 re-ran it again at its own head (section 3). |
| F6: the plan's Task 4 Step 3 and Task 10 opened with the old claim | `d35ace5b57` | Both clauses state the one changed answer in place. The plan edit is carried by the `Ledger-Edit` trailer on this round's head commit. |
| Tracing gap: two unbound mail closures read only to their bodies | this file | Both traced to every caller; neither runs inside an open transaction (section 5). |

No new deviation number, no `D-TBD` placeholder, no migration, no `run_events` row and no route word.

## 7. Fix round 2

Review run 6424 read fix round 1 (`b987740bea`): its claims hold and the code at the tip is right; the gaps were one unpinned
mutant, two unpinned changes and three counts or sentences. The coordinator ruled every finding a fix, as the last fix round.
No source file changed. What changed, per finding:

| Finding | Commit | What changed |
|---|---|---|
| F1 (important): F4c, the told step in `afterAct` on `gone`, is not equivalent | `50936725cd` | `run-notice-anchor-faults.test.ts` gains "a reclaim whose act answers no-such-session is gone, and tells nobody (F4c)": a stale request whose audit answers reclaimable and whose reclaim verb refuses `no-such-session`. It asserts `gone`, that the verb was called, and no mail, evidence or item. F4c passed 208 of 208 without it and fails 1 of 210 with it (sections 2 and 3). Section 3's row and tally, section 6's F2 row and the PR body no longer call it equivalent. |
| F2: the landing log's move after the `try`/`catch` had no killing case | `881bc54e5c` | `run-notice-anchor-landing.test.ts` gains "a warn that throws escapes after the commit: the withdrawal stands and the landing line is not fenced". The exact revert of the move (M-D) passed 208 of 208 without it and fails 1 of 210 with it. Section 6's F3 row now says what M-B does and does not pin. |
| F3: the ended mail's run number was unpinned on a run whose id is not its item's | `665542c03e` | The two distinct-id cases of each answer also assert the told mail's subject, `end request: item <id>: run <run> <verb>`. E1 (withdraw) and E2 (decline) passed 208 of 208 without it and fail 2 of 210 each with it. |
| F4: the tally said 28 run and 27 killed, where 27 ran | this file, the PR body | Section 3 states rows, ran, killed and survived at `665542c03e`: 31 rows, 30 ran, 30 killed, none survives. |
| F5: the "What this table replaces" sentence named the wrong rows | this file | Rewritten against the first push's table and fix round 1's, row by row (section 3). |

No new deviation number, no `D-TBD` placeholder, no migration, no `run_events` row, no route word and no new source line.
