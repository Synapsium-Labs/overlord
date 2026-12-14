# effortless-install, wave 11 (`proof-1`): the proof on clean machines

What the ledger should learn from wave 11 (run 5766). The coordinator folds it into the ledger on its own ledger branch.
Besides this note, the wave edits its own plan in four places: the header's line on where deviations live, "What runs"
(the macOS row and "The macOS leg's fresh user", for the round 3 method, D-9616), the D-9472 entry, and its own
"Deviations found".

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w11-install-proof.md`, with the index's global
  constraint 5, its Known limits, D-9450 and D-9449. Spec: §5.
- **Settled interfaces kept:** `CCRC_RELEASE_BASE_URL` and `CCRC_CLAUDE_INSTALLER_URL`; `--bundle` refusing any Node but
  the pin; wave 6's `~/.ccrc/graphify-venv` and its `.building` marker; wave 10's doctor WARNs.

## Steps and their commits

- **Step 1, the pipeline pins** (`df6475603a`):
  - `.github/workflows/install-e2e.yml`, with jobs `release` (30 min), `linux` (45 min), `macos` (60 min at this step,
    100 since round 2, D-9617) and `times` (10 min).
  - `ci.yml`'s `install-e2e` job, in `full-suite`'s `needs` and `RESULTS`.
  - `verdict.mjs` refuses a `full-suite` whose `install-e2e` was skipped on purpose (`NEVER_SKIPPED`).
  - Pins in `ci-pipeline.test.ts` and `ci-verdict.test.ts`.
  - The D-7689 bounded-install census now accepts `../ci/bounded.sh`. Its 300 s cap is unchanged at this step; since
    round 2 it allows 900 s for the one macOS brew command (D-9617).
- **Step 2, the stable upload** (`7ff6df0c3f`, fix rounds `e707f801ec` and `f9f4c13463`):
  - `main-artifact.mjs green-full-suite --run-out` names the gate's run, and `release-stable.sh --install-times <file>`
    uploads `install-times.json`.
  - A read-only `install-times` job downloads the gate run's artifact and re-uploads it as `install-times-handover`,
    kept 30 days so a promote re-run can still read it. It holds `actions: read` only.
  - `promote` stays `contents: write` and downloads only that handover into `${{ runner.temp }}/release-in`. It makes no
    cross-run read and holds no token beyond its own.
  - The release-job-boundary allowlist for `promote` grew by those steps.
  - An absent artifact is named as a WARN and does not fail the promotion. An empty `--install-times ""` exits 2.
- **Step 3, the legs** (`0d013cff14`, `a3aa265db3`, `101bdccf8a`, `9dbcbddd61`):
  - `.github/e2e/` holds:
    - the three Containerfiles. Each adds systemd, `sudo`, `openssh-server`, `curl`, `libpam-systemd`/`dbus` and one
      sudo user.
    - `boot-linux.sh`: a privileged systemd container. It waits up to 120 s for systemd, reads the address from the
      networks list and shapes the host veth at 50 Mbit/s with `tc tbf`.
    - `serve-release.sh` and `serve.mjs`: the throwaway-tag release and the stub installer, served over HTTP.
    - `macos-user.sh`: the fresh `sysadminctl` admin user and the chown of the brew prefix.
    - `times.mjs`.
    - `drive.mjs` and `lib.mjs`: the node-pty driver, with its own package and lockfile. The pure rules have unit
      tests in `server/test/install-e2e.test.ts`.
  - The stub installer takes `CCRC_E2E_STUB_CLAUDE_URL` as a fallback.
  - The shellcheck ratchet's ROOTS gained `.github/e2e`.
- **Final review's fix wave** (`326989d359`, `e62d16d6e1`, `ddaaec7a96`, `070df7cc88`, `edcc0127d8`):
  - the launchd domain fallback (D-9472, below);
  - a time limit on each leg's "Drive the install" step (Linux 35 min, macOS 45), so a slow leg still uploads its
    transcript and times;
  - the venv wait stops after two readings that the build's job is gone, and keeps the build's log;
  - the `install-times` job drops an unused `contents: read`;
  - stale comments.
- **Step 4, the measured times.** The coordinator's rulings allow one dispatched full run
  (`ci.yml --ref ws/effortless-install-proof-1 -f mode=full -f macos=true`), on the exact tip this wave claims. This note
  is part of that tip, so it cannot carry that run's numbers. The first measured times for each platform (seconds,
  shaped, bytes), every leg's result and the run's link are in the pull request body and in the wave-done mail. The
  ledger fold records them from there.
- **Round 2, what the first full run found** (`6b60ba3fa7`, `f684d4b2dd`, `41c966e13f`, `3c7adecb45`):
  - The dispatched full run [48997378567](https://github.com/Synapsium-Labs/overlord/actions/runs/48997378567), on
    `114d51d8f8`, measured every install leg red. Every Linux leg reached the console and the tunnel.
  - First-question times, one-command case, shaped: Debian 12 59.7 s, Ubuntu 24.04 62.0 s, Fedora 70.8 s.
  - The coordinator ruled the fixes (asks 1166 to 1168, mails 60894, 60896 and 60900) and allowed one more dispatched
    full run, on the tip carrying them:
    - **Credentials:** the doctor's credentials check now reads a signed-in upstream row as a login lane (D-9591).
      Before, it FAILed on every Linux leg right after the setup finish's own sign-in.
    - **First project:** the setup finish converges its first project's graphify exclude lines, so the final doctor's
      graphify check passes. The check is unchanged.
    - **Fedora's code map:** the venv uses Python 3.13, which the pinned engine has wheels for, installed on the one
      consented dnf line (D-9592). A failed wheel build no longer blames the package index.
    - **Allowed WARN:** the driver allows the one-box approval-key WARN, which the doctor keeps (D-9593).
    - **macOS harness:** the arm64 release build gets a 6 GiB Node heap; it ran out of heap at the default. The Intel brew
      step's bound goes from 300 s to 900 s, because Intel bottles are missing and brew builds from source. The macOS job's
      limit goes from 60 to 100 minutes to fit two such attempts and the 45-minute drive.

- **Round 3, what the second full run found** (commits of round 3; the coordinator's rulings, mail 61024):
  - The dispatched full run [49014657967](https://github.com/Synapsium-Labs/overlord/actions/runs/49014657967), on
    `7400c90215`, measured none of round 2's causes again. Every install leg was still red, for new causes:
    - On every Linux leg, checks a to d passed and the doctor reported 0 failed. Check e failed on `WARN snapshot-posture`
      (all nine legs) and on `WARN disk` for `/tmp` (the three Fedora legs).
    - macOS arm64 built (6 GiB heap), but `launchctl bootstrap user/502` failed with `5: Input/output error` for the fresh
      user, which was reached through `sudo -iu`.
    - macOS Intel's brew step passed on its second 900 s attempt. Then the fresh-user check found the runner's tool-cache
      Node on the user's login `PATH`.
  - First-question times, one-command case, shaped: Debian 12 59.6 s, Ubuntu 24.04 59.9 s, Fedora 65.2 s.
  - The fixes, all in the harness:
    - **snapshot-posture:** the driver allows it (D-9597).
    - **disk:** the driver allows it only on a measured tmpfs `/tmp` (D-9598).
    - **macOS:** the driver reaches the fresh user through an ssh login to localhost (`macos-user.sh` turns Remote Login
      on and installs a key), not `sudo -iu`. That is what an ssh-only Mac is.
    - **Intel:** the node check asks through that same ssh login, so the runner's `PATH` never reaches the user.
    - **FileVault:** on macOS, the driver allows the doctor's "FileVault is Off" WARN only when it measures FileVault Off
      on the leg (D-9599). Hosted runners run with FileVault off.
  - The coordinator allows one full run on the round 3 tip, and at most one more after a report and an ask.

- **Round 4, what the third full run found** (the commit after `251ad73939`; the coordinator's rulings, mail 61116):
  - The dispatched full run [49028440390](https://github.com/Synapsium-Labs/overlord/actions/runs/49028440390), on
    `251ad73939`, had all nine Linux install legs green, and every other non-macOS job passed.
  - First-question times, one-command case, shaped: Debian 12 59.7 s, Fedora 72.7 s, Ubuntu 24.04 53.7 s.
  - macOS arm64: the ssh harness worked. The installer then failed at `launchctl bootstrap` into `user/502`
    (`5: Input/output error`). That is a product finding (D-9600), owed to a follow-up wave, and the leg stays red.
  - macOS Intel: the ssh node check passed. The installer's Homebrew step then built its dependencies from source past
    the driver's 25-minute bound (D-9601). Accepted as measured.
  - The macOS install legs report without gating `full-suite` for now (D-9602). The Linux legs keep gating.
  - No further full run before review. The wave's last one goes to the accepted tip after review (D-8266, call 5149).

- **Review fix round 1** (review run 5840 at `ef74777c7d`, 13 findings, 1 refuted; the coordinator's rulings, mail
  61179):
  - Fixed: the macOS build step's limit and the summed budget pin (F7, D-9602); account health's probe watcher (F6,
    D-9619); the `_svc_domain` comment in both copies (F3, F5, D-9618); the install-e2e deadline pin's title and the two
    CI loosenings (F4, D-9617); the function headers in `ccd/ccrc` (F13); stale text (F11).
  - Ledgered: the setup finish's two edits (F2, D-9615) and the round 3 macOS method (F3, D-9616).
  - The pull request body names the index's branch collisions (F1).
  - Recorded as follow-ups under Residuals: F8, F9, F10, F12, and F13's projects root.
  - Commits: a940d54951 (F6), 4a860820d9 (F7), 23b08c8c3d (F4), 42c2b511b1 (F3, F5), a676d34060 (F11), c442c162cf
    (F13) and f0ca11a48c (the plan and this note). The worker's own review of the round (changes needed, then approved
    on re-review): c3e78d7596 (a synchronised early-return test, and the CONT), c11b07a8a4 (the budget pin counts
    `bounded.sh`'s kill grace; the all-jobs pin's title), dc67bece52 (two header comments) and 7606b470d5 (the plan and
    this note). The PR's checks then found two faults in tests this round added: 7aefad425b (the probe helper through
    `spawnSyncGroup`, the spawn-group pin) and d254cedcda (CodeQL's five alerts in this PR's tests).

- **Review round 2** (review run 5858 at `d254cedcda`, 1 important and 6 minor findings; the coordinator's rulings,
  mail 61384): see the plan's D-9602, D-9615, D-9616, D-9617 and D-9619, amended in place.
  - F1: the group kill and CONT stay; the comment and D-9619 say they are account health's own, whose Darwin arm is a
    test seam (macOS installs no account health). The doctor's and setup's path is a follow-up under Residuals.
  - F2: the macOS budget pin derives its sum from every bounded step of the job and fails on one it cannot place.
  - F3: the three probe tests wait on the stub's own records; a timed-out health probe fails its row.
  - F4: the test helper's comment says the probe's group is not the one `spawnSyncGroup` sees; a hand run's Ctrl-C is a
    D-9619 residual.
  - F5: stale or misdated words in the workflow, the plan, this note and the PR body; D-9615 and D-9616 cited in code.
  - F6: D-9617's 900 s exception is keyed on the exact command.
  - F7: the fallback and the fork window are recorded as untested residuals in D-9619.
  - Commits: 2c2016845f (F2), 0b20729124 (F6), d4eb973529 (F3a), ab871fcc69 (F3b), bf23bc9974 (F1, F4), fc1db028bb
    (F5a), 8eb68c7db4 (F5d) and 220c3a68ba (the plan and this note). The worker's own review of the round (changes
    needed, 1 important and 6 minor): 70997eb7fe (a step's `timeout-minutes` is its cost), d538409e89 (a non-literal
    `bounded.sh` call cannot be placed), 633309cb37 (the 900 s exception keyed on the step too), 8a3ec2b502 (test 2
    reds on its own when the deadline signals nothing), dc8612565c (the comment: a Mac takes the pure-bash arm only
    with no coreutils; why the group signal is safe), and the commit after them (the plan and this note).
  - The budget sum is 95.67 minutes against a pin of 96, so 0.33 minutes to spare. A new bounded step on the macOS job
    needs the margin or the job limit revisited.

## What runs

- `install-e2e` always runs on the daily run, a dispatched full run and the called full run (release-stable's gate).
  Only its macOS legs follow the `macos` input (the coordinator's call 5008). It never runs on a pull request or in the
  merge queue.
- Linux: Ubuntu 24.04, Debian 12 and Fedora, each with three cases: the one command over SSH, the fallback (`--yes`, then
  `overlord setup` over the pty) and the pipe case.
- macOS: `darwin-arm64` on `macos-latest`, and `darwin-amd64` on `macos-15-intel`. For now the macOS legs are
  advisory (D-9602): a red one shows red but does not fail the `install-e2e` call, so it does not gate `full-suite`.
  Every failure below, the 300 s one included, gates on Linux only until then.
- Times come from the one-command case only. Linux is measured under 50 Mbit/s shaping. For macOS the projection is
  `wall + bytes·8/50e6`, an upper bound (residual below). The job fails when a shaped run exceeds 300 s.

## The Intel answer

GitHub has a hosted Intel macOS runner, `macos-15-intel`, so the Intel leg is built. It installs the platform-free
tarball with the private Node and with no Node on `PATH`. Once that leg passes, its result answers the index's Known
limit for Intel Macs; the leg's result is in the pull request body. For now it does not pass: the coordinator accepted it
as red, because Homebrew builds the installer's dependencies from source on that image (D-9601).

## Deviations

- **D-9591** (`upstream-login-lane`), **D-9592** (`fedora-code-map-python`) and **D-9593**
  (`one-box-approval-key-warn`) come from round 2 and are defined in the wave plan's "Deviations found":
  - D-9591: a login row is not probed by account health, so it shows no liveness or usage reading.
  - D-9592: Fedora's plan line names `python3.13`.
  - D-9593: the driver counts the one-box WARN as expected.
- **D-9597** (`snapshot-posture-warn`) and **D-9598** (`tmpfs-tmp-disk-warn`) come from round 3 and are defined in
  the wave plan's "Deviations found":
  - D-9597: the driver counts `snapshot-posture` as expected. The doctor keeps it, and whether done-when 3 counts it
    is the operator's (item 1135).
  - D-9598: the driver counts `disk` as expected only on a measured tmpfs `/tmp`. Fedora's done-when 3 is not met by
    this.
- **D-9599** (`macos-filevault-off-warn`), also from round 3 and defined in the plan: on macOS, the driver counts the
  doctor's "FileVault is Off" WARN as expected only when it read `fdesetup status` as Off on that leg (call 5168). The
  round 3 review predicted it ahead of the run.
- **D-9600** (`macos-launchd-user-domain-eio`), **D-9601** (`macos-intel-tier3-source-builds`) and **D-9602**
  (`macos-install-legs-advisory`) come from the third full run and are defined in the wave plan's "Deviations found":
  - D-9600: under a real ssh login, `launchctl bootstrap` into `user/<uid>` fails with EIO. Done-when 2 for Apple
    silicon is owed to a product follow-up (call 5195).
  - D-9601: Intel's Homebrew dependencies build from source past 25 minutes. The leg is accepted as measured (call 5197).
  - D-9602: the macOS install legs do not gate `full-suite` until the launchd follow-up lands (call 5196).
- **D-9615** to **D-9619** come from review run 5840 (fix round 1, mail 61179) and are defined in the wave plan's
  "Deviations found":
  - D-9615 (`setup-finish-two-edits`): the setup finish converges the first project's graph excludes, and its sign-in
    check calls the shared bounded `_claude_logged_in`.
  - D-9616 (`macos-ssh-login-shared-brew`): since round 3 the macOS legs reach the fresh user by an ssh login to
    localhost, and the command under test uses the runner's Homebrew prefix, handed to that user.
  - D-9617 (`ci-pin-loosenings-macos`): the 60-minute job ceiling allows 100 for install-e2e's `macos` job, and D-7689's
    300 s bound allows 900 s for its one brew command.
  - D-9618 (`svc-domain-recomputed-per-call`): after a later desktop login, a `user/<uid>` job can be missed and a
    second copy bootstrapped into `gui/<uid>`. It joins D-9600's follow-up.
  - D-9619 (`account-health-probe-watcher`): account health's own login probe (a test seam and a hand run's: macOS
    installs no account health) stops its deadline watcher on an early return, and a deadline signals the probe's whole
    process group, TERM then CONT. Narrowed, not closed: the fork window, the pid-only fallback and a hand run's Ctrl-C
    remain (D-9619's residuals).
- **D-9472** (`macos-user-domain-fallback`) is defined in the wave plan's "Deviations found":
  - On macOS, `_svc_domain` answers `user/<uid>` when the user has no `gui/<uid>` domain. The operator ruled it (ask
    1130), within the coordinator's bounds (mail 60574).
  - A box with a desktop login keeps `gui/<uid>` byte for byte.
  - What the user domain does not give: a GUI session, and survival across a reboot without a login. Nothing
    re-bootstraps the jobs except `ccrc install`, `ccrc update` or `ccd start`. Launchd's behaviour there is unmeasured.

## Rulings made in the wave

- The Intel leg is built, on `macos-15-intel`.
- Task 3 was split into 3a (machinery) and 3b (the driver).
- The cross-run read moved into a read-only handover job, so the write job keeps its boundary.
- `serve.mjs` binds 0.0.0.0 on purpose, so the containers can reach the runner.
- The fallback and pipe cases log the bootstrap's exit code instead of asserting it. The case's own gate judges them.
- A fourth password prompt fails the leg at once.
- macOS legs follow `macos`, and the Linux matrix is distro × case.
- On macOS, the brew prefix is chowned to the fresh user. The Containerfiles add `libpam-systemd` and `dbus`.
- `CCRC_SVC_CONSOLE` is a test seam for `_svc_domain`, read once at source time. It lets a simulated Mac on a Linux
  runner take the console owner's path. Nothing in the product sets it.
- On macOS, a login lane is also read from a bounded `auth status --json` (the asked ruling), because Claude Code keeps
  its login in the Keychain there. `CCRC_LOGIN_OS` is a test seam. `ghContainedEnv` sets it to Linux so the contained
  suites are deterministic on a macOS test runner.
- The login probe's bound is a fixed constant, not a setting.
- The engine build's interpreter switch applies on Fedora only.
- On macOS the driver reaches the fresh user through an ssh login to localhost, with a key and `BatchMode yes`, not
  through `sudo -iu` or `launchctl asuser`. Nothing in the installer runs as root (call 5147).
- The Intel tool-cache Node is removed where it entered, the runner's environment carried by `sudo`. The check now asks
  through the ssh login and, if it still finds a node, names the profile files that mention it (call 5148).
- horkos's `rules-mixed` is carried unsplit, as call 4998 did for #4765 (call 5150).

## Residuals

- **Owed product follow-up, for the coordinator to plan (D-9598):** on a box whose `/tmp` is a tmpfs, session temp
  moves to a disk-backed root. Today `claude-tmp` and a top-level session's temp root are `/tmp`, which is RAM on
  Fedora, so the doctor's `disk` WARN there is true. This wave does not build it.
- Round 3's scoped re-review approved with two minors, parked because neither changes a verdict:
  - the driver pins for the `/tmp` and FileVault log lines share one loose pattern, so a missing log line, or a second
    FileVault reading, passes them;
  - the disk allowance's "free on /tmp" pattern is not anchored and does not check the unit. Nothing the doctor prints
    today can use that.
- **Owed product follow-up (D-9600):** under a real ssh login, launchd refuses the product's LaunchAgent in
  `user/<uid>` with EIO. The lead, not measured: the plists lack `LimitLoadToSessionType`. Done-when 2 for Apple
  silicon waits on it, and so does making that leg gate again (D-9602).
- **Owed product follow-up (D-9601):** the installer's dependency step has no bound and no progress line of its own.
- D-9602's advisory is proved by the static pin only. That a red macOS leg leaves the `install-e2e` call green is read
  from the call's own state in the run graph of the next full run on the accepted tip. Once this file is on the default
  branch, it can also be read from the conclusion of a run of `install-e2e.yml` alone. `full-suite` cannot show it: any
  other red leg reds it, and its first refusal step then exits before the step that prints the call's result.
- D-9602 covers a leg that fails, not one cut off at the job's 100-minute limit, which ends cancelled and can still turn
  `full-suite` red. Every long macOS step is bounded now, and the bounds sum to 95 of the 100 minutes: brew 30, the
  driver's `npm ci` 10, the release build 10 and the drive 45. With `bounded.sh`'s 10 s kill grace per attempt, that
  is about 95.7. The pin reads them from the workflow text (review run 5840, F7).
- The `times` job is not advisory, and `times.mjs` refuses a malformed times file with exit 1, so a driver bug that wrote
  a bad macOS times file would turn the call red despite D-9602. Accepted by the coordinator, unchanged.

- **Follow-ups from review run 5840, recorded with no code change (the coordinator's rulings):**
  - **F8, the stable-gate upload has never run in a promotion.** The `install-times` handover job and
    `release-stable.sh --install-times` are proved by static and unit tests only. The first promotion after this lands
    is the first real run of that path.
  - **F9, Fedora's Python.** The install plan puts `python3.13` in on Fedora and the survey checks it, but the engine
    build uses it only when the default `python3` is 3.15 or later. With a 3.13 or 3.14 default the build uses
    `python3`, which the survey did not check. The extra package is harmless; the survey's verdict is about an
    interpreter the build may not use.
  - **F10, the liveness probe's user-bus arm.** In `.github/e2e/lib.mjs`, the unit arm reads
    `systemctl --user is-active`. If systemctl cannot reach the user bus, the reading is empty and the arm exits 1, so
    two such readings in a row stop the venv wait as "the build died". The tests check the exit mapping, not that arm's
    own exit.
  - **F12, the Linux drive step's limit.** The Linux "Drive the install" step is limited to 35 minutes. The driver's
    own bounds on the fallback case add up to more (a 25-minute plain run, a 25-minute finish and a 15-minute venv
    wait). So a slow venv build can be cut off by the step limit before the plan's "a build past the bound fails the
    leg by name" applies.
  - **F13, the setup finish's projects root.** `ccd/ccrc-setup` spells the new project's path `$HOME/projects/<name>`,
    a second spelling of ccd's `PROJECTS_ROOT`, which only `ccd/ccd` defines. The setup finish sources `ccd/ccrc`,
    which does not define it either, so this round leaves the spelling as it is. The two agree today. The follow-up is
    to give the setup finish ccd's projects root (for example, by asking `ccd`) instead of spelling it again.
  - **The doctor's and setup's login probe on a Mac with no coreutils (review run 5858, F1).** The doctor's
    `credentials` check and the setup finish ask Claude Code through `_claude_logged_in` and `_plat_timeout`. With
    `timeout` or `gtimeout` on PATH (the one command installs coreutils), GNU `timeout` signals its whole group, so they
    are bounded. Only on a box with neither, which the doctor's `timeout` check FAILs, does the pure-bash arm signal the
    pid alone (D-2764), so a launcher's descendant that holds stdout keeps them blocked past their 30 s bound. D-9619's
    group kill is account health's alone. The follow-up is to bound that case's whole tree without reopening D-2764.
- D-9602's exit is per leg: Apple silicon gates again once D-9600's follow-up lands. Intel stays advisory until D-9601
  is ruled.

- Round 2's scoped re-review approved with seven minors. The seventh, a suite not run whole, was closed when it ran whole
  and green. Six are parked for the review run:
  - the account-health side of the malformed-suffix rows is not exercised;
  - the shared login helper sits between another function's doc comment and that function (closed in review fix round
    1: each function has its own header, F13);
  - account health's pure-bash bound leaves a sleep child of up to 30 s (fixed in review fix round 1, D-9619; narrowed,
    not closed: a fork window remains, see D-9619's residuals);
  - the engine build's header does not name its `CCRC_BOOTSTRAP_OS_RELEASE` seam, and one test's name says more than it
    plants;
  - `CONTAINED_CCRC_SEAMS`'s docstring still counts three seams;
  - the clone-path setup case does not pin the directory choice.

- The release job does not check the size of the assets it serves.
- A failed `--run-out` write is reported only on stderr.
- If the repository's or organization's artifact retention is below 30 days, it silently clamps the handover's 30.
- The stub installer leaves a `.claude.part` file behind.
- A nonzero `tc` exit in `boot-linux.sh` is not raised as `::error::`.
- The served-bytes count includes retried requests, so it can overcount.
- The macOS bytes window takes in more than the install's own downloads, so the 50 Mbit/s projection is an upper bound.
- Possible doctor WARNs on hosted runners beyond `gh_auth`: `filevault` on macOS, `disk` at 85%. Each is named in the
  uploaded doctor log if it fires.
- `ccrc-containment`'s "loopback curl front" case fails on the fleet's test box on this branch's base as well. The cause
  is that box's curl, not this wave. CI decides it.
