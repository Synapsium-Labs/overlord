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

The wave's dispatch was run 49227911862, with the macOS legs, on `ec125806a1`. Up to the wave's handoff (`59ba8ef2e3`),
every change after it was to a test, except one comment line in `ccd/ccd` (a shellcheck directive). Both review rounds
changed shipped code after that, so each round has a proof run of its own, below. The wave's run concluded success.
Each leg's transcript and doctor log were read from its artifacts:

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

### The proof run, this round

One `install-e2e` dispatch, run 49259270928, with the macOS legs, on the round's pushed tip `a7c22088fc`. It concluded
success: every gating leg passed; the three Fedora legs printed no `WARN disk`; the Apple silicon leg printed no FAIL in
either doctor (its one WARN is FileVault, D-9599); the Intel leg failed, advisory (D-9601), its one command past 25
minutes. The PR's run on that tip was red on the spawn-group pin, a timed spawn in this round's sweep helper. The fix
went through the group helper, in `d397892e3e`, whose diff from `a7c22088fc` is that one test file. The coordinator's
call 5472 accepted the run on `a7c22088fc` for it, and dispatched no second run.

## Review 5958's fix round (mail 62317)

No new deviation numbers: every change amends D-9667, D-9668 or D-9669, or fixes a test or a comment.

