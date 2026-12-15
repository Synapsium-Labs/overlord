// The own-lists recipe's clean checks (Overlord own lists W1c task 3; spec
// `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md` §3): one decider per check, input data in, one
// `OwnListsEvidence` out, over the thin readers' seam. Every case is a fixture or an in-memory seam: no real `/etc`, no real
// `/proc`, and no parent chain this suite did not build (a parent of this machine's temp directory may hold a `CLAUDE.md`).
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  afterExitEvidence, beforeLaunchEvidence, configAfterExitEvidence, configOnlyEvidence, homeEmptyEvidence, managedSettingsEvidence,
  nodeOwnListsFs, parentsEvidence, processArgvEvidence, processEnvEvidence, processEvidence, workFolderEvidence, type Entries, type OwnListsFs,
} from '../src/testbox/captureOwnListsChecks.js';
import { CAPTURE_CD_DIR } from '../src/testbox/capture.js';
import { OWN_LISTS_AFTER_EXIT_ENTRIES, OWN_LISTS_CONFIG_FILE, OWN_LISTS_MANAGED_PATHS, OWN_LISTS_PARENT_SOURCES, OWN_LISTS_TMUX_MARKERS } from '../../shared/ownListsLaunch.js';
import { OWN_LISTS_CHECKS, type OwnListsCheck, type OwnListsEvidence } from '../../shared/ownListsResult.js';
import { mkTmp } from './tmpHelpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAP = '/srv/box/captures/cap-1';
const P = { dir: CAP, home: `${CAP}/home`, config: `${CAP}/config`, work: `${CAP}/work`, cdDir: `${CAP}/work/${CAPTURE_CD_DIR}` };
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Every unclean answer's detail obeys the result reader's rule (1 to 512 characters, no control character) and names no
 *  absolute path into the box's own tree. */
function unclean(e: OwnListsEvidence, check: OwnListsCheck): string {
  expect(e.check).toBe(check);
  expect(e.clean, JSON.stringify(e)).toBe(false);
  expect(typeof e.detail).toBe('string');
  const d = e.detail as string;
  expect(d.length).toBeGreaterThan(0);
  expect(d.length).toBeLessThanOrEqual(512);
  expect(CONTROL.test(d)).toBe(false);
  expect(d).not.toContain('/srv/box');
  return d;
}
const clean = (e: OwnListsEvidence, check: OwnListsCheck): void => { expect(e).toEqual({ check, clean: true, detail: null }); };

/** An in-memory seam. `dirs` maps a path to its entries (or a read failure); `present` is what `exists` finds; `real` is what
 *  `realpath` answers; `sys` is what the system paths find; `argv` and `env` are the process reads by pid. */
interface World {
  dirs?: Record<string, Entries>;
  present?: Record<string, boolean | 'unreadable'>;
  sys?: Record<string, boolean | 'unreadable'>;
  real?: Record<string, string | null>;
  argv?: Record<number, string[] | null>;
  env?: Record<number, string[] | null>;
}
const fakeFs = (w: World = {}): OwnListsFs & { readonly asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    entries: (d) => { const e = w.dirs?.[d]; return e === undefined ? 'absent' : typeof e === 'string' ? e : [...e]; },
    exists: (p) => { asked.push(p); return w.present?.[p] ?? false; },
    sysExists: (p) => w.sys?.[p] ?? false,
    realpath: (p) => (w.real !== undefined && p in w.real ? w.real[p]! : p),
    procArgv: (pid) => (w.argv?.[pid] === undefined ? null : w.argv[pid]!),
    procEnv: (pid) => (w.env?.[pid] === undefined ? null : w.env[pid]!),
  };
};
/** The world of a capture that is clean before the launch. */
const cleanWorld = (): World => ({
  dirs: { [P.home]: [], [P.config]: [OWN_LISTS_CONFIG_FILE], [P.work]: [CAPTURE_CD_DIR], [P.cdDir]: [] },
});

