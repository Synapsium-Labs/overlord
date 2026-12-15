# Wave 381 (coordinator unattended work, wave M2): the renewal acts carry momentum

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave M2,
Tasks M2-0 to M2-3, after U1's review round 2 follow-ups. Spec: §10.2 to §10.4, §11.4, §13 and Table 7.

## Step 0: U1's review round 2 follow-ups

- **F1:** `unattendedLane.ts#workerRunFacts` names a marker it could not read by the marker (`markerUnread`), before it
  asks whether the marker carried a produced time. A marker that reads but has no produced time still reads
  `producedUnread`. Cases in `stall-unattended-followups.test.ts`.
- **F2:** `CoordStore.programmeReviewRuns` is pinned for each of the three `ACTIVE_RUN_STATES` (`dispatched`, `working`,
  `unknown`). The mutant that narrows its filter to `AND r.state NOT IN ('working','unknown')` reds the working and
  unknown cases.
- **F3:** `unattendedLane.ts#unattendedCountOnly` counts a programme whose only active run is a review run, through
  `programmeReviewRuns`, as the judged pass does.
- **F4, which calls throw by their own name.** U1's note says each programme-level call in `judgeProgramme` throws by its
  own name. The calls that do are `programmeLifecycleRow`, `openUnattendedOf` (both calls), `unattendedProgrammeOf`,
  `judgeUnattendedProgramme` and `markUnattendedRungs`. In `factsOf`, the runs read and the operator facts read
  (`runsOf` and `operatorFactsOf`) are caught together and counted as `runs`, and `liveProgrammeBlocksOf` is measured
  by its own name.
- **F5, D-9679's `pause-unread`.** `pause-unread` is reserved for a pass that measures the `coordinator-paused` marker.
  No pass in U1 does, because the lane is handed the marker names it was listed with, so U1 never writes the word.
- **F6:** C6's control in `stall-unattended-gate.test.ts` asserts r3 at +330 exactly, and its title says "at +330".

F4 and F5 are written here because the ledger guard refuses an edit to U1's note or the plan from this branch
(departure `followups-in-own-note`).

## What M2 built

- **M2-0, the gate** (`continuity-renewal-momentum.test.ts`). It was committed alone, before any M2 code. Measured
  against the tree before M2, 13 cases were red by assertion and 11 controls were green. On the build all 24 pass.
- **M2-1:** a coordinator's handover ask is its own body (`renewalFeed.ts#COORDINATOR_HANDOVER_BODY`, spec §10.2). It
  asks for the turn-close check, then the handover note, with the act to take next in `resume`. Every other role
  keeps the shared body.
- **M2-2:**
  - A renewed coordinator's first prompt is a new row, `coordinator-renewal-first-prompt` (spec §10.3). It asks for
    the card and the probes, then the card's next steps in the same turn, and the turn-close check before the turn
    ends.
  - The `carded` re-nudge keeps the shared row for every role but the Overlord (`RENUDGE_PROMPT_OF_ROLE`).
  - The coordinator's compaction text keeps the act it was about to take and every ready step, and takes that act
    next. The text is 569 of 600 characters.
  - The clause sits in the coordinator's own `compactText` argument, never in `COORDINATOR_KEEPS`, so the Overlord's
    text is byte for byte `main`'s. The text is projected into `ccd/lib/launch-profiles.json`.
- **M2-3, the machine:** the machine's three edges into `active` carry `wake-if-work` (D-9724).
- **M2-3, the start scope record** (`coord_start_scopes`, migration 175, one writer
  `unattendedStore.ts#noteStartScope`).
  - It is written by the lane's `startScopesOf` at a coordinator's mint, at both mint sites, after the mint's
    transaction.
  - Its key is `startKeyOf({ by: 'mint', outcome, startReportedAt })`. The outcome is the one stored on the
    generation the minted row replaced, found by place in the line (`continuityStore.ts#outcomeBefore`). A first
    mint reads `unmeasured` (call 5273).
  - It is also written at every compaction end the pass first reads, manual or automatic, with `scopeReadAt` the
    pass's time.
