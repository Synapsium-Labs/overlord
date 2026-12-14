# Coordinator unattended work, revision 2: renewal keeps momentum (wave 367, run 5838)

Spec: `docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md` (revision 2). Plan:
`docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md` (its header, waves table, wave sections and deviation
entries). The coordinator issued D-9612, D-9613 and D-9614; each is defined in the plan's "Deviations found" in this
pull request. This is a design wave: no code changes.

## What changed

- **The diagnosis** (spec §1.3, new): every point of the operator's steer read on `main` and cited by symbol. A renewal
  holds deliveries, asks for a handover in words that announce an ending (or, on a hard trigger, asks for nothing),
  types a first prompt that is a second closed task, and on `probing` to `active` releases deliveries and nothing more. A
  failed walk returns to `active` with a hold-off and no wake. Every start (swap, restart, wake) is minted at `carded`
  and gets the same first prompt. Compaction, which keeps the turn in flight, is refused for coordinators, and the
  coordinator's compact point sits above its hard cap. The idle compaction's nudge does not reach a coordinator: ccd's own
  `/compact` gets none, and the coordinator's profile turns Claude Code's idle compaction off while its route carries a
  compact window.
- **Compaction first for coordinators** (spec §9, new; Q4 and Q5): the PreCompact arm allows it, the compact point moves
  ten points below the hard cap, two soft rows leave the coordinator's list, and `wave-boundary` and `new-install` wait
  (two hours at most) while ready work is unheld. The Overlord keeps C39. §9.5 says how the approved Overlord spec is
  amended and what the ledger owes.
- **A renewal that carries work** (spec §10, new): the card's next-steps block (last on the card, built from `resume`,
  threads, notes, and the ready list once it exists), the handover note's `resume` field and a reworded coordinator ask,
  a continuing coordinator first prompt (workers and reviewers under Later, with the reason), and a typed continue nudge
  after the probes pass and after a failed walk.
- **Every wake carries the ready list** (spec §11, new), each carrier inside its existing ceiling. The typed mail nudge
  is unchanged, and the inbox carries the count.
- **Plans say what is ready** (spec §12, new): Q1 now recommends one declared current phase; Q2 recommends a block that
  names a ticket as the only record besides a carry that says "this waits".
- **The turn-close check** (spec §5.1): revision 1's "check owed by the next generation" exit is removed. Only the
  operator's stop skips the check; the handover note is written after it.
- **Q3 re-argued** (spec §5.3, Table 6b): recommend rewording clauses 7 and 19 in the same number of bytes (option
  C, measured +0 and +0), because a compaction re-attaches only the contract, and both clauses say a dispatch ends the
  turn. No cap, budget or ratchet rule moves; option B (+47, a raise to 16,992) stays only as the fallback.
- **Acceptance** (spec §13, new): R1 time to resume by start kind, R2 turns ended with ready work, R3 health beside them,
  R4 programmes with no phase.
- **Decisions:** D1 to D13 are kept as written. D14, D15 and D16 are amended, and D17 to D25 are added.
- **Plan:** new waves M1, M2 (absorbs U3), C1, R1, C2 and A1, in eight orders since review round 2, no two waves of
  one order claiming the same file, and each order waiting for the previous one to merge. Everything that edits `renewalFeed.ts`, `renewalActs.ts` or the renewal tests and simulator sets waits for
  #4799: M2, C1 (its decider set holds the coordinator's rows) and C2. Waves left: 10 to 12.

## The design lenses

Three lenses read the draft (false positives; fit with owners and rings; whether the renewal and compaction claims hold
in code), and a second reader tried to refute each finding. What survived is folded in:

- **The size ratchet has no door for a rewrite:** it allows growth only for an appended clause, so option B would also
  add a named list of reworded clauses. Review round 1 then measured a byte for byte neutral rewording (option C), which
  needs no door at all; it is now the recommendation.
- **ccd's own compaction starts no turn** (550 of the 706): "compaction keeps momentum" holds inside a turn only, and
  the continue nudge now also follows ccd's compaction. The idle nudge's absence for coordinators is conditional on
  the route carrying a compact window.
- **The wake** is decided in L1 (`wakeOwed`), shares the idle nudge's hold vocabulary, reader and kill switch, keeps a
  durable once-only record, stops under a programme-wide hold, skips a session that already acted, reads idle through
  `drainVerdict`, and also follows a late proof. An unproven `back()` (a degrade) carries none.
- **The ready list marks suspended steps**, and the wake, the soft wait and R2 count only the steps that stand ready.
  Review round 3 settled that only a step-side word stops a step standing ready, stored apart from the
  coordinator-side word with its time and history (see "Review round 3" below).
- **The soft wait** is read in `softInputsOf`, applies to two rows only, runs before the on-schedule early start, and
  records why an unmeasured read does not wait.
- **`resume`** passes through the three places that rebuild a note today, and leaves Next steps after the first
  ready-step move (narrowed in review round 1).
