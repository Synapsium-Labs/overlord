# Effortless install, wave 13 `launchd-1`: launchd on a Mac reached over ssh

Run 5902, wave 13 of 14 (ticket `proof-launchd-1`). The plan is
[`docs/superpowers/plans/2026-12-13-effortless-install-w13-macos-launchd.md`](../../plans/2026-12-13-effortless-install-w13-macos-launchd.md),
bound by the plan index's Global constraints. A block of four deviation numbers was issued to this run; all four,
D-9638 to D-9641, are defined in the plan.

## What this wave fixes

Wave 11's full run 49028440390 reached the Apple silicon installer through a real ssh login, and the service step failed:
`launchctl bootstrap` into `user/<uid>` answered `5: Input/output error` twice (D-9600). Wave 11's review also found that
nothing records the domain a job was started in (D-9618), and the macOS legs were made advisory until this wave (D-9602).

## The dispatches of `install-e2e.yml` on this branch

| # | run | tip | what it ran | Apple silicon result | what it showed |
|---|---|---|---|---|---|
| 1 | 49136099552 | `7c00f5795e` | the temporary probe, Intel left out | red at the drive step, as expected: the probe step reported, then the unfixed install failed as in wave 11 | the cause, below |
| 2 | 49138952327 | `3278102ba5` | the fix, the real workflow, Intel back | red, one step later | the job bootstrapped into `user/502` and stayed up; drive checks a to d passed; timed run 138.3 s; the final doctor failed `secrets-backup-excluded` (D-9640). Every Linux leg and `times` green; Intel red (D-9601, advisory) |
| 3 | 49146965462 | `84d0f1f7b2` | the D-9640 fix | red at the one command's exit | drive checks a to e passed, the driver's own doctor with no FAIL (`secrets-backup-excluded` PASS); timed run 124.4 s, first question at 95.9 s. The one command exited 1: its own final doctor failed `graphify-path`, run on the bootstrap's PATH, which lacks `~/.local/bin` on a fresh Mac (D-9641; dispatch 2 had it too, behind D-9640). Every Linux leg green |
| 4 | 49153099052 | `d19ec54ef1` | the D-9641 fix | **green end to end** | the one command ended with exit 0; timed run 142.2 s, first question at 110.8 s; drive checks a to e passed; the bootstrap's final doctor "85 checks (31 skipped), 54 verdicts: 51 passed, 3 warned, 0 failed". Every Linux leg green; Intel advisory (D-9601), red at the drive step |
| 5 | 49184357671 | `5b2f87d15c` | fix round 2's code tip, the coordinator's one further grant: the refusal's check now runs before every write and bootstrap into `user/<uid>` | **green end to end** | the one command ended with exit 0; timed run 98.6 s, first question at 70.1 s; the transcript reads "app.ccrc.ccrc bootstrapped into user/502 and re-measured still up", and the session's job was enabled too, so the check ran on a fresh box and refused nothing; drive checks a to e passed; the bootstrap's final doctor "85 checks (31 skipped), 54 verdicts: 51 passed, 3 warned, 0 failed". Every Linux leg green; Intel advisory (D-9601), red at the drive step as in dispatch 4: the one command did not finish within 25 minutes and asked no question past consent |

Dispatch 4 is the proof the plan's task 5 asks for. One observation, left for the coordinator: the doctor `ccrc install`
prints at its own end, before `setup` runs, still shows three FAIL lines on a fresh Mac (`git_email` and `credentials`,
which `setup` then answers, and `graphify-path`, the PATH D-9641 corrects for the final doctor only). The one command
does not exit on that doctor, so the leg is green, but a person reading the transcript sees them.

## The cause

Dispatch 1 ran a temporary probe as the fresh user over the leg's ssh login. That session's `launchctl managername` is
`Background`; `print gui/502` answers 125 and `print user/502` shows `session = Background`. Into `user/502`, launchd
refused (rc 5, the wave 11 error) a job file with no session key, with `ProcessType` Background only, with
`LimitLoadToSessionType` Aqua, and with the product's own keys; it accepted, and ran, the same file with
`LimitLoadToSessionType` `Background`, with the array of Aqua and Background, and the product's keys plus `Background`.
Root saw the same. Every bootstrap into `gui/502` answered 125. So `user/<uid>` takes only a job that names the Background
session, and the product named none (D-9638). The fix writes `Background` alone for a `user/<uid>` box, never the array,
so a later desktop login does not start a second copy in `gui/<uid>`.

Dispatch 2, the first run past the service step, then met the next thing on a fresh Mac: the secret directory is made
after the install, by the console's server, and nothing excluded it from Time Machine (D-9640, plan task 6).

