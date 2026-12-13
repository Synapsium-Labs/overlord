# Capture new builds, the stall that stood (overlord wave 197): task note

The task note of the overlord programme's wave 197, the plan's ticket `capture-new-builds-stall`: the ticket said the
test box's build capture still read "drive not finished, no events recorded" for Claude Code builds from 2.1.330 on, after
wave 281 ([`capture-new-builds.md`](capture-new-builds.md), #3855) had fixed that shape. The spec is
[`2026-11-22-build-capture-runner-design.md`](../../specs/2026-11-22-build-capture-runner-design.md). This pull request
edits no plan, spec or ledger; the coordinator folds this note into the ledger. No deviation number was allocated, so the
departures below go by slug.

**In one line:** the runner is not what stalls. Since the fleet moved to a new host on 2026-12-03, the test box refuses the
admin lane's access key, so no build newer than 2.1.335 has reached the box, and no capture of one has run. The console
said only that a copy failed and would be tried again within the hour, for ten days.

## 1. Diagnosis

### 1.1 The three facts the brief asked for

Measured on 2026-12-13 from the fleet host, never on the test box: the test box read (`ccrc-api testbox status`) and its
frames read, the fleet agent's journal, the fleet host's admin lane log (`~/.ccrc/testbox-admin.log`) and state file, and
the builds the fleet's sessions run (Claude Code's own session files). The builds list (`GET /api/testbox/builds`) is
session-only, with no box-token arm, so the verdict rows themselves were not read; everything below that concerns them is
derived from the rules in `shared/claudeBuildTrust.ts` and the logs.

| Fact | Measured |
|---|---|
| (a) Does the test box run a release that carries #3855 (runner revision 2)? | **Yes.** The box reports release v0.0.1784; #3855 is in every release from v0.0.1581. |
| (b) Which builds fail, and at which step? | **Every build newer than 2.1.335, at the copy, before any drive.** The fleet's sessions run 2.1.346 (most), 2.1.345, 2.1.341, 2.1.339 and 2.1.335. 2.1.335 is the newest trusted build: its delivery and frames captures ran on 2026-12-03 at about 00:56Z. Every capture of 2.1.336, 2.1.337, 2.1.339, 2.1.341, 2.1.345 and 2.1.346 since is refused `build-absent` by the box; the copy that follows each is refused `auth-refused`; the pass then stops. |
| (c) Was a given-up build judged by the current runner or an older one? | **Neither: none of these builds was judged at all.** A copy failure is a not-sent word, so it counts no attempt, the row stays `queued`, and the ladder never starts; nothing gives up, and no item or push is raised. The builds wave 281 re-judged (2.1.330 to 2.1.332) are no longer run by any session, so its rule leaves them. |

The evidence for (b) and (c):

- **The admin lane log** holds only build-copy lines (it rolls to its last 200 lines), about 595 of them refusals, each the
  pair `build-copy: begins (<build>, <size> bytes)` then `build-copy: refused auth-refused (<build>: the box: unsaid)`, for
  2.1.336, 2.1.337, 2.1.339, 2.1.341, 2.1.345 and 2.1.346. No `build-copy: ok` line remains.
- **The fleet agent's journal** (it starts on 2026-12-03 at 17:28Z, on the new host) shows every `testbox-capture` op
  answered `refused`, each followed by one `testbox-admin build-copy` op, and never a second capture after it. The copy
  rule (`shared/claudeBuildTrust.ts#captureNextAct`) copies only after a `build-absent` refusal and sends the capture again
  only after a copy that placed the build, so each pass was: capture refused `build-absent`, copy refused, stop. About four
  passes an hour: one an hour for each queued build a session runs.
- **No frames** are recorded for 2.1.339 or newer (`ccrc-api testbox frames --build <b>` answers every part unmeasured,
  never attempted), while 2.1.335 has its frames from 2026-12-03.

**The ticket predates the fix.** It was filed on 2026-11-29 at 20:06Z; #3855 merged on 2026-11-30 at 01:17Z. "Drive not
finished, no events recorded" was the symptom of 2.1.330 to 2.1.332, which #3855 cured: 2.1.333 to 2.1.335 were trusted
after it.

### 1.2 The runner passes every build the fleet holds

**Reproduced locally, never on the live test box,** by wave 281's method: the agent package compiled by its own `tsc` into
a scratch tree laid out as a release; the compiled runner (`agent/src/testbox/main.ts#captureRunnerFor`) with the real
stand-in, the compiled recorder and the production tmux launcher (`captureRunner.ts#tmuxLauncher`), on a private tmux server
under the session's temporary directory; each build read by path from the fleet's own versions folder, through a link in a
scratch builds store, nothing copied into the fleet's folder; a scratch home; the stand-in the only model endpoint; no
credential. Each run kept its recording, the config folder with its transcript, the stand-in's request log and the run's
answer before the runner removed its directories.