- **The no-current-phase line** moves to R1, beside the ready list, through the work map's reader.
- **`ready N`** sits outside the counts the Overlord's delta shares, and the inbox gets an additive field and a client
  change.
- **The resumption rows** have one writer module, `unattendedStore.ts`, called at the mint and by the lane (corrected in
  review round 2). R2 drops "explained": a recorded explanation is itself an act.
- **C1 waits for #4799**, whose simulator sets hold the coordinator's rows. Its floor keeps `compactThresholdFor` above
  ccd's lower bound.
- **Refuted:** an operator-recency guard on the wake. The wake is idle-gated and one-shot, and an operator message in
  flight is a queued delivery.

## Review round 1 (review 5841 at a487c55085, fix round 1)

The coordinator's rulings on the review's nine findings and six advisories, and what each changed:

- **One reader of "ready"** (F2, ruled): `readyStepsOf` decides it; the card and the wake call it, and the soft wait,
  the inbox count, R1 and R2 read the episodes the lane opened from it (spec §3). An unphased plan's active-epic
  candidates read `unsequenced` (counted as `unsequencedActiveEpic`, no episode); its R1 and R2 read
  `unmeasured: no current phase` (a new R4 row; round 2 keyed every phase reader on "no current phase"); its wake asks
  for a phase once a generation (§10.4, Figure 1).
- **Q3 option C** (F7, F4, ruled): clauses 7 and 19 reworded at +0 bytes each, measured against `main` 911164e871 (87
  and 47 bytes before and after). Three pins move (two `CONTRACT` literals and the third clause-19 `toContain`, F5),
  and the routing matrix's coordinator sentence follows. If B is ever chosen, its raise is 42 to 16,992, not 41.
- **The plan's global constraints and spec §15** (F8) are restated for option C and for M2-2 in place of U3.
- **A ready-step move** (F1): only a run opened holding a ticket or its dispatch, a carry or phase edit, or a block that
  names a ticket counts. The wake, the next-steps lead rule, R1 and R2 read it through one store reader,
  `firstMoveSince`. Mail, other calls and items do not count.
- **R1's baseline at the mint** (F3): recorded at the generation machine's mint edge, not on the lane's next pass; a
  compaction end counts the episodes open at its time. R2 is a lower bound (at most one turn end a pass). A disabled
  stall watch and an in-place run read unmeasured, named. Found while writing it: an episode suspended `renewing` (the
  start's own suspension, which lasts until the first turn ends) must count as ready for R1, R2 and the wake, or every
  start would read 0. The spec says so.
- **C1's pins** (F6): `launchProfileSets.ts` (the coordinator's cases and one `COMPACT_AT` map split by role),
  `fleet-roles.test.ts` and the mutation floors. #4799's file list holds the renewal decider and act sets but not these,
  so C1 waits for #4799 because of `renewalDeciderSets.ts` only. The measured coordinator point on a 400,000-token window
  is 40 percent and 194,000; the review's 234,000 does not match `compactThresholdFor`.
- **A1** (F9) has its files, tests, mutants and moved pins, and it runs alone in order 6, after U4's migration, so the
  two migrations take consecutive slots in separate orders.
- **Order** (ruling 10): C1 shares `shared/fleetRoles.ts` and `generationsLane.ts` with M2, so C1 moved to order 4,
  after M2. R1 moved up beside M2. The orders are U0/M1; U1/U2; M2/R1; C1/U4; C2/U5; A1; U6. No two waves of one order
  claim the same file. Waves left: 10 to 12.
