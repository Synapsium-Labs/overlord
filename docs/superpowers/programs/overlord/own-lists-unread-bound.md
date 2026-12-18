# Own lists: the unread bound

Overlord programme, wave 400, run 6341, ticket `own-lists-unread-bound`. It builds review 6176's F2 on own lists W3, which
wave 398 could not build without a column; wave 398's note,
[`own-lists-w4-review-carries.md`](own-lists-w4-review-carries.md), wrote its shape under "For the ledger fold" (departure
9925). It also rewrites the decider's KNOWN LIMIT comment (review 6338 F1). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md). Base: main
`3b0df90394`. Deviation block 9935 to 9938: 9935 and 9936 are used below; 9937 and 9938 stay unused.

Where the shape in wave 398's note and the code on main differed, I followed the code; the one place is departure 9936.

## What was built

- **The column.** `claude_build_own_lists.unreads INTEGER NOT NULL DEFAULT 0 CHECK (unreads >= 0)` and `unreadVersion TEXT`,
  in one new migration, banner 190 (`MIGRATIONS[189]`, the next free slot on main), with no backfill: a row written before it
  reads `unreads` 0 and no stamp. The CHECK is departure 9935. The migration census (`coord-db`), the slot pin
  (`migration-slots`) and the migration-undo suites cover it. In the four undo suites the columns go with their table's drop
  (slot 183), so each needs no line of its own, and its comment says so; `limit-samples-store`'s replay count rises by one.
- **The writer.** `markOwnListsAttempt`'s boolean `fault` is now an outcome word, `fault`, `unread` or `none` (type
  `OwnListsTryOutcome`, with its runtime list `OWN_LISTS_TRY_OUTCOMES` derived from a `Record<OwnListsTryOutcome, true>`
  map, as the wire-totality guard asks of every exported literal union in `shared/`), decided in L1 by
  `shared/ownListsLane.ts#ownListsTryOutcome`. A SENT try moves at most one count:
  `fault` moves `faults` as before, `unread` sets `unreads` to 1 when `unreadVersion` is not the current recipe version (or is
  null), else adds 1, and stamps the version. A `none` try and a not-sent try, whatever word it is told, move neither.
  `recordOwnLists` zeroes `unreads` on any stored result and leaves `unreadVersion`, as it does for the faults. The operator's
  Capture again reset (`resetOwnListsFaults`) leaves both: the unread bound never gives a build up and never keeps it from
  being asked, and the reset's cleared retry clock already makes the build the job on the next pass, so there is nothing of it
  to undo, and zeroing it would only let a build that keeps answering `unread` hold the older candidates again. Every writer
  of the table stays in `server/src/coord/claudeBuildOwnListsStore.ts`. The store facade (`CoordStore.markOwnListsAttempt`) and
  its adapter changed together. The lane's port (`BuildCaptureLaneDeps`) picks the method by name from `CoordStore`, so it
  takes the new signature with no edit of its own.
- **The decider.** `nextOwnListsJob` reads the row's counted unreads under the current version (`countedUnreads`). A candidate
  inside its spacing window that is at or over `BUILD_CAPTURE_FAIL_CEILING` (3, no second constant) is passed over for the
  next candidate rather than making the lane wait. Outside its window it is still the job. It counts no fault and is never
  given up. The spacing it waits is still `captureRetryAfterMs` of its counted faults.
- **No overloaded null.** `countedUnreads` treats a row with no stamp (null) and a row stamped under another version alike,
  as none counted: both mean no unread under the current recipe, and the bound asks nothing else. With no current recipe
  version none counts, as for the faults.
- **The lane** (`server/src/buildCaptureLane.ts#ownListsPass`) passes `ownListsTryOutcome(answer)` and decides nothing. Its
  header and the unread arm's comment say what an unread now counts toward.
- **The KNOWN LIMIT comment** on `nextOwnListsJob` now says what is true after this wave: the bound never gives a build up by
  itself; below the bound (its first two unreads under a version) the head still makes the lane wait its spacing; at the bound
  the older candidates are asked while it waits, and it is asked again at each spacing, `unmeasured` (fail closed) until it is
  read, a later box fault gives it up, a newer trusted build takes the head, or the recipe version moves. A version move resets
  the count but not the retry clock, so the lane waits out the spacing, asks the head again, and the head holds the older
  candidates again until it reaches the bound under the new version.

Fail closed: nothing served changes. `ownListsServedOf` is untouched, so a build that read `unmeasured` before still does,
and a head passed over for an older candidate stays `unmeasured` itself.

## Red first, measured

The new and changed cases ran against main's code (the tests committed first in the work tree, the code not yet written),
through the fleet test slice with two workers: 19 red over three files (`own-lists-lane`, `own-lists-store`,
`own-lists-lane-capture`). Then green with the code: the 14 `own-lists*` and `build-capture*` files, `claude-build-capture`,
`coord-db`, `migration-slots`, the four undo suites and `testbox-builds-route`, 22 files and 903 tests.

