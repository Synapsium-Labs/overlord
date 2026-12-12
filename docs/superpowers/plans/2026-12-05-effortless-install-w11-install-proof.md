# Effortless install wave 11: the proof on clean machines (`proof-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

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
| macOS | `macos-latest` | The one command in a fresh user's login shell, after `brew uninstall` of every formula the bootstrap installs (D-9450); the same assertions; doctor exits 0 with only the GitHub WARN (linger reads as not applicable, wave 10) |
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
  `sudo sysadminctl -addUser e2e-user -password <random> -admin` and a fresh home, and runs the one command in that
  user's login shell through `sudo -iu e2e-user`, under node-pty. The driver answers the bootstrap's `sudo` prompt with
  the generated password. The runner's own user and its Homebrew are never used by the command under test.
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
  user is reached through `sudo -iu`, never logs in at the desktop, and so has no `gui/<uid>` domain, so
  `launchctl bootstrap gui/<uid>` refused every job. An ssh-only Mac is in the same position.
  - **Where it is decided:** `_svc_domain`, identical in `ccd/ccd` and `ccd/ccrc`.
    - If this user owns the console, the answer is `gui/<uid>`. The check is a builtin `-O` test, so it costs no fork
      and makes no launchctl call.
    - Otherwise `launchctl print gui/<uid>` is asked once per shell. If the domain answers, the answer is `gui/<uid>`;
      if not, it is `user/<uid>`.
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
  - **The engine build:** `ccd/graphify-engine-build.sh` makes the venv with `python3.13` when the default `python3` is
    3.15 or later and a `python3.13` is installed. Every other box keeps `python3`.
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
  - **What it does not cover:** a leg cut off at the job's 100-minute limit ends cancelled, not failed, and a cancelled
    leg may still turn the call red. The pinned bounds take 75 of those minutes on Intel (two 900 s brew attempts and
    the 45-minute drive).
