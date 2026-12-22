# Wave 409: say which launch check failed (issue #5570, slice `hold-reason`)

The implementation of the slice whose tests landed in #5597. Notes for the ledger; the coordinator folds them in.

## What it does

- **Record.** `overlord_account_holds.checks` (migration entry 192) holds `{ startId, checks: [{ check, reason }] }`, written only by
  `accountHolds.ts#holdAccount`. No backfill: an older hold reads null and shows "check not recorded".
- **Redact.** `shared/launch-check.ts#safeCheckOf` is the one reader. The hold, the holds read, the console, the stop item and the
  settle's log line say a check through it, and a build through `safeBuildOf`.
- **Unmeasured stop.** It is no longer called failed. Its item names the build and the unmeasured checks, and its `how` is one line about
  the build's place in Test box builds. Every other stop keeps its standing steps whole.

## Deviations (issued numbers, written without their prefix)

- **10031: the item's workspace check.** The start lane reads a stopped start's stored report again without the registry, so it always
  called the workspace unmeasured. With an unmeasured stop now worded apart from a failed one, that would have hidden a failed workspace.
  `sandboxCheck.ts#storedStartProperties` says it failed when the report itself shows so. Otherwise it still reads unmeasured, as before,
  so the item can name `workspace` where the settle's log line, which read the registry, does not.
- **10032: an absent `checks` field.** Two older cases in a pinned test file call the hold's writer with no checks and expect an answer
  with no such field, while OVD-S107 expects null for a hold with no record. So null means "no record", and an absent field means "the
  writer named none". Both callers in the server always name them; the console words both as "check not recorded".

## Known limits

- The item re-reads the report against this server's current profile and lists, as it did before, so a change between the stop and the
  item can make the two name different checks.
- A server older than the record, run after a rollback, can move a hold to a later start and leave the record behind. The record names its
  start, so it then reads as none.
