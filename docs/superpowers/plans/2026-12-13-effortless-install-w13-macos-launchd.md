# Effortless install wave 13: launchd on a Mac reached over ssh (`proof-launchd-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). This wave's deviations are
defined in its own "Deviations found" section below.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the Apple silicon leg of `install-e2e.yml` is green end to end: the one command, run by a fresh user reached
over an ssh login, ends with the console's service running and a doctor with no FAIL, and its time is recorded. The leg
gates again.

**Why:** wave 11 (#4785) left it red. Done-when 1 names macOS (current, Apple silicon), so the programme cannot close
until it is green. The wave 11 plan's entries D-9600 (the bootstrap fails), D-9618 (the domain is recomputed on every
call) and D-9602 (the macOS legs are advisory until this wave) are this wave's brief.

**Run:** 5902, wave 13 of 14. Task note:
[`docs/superpowers/programs/effortless-install/launchd-1.md`](../programs/effortless-install/launchd-1.md).

## The cause (measured, task 1)

Measured in install-e2e run 49136099552 (dispatch 1, tip `7c00f5795e`), on the Apple silicon runner, as the fresh user
reached over the leg's ssh login (D-9638):

- `launchctl print user/<uid>` answers `session = Background`, and `launchctl managername` answers `Background`. The
  user has no `gui/<uid>` domain (`print gui/<uid>` answers 125), so D-9472's fallback picks `user/<uid>`, as built.
- A job file with no `LimitLoadToSessionType`, which launchd reads as Aqua, the desktop session, is refused there:
  `bootstrap user/<uid>` answers `5: Input/output error`. So is one with `LimitLoadToSessionType` `Aqua`, one with only
  `ProcessType` `Background`, and one with every key the product writes. Root gets the same answer.
- The same files with `LimitLoadToSessionType` `Background` (or an array that holds it) are accepted, and the job runs.
- So the lead in D-9600 was right: the product's job files name no session, and `user/<uid>` takes only Background jobs.

## Files

- Modify:
  - `ccd/ccrc` and `ccd/ccd`: `_svc_domain` and the launchd arm of the service functions, and every plist writer
    (`_svc_write_session_plist` in both, `_inst_plist_server`, the expose job). The two copies of each shared function
    stay identical, and `server/test/ccrc-svc-domain.test.ts` pins that.
  - `server/test/ccrc-svc-domain.test.ts`: the red-first cases.
  - `.github/workflows/install-e2e.yml`: the `macos` job gates on Apple silicon again
    (`continue-on-error: ${{ matrix.arch == 'intel' }}`), and its comment says so.
  - `server/test/ci-pipeline.test.ts`: the pin that holds the advisory follows it (D-9602).
  - `ccd/ccrc`'s `_auth_job_cmp`: the job proof asks the writer for the session line the job file carries (task 2).
  - `ccd/ccrc`'s `_inst_lane_state` and `server/test/macos-platform.test.ts`: on a Mac the install makes the secret
    directory and excludes it from Time Machine (task 6, D-9640).
  - `install.sh`'s final doctor and `server/test/install-bootstrap.test.ts`: the doctor runs with `~/.local/bin` first
    once the profile line stands (task 7, D-9641).
  - The whole-tree guards' rows for the new functions and the record: `ccd/contexts.tsv`,
    `server/test/ccdTickDietRunner.ts` (the out-var form `_svc_session_type_to`) and
    `server/test/settings-defaults-census.test.ts` (`launchd-domain` and its temporary file).
  - Fix round 1 (task 8): `_svc_bootstrap` and `_svc_record_domain` in both scripts, `_uninst_units` and
    `_auth_job_cmp` in `ccd/ccrc`, and `install.sh`'s final doctor, with their cases in `ccrc-svc-domain.test.ts` and
    `install-bootstrap.test.ts`.
- Temporary, removed before review: `.github/e2e/macos-launchd-probe.sh` and its two steps in `install-e2e.yml`, and
  the Intel leg's removal from the matrix for the diagnostic dispatches.

## Tasks

### Task 1: measure the cause on Apple silicon

- [x] A temporary probe (`.github/e2e/macos-launchd-probe.sh`) bootstraps throwaway jobs that differ by one key each
  into `user/<uid>` and `gui/<uid>`, as the fresh user over the driver's ssh login, then as root for launchd's richer
  errors and its own log lines. One dispatch of `install-e2e.yml` on this branch, Intel left out for that run.
- [x] Record the run id and what each variant answered in the task note, and the cause in this plan's "The cause".

