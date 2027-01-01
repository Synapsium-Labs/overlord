# A restart ends only the conversation that was checked

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670), host half · Related: [Fair renewal checks](2026-12-26-renewal-checks-design.md)

## In short

The server checks which conversation a session runs, then asks the host to restart it. The host ends whatever conversation the registry names by then. This change lets the caller name the conversation it checked. The host compares that name with the registry and with the live process, under a lock that every writer of the name takes, and refuses before it touches anything if they differ.

A fresh restart then keeps answering for that name to its last word. It reports success, or puts the old conversation back, only while the registry still names the conversation it started. Otherwise it writes nothing more and says so, with an exit of its own.

It covers `ccd/ccd` only. Nothing sends the new flag yet, and live renewal stays off. The server half follows #6019.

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
| `_sync_uuid` reads the operator's `/model` and `/effort` choices just before it writes. That reader took 0.02 s on a 106 MB transcript with no such command in it. | Run |

## 2. Decisions

### a. The flag

`ccd hibernate --roll [--fresh] --expect-uuid <uuid> <id>`. It is a mode of the roll, like `--fresh`; without `--roll` it gets the usage line, because a plain hibernate of a sleeping row answers "already hibernated" with no process to compare.

The expected id must equal both the registry's `uuid` and the `sessionId` in the live process's own record (`<config>/sessions/<pane pid>.json`). A record that says its conversation moved to a background job (`parkedJobId`) does not hold that id, so it counts as different.

Each refusal exits 3 as `ccd: session-busy: <word> — …; nothing was touched`. There are three words because a caller should act differently on each:

| Word | Meaning |
|---|---|
| `other-conversation` | Both ids were read, and one is not the expected one. |
| `conversation-unread` | The expected, registry or live id is missing, unreadable or malformed. |
| `conversation-locked` | The lock was not obtained: held too long, unusable, or the box has no `flock`. |

Today's server reads an unlisted word as `unrecognised`, which ends the renewal and never retries. That is safe until the server half lists them. A flag with no value at all gets the usage line, exit 1, as every other flag does.

### b. The lock

One new file per session, `$REG/.conv-<id>.lock`, taken with `flock`.

The existing locks do not fit. The hook takes the compaction lock during a session's own stop, and the wake takes it again. The reap lock is refused, not waited for, so a supervisor tick would make reaps fail. The pull-request and dependency locks guard other facts.

One new function, `_conv_name <id> <new> <wait> <was>`, becomes the only code that writes the name. It takes the lock and writes only if the registry still holds `<was>`, the id the caller decided on. That comparison matters as much as the lock: otherwise a writer that waited would put its old answer over the new conversation.

| Who | How it waits | If it cannot write |
|---|---|---|
| The guarded restart | Up to 5 s | Refuses, `conversation-locked` |
| The supervisor tick: `_sync_uuid`, `_follow_continued_in`, `_ci_bg_follow` | Never waits | Skips, keeps what it knew, tries again on the next tick (5 s) |
| A spawn (`_ci_resume_follow`) | Up to 20 s | No lock, or a failed write: warns and resumes the id it found, as today. The registry names a newer conversation: reads it again and follows that one, so the spawn starts what the registry names |
| `cmd_start`, `cmd_ws_add` | Up to 20 s | An existing row keeps its name. A new row has none, and the spawn refuses it as incomplete, as today |
| The fresh restart's own writes, and its last answer | Uses the lock it holds, or waits up to 20 s | Writes nothing more, and answers as section e says |

**Held twice.** First from just before the turn marker is read until the new id is written, so it covers the account pick, the comparison, the journal row, the stop and the kill. Then from the end of the wake until the restart exits. It is released in between, because a spawn that resumes a conversation takes it. The compactions lock is never held by the restart at all, so the spawn always gets it and the new session keeps its generation.

