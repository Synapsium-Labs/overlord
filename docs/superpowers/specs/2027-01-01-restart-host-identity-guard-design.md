# A restart ends only the conversation that was checked

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670), [host half #6032](https://github.com/Synapsium-Labs/overlord/issues/6032) · [Plan](../plans/2027-01-01-restart-host-identity-guard.md) · Related: [Fair renewal checks](2026-12-26-renewal-checks-design.md)

## In short

The server checks which conversation a session runs, then asks the host to restart it. The host ends whatever conversation the registry names by then. This change lets the caller name the conversation it checked. The host compares that name with the registry and with the live process, under a lock that every writer of the name takes, and refuses before it touches anything if they differ.

A fresh restart then keeps answering for that name to its last word. It reports success, or says that the old name is back, only after it has read the registry and seen it. Otherwise it writes nothing more and says so, with an exit of its own.

It covers `ccd/ccd` only. Nothing sends the new flag yet, and live renewal stays off. The server half is a separate change. **Both halves must be on `main` before any live renewal.**

## 1. What was measured

Read and run on `main` at `e4b66de96a`, in fixture homes.

| Fact | How it was established |
|---|---|
| With the registry id swapped inside the `session_attached` answer, `cmd_hibernate --roll --fresh` still returns 0. It logs `fresh start, uuid <replacement> -> <new>`, so the replacement was ended and the checked conversation was not. | Run |
| From the start of the re-measure to `kill-session` takes about 0.36 s with a stubbed tmux. The live graceful stop can add up to 10 s (`GRACEFUL_STOP_TERM_WAIT_S`). | Run; code |
| Nine lines of `ccd/ccd` write the name, in seven functions: `cmd_ws_add`, `cmd_start`, `_follow_continued_in`, `_ci_bg_follow`, `_ci_resume_follow`, `_sync_uuid` and `cmd_hibernate` (three lines: the new id, and two that put the old one back). No library, hook, agent or server code writes it. | Search of `ccd/`, `agent/src` and `server/src` |
| After a true receipt, a name changed before the restart answers is still reported as success: exit 0 and `rolled`, with and without a supervisor, with one launch of the minted id. | Run |
| With no receipt (exit 7) and after a failed wake (exit 4), the old id is written over a newer name. | Run |
| None of them takes a lock, and each decides on an id it read earlier. | Code |
| While the restart would hold the lock, the only other lock it can reach is the journal's rotation lock, which is `flock -n` and never waits. | A call-graph walk over `ccd/ccd` and `ccd/lib` |
| All 26 live session records on a working host, from eight builds (2.1.339 to 2.1.358), carry a `procStart` that is a JSON string equal to field 22 of `/proc/<pid>/stat`. All 26 are interactive sessions. No background record was live, so nothing is measured about those. None equals what `ps -o lstart=` prints, which is the only form `ccd` compares a record with today. So a comparison with `ps` alone would refuse every one of these sessions. | Read on live records |
| `_sync_uuid` reads the operator's `/model` and `/effort` choices just before it writes. That reader took 0.02 s on a 106 MB transcript with no such command in it. | Run |

A first implementation added the lock and the comparison. Its review reproduced four more faults. Each has a rule in section 2:

| Fault in the first implementation | Rule |
|---|---|
| A delayed tick puts an old name back. `_sync_uuid` and `_ci_bg_follow` read their source first and the registry after it, so a name that changed in between looked like the one they had decided on. | b, "Read the name first" |
| The write that puts the old name back fails, the minted name stays, and the restart still exits 7 or 4. Both say that the old name is back. | e, "A put-back is proven" |
| A live record with another process's pid, with an old `procStart`, or without its final brace is accepted, and the session is stopped. | c, "The live record" |
| `ccd ws-add` is refused the lock after it made the worktree and the branch. The next try finds the slug in use, there is no registry row, and nothing starts. | b, "Lock first, then create" |
| The write of a new name fails after the worktree, the branch or the row was made. Nothing reads the failure, and the next try is blocked in the same way. | b, "A failed write is undone" |

## 2. Decisions

### a. The flag

`ccd hibernate --roll [--fresh] --expect-uuid <uuid> <id>`. It is a mode of the roll, like `--fresh`; without `--roll` it gets the usage line, because a plain hibernate of a sleeping row answers "already hibernated" with no process to compare.

The expected id must equal both the registry's `uuid` and the `sessionId` in the live process's own record (`<config>/sessions/<pane pid>.json`), which must pass section c. A record that says its conversation moved to a background job (`parkedJobId`) does not hold that id, so it counts as different.

Each refusal exits 3 as `ccd: session-busy: <word> — …; nothing was touched`. There are three words because a caller should act differently on each:

| Word | Meaning |
|---|---|
| `other-conversation` | Both ids were read, and one is not the expected one. |
| `conversation-unread` | The expected, registry or live id is missing, unreadable or malformed, or the live record cannot be shown to be the running process's own. |
| `conversation-locked` | The lock does not protect the name: it was held too long, it is unusable, the box has no `flock`, or the session's supervisor is not shown to take it. |

The test that reads `ccd`'s refusal words from its source, `server/test/continuity-owed-check.test.ts`, gains all three with the host change. Two of them leave `ccd` through `CONV_WORD`, so its scan reads that name as well as the words written out in the call. Each word then runs as a case for both roles, an Overlord and an ordinary session: the renewal stops, and the session is left as it was. These are additions: every old assertion stays, and only the number of cases it counts grows.

Only a caller that passes the flag can get these words, so today's server never does. It would read one as `unrecognised`, which ends a renewal and never retries it. The server half gives each a name.

A flag with no value at all gets the usage line, exit 1, as every other flag does.

### b. The lock, and the one writer

One new file per session, `$REG/.conv-<id>.lock`, taken with `flock`.

The existing locks do not fit. The hook takes the compaction lock during a session's own stop, and the wake takes it again. The reap lock is refused, not waited for, so a supervisor tick would make reaps fail. The pull-request and dependency locks guard other facts.

One new function, `_conv_name`, becomes the only code that writes the name. Its caller gives it the new id, the id it decided on, and a check of its source. Under the lock, directly before the write, it asks two things: does the registry still hold the id the caller decided on, and does the source still say the same? If either answer is no, or cannot be read, it writes nothing.

**Read the name first.** A caller reads the registry's name before it reads its source. In the other order, a name that changes between the two reads looks like the one the caller decided on, and the comparison passes. Every caller, and what it checks again:

| Caller | Source, read after the name | Checked again under the lock |
|---|---|---|
| `_sync_uuid` | The pane's pid and its live record | The pane still runs a process whose record names the same id and no background job. Asked before the operator's choices are kept, and again directly before the write |
| `_ci_bg_follow` | The background worker's record | The same worker's record still names the same job and id |
| `_follow_continued_in` | The transcript's `continued-in` record. It may have been read on an earlier tick | The end of the transcript, from which the successor was read, is read again and is the same byte for byte. Its size and time prove nothing: another successor can be written with the same length in the same second |
| `_ci_resume_follow` | The whole chain of `continued-in` records | The chain still ends on the same id |
| `cmd_start`, `cmd_ws_add` | None: the id was minted by this call | Only the name, which must still be empty |
| `cmd_hibernate` | None: the new id was minted, and the old one is the id this restart ended | Only the name |

**The pending hop.** A transcript can name a successor that is not written yet. The tick then remembers it with the end of the transcript that named it, and hops once it appears. **Every** hop compares that end with the transcript again, byte for byte and under the lock, also on the tick that first reads the successor. If it differs or cannot be read, the tick writes no name and drops what it remembered: the pending hop, and the note that this transcript was already read (`_CI_DONE`). Without the second part, a transcript with the same size and time would never be read again. The next tick starts again from the transcript.

The second check costs nothing on a quiet tick. It runs only when there is a name to write, or when a transcript that has changed is read.

**Lock first, then create.** A command that makes something for a new name takes the lock before it makes anything, and holds it until the name is written. A refusal then leaves nothing behind, and the same command works on the next try.

- `cmd_ws_add` takes it once the slug is chosen and found free, before the worktree and the branch are made. Under the lock it asks again that the slug is free, in the registry and in git. If it is not, it refuses and creates nothing.
- `cmd_start` takes it before the first field of a row that has no name yet. A row that already has a name keeps it, so that start writes no name and needs no lock.

**A failed write is undone.** The name can also fail to be written after the lock was taken: a full disk, or a registry that refuses the write. The command then takes back what this call made, still under the lock, and refuses. The same command works once the cause is gone.

- `cmd_ws_add` removes the registry fields it wrote, then the worktree, then the branch. Git's own removal without force is not safe enough: it deletes ignored files, and with `status.showUntrackedFiles=no` it deletes untracked ones too. So `ccd` first proves all of these, in the way `ccd ws-rm` already reads a worktree:
  - It is the directory this call made: the same device, inode and birth time as directly after it was created, and still a worktree of the same repository.
  - Its `HEAD` and its branch both still point at the commit this call gave them.
  - `git status` with `--untracked-files=all --ignored` was readable, warned of nothing and listed nothing.
- Only then is the worktree removed, still without force, and after it the branch, only while it points at that commit. On any doubt **both** stay, and the message names both and the command that adopts them.
- If the row has meanwhile been given a name by someone else, its fields stay as well.
- The compactions lock, which guards the row's generation, is taken after the worktree is made, today as well. Its refusal says that nothing was created, which is not true. That refusal gets the same undo, and so does a generation that cannot be written.
- The undo covers only the refusals this change adds or changes: the name, the compactions lock and the generation. Three later refusals of `cmd_ws_add` stay as they are, outside this change: the accounts file cannot be read, the named account no longer qualifies, and no account is left. They keep the worktree and the branch on purpose, and name the command that adopts them.
- `cmd_start` removes only the fields that this call added. A row that already had some of them keeps those.

| Who | How it waits | If it cannot write |
|---|---|---|
| The guarded restart | Up to 5 s | Refuses, `conversation-locked` |
| The supervisor tick: `_sync_uuid`, `_follow_continued_in`, `_ci_bg_follow` | Never waits | Skips, keeps what it knew, tries again on the next tick (5 s) |
| A spawn (`_ci_resume_follow`) | Up to 20 s | No lock, or a failed write: warns and resumes the id it found, as today. Another name, or a chain that changed: reads both again and decides from that, so the spawn starts what the registry names |
| `cmd_start` for a row with no name, `cmd_ws_add` | Up to 20 s | Refuses, and says that nothing was created and that the command can be run again. After a failed write: undone, as above |
| The fresh restart's own writes, and its last answer | Uses the lock it holds, or waits up to 20 s | Writes nothing more, and answers as section e says |

**Held twice by the restart.** First from just before the turn marker is read until just before the wake. So it covers the account pick, the comparison, the journal row, the stop, the kill and, with `--fresh`, the write of the new id. A plain `--roll` writes no new id, and its first hold ends at the same place. Then from the end of the wake until the restart exits. It is released in between, because a spawn that resumes a conversation takes it. The compactions lock is never held by the restart at all, so the spawn always gets it and the new session keeps its generation.

**No deadlock.** The tick never waits, so stopping the unit, in the act or in a put-back, never waits on a supervisor that waits on us. The restart waits for no other lock while it holds this one, in either hold. `cmd_ws_add`, and `cmd_start` for a row with no name, take the compactions lock of the same id while they hold this one. That wait has its own limit of 5 s, and a session with no name has no hook or spawn that could hold it. The release is an explicit unlock, so a child that inherited the descriptor cannot keep it; if `ccd` is killed, the kernel frees it when its short-lived children exit.

**A supervisor that does not take the lock.** A supervisor started before the update runs the old code: it writes the name without the lock, and no lock here can stop it. So an updated supervisor is a requirement, and the host checks it.

- Each supervisor records itself when it starts, in `$REG/<id>.supconv`: its pid and that process's start time. Only code that takes the lock writes this file.
- The guarded restart reads it once it holds the lock. The pid must be the **main process of the session's unit, which must be active**, and that process must have the recorded start time. A process that merely still runs is not enough, because the unit may have another supervisor by now.
- Anything else refuses `conversation-locked`, with exit 3, before the stop and with no launch: no file, one that does not read, a unit that is not active or does not answer, another main process, or another start time.
- So a session that is **not supervised when the restart begins** is always refused, because nothing shows who else writes its name. After a rollback the unit has a new main process that wrote no record, and the restart refuses again.

**Before any rollout is called complete, and before any live use**, every supervisor on the host must have been restarted on the new code. The update's own restart step does this. Its report must read `ok`, but that is not proof on its own: with no active unit it reads `ok` too. So before recovery is confirmed, read-only evidence is needed for the session itself:

- its own supervisor started after the update, and runs the fixed executable;
- its pane is the same one as before the update.

Evidence that cannot be read counts as not proven. The check above holds as well, even if the restart step was refused or failed for one session.

**A box without `flock`:** writers work as today, and still make both checks. The guarded restart refuses.

Old lock files go with the other per-session locks: `ccd reg-lock-prune` and the end of a reap each gain this name.

### c. The last comparison

It is the line directly before the journal row, after the account pick and inside the lock. A refusal there leaves the pane, the unit, the journal, the markers and the registry as they were. One comparison is enough for the registry: no writer could change it since the lock was taken.

**The live record.** The file is named after a pid, and a pid is reused. A record is taken as the live process's own only when all of these hold. Anything else refuses `conversation-unread`, before the stop:

- The whole file is one JSON object. A record cut short while it was written does not count.
- Its `pid` is the pane's pid.
- Its `procStart` is a JSON string, and equals that process's start time now. Current Claude Code builds on Linux write the kernel's start ticks, field 22 of `/proc/<pid>/stat`. An earlier build wrote what `ps -o lstart=` prints. Either form is accepted, because either one names exactly one start of that pid. A number, or a value of any other type, is not accepted, even if it is the right number: the host cannot tell what wrote it.
- Its `sessionId` is a well-formed id.

`ccd`'s other readers of these records accept one with no `procStart`, or a process whose start time cannot be read. They ask whether a worker might still be alive, and there "cannot tell" must not read as dead. Here "cannot tell" must not end a conversation, so the two rules differ on purpose.

The live id is not read a second time before the stop. About 200 ms pass between the comparison and the unit's stop, and they are spent on the journal row, the operator's kept choices and the sleep marker. The read itself is cheap. But a refusal at that point would leave a journalled stop that did not happen, and the journal row must come first: it is what tells the server that the stop was deliberate.

### d. The new conversation

With `--fresh`, the new id is written over the expected id and only over it, still under the same lock. If the registry names anything else by then, nothing is written, no wake is tried, and the answer is section e's. The existing receipt then proves that the spawn was of that new id.

### e. The last answer

After the wake, and before any other write, the restart takes the lock again and asks one question: does the registry still name this restart's conversation? That is the new id. It is the old id if the new one was never written, or if a guarded plain `--roll` resumed the checked conversation.

**With `--fresh`**, success needs two things: the receipt `used <new id>`, and a registry that names the new id.

| Registry | Wake | Receipt | Answer |
|---|---|---|---|
| Names the new id | Answered 0 | `used <new id>` | Success, `rolled`, exit 0 |
| Names the new id | Answered 0 | Anything else | Old id and account put back **and proven**: exit 7 |
| Names it | Failed | Any | Back to sleep, with the old id and account put back **and proven**: exit 4 |
| Names it | As in the two rows above | | Any part of the put-back is not proven: the unknown answer below, instead of 7 or 4 |
| Names another, does not read, or its lock cannot be taken | Any | Any | Nothing more is written or stopped: the unknown answer below |

**A plain `--roll`** mints no conversation. It has no receipt, asks for none and claims none. With `--expect-uuid`, success is that the wake answered 0 and the registry still names the expected id. A failed wake is exit 4 once the session is proven back to sleep under that id. Every other case is the unknown answer.

**What each answer allows a guarded caller:**

| Exit | What is proven | What the caller may do |
|---|---|---|
| 4 | The old conversation is back in the registry, and asleep | The renewal ends. No second try |
| 6 | The kill failed: the old pane is still alive, its unit is stopped and the sleep marker is written. Nothing was started | Nothing by itself. A second try is refused `conversation-locked`, because the session has no supervisor now |
| 7 | The registry names the old conversation again. **Not** that it runs | Try again |
| 8 | Nothing: where the session stands is not known | Never try again |

**Why exit 7 allows another try.** Only because of that name: a second call is checked against it from the start, and is refused if the live process runs anything else. Exit 7 says nothing about what runs now, and no caller may report the old conversation as running because of it.

**A put-back is proven.** Exits 4 and 7 are given only after the registry has been read again, still under the lock, and names the old id. The account this restart moved must be back too. If another command has moved the account since, its choice stands, and the exit stays the same. On `main` only the arm of exit 7 checks this. The arm of exit 4, and the attempt made when the session cannot be put back to sleep, write the old account over the newer choice. Both gain the same check. Exit 4 also needs the sleep marker written, the unit stopped and no live pane. A write that reports success is not proof.

**The unknown answer:**

| Called | Exit | Line | Meaning for the caller |
|---|---|---|---|
| With `--expect-uuid` | **8** | `ccd: roll-name-unowned — …` | The old conversation has ended, and where the session stands is not known. Never try again. |
| Without it | 5 | `ccd: roll-wake-unrestored — …` | As today: it may be neither running nor asleep; check it. |

A guarded restart therefore never exits 5. A session that could not be put back to sleep is exit 8 with the flag, and exit 5 without it, as today.

Both write a `failed` journal row with the word `roll-name-unowned`, and a line in `swap.log`, and both name the cause. Neither says that the old name is back.

When the registry names another conversation, the id, the account, `.fresh`, `.woke` and `.hibernated` stay as they stand, and neither the unit nor the pane is stopped: by then they may belong to the newer conversation. A left-over `.fresh` is harmless. The next spawn uses it only if it equals the id the registry names, and otherwise removes it and says so, as it does today with any stale marker.

**How today's server reads each exit**, in `ccdSessionHost.ts` and `renewAnswerEvent` in `renewalFeed.ts`. The server half must add the last row. It must also change what `renewalFeed.ts` says for exit 7: today it reports that the session keeps working on its old conversation, which that exit does not prove.

| Exit | Server's word | What it does |
|---|---|---|
| 3 | `refused` | Waits if the reason passes when idle; otherwise the renewal stops before the restart |
| 4 | `wake-failed` | Gives up, and says the old conversation is asleep. No second try |
| 5 | `wake-unrestored` | Failed after the end; may try again. A guarded call never gets it |
| 6 | `kill-failed` | Failed before the end |
| 7 | `unproven` | Failed after the end; may try again |
| 8 | None: `unreachable`, as any unknown exit | Failed after the end; **may try again**, which is wrong for this answer |

So exit 8 is returned only to a caller that passed the flag, and today's server never does. Without the flag, drift gives exit 5, and today's server may try again after that too. This is why both halves must be on `main` first.

### f. Without the flag

A roll without the flag does not compare identities and takes no lock before its stop. Section e is a fault in today's verb, so it applies to every `--roll --fresh`. A plain `--roll` without the flag writes no name, so its answers do not change. Everything else stays as it is.

### g. The capability word

`ccd caps` prints `hibernate-expect-uuid-v1`. It covers the flag **and** exit 8: a server that sends the flag must know that answer. The server half must refuse to restart through a host that lacks the word, because an older `ccd` rejects the flag with the usage line. The word says that the code is installed. A box with no `flock`, or a session whose supervisor still runs the old code, refuses at the act.

### h. What the caller must send

The caller must send the conversation its renewal **began** with. It must never read the id from the registry at the moment of the call: after a drift the registry names the replacement, so a second try would pass every check here and end that one. This was seen on `main` without the flag: an exit 5 followed by a second try acted on the replacement conversation and was reported as started. The form without the flag is not a fallback for a live restart. The server half enforces both rules.

## 3. What stays open

- **The live process can change its own id.** `/clear` happens inside Claude Code, without ccd. Before the comparison it is caught, even while the registry still lags. Between the comparison and the kill it is not caught, and that newer conversation is ended. In the fixture this window is about 0.3 s, plus up to 10 s when the graceful stop is live. Its transcript stays on disk, and no attached terminal can cause it, because an attached terminal already refuses. Closing it needs Claude Code's cooperation.
- **A writer's source can change just after its second check.** The source is Claude Code's own file, and nothing can lock it. What is left is the time of one file write. The next tick reads the source again.
- **A plain `--roll`** resumes whatever the registry names when it wakes. If a `/clear` fell in that window and the tick recorded it after release, the newer conversation is the one resumed.
- **A file put into a new worktree between the undo's status read and its removal.** Git still refuses a file it lists. An ignored one that appears in that moment would go.
- **Three later refusals of `cmd_ws_add`**, all about the account, still leave the worktree and the branch, with the command that adopts them. That is today's design, and this change does not touch it.
- **Removing a session** deletes the name without this lock. A removal before the comparison refuses the restart. One after it can still race, as today.
- **A hand edit** of the registry takes no lock.
- **Another fault in `ccd`**, which this change leaves alone: `_ci_rec_live`, the check of whether a background worker still runs, compares a record's start time in the older form only. It has its own ticket.

## 4. Size and overlap

- **Growth:** more than the limit of 40 net code lines in `ccd/ccd`. The waiver is D-10089, defined in the [plan](../plans/2027-01-01-restart-host-identity-guard.md). The waiver file carries the exact count of the implementation's final head.
- **Existing tests:** no existing assertion is removed or loosened. The renewal's refusal test gains the three words as cases, and its counts grow with them. The inventories that list capability words, journal words, context rows and dot-named registry files gain an entry each.
- **PR #2907** changes `ccd/ccd` in one place, the library loader. This change does not touch that part and adds no library.

## 5. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: renewal-checks
```

RNCK-7 (lose nothing when a session is renewed) is the nearest requirement, but it is about what survives a renewal, not about which conversation is ended. The slice adds two requirements beside it. A guarded restart ends only the named conversation and answers only what it has proven. A refused or late write never costs a session its name. The server half adds its own.

## 6. Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-restart-named-conversation | An idle session runs the conversation the caller names | The guarded restart runs | That conversation ends, one new conversation starts, and the restart reports success |
| TBD-restart-other-refused | The session moved to another conversation after the caller checked it, in the registry or in the live process | The guarded restart runs | It is refused, and the session, its unit, its journal and its registry entry are unchanged |
| TBD-restart-plain-resumed | An idle session runs the conversation the caller names | The guarded restart runs without `--fresh` | That conversation is woken again, and the restart reports success without a receipt and without claiming one |
| TBD-restart-record-unproven | The live process's record names another process, carries an older start time, carries one that is not a string, has none, or is cut short | The guarded restart runs | It is refused as unread, and nothing is stopped or started |
| TBD-restart-lock-refused | Another process holds the session's conversation lock for longer than the wait | The guarded restart runs | It is refused as locked, and nothing is touched |
| TBD-restart-old-supervisor | The session has no supervisor, or its supervisor was started before the update, or is not shown to be running the updated code | The guarded restart runs | It is refused as locked, and nothing is touched |
| TBD-late-writer-skips | A supervisor tick is delayed while it reads, and the session's name or the tick's source changes meanwhile | The tick goes on | It writes nothing and keeps no operator choice, and the newer name stands |
| TBD-restart-name-moved | The new conversation was started, and the registry then names another one | The restart gives its answer | It reports neither success nor a put-back, changes nothing more, and tells a guarded caller never to try again |
| TBD-restart-put-back-unproven | The new conversation has no receipt, or its wake failed, and the old name, the old account or the sleep cannot be proven back | The restart gives its answer | It does not say that the old name is back, and tells a guarded caller never to try again |
| TBD-restart-back-retry | The new conversation has no receipt, and the old name was read back | The restart gives its answer | It says that the registry names the old conversation again, does not say that it runs, and the caller may try again |
| TBD-restart-back-asleep | The wake failed, and the old name was read back with the session asleep | The restart gives its answer | It says that the old conversation is back and asleep, and the renewal ends with no second try |
| TBD-create-refused-retries | A new workspace, or a new session, is refused because its conversation lock is held | The lock is released and the same command runs again | It succeeds, and the session starts once |
| TBD-create-undone | The name of a new workspace, or of a new session, cannot be written after the rest was made | The command gives its answer | What this call made is gone, nothing it did not make is touched, and the same command succeeds once the cause is gone |

## 7. Tests

All in fixture homes, in `server/test/ccd-hibernate-expect-uuid.test.ts`.

- The reproduction, once as a coordinator and once as an Overlord; and the same swap without the flag, which keeps today's result.
- The registry or live id swapped at each step before the comparison: refused, nothing touched.
- The live record with another pid, and without its final brace: refused, no kill and no launch. Its `procStart` in each of the two forms, current and stale; as a number, current and stale; and absent. Only the two current strings restart.
- The real `_sync_uuid`, in its own process, at each step from the comparison to the kill: it writes nothing, and the restart is of the checked conversation.
- Each writer that has a source: the name changed after the source was read, and the source changed after that. It writes nothing, and `_sync_uuid` keeps no operator choice. The unchanged controls write.
- A hop to one successor is pending, and the transcript is replaced by one of the same length, in the same second, that names another. The first successor then appears: no name is written, and the next ticks follow the other. The same with a transcript that can no longer be read. The controls are an unchanged hop, pending and not.
- A session that was never supervised: exit 3, no launch, nothing touched. The same for a supervisor's record that is absent, unreadable, of a process that is gone, of a pid that now belongs to another process, or of a living process that is not the unit's main one; and for a unit that is not active or does not answer. The control is the record of the active unit's main process. The real `ccd supervise` writes it.
- A plain guarded `--roll`: success with no receipt, and no receipt claimed. A `--fresh` one: no success without its receipt.
- The lock held, unusable, and with no `flock`; each writer skipping or waiting, then writing.
- The expected, registry and live ids missing, malformed and different.
- The name changed after a true receipt, with the real wake and spawn: never success, one launch of the minted id, and its generation kept. The name changed just before the new id is written, and changed, removed or locked with no receipt and after a failed wake: nothing put back. Each answers 8 with the flag and 5 without it. The unchanged controls keep 0, 7 and 4 both ways.
- Only the write that puts the old name back fails, and only the one that puts the account back: with no receipt and after a failed wake, 8 with the flag and 5 without it. A session that cannot be put back to sleep: the same two answers.
- The account moved by another command during the restart, with no receipt, after a failed wake, and when the session cannot be put back to sleep: its choice stands and the exit is the same. The control is an account nobody moved, which goes back.
- A kill that fails: exit 6 and no launch, and a second guarded call is refused `conversation-locked`, with no launch.
- `ws-add` and a new `start` refused on the lock: no worktree, branch or registry row is left. With the lock released, the same command succeeds and the session starts once. A slug taken while `ws-add` waited for the lock: refused, and what took it is untouched.
- The write of the name failing in each of them: this call's worktree, branch and fields are gone, and the same command then succeeds. Kept, with the worktree and the branch both named: an ignored file, an untracked file under `status.showUntrackedFiles=no`, a status that cannot be read, a directory that is not the one this call made, and a branch that moved. A field that stood before is kept too. The control is a clean worktree.
- `ws-add` refused on the compactions lock: the same undo, and the same command succeeds once it is free.
- The refusal words: each of the three as a case of the renewal's own test, for both roles.
- A spawn that loses the comparison starts the newer conversation.
- A tick during the success answer and during a put-back: it writes nothing.
- Controls: an unchanged conversation restarts once; `--expect-uuid` without `--roll`; a roll without the flag.
- Faults: removing each rule, and making any one writer skip the lock or its second check, turns a case red. A census holds `_conv_name` as the only line that writes the name.