describe('home-empty', () => {
  it('HOME with no entry is clean', () => { clean(homeEmptyEvidence([]), 'home-empty'); });
  it('a file in HOME is not clean, and the detail names it', () => {
    expect(unclean(homeEmptyEvidence(['.bashrc']), 'home-empty')).toContain('.bashrc');
  });
  it('a folder that is absent or unreadable is not clean', () => {
    unclean(homeEmptyEvidence('absent'), 'home-empty');
    unclean(homeEmptyEvidence('unreadable'), 'home-empty');
  });
});

describe('config-only', () => {
  it('exactly the one file the recipe writes is clean', () => { clean(configOnlyEvidence([OWN_LISTS_CONFIG_FILE]), 'config-only'); });
  it('settings.json beside it is not clean', () => {
    expect(unclean(configOnlyEvidence([OWN_LISTS_CONFIG_FILE, 'settings.json']), 'config-only')).toContain('settings.json');
  });
  it('the file missing, or a different file alone, is not clean', () => {
    unclean(configOnlyEvidence([]), 'config-only');
    unclean(configOnlyEvidence(['settings.json']), 'config-only');
  });
  it('absent and unreadable are not clean', () => {
    unclean(configOnlyEvidence('absent'), 'config-only');
    unclean(configOnlyEvidence('unreadable'), 'config-only');
  });
});

describe('work-folder', () => {
  it('the one empty folder the runner made is clean', () => { clean(workFolderEvidence([CAPTURE_CD_DIR], []), 'work-folder'); });
  it('an extra file in the work folder is not clean', () => {
    expect(unclean(workFolderEvidence([CAPTURE_CD_DIR, 'notes.md'], []), 'work-folder')).toContain('notes.md');
  });
  it('the work folder without its folder is not clean', () => { unclean(workFolderEvidence([], []), 'work-folder'); });
  it('a file inside the made folder is not clean', () => {
    expect(unclean(workFolderEvidence([CAPTURE_CD_DIR], ['CLAUDE.md']), 'work-folder')).toContain('CLAUDE.md');
  });
  it('a read that failed, of either folder, is not clean', () => {
    for (const bad of ['absent', 'unreadable'] as const) {
      unclean(workFolderEvidence(bad, []), 'work-folder');
      unclean(workFolderEvidence([CAPTURE_CD_DIR], bad), 'work-folder');
    }
  });
});

describe('parents', () => {
  const walk = (w: World = {}) => beforeLaunchEvidence(P, fakeFs({ ...cleanWorld(), ...w })).find((e) => e.check === 'parents')!;
  it('no parent source anywhere from the work folder to the root is clean, and every directory up to the root was asked', () => {
    const fs = fakeFs(cleanWorld());
    clean(beforeLaunchEvidence(P, fs).find((e) => e.check === 'parents')!, 'parents');
    for (const dir of [P.work, CAP, '/srv/box/captures', '/srv/box', '/srv', '/']) {
      for (const src of OWN_LISTS_PARENT_SOURCES) expect(fs.asked, `${dir} ${src}`).toContain(path.join(dir, src));
    }
  });
  it('a CLAUDE.md in a parent is not clean, and the detail names it relative to the capture directory', () => {
    const d = unclean(walk({ present: { '/srv/box/CLAUDE.md': true } }), 'parents');
    expect(d).toContain('../../CLAUDE.md');
  });
  it('a .claude folder in a parent is not clean', () => {
    expect(unclean(walk({ present: { '/srv/box/captures/.claude': true } }), 'parents')).toContain('../.claude');
  });
  it('a CLAUDE.local.md, in the capture directory itself, is not clean', () => {
    expect(unclean(walk({ present: { [`${CAP}/CLAUDE.local.md`]: true } }), 'parents')).toContain('CLAUDE.local.md');
  });
  it('a source at the root is not clean', () => { unclean(walk({ present: { '/.claude': true } }), 'parents'); });
  it('a parent that cannot be read is not clean', () => {
    unclean(walk({ present: { '/srv/CLAUDE.md': 'unreadable' } }), 'parents');
  });
  it('the walk follows the work folder\'s REAL path: a linked work folder walks the target\'s parents', () => {
    const d = unclean(walk({ real: { [P.work]: '/elsewhere/deep/work' }, present: { '/elsewhere/CLAUDE.md': true } }), 'parents');
    expect(d).toContain('CLAUDE.md');
  });
  it('a path that cannot be resolved is not clean', () => {
    unclean(walk({ real: { [P.work]: null } }), 'parents');
    unclean(walk({ real: { [P.dir]: null } }), 'parents');
  });
  it('an empty probe list is not clean, and neither is none', () => {
    unclean(parentsEvidence([]), 'parents');
    unclean(parentsEvidence(null), 'parents');
  });
});

