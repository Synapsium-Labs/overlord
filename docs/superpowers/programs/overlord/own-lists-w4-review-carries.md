# Own lists W4: the review carries

Overlord programme, wave 398, run 6333, ticket `own-lists-w4-review-carries`. It carries the findings review 6176 left on
own lists W3 (#5137, [`own-lists-w3-reader-switch.md`](own-lists-w3-reader-switch.md); the series W1a to W3 is the
`own-lists-*.md` notes beside this one). Spec
[`2026-12-14-overlord-own-lists-capture-design.md`](../../specs/2026-12-14-overlord-own-lists-capture-design.md). Base: main
`76ea3e2b0c`. Deviation block 9924 to 9928: 9924, 9925 and 9926 are used below; 9927 and 9928 stay unused.

Where the review and the code on main differed, I followed main. The review read W3's tip; main has moved since, and
two things had already changed there: the result reader's own comment
(`shared/ownListsResult.ts#ownListsResultUnread`) already said that an `unread` can be a box-side fault in the same
release, and the lane's log line and header comment (`server/src/buildCaptureLane.ts`) already said "most likely another
release". So F7's code half was only the comment at `shared/ownListsLane.ts#ownListsTryIsFault`. Everything else the
review cites still reads on main as it describes.

## What was built

- **F5, the stored-row re-check.** `shared/ownListsResult.ts#everyOwnListsCheckClean`, the one rule, now asks that every
  entry is clean and that each check is named by exactly one entry. Before, it asked only that each check had some clean
  entry, so a stored row naming a check once unclean and once clean was served. Fixed in the L1 rule only (departure
  9926): the rule is the one place both readers decide, and a stored row is re-checked by it alone (`ownListsServedOf`,
  M3). Refusing the duplicate in `server/src/coord/claudeBuildOwnListsStore.ts#evidenceList` would put a second copy of
  the rule in the adapter. It would also make the row read with every result field null, so the lane would ask again,
  where the L1 fix leaves the row as stored and reads it `unmeasured`. The result reader already refused a check named
  twice (`readEvidence`), so nothing it accepted changes.
- **F1, a given-up older trusted build is seen.** `pwa/src/fleet/TestBoxBuilds.tsx#foldBuilds` takes the given-up builds
  and shows each one at a glance, outside the fold of older trusted builds, with its amber note and its Capture again
  button. The rest stay folded, and the fold stays closed (departure 9924, below, says why I chose this over the two
  shapes the brief offered).
- **F4, the line after Capture again.** The card now says the answer's `detail`, the server's own sentence from
  `shared/ownListsLane.ts#captureAgainPlan`, through `captureAgainLine` (first letter raised, a full stop added). An
  answer whose detail it cannot say (absent, not a string, blank, over 512 characters, or holding a control character)
  keeps the trust sentence. The case that pinned the trust sentence after an own-lists-only reset now builds its answer
  from `captureAgainPlan` and pins that sentence instead, ending "or it is the newest trusted build".
- **F6, the guard.** `server/test/single-definition/own-lists-reader.test.ts` has a fourth arm, (d): in `server/src`,
  `ownListsServedOf` is called and named only by the store's adapter (`claudeBuildOwnListsStore.ts`), with a planted
  CONTROL. Arm (c)'s title now says what it pins: the store's read is called only by the helper and by the facade that
  hands over to its adapter. The header says what the four arms pin together.
- **F7, wording.** The comment at `shared/ownListsLane.ts#ownListsTryIsFault` now says that an `unread` is most likely
  another release's shape, but a box-side fault in the same release meets the same test. It is asked again at its spacing,
  leaves the row's earlier faults standing, and never gives a build up by itself. The W3 note is not this wave's to
  edit: its corrections are under "For the ledger fold".
- **F2, not built.** It needs a column (departure 9925). The decider's comment
  (`shared/ownListsLane.ts#nextOwnListsJob`) now names the limit. The shape I would build is under "For the ledger
  fold". I mailed the coordinator before the wave-done, as the brief asks.

## Each finding, fixed or kept

| Finding | Outcome | Why |
|---|---|---|
| F1, the given-up row in the closed fold | Fixed | The row is lifted out of the fold (9924). |
| F2, an `unread` head build starves older candidates | Kept, shape written | The bound needs a count no column holds, and the lane's write cannot pass the signal without a store facade change (9925). |
| F3, the 503 on an unreadable table | Kept, as ruled | Agreed in the ruling; not this wave. |
| F4, the trust sentence after an own-lists-only reset | Fixed | The card says the answer's detail. |
| F5, a check named twice is served | Fixed in L1 | 9926. |
| F6, `ownListsServedOf` has no caller guard | Fixed | Arm (d); arm (c)'s title. |
| F7, wording | Code comment fixed; note corrections below | The W3 note is not this wave's to edit. |
| F8, the comment-only schema edit | Kept, as ruled | Accepted in the ruling. |

## Mutants and red-first cases, measured

Every case below was run through the fleet test slice with two workers. The TypeScript mutants ran in a scratch clone of
the branch, so the work tree never held one; the F5 mutants were applied to the work tree and restored from a copy.

