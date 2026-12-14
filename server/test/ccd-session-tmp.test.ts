// D-9667 — session temp off a RAM /tmp (effortless install wave 14, task A).
//
// On a box whose /tmp is a tmpfs, a top-level session's temp root is `$HOME/.cache/ccrc/tmp` (disk), decided by ONE
// function in the platform layer, `_plat_session_tmpdir`, and asked by five readers: the spawn (`_spawn_start`), the
// residue roots (`_ws_claude_tmpdirs`), `ccd ws-audit --session-tmp`, `ccd-tmp-sweep`'s population root and the doctor's
// disk check. A box whose /tmp is not a tmpfs keeps today's root byte for byte, a set TMPDIR always wins, and a
// dispatched child keeps its `~/.cc-tmp/<id>` leaf. Where the decided root and /tmp's differ, the sweep, the residue
// probe, the slug check and the doctor look at both (review 5951 F2, F7).
//
// FIXTURE HOMES ONLY (`makeCcdHarness`). A RAM /tmp is simulated by a `stat` stub on the fixture PATH that answers the one
// argv the decider asks (`-f -c %T`) and runs the real `stat` for everything else. Nothing here writes to the box's /tmp:
// /tmp's second root is moved to a fixture path for the sweep (`CCD_TMP_SWEEP_TMP_BASE`) and the doctor
// (`_DR_DISK_RAM_TMP`), and the two cases that keep today's root run the sweep as a dry run, which only lists.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, WIDE_PANE_IF_UP, ghContainedEnv, makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { fakeDf } from './tmpSweepHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const REPO = path.resolve(__dirname, '../..');
const SWEEP = path.join(REPO, 'ccd', 'ccd-tmp-sweep');

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-session-tmp-'); });
afterEach(() => { h.cleanup(); });

/** The first `stat` on this process's PATH, found by measuring: the stub hands everything but the one question to it. */
const REAL_STAT = (process.env['PATH'] ?? '').split(':').filter(Boolean)
  .map((d) => path.join(d, 'stat'))
  .find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch { return false; } }) ?? '/usr/bin/stat';

/** `stat -f -c %T -- /tmp` answers FAKE_TMP_FS (default `tmpfs`), or fails when FAKE_TMP_FAIL is set; every other call is
 *  the real stat's. It sits first on the fixture PATH (`$HOME/.local/bin`). */
const plantStat = (): void => {
  fs.writeFileSync(path.join(h.home, '.local', 'bin', 'stat'), [
    '#!/bin/sh',
    'if [ "$1" = "-f" ] && [ "$2" = "-c" ] && [ "$3" = "%T" ]; then',
    '  printf "%s\\n" "$*" >> "$HOME/stat-asked"',
    '  [ -z "${FAKE_TMP_FAIL:-}" ] || exit 1',
    '  printf "%s\\n" "${FAKE_TMP_FS:-tmpfs}"',
    '  exit 0',
    'fi',
    `exec '${REAL_STAT}' "$@"`,
  ].join('\n') + '\n', { mode: 0o755 });
};
const asked = (): string[] => {
  const p = path.join(h.home, 'stat-asked');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
};

/** An environment with no TMPDIR of the caller's own: an empty TMPDIR reads as unset everywhere here. */
const RAM: NodeJS.ProcessEnv = { TMPDIR: '', FAKE_TMP_FS: 'tmpfs' };
const DISK: NodeJS.ProcessEnv = { TMPDIR: '', FAKE_TMP_FS: 'ext2/ext3' };
const diskRoot = (): string => path.join(h.home, '.cache', 'ccrc', 'tmp');

