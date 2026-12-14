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
- On a tmpfs box, files a session writes through `mktemp` or another tool that honours `TMPDIR`, outside `claude-<uid>/`
  and `ccrc-testrun-*`, are not aged out. They stay on disk until `uninstall --purge` (review 5951 F4, D-9667).
- Only the temp root's last component is tested for a link; nothing checks that `~/.cache` is off RAM; the root is
  decided again at every spawn and not recorded. Accepted under the single-user threat model (review 5951 F12, D-9667).
- The Fedora legs' doctor before setup has no `claude-tmp` class, because the moved root does not exist before the first
  spawn (the absent-root skip). That is expected, not a lost measurement.

## Review 5951's fix round (mail 62267)

No new deviation numbers: every change amends D-9667, D-9668 or D-9669, or fixes a test or a comment.

| finding | what this round did |
|---|---|
| F1 | Fixed. `cmd_update` asks the desktop refusal, for the role `ccrc.env` records, after the capability floor and before the backup, so before the completed-install record, the step marker and the caps are cleared. A refused update says nothing was replaced. U2 (through `cmd_update`), U3 (the server role's own file goes on to the backup) |
| F2 | Fixed. (a) The dead pass walks the decided root and `/tmp/claude-<uid>` whenever they differ, each by its physical path, each with its own pressure and its own `/proc` cut; a unit of `/tmp`'s is named by its full path in a dry run, and the summary names every root. A `/tmp` root that is not ours is skipped with a warning instead of ending the pass. (b) An absent moved root no longer ends the sweep; the comment now says the spawn makes only the parent and Claude Code makes `claude-<uid>`. (c) The test-run arm reads `/tmp` as a second base. (d) On a tmpfs box the doctor's literal `/tmp` row is measured as `/tmp/claude-<uid>`, under `claude-tmp` with the same thresholds, and the absent-root skip drops it when nothing stands there. Tests: the absent-root window, both roots, an explicit root alone, the test-run arm under both bases, the doctor with a `claude-<uid>` on the RAM `/tmp` |
| F3 | Fixed. A spawn from inside a moved pane (its `TMPDIR` is already the moved root, which the decider would choose without it) puts `TMPDIR` on the spawn line, because tmux starts the pane in the server's environment. Narrowed from "differs from what the tmux server holds" to that one test, which needs no tmux read: a `TMPDIR` the operator set elsewhere is still honoured and not repeated. A non-tmpfs box with `TMPDIR` set spawns as before. Tests on both |
| F4 | Fixed as ruled. `uninstall --purge` removes `~/.cache/ccrc/tmp` (U4). D-9667's residual sentence is in the plan, and the child-temp comment in `ccd/ccd` now says the wave moves top-level sessions on a tmpfs box, and why |
| F5 | As ruled: one sentence under D-9667, "What changes on update": an installed tmpfs box moves new spawns, the residue root, the sweep's root and the doctor's measurement at the update, with no opt-in, because D8 and D12 do not cover temp roots |
| F6 | Fixed. The Mac remedy stays the update verb and names the recorded tag, `update --to <tag> --downgrade --force`, when the stamp has one (`_dr_recorded_to`); bare `update --force` otherwise. The comment says why: a Mac has no control plane, and the bare form follows the newest stable. The private-Node remedy uses the same form. H1, H2 pin the printed text |
| F7 | Fixed. `_ws_claude_tmpdir` is now `_ws_claude_tmpdirs`: the decided root and `${TMPDIR:-/tmp}`'s where they differ. The residue probe sums both and answers `null` when either cannot be measured, never a `0` for a root it did not read; `_ws_slug_leftover` looks under both. Tests for the sum, a `/tmp`-only residue, an unmeasurable root and the slug check |
| F8 | Fixed. `_dr_setup_defers` defers by cause, from one table of the cured FAILs' texts: the git email unset, Claude not signed in, and the engine off a fresh Mac's PATH (D-9641's new-terminal case, which setup's new shell cures). Git or node not on PATH, an invalid declared credential path and no engine keep their FAIL and remedy. A deferred line carries the FAIL's remedy in its detail, since a `SKIP` has no remedy line. One test per kept FAIL |
| F9 | Fixed. `_swap_refuse` and `cmd_swap` call `_start_refused_say`; S3 accepts the helper only, and exactly one line prints the reason. The two calls are new edges in `ccd/contexts-edges.tsv` (C1 to C2): the helper is the one printer, as F9 asks |
| F10 | Fixed. The failed ask now prints a usable answer and exits 1, so only the exit status keeps it out; the relative answer names a root that stands; the link case matches its own warning text. Each was shown red against a mutation (below) |
| F11 | Fixed. `cmd_install` asks the refusal before `_pn_preflight`, so a refused install fetches no Node. P3 |
| F12 | As ruled: a D-9667 residual sentence, no code |
| F13 | Fixed. The recovery text for the console's and the agent's job files is to reinstall the running version through the update verb, which rewrites its own role's file, with the caveat that a fleet-role install is still refused by the console's file. R12 |

Left as ruled: the citations baseline and the `cmd_account_pane -> _tmux_new_session` edge, which this change does not
cause.

### Red first, this round

The new and changed tests were run against the four scripts as `59ba8ef2e3` held them (`ccd/ccd`, `ccd/ccrc`,
`ccd/ccrc-doctor-checks`, `ccd/ccd-tmp-sweep`), then the scripts were restored: 24 failed and 120 passed of 144 in
`ccd-session-tmp`, `ccrc-svc-domain` and `doctor-setup-next`. The failures cover F1 (U2), F2 (the absent-root window,
both roots, the test-run arm under both bases, the doctor with a `claude-<uid>` on the RAM `/tmp`), F3 (the moved
pane), F4 (U4), F6 (H2), F7 (four residue and slug cases), F8 (the cured line with its remedy, each kept FAIL, the
decider), F9 (S3), F11 (P3) and F13 (R12). The cases that stay green there pin unchanged behaviour: a non-tmpfs box
with `TMPDIR` set, and an explicit sweep root deciding alone.

F10, one change at a time to the shipped code, each case run alone, then restored:

| change | the case that went red | the other two |
|---|---|---|
| the sweep ignores the ask's exit status (`… \|\| true`) | the failed ask | green |
| the sweep takes any non-empty answer (`/?*` to `?*`) | the relative root | green |
| the spawn's link warning names another text | the link case | green |

### Growth, this round

Measured armed against the merge base: `ccd/ccd` +50 (+11 this round: F7's two roots, F3's moved pane) and with it the
ccd program row, and `ccd/ccrc` +53 (+7: F1, F11, F8's remedy, F4). The F13 line keeps its comment on a line of its
own, so it stays one code line. `ccd/ccrc`'s waiver now allows 53 with the round's reason. `ccd/ccd` has a new waiver
under D-9667, `server/test/growth-waivers/D-9667-ccd-ccd.json`, which allows 50 and is the coordinator's to rule on.

### Local runs, this round

Through `ccrc test`, `--maxWorkers=2`, at the round's code:

- `ccd-session-tmp`, `ccrc-svc-domain`, `doctor-setup-next`, `ccrc-uninstall`, `ccd-contexts`: green (34, 91, 19,
  114 with 4 skipped, 15).
- The tmp-sweep family (`tmp-sweep`, `-census-warn`, `-live`, `-mail`, `-output-cap`, `-retired`, `-test-runs`),
  `ccd-collect-recycle-pins`, `disk-twins`: green.
- `ccrc-doctor-core`, `-core-state`, `-core-auth`, `-graphify`, `-credentials-login`, `-private-node`,
  `ccrc-settings-census`, `settings-defaults-census`, `macos-platform`, `install-e2e`, `ccd-launch-surface`,
  `ccd-harness-integrity`, `ccd-child-reclaim-verb-tail`, `ccd-ws-slug-unique`, `ccd-ws-slug-git`, anchors, citations:
  green.
- `deviation-refs` (after `git fetch origin main`), `ccd-contexts`, `ccd-collect-recycle-pins`, every
  `single-definition` suite: 66 files green.
- `growth-check`, armed: 104 green.
- The test type pass (`tsc -p test/tsconfig.tests.json`): no errors.
- The shellcheck ratchet, in this box's test slice (`ccrc test --local`; the test box caps a run at 4 GiB, and the
  `ccd/ccd` program's lint peaks near 12): one run completed, 28 of 29 green. It found one new SC2034 in
  `ccd/ccd-tmp-sweep`, an unread field of the round's pressure helper. That is fixed, and shellcheck with the ratchet's
  own arguments now finds one SC2034 there, as at `59ba8ef2e3`, the file's pin. Two later full runs were killed by the
  slice's memory cap while it linted the `ccd/ccd` program, so the PR's fast run is the full run after the fix.
