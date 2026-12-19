# Run notice provenance, the remaining notices (desktop polish wave 272)

Task note for the build of `docs/superpowers/specs/2026-12-16-run-notice-provenance-remaining-design.md`, approved for build on
2026-12-18 with its four decisions and six helper changes. The ledger learns from this note; the ledger itself is not edited here.

## 0. Plan

- Plan: `docs/superpowers/plans/2026-12-18-run-notice-provenance-remaining.md`, first committed as `36ce58635c`.
- Amended for the coordinator's go (call 6427) in commit `e7580bdf5a`, one commit of its own, before any source edit: changes
  S1 to S9 and M1 to M8 of an independent read, and the two-PR shape.
- PR A is every task but Task 9. PR B is Task 9 alone (the advance refusal, the withdraw and the decline), built after the kit
  run that holds the coordination routes file and the ledgers routes file lands.
- Base: main `96ad42eeff`.

## 1. Carried findings (F-6 to F-17 of the second draft's review)

Each was re-read against the spec as approved and against main at `96ad42eeff`. "Measured" means read in the code or spec at
that commit; "inferred" means argued from what was read, not run.

| Finding | Class | Answer | Basis |
|---|---|---|---|
| F-6 duplicate outcome in the landing verdict | Plan task (Task 6), proposed answer accepted | The mail fact has three words, `sent`, `held` and `duplicate`. `duplicate` ends as `sent` does: the record, then the latch. It is its own word so the verdict stays total and never reads a duplicate as a hold. | measured |
| F-7 the anchor form opens no transaction | Plan task (Task 4), proposed answer accepted | `sendRunNoticeTx` opens none; each caller holds the one transaction. | measured |
| F-8 order of a mismatch and a missing transition row | Plan task (Task 4), proposed answer accepted | `run-gone`, then `recipient-changed`, then `no-witness`, decided in one pure function. | measured |
| F-9 the `dequeued:#` survivor at `planned` | Plan task (Task 6) | The survivor's run is bound to the dequeued session with `setSession` (a run is bound by `setSession`, not at open). | measured |
| F-10 wave N+1's brief cannot be a duplicate | Plan task (Tasks 4, 5) | Task 5 keeps the two-runs case as a CONTROL; the same-run duplicate is Task 4's helper case, since a second dispatch of one run is refused. | measured |
| F-11 the read must reach `queueSystemMail`'s port | Plan task (Task 3) | A `CoordStore` method and a watcher port member; the binding carries its own handle. | measured |
| F-12 "routes answer an error with nothing kept" | Plan task (Tasks 9, 10) | Fault rows are per-producer characterisations, first measured on main with the mail insert made to throw. The rejection audit row and the dispatch commit stand as today. | measured |
| F-13 the abandon's expected programme | Already answered by the spec | "none: it would be the run row". | measured |
| F-14 "`claimedBy` has several writers" | Note only | On main one statement writes `claimedBy` on an existing run (the programme reclaim's update), reached by the hand-over, the release and the reclaim, plus the open's insert. No build consequence. | measured |
| F-15 "no arm admits the states" | Already answered by the spec | The abandon's journal row is written after the abandon commits, inside a `try` that only warns. | measured |
| F-16 one compare mechanism; a derived unbound list | Plan task (Tasks 2, 3), proposed answer accepted | One pure decider, `runIdentityDiff`; `observedRunMatches` deleted; `UNBOUND_REASONS` derived from the stall write misses less `duplicate`, plus one exported `NO_WITNESS`. | measured |
| F-17 "several awaits"; the `briefQueued` gate | Plan task (Task 5) | One await sits between the dispatch commit and the send (the skill state read). A `briefQueued: false` case sends nothing. | measured |

## 2. Answers section 9 asked for

- **The stale child at `planned`** is built at the stale child's told step, called directly with a stale word other than
  `run-absent`, not driven through the sweep. Its reachability on main (only a dispatch that minted the child and then did not
  commit leaves its run at `planned`) is **inferred**, not reproduced.
- **"Moved after the decision"** is built with a fake fleet call in the close deps. The io fakes pass the tip check, so the fake
  fleet call is the first fleet call; it advances the run into `working` and then answers a refusing measurement.

## 3. What PR A builds

- Twelve existing notice words bind to a run's newest transition when the recipient still matches. The anchor form and the observation form share the evidence writer. No migration or new run-event writer.
- The merged and dequeued sweep notices and the review-kept ask hold when the recipient no longer matches. The remaining PR A producers send unbound on identity changes; when the run matches but has no transition, both modes send unbound. The landing sweep does not latch a hold; a held review-kept ask rolls back the item.
- The six runless envelopes still have a null mail `runId`. Where bound, the evidence names the run instead. Flow mail and notices with no run stay unbound. The advance refusal and the two operator request answers are not in PR A.

## 4. Red first

- Before any source edit, the four first-half characterisation files passed on the base (89 tests).
- Vocabulary tests failed before the new words and types; the new identity and anchor-read cases failed 5/5 before Task 3. Task 4's helper tests then went from 23 failures to 37 passes before review additions.
- The producer tests in Task 5 were written after the source; there is no red-first result for that task. Binding omission later failed each affected producer case in scratch (§5).
- Landing sweep: 17 failures in 57 tests before implementation, then 57 passes. Landing doors: two evidence assertions failed before binding, then the related suite passed. Item asks: ten failures before implementation, then all fourteen focused tests passed before review additions.
- Fault characterisation: all twelve producer cases passed on the base with mail insertion made to fail. All 48 cases passed on the branch: the original mail-insert fault plus the anchor read, before-evidence-insert and after-evidence-insert faults, applied separately to each producer. Where the producer retries, throws, fences the landing line, or keeps an earlier dispatch or rejection, the new faults give the same outcome. For stale-child mail the invocation's catch, warning and rollback were observed; absence of a later scheduled retry was not measured.

## 5. Deletion-sensitive proof

The following deliberate source changes were tested in a disposable checkout, not on the branch. RED below means a runtime assertion failed, not a syntax or test-runner error. Restoring the source gave 112/112 passing tests across the five focused files before the final test review fixes.

| Change | RED case |
|---|---|
| Remove the wave brief, work-close, review-close, abandon, or stale-child binding | The corresponding producer's bound case fails; stale child has separate done and failed cases. |
| Remove the merged or dequeued sweep binding (one shared call) | The two independent bound-at-merging cases each fail. |
| Remove the end-request, review-kept, or close-refused binding | Each corresponding bound item case fails. |
| Remove the withdrawn or held binding (one shared writer, tested one word at a time) | The corresponding row of withdrawal evidence is missing; the other remains. |
| Swap recipient columns | The corresponding bound producer, sweep and item cases fail; the two door words were run separately. |
| Force identity compare arms to match or give recipient precedence over programme | The programme-first, null-claimant and changed-session cases fail. |
| Evaluate no-witness first, send despite hold, or hold on no-witness | Each pure send-decision case fails at the answer it pins. |
| Drop the transition inequality | The newer observation is incorrectly selected. |
| Latch a held sweep or map a duplicate to held | Each merged/dequeued retry or duplicate case fails. |
| Remove the writer-miss throw | The helper's writer-miss test fails. |
| Remove the review-kept hold throw | The changed-recipient and missing-anchor item cases fail: rollback no longer holds. |
| Flip the three hold notices to send unbound (one landing call and one ask) | Both sweep cases mail and the review-kept case raises, failing their hold assertions. |
| Restore old caller lists | The anchor file list, the only-writers list and the only-anchor-callers list each fail their assertions. |
| Pass the delivery ID instead of the mail ID to the evidence writer | The bound case has three different IDs and the delivery ID is a valid older mail ID. The substitution fails the assertion that evidence belongs to the new mail only. |

For send-unbound flips, the named killing cases are the changed-worker cases for the wave brief and both close refusals; the changed-claimant cases for abandonment and stale child; the changed-recipient withdrawal case for both door words; and the changed-recipient cases that keep the end-request and close-refused items and mail. These are named under M5, not a claim that every flip was rerun on the final tests.

Moving the outstanding-mail dedupe into the existing send transaction narrows the check/write interval but leaves the duplicate answer unchanged. No producer-level behavior mutation is claimed (M6). The fix-round `stall-store.test.ts` proof measures that the real outstanding read is inside the one transaction, on both send and duplicate, and keeps the original result and stored row count.

### Fix round 1: transaction ownership before changing the proof

I searched tracked production TypeScript for every reference to `queueSystemMail`, `queueRunlessNoticeTx` and `sendRunNoticeTx`, including imports and function values, then followed the enclosing functions, injected mail callbacks and synchronous store writers to the route or lane that invokes them. A server serialiser is not a SQLite transaction. The 16 `queueSystemMail` call expressions (six with a binding, ten without) are all outside a SQLite transaction:

| Call sites | Why no transaction is open at entry |
|---|---|
| `continuity/renewalWiring.ts` (1) | `renewalActsOf` passes a callback to the renewal act runner. `renewalActs.ts` calls it from `mailOnce` in the handover and probe acts, and after the degrade-stay writer returns. |
| `coord/abandonDeadDispatch.ts` (1), `coord/childReclaimStale.ts` (1) | `abandonDeadDispatches` mails after the abandon commit and its separate reason write; `childReclaimStaleTold` mails from the post-reclaim notice path after the awaited fleet act and a coordinator read. |
| `coord/close.ts` (2), `coord/dispatch.ts` (1), `coord/routes.ts` (1) | Work and review refusal mail follows `recordRejection`, as does the advance refusal. Work and review verification is on the close path before close commits; advance mails before the advance writer. `dispatchRun` queues the brief after the dispatch writer returns; `stampDispatchAttempt` and the route serialiser open no SQLite transaction around it. |
| `coord/kickoff.ts` (1), `server.ts` (1) | The kickoff route calls `queueProgramKickoff` directly. The separate quiz callback is called by `quizRoutes.ts` from the baseline wake and the status/streak paths, not from a store writer callback. |
| `coord/questions.ts` (3) | Permission-prompt and question notices follow their respective row inserts. `nudgeParkRuling` is reached only after the park move or the recorded ruling returns. None is the callback passed into a row writer. |
| `coord/overlordInboxWake.ts` (1), `tmpSweepLane.ts` (1) | The inbox wake pass mails after its read and gate; the temporary-file census pass calls `mailOnce` after reading the census and checking the recipient and subject. |
| `watch.ts` (2) | The mail pass tells a sender after its park/reject row write. `sweepLanding` queues its notice in the watcher’s delivery steps, not inside a landing writer. |

The two overloads of `queueSystemMail` share the same single transaction. Its outstanding check runs before the branch to `sendRunNoticeTx` (bound) or `insertSystemMailTx` (unbound), neither of which opens another. `queueRunlessNoticeTx` is a different contract: it deliberately **joins** an existing transaction and opens none on either branch. Its five call expressions are `rundefsTx.ts` (`queueRunlessNotice` wrapper), `landingControlTx.ts` (landing control), `landingDoorsTx.ts` (both arms of `queueLandingDoorNoticesTx` under the authority writer) and `unattendedStore.ts` (digest write). The other direct `sendRunNoticeTx` uses, in `endRequest.ts`, `reviewRelease.ts` and `runCloseRefusals.ts`, join their `raiseItemWithMail` transaction without opening or deduplicating on their own. No production path starts a nested transaction on a duplicate.

## 6. Departures

- `D-9964`: the two withdraw notice words are a runtime const in `shared/landingLine.ts`, which already spells both,
  instead of the spec's home, `LandingWithdrawNotice`'s word in `landingWrites.ts`. The coordinator chose this home (call 6427).
- The Overlord authority witness also spells `no-witness` (`overlordAuthorityWitness.ts`). That word is legitimately different:
  another context, with no shared reader. The run notice files take theirs from the one constant in `stall.ts`.

- `D-9965`: the named runner compiles Python in memory and cannot run TypeScript/Vitest. The measured replacements used file-tool edits in a disposable checkout, with the normal test wrapper and two workers, then restored that checkout.
- `D-9966`: the Task 5 implementer wrote the bindings before running the new tests. The later deletion checks are not a substitute for reporting the missing red-first run.
- Process slips: the Task 3 and Task 7 implementers appended tracked text through shell heredocs rather than the file tools. Task 7 also edited `server/test/landing-writes.test.ts` before that path was claimed; it had no other holder when later claimed. These are reported separately from product behavior.

## 7. Verification

- On the first complete source-and-proof checkpoint, the 16 touched and regression files passed all 1046 tests, including the coordination store, the first notice wave, and the untouched flow boundary tests.
- The PWA landing vocabulary suite passed 45 tests after installing the missing UI workspace dependencies. The first attempt failed to resolve a UI dependency and did not run any tests.
- The proof fixes passed scoped review and focused tests (67 tests for the send-window and census tests; 54 for the final evidence-ID and generic-call tests). Both server typechecks passed. An earlier test typecheck was killed by the local memory cap before a later run completed.
- The first broad guard run reported 30 timeouts with 2,329 passes; the failed ring and single-definition files passed on targeted reruns, including 211 passes across the ring, citation, anchor and deviation files. One single-definition file needed a further standalone rerun, which passed all 53 tests.
- The armed growth run reported no over-limit files: the watcher grew by five code lines, the store shrank by two, and the stall file is at 1,512 of 1,513. The growth test files passed on the test box (75 passes, 3 skipped); the local armed run measured the tree but timed out in fixture end-to-end cases. This is not a claim that the first combined guard run was green.
- Main was fetched and the merge probe was clean. Neither held route file was edited.
- The first exact-head fast run failed: `stall-store.test.ts` still expected the old transaction order; `dtbd.test.ts` rejected unresolved deviations, including when nested in `ci-shards.test.ts`. The corrected transaction proof on the pre-wave baseline failed at the intended assertion: `DatabaseSync.isTransaction` was `false` during the outstanding read. No production code was changed in the fix round.
- The first local fix-round gate also found a deviation-floor failure: the guard derives its high-water from definitions in plans, not task notes. As ruled in fix round 1, the issued numbers are defined in this wave's plan, with their evidence retained in this note.
- After fetching main, 203 tests passed across the deviation floor, placeholder, CI sharding, stall store, notice anchor, anchor citation and numeric citation suites. Both server typechecks exited successfully.