describe('the decider: _plat_tmp_is_ram and _plat_session_tmpdir (A1)', () => {
  beforeEach(() => plantStat());

  it('_plat_tmp_is_ram answers 0 for a tmpfs, 1 for any other filesystem and 2 when stat fails', () => {
    expect(h.sh('_plat_tmp_is_ram; echo "rc=$?"', RAM)).toBe('rc=0');
    expect(h.sh('_plat_tmp_is_ram; echo "rc=$?"', DISK)).toBe('rc=1');
    expect(h.sh('_plat_tmp_is_ram; echo "rc=$?"', { ...RAM, FAKE_TMP_FAIL: '1' })).toBe('rc=2');
    expect(asked().every((l) => l === '-f -c %T -- /tmp'), asked().join('|')).toBe(true);
  });

  it('a tmpfs /tmp gets the disk root, and the decider makes no directory', () => {
    expect(h.sh('_plat_session_tmpdir', RAM)).toBe(diskRoot());
    expect(fs.existsSync(path.join(h.home, '.cache')), 'the decider is pure apart from its one measurement').toBe(false);
  });

  it('a /tmp that is not a tmpfs keeps /tmp', () => {
    expect(h.sh('_plat_session_tmpdir', DISK)).toBe('/tmp');
  });

  it('a set TMPDIR wins over a tmpfs /tmp, and is not even measured', () => {
    expect(h.sh('_plat_session_tmpdir', { ...RAM, TMPDIR: '/var/scratch/x' })).toBe('/var/scratch/x');
    expect(asked(), 'a TMPDIR that is set decides alone').toEqual([]);
  });

  it('a stat that fails keeps /tmp: an unmeasured /tmp keeps today\'s root', () => {
    expect(h.sh('_plat_session_tmpdir', { ...RAM, FAKE_TMP_FAIL: '1' })).toBe('/tmp');
  });

  it('`ccd ws-audit --session-tmp` prints the decided root on one line, exit 0, read-only', () => {
    const run = (extra: NodeJS.ProcessEnv): { status: number | null; out: string } => {
      const r = spawnSync('bash', [CCD, 'ws-audit', '--session-tmp'], { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, h.env(extra), { systemd: true, tmux: true }) });
      return { status: r.status, out: r.stdout };
    };
    expect(run(RAM)).toEqual({ status: 0, out: `${diskRoot()}\n` });
    expect(run(DISK)).toEqual({ status: 0, out: '/tmp\n' });
    expect(run({ ...RAM, TMPDIR: '/var/scratch/x' })).toEqual({ status: 0, out: '/var/scratch/x\n' });
    expect(fs.existsSync(path.join(h.home, '.cache'))).toBe(false);
  });

  it('`_ws_claude_tmpdirs` follows the decider, and on a tmpfs box lists /tmp\'s too, since the two differ (review 5951 F7)', () => {
    const uid = process.getuid?.() ?? 0;
    expect(h.sh('_ws_claude_tmpdirs /w/a', RAM).split('\n')).toEqual([`${diskRoot()}/claude-${uid}/-w-a`, `/tmp/claude-${uid}/-w-a`]);
    expect(h.sh('_ws_claude_tmpdirs /w/a', DISK).split('\n')).toEqual([`/tmp/claude-${uid}/-w-a`]);
    expect(h.sh('_ws_claude_tmpdirs /w/a', { ...RAM, TMPDIR: '/var/scratch/x' }).split('\n'), 'a set TMPDIR is both roots').toEqual([`/var/scratch/x/claude-${uid}/-w-a`]);
  });
});

// Review 5951 F7: where the decider's root and the box's TMPDIR differ, the residue probe measures both (summed), or
// answers unmeasured when either cannot be measured, never a 0 for a root it did not look at; `_ws_slug_leftover` names
// what stands under either. The decider's root is moved by the stat stub (a tmpfs /tmp, no TMPDIR), and /tmp's root is
// stood in for by a TMPDIR the decider never sees: `_plat_session_tmpdir` is asked with TMPDIR empty through the stub
// below, so the box's real /tmp is never read.
describe('the residue probe and the slug check look under both roots (F7)', () => {
  const uid = process.getuid?.() ?? 0;
  /** The decider answers the disk root whatever TMPDIR is (a tmpfs box); TMPDIR stands in for the box's /tmp. */
  const both = (boxTmp: string): string => `_plat_session_tmpdir() { printf '%s' '${diskRoot()}'; }; TMPDIR='${boxTmp}'`;
  const plant = (root: string, key: string, bytes: number): void => {
    const d = path.join(root, `claude-${uid}`, key);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'f'), 'x'.repeat(bytes));
  };

  it('_ws_reclaim_residue sums the scratch under both roots', () => {
    const boxTmp = path.join(h.home, 'box-tmp');
    plant(diskRoot(), '-w-a', 5000);
    plant(boxTmp, '-w-a', 7000);
    const one = Number(h.sh(`_plat_bytes '${diskRoot()}/claude-${uid}/-w-a'`));
    const two = Number(h.sh(`_plat_bytes '${boxTmp}/claude-${uid}/-w-a'`));
    expect(Number(h.sh(`${both(boxTmp)}; _ws_reclaim_residue /w/a`))).toBe(one + two);
  });

  it('_ws_reclaim_residue counts /tmp\'s scratch when the moved root holds none, never a 0 from one root', () => {
    const boxTmp = path.join(h.home, 'box-tmp');
    plant(boxTmp, '-w-a', 7000);
    const two = Number(h.sh(`_plat_bytes '${boxTmp}/claude-${uid}/-w-a'`));
    expect(two).toBeGreaterThan(0);
    expect(Number(h.sh(`${both(boxTmp)}; _ws_reclaim_residue /w/a`))).toBe(two);
  });

  it('_ws_reclaim_residue answers null when one root cannot be measured', () => {
    const boxTmp = path.join(h.home, 'box-tmp');
    plant(diskRoot(), '-w-a', 5000);
    plant(boxTmp, '-w-a', 7000);
    const parent = path.join(boxTmp, `claude-${uid}`);
    fs.chmodSync(parent, 0o000);
    try {
      expect(h.sh(`${both(boxTmp)}; _ws_reclaim_residue /w/a`)).toBe('null');
    } finally { fs.chmodSync(parent, 0o755); }
  });

  it('_ws_slug_leftover names a worktree\'s temp dir under /tmp\'s root as well as the moved one', () => {
    const boxTmp = path.join(h.home, 'box-tmp');
    const wt = h.sh('printf %s "$WORKTREES_ROOT"') + '/proj/quiet-mesa-ab12';
    plant(boxTmp, wt.replaceAll('/', '-'), 10);
    const out = h.sh(`${both(boxTmp)}; _ws_slug_leftover proj quiet-mesa-ab12; echo "[rc=$?]"`);
    expect(out).toContain(`${boxTmp}/claude-${uid}/${wt.replaceAll('/', '-')}`);
    expect(out).toContain('[rc=0]');
  });
});