describe('managed-settings', () => {
  const both = (a: boolean | 'unreadable', b: boolean | 'unreadable') => managedSettingsEvidence([
    { path: OWN_LISTS_MANAGED_PATHS[0]!, exists: a }, { path: OWN_LISTS_MANAGED_PATHS[1]!, exists: b },
  ]);
  it('neither path existing is clean', () => { clean(both(false, false), 'managed-settings'); });
  it('either path existing is not clean, a link included (lstat), and the detail names its fixed system path', () => {
    expect(unclean(both(true, false), 'managed-settings')).toContain(OWN_LISTS_MANAGED_PATHS[0]!);
    expect(unclean(both(false, true), 'managed-settings')).toContain(OWN_LISTS_MANAGED_PATHS[1]!);
  });
  it('a path that cannot be read is not clean', () => { unclean(both(false, 'unreadable'), 'managed-settings'); });
  it('a probe list that leaves a managed path out is not clean', () => {
    unclean(managedSettingsEvidence([{ path: OWN_LISTS_MANAGED_PATHS[0]!, exists: false }]), 'managed-settings');
    unclean(managedSettingsEvidence([]), 'managed-settings');
  });
  it('the reader asks the system paths through the seam, not the capture\'s', () => {
    const fs = fakeFs({ ...cleanWorld(), sys: { [OWN_LISTS_MANAGED_PATHS[1]!]: true } });
    expect(unclean(beforeLaunchEvidence(P, fs).find((e) => e.check === 'managed-settings')!, 'managed-settings')).toContain('managed-settings.d');
  });
});

describe('process-argv', () => {
  const EXPECT = ['/srv/box/captures/builds/2.1.100', '--agents', '{"a":{"d":"x"}}', '--tools', 'Read'];
  it('the same words are clean', () => { clean(processArgvEvidence([...EXPECT], EXPECT), 'process-argv'); });
  it('one word different is not clean, and the detail names its index, never its text', () => {
    const got = [...EXPECT]; got[4] = 'Write';
    const d = unclean(processArgvEvidence(got, EXPECT), 'process-argv');
    expect(d).toContain('4');
    expect(d).not.toContain('Write');
  });
  it('a word more, a word less, or none read is not clean', () => {
    unclean(processArgvEvidence([...EXPECT, 'x'], EXPECT), 'process-argv');
    unclean(processArgvEvidence(EXPECT.slice(0, 4), EXPECT), 'process-argv');
    unclean(processArgvEvidence(null, EXPECT), 'process-argv');
  });
});

