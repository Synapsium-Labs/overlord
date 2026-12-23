# Wave 409: say which launch check failed (issue #5570, slice `hold-reason`)

The implementation of the slice whose tests landed in #5597. Notes for the ledger; the coordinator folds them in.

## What it does

- **Record on the hold.** `overlord_account_holds.checks` (migration entry 192) holds `{ startId, checks: [{ check, reason }] }`, written
  only by `accountHolds.ts#holdAccount`. No backfill: an older hold reads null and shows "check not recorded".
- **Record on the attempt.** `overlord_designation.attemptFindings` (the same entry) holds what the settle found when it stopped the start:
  `{ sessionId, build, checks: [{ check, word }] }`, failed and unmeasured checks alike. `overlordDesignationStore.ts#failPending` writes it
  in the failure's own transaction, and the start lane's stop item says it. The stored report is never judged a second time.
- **Redact.** `shared/launch-check.ts#safeCheckOf` is the one reader. Both records, the holds read, the console, the stop item and the
  settle's log line say a check through it, and a build through `safeBuildOf`.
- **Unmeasured stop.** It is no longer called failed. Its item names the build and the unmeasured checks, and its `how` is one line about
  the build's place in Test box builds. Every other stop keeps its standing steps whole.

## Deviations (issued numbers, written without their prefix)

- **10031: the item's checks came from a second reading of the report.** At first the start lane judged the stored report again, without
  the registry. That made the item and the settle's log differ in three ways: the item said `workspace unmeasured` where the log said
  nothing (every such item); it said the workspace failed where the log said unmeasured (the registry was unread at the settle and the
  folder was outside); and it said unmeasured where the log said failed (the registry named another project). It could also turn a failed
  stop into an unmeasured one when a later release or list made the report hold (review 6533, F1). Recording the settle's findings closes
  all of it: the item and the log now name the same checks. It also closes two older known limits of
  `start-ancestor-instructions.md`, which this branch does not edit: `recheck-uses-current-surface` and
  `stop-item-names-instructions-not-workspace`.
- **10032: null and absent both mean "not recorded".** A hold's `checks` is null when it has no record, which OVD-S107 pins. It is absent
  when the caller named no checks, which two older cases in a pinned file expect. No caller in the server does that, and the console words
  both as "check not recorded".
- **10033: the findings are stored.** The sandbox check's rule is that no verdict is stored and every reader computes it. The record on the
  attempt is an exception, and only of why one start was stopped: nothing engages, holds or restarts from it. It is in the database rather
  than in memory because the case it must survive, a new release, restarts the server. An attempt with nothing readable on record keeps the
  standing steps, so a failed stop can never lose them that way.
- 10034 was not used.

## Known limits

- When an unmeasured stop's build is not named, or the test box's build list cannot be read, the item's `how` is empty. It then offers no
  step and does not say "not an account fault".
- An attempt an older server ended has no findings, so its item says "what the check found is not on record".
- A server older than the records, run after a rollback, can move a hold to a later start, or end a later attempt, and leave the record
  behind. Each record names its start or its attempt, so it then reads as none.
- Broken versions the suites do not catch: the writer's second pass through the reader (`accountHolds.ts`), which the types already
  guarantee, and the reason word of two checks in `sandboxCheck.ts` (the profile's role, and the researcher's start context).

## Follow-up for a later slice

- The Overlord page's status line (`pwa/src/overlord/placeWords.ts`) has no separate words for an unmeasured stop. A first or second such
  stop, or a hand start, still reads "the session's sandbox check did not hold". It is drawn from the designation wire, which carries the
  outcome alone, so the fix is a wire change (review 6533, F2).