describe('the spawn line (A2)', () => {
  const TMUX = `sleep() { :; };
  tmux() {
    echo "tmux $*" >> "$HOME/ccd-calls"
    ${WIDE_PANE_IF_UP}
    case "$1" in
      new-session)  : > "$HOME/pane-up" ;;
      kill-session) rm -f "$HOME/pane-up" ;;
      has-session)  [[ -e "$HOME/pane-up" ]] ;;
    esac
  };`;
  const newSessions = (): string[] => h.calls().filter((c) => c.startsWith('tmux new-session'));
  const seed = (id: string, child: string | null): void => {
    h.sh(`_reg_set ${id} wrapper claude
          _reg_set ${id} workdir '${h.home}'
          _reg_set ${id} uuid deadbeef-0000-4000-8000-000000000000`);
    if (child !== null) h.sh(`_reg_set ${id} child '${child}'`);
  };
  const spawn = (extra: NodeJS.ProcessEnv): string => {
    h.sh(`${TMUX} rm -f "$HOME/pane-up"; _spawn_start demo-quiet-mesa new`, extra);
    const news = newSessions();
    expect(news).toHaveLength(1);
    return news[0]!;
  };
  beforeEach(() => plantStat());

  it('a top-level spawn on a tmpfs /tmp carries TMPDIR and CCRC_SESSION_TMPDIR at the disk root, and the root stands at 0700', () => {
    seed('demo-quiet-mesa', null);
    const line = spawn(RAM);
    expect(line.split(` TMPDIR='${diskRoot()}'`).length - 1, line).toBe(1);
    expect(line).toContain(` CCRC_SESSION_TMPDIR='${diskRoot()}'`);
    expect(line.indexOf('exec env '), 'TMPDIR sits in the env prefix, before the wrapper').toBeLessThan(line.indexOf(` TMPDIR='${diskRoot()}'`));
    expect(line.indexOf(` TMPDIR='${diskRoot()}'`)).toBeLessThan(line.indexOf(`/.local/bin/claude'`));
    expect(fs.statSync(diskRoot()).isDirectory()).toBe(true);
    expect(fs.statSync(diskRoot()).mode & 0o777).toBe(0o700);
  });

  it('a box whose /tmp is not a tmpfs spawns exactly as before: no TMPDIR, the box root in CCRC_SESSION_TMPDIR, nothing made', () => {
    seed('demo-quiet-mesa', null);
    const line = spawn(DISK);
    expect(line).not.toMatch(/(^|\s)TMPDIR=/);
    expect(line).toContain(" CCRC_SESSION_TMPDIR='/tmp'");
    expect(fs.existsSync(path.join(h.home, '.cache'))).toBe(false);
  });

  it.each([['a tmpfs', RAM], ['a disk', DISK]] as const)('a set TMPDIR of its own spawns exactly as before on %s /tmp (the decider moved nothing)', (_kind, base) => {
    seed('demo-quiet-mesa', null);
    const line = spawn({ ...base, TMPDIR: '/var/scratch/x' });
    expect(line).not.toMatch(/(^|\s)TMPDIR=/);
    expect(line).toContain(" CCRC_SESSION_TMPDIR='/var/scratch/x'");
    expect(fs.existsSync(path.join(h.home, '.cache'))).toBe(false);
  });

  it('a spawn from inside a moved pane (TMPDIR is the disk root) carries TMPDIR on the pane\'s line, since tmux starts it in the server\'s environment (review 5951 F3)', () => {
    seed('demo-quiet-mesa', null);
    fs.mkdirSync(diskRoot(), { recursive: true, mode: 0o700 });
    const line = spawn({ ...RAM, TMPDIR: diskRoot() });
    expect(line.split(` TMPDIR='${diskRoot()}'`).length - 1, line).toBe(1);
    expect(line).toContain(` CCRC_SESSION_TMPDIR='${diskRoot()}'`);
    expect(line.indexOf(` TMPDIR='${diskRoot()}'`)).toBeLessThan(line.indexOf(`/.local/bin/claude'`));
  });

  it('the same TMPDIR on a box whose /tmp is not a tmpfs is a hand TMPDIR: the line is as before', () => {
    seed('demo-quiet-mesa', null);
    fs.mkdirSync(diskRoot(), { recursive: true, mode: 0o700 });
    const line = spawn({ ...DISK, TMPDIR: diskRoot() });
    expect(line).not.toMatch(/(^|\s)TMPDIR=/);
    expect(line).toContain(` CCRC_SESSION_TMPDIR='${diskRoot()}'`);
  });

  it('a child keeps its own leaf, whatever /tmp is', () => {
    seed('demo-quiet-mesa', '7');
    const leaf = path.join(h.home, '.cc-tmp', 'demo-quiet-mesa');
    const line = spawn(RAM);
    expect(line).toContain(` TMPDIR='${leaf}'`);
    expect(line).toContain(` CCRC_SESSION_TMPDIR='${leaf}'`);
    expect(line).not.toContain(diskRoot());
    expect(fs.existsSync(path.join(h.home, '.cache')), 'a child asks nothing of the disk root').toBe(false);
  });

  it('a root that cannot be made (a link stands at it) warns and spawns as today, never a refusal', () => {
    seed('demo-quiet-mesa', null);
    const elsewhere = path.join(h.home, 'elsewhere');
    fs.mkdirSync(elsewhere, { mode: 0o755 });
    fs.chmodSync(elsewhere, 0o755);
    fs.mkdirSync(path.dirname(diskRoot()), { recursive: true });
    fs.symlinkSync(elsewhere, diskRoot());
    const out = h.sh(`${TMUX} rm -f "$HOME/pane-up"; _spawn_start demo-quiet-mesa new 2>&1; echo "[rc=$?]"`, RAM);
    expect(out).toContain('[rc=0]');
    // Review 5951 F10: the root's own warning, not any `ccd: warn:` (the generation warning on the old code met that).
    expect(out).toContain(`ccd: warn: demo-quiet-mesa's session temp root ${diskRoot()} could not be made a private directory`);
    const news = newSessions();
    expect(news).toHaveLength(1);
    expect(news[0]).not.toMatch(/(^|\s)TMPDIR=/);
    expect(news[0]).toContain(" CCRC_SESSION_TMPDIR='/tmp'");
    expect(fs.statSync(elsewhere).mode & 0o777, 'the link was followed and its target re-moded').toBe(0o755);
  });
});