| Build | Verdict | Records |
|---|---|---|
| 2.1.339 | pass, `runner: revision 2` | 32 |
| 2.1.340 | pass, `runner: revision 2` | 34 |
| 2.1.341 | pass, `runner: revision 2` | 33 |
| 2.1.345 | pass, `runner: revision 2` | 32 |
| 2.1.346 | pass, `runner: revision 2` | 32 |

Every event of the drive is recorded on each (2.1.346: SessionStart, the model switch pair, UserPromptSubmit, PreToolUse,
PermissionRequest, PostToolUse, Stop, SubagentStart, SubagentStop, PreCompact, PostCompact, StopFailure, SessionEnd, and
five statuslines; 18 requests to the stand-in), and the write's permission prompt names the `cd` directory. So no drive
fix, no grammar change and no raise of `CAPTURE_RUNNER_REVISION` is called for.

### 1.3 Why the box refuses the key

**The fleet moved to a new host on 2026-12-03,** at about 17:30Z, and the fleet host's `~/.ccrc` came across whole. The
admin lane's access key was made on the previous host on 2026-11-19, at Connect, and is unchanged: on the new host it loads
and matches its public half. The box holds the key's line as `from="<address>",restrict ssh-ed25519 …`
(`ccd/ccrc-testbox-admin#_tba_access_line`), where the address is the fleet host's own source address towards the box,
read from the route at the time (`_tba_src_of`; the state records no `source`, so no operator-given address replaced it).
The new host's source address towards the box is a different one. sshd refuses a key whose `from=` does not match with
"Permission denied", and the lane classifies that as `auth-refused` (`_tba_ssh_class`). The first refused copy is the first
copy after the move.

**What is proven, and what is the best fit.** A refuter (a separate review pass, asked to break the claim) confirmed each
link from ssh's refusal to "never captured":

- `auth-refused` is ssh's own authentication failure. `_tba_ssh` classifies only when ssh exits 255. Every box-side
  program of the copy exits 1, 4 or 5, and its privilege drop and `sudo -n` exit 1, which `_tba_cx_fail` maps to
  `build-copy-failed`. So no remote command's "Permission denied" can be read as `auth-refused`.
- The box said nothing: `unsaid` is an empty answer, so no command ran on the box.
- The precheck (`_tba_ra_precheck`) authenticates nothing: it only scans the host key, which still matches the pin.

The `from=` text itself was not read: that would mean reading the box. A key removed from the login user's
`authorized_keys`, a box reset that kept its host key, or a change to sshd's rules would give the same refusal. Each would
need a change on the box between 2026-11-30, the last admin act that succeeded, and 2026-12-03, and nothing on the fleet
side records one. All of them have the same cure (section 3).

**Nothing in the product repairs it.** The Connect preflight's `from-mismatch` row compares the route source with what the
box reports seeing, never with the line on the box. `key` re-derives a line with the new address, but only for the
operator to place. `key-rotate` logs in with the refused key, so it is refused too. No update or install touches the key.

### 1.4 Why it was silent for ten days

- `server/src/testboxBuildCopy.ts#testboxBuildCopy` folds every copy refusal other than the fleet copy's own three and the
  two "no lane" words into `copy-failed`: `auth-refused`, `host-key-changed` and `host-key-unknown` included.
- A not-sent word counts no attempt (`buildCaptureLane.ts`, `markClaudeBuildAttempt` with `captureTryOf`), and only a
  failed verdict raises `fails`, so the give-up ceiling is never reached: no push and no Waiting on you item.
- The builds page says, for the queue, "Copying the build ccrc tried last to the test box failed, so it cannot be captured
  yet: ccrc tries again within the hour", and for each row "not sent, the copy of this build to the test box failed".
  Both are true and give the operator nothing to do.
- The test box card has a line for an admin lane that can no longer log in, but it reads `auth-refused` only from a
  recorded admin act. The copy records none, and the card's status makes no call to the box, so the card still read
  "connected" with the last act `ok` (2026-11-30).

## 2. The fix

<!-- Written once the coordinator rules on mail 61873 (ruling 2). -->

## 3. What the operator does, and what follows

**The one act no product step can do:** place the admin lane's access line on the box again for this fleet host, by the
test box card's access line (which `key` re-derives with the new host's address) placed on the box by hand, or by a
reconnect. The coordinator takes it to the operator (mail 61873).

**What follows with no further step:** each queued build is sent on its next pass, about an hour after its last try. The
box refuses it `build-absent`, the copy now places it, the capture is sent again, revision 2 judges it, and it passes (as
section 1.2 measured). So 2.1.339, 2.1.341, 2.1.345 and 2.1.346 should be trusted within about an hour of the act, and the
delivery and frames recipes then run for the newest. Nothing needs Capture again, because none of these builds was judged
and none was given up.

## 4. Departures

None yet.

## 5. Known limits

- **The `from=` mechanism is the best fit, not a measurement** (section 1.3). A box-side read would settle it.
- **The verdict rows were not read.** The builds list is session-only, and a worker holds no session. Facts (b) and (c) are
  derived from the logs and the queue's rules.
