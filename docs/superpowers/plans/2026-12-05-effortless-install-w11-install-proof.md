# Effortless install wave 11: the proof on clean machines (`proof-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). This wave's deviations are
defined in its own "Deviations found" section below.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the one command is proved end to end on clean Linux containers and a macOS runner, off the pull-request path, and
each promoted release carries its measured install times.

**Spec:** §5. **Depends on:** waves 3, 8 and 10 (and wave 9's stub `claude`, its installer and its identity seam, which
reach it through wave 8). The pull request body names `release-stable.yml` as a release workflow (a
Go core collision).

## Files

- Create:
  - `.github/workflows/install-e2e.yml` (`workflow_call` and `workflow_dispatch`);
  - `.github/e2e/Containerfile.ubuntu-24.04`, `.github/e2e/Containerfile.debian-12` and
    `.github/e2e/Containerfile.fedora`. Each is the official image plus only systemd, `sudo`, `openssh-server`, `curl` and
    one user with `sudo`. A real clean server has these.
  - `.github/e2e/boot-linux.sh`: `docker run --rm --privileged --cgroupns=host`, systemd as PID 1, `tc` shaping the
    container's link to 50 Mbit/s.
  - `.github/e2e/serve-release.sh`: runs on the runner after `setup-node` at the pin's version (`--bundle` refuses any
    other Node). It builds the platform-free tarball and this runner's bundle at a throwaway local tag that is never pushed,
    then serves them over HTTP for `CCRC_RELEASE_BASE_URL`. The same server serves wave 9's stub installer,
    `server/test/fixtures/stub-claude/install-claude.sh`, and the stub `claude` it places, for
    `CCRC_CLAUDE_INSTALLER_URL`.
  - `.github/e2e/drive.mjs`: a node-pty driver over `ssh -t user@container` (Linux) or the fresh user's login shell
    (macOS, below). In order, it answers the consent, the stub sign-in code, "n" to GitHub, the git name and email
    prompts with fixed neutral values (`E2E Runner` and `e2e@example.invalid`), and Enter to the project question. On the
    legs with no terminal (the fallback's `--yes` run and the pipe case) it sets `CCRC_SETUP_GIT_NAME` and
    `CCRC_SETUP_GIT_EMAIL` to the same values instead, wave 9's seam. On every leg it asserts that
    `git config --global user.email` reads `e2e@example.invalid`, that the session row is alive and that the console
    answers, and writes `install-times-<platform>.json`.
- Modify:
  - `.github/workflows/ci.yml`: a job `install-e2e` calling the workflow on the daily run, a dispatched full run and the
    called full run. It joins `full-suite`'s `needs` and `RESULTS` line.
  - `.github/ci/verdict.mjs`: `fullVerdict`.
  - `deploy/release-stable.sh` and `release-stable.yml`: on promotion, upload the gate run's `install-times` artifact as
    `install-times.json`.
  - `server/test/ci-pipeline.test.ts`: the deadlines, the permissions comment, and the job's absence from pull request and
    queue runs.
  - `release-stable.test.ts`.

## What runs

| Leg | Runner | Cases |
|---|---|---|
| Ubuntu 24.04, Debian 12, Fedora | `ubuntu-24.04`, one container each | The one command over SSH (remote, so the tunnel line is checked by opening it from the runner); the fallback (`--yes`, no terminal, then `/api/setup` shows step 1 open, the PWA is served, and `overlord setup` over the pty finishes); the pipe case with stdin closed; doctor exits 0 with only the GitHub WARN |
| macOS | `macos-latest` | The one command in a fresh user's login shell, reached by an ssh login to localhost (D-9616), after `brew uninstall` of every formula the bootstrap installs (D-9450); the same assertions; doctor exits 0 with only the expected WARNs (linger reads as not applicable, wave 10). Advisory for now: red on the launchd user domain (D-9600, D-9602) |
| macOS on Intel | a hosted Intel runner, only if one exists when this wave is built | The platform-free tarball with the private Node and no Node on `PATH`; the same assertions. Without such a runner, the index's known limit stands and the pull request says so. |

- `install-e2e` always runs on the daily run, a dispatched full run and the called full run. Only its macOS legs follow
  the `macos` input, as ci.yml's own macOS legs do (D-8396), and `verdict.mjs` refuses a `full-suite` whose `install-e2e`
  was skipped on purpose (the coordinator's call 5008).
- Claude Code's installer is the stub installer, through `CCRC_CLAUDE_INSTALLER_URL`. Every other download (distro
  packages, Homebrew formulae, nodejs.org) is real.
- **When doctor is read.** The code map's Python environment builds in the background after install (wave 6), and doctor
  reads `WARN … building` while it runs. Each leg waits for the build to finish, bounded at 15 minutes, by polling until
  `~/.ccrc/graphify-venv` exists and wave 6's `~/.ccrc/graphify-venv.building` marker is gone. Only then does it run
  doctor. A build past the bound fails the leg by name. A `building` WARN is never accepted.
- **The macOS leg's fresh user.** The leg creates a throwaway admin user with
  `sudo sysadminctl -addUser e2e-user -password <random> -admin` and a fresh home. Since round 3 the leg reaches that
  user by an ssh login to localhost, with a key installed for it and Remote Login turned on, and runs the one command in
  that user's login shell under node-pty (D-9616). The driver answers the bootstrap's `sudo` prompt with the generated
  password. The runner's own user never runs the command under test. The runner's Homebrew prefix is shared: the leg
  uninstalls the formulae the bootstrap installs and then hands the prefix to the fresh user (`chown`), so the command
  under test runs `brew` from that prefix (D-9616).
- **Timing.**
  - Linux is measured under the 50 Mbit/s shaping, from the command to the finish's first question. The driver timestamps
    the first prompt string.
  - macOS records the wall time and the bytes fetched, and computes the 50 Mbit/s projection (D-9450).
  - Each JSON is `{platform, seconds, shaped, bytes}`. The job fails when a shaped run exceeds 300 s.

## Steps

- [ ] **Step 1: Red test — the pipeline pins** (`ci-pipeline.test.ts`).
  - `install-e2e` has a deadline of 60 minutes or less.
  - It is absent from `pull_request` and `merge_group` runs.
  - It is in `full-suite`'s `needs`.
  - `verdict.mjs` refuses a `full-suite` whose `install-e2e` was skipped on purpose.
- [ ] **Step 2: Red test — the stable upload** (`release-stable.test.ts`). Promotion uploads `install-times.json` when the
  gate's artifact exists, and names its absence without failing the promotion. The time is recorded, and the job's own red
  is what gates.
- [ ] **Step 3: Build the legs.**
  - `install-e2e.yml` exists only on the branch until merge, so it cannot be dispatched by itself. Run it through `ci.yml`'s
    dispatched full run, whose new `install-e2e` job calls it:
    `gh workflow run ci.yml --ref <branch> -f mode=full`, once per accepted tip, never per push or fix round. First cancel a
    superseded dispatched run on the same branch. Read every leg.
  - A container leg that cannot get a working systemd user manager is not worked around in the test. Report it to the
    coordinator with the measured failure: the fallback is a QEMU VM on the runner's KVM, which needs a ruling.
- [ ] **Step 4: Commit,** with the first measured times in the task note.

## Deviations found

Each wave defines its own issued number here, and the programme's ledger pull request records it afterwards
(coordinator's ruling, call 3835).

- **D-9472** (`macos-user-domain-fallback`). On macOS, ccrc's launchd jobs go to the `user/<uid>` domain when the user has
  no `gui/<uid>` domain. Until now they went only to `gui/<uid>`. The operator ruled it with "product fallback here" (ask
  1130), and the coordinator's mail 60574 set its bounds. The wave's final review found the gap: the macOS leg's fresh
  user, then reached through `sudo -iu`, never logs in at the desktop, and so has no `gui/<uid>` domain, so
  `launchctl bootstrap gui/<uid>` refused every job. An ssh-only Mac is in the same position. Since round 3 the leg
  reaches the user by an ssh login to localhost instead (D-9616), and there `launchctl bootstrap` into `user/<uid>`
  fails with EIO too (D-9600), so the fallback is not yet proved where it was built.
  - **Where it is decided:** `_svc_domain`, identical in `ccd/ccd` and `ccd/ccrc`.
    - If this user owns the console, the answer is `gui/<uid>`. The check is a builtin `-O` test, so it costs no fork
      and makes no launchctl call.
    - Otherwise `launchctl print gui/<uid>` is asked. If the domain answers, the answer is `gui/<uid>`; if not, it is
      `user/<uid>`. The answer is kept only for a later caller in the same shell; every product caller writes
      `$(_svc_domain)`, a subshell, so in practice it is asked on each call.
    - Nothing records the domain a job was started in, so a later desktop login can leave a `user/<uid>` job unseen
      and a second copy bootstrapped into `gui/<uid>` (D-9618).
    - A box with a desktop login keeps today's `gui/<uid>` path byte for byte.
    - `server/test/ccrc-svc-domain.test.ts` pins the fallback (it goes red when the fallback is removed), the gui path
      (the console owner makes no launchctl call; a probe that answers gives gui) and the two copies as identical.
    - `CCRC_SVC_CONSOLE`, read once at source time, is a test seam only. It lets a simulated Mac on a Linux runner take
      the console owner's path. Nothing in the product sets it.
  - **What the user domain does not give:**
    - **A GUI session.** A job there can open no window. No ccrc job opens one.
    - **Survival across a reboot without a login.** Nothing in ccrc notices a reboot. These re-bootstrap the jobs:
      `ccrc install`, `ccrc update` (the install spine's enable step) and `ccd start`. The update's supervisor sweep only
      runs `kickstart -k`, which does not load an unloaded job. Doctor prints the bootstrap command as a remedy and does
      not run it.
    - **Known behaviour after a reboot or logout.** It is unmeasured whether launchd loads `~/Library/LaunchAgents` into
      `user/<uid>` at boot, at an ssh login, or only during a GUI session. It is also unmeasured whether the domain's
      jobs outlive the user's last session. Until it is measured, an ssh-only Mac should be expected to need
      `ccd start` or `ccrc update` after a reboot. The proof's macOS legs measure only the bootstrap itself.

- **D-9591** (`upstream-login-lane`). A seeded upstream account that Claude Code signed in through its own login now reads
  as a login lane, as a generated anthropic row with no `secretsFile` already did.
  - **Why:** the dispatched full run
    [48997378567](https://github.com/Synapsium-Labs/overlord/actions/runs/48997378567) measured it on all nine Linux legs.
    The setup finish signs Claude in with `auth login --claudeai`, and then its own final doctor FAILed `credentials`,
    because that check wanted a setup token in `.cc-secrets/<id>-oauth.env`. The coordinator ruled the fix on ask 1166
    (mail 60894). A later ask ruled the macOS reading.
  - **Where it is decided:** two deciders, changed the same way and held in step by
    `server/test/ccrc-doctor-credentials-login.test.ts` (each case asks both):
    - the doctor's subject decider in `ccd/ccrc-doctor-checks`;
    - `_ah_subjects` in `ccd/ccd-account-health`.

    One shared decider is not possible: account health is installed alone and sources nothing.
  - **The rule:**
    - An upstream row that declares `exec.secretsFile`, or whose legacy `.cc-secrets/<id>-oauth.env` exists, keeps the
      token path byte for byte. An empty or missing declared file still FAILs.
    - Only a row with neither, and with a `.credentials.json` present in its config home, reads as `login`. The file's
      existence is tested; it is never opened.
    - On macOS, Claude Code keeps its login in the system Keychain and writes no file. There only, a bounded
      `auth status --json` from the account's own launcher reading `"loggedIn": true` also counts.
      `CCRC_LOGIN_OS` is a test seam for the OS name, and nothing in the product sets it.
    - A row with none of these still FAILs.
  - **What a login row loses:** account health does not probe its liveness or its usage. Its OAuth usage probe needs a
    setup token, so the console shows no usage or limit reading for that account until a setup token is added. The
    doctor's credentials check SKIPs a box whose only accounts are login rows, as it already did for generated login
    rows.

- **D-9592** (`fedora-code-map-python`). On Fedora, the code map's venv uses Python 3.13, which the install's one consent
  now installs.
  - **Why:** the full run's three Fedora legs failed their code-map build. Fedora's default Python is 3.15, and the
    pinned engine's `tree-sitter` has no wheel for it (measured with `pip download --only-binary=:all:`: 3.12 to 3.14
    resolve with wheels for everything, and 3.15 does not). A clean server has no C compiler to build one. The
    coordinator ruled on ask 1167 (mail 60896): prefer a path that compiles nothing.
  - **What changes in Fedora's package plan:**
    - `install.sh`'s dnf `venv` row is `python3.13` on Fedora (os-release ID `fedora`), so the plan line the person
      consents to once names `python3.13`.
    - The RHEL family keeps `python3`.
    - Ubuntu, Debian and macOS are unchanged.
    - `server/test/install-bootstrap.test.ts` pins the plan lines.
  - **The engine build:** `ccd/graphify-engine-build.sh` makes the venv with `python3.13` only on Fedora (os-release ID
    `fedora`, read as `install.sh` reads it), when the default `python3` is 3.15 or later and a `python3.13` is
    installed. Every other box keeps `python3`, Fedora with a default that has wheels included.
    - A failed `pip install` no longer blames the package index when a wheel build failed. A missing compiler is named,
      with the build tools to install. Any other failed build is named as a failed build.
    - The `.building` marker behaves as before.
  - **What it costs:** the minor is a written choice. When the pinned engine gains wheels for a newer Python, or Fedora
    drops `python3.13`, both the row and the rule must move.

- **D-9593** (`one-box-approval-key-warn`). The proof's driver also allows `WARN approval-key-colocated`, beside
  `gh_auth`.
  - **Why:** a single-box install is the person's choice of one box. With a session row beside the server, the doctor
    raises this security advisory by design (spec §6.1).
  - **What does not change:**
    - The doctor keeps the WARN as it is (coordinator's ruling on ask 1167, mail 60896; call 4037 kept `snapshot-posture`
      the same way).
    - `gh_auth` stays required.
    - Any other WARN is still unexpected.
    - The spec's note that done-when 3 counts this WARN is on the coordinator's ledger pull request.
- **D-9597** (`snapshot-posture-warn`). The proof's driver also allows `WARN snapshot-posture`, beside `gh_auth` and
  `approval-key-colocated`.
  - **Why:** full run 49014657967 measured it on every Linux leg. The doctor asks whether the provider keeps backups or
    snapshots of the box, which would hold `~/.cc-secrets`. Only the operator can answer that, so no fresh box can.
  - **What does not change:**
    - The doctor keeps the WARN as it is (call 4037; the coordinator's call 5145, mail 61024).
    - `gh_auth` stays required, and any other WARN is still unexpected.
    - Whether done-when 3 counts this WARN is the operator's question (item 1135). This wave writes nothing about it in
      the spec.
- **D-9598** (`tmpfs-tmp-disk-warn`). The proof's driver allows `WARN disk` on a leg only when it has measured that leg's
  `/tmp` as a tmpfs, and only for a line that names `/tmp`.
  - **Why:** full run 49014657967 measured `WARN disk: 7 GiB free on /tmp (claude-tmp), 0% of bytes …` on every Fedora
    leg. The WARN is true:
    - `claude-tmp` is `${TMPDIR:-/tmp}`;
    - a top-level session's own temp root (ccd's spawn line, `CCRC_SESSION_TMPDIR`) is that same `/tmp`;
    - Fedora mounts `/tmp` as a tmpfs, which is RAM.
  - **How it is decided:** the driver reads the filesystem type of `/tmp` on the box. It never decides from the distro or
    platform name. A failed reading leaves `disk` unexpected and names what was measured.
  - **What does not change:** the doctor's thresholds, the disk checks and the container's `/tmp` (the coordinator's call
    5146, mail 61024).
  - **Not met by this:** Fedora's done-when 3. The allowance makes the proof's run readable; it does not make a tmpfs
    `/tmp` adequate for session temp.
  - **Owed product follow-up, not built in this wave:** on a box whose `/tmp` is a tmpfs, session temp moves to a
    disk-backed root. The task note's Residuals carry it for the coordinator to plan.
- **D-9599** (`macos-filevault-off-warn`). On a macOS leg, the proof's driver allows `WARN filevault` only when it has
  read `fdesetup status` on that leg as `FileVault is Off.`, and only for the doctor's "FileVault is Off" line shape (the
  coordinator's call 5168, asks 1176 and 1177).
  - **Why:** hosted macOS runners run with FileVault off. Once the legs got past launchd, the doctor would print this WARN
    on every run (the round 3 review's prediction).
  - **What does not change:**
    - The doctor keeps the WARN as it is. The WARN is true: the secrets on that disk sit unencrypted.
    - The doctor's other `filevault` WARNs stay unexpected: not measured, `fdesetup` absent, an unknown answer, and
      decryption in progress.
    - A failed reading of `fdesetup status` leaves `filevault` unexpected and names what was measured.
- **D-9600** (`macos-launchd-user-domain-eio`). The full run on round 3's tip
  ([49028440390](https://github.com/Synapsium-Labs/overlord/actions/runs/49028440390)) reached the Apple silicon
  installer through a real ssh login. The installer then failed at its service step: `launchctl bootstrap` into
  `user/<uid>` answered `5: Input/output error`, twice, and `ccrc install` exited 1. The doctor read
  `FAIL services: ccrc.service is installed but inactive`. So D-9472's user-domain fallback chooses the domain it was
  built to choose, and launchd refuses the job there (the coordinator's call 5195).
  - **Lead, not measured:** the plists the product writes set `ProcessType` but no `LimitLoadToSessionType`. launchd
    loads a LaunchAgent with no such key for the Aqua session only, and `user/<uid>` is a Background session.
  - **Owed product follow-up, not built in this wave:** no product code in `ccd/ccrc` or `ccd/ccd` changes here. The
    driver is not taught to expect this failure, so the arm64 leg stays red.
  - **Not met:** done-when 2 for macOS on Apple silicon. The programme cannot close until this leg is green.
- **D-9601** (`macos-intel-tier3-source-builds`). On the same run, the Intel leg (`macos-15-intel`) passed its harness
  checks: the node check over the ssh login found no tool-cache Node. Then the installer's Homebrew dependency step, run
  as the fresh user, built openssl@4 (7 minutes), libevent and cmake for tmux from source. Homebrew supports this image
  at Tier 3 only (Xcode 16.4), so no bottles were poured. The driver stopped the leg at its 25-minute bound, and no
  time was recorded (the coordinator's call 5197).
  - **Accepted as measured:** the leg is red and advisory (D-9602). No run is spent on it, and it gets no longer bound
    and no dependency cache.
  - **Owed product follow-up:** the installer's dependency step has no bound and no progress line of its own, so on a
    machine like this one it is silent for more than 25 minutes.
- **D-9602** (`macos-install-legs-advisory`). `full-suite` needs the `install-e2e` call, and `verdict.mjs` gates on its
  result. Red macOS legs (D-9600, D-9601) would therefore turn `full-suite` red on the daily run and at the stable gate.
  The `macos` job of `install-e2e.yml` carries `continue-on-error: true`: a red macOS leg shows red but does not fail
  the call (the coordinator's call 5196). This is the pattern `macos.yml`'s `times-macos-build` already uses.
  - The Linux legs keep gating exactly as before, and a pin turns red if the advisory is dropped, moves into a step, or
    reaches `release` or `linux`.
  - **Temporary, per leg:** once the launchd follow-up (D-9600) lands, Apple silicon gates again. Intel stays advisory
    until D-9601 is ruled, for example with `continue-on-error: ${{ matrix.arch == 'intel' }}`, and the pin is updated
    with that change.
  - **The macOS job's bounded budget (review run 5840, F7; review run 5858, F2):** every step that can take long is
    bounded. A pin derives the sum from every step of the `macos` job that carries `timeout-minutes` or calls
    `bounded.sh`, and fails on a step it cannot place, including one with a `bounded.sh` call whose seconds are not a
    literal number. A `bounded.sh` call costs its attempts times (its seconds plus the kill grace), and the grace is the
    larger of `bounded.sh`'s two arms (`timeout -k` and `gtimeout -k`). A step with `timeout-minutes` costs that limit,
    the only bound on everything the step does, even when its `bounded.sh` calls would end sooner. The pin holds the
    sum at least 4 minutes under the job's 100-minute limit (95.67 today, so 0.33 minutes to spare):
    - brew, two 900 s attempts: 30 minutes;
    - the driver's `npm ci`, two 300 s attempts: 10 minutes;
    - the release build, a 10-minute step limit (measured at 6.4 minutes on Apple silicon and 5.5 on Intel in run
      49028440390): 10 minutes;
    - the drive: 45 minutes.

    That is 95 of 100 minutes, and about 95.7 with `bounded.sh`'s 10 s kill grace on each of its four attempts. The
    rest, about 4.3 minutes, covers the unbounded setup steps: checkout, Node, serving the release, making the user and
    the uploads. Those took about 1.9 minutes on Intel and 1.2 on Apple silicon in run 49028440390. A step that
    reaches its own limit fails the step, so the job ends failed, which the advisory covers.
  - **Two residuals, accepted by the coordinator in its ruling on review run 5840 (review fix round 1), unchanged:**
    - A macOS leg cut off at the job's 100-minute limit ends cancelled, not failed. `continue-on-error` does not cover a
      cancelled leg, so the call can end cancelled, and `full-suite`'s first refusal step turns red on `cancelled`.
    - The `times` job (`needs: [linux, macos]`, `if: !cancelled()`, not advisory) merges every leg's times file, and
      `times.mjs` refuses a malformed one with exit 1. So a driver bug that wrote a bad macOS times file would turn the
      call red despite the advisory.
- **D-9615** (`setup-finish-two-edits`). The setup finish, `ccd/ccrc-setup`, changes in two places in this wave (review run
  5840, F2):
  - **The first project's graph excludes.** The finish now converges the graphify exclude lines on the project it
    creates (`_setup_excludes`). Why here: full run 48997378567's final doctor FAILed `graphify` on the Ubuntu and
    Debian legs because the new project had no exclude lines, and the proof asserts a doctor with no FAIL. The doctor's check is
    unchanged; the finish now leaves the project the way that check expects.
  - **The sign-in check.** The finish's check that Claude is signed in now calls the shared, bounded
    `_claude_logged_in` (`auth status --json`, 30 s, stdin from `/dev/null`), the same decider the doctor uses for a macOS login
    lane (D-9591). Why here: the finish signs Claude in with `auth login --claudeai`, and D-9591 made that login a valid
    lane. One decider keeps the finish and the doctor from disagreeing about the same login, and the bound keeps a hung
    `claude` from holding the finish open.
  - `server/test/ccrc-setup.test.ts` covers both (the ccd stub's project add now runs `git init`, and two cases are
    added).
- **D-9616** (`macos-ssh-login-shared-brew`). The macOS legs' method changed in round 3, so this wave's plan text changed with
  it (review run 5840, F3):
  - **The login.** The fresh user is reached by an ssh login to localhost (`macos-user.sh` turns Remote Login on if it is
    off, installs a key for the user and proves a `BatchMode` login), not by `sudo -iu`. Why: a process reached through
    `sudo` stays in the runner's own login session, where launchd refused the install's user units with EIO (full run
    49014657967). An ssh login is what an ssh-only Mac is, so it is the real case to prove (the coordinator's call
    5147). Nothing in the installer runs as root.
  - **The Homebrew prefix.** The command under test uses the runner's own Homebrew prefix, handed to the fresh user
    (`chown -R` of `brew --prefix`), after the formulae the bootstrap installs are uninstalled (D-9450). Why: the
    bootstrap's `brew install` runs as the person (D-9470), and Homebrew refuses a prefix that user cannot write. So
    the prefix is not a clean machine's: formulae the image ships beyond the uninstalled ones stay installed. The
    handover was in the first `macos-user.sh` (task 3a, commit 0d013cff14), so the plan's text, which said the
    runner's Homebrew was never used, was wrong from the start (review run 5858, F5b).
  - Corrected to match: "What runs" (the macOS row and "The macOS leg's fresh user"), D-9472's text, the `_svc_domain`
    comment in `ccd/ccd` and `ccd/ccrc`, the pull request body's D-9472 section and the task note.
- **D-9617** (`ci-pin-loosenings-macos`). Two standing CI guards in `server/test/ci-pipeline.test.ts` allow one narrow
  exception each for this wave's macOS job (review run 5840, F4; the coordinator accepts both as narrow and disclosed):
  - The all-jobs deadline ceiling of 60 minutes allows 100 for install-e2e's `macos` job alone: two brew attempts, the
    build and the 45-minute drive do not fit in 60 (D-9602's budget).
  - D-7689's 300 s bound on a bounded install command allows 900 s for the one `brew install bash gnu-tar` in
    install-e2e.yml: Intel Homebrew builds from source (D-9601).
  - The install-e2e deadline pin's title now says 60 minutes, 100 for `macos`. Both exceptions are keyed to the file
    and the job or the exact command. The 900 s one requires the whole command line, not a substring of it, in the
    `macos` job's brew step, at most once in the file (review run 5858, F6), so a copy or a move into another job reds
    the pin and no other job or line gains room. Plan Step 1's "a deadline of 60 minutes or less" holds for every
    other job.
- **D-9618** (`svc-domain-recomputed-per-call`). `_svc_domain` is recomputed on every call, and nothing records the
  domain a job was started in (review run 5840, F5). A box installed over ssh puts its jobs in `user/<uid>`. After a later
  desktop login the user owns the console, `_svc_domain` answers `gui/<uid>`, and stop, bootout and the loaded check miss
  the running `user/<uid>` job, so the next install or update bootstraps a second copy into `gui/<uid>` beside it.
  - Unmeasured: nobody has run this on a Mac, and launchd may load the plist itself at that login.
  - No code change in this wave. The `_svc_domain` comment in both copies names the risk and this number.
  - It joins D-9600's launchd follow-up wave, which will record each job's domain or boot out in both domains.
- **D-9619** (`account-health-probe-watcher`). Account health's login probe (D-9591) started a deadline watcher that was
  never stopped when the probe returned early, so a `sleep` outlived every early return (review run 5840, F6). On the
  deadline it signalled only the probe's own pid: `env` execs the launcher, which execs Claude Code, so that signal
  reached Claude Code itself, but not the processes Claude Code had started. On the fleet's test runner the leftover
  `sleep` made the credentials-login suite exit 1 with every case passing.
  - **Where it runs (review run 5858, F1).** The watcher is account health's own, in `_ah_logged_in`; it is not the
    doctor's. Account health asks Claude Code only on the Darwin arm, and macOS installs no `ccd-account-health` (its
    timer is systemd-only, and the macOS install's bin list leaves it out), so that arm is a test seam and a hand run's;
    on Linux the `.credentials.json` test decides and the probe never runs. The leaked `sleep` it fixes existed only in
    this copy: `_plat_timeout` already traps TERM and takes its `sleep` with it.
  - The fix: the probe runs in its own process group (`set -m`). An early return stops the watcher and its `sleep`. A
    deadline sends the group TERM and then CONT, so a probe stopped at a terminal still ends, as GNU `timeout` does.
  - **Why a group here and one pid in `_plat_timeout` (F5f).** `_plat_timeout`'s pure-bash arm signals the pid alone
    under D-2764, which ruled out a KILL sent after a grace to a pid that may have been recycled by then. Here `set -m`
    gives the probe a fresh process group whose id is the probe's own pid, and POSIX does not reuse a process group id
    while the group lives, so while any member lives the group signal cannot reach another process. The one window is a
    probe that ends at the very instant the deadline fires: the function's `wait` reaps it while the watcher, already
    past its own `wait`, still sends its signals. That is the same instant `_plat_timeout`'s own single TERM has, and no
    signal here waits on a grace. `_plat_timeout` is unchanged: it is byte-pinned across copies.
  - **Residuals, narrowed, not closed:**
    - The fork window: if the early return's signal reaches the watcher just after it forks its `sleep`, before that
      child execs and the watcher records it, the `sleep` can still live out the bound. The `t=''` guard narrows it.
      It is `_plat_timeout`'s watcher pattern (D-6123), and a real launcher starts far slower than that window. No test
      goes red on the guard's removal (F7); the early-return test synchronises past the window on purpose.
    - The fallback: where the group signal fails (no such group), the deadline sends `kill -TERM "$pid"` to the pid
      alone and no CONT, so a stopped probe there is never ended. In the instant above, that TERM can go to a pid the
      function has just reaped. No test goes red on it (F7).
    - A hand run (F4): the probe's group is a background group, so a terminal Ctrl-C no longer reaches it before the
      deadline, and a launcher that touches the terminal can be stopped by SIGTTIN or SIGTTOU until the deadline's CONT.
    - Follow-up, the doctor's and setup's path: on a Mac the doctor's `credentials` check and the setup finish ask
      Claude Code through `_claude_logged_in` and `_plat_timeout`. With `timeout` or `gtimeout` on PATH, which the one
      command installs (coreutils), `_plat_timeout` runs GNU `timeout -k` without `--foreground`, which signals its
      whole group, so they are bounded. Only on a box with neither binary, which the doctor's `timeout` check FAILs,
      does `_plat_timeout` take its pure-bash arm, which signals the pid alone, so a launcher's descendant that holds
      stdout keeps them blocked past their 30 s bound. Not changed here.
  - Three tests, each red first: one fails while a watcher or its `sleep` outlives an early return; one fails while what
    the launcher started outlives the deadline; one fails while a probe stopped at a terminal is not ended (the CONT).
    Each waits on the stub's own records before the deadline can fire, so the order of events no longer depends on
    load (F3a); each wait is bounded at 10 s, so a box slower than that fails the test by name rather than hanging.