describe('the doctor measures where session temp lives (A3)', () => {
  /** `df` answering any path with a generous, healthy figure and the path itself as its mount, so a line names the root it
   *  measured; a path under `small` answers an 8 GiB tmpfs with 5 GiB free: under claude-tmp's 10 GiB floor, above the FAIL
   *  line (review 5958 F2). */
  const plantDf = (small = '/nowhere/'): void => {
    fs.writeFileSync(path.join(h.home, '.local', 'bin', 'df'), [
      '#!/bin/sh',
      'for a in "$@"; do last="$a"; done',
      'if [ "$1" = "-Pi" ]; then',
      '  echo "Filesystem Inodes IUsed IFree IUse% Mounted on"',
      '  echo "fixture 1000000 1000 999000 1% $last"',
      'else',
      '  echo "Filesystem 1024-blocks Used Available Capacity Mounted on"',
      `  case "$last" in '${small}'*) echo "tmpfs 8388608 3145728 5242880 38% $last" ;;`,
      '  *) echo "fixture 104857600 1048576 103809024 1% $last" ;; esac',
      'fi',
    ].join('\n') + '\n', { mode: 0o755 });
  };
  /** Where the check looks for Claude Code's root on a tmpfs /tmp: a fixture path, never the box's own /tmp. */
  const ramTmp = (): string => path.join(h.home, 'ram-tmp', `claude-${process.getuid?.() ?? 0}`);
  const disk = (extra: NodeJS.ProcessEnv): string => {
    const script = `. "${path.join(REPO, 'ccd', 'ccrc')}"; . "${path.join(REPO, 'ccd', 'ccrc-doctor-checks')}"; _DR_DISK_RAM_TMP='${ramTmp()}'; _check_disk`;
    const r = spawnSync('bash', ['-c', script], { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, h.env(extra), { systemd: true, tmux: true }), input: '' });
    return `${r.stdout}${r.stderr}`;
  };
  const claudeTmpLines = (out: string): string[] => out.split('\n').filter((l) => /\(([^)]*, )?claude-tmp[,)]/.test(l));
  beforeEach(() => { plantStat(); plantDf(); });

  it('a tmpfs /tmp: no disk line names /tmp, and the disk root is the one measured', () => {
    fs.mkdirSync(diskRoot(), { recursive: true });
    const out = disk(RAM);
    const lines = claudeTmpLines(out);
    expect(lines, out).toHaveLength(1);
    expect(lines[0]).toContain(`on ${diskRoot()} (`);
    expect(out).not.toMatch(/ on \/tmp[ ,)]/);
  });

  it('a tmpfs /tmp with no disk root made yet: nothing at all is measured for it (no /tmp line, no WARN)', () => {
    const out = disk(RAM);
    expect(claudeTmpLines(out), out).toEqual([]);
    expect(out).not.toMatch(/WARN disk|FAIL disk/);
  });

  it('a small tmpfs /tmp where a claude-<uid> holds files: /tmp stays in view under claude-tmp, beside the disk root, and WARNs (review 5951 F2, 5958 F2)', () => {
    plantDf(path.dirname(ramTmp()));
    fs.mkdirSync(diskRoot(), { recursive: true });
    fs.mkdirSync(ramTmp(), { recursive: true });
    fs.writeFileSync(path.join(ramTmp(), 'left-by-a-pre-update-session'), '');
    const out = disk(RAM);
    const lines = claudeTmpLines(out);
    expect(lines, out).toHaveLength(2);
    expect(lines.some((l) => l.includes(`on ${ramTmp()} (`)), out).toBe(true);
    expect(lines.some((l) => l.includes(`on ${diskRoot()} (`)), out).toBe(true);
    expect(out, 'the RAM root is under the claude-tmp floor').toMatch(/WARN disk/);
  });

  it('a small tmpfs /tmp where an EMPTY claude-<uid> stands: nothing is measured there, and no WARN (review 5958 F2)', () => {
    plantDf(path.dirname(ramTmp()));
    fs.mkdirSync(diskRoot(), { recursive: true });
    fs.mkdirSync(ramTmp(), { recursive: true });
    const out = disk(RAM);
    const lines = claudeTmpLines(out);
    expect(lines, out).toHaveLength(1);
    expect(lines[0]).toContain(`on ${diskRoot()} (`);
    expect(out).not.toMatch(/WARN disk|FAIL disk/);
  });

  it('a /tmp that is not a tmpfs is still measured', () => {
    const out = disk(DISK);
    const lines = claudeTmpLines(out);
    expect(lines, out).toHaveLength(1);
    expect(lines[0]).toMatch(/ on \/tmp \(/);
  });

  it('a set TMPDIR is measured as before, and the literal /tmp is skipped on a tmpfs', () => {
    const scratch = path.join(h.home, 'scratch');
    fs.mkdirSync(scratch);
    const out = disk({ ...RAM, TMPDIR: scratch });
    const lines = claudeTmpLines(out);
    expect(lines, out).toHaveLength(1);
    expect(lines[0]).toContain(`on ${scratch} (`);
    expect(out).not.toMatch(/ on \/tmp[ ,)]/);
  });
});

