# Delegation journal volume

**Spec** · 2026-12-17 · Status: Ruled 2026-12-17 (C built; A, B and E folded into one direction for the next broker wave, §6) · Owner: delegation broker · Related: [Delegation broker design](2026-10-04-delegation-broker-design.md) (§5.3 evidence capture, §5.7 retention and compaction)

## In short

The delegation journal (`~/.ccrc/delegation-events.log`) does not grow without bound. The daily compaction runs and works: it keeps the journal at ten days of evidence, as the broker design says. But ten days of evidence is about 1.1 to 1.5 GB on a fleet of this size, and the size has a cost:

- every `ccrc update` backup copies the file;
- every server restart replays all of it;
- every restart also plans a compaction again, which reads the whole file.

From each restart until the compaction has been planned, the delegation lane is not ready for about half an hour.

Almost all of the volume is Bash evidence. One cause is a trigger that matches far more than it was meant to: the hook adds a worktree listing to every Bash command whose text contains `worktree`. Every ccd workspace lives under `~/worktrees/`, so any command that names its own path matches. Narrowing that trigger, and changing what a Bash call without a listing records, both change the evidence contract in §5.3 of the broker design. Both need the operator's ruling, so this note does not build them. A third fix changes no contract and can be built now: stop a restart from planning a compaction that cannot cut anything.

## 1. What was measured

These measurements are from the server box on 2026-12-17, read-only.

**Size over time.** The journal was 1,091 MB in 790,411 records, just after that day's compaction. The carried file was 18.6 MB and the checkpoint 34.6 MB. Since 2026-11-14, every compaction has cut 390 to 640 MB, which is three to four days of records. Each cut was limited by the retention floor, not by the checkpoint anchor. Between cuts, the log reports skips (`below-share`) whose share rises from about 6% to 25%. After the cut on 2026-12-17, the oldest retained record was accepted on 2026-12-07. The write rate is steady at about 130 to 150 MB a day (95,000 to 100,000 records), and it has not grown since November.

**What the volume is made of** (the newest 200 MB, about 34 hours):

| Records | Count | MB | Share | Mean bytes |
|---|---:|---:|---:|---:|
| Bash PreToolUse and PostToolUse with a listing | 49,588 | 110.9 | 55% | 2,236 |
| Bash PreToolUse and PostToolUse without a listing | 72,694 | 76.1 | 38% | 1,047 |
| Everything else (Subagent, Agent, Workflow, SessionStart, UserPromptSubmit) | 11,935 | 13.0 | 7% | about 1,090 |

- **The listing.** A listing averages 1,244 bytes (median 104 names, at most 119), so the listing field alone is 31% of the journal. All other fields of a record are about 1 KB: the record's digests and IDs, the transcript path, the working directory and the session IDs.
- **What the listing pairs showed.** Of 24,617 complete pairs that carried a listing, 24,097 (98%) had the same listing before and after, and 520 (2%) differed. A pair can differ because of any session's work in the same repository, not only the caller's own.
- **The working directory.** Every Bash record in the sample has a working directory under a path containing `worktree`, and 42% of Bash calls carry a listing. Command text is never recorded, so the cause cannot be proved from the journal. The likely cause: the workspace root is `~/worktrees` (`WORKTREES_ROOT` in `ccd/ccd`), and commands name their own absolute paths.

**What it costs.**

- **The daily cut.** The cut took 784 seconds on 2026-12-17 and 797 seconds on 2026-12-14. Passes queued behind it are cut at their 45-second budget.
- **A compaction that cuts nothing.** A skip costs about as much: 578 to 616 seconds, because the planner reads the whole carried file and journal before it decides `below-share`. The once-a-day latch is kept in process memory (`lastCompactDay` in `server/src/watch.ts`), so every restart plans again. There were twelve restarts on 2026-12-15, and the log shows eleven skip lines that day.
- **Boot.** From the start of the service to the lane's first pass took about 20 minutes at each of three restarts on 2026-12-16. That is the boot recovery, which reads and folds every retained record (`recoverDelegationFromFiles`). The figure is inferred from the gap; no log line marks the end of recovery. The compaction plan then adds about 10 minutes. In four days, 1,119 lane passes were cut at their budget.
- **Every pass.** Each pass also encodes the 34.6 MB checkpoint. The median flush is 2.7 seconds and the median blocking CPU 5.2 seconds. This cost depends on the checkpoint's rows, not on the journal's size. It is listed here so it is not mistaken for the journal's cost.