**No deadlock.** The tick never waits, so stopping the unit, in the act or in a put-back, never waits on a supervisor that waits on us. The restart waits for no other lock while it holds this one, in either hold. The release is an explicit unlock, so a child that inherited the descriptor cannot keep it; if `ccd` is killed, the kernel frees it when its short-lived children exit.

**A box without `flock`:** writers work as today, and the guarded restart refuses.

Old lock files go with the other per-session locks: `ccd reg-lock-prune` and the end of a reap each gain this name.

### c. The last comparison

It is the line directly before the journal row, after the account pick and inside the lock. A refusal there leaves the pane, the unit, the journal, the markers and the registry as they were. One comparison is enough for the registry: no writer could change it since the lock was taken.

The live id is not read a second time before the stop. About 200 ms pass between the comparison and the unit's stop, and they are spent on the journal row, the operator's kept choices and the sleep marker. The read itself is cheap. But a refusal at that point would leave a journalled stop that did not happen, and the journal row must come first: it is what tells the server that the stop was deliberate.

### d. The new conversation

With `--fresh`, the new id is written over the expected id and only over it, still under the same lock. If the registry names anything else by then, nothing is written, no wake is tried, and the answer is section e's. The existing receipt then proves that the spawn was of that new id.

### e. The last answer

After the wake, and before any other write, the restart takes the lock again and asks one question: does the registry still name this restart's conversation? That is the new id. It is the old id if the new one was never written, or if a guarded plain `--roll` resumed the checked conversation.

| Registry | Wake | Receipt | Answer |
|---|---|---|---|
| Names it | Answered 0 | `used <new id>` | Success, `rolled`, exit 0 |
| Names it | Answered 0 | Anything else | Old id and account back, exit 7, as today |
| Names it | Failed | Any | Back to sleep with the old id and account, exit 4 or 5, as today |
| Names another, does not read, or its lock cannot be taken | Any | Any | Nothing more is written or stopped. The next table gives the answer |

| Called | Exit | Line | Meaning for the caller |
|---|---|---|---|
| With `--expect-uuid` | **8** | `ccd: roll-name-unowned — …` | The old conversation has ended, and where the session stands is not known. Never try again. |
| Without it | 5 | `ccd: roll-wake-unrestored — …` | As today: it may be neither running nor asleep; check it. |

Both write a `failed` journal row with the word `roll-name-unowned`, and a line in `swap.log`. Neither says that anything was put back.

The id, the account, `.fresh`, `.woke` and `.hibernated` stay as they stand, and neither the unit nor the pane is stopped: by then they may belong to the newer conversation. A left-over `.fresh` is harmless. The next spawn uses it only if it equals the id the registry names, and otherwise removes it and says so, as it does today with any stale marker.

**How today's server reads each exit**, in `ccdSessionHost.ts` and `renewAnswerEvent` in `renewalFeed.ts`. The server half must add the last row:

| Exit | Server's word | What it does |
|---|---|---|
| 3 | `refused` | Waits if the reason passes when idle; otherwise the renewal stops before the restart |
| 4 | `wake-failed` | Gives up, and says the old conversation is asleep |
| 5, 7 | `wake-unrestored`, `unproven` | Failed after the end; may try again |
| 6 | `kill-failed` | Failed before the end |
| 8 | None: `unreachable`, as any unknown exit | Failed after the end; **may try again**, which is wrong for this answer |

So exit 8 is returned only to a caller that passed the flag, and today's server never does. Without the flag, drift gives exit 5, and today's server may try again after that too. **Both halves must therefore be merged before any live renewal.**

### f. Without the flag

A roll without the flag does not compare identities and takes no lock before its stop. Section e is a fault in today's verb, so it applies to every `--roll --fresh`. A plain `--roll` without the flag writes no name, so its answers do not change. Everything else stays as it is.

### g. The capability word

`ccd caps` prints `hibernate-expect-uuid-v1`. It covers the flag **and** exit 8: a server that sends the flag must know that answer. The server half must refuse to restart through a host that lacks the word, because an older `ccd` rejects the flag with the usage line. The word says the code is there; a box with no `flock` still refuses at the act.

