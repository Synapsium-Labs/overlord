import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { SlashCommand } from '../../shared/api.js';
import { BUILTINS, sessionCommands, type LiveStateReader } from '../src/commands.js';
import * as registry from '../src/registry.js';
import * as transcript from '../src/transcript/resolve.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

type Scope = Readonly<{ id: string, configDir: string, workdir: string, uuid: string }>;
type Reader = (scope: Scope) => Promise<SlashCommand[]>;
const menu: (deps: Parameters<typeof sessionCommands>[0], id: string, live: LiveStateReader,
  reader: Reader) => ReturnType<typeof sessionCommands> = sessionCommands;

const uuid = '6'.repeat(36);
const moved = '/project/moved';
const reference: SlashCommand = { name: 'reference', desc: 'Already available', kind: 'skill' };
const skills: SlashCommand[] = [
  { name: 'tools:inspect', desc: 'Inspect changes', kind: 'skill' },
  { name: 'bare', desc: '', kind: 'skill' },
];

afterEach(() => { vi.restoreAllMocks(); });

function fixture(unreadable?: 'workdir' | 'uuid') {
  const home = mkTmp('ccrc-menu-');
  const deps = testDeps(home);
  const reg = deps.cfg.registryDir;
  mkdirSync(reg, { recursive: true });
  function seed(account: string): Scope {
    const wrapper = 'claude-' + account;
    const id = wrapper + '-project';
    const workdir = '/project/' + account;
    const configDir = path.join(home, '.' + wrapper);
    for (const [key, value] of Object.entries({ wrapper, project: 'project', workdir, uuid, started: '1' })) {
      writeFileSync(path.join(reg, id + '.' + key), value);
    }
    const dir = path.join(configDir, 'projects', '-project-moved');
    mkdirSync(dir, { recursive: true });
    const listing = { attachment: { type: 'skill_listing', content: '- reference: Already available' } };
    writeFileSync(path.join(dir, uuid + '.jsonl'), JSON.stringify(listing) + '\n');
    return { id, configDir, workdir, uuid };
  }
  const a = seed('a');
  const b = seed('b');
  const row = vi.spyOn(registry, 'readSessionRecord');
  const resolve = vi.spyOn(transcript, 'resolveTranscript');
  const has = vi.spyOn(deps.tmux, 'hasSession').mockResolvedValue(true);
  const pid = vi.spyOn(deps.tmux, 'panePid').mockResolvedValue(42);
  const live = vi.fn<LiveStateReader>(async () => ({
    pid: 42, sessionId: uuid, cwd: moved, name: null, nameSource: null, status: 'idle',
    statusUpdatedAt: 1, version: null, startedAt: null, waitingFor: null,
  }));
  const probes: string[] = [];
  deps.io = new Proxy(deps.io, {
    get(target, key) {
      const fn = Reflect.get(target, key);
      if (typeof fn !== 'function') return fn;
      return (...args: unknown[]) => {
        const file = args[0];
        if (typeof file === 'string' && file.includes(path.sep + 'projects' + path.sep)) probes.push(file);
        if (unreadable && key === 'readFileMeasured' && file === path.join(reg, a.id + '.' + unreadable)) {
          return Promise.resolve({ ok: false, reason: 'unreadable' });
        }
        return Reflect.apply(fn, target, args);
      };
    },
  });
  const reads = () => ({
    rows: row.mock.calls.map(([, , id]) => id),
    reference: [has, pid, live, resolve].map(spy => spy.mock.calls.length), probes,
  });
  const request = (id: string, reader: Reader) => menu(deps, id, live, reader);
  return { a, b, seed, request, reads, deps, live, resolve, row };
}

const direct = (...rows: string[]) => ({ rows, reference: [0, 0, 0, 0], probes: [] });

it('skips discovery for a vanished row and a found row with an unmapped wrapper', async () => {
  const f = fixture();
  const reader = vi.fn<Reader>(async () => skills);
  const missing = 'claude-a-gone';
  const unmapped = f.seed('unmapped').id;
  for (const id of [missing, unmapped]) {
    expect(await f.request(id, reader)).toEqual({ builtins: BUILTINS, skills: [] });
  }
  expect((await Promise.all(f.row.mock.results.map(r => r.value))).map(r => r.kind)).toEqual(['absent', 'found']);
  expect(reader).not.toHaveBeenCalled();
  expect(f.reads()).toEqual(direct(missing, unmapped));
});