### Task 2: the job file says which session it is for (red first)

- [x] `_svc_session_type_to <var> [<domain>]`, one function, identical in `ccd/ccd` and `ccd/ccrc`: it sets the
  variable to `  <key>LimitLoadToSessionType</key><string>Background</string>` and a newline when the domain (given, or
  else `_svc_domain`'s answer) is `user/<uid>`, and to nothing otherwise.
- [x] `ccrc auth`'s job proof (`_auth_job_cmp`) compares the job file to the writer's bytes. Those now depend on the
  domain, and an auth run can see another domain than the install did, so the proof reads the file first and asks
  `_inst_plist_server` (its sixth argument) for the variant the file carries: the whole line in its place, or none.
  Any other difference still refuses. Found by `ccrc-auth.test.ts` (126 red before this item, all green after).
- [x] Every job file writer puts `${_svc_st}` at the start of its `ProcessType` line: `_svc_write_session_plist` in both
  scripts, `_inst_plist_server` (the console's job, and the bytes `ccrc auth`'s job proof expects) and the DuckDNS job
  in `_exp_ddns_units`. A `gui/<uid>` box writes the same bytes as before.
- [x] Only `Background`, never an array that also holds Aqua: a desktop login loads every agent whose file admits Aqua
  into `gui/<uid>`, which would start a second copy beside the one in `user/<uid>`.
- [x] Cases P1 to P4 in `ccrc-svc-domain.test.ts`, red on `main`: the line is there for `user/<uid>` and absent for
  `gui/<uid>` with nothing else changed, in each script's session job and the console's job, and every `ProcessType`
  line in both scripts starts with `${_svc_st}`.

### Task 3: the domain a job was started in is recorded (D-9618, red first)

**Recording, not booting out in both (D-9639).** The record is one word, `user`, in `~/.ccrc/launchd-domain`.
- `_svc_bootstrap <domain> <plist>`, identical in both scripts, is the only place `launchctl bootstrap` runs. When
  launchd accepts a job into `user/<uid>`, it calls `_svc_record_domain`, the record's one writer, which writes the word
  by rename.
- `_svc_domain` reads the record first, with builtins, and answers `user/<uid>` while it stands. Otherwise it answers
  as before: the console owner gets `gui/<uid>` with no launchctl call, and anyone else gets one probe.
- A `gui/<uid>` box writes nothing, so it answers exactly as before. A plain uninstall takes the record away through
  its one writer (`_svc_record_domain none`) once no ccrc job file is left. It keeps the record while a session's job
  file stands, because an uninstall leaves sessions to ccd and the record still says where that job runs.
  `--purge` keeps it on the same terms (review 5922 F4, task 9). So a later install decides its domain afresh only on a
  box with no ccrc job file left: a session's job file and the DuckDNS job's outlive a plain uninstall and keep the
  record (review 5903 A3, task 8; review 5922 A-a).
- Why recording: every caller already asks `_svc_domain`, including stop, bootout, the loaded check, kickstart, the
  status and restart hints and doctor's remedy lines. Fixing that one answer fixes them all. Booting out in both
  domains would fix only stop and bootout: print, kickstart and the hints would still have to guess, and every stop
  would cost a launchctl call per domain on the supervise path.
- Why one record per box and not per job: a session started after a desktop login must land beside the server, not in
  a second domain. One domain holds because nothing writes or starts a job for `user/<uid>` while any other ccrc job
  file admits the desktop (`_svc_desktop_refusal`, tasks 8 and 9): a box installed at the desktop stays the desktop's,
  its job files unchanged.
- Why the record is not `gui`: a box whose record said `gui` would be wrong after a reboot reached only over ssh, where
  no `gui/<uid>` exists. Without a record, that box falls back as before and then records `user`.
- [x] Cases R1 to R7, red on `main`. They cover the ssh-then-desktop sequence (bootstrap into `user/<uid>`, then this
  user owns the console, and `_svc_domain` still answers `user/<uid>`), a record of `user` answered first with no
  launchctl call, every other record ignored, no record from a `gui/<uid>` bootstrap or a refused one, the two copies
  identical, one bootstrap call per script, and one writer of the record. The domain answer is faked, as the brief
  allows: no hosted runner can log in at the desktop.

### Task 4: the Apple silicon leg gates again (D-9602)

- [x] `install-e2e.yml`'s `macos` job: `continue-on-error: ${{ matrix.arch == 'intel' }}`, and its comment names
  D-9601 as the reason Intel stays advisory.
- [x] The pin in `server/test/ci-pipeline.test.ts` that held `continue-on-error: true` now holds that exact expression
  and still refuses the advisory in a step, in `release` or in `linux`.

### Task 6: the secret directory is excluded at install on a Mac (D-9640, red first)

Dispatch 2 (run 49138952327) got past the service step for the first time: the job was bootstrapped into `user/502` and
stayed up, and the four drive checks passed. The final doctor then failed `secrets-backup-excluded`: the secret directory
was included in Time Machine. The install's own doctor had skipped that check because the directory did not exist yet;
the console's server made it later, at 0700, to write the box token, and nothing excluded it. The install spine already
owns the exclusion (`_inst_lane_state`, D-5756) but only for a directory that exists.

- [x] Red: `macos-platform.test.ts`, beside the D-5756 case: on darwin `_inst_lane_state` with no directory makes it at
  0700 and calls `tmutil addexclusion` on it once; on Linux it makes nothing and calls nothing.
- [x] Green: `_inst_lane_state` makes the directory on darwin when it is absent (0700, an existing one keeps its mode),
  then the existing step excludes it. The server's writer is not touched: it finds the directory there and writes into
  it, so the exclusion has one owner.

### Task 7: the final doctor reads the PATH a new terminal gets (D-9641, red first)

Dispatch 3 (run 49146965462) ran the one command to its end, and the driver's own doctor found no FAIL. The one command
still exited 1, because the bootstrap's final doctor failed `graphify-path`. That doctor runs on the PATH the bootstrap
was started with, and on a fresh Mac that PATH lacks `~/.local/bin`; the bootstrap writes the profile line that adds it,
but only a new terminal reads that. On Linux the check reads each running session's PATH from `/proc`, which a Mac does
not have, so a Mac's doctor measures its own PATH instead. Dispatch 2 had the same FAIL behind the D-9640 one.

- [x] Red: `install-bootstrap.test.ts`, under "the profile line": with the profile line written, or already standing,
  the final doctor's PATH starts with `~/.local/bin`, and the install's and the setup's PATH do not hold it. With an
  unwritable profile, or under fish (which may not read it), the doctor's PATH does not hold it. The two positive cases
  were red before the change, and the two controls green.
- [x] Green: `_bs_profile` sets `PROFILE_PATH_STANDS` once every wanted line stands in the profile. Step 10 then runs
  the doctor with `~/.local/bin` first when that holds and no shell is named as one that may not read the profile. The
  install and the setup are unchanged: they reach what they place by its full path.
- Why here and not in the doctor: a doctor run by hand from an old terminal should still say that terminal cannot find
  graphify, which is true there. Only the installer's own last run is answering for a terminal opened after it.

### Task 5: the proof

- [x] Remove the probe, restore the Intel leg, and dispatch `install-e2e.yml` with `macos=true` on the final tip. The
  Apple silicon leg is green end to end, with its timed run (done-when 4). Cite the run in the task note and the PR.
- [x] Local: every changed test file, plus `ccrc-install-tree.test.ts`, `ci-pipeline.test.ts`, `macos-platform.test.ts`
  and `deviation-refs.test.ts` (after `git fetch origin main`), through `ccrc test`. Record the counts in the task note.

### Task 8: fix round 1 (review 5903, the coordinator's rulings, red first)

- [x] F1: the record never says `user` while a ccrc job file that admits the desktop can still load. The reviewer's
  sequence: a Mac installed at the desktop (job files with no session line), its desktop user logged out, reached over
  ssh, where `ccd start` bootstraps a session into `user/<uid>`. Before this round the bootstrap was accepted and `user`
  recorded, and the next desktop login loaded the desktop's job files into `gui/<uid>`, which every caller then missed.
  Now `_svc_bootstrap` refuses a bootstrap into `user/<uid>`, with no launchctl call, while any ccrc job file
  (`~/Library/LaunchAgents/app.ccrc.*.plist`) lacks the line `_svc_session_type_to` writes for `user/<uid>`; the
  message names the file. (Review 5922 F1 found that the writer had already rewritten its job file by then, so the box
  did not stay the desktop's; task 9 moves the refusal before the writers, and only then does it hold.) One
  writer of the record and one reader, as before. The header's "share one domain" sentence now says what keeps it true.
  Cases R8 to R11 in `ccrc-svc-domain.test.ts`; R8 (the sequence) and R11 were red before the fix.
- [x] A3: a plain uninstall takes the record away through `_svc_record_domain none`, which removes it only when no ccrc
  job file is left, so a session's job file that outlives the uninstall keeps it. Cases U1 (red before) and U2.
- [x] A1: `_auth_job_cmp` asks `_svc_session_type_to` for the line instead of spelling it. Cases J1 to J3: a job written
  in one domain is proved while the box answers the other, and J3 defines the line another way, so a proof that spelled
  it itself would refuse (J3 red before).
- [x] A2: the final doctor has `~/.local/bin` first even when the PATH already held it further back, as the profile
  line gives a new terminal. One case in `install-bootstrap.test.ts`, red before.
- [x] A4 (ruled, no code change): D-9641's text no longer says a fresh Mac only.
- [x] F2 (no code change): the PR body names the collision with the unmerged Go core and Windows port branches, since
  this wave edits `ccd/ccrc`.
- [x] The round's growth: the PR's fast run on `1b2869b5ff` failed the god-file growth check. Against the merge-base,
  `ccd/ccd` grew by 47 net code lines (26 before this round) and `ccd/ccrc` by 58 (34 before), over the limit of 40.
  The launchd helpers must stay identical in the two files, so each file gets one reviewed waiver at its measured
  delta, under D-9639 (`server/test/growth-waivers/D-9639-ccd-ccd.json` and `D-9639-ccd-ccrc.json`); the `ccd/ccd`
  waiver also raises the program row.

### Task 9: fix round 2 (review 5922, the coordinator's rulings, red first)

- [x] F1: the refusal is decided before any writer lands a job file, so a refused act leaves every job file byte for
  byte as it was. One helper, `_svc_desktop_refusal <domain> <plist> [<file the caller will replace>]`, identical in
  `ccd/ccd` and `ccd/ccrc`, is asked by the three writers before they write (the session job's
  `_svc_write_session_plist`, the console job's `_inst_units_darwin`, the DuckDNS job's `_exp_ddns_units`), each passing
  the file it is about to replace, and by `_svc_bootstrap` before launchd. Before this round the writer rewrote its file
  for `user/<uid>` first, and the refusal came after, so that job's file then admitted neither session. Cases W1 (the
  session job through `_svc_start`, `_svc_enable_now` and `_svc_enable`, in both scripts), C1 (the console's job) and
  D1 (the DuckDNS job) read every job file's bytes back after the refused act, and all eight were red at the byte check
  before the fix. W2 is the control: the session's own desktop-era file alone does not refuse, since the writer
  replaces it. The comments, task 3 and task 8 now say what is true.
- [x] F2: the refusal reaches the operator. Its status is `_SVC_REFUSED` (210, a status no launchctl call gives) and its
  reason, naming the file, is in `_SVC_REFUSED_WHY`; the helper prints nothing and each caller says it.
  `_svc_start`, `_svc_enable_now` and `_svc_enable` relay the status. `_inst_enable_darwin` stops at once on it with the
  reason (no wait loop, no second bootstrap, no "launchctl bootstrap failed"). `ccd start` (`_supervised_start`) and
  `ccd enable` (`_resupervise_live`, and the boot-persistence line in `cmd_start`) print the reason instead of "unit
  installed? lingering?". Cases W1 (the status and the reason), W3 (`_supervised_start` and `_resupervise_live`) and E1
  (`_inst_enable_darwin`), each red before. R8 now reads the status and the reason, and checks that nothing is printed.
- [x] F3: when the refusal fired, the DuckDNS job's DEGRADED line names it and the file, and prints no launchctl line to
  run around `_svc_bootstrap` (case D1). Its refusal, its file and its bootstrap use one domain, read once.
- [x] F4: `uninstall --purge` keeps `~/.ccrc/launchd-domain` while any ccrc job file stands, and says so. Cases F4 (a
  session's job file stands: kept, and said; red before) and its control (none: removed).
- [x] A-a and A-b (text): task 3 says a later install decides its domain afresh only on a box with no ccrc job file
  left, and D-9639's Unmeasured note names A-b. A-c: the `ccd/ccd` waiver's reason says why it carries the `none` arm.
- [x] Growth: against the merge-base, `ccd/ccd` +54 (+7 this round) and `ccd/ccrc` +73 (+15). Both waivers carry
  those `maxDelta` values and figures, and the growth check passed armed (`GROWTH_CHECK=1`, `ccrc test --local`).
- [x] One `install-e2e.yml` dispatch on this round's final tip (the coordinator's grant), since the new loop in
  `_svc_desktop_refusal` runs on every bootstrap into `user/<uid>`, a fresh ssh install's included, and no Mac has run
  it. The run id and its result go in the task note and the PR body. Run 49184357671 on the code tip `5b2f87d15c`:
  the Apple silicon leg green end to end (exit 0, timed run 98.6 s, the console's job bootstrapped into `user/502`,
  nothing refused, the final doctor with no FAIL). The commit that records it changes only the task note and this plan.

## Deviations found

Run 5902 was issued a block of four numbers from D-9638. This wave defines all four, D-9638 to D-9641.

- **D-9638** (`launchd-user-domain-needs-background-session`). D-9600's cause, measured: `user/<uid>` is a Background
  session, and launchd refuses a job file there unless it names that session (`LimitLoadToSessionType` `Background`).
  The product's job files named none, so every bootstrap into `user/<uid>` answered `5: Input/output error`.
  - Measured in install-e2e run 49136099552 by a temporary probe (task 1). The probe and its two steps are removed
    before review, and the Intel leg, left out for that run alone, is back.
  - Fixed in task 2. A `gui/<uid>` box's job files are unchanged, byte for byte.
- **D-9639** (`launchd-domain-recorded-per-box`). D-9618 is closed by recording, not by booting out in both domains.
  The argument is in task 3: one record per box, written only by `_svc_bootstrap` after launchd accepted a job into
  `user/<uid>`, and answered first by `_svc_domain`.
  - The record matches the jobs (review 5903 F1, task 8; review 5922 F1 to F3, task 9): nothing writes or starts a
    job for `user/<uid>` while another ccrc job file admits the desktop (`_svc_desktop_refusal`, asked by the three job
    writers before they write and by `_svc_bootstrap`), so a box installed at the desktop and reached over ssh after a
    logout stays the desktop's, its job files unchanged. The refusal has a status of its own and its reason reaches the
    operator. A plain uninstall takes the record away once no ccrc job file is left (A3), and `--purge` keeps it while
    one stands (review 5922 F4).
  - Unmeasured: launchd's own handling at a later desktop login. A job file that says only `Background` is not one a
    desktop login loads into `gui/<uid>`. That is launchd's documented session matching, and no hosted runner can log
    in at the desktop to show it. The record keeps every caller on `user/<uid>` either way. The refusal arm is not
    measured on a real Mac (a fresh box has no ccrc job file before its first bootstrap, so the proof's path does not
    reach it); the loop that reads the job files runs on every bootstrap into `user/<uid>`, and fix round 2's one
    dispatch measures that (task 9).
  - Unmeasured, carried as a documented edge (review 5922 A-b, ruled): a plain uninstall takes the record away after a
    bootout that failed ("continuing — the job file is removed below") or in the arm with no launchctl, when the job may
    still run in `user/<uid>`. Then no job file and no record remain, and a desktop `_svc_domain` answers `gui/<uid>`.
    The uninstall cases stub launchctl to succeed, so neither arm is tested.
- **D-9640** (`macos-secret-dir-excluded-at-install`). On a fresh Mac the secret directory is made after the install,
  by the console's server writing the box token, so the install's exclusion step (D-5756) found nothing to exclude and
  the final doctor failed `secrets-backup-excluded` (install-e2e run 49138952327, the first run past the service step).
  Fixed in task 6: on darwin the install makes the directory, 0700, and excludes it.
  - Also found on the way, and fixed in task 2 rather than numbered: the job file's bytes now depend on the domain, so
    `ccrc auth`'s job proof asks the writer for the variant the file carries, and still demands it exactly.
- **D-9641** (`install-final-doctor-reads-new-terminal-path`). The bootstrap's final doctor ran on the PATH the
  bootstrap was started with, so on a fresh Mac it failed `graphify-path` while a new terminal finds graphify, and the
  one command exited 1 (install-e2e run 49146965462, where the driver's own doctor had no FAIL; run 49138952327 had the
  same FAIL behind D-9640's). Fixed in task 7: once the profile line stands, in a profile the login shell reads, the
  final doctor runs with `~/.local/bin` first, even when the PATH already held it further back (review 5903 A2).
  - The change is the bootstrap's on every OS, not on a Mac only (review 5903 A4, ruled as intended): a fresh Linux
    install's final doctor also runs with `~/.local/bin` first, so a `graphify-path` WARN it printed before can now be a
    PASS. It is the same fix, and no installed box sees it (D8 and D12 cover installed boxes).
