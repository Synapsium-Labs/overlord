# The delegation compaction's pre-check, its persisted day, and the recovery's end line

**Goal:** cut what a server restart costs the delegation lane. Option D of the design note
[Delegation journal volume](../specs/2026-12-17-delegation-journal-volume-design.md) is built here, with two companions that change no
contract.

**What was measured.** On the server box (2026-12-17), every restart re-planned a compaction. The plan read the whole carried file and
the whole journal (1.1 to 1.5 GB) before it could answer `below-share`. That took 578 to 616 seconds, during which the delegation lane's
passes queued behind it and were cut at their 45-second budget. The once-a-day latch lived in process memory, so twelve restarts on
2026-12-15 made eleven such plans that day. The boot recovery before it took about 20 minutes. That figure was inferred from the gap to
the lane's first pass, because no line marked the recovery's end.

**Architecture:**

- **The pre-check (D-9879).** It is pure L1, in `delegation-compaction.ts`, beside the planner. Both share one definition of which
  records are at or below the cut point (`DelegationCutPrefix`). The applier (`delegation-durability.ts`, L3) runs the pre-check first,
  inside the same `compact-plan` edge. It reads the carried file for its size and line count, then the journal's size and last byte,
  then the journal's prefix up to the cut point, where it stops. The full planner runs only when the bound cannot decide.
- **The persisted day (D-9880).** One small file of the applier's beside the journal holds the day. The lane (`watch.ts`, L4) reads it
  once per process and writes it each time it spends a day.
- **The recovery's end line (D-9881).** The applier writes one server log line at the end of every recovery.

**What stays the same:** the journal, the carried file, the checkpoint, recovery, the snapshot and the restore. No record or checkpoint
field changes, and the cut is the same cut on the same day.

## Tasks

- [x] **Pin the equivalence.** `server/test/delegation-compaction-bound.test.ts` feeds the pre-check and the full planner the same
  records. The fixtures cover an empty journal, nothing before the floor, a prefix under, exactly at and over the minimum share, a
  journal entirely before the floor, an anchor-limited cut, and carrying that pulls a large prefix under the share. On every fixture
  the pre-check either answers what the planner answers or defers. When the planner cuts, the bound's prefix is the planner's cut.
- [x] **Build the pre-check.** Add `DelegationCutPrefix` and `DelegationCompactionBounder` to the planner's module, and
  `boundCompactionLocked` to the applier. The outcome gains a `bounded` kind, and the lane logs it as a bound.
- [x] **Persist the day.** Add `DELEGATION_COMPACTION_DAY_FILE`, `readCompactionDay` and `recordCompactionDay` to the applier, and make
  the lane read the file once per process.
- [x] **Add the recovery's end line.** `recover` becomes a measured wrapper around the extracted body `recoverLocked`.
- [x] **Update the guards that census the applier's file acts and warn lines.** These are `delegation-wave3.integration.test.ts`'s
  closed list, `delegation-recovery.test.ts`'s rename census and three warn-line rows, and the skip rows of the two compaction suites.
  Each now names the new act or line.

## Deviations found

- **D-9879** (compaction-pre-check-bound): the planner's net share is its cut bytes less the bytes it carries out of the journal, and its
  cut bytes are the offset of the first journal record past the cut point. A prefix under `DELEGATION_COMPACTION_MIN_SHARE` of the
  journal therefore can never be worthwhile, and no prefix at all is `nothing-to-cut`.
  - **The step.** The pre-check decides both cases from the prefix alone, before the planner reads anything.
  - **Where it differs from the planner, by design.** It does not read past the prefix, so it does not validate there. A corrupt record
    past the prefix, which made the full plan fail with a warned compaction failure, is now not seen by a skip. Recovery remains the
    reader that refuses it.
  - **What it gains.** Reading only the prefix, which is not the retained set's contract, is the legitimately different reason the step
    does not go through `readDelegationRetainedRecords`. The prefix is one to three days of a ten-day journal on the server box's days
    without a cut.
  - **Its cost.** On a cut day the prefix is read twice, by the pre-check and again by the plan.
- **D-9880** (compaction-day-persisted): the once-a-day latch was process memory, so every restart planned again.
  - **The home.** The checkpoint was the first home considered, and it was rejected. Its decoder refuses any key it does not know
    (`readCheckpoint`'s closed key list), so an older build that a rollback flips back to would refuse a checkpoint carrying the day,
    and its lane would stay `reconstructing`. A journal entry fails the same way under the older grammar. A `coord.db` table needs a
    migration for one number.
  - **The file.** The day is kept in its own file beside the journal, `delegation-compaction-day.txt`. It holds one day number and a
    LF, and is written as a temp renamed over it. `DelegationDurability.recordCompactionDay` is its one writer, and the lane's first
    attempt in a process is its one reader.
  - **Why it is not authority.** No recovery, snapshot or restore reads the file, and an older build ignores it. A lost, unreadable or
    unwritten file costs one more plan, with a warning for the last two.
- **D-9881** (recovery-end-line): recovery logged only its failures, so the boot recovery's length could only be inferred. Every
  recovery now ends with one line: `ccrc-server: delegation recovery ended in <ms> ms: ready|failed at <phase>: <code>; <n> records
  read, <m> replayed`.
  - **What it does not change.** Recovery still reads the whole retained set at boot. That is the design (spec §5.7 and the recovery
    phases `journal-validate` and `identity-evidence`): the checkpoint does not encode the fold's pending Bash calls, its identity
    candidates or the event-ID index. Loading the checkpoint and replaying only the tail would change that contract, so it is option E
    of the design note and is not built here.
