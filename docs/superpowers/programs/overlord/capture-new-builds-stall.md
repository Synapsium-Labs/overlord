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

The coordinator ruled (mail 61884): re-placing the access line is the operator's act, raised as item 1165; the product
change is option A, in this pull request. A refused login is its own word, one for each reason, never a failed copy; the console names it and
the operator's remedy; one Waiting on you item is raised for it and settles itself; each guard has a test that goes red
without it. It uses the existing item raiser and the capture lane as the one owner, with no second mechanism. Built
red-first: the first run of the new and changed server tests failed in five files (10 tests), before any source changed.

| Where | What changed |
|---|---|
| `shared/claudeBuildTrust.ts` | Three not-sent words for a refused login (`BuildLoginRefusal`), among the copy's own (`BuildCopyFailure`): `admin-login-refused` (the box refused the access key), `admin-host-key-changed` (the box presented another host key than the pinned one) and `admin-host-key-unknown` (no host key is pinned). Like `copy-failed`, the copy rule stops on each and counts no attempt; unlike it, no retry can cure one. `captureLoginRefusal` reads the queue's newest try among the builds a session runs and answers its login word, or none. `captureLoginProved` reads one pass's steps: a copy that placed a build, then the send. `captureBlockedBy` and the refusal share one selection of the newest try, which now takes the fleet's builds. |
| `server/src/testboxBuildCopy.ts` | The copy adapter maps the admin lane's `auth-refused`, `host-key-changed` and `host-key-unknown` each to its own word, not `copy-failed`, so the reason stays on the row. Its log line still prints the lane's own code beside the recorded word. |
| `server/src/coord/schema.ts` | Migration 173 rebuilds `claude_builds`, as entry 124 did, so the `notSent` CHECK admits the three words (twelve in all). Every row is copied as it stands. |
| `shared/ledgers.ts`, `server/src/coord/askClass.ts` | A new item action, `testbox-login-refused`, carrying the refusal's word, read by `parseItemAction` (an unknown word reads as no action), in class O4. |
| `server/src/coord/captureLoginItem.ts` (new) | The item's decider (L1, pure), beside the untrusted-build item. It settles every open item as proved, with a note, on a pass whose steps show a copy that placed a build and then the send; nothing else settles one as proved. Otherwise it reads the refusal: it raises one item while none names that refusal, and settles an open item that names another, with a note saying a new item names what to do. No refusal, or an unread list, moves nothing. The item is a `do`, needed `soon` (no push), on the Overlord's programme. Its words name the remedy of its refusal on the Test box card (the access line and Check, or the fingerprint and Confirm) and the reconnect, and no host, address or key. They say it stays open until a later copy reaches the box. |
| `server/src/buildCaptureLane.ts` | The lane moves the item at the head of each pass, where it has no steps, so it never settles an item as proved but does raise one and settle one whose refusal the newest try no longer names, and again right after it records a try, from a fresh read and with the pass's steps, so the item is raised in the pass the refusal happens and settled in the pass a copy gets through. It reads the newest try among the builds its tick's sessions run, the builds it sends. It raises and settles through `CoordStore`'s `raiseItem` and `moveItem`, the untrusted-build item's own calls. |
| `pwa/src/fleet/TestBoxBuilds.tsx` | A row says it was not sent and why, in its own words for each refusal. The queue's line names the refusal and the remedy on the card, and never says ccrc tries again within the hour. The list reads the newest try among the fleet's builds and tells its section the newest not-sent word. |
| `pwa/src/fleet/TestBoxSection.tsx`, `TestBoxManage.tsx`, `testboxAdminWords.ts` | The section hands the list the fleet store's session builds, and hands a refused login's word to the connected card. `blockedOf` shows the block of that word's remedy: the access block for `admin-login-refused`; the host-key block, with the new fingerprint to confirm, for `admin-host-key-changed`; and a new `host-key-unknown` block, with the fingerprint to confirm, for `admin-host-key-unknown`. It sits below a changed host key in the status and below a failed act of the card's own, and never shows over a running act. The copy records no admin act, so before this the card never showed a block for it. A passed Check clears the access block, and a confirmed fingerprint, once the status reads it pinned, clears either host-key block: each the instances it was carried out against, so a later refusal blocks again (fix round 2, section 2.2). |

### 2.1 Fix round 1 (review 5921)

The review found seven things; the coordinator ruled F1 and F4 by call 5422 and the rest itself.

