# Wave 428, a rehearsed check never counts as a live one (slice `rehearsal-results`, #5670)

Steps 4 and 5 of `docs/superpowers/plans/2026-12-26-renewal-checks.md`, under section 3 of
`docs/superpowers/specs/2026-12-26-renewal-checks-design.md` and the slice's delta
`docs/superpowers/plans/2026-12-26-renewal-checks--rehearsal-results.delta.md`. The three expected failures that #5912
merged (OVD-S232, OVD-S233 and OVD-S234) pass with only their markers removed. No number was issued for this wave.

## What the ledger should learn

- **Who proved it.** `continuity_generations.provenBy` is `live`, `rehearsal` or empty (migration 196). One decider,
  `generationMachine.ts#proofCounts`, says whether a stored proof counts: with renewal off any does, and with it live only
  `live` does. An empty origin or a word this build does not know never counts live.
- **Marks.** `notVerifiedBy` says who made a "not verified" mark. `checkRecordAfter` decides the row's proof and mark after
  every step: a rehearsal never writes over a live proof, and a rehearsed pass clears only a mark a rehearsal made.
- **Turning renewal on** clears the rehearsal's progress and writes no proof, for any row.
- **A renewal that stops before the restart** goes through one move, `undo`, which gives the generation back as it was. A
  failed one returns to the same failed stay, with that stay's own time (`failedAt`), so nothing is raised or told twice.
  This covers every word ccd refuses with (exit 3), a refusal before the call for a cause that passes, a kill that failed
  (exit 6), the time limits of `draining` and `clearing` before the old conversation ended, and renewal switched off before
  that. Review 6727 widened it: the first build took only the word `busy`, which did not do what RNCK-5 says.
- **A kill that failed** still raises its own item, for any session, because a person must act on it: the unit was stopped
  and the pane may run without its supervisor. It says nothing of the check.
- **A host that cannot renew at all** (`capability-missing`) is no passing refusal: it still fails a session with no proof.
  It no longer erases a rehearsed one.
- **Before the lane's first pass** after a server restart, the frame asks the store's renewal switch. One that cannot be read
  claims no session verified on a proof that is not known to be live.
- **The owed check** remembers the renewal that began it (`overlord_live_check.begunBy`). `renewalFeed.ts#liveCheckDebt`
  decides from the stored calls; only `owedCheckStore.ts` writes. A debt is taken back only when this renewal began it, the
  old process was found alive, and every call was answered with nothing worse than `unreachable`.
- **The frame** says `no-live-check` for a running generation with no counting proof while renewal is live.

## Left for later

- `restart-when-idle`: which refusals wait for the session to be idle and ask again. Here the first refusal ends the renewal
  and the usual pause applies.
- No type lists ccd's refusal words: the port carries them as text. The test table reads them from ccd itself.
- `one-session-live`: with renewal off, a later rehearsed pass does not clear a "not verified" mark that has no recorded
  maker.
- `unreachable` also covers a call that never ran. The server cannot tell the two apart without a ccd change, so that debt
  stands until the old process is found alive.
