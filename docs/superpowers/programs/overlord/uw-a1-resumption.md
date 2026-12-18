# Wave 395 (coordinator unattended work, wave A1): the resumption measure, in shadow

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave A1, Task
A1-1. Spec: [§13](../../specs/2026-12-12-coordinator-unattended-work-design.md), Acceptance: resumption. A1 writes shadow
records only: it sends no mail and types into no pane. It changes one thing a coordinator is told: M2's mint scope now
reads its episodes at the start (departure `mint-scope-episodes-at-mint`), and the card's lead rule and the renewal wake
read that scope.

## Step 0, the carried follow-ups

1. **R1's three-word pause** (R1's `card-pause-unread-word` follow-up). `unattendedWiring.ts#readyListFor` takes the
   fleet pause as `set`, `clear` or `unread`, and `unread` reaches `readyStepsOf` as the pause fact `unmeasured`, so the
   ready-list decider answers it in its own hold order. `cardFacts.ts#readyListUnder` and its local word are gone: the
   card asks the reader once per programme. The approved `server.ts` hunk measures the marker as one of the three words
   (net +1 line). R1's departure `card-pause-unread-word` is closed by this wave; R1's note is left as it is, for the
   ledger fold.
2. **R1 review notes N1 to N4.**
   - N1 and N3: past `NEXT_STEPS_CAP_BYTES` the by-key form is measured again (`card.ts#readyListWithinBudget`): the
     whole lines if they fit, else the keys if they fit, else the keys cut at a key boundary with a count of what was left
     out. The over-budget heading keeps the list's provenance.
   - N2: the `server.ts` comment on the ready-list binding says what it binds.
   - N4: the footer comment in `ccd/ccrc-api` gives the real reason the count is read as digits.
3. **U4's `insertCall` goes through `recordCallTx`.** `coordCallsStore.ts#recordCallTx` joins an open transaction (the
   pattern the push outbox store uses), and `store.ts`'s `insertCall` delegate calls it, so the decide-yourself door's
   call row and its act commit together.
4. **C1 F4, a queued-state reader.** `CoordStore.hasQueuedMailFor(toId)` answers whether any delivery to a session stands
   `queued`, and the generations lane's queued hold reads it in place of filtering the outstanding list.

## What A1 built

