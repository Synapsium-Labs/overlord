# Wave 390 (coordinator unattended work, wave C2): soft renewals wait while ready work is unheld

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave C2,
Task C2-1, after Step 0 (review 6070's carry from C1). Spec: §9.2 and §9.5. Deviation: D-9795 (the Overlord rows this wave
changes, the two D-9774 left to it).

## Step 0: review 6070's carry from C1

Each its own commit, before C2-1. Every behaviour change red first, with a mutant that reds it.

- **F1, the role before the integer gate** (`generationsLane.ts`, `precompact.ts`). The PreCompact field's write was gated on
  an integer soft count before the role was asked, so a coordinator whose route still read an old `refuse` kept it while
  `softRenewalsInWindowOf` answered NaN. `precompact.ts#precompactFieldReadsCount` now answers whether a role's answer reads
  the count (the decider's own rule, which `precompactField` also calls, so no second list of roles), and the lane asks it
  first: a coordinator is planned back to `allow` with a NaN count, and the Overlord is still never planned from a count it
  could not read. The lane comment that said "never … from a count it could not read" now says it of the Overlord only.
  - **Cases** (`continuity-precompact-field.test.ts`): a coordinator whose soft renewals' read fails, the registry reading
    `refuse`, is planned `allow` (red first); the Overlord control plans nothing (green).
  - **Mutant:** the gate put back to integer-first reds the NaN-count case.
- **F2** (`continuity-renewal-momentum.test.ts`, case M3's comment). Measured with a temporary probe of the programme's
  `lastJudgedAt` after each stall pass, then removed: the pass inside the soft walk comes a whole sweep after the one before
  it and is judged (the generation `clearing`, so it reads `renewing`); only the probe turn's two passes are skipped. The
  comment now says so. C1's task note is left for the ledger fold.
- **F3** (`continuity-renewal-wake.test.ts`). One case makes both of `wakeFactsOf`'s fallible reads fail and expects the
  logger the deps pass to receive exactly the two lines `… wake read prog-a's moves as unmeasured: …` and `… wake read its
  deliveries as unmeasured: …`. Mutant: the log call removed reds it. (Departure `f3-log-case-in-the-wake-suite`, below.)
- **F4** (`generationsLane.ts#wakeFactsOf`). The queued hold's comment now says the window is narrowed, not fixed: a queued
  delivery behind 100 or more newer outstanding or abandoned rows is still missed, and the cure is a reader with
  `state = 'queued'` in its query in `store.ts` (claimed by own-lists W2, so not this wave's).
- **F5** (`sim/generation-day.test.ts`, `sim/generationDay.ts`). Re-measured on this branch with a probe outside the tree
  that calls `simulate` seed by seed (removed after):

  | Measure | Value |
  |---|---|
  | seeds 1 to 20 alone, one worker, load 9 to 11 on 16 cores | 2.6 to 3.9 s of CPU a seed, 2.5 to 7.4 s of wall time, 85 s in all |
  | the real case for seeds 1 to 20, beside a second worker on seeds 21 to 40, load 10 to 12 | 121 s; the probe's worst seed 7.7 s |
  | review 6070, inside a whole run, load near 10 | seed 1 in 15.6 s, seeds 1 to 20 in 255 s |
  | CI, the PR's run 49680281890 at `d1ae9fe148`, job `server 1/12` (added in fix round 2) | 40 of 40 green; ranges 70.6 to 93.7 s against 600 s |

  A seed costs 4 to 6 times its 0.6 s of November. `SEED_MS` is now 30 s, 1.9 times the worst measured seed, and a range's
  600 s is 2.35 times the worst measured range (`MUTATION_MS`, 20 seeds' worth, moves with it). The comments say how, and
  `generationDay.ts`'s "a seed costs about what it did before the acts" is refreshed. No oracle changes.
- **F6** (`launchProfile.ts`, the header above `compactThresholdFor`). The coordinator's above-cap span now reads 67,001 to
  132,999, Claude Code's measured buffer (33,500, the oracle's `BUFFER_MEASURED_MAX`), as the spec and the cases pin it,
  and says why the file's rounded-up 34,000 is not the span's.

## What C2-1 built

- `softRenewal.ts#softRenewalMay` gains the input `readyUnheld` (a `SoftReading<boolean>`) and the wait word
  `ready-unheld`, read after the Overlord-first wait and before the on-schedule early start, so that mode waits for it too.
  It waits only on a measured `true`, while the due has waited less than `READY_WAIT_MAX_MS` (2 hours, from `dueSince`).
  The module header records the stated departure: an unmeasured reading never waits, and neither does a due time that is
  not a number.
- `softRenewal.ts#readyWaitApplies` holds Table 14: a coordinator's `wave-boundary` and `new-install` wait; `probe-failed`,
  every hard row and every other role do not.
- `generationsLane.ts#softInputsOf` takes the reading only where `readyWaitApplies` says so: the bound programmes are
  `activeBoundProgrammesOf` (through `GenerationsCoord`) filtered to the generation's session, never `coordinatorProgrammes`;
  their step-side words come from `stepWordsAt`, counted by `unattended.ts#openUnsuspendedCountOf`. A read that throws is
  unmeasured. Otherwise `not-applicable`. No new wiring, no migration, and `unattended.ts` is not edited.
- `stall-unattended-census.test.ts`: `READY_COUNT_CONSUMERS` gains `softInputsOf`.
- `sim/renewalDeciderSets.ts`: the `expectedSoft` oracle gains the input; `SOFT_DOMAINS` gains `readyUnheld` and the
  ceiling's edges for `dueSinceObservedMs`; the order case gains the wait; new cases for the ceiling and the on-schedule
  start, Table 14 over every role and trigger, and a property that an unmeasured ready reading answers as a measured `false`.
- `continuity-soft-ready-wait.test.ts` (new): the decider's cases, then the lane, pass-driven over
  `helpers/unattendedGateFixture.ts`'s world: the unattended stall pass opens the episodes and reads the coordinator's word
  live, then `generationsPass` takes the soft reading (the real `softRenewalMay`, wrapped to record its inputs). Cases: a
  step that stands ready waits (`wave-boundary` and `new-install`); a bound programme with no open run still waits; a
  programme block on every episode does not; a plan with no current phase opens no episode and does not; an unmeasured read
  does not; `probe-failed` and the Overlord read not applicable; a hard row is never asked; past the ceiling it goes on; and
  `busy`, `limit` and `renewing`, each driven through a judged stall pass (measured with a temporary probe: each pass held
  exactly that word), still wait. Red first: 18 red, the hard-row control green.
- Fix round 1 (review 6094 F1) adds the case the session filter lacked: this coordinator's own programme blocked on every
  episode while a second active programme, bound to another coordinator, has open unheld episodes; the reading is measured
  `false`. With the filter removed it is red, and it is the only case that is (20 cases in the file).
- The Overlord spec (`2026-11-09-overlord-design.md`): Table 3.3.11b's `new-install` and `wave-boundary` rows gain the
  coordinator's wait, its caption a second Amended note naming the unattended-work spec, and C50's triggers bullet names
  §9.2 beside §9.1 (D-9795).

## Mutants

The decider's set (`sim/renewalDeciderSets.ts`, `SOFT_SET`, run by `sim/mutation-floors.test.ts`; floor 1, every mutant
killed):

| Mutant | Edit | Result |
|---|---|---|
| S17, the ceiling dropped | `&& i.dueSinceObservedMs < READY_WAIT_MAX_MS` removed | killed |
| S18, unmeasured read as waiting | an unmeasured reading waits | killed |
| S19, the input read after the on-schedule start | the two lines swapped | killed |
| S20, `probe-failed` made to wait | Table 14's coordinator row gains it | killed |
| S21, a measured `false` waits | the `value` test removed | killed |
| S22, the ceiling's edge | `<` to `<=` | killed |
| S23, the ceiling moved | 2 hours to 3 | killed |

By hand (a saved copy under the session's temp root, one edit, the named suites through `ccrc test`, restored from the copy
and checked with `cmp` and its sha256; none committed):

| Mutant | Where | Result |
|---|---|---|
| An episode with a step-side word read as unheld (`stepWordsAt(…).length > 0`) | `softInputsOf` | killed: the block case and the census |
| `stepWord === null` inlined | `softInputsOf` | killed: the census (U1-8's source rule) |
| The programmes taken from `coordinatorProgrammes` | `softInputsOf` | killed: 7 cases, the no-open-run case among them |
| The session filter dropped (every active bound programme read as this coordinator's), fix round 1 | `softInputsOf` | killed: the other-coordinator case alone (review 6094 F1: before that case, nothing went red) |
| `busy` and `limit` on the step side (`STEP_SUSPENSIONS` derived with them) | `shared/unattended.ts` | killed: the `busy` and `limit` cases |
| `renewing` on the step side, the same way | `shared/unattended.ts` | killed: the `renewing` case |
| F1: the gate back to integer-first | `generationsLane.ts` | killed: the NaN-count case |
| F3: the log call removed | `wakeFactsOf` | killed: the logger case |

## Departures, by slug

- **`ready-wait-word-mutant-on-the-derived-list`:** the plan's mutant "`busy` or `limit` classed step-side in L0's table"
  cannot be run as an edit of `SUSPENSIONS[w].side`. `unattended.ts` destructures `COORD_SUSPENSIONS` by position
  (`const [BUSY, DIALOG, …] = COORD_SUSPENSIONS`), so moving `busy` out of the coordinator side only renames the words
  (`busy` then reads as `dialog`, still coordinator-side) and stores no step word: measured, it survives every case here,
  and C1's K1 to K3 in `continuity-renewal-momentum.test.ts` survive it as well. The mutant was run on the derived step list
  instead, which keeps the destructuring and does store the word, and it reds the `busy` and `limit` cases. The
  positional destructuring is U5's file's; whether to derive those names by key is a follow-up for its owner, if the
  coordinator wants one.
- **`ready-wait-table-in-the-decider`:** the plan has `softInputsOf` decide `not-applicable` for every role and row but a
  coordinator's two. Table 14 is written once in L1 instead (`softRenewal.ts#readyWaitApplies`), and the L4 reading asks it,
  so the mutant "`probe-failed` made to wait" is a row of the decider's set (S20).
- **`ready-unheld-after-overlord-first`:** spec §9.2 places the wait only "before the on-schedule early start". It sits after
  least age, hold-off, budget and the Overlord first, so a coordinator waiting for the Overlord says `overlord-first`.
- **`soft-ready-wait-due-handed-in`:** the lane cases hand the due in through `GenerationsDeps.decide.renewalDue`; the
  readings of the `wave-boundary` and `new-install` rows are pinned by their own suites.
- **`f1-reads-count-in-the-decider`:** F1 adds `precompactFieldReadsCount` beside `precompactField`, so the lane names no
  list of roles of its own.
- **`ready-wait-session-filter-by-name`:** the first push filtered the bound programmes with `b.coordinator === g.sessionId`,
  which the ARCH-62 census (`run-session-census.test.ts`) counts as a run/session equality site decided by hand, so the
  first fast run was red on `server 11/12`. The reading now filters by the session's name, as `startScopesOf` and
  `wakeFactsOf` in the same file do: the binding is the store's (`activeBoundProgrammesOf`) and no run is read. I did not
  run that census before the first push; it is a whole-tree guard the brief's list did not name.
- **`f3-log-case-in-the-wake-suite`:** the brief names `continuity-generations-lane.test.ts` for F3's case. It is in
  `continuity-renewal-wake.test.ts`, beside C1's F5 cases, whose rig already fails a store read by name and collects the
  logger's lines; the generations-lane suite has no bound programme, stored scope or failing reader to drive
  `wakeFactsOf` with.

- **`generation-day-bound-dev-box-measured`** (review 6094 F2; withdrawn by review 6107 F1): **no longer a departure.**
  Fix round 1 wrote it on a false premise, that no CI run of this branch had selected the file. The branch changes the
  file, so the fast plan runs it on every head. The PR's run 49680281890 at `d1ae9fe148` (job `server 1/12`) ran it
  whole: 40 of 40 green, ranges 70.6 to 93.7 s against 600 s, the worst mutation case 48.8 s. So §3's old rule of four
  times the worst CI seed still holds: 4 times 4.7 s is 18.7 s, below `SEED_MS`'s 30 s. The 30 s is set higher by the
  loaded dev box's worst whole-run seed (15.6 s, 1.9 times over). What replaces the departure is that record:
  `generation-day-sim-bound.md` §7 gives both sets of measurements and names CI (the pull request's fast run, the merge
  queue and the daily run, each running the file in full) as the arbiter. No oracle changed. The slug stays here so
  the ledger can find it.

## Known limits

- **A due time that is null reads as age 0** (review 6094 F3): `generationsLane.ts#softTimesOf` folds a null
  `dueSinceObservedMs` to 0, so if one were ever null the two-hour ceiling would restart every pass and the wait could not
  time out. Not reachable today: both rows that wait set it with the due (only an `operator` due clears it). The fold is
  older than this wave and is left as it is.
- **The census sees the operand's name only** (review 6094 F4, refuted as a defect): the run/session census scans text, so
  a comparison through a differently named local is not counted. The filter compares a programme binding row's
  coordinator, not a run's, as its siblings in the same file do.

## Waves left for unattended work after this one

A1 (order 7) and U6 (order 8): **2**.
