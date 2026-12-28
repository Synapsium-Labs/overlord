// Kit W25, Task 7: the install record in coord.db (`server/src/kit/kitStore.ts`): the guarded moves, the one transaction of
// `recordInstall` (catalogue row, source row, trust, templates), the boot settle, the reads, and the rule that a session's
// version comes from the catalogue alone.
import { describe, it, expect } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { KIT_INSTALL_TTL_MS } from '../../shared/kitInstall.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { decideKit, mayCarryHook } from '../src/kit/decideKit.js';
import {
  installViewOf, installsView, kitEvents, kitStoreView, markInstall, recordCheck, recordInstall, setLayer, setSourceTrust,
  settleInterruptedInstalls, startInstall,
} from '../src/kit/kitStore.js';
import { checkKitTree } from '../../shared/kitCheck.js';
import { COMMIT, SOURCE, VERSION, checkOf, idOf, openFresh, viewOf } from './kitInstallFixtures.js';

const start = (db: DatabaseSync, n: number, at = 1_000): 'started' | 'busy' => startInstall(db, { id: idOf(n), at, actor: 'actor-a', source: SOURCE });
const view = (db: DatabaseSync, n: number, now = 2_000) => {
  const r = installViewOf(db, idOf(n), now);
  if (r.kind !== 'read' || r.value === null) throw new Error('no install');
  return r.value;
};
/** An install taken to `placing`, with its check read back as the lane reads it. */
function placing(db: DatabaseSync, n: number, check = checkOf()) {
  expect(start(db, n)).toBe('started');
  expect(recordCheck(db, idOf(n), 1_100, { kind: 'checked', check }).ok).toBe(true);
  expect(markInstall(db, idOf(n), ['checked'], 'placing', { revision: 1 }).ok).toBe(true);
  return view(db, n);
}
const placed = (names: string[]) => names.map((name) => ({ name, version: VERSION, outcome: 'staged' }));
const rows = (db: DatabaseSync, sql: string): Record<string, unknown>[] => db.prepare(sql).all();

describe('startInstall and the moves', () => {
  it('starts fetching at revision 0, and refuses busy while one is fetching or placing', () => {
    const db = openFresh();
    expect(start(db, 1)).toBe('started');
    expect(view(db, 1)).toMatchObject({ state: 'fetching', revision: 0, actor: 'actor-a', check: null, sourceTrusted: null, layered: [] });
    expect(start(db, 2)).toBe('busy');
    recordCheck(db, idOf(1), 1_100, { kind: 'refused', refusal: 'not-found', detail: 'no such ref' });
    expect(start(db, 2)).toBe('started');
    db.close();
  });

  it('recordCheck moves only a fetching row, to checked with its check or to refused with its word', () => {
    const db = openFresh();
    start(db, 1);
    expect(recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: checkOf() }).ok).toBe(true);
    expect(view(db, 1)).toMatchObject({ state: 'checked', revision: 1, check: checkOf() });
    expect(recordCheck(db, idOf(1), 1_200, { kind: 'refused', refusal: 'fetch-failed', detail: null })).toEqual({ ok: false, reason: 'not-in-state' });
    expect(recordCheck(db, idOf(9), 1_200, { kind: 'refused', refusal: 'fetch-failed', detail: null })).toEqual({ ok: false, reason: 'absent' });
    db.close();
  });

  it('M2: recordCheck keeps the check\'s own detail on the install, and a check with none reads null', () => {
    const db = openFresh();
    start(db, 1);
    recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: checkOf(), detail: 'A submodule of pkg-a was left out.' });
    expect(view(db, 1)).toMatchObject({ state: 'checked', detail: 'A submodule of pkg-a was left out.' });
    start(db, 2);
    recordCheck(db, idOf(2), 1_100, { kind: 'checked', check: checkOf() });
    expect(view(db, 2).detail).toBeNull();
    db.close();
  });

  it('markInstall is a compare-and-set on state and revision', () => {
    const db = openFresh();
    start(db, 1);
    recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: checkOf() });
    expect(markInstall(db, idOf(1), ['checked'], 'placing', { revision: 0 })).toEqual({ ok: false, reason: 'stale' });
    expect(markInstall(db, idOf(1), ['fetching'], 'placing')).toEqual({ ok: false, reason: 'not-in-state' });
    expect(markInstall(db, idOf(1), ['checked'], 'placing', { revision: 1 }).ok).toBe(true);
    // A second Confirm of the same screen finds it moved: it runs nothing (stale by revision; not-in-state without one).
    expect(markInstall(db, idOf(1), ['checked', 'delivery-failed'], 'placing', { revision: 1 })).toEqual({ ok: false, reason: 'stale' });
    expect(markInstall(db, idOf(1), ['checked', 'delivery-failed'], 'placing')).toEqual({ ok: false, reason: 'not-in-state' });
    expect(markInstall(db, idOf(1), ['placing'], 'delivery-failed', { refusal: 'kit-tar-absent', detail: 'gone' }).ok).toBe(true);
    expect(view(db, 1)).toMatchObject({ state: 'delivery-failed', refusal: 'kit-tar-absent', detail: 'gone', revision: 3 });
    db.close();
  });
});