describe('process-env', () => {
  const COMPOSED: readonly (readonly [string, string])[] = [['PATH', '/usr/bin'], ['LANG', 'C.UTF-8'], ['TERM', 'xterm-256color'], ['HOME', `${CAP}/home`], ['TOKEN_VAR', 'x=y']];
  const lines = (): string[] => COMPOSED.map(([k, v]) => (k === 'TERM' ? 'TERM=tmux-256color' : `${k}=${v}`));
  const with_ = (...extra: string[]): string[] => [...lines(), ...extra];
  it('the composed keys, TERM as tmux set it, are clean', () => { clean(processEnvEvidence(lines(), COMPOSED), 'process-env'); });
  it('plus any subset of the tmux markers is clean, the whole set included', () => {
    clean(processEnvEvidence(with_('TMUX=/x,1,0'), COMPOSED), 'process-env');
    clean(processEnvEvidence(with_(...OWN_LISTS_TMUX_MARKERS.filter((m) => m !== 'TERM').map((m) => `${m}=v`)), COMPOSED), 'process-env');
  });
  it('an extra key is not clean, and the detail names the key, never its value', () => {
    const d = unclean(processEnvEvidence(with_('SECRET_NAME=hunter2'), COMPOSED), 'process-env');
    expect(d).toContain('SECRET_NAME');
    expect(d).not.toContain('hunter2');
  });
  it('a missing composed key is not clean', () => {
    expect(unclean(processEnvEvidence(lines().filter((l) => !l.startsWith('LANG=')), COMPOSED), 'process-env')).toContain('LANG');
  });
  it('a differing value is not clean, and the detail names the key only', () => {
    const d = unclean(processEnvEvidence(lines().map((l) => (l.startsWith('PATH=') ? 'PATH=/evil/bin' : l)), COMPOSED), 'process-env');
    expect(d).toContain('PATH');
    expect(d).not.toContain('/evil/bin');
  });
  it('a value that holds an equals sign is compared whole', () => {
    unclean(processEnvEvidence(lines().map((l) => (l.startsWith('TOKEN_VAR=') ? 'TOKEN_VAR=x' : l)), COMPOSED), 'process-env');
  });
  it('a duplicate key is not clean, whether the values agree or not', () => {
    unclean(processEnvEvidence(with_('LANG=C.UTF-8'), COMPOSED), 'process-env');
    unclean(processEnvEvidence(with_('TMUX=a', 'TMUX=b'), COMPOSED), 'process-env');
  });
  it('TERM missing is not clean, and TERM is the only composed key whose value may differ', () => {
    unclean(processEnvEvidence(lines().filter((l) => !l.startsWith('TERM=')), COMPOSED), 'process-env');
    unclean(processEnvEvidence(lines().map((l) => (l.startsWith('HOME=') ? 'HOME=/other' : l)), COMPOSED), 'process-env');
  });
  it('an entry with no equals sign, or none read, is not clean', () => {
    unclean(processEnvEvidence(with_('JUNK'), COMPOSED), 'process-env');
    unclean(processEnvEvidence(null, COMPOSED), 'process-env');
  });
});

describe('config-after-exit', () => {
  it('a config folder with the build\'s own state and none of the three is clean', () => {
    clean(configAfterExitEvidence([OWN_LISTS_CONFIG_FILE, 'projects', 'todos']), 'config-after-exit');
  });
  it.each(OWN_LISTS_AFTER_EXIT_ENTRIES.map((n) => [n]))('a %s entry is not clean, a file or a folder', (name) => {
    expect(unclean(configAfterExitEvidence([OWN_LISTS_CONFIG_FILE, name!]), 'config-after-exit')).toContain(name!);
  });
  it('absent and unreadable are not clean', () => {
    unclean(configAfterExitEvidence('absent'), 'config-after-exit');
    unclean(configAfterExitEvidence('unreadable'), 'config-after-exit');
  });
  it('the reader asks the config folder through the seam', () => {
    clean(afterExitEvidence(P, fakeFs({ dirs: { [P.config]: ['projects'] } })), 'config-after-exit');
    unclean(afterExitEvidence(P, fakeFs({ dirs: { [P.config]: ['plugins'] } })), 'config-after-exit');
    unclean(afterExitEvidence(P, fakeFs({})), 'config-after-exit');
  });
});