for (const field of ['workdir', 'uuid'] as const) {
  it('preserves a listed but unreadable ' + field + ' on the reference path', async () => {
    const f = fixture(field);
    const answer = await sessionCommands(f.deps, f.a.id, f.live);
    expect(answer).toEqual({ builtins: BUILTINS, skills: field === 'workdir' ? [reference] : [] });
    expect(f.reads().rows).toEqual([f.a.id]);
    expect(f.resolve.mock.calls.map(([, opts]) => opts)).toEqual([{
      dir: moved, configDir: f.a.configDir, registryWorkdir: field === 'workdir' ? '' : f.a.workdir,
      uuid: field === 'uuid' ? '' : uuid,
    }]);
  });
}

it('returns the seven built-ins and the live reference listing for a mapped session', async () => {
  const f = fixture();
  const answer = await sessionCommands(f.deps, f.a.id, f.live);
  expect(answer.builtins.map(c => c.name)).toEqual(['compact', 'effort', 'model', 'clear', 'context', 'cost', 'resume']);
  expect(answer.skills).toEqual([reference]);
  expect(f.reads().rows).toEqual([f.a.id]);
  expect(f.reads().reference).toEqual([1, 1, 1, 1]);
  expect(f.reads().probes.length).toBeGreaterThan(0);
});

// @promise OVD-S194
it.fails('reads once with registry coordinates and preserves plugin and bare skills in order', async () => {
  const f = fixture();
  const calls: Scope[] = [];
  const reader: Reader = async scope => { calls.push(scope); return structuredClone(skills); };
  const answer = await f.request(f.a.id, reader);
  expect({ answer, calls, reads: f.reads() }).toStrictEqual({
    answer: { builtins: BUILTINS, skills }, calls: [f.a], reads: direct(f.a.id),
  });
});

// @promise OVD-S195
it.fails('keeps an empty answer even when a reference listing is available', async () => {
  const f = fixture();
  const calls: Scope[] = [];
  const reader: Reader = async scope => { calls.push(scope); return []; };
  const answer = await f.request(f.a.id, reader);
  expect({ answer, calls, reads: f.reads() }).toStrictEqual({
    answer: { builtins: BUILTINS, skills: [] }, calls: [f.a], reads: direct(f.a.id),
  });
});

// @promise OVD-S196
it.fails('propagates the same reader failure once without trying the reference path', async () => {
  const f = fixture();
  const failed = new Error('reader rejected');
  const succeeded = Symbol('menu returned');
  const calls: Scope[] = [];
  const reader: Reader = async scope => { calls.push(scope); throw failed; };
  const outcome = await f.request(f.a.id, reader).then(() => succeeded, (error: unknown) => error);
  expect(outcome).toBe(failed);
  expect({ calls, reads: f.reads() }).toStrictEqual({ calls: [f.a], reads: direct(f.a.id) });
});

// @promise OVD-S197
it.fails('keeps two overlapping menus separate even when the accounts share a UUID', async () => {
  const f = fixture();
  let signalEntry!: () => void;
  let releaseFirst!: () => void;
  const entered = new Promise<void>(resolve => { signalEntry = resolve; });
  const released = new Promise<void>(resolve => { releaseFirst = resolve; });
  const calls: Scope[] = [];
  const reader: Reader = async scope => {
    calls.push(scope);
    if (scope.configDir === f.a.configDir && calls.length === 1) {
      signalEntry();
      await released;
      return structuredClone(skills.slice(0, 1));
    }
    return structuredClone(skills.slice(1));
  };
  const first = f.request(f.a.id, reader);
  // A host ignoring the reader finishes first. It must fail the assertion without timing out.
  await Promise.race([entered, first]);
  const second = await f.request(f.b.id, reader).finally(releaseFirst);
  const answers = [await first, second];
  expect({ answers, calls, reads: f.reads() }).toStrictEqual({
    answers: [{ builtins: BUILTINS, skills: skills.slice(0, 1) }, { builtins: BUILTINS, skills: skills.slice(1) }],
    calls: [f.a, f.b], reads: direct(f.a.id, f.b.id),
  });
});