- **M2-3, the wake:**
  - `wakeFactsOf` reads the facts and `renewalFeed.ts#wakeOwed` decides. At most one wake is planned per generation
    per pass:
    - the stay's wake, keyed `wake:<genId>:<enteredAt>`, or the phase wake, keyed `wake:<genId>:phase`;
    - else the newest manual compaction end's wake, keyed `wake:compact:<the line's time>`, from
      `startKeyOf({ by: 'compaction', lineAt })`.
  - The `wake` act re-reads the generation. It records a record-only `nudge` feed notice with that key, the idle
    nudge's once-only record, then types `renewal-continue-nudge`.
  - The ready list is read through the stall lane's `readyListFor` at the pass's time, bound in `watch.ts`.
- **Step 0 (spec §11.4):**
  - After a manual compaction, the transcript holds two user entries that ccd's own `/compact` writes after the
    compaction boundary: the command's echo, and then the command's output.
  - Without a change, both read as the operator typing, so the `operator-typed` hold would hold every manual
    compaction's wake.
  - The coordinator ruled to set aside exactly those two: the first echo naming `/compact`, and the first output
    after it.
    - An output with no echo before it holds.
    - A second echo or a second output holds.
    - Any other user entry holds.
  - The rule is `renewalFeed.ts#operatorTypedAfter`, called by the wake. The transcript tail's one reader,
    `idlenudge.ts#readCompactionTail`, answers every field it answered before. It gains one neutral field: the kind
    of each user entry after the boundary.
  - The idle nudge reads none of it.
  - Known limit: a `/compact` the operator types by hand writes the same pair and is set aside too. It is the same
    act.

## Mutants

Each mutant was made one at a time, the named suite run, and the file restored and checked by its sha. None was
committed. All were killed.

- **Through the mutation floors** (`sim/mutation-floors.test.ts`):
  - the machine's table: G27 (the wake dropped from `back()`), G28 (from the late proof), G29 (from the passed probes),
    G30 (added to `degrade()`) and G31 (a new edge into `active` with no wake). G31 reds the D-9724 case.
  - `wakeOwed`, W1 to W22: each condition dropped in turn (liveness, idle, an unread drain read as idle, the idle
    nudge's hold, queued, an unmeasured queue read as empty, held, held on any one programme, moved, an unmeasured move
    read as none, the block's resume, its thread, the standing steps, a held programme's steps counted, the notice, no
    work falling through to the gap, the phase gap, the phase key, the phase wake keyed on the trigger's notice, on no
    candidate, with ready steps standing, and on another count).
- **By hand, M2-1:**
  - the coordinator's row pointed back at the shared body: the renewal acts' mail case and the gate's M1 red;
  - the shared body edited instead: the renewal acts' mail case reds.
- **By hand, M2-2:**
  - the next-steps sentence removed from the new row: the typed-text case reds;
  - the clause moved into `COORDINATOR_KEEPS`: the Overlord's byte-for-byte case, the 600-character case and
    `continuity-compaction`'s total case red;
  - the clause removed from the coordinator's text: its keep case and the launch-profile projection red;
  - `send` typing the shared row for the coordinator's key: the typed-text case reds;
  - the sentence added to the shared row: the worker case reds;
  - the re-nudge given the first prompt again: two renewal acts cases red.