describe('a detail is one short line whatever the names in it hold', () => {
  it('control characters are replaced and a long list is cut to 512 characters', () => {
    const hostile = [`a\nb\u0000c\u001b[31m`, 'x'.repeat(600), ...Array.from({ length: 200 }, (_, i) => `file-${i}`)];
    for (const e of [homeEmptyEvidence(hostile), configOnlyEvidence(hostile), workFolderEvidence(hostile, []), workFolderEvidence([CAPTURE_CD_DIR], hostile), configAfterExitEvidence(['plugins', ...hostile])]) {
      expect(e.clean).toBe(false);
      expect(e.detail!.length).toBeLessThanOrEqual(512);
      expect(CONTROL.test(e.detail!)).toBe(false);
    }
  });
  it('a hostile environment key keeps the line short and plain', () => {
    const e = processEnvEvidence([`BAD\nKEY=1`, ...Array.from({ length: 300 }, (_, i) => `K${i}=v`)], [['PATH', '/usr/bin']]);
    expect(e.clean).toBe(false);
    expect(e.detail!.length).toBeLessThanOrEqual(512);
    expect(CONTROL.test(e.detail!)).toBe(false);
  });
});

describe('the clean world, before the launch', () => {
  it('answers the five checks clean, in the result\'s order', () => {
    const ev = beforeLaunchEvidence(P, fakeFs(cleanWorld()));
    expect(ev.map((e) => e.check)).toEqual(OWN_LISTS_CHECKS.filter((c) => !['process-env', 'process-argv', 'config-after-exit'].includes(c)));
    for (const e of ev) expect(e, e.check).toEqual({ check: e.check, clean: true, detail: null });
  });
  it.each([
    ['home-empty', { dirs: { ...cleanWorld().dirs, [P.home]: ['f'] } }],
    ['config-only', { dirs: { ...cleanWorld().dirs, [P.config]: [OWN_LISTS_CONFIG_FILE, 'settings.json'] } }],
    ['work-folder', { dirs: { ...cleanWorld().dirs, [P.work]: [CAPTURE_CD_DIR, 'x'] } }],
    ['parents', { present: { '/srv/box/captures/CLAUDE.md': true } }],
    ['managed-settings', { sys: { [OWN_LISTS_MANAGED_PATHS[0]!]: true } }],
  ] as [OwnListsCheck, World][])('%s alone unclean leaves the other four clean', (check, over) => {
    const ev = beforeLaunchEvidence(P, fakeFs({ ...cleanWorld(), ...over }));
    for (const e of ev) { if (e.check === check) unclean(e, check); else expect(e.clean, e.check).toBe(true); }
  });
  it('every read failing answers every check not clean', () => {
    const w: World = { dirs: { [P.home]: 'unreadable', [P.config]: 'unreadable', [P.work]: 'unreadable', [P.cdDir]: 'unreadable' }, present: {}, sys: { [OWN_LISTS_MANAGED_PATHS[0]!]: 'unreadable' }, real: { [P.work]: null } };
    const ev = beforeLaunchEvidence(P, fakeFs(w));
    expect(ev).toHaveLength(5);
    for (const e of ev) unclean(e, e.check);
  });
});