| Finding | What changed |
|---|---|
| F1: a plain send settled the item | The item settles only on a pass whose steps show the admin lane worked: a copy that placed a build, then the send (`captureLoginProved`). The head of the pass passes no steps, so it never settles an item as proved; it does settle an item whose refusal the newest try no longer names, as a changed refusal, and raises one for the new word (corrected in fix round 2). A send of a build the box already holds settles nothing. |
| F2: the standing read a row nobody tries | The newest try is read among the builds a session runs, which the server's queue sends (`versions`, from its tick) and the console reads from the fleet store's sessions, the same field. Keeping the try's stamp on a requeue was set aside: the console promises Capture again sends the build on the next pass, and a kept stamp would hold it for the retry interval. |
| F3: no card case for a running act | A card case with a refusal and a running act expects no block. |
| F4: the adapter narrowed three refusals to one | Three stored words, each with its own remedy in the item, the queue's line and the card (table above). `host-key-unknown` is told to confirm the fingerprint, never to re-place the access line. |
| F5: the item's promise | The item's words say it stays open until a later copy reaches the box. No "within the hour" promise is left in the item or the queue's lines for a refused login. Known limit below. |
| F6: a failed act hidden behind the refusal | `blockedOf` puts a failed act of the card's own above the refusal, so its failure shows, and its comment names what the refusal sits above and below. |
| F7: dismissing | Dismissing the item while the login is still refused raises a new one on the next pass, as the temp-cleanup stop's item does. |

What each test pins, each measured red against a mutant of its guard and green again once the mutant was reverted:

- the copy adapter's three login codes map each to its own word; every other code still maps as before;
- the copy rule stops on each word; `captureLoginRefusal` answers each word and none for every other try, and reads only
  builds a session runs; `captureLoginProved` holds for a copy then a send and for nothing else, a plain send included;
- the migration admits each word, keeps every row and refuses nothing it allowed before;
- the decider raises once, never while an item names the same refusal, names each refusal's remedy, settles and re-raises
  when the refusal changes, settles on a proved pass, and moves nothing on a plain send, a stale refused row at a build no
  session runs, no refusal or an unread list;
- the lane, through the real store, records each refusal's word with no attempt counted and raises one item in the first
  pass and none in later ones. Its item stays open while the box is down and while sends need no copy, and settles in the
  pass whose copy got through, with the next build then captured too. A requeue over a stale refused row raises nothing.
  An item raised from the pass head, when the try was recorded before a restart, goes red without the head call.
  Removing the call after the recorded try reds the raise and the settle;
- the console: each refusal's row and queue words, the list's reading among the fleet's builds and its report to its
  section, the section's hand-off of the fleet store's builds, the card's block for each refusal, no block over a running
  act, a failed act shown over the refusal, and the confirmed fingerprint clearing the unpinned block.

Guards that read the whole tree were updated for the new entry and the new verb: the class census and the raise census
(`server-item-class`), the schema version pins (`coord-db`), the limit-samples store's migration offset, and runtime
lists beside `BuildLoginRefusal` for wire totality. The cleanup stop's own entry pin needs no change here: main pins
its slot by index since #4845.

The entry is migration 173. It was 172 until #4845 took that slot for the plan act record; the absorb of main moved it
mechanically, as review 5921's answer 2 says: the entry and its rebuild table's name, the two version pins in `coord-db`,
the limit-samples offset (48) and their comments.

### 2.2 Fix round 2 (review 5934)

The review confirmed one finding and three minor ones; the coordinator ruled them by call 5441.

