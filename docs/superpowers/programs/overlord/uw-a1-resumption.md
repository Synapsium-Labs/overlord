# Wave 395 (coordinator unattended work, wave A1): the resumption measure, in shadow

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave A1, Task
A1-1. Spec: [§13](../../specs/2026-12-12-coordinator-unattended-work-design.md), Acceptance: resumption. A1 writes shadow
records only: it sends no mail, types into no pane and changes nothing a coordinator is told.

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
    pass to the pass that found the gap, word `no-recent-pass`, unique per (programme, at).
  - Bounds are per session and per programme, by `at`: a new start sets the earlier open rows' `untilAt`, and a fill past
    the new bound is cleared. Gap rows bound nothing, are bounded by nothing and are listed by no start-row reader.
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
- **Reads for U6**: `resumptionOf`, `openResumptionsOf`, `resumptionsToFill`, `stepHistoryBeganAt`, `gapOverlaps`, and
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
| Record | bounds across programmes | 1 |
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

Survivors and weak kills, left and named:
- The fill without its `until` bound is equivalent: `noteFirstMove` refuses a move at or past `untilAt`.
- Counting `stepWord === null` inline is the same test as `openUnsuspendedCountOf`, so no case can tell them apart.
- The acknowledgement, note, item and routine-call acts are not moves; no mutant makes one count, so their cases are
  controls only.
- Step 0 item 4's mutant "the reader drops `state = 'queued'`" is killed by two control cases only.
- Step 0 item 1: only the unread case was shown red first; the other cases moved with the reader's shape.

## Review rounds

- Per task: Step 0 items 3 and 4, and items 1 and 2 (with N1 to N4), came back clean, with minors carried to the final fix
  wave.
- The record, round 1: the writer refuses a row with no count and no word (a caller defect, thrown); a later start of
  another programme no longer bounds this one's rows.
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

## The PR's first run: red, one case this wave had missed

- `mail-sweep.test.ts`'s boot-trace case ("the first read that applies a choice says so once") failed. The generations
  lane's resumption gate read the stall-watch resolution through `stallResolveNow`, which also writes the boot trace, the
  warn latch and the settings view's fallback record. So the gate spent the one-time trace before the mail sweep's read.
- Fix: `watch.ts#stallDisabledOf` asks the same L1 resolver with none of those notes, and falls back to the box files
  on a throw, as `stallResolveNow` does. The CI red was the red first. The mutant "the gate reads the box files only"
  reds the resumption suite's "a level of Off chosen in Settings" case.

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
  0. The gap row: the lane records the span it did not observe, and a turn across it answers `no-recent-pass` and counts
  nothing, as the spec asks for that span; `lastJudgedAt` is overwritten each pass, so U6 needs the span kept.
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
- **A turn that began before a gap and ended after it** reads `no-recent-pass`, though its start was observed: a sample
  is lost, never invented.
- **Zero-count start rows never settle**, so they stay in the fill index; the reader filters them, so the answer is right
  and only the index grows. `gapOverlaps` reads every gap of the programme before the turn's end: gaps are rare.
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