| finding | what this round did |
|---|---|
| F1 | Fixed with the marker. Under an update's spine (`CCRC_UPDATE_SPINE`), the install's early refusal first records the spine's first step, `_inst_banner`, as the step marker (`_inst_step <fn> mark`, which runs nothing), then dies saying the marker is the one thing it wrote. An updater from before this wave reads a step before `_inst_tree` as "nothing was replaced", and puts the record and the caps back. Skipping the refusal under the spine would have given that updater the `moved=1` path, which restores neither, so the marker is the smaller change that gives the outcome. A direct install still writes nothing (P1). P4 runs the staged install under the spine on a box with a desktop-only job file, and asks the classifier the old updater runs, `_upd_spine_step` and `_upd_step_moved`: it reads `_inst_banner`, not moved. That reader and `_upd_unwind` are byte for byte the merge base's, measured. The merge base's `cmd_update` was not driven itself: it needs a staged, verified release tree. D-9669 says what the transition does, and its residual: an unsigned update from an older build carries no spine variable, so it keeps the old outcome |
| F2 | Fixed. The doctor measures `/tmp/claude-<uid>` only while it holds an entry; an empty or absent one, or a link there, measures nothing. The comment says so. Two cases assert the verdict: an empty one gives no WARN; one with a file on a small tmpfs gives the WARN. D-9667 has the sentence the ruling gave |
| F3 | The note names run 49259270928 and call 5472 (above), the sentence about the first dispatch is reworded, and the plan's Task D is ticked. This round's proof run is run 49284600517 on `d9d50fafe6`, below |
| F4 | As ruled: no code. The sweep's header describes the `s/<n>` layout, and D-9667 has the residual. On the fleet box `s/<n>` held `scratchpad` and loose files and no `tasks` (65 of 65 measured), so the header and the residual name `scratchpad` only. The follow-up row is `tmpfs-s-layout-1` in the `proof` epic |
| F5 | Fixed. The sweep skips `/tmp`'s root with a warning when it is a link, or resolves anywhere but its own base's `claude-<uid>`, the live arm's `_ts_add_root` rule. A link planted there, to an owned directory inside `TMPDIR` holding a dead unit, is not walked. The review's other direction, to dedupe the two roots by nesting, was not ruled, and is not done |
| F6 | Fixed. The early `exit 0` is gone: with no root standing, the dead pass walks nothing, and the live arm and the test-run arm run when either has a root or a base to read. The summary then names `root none`. The base suite's absent-root case now expects that line. With neither root present, a dead `ccrc-testrun-*` under each base is aged out. The prune relay's pin (#4407) pinned the sweep's exact output with an absent root, on the old early exit ("the pass ends at its first check"); it now expects the relayed line and then the one summary line naming `root none`, because the pass goes on to its other arms (shadow under a fixture HOME). The PR's run on `d9d50fafe6` caught it; it was not in this round's local runs, and the fix is that test file alone |
| F7 | Fixed. The check's arm for nothing on the PATH tests for the engine, and with none prints the no-engine text, which the cure table does not match. A kept row and a case that runs the real check with no engine and no session PATH, before the setup step, which keeps its FAIL |
| F8 | As ruled: the narrowing stands, with a D-9667 residual (below) |
| F9 | Fixed. `cmd_update` reads `CCRC_ROLE` once, with its normalisation, above the refusal. U6 pins the one read and its order |
| F10 | The comment is corrected instead. The failed-ask and relative-answer cases fall back to today's `/tmp/claude-<uid>` as the DECIDED root, because the ask failed or answered nothing usable and no `TMPDIR` is set. That fallback is the shipped behaviour under test, and moving it needs a seam in the shipped sweep. Both cases dry-run, and remove nothing |
| F11 | Fixed as ruled. The purge removes `~/.cache/ccrc/tmp` without crossing into another file system (`--one-file-system`, a Mac's `-x`), then `rmdir`s an empty `~/.cache/ccrc`, in a helper of its own because the uninstall pin allows `_uninst_purge` one `rmdir`, the kept set's guard. The closing text says session scratch under it is gone. U4, U5 |
| F12 | A case: `/tmp`'s root that fails the root check (a file planted there) is skipped with its reason while the decided root is still swept. Shown red with the warn arm deleted. D-9667's "What does not change" says the sweep's second base is always the old `/tmp` root, whatever the caller's `TMPDIR` |
| F13 | Plan Task B1 and the PR body's part B describe the deferral by cause |
| F14 | As ruled: a residual (below) |

### Red first, this round

The new and changed tests were run against the three scripts as `d397892e3e` held them (`ccd/ccrc`,
`ccd/ccrc-doctor-checks`, `ccd/ccd-tmp-sweep`), then the scripts were restored: 10 failed and 162 passed of 172 in
`ccd-session-tmp`, `tmp-sweep`, `ccrc-svc-domain` and `doctor-setup-next`. The ten: F1 (P4), F2 (the empty root's WARN),
F5 (the link), F6 (the test-run arm with no root, and the base suite's absent root), F7 (the real check, and the source
fragment), F9 (U6), F11 (U4, U5). Two new cases stay green there by construction, so each was shown red against a
mutation of the shipped code, one at a time, then restored:

| change | the case that went red |
|---|---|
| the doctor never measures `/tmp/claude-<uid>` (its entry test replaced by `continue`) | the RAM root that holds a file WARNs (F2) |
| the sweep's "not swept" arm deleted (the check's answer ignored) | `/tmp`'s root that fails the root check (F12) |

The kept table row for F7's text is green there too: the old cure table never matched that text, and the real check
never printed it, which the real-check case shows.

### Growth, this round

Measured armed against the merge base: `ccd/ccrc` +58 (+5 this round: F1 +1, F9 −2, F11's helper +6), so its waiver
now allows 58 with the round's reason. `ccd/ccd` and the ccd program row stay +50, under the ccd/ccd waiver.
`ccd/ccrc-doctor-checks` is +27 (F2, F7), under the limit; `ccd/ccd-tmp-sweep` is not a counted file.

### Local runs, this round

Through `ccrc test`, `--maxWorkers=2`, at the round's code:

- `ccd-session-tmp` and the tmp-sweep family (`tmp-sweep`, `-live`, `-test-runs`, `-retired`, `-census-warn`, `-mail`,
  `-output-cap`): 253 green.
- `ccrc-svc-domain`, `doctor-setup-next`, `ccrc-uninstall`, `ccrc-doctor-graphify`, `ccrc-doctor-session-path`,
  `ccrc-install-graphify`, `ccrc-doctor-fleet`: 556 green, 7 skipped.
- `disk-twins`, `ccd-collect-recycle-pins`, `macos-platform`, `install-e2e`, `ccd-contexts`, `spawn-group-pin`,
  `ccd-harness-integrity`, `ccd-launch-credential`, `settings-defaults-census`, `deviation-refs`, citations, anchors,
  `oss-metadata`, `topology-clean`: 602 green, 11 skipped. The git-reading ones ran again in this box's slice
  (`ccrc test --local`) after the docs commit, `deviation-refs` after fetching `origin/main`: 143 green.
- Every `single-definition` suite: 62 files, 1986 green. The test type pass: no errors. `growth-check`, armed: 104 green.
- The shellcheck ratchet, in this box's slice: the first run was killed by the slice's memory cap; the second
  completed, 29 of 29 green. Each changed script, linted alone with the ratchet's arguments, matches its baseline row.
- After the PR's run on `d9d50fafe6` (the prune relay's pin, in the F6 row): every other suite that executes the sweep
  (`ccd-reg-lock-prune`, `lifecycle`, `session-reading-truth-table`, `update-branch-absent`, `ccrc-install-role`,
  `ccrc-install-tree`, `ccrc-doctor-core`): 434 green, 6 skipped. And the suites that only name it
  (`ccd-child-reclaim-verb-tail`, `ccd-verb-sets`, `ccrc-install-landing`, `ccrc-install-units`, `hibernate-census`,
  `history-sweep`): 266 green, 18 skipped.

### The proof run, this round

One `install-e2e` dispatch, run 49284600517, with the macOS legs, on the round's pushed tip `d9d50fafe6`. It concluded
success: every gating leg passed; the three Fedora legs printed no `WARN disk` in any doctor; the Apple silicon leg's
closing doctor deferred three SKIPs and neither of its doctors printed a FAIL (its WARNs are FileVault, D-9599, and the
`$HOME/.local/bin` PATH line, as in round 1's run); the Intel leg failed, advisory (D-9601), its one command past 25
minutes while Homebrew built openssl from source. The e2e cannot see F1, F2 or F4: a fresh runner has no older updater
and no `/tmp/claude-<uid>`. The commit after it changes only the prune relay's test and this note (the coordinator's
ruling (i)).

### Residuals, this round

- **F1:** an unsigned update from an older build keeps the old outcome: no marker, so neither the record nor the caps
  go back, and the box reads `install: incomplete` until its next install or update (D-9669).
- **F2:** a tmpfs box with files left under `/tmp/claude-<uid>` (sessions from before the update, hand runs) shows the
  disk WARN until the sweep ages them out (D-9667).
- **F4:** on a moved tmpfs box, a live session from before the update that is idle past the age limit, with no process
  inside its scratch, can have its `s/<n>` scratch aged out (D-9667; follow-up `tmpfs-s-layout-1`).
- **F8:** a top-level `ensure` or `swap` run from a child's environment, or a child whose own temp could not be made,
  takes the tmux server's `/tmp`, which is RAM on a tmpfs box. It is not unsafe (D-9667).
- **F11:** `~/.cache/ccrc/tmp` is written out a third time, in the purge, beside the decider's literal in each of
  `ccd/ccd` and `ccd/ccrc`. A later change of the root must change all three.
- **F14, a trap for a later caller:** "the other root" is spelled four ways. The sweep's dead pass takes
  `${CCD_TMP_SWEEP_TMP_BASE:-/tmp}` only when no explicit root is set, and its live arm takes the same base always; the
  residue probe takes `${TMPDIR:-/tmp}`, and the doctor the literal `/tmp/claude-$UID`. From a moved pane the residue
  probe never looks at `/tmp` while the sweep does. They are not consolidated in this wave.
