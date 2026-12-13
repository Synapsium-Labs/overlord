/**
 * A word named is not a word run (hook-pattern-false-refusals). The session hook's forbidden-call arm refuses on words
 * anywhere in a Bash command, and the test arm read a heredoc fed to the box client by its path as commands, so a
 * commit message, a grep pattern, a jq body or a mail body that only NAMES a guarded command was refused as if it ran
 * it. Now the forbidden-call arm, when it would refuse, asks `ccrc test --mask-shell` (ccd/ccrc-test, THE MASK) for the
 * command with what no command on it can run turned to `_`, and asks the same program again of that; and the test
 * arm's reader takes the installed client by its path (`_tclient`).
 *
 * The corpus is three fixtures under `fixtures/hook-inert/`, iterated, never respelled:
 *   must-allow.json  the false refusals, each with what `main` answered (measured), now allowed for every caller;
 *   must-deny.json   the evasions a narrower match could open, each refused on `main`, still refused by the same arm;
 *   gaps.json        evasions `main` already let through (the test arm's good-faith scope), unchanged, and never masked.
 * Beside them the prune row's own fixtures run with the mask live, since that row keeps its own text model.
 *
 * Runs `ccd/session-hook.sh` and `ccd/ccrc-test` for real in a fixture HOME. Never the live HOME.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const CCRC_TEST = path.resolve(__dirname, '../../ccd/ccrc-test');
const FIX = path.resolve(__dirname, 'fixtures/hook-inert');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const TOP = 'project-a-calm-mesa';
const CHILD = 'project-b-quiet-basin';
const CWD = '/srv/work/project-a';

type Verdict = 'allow' | 'test' | 'account' | 'verb' | 'quiz' | 'gateway' | 'prune' | 'surface' | 'other';
interface Row { id: string; command: string }
interface AllowRow extends Row { main: { top: Verdict; child: Verdict } }
interface DenyRow extends Row { arm: { top: Verdict; child: Verdict }; masks?: boolean }
const read = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8')) as T;
const MUST_ALLOW = read<AllowRow[]>('must-allow.json');
const MUST_DENY = read<DenyRow[]>('must-deny.json');
const GAPS = read<Row[]>('gaps.json');
const PRUNE_DENY: string[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/prune-deny/must-deny.json'), 'utf8'));
const PRUNE_ALLOW: string[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/prune-deny/must-allow.json'), 'utf8'));

let home: string;
/** One `bin` per kind of `ccrc`: the real classifier, and three that answer `--mask-shell` wrongly. */
const bins: Record<'real' | 'forged' | 'short' | 'none', string> = { real: '', forged: '', short: '', none: '' };
beforeAll(() => {
  home = mkTmp('ccrc-inert-mask-hook-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const real = `exec bash '${CCRC_TEST}' "$@"`;
  const scripts = {
    real,
    // Each character of the real mask that is `_` becomes `x`: text added, so the hook must not read it.
    forged: `if [ "$1" = --mask-shell ]; then bash '${CCRC_TEST}' "$@" | tr _ x; exit 0; fi\n${real}`,
    // The real mask without its last character: a different length.
    short: `if [ "$1" = --mask-shell ]; then m=$(bash '${CCRC_TEST}' "$@") || exit 1; printf '%s' "\${m%?}"; exit 0; fi\n${real}`,
    // An older ccrc, which does not know the mode.
    none: `if [ "$1" = --mask-shell ]; then exit 2; fi\n${real}`,
  };
  for (const [kind, body] of Object.entries(scripts) as Array<[keyof typeof bins, string]>) {
    const bin = path.join(home, `bin-${kind}`);
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'ccrc'), `#!/bin/bash\n[ "$1" = test ] || exit 2\nshift\n${body}\n`, { mode: 0o755 });
    bins[kind] = bin;
  }
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

const env = (id: string, bin: string): NodeJS.ProcessEnv => ({
  ...process.env, HOME: home, PATH: `${bin}:${process.env['PATH'] ?? ''}`,
  TMUX_PANE: `%${id}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
});
const payload = (command: string): string =>
  JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: CWD });

/** The arm a deny reason names, or `allow` when the hook printed no deny. */
const verdictOf = (stdout: string): Verdict => {
  const line = stdout.trim();
  if (line === '') return 'allow';
  const e = JSON.parse(line.split('\n').pop()!) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
  if (e.hookSpecificOutput.permissionDecision !== 'deny') return 'allow';
  const why = String(e.hookSpecificOutput.permissionDecisionReason);
  if (/ccrc test -- </.test(why)) return 'test';
  if (/account-management act/.test(why)) return 'account';
  if (/a dispatched child never runs in any form/.test(why)) return 'verb';
  if (/replay quiz/.test(why)) return 'quiz';
  if (/credential gateway/.test(why)) return 'gateway';
  if (/git worktree prune/.test(why)) return 'prune';
  if (/reaches the approval surface/.test(why)) return 'surface';
  return 'other';
};
const fire = (id: string, command: string, bin = bins.real): Verdict => {
  const r = spawnSync('bash', [HOOK], { input: payload(command), encoding: 'utf8', env: env(id, bin) });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  return verdictOf(r.stdout);
};
/** Many events at once, four processes in flight: each one's verdict. */
const fireMany = async (id: string, commands: readonly string[]): Promise<Verdict[]> => {
  const out: Verdict[] = new Array(commands.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < commands.length) {
      const i = next++;
      out[i] = await new Promise<Verdict>((resolve, reject) => {
        const p = spawn('bash', [HOOK], { env: env(id, bins.real) });
        let so = ''; let se = '';
        p.stdout.on('data', (d: Buffer) => { so += d.toString(); });
        p.stderr.on('data', (d: Buffer) => { se += d.toString(); });
        p.on('error', reject);
        p.on('close', (code) => resolve(code === 0 && se === '' ? verdictOf(so) : 'other'));
        p.stdin.end(payload(commands[i]!));
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
};
const mask = (line: string): { status: number | null; out: string } => {
  const r = spawnSync('bash', [CCRC_TEST, '--mask-shell', '--', line], { encoding: 'utf8', env: { ...process.env, HOME: home } });
  return { status: r.status, out: r.stdout };
};
const CALLERS: ReadonlyArray<['top' | 'child', string]> = [['top', TOP], ['child', CHILD]];

describe('the corpus is what main measured', () => {
  it('every must-allow row was refused on main for at least one caller, and each fixture names its rows once', () => {
    for (const r of MUST_ALLOW) expect(r.main.top !== 'allow' || r.main.child !== 'allow', r.id).toBe(true);
    for (const rows of [MUST_ALLOW, MUST_DENY, GAPS]) expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const r of MUST_DENY) expect(r.arm.top !== 'allow' || r.arm.child !== 'allow', r.id).toBe(true);
  });
});

describe('a guarded word only named in text is not refused (must-allow)', () => {
  for (const [who, id] of CALLERS) {
    it.each(MUST_ALLOW.map((r) => [r.id, r] as const))(`${who}: %s is allowed`, (_id, r) => {
      expect(fire(id, r.command)).toBe('allow');
    });
  }
});

describe('a command that would run the guarded thing is refused as on main (must-deny)', () => {
  for (const [who, id] of CALLERS) {
    it.each(MUST_DENY.map((r) => [r.id, r] as const))(`${who}: %s keeps its verdict`, (_id, r) => {
      expect(fire(id, r.command)).toBe(r.arm[who]);
    });
  }
});

describe('what main let through stays as it was, and is never masked (gaps)', () => {
  it.each(GAPS.map((r) => [r.id, r] as const))('%s', (_id, r) => {
    for (const [, id] of CALLERS) expect(fire(id, r.command)).toBe('allow');
    expect(mask(r.command)).toEqual({ status: 1, out: '' });
  });
});

describe('the hook takes a mask that only hides, and nothing else (fails closed)', () => {
  const rows = MUST_ALLOW.filter((r) => r.main.child !== 'test');
  it.each(rows.map((r) => [r.id, r] as const))('%s keeps main\'s verdict under a forged, a short or a missing mask', (_id, r) => {
    for (const bin of [bins.forged, bins.short, bins.none]) {
      expect(fire(TOP, r.command, bin)).toBe(r.main.top);
      expect(fire(CHILD, r.command, bin)).toBe(r.main.child);
    }
  });
  it('a mention of the approval surface is never relaxed: its row refuses a name in prose by design', () => {
    const surface = ['appro', 'vals'].join('');
    for (const command of [`grep -n 'ccrc-api ${surface}' ccd/ccrc-api`, `git commit -m 'docs: ccrc-api ${surface} list'`]) {
      expect(fire(CHILD, command)).toBe('surface');
    }
  });
});

describe('the prune row keeps its own text model with the mask live (fixtures/prune-deny)', () => {
  it.each(CALLERS)('%s: every must-deny command is still refused by the prune row', async (_who, id) => {
    const got = await fireMany(id, PRUNE_DENY);
    expect(PRUNE_DENY.filter((_c, i) => got[i] !== 'prune')).toEqual([]);
  }, 300_000);
  it.each(CALLERS)('%s: every must-allow command is still allowed', async (_who, id) => {
    const got = await fireMany(id, PRUNE_ALLOW);
    expect(PRUNE_ALLOW.filter((_c, i) => got[i] !== 'allow')).toEqual([]);
  }, 300_000);
});

describe('ccrc test --mask-shell', () => {
  /** `n` underscores: a masked word is masked with its quotes. */
  const u = (n: number): string => '_'.repeat(n);
  it.each([
    ["git commit -m 'ccrc account add'", `git commit -m ${u(18)}`],
    ["grep -n -e 'ccd ws-rm' -e 'x' f 'g'", `grep -n -e ${u(11)} -e ${u(3)} f 'g'`],
    ["jq -n --arg b 'a b' '{body:$b}' | ~/.local/bin/ccrc-api mail send --json -", `jq -n --arg b ${u(5)} ${u(11)} | ~/.local/bin/ccrc-api mail send --json -`],
    ["cat > n.md <<'EOF'\nccd ws-rm a — b\nEOF", `cat > n.md <<'EOF'\n${u(12)}—${u(2)}\nEOF`],
    ["echo 'a' > 'b.txt' 2>&1", `echo ${u(3)} > 'b.txt' 2>&1`],
    ["gh pr create --title 'ccd roll' --body-file 'f.md'", `gh pr create --title ${u(10)} --body-file 'f.md'`],
  ])('%j masks to %j', (line, want) => {
    expect(mask(line)).toEqual({ status: 0, out: want });
  });
  it.each(MUST_ALLOW.filter((r) => r.main.top !== 'test').map((r) => [r.id, r] as const))(
    '%s: the same length, each character the same or `_`, and something hidden', (_id, r) => {
      const { status, out } = mask(r.command);
      expect(status).toBe(0);
      const a = [...r.command], b = [...out];
      expect(b.length).toBe(a.length);
      expect(a.every((c, i) => b[i] === c || b[i] === '_')).toBe(true);
      expect(out).not.toBe(r.command);
    });
  it.each(MUST_DENY.filter((r) => !r.masks).map((r) => [r.id, r] as const))('%s: nothing is masked', (_id, r) => {
    expect(mask(r.command)).toEqual({ status: 1, out: '' });
  });
  it('a literal is masked whether or not it names anything guarded: the mask reads shape, never words', () => {
    expect(mask("echo 'x'")).toEqual({ status: 0, out: 'echo ___' });
  });
  it('a line with nothing inert in it answers nothing', () => {
    expect(mask('git status')).toEqual({ status: 1, out: '' });
  });
  it('takes one line, as one argument', () => {
    const r = spawnSync('bash', [CCRC_TEST, '--mask-shell'], { encoding: 'utf8', env: { ...process.env, HOME: home } });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/--mask-shell takes one command line/);
  });
});