Dispatch 3 got the driver's doctor clean, and left one FAIL in the bootstrap's own final doctor: `graphify-path`. That
doctor ran on the PATH the bootstrap started with. A Mac's doctor cannot read a running session's PATH (Linux reads it
from `/proc`), so it measures its own, and on a fresh Mac that PATH lacks `~/.local/bin` until a new terminal reads the
profile line the bootstrap wrote. The final doctor now runs with `~/.local/bin` first once that line stands (D-9641,
plan task 7).

## D-9618: recorded, not booted out in both

Each box records `user` in `~/.ccrc/launchd-domain` when launchd accepts a job into `user/<uid>`. `_svc_bootstrap` is the
one writer and the one place `launchctl bootstrap` runs, and `_svc_domain` reads the record first, with builtins. A
`gui/<uid>` box writes nothing. The plan's task 3 gives the argument.

## Fix round 1 (review 5903)

The coordinator's rulings (mail of the fix round) took F1, F2 and A1 to A3, and ruled A4 as intended. Plan task 8 has
the items.

- F1: the reviewer's sequence (a Mac installed at the desktop, its desktop user logged out, reached over ssh, then a
  bootstrap into `user/<uid>`) recorded `user` beside job files that the next desktop login loads into `gui/<uid>`.
  The mechanism chosen: `_svc_bootstrap` refuses a bootstrap into `user/<uid>`, with no launchctl call, while any ccrc
  job file lacks the session line. That did not yet keep the box the desktop's: the writer had already rewritten its
  job file for `user/<uid>` (review 5922 F1). Fix round 2 moves the refusal before the writers, and only then does the
  box stay the desktop's, as before D-9638, its job files unchanged. Not chosen: recording only when
  the bootstrapped file carries the line (it always does, since the writer just wrote it for `user/<uid>`, so the
  record would still be written), and booting out a `gui/<uid>` copy first (no `gui/<uid>` domain exists while the
  desktop user is logged out, so there is nothing to boot out then). Not chosen either: having `_svc_domain` answer
  `gui/<uid>` for such a box, because a box with a job file left behind by an earlier failed ssh install would then
  refuse its own reinstall.
- A3: a plain uninstall takes the record away through `_svc_record_domain none` once no ccrc job file is left, and
  keeps it while a session's job file stands.
- A1: `_auth_job_cmp` asks `_svc_session_type_to` for the line.
- A2: the final doctor has `~/.local/bin` first even when the PATH held it further back.
- F2: the PR body names the Go core and Windows port branches.
- Not re-proved on a real Mac: the wave's four install-e2e dispatches were spent. A fresh box has no ccrc job file before
  its first bootstrap, and every job file the install writes for `user/<uid>` carries the line, so the proof's path does
  not reach the refusal.

## Fix round 2 (review 5922)

The coordinator's rulings took F1 to F4, A-a and A-c, carried A-b as a documented edge, accepted the growth waivers,
and granted one more `install-e2e.yml` dispatch on this round's final tip. Plan task 9 has the items.

- F1: one helper, `_svc_desktop_refusal`, identical in both scripts, decides the refusal before anything is written.
  The three job writers ask it before they write, each passing the file it is about to replace (the session job's
  `_svc_write_session_plist`, the console job's `_inst_units_darwin`, the DuckDNS job's `_exp_ddns_units`), and
  `_svc_bootstrap` asks it before launchd. A refused act leaves every job file byte for byte as it was. The session's
  own desktop-era file alone does not refuse, because the writer replaces it, as round 1 already allowed.
- F2: the refusal answers `_SVC_REFUSED` (210, a status no launchctl call gives) with its reason in `_SVC_REFUSED_WHY`.
  The helper prints nothing; `_inst_enable_darwin` stops at once with the reason, and `ccd start` and `ccd enable` print
  it where they printed "unit installed? lingering?".