## 2. Why nothing is broken, and why it is still too big

- **Compaction works as designed.** It runs every UTC day from the first ready pass (D-7022) and cuts through S = min(F - 1, applied - 1). It cuts only when the net cut is at least 25% of the journal (`DELEGATION_COMPACTION_MIN_SHARE`).
- **The size has a steady band.** It is ten days of records, plus up to the 25% that accumulates before a cut is worthwhile. At today's rate, that is about 1.1 to 1.5 GB.
- **The file never shrinks below that band by itself.** That is the intended behaviour of a ten-day floor.
- **What is too big is the rate.** About 93% of it is Bash evidence, and most of that evidence decides nothing. A zero-delta pair still counts as a listing window: §5.7 of the broker design keeps such pairs as the overlap and loss vetoes for rung 4, so they are read. A pair without a listing opens no activity (D-6267), but correlation reads it as presence evidence for its session, agent and working directory (`noteEvidence` in `server/src/watch.ts`). That reading takes only the first record of each such combination and the latest time.

## 3. Options

### A. Narrow the listing trigger (evidence contract, §5.3)

Today the hook's spool parse (`DSP_DEFS` in `ccd/session-hook.sh`) treats a command as a listing trigger when its text contains `worktree` anywhere. Option A matches only `worktree` as a standalone word, the way `git worktree add` spells it. A path segment such as `worktrees/` would no longer match.

- **Saving.** At most the listing field, so up to about 31% of the journal. The records stay, but each is about 1 KB smaller.
- **Risk.** A listing window is negative evidence. A path-mentioning command that started a script which ran `git worktree add` is windowed today by accident, and it would no longer be. That window today can veto another session's rung-4 link. Without it, such a link could be made. The broker design already says a creation without a window is possible ("the text is a trigger, never authority"), so the vetoes cannot rely on full coverage. Whether removing accidental windows weakens the rung-4 argument is the question the review must answer before this is built.

### B. Record less for a Bash call without a listing (evidence contract, §5.3, and correlation)

Bash pairs without a listing are 38% of the journal, and after option A they would be most of it. Correlation keeps one event for each combination of session, incarnation, agent and working directory, and later records only move that combination's latest time forward. Option B has the hook record such a call only when its combination is new in the hour's spool bucket. It would also need a way to keep the latest time moving, such as a short presence line once a minute.

- **Saving.** Most of the 38%.
- **Risk.** Option B also removes records that age a pending PreToolUse (`DELEGATION_BASH_PENDING_MS`), and records that K5 carries around a raw lease's call. Both are fold semantics, so a replay of old journals and a replay of new ones must agree on them. This option needs its own design and review, and is the largest saving.

### C. Shorten the retention floor from 10 days to 9 (§5.7)

The lane's evidence horizon is 192 hours plus the 20-minute margin, which is 8.01 days. Nine days still exceeds it by almost 24 hours.

- **Saving.** About 10%.
- **What changes.** The constant `DELEGATION_RETENTION_FLOOR_MS` and one sentence of the broker design.
- **Risk.** Low, but it is the operator's own number (D-7000), so it is the operator's call.

### D. Stop a restart from planning a compaction that cannot cut anything (no contract change)

The cut can never exceed the bytes of the journal records accepted before the floor. The cut point S is at most F - 1, and carrying only lowers the net share. A first scan can therefore stop at the first record inside the floor. When that prefix is under 25% of the journal, the scan answers `below-share` without running the planner. Just after a cut, the prefix is close to empty, so a restart pays almost nothing.

- **The outcome is unchanged.** The same days cut, and the same cuts happen. Only the skip line's diagnostic would report the bound instead of the planned share.
- **It needs no ruling.** It is an optimisation of an existing decision. It changes no journal record, no checkpoint and no recovery.
- **Saving.** About 10 of the roughly 30 minutes the lane is unavailable after each restart, and 10 minutes a day of blocked passes on days without a cut.