- **By hand, M2-3:**
  - the wake's scope rebuilt from the current ready list: gate V2 and N7, the writer-meets-reader case and the
    census's `MOVE_CONSUMERS` row red;
  - the mint's scope from the episodes alone: gate V2 and two scope record cases red;
  - from the ready list alone: the union case reds;
  - a compaction row written on every pass: the once case reds;
  - the kill switch spelled as a literal: gate N6 reds;
  - operator-typed dropped: the compaction wake's typed-entry case reds;
  - the echo no longer set aside: five cases red;
  - the act's notice check dropped: the types-once case reds;
  - `stepWord` read inline in `wakeFactsOf`: the census reds;
  - the mint scope keyed on `now` instead of `startReportedAt` (run by the test's author): five cases red.
- **Not run:**
  - the programmes taken from `coordinatorProgrammes`;
  - a live coordinator-side word added to the wake's holds;
  - a scope row written for a `superseded` mint.

  The first two are rewrites rather than one-line edits. The gate's programme has no open run, and its main case
  reads the step word null, so both would red it, but that was argued, not measured. The third cannot be written
  textually: a refused mint answers no id to key a row on, and a case pins that a refused mint writes none.

## Deviations

- **D-9724 (2026-12-15), the wake's notice is keyed by its stay in `active`.** The coordinator ruled this (mail of
  2026-12-15, recorded as a big call on the programme). Spec §10.4 and Task M2-3 key the post-probe wake's durable
  notice `wake:<genId>:<edge>`. The build keys it `wake:<genId>:<enteredAt>`, the time the generation's current stay
  in `active` began.
  - **Why:** the pass that steps `probing` to `active` usually runs while the coordinator is still in its probe turn,
    so the session reads busy and the wake must wait. `GenRow` does not store which edge entered `active`, so a wake
    planned only at the step's pass is lost. Every edge into `active` is one of the three wake edges (passed probes, a
    late proof, a proven `back()`), so the stay's entry time names the edge exactly. A per-pass check of a live
    coordinator generation in `active` then finds the wake still owed. The other option, a stored edge column, needs a
    second migration in capped files another programme holds.
  - **Pinned:** a case over the machine's exhaustive table asserts that every edge whose target is `active` carries
    `wake-if-work` and that no other edge does. A mutant that adds an edge into `active` with no wake reds it.
  - **Effects that differ from spec §10.4's literal reading:**
    - A stay in `active` that began with a mint made before continuity went Live gets at most one wake, under every
      other hold.
    - A `back()` from `draining`, before any ask, types nothing while the session is busy, as §10.4 says. It may type
      once later, when the session reads idle with no move since the generation's start and work in the block.
  - **Against:** spec §10.4's key `wake:<genId>:<edge>` and Task M2-3's "and the durable notices keyed
    `wake:<genId>:<edge>`".
  - Written here, not in the plan's `## Deviations found`, because the ledger guard refuses the plan edit from this
    branch. The coordinator moves it into the plan on the ledger pull request.

## Departures

- **`followups-in-own-note`:** F4 and F5 are written in this note (see Step 0 above).
- **`m2-commits-joined`:** M2-1, M2-2 and M2-3 land as one commit after the gate's commit. Their edits share four
  files (`renewalFeed.ts`, `renewalActs.ts`, `renewalWiring.ts` and the injected-prompt list), and they were built in
  one pass. Each task's tests and mutants are named here and in the pull request body.
- **`gate-rig-notice`:** the gate's rig gained one binding after its red commit: the acts' `notice`, bound as
  production binds it (`renewalWiring.ts#wakeNoticeOf` over the world's notify log). The plan's act "records the
  notice", and the feed's only recorder is `notify` over the notify log. The gate's cases and assertions are unchanged.
- **`compact-pair-reader-field`:** the coordinator ruled this a routine call, 5610.
  - Step 0's set-aside rule lives in the wake (`renewalFeed.ts#operatorTypedAfter`), as ruled.
  - The tail's one reader, `idlenudge.ts#readCompactionTail`, gains one additive, neutral field rather than a second
    parser of the same tail. The field is `userEntries`: the kind of each user entry after the boundary, kinds only,
    from the one vocabulary `idlenudge.ts#COMPACTION_USER_ENTRIES`.
  - The field's one reader is `generationsLane.ts#wakeFactsOf`. The idle nudge reads none of it.
  - A characterization case, green on `main` before the change, pins every field the reader answered before, and the
    idle nudge's decision, on the same fixtures.
  - Known limit: a `/compact` the operator types by hand writes the same pair, and it is set aside too. It is the same
    act.
- **`wake-tests-after-build`:** `continuity-renewal-wake.test.ts` was written after the build. M2-0's gate was red
  first, by behaviour, and each M2-3 case is proven by its mutants below.
