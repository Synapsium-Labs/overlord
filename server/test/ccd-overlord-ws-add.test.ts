// server/test/ccd-overlord-ws-add.test.ts
//
// Overlord wave 373 (ticket `overlord-start-own-repo`; task note `docs/superpowers/programs/overlord/overlord-start-own-repo.md`):
// the Overlord's start, end to end through ccd, in a fixture HOME. The server's create (`overlordBody.ts#create`) composes
// `CCD_ARGV.wsAddNamed` with the profiled route (class, profile, profiledigest, kit) over the `overlord` project that
// `project-add --empty` made, and `ws-add` makes every workspace a linked worktree, whose `.git` is a file. Before this wave the
// launch profile's workspace step (`_profile_workspace`, sandbox A2) refused that ("the workspace is not its own repository"),
// so every start was refused: the A2 suite (`ccd-launch-surface.test.ts`) seeded a workdir that was its own repository and never
// ran `ws-add`. Here the workspace is the one `ws-add` makes: its links are made and excluded by the tree's own `.gitignore`,
// which ignores itself; the parent repository's exclude file and a sibling worktree are untouched; a respawn makes nothing new;
// and the tree stays removable the way every lifecycle verb removes one. Fixture HOMEs only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, ghContainedEnv, makeCcdHarness, WS_ADD_REAL_SPAWN, type CcdHarness } from './ccdWsHelpers.js';
import { DEFAULT_TEST_ROSTER } from './helpers/roster.js';
import { committedDigest } from './sim/launchProfileSets.js';
import { CCD_ARGV, WS_TITLE_CAP, WS_WRAPPER_CAP } from '../src/ccdargv.js';
import { ccdOverlordBody } from '../src/coord/overlordBody.js';
import type { RunCcd } from '../src/coord/ports.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { RouteFields } from '../../shared/api.js';
import type { KitEntry } from '../../shared/kit.js';

const WRAPPER = DEFAULT_TEST_ROSTER.accounts.find((a) => a.homeAble)!.id;
const SLUG = 'a1b2c3d4';
const ID = `overlord-${SLUG}`;
const SKILL = '.claude/skills/ccrc-overlord';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
/** The route the create carries: `profiled` (`overlordStartSteps.ts#createBody`) with the Overlord's kit (Kit W3). */
const ROUTE: RouteFields = {
  class: 'opus', profile: 'overlord', profiledigest: committedDigest('overlord'),
  kit: encodeKitRoute({ mode: 'shadow', role: 'overlord', digest: kitDigestOf([CCRC]), entries: [CCRC] })!,
};