- **Advisories:** the kill switch through `IDLE_NUDGE_DISABLED_MARKER` (`idle-compact-nudge-disabled`); "never
  reaches a coordinator" narrowed to name the `auto` compaction after a finished turn; "550 `manual` (ccd's or the
  operator's)", with the `operator-typed` hold on the compaction wake; the floor's edge at 1,315,790 tokens and the 77
  and 645 sums; test files and commit messages named in M1, M2-3, C1, R1, C2, A1 and U4; `readyStepsOf` declared in U1-4
  and `suspendedBy` in U1-5; Q6 given its reason.

## Review round 2 (review 5845 at cba98f1f53, the next fix round)

The coordinator's rulings on the review's ten findings and five advisories, and what each changed:

- **One predicate of "stands ready"** (F5, ruled): `unattended.ts#standsReady` (null or `renewing`) is called by the
  soft wait, the inbox count, the wake, R2 and the start's count, through one pure count, `openUnsuspendedCountOf`
  (U1-4, with its own cases and mutants). The store reader `openEpisodeWordsOf` answers stored words only. The lane
  stores the first suspension in Table 5a's order with `renewing` read last, so it never masks `cap-full` or `moving`.
  The soft wait records no difference of its own: a step under the start's own `renewing` is the new generation's to
  take, so it waits for it too.
- **R1 bounded by the next start** (F4, ruled): each start row gets `untilAt`, set by the session's next start;
  `firstMoveSince(session, from, until, program?)` takes the bound, so a later generation's move never fills an earlier
  start. A start with ready work and no move before the next start is reported as its own share of R1, counted as a
  failure. No Q6 target is set here.
- **The move record** (F1, ruled): M1 adds `coord_plan_moves` (time, session, programme, kind, ticket), written in
  the same transaction by the plan doors' own writers (`applyPlanChanges`, `writePhaseRef`, `markTicketDone`), and
  `firstMoveSince` reads it with the run and dispatch rows. R4's time to the first phase declared reads it. The block
  arm moves to U4 (kind `block-ticket`). Closing or dropping a step counts as a move (A2), and the spec says why this is
  not D-7334's last move.
- **The order changed:** M1's move record edits two call sites in `coord/planRoutes.ts`, which U0 moves out of the
  file, so M1 and U2 now run in order 1 and U0 in order 2, behind M1. The orders are M1/U2; U0; U1; M2/R1; C1/U4;
  C2/U5; A1; U6. The migration slots are M1's (order 1), U1's (order 3), U4's (order 5) and A1's (order 7). Waves left:
  still 10 to 12.
- **"No current phase"** (F2, ruled): `hasCurrentPhase` (renamed from `phaseDeclared`), `unsequencedActiveEpic`, the
  card's line, the phase wake and R4 are keyed on the work map's current phase, never on "the plan has phases". A plan
  whose phases are all finished reads as one with no current phase while candidates are left, and as no work when none
  are.
- **The mint** (F3, ruled): it writes nothing while `stall-watch-disabled` stands; §3.9's causes reach the start's
  word through `resumptionUnmeasured`, which reads the programme row's new `lastReading`; `noteResumptionUnmeasured`
  writes the word for a span found blind after the mint; `program` is in both keys.
- **The routing row's second home** (F6, ruled): U2 edits the 2026-09-14 routing spec's coordinator row with the
  matrix's, so `routing-references.test.ts` stays green.
- **The compact-point oracle** (F7, ruled): its fixture moves to the Overlord's profile, and a coordinator case set
  carries its own band and the inverted cap check. Every figure was measured by running the real
  `compactThresholdFor` over a `-10` profile on `main` 911164e871: band 56,667 to 1,315,789 tokens; 84,999 and 85,000
  give 40 and 100,000; 200,000 gives 40 and 114,000; 333,333 gives 40 and 167,334; 400,000 gives 40 and 194,000;
  750,000 gives 24 and 214,000; 1,000,000 gives 15 and 184,000; 1,315,789 gives 10 and 165,579; 1,315,790 null. Claude
  Code fires above the hard cap only for windows 67,001 to 132,999 (the variable's 100,000-token floor), and at or
  after the point everywhere in the band.
- **C1's pins** (F8, F9): `continuity-profile-lane.test.ts` (a coordinator on 200,000 reads 40 and 114000) and
  `continuity-precompact-field.test.ts` (its fixture moves to an Overlord generation, and coordinator `allow` cases are
  added).
- **Where each wave gets its arguments** (F10): U1-7 exports `readyListFor` from `unattendedWiring.ts`; M2-3 binds it
  through one optional `GenerationsDeps` field in `watch.ts`'s generations pass; R1 binds it through one card-facts
  closure in `server.ts`; A1 adds the switch and the programme row to the same pass and the compaction journal to the
  wiring file. Each names its growth headroom.
- **Advisories:** `turn-close.md` joins the installer's `REQUIRED_REFS` (A1); the operator-typed hold on a `manual`
  compaction is measured on a real transcript tail before any wave relies on it, and D23 says what happens either way
  (A3); Table 9b's glued rows split, the L0 bullet's "source words" dropped, and clause 7 reads "This session never
  polls. It ends a turn once no ready step waits on it; mail wakes it." (87 bytes, measured), so a step handed to the
  operator lets the turn end (A4); the order gate stated, U5-2's commit message and test files named, R1's L1 rule
  given its file, A1's four `store.ts` delegates given their headroom, and the new store files' L3 header (A5).

## Review round 3 (review 5850 at 0d1573ec70, fix round 4)

The coordinator raised the review cap to six rounds; round 4 reviews this fix. Its rulings, and what each changed:

- **The two sides of a suspension** (F1, ruled): only step-side words (`moving`, `cap-full`, `limit`, `block`) stop a
  step standing ready. Coordinator-side words (`busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`, and
  `renewing`) still defer delivery (the lane's rungs, the wake, the soft wait's nudge) and never change a count. Each
  episode stores one word per side (`stepWord` with `stepWordAt`, and `coordWord`), and each change of the step-side
  word appends a row to a history table (`coord_unattended_step_words`), so a compaction end and a renewal start are
  each counted at their own time through one reader, `stepWordsAt(programs, at)`. `standsReady` takes the step-side
  word only; `suspensionsOf` picks the first word of each side. The mint and the inbox each gain a case whose
  coordinator reads `busy` or `coordinator-unmeasured` and whose count is still the ready steps, with a mutant. Round
  2's "`renewing` read last" precedence is gone: no word of one side can mask the other.
- **Bound programmes** (F2, ruled): M2-3, C2-1, A1-1 and R1-1 each name U1-3's `activeBoundProgrammesOf`, filtered by
  session; M2 widens `GenerationsCoord` with it. The plan records why `generationsLane.ts`'s `coordinatorProgrammes`
  (open-run claims) is a different question: it is empty for an active programme with ready tickets and no open run.
- **`no-current-phase` only with a candidate left** (F3, ruled): a finished plan with no candidate writes `read`, count
  0, no word; a U1-5 case, an A1 case and a mutant.
- **Moves scoped to the span's steps** (A1, ruled): `firstMoveSince({ session, program, from, until, scope })`, the
  scope from a new pure `coord/moveScope.ts#moveScopeOf` (M1): the tickets in the ready list or with an open episode at
  the span's start, and whether it had no current phase; `phase-declared` counts only then. A start row stores its
  scope. M1's lead rule passes `UNSCOPED` until R1 brings the ready list to the card and scopes it. The case "a
  follow-up filed for a parked run, ready step B untouched: no move" with a mutant.
- **Unbounded rows** (A2): rows still open 24 hours on are reported censored with their age; `boundEarlierRows` runs at
  every start, a gated one included; "earlier" is by `at`; a compaction end whose time cannot be read marks the open
  rows `compaction-unread`. The "no move before the next start" share is inside Q6's "no worse"; starts within 2
  minutes of the next are shown apart, not excluded.
- **The mint's gate** (A3): the one stall settings resolver's `disabled` (the marker or Off in Settings), bound through
  the generations pass, with a Settings-Off case and mutant. **`resumptionUnmeasured`** (A4) takes `gapMs`; its
  `inPlaceRun` argument is dropped (the in-place run reaches it as the row's word).
- **Ports** (A5): U1-7's member list gains `stepWordsAt` and `firstMoveSince`; M2 and A1 name `ports.ts`; the field sits
  in `generationsPass`'s deps literal, not beside `compactions` (which `gatherGenerationReadings` binds).
- **The plan act record** (A6): renamed from the move record (`coord_plan_acts`, `planActStore.ts`,
  `notePlanActInTx`), apart from the Linear migration's `linear_migration_moves`; an act is written only when its
  statement changed a row (with a mutant); `writePhaseRef` reads its programme from `plan_phases.program`; the
  "plan facade with two delegates" claim is dropped (`PlanStorePort` is built from `PORT_FUNCTIONS`), and `store.ts`
  gains one line in M1; the seven direct calls in `plan-routes.test.ts` and the one in `plan-ticket-done.test.ts` are in
  M1's Files.
- **One source census** (A7): `READY_COUNT_CONSUMERS` and `MOVE_CONSUMERS` in U1-8's census file, each wave adding its
  consumer, with the mutant "inline `stepWord === null` in one consumer".
- **Code claims** (A8): the mint is `coord.mintGeneration` at its two call sites, writing a row only for an ok answer;
  `firstMoveSince`'s run arm names `claimedBy`, `openedAt` and `dispatchedAt`; `planViewOf` has four importers; the
  67,001 to 132,999 span holds with the oracle's measured buffer (33,500), and is 68,001 to 131,999 with the code's
  34,000. **Two numbers called ready** (A9): the spec names the ready list and the standing-ready count, and the inbox
  footer says which it shows. **Small** (A10): D19's "Agreed" line, this note's stale lines, §15's intro, C2's
  dependency on M2, and A1's "next free slot".

## Review round 4 (review 5853 at a625770345, fix round 5)

Round 5 of the six reviews this fix. The rulings, and what each changed:

- **The scope, stored once at the start** (F1, ruled): a new start scope record, `coord_start_scopes`, written by M2
  (which owns the mint path) at the mint, holding the ready list, the open episodes and whether no phase was current
  with a candidate left, and at a compaction end, holding the episodes from the history at the line's time and the
  ready list as read at that pass, with the gap named on the row (`scopeReadAt`; an approximation for compaction and
  turn-end rows only). R1's lead rule, M2's wake and A1 read it by the start's key and never recompute it; A1's mint
  reads the same stored union, not the episodes alone. Cases and mutants for a phase declared after a no-phase start
  and for a step ready at the start with no episode, dispatched afterwards. Because R1 now reads what M2 stores, R1
  moved from order 4 to order 5 (beside C1 and U4, no shared file), and M2 takes a migration slot in order 4.
- **`limit` is coordinator-side** (F2, ruled, amending round 3's F1 ruling): the step-side words are `moving`,
  `cap-full` and `block`. Every list moved (glossary, §3, §3.9, Table 5a and its caption, Table 9, §7's inputs, §9.2,
  §10.1, the inbox footer, §15, the Agreed lines; the plan's header, U1-2, U1-4, U1-5, U1-8, R1, C2 and A1). Figure 2's
  Blocked group shows the kind, not the side, and is unchanged. A swap-landing mint case with a limited coordinator and
  a ready step counts at least 1, and a mutant classes `limit` step-side.
- **R2's scope at the turn's start** (F3, ruled): a turn's start is the previous turn-end row's time for the session
  and programme, or else its newest start row; a first marker with neither counts nothing (a lower bound). Every
  observed turn end now writes a row (with `counted`) and the next turn's scope row. `turnEndCounts` passes
  `from` = the turn's start and `until` = the marker's `at`. The case "closed B while C stood ready: counted moved",
  with a mutant that takes the scope at the marker's `at`.
- **Bounds both ways, and the unread journal** (A1, in scope): `openResumption` gives a new row the smallest later
  `at` as its `untilAt`, lowers an earlier row's when sooner, and clears a fill at or past the new bound; a gated start
  writes a bound-only row so late rows still find their bound. An unreadable journal marks the session's open rows
  `compaction-unread` and no fill is made for them. "New" lines are those after the last pass that judged the journal
  (the scope record is the cursor); a line first read while the stall watch is disabled writes a bound-only row. The
  compaction-end rows moved from the unattended lane to the generations pass, which already reads every journal, so
  no second journal read exists and `unattendedWiring.ts` is not edited.
- **Folded** (A2 to A9): M2-3 names the census file and `ports.ts`, and the order paragraphs no longer claim a file
  is unshared when it is not (A2); `sweepGenerations` gains an optional registry listing, with `watch.ts`'s growth
  re-measured (A3); U1-3 says why `programmeOf` is not used and what the rows carry (A4); Step 1b names each row's
  keyed function, moves the mint out of `MOVE_CONSUMERS`, adds `SCOPE_WRITERS`, and `turnEndCounts` takes its readers
  injected (A5); `coordWord` and `stepWordAt` are dropped, and `stepWord` is read only by its writer's change check
  (A6); the wake defers only through its own live holds, and each case says whether it is pass-driven or seeded (A7);
  the candidate qualifier on every no-current-phase line (A8); the anchors' `ready N` names its number, "three tables"
  where three, "plan act" for what the record stores, one route per reader (`readyListOf` carries the ready list only),
  and R1 removes `UNSCOPED` (A9).

## Review round 5 (review 5856 at ed72d91d72, fix round 6)

Round 6 of the six reviews this fix, the last. Round 4's F1 to F3 and A1 were found folded apart from R2's turn-end
rule. The rulings, and what each changed:

- **R2's turn end, its start and its scope** (F1, ruled, refining round 4's F3 ruling). The marker's `at` moves on
  every line but `loop`, so a turn end is now a new non-null `stopAt` read on a `done` or `failed` line, keyed on that
  `stopAt`; a `working`, `restart`, `clear` or `loop` line writes no turn-end row. The turn's start is the ending
  line's own `turnAt`. Its scope is written when a pass first reads a `working` line with a new `turnAt` (A1's new
  `turnStartsOf`: the episodes open at the `turnAt` and the ready list as read at that pass, the gap named), so a step
  made ready between turns is in it. Only when no such row exists is the scope the newest mint or turn scope at or
  before the `turnAt` (`turnScopeFallbackOf`, replacing `previousTurnStartOf`), so a turn after a renewal reads the
  mint's scope. The turn-end functions write no scope row. The lower bound is restated: turn ends are lost, never
  invented, and two approximations of a counted turn's scope remain, named in §13 (the ready half read at the pass, not
  at the `turnAt`; and the fallback). Cases R2-kinds, R2-meet, R2-between (the reviewer's trace), R2-B-while-C,
  R2-later, R2-renewal, R2-ready, R2-none, R2-unread and R2-no-scope-at-end, and a mutant for each with its killer.
  One reading of the ruling to check: its fallback names "the previous turn-end row", which under the new rule carries
  no scope of its own, so the fallback takes the previous turn's own scope row (stored at its `turnAt`) against the
  newest mint scope row, the newer winning.
- **The scope key, named once** (A1, ruled blocking by coupling). `moveScope.ts#startKeyOf` (L1, in M2-3) derives both
  parts: `at` the generation's start (`startReportedAt`) at a mint, the line's time at a compaction end, the `turnAt` at
  a turn's start; the start kind from the mint's outcome (`renewed` renewal, `swapped` swap, `crashed` restart, `woken`
  and `woken-elsewhere` wake, `cleared` clear, any other unmeasured), or `compaction` or `turn`. A fourth census list,
  `START_KEY_USERS`, holds the two writers and the four readers (`wakeFactsOf`, `leadMoveOf`, `resumptionRowsOf`,
  `turnEndsOf`), each naming it. `fillFirstMoves` reads the pair off its own resumption row, which `resumptionRowsOf`
  wrote through `startKeyOf`, so it builds none and is not listed: the one place this fix reads the ruling's reader
  list differently. Pass-driven cases where a writer and a reader meet: a mint then the wake (M2), a mint then the card
  (R1), a `working` line then the turn end (R2).
- **Folded** (A6's first half, A8, A9a, A9c): `SCOPE_WRITERS` names three writers (the mint's, the compaction end's,
  the turn start's) in the census, the Agreed lines, the plan header, the glossary and §13, and its rule reads what a
  scan can check (the listed writers name `moveScopeOf` and `noteStartScope`, no listed consumer does), with the mutant
  "`turnEndsOf` writes a scope row"; every R2 mutant names its killing case, and the later-turn case exists;
  `turnEndCounts` answers `scope-unread` on a scope whose ready half read unmeasured.
- **Not touched, as ruled**: A2, A3, A4, A5, A7, A9b, A9d and the `moveScopeOf` signature half of A6, recorded as
  known limits for the M2, R1 and A1 wave briefs.

## Review round 6 (review 5860 at df7cf5d229): carried as known limits

Round 6 of 6 found one blocking finding and six advisories. No seventh round was owed, so #4804 landed with them named
(calls 5263 and 5273, both big), and the operator approved revision 2 on 2026-12-13 with the finding fixed in the M2,
R1 and A1 briefs (item 1143). The reviewer's text follows as it reported it (S = spec, P = plan, line numbers at
df7cf5d229); the plan's Global constraints name the rule each wave carries.

**Call 5273's rule for F1:** the first of the two forms below. A mint's start kind comes from the outcome stored on the
generation the new row replaced, found by place as `handoverBefore` does; a first mint reads `unmeasured`; the mint's
writer keys from the same stored predecessor. It needs no migration.

- **F1 (cause / code claims / executability, blocking, needs a ruling) `startKeyOf` takes the start kind from a field a reader cannot read: a live generation row's `outcome` is null.** P 1368-1370 (`wakeFactsOf`, "of the live generation"), P 1380-1390 (`startKeyOf`'s `source`: "the mint's `MintInput`, or the live generation row's `outcome` and `startReportedAt`"), P 1477 (M2's mint-then-wake case), P 1718 (R1's `leadMoveOf`, "over the card's generation"), P 1876; S 1922-1928. Measured on the code (identical on origin/main): `continuityStore.ts` 660-665 writes `outcome` only in the UPDATE of the generation the mint ENDS; the INSERT of the new row (about 678-688) has no `outcome` column, so the new row's `outcome` is null while it is live (`GenRow.outcome` is `GenerationOutcome | null`, line 264; the store's own comment at 1385 says "null while it is still live"; `MintInput.outcome`, 614, is "the outcome written on the generation this start ends"). The existing readers all go to the predecessor by place in the line (`restartsSince` 589-590, `checkpointBefore` and `handoverBefore` about 1454-1459). `generationsLane.ts` `liveOf` (about 511) copies no outcome from the live row. So the mint writer keys its row from `MintInput.outcome` (`renewal`), while a reader that holds the live row (M2's wake, R1's card, A1's later passes) gets null, which the plan's own table reads as `unmeasured`: a different pair, "no stored row", which the design reads as "counts no move". That is the silent divergence A1 was ruled blocking to remove, now between the writer and the readers by source rather than by recipe. A second half: a first mint (no live generation to end, `continuityStore.ts` 657) has `MintInput.outcome` `woken` or `unmeasured` (`generationStart.ts` 221, 231) that nothing stores, so no reader can recover it from the line either, and the writer and a reader of the stored line disagree for every first mint. Consequences if built as written: the wake can fire after work moved, the card's lead stays `resume`, A1 fills nothing; M2's own pass-driven mint-then-wake case goes red against a literal build, so the wave would stop and have to redesign the key mid-wave, which is the wrong time. Lens 2, lens 3, my own read and the refuter reached this independently (refuter: STANDS). The R1/A1 readers are exposed in the same way (`resumptionRowsOf` is called beside the mint so it can use MintInput; `fillFirstMoves` reads its own row and is fine).
  Smallest wording a later wave's brief can carry (M2-3, R1, A1): "For a mint, `startKeyOf`'s `outcome` is the one stored on the generation the minted row REPLACED (its predecessor in the line, found by place as `handoverBefore` does), never the live row's own, which is null while it is live; with no predecessor (a first mint) it reads `unmeasured`. The mint's writer derives its key from that same stored predecessor after the mint's transaction, not from `MintInput.outcome`. `startReportedAt` is the live row's own column and is read from it." Equivalent alternative, if the coordinator prefers it: the mint stores the start kind on the new row (one column) and every reader reads it from there; `startKeyOf` then maps a stored word, not an outcome. Add to M2's pass-driven case a first mint and a renewal, each read back through the live row.

- **A1 (cause) R2's turn-end rule reads `state`, but the marker has no kind; a restart line reads `done`, and a second Stop adds a second row for one turn.** S 2019-2045; P 1924-1933, 2015-2017. Read on `ccd/session-hook.sh` (`TURN_MARK_PROGRAM` 3951-3990; the event dispatch 4100-4112) and `stall.ts` `TurnMark` (1607-1625). The main path is right: `working` sets `turnAt`; `done` and `failed` set `stopAt`; `clear` nulls both; `loop` keeps the line; all four rules in the ruling key on fields the marker sets. Two edges are not: (a) a `restart` line is written with the base `state: "done"`, the previous `stopAt` carried and the newer `turnAt` carried (`turnMarkGraceUntil` in `stall.ts` already derives "restart cut a turn short" from `turnAt > stopAt`). If no pass read the earlier `done` (done, working and restart inside one pass, or a first pass after the lane is enabled), `turnEndsOf` sees a `done` line with a `stopAt` that has no row and writes one whose start (`turnAt`) is after its end (`stopAt`): `firstMoveSince` over an empty window, counted if anything stood ready. Refuter: STANDS, rare (needs a pass that missed the earlier line). (b) A `done` line carries `turnAt` forward, so a second Stop with no prompt and no tool call between (the hook's own "a repeated or early Stop", 3945-3947; a text-only continuation) writes a new `stopAt` on the same `turnAt`; the second row's window contains the first, so a no-move turn is counted twice. Refuter: STANDS, uncommon. S 2036's "a turn is lost, never invented" and S 2218's "counted at most once per `stopAt`" are therefore not true as written; the lane's own turn-close check is contract text, not a Stop hook, so it does not make (b) systematic. Also: a `failed` line is every StopFailure, so one provider outage re-mailed at 1, 4 and 15 minutes adds several counted "turns" the coordinator did not choose to end (S 1875 and S 2022 are silent); an interrupt or a crash mid-turn writes no `done`, and those losses are not in the list of causes (S 2035-2038). Smallest wording: "a turn end is unique on `(session, program, turnAt)` and needs `turnAt <= stopAt` (a `restart` line reads `state: done` with the previous `stopAt` carried, so `state` is never the test); the lane reads the raw marker, never `stallMarkView`, which turns an interrupted `working` line into `done`; a `failed` line whose `err` is a provider token writes its row with `counted` false and U6 reports it apart". Add the cases "a restart line over a working line whose carried `stopAt` has no row writes none" and "a second Stop on the same `turnAt` writes none". Then "never invented" holds and can stay.
- **A2 (mutation) the fallback also returns the turn's own row, so two R2 mutants survive the cases that name them; three more are only partly pinned.** P 1859-1862, 1910-1911, 2072-2082, cases 2015-2035. `turnScopeFallbackOf` answers the newest `turn` or mint row at or before the given time, which includes the row stored AT the `turnAt` when it exists. (a) "the fallback used though the `turn` row exists" (named: R2-between reds) gives the same scope as the correct code; (b) "the turn's scope taken at the `stopAt` instead of the `turnAt`" (named: R2-B-while-C reds) misses at the `stopAt`, and the fallback at or before the `stopAt` returns the seeded `turnAt` row: same scope, same verdict. Refuter: both STAND; "strictly before the `turnAt`" makes (a) red in R2-between as the plan describes it, and keeps R2-renewal (a mint at 500 is strictly before 520). Smallest wording: "the fallback is the newest `turn` or mint scope row strictly before the `turnAt`"; restate (b) as "scope key and `from` both at the `stopAt`" (the empty window reds R2-B-while-C) or drop it. Also: R2-later is pass-driven but T1's `done` line stands only between 200 and 250, before B's dispatch at 300, so say "seeded: the plan act record already holds B's dispatch when T1 is judged" for `until` dropped to red; "`turnEndsOf` writes a scope row" (R2-no-scope-at-end) is a no-op while the `turn` row exists (the write is idempotent on its key), so the case needs "a `done` line whose `working` line no pass read"; "keyed on the marker's `at`" (R2-kinds) reds only if the restart fixture follows a recorded `done`, so say so; R2-between, R2-B-while-C and R2-renewal expect "not counted", which `turnEndCounts` also answers for no `turnAt` or no scope, so a mutant that loses the scope passes them: give `turnEndCounts` a distinct `no-scope` word for R2-none to assert and let R2-meet expect "B ready, no move: counted".
- **A3 (code claims) the mint's scope row says `scopeReadAt` equals `at`, but `at` is now `startReportedAt` and the ready list is read at the pass.** P 1396-1398 (`readyListOf(session, program, at)`, `scopeReadAt = at`), S 1929-1931, S 1937 ("only compaction and turn rows carry one"). The mint runs at the pass's `now` (`generationsLane.ts` 516-518); `startReportedAt` is the start row's own report time, up to a held-start retry (150 s, `generationStart.ts` 38) earlier, and a coordinator's first mint can be later still. The ready list at a past time is stored nowhere (S 1917 says so), so the ready half is read at `now`; `stepWordsAt([program], at)` can read the past. Before this fix `at` was the mint's time so the line was true; A1's naming made it false. Smallest wording: "`readyListOf(session, program, now)`, `scopeReadAt` the pass's time (`MintInput.now`)"; drop "only compaction and turn rows carry one": mint rows carry the gap too.
- **A4 (owners) the start-kind words and "a mint's" kinds are not enumerated once.** P 1407, 1837, S 1924-1926 each spell the list; `turnScopeFallbackOf`'s "turn or a mint's" (P 1859-1861) is defined nowhere; "any other word reads `unmeasured`" is a catch-all where `shared/overlord-readiness.ts` 64 `RESTART_OUTCOME_MAP: Record<GenerationOutcome, …>` shows the compile-checked shape. Smallest wording: "`moveScope.ts` exports one map from start kind to its origin (`mint`, `compaction`, `turn`), typed over `GenerationOutcome` for the mint kinds; the schema list, the resumption table and `turnScopeFallbackOf`'s filter derive from it; note beside `RESTART_OUTCOME_MAP` that this is a finer split on purpose."
- **A5 (executability / folds) smaller gaps in the fold.** (a) `turnEndCounts` answers `not-counted` "with no `turnAt` on the line" (P 1911) but its `turn.key` is built by `startKeyOf({ by: 'turn', turnAt })`, which needs a number: say `key` is null when the line has no `turnAt`. (b) The compaction wake's scope lookup (P 1377-1379) names no key: add "keyed by `startKeyOf({ by: 'compaction', lineAt })`". (c) The fallback leaves compaction rows out with no reason beyond the ruling (P 1859-1862; S 2024-2027): a turn after a manual compaction is judged on the older scope; say why or add the kind. (d) The fallback reads by `at`, not by recording order: a mint recorded after the turn end is judged leaves the older turn's scope in use; state "waits one pass or counts nothing". (e) "Three scope writers" (P 1088, S 2232, S 2290) counts writes; the table holds two functions (`startScopesOf`, `turnStartsOf`; P 1090 says "the two writers"): write "three writes by two listed functions". P 1251 still reads "written at the mint and at a compaction end" (true of M2 alone; say "M2 writes"). (f) P 1918-1919 and S 2034 state "a step made ready while the coordinator was idle is in the scope" without the qualifier S 2040-2042 carries (only when a pass read the turn's `working` line).
- **A6 (wording) "a lower bound" does not hold for the measure R2 reports.** S 1875, S 2035; P 1912; P 2217. R2 reports turns with ready work and NO move. Turns can be lost (fewer rows) but the two named approximations count a moved turn as unmoved (more rows), and a stale fallback scope can also lose a counted turn (the scope's step no longer ready at the `turnAt`). The sentence is true only of "turns seen"; the table cell (S 1875) says exactly that, the closing sentence (S 2035) says "a lower bound on the turns that ended with ready work". Smallest wording: "R2 is a count of observed turns judged on an approximate scope: turns are lost, never invented (once A1 above holds), and the two approximations err toward over-counting; the fallback's can also lose a turn. Read it as an estimate, not a bound."

## Measured for this wave (2026-12-12)

- Fleet box, top-level sessions, seven days, from the hook's own journals (read only): 706 compactions (550 `manual`,
  ccd's `/compact` or the operator's, which the journal does not tell apart; 156 `auto`, Claude Code's); 7 proactive compactions refused; `steered` on 0 of 706; the graph card served on 45. The
  readable transcript folders held 59 fresh conversations across 23 sessions. The journals do not record the role, so
  the figures mix coordinators with plain sessions.
- The largest plan on the fleet (`plan show`): no phases, 238 not-started tickets (none with a `reason`, 3 with a failed
  last run), 169 done.
- The coordinator contract ends at byte offset 16,945 of 16,950 (measured the ratchet's way, `text.slice(0, next +
  1)`; the ratchet's own comment says 16,944). SKILL.md is 25,825 bytes, at its cap. The coordinator's compact text is
  496 characters, and 573 with the proposed clause; the Overlord's is 568, and the clause is 77 characters.

## What could not be measured

- **The share of renewals among starts.** No door exposes the generation rows (the renewal lane says so itself), and
  `coord.db` is on the server box. Swap landings, restarts and wakes cannot be told from renewals on the fleet box.
  §13's measure reads the rows inside its own lane.
- **A long-lived coordinator's generation number.** Reading another session's card records a card read for it, and a
  matching read moves a `carded` generation on, so this wave did not read one.
- **That most next build work lived only in the ledger's prose queue.** The runs list does not show a run's ticket, so
  this was not re-measured.
- **The revised Figure 3 and the new Figure 4 on a rendered page.** Each block's syntax was checked by reading only.

## For the ledger

- D-9612: the brief's three premises that `main` reads otherwise (note cap 500, trigger classes, 238).
- D-9613: no health gate on compaction, with the measurement.
- D-9614: compaction first needs the compact point below the hard cap.
- The Overlord spec amendment (spec §9.5) is owed by wave C1 as a spec modification on the programme's ledger, ruled by
  the operator (Q4).
