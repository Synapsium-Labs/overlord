// D-9667 — session temp off a RAM /tmp (effortless install wave 14, task A).
//
// On a box whose /tmp is a tmpfs, a top-level session's temp root is `$HOME/.cache/ccrc/tmp` (disk), decided by ONE
// function in the platform layer, `_plat_session_tmpdir`, and asked by five readers: the spawn (`_spawn_start`), the
// residue root (`_ws_claude_tmpdir`), `ccd ws-audit --session-tmp`, `ccd-tmp-sweep`'s population root and the doctor's
// disk check. A box whose /tmp is not a tmpfs keeps today's root byte for byte, a set TMPDIR always wins, and a
// dispatched child keeps its `~/.cc-tmp/<id>` leaf.
//
// FIXTURE HOMES ONLY (`makeCcdHarness`). A RAM /tmp is simulated by a `stat` stub on the fixture PATH that answers the one
// argv the decider asks (`-f -c %T`) and runs the real `stat` for everything else; nothing here touches the box's /tmp.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, WIDE_PANE_IF_UP, ghContainedEnv, makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { fakeDf } from './tmpSweepHelpers.js';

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

  it('`_ws_claude_tmpdir` follows the decider: a tmpfs box keys its residue under the disk root', () => {
    expect(h.sh('_ws_claude_tmpdir /w/a', RAM)).toBe(`${diskRoot()}/claude-${process.getuid?.() ?? 0}/-w-a`);
    expect(h.sh('_ws_claude_tmpdir /w/a', DISK)).toBe(`/tmp/claude-${process.getuid?.() ?? 0}/-w-a`);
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

  it('a set TMPDIR spawns exactly as before (the decider moved nothing)', () => {
    seed('demo-quiet-mesa', null);
    const line = spawn({ ...RAM, TMPDIR: '/var/scratch/x' });
    expect(line).not.toMatch(/(^|\s)TMPDIR=/);
    expect(line).toContain(" CCRC_SESSION_TMPDIR='/var/scratch/x'");
    expect(fs.existsSync(path.join(h.home, '.cache'))).toBe(false);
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
    expect(out).toContain('ccd: warn:');
    const news = newSessions();
    expect(news).toHaveLength(1);
    expect(news[0]).not.toMatch(/(^|\s)TMPDIR=/);
    expect(news[0]).toContain(" CCRC_SESSION_TMPDIR='/tmp'");
    expect(fs.statSync(elsewhere).mode & 0o777, 'the link was followed and its target re-moded').toBe(0o755);
  });
});

describe('the doctor measures where session temp lives (A3)', () => {
  /** `df` answering any path with a generous, healthy figure and the path itself as its mount, so a line names the root it measured. */
  const plantDf = (): void => {
    fs.writeFileSync(path.join(h.home, '.local', 'bin', 'df'), [
      '#!/bin/sh',
      'for a in "$@"; do last="$a"; done',
      'if [ "$1" = "-Pi" ]; then',
      '  echo "Filesystem Inodes IUsed IFree IUse% Mounted on"',
      '  echo "fixture 1000000 1000 999000 1% $last"',
      'else',
      '  echo "Filesystem 1024-blocks Used Available Capacity Mounted on"',
      '  echo "fixture 104857600 1048576 103809024 1% $last"',
      'fi',
    ].join('\n') + '\n', { mode: 0o755 });
  };
  const disk = (extra: NodeJS.ProcessEnv): string => {
    const script = `. "${path.join(REPO, 'ccd', 'ccrc')}"; . "${path.join(REPO, 'ccd', 'ccrc-doctor-checks')}"; _check_disk`;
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
  const stubCcd = (answer: string | null): string => {
    const f = path.join(h.home, 'ccd-stub');
    fs.writeFileSync(f, [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> "$HOME/ccd-stub-calls"',
      'case "$*" in',
      '  "ws-audit --session-tmp")',
      answer === null ? '    exit 1 ;;' : `    printf '%s\\n' '${answer}'; exit 0 ;;`,
      '  *) exit 1 ;;',
      'esac',
    ].join('\n') + '\n', { mode: 0o755 });
    return f;
  };
  const stubCalls = (): string[] => {
    const p = path.join(h.home, 'ccd-stub-calls');
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean) : [];
  };
  const sweepEnv = (extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: h.home, CCD_TMP_SWEEP_DF: fakeDf(h.home), ...extra };
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete env[k];
    return env;
  };
  const sweep = (extra: NodeJS.ProcessEnv): { code: number; out: string; err: string } => {
    const r = spawnSync('bash', [SWEEP, '--dry-run'], { encoding: 'utf8', env: ghContainedEnv(h.home, sweepEnv(extra), { systemd: true, tmux: true }), cwd: h.home });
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

  it('a failed ask keeps today\'s root (/tmp/claude-<uid>), never the answer', () => {
    const d = answerRoot();
    try {
      const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd(null) });
      expect(r.code, r.err).toBe(0);
      expect(r.out).not.toContain(d);
      expect(r.out === '' || r.out.includes(`root /tmp/claude-${uid}`) || r.out.includes('dry run'), r.out).toBe(true);
      expect(stubCalls()).toContain('ws-audit --session-tmp');
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });

  it('an answer that is not an absolute path keeps today\'s root', () => {
    const r = sweep({ TMPDIR: undefined, CCD_TMP_SWEEP_ROOT: undefined, CCD_TMP_SWEEP_CCD: stubCcd('relative/dir') });
    expect(r.code, r.err).toBe(0);
    expect(r.out).not.toContain('relative/dir');
  });
});

// A control on the fixtures themselves: the stub really is what answers, so a green above is not a stat that never ran.
describe('control: the stat stub is what the decider asked', () => {
  it('the host stat is untouched for every other question', () => {
    plantStat();
    expect(h.sh('stat -c %a /')).toMatch(/^[0-7]{3,4}$/);
    expect(asked(), 'an ordinary stat is not the decider\'s question').toEqual([]);
  });
});
