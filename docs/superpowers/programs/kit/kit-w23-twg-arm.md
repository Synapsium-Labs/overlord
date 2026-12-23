# Kit wave 23 (5a.1): the gateway's twg arm

**Task note** · 2026-12-19 · Run 6455 (PR A) · Plan: `docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md` · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (K17, §5, §5.1) · Earlier note: `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

The coordinator approved the plan with ten amendments (mail 68037), and they are folded into the plan. Three later mails
changed two of them and named two departures (68045, 68059, 68065). The wave is three pull requests and one staging run.
This run, 6455, is PR A (the server and the console). PR B (test box) and PR C (fleet box) are runs of their own under wave
23. All three land Shadow; only the Live arm of the new row, `kit-gateway-cli`, waits for the staging run.

## For the ledger

- Deviations defined: D-9982 (the server parses argv), D-9983 (the cli service's package is a store package), D-9984 (no
  credential where sessions run: local mode, or an agent link measured `same-host`), D-9985 (the server checks the reviewed
  pin; the test box checks the release), D-9986 (the forwarding command's `PATH` is measured first), D-9987 (staging on the
  test box, not server-side), D-9988 (the `twg` Services row is a field of its own, not a `SignInService`), D-9989 (a
  run's inputs are masked before they leave the server, as the sibling services' are). That block is used whole.
- Fix round 1 (mail 70346) defined three more: D-10045 (the update policy's fetch, notice, minimum and per-call refusal move to PR
  B; the arm stays refused by `twg-policy-unmeasured` until then), D-10046 (Check reads `AUTH_INVALID` as unmeasured, never as
  expired) and D-10047 (a service error's message is dropped, not masked). That block's fourth number is returned unused.
- Named departures, ruled by the coordinator, no number: `twg-host-reads-link-kernel` (mail 68065) and
  `twg-release-address-in-pr-b` (mail 68059). Both are written out in the plan's Deviations section.
- A8 is amended (mail 68045): the platform is measured at run time (`process.platform` and `process.arch`), with no box read
  beforehand. `twg-platform-unsupported` refuses on any box that is not `linux-x64`.
- The coordinator raised the seven staging acts (plan, Point 8) as one operator item on 2026-12-19.
- The journal (Decision 9, amended by A5) is a new table, `kit_gateway_calls`, written from the gateway record's one record
  point, with its "legitimately different" reason against the Linear write journal recorded in the plan. Its migration is
  appended at the end of `MIGRATIONS` at build time (A6): version 193, after main's 192.
- The console counts the device code down to the code's own end, 300 s from when the server read the prompt (wave 22, 4d), not to
  the server's 330 s bound on the whole flow: past the first the code no longer works. It is the accounts sheet's countdown.
- Measured while folding A1: `node-pty` 1.1.0 always adds `PWD` and `TERM` to its child's environment. Every run of the
  binary, the runner's and the sign-in's alike, goes through one exec form (`twgExecOf`): the system's `env` program with `-i`,
  `-C` the call directory, and the seven names. Under a real pty, the binary sees exactly the seven, with no `PWD` and no
  `TERM` (`twg-sign-in.test.ts`). Whether the real `twg login` works without `TERM` is a staging question (§4.1).
- Measured at build: the spawner census holds `server/src` at eight spawners, and the count may only fall. So the sign-in
  adds no `node-pty` call. `server/src/pty.ts`'s one call moved into `ptySpawn`, which the drawer's `attachPty` and the
  sign-in both use, and the census row moved with it.
- Measured at build: the release's download address is not in the repository (wave 22's note writes it as `…/cli/…`). PR A's
  placement takes it as an argument, and PR B pins it.
- Measured at build: the isolation word's `hostRelation` answers only `same-host` or `unmeasured`. So the arm reads the link
  kernel instead (`twgHostOf`). `unproven` and `forwarded` mean "the agent is not on this box's addresses", never a proof of
  another host.

## Mutants

Measured on 2026-12-19 on the committed tree (0558d01494). Each mutant was applied with the edit tool, its suites run through
`ccrc test`, and the original restored before the next. 43 mutants: 42 planned, plus S1b. 42 killed and one equivalent.
- Killed: the parse (file options, path prefixes, heads outside the table, empty text), the grant (hand write, role), the exec
  form (`-i`), the environment (an eighth name), the outcome classes (AUTH_REQUIRED against AUTH_INVALID), the projection
  (`remediation` kept), the mask, the device prompt (origin, extra query, a differing code), `twgRunAnswerOf`, `twgCheckOf`,
  the verdict (grant, tool, parse word), the budget (`run` spending), the door (its own lane, help from the manifest, its own
  ring), the placement (redirect off origin, SHA-256, streamed cap, platform), the binary check (write bit), the slot
  (loose mode), the runner (call directory removed, busy), the sign-in (cancel stops the leader; `n` sent once),
  the arm (manifest id, unmeasured host, unpassed staging), the doors (step-up, the pre-check), and the spawner's stderr cap.
- X5 (the binary check's symbolic-link line) survived the first pass, because the not-a-file check behind it also refuses a
  link. The test now asserts the reason word, and the mutant is killed (1 failed of 42).
- Equivalent: S1. The `n` guard's `!nSent` is redundant behind the early return for a sent `n`. Removing both (S1b) is killed.
- `if (false && fileOptions.includes(flag))` was mutant P1, applied for one run and restored. The invariant the background
  security review suggested, that no manifest input flag is a file option, is already pinned by `twg-vocab.test.ts`.

A second pass on 2026-12-23, over what Tasks 7 to 9 added since: 48 mutants, all killed. `mutation-run.py` takes Python only,
so each mutant replaced one exact text in memory as vitest loaded the file, and nothing in the tree changed.
- Killed, server (34): the journal (undeclared operation and input names, the retention's edge and its prune, a failed write that
  throws), the record point (no row, no exit status, a made-up role), the arm at the doors (unasked, causes ignored, another
  row's reading, Shadow asking), the arm's read, the wiring (a link that is not ready, the local word, the host, staging taken
  as passed), the Services answer (a throw, the field left out), `server.ts` (each door's arm, the journal, the record line, the
  row's lane, the runner, the masked state read, the doors themselves), and D-9989's masking (the raw inputs sent, no record of
  the refusal, no second check, and that check's two halves).
- Killed, console (14): the address's origin and path, the code's length, the poll's cadence, Sign in's hold, an unknown refusal
  word, the code dropped on cancel and at the end, a failed poll said, an unreadable `twg` costing the services, the record
  line, and the re-read after an act.
- P9 (Cancel drops a state read already out) survived until a case was written for it.
- The first run of this pass was void and is not counted: vitest keeps transformed modules on disk, so a mutant ran an earlier
  one's code. The cache was turned off, every mutant given a name of its own, and all of them run again.

A third pass on 2026-12-23, over fix round 1's guards: 36 mutants, all killed, in memory and with vitest's cache off, as the second.
- Killed, server (30): the journal's launch check (always `ok` at the decider and at the door, a role kept beside a failed check);
  the masker `server.ts` hands the cli door (replaced by identity, and by the shape-only masker); sign-out's hold (a flow left
  running, a start let in during it, a start prepared across it, acting before the processes are gone, the hold left behind, an old
  "signed in" kept, an ended flow forgotten, the door acting outside it, its `busy` read as done); a stopped start freeing another's
  slot; the stop (the leader alone signalled, no SIGKILL, the SIGKILL called off at the leader's exit, a group forgotten while its
  SIGKILL is owed); the code's window (the flow's bound sent, the bound not applied, a time given before the prompt); Check's
  unmeasured word; the short write (its count ignored, a stuck write placed); the cursor's `://`; `merge` and `pipeline` out of the
  excluded words; stderr added to a run's answer; the runner's held binary path.