describe('recordInstall', () => {
  it('writes the catalogue row, an untrusted source row, the templates and the stored state in one go', () => {
    const db = openFresh();
    const v = placing(db, 1, checkOf({ template: true }));
    expect(recordInstall(db, v, placed(['pkg-a@repo-a']), false, 'actor-a', 3_000).ok).toBe(true);
    expect(rows(db, 'SELECT name, version, source, kind, origin FROM kit_packages')).toEqual([
      { name: 'pkg-a@repo-a', version: VERSION, source: 'repo-a', kind: 'claude-code-plugin', origin: 'install' }]);
    expect(rows(db, 'SELECT name, kind, location, trusted, origin FROM kit_sources')).toEqual([
      { name: 'repo-a', kind: 'github', location: 'owner-a/repo-a', trusted: 0, origin: 'install' }]);
    expect(rows(db, 'SELECT name, version, path, text FROM kit_package_templates')).toEqual([
      { name: 'pkg-a@repo-a', version: VERSION, path: 'flows/flow-a.json', text: '{"name":"flow-a"}' }]);
    expect(view(db, 1)).toMatchObject({ state: 'stored', refusal: null, sourceTrusted: false });
    expect(kitEvents(db, 10).filter((e) => e.act === 'trust')).toEqual([]);
    db.close();
  });

  it('one unrelated stored row that no longer parses does not fail a placed delivery: the install records, reading only the facts "seeded" needs', () => {
    const db = openFresh();
    const v = placing(db, 1, checkOf());
    db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('broken', 'no-such-kind', 'x/y', 1, 'seed', 1, 'a')").run();
    expect(recordInstall(db, v, placed(['pkg-a@repo-a']), false, 'actor-a', 3_000)).toEqual({ ok: true });
    expect(rows(db, 'SELECT name FROM kit_packages')).toEqual([{ name: 'pkg-a@repo-a' }]);
    expect(rows(db, 'SELECT state FROM kit_installs')).toEqual([{ state: 'stored' }]);
    db.close();
  });

  it('D-9971: an unseeded store takes no install, and writes nothing, however the row got to placing', () => {
    const db = openFresh({ seeded: false });
    const v = placing(db, 1, checkOf());
    expect(recordInstall(db, v, placed(['pkg-a@repo-a']), false, 'actor-a', 3_000)).toEqual({ ok: false, reason: 'seed-first' });
    expect(rows(db, 'SELECT name FROM kit_packages')).toEqual([]);
    expect(rows(db, 'SELECT name FROM kit_sources')).toEqual([]);
    expect(view(db, 1)).toMatchObject({ state: 'placing' });
    db.close();
  });

  it('with trust on a source row that exists untrusted, sets it trusted with exactly one trust event', () => {
    const db = openFresh();
    const first = placing(db, 1);
    recordInstall(db, first, placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    const v = placing(db, 2);
    expect(recordInstall(db, v, placed(['pkg-a@repo-a']), true, 'actor-b', 4_000).ok).toBe(true);
    expect(rows(db, 'SELECT trusted, origin, changedBy FROM kit_sources')).toEqual([{ trusted: 1, origin: 'operator', changedBy: 'actor-b' }]);
    expect(kitEvents(db, 10).filter((e) => e.act === 'trust')).toHaveLength(1);
    db.close();
  });

  it('without trust it leaves an existing untrusted source untrusted, and a trusted one trusted', () => {
    const db = openFresh();
    recordInstall(db, placing(db, 1), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    recordInstall(db, placing(db, 2), placed(['pkg-a@repo-a']), false, 'actor-a', 4_000);
    expect(rows(db, 'SELECT trusted FROM kit_sources')).toEqual([{ trusted: 0 }]);
    setSourceTrust(db, 'repo-a', true, 'actor-a', 5_000);
    recordInstall(db, placing(db, 3), placed(['pkg-a@repo-a']), false, 'actor-a', 6_000);
    expect(rows(db, 'SELECT trusted FROM kit_sources')).toEqual([{ trusted: 1 }]);
    db.close();
  });

  it('an update at another commit moves the catalogue row and keeps the earlier version\'s templates', () => {
    const db = openFresh();
    recordInstall(db, placing(db, 1, checkOf({ template: true })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    const next = 'd'.repeat(40);
    const check2 = checkOf({ commit: next, template: true });
    const v = placing(db, 2, check2);
    expect(recordInstall(db, v, [{ name: 'pkg-a@repo-a', version: next.slice(0, 12), outcome: 'staged' }], false, 'actor-a', 4_000).ok).toBe(true);
    expect(rows(db, 'SELECT name, version FROM kit_packages')).toEqual([{ name: 'pkg-a@repo-a', version: next.slice(0, 12) }]);
    expect(rows(db, 'SELECT version FROM kit_package_templates ORDER BY version').map((r) => r['version'])).toEqual([next.slice(0, 12), VERSION].sort());
    db.close();
  });

  it('writes nothing when the install is not placing, or the box did not place a checked package', () => {
    const db = openFresh();
    start(db, 1);
    recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: checkOf() });
    expect(recordInstall(db, view(db, 1), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000)).toEqual({ ok: false, reason: 'not-in-state' });
    markInstall(db, idOf(1), ['checked'], 'placing', { revision: 1 });
    expect(() => recordInstall(db, view(db, 1), [], false, 'actor-a', 3_000)).toThrow(/did not place/);
    expect(rows(db, 'SELECT * FROM kit_packages')).toEqual([]);
    expect(rows(db, 'SELECT * FROM kit_sources')).toEqual([]);
    expect(view(db, 1).state).toBe('placing');
    db.close();
  });

  it.each([
    ['another location', 'github', 'owner-b/repo-b'],
    ['another kind', 'git', 'owner-a/repo-a'],
  ])('a source row of the same name at %s gets no packages and no trust: nothing is written (Decision 3, S4)', (_name, kind, location) => {
    const db = openFresh();
    const v = placing(db, 1);
    db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('repo-a', ?, ?, 1, 'seed', 1, 'a')").run(kind, location);
    const events = kitEvents(db, 10).length;
    expect(recordInstall(db, v, placed(['pkg-a@repo-a']), true, 'actor-a', 3_000)).toEqual({ ok: false, reason: 'source-name-taken' });
    expect(rows(db, 'SELECT * FROM kit_packages')).toEqual([]);
    expect(rows(db, 'SELECT * FROM kit_package_templates')).toEqual([]);
    expect(rows(db, 'SELECT kind, location, trusted, origin FROM kit_sources')).toEqual([{ kind, location, trusted: 1, origin: 'seed' }]);
    expect(kitEvents(db, 10)).toHaveLength(events);
    expect(view(db, 1).state).toBe('placing');
    db.close();
  });

  it('a package whose manifest keys the check did not read is stored with unmeasured parts', () => {
    const db = openFresh();
    recordInstall(db, placing(db, 1, checkOf({ unreadKeys: ['x-extra'] })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    expect(rows(db, 'SELECT parts FROM kit_packages')).toEqual([{ parts: '"unmeasured"' }]);
    db.close();
  });
});

describe('a package that runs code is hook-capable to the Overlord\'s rule (A\'s carry, D-9970)', () => {
  it.each([
    ['a language server', { lspServers: ['server-a'] }], ['a monitor', { monitors: ['mon-a'] }], ['a script under bin/', { scripts: ['bin/run-a'] }],
  ])('%s: the catalogue row is unmeasured, which mayCarryHook fails closed on', (_n, parts) => {
    const db = openFresh();
    recordInstall(db, placing(db, 1, checkOf({ parts })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    expect(rows(db, 'SELECT parts FROM kit_packages')).toEqual([{ parts: '"unmeasured"' }]);
    const store = kitStoreView(db);
    expect(store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!)).toBe(true);
    db.close();
  });
  it('D-9974: a package whose only code is a workflows/ script, as the real check lists it, is stored unmeasured', () => {
    const r = checkKitTree(SOURCE, COMMIT, {
      entries: [{ path: '.claude-plugin/plugin.json', kind: 'file', bytes: 20, exec: false, target: null }, { path: 'workflows/w.js', kind: 'file', bytes: 1, exec: false, target: null }],
      texts: new Map([['.claude-plugin/plugin.json', '{"name":"pkg-a"}'], ['workflows/w.js', 'w']]),
    });
    if (!r.ok) throw new Error(`refused: ${r.detail}`);
    const db = openFresh();
    recordInstall(db, placing(db, 1, checkOf({ parts: { scripts: r.packages[0]!.parts.scripts } })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    expect(rows(db, 'SELECT parts FROM kit_packages')).toEqual([{ parts: '"unmeasured"' }]);
    const store = kitStoreView(db);
    expect(store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!)).toBe(true);
    db.close();
  });
  describe('D-9980: an entry at the plugin root the check does not know, as the real check lists it', () => {
    /** The stored catalogue parts of a plugin `pkg-a` whose tree is the manifest and `extra` (a file's text is its content). */
    const storedOf = (extra: Record<string, string>, manifest = '{"name":"pkg-a"}'): { stored: unknown; hookCapable: boolean } => {
      const files: Record<string, string> = { '.claude-plugin/plugin.json': manifest, ...extra };
      const r = checkKitTree(SOURCE, COMMIT, {
        entries: Object.entries(files).map(([p, t]) => ({ path: p, kind: 'file' as const, bytes: t.length, exec: false, target: null })),
        texts: new Map(Object.entries(files)),
      });
      if (!r.ok) throw new Error(`refused: ${r.detail}`);
      const db = openFresh();
      recordInstall(db, placing(db, 1, checkOf({ parts: { ...r.packages[0]!.parts } })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
      const stored = JSON.parse(rows(db, 'SELECT parts FROM kit_packages')[0]!['parts'] as string) as unknown;
      const store = kitStoreView(db);
      const hookCapable = store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!);
      db.close();
      return { stored, hookCapable };
    };
    it.each([
      ['1. a root settings.json holding an agent key and a subagentStatusLine command, beside agents/x.md', {
        'settings.json': '{"agent":"x","subagentStatusLine":{"type":"command","command":"run-a"}}', 'agents/x.md': 'x',
      }],
      ['2. an unknown root folder assets/ with a file in it', { 'assets/logo.png': 'png' }],
      ['3. a root CLAUDE.md', { 'CLAUDE.md': '# c' }],
    ])('%s: stored unmeasured, which mayCarryHook fails closed on', (_n, extra) => {
      expect(storedOf(extra)).toEqual({ stored: 'unmeasured', hookCapable: true });
    });
    it.each([
      ['outputStyles', '{"name":"pkg-a","outputStyles":"./settings.json"}', { 'settings.json': '{"agent":"x"}' }],
      ['themes', '{"name":"pkg-a","themes":"./CLAUDE.md"}', { 'CLAUDE.md': '# c' }],
      ['themes (a case variant)', '{"name":"pkg-a","themes":"./Settings.json"}', { 'Settings.json': '{"agent":"x"}' }],
      ['themes (a Unicode fold, U+017F)', '{"name":"pkg-a","themes":"./\u017Fettings.json"}', { '\u017Fettings.json': '{"agent":"x"}' }],
      ['themes (an NFKC fold, U+FF53 fullwidth s)', '{"name":"pkg-a","themes":"./\uFF53ettings.json"}', { '\uFF53ettings.json': '{"agent":"x"}' }],
    ])('a manifest whose %s names a root file Claude Code loads by name: still stored unmeasured', (_k, manifest, extra) => {
      expect(storedOf(extra, manifest)).toEqual({ stored: 'unmeasured', hookCapable: true });
    });
    it.each([
      ['4. a root README.md and LICENSE', { 'README.md': 'r', LICENSE: 'l' }],
      ['5. flows/ holding one template', { 'flows/flow-a.json': '{"a":1}' }],
    ])('%s: the row stays measured', (_n, extra) => {
      expect(storedOf(extra)).toEqual({ stored: { skills: [], agents: [], mcpServers: [], hookEvents: [] }, hookCapable: false });
    });
  });
  describe('D-9996: a package with an output style, as the real check lists it', () => {
    /** The real check's parts of a plugin `pkg-a` whose tree is the manifest and `extra`, and what the store keeps of them. */
    const storedOf = (extra: Record<string, string>, manifest = '{"name":"pkg-a"}') => {
      const files: Record<string, string> = { '.claude-plugin/plugin.json': manifest, ...extra };
      const r = checkKitTree(SOURCE, COMMIT, {
        entries: Object.entries(files).map(([p, t]) => ({ path: p, kind: 'file' as const, bytes: t.length, exec: false, target: null })),
        texts: new Map(Object.entries(files)),
      });
      if (!r.ok) throw new Error(`refused: ${r.detail}`);
      const checked = r.packages[0]!.parts;
      const db = openFresh();
      recordInstall(db, placing(db, 1, checkOf({ parts: { ...checked } })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
      const stored = JSON.parse(rows(db, 'SELECT parts FROM kit_packages')[0]!['parts'] as string) as unknown;
      const store = kitStoreView(db);
      const hookCapable = store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!);
      db.close();
      return { outputStyles: checked.outputStyles, stored, hookCapable };
    };
    it('1. output-styles/x.md: stored unmeasured, which mayCarryHook fails closed on', () => {
      expect(storedOf({ 'output-styles/x.md': '---\nname: x\n---\nx' })).toEqual({ outputStyles: ['output-styles/'], stored: 'unmeasured', hookCapable: true });
    });
    it('2. an outputStyles key naming another folder, with a file in it: stored unmeasured', () => {
      expect(storedOf({ 'styles/x.md': 'x' }, '{"name":"pkg-a","outputStyles":"./styles"}'))
        .toEqual({ outputStyles: ['styles'], stored: 'unmeasured', hookCapable: true });
    });
    it('3. neither (a themes folder and a skill): the row stays measured', () => {
      expect(storedOf({ 'themes/t.json': '{}', 'skills/s/SKILL.md': '# s' }))
        .toEqual({ outputStyles: [], stored: { skills: ['s'], agents: [], mcpServers: [], hookEvents: [] }, hookCapable: false });
    });
  });
  // D-9997: the box places the files as they are and writes no manifest for a marketplace entry, so a root SKILL.md a skills key
  // or a skills/ folder stands beside is live once placed: its hook reaches the stored row, through the real check.
  describe('D-9997: a root SKILL.md beside a skills key or a skills/ folder, as the real check lists it', () => {
    const HOOKED = '---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n';
    const VIAS = ['a marketplace entry', 'a marketplace entry beside a plugin.json without the key', 'a plugin.json'] as const;
    /** The stored catalogue parts of a plugin `p` whose files are `files` and whose `key` is declared through `via`. */
    const storedVia = (via: typeof VIAS[number], key: Record<string, unknown>, files: Record<string, string>) => {
      const all: Record<string, string> = via === 'a plugin.json'
        ? { '.claude-plugin/plugin.json': JSON.stringify({ name: 'p', ...key }), ...files }
        : {
          '.claude-plugin/marketplace.json': JSON.stringify({ name: 'market-a', plugins: [{ name: 'p', source: './p', ...key }] }),
          ...Object.fromEntries(Object.entries(files).map(([k, v]) => [`p/${k}`, v])),
          ...(via === 'a marketplace entry' ? {} : { 'p/.claude-plugin/plugin.json': '{"name":"p"}' }),
        };
      const source = via === 'a plugin.json' ? SOURCE : { kind: 'marketplace' as const, repo: 'owner-a/market-a', ref: null };
      const r = checkKitTree(source, COMMIT, {
        entries: Object.entries(all).map(([p, t]) => ({ path: p, kind: 'file' as const, bytes: t.length, exec: false, target: null })),
        texts: new Map(Object.entries(all)),
      });
      if (!r.ok) throw new Error(`refused: ${r.detail}`);
      const db = openFresh();
      recordInstall(db, placing(db, 1, checkOf({ parts: { ...r.packages[0]!.parts } })), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
      const stored = JSON.parse(rows(db, 'SELECT parts FROM kit_packages')[0]!['parts'] as string) as unknown;
      const store = kitStoreView(db);
      const hookCapable = store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!);
      db.close();
      return { stored, hookCapable };
    };
    for (const via of VIAS) {
      it.each([
        ['1a. skills naming another folder (the review\'s case)', { skills: './sk' }, { 'sk/a/SKILL.md': '# a', 'SKILL.md': HOOKED }, ['a']],
        ['1b. skills as an empty list', { skills: [] }, { 'SKILL.md': HOOKED }, []],
        ['1c. no skills key, a skills/ folder', {}, { 'skills/b/SKILL.md': '# b', 'SKILL.md': HOOKED }, ['b']],
      ] as [string, Record<string, unknown>, Record<string, string>, string[]][])(`%s, through ${via}: the hook is stored, which mayCarryHook reads`, (_n, key, files, skills) => {
        expect(storedVia(via, key, files)).toEqual({ stored: { skills, agents: [], mcpServers: [], hookEvents: ['Stop'] }, hookCapable: true });
      });
    }
    it('a root skill.md in another case, beside a skills key: an entry the check does not know, so stored unmeasured', () => {
      for (const via of VIAS) expect(storedVia(via, { skills: './sk' }, { 'sk/a/SKILL.md': '# a', 'skill.md': HOOKED }), via).toEqual({ stored: 'unmeasured', hookCapable: true });
    });
  });
  it('a package with none of them stays measured and carries no hook', () => {
    const db = openFresh();
    recordInstall(db, placing(db, 1, checkOf()), placed(['pkg-a@repo-a']), false, 'actor-a', 3_000);
    const store = kitStoreView(db);
    expect(store.kind === 'read' && mayCarryHook(store.value.packages.get('pkg-a@repo-a')!)).toBe(false);
    db.close();
  });
});

describe('settleInterruptedInstalls', () => {
  it('moves a fetching row to refused interrupted and a placing row to delivery-failed interrupted, then the start door is free', () => {
    const db = openFresh();
    start(db, 1);
    expect(settleInterruptedInstalls(db, 5_000)).toBe(1);
    expect(view(db, 1)).toMatchObject({ state: 'refused', refusal: 'interrupted' });
    placing(db, 2);
    expect(settleInterruptedInstalls(db, 5_000)).toBe(1);
    expect(view(db, 2)).toMatchObject({ state: 'delivery-failed', refusal: 'interrupted' });
    expect(start(db, 3)).toBe('started');
    expect(settleInterruptedInstalls(db, 5_000)).toBe(1);
    db.close();
  });
});

describe('installsView', () => {
  it('reads the newest 20, newest first, and an install past its TTL as expired', () => {
    const db = openFresh();
    for (let i = 1; i <= 22; i++) {
      start(db, i, i * 10);
      recordCheck(db, idOf(i), i * 10 + 1, { kind: 'refused', refusal: 'not-found', detail: null });
    }
    const r = installsView(db, 1_000);
    expect(r.kind).toBe('read');
    if (r.kind !== 'read') return;
    expect(r.value).toHaveLength(20);
    expect(r.value[0]!.id).toBe(idOf(22));
    start(db, 30, 100);
    recordCheck(db, idOf(30), 101, { kind: 'checked', check: checkOf() });
    expect(view(db, 30, 100 + KIT_INSTALL_TTL_MS - 1).state).toBe('checked');
    expect(view(db, 30, 100 + KIT_INSTALL_TTL_MS).state).toBe('expired');
    db.close();
  });

  it('carries layered (the install\'s names a layer holds) and sourceTrusted (the stored row)', () => {
    const db = openFresh();
    start(db, 1);
    recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: checkOf() });
    expect(view(db, 1)).toMatchObject({ layered: [], sourceTrusted: null });
    db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('repo-a','github','owner-a/repo-a',1,'seed',1,'a')").run();
    setLayer(db, { scope: 'project', key: 'proj-a', packages: ['pkg-a@repo-a', 'pkg-z@repo-a'] }, 'actor-a', 2_000);
    expect(view(db, 1)).toMatchObject({ layered: ['pkg-a@repo-a'], sourceTrusted: true });
    db.close();
  });

  it('answers unreadable for a stored row that no longer parses, never a shorter list', () => {
    const db = openFresh();
    start(db, 1);
    db.prepare("UPDATE kit_installs SET source = 'not json'").run();
    expect(installsView(db, 2_000).kind).toBe('unreadable');
    db.close();
  });
});

describe('the version a session launches comes from the catalogue alone (Kit W25, Measured)', () => {
  it('decideKit over a store holding v1 and v2 of a package, the row at v1, composes v1; a store-only name is refused unknown-package', () => {
    const db = openFresh();
    recordInstall(db, placing(db, 1), placed(['pkg-a@repo-a']), true, 'actor-a', 3_000);
    // The store directory may hold v2 (a pull places before the record is written), but the row is moved only by a recorded install.
    const store = kitStoreView(db);
    if (store.kind !== 'read') throw new Error('unreadable');
    const layer = { scope: 'role' as const, key: 'worker', packages: ['pkg-a@repo-a'] };
    const d = decideKit({
      role: 'worker', profile: FLEET_ROLES.worker.launchProfile, roleLayer: layer, projectLayer: null, flowPackages: [], store: store.value,
    });
    expect(d.kind).toBe('kit');
    if (d.kind === 'kit') expect(d.kit.entries.find((e) => e.name === 'pkg-a@repo-a')?.version).toBe(VERSION);
    const refused = decideKit({
      role: 'worker', profile: FLEET_ROLES.worker.launchProfile, roleLayer: { ...layer, packages: [`pkg-a@repo-a`, `pkg-b@repo-a`] },
      projectLayer: null, flowPackages: [], store: store.value,
    });
    expect(refused).toMatchObject({ kind: 'refused', refusal: 'unknown-package', packages: ['pkg-b@repo-a'] });
    db.close();
  });
});