describe('the process checks wait for the build\'s exec, bounded, on a virtual clock', () => {
  const BIN = '/srv/box/captures/builds/2.1.100';
  const ARGV = [BIN, '--tools', 'Read'];
  const ENV: readonly (readonly [string, string])[] = [['PATH', '/usr/bin'], ['TERM', 'xterm-256color']];
  const GOODENV = ['PATH=/usr/bin', 'TERM=tmux-256color', 'TMUX=/x'];
  const clock = () => {
    const c = { t: 0, sleeps: 0 };
    // Each sleep yields to the event loop, so a wait that never ends meets the case's own timeout instead of starving it.
    return { c, now: () => c.t, sleep: async (ms: number) => { c.t += ms; c.sleeps++; await new Promise((r) => { setImmediate(r); }); } };
  };
  const seqFs = (argvs: (string[] | null)[], env: string[] | null = GOODENV): OwnListsFs & { reads: number } => {
    let i = 0;
    const base = fakeFs();
    const fs = { ...base, reads: 0, procArgv: () => { fs.reads++; return argvs[Math.min(i++, argvs.length - 1)]!; }, procEnv: () => env };
    return fs;
  };
  it('reads past the env program and an unreadable process to the build\'s own command line, then decides both checks', async () => {
    const { now, sleep } = clock();
    const fs = seqFs([null, ['/usr/bin/env', BIN, '--tools', 'Read'], ARGV]);
    const ev = await processEvidence(1234, ARGV, ENV, fs, { now, sleep, boundMs: 10_000 });
    expect(ev.map((e) => e.check)).toEqual(['process-env', 'process-argv']);
    for (const e of ev) expect(e).toEqual({ check: e.check, clean: true, detail: null });
    expect(fs.reads).toBe(3);
  });
  it('a build whose words differ is judged at once, not waited out', async () => {
    const { c, now, sleep } = clock();
    const ev = await processEvidence(1234, ARGV, ENV, seqFs([[BIN, '--tools', 'Write']]), { now, sleep, boundMs: 10_000 });
    clean(ev[0]!, 'process-env');
    unclean(ev[1]!, 'process-argv');
    expect(c.sleeps).toBe(0);
  });
  it('a build whose environment differs is not clean in the env check only', async () => {
    const { now, sleep } = clock();
    const ev = await processEvidence(1234, ARGV, ENV, seqFs([ARGV], [...GOODENV, 'EXTRA=1']), { now, sleep, boundMs: 10_000 });
    unclean(ev[0]!, 'process-env');
    clean(ev[1]!, 'process-argv');
  });
  it('a process that never leaves the env program ends at the bound, both not clean, and says so', async () => {
    const { c, now, sleep } = clock();
    const ev = await processEvidence(1234, ARGV, ENV, seqFs([['/usr/bin/env', BIN, '--tools', 'Read']]), { now, sleep, boundMs: 1000, stepMs: 20 });
    for (const e of ev) expect(unclean(e, e.check)).toContain('1000');
    expect([c.t, c.sleeps]).toEqual([1000, 50]);
  }, 5000);
  it('a process that is never readable ends at the bound, both not clean', async () => {
    const { now, sleep } = clock();
    const ev = await processEvidence(1234, ARGV, ENV, seqFs([null]), { now, sleep, boundMs: 500 });
    for (const e of ev) unclean(e, e.check);
  }, 5000);
  it('a pid of null answers both not clean, without a read or a wait', async () => {
    const { c, now, sleep } = clock();
    const fs = seqFs([ARGV]);
    const ev = await processEvidence(null, ARGV, ENV, fs, { now, sleep, boundMs: 10_000 });
    for (const e of ev) expect(unclean(e, e.check)).toContain('no process');
    expect([fs.reads, c.sleeps]).toEqual([0, 0]);
  });
  it('an environment that cannot be read, once the build has exec\'d, is not clean', async () => {
    const { now, sleep } = clock();
    const ev = await processEvidence(1234, ARGV, ENV, seqFs([ARGV], null), { now, sleep, boundMs: 10_000 });
    unclean(ev[0]!, 'process-env');
    clean(ev[1]!, 'process-argv');
  });
});

