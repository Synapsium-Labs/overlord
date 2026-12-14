# Effortless install, wave 14 `proof-tmpfs-1`: session temp off a RAM `/tmp`, a quiet pre-setup doctor, wave 13's carry

Run 5945, wave 14 (ticket `proof-tmpfs-1`). The plan is
[`docs/superpowers/plans/2026-12-14-effortless-install-w14-tmpfs-and-doctor.md`](../../plans/2026-12-14-effortless-install-w14-tmpfs-and-doctor.md),
bound by the plan index's Global constraints. A block of three deviation numbers was issued to this run: D-9667, D-9668
and D-9669, all defined in the plan.

## What this wave fixes

- **D-9598's owed follow-up.** Wave 11's proof allowed the doctor's `disk` WARN on a leg whose `/tmp` measured as a tmpfs,
  because session temp lived there. Run 49184357671 still measured
  `WARN disk: 7 GiB free on /tmp (claude-tmp), 3% of bytes and 0% of inodes used` in both doctors of every Fedora leg.
- **Wave 13's observation (call 5390).** The doctor `ccrc install` prints at its own end, before the setup step, showed
  FAIL lines a reader takes for a broken install. Measured in run 49184357671's transcripts: on every leg `git_email`
  and `credentials`; on the Mac `graphify-path` too (Linux WARNs it while the engine builds). The final doctor showed
  none on the one-command legs.
- **Wave 13's last review (run 5936 at `eba62543`, call 5447):** findings F1 to F11, below.

## Decisions

- **The session temp root has one decider**, `_plat_session_tmpdir`, in the platform layer that `ccd/ccd` and
  `ccd/ccrc` carry byte for byte. Its callers: the spawn line, Claude Code's per-directory temp root
  (`_ws_claude_tmpdir`), the doctor's `disk` check, and `ccd-tmp-sweep` through `ccd ws-audit --session-tmp`.
- **The disk root is `~/.cache/ccrc/tmp`**, not a dot entry of `~/.cc-tmp`: ws-collect's loose arm classes every
  unnamed top-level entry there as `loose` and collects it after 48 hours.
- **The pre-setup deferral rides an environment variable**, `CCRC_SETUP_NEXT=1`, set by `install.sh` for the staged
  install only when the tree has a setup step. A flag would be refused by an older release's `ccrc install`.

## Wave 13's findings

| finding | what this wave did |
|---|---|
| F1 | Fixed. Restore arm 3 boots the job out, clears the record through `_svc_record_domain none`, then starts; a refused start prints `_SVC_REFUSED_WHY`, not a kickstart hint. To make that clear possible, `_svc_record_domain none` now keeps the record only while a job file carrying the Background session line stands: a file without it cannot run in `user/<uid>`, so it no longer holds that record (both scripts, byte for byte). Tests A1 (red first), A2 |
| F2 | Fixed. The doctor's Mac remedy names the update verb with `--force` (a reinstall through the writer), and expose's DEGRADED line names `expose duckdns`. Neither prints a hand `launchctl bootstrap`. R7 now reds on a printed bootstrap in either script or the doctor checks; X1, H1 |
| F3 | A preflight. `_inst_desktop_refusal` asks the refusal before the first install step, with the same domain, job file and exclusion, so a refused install writes nothing and says so. `_inst_units_darwin` keeps its own check as a guard ("The job file was not written."). P1 (red first), P2 |
| F4 | Fixed. `_inst_enable_darwin` asks the refusal before its bootout and enable; a refusal makes no launchctl call. E1 expects none |
| F5 | Fixed. `_ws_supervise`, the supervisor's self-heal and the two swap and revival `_svc_start || cmd_ensure` sites print the reason on a 210. S1 (red first), S2, S3 (S3 scans the call sites: the self-heal and swap paths are too large to drive) |
| F6 | Fixed in the comments of both scripts, citing D-9669 |
| F7 | Fixed. The reason names the recovery: a desktop login, or `ccd stop <id>` for a session's job file, the uninstall for the console's and the agent's, and "no command does, so delete it" for the DuckDNS job. R12 (red first) |
| F8 | Not changed. The record write fails only when `~/.ccrc` is unwritable, and the install fails before that: its step marker, the roster and the env files are written under `~/.ccrc` before any job is bootstrapped. The silence affects only an installed box whose `~/.ccrc` was later made read-only. Surfacing it would mean un-silencing launchd's own stderr in five callers, or a new doctor check. The merge base had no record at all |
| F9 | Fixed and measured by deletion. Deleting the four bootstrap-level relay lines (`_svc_start`, `_svc_enable_now`, both scripts) turned W4 red once per script and verb, and A1 too: the relay is reachable, because the console's own Background-less file makes `_svc_bootstrap` refuse, and no writer path catches that first. Deleting `cmd_start`'s boot-persistence message turned K1 red |
| F10 | Fixed. `_uninst_purge` asks `_svc_record_domain none`, then keeps the record only if it still stands. U1 (red first); the census row names the writer |
| F11 | Fixed. `_svc_disable_now` asks `_svc_record_domain none` after it removes the job file, which covers `ccd stop`. D1 (red first). The wave 13 plan's text is corrected below |

Red first for Part C: `ccrc-svc-domain.test.ts` ran 17 failed, 69 passed of 86 against the old code, and 86 of 86 after.

Corrections to wave 13's plan text, made here because this pull request does not own that plan:

