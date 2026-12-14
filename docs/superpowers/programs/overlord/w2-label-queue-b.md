# Overlord W2, label queue PR B: the task note

Run 5834, wave 364, ticket `w2-label-queue-b`. Plan: `docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md`, Tasks 7
and 8. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`, H6 and Table 11.1c. This note is what the ledger should
learn; no plan, spec or ledger text is edited here.

## In short

- Server only. One adapter, `server/src/coord/labelSources.ts` (C5, L3), implements the `MeasuredLabels` port with one reader
  per measured source. `server/src/index.ts` composes it as `labelledCasesOf(coordDb, measuredLabelsOf(coordDb, { stateHash }))`.
- **`operator-answer` (Task 7)** labels `goals.conflict` from the operator's ruling of the pair episode a record was asked under.
- **`routed-to` (Task 8)** labels `programme.pick` and `programme.any` from the owner that accepted the request. A request's
  `open-request` act joins it to the routing record.
- **Nothing a session sees changes at merge, and a merge arms nothing.** Every decision row ships `off`. The adapter writes
  nothing, and nothing reads its labels until a row is in shadow or armed. In production the `routed-to` reader reads nothing
  until request record B's open door writes the act checks (see Known limits).
- Readers copy nothing and write nothing. A source that cannot be read throws, as the port's failure contract says: "A read that
  fails throws, and the caller treats the row as unmeasured." It is never folded into "no label".

## Step 0: measured on main `911164e871`

| Question | Answer on main |
|---|---|
| PR A (Tasks 1 to 6) | Merged. `MeasuredLabels` is in `server/src/coord/labelQueuePorts.ts`. `index.ts` passed `{ labelsFor: () => [] }`. |
| Overlaps B's columns | `programme_pairs (pairKey, episode, ruled, ruledAt, ruledBy, …)`, one standing episode per key. The ruling is read through `rulingOf`, and the choice table through `pairOperatorAnswer` (overlaps, L1). |
| A `goals.conflict` record | refs `{ a, b }` (programme slugs), inline `{ a, b, signal }`. The signal opens with a 16-hex token, then `: `. The token is `stateHash("pair:<key>#<episode>")`'s first 16 hex digits, written by the overlaps lane. |
| Request record A | Only `route`, `re-relay` and `route-elsewhere` set `owner` (`REQUEST_MOVE_FIELDS`). `acknowledge` and `decline` are owner moves from `routed`. No operator move sets an owner. |
| Act rows A | `overlord_acts.checks` is TEXT, written as `JSON.stringify(DecisionCheck[])`, with `requestId` and kind `open-request`. `writeActInTx` has no production caller. |
| A producer of routing checks | None on main: nothing asks `programme.pick` or `programme.any`, and no act row is written. Request record B's open door (RQ15) is unmerged. Raised as question 61140; the coordinator ruled in 61155 (below). |

## The two joins, as measured

**`operator-answer`.** A record's refs `a` and `b` give the pair key, `pairKeyOf('goal-conflict', a, b)`, in either order. Every
episode of that key in `programme_pairs` is read. The record's episode is the one whose token,
`goalsAskToken(stateHash, key, episode)`, equals the 16 hex digits before the colon of the record's `signal`. That is the token
the overlaps lane wrote when it asked. That episode's ruling goes through `GOAL_CONFLICT_CHOICES`' `conflict` column:

- `a-first` and `b-first` label `yes`, and `both-stand` labels `no`, each at the ruling's time;
- an unruled episode gives no label;
- a key with no episode at all gives no label;
- a key that holds episodes, none of which carries the token, is unmeasured: the reader throws (fix round 2, F3);
- a record whose pair or token cannot be read (a ref that is not one slug, or a signal without a 16-hex token before the colon)
  is unmeasured too: the reader throws (F3).

So a later episode's ruling never labels an earlier record, and an earlier ruling never labels a later one. The token is
recomputed through the decision model's own hash port, which `index.ts` now names once, as `decisionStateHash`, for both callers.

**`routed-to`.** Every `open-request` act that is not `refused` and names a request is read. For each row, its checks give the
`recordId` of that row's `answered` check. A row with no check, or a check that is not answered or has no record, gives none.
That record's `stateHash` is read at the current revision, and the newest record of that state gives the refs, so a check
naming an older record of a state labels the state. The request's accepted owner comes from its moves: take the newest
owner-setting move (`route`, `re-relay` or `route-elsewhere`). The owner is accepted only when an `acknowledge` follows it and
no `decline` does; its time is the first such acknowledge's. Then:

- `programme.pick` labels `{ option: <owner> }` when the owner is on the record's `candidates`, else `none`;
- `programme.any` labels `yes` when the owner is on the shortlist and `no` when it is not.

## The coordinator's ruling (61155), as built

- **A, the act checks.** The routed-to reader reads the checks as the act rows plan states them, canonical JSON of
  `DecisionCheck[]`, and joins them to a request by the act row's `requestId`. The plan states `requestId` as a column but never
  says the open act sets it: the request-doors producer must write `requestId` on its open act (the coordinator's ruling, call
  5289), and until it does this reader finds nothing for that request. A raw act-store read, `overlordActsStore.ts#openRequestActChecks`,
  keeps checks it cannot parse (or that are not an array) apart from an empty list, and an unreadable table answers
  `unmeasured`. The tests use fixtures; in production the reader answers none until the producer lands (Known limits).