let h: CcdHarness;
beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-overlord-ws-add-');
  // The client a surfaced spawn's door process runs: the spawn refuses without it (`ccd-launch-surface.test.ts`'s fixture).
  fs.mkdirSync(path.join(h.home, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.local', 'bin', 'ccrc-api'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  // The link targets, so a test can see that removing the tree leaves them standing.
  fs.mkdirSync(path.join(h.home, '.cc-sessions', 'overlord-skill'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.cc-sessions', 'overlord-skill', 'SKILL.md'), 'skill\n');
  fs.mkdirSync(path.join(h.home, '.cc-sessions', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'), 'constitution\n');
  // The project, as the create's first step makes it (`overlordBody.ts#ensureProject`).
  expect(h.sh(`cmd_project_add ${CCD_ARGV.projectAddEmpty('overlord').slice(1).join(' ')}`)).toContain('added overlord');
});
afterEach(() => { h.cleanup(); });

const q = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;
const run = (snippet: string): { status: number; out: string } => {
  try {
    const out = execFileSync('bash', ['-c', `source "${CCD}"; exec 2>&1; ${snippet}`],
      { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return { status: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};
/** The server's own argv for the create, run through `cmd_ws_add` with the real spawn (tmux and the units recorded). */
const wsAdd = (slug: string): { status: number; out: string } => {
  const argv = CCD_ARGV.wsAddNamed('overlord', slug, { title: 'Overlord', wrapper: WRAPPER }, ROUTE, null);
  expect(argv[0]).toBe('ws-add');
  return run(`${WS_ADD_REAL_SPAWN} cmd_ws_add ${argv.slice(1).map(q).join(' ')}`);
};
const project = (): string => path.join(h.home, 'projects', 'overlord');
const workdir = (id = ID): string => h.reg(id, 'workdir')!;
const refusals = (): string[] => {
  const log = path.join(h.home, '.cc-sessions', 'swap.log');
  return fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.includes('launch-profile-refused')) : [];
};
const spawnLines = (): string[] => h.calls().filter((c) => c.startsWith('tmux new-session'));
/** What git would show or stage in `wd`: `status`, `status -uall` and an `add -A` dry run, each empty when the tree is clean. */
const status = (wd: string): string[] => [['status', '--porcelain'], ['status', '--porcelain', '--untracked-files=all'], ['add', '-A', '--dry-run']]
  .map((args) => execFileSync('git', ['-C', wd, ...args], { encoding: 'utf8' }));
const CLEAN = ['', '', ''];
/** The parent repository's exclude lines that name a launch-profile entry: ccd must never write one there. */
const parentEntries = (): string[] => {
  const f = path.join(project(), '.git', 'info', 'exclude');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => /CLAUDE|\.claude|\.gitignore/.test(l)) : [];
};

describe('the Overlord start through ws-add (overlord-start-own-repo)', () => {
  it('the create the server composes starts the Overlord in the linked worktree ws-add makes', () => {
    const r = wsAdd(SLUG);
    expect(refusals(), r.out).toStrictEqual([]);
    expect(r.status, r.out).toBe(0);
    expect(spawnLines()).toHaveLength(1);
    const wd = workdir();
    expect(fs.lstatSync(path.join(wd, '.git')).isFile()).toBe(true);
    expect(fs.readlinkSync(path.join(wd, SKILL))).toBe(path.join(h.home, '.cc-sessions', 'overlord-skill'));
    expect(fs.readlinkSync(path.join(wd, 'CLAUDE.md'))).toBe(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'));
  });

  it('the entries are excluded by the tree\'s own .gitignore: the tree reads clean, the parent repository\'s exclude file holds none of them', () => {
    expect(wsAdd(SLUG).status).toBe(0);
    const wd = workdir();
    const lines = fs.readFileSync(path.join(wd, '.gitignore'), 'utf8').split('\n').filter(Boolean);
    expect(lines.slice(1).sort()).toStrictEqual(['/.gitignore', `/${SKILL}`, '/CLAUDE.md'].sort());
    expect(lines[0]).toMatch(/^# ccd: /);
    expect(status(wd)).toStrictEqual(CLEAN);
    expect(parentEntries()).toStrictEqual([]);
  });

  it('a sibling Overlord workspace sees nothing of the first one\'s entries, and starts the same way', () => {
    expect(wsAdd(SLUG).status).toBe(0);
    const other = 'e5f6a7b8';
    const r = wsAdd(other);
    expect(r.status, r.out).toBe(0);
    expect(spawnLines()).toHaveLength(2);
    expect(status(workdir(`overlord-${other}`))).toStrictEqual(CLEAN);
    expect(status(workdir())).toStrictEqual(CLEAN);
    expect(parentEntries()).toStrictEqual([]);
  });

  it('the check every move asks passes on it, and a respawn (renewal, resume) finds its own entries and makes nothing new', () => {
    expect(wsAdd(SLUG).status).toBe(0);
    const wd = workdir();
    const gi = fs.readFileSync(path.join(wd, '.gitignore'), 'utf8');
    const ino = fs.lstatSync(path.join(wd, 'CLAUDE.md')).ino;
    expect(run(`_profile_launch_ok ${ID}; echo "rc=$?"`).out.trim()).toBe('rc=0');
    expect(run(`${WS_ADD_REAL_SPAWN} _spawn_start ${ID} resume`).status).toBe(0);
    expect(fs.readFileSync(path.join(wd, '.gitignore'), 'utf8')).toBe(gi);
    expect(fs.lstatSync(path.join(wd, 'CLAUDE.md')).ino).toBe(ino);
    expect(refusals()).toStrictEqual([]);
  });

  it('the tree stays removable as every lifecycle verb removes one: nothing secret-shaped is ignored, and worktree remove (no --force) takes it and leaves the targets', () => {
    expect(wsAdd(SLUG).status).toBe(0);
    const wd = workdir();
    expect(run(`_ws_collect_ignored ${q(wd)}; echo "rc=$? scanned=$REAP_IGNSCANNED sensitive=\${#REAP_SENSITIVE[@]}"`).out.trim())
      .toBe('rc=0 scanned=1 sensitive=0');
    execFileSync('git', ['-C', project(), 'worktree', 'remove', wd]);
    expect(fs.existsSync(wd)).toBe(false);
    expect(fs.readFileSync(path.join(h.home, '.cc-sessions', 'overlord-skill', 'SKILL.md'), 'utf8')).toBe('skill\n');
    expect(fs.readFileSync(path.join(h.home, '.cc-sessions', 'lib', 'overlord-constitution.md'), 'utf8')).toBe('constitution\n');
  });

  it('a project that tracks a .gitignore is refused, and the body adapter carries ccd\'s words, naming the file and why, into the detail the console shows', async () => {
    const p = project();
    fs.writeFileSync(path.join(p, '.gitignore'), 'node_modules\n');
    execFileSync('git', ['-C', p, 'add', '.gitignore']);
    execFileSync('git', ['-C', p, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'a tracked .gitignore']);
    execFileSync('git', ['-C', p, 'push', '-q', 'origin', 'HEAD']);
    // The server's runner, over the fixture: the create's one call is ws-add, run for real; stdout and stderr kept apart.
    const runCcd: RunCcd = async (argv) => {
      if (argv[0] !== 'ws-add') throw new Error(`unexpected ccd call: ${argv.join(' ')}`);
      const r = spawnSync('bash', ['-c', `source "${CCD}"; ${WS_ADD_REAL_SPAWN} cmd_ws_add ${argv.slice(1).map(q).join(' ')}`],
        { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
      return { ran: true, ok: r.status === 0, stdout: r.stdout, stderr: r.stderr, killed: false, signal: r.signal, exitCode: r.status ?? undefined };
    };
    const body = ccdOverlordBody({
      runCcd, fleetState: () => ({ ccdVerbs: [WS_TITLE_CAP, WS_WRAPPER_CAP] }), projects: async () => ['overlord'],
      rowOf: async (id) => ({ kind: h.reg(id, 'workdir') === null ? 'absent' : 'found' }),
      generationOf: async () => ({ kind: 'absent' }), stop: async () => ({ ok: true, absent: false }), env: {},
    });
    const made = await body.create(SLUG, ID, WRAPPER, ROUTE, null);
    expect(made).toStrictEqual({
      ok: false, created: 'yes',
      detail: `ws-add exited 1: ccd: error: ${ID}: launch profile refused: the workspace's .gitignore is not ccd's: its first line is not ccd's mark`,
    });
    expect(spawnLines()).toStrictEqual([]);
    expect(fs.readFileSync(path.join(workdir(), '.gitignore'), 'utf8')).toBe('node_modules\n');
    expect(fs.existsSync(path.join(workdir(), 'CLAUDE.md'))).toBe(false);
  });
});