### h. What the caller must send

The caller must send the conversation its renewal **began** with. It must never read the id from the registry at the moment of the call: after a drift the registry names the replacement, so a second try would pass every check here and end that one. This was seen on `main` without the flag: an exit 5 followed by a second try acted on the replacement conversation and was reported as started. The form without the flag is not a fallback for a live restart. The server half enforces both rules.

## 3. What stays open

- **The live process can change its own id.** `/clear` happens inside Claude Code, without ccd. Before the comparison it is caught, even while the registry still lags. Between the comparison and the kill it is not caught, and that newer conversation is ended. In the fixture this window is about 0.3 s, plus up to 10 s when the graceful stop is live. Its transcript stays on disk, and no attached terminal can cause it, because an attached terminal already refuses. Closing it needs Claude Code's cooperation.
- **A plain `--roll`** resumes whatever the registry names when it wakes. If a `/clear` fell in that window and the tick recorded it after release, the newer conversation is the one resumed.
- **Removing a session** deletes the name without this lock. A removal before the comparison refuses the restart. One after it can still race, as today.
- **A hand edit** of the registry takes no lock.
- **A supervisor started before the update** still runs the old code, which takes no lock. `ccrc update` and `deploy.sh` restart every supervisor, but that step can be refused or can fail, and no registry field says which code a supervisor runs. So one can remain. The restart itself stops that supervisor before it writes the new id, so after the stop no old code runs for the session. Before the stop, an old tick can still record a move that the live process made itself, which is the `/clear` case above. The write of the new id then finds another name and gives section e's answer, so the change is never overwritten or reported as success. The server half can also see the risk: the node's update report carries the sweep's own word, and anything but `ok` means that supervisors may be old.

## 4. Size and overlap

- **Growth:** 60 net code lines in `ccd/ccd`, against a limit of 40. The waiver is D-10089, defined in the [plan](../plans/2027-01-01-restart-host-identity-guard.md).
- **Existing tests:** no existing behaviour case changed. Three inventories gained a row: the capability words, and two lists of journal words. One case in `ccd-tick-budget`, which compares the fake tmux with a real one, fails the same way on a clean `main` on the test box.
- **PR #2907** changes `ccd/ccd` in one place, the library loader near line 48805. This change does not touch that part and adds no library.

## 5. Promise coverage

No existing requirement says this. RNCK-7 (lose nothing when a session is renewed) is the nearest, but it is about what survives a renewal, not which conversation is ended. Nothing calls the flag yet, so the host half changes no behaviour a person can see. The requirement comes with the server half. No ID is allocated here.

## 6. Tests

All in fixture homes, in `server/test/ccd-hibernate-expect-uuid.test.ts`.

- The reproduction, once as a coordinator and once as an Overlord; and the same swap without the flag, which keeps today's result.
- The registry or live id swapped at each step before the comparison: refused, nothing touched.
- The real `_sync_uuid`, in its own process, at each step from the comparison to the kill: it writes nothing, and the restart is of the checked conversation.
- The lock held, unusable, and with no `flock`; each writer skipping or waiting, then writing.
- The expected, registry and live ids missing, malformed and different.
- The name changed after a true receipt, with the real wake and spawn, with and without a supervisor: never success, one launch of the minted id, and its generation kept. The name changed just before the new id is written, and changed, removed or locked with no receipt and after a failed wake: nothing put back. Each answers 8 with the flag and 5 without it. The unchanged controls keep 0, 7 and 4 both ways.
- A spawn that loses the comparison starts the newer conversation.
- A tick during the success answer and during a put-back: it writes nothing.
- Controls: an unchanged conversation restarts once; `--expect-uuid` without `--roll`; a roll without the flag.
- Faults: removing the comparison, and making any one writer skip the lock, each turn a case red. A census holds `_conv_name` as the only line that writes the name.