- F3: the DuckDNS job's DEGRADED line names the refusal and the file, with no launchctl line to run around it.
- F4: `uninstall --purge` keeps `~/.ccrc/launchd-domain` while a ccrc job file stands, and says so.
- A-a, A-b (plan text) and A-c (the `ccd/ccd` waiver's reason).
- The round's install-e2e dispatch, row 5 of the dispatches table above: green end to end on the round's code tip.
  This note's row is the one commit after it, and it changes only this note and the plan.

## Local runs

Every run went through `ccrc test` on the test box, from `server/`, after `git fetch origin main`.

- The first full set after the implementation was red: `ccrc-auth.test.ts` failed 126 cases, because the job proof
  expected one variant of the job file's bytes (plan task 2 fixed it: 419 passed, 15 skipped).
- On the D-9640 tip: `ccrc-svc-domain` 38/38, `ci-pipeline` 160/160, `deviation-refs` 35/35, and `macos-platform`,
  `ccrc-install-tree`, `ccrc-update-fetch` and `ccrc-update-kept` 505 passed, 20 skipped. `ccrc-expose`,
  `ccrc-darwin-job-helpers`, `ccrc-doctor-core-auth`, `ccrc-install-landing`, `ccrc-settings-census`,
  `ccrc-versioned-audit`, `ccd-svc-real-home`, `ccd-harness-containment` and `ccd-supervised-start` passed. The two
  update suites timed out once in a large batch under load and passed alone.
- On the D-9641 tip: `install-bootstrap`, `install-sh`, `install-e2e`, `ci-pipeline`, `ccrc-svc-domain`,
  `deviation-refs`, `topology-clean`, `anchors` and `citations`, 9 files, 990 passed; `ccrc-install-tree`,
  `macos-platform` and `runbook-holds`, 267 passed, 14 skipped. The D-9641 cases were red before the change (the two
  positive ones), and their two controls green.
- Shellcheck, run directly (the ratchet suite did not finish on the test box): `ccd/ccrc` and `install.sh` give the same
  findings on this branch as on `main`.
- The PR's fast run on `84d0f1f7b2` then failed four whole-tree guards this set did not name: `ccd-contexts` (no row
  for `_svc_session_type_to`, `_svc_record_domain` and `_svc_bootstrap`), `ccd-tick-diet-equivalence-static` (the new
  out-var form `_svc_session_type_to` was not planned), `settings-defaults-census` (no row for `launchd-domain` and its
  `.tmp`), and `spawn-group-pin` (a third timed `bash` spawn in `macos-platform`). The fix adds the rows and the form,
  and the new spawn goes through `spawnSyncGroup`. Those five files: 212 passed, 11 skipped.
- Fix round 1, red first: R8 and R11 (in both scripts), U1, J3 and the new D-9641 case failed before the fix, each on
  the behaviour it pins, and their controls passed. After it: `ccrc-svc-domain`, `install-bootstrap`, `install-sh`,
  `macos-platform` and `ccrc-auth`, 1093 passed, 26 skipped; `ci-pipeline`, `install-census`, `ccrc-uninstall`,
  `ccd-tick-diet-equivalence-static` and `settings-defaults-census`, 387 passed, 4 skipped; `ccd-contexts` and
  `spawn-group-pin`, 27 passed; `ccrc-install-tree`, 92 passed, 3 skipped; `deviation-refs`, `topology-clean`, `anchors`
  and `citations`, 113 passed; `ccrc-expose`, `ccrc-darwin-job-helpers`, `ccd-supervised-start` and
  `ccd-svc-real-home`, 134 passed, 7 skipped. The shellcheck ratchet did not finish here: the test slice's memory cap
  killed it twice, beside other sessions' runs. The changed functions, linted alone at its severity (`-S warning`), give
  no finding, and the PR's fast run runs the ratchet.
- The PR's fast run on `1b2869b5ff` was red on two files. The god-file growth check (`growth-check`, which measures only
  in CI unless `GROWTH_CHECK=1` is set, so this set had skipped its rows) failed `ccd/ccd` at +47, `ccd/ccrc` at +58
  and the program row at +47, over the limit of 40; plan task 8 adds the two waivers. Reproduced here with
  `GROWTH_CHECK=1`: 3 failed, then 104 passed with the waivers committed. `session-hook-atcmd-linear` failed one
  CPU-time ratio case on the loaded runner (10296 against 7317 cpu ms, bound 9512); this branch does not touch the
  session hook, and the case passed alone here (8597 against 8092, bound 10520). `deviation-refs`, `topology-clean`,
  `anchors` and `citations` on the waiver commit: 113 passed.
- Fix round 2, red first, in a scratch checkout of `f914c4d95e` with the new cases: W1, C1 and D1 failed, eight cases,
  each at its byte check; W3, E1, F4 (a job file standing) and R8 failed on what they pin; W2 and F4's control passed.
  After the fix: `ccrc-svc-domain`, `ccrc-uninstall`, `ccrc-expose`, `ccrc-expose-artifacts`, `ccrc-doctor-exposure`,
  `darwin-role-plist`, `ccrc-install-units`, `macos-platform`, `darwin-process-type` and `ccrc-darwin-job-helpers`,
  796 passed, 40 skipped; `install-census`, `ccrc-auth`, `ccrc-settings-census`, `ccd-tick-diet-equivalence-static`,
  `ccrc-svc-domain`, `settings-defaults-census`, `ccd-supervised-start`, `ccd-swap-pin`, `ccd-harness-containment`,
  `spawn-group-pin`, `ccd-svc-real-home` and `ccrc-install-tree`, 833 passed, 22 skipped; `deviation-refs`,
  `topology-clean`, `anchors`, `citations` and `ccd-contexts`, 128 passed; the growth check armed (`GROWTH_CHECK=1`,
  `ccrc test --local`), 104 passed. Each changed function, linted alone at `-S warning`, gives the same findings as
  before (none, or the one it already had).