### E. Recover from the checkpoint and replay only the tail (checkpoint and recovery contract, §5.7)

Boot recovery reads every retained record, about 20 minutes on the server box. It does so by design, not by fault. The recovery phases `journal-validate` and `identity-evidence` verify the whole chain and fold all retained evidence, including the records before the applied position. The fold keeps state that the checkpoint never encodes:

- the pending Bash calls and their ageing;
- the identity candidates;
- the Workflow launch index;
- the event-ID index that deduplicates ingestion.

Recovery rebuilds all of these from the retained journal (`DelegationRecovery`).

Option E would encode that state in the checkpoint, or in a second file written with it, and replay only the records after the applied position.

- **Saving.** Most of the 20 minutes.
- **Risk.**
  - The checkpoint's decoder refuses unknown keys, so a new field is a rollback boundary.
  - Chain verification of the retained prefix would move from every boot to the compaction or a slower check.
  - The equivalence test must show that a recovery from the checkpoint plus the tail equals a recovery from the full retained set, for every carry rule.
- **What it needs.** It changes the authority contract, so it needs its own design and the operator's ruling. It is not built.

**Out of scope here:** the per-pass checkpoint encode, which needs its own design.

## 4. Recommendation

1. **Build D now.** It is small, it changes no contract, and it is pinned by a test that compares its decision with the full planner's on the same fixtures. It is built in #5178, together with a persisted once-a-day latch and a line that marks the end of each recovery, so boot recovery is measured rather than inferred.
2. **Rule on C.** It is ten percent for one constant.
3. **Rule on A**, after a design review of the rung-4 veto question in option A. A and C together take about 40% off the journal. Every reader shares that saving: the boot replay, the daily compaction, and each update's backup.
4. **Take B and E into the next delegation broker wave's design.** B is the largest saving to the journal, and E to boot time; both are the deepest changes.

## 5. What happens to today's file

The existing file needs no operator act, and nothing on the box should be truncated or moved by hand:

- With none of these options, the file stays in its 1.1 to 1.5 GB band at the current rate.
- With A, B or C deployed, records written afterwards are smaller or fewer. The older records leave through the existing daily cut, so the file settles into its smaller band within ten days, or nine under C.

The journal is authority. A file truncated by hand is a recovery failure, not a saving.

## 6. The operator's ruling (2026-12-17)

**Measured first.** #5178's recovery line now times boot recovery directly. At the server restart of 2026-12-17 08:30 it read
817,763 records in 427 seconds, about 7 minutes. That is well under the 20 minutes §1 inferred from the gap between log lines. The
server started 37 times between 2026-12-10 and 2026-12-17, mostly for update rollouts. Fleet sessions run through a restart; only the
delegation lane waits, and the hook's spool keeps every event for it.

**Built: C** (D-9899). The retention floor is 9 days (`DELEGATION_RETENTION_FLOOR_MS`), and §5.7 of the broker design says so. The
existing file settles into its smaller band through the daily cut, with no act on the box.

**Not built as separate patches: A, B and E.** At 7 minutes a restart, none of them pays for its review on its own. They are three
parts of one better shape, which the next delegation broker wave designs as a whole:

- **Structure from git, on demand.** Git already knows which worktrees exist and on which branch. The lane reads that when it needs it,
  instead of the hook attaching a worktree listing to commands (A, taken further).
- **Record only the moments git cannot answer.** What git cannot say is who created a worktree, so the hook still records the creating
  call and its session, agent and directory. Ordinary shell calls stop being journalled one by one (B, taken further).
- **Keep the derived graph.** The session, agent and worktree relationships the fold builds are saved with the checkpoint, so a
  restart reads the graph and the journal's tail instead of replaying everything (E).

That design has to answer what A, B and E each left open: whether the rung-4 overlap and loss vetoes survive without per-command
listings; how pending calls age without per-call records; and how a graph saved by one build is read, or refused, by the next.

**Revisit trigger.** If the recovery line passes about 15 minutes, the graph design moves ahead of the broker wave's other work.

