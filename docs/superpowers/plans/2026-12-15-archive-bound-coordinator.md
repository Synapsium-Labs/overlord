# A programme's coordinator is not archived by default, and its archive is not expired while the programme lasts

## Goal

Stop a programme that has not ended from being left bound to an archived coordinator whose workspace the expiry lane then
deletes seven days later.

## What was measured (one fleet, 2026-12-15)

- Two coordinators were archived while their programmes were `active` with no open run (between waves). The programme row
  kept `coordinator` pointing at the archived session. One archive was expired at the seventh day (`lifecycle_events`: the
  archive, then `ws-expire` and its purge), leaving the programme bound to a session that no longer exists. The other is due
  in about five days.
- `archiveDoor.ts#decideArchive` refuses a coordinator only when it CLAIMS open runs (`coordinator-has-open-runs`). A
  coordinator bound to a programme with no open run reached the plain archive. Programme lifecycle W1 pinned that as R7
  ("a coordinator that exits keeps it"), in `archive-claims-choice.test.ts`.
- The expiry lane's store conjuncts (`archivedExpiryStoreSkip`) read open runs as worker and as claimant and open reviews,
  never the programme binding, in the lane's pass and at the executor's two store reads.
- A claims hand-over already moves the bound programme: `reclaim.ts#moveClaims` rebinds a programme the session is bound to
  with no open run through `reclaimProgrammeTo`, which writes through `CoordStore#reclaimProgramme`, the lifecycle's one
  coordinator-binding writer (D-8985). A release clears the binding through the same writer. No new writer was needed.

## The change

1. **One reading.** `CoordStore#boundProgramme(session)`: the real programme (no unfiled placeholder) that has not ended
   which the session is the bound coordinator of. The archive door's port and the expiry lane both ask it; the door's
   inline copy in `server.ts` is gone.
2. **The archive door.** With no programme choice, `decideArchive` refuses `coordinator-of-programme` (409, a new
   `ARCHIVE_REFUSALS` word with its `WORKSPACE_TRANSITIONS` edge and `REFUSAL_STATUS` row), naming the programme, after
   the claims check and before the verb gate. A binding read that throws refuses fail-shut with `programme: null`. The
   choices that answer it: `programme: 'end'` (ends it, as before), a claims hand-over or release (moves or clears the
   binding through `moveClaims`, as before), or the new `programme: 'keep'` (archived, the programme still bound to it).
   `keep` beside a claims choice is two answers and refused 400. Both kinds of row are asked.
3. **The expiry lane.** `ExpiryStoreRead` carries `boundProgramme`; `archivedExpiryStoreSkip` answers `programme-bound`
   last of its conjuncts, so the executor's step 3 and step 6a reads defer the act too. The verdict holds a row
   `programme-bound` only after its instant, so the lane still learns the instant and the hold speaks only once it bites.
   Then the lane logs once per archive (`boundHoldToTell`, L1, remembered on the entry as `boundTold`) and raises one `do`
   item on the programme in the archived session's name (`tellBoundHold`, L4, through `raiseItem` as `ccrc`, class O3):
   "Programme P's coordinator S is archived: restore it, hand the programme over, or end it". An open item with that title
   stands whatever its age; a closed one stands for the archive it was raised in (`boundHoldItemStands`), so a dismissal is
   never raised again for the same archive, and a restart does not raise a second one.
4. **The console.** The archive sheet answers `coordinator-of-programme` with the programme question: Hand over (the
   project's live coordinators, `runs: 'handover'`), End programme (`programme: 'end'`) or Keep it bound
   (`programme: 'keep'`), each one tap and a confirm. A refused hand-over returns to the question with the reason; a
   binding the server could not read is an unfixable refusal with Stop only.

No coord.db migration: every read is over existing columns.

## Tests

- `archive-door-decide.test.ts`: the refusal and its order, keep, end, hand-over and release, a throwing read, the flags.
  Red with the door's check removed (4 cases across the door suites).
- `archive-claims-choice.test.ts`: end to end, a plain archive of an Idle programme's coordinator is refused and nothing is
  archived; `keep` archives and keeps the binding (R7, now chosen); `end` ends it. The R7 case that pinned the plain archive
  is replaced by these.
- `archived-expiry-programme-bound.test.ts` (L1), `expire-archived.test.ts` (the executor defers at step 3 and at 6a, and
  an ended programme expires), `archived-expiry-lane.test.ts` (no `ws-expire` however long it is due, one log line, one
  item; a dismissed item is not raised again by a restarted lane; once ended it expires). Measured red with, in turn, the
  store skip, the lane's binding read, the item step, the executor's binding read and the archive-scoped stand rule removed.
- PWA: `archive-sheet.test.tsx` (the question, each answer's body, a refused hand-over, an unreadable binding) and
  `api.test.ts` (`programme: 'keep'` rides the wire), each red with its branch removed; the refusal census, the
  single-definition code list and the refusal-words characterization gain the word.

## Deviations found

- **D-9773** (`archive-bound-coordinator`): a coordinator bound to a programme that has not ended is no longer archived
  plainly, and its archived workspace is never expired while the programme lasts. Programme lifecycle W1 pinned R7 as "an
  archive with no choice keeps the binding"; the binding is now kept only when the operator chooses `programme: 'keep'`,
  and the expiry lane holds such an archive and raises one item per programme and archive. Residuals: the stop door still
  stops a bound coordinator without asking (nothing is deleted there); the stale-archive arm (D-6643) can still archive a
  workspace bound to a programme that never had a run, which the expiry hold then keeps; and a coordinator archived before
  this change is held only once its archive is past its instant, when the item is raised.