- Its Files list ends at task 8. Task 9 also changed `_svc_desktop_refusal`, `_inst_units_darwin`,
  `_inst_enable_darwin`, `_uninst_purge`, `_supervised_start`, `_resupervise_live` and `cmd_start`.
- D-9640 says "on a fresh Mac". The step runs on an update too, on an installed Mac whose secret directory is missing.
  A running console has already made that directory, so an installed box sees no change in practice.

## The dispatch of `install-e2e.yml` on this branch

One dispatch, run 49227911862, with the macOS legs, on `ec125806a1`. Every code change after it is to a test, except
one comment line in `ccd/ccd` (a shellcheck directive). The run concluded success. Each leg's transcript and doctor log
were read from its artifacts:

| Leg | Result | What the logs show |
|---|---|---|
| fedora, three modes | pass | No `WARN disk` in any doctor. The doctor's `disk` row is a PASS that names `claude-tmp` on `/`, the disk, not the RAM `/tmp` (A) |
| debian-12 and ubuntu-24.04, three modes each | pass | No `WARN disk` |
| every Linux leg | pass | The closing doctor of install prints `SKIP git_email` and `SKIP credentials`, each "measured after the setup step, which runs next", and no FAIL (B). In the pipe and fallback modes, the final doctor after setup (which has no Claude token to sign in with) still prints `FAIL credentials`, as B means it to |
| darwin-arm64 | pass, gating | The closing doctor prints three deferred SKIPs (`git_email`, `credentials`, `graphify-path`) and no FAIL line (B) |
| darwin-amd64 | fail, advisory (D-9601) | It stopped inside Homebrew while cmake was built from source, before any install step ran: an outdated Xcode on the runner, not this wave's |

## The pull request's first fast run

Run 49227895000, on `ec125806a1`, was red in four guards that the local runs above had not included:

- `ccd-collect-recycle-pins` premise 1 (one TMPDIR composer) now names D-9667's two lines. Neither line can hand out a
  child's leaf: the spawn's line composes only when `_child_tmpdir` answered "not a child", and the sweep's sets its
  own unexported variable.
- `ccd-harness-integrity`: the new suite's planted `_fix_git_email` is listed as a helper the test defines for itself.
- `ccrc-settings-census` C5: `CCRC_SETUP_NEXT` is a handshake, with its reason.
- `shellcheck-ratchet`: SC2174 on the session root's `mkdir -p -m 0700` carries a disable with its reason. The mode on
  the deepest directory only is the intent.

All four are fixed in one commit. The first three suites ran green locally afterwards, with `doctor-setup-next`,
growth-check (armed), `ccd-contexts`, anchors and citations. The ratchet runs in CI only.

## Red first, A and B

- `ccd-session-tmp.test.ts` (new, 22 cases) ran 13 failed and 9 passed before Part A's code, and 22 of 22 after. The 9
  are the unchanged-behaviour cases.
- `doctor-setup-next.test.ts` (new, 14 cases) ran 4 failed and 10 passed before Part B's code, and 14 of 14 after. The
  install-bootstrap case for the variable failed before the change.
- The install proof's allowance cases (A4) were edited after `lib.mjs` changed, so their red is unmeasured.

## Growth

Measured with the check's own counter, armed, against the merge base: `ccd/ccd` +39 and the ccd program +39 (under the
limit of 40), `ccd/ccrc` +46 and `ccd/ccrc-doctor-checks` +10. `ccd/ccrc` carries a waiver of its own,
`server/test/growth-waivers/D-9667-ccd-ccrc.json`, with the measured reason. An implementer first fit `ccd/ccrc` under
the limit by joining lines and folding a branch of arm 3; that was undone, because it bent the guard and changed what
arm 3 prints.

## Local runs

Through `ccrc test`, the package's own vitest, `--maxWorkers=2`, at the wave's code tip:

- `ccrc-svc-domain`, `ccd-session-tmp`, `doctor-setup-next`, `macos-platform`: 267 passed, 11 skipped.
- `deviation-refs` (after `git fetch origin main`), `anchors`, `citations`, `ccd-contexts`: 63 passed.
- `ccd-launch-surface`, `ccd-launch-surface-moves`, `raw-spawn-census`, `routing-env-census`: 96 passed.
- `tmux-socket-census`, `disk-twins`, `install-e2e`: 227 passed.
- `ccrc-doctor-core-state`: 75 passed.
- `ccrc-expose`, `ccrc-uninstall`, `settings-defaults-census`, `ccrc-doctor-core`: 339 passed, 10 skipped.
- `growth-check`, armed: 104 passed.
- Earlier on the same code, by the implementers: `install-bootstrap` 420, `install-sh` 59, `ccrc-install-units`,
  `ccrc-update-phases`, `ccd-supervised-start` (485 passed), the tmp-sweep family, the spawn-line suites.
- Not run locally: the shellcheck ratchet (it needs more memory than a session has; CI runs it), and the two darwin-only
  test edits (this box is Linux).
- `ccd-child-tmpdir`'s BSD-order shim case fails on the test box at this branch's base too: it is the box's, not this
  wave's.

## Residuals

- The agent's `disk` op resolves `claude-tmp` from its own environment, so on a tmpfs box it still names `/tmp`. It alarms
  on percent only, and the moved root sits on the home filesystem, which its `home` row measures (D-9667).
