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
- a key with no episode carrying that token gives no label.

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

- **A, the act checks.** The routed-to reader is built against the act rows plan's stated shape: the checks are canonical JSON
  of `DecisionCheck[]`, joined by the act row's `requestId`. A raw act-store read, `overlordActsStore.ts#openRequestActChecks`,
  keeps checks it cannot parse (or that are not an array) apart from an empty list, and an unreadable table answers
  `unmeasured`. The tests use fixtures; in production the reader answers none until the producer lands (Known limits).
- **B, the owner arm only.** The newest relay move followed by an acknowledge with no later decline. The operator's re-route arm
  is a Known limit.
- **C, `programme.any`.** `yes` when the accepting owner is on the shortlist and `no` when it is not, so `programme.pick` and
  `programme.any` cannot contradict each other (`programme-any-no-off-shortlist`).

## What was built

| Piece | Where | Ring |
|---|---|---|
| `goalsConflictJoin`, `goalsConflictLabel` | `server/src/coord/labelQueue.ts` | L1 |
| `routingCheckRecord`, `acceptedOwner`, `routedToLabel`, `OWNER_SETTING_MOVES` (derived from `REQUEST_MOVE_FIELDS`) | `server/src/coord/labelQueue.ts` | L1 |
| `goalsAskToken`, the token the overlaps lane writes, extracted so the lane and the reader share one function | `server/src/coord/overlaps.ts` (the lane now calls it) | L1 |
| `pairEpisodeRulings`, every episode's ruling of one key, through the store's `rulingOf` | `server/src/coord/programmePairsStore.ts` | L3 |
| `newestRecordPartsOf`, `recordStatesOf`, reads beside PR A's own record reads | `server/src/coord/labelQueueStore.ts` | L3 |
| `openRequestActChecks`, the raw checks of open-request acts | `server/src/coord/overlordActsStore.ts` | L3 |
| `measuredLabelsOf`, the adapter, a table of one reader per source | `server/src/coord/labelSources.ts` | L3 |
| The wiring, and `decisionStateHash` named once | `server/src/index.ts` | L5 |

Peer packets, each a unified diff against main `911164e871`, sent to the claim's holder and applied only after a yes:

- `overlaps.ts`, `overlapsLane.ts` and `programmePairsStore.ts` to the pair-mail run (yes, 61150);
- `index.ts` and `mutation-floors.json` to the request-doors run (yes, 61166);
- `test/sim/overlapsSets.ts` (LA-4 and LA-8 retargeted) to the pair-mail run.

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
  main no code writes them. The reader is built to the shape the act rows plan states and tested on fixtures (A); it reads
  nothing in production until request record B's open door lands.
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
  `routed`, and only an owner-setting move or a hand-back after a take returns it there. A take is allowed only from `routed`,
  so the fixture "acknowledge, then decline" cannot be built from real moves. The decider's unit cases hold that guard, and the
  store-level case pins the reachable shapes instead: a take and hand-back keep an acknowledge's label, and a decline after a
  hand-back gives none.
- **A slip (reported).** One test-fixture edit, a source word `claims` corrected to `claim-history`, was made by a script rather
  than the file tools. Every other edit went through the file tools.
- **A slip (caught before the push).** The first pass of the floors file was filtered by name and missed the lane's set, so the
  two stale mutants above were found only by the whole-file run.

## Mutation table

Every new decider has a set in `server/test/sim/labelQueueSets.ts`, registered in `LABEL_QUEUE_MUTANT_SETS`, with a floor of 1
in `server/test/sim/mutation-floors.json`. The five keys were added after `labelQueue.ts#readDraws`, and no other line changed.

| Set | Mutants | Killed | Floor |
|---|---|---|---|
| `labelQueue.ts#goalsConflictJoin` | 5 | 5 | 1 |
| `labelQueue.ts#goalsConflictLabel` | 5 | 5 | 1 |
| `labelQueue.ts#routingCheckRecord` | 6 | 6 | 1 |
| `labelQueue.ts#acceptedOwner` | 6 | 6 | 1 |
| `labelQueue.ts#routedToLabel` | 5 | 5 | 1 |

The adapter's own guards were mutated by hand against `label-sources.test.ts`. Each was measured red, then reverted:

| Guard | Mutant | Killed by |
|---|---|---|
| unreadable ruling throws | `continue` | a ruling the store cannot read throws |
| unreadable `goals.conflict` parts skipped | skip removed | a record whose parts this build cannot read is skipped |
| unmeasured acts throw | `return []` | an acts table that cannot be read throws |
| unreadable checks throw | `continue` | checks text that is not a JSON array throws |
| unreadable moves throw | `continue` | a request move this build does not know throws |
| absent request skipped | throws | an act naming a request the store does not hold gives none |
| unreadable routing parts skipped | skip removed | a routing record whose parts this build cannot read is skipped |
| `routed-to` writes nothing | a `DELETE` added | the write spy (routed-to) |
| `operator-answer` writes nothing | a `DELETE` added | the write spy (operator-answer) |
| refused acts not read | `state` filter dropped | a refused act is not read |
| other kinds not read | `kind` filter dropped | another kind of act is not read |
| null `requestId` not read | filter dropped | `openRequestActChecks` skips a null request |
| a non-array checks text is unreadable | answers `[]` | checks text that is not a JSON array throws |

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
- **Fail-closed per row.** One unreadable ruling, act checks entry or request move makes the whole row's measured labels
  unmeasured for that read, not just the one record's. That is the port's contract; it never mislabels.
- **A record whose refs or inline fields cannot be parsed** is skipped by both readers, since the store already counts it as
  unmeasured on its own read.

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

## Deviations defined

The three slugged departures above take the three numbers issued to this run, in that order. The wave-done mail names the
numbers, for the ledger.
