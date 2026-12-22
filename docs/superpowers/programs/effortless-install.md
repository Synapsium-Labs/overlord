# Program: effortless-install

Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md` (accepted by the operator 2026-12-05, when they
asked for this programme)
Plan: `docs/superpowers/plans/2026-12-05-effortless-install.md` (the index: global constraints, review focus, order,
collision table, deviations) and one file per build wave beside it, `2026-12-05-effortless-install-w02-…` to `-w11-…`
(landed in #4409)
Coordinator: `ccrc-pwa-installation-and-speed` (workspace-resident, branch `ws/installation-and-speed`)
Home project: `ccrc-pwa`
Ledger branch: `ledger/effortless-install`
Deviation block: ten numbers of the deviation series, 9446 to 9455, issued by the allocator on 2026-12-05 for this
programme's plans (written here without their prefix, because this ledger defines none of them). A plan defines a
number from this block when it records a deviation; a wave that needs more asks the coordinator, never the allocator.
A second block, 9467 to 9476, was issued on 2026-12-06 for waves 3, 5, 6, 8, 10 and 11. Wave 8 defines 9470, and wave
11 (run 5766) may define 9472, which is still free; wave 6 defines 9469 and 9473, and the wave 3 follow-up defines 9476. A third block,
9529 to 9532, was issued on 2026-12-09 once the second had no number left for wave 12: wave 12 defines 9529 (ask 1080,
call 4713). The follow-up `bundles-3` was issued 9530 and found no deviation, so its plan and note define none and 9530
is unused; 9531 is the follow-up sizing-4's; 9532 is follow-up `bootstrap-4`'s (call 4990). Wave 8's review round 1
numbered its departures 9566 to 9573, and wave 8 defines all eight (call 4898). Later waves were each issued a block of
their own at run-open: wave 13 9638 to 9641 (all four defined in its plan), the settings plan wave 9650 to 9659, wave 14
9667 to 9669, settings S1 9664 to 9666 and, in its fix round, 9676, settings S2 9689 to 9691, settings S3 9851 to
9853 (S3 defines 9851 only; the other two are unused) settings S4 9896 to 9898, settings S5 9961 to 9963 and settings S6 9990 to 9993 (each defines all
of its block). Follow-up `masker-length-1` was issued 9742 and 9743: wave 18 defines 9743, and wave 19 defines 9742, which wave 18
left unused (call 6002). Follow-up `masker-header-1` defines none. A wave that needs another number asks the
coordinator.

## Goals and definition of done

Goal: one command on Linux or macOS takes a newcomer from nothing to their first Claude session running on a project.
The installer asks once, installs what is missing, brings a private Node, installs a prebuilt per-platform bundle,
sizes Overlord's limits to the machine, and finishes in the terminal (Claude sign-in, optional GitHub sign-in, the first
project, the first session, the console's address). The console's first-run screen is only a fallback.

Definition of done (spec §5, copied verbatim in meaning):

1. On each of a clean Ubuntu 24.04 LTS, Debian 12, Fedora (current) and macOS (current, Apple silicon), the one command,
   one consent and the terminal finish's answers end with a session running on a project, with no other command typed.
2. On a remote box reached by SSH the same holds, and the printed tunnel line opens the console.
3. Doctor exits green apart from any WARN the person chose (for example, skipping GitHub) and two advisory WARNs,
   named: `snapshot-posture` on a fresh Linux box and `approval-key-colocated` on a one-box install (amended by the
   operator, 2026-12-13).
4. From the command to the terminal finish's first question in under 5 minutes on a 50 Mbit/s link, not counting the
   time the person spends answering, measured on each platform above and recorded with the release.
5. The sizing decider's table test passes (4, 16, 64 and 128 GiB machines and the large box today's numbers were tuned
   on); an installed box's effective values do not change until `overlord sizing apply`; an installed box keeps its Node.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | Implementation plan: split the spec into build waves, with interfaces, files and tests per wave; no code (run 5110, ticket `plan-1`) | #4409 | done: merged 2026-12-06 at 501a2078f7 after three review rounds (runs 5115, 5118, 5119) and two fix rounds | plan |
| 2 | The sizing decider, `sized.env`, the `sized` layer, the pane-scope keys, doctor's view (run 5120, ticket `sizing-1`) | #4430 | done: merged 2026-12-06 at 3da719edab | sizing |
| 3 | `overlord sizing` and `sizing apply`; installed boxes unchanged until apply (ticket `sizing-2`) | #4468, #4529 | done: merged 2026-12-07 at c242965dd0; follow-up `guards-fix-1` (run 5327: the session hook and the guard corpus learn the two operator-only verbs this programme added) merged 2026-12-09 at 0da16ca9ba (head 8bc92a7cd3) after review runs 5564, 5574 and 5587; its carry, follow-up `guards-fix-2` (run 5621, #4657), merged 2026-12-09 at 1cd7979a6c (head cf3c04e1d9) after review run 5633, whose minor points ride follow-up `bundles-3` (below) | sizing |
| 4 | The release builds, checksums and attests the three bundles; the Node pin (run 5121, ticket `bundles-1`) | #4424 | done: merged 2026-12-06 at b0be3c89df | bundles |
| 5 | The private Node: fetcher, resolver, shim, every call site, `update --private-node` (ticket `bootstrap-3`) | #4469 | done: merged 2026-12-07 at 97f1deb57d | bootstrap |
| 6 | The updater picks its own bundle; the code-map venv off the install path (ticket `bundles-2`) | #4522, #4678 | done: merged 2026-12-09 at dc0acc8d64 (head 423a73fc37) after review runs 5563, 5580 and 5596 and two fix rounds (run 5320), and four merge-queue ejections on unrelated timing bounds; ticket `defaults-1` rode it; review 5596's minor points rode follow-up `bundles-3` (run 5649, #4678), merged 2026-12-10 at 1a844f87c5 (head 5ba2f2730d) after review run 5659 and three queue removals | bundles |
| 7 | The pipe-safe bootstrap, the survey, the one plan, the one consent, `--yes`; the bash 3.2 scan (run 5122, ticket `bootstrap-1`) | #4426 | done: merged 2026-12-06 at 83dc5c50fc | bootstrap |
| 8 | Packages, linger, profile line, Node and bundle fetch, Claude Code, the hand-off and the final doctor (run 5657, ticket `bootstrap-2`) | #4724 | done: merged 2026-12-12 at f180db85e8 (head c29139230b) after review runs 5723, 5731 and 5760 and two fix rounds; its carried points and those of reviews 5659, 5660 and 5666 landed with follow-up `bootstrap-4` (run 5761, #4765, merged 2026-12-12 at 08a8a4f658) | bootstrap |
| 9 | `overlord setup`: Claude, GitHub, git identity, the first project, the first session, the address (run 5123, ticket `finish-1`) | #4429 | done: merged 2026-12-06 at 92eb934af1 | finish |
| 10 | The first-run screen and its server read; doctor's first-session WARNs and linger (ticket `finish-2`) | #4473 | done: merged 2026-12-07 at 4a35fe6f48 | finish |
| 11 | The end-to-end install jobs and the timed runs recorded with the release (ticket `proof-1`) | #4785 | done: merged 2026-12-13 at e79a86953a (head a7f1506a44) after three review rounds (the third accepted with known limits, call 5317) and full run 49083790185, whose Linux legs were green. Ubuntu, Debian and Fedora install end to end; the macOS legs stay red and advisory (D-9600, D-9601, D-9602), and Fedora's disk WARN on a tmpfs `/tmp` is expected by the driver only (D-9598). D-9472, D-9591 to D-9593, D-9597 to D-9602 and D-9615 to D-9619 are its | proof |
| 12 | Rightsizing derives the test slice's memory cap and CPU quota, `CCRC_TEST_SLICE_MEMORY_MAX` and `CCRC_TEST_SLICE_CPU_QUOTA` (ticket `sizing-3`, plan `2026-12-08-effortless-install-w12-test-slice-sizing.md`) | #4668, #4680 | done: #4668 merged 2026-12-10 at c59608fa9d (head 364cecd5be) after review run 5651; follow-up sizing-4 (run 5656, #4680) merged 2026-12-10 at d27afb298c (head 8edef9d901) after review runs 5660 and 5666 | sizing |
| 12 | Follow-up: per-case time budgets for the server tests that run a real install or doctor in each case, from their measured count (ticket `proof-budget-1`, calls 5296 and 5315) | #4826 | done: merged 2026-12-13 at 673ad6b49d (head a5f283ec93) after review run 5888, accepted with one finding ruled configuration (call 5366); D-9623 and D-9624 are its, D-9625 unused | proof |
| 13 | Follow-up: the macOS launchd service step over an ssh login on Apple silicon, each job's recorded domain, and the Apple silicon leg gating again (ticket `proof-launchd-1`; D-9600, D-9618, D-9602) | #4861 | done: merged 2026-12-14 at e36e97e091 (head eba62543) after two fix rounds and review run 5936, landed as it stood with F1 to F11 carried into wave 14 (call 5447). `install-e2e.yml` dispatches 4 and 5 (runs 49153099052 and 49184357671) show the Apple silicon leg green end to end. D-9638 to D-9641 are its | proof |
| 14 | Follow-up: on a box whose `/tmp` is a tmpfs, session temp moves to a disk-backed root, so Fedora's doctor reads no disk WARN (ticket `proof-tmpfs-1`; D-9598, call 5146); a quiet pre-setup doctor (call 5390); wave 13's review carry | #4905 | done: merged 2026-12-14 at 192a15affd (head 84438c84) after review runs 5952 and 5965 and two fix rounds (run 5945); review 5965 accepted with F1 to F6 and F8 to F10 carried to follow-up `tmpfs-review-5965-1`. D-9667 to D-9669 are its | proof |
| 15 | The settings-file implementation plan: the spec's waves S1 to S8 inside this programme (ticket `settings-plan`, run 5924; item 1075, modification 219) | #4883 | done: merged 2026-12-14 at 7b1860a726 after review runs 5926 and 5931 and two fix rounds, landed as one document by waiver (call 5439). D-9650 to D-9659 are its plan's | settings |
| 16 | Settings S1: the catalogue, the document, `GET /api/settings` and Edit as JSON, read only (ticket `settings-1`, run 5942) | #4907 | done: merged 2026-12-14 at 2c89336080 (head 6084e98b) after four review rounds, the last (run 5968) accepted with A1 and A2 to the settings follow-up; D-9664 to D-9666 and D-9676 are its | settings |
| 17 | Settings S2: roll idle as the proving writer, the planner, Check and Apply, Edit as JSON with Apply (ticket `settings-2`, run 5963) | #4959 | done: merged 2026-12-15 at aa7121a3de (head 99ed3d754a) after review runs 5989, 6005, 6018 and 6030 and four fix rounds. Task 1 (the `roll-idle-targets` row default in `shared/switches.ts`) left the PR, because the consolidation path guard forbids that file beside `pwa/` paths in one diff, and S3 carries it as its first task (call 5572). Review 6030 found nothing blocking: it landed with F1 to F5 in S3's "Must close" (call 5661). D-9689 to D-9691 are its | settings |
| 17 | Follow-up: the redactor's `header` rule reads a whitespace run after the colon once (ticket `masker-header-1`, run 6024, plan `2026-12-15-redact-header-rule-bound.md`) | #5027 | done: merged 2026-12-16 at 349aa1abdc (head 0c84a62af3) after review runs 6031, 6100 and 6108 and two fix rounds (call 5659); full run 49702748018. It defines no deviation | settings |
| 18 | Follow-up: bound the redactor's cost on very long values (ticket `masker-length-1`, run 6114, plan `2026-12-16-redact-long-values-bound.md`) | #5123 | done: merged 2026-12-16 at 41dff24c9f (head 3599786b5e) after review runs 6129, 6140 and 6144 and two fix rounds; full run 49785887096. Every egress and linear-egress text rule is in it; three more readers are follow-ups (call 5842). Five commit messages the squash carries to `main` were kept as they stand, a known limit (calls 5863 and 5916). D-9743 is its | settings |
| 19 | Follow-up: the fleet watcher's tick catches its own errors, so one bad read cannot end the server process (ticket `fleet-tick-catch-1`, run 6148, plan `2026-12-16-fleet-tick-catch.md`) | #5134 | done: merged 2026-12-16 at ca8db85ffc (head 0643586488) after review runs 6173 and 6185 and one fix round; full run 49863565430. Three lanes that `tick()` starts without waiting joined it (call 5933). `watch.ts` was held by another programme's claim, whose holder agreed to three named edits without the claim (call 5936). D-9742 is its (call 6002) | settings |
| 20 | Settings S3: the other Automation rows, the workers cap, the update intent's fleet fields and the renewal backstop (ticket `settings-2b`, run 6186) | #5163 | done: merged 2026-12-17 at f2dd206f96 (head 440d20df38) after review runs 6231 and 6244 and one fix round; full run 50008097021, whose Linux legs were green (the macOS legs and `full-suite` red, advisory). It also moved the Shadow lanes place word to the Debug page (call 6038). Review 6244 found nothing blocking; its F1 to F3 ride follow-up `settings-pins-1` (#5192, call 6147). D-9851 is its | settings |
| 21 | Settings S4: the accounts and projects keys in the settings file (ticket `settings-2c`, run 6250) | #5201 | done: merged 2026-12-18 at 52c16e75dd (head 3dd1bdae42) after review runs 6268, 6356 and 6365 and two fix rounds; full run 50341792275, whose Linux legs were green (the macOS legs advisory). It left the merge queue once, on a test runner teardown error in a file it does not touch, and was queued again at the same head (call 6497). Review 6365 found nothing blocking; its A1 is optional hardening for a later settings wave (call 6473). D-9896 to D-9898 are its | settings |
| 22 | Settings S5: `ccrc settings set` and its guards (ticket `settings-3`, run 6386) | #5314 | done: merged 2026-12-19 at 0fed9d76a8 (head fe4b3a6ff0) after three review rounds and two fix rounds; it landed with eight non-critical findings kept as known limits. D-9961 to D-9963 are its | settings |
| 23 | Settings S6: the box op, the box keys, `ccrc settings export` and `apply --box-only` (ticket `settings-3b`, run 6456) | #5615 | done: merged 2026-12-22 at ed4e336c36 (head 73a7cb1ead), under the new review order: its tests PR #5598, the S5 test change #5606 and the rules-only census PR #5613 landed first. Its two `CLAUDE.md` paragraphs landed in docs PR #5627 (merged 2026-12-22 at a62bb745b0). Run 6456 stays open for the pair-status tests PR #5630. D-9990 to D-9993 are its | settings |
| 24 on | Settings S7 to S9, `defaults-2` and the host-pairing slices, as the settings plan and the pairing spec order them; S8 stays narrow (item 1167) | | planned | settings |

## Decisions & deviations

- 2026-12-05, the operator: approach A (grow `install.sh`), install what is missing after one ask, success is the first
  running session, rightsizing derives and keeps pinned values, and the terminal finish (option 1 of 3). Recorded in
  the spec's §3 as D1 to D4 and D14.
- 2026-12-05, the operator asked for this to become a programme. I read that as accepting my calls D5 to D13 and D15
  and the §5 speed target; each stays open to correction.
- 2026-12-05, my call: the Go core (`feat/go-core`, not on `main`) is not waited for. This programme stays compatible
  with it (spec §2.9): `<goos>-<goarch>` bundle names, a place in each bundle for `ccrc-core`, a pure sizing decider
  with a table test, and new bash kept to the bootstrap and the converge path.
- 2026-12-06, wave 1, review round 1 (20 findings, one critical: npm children found no Node on a box without one). My
  rulings: the number 9446 of the block is withdrawn and the spec's floor rule stands (the bundle picker matches the
  bundle's Node major and N-API level against the private Node, not its exact version); the plan's five open choices
  all yes; macOS linger reads as not applicable; every npm and npx child reaches the private Node through
  `CCRC_NODE`; each version tree records its own Node in `.node`; wave 5 waits for waves 4 and 7; the plan splits
  into an index and one file per wave; tickets `bundles-2` and `bootstrap-3` added. Calls 3679 and 3680 (big),
  3681 to 3683 (routine).
- 2026-12-06, the worker's question on doctor's Linux linger check, which FAILed: it becomes a WARN with its command,
  as spec §2.4 says (call 3687).
- 2026-12-06, wave 1, review round 2 (11 findings). My rulings: both Linux linger FAIL arms become a WARN (wave 10);
  `ccd/lib/private-node.sh` is `ccd`'s eighth pinned library, one resolver with one owner; `.node` is written into the
  version directory before the flip, with no exclude (amends round 1's placement); the Node target is computed once
  before the flip and `--private-node` rides the staged spine's argv; `spine_env` and the tmux spawn scrub
  `CCRC_NODE`; doctor's Node probes use `command -v "${CCRC_NODE:-node}"`; the code-map venv is built at its final
  path; setup takes a git identity seam (call 3690).
- 2026-12-06, wave 1, review round 3 (the cap): the plan can land; ten findings, each inside one wave, so no fourth
  round. My rulings (call 3695): the Node pin file is renamed off `.env` (`deploy/node-pin.conf`), because the placed
  tree's copy excludes `*.env` to keep tokens out; the `ccrc install --private-node` route is dropped (only
  `ccrc update --private-node` stays, as the spec says); the re-run-after-interrupt case reuses only the Node and
  Claude Code. The rest ride the wave briefs (below).
- 2026-12-06, wave 9's brief: `overlord setup` reads every question from `/dev/tty`, never stdin, and "has a
  terminal" means `/dev/tty` opens, so setup asks its questions inside `curl | bash` (call 3696).
- 2026-12-06, the deviation block for side-by-side waves: wave 2 may define 9451, wave 4 9452, wave 7 9453, wave 9
  9454; 9455 is kept back (call 3697). They are written here without their prefix until a plan defines one.
- 2026-12-06, plan record: `bundles-1` retitled "Build, checksum and attest the per-platform bundles"; checkpoint
  `plan-landed` met by #4409.

- 2026-12-06, wave 7 review: on the RHEL family (dnf, not Fedora) the plan and the exit-5 stop add GitHub's own rpm
  repository before the dnf line that installs gh; Fedora is unchanged (call 3712).
- 2026-12-06, wave 2 review: memory is read to the nearest GiB; pane keys are never sized below the built-ins; a slice
  under 3G stays unsized; pane high stays below pane max (call 3753). Slice swap follows the pane rule and is never
  sized below the 6G built-in (call 3778).
- 2026-12-06, a review panel run as Agent-tool subagents counts as the panel when three Opus lenses and a Sonnet
  refuter per finding ran with model and effort literal (call 3758).
- 2026-12-07, wave 5: two historical test-fixture blobs that the topology guard's range row reads as addresses get a
  narrow exemption keyed on their git object ids, never on a token or a path, red-first (deviation 9475, call 3836).
- 2026-12-07, the operator's ruling that every setting Overlord reads is created by install with defaults: ticket
  `defaults-1` rides wave 6. Install writes commented templates with no change in behaviour, readers are audited so an
  absent file never errors or WARNs, and opt-in records keep their meaning (call 3900).
- 2026-12-07, wave 10 review round 2 found nothing but ran no panel; accepted and landed, its two minor points carried
  to wave 6 (call 3976).
- 2026-12-07, wave 6: doctor's snapshot-posture WARN stands as a security question, but install writes a commented
  template, an all-commented file reads as not stated (WARN, never FAIL), and the remedy names the line to uncomment
  (call 4037). Its two new libraries take growth waivers under one deviation, 9473 (call 4514).
- 2026-12-08, the operator: rightsizing also derives the test slice's memory cap ("Yes, add test run mem cap") and its
  CPU quota ("Yes it should"). Both join wave 12, ticket `sizing-3`; a pinned value still wins and an installed box
  still opts in by applying its sizing (goals modifications 200 and 201).
- 2026-12-08, the graph sweep's full-build backoff on two repositories counts only real failed full builds, as its
  spec says; the failures were CPU starvation in the shared test slice, which wave 12's CPU quota addresses. No code
  fix (call 4513).
- 2026-12-08 to 2026-12-09, the programme's coordinator binding still named this session's identity from before its
  renewal, so every write on the programme was refused. #4537 was filed and fixed by #4542 (released v0.0.1729);
  writes resumed on v0.0.1731 on 2026-12-09, and the two review runs opened then.
- 2026-12-09, the wave 3 follow-up, review round 2 (run 5574): sent back for a second fix round; round 3 is the last
  (call 4555). Its first round's ruling was call 4527: the setup and sizing-apply refusals anchor to command position,
  with no match-anywhere fallback and no split.
- 2026-12-09, wave 12 waits for #4522, which changes `ccd/ccrc`, `ccd/ccrc-sizing` and the sizing-layer and
  slice-limits tests that wave 12 also changes; it is dispatched onto that base once wave 6 merges (call 4556).
- 2026-12-09, the operator approved the settings-file spec (`docs/superpowers/specs/2026-12-08-settings-file-design.md`,
  #4618, merged 2026-12-09): the console may write a fixed list of box settings, and the work is a programme of its own,
  not part of this one (item 1067); the spec landed on its own PR, not this ledger's (call 4563). Its fifth wave, the bootstrap's `--settings <file>`, touches `install.sh` after
  wave 8, so the two coordinate when it starts.
- 2026-12-09, wave 6: Horkos's `rules-mixed` on `deploy/build-release.sh` (the I1 and I2 carry, with its test) is not
  split out; #4472 drew the same reason on the same builder and landed (call 4564).
- 2026-12-09, wave 6, review round 2 (run 5580): one blocker, F1'. `systemd-run --setenv=NAME` with no value exists only
  from systemd 250, and Ubuntu 22.04 (systemd 249) is on the install's floor. The job's proxy, CA and `PIP_*` variables
  reach the unit through a 0600 EnvironmentFile instead, one path on every systemd and never in argv; it amends
  D-9473. F2' to F5' ride the same round; F6', F7' and the minors are carried (call 4578).
- 2026-12-09, wave 6, fix round 2 came back at 423a73fc37: the job's variables reach the unit through a 0600
  EnvironmentFile, a census row covers that file, D-9473 is amended and the engine waiver's `maxDelta` moved from 86 to
  88. F6' and F7' stand in its task note's left-over list. Review round 3 (run 5596) is the last under the cap.
- 2026-12-09, the wave 3 follow-up, review round 3 (run 5587, the last): it can land. F1 is documentation only (the note
  and both guard comments call the residual list "complete by construction", and it is not), and F2 is narrow (`source --`
  and `. --` before the sizing script became allowed in round 2), both behind the verbs' own refusal inside a session.
  Landed at 8bc92a7cd3 and carried as `guards-fix-2` rather than lifting the cap for a fourth review (call 4604).
- 2026-12-09, #4529 left the merge queue twice on pwa tests its files cannot reach (a 5000 ms timeout in
  `pwa/test/instrument-shell.test.tsx`, then an animation-timing assertion in
  `pwa/browser/sheet-stack-hide.browser.test.ts`); re-queued at the same head each time (calls 4609 and 4613), and it
  merged on the third group. A third ejection on pwa would have meant reading the base, not re-queuing.
- 2026-12-09, wave 6, review round 3 (run 5596, the last): it can land. Twelve minor points, A to L (comments, tests,
  and one disk-full return path), are carried as follow-up `bundles-3` rather than a fix round (call 4656).
- 2026-12-09, the wave 3 follow-up `guards-fix-2` opened as run 5621 on its own workspace; its hook edits raise D-9476's
  growth waiver to the measured delta rather than take a new number (call 4658). Its first fast run was red on one
  CPU-ratio case of a known load-flake family, which its one regex change cannot reach; it went to review and the shard
  was re-run once (call 4693). Review run 5633 found it can land, with seven wording points, F1 to F7, carried into
  `bundles-3` (call 4708).
- 2026-12-09, #4522 left the merge queue four times, each time on a different timing or geometry bound in a file it does
  not change: a tap target of 43.99998 px against 44, `ccrc-install-tree`'s personal-tmux.conf case at its 20 s budget,
  `instrument-shell`'s "every route says where you are" at its 5 s budget, and a 249 ms long task against 200 ms. None
  repeated, so each time it went back in at the same head (calls 4684, 4694, 4700, 4704); a local A/B timed the
  instrument-shell case alike on `main` and the branch, so the tight budget is `main`'s. The rule kept: a repeat of any
  one case gets a local A/B before a decision. Both near-limit budgets ride `bundles-3`.
- 2026-12-09, wave 12 dispatched once #4522 merged (run 5566, call 4712). The worker asked (ask 1080) what a 5 to
  10 GiB Linux machine gets, where the joint cap with the test key's built-in 6G leaves the session slice under its
  3 GiB floor. Ruled: there the test key stays unsized and the session slice keeps today's derived value, because
  unsizing it would apply its built-in 24G and leave those boxes worse than today. The joint cap holds only above that
  size, recorded as D-9529 (call 4713).
- 2026-12-10, wave 12, the plateau (call 4729, big): the session slice never shrinks as memory grows, so a bigger machine
  never gets a smaller slice; the joint cap with the test key holds from 16 GiB, and D-9529 is amended. Fix round 1 came
  back at 364cecd5be and went to review run 5651 (call 4732).
- 2026-12-10, wave 12, review 5651: it can land, so #4668 merged and its five important findings F1 to F5 and minors m1
  to m8 are carried into follow-up sizing-4 (call 4735). F3: a 1 to 6 GiB smaller session slice on an opted-in box of 11
  to 16 GiB is intended by call 4729; "no box worse than today" holds on the excess only, and sizing-4 rewords it
  (call 4736).
- 2026-12-10, follow-up `bundles-3` dispatched now, with the held files last, each once its claim frees; D-9530 was
  issued to it in case it found a deviation (call 4730). It waited for the claim on `ccrc-install-tree.test.ts` only and
  carried the session hook's comment twin of `guards-fix-2`'s F1 and F2, because another programme's run held that file
  (call 4737). Wave-done at 5ba2f2730d went to review run 5659 (call 4749).
- 2026-12-10, follow-up `bundles-3`, review 5659: it can land. The classifier change is comment-only (1100 of 1100 corpus
  rows unchanged) and the ten findings F1 to F10 are comment, note or test-gate wording that changes no behaviour, so they
  are carried (call 4768). It found no deviation, so D-9530 is unused.
- 2026-12-10, #4678 left the merge queue three times before it merged, and went back in at the same head each time: at
  12:02Z and 13:04Z on `checks_timed_out`, when the server shards got runners 28 and then 37 to 53 minutes late and
  nothing failed, and at 15:00Z on a browser long-task budget (201 ms against 200 ms) in a Runs tab test it does not
  touch (calls 4782, 4794, 4815). Merged 2026-12-10 at 1a844f87c5.
- 2026-12-10, item 1097 (decide, open): the operator is asked to raise the merge queue's status-check timeout from 60 to
  120 minutes. It waits on them; no run is re-queued in a loop on its account.
- 2026-12-10, wave 8 opened and dispatched now, `install.sh` first and the held files last once their claims free;
  D-9470 is its (call 4744). It is built except Step 1, whose files `ccd/ccrc` (held by sizing-4) and
  `ccrc-install-tree.test.ts` (held by `bundles-3`) it waits for: the install half must not land alone, because a fresh
  box would stop before the finish (call 4751). `bundles-3` has landed; sizing-4 has not.
- 2026-12-10, follow-up sizing-4 (run 5656, #4680), the guard's rules: guard only a lower sized value, keep it when the
  slice's use plus the larger of 1G and a tenth exceeds it or the use is unmeasured, and never guard a pin (call 4743).
  The use is anonymous plus shared memory from the slice's `memory.stat`, never `MemoryCurrent`, whose page cache is
  reclaimable; the guard covers install, update, deploy and `sizing apply`, and a pin always moves. This supersedes the
  use reader of call 4743 (call 4745).
- 2026-12-10, sizing-4, review 5660 (head b4b3419083): sent back for fix round 1 (call 4763). In scope: F1, a FIFO hang
  regression in `deploy/sizing-op.mjs`; F2 and F3, guards without red tests; C1; and the words S1, C5, S4, S5, S7, R3 and
  S3. Carried: S6, C4, S2, C3's narrower mutant and R4 to R7. C1 (call 4764): "every unmeasured shape keeps" covers the
  installed value too, so an unparseable installed `MemoryMax` under a sized value keeps and WARNs, within `ccd/ccrc`'s
  growth cap. One extra test-only push was allowed in that round, because its own new test driver tripped the
  spawn-group pin (call 4774).
- 2026-12-10, sizing-4's fix round came back at 8edef9d901 and its wave-done named the one red fast leg, `pwa`'s
  "every route says where you are" at 5103 ms against 5000, the main-red issue #4622 (call 4779). Review 5666: it can
  land, and no important finding survived the refute pass; its minors are carried (call 4784).
- 2026-12-11, the ledger PR #4706 left the merge queue when a runner was shut down mid-shard with no failing test; it went
  back in at the same head and merged 2026-12-11 at c6d6e10b83 (call 4883). The carried follow-up waits for wave 8's
  claims, because most of its points edit files wave 8 holds (call 4885).
- 2026-12-11, wave 8, review round 1 (run 5723, head ea9b58afa3): one closed-scope fix round (call 4898). F1 was a macOS
  regression: a Mac with Homebrew and no Command Line Tools no longer stopped at exit 5 before any write; F3 was a
  runbook test that did not derive what it claimed; plus F2's words, one new CodeQL alert and chosen advisories. The
  worker's routing effort was raised from high to xhigh for the round. Departure 4, the bundle and `SHA256SUMS`
  downloaded again on every run, was accepted, and the departures were numbered 9566 to 9573.
- 2026-12-11, wave 8, review round 2 (run 5731, head 969779cf87): fix round 2 (call 4918). F1: the manual's command
  stages an older stable tree whose install exits 1 under a failing doctor, so setup never ran; the bootstrap now goes on
  when the install wrote its completed-install record in this run (D-9573). F2: runbook step 2 expected exit 1, a
  missed reader of the new exit 3. Round 3 is the last.
- 2026-12-12, wave 8's fix round 2 edits `docs/manual/README.md`, which another programme's claim held: landed as is,
  because the hunks are disjoint and the merge-tree was clean (call 4988).
- 2026-12-12, wave 8, review round 3 (run 5760, head c29139230b, the last): it can land. No critical or important
  finding; six wording points, N1 to N6 (call 4989). N3, the index's review focus 1 still saying a finished asset is
  not downloaded again (against D-9568), is amended on this ledger PR. N4 is the reason given in #4724's body, which is
  merged, so nothing changes there. N1, N2, N5 and N6 ride `bootstrap-4`. The `horkos` check read ACTION_REQUIRED with
  `proof-not-built` only, which this PR cannot fix and which is not a required check. #4724 merged through the queue
  2026-12-12 at f180db85e8.
- 2026-12-12, follow-up `bootstrap-4` (run 5761) opened once wave 8 merged and its claims freed: the minor points of
  reviews 5659, 5660, 5666 and 5760, wave 8's A4, and five install points to fix if small or keep as residuals; D-9532 is
  its (call 4990).
- 2026-12-12, `bootstrap-4`, review round 1 (run 5762, head 82f756c6c2): sent back for one words-only fix round. F1: the
  sentence the PR added to `deploy/ccrc.env.example` claimed the drop-in stands for every sized value, but a `sized.env`
  line the reader refuses (empty, undecidable or unreadable) skips the gate and renders the 24G default over a refused
  drop-in. The gate is unchanged from the merge base and the sizing op never writes that shape, so the fix is words and a
  residual in `sizing-4.md`, with the sizing-4 plan's rule 3 naming the exception, not a code change (call 4993). A1:
  runbook step 12f names its premise, a box still signed in after the uninstall.
- 2026-12-12, `bootstrap-4`, review round 2 (run 5763, head 1eabee3a72): no finding. The judge's `rules-mixed` (a PR
  that changes a rules file may change nothing else) is carried unsplit, as call 4564 did for wave 6; it is not a
  required check (call 4998). #4765 merged through the queue 2026-12-12 at 08a8a4f658.
- 2026-12-12, wave 11 (run 5766, ticket `proof-1`) dispatched once 3, 8 and 10 had landed. Rulings in its brief: one
  dispatched full run, on the tip it claims, and each further run only on a structured ask naming the failed leg (call
  5007, plan step 3 and D-8266); the `install-e2e` job always runs where the plan says, and only its macOS leg follows the
  existing `macos` input, so a dispatched run without `macos=true` reads "macOS skipped" (call 5008, D-8396; the worker
  adds the line to the wave plan); the privileged containers and `tc` never run on the fleet box; a container leg with no
  working systemd user manager is reported, because the QEMU fallback needs a ruling; the Intel answer is read when the
  wave is built.
- 2026-12-12, ledger: the wave 8 plan's step 8 and its D-9573 entry said the record arm proves "a release from before".
  Review 5760's N1, fixed in the code by `bootstrap-4`, left them for this ledger: they now say the arm proves only that
  the install wrote its completed-install record in this run.

- 2026-12-12 and 2026-12-13, wave 11 (run 5766), rulings made while it was built, each recorded as a big call:
  - The macOS legs enter the fresh user through `sudo -iu`, which has no `gui/<uid>` domain, so `ccrc install` died at
    its service step. A box reached only by SSH must work (done-when 2), so the product gained a `user/<uid>` fallback
    that acts only when `gui/<uid>` is absent (call 5019, D-9472).
  - Every Linux leg ended with doctor FAIL `credentials`: doctor read the seeded upstream row as a setup-token lane. Doctor
    now accepts the login lane the finish signs in (call 5107, D-9591).
  - Doctor FAIL `graphify` on Ubuntu and Debian, a failed code-map venv on Fedora, and the one-box
    `approval-key-colocated` WARN: the first two fixed in the wave, the WARN kept (call 5108, D-9592, D-9593).
  - The proof's driver expects three true WARNs only where the leg measures their cause, and doctor keeps each:
    `snapshot-posture` on every fresh Linux box (call 5145), `disk` on a tmpfs `/tmp` with a product follow-up owed
    (call 5146, D-9598), and `filevault` when `fdesetup` reads Off (call 5168, D-9599).
  - Full run 49028440390: Apple silicon fails at `launchctl bootstrap` into `user/<uid>` under a real ssh login. A product
    follow-up wave fixes it, and the leg stays honestly red until then (call 5195, D-9600). The macOS install legs report
    but do not gate `full-suite` until that follow-up proves Apple silicon green (call 5196, D-9602). The per-call service
    domain (review 5840's F5) goes to the same follow-up (call 5219, D-9618).
  - Review round 3 (run 5870) found four advisory points and no major ones, read without the held-out panel. Accepted
    with known limits: N1 to N4 go to follow-ups, and nothing is pushed to the branch (call 5317). Full run 49083790185's
    Linux legs cleared it for landing after #4826 (call 5348).
- 2026-12-13, the operator amended done-when 3 (item 1135): doctor is green apart from a WARN the person chose and two
  advisory WARNs, named, `snapshot-posture` on a fresh Linux box and `approval-key-colocated` on a one-box install (#4827,
  goals modification 208).
- 2026-12-13, follow-up `proof-budget-1` (run 5872, #4826), review run 5888: one finding stands, F1. The END TO END
  case's 190 s bound, codex's 180 s minimums and the F4 pin's now optional minimum are pinned by no test. Ruled
  configuration, not a guard: deleting a timeout shows up as that case timing out, never as a weaker assertion, and the
  wave's guards, the count checks, went red under both mutations. The F4 pin no longer holds a value, which is the one
  real loss; pinning the minimums is a follow-up (call 5366). The reviewer's A1 and A3, words in the task note and the
  plan, are corrected in this ledger PR; A4 to A6 are follow-ups.
- 2026-12-13, #4785's reopen ran its checks on a merge commit composed before #4826 landed (GitHub recomputes the test
  merge some minutes after `main` moves). Its only red was one load timeout in `ccd-fresh-pick`, green on a re-run of the
  failed jobs; it entered the queue on that, since the queue runs the real composition (call 5384).
- 2026-12-13, after wave 11: done needs two follow-ups, run one after the other because both touch `ccd/ccd`. Wave 13
  makes launchd work over ssh on Apple silicon (done-when 1 names Apple silicon), and wave 14 moves session temp off a
  tmpfs `/tmp` (done-when 3 on Fedora). Intel (D-9601) is not in done-when 1, and `defaults-1` and `defaults-2` may go
  to the settings-file programme (item 1075), so neither is needed for done (call 5388). Whether a FileVault-off WARN
  counts as one the person chose is the operator's reading of done-when 3 (item 1158).

- 2026-12-13, the plan wave for settings: the two settings-defaults follow-ups (`defaults-1`, `defaults-2`) move into
  the settings epic, and the settings plan decides which settings wave carries them. The docs-only plan wave was
  dispatched beside wave 13's review, since it shares no claim with waves 13 and 14. This revises call 5388.
- 2026-12-13, the operator, item 1158: on macOS a doctor WARN for FileVault being off is a WARN the person chose, so it
  does not hold done-when 3 red (goals modification 216; the definition of done's words are unchanged).
- 2026-12-13, the operator, item 1075: the settings-file design
  (`docs/superpowers/specs/2026-12-08-settings-file-design.md`) is built inside this programme, as waves S1 to S8, not
  as a programme of its own (goals modification 219). This supersedes that spec's D7 and the 2026-12-09 ruling on item
  1067.
- 2026-12-14, the settings plan, big calls made against `main`'s code:
  - main's code governs where it and the spec differ; the departures are D-9653 to D-9657, with the narrower choice
    wherever safety is at stake (call 5427);
  - the spec's null-means-default stays (review ruling A5 reversed); key paths follow main's names under D-9658, else
    the spec's; install writes box keys on a first install through the shared writer, as sizing does (call 5433);
  - the plan lands as one document, by waiver of the judge's split (call 5439); wave 13 lands as one PR the same way
    (call 5440).
- 2026-12-14, wave 13's review run 5936 found nothing blocking: it landed as it stood and F1 to F11 rode wave 14's brief,
  F1 named as a residual until then (call 5447). Its observation that the doctor `ccrc install` prints before setup shows
  FAIL lines a reader takes for a broken install was numbered and carried into wave 14 (call 5390).
- 2026-12-14, wave 14: on an installed box the session temp root follows the measured filesystem at update, not only on
  a first install, because RAM-backed session temp is charged to the session; D-9667 says so (call 5463).
- 2026-12-14, settings S1's rulings: a `null` or unconfirmed value over an on/off key is refused with its reason, and S7's
  "on" takes the model and pools from the document and the lanes from the stored consent (call 5442); a fixed widening
  fails closed, D-9676 records `treatAsPublic`, and S7 owns its reversed form (call 5469); G25's null-or-auto half is
  struck, so S7 follows the spec's Tables 3 and 8 (call 5496).
- 2026-12-14, the operator, item 1097: the merge queue's timeout rises from 60 to 120 minutes. It was done, and the item
  is withdrawn.
- 2026-12-14, the operator, item 1167, relayed by the Overlord's coordinator: the Overlord may narrow and widen the
  Automation rows (the Overlord programme's modification 222). S8 is built and reviewed on the narrow reading, and a
  later ticket, `settings-automation-overlord`, reads the widening's design text from `main` once that programme lands
  it.
- 2026-12-14, settings S2 (run 5963, #4959): the fast run is red on one guard, `consolidation-path-guard`, which forbids
  `shared/switches.ts` (owned by another programme) beside `pwa/` paths in one diff. The guard is another programme's
  rule and stands, as a 2026-11-08 precedent ruled for another PR. Task 1, one self-contained commit, is reverted out of
  the PR, and S3 carries the `roll-idle-targets` default as its first task (call 5572).
- 2026-12-15, the order of the remaining work: the masker header follow-up, then the masker long-values follow-up, then
  the settings waves, then the proof. S3 re-derives a bound on the masker's pin, and settings S5 changes the bootstrap,
  so the final proof runs after the settings waves (call 5690).
- 2026-12-15, settings S2's review round 4 (run 6030) found nothing blocking. Its invariant holds and every mutant reds;
  F1 is a load-only red of a time arm that the call-ratio pin backs, and F2 to F5 are wording or a dead guard. S2 landed,
  and F1 to F5 are S3's "Must close" (call 5661).
- 2026-12-15, `masker-header-1`'s review 6031: fix round 1 takes F1 and the small F2, F4 and F5 (call 5659).
- 2026-12-16, `masker-length-1`: every egress and linear-egress text rule is bounded in this wave, and three other
  readers are follow-ups (call 5842). Commit messages already pushed were not
  rewritten; the squash carries them to `main` as they stand (calls 5863 and 5916).
- 2026-12-16, `fleet-tick-catch-1` runs straight after wave 18, as wave 19, before S3 (call 5843). The two lanes that
  `tick()` starts without waiting (the disk-stall lane and the test box sweep), and the pressure sweep's catch, join it,
  each with its own test (call 5933). `watch.ts` was held by another programme's claim; its holder agreed to three named
  edits without the claim, and was sent the merge commit (call 5936). Review 6173's io.ts tail loop, the same unguarded
  shape outside the watcher's tick, joins follow-up `session-stream-catch-1` (call 5982). D-9742 was issued with
  D-9743 and left unused by wave 18, so wave 19 defines it once (call 6002).
- 2026-12-16, settings S3 (run 6186, #5163): at another programme's request, S3 moves the stale Shadow lanes place word
  in the settings catalogue to the Debug page, in one commit with the case that pins it (call 6038). The update intent's
  unknown-word reading in Export was a known limit S3 named, so it is carried as follow-up `intent-unknown-word-1`
  (#5159) rather than widening S3 mid-build (call 6045).
- 2026-12-16, S3's two held paths (`server/src/server.ts` and the architecture spec, each under another programme's
  claim): S3 applied its additive edits at once, in regions apart from the holders', and landed when ready; the holder
  that lands second absorbs `main` (calls 6061 and 6062).
- 2026-12-17, S3's review round 1 (run 6231): F1, the update intent's write decision made inline in delivery code, was
  lifted into an L1 decider, `decideUpdateIntentWrite` in `update/intentBody.ts` (call 6120); the non-blocking points
  were folded into the same fix round, with F5 left to #5159 (call 6121). Round 2 (run 6244) found nothing blocking:
  S3 landed, and its F1 to F3, three test-pin shapes, ride follow-up `settings-pins-1` (#5192; call 6147).
- 2026-12-17, settings S4 (run 6250): `settings-pins-1` and `intent-unknown-word-1` stay carried, since both touch S3's
  files and none of S4's. S4 edits its two held paths (the pool doors in `server/src/server.ts` and their test, and the
  architecture spec) under an order agreed with each holder's coordinator: the one that reaches the queue second
  merges `main` (calls 6154 and 6156).
- 2026-12-18, the architecture spec's holder landed first, so #5201 conflicts with `main` on one row of the spec's
  context table, where both added file names. S4 stays frozen while review 6268 reads its tip, and merges `main`,
  keeping both sides' names, in its fix round or as the landing sync (call 6394).
- 2026-12-18, S4's review round 1 (run 6268): F1, the projects reader ignoring a walk's unreadable names, makes the whole
  section unreadable, decided in an L1 function the `server/src/server.ts` closure calls; F3, D-9898's declared-pool
  refusal, stays the ledgered reading and the note's case claim is corrected; F5, the writers' registration, gets a case
  on the built server. F2, F4, F9 and the `main` merge join fix round 1, F6 goes to the note's known limits and F8 stays a
  known limit (calls 6401 to 6404). The built server runs with sign-in dark, so Apply refuses before any writer: a Check
  case on the real server pins the registration, and Apply's armed path is a named known limit (call 6405). A new claim
  on `server/src/server.ts` by another programme's worker came mid round: S4 touched only its own two places there, after
  the holder's clear or a quiet hour, and the second to land merges `main` (call 6406).
- 2026-12-18, S4's review round 2 (run 6356): F1, the closure's call of the projects verdict having no red test, gets one
  built-server case with an unreadable project folder; F2 to F5, wording and labels, join fix round 2; F6, the account
  door's pre-op checks spelled twice, stays under known limits with no new number (calls 6430 to 6432).
- 2026-12-18, S4's review round 3 (run 6365, the last of the cap) found nothing blocking: S4 landed, with A1 (the new F1
  case does not itself assert which reads were listed) left as optional hardening (call 6473). The queue's first run
  failed only on a test runner teardown error in a file #5201 does not touch, with every test passed, so it was queued
  again at the same head (call 6497).
- 2026-12-19, S5 landed after review round 3 of 3 found nothing critical; its eight findings are known limits in its
  note. `--expect` compares the file layer, never the environment-first view, and a value the box calls `refused` stays
  uncomparable, so the console names a hand repair for it (call 6658, a big call; D-9962).
- 2026-12-19 to 2026-12-21, the review order. An operator directive put every product change behind a tracked issue, a
  Vision change, a spec PR with its Promise delta, then a tests PR and an implementation PR per slice, each head checked
  by the pinned preflight kit. S6 was held with its work kept, then resumed under that order: the settings spec PR
  #5575, the pairing spec PR #5577, the tests PR #5598 and then the implementation. A red preflight never merges: a
  rules-file change lands in a rules-only PR first (#5613). Promise ids are issued by the kit's sync, in the order the
  reviewer and the Overlord set, never by hand; a second PR claiming the same ids waits for the first to land.
- 2026-12-21, host pairing (item 1426, a big call). The duty the operator gave this programme, secure pairing of the
  server and fleet boxes for the desktop app, runs as its own waves after S6, installer-owned and on the same review
  order: no plaintext token handoff, no second settings writer, and valid pairings kept. The Desktop owner's rulings D8
  to D13 shaped the spec (#5577, then #5618): D13 carries `wss` only in the first slice, with no proxy and no redirects,
  and any `ws` answers 13 (unmeasured). The pair-status tests are prepared but stay local until their Promise ids can be
  issued.
- 2026-12-21, the Intel macOS source install timed out building cmake through Homebrew in an install-e2e run. It stays
  evidence under the advisory Intel leg (D-9602); support is not changed and no gate is weakened.
- 2026-12-22, the pair-status tests (the first host-pairing slice, #5630). Their Promise ids, HPAIR-1 to 4 and OVD-S116
  to S127, were issued by the pinned kit against `main` at ea3fc20011, once the PR ahead of them (#5596) had landed; the
  one other open ids PR (#5515) claims none of them. The pending record that pair-step's first write leaves is pinned by
  pair-step's own tests PR, not by a plan PR (call 7173).
- 2026-12-22, the tests' connection fixture observes the processes it starts; it is not network isolation. The Desktop
  owner accepted its two gaps (a bash `/dev/tcp` redirection, and node run by absolute path without `NODE_OPTIONS`) for
  the pair-status tests PR only, with no claim of universal isolation, keeping the six negative mutants and the passing
  control as evidence. The check owed before the implementation lands (under Carried constraints) is recorded in the
  test case's comment, the run's note and this ledger, not in the plan delta, whose header must equal the spec's (call
  7175).
- 2026-12-22, the Desktop owner asked for one test correction before the queue: S116 pins strict host-key checking
  against the trusted server identity, BatchMode and no agent forwarding on the preflight's ssh command line, so a
  permissive ssh config cannot loosen them; an unknown or changed host key refuses with 12 (unreachable), with no
  prompt, no `known_hosts` write and no pairing write; a mutant that turns checking off goes red. The ids stay the same.
  No connect refusal in this slice writes a pairing file: the first pairing write is pair-step's.
- 2026-12-22, goals modifications 273 and 274 name no pull request, and the goals marker marks by one, so neither is
  marked. The ledger PR #5626's merge, recorded here and in the run's note, is their evidence, and nothing rewrites
  them (call 7180).

## Carried constraints

- The repository is public: no private names, hosts or paths in code, docs, commits or PRs.
- The console's account gate is not changed by this programme (D14): Claude sign-in happens in the terminal.
- An installed box sees no change from an update until its operator opts in (D8, D12).
- The `feat/go-core` and `feat/windows-port` branches touch `deploy/build-release.sh`, the release workflows,
  `install-session-hooks.sh` and `deploy/deploy.sh`. A wave that edits those files says so in its PR body, so the merge
  with the Go core is visible.

- Owed before the host-pairing implementation lands (the Desktop owner's rulings of 2026-12-22): transport coverage
  measured on a disposable Linux host, child processes included, with independent network observation or isolated CI,
  and no live probes or credentials; an unsupported `ws` URL exits before any transport; no path in the implementation
  that the fixture does not observe; and the implementation's tests carry the status check's ssh protections (strict
  host-key checking, BatchMode, no forwarding, and 12 with no write on an unknown or changed host key).

- Landed: follow-up `bundles-3` (#4678, merged 2026-12-10): it carried the minor points of reviews 5596 (A to L) and 5633
  (F1 to F7) and the two test budgets of #4522's queue ejections (`ccrc-install-tree`'s personal-tmux case and
  `instrument-shell`'s route case), and found no deviation (D-9530 unused).
- Landed: follow-up `guards-fix-2` (#4657, merged 2026-12-09), which carried review 5587's points on #4529 (call 4604):
  - F1: drop "complete by construction" from the task note and both copies' comment blocks (the hook's and the
    classifier's), and name the open classes alike in all three (a redirection word between a wrapper and the program
    or before an assignment, a here-string, `>|`, `{fd}>` or one glued to the program name, a sourced sizing script
    taking its verb from positional parameters, a non-numeric duration, a glob in the program name, five `{` groups);
  - F2: accept an optional `--` after `source` and `.` in the sizing script's rows (`SIZERUN` in the hook,
    `SIZING_SCRIPT_RUN` in the classifier), with a corpus row for each and a mutant that reds it;
  - M1 to M5: wording in the task note and in two test comments (account mode answers nothing for the sizing rows,
    six callers not two, the kit-find cost comment, CPU time not wall time, the 64 KB account ratio);
  - the trade that a wrapper followed by a redirection now reads differently from `main`, named in the residual list
    beside `ssh -t` and `runuser`.
- Landed: follow-up sizing-4 (#4680, merged 2026-12-10), which carried review 5651's F1 to F5 and m1 to m8.
- Landed: follow-up `bootstrap-4` (#4765, merged 2026-12-12 at 08a8a4f658; run 5761, calls 4990, 4993 and 4998). It
  carried reviews 5659 (on #4678), 5660 and 5666 (on #4680) and 5760's N1, N2, N5 and N6 (on #4724), and wave 8's A4;
  its task note `bootstrap-4.md` lists each item with its commit. D-9532 went unused. Kept as residuals, each with its
  reason in that note: the keep-alive kill with no `wait`, a bound on a stalled private-Node fetch, `sudo -n` before the
  grant, the profile line on a non-login shell, and root mode with `SUDO_USER`. `sizing-4.md` gains two residuals:
  removing a stood drop-in and then updating while the slice's use is above the new cap, and a `sized.env` line the
  reader refuses falling to the 24G default over a refused drop-in (review 5762's F1). 5760's N3 was amended on #4763 and
  N4 is a merged PR's body; neither changes.
- Open follow-ups, not needed for done: Intel's Homebrew dependency step has no bound and no progress line of its own
  (D-9601); review 5870's N1 to N4 on wave 11 (call 5317); review 5888's F1, the F4 pin's minimum, END TO END's
  190 s and codex's minimums pinned by a test, and its A4 to A6 (call 5366); the role suite's pty-runner guard
  (`platformDeadline(19_000)`), which a loaded test box can still trip (ticket `install-role-guard-1`, whose title cites
  call 5519; the call is 5524); review 5965's F1 to F6 and F8 to F10 on wave 14 (ticket `tmpfs-review-5965-1`); the
  session temp layout's follow-up (ticket `tmpfs-s-layout-1`); review 5968's A1 and A2 on S1; and the Overlord's
  Automation rows (ticket `settings-automation-overlord`). `defaults-1` and `defaults-2` are in the settings epic now.
  From waves 17 to 19: three follow-ups for the readers wave 18 left (call 5842); `session-stream-catch-1` (the session stream and feed, and io.ts's tail loop, call
  5982); `tick-comments-1` (review 6173's F3); and `update-kept-budget-1` (a time budget in the kept-version update
  suite, red once under load on wave 19's fast run and green on its re-run). From wave 20: `settings-pins-1` (#5192,
  review 6244's F1 to F3) and `intent-unknown-word-1` (#5159). From wave 21, known limits in `settings-2c-1.md`: the account
  door's pre-op checks spelled twice (review 6268's F6, kept with no new number after review 6356's F6), which rides the
  next settings wave that touches that door, and Apply's armed path, pinned through Check (call 6405). Review 6365's A1
  is optional hardening for a later settings wave. Kept as known limits: review 6173's F4 and
  review 6185's three task-note wording points on wave 19.
- Kept as residuals in `bootstrap-2.md` (wave 8): A3 (the runbook's eleven-asset count is not tied to the release
  workflow), A11 (the "doctor exited 3" report string, kept because `rollout` matches it), A13, the TLS-only trust of
  Claude Code's and Homebrew's installers, and linger inside the grant.

## Next-wave brief

State on 2026-12-22, later: the docs PR #5627, the ledger PR #5626 and #5596 have merged, so the pair-status tests' ids
were issued (HPAIR-1 to 4, OVD-S116 to S127). Their tests PR #5630 is in one focused fix round (S116's ssh protections)
before the queue. Next on run 6456, once #5630 lands: the read-only pair-status implementation, with the kit's Promise
sync and the checks owed under Carried constraints (the merged plan's step 2); then pair-step's tests, which carry the
pending-record pin (call 7173), and its implementation (step 3); then the plan's remaining delivery steps. Waves left: 3
to 6.

State on 2026-12-22, morning (kept for the record): settings S6 (#5615) has merged. Run 6456 stays open for its docs PR (the root `CLAUDE.md` export
sentence and `agent/CLAUDE.md`'s paragraph for the `settings-write` op) and the local pair-status tests, whose Promise
ids wait for the PR ahead of them to land. Waves left: 3 to 6 (S7 to S9, `defaults-2` and the host-pairing slices, some
of which may share a wave, and the final proof). Every wave follows the review order above.

State on 2026-12-18, evening (kept for the record): settings S4 (#5201) has merged. Settings S5 (run 6386, ticket `settings-3`) is building
with three D-numbers issued, which its plan defines. Waves left: 3 to 6 (S5 to S9 and `defaults-2`, some of which
may share a wave, and the final proof).

S5's brief carries an order agreed with another programme for `ccd/ccrc`, whose claim is held there: S5 edits it under
that order without taking the claim, and the coordinator relays any fix round of the holder's that touches the file.
`settings-pins-1` and `intent-unknown-word-1` stay carried; neither touches S5's files.

State on 2026-12-18, morning (kept for the record): settings S3 (#5163) had merged, and settings S4 (run 6250, #5201)
was in review round 1 (run 6268), merging `main` for one context-table row of the architecture spec before it landed.

S4's brief carried its two held-path orders: it edits the pool doors in `server/src/server.ts` and their test under
the holder's claim, leaving that holder's import line, its 409 refusal, its projection comment and its test case as
they stand, and adds only file names to the architecture spec. Whichever of S4 and the holder reaches the queue second
merges `main`.

State on 2026-12-16 (kept for the record): settings S2 (#4959) and the follow-ups `masker-header-1` (#5027),
`masker-length-1` (#5123) and `fleet-tick-catch-1` (#5134) had merged, and settings S3 (run 6186) was building.

S3's brief carries, first, the `roll-idle-targets` row default (`coordinators` to `all`, the default in force since
D-8276), in a diff that touches no `pwa/` path (call 5572), and S2's review F1 to F5 as its "Must close" (call 5661).
Two of its paths are held by other programmes' claims (the architecture spec and `server/src/server.ts`): it edits them
last, once the coordinator has agreed an order with each holder's coordinator. The settings waves keep the plan's
file-owner table; a file another programme's guard owns goes in a PR of its own, or in a wave with no `pwa/` path.

Waves 2, 4, 7 and 9 were dispatched together on 2026-12-06, each on a fresh workspace, routed as the matrix's
"worker executing a spec'd plan" row (Opus · high, Sonnet · high subagents, no workflow, compact at 40). Each brief
points at the index and its own wave file, and carries:

- wave 2: wave 9 shares `ccd/ccrc` and `shared/api.ts` in other hunks (the second to land merges `main`); say what
  `ccd-cap-scopes` does when the installed settings library is absent, with a case.
- wave 4: the pin file is `deploy/node-pin.conf`, with a test that runs the real `_inst_tree` and finds the pin in the
  placed tree; the bundle smoke runs under a scratch HOME with no agent token in its environment.
- wave 7: the bash 3.2 scan takes the file to check, so wave 5 can hold `ccd/lib/private-node.sh` with it; every
  question reads `/dev/tty`.
- wave 9: setup's questions from `/dev/tty` (call 3696), a pty case with a pipe on stdin; doctor has no `git_name`
  check.

What the later briefs carry from the plan's last review:

- wave 3: compare only the `settings` array, read by the same tree's `ccrc` before and after; a characterization
  test, not red-first.
- wave 5: no `ccrc install --private-node` route; pass `--private-node` only to a staged `ccd/ccrc` that knows it, with
  a red case on an older staged tree; the flip-back scrub test records the Node of a spine step that always runs; every
  file that lists `ccd`'s libraries (`git grep -n model-aliases`); a doctor case against the placed tree's own pin;
  doctor's Node probes named by their real checks; the minor points on `CCRC_NODE`, an empty current version,
  `--detach`, a stale `.node`, the atomic write's temporary name and the floor passed in.
- wave 6: implied after wave 4 through wave 5; the code-map build's `building` WARN on a fresh box.
- wave 8: run setup with stdin from `/dev/tty` when it opens; the re-run case reuses only the Node and Claude Code;
  in the real-doctor case `ccrc` is a recorder for `setup` and `install` and real for `doctor`, and one `loginctl`
  stub serves the bootstrap and the doctor fixture; read `deploy/node-pin.conf`.
- wave 10: the linger change also turns `ccrc-install-landing`, `ccrc-install-units`, the doctor fixture's healthy
  skips and the fleet doctor test; sweep `git grep -n -i linger -- server`.
- wave 11: the pipe case gets its own assertions (exit 0, git identity set, console served, steps skipped) or a
  following `overlord setup`; the container user's `sudo` is passwordless; `CCRC_*` values ride inside the remote
  command; whether the fresh user can use the runner's Homebrew.
