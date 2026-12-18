# Review carries (Overlord wave 403)

Three merged waves left minor review findings: a test whose title or assertion claims more than it measures, or a comment
that says something the code no longer does. This wave makes each one true. It changes no behaviour of shipped code: the
only file outside `server/test/` is a comment in `shared/ownListsLane.ts`.

## Per task, what changed and why

1. **Start lane F1, the Rebind first-prompt case** (`overlord-start-card-order.test.ts`). The attempt in that case is written
   through the store's writers, not through the Rebind door, and the recording host is built after it, so
   `expect(typed).toEqual([])` ran over a fresh array and could not go red whatever the door did. Chosen: drop that
   assertion and retitle the case to the lane half it pins ("the lane mints and plans exactly one first prompt for the
   rebind body; a later pass plans none"). The describe's comment now says the door half is pinned in the rebind route suite,
   and names that case (`answers pending beside the unchanged binding, in the create's order, …`, whose
   `r.host.delivered` stays empty). The old title's "later passes type no second" claimed more than the assertion, which
   counts planned `first-prompt` acts; the later pass does type a re-nudge line, which is another act.
2. **Start lane F2, the owed-stop case** (`overlord-fleet-rows.test.ts`). "Running" was measured only on the hand-built
   assembly that feeds the broadcast, while the HTTP answer is assembled over `testDeps`' default runner (every exec fails,
   every row reads dead) and the socket promise took whichever frame came first. Chosen: both. The title and comment now say
   the owed body is listed whatever its status and name the two statuses (HTTP answer dead, broadcast running). The case
   measures both: the HTTP answer's owed row reads `dead`, and the socket promise now resolves only on a frame that lists the
   owed body as not dead (the broadcast), so the cold frame cannot satisfy it.
3. **Start lane F3, test side** (`overlord-fleet-rows.test.ts`, the `fleetListed` describe). "an Overlord body is listed only
   while the designation binds it or waits on it" is now "with no stop owed, an Overlord body is listed only while …", with a
   comment that the next case is the one for an owed stop. The `server.ts#listedFleetAnswer` comment is not edited (see the
   fold list).
4. **Start lane F4** (`ccd-launch-surface.test.ts`, the union-arm describe). "a base-wins variant" is now "a first-list-wins
   variant", the wording the wave's note used for the reviewer's measurement. They are the same variant of `SETTINGS_UNION_JQ`'s
   union arm; only the two sentences disagreed.
5. **Own lists F1, the KNOWN LIMIT paragraph** (`shared/ownListsLane.ts#nextOwnListsJob`, comment only). It now says that
   only a stored result that is current (`isCurrentOwnLists`) with clean evidence (`ownListsServedOf`) ends `unmeasured`; that a
   stored result of any other kind zeroes the count but leaves the build `unmeasured`, retried at its spacing and holding the
   older candidates again below the bound; and that the other ways out (a later box fault giving it up, a newer trusted build
   taking the head, a recipe version move) only stop the head being asked or holding older candidates.
6. **Own lists F2** (`own-lists-lane.test.ts`). "with no current digest or nothing trusted the bound changes nothing" is
   retitled "the early exits (no current digest, nothing trusted) answer null whatever a head's unread count", with a comment
   that it is a control on those two exits and the cases around it pin the bound. The case's inputs and assertions are
   unchanged.
7. **Renewal tail F1** (`continuity-renewal-acts.test.ts`). The `if (role === 'overlord')` guard is gone, so the streak-read
   case runs for both roles and names the role in its title. The comment's reason was false: a coordinator's degrade in that
   case is its third stay, at `DEGRADE_ITEM_AFTER` (the rig seeds the two before it), so a plain raise would stand for the
   stay for coordinator and Overlord alike. `generationsLane.ts` is not edited.

## Mutant table

Each mutant was made in a scratch copy of the tree only, run through `ccrc test --` with `--maxWorkers=2`, and the copy's
file put back after. Nothing in the branch carries a mutant.

| Task | Mutant (scratch copy) | Case that goes red |
| --- | --- | --- |
| 1 | a first prompt is planned for no Overlord-role mint at the lane's first mint site | the rebind case, 1 of 4 in the file |
| 2 | `fleetListed` ignores owed ids (its `owed.includes(r.id)` term removed) | the decider's owed case and the HTTP/WS case, 2 of 20 |
| 3 | `fleetListed` keeps every Overlord body (the owed term replaced by `true`) | the retitled "with no stop owed" case, 1 of 20 |
| 6 | the `digest === undefined` exit of `nextOwnListsJob` removed | the retitled early-exits case, 1 of 72 |
| 7 | `itemStandingOf`'s failed-read arm reverted to the pre-fix line (a plain standing with no stays) | both roles' streak-read cases (overlord and coordinator), 2 of 130 |

Tasks 4 and 5 change a comment only and have no guard. Task 6's second early exit (nothing trusted) has no mutant: the walk
over an empty list returns null on its own, so it is a control, as the new comment says. The two status assertions task 2
adds pin the liveness each arm reads in this rig; no production guard is named for them.

## Departures

None.

Deviation numbers 9947 to 9949 were issued for this wave and are returned unused.

## For the ledger fold

- `server/src/server.ts#listedFleetAnswer`, the comment: it says no arm "can list an Overlord body the designation no longer
  holds". Since the owed-stop wave a body the designation no longer holds but still owes a stop is listed on every arm, so the
  comment states the earlier rule. Another programme's claim held `server/src/server.ts` at dispatch, so it is not edited
  here. Whoever next may touch that file should reword it to the corrected hide rule (a body is hidden only when the
  designation neither binds it, nor waits on it, nor owes its stop).
- The start-lane follow-ups note's line "the base-wins variant of the union arm was not written down; the reviewer's
  first-list-wins variant gave the same 2 of 76" disagrees in wording with the test's comment before this wave (and agrees
  with it after). Its fold is the coordinator's.

## Waves left

0.
