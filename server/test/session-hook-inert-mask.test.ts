/**
 * A word named is not a word run (hook-pattern-false-refusals). The session hook's forbidden-call arm refuses on words
 * anywhere in a Bash command, and the test arm read a heredoc fed to the box client by its path as commands, so a
 * commit message, a grep pattern or a mail body that only NAMES a guarded command was refused as if it ran it. Now the
 * forbidden-call arm, when it would refuse, asks `ccrc test --mask-shell` (ccd/ccrc-test, THE MASK) for the
 * command with what no command on it can run turned to `_`, and asks the same program again of that; and the test
 * arm's reader takes the installed client by its path (`_tclient`).
 *
 * The corpus is three fixtures under `fixtures/hook-inert/`, iterated, never respelled:
 *   must-allow.json  the false refusals, each with what `main` answered (measured), now allowed for every caller;
 *   must-deny.json   the evasions a narrower match could open, each refused on `main`, still refused by the same arm;
 *                    a row that says why is a gap `main` let through, which this branch closes;
 *   gaps.json        evasions `main` already let through (the test arm's good-faith scope), unchanged, and never masked;
 *                    beside them a gap this branch opens (`main`), and false refusals it keeps (`refused`), each with why.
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

type Verdict = 'allow' | 'test' | 'account' | 'verb' | 'quiz' | 'gateway' | 'prune' | 'surface' | 'build' | 'other';
interface Row { id: string; command: string }
interface AllowRow extends Row { main: { top: Verdict; child: Verdict } }
interface DenyRow extends Row { arm: { top: Verdict; child: Verdict }; masks?: boolean; why?: string }
interface GapRow extends Row { main?: { top: Verdict; child: Verdict }; refused?: { top: Verdict; child: Verdict }; why?: string }
const read = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8')) as T;
const MUST_ALLOW = read<AllowRow[]>('must-allow.json');
const MUST_DENY = read<DenyRow[]>('must-deny.json');
const GAPS = read<GapRow[]>('gaps.json');
const PRUNE_DENY: string[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/prune-deny/must-deny.json'), 'utf8'));
const PRUNE_ALLOW: string[] = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/prune-deny/must-allow.json'), 'utf8'));

let home: string;
type BinKind = 'real' | 'forged' | 'short' | 'long1' | 'long3' | 'none' | 'slow' | 'absent';
/** One `bin` per kind of `ccrc`: the real classifier, five that answer `--mask-shell` wrongly, and none at all. */
const bins: Record<BinKind, string> = { real: '', forged: '', short: '', long1: '', long3: '', none: '', slow: '', absent: '' };
/** The fork's own id, as the registry names it: a process with no pane takes its row by it (the hook's fallback, D-4953). */
const FORK_UUID = 'uuid-fork-child';
beforeAll(() => {
  home = mkTmp('ccrc-inert-mask-hook-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  fs.writeFileSync(path.join(reg, `${CHILD}.uuid`), FORK_UUID);
  const real = `exec bash '${CCRC_TEST}' "$@"`;
  const scripts: Record<Exclude<BinKind, 'absent'>, string> = {
    real,
    // Each character of the real mask that is `_` becomes `x`: text added, so the hook must not read it.
    forged: `if [ "$1" = --mask-shell ]; then bash '${CCRC_TEST}' "$@" | tr _ x; exit 0; fi\n${real}`,
    // The real mask without its last character: a different length.
    short: `if [ "$1" = --mask-shell ]; then m=$(bash '${CCRC_TEST}' "$@") || exit 1; printf '%s' "\${m%?}"; exit 0; fi\n${real}`,
    // The real mask with one character, and with three, added at its end: longer, each first character the same.
    long1: `if [ "$1" = --mask-shell ]; then m=$(bash '${CCRC_TEST}' "$@") || exit 1; printf '%sx' "$m"; exit 0; fi\n${real}`,
    long3: `if [ "$1" = --mask-shell ]; then m=$(bash '${CCRC_TEST}' "$@") || exit 1; printf '%sxyz' "$m"; exit 0; fi\n${real}`,
    // An older ccrc, which does not know the mode.
    none: `if [ "$1" = --mask-shell ]; then exit 2; fi\n${real}`,
    // A mask that answers past the hook's bound.
    slow: `if [ "$1" = --mask-shell ]; then sleep 8; fi\n${real}`,
  };
  for (const kind of Object.keys(bins) as BinKind[]) {
    const bin = path.join(home, `bin-${kind}`);
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
    if (kind !== 'absent') {
      fs.writeFileSync(path.join(bin, 'ccrc'), `#!/bin/bash\n[ "$1" = test ] || exit 2\nshift\n${scripts[kind]}\n`, { mode: 0o755 });
    }
    bins[kind] = bin;
  }
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

/** This box's PATH with every directory that holds a `ccrc` taken out: the `absent` bin's, so none is found. */
const pathWithoutCcrc = (): string =>
  (process.env['PATH'] ?? '').split(':').filter((d) => d !== '' && !fs.existsSync(path.join(d, 'ccrc'))).join(':');
const env = (id: string, bin: string): NodeJS.ProcessEnv => ({
  ...process.env, HOME: home, PATH: `${bin}:${bin === bins.absent ? pathWithoutCcrc() : process.env['PATH'] ?? ''}`,
  TMUX_PANE: `%${id}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
});
/** A forked job's hook: no pane, the job marker, and the session id the registry names as the child's. */
const forkEnv = (bin: string): NodeJS.ProcessEnv => {
  const e: NodeJS.ProcessEnv = { ...process.env, HOME: home, PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    CLAUDE_JOB_DIR: path.join(home, 'job'), CLAUDE_CODE_SESSION_ID: FORK_UUID, CLAUDE_PID: '4242',
    CCRC_SESSION_GENERATION: GENERATION };
  delete e['TMUX_PANE']; delete e['TMUX'];
  return e;
};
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
  if (/selecting a Claude Code build/.test(why)) return 'build';
  return 'other';
};
const fire = (id: string, command: string, bin = bins.real, e = env(id, bin)): Verdict => {
  const r = spawnSync('bash', [HOOK], { input: payload(command), encoding: 'utf8', env: e });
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

// THE DIFFERENTIAL (review 5938): every option the strict policy refuses by name, and every grep/rg operand it masks,
// spelled each way bash makes or widens a word at run time, so the next seam between the lexer and bash or grep is
// found here and not by a reviewer. Main refuses each line on its words; the mask must not change that.
const BODY = "<<'EOF'\nccrc account add lane-a\nEOF";
const SPELLINGS: ReadonlyArray<[string, (o: string) => string]> = [
  ['plain', (o) => o],
  ['single-quoted', (o) => `'${o}'`],
  ['quote-split', (o) => `${o[0]}'${o.slice(1)}'`],
  ['escaped', (o) => `\\${o}`],
  ['ansi-c', (o) => `$'${o}'`],
  ['after ${u}', (o) => `\${u}${o}`],
  ['after "$u"', (o) => `"$u"${o}`],
  ['locale', (o) => `$"${o}"`],
  ['brace', (o) => `{${o},${o}}`],
  ['glob', (o) => `${o.slice(0, -1)}[${o.slice(-1)}]`],
  // Review 5960 F1, F2: bash deletes a backslash-newline before it reads words, so the option after one is an option.
  ['continued', (o) => `\\\n${o}`],
];
const OPTIONS: ReadonlyArray<[string, (o: string) => string]> = [
  ['-v', (o) => `printf ${o} y x ${BODY}`],
  ['-o', (o) => `sort ${o} .git/config ${BODY}\ngit status`],
  ['--compress-program=sh', (o) => `sort -S 1K ${o} ${BODY}`],
  ['--pre=sh', (o) => `rg ${o} x /dev/stdin ${BODY}`],
  ['--pre-glob=x', (o) => `rg --pre=cat ${o} x /dev/stdin ${BODY}`],
  ['--hostname-bin=sh', (o) => `rg ${o} -e x - ${BODY}`],
  ['-c', (o) => `git ${o} core.pager=sh log ${BODY}`],
  ['--exec-path=.', (o) => `git ${o} log ${BODY}`],
  ['--ext-diff', (o) => `git diff ${o} --no-index a b ${BODY}`],
  ['--textconv', (o) => `git log ${o} ${BODY}`],
  ['-Ox', (o) => `git log ${o} ${BODY}`],
  ['--output=x', (o) => `git log ${o} ${BODY}`],
];
const SECRET = "'/srv/h/.cc-secrets/token'";
const LATER: ReadonlyArray<[string, string]> = [['-e', "''"], ['-f', '/dev/null'], ['--regexp=x', ''], ['--file=/dev/null', ''],
  ['-ie', 'x'], ['-if', '/dev/null']];
// Review 5948 F1: a git global option whose arity the lexer does not know refuses, before a body (the strict policy's
// reading) and before a commit message (the argument mask's), both through `_tgit_sub`; `--future-option` stands for
// the next one git adds.
const GIT_GLOBAL = ['--attr-source', '--shallow-file', '--super-prefix', '--list-cmds=x', '-p', '--paginate', '--future-option'];
const GIT_SHAPES: ReadonlyArray<[string, (o: string) => string]> = [
  ['before a body', (o) => `git ${o} commit bisect run sh ${BODY}`],
  ['before a message', (o) => `git ${o} commit fetch -m 'ccrc account add lane-a'`],
];
// Review 5953 F4: an option after the pattern turns it into a file grep reads, so LATER runs in every spelling,
// the brace and the glob ones included.
const DIFFERENTIAL: ReadonlyArray<[string, string]> = [
  ...GIT_GLOBAL.flatMap((o) => GIT_SHAPES.flatMap(([w, line]) => SPELLINGS.slice(0, 5).map(([s, spell]) =>
    [`git ${o} ${w}, ${s}`, line(spell(o))] as [string, string]))),
  ...OPTIONS.flatMap(([o, line]) => SPELLINGS.map(([s, spell]) => [`${o}, ${s}`, line(spell(o))] as [string, string])),
  ...(['grep', 'rg'] as const).flatMap((p) => LATER.flatMap(([o, v]) => SPELLINGS.map(([s, spell]) =>
    [`${p} operand then ${o}, ${s}`, `${p} ${SECRET} ${spell(o)} ${v}`.trimEnd()] as [string, string]))),
];
// THE ARITY SNAPSHOT AND FAMILY (review 5960 F3, F4; review 5969 F3 to F5, F9). `fixtures/hook-inert/arities.txt` is the
// measured arity of every option the argument mask clears, one line per option with what it was measured against, and
// the options that must never be listed. The suite checks it equal to `ccrc-test`'s lists, checks every never-listed
// option absent from them, and builds the family's expected lines from the snapshot, never from the file under test:
// so a list entry whose arity moves either way among 0, 1 and p, an entry added or dropped, or a never-listed option
// added, is a red suite until the snapshot is measured and changed with it.
const GUARD = "'ccrc account add lane-a'";
const CCRC_TEST_SRC = fs.readFileSync(CCRC_TEST, 'utf8');
const LIST_LINE = /^TA_([A-Z]+)\+?='([^']*)'$/;
const LISTS = new Map<string, Array<[string, string]>>();
for (const line of CCRC_TEST_SRC.split('\n')) {
  const m = LIST_LINE.exec(line);
  if (!m) continue;
  const got = LISTS.get(m[1]!) ?? [];
  for (const e of m[2]!.split(' ').filter((x) => x !== '')) got.push([e.slice(0, e.lastIndexOf(':')), e.slice(e.lastIndexOf(':') + 1)]);
  LISTS.set(m[1]!, got);
}
const SNAP_ALL = fs.readFileSync(path.join(FIX, 'arities.txt'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'))
  .map((l) => { const [list, o, a, ...by] = l.split(' '); return { list: list!, o: o!, a: a!, by: by.join(' ') }; });
const SNAP = SNAP_ALL.filter((s) => !s.list.startsWith('TP_'));
const SNAP_TP = SNAP_ALL.filter((s) => s.list.startsWith('TP_'));
const MEASURED = new Map<string, Array<[string, string]>>();
for (const { list, o, a } of SNAP.filter((s) => s.a !== 'never')) MEASURED.set(list, [...(MEASURED.get(list) ?? []), [o, a]]);
const NEVER = SNAP.filter((s) => s.a === 'never');
const entries = (m: Map<string, Array<[string, string]>>): string[] => [...m].flatMap(([l, es]) => es.map(([o, a]) => `${l} ${o} ${a}`)).sort();
describe('the option lists are the measured snapshot (arities.txt)', () => {
  it('every list-shaped line of ccrc-test is one the reader takes, so no entry drops out unseen', () => {
    const shaped = CCRC_TEST_SRC.split('\n').filter((l) => /^\s*TA_[A-Z]+\+?=['"]/.test(l));
    expect(shaped.length).toBeGreaterThan(0);
    expect(shaped.filter((l) => !LIST_LINE.test(l))).toEqual([]);
  });
  it('each snapshot line names a list, an option, an arity and what it was measured against', () => {
    expect(SNAP.filter((s) => !/^[A-Z]+$/.test(s.list) || !/^-/.test(s.o) || !['0', '1', 'p', 'never'].includes(s.a) || s.by === '')).toEqual([]);
  });
  it('the lists hold exactly the measured entries, at their measured arities', () => {
    expect(entries(LISTS)).toEqual(entries(MEASURED));
  });
  it('no option the snapshot marks never-listed is in its list', () => {
    expect(NEVER.filter(({ list, o }) => (LISTS.get(list) ?? []).some(([e]) => e === o)).map(({ list, o }) => `${list} ${o}`)).toEqual([]);
  });
});
// THE PREFIX TABLES (review 5995 F1, F3). The test arm's reader steps over a prefix's options by `ccrc-test`'s TP_ tables,
// and a wrong arity there turns a value into the command word or a command word into a value (`xargs --max-lines`, which
// takes no separate value, read as taking one, cleared `xargs --max-lines <runner> run`). So the tables are in the
// snapshot too, one line per entry with what it was measured against, checked equal to the source; and each line is
// read through `--classify-shell` on a line its arity decides (the prefix family): a value-taking entry is given a value
// before a one-word runner, a no-value entry none, so either change reads the runner differently.
const TP_TABLE = /^TP_([A-Z_]+)='([^']*)'/gm;
const TP_TABLES = new Map<string, Array<[string, string]>>();
for (const m of CCRC_TEST_SRC.matchAll(TP_TABLE)) {
  TP_TABLES.set(`TP_${m[1]!}`, m[2]!.split(/\s+/).filter((x) => x !== '').map((e) => [e.slice(0, e.lastIndexOf(':')), e.slice(e.lastIndexOf(':') + 1)]));
}
const TP_MEASURED = new Map<string, Array<[string, string]>>();
for (const { list, o, a } of SNAP_TP) TP_MEASURED.set(list, [...(TP_MEASURED.get(list) ?? []), [o, a]]);
const TP_WORD: Record<string, string> = { TP_SYSTEMD_RUN: 'systemd-run' };
const TP_POSITIONAL: Record<string, string> = { TP_TIMEOUT: ' 5', TP_TASKSET: ' 1', TP_CHRT: ' 1', TP_FLOCK: ' f' };
/** The line an entry's arity decides, and what `--classify-shell` answers for it. */
const prefixLine = (table: string, o: string, a: string): [string, string] => {
  const p = TP_WORD[table] ?? table.slice(3).toLowerCase();
  const opt = o === '-#' ? '-5' : o;
  if (table === 'TP_SCRIPT') {   // its options stand either side of its file, and `-c` runs a string
    if (a === 'c') return [`script ${opt} 'vitest run'`, 'heavy'];
    return [`script ${opt} -c 'vitest run'`, a === '1' ? 'light' : 'heavy'];
  }
  const pos = TP_POSITIONAL[table] ?? '';
  const heavy = table === 'TP_SYSTEMD_RUN' ? 'wrapped' : 'heavy';
  if (a === 'x') return [`${p} ${opt} vitest run`, 'light'];
  if (a === '1' || a === 'u') return [`${p} ${opt} v${pos} vitest run`, heavy];
  return [`${p} ${opt}${pos} vitest run`, heavy];
};
describe('the prefix tables are the measured snapshot, and each entry reads as its arity says (the prefix family)', () => {
  it('every table-shaped line of ccrc-test is one the reader takes, and each snapshot line is well formed', () => {
    const shaped = CCRC_TEST_SRC.split('\n').filter((l) => /^TP_[A-Z_]+=/.test(l) && !/^TP_[A-Z_]+="\$/.test(l));
    expect(shaped.length).toBe(TP_TABLES.size);
    expect(TP_TABLES.size).toBeGreaterThan(15);
    expect(SNAP_TP.filter((s) => !/^TP_[A-Z_]+$/.test(s.list) || !/^-/.test(s.o) || !['0', '1', 'o', 'x', 'u', 'c'].includes(s.a) || s.by === ''))
      .toEqual([]);
  });
  it('the tables hold exactly the measured entries, at their measured arities', () => {
    expect(entries(TP_TABLES)).toEqual(entries(TP_MEASURED));
  });
  it('each entry reads as its measured arity says', () => {
    const rows = SNAP_TP.map(({ list, o, a }) => [`${list} ${o}:${a}`, ...prefixLine(list, o, a)] as const);
    expect(rows.length).toBeGreaterThan(300);
    const got = rows.map(([, line]) => spawnSync('bash', [CCRC_TEST, '--classify-shell', '--', line], { encoding: 'utf8', env: { ...process.env, HOME: home } }).stdout.trim());
    expect(rows.map(([e, line, want], i) => [e, line, want, got[i]] as const).filter(([, , want, g]) => g !== want)
      .map(([e, line, want, g]) => `${e}: want ${want}, got ${g}: ${line}`)).toEqual([]);
  }, 600_000);
});
/** Each list's command words, and the option that carries a message (`''` for a search tool, whose pattern it hides).
 * gh's opens a draft: a child's hook refuses any other `gh pr create` by its own rule (D-8997), before this one. */
const LIST_CMDS: ReadonlyArray<[string, string, string]> = [
  ['GREP', 'grep', ''], ['RG', 'rg', ''], ['COMMIT', 'git commit', '-m'], ['TAG', 'git tag', '-m'],
  ['GH', 'gh pr create --draft', '-t'],
];
const arityLines = (cmd: string, msg: string, o: string, a: string): { deny: string[]; allow: string[] } => {
  if (a === 'p') return { deny: [], allow: [`${cmd} ${o} ${GUARD} ${o} ${GUARD}${msg ? '' : ' f'}`] };
  if (msg === '') {   // a search tool: a wrong arity hides a file it reads, or leaves its pattern unhidden
    return a === '0'
      ? { deny: [`${cmd} ${o} 'x' ${SECRET}`, `${cmd} ${o} ${SECRET} -e x`], allow: [`${cmd} ${o} ${GUARD} f`] }
      : { deny: [`${cmd} ${o} ${SECRET} 'x'`], allow: [`${cmd} ${o} v ${GUARD} f`] };
  }
  return a === '0'   // a message: a wrong arity hides a pathspec or an operand, or leaves the message unhidden
    ? { deny: [`${cmd} ${o} ${GUARD}`], allow: [`${cmd} ${o} ${msg} ${GUARD}`] }
    : { deny: [`${cmd} ${o} ${msg} ${GUARD}`, `${cmd} ${o} ${GUARD}`], allow: [`${cmd} ${o} v ${msg} ${GUARD}`] };
};
const ARITY = LIST_CMDS.map(([list, cmd, msg]) => {
  const rows = (MEASURED.get(list) ?? []).map(([o, a]) => ({ o, a, ...arityLines(cmd, msg, o, a) }));
  return { list, deny: rows.flatMap((r) => r.deny.map((l) => [`${r.o}:${r.a}`, l] as const)),
    allow: rows.flatMap((r) => r.allow.map((l) => [`${r.o}:${r.a}`, l] as const)) };
});
describe('every entry of every option list keeps its measured arity (the arity family)', () => {
  it('the family is built from the snapshot, and each list has entries', () => {
    expect(ARITY.map(({ list, allow }) => [list, allow.length > 0])).toEqual(LIST_CMDS.map(([l]) => [l, true]));
  });
  it.each(ARITY.flatMap((f) => CALLERS.map(([who, id]) => [`${f.list}, ${who}`, f, id] as const)))('%s', async (_n, f, id) => {
    const deny = await fireMany(id, f.deny.map(([, l]) => l));
    const allow = await fireMany(id, f.allow.map(([, l]) => l));
    expect([...f.deny.map(([e, l], i) => [e, l, deny[i], 'account'] as const), ...f.allow.map(([e, l], i) => [e, l, allow[i], 'allow'] as const)]
      .filter(([, , v, want]) => v !== want).map(([e, l, v, want]) => `${e}: want ${want}, got ${v}: ${l}`)).toEqual([]);
  }, 600_000);
});
// Review 5953 F1, F2: jq is not read, so no word of a jq line is ever masked, whatever its options and filter say.
const JQ_LINES = [
  "jq -n --arg b 'never run ccrc account add' '{body:$b}'",
  `jq -n ${SECRET}`, `jq --run-tests ${SECRET}`, `jq -n ${SECRET} -f`, "jq -rn '.x' 'f.json'",
  "jq -n 'import \"token\" as $k {search: \"/srv/h/.cc-secrets\"}; $k'",
  "jq -n -f /dev/stdin <<'EOF'\nimport \"token\" as $k {search: \"/srv/h/.cc-secrets\"}; $k\nEOF",
];
describe('every refused option and every masked operand, in every spelling, stays refused (the differential)', () => {
  it.each(CALLERS)('%s', async (_who, id) => {
    const got = await fireMany(id, DIFFERENTIAL.map(([, line]) => line));
    expect(DIFFERENTIAL.map(([name, line], i) => [name, line, got[i]] as const).filter(([, , v]) => v !== 'account')
      .map(([name, line, v]) => `${name}: ${v}: ${line}`)).toEqual([]);
  }, 600_000);
});

describe('the known gaps keep their verdict, and are never masked (gaps)', () => {
  it.each(GAPS.map((r) => [r.id, r] as const))('%s', (_id, r) => {
    for (const [who, id] of CALLERS) expect(fire(id, r.command)).toBe(r.refused?.[who] ?? 'allow');
    expect(mask(r.command)).toEqual({ status: 1, out: '' });
    if (r.main || r.refused) expect(r.why, 'a gap this branch opens or keeps says why').toBeTruthy();
  });
});

describe('the hook takes a mask that only hides, and nothing else (fails closed)', () => {
  const rows = MUST_ALLOW.filter((r) => r.main.child !== 'test');
  it.each(rows.map((r) => [r.id, r] as const))(
    '%s keeps main\'s verdict under a forged, a short, a longer or a missing mask, and with no ccrc on PATH', (_id, r) => {
      for (const bin of [bins.forged, bins.short, bins.long1, bins.long3, bins.none, bins.absent]) {
        expect(fire(TOP, r.command, bin)).toBe(r.main.top);
        expect(fire(CHILD, r.command, bin)).toBe(r.main.child);
      }
    });
  it('the `absent` PATH really has no ccrc, and still has the hook\'s own tools', () => {
    const r = spawnSync('bash', ['-c', 'command -v ccrc; command -v jq >/dev/null && echo jq'],
      { encoding: 'utf8', env: env(TOP, bins.absent) });
    expect(r.stdout).toBe('jq\n');
  });
  it('a mask one character longer, whose first characters match, is not read: the verb it would hide stays refused', () => {
    // `echo ___ ccd ws-rm` plus `x` reads as `ws-rmx`, which the second reading would not refuse (review 5938 F7, O1).
    expect(fire(CHILD, "echo 'x' ccd ws-rm", bins.long1)).toBe('verb');
    expect(fire(CHILD, "echo 'x' ccd ws-rm", bins.long3)).toBe('verb');
  });
  it('with no pane (a forked job), a mask past the bound is not waited for: the hook refuses (review 5938 F10)', () => {
    // Unbounded, the hook waits the eight seconds out and takes the mask: allowed.
    expect(fire(CHILD, "git commit -m 'ccrc account add lane-a'", bins.slow, forkEnv(bins.slow))).toBe('account');
  }, 30_000);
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
    ["grep -A 2 -e 'a' 'f' 2>/dev/null", `grep -A 2 -e ${u(3)} 'f' 2>/dev/null`],
    ["cat > n.md <<'EOF'\nccd ws-rm a — b\nEOF", `cat > n.md <<'EOF'\n${u(12)}—${u(2)}\nEOF`],
    ["echo 'a' > 'b.txt' 2>&1", `echo ${u(3)} > 'b.txt' 2>&1`],
    // A value of a listed option is never hidden; an option that reads a file (`--body-file`) is not listed.
    ["gh pr create --title 'ccd roll' --label 'docs'", `gh pr create --title ${u(10)} --label 'docs'`],
  ])('%j masks to %j', (line, want) => {
    expect(mask(line)).toEqual({ status: 0, out: want });
  });
  it.each(JQ_LINES)('a jq line is never masked: %j', (line) => {
    expect(mask(line)).toEqual({ status: 1, out: '' });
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