| Guard | Change | Result |
|---|---|---|
| F5, red first | The new cases against main's rule | 4 red (two in the lane suite, one in the rule's own suite, one in the store suite) |
| F5 | Drop "every entry is clean" | 2 red |
| F5 | "named by exactly one entry" becomes "at least one" | 2 red |
| F1, red first | The two new cases against main's fold | 2 red |
| F1 | Drop the given-up builds from the at-a-glance test | 2 red |
| F4, red first | The new cases against main (no `captureAgainLine`) | the console suite red |
| F4 | Always say the trust sentence | 1 red |
| F4 | Drop the control-character refusal | 1 red |
| F4 | Drop the 512-character cap | 1 red |
| F4 | Drop the full stop | 2 red |
| F4 | Drop the blank refusal | 1 red |
| F6, the gap | Main's guard (eight cases) with a planted import and call of `ownListsServedOf` in `server/src/buildCaptureLane.ts` | 8 green: main did not see it |
| F6 | The same planted call against arm (d) | 2 red |
| F6 | A planted aliased import and call | 1 red |
| F6 | A planted pass-on of the function with no call | 1 red |

## Departures, by slug

| Number | Slug | What and why |
|---|---|---|
| 9924 | `given-up-row-lifted-out-of-fold` | The brief offered two shapes: open the fold, or flag its summary. I lifted the given-up row out of the fold. Opening the fold would show every older trusted build to surface one. A flag on the summary still needs a tap before the operator can act. A lifted row shows the note and the button where the operator acts, and the rest of the fold stays a glance. |
| 9925 | `unread-bound-needs-a-column` | F2 is not built: the row has no count of repeated `unread` answers. `attempts` is lifetime and never reset, and `faults` counts box faults only. The lane's write takes one fault flag, so an unread try writes what every other non-fault sent try writes. A count needs a column (`schema.ts`), and the write needs the store facade's signature (`store.ts`), both outside this wave. |
| 9926 | `duplicate-check-refused-in-the-rule` | F5 is fixed in the L1 rule, not in the store's `evidenceList`, for the reasons under "What was built". |
| | `console-edit-by-script` | A reported slip: the F1 edit to `pwa/src/fleet/TestBoxBuilds.tsx` was made with a short script rather than the file tools. The content is what the file tools would have written, and every later edit used them. |
| | `f5-mutants-in-the-work-tree` | A reported slip: F5's red-first run (main's copy of `shared/ownListsResult.ts` put back for one run) and its two mutants (stream edits) were made in the work tree and restored from a copy of the fix taken before, rather than in the scratch clone the later mutants used. The file's diff was checked afterwards: only the fix remained. |

## For the ledger fold

- **The W3 note's step 0** says the lane "asks again at the hour. It never gives a build up." It should say: an `unread`
  try is asked again at its spacing (`captureRetryAfterMs` of the row's counted faults: one hour with none or one, two
  hours after two), leaves the row's earlier faults standing, and so never gives a build up by itself. A later box fault
  can still give the row up. The same note's correction table says "Three `unread` tries in a row never give the build
  up", which needs the same "by itself".
- **The W3 note's `recipe-version-moved` row** says rows of the old version read `unmeasured` until the lane captures
  them again. It should say that the lane captures again only its candidate builds, the newest trusted build and each
  trusted build a session runs, never every build. A row of another build stays `unmeasured` until it becomes a
  candidate.
- **F2's shape**, for a wave after wave 395 lands:
  - Column: `unreads INTEGER NOT NULL DEFAULT 0` and `unreadVersion TEXT` on `claude_build_own_lists`, one migration
    entry, no backfill.
  - Writer: `markOwnListsAttempt`'s `fault` flag becomes an outcome word, `fault`, `unread` or `none`, decided in L1
    (`ownListsTryIsFault` and a twin for `unread`). An unread sent try sets `unreads` to 1 when `unreadVersion` is not
    the current version, else adds 1, and stamps the version. A fault and a not-sent try leave it. `recordOwnLists`
    zeroes it on any stored result; the Capture again reset leaves it.
  - Decider: `nextOwnListsJob` reads the counted unreads under the current version. A candidate at or over the bound
    (`BUILD_CAPTURE_FAIL_CEILING` again, no second constant) that is inside its spacing window is skipped for the next
    candidate rather than making the lane wait. Outside its window it is still the job. It counts no fault and is never
    given up.
  - Lane: passes the outcome word. The builds read could carry the count for the console later; the bound does not need it.
  - Tests: the decider (three unreads, then an older session-run candidate is the job while the head waits, and the
    head is the job again after its spacing), the writer (the count, its version reset, zeroed by a stored result) and
    the migration census.

## Known limits

- F2 stands until that wave: a head build that keeps answering `unread` holds every older session-run candidate, and
  stays `unmeasured` (fail closed).
- The F6 guard has the same known width as its other arms: syntax only, no type checker. A function value copied onto an
  object under another name and called from there is outside it.
- `captureAgainLine` says the server's detail as written. The console has no words of its own for it, so a reworded
  server sentence shows as worded.

## Waves left for own lists after this one: 0 to 1

One more only for F2's bound. The coordinator agreed it is not built here and filed the shape above as the follow-up
ticket `own-lists-unread-bound`, scheduled after wave 395 lands.