- Killed, console (6): each source of the countdown's time (the sign-in's answer, the first state read, a later one), a time that is
  not a number, the reader itself, and the unmeasured sentence. Two of these, the first two sources, survived until their cases were
  made to give the time from that one place.
- Not run as a mutant: the hold's own SIGKILL taken out. The one already owed after 2 s still ends the group inside the 3 s wait, so
  it only makes a sign-out slower.

What the earlier passes claimed and did not show:
- The second pass lists `server.ts` as covered. It held no mutant for the masker that file hands the cli door, and none was red for it
  before this round (F5).
- The first pass counted the runner's `invalidate` as killed. Its guard against a check begun before it was never mutated and had no
  case. Production code never called `invalidate`, so both have left PR A (F7).
- The first pass's "cancel stops the group" showed the leader stopped and no more (F6).

## Slips

- Two tree edits went around the file tools: this run's own edit of `continuity-generations-store.test.ts`' pinned lane
  list (a python rewrite), and a subagent's edit of two JSON literals in `twg-routes.test.ts` (`sed`). Both were reviewed in
  the diff and are tested.
- One more on 2026-12-23: the merge conflict in `shared/refusal.ts` was resolved by a script, not the file tools. Reviewed in
  the diff.
- A wrong report: this run told the coordinator that the server tests' typecheck was clean while `gateway-vocab.test.ts` had a
  type error of this branch's own (its table of refusal words lacked the new ones). It is fixed, and both server typechecks and
  the console's pass on the finished tree.
- The console part's tests were written after its code, not before it. Its mutants, below the server's, are the check on them.

## Gaps named for the Live switch item