describe('ccd-tmp-sweep takes its root from `ccd ws-audit --session-tmp` (A2)', () => {
  beforeEach((ctx) => { if (process.platform !== 'linux') ctx.skip(); });
  const uid = process.getuid?.() ?? 0;
  /** `ws-audit --session-tmp` prints `answer` (nothing when null) and exits `rc` (1 when the answer is null). */
  const stubCcd = (answer: string | null, rc = answer === null ? 1 : 0): string => {
    const f = path.join(h.home, 'ccd-stub');
    fs.writeFileSync(f, [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> "$HOME/ccd-stub-calls"',
      'case "$*" in',
      '  "ws-audit --session-tmp")',
      `    ${answer === null ? '' : `printf '%s\\n' '${answer}'; `}exit ${rc} ;;`,
      '  *) exit 1 ;;',
      'esac',
    ].join('\n') + '\n', { mode: 0o755 });
    return f;
  };
  const stubCalls = (): string[] => {
    const p = path.join(h.home, 'ccd-stub-calls');
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
  };
  // /tmp's own root, the dead pass's SECOND root (review 5951 F2), is moved to a fixture path that does not exist unless a
  // case plants it, so no case walks the box's /tmp/claude-<uid> as that root. Two cases do read it as the DECIDED root:
  // the failed ask and the relative answer fall back to today's `/tmp/claude-<uid>` with no TMPDIR, a fallback with no
  // seam short of a shipped change (review 5958 F10). They dry-run over it and remove nothing. No real claude process is
  // ever taken for a live session.
  const sweepEnv = (extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
    const env: NodeJS.ProcessEnv = {
      ...process.env, HOME: h.home, CCD_TMP_SWEEP_DF: fakeDf(h.home), CCD_TMP_SWEEP_TMP_BASE: path.join(h.home, 'no-tmp-base'),
      CCD_TMP_SWEEP_CLAUDE_RE: '/no-such-claude-process$', ...extra,
    };
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete env[k];
    return env;
  };
  const sweep = (extra: NodeJS.ProcessEnv, dry = true): { code: number; out: string; err: string } => {
    const r = spawnSyncGroup('bash', [SWEEP, ...(dry ? ['--dry-run'] : [])], { encoding: 'utf8', timeout: 120_000, env: ghContainedEnv(h.home, sweepEnv(extra), { systemd: true, tmux: true }), cwd: h.home });
    return { code: r.status ?? -1, out: r.stdout ?? '', err: r.stderr ?? '' };
  };
  const answerRoot = (): string => {
    // Under the fixture home, so the harness's cleanup removes it.
    const d = fs.mkdtempSync(path.join(fs.realpathSync(h.home), 'answer-'));
    fs.mkdirSync(path.join(d, `claude-${uid}`), { mode: 0o700 });
    return d;
  };

  it('with no TMPDIR and no root override, its root is <answer>/claude-<uid>, and the answer is trusted as its allowance', () => {
    const d = answerRoot();
    try {
      const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd(d) });
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain(`root ${d}/claude-${uid}`);
      expect(stubCalls()).toContain('ws-audit --session-tmp');
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });

  it('a TMPDIR that is set decides alone: ccd is not asked', () => {
    const d = answerRoot();
    const mine = answerRoot();
    try {
      const r = sweep({ TMPDIR: mine, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd(d) });
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain(`root ${mine}/claude-${uid}`);
      expect(stubCalls()).not.toContain('ws-audit --session-tmp');
    } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(mine, { recursive: true, force: true }); }
  });

  it('an explicit CCD_TMP_SWEEP_ROOT decides alone: ccd is not asked', () => {
    const d = answerRoot();
    const mine = answerRoot();
    try {
      const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: path.join(mine, `claude-${uid}`), CCD_TMP_SWEEP_CCD: stubCcd(d) });
      expect(r.code, r.err).toBe(0);
      expect(stubCalls()).not.toContain('ws-audit --session-tmp');
    } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(mine, { recursive: true, force: true }); }
  });

  it('a failed ask keeps today\'s root (/tmp/claude-<uid>), never the answer, even one that names a root that stands', () => {
    // Review 5951 F10: the ask fails AFTER printing a usable answer, so only its exit status keeps the answer out.
    const d = answerRoot();
    try {
      const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd(d, 1) });
      expect(r.code, r.err).toBe(0);
      expect(r.out).not.toContain(d);
      expect(r.out === '' || r.out.includes(`root /tmp/claude-${uid}`) || r.out.includes('dry run'), r.out).toBe(true);
      expect(stubCalls()).toContain('ws-audit --session-tmp');
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });

  it('an answer that is not an absolute path keeps today\'s root, though a root stands at it', () => {
    // Review 5951 F10: `relative/dir/claude-<uid>` stands under the sweep's working directory, so an answer taken as a
    // root would be swept (and named in the summary) rather than end the pass early as an absent root.
    fs.mkdirSync(path.join(h.home, 'relative', 'dir', `claude-${uid}`), { recursive: true, mode: 0o700 });
    const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd('relative/dir') });
    expect(r.code, r.err).toBe(0);
    expect(r.out).not.toContain('relative/dir');
  });

  /** A session dir ten days stale, every entry in it too: the dead pass ages it out. */
  const plantDead = (root: string, uuid: string): string => {
    const unit = path.join(root, '-w-proj', uuid);
    fs.mkdirSync(path.join(unit, 'scratchpad'), { recursive: true });
    fs.writeFileSync(path.join(unit, 'scratchpad', 'f'), 'stale scratch');
    const old = new Date(Date.now() - 10 * 86_400_000);
    for (const p of [path.join(unit, 'scratchpad', 'f'), path.join(unit, 'scratchpad'), unit]) fs.utimesSync(p, old, old);
    return unit;
  };
  const UUID_A = 'aaaaaaaa-0000-4000-8000-000000000001';
  const UUID_B = 'bbbbbbbb-0000-4000-8000-000000000002';
  /** The moved base (TMPDIR) and the stand-in for /tmp, inside it so the sweep's "inside /tmp or $TMPDIR" holds. */
  const bases = (): { moved: string; tmp: string } => {
    const moved = fs.realpathSync(fs.mkdtempSync(path.join(h.home, 'moved-')));
    const tmp = path.join(moved, 'tmpbase');
    fs.mkdirSync(tmp);
    return { moved, tmp };
  };

  it('an absent moved root does not end the pass: /tmp\'s claude-<uid> is still swept, its dead unit aged out (review 5951 F2)', () => {
    const b = bases();
    const unit = plantDead(path.join(b.tmp, `claude-${uid}`), UUID_A);
    const r = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp }, false);
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(unit), r.out + r.err).toBe(false);
    expect(r.out).toContain(`root ${b.tmp}/claude-${uid}`);
    expect(r.out).toMatch(/removed 1 unit\(s\) \(1 session dir/);
  }, 120_000);

  it('both roots standing: the dead pass ages out a dead unit under each, and names both (review 5951 F2)', () => {
    const b = bases();
    const one = plantDead(path.join(b.moved, `claude-${uid}`), UUID_A);
    const two = plantDead(path.join(b.tmp, `claude-${uid}`), UUID_B);
    const r = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp }, false);
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(one), r.out + r.err).toBe(false);
    expect(fs.existsSync(two), r.out + r.err).toBe(false);
    expect(r.out).toContain(`root ${b.moved}/claude-${uid}, ${b.tmp}/claude-${uid}`);
    // A dry run names /tmp's unit by its full path, the decided root's as `./`.
    const p1 = plantDead(path.join(b.moved, `claude-${uid}`), UUID_A);
    const p2 = plantDead(path.join(b.tmp, `claude-${uid}`), UUID_B);
    const dry = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp });
    expect(dry.out).toContain(`would-remove session ./-w-proj/${UUID_A} `);
    expect(dry.out).toContain(`would-remove session ${b.tmp}/claude-${uid}/-w-proj/${UUID_B} `);
    expect(fs.existsSync(p1) && fs.existsSync(p2), 'a dry run removes nothing').toBe(true);
  }, 120_000);

  it('an explicit root decides alone: /tmp\'s root is not swept beside it', () => {
    const b = bases();
    fs.mkdirSync(path.join(b.moved, `claude-${uid}`), { mode: 0o700 });
    const two = plantDead(path.join(b.tmp, `claude-${uid}`), UUID_B);
    const r = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: path.join(b.moved, `claude-${uid}`), CCD_TMP_SWEEP_TMP_BASE: b.tmp }, false);
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(two)).toBe(true);
  }, 120_000);

  /** A dead `ccrc-testrun-*` under each base, swept seven hours on with no socket open: the census's test-run rows. */
  const sweepTestRuns = (b: { moved: string; tmp: string }): { r: ReturnType<typeof sweep>; runs: string[] } => {
    const mkRun = (parent: string, name: string): void => {
      const d = path.join(parent, name);
      fs.mkdirSync(path.join(d, 'tmp'), { recursive: true });
      fs.writeFileSync(path.join(d, 'live.sock'), '');
      fs.writeFileSync(path.join(d, 'tmp', 'f'), 'x'.repeat(2048));
    };
    mkRun(b.moved, 'ccrc-testrun-aB3dE9');
    mkRun(b.tmp, 'ccrc-testrun-cD4eF0');
    const unix = path.join(h.home, 'net-unix');
    fs.writeFileSync(unix, 'Num       RefCount Protocol Flags    Type St Inode Path\n');
    const pathUsers = path.join(h.home, 'ccd-path-users');
    fs.writeFileSync(pathUsers, '#!/bin/bash\nexec 2>/dev/null\nverb="$1"; shift; args=("$@"); set --\n. "$CCD_SRC" || exit 1\n[ "$verb" = path-users ] || exit 2\ncmd_path_users "${args[@]}"\n', { mode: 0o755 });
    const r = sweep({
      TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp, CCD_SRC: CCD, CCD_TMP_SWEEP_CCD: pathUsers,
      CCD_TMP_SWEEP_UNIX: unix, CCD_TMP_SWEEP_NOW: String(Math.floor(Date.now() / 1000) + 7 * 3600),
    }, false);
    const censusFile = path.join(h.home, '.ccrc', 'tmp-sweep.json');
    const census = fs.existsSync(censusFile)
      ? JSON.parse(fs.readFileSync(censusFile, 'utf8')) as { moved: Array<{ kind: string; name: string; root: string }> }
      : { moved: [] };
    return { r, runs: census.moved.filter((m) => m.kind === 'test-run').map((m) => `${m.root}/${m.name}`).sort() };
  };

  it('the test-run arm looks under both bases (review 5951 F2)', () => {
    const b = bases();
    fs.mkdirSync(path.join(b.moved, `claude-${uid}`), { mode: 0o700 });
    const { r, runs } = sweepTestRuns(b);
    expect(r.code, r.err).toBe(0);
    expect(runs, r.out + r.err).toEqual([`${b.moved}/ccrc-testrun-aB3dE9`, `${b.tmp}/ccrc-testrun-cD4eF0`].sort());
  }, 120_000);

  it('with no claude-<uid> root under either base, the test-run arm still runs and ages out both dead runs (review 5958 F6)', () => {
    const b = bases();
    const { r, runs } = sweepTestRuns(b);
    expect(r.code, r.err).toBe(0);
    expect(runs, r.out + r.err).toEqual([`${b.moved}/ccrc-testrun-aB3dE9`, `${b.tmp}/ccrc-testrun-cD4eF0`].sort());
    expect(r.out).toContain('root none');
  }, 120_000);

  it('a link planted at /tmp\'s claude-<uid> is not walked, though its target is ours and inside TMPDIR (review 5958 F5)', () => {
    const b = bases();
    const target = path.join(b.moved, 'planted');
    const unit = plantDead(target, UUID_B);
    fs.symlinkSync(target, path.join(b.tmp, `claude-${uid}`));
    const r = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp }, false);
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(unit), r.out + r.err).toBe(true);
    expect(r.err).toContain(`tmp-sweep: warn: ${b.tmp}/claude-${uid} is not swept: it is a link`);
  }, 120_000);

  it('/tmp\'s claude-<uid> that fails the root check is skipped with its reason, and the decided root is still swept (review 5958 F12)', () => {
    const b = bases();
    const unit = plantDead(path.join(b.moved, `claude-${uid}`), UUID_A);
    fs.writeFileSync(path.join(b.tmp, `claude-${uid}`), 'a file planted where the root would be');
    const r = sweep({ TMPDIR: b.moved, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_TMP_BASE: b.tmp }, false);
    expect(r.code, r.err).toBe(0);
    expect(r.err).toContain(`tmp-sweep: warn: ${b.tmp}/claude-${uid} is not swept: root-not-dir: `);
    expect(fs.existsSync(unit), r.out + r.err).toBe(false);
  }, 120_000);
});

// A control on the fixtures themselves: the stub really is what answers, so a green above is not a stat that never ran.
describe('control: the stat stub is what the decider asked', () => {
  it('the host stat is untouched for every other question', () => {
    plantStat();
    expect(h.sh('stat -c %a /')).toMatch(/^[0-7]{3,4}$/);
    expect(asked(), 'an ordinary stat is not the decider\'s question').toEqual([]);
  });
});