| Finding | What changed |
|---|---|
| F1: the card's remedies were latches that never reset | A passed Check and a confirmed fingerprint each record the instances they were carried out against (`remedyClears`): the block the card showed and the build list's try standing then. Every block names its instance (`blockedOf`'s `source`): `act:<id>` for the act the status names, `try:<build>@<stamp>` for the list's try, `status` for a host key the status reads changed. `blockAfterRemedies` hides a block only when its instance is one its remedy cleared, so a later failed act, or a newer try of the same word, blocks again while the card stays mounted. The try reaches the card whole: `captureLoginRefusalTry` reads the word with the try's build and stamp, and the list hands that to the section once per try. The older `accessChecked` latch, from before this branch, now works the same way, and its act-failure case still passes. |
| F2: "the head of the pass never settles" | The note (section 2 and F1 above) and the lane's header now say what the code does. The pass's head never settles an item as proved, but it does settle one whose refusal the newest try no longer names, as changed, and raises one for the new word. The lane's comment on a throw now says that a raise or a changed-refusal settle is decided again by a later pass, but a proof lost with its pass leaves the item open (review R2). |
| F3: a stale refusal at a build a session still runs | Named in section 5. No code change. |
| F4: the fleet-side runner verdicts | Accepted: they rest on this worker's own run (section 1.2). |

New cases, each red without its guard: a second access refusal after a passed Check; a later failed act refused at the
login after a passed Check; a second host-key refusal after a confirmed fingerprint; a passed Check clearing the list's
refusal that a failed act stood over, but not a newer one; the list saying a newer try of the same word again; and the
shared reader's try (word, build and stamp). Mutants, each measured red and then restored: the settle rule loosened to any
send (3 failed, one in each of the item's three server files); the newest-try read without the fleet's builds (5 server
and 1 console); the copy adapter without its `host-key-unknown` mapping (1); the block decider without its running-act
clause (1); the access remedy clearing every access block (2); the host-key remedy clearing every host-key block (1); and
the remedy not recording the list's try (1).

### 2.3 The merge queue's browser leg

The merge queue's full run went red in the build list's browser file, which a pull request's fast run does not run. Its
fixture's fleet frame had no session, so after fix round 1's F2, which reads the newest try only among the builds the
fleet's sessions run, the card said nothing above the list, so the case asserting that a not-sent row repeats the card's
reason failed at every width. The fixture now has one session running the build the queue tried last; the file's assertions are unchanged. With
the session taken out, all three widths fail with the queue's assertion again.

## 3. What the operator does, and what follows

**The one act no product step can do:** place the admin lane's access line on the box again for this fleet host, by the
test box card's access line (which `key` re-derives with the new host's address) placed on the box by hand, or by a
reconnect. The coordinator raised it to the operator as item 1165. Once this pull request is live, the console says the same
by itself: the Test box card shows its access line, and the item the lane raises names the act.

**What follows with no further step:** each queued build a session runs is sent on its next pass, once its retry interval
since its last try has passed. None of them is on the box, so the box refuses each `build-absent`, the copy now places it,
the capture is sent again, revision 2 judges it, and it passes (as section 1.2 measured). That copy is also what settles the
item. The delivery and frames recipes then run for the newest. Nothing needs Capture again, because none of these builds was
judged and none was given up.

## 4. Departures

By slug; none needed a number.

- **`login-refusal-three-words`** (call 5422; it retires round 0's `login-word-takes-host-key-refusals`). The ruling named
  a lasting refusal distinct from `build-absent`. Round 0 stored one word for `auth-refused` and both host-key refusals; the
  review found that the adapter narrowed a distinction it received, and the host-key cases were told a remedy that cannot
  clear them. Each refusal now has its own stored word and its own remedy. A changed host key in the card's status still
  shows the card's own host-key block first.
- **`newest-try-among-run-builds`** (review 5921 F2). `captureBlockedBy`, wave 281's reading of the queue's newest try,
  now reads only builds a session runs, so the builds page no longer names a refusal at a build the queue will not send
  again. A row of such a build still says its own reason.
- **`login-item-in-coord`.** The item's decider sits in `server/src/coord/`, beside the untrusted-build item, not at the top
  of `server/src` beside the disk-lane item. The ring table places a new top-level file only by a row in the architecture
  spec, which this pull request may not edit. The directory row places a file under `coord/`.

## 5. Known limits

- **The `from=` mechanism is the best fit, not a measurement** (section 1.3). A box-side read would settle it.
- **The verdict rows were not read.** The builds list is session-only, and a worker holds no session. Facts (b) and (c) are
  derived from the logs and the queue's rules.
- **The item stays open until a later copy succeeds** (review 5921 F5). Only a copy proves the admin lane logs in again,
  so the item settles only in a pass that copies a build and sends it. If the operator fixes the login while every queued
  build a session runs is already on the box, or while none is queued, no copy is made and the item stays open until a new
  build needs one; the operator may dismiss it. A follow-up, ticket `capture-login-item-settle-on-check`, would settle it on
  a proof that needs no copy, such as the card's passed Check.
- **Dismissing the item while the login is still refused** raises a new one on the next pass (review 5921 F7), as the
  temp-cleanup stop's item does.
- **The card reads the refusal from the queue's newest try.** After the operator's Check passes, or a fingerprint is
  confirmed, the card clears the refusal it was carried out against, by its try (build and stamp), while it stays mounted;
  a later refusal, the same word at a newer try included, blocks again (fix round 2 F1). The build list still names the
  cleared refusal until the queue's next try of that build, so a card mounted again before then shows the block again,
  until that try gets through.
- **A stale refusal at a build a session still runs can be the newest try again** (review 5934 F3). Build Y's copy is
  refused at the login; the login is fixed; build X is copied and sent, and the item settles on that proof; then the operator
  taps Capture again on X before Y's retry interval has passed. The requeue clears X's try, so Y's old refusal is the newest
  try again: the console names it, a newly mounted card blocks on it, and the next pass's head raises a stray item. That
  pass sends X, which the box now holds, with no copy, so nothing settles the item until Y's next try copies it, at most one
  retry interval later. Keeping the try's stamp on a requeue would close this, and section 2.1 F2 sets that aside.
- **An older server after a rollback** opens the rebuilt table under rule 3 of `db.ts`. It reads each new word as no
  reason, and every word it writes is still allowed. Its item parser does not know the new action and reads it as none, so
  the item stands as a plain item with nothing to settle it by itself.