- **The record** (migration slot 189, `coord_unattended_resumption`; one writer, `coord/unattendedStore.ts`):
  - **Start rows**, one per (session, programme, start key), keyed by `moveScope.ts#startKeyOf`, for a generation's mint
    and for each compaction end. A row carries the ready count at its start, or a word that says why it has none.
  - **Turn-end rows**, one per (session, programme, turnAt), each with the count of ready steps at the turn's start and
    whether the turn moved one.
  - **Gap rows** (kind `gap`, spelled from L0's `END_WORDS`): the span the lane did not observe, from the previous judged
    pass to the pass that found the gap, unique per (programme, at). Its word is `stall-watch-disabled` when the
    generations pass saw the watch disabled inside the span, else `no-recent-pass` (the server down, a judge that threw).
    The generations pass runs while the watch is disabled, so it records the cause while it can still see it:
    `coord_unattended_programmes.watchDisabledAt`, a column migration 189 adds, holds the newest such time for each bound
    programme (`noteWatchDisabled`, an UPDATE only). A turn across a gap carries the gap's word.
  - Bounds are per session, by `at`, across the session's programmes: a new start of the session, in any of its bound
    programmes, sets the earlier open rows' `untilAt` (the session's next start, as spec §13 and the plan say), and a
    fill past the new bound is cleared. Gap rows bound nothing, are bounded by nothing and are listed by no start-row
    reader.
  - A closed row with no move is settled (`settledAt`, decided by L1's `settlesRow`), and the fill reader skips settled
    rows. Three partial indexes serve the per-pass reads (the fill list, the open rows, the compaction cursor); a test
    reads the query plan of the SQL each call prepares.
- **L0** (`shared/unattended.ts`): `RESUMPTION_KINDS`, `isResumptionKind`, `TURN_END_VERDICTS` (with `no-history`),
  `RESUMPTION_VERDICTS`, `NOT_READY_WORD`, `SCOPE_MISSING_REASONS`.
- **L1** (`coord/unattended.ts`): `resumptionUnmeasured` (the programme's word at a start), `startRowOf` (counted or
  worded), `turnLineOf` (start, end or neither, from one raw turn line), `turnEndCounts` and `turnEndRowOf` (R2's verdict
  for one turn), `takesLaterWord`, `isGapPass` (the one gap predicate, which `judgeProgramme`'s gap rung now also calls),
  `gapRowOf`, `settlesRow`, and `resumptionVerdictOf` (R1's word per row: `resumed`, `no-move-before-next-start`,
  `censored` past `RESUMPTION_CENSOR_MS`, `open`, `zero-count`, `unmeasured`).
- **Start rows are written** by the generations lane (`continuity/generationsLane.ts#resumptionRowsOf`) at both mint
  sites on a mint the store accepted, with the count taken at `startReportedAt` from the stored start scope (M2's, never
  recomputed; the mint scope now reads its episodes at `startReportedAt` too), and by `compactionResumptionsOf` for
  compaction ends, on a cursor of its own whose read is guarded so a sick read never stops the pass. Both read the
  stall-watch gate: with the watch disabled or its setting unread, a row is written with that word and no count.
- **The lane fills and judges** (`coord/unattendedLane.ts`): the gap stage writes the pass's gap row first;
  `fillFirstMoves` asks `firstMoveSince` for each open row's first ready-step move, with the row's stored scope, before
  its bound, and settles a closed row with none; `turnStartsOf` and `turnEndsOf` read the raw turn lines and write the
  turn-end rows, a recorded turn end never judged again; `markLaterUnmeasured` gives an open counted row the programme's
  word once when the programme turns unmeasured after the start.
- **Reads for U6**: `resumptionOf`, `openResumptionsOf`, `resumptionsToFill`, `stepHistoryBeganAt`, `gapWordOver`, and
  the L1 verdicts. No route, card or mail reads them yet.

## Mutants

Each was applied alone, the suite run, and the file restored and compared byte for byte.

| Part | Mutant | Red |
|---|---|---|
| Step 0 item 3 | the delegate goes back to `calls.insertCall` | 1 |
| Step 0 item 3 | `recordCallTx` always opens its own transaction | 5 |
| Step 0 item 4 | the reader drops `state = 'queued'` | 2 |
| Step 0 item 4 | the lane goes back to filtering the outstanding list | 3 |
| Step 0 item 2 | the by-key form is not measured again | 3 |
| Step 0 item 2 | the key list is cut mid-key | 1 |
| Step 0 item 2 | the old heading splice comes back | 1 |
| Step 0 item 1 | `unread` mapped to `clear` | 3 |
| Step 0 item 1 | `unread` mapped to `set` | 5 |
| Step 0 item 1 | `server.ts`'s unlisted arm answers `clear` | 1 |
| Record | a new row's `untilAt` always null | 2 |
| Record | the earlier rows are never bounded | 7 |
| Record | a fill is kept past the new bound | 1 |
| Record | bounds by insertion order, not `at` | 4 |
| Record | `noteFirstMove` ignores `untilAt` | 2 |
| Record | the programme left out of the start key | 3 |
| Record | the fallback scope taken at or before the turn (`<=`) | 2 |
| Record | the fallback scope admits compaction rows | 1 |
| Record | the turn counted from `stopAt` | 4 |
| Record | the turn's upper bound dropped | 1 |
| Record | a line with no turnAt counted | 2 |
| Record | an unread scope counted | 1 |
| Record | the staleness test against a constant 60 s | 1 |
| Record | the `in-place-run` word dropped | 1 |
| Record | the 24-hour censor dropped | 1 |
| Record | the writer accepts a row with no count and no word | 1 |
| Record | bounds within one programme only (another programme's later start of the session ignored) | 1 |
| Start rows | programmes from open-run claims, not the bound ones | 32 |
| Start rows | a row also written for a superseded mint | 1 |
| Start rows | the count taken at the pass, not the start | 3 |
| Start rows | the stall-watch gate dropped | 7 |
| Start rows | the watcher reads the marker only | 1 |
| Start rows | an absent listing read as enabled | 1 |
| Start rows | the compaction cursor is M2's | 3 |
| Start rows | the compaction cursor removed | 1 |
| Start rows | `compaction-unread` never written | 2 |
| Start rows | the programme's word bypassed | 9 |
| Start rows | a `moving` step counted | 1 |
| Start rows | the journal's skipped lines ignored | 1 |
| Start rows | `scope-unread` never answered | 1 |
| Start rows | the cursor replay back to `>` | 1 |
| Start rows | the skipped memo set at first sight only | 1 (after a same-count assertion was added) |
| Lane | the fill passes an empty scope | 13 |
| Lane | the fill passes every ticket as its scope | 1 |
| Lane | the fill lists worded rows and the word guard dropped | several (each guard's own cases) |
| Lane | `markLaterUnmeasured` never called | 1 |
| Lane | `markLaterUnmeasured` ignores `firstMoveAt` | 1 |
| Lane | turn lines read through the stall view | 1 |
| Lane | any line with a `stopAt` is a turn end | 1 (after the skewed-stop case was added) |
| Lane | the turn keyed on the marker's `at` | 7 |
| Lane | the turn keyed on `stopAt` | 7 |
| Lane | the turn scope keyed on the pass's time | 6 |
| Lane | the turn-end pass also writes a scope row | 3 |
| Lane | `takesLaterWord` without its count clause | 2 |
| Lane | a working line with a `stopAt` read as an end | 2 |
| Lane | a provider failure without the `failed` test | 1 |
| Lane | the `no-history` answer removed | 3 |
| Lane | history starting at the turn's start read as `no-history` | 1 |
| Final fix | `turnEndCounts` skips the gap overlap | 5 |
| Final fix | the lane never writes a gap row | 5 |
| Final fix | the earlier-row bound ignores the kind (a gap bounded) | 1 |
| Final fix | the new row's bound ignores the kind (a start bounded by a gap) | 1 (after the gap-before-start case was added) |
| Final fix | the fill list ignores `settledAt` | 3 |
| Final fix | the recorded-turn-end check removed | 1 |
| Final fix | the cursor index dropped | 1 |
| Final fix | the mint scope's episodes read at the pass | 1 |
| Final fix | the guarded cursor read rethrows | 1 |
| Fix round 1 | the gap's word always `no-recent-pass` | 4 |
| Fix round 1 | a disabled time at the previous judgement itself counted (`>=`) | 1 |
| Fix round 1 | a turn across a gap answers `no-recent-pass`, not the gap's word | 3 |
| Fix round 1 | the generations pass records no disabled time | 3 |
| Fix round 1 | the fill without its `until` bound (`until: null`) | 1 |
| Fix round 1 | the gate (now module-level) reads the box files only | 2 |
| Fix round 1 | the gate goes back through `stallResolveNow` | 1 (`mail-sweep.test.ts`'s boot-trace case) |

Survivors and weak kills, left and named:
- The fill without its `until` bound was named equivalent here, wrongly (review 6326 F2): with `until: null` a closed
  row whose only move came after its bound gets a move `noteFirstMove` refuses, reads as moved and never settles, so it
  stays in the fill index and is asked again every pass. The case "a move after the bound still settles the row" now
  kills it.
- Counting `stepWord === null` inline is the same test as `openUnsuspendedCountOf`, so no case can tell them apart.
- The acknowledgement, note, item and routine-call acts are not moves; no mutant makes one count, so their cases are
  controls only.
- Step 0 item 4's mutant "the reader drops `state = 'queued'`" is killed by two control cases only.
- Step 0 item 1: only the unread case was shown red first; the other cases moved with the reader's shape.

## Review rounds

- Per task: Step 0 items 3 and 4, and items 1 and 2 (with N1 to N4), came back clean, with minors carried to the final fix
  wave.
- The record, round 1: the writer refuses a row with no count and no word (a caller defect, thrown); a later start of
  the session in another programme bounds this one's rows too (bounds are per session, not per programme).
- Start rows, round 1: the compaction cursor replays the newest recorded line, so a programme whose write threw on it is
  retried (the key makes it idempotent); a session's skipped journal lines blind its rows only when the skipped count
  rises over a memo the watcher keeps across passes.
- The lane, round 1: the turn-line and later-word rules moved into L1; a turn end before the programme's step history
  began answers `no-history`; a zero count keeps its sample and takes no later word.
- Whole branch: fix first, 0 critical, 4 important, 6 minor. One fix wave: the gap rows, the settled mark with its
  recorded-turn-end check and indexes, the mint scope's episodes read at the start, the guarded compaction cursor read
  and memo, and five stale texts. Its scoped re-review: all five closed, 0 critical, 0 important, 3 minor (parked below).
- One census entry, made after the fix wave: `mail-routes.test.ts` admits `no-ready-list`, which the lane's helper move
  carried into a file that census scans.
- Review run 6326 at the first wave-done's tip, fix round 1 (the coordinator's rulings): F1, ruled (b), the gap row and a
  turn across it carry `stall-watch-disabled` for a span the watch was seen disabled in (above); F2, the fill's `until`
  bound now has its case; F5, the gate is a module-level function; F6, this note's bounds lines corrected; F3 and F8
  ledgered as departures; F4, F7, F10 and F11 named below as limits.

## The PR's first run: red, one case this wave had missed

- `mail-sweep.test.ts`'s boot-trace case ("the first read that applies a choice says so once") failed. The generations
  lane's resumption gate read the stall-watch resolution through `stallResolveNow`, which also writes the boot trace, the
  warn latch and the settings view's fallback record. So the gate spent the one-time trace before the mail sweep's read.
- Fix: `watch.ts#stallDisabledOf` asks the same L1 resolver with none of those notes, and falls back to the box files
  on a throw, as `stallResolveNow` does. The CI red was the red first. The mutant "the gate reads the box files only"
  reds the resumption suite's "a level of Off chosen in Settings" case. Since fix round 1 it is a module-level function,
  not a `FleetWatcher` method, as the plan's Global constraints ask of a new helper in `watch.ts` (departure
  `resumption-gate-without-resolver-notes`).

## Departures, by slug

The first four carry this run's issued deviation numbers. The numbers are left out of this note because the tree's floor
guard refuses a reference no plan defines yet; the wave-done mail maps each slug to its number for the ledger fold.

- **compaction-resumption-own-cursor**: compaction start rows keep a cursor of their own (the newest compaction
  resumption row of the session, else the generation's `startReportedAt`), not M2's compaction scope cursor. A compaction
  line whose scope row M2 had already written would otherwise never get its resumption row. The plan asks for both in one
  pass.
- **turn-end-keyed-on-turnat**: the turn-end row is keyed on (session, programme, turnAt), as the plan's Global
  constraints say. The spec's text still names `stopAt`. `turnAt` is the one time a turn's start and end lines share,
  and a skewed `stopAt` would make two rows of one turn.
- **a1-reporting-reads-to-u6**: R3 (the health shares beside R1 and R2), R4's time to a first phase, and the phase
  wakes are reporting reads over records A1 writes. They are U6's, with the report that reads R1 and R2.
- **resumption-history-and-gap-words**: two answers the spec does not spell. `no-history`: a turn end before the
  programme's step history began is unmeasured, never `not-ready`, because a count read from absent history is a silent
  0. The gap row: the lane records the span it did not observe, because `lastJudgedAt` is overwritten each pass and U6
  needs the span kept. Its word names the cause where A1 could see it (review 6326 F1, ruled (b)): spec §13's last
  bullet reports the span from the `lastJudgedAt` gaps as `stall-watch-disabled`, so the generations pass, which runs
  while the watch is disabled, stamps `coord_unattended_programmes.watchDisabledAt` (a column the spec does not name),
  and a gap that spans a stamp carries `stall-watch-disabled`; any other gap (the server down, a judge that threw)
  carries `no-recent-pass`. A turn across a gap carries the gap's word and counts nothing.
- **mint-scope-episodes-at-mint**: M2's stored mint scope now reads its episode half at `startReportedAt`, not at the
  pass's time (spec §13: "the episodes open at the mint"), so a step that stood ready at the mint and moved before the
  pass is in it. It is not one of Step 0's four items. It is a coordinator-visible change: the card's lead rule
  (`cardFacts.ts`) and the renewal wake (`renewalFeed.ts`) read that scope through `startScopeOf` and `firstMoveSince`.
  Accepted as the spec-correct fix of M2 (review 6326 F3).
- **settled-mark**: a closed start row whose span found no move is settled (`settledAt`, `noteSettled`, L1's
  `settlesRow`, and the fill that writes it), so the fill reader never asks it again. The plan's A1-1 list names the
  start and turn-end kinds and no settled column. It sits beside the gap kind (review 6326 F8).
- **resumption-gate-without-resolver-notes**: the plan binds the resumption gate to `this.stallResolveNow(...)
  .arming.disabled`. That call also writes the boot trace, the warn latch and the settings view's fallback record, and
  it moved the mail sweep's boot-trace case red on the PR's first run. The gate is `watch.ts#stallDisabledOf`, a
  module-level function that asks the same L1 resolver with none of those notes (review 6326 F5).
- **start-row-of-naming**: the L1 helper that decides a start row is `startRowOf(gate, facts)`, answering `{counted,
  word}`; the plan names no helper.
- **ready-half-of-helper**: `moveScope.ts#readyHalfOf` is the one reader of a stored scope's ready half; `startScopesOf`
  now calls it, so the fill and M2 read a scope the same way.
- **step-0-test-edits-outside-the-list**: Step 0 item 1 edited `continuity-renewal-wake.test.ts` and
  `continuity-renewal-momentum.test.ts`, whose stubs carry the reader's shape.
- **census-admissions-mail-routes**: `mail-routes.test.ts` admits the turn-end kind through L0's `isResumptionKind` and
  the scope row's `no-ready-list` word in `NOT_CODES`. Neither is a mail or run refusal.
- **ports-members-with-callers**: each `ports.ts` member was added in the commit that added its caller, because
  `rings/watcher-store-port.test.ts` reds a member nothing reaches.
- **pause-unread-closed**: R1's `card-pause-unread-word` is closed here (Step 0 item 1).

## Known limits and notes

- **R2 is an estimate**, not a bound. A turn counts the steps standing ready at its start; a step that became ready
  during the turn is not seen.
- **The mint count's blind spot on first deployment.** A generation minted before slot 189 has no start row, and a turn
  before the lane's first recorded step history reads `no-history`.
- **`untilAt` means two things**: on a start row it is the next start's time; on a gap row it is the pass that found the
  gap.
- **A gap is lost** when its write throws, or when no coordinator is bound to the programme at the gap pass: the judge
  has already moved `lastJudgedAt`. A turn across that span is then judged.
- **A turn that began before a gap and ended after it** reads the gap's word, though its start was observed: a sample
  is lost, never invented.
- **Zero-count start rows never settle**, so they stay in the fill index; the reader filters them, so the answer is right
  and only the index grows. `gapWordOver` reads the programme's gaps before the turn's end: gaps are rare.
- **A disabled span's word needs the generations pass to have seen the gate.** A gap that spans a stamp reads
  `stall-watch-disabled` even if the server was also down for part of it; a disabled span whose every pass the server
  missed reads `no-recent-pass`, as does one whose generations pass could not read the listing (`unread` stamps nothing).
  A programme first judged after the stamp has no row to stamp, and its first judged pass is no gap.
- **A start row of a programme that stops being bound before it is filled is never settled** (review 6326 F4). The fill
  and settle visit only the pairs `activeBoundProgrammesOf` lists now; after the session's next start sets its
  `untilAt`, `resumptionVerdictOf` reads it `no-move-before-next-start` though a move may stand. `ResumptionFacts` does
  not carry `settledAt`, so the verdict cannot tell "checked and found empty" from "never asked". U6 must require
  `settledAt`, or a fill pass after `untilAt`, before it reports a failure share.
- **The compaction skip memo is set before the open rows are marked** (review 6326 F7): if the mark throws (logged), the
  memo already holds the risen count, and a later pass never blinds those rows for that skipped line. The conservative
  direction: the rows stay counted, never invented.
- **The compaction blind hides a measured count** (review 6326 F10, for U6): it marks every open start row of the
  session, a zero-count row and a row with a first move included, which then read `unmeasured` ahead of `zero-count`
  or `resumed`. Spec §13 says "the session's open rows", so the code follows the spec; `takesLaterWord` refuses those
  rows for the programme's later word, so the two rules disagree on whether a measured count is hidden.
- **The newest compaction line is replayed every pass** (review 6326 F11, for U6): `compactionResumptionsOf` reads
  `l.at >= recorded`, so each generations pass runs one `openResumption` transaction per bound programme for that line,
  indefinitely, each ending on its key.
- **A line skipped while the server was down is not seen**: the compaction cursor replays the newest recorded line only.
- **The watcher's skipped-count memo keeps one entry per session** and never prunes one for a session that has ended.
- **A mint row is lost when the store throws** after the mint is accepted: the mint stands, its row does not, and
  nothing retries it.
- **A newly bound coordinator replays its compaction lines** from the generation's start: rows for compactions before
  the binding are written with that programme's count at their time.
- **The cursor rule is written inline in L4**, as M2's own is, and M2's `compactionScopesOf` still reads its own cursor
  unguarded.
- `coordCallsStore.ts#insertCall`'s comment still says the call row never stands without its act without naming the
  caller's rollback; `store.ts`'s delegate comment says it.
- **Clock skew** between the hook's turn lines and the server's pass times is approximated: a turn is placed by its own
  `turnAt`, and a working line with a `stopAt` is never an end.
- Load flakes seen: tree-scanning guard suites timed out under a shared run and passed alone. The suites that load
  `server.ts` need the native terminal module built in the worktree; once it was, all seven passed.
- Process slips: one implementer subagent rewrote a region of its own test file with a short script once, not the file
  tools; the result was read and reviewed before its commit.

## Waves left

After A1: one, U6 (order 8).