describe('the production seam, on fixture directories', () => {
  const root = mkTmp('ccrc-own-lists-checks-');
  const sys = path.join(root, 'sys');
  mkdirSync(path.join(sys, 'etc', 'claude-code'), { recursive: true });
  mkdirSync(path.join(sys, 'proc', '77'), { recursive: true });
  writeFileSync(path.join(sys, 'proc', '77', 'cmdline'), '/b\0--x\0\0y\0');
  writeFileSync(path.join(sys, 'proc', '77', 'environ'), 'A=1\0B=2=3\0');
  const fs = nodeOwnListsFs(sys);
  const d = path.join(root, 'd');
  mkdirSync(d);
  writeFileSync(path.join(d, 'f'), 'x');
  mkdirSync(path.join(d, 'sub'));
  symlinkSync(d, path.join(root, 'link-to-dir'));
  symlinkSync(path.join(root, 'nowhere'), path.join(root, 'dangling'));
  writeFileSync(path.join(root, 'plain'), 'x');

  it('entries lists a directory, and answers absent, or unreadable for a file or a link to a directory', () => {
    expect([...(fs.entries(d) as string[])].sort()).toEqual(['f', 'sub']);
    expect(fs.entries(path.join(root, 'missing'))).toBe('absent');
    expect(fs.entries(path.join(root, 'plain'))).toBe('unreadable');
    expect(fs.entries(path.join(root, 'link-to-dir'))).toBe('unreadable');
  });
  it('exists has lstat semantics: a dangling link exists, a missing name does not, and a name under a file does not', () => {
    expect(fs.exists(path.join(root, 'dangling'))).toBe(true);
    expect(fs.exists(path.join(root, 'missing'))).toBe(false);
    expect(fs.exists(path.join(root, 'plain', 'under'))).toBe(false);
  });
  it('sysExists reads under the system root, never the real /etc', () => {
    expect(fs.sysExists('/etc/claude-code')).toBe(true);
    expect(fs.sysExists('/etc/claude-code/managed-settings.json')).toBe(false);
    expect(nodeOwnListsFs(path.join(root, 'empty-sys')).sysExists('/etc/claude-code')).toBe(false);
  });
  it('procArgv and procEnv read /proc under the system root, words split on NUL with an empty word kept', () => {
    expect(fs.procArgv(77)).toEqual(['/b', '--x', '', 'y']);
    expect(fs.procEnv(77)).toEqual(['A=1', 'B=2=3']);
    expect(fs.procArgv(78)).toBeNull();
    expect(fs.procEnv(78)).toBeNull();
  });
  it('realpath resolves a link, and answers null for a path that is not there', () => {
    expect(fs.realpath(path.join(root, 'link-to-dir'))).toBe(fs.realpath(d));
    expect(fs.realpath(path.join(root, 'missing'))).toBeNull();
  });
  it('the whole before-launch read over real fixture folders: clean, then a plain file in HOME is not', () => {
    const cap = path.join(root, 'cap');
    const paths = { dir: cap, home: path.join(cap, 'home'), config: path.join(cap, 'config'), work: path.join(cap, 'work'), cdDir: path.join(cap, 'work', CAPTURE_CD_DIR) };
    for (const p of [paths.home, paths.config, paths.cdDir]) mkdirSync(p, { recursive: true });
    writeFileSync(path.join(paths.config, OWN_LISTS_CONFIG_FILE), '{}');
    // The parent walk is faked above the fixture: a real walk would read this machine's own parent chain.
    const seam: OwnListsFs = { ...fs, realpath: (p) => p, exists: () => false };
    for (const e of beforeLaunchEvidence(paths, seam)) expect(e, e.check).toEqual({ check: e.check, clean: true, detail: null });
    writeFileSync(path.join(paths.home, '.bashrc'), '');
    expect(unclean(beforeLaunchEvidence(paths, seam)[0]!, 'home-empty').length).toBeGreaterThan(0);
  });
});

describe('the managed paths are the history sweep\'s (legitimately different: another process)', () => {
  it('OWN_LISTS_MANAGED_PATHS equals ccd/history/sweep.mjs#MANAGED_SETTINGS', () => {
    const text = readFileSync(path.join(HERE, '..', '..', 'ccd', 'history', 'sweep.mjs'), 'utf8');
    const m = /export const MANAGED_SETTINGS = Object\.freeze\(\[([^\]]*)\]\)/.exec(text);
    expect(m, 'MANAGED_SETTINGS not found').not.toBeNull();
    const words = [...m![1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]);
    expect(words.length).toBeGreaterThan(0);
    expect([...OWN_LISTS_MANAGED_PATHS]).toEqual(words);
  });
});