The first run of the guard set after that was red twice. `rings/wire-totality` was a real miss: the new literal union had no
runtime list, now added (above). `typecheck-tests` could not resolve the pwa package's compiler because this work tree had no
pwa, ui or agent packages installed; after installing them it is green. On the final tree, through the fleet test slice:
`rings/*`, `single-definition/*`, the own-lists, build-capture, census and undo suites, 99 files and 3076 tests, green;
`growth-check` (armed), `growth-caps`, `anchors`, `citations`, `oss-metadata` and `deviation-refs` (after fetching main),
green; `typecheck-tests` green; the typechecks of server, server tests and pwa clean; pwa's `TestBoxBuilds` suite green. One
run of `single-definition/docs-ring` timed out under load in a batch and was green alone.

## Mutants, measured

Each mutant was applied in a scratch clone of the branch (never the work tree), its suites run through the fleet test slice,
and the file put back; the clone's unmutated baseline was green first. All 20 killed.

| Guard | Change | Result |
|---|---|---|
| Decider | at the bound, wait instead of passing over | 4 red |
| Decider | the bound is `>` not `>=` | 3 red |
| Decider | unreads counted whatever their version | 1 red |
| Decider | pass over at the bound outside the window too | 4 red |
| Outcome word | `unread` reads `none` | 4 red |
| Outcome word | `unread` tested first, every `unavailable` a fault | 1 red |
| Writer | an unread counts none | 9 red |
| Writer | a not-sent try counts an unread | 1 red |
| Writer | no restart at 1 under another version | 3 red |
| Writer | a fault moves the unread count too | 2 red |
| Writer | the stamp is overwritten by a `none` try | 2 red |
| Record | does not zero `unreads` | 1 red |
| Reset | zeroes `unreads` too | 1 red |
| Read | `unreads` not read whole (a REAL or TEXT passes) | 1 red |
| Read | `unreadVersion` not read whole (a BLOB passes) | 1 red |
| Lane | passes `none` | 5 red |
| Lane | passes the fault word only | 3 red |
| Migration | no CHECK | 1 red |
| Migration | a backfill from `attempts` | 1 red |
| Migration | the two columns in two slots | 4 red |

No ratchet row, exact pin count or mutation floor moved down. The census pins (`coord-db`'s version, `limit-samples-store`'s
replay count) rose by one because the array did, which is what they count.

## Departures, by slug

| Number | Slug | What and why |
|---|---|---|
| 9935 | `unreads-column-carries-a-check` | The brief names `unreads INTEGER NOT NULL DEFAULT 0`. I added `CHECK (unreads >= 0)`, as `faults` has, so a negative count cannot be stored; the reader still reads a REAL or TEXT value as 0. SQLite checks it against the rows already there when the column is added, and a new column's default 0 passes. |
| 9936 | `outcome-word-reads-the-fault-test` | Wave 398's shape named `ownListsTryIsFault` and a twin for `unread`. I kept `ownListsTryIsFault` as the one fault test and made `ownListsTryOutcome` the one decider of the word, reading it: the lane calls the word only, so no two predicates are combined anywhere, and the merged notes that cite `shared/ownListsLane.ts#ownListsTryIsFault` still name a real symbol. |
| | `mutants-by-a-short-script` | The mutation helper beside the coordinator skill runs Python modules only, so the TypeScript mutants ran from a short script in a scratch clone of the branch, as wave 398's did. It edits only the clone and puts each file back after its run. |

## For the ledger fold

- Wave 398's note, "Known limits": "F2 stands until that wave" is closed by this wave, with the limit that remains (below).
- Wave 398's note, "For the ledger fold", F2's shape: the decider for the word is `ownListsTryOutcome`, reading
  `ownListsTryIsFault`, rather than a twin predicate (9936); the column has a CHECK (9935).
- The W3 note's step 0 and correction table, as wave 398's note asked to amend them ("never gives a build up by itself"),
  still read true after this wave; add that the unread count now lets the older candidates be asked once a head reaches three
  unreads under one recipe version.

## Known limits

- The first two unreads under a recipe version still make the lane wait the head's spacing, so an older candidate waits up to
  two spacings before the bound lets it be asked. A version move resets the count but not the retry clock (the comment on
  `nextOwnListsJob` says so).
- The console does not show the count. `ownListsViewsOf` and the builds read are unchanged; they could carry it later, and the
  bound does not need it.
- Review 6176's F3 (the 503 on an unreadable table) is not this wave's.
- A rollback below this wave: an older build names neither column, so its unread tries count none and its stored results do
  not zero the count. Rolled forward again, a row can carry a count from before the rollback until its next stored result or
  recipe version move. That only passes over a head that answered `unread` three times, and never changes what is served.

## Waves left for own lists after this one: 0

Own lists ends here, bar review carries.
