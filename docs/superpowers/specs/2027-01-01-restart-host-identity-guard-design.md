# A restart ends only the conversation that was checked

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670), host half · Related: [Fair renewal checks](2026-12-26-renewal-checks-design.md)

## In short

The server checks which conversation a session runs, then asks the host to restart it. The host ends whatever conversation the registry names by then. This change lets the caller name the conversation it checked. The host compares that name with the registry and with the live process, under a lock that every writer of the name takes, and refuses before it touches anything if they differ.

It covers `ccd/ccd` only. Nothing sends the new flag yet, and live renewal stays off. The server half follows #6019.

## 1. What was measured

Read and run on `main` at `e4b66de96a`, in fixture homes.

| Fact | How it was established |
|---|---|
| With the registry id swapped inside the `session_attached` answer, `cmd_hibernate --roll --fresh` still returns 0. It logs `fresh start, uuid <replacement> -> <new>`, so the replacement was ended and the checked conversation was not. | Run |
| From the start of the re-measure to `kill-session` takes about 0.36 s with a stubbed tmux. The live graceful stop can add up to 10 s (`GRACEFUL_STOP_TERM_WAIT_S`). | Run; code |
| Nine lines of `ccd/ccd` write the name, in seven functions: `cmd_ws_add`, `cmd_start`, `_follow_continued_in`, `_ci_bg_follow`, `_ci_resume_follow`, `_sync_uuid` and `cmd_hibernate` (three lines: the new id, and two that put the old one back). No library, hook, agent or server code writes it. | Search of `ccd/`, `agent/src` and `server/src` |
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
| A spawn (`_ci_resume_follow`) | Up to 20 s | Warns and resumes the id it found, as it does today when the write fails |
| `cmd_start`, `cmd_ws_add` | Up to 20 s | An existing row keeps its name. A new row has none, and the spawn refuses it as incomplete, as today |
| The roll's own writes | Uses the lock it holds, or waits up to 20 s | The new id: the existing failed-wake path, exit 4. Putting the old id back: the log says it was not put back |

**Held from** just before the turn marker is read **until** the new id is written, so it covers the account pick, the comparison, the journal row, the stop and the kill. It is released before the wake, whose spawn needs it.

**No deadlock.** The tick never waits, so stopping the unit never waits on a supervisor that waits on us. The restart waits for no other lock while it holds this one. The release is an explicit unlock, so a child that inherited the descriptor cannot keep it; if `ccd` is killed, the kernel frees it when its short-lived children exit.

**A box without `flock`:** writers work as today, and the guarded restart refuses.

Old lock files go with the other per-session locks: `ccd reg-lock-prune` and the end of a reap each gain this name.

### c. The last comparison

It is the line directly before the journal row, after the account pick and inside the lock. A refusal there leaves the pane, the unit, the journal, the markers and the registry as they were. One comparison is enough: no writer could change the registry since the lock was taken.

### d. The new conversation

With `--fresh`, the new id is written over the expected id and only over it, still under the same lock. If the registry holds anything else, the existing failed-wake path runs. The existing receipt then proves that the spawn was of that new id; without it the answer stays exit 7.

### e. Without the flag

The same checks, order, exit codes and output as today, and no lock during the stop. Its writes of the name go through `_conv_name`, so one rare case differs: if another writer changes the name between the roll's own read and write, the roll now exits 4 and goes back to sleep, where it used to overwrite that change.

### f. The capability word

`ccd caps` prints `hibernate-expect-uuid-v1`. The server half must refuse to restart through a host that lacks it, because an older `ccd` rejects the flag with the usage line. The word says the code is there; a box with no `flock` still refuses at the act.

## 3. What stays open

- **The live process can change its own id.** `/clear` happens inside Claude Code, without ccd. Before the comparison it is caught, even while the registry still lags. Between the comparison and the kill it is not caught, and that newer conversation is ended. In the fixture this window is about 0.3 s, plus up to 10 s when the graceful stop is live. Its transcript stays on disk, and no attached terminal can cause it, because an attached terminal already refuses. Closing it needs Claude Code's cooperation.
- **A plain `--roll`** resumes whatever the registry names when it wakes. If a `/clear` fell in that window and the tick recorded it after release, the newer conversation is the one resumed.
- **Removing a session** deletes the name without this lock. A removal before the comparison refuses the restart. One after it can still race, as today.
- **A hand edit** of the registry takes no lock.

## 4. Size and overlap

- **Growth:** a throwaway prototype, not committed, added **40** net code lines to `ccd/ccd`. The limit is 40, so there is no room left. A review fix that adds a line needs a waiver or a saving elsewhere.
- **Existing tests:** an earlier cut of that prototype (48 lines, same behaviour) ran 14 suites that reach these functions: 702 cases passed and 5 failed. Four want the new word in `ccdCapTokens.ts` and the new functions in `ccd/contexts.tsv`. The fifth, in `ccd-tick-budget`, fails the same way on a clean `main` on the test box.
- **PR #2907** changes `ccd/ccd` in one place, the library loader near line 48805. This change does not touch that part and adds no library.

## 5. Promise coverage

No existing requirement says this. RNCK-7 (lose nothing when a session is renewed) is the nearest, but it is about what survives a renewal, not which conversation is ended. Nothing calls the flag yet, so the host half changes no behaviour a person can see. The proposal is to add the requirement with the server half. No ID is allocated here.

## 6. Tests

All in fixture homes, in `server/test/ccd-hibernate-expect-uuid.test.ts`.

- The reproduction, once as a coordinator and once as an Overlord; and the same swap without the flag, which keeps today's result.
- The registry or live id swapped at each step before the comparison: refused, nothing touched.
- The real `_sync_uuid`, in its own process, at each step from the comparison to the kill: it writes nothing, and the restart is of the checked conversation.
- The lock held, unusable, and with no `flock`; each writer skipping or waiting, then writing.
- The expected, registry and live ids missing, malformed and different.
- Controls: an unchanged conversation restarts once; `--expect-uuid` without `--roll`; a roll without the flag.
- Faults: removing the comparison, and making any one writer skip the lock, each turn a case red. A census holds `_conv_name` as the only line that writes the name.