- **B, the owner arm only.** The newest relay move followed by an acknowledge with no later decline. The operator's re-route arm
  is a Known limit.
- **C, `programme.any`.** `yes` when the accepting owner is on the shortlist and `no` when it is not, so `programme.pick` and
  `programme.any` cannot contradict each other (`programme-any-no-off-shortlist`).

## Fix round 2: review 5846 and the coordinator's rulings (61282)

- **F1, folds at the seam.** `openRequestActChecks` answers `unreadable` for a `requestId` that is not an integer, as it does for
  checks text, and the `routed-to` reader throws; folded to 0, the id read as an absent request, and so as no label. A move's time
  is read the same way: the request store's new `movesMeasuredOf` answers `unreadable` when a move's `at` is not an integer, and
  the reader throws, where `movesOf` (kept for every other caller) folds it to 0. The act id's fold stays: it is used only in a
  message.
- **F2, the token's own set.** `overlaps.ts#goalsAskToken` has a mutant set with a floor of 1 (the hash dropped; the episode
  dropped from the hashed text), whose cases pin two golden values under a plain SHA-256, and `label-sources.test.ts` pins the
  same values, so the ask that writes the token and the join that reads it are not pinned only against each other. LA-4 and LA-8
  stay as retargeted.
- **F3, ruled (the call recorded here).** Both paths the review asked about read as unmeasured, as the brief's point (a) asked.
  A `goals.conflict` record the join cannot read throws. So does a record whose key has episodes, none carrying its token: that
  is the silent-loss case if the hash ever changed, when every record would stop joining and every label would vanish as "no
  label". A record whose key has no episode at all stays no label. `goalsConflictLabel` gives the new case its own word,
  `token-unmatched`, beside `no-episode`. Its no-label words are declared once in `labelQueue.ts#GOALS_CONFLICT_GAPS`, the
  return type derives from it, and `isLabelQueueKebab` admits it, so the mail-routes census of quoted kebab words in
  `server/src/coord` knows the new word (the first fast run on this round's head was red there).
- **F4, the note's sentence** about a decline after an acknowledge is corrected below.

## Wave 368: review 5865's known limits, as ruled (run 5868)

PR B landed with these limits named; this follow-up closes them. Nothing a session sees changes at merge, and a merge arms
nothing: every decision row still ships `off`, and the readers still write nothing.

- **F1.** A routing record whose refs carry no `candidates` (`routedToLabel` answers `unjoinable`) now throws, as the
  `goals.conflict` reader throws on its own `unjoinable`; it was dropped as no label.
- **A1.** `labelSources.ts`' header and `labelQueueStore.ts#newestRecordPartsOf`'s comment said a record whose parts cannot be
  parsed is skipped "because the store already counts that state unmeasured". For the three measured rows nothing counts it;
  both comments now say the skip only withholds a label. No behaviour change.
- **A2.** `programmePairsStore.ts#pairEpisodeRulings` reads a ruling whose `ruledAt` is not a safe integer as `unreadable`, as
  `movesMeasuredOf` reads move times. The check is there, not in `rulingOf`, which also serves `standingPairs` and `rulePair`.
  A value past the safe range is refused by the SQLite driver itself (`RangeError`), which the label port also reads as
  unmeasured, so the case pins text and a fraction.
- **A3.** The `routed-to` reader reads each check's own stored `revision`. A readable check of another revision is skipped,
  which follows the revision key (LQ7); a check of the asked revision naming a record the row does not hold at it throws, and so does an act whose request
  reads `absent`. A check whose stored revision is not a string throws too, so it is never read as another revision (a guard
  this round adds, with its own case). The older-revision case now gives its check the record's own revision: before, the
  fixture's check claimed the current revision for a record of an older one, the inconsistency that now throws.
- **A4.** The hand-mutant table's citations are checked and corrected (below).
- **A5.** The Departures sentence on `route, acknowledge, needs-you, hand-back-routed` now gives the true reason.
- **Wording.** The note no longer says the act rows plan states the `requestId` join: it says the request-doors producer must
  write `requestId` on its open act (call 5289), and until it does this reader finds nothing for that request.
- **Where the revision is read.** The check's revision is read in the adapter, by `labelSources.ts`' `checkRevisionOf`, beside
  its one caller, rather than by widening the L1 decider `routingCheckRecord`, which is outside this wave's scope and has its own
  mutant set. It decides nothing beyond "skip a check of another revision", which follows the revision key (LQ7).
- **No deviation number used.** Three numbers were issued to this wave (the wave-done mail names them); every item above is a
  ruling, not a departure, so none is defined.
- **A slip (reported).** The source and test edits of this round were made with a script; the note's were made with the file tools.

## Wave 368 fix round 1: review 5876, as ruled

Review 5876 found nothing critical or important. The coordinator's rulings, as built (every edit with the file tools):

- **R-F1.** The case "an act whose request id this build cannot read throws: never request 0 …" now matches its own throw's
  message (`act <n>'s request could not be read`). Under the `?? 0` mutant of `overlordActsStore.ts#openRequestActChecks`,
  request 0 reads absent and throws a different message, so the case now goes red; both cases in that table row were measured red.
- **R-F2.** The request-absent throw now runs before the unreadable-parts skip, so that skip (A1's known limit) never hides an
  act naming a request the store does not hold. New case, killed by the mutant that puts the skip first again.
- **R-F3.** The no-`candidates` throw now runs before the "no accepted owner" skip, as the `goals.conflict` reader joins before
  it reads a ruling: a routing record with no shortlist is inconsistent whoever owns the request. With no owner, the reader asks
  `routedToLabel` for an empty owner only to read the shortlist, and drops the label. New case with a request that is routed but
  not acknowledged, killed by the mutant that puts the owner skip first again.
- **R-F4.** New case: one act holding two checks of the row, with different revisions and records, in both orders. It goes red
  when `checkRevisionOf` reads the last check of the row instead of the first, the one `routingCheckRecord` reads. Neither read
  moved between the rings.
- **R-F7.** The two throws before the revision filter stay (a check's record id that is not a safe integer, an unreadable
  request id). The header now says a readable check of another revision is skipped, and an act whose ids cannot be read throws
  first, whatever its revision.
- **R-F5.** "As specified" is now "follows the revision key (LQ7)", here and in Known limits.
- **R-F8 and the advisory.** The write-spy cells read as exact test names, with the remark in the guard column. Every new throw
  case matches its own throw's message, not just the row's name or `revision`. Every mutant in the table was run again against
  the stricter cases and still turns its own case red.
- **R1 residual.** Added to Known limits.
- **R-F6.** The checks owed are recorded under Checks run.

## Wave 368 fix round 2: review 5884, as ruled

Review 5884 found nothing critical or important. The coordinator's rulings, as built (every edit with the file tools):

- **P1, a peer's finding (call 5346; then ruling (a) on the scope).** `labelQueueStore.ts#parseInline` read an inline field
  only as a string, but `decisionModel.ts#decisionInlineOf` keeps every non-ref field inline, and `programme.pick`'s and
  `programme.any`'s `goals` is a list aligned with `candidates`. So every real routing record read as unreadable, and
  `routed-to` skipped it. Now an inline field is a string or a list of strings, read by the same check as the refs
  (`parseRefs`); anything else is still unreadable. The wider type reaches the readers that declared the inline part as
  string-only. Each now declares `Record<string, string | readonly string[]>`, and each already spread it into that type:
  - the decision model port, `decisionModelPort.ts`: `LabelledCases.casesFor` and `DecisionStateReads.fieldsOf`, port types;
  - `labelCardRoutes.ts`: `LabelCardStore.record`;
  - `labelCards.ts`: `cardFieldsOf`;
  - `labelQueue.ts`: `goalsConflictJoin`, which now also reads a `signal` that is not a string as `unjoinable`.

  Three new cases, with the mutants listed in the table. The change arms nothing.
- **F1.** Three new or tightened cases, no reword:
  - an act of another revision whose request id cannot be read throws;
  - a check whose record id is not a safe integer throws;
  - the three fixtures of the non-array checks case now match their own message (`act <n>'s checks could not be read`).

  The reviewer's two mutants are each red. The ruling also named the move-time and unknown-move cases. Their throw is the moves
  read, not the checks read, so each now matches its own message instead (`request <n>'s moves could not be read`).
- **F2.** The absent-request row of the mutation table names the form that was applied: a skip in `flatMap` form. `continue`
  cannot stand inside the `map` callback.
- **F3.** The inverted no-`candidates` check now reads 14 of 45 cases red, as measured after R-F3.
- **F4.** No logic change; a Known limits line instead.
- **F5.** The checks, one file at a time, and the plain private-name scan are recorded under Checks run.

## What was built

| Piece | Where | Ring |
|---|---|---|
| `goalsConflictJoin`, `goalsConflictLabel` | `server/src/coord/labelQueue.ts` | L1 |
| `routingCheckRecord`, `acceptedOwner`, `routedToLabel`, `OWNER_SETTING_MOVES` (derived from `REQUEST_MOVE_FIELDS`) | `server/src/coord/labelQueue.ts` | L1 |
| `goalsAskToken`, the token the overlaps lane writes, extracted so the lane and the reader share one function | `server/src/coord/overlaps.ts` (the lane now calls it) | L1 |
| `pairEpisodeRulings`, every episode's ruling of one key, through the store's `rulingOf` | `server/src/coord/programmePairsStore.ts` | L3 |
| `newestRecordPartsOf`, `recordStatesOf`, reads beside PR A's own record reads | `server/src/coord/labelQueueStore.ts` | L3 |
| `openRequestActChecks`, the raw checks of open-request acts, an unreadable request id kept apart | `server/src/coord/overlordActsStore.ts` | L3 |
| `movesMeasuredOf`, a request's moves or `unreadable` for a move time it cannot read (fix round 2) | `server/src/coord/overlordRequestStore.ts` | L3 |
| `measuredLabelsOf`, the adapter, a table of one reader per source | `server/src/coord/labelSources.ts` | L3 |
| The wiring, and `decisionStateHash` named once | `server/src/index.ts` | L5 |

Peer packets, each a unified diff against main `911164e871`, sent to the claim's holder and applied only after a yes:

- `overlaps.ts`, `overlapsLane.ts` and `programmePairsStore.ts` to the pair-mail run (yes, 61150);
- `index.ts` and `mutation-floors.json` to the request-doors run (yes, 61166);
- `test/sim/overlapsSets.ts` (LA-4 and LA-8 retargeted) to the pair-mail run (yes, 61203);
- in fix round 2, against this branch's tip `fed9a265e4`: `overlordRequestStore.ts` (`movesMeasuredOf`) and one floors key
  (`overlaps.ts#goalsAskToken`) to the request-doors run (yes, 61284).

The applied hunks were compared with each packet and are the same.

## Departures

Named by slug: the allocator issued their numbers to this run, and the wave-done mail carries them. They are written here once a
plan that defines them is on `main`, because a number above the tree's ledger high-water reds `deviation-refs`.

- **`programme-any-no-off-shortlist`.** The plan's Task 8 says `programme.any` labels `yes` when an owner accepted. As
  ruled (C), it labels `yes` only when the accepting owner is on the shortlist, and `no` when it is not, so the two routing rows
  never disagree about one request.
- **`routed-to-owner-arm-only`.** H6's `routed-to` is "the owner that accepted the read-back and did not decline, or the
  owner after the operator's own re-route". Only the first arm is built (B). No request move lets the operator set an owner on
  main, so the second arm has nothing to read.
- **`routed-to-built-before-its-producer`.** The plan's Task 8 reads the `open` act's checks as written by act rows A. On
  main no code writes them. The reader is built to the checks' shape the act rows plan states, joined by the act row's
  `requestId`, which that plan names as a column but never says the open act sets; the request-doors producer must write it on
  its open act (the coordinator's ruling, call 5289), and until it does this reader finds nothing for that request. It is tested
  on fixtures (A), and reads nothing in production until request record B's open door lands.
- **Shared token function (no number).** The overlaps lane computed its ask token inline. That code is now
  `overlaps.ts#goalsAskToken`, and the lane calls it, so the reader cannot drift from the writer. The lane's behaviour is
  unchanged, and its suites pass. Two mutants of the lane's set, `ASK_GOALS_CONFLICT_SET`'s LA-4 (the hash dropped) and LA-8
  (the token cut to 8), aimed at the inline text. They are retargeted at the lane's call to `goalsAskToken`, with the same
  intent, through a third peer packet to the set's holder. No mutant was added or removed, and no floor changed.
- **The adapter names no handle type (no number).** The coord ring's handle census (`single-definition/core-vocab`) lets only
  the stores import `node:sqlite`. The adapter only hands the handle to its owners' reads, so it takes the type from them:
  `type Db = Parameters<typeof newestRecordPartsOf>[0]`.
- **New store reads (no number).** Three reads were added beside their owners rather than querying their tables from the
  adapter: `pairEpisodeRulings`, `newestRecordPartsOf` and `recordStatesOf`. The adapter has no SQL of its own except through them.
- **A decline after an acknowledge is unreachable (no number).** Through the request table, a decline needs the request in
  `routed`. A take is allowed from `routed`, `in-progress` and `blocked`, and a hand-back returns the request to the state the
  take came from (`route, acknowledge, needs-you, hand-back-routed` is refused `not-taken-from`, because no take set
  `takenFrom`; review 5865 A5 corrected the reason this note first gave). So after an acknowledge only an owner-setting move puts the request back in `routed`, and no move sequence
  puts a decline after an acknowledge without an owner-setting move between them. The store level therefore cannot build the
  fixture "acknowledge, then decline" from real moves. That guard, "a decline after the acknowledge drops the label", is pinned
  at decider level: `acceptedOwner`'s mutant AO2 and its case "none for a route alone, a decline, or no owner-setting move".
  The store-level case pins the reachable shapes instead: a take and hand-back keep an acknowledge's label, and a decline after
  a hand-back gives none.
- **A slip (reported).** One test-fixture edit, a source word `claims` corrected to `claim-history`, was made by a script rather
  than the file tools. Every other edit went through the file tools.
- **A slip (caught before the push).** The first pass of the floors file was filtered by name and missed the lane's set, so the
  two stale mutants above were found only by the whole-file run.

## Mutation table

Every new decider has a set in `server/test/sim/labelQueueSets.ts`, registered in `LABEL_QUEUE_MUTANT_SETS`, with a floor of 1
in `server/test/sim/mutation-floors.json`. The six keys were added after `labelQueue.ts#readDraws` (the sixth, in fix round 2,
after `routedToLabel`), and no other line changed. In fix round 2, `goalsConflictLabel`'s GL5 was retargeted at the new
`no-episode` arm and GL6 added for `token-unmatched`; `goalsAskToken`'s set is new (F2).

| Set | Mutants | Killed | Floor |
|---|---|---|---|
| `labelQueue.ts#goalsConflictJoin` | 5 | 5 | 1 |
| `labelQueue.ts#goalsConflictLabel` | 6 | 6 | 1 |
| `labelQueue.ts#routingCheckRecord` | 6 | 6 | 1 |
| `labelQueue.ts#acceptedOwner` | 6 | 6 | 1 |
| `labelQueue.ts#routedToLabel` | 5 | 5 | 1 |
| `overlaps.ts#goalsAskToken` | 2 | 2 | 1 |

The adapter's own guards were mutated by hand against `label-sources.test.ts`. Each was measured red, then reverted:

| Guard | Mutant | Killed by |
|---|---|---|
| unreadable ruling throws | `continue` | a ruling the store cannot read throws |
| unreadable `goals.conflict` parts skipped | skip removed | a record whose parts this build cannot read is skipped |
| unmeasured acts throw | `return []` | an acts table that cannot be read throws |
| unreadable checks throw | `continue` | checks text that is not a JSON array throws |
| unreadable moves throw | `continue` | a request move this build does not know throws |
| an absent request throws (review 5865 A3; it was "absent request skipped") | `continue` in round 1; since R-F2 the throw is inside the `map` callback, where `continue` cannot stand, so a skip in `flatMap` form (review 5884 F2) | an acts table that cannot be read throws, and so does an act naming a request the store does not hold; an act naming a request the store does not hold throws even when its record's parts cannot be read |
| an absent request throws before the unreadable-parts skip (review 5876 R-F2) | the skip moved first | an act naming a request the store does not hold throws even when its record's parts cannot be read |
| unreadable routing parts skipped | skip removed | a routing record whose parts this build cannot read is skipped |
| `routed-to` writes nothing (its case is in the routed-to describe) | a `DELETE` added | the reader writes nothing: every statement it prepares is a SELECT |
| `operator-answer` writes nothing (its case is in the operator-answer describe) | a `DELETE` added | the reader writes nothing: every statement it prepares is a SELECT |
| refused acts not read | `state` filter dropped | a check not answered, or answered with no record, gives none; a refused act and another kind of act are not read |
| other kinds not read | `kind` filter dropped | a check not answered, or answered with no record, gives none; a refused act and another kind of act are not read |
| null `requestId` not read | filter dropped | openRequestActChecks keeps checks text it cannot parse apart from an empty list |
| a non-array checks text is unreadable | answers `[]` | checks text that is not a JSON array throws |
| a non-integer `requestId` is unreadable (F1) | folds to 0 | an act whose request id this build cannot read throws; openRequestActChecks answers unreadable for a request id that is not an integer |
| an unreadable request id throws (F1) | `continue` | an act whose request id this build cannot read throws |
| a non-integer move time is unreadable (F1) | `rows.map(moveOf)`, the fold | a move whose time this build cannot read throws; `movesMeasuredOf` answers unreadable |
| unreadable moves throw (F1) | answers `none` | a move whose time this build cannot read throws |
| an unjoinable record throws (F3) | `continue` | an unjoinable record throws |
| a token no episode carries throws (F3) | line removed | a record whose pair holds episodes, none with its token, throws |
| a routing record with no `candidates` throws (review 5865 F1) | `continue` (the old skip); inverted (`!==`: 10 cases red in round 1, 14 of 45 after R-F3, review 5884 F3) | a routing record whose refs carry no candidates throws; a routing record whose refs carry no candidates throws with no accepted owner too |
| a routing record with no `candidates` throws before the no-owner skip (review 5876 R-F3) | the owner skip moved first | a routing record whose refs carry no candidates throws with no accepted owner too |
| a check of the asked revision naming a record not held throws (A3) | `continue` | a check of the asked revision naming a record the row does not hold at it throws |
| a check revision this build cannot read throws (A3) | line removed | a check whose stored revision this build cannot read throws |
| a check of another revision is skipped (A3) | line removed | a record of another revision is not labelled at the current one; an act holding two checks of the row reads the revision of the check whose record it reads |
| the revision read is the check `routingCheckRecord` reads, the first of the row (review 5876 R-F4) | `find` made `findLast` | an act holding two checks of the row reads the revision of the check whose record it reads |
| unreadable checks throw, before the revision is read (review 5884 F1) | `if (false)` | checks text that is not a JSON array throws, and so does an entry this build cannot read; a check whose record id is not a safe integer throws |
| an unreadable request id throws whatever the check's revision (review 5884 F1, R-F7's claim) | the throw only for a check of the asked revision | an act of another revision whose request id this build cannot read throws too |
| an inline list of strings reads as parts (review 5884 P1, `labelQueueStore.ts#parseInline`) | the old string-only check | a pick record whose inline goals is a list, as decisionInlineOf stores it, reads as parts and labels |
| a list holding a value that is not a string stays unreadable (review 5884 P1, `parseRefs`) | `every` check dropped | an inline list holding a value that is not a string still reads unreadable |
| a `signal` that is not a string is unjoinable (review 5884 P1, `labelQueue.ts#goalsConflictJoin`) | `signal === undefined`, the old check | a goals.conflict record whose signal is a list is unjoinable, never read as its token |
| a ruling time that is not a safe integer is unreadable (A2, `programmePairsStore.ts#pairEpisodeRulings`, against `programme-pairs-store.test.ts`) | check removed | a ruling whose time is not a safe integer is unreadable |

In wave 368 every citation in this table was checked against the test names: the three A4 named (refused acts, other kinds,
null `requestId`) cited names that did not exist, and so did the two write-spy rows and one F1 row; each now cites the real name.

## Known limits

- **No producer of routing checks yet.** `routed-to` reads nothing in production until request record B's open door (RQ15)
  writes an `open-request` act row. To be read, that row needs:
  - a non-null `requestId`;
  - `checks` as the JSON of `DecisionCheck[]`, carrying one check each for `programme.pick` and `programme.any` with
    `outcome: 'answered'` and the integer `recordId` of the record it answered;
  - those records' refs carrying `candidates`, a string or a list of programme slugs.

  An entry the reader cannot read throws, so the row is unmeasured rather than unlabelled.
- **The operator re-route arm** (H6's second clause) waits for the piece that gives the operator an owner-setting request move.
  That piece adds the move to `REQUEST_MOVE_FIELDS` with `owner`. `OWNER_SETTING_MOVES` is derived from that table, so the
  owner arm reads the new move at once; whether an operator re-route alone labels, with no acknowledge, is that piece's call.
- **Fail-closed per row.** One unreadable ruling, unjoinable or token-unmatched record, act checks entry, act request id, request
  move or move time, and since wave 368 one routing record with no `candidates`, check revision this build cannot read, or check
  or act naming a record or request that is not held, makes the whole row's measured labels
  unmeasured for that read, not just the one record's. That is the port's contract; it never mislabels.
- **A record whose refs or inline fields cannot be parsed** is skipped by both readers. The skip only withholds a label: the
  store's cases leave the record out too, and only the label-queue lane counts such a record unmeasured, for a row that lists
  `label-queue`. `goals.conflict`, `programme.pick` and `programme.any` do not, so for them nothing counts it (review 5865 A1;
  the reason this note first gave was false for these rows). An inline field that is a list of strings, as the routing rows'
  `goals`, is read since review 5884 P1, and is not such a record.
- **The no-`candidates` throw reads the state's newest record, not the record the check names** (review 5884 F4, a known
  limit). `partsOf` holds each state's newest record, so for a check naming an older record of a state the throw reads the
  newest record's refs, while its message names the check's `recordId`. Only a malformed newest record triggers it, and no
  production writer of routing checks exists yet. Since R-F3 it fires for every open act on the state, not only an accepted
  owner's. Follow-up ticket: `label-sources-read-named-record`.
- **`routed-to` reads a check's own revision** (review 5865 A3). A readable check stored at another revision than the one asked
  is skipped, which follows the revision key (LQ7). A check of the asked revision whose record the row does not hold at that
  revision throws, and so does an act naming a request the store does not hold (even when its record's parts cannot be read),
  and a check whose stored revision this build cannot read: nothing deletes a record or a request, so each is an inconsistency,
  never "no label". An act whose ids cannot be read throws first, whatever its revision. A routing record whose refs carry no
  `candidates` throws as well, whether or not its request has an accepted owner (review 5865 F1, review 5876 R-F3), as the
  `goals.conflict` reader throws on its own `unjoinable`.
- **A persistent inconsistent routing record stalls that row's upkeep, with a log line only** (review 5876 R1, a residual). The
  lane's per-row catch then skips admission and canary upkeep for that advice row on every pass, and says so only in a log line.
  No production writer of `openRequestActChecks`' rows exists yet, and every decision row ships off.
- **The producer must write `requestId`.** The join to a request is the open act's `requestId`, which the act rows plan names as a
  column without saying the open act sets it. The request-doors producer must write it on its open act (the coordinator's
  ruling, call 5289); until it does, this reader finds nothing for that request.

## Checks run

From `server/`, one file at a time, through `ccrc test`:

- `label-sources` (32 cases, red first on the missing module, then green);
- `label-queue-store`, `label-queue-deciders`, `label-queue-lane`;
- `overlaps-goals-ask`, `overlaps-lane`, `programme-pairs-store`, `programme-pairs-rule` and `overlord-acts-store`;
- both `tsc` runs;
- `sim/mutation-floors`, the whole file. Two cases, `pwa/src/face/mood.ts`'s sets, fail their baseline in this environment
  because the pwa package is not installed here, and this PR touches no pwa file;
- `deviation-refs`, `anchors`, `citations`, `dtbd`, `docs-grammar`, `topology-clean`, `growth-check`, and every
  `single-definition` and `rings` suite;
- not `typecheck-tests`: it type-checks the pwa and agent trees too, and could not load here for the same reason. CI's fast run
  runs it.

Fix round 2, the same way: `label-sources` (39 cases; the six new or flipped ones red first), `overlord-acts-store`,
`label-queue-deciders`, `label-queue-store`, `label-queue-lane`, `overlaps-goals-ask`, `overlaps-lane`,
`overlord-request-store`, `follow-up-facts` and `request-ack-door`; both `tsc` runs; `sim/mutation-floors` for the label-queue
sets, the token's set and the lane's set (18 of 18; the lane's set failed once in that batch after 138 s under load, with no
detail kept, and passed alone and on the batch's re-run), then the whole file; the named gates. Not run here was
`mail-routes`, whose census of quoted kebab words in `server/src/coord` failed on the first fast run at `870c0613d2`:
`token-unmatched` was not declared. After the fix it passes (63 cases), and with the new admission line removed it fails on that
word, which is the guard's mutant. With the fix: both `tsc` runs, `label-sources` (39), `label-queue-deciders` (53), the
label-queue and token floors (17), `single-definition` (62 files) and the `rings` folder (two of its files timed out at 20 s
under load 9 in the batch and passed alone).

Wave 368, through `ccrc test` with two workers: `label-sources` (42 cases; the four new or flipped ones red first, then each of
the five new guards removed alone and the F1 check inverted, each red on its own case), `programme-pairs-store` (26; the A2
case red without the check), `label-queue-store`, `anchors`, `citations`, `deviation-refs`, `dtbd`, `growth-check` (with
`GROWTH_CHECK=1`), `topology-clean`, the `single-definition` and `rings` folders, and `tsc --noEmit` on `server/tsconfig.json`.
In that batch two failed: `deviation-refs`, because this note first wrote the wave's issued numbers out (now reworded), and
`rings/outward-edges`, which timed out at 20 s under load; both passed alone after the fix.

Wave 368 fix round 1 (review 5876 R-F6), each through `ccrc test --` with `--maxWorkers=2`, from `server/`:

- `vitest run test/label-sources.test.ts`: 45 passed. Mutants, each applied alone and restored: the `?? 0` fold in
  `openRequestActChecks` (both cases of its row red), the unreadable-parts skip moved before the request-absent throw (R-F2's
  case red), the owner skip moved before the no-`candidates` throw (R-F3's case red), `checkRevisionOf` reading the last check
  (R-F4's case red), and again the five guards of the first round (F1, record not held, request absent, unreadable revision,
  other-revision skip), each red on its own case against the stricter messages. The request-absent mutant was a skip in
  `flatMap` form, and it turned two cases red: the A3 case and R-F2's (review 5884 F2).
- One batch of `label-sources`, `programme-pairs-store`, `label-queue-store`, `label-queue-deciders`, `label-queue-lane`,
  `overlord-acts-store`, `docs-grammar`, `private-names`, `topology-clean`, `anchors`, `citations`, `deviation-refs` (after
  `git fetch origin main`) and `dtbd`: 13 of 14 files passed, 561 tests. The fourteenth, `typecheck-tests`, could not load on the
  test box, whose copy of the checkout has no `pwa/node_modules` (`Cannot find module 'typescript'`). After `npm ci` in `ui`,
  `pwa` and `agent`, `ccrc test --local -- vitest run test/typecheck-tests.test.ts` passed, 12 of 12.
- `GROWTH_CHECK=1 vitest run test/growth-check.test.ts test/single-definition test/rings`: 76 files, 2230 passed.
- `tsc --noEmit -p tsconfig.json` and `tsc --noEmit -p test/tsconfig.tests.json`: both exit 0.
- The private-name scan of plan Task 8's list: the hashed scan ran as `topology-clean` and `private-names` (above, green). The
  operator's local list, which `private-names.mjs scan --list` reads, is not on this box outside the secret stores a session
  must not read, so that local form did not run.
- After this note's edits, `docs-grammar`, `anchors`, `citations`, `deviation-refs`, `dtbd`, `topology-clean`, `private-names`
  and `label-sources` again: 8 files, 364 passed.

Wave 368 fix round 2 (review 5884 F5), each through `ccrc test --` with `--maxWorkers=2`, from `server/`, one file at a time:

- `label-sources`: 50 passed. Mutants, each applied alone and restored, each red: `if (false)` on the unreadable-checks throw
  (2 cases: the non-array checks case and the new record-id case); the request-id throw only for a check of the asked revision
  (1: the new other-revision case); `parseInline`'s old string-only check (1: the goals-list case); `parseRefs` without its
  `every` check (1: the non-string element case); `goalsConflictJoin` back to `signal === undefined` (1: the list-signal case).
- Plan Task 8 Step 4, each file alone: `label-queue-store` (20), `label-queue-deciders` (53), `label-queue-lane` (14),
  `label-queue-refs` (23), `programme-pairs-store` (26), and, for the files P1 widened, `label-card-routes` (23),
  `decision-state-reads` (16), `decision-model-lane` (46), `decision-model-routes` (51), `decision-model-ask` (30) and
  `overlaps-goals-ask` (19): all passed. `tsc --noEmit -p tsconfig.json` exits 0. `tsc --noEmit -p test/tsconfig.tests.json`
  first failed on the test helper `decisionStateReadsCases.ts`, whose spy declared the inline part string-only; with that
  declaration widened as well, it exits 0. `typecheck-tests` (with `--local`, for the reason above): 12 of 12.
- The PR's last checks, each file alone, after `git fetch origin main`: `deviation-refs` (35), `anchors` (9), `citations` (4),
  `dtbd` (1), `docs-grammar` (158), `topology-clean` (65), `private-names` (47) and `mail-routes` (63): all passed.
- `GROWTH_CHECK=1` `growth-check` with the `single-definition` and `rings` folders: 76 files, 2229 of 2230 passed. The one
  failure, `advance-switches`' "the pin scan parses only the test files that spell a W1a basename (D-6111)", timed out at 20 s,
  both in the batch and alone, at load 7 to 8. With one worker and a 120 s timeout it passed, 53 of 53 in 52 s. It reads no
  file this round changes.
- The private-name scan, plain form: a grep for each class of the public-repo rule over the whole text of all 11 files this
  branch changes, over every added line, over the commit messages and over the PR body. The classes are lane and account
  names, hosts, the tailnet, home and volume paths, `100.x` addresses, tracker links, other projects and the author's name.
  Nothing found.
- The PR's fast run on that tip was red in one case, `mutation-floors`' `labelQueue.ts#goalsConflictJoin`: its mutants GJ1
  and GJ4 quoted the `signal === undefined` text this round replaced, so neither could be applied (`old text occurs 0
  times`). This round had not run `mutation-floors`. Both now quote the `typeof signal !== 'string'` text, with the same
  replacements, in `server/test/sim/labelQueueSets.ts` (a twelfth changed file, under claim 10779). `mutation-floors` for
  every set of the label queue files, 19 sets: all passed, each mutant killed.

## Deviations defined

The three slugged departures above take the three numbers issued to this run, in that order. The coordinator's ledger pull
request defines them as D-9603 (`programme-any-no-off-shortlist`), D-9604 (`routed-to-owner-arm-only`) and D-9605
(`routed-to-built-before-its-producer`), in `docs/superpowers/plans/2026-12-13-overlord-ledger-departures-2.md`.
