# Effortless install wave 14: session temp off a RAM `/tmp`, a quiet pre-setup doctor, and wave 13's review carry (`proof-tmpfs-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). This wave's deviations are
defined in its own "Deviations found" section below.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** three things, one wave, because all three touch `ccd/ccd`, `ccd/ccrc` and the doctor:

- **A.** On a box whose `/tmp` is a tmpfs (RAM), session temp lives on disk, and the doctor reads no `disk` WARN there.
  The proof driver stops allowing that WARN (D-9598's allowance goes), so the Fedora legs prove it.
- **B.** The doctor that `ccrc install` runs before setup prints no FAIL for what the setup step settles next. A doctor
  on a box that finished setup still FAILs on the same causes.
- **C.** Wave 13's last review (run 5936, round 3, at `eba62543`) left eleven non-blocking findings, F1 to F11 (the
  coordinator's call 5447). Each is fixed, or this plan says why not.

**Run:** 5945, wave 14. Task note:
[`docs/superpowers/programs/effortless-install/proof-tmpfs-1.md`](../programs/effortless-install/proof-tmpfs-1.md).
Starts from `main` at `e36e97e091` (#4861 merged).

## What was measured before choosing

### A. Who decides the temp root today

- **A top-level session.** `_spawn_start` composes `sesstmp="${ctmp:-${TMPDIR:-/tmp}}"` and exports it as
  `CCRC_SESSION_TMPDIR`. A top-level spawn line carries no `TMPDIR` of its own (`ccd-spawn-split.test.ts` pins that), so
  the pane takes the tmux server's environment. On a box whose units set no `TMPDIR`, that is `/tmp`.
- **A dispatched child.** `_child_tmpdir` gives it `~/.cc-tmp/<id>` (disk), with a witness. Unchanged by this wave.
- **Claude Code's per-directory temp.** It follows `TMPDIR` (this session's scratchpad sits under its `~/.cc-tmp/<id>`).
  `_ws_claude_tmpdir`'s default root is `${TMPDIR:-/tmp}/claude-<uid>`, and `ccd-tmp-sweep`'s population root is the
  same expression in the sweep's own environment (its timer sets no `TMPDIR`).
- **The doctor.** `_check_disk`'s `claude-tmp` row resolves `${TMPDIR:-/tmp}` and the literal `/tmp`. Its absolute floor
  (10 GiB) is what fired on Fedora: install-e2e run 49184357671 measured
  `WARN disk: 7 GiB free on /tmp (claude-tmp), 3% of bytes and 0% of inodes used` in both doctors of every Fedora leg.
  The agent's `disk` op and the server's decider read the same table (`shared/disk.ts`) but alarm on percent only.
- **Not `~/.cc-tmp/.<name>`.** ws-collect's loose arm (`_ws_loose_class`, `ccd/lib/disk-retention.sh`) classes every
  top-level entry of `~/.cc-tmp` that no witness or row names as `loose`, dot-leading names included, and collects it
  after 48 hours. A box root there would be collected. So the root is outside `~/.cc-tmp`.

### B. Where the pre-setup doctor runs

`install.sh` step 8 runs the staged `ccrc install`, whose last word is `_inst_doctor_tail` → `cmd_doctor` (exit 3 under
a FAIL). Step 9 runs the setup step; step 10 the final doctor. Run 49184357671's transcripts, read whole:

| leg | closing doctor of `ccrc install` (before setup) | final doctor |
|---|---|---|
| darwin-arm64 | FAIL `git_email`, `credentials`, `graphify-path` | 0 failed |
| debian, ubuntu, fedora, one-command | FAIL `git_email`, `credentials` (`graphify-path` WARNs: building) | 0 failed |
| pipe and fallback (no terminal) | the same two FAILs | FAIL `credentials` (setup asked nothing; the driver's finish follows) |

## Files

- `ccd/ccd`, `ccd/ccrc`: the platform layer (byte-identical in both) gains `_plat_tmp_is_ram` and
  `_plat_session_tmpdir`. `ccd/ccd`: `_spawn_start` (the temp root block), `_ws_claude_tmpdir`, `cmd_ws_audit`'s
  `--session-tmp` read, and the wave 13 carry's call sites (`_ws_supervise`, the supervisor self-heal, the swap and
  revival paths through `cmd_ensure`, `cmd_start`, `cmd_stop`'s job-file removal). `ccd/ccrc`: `cmd_doctor`,
  update's restore arm 3, `_inst_units_darwin`, `_inst_enable_darwin`, the install refusal's text, expose's DEGRADED line,
  `_uninst_purge`.
- `ccd/ccrc-doctor-checks`: `_check_disk`'s template resolution, `_dr_setup_defers`, `_dr_enable_now_hint`.
- `ccd/ccd-tmp-sweep`: its population root asks ccd.
- `install.sh`: step 8 tells the staged install that the setup step follows.
- `.github/e2e/lib.mjs`, `.github/e2e/drive.mjs`: the D-9598 allowance goes; the `/tmp` measurement stays as a log line.
- `ccd/contexts.tsv`: rows for the new functions.
- Tests: `server/test/ccd-session-tmp.test.ts` (new), `server/test/doctor-setup-next.test.ts` (new),
  `server/test/install-e2e.test.ts`, `server/test/ccrc-svc-domain.test.ts`, and whichever existing suites pin a line this
  wave moves.

## Tasks

### Task A1: one decider for the session temp root (D-9667, red first)

- [x] In the platform layer of both scripts, byte-identical:
  - `_plat_tmp_is_ram` → rc 0 when `/tmp` is a tmpfs, 1 when it is not, 2 when it could not be measured. Linux only (a
    Mac answers 1: its `/tmp` is a link to the data volume). Measured with `stat -f -c %T -- /tmp`.
  - `_plat_session_tmpdir` → the session temp root on stdout: `$TMPDIR` when it is set and not empty; else
    `$HOME/.cache/ccrc/tmp` when `_plat_tmp_is_ram` answers 0; else `/tmp`. Pure apart from that one measurement: it makes
    no directory. An unmeasured `/tmp` keeps today's root.
- [x] Red-first test: a fixture whose `stat` stub answers `tmpfs` gets the disk root; `ext2/ext3` gets `/tmp`; a set
  `TMPDIR` wins over both; a failing `stat` gets `/tmp`. A box without a tmpfs `/tmp` keeps today's root.
- [x] `ccd/contexts.tsv`: two `K` rows.

### Task A2: the spawn, the residue root and the sweep ask it (D-9667, red first)

- [x] `_spawn_start`: `sesstmp="${ctmp:-$(_plat_session_tmpdir)}"`. For a top-level session only, when that root is not
  `${TMPDIR:-/tmp}` (the decider moved it), make it (`mkdir -p -m 0700`, never through a link) and add `TMPDIR='<root>'`
  to the spawn line's environment, beside `CCRC_SESSION_TMPDIR`. A root that cannot be made warns and spawns as today
  (never a refusal: the `_child_tmpdir` rc 2 reason). On every other box the spawn line is byte for byte today's.
- [x] `_ws_claude_tmpdir`: its default root is `$(_plat_session_tmpdir)/claude-<uid>` (the box's own, as its comment says).
  Review 5951 F7 renamed it `_ws_claude_tmpdirs`: it lists `${TMPDIR:-/tmp}`'s root as well where the two differ.
- [x] `ccd ws-audit --session-tmp`: prints the decided root, one line, read-only. No new verb.
- [x] `ccd-tmp-sweep`: when neither `CCD_TMP_SWEEP_ROOT` nor `TMPDIR` is set, it sets `TMPDIR` from
  `ccd ws-audit --session-tmp` before computing `ROOT`, so its population and its "strictly inside `/tmp` or `$TMPDIR`"
  allowance follow the moved root. A failed ask keeps today's root.
- [x] Red-first tests: a tmpfs fixture's top-level spawn line carries `TMPDIR` and `CCRC_SESSION_TMPDIR` naming the disk
  root, and the directory stands at 0700; a non-tmpfs fixture's spawn line is unchanged; a child keeps its leaf; the
  sweep's root follows `--session-tmp`.

### Task A3: the doctor measures where session temp lives (D-9667, red first)

- [x] `_check_disk` resolves `${TMPDIR:-/tmp}` through `_plat_session_tmpdir`, and skips the literal `/tmp` template
  when `_plat_tmp_is_ram` answers 0: no session temp lives there then. The table's strings stay equal to L0's
  (`disk-twins.test.ts`). The `cc-tmp` row is unchanged.
- [x] Red-first test: a tmpfs fixture with a small `/tmp` prints no `disk` line naming `/tmp`; a non-tmpfs fixture still
  measures `/tmp`.

### Task A4: the proof driver stops allowing it (D-9598 closed by D-9667)

- [x] `.github/e2e/lib.mjs`: `doctorVerdict` no longer allows `WARN disk`. `tmpFsType`/`tmpAllowance` stay as the leg's
  log line ("/tmp is tmpfs; session temp is on disk, so no disk WARN is expected"), and a red still names what was
  measured.
- [x] `server/test/install-e2e.test.ts`: the allowance cases flip to "not allowed".

### Task B1: the closing doctor defers what setup settles (D-9668, red first)

- [x] `install.sh` step 8 runs the staged install with `CCRC_SETUP_NEXT=1` only when the tree has `ccd/ccrc-setup`
  (an older tree has no setup, and ignores the variable). An environment variable, not a flag: an older release's
  `ccrc install` would refuse an unknown flag.
- [x] `ccrc-doctor-checks`: `_dr_setup_defers <name> <rc>` → 0 when `CCRC_SETUP_NEXT` is `1`, the check FAILed, and its
  FAIL is for a cause setup settles, or one the final doctor re-measures on a new terminal's PATH. The causes are one
  table of the cured FAILs' texts, `_DR_SETUP_CURES`: the git email unset (`git_email`), Claude not signed in
  (`credentials`), and the pinned engine there but off the PATH (`graphify-path`). Any other FAIL of those three checks
  keeps its FAIL and its remedy (review 5951 F8, D-9668). `cmd_doctor` then prints one `SKIP <name>: …` line, naming what
  it measured, the FAIL's remedy, and that the final doctor measures it after setup, and counts a skip. A WARN or PASS of
  the same check is printed as measured.
- [x] Red-first tests: with the variable, each cured FAIL becomes a SKIP line and the doctor exits 0 when nothing else
  FAILs; a FAIL of the same checks for another cause keeps its FAIL (the real `graphify-path` check with no engine
  included, review 5958 F7); without the variable they FAIL as before; another check's FAIL is never deferred;
  install.sh sets it only for a tree with a setup step.

### Task C: wave 13's review carry (review 5936, call 5447, red first where a guard is new)

- [x] **F1.** Update's restore arm 3: when the job file it copies back carries no Background line, it clears the record
  through the one writer (`_svc_record_domain none`) before it restarts, and a refused restart prints
  `_SVC_REFUSED_WHY`, not only the status.
- [x] **F2.** `_dr_enable_now_hint` and expose's non-refusal DEGRADED line print a command that goes through the writer,
  or name the refusal; no printed hand `launchctl bootstrap`. R7 widens to see a printed bootstrap.
- [x] **F3.** The install refusal is decided in a preflight before `_inst_tree` when the same call can be made there;
  otherwise its text says truly what moved.
- [x] **F4.** `_inst_enable_darwin` asks the refusal before its bootout and enable; E1 updates.
- [x] **F5.** `_ws_supervise`, the supervisor's self-heal and the swap and revival paths through `cmd_ensure` print
  `_SVC_REFUSED_WHY` on a 210.
- [x] **F6.** The comments say what the code does: a desktop-installed Mac whose only job file is the console's moves to
  `user/` under the exclusion (D-9669).
- [x] **F7.** The refusal's reason names the recovery: a desktop login, or the command that takes that job file away.
- [x] **F8.** Decided in the task note (fix or why not).
- [x] **F9.** A test that goes red when each is deleted, measured: the bootstrap-level 210 relay in `_svc_start` and
  `_svc_enable_now` (both scripts), and `cmd_start`'s boot-persistence message.
- [x] **F10.** `_uninst_purge` removes the record through `_svc_record_domain none`.
- [x] **F11.** `ccd stop`'s job-file removal asks `_svc_record_domain none` too, so the record does not outlive the last
  job file. The wave 13 plan's text (its Files list, D-9640's "fresh Mac") is corrected in this wave's task note, not in
  that plan (a plan this pull request does not own).
- [x] The `_svc_*` helpers stay byte-identical between `ccd/ccd` and `ccd/ccrc`.

### Task D: the proof

- [x] The local suites the brief names, through `ccrc test`, and the growth check armed.
- [x] One `install-e2e` dispatch on the final code tip: Fedora shows no disk WARN, the macOS legs no pre-setup FAIL
  lines. Intel macOS stays advisory (D-9601). The run ids go in the task note: 49227911862 on the wave's tip and
  49259270928 on review 5951's round's. Review 5958's round dispatches once more, on its pushed tip, and its id and tip
  go in that round's wave-done, because a commit naming the run would move the tip off it.

## Deviations found

Numbers D-9667 to D-9669 were issued to this wave by the coordinator.

- **D-9667** (`tmpfs-session-temp-on-disk`). On a box whose `/tmp` is a tmpfs, a top-level session's temp root is
  `~/.cache/ccrc/tmp`, decided by one function in the platform layer (`_plat_session_tmpdir`), and the doctor measures
  that root, not `/tmp`. Closes D-9598's owed follow-up and removes its proof allowance.
  - **Why there:** under `~/.cc-tmp` the loose arm would collect it; under `~/.ccrc` it would join the private store's
    guards. `~/.cache` is the user's own cache directory, on the home filesystem the doctor already measures.
  - **What does not change:** a box whose `/tmp` is not a tmpfs (every fleet box measured so far, and every Mac); a set
    `TMPDIR`, which always wins for the decided root; a child's `~/.cc-tmp/<id>`; the doctor's thresholds; the L0
    table's strings. The sweep's second base is always the old `/tmp` root, whatever the caller's `TMPDIR`, because
    sessions from before the update wrote there (review 5958 F12).
  - **Both roots (review 5951 F2, F3, F7):** where the decided root and `/tmp`'s differ, the sweep's dead pass and its
    test-run arm walk both, an absent moved root no longer ends the pass, the residue probe sums both (or answers
    unmeasured, never a `0` for a root it did not look at), `_ws_slug_leftover` names a leftover under either, and the
    doctor keeps `/tmp/claude-<uid>` in view while it holds an entry (review 5958 F2). A spawn from inside a moved pane
    puts `TMPDIR` on the pane's line, because tmux starts the pane in the server's environment. The sweep skips `/tmp`'s
    root when it is a link or resolves anywhere but its own base's `claude-<uid>`, the live arm's rule (review 5958
    F5), and with no root standing the live and test-run arms still run (review 5958 F6).
  - **The disk WARN on a tmpfs box (review 5958 F2):** a tmpfs box with files left under `/tmp/claude-<uid>` (sessions
    from before the update, hand runs) shows the disk WARN until the sweep ages them out.
  - **What changes on update (review 5951 F5):** an installed tmpfs box moves new spawns, the residue root, the sweep's
    root and the doctor's measurement at the update, with no opt-in, because D8 and D12 do not cover temp roots.
  - **Residual:** the agent's `disk` op still resolves `claude-tmp` from its own environment, so on a tmpfs box it names
    `/tmp`. It alarms on percent only, and the moved root sits on the home filesystem, which the `home` row measures.
  - **Residual (review 5951 F4):** on a tmpfs box, files a session writes through `mktemp` or another tool that honours
    `TMPDIR`, outside `claude-<uid>/` and `ccrc-testrun-*`, are not aged out. They sit on disk until
    `uninstall --purge`, which removes `~/.cache/ccrc/tmp` without crossing into another file system, then an empty
    `~/.cache/ccrc` (review 5958 F11); Claude Code's own `claude-<uid>` is the bulk. An age-based
    collector for the rest is a later wave's row.
  - **Residual (review 5951 F12):** only the root's last component is tested for a link, so a link at `~/.cache` or
    `~/.cache/ccrc` is followed; nothing checks that `~/.cache` itself is off RAM (the doctor measures the root's mount);
    and the root is decided again at every spawn, with nothing recording it. The single-user threat model is why this
    is accepted.
  - **Residual (review 5958 F4):** Claude Code's current builds also write `claude-<uid>/s/<n>/scratchpad/` (a
    twelve-digit `<n>` per session; no `tasks` measured there on the fleet box), with no session uuid in the path, so
    the sweep reads `s` as one loose unit that only the in-use check and the newest entry keep. On a moved tmpfs box, `/tmp`'s `s` holds only the scratch of sessions from before the update, so
    such a session that is still live but idle past the age limit, with no process inside it, can have its scratch aged
    out. That predates this wave; teaching the live check that layout is a follow-up row.
  - **Residual (review 5958 F8):** a top-level `ensure` or `swap` run from a child's environment, or a child whose own
    temp could not be made, takes the tmux server's `/tmp`, which is RAM on a tmpfs box. It is not unsafe.
- **D-9668** (`closing-doctor-defers-setup-owned-checks`). `ccrc install`'s closing doctor, run by `install.sh` before
  the setup step, prints `SKIP` for a FAIL of `git_email`, `credentials` or `graphify-path`, and only when
  `install.sh` says the setup step follows (`CCRC_SETUP_NEXT=1`). The final doctor and every other doctor are unchanged.
  - **By cause (review 5951 F8):** only the FAIL the next step cures is deferred: the git email unset, Claude not
    signed in, and the engine off a fresh Mac's PATH (D-9641). Any other FAIL of those checks (git or node not on PATH,
    an invalid declared credential path, no engine at all) keeps its FAIL and its remedy. A deferred line carries the
    FAIL's remedy in its detail, since a `SKIP` has no remedy line. With no session PATH to read, the check's own arm
    for nothing on the PATH now says when there is no engine either, so that FAIL is kept too (review 5958 F7).
- **D-9669** (`desktop-console-only-mac-moves-to-user`). Wave 13's exclusion ("the file about to be replaced is not
  counted") moves a desktop-installed Mac whose only ccrc job file is the console's to `user/<uid>` on an install or
  update over ssh. The box does not stay the desktop's, as wave 13's plan and comments said. That is the behaviour this
  wave keeps (the console must run over ssh), and the comments now say it.
  - **With it (F1):** `_svc_record_domain none` keeps the record only while a job file carrying the Background session
    line stands, no longer while any ccrc job file stands. A file without that line cannot run in `user/<uid>`, so it
    does not hold that record. That is what lets update's restore arm 3 clear the record when it puts a desktop-era
    console job file back, so the record never names `user` beside a file that only the desktop loads.
  - **Asked first (review 5951 F1, F11, F13):** an update asks the refusal, for the recorded role, before it clears the
    completed-install record, the step marker and the caps, so a refused update keeps all three and says nothing was
    replaced. An install asks it before the private Node is fetched. Its way out for the console's or the agent's own
    job file is to reinstall the running version through the update verb the doctor's hint names, since an install
    rewrites its own role's file; the other role's file still refuses, and uninstall takes that one away.
  - **An update from an older build (review 5958 F1):** an updater from before this wave asks no refusal of its own. It
    clears the record, the step marker and the caps, then runs this tree's install, which refuses at its top. Under
    that updater's spine (`CCRC_UPDATE_SPINE`, set for a verified update), the refused install first records the
    spine's first step, `_inst_banner`, as the step marker and runs nothing. The updater's own reader takes a step before
    `_inst_tree` for "nothing was replaced": it puts the record and the caps back and reports that the spine died there.
    Its reader, classifier and unwind are byte for byte this branch's. A direct install still writes nothing, and says
    so; a refused install under a spine says the step marker is the one thing it wrote.
  - **Residual (review 5958 F1):** an unsigned update by an older build runs the staged install without
    `CCRC_UPDATE_SPINE`, so the refused install writes no marker, and that updater puts neither the record nor the caps
    back. The box keeps running the build it had, and reads `install: incomplete` until its next install or update.