- `unproven` arms Live: the agent is not on this box's addresses, but no separate kernel is proven (ruling F1 stands).
- Live is judged when the row is set, not at each call. A Live row stays Live if sessions later run on the server's host, or if
  the pin and manifest move before their own staging has passed. Nothing can be Live before PR B, so nothing is
  exposed now. Ruled for PR B (mail 70219): each live call also refuses `twg-sessions-here` and `twg-staging-unpassed` (for the
  current manifest id); an unmeasured host still refuses no call, as ruling 68045 says.
- The real `twg login` without `TERM`, and the release address, are staging's and PR B's to measure.

## Carried to PR B (the plan's Task 12b)

From review 6539, each needing staging's measurement:
- m1: `Upgrade required` anywhere in either stream of a failed run reads as the upgrade refusal, so an error that echoes a caller's
  words can be answered `twg-upgrade-required`.
- m2: the sign-in can never answer `twg-usage`, because a pty has one stream and the word is read from stderr.
- m4: the recorded contract's `version` is not compared with the pinned release.

Its two items on sign-out:
- Sign-out does not wait for the runner's calls in flight, or stop them.
- A busy runner skips `logout`, and the files are removed all the same.

And from this round: the update policy (D-10045); Check's unmeasured word (D-10046); forgetting the runner's binary check after a
placement (F7: its generation guard and `invalidate` left PR A, where production code called neither. The guard had no case.
`invalidate` had one, "remembers a placed answer until invalidate, then answers mismatch for changed bytes" in
`twg-runner.test.ts`, which was rewritten when it was removed); and mail 70219's two refusals on each live call.

From review 6547, both measured in staging first:
- A sign-in that ends by itself counts as gone when its leader exits; its process group is neither signalled nor probed.
- The cursor refuses `://` only, so a leading scheme without it (`https:/x`) still passes.

## Where things stand

**Done in PR A**
- Task 1: the vocabulary (`shared/twgManifest.ts`, the `twg` gateway row, `TWG_REFUSALS`, the `kit-gateway-cli` lane row).
- Tasks 2 and 3: the parse, grant, argv, environment, exec form and help (`twgPolicy.ts`); the outcome classes, the answer,
  the projection and mask, the update policy and the contract check (`twgOutcome.ts`).
- Task 4: the stdin spawner keeps stderr up to an optional cap; the runner (`twgRunner.ts`).
- Task 5: the slot, the binary's check and the placement (`twgBinary.ts`), with the address left to PR B.
- Task 6: the sign-in step decider and the sign-in under the pty (`twgSession.ts`), through the one pty spawner.
- Task 7: the gateway verdict's cli order, the call door's cli arm and its own ring, a run spending the budget; the journal
  (`gatewayJournal.ts`, the one writer of `kit_gateway_calls`, migration 193), handed every cli call that reached the verdict by
  the door's one record point. A row names the launch the call said it was and, in `launchCheck`, whether that was proven; it holds a
  role only when it was. It keeps a row 90 days, pruned as it writes; the figure is chosen, not measured.
- Task 8: the arm decider (`twgArm.ts`), the sign-in door's pre-check, Check's reading, the five doors registered in
  `server.ts` with their census set `KIT_TWG_DOORS`; and Live on `kit-gateway-cli` refused `lane-gated`, naming every cause, at
  the Shadow lanes door and at a switch item's act alike. The settings document's writer measures no Live, so it refuses that
  row's Live as unmeasured. One composition, `twgWiring.ts`, builds the runner, the sign-in and the facts.
- Task 9: the Services row (`KitTwgPart.tsx`, `kitTwgWords.ts`), naming the link kernel's word, and the CLI's record line.
- Live and the sign-in stay refused on a real server until PR B: no binary is placed, and no staging record, contract or update
  policy is written. The arm names each of those as a cause. The sign-in door names only three: the host, the staging record and the
  platform. Check answers `twg-binary-unplaced`, and sign-out only removes the slot's files.

**Resumed on 2026-12-23** by mail 70181, after wave 25 (#5318) landed: `origin/main` was merged once (fa05360f26), and the
files that wave held were free or lent by their holders.

**Fix round 1 on 2026-12-23** (mail 70346, review run 6539 on 8fb06758d8, not pass): `origin/main` was merged once more (d245b41bd5),
the nine findings and minors m3 and m5 to m8 were fixed, and the documents were corrected against the code.

**Fix round 2 on 2026-12-23** (mail 70429, review run 6547 on 4dd0c1391a, not pass on one sentence of this note): text only. This
note, the comments on what the sign-out hold and the cursor do, one test title, and two more items for PR B. The test comment that
said only the hold's own SIGKILL could end the child that soon is dropped: no case times it.

**Horkos** (mail 70181): its hosted check is not required, no Horkos step was run and no text was changed for it. On 8fb06758d8 the
review read it as failed. Its state on a later head is read on the pull request.

**Later**
- PR B's and PR C's tasks are expanded in their own runs once PR A lands (A9).
