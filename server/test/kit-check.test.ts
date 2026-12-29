// Kit W25, Task 3: the install check (`shared/kitCheck.ts`), one decider over an in-memory tree. One case per rule and one per
// refusal word; every refusal asserts its word and that no `packages` field is answered.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readKitTree } from '../../agent/src/testbox/kitFetch.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import {
  KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES, KIT_TEMPLATE_MAX, KIT_TEMPLATE_MAX_BYTES, checkKitTree, linkTargetRefusal,
  type KitTree, type KitTreeEntry,
} from '../../shared/kitCheck.js';
import { LINK_TARGET_CASES } from './kitLinkTargets.js';
import { KIT_CHECK_LIMITS, isShowableName, readKitCheck, type KitInstallSource } from '../../shared/kitInstall.js';

const COMMIT = 'abcdef0123456789abcdef0123456789abcdef01';
const VERSION = 'abcdef012345';

/** A file is its text (carried in `texts`, bytes = its length), or an object that says otherwise: no text, a size, the exec bit,
 *  or a link target. */
type F = string | { text?: string; bytes?: number; exec?: boolean; link?: string };
function tree(files: Record<string, F>): KitTree {
  const entries: KitTreeEntry[] = [];
  const texts = new Map<string, string>();
  for (const [path, f] of Object.entries(files)) {
    if (typeof f === 'string') {
      entries.push({ path, kind: 'file', bytes: f.length, exec: false, target: null });
      texts.set(path, f);
    } else if (f.link !== undefined) {
      entries.push({ path, kind: 'link', bytes: 0, exec: false, target: f.link });
      if (f.text !== undefined) texts.set(path, f.text);
    } else {
      entries.push({ path, kind: 'file', bytes: f.bytes ?? f.text?.length ?? 0, exec: f.exec === true, target: null });
      if (f.text !== undefined) texts.set(path, f.text);
    }
  }
  return { entries, texts };
}
const json = (v: unknown): string => JSON.stringify(v);

const REPO: KitInstallSource = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };
const MARKET: KitInstallSource = { kind: 'marketplace', repo: 'owner-a/market-a', ref: null };
const marketTree = (plugins: unknown[], extra: Record<string, F> = {}, name = 'market-a'): KitTree =>
  tree({ '.claude-plugin/marketplace.json': json({ name, plugins }), ...extra });

function refused(r: ReturnType<typeof checkKitTree>): { refusal: string; detail: string } {
  if (r.ok) throw new Error(`expected a refusal, read a success: ${JSON.stringify(r)}`);
  expect('packages' in r).toBe(false);
  expect(r.detail.length).toBeGreaterThan(0);
  return r;
}
function accepted(r: ReturnType<typeof checkKitTree>) {
  if (!r.ok) throw new Error(`expected a success, read ${r.refusal}: ${r.detail}`);
  return r;
}

describe('checkKitTree: a plugin repository', () => {
  const pluginTree = (extra: Record<string, F> = {}): KitTree =>
    tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'README.md': 'hello', ...extra });

  it('reads a plugin: name <plugin>@<owner>-<repo> lowercased, version the commit first 12', () => {
    const r = accepted(checkKitTree({ ...REPO, repo: 'Owner-A/Repo-A' }, COMMIT, pluginTree()));
    expect(r.sourceName).toBe('owner-a-repo-a');
    expect(r.detail).toBeNull();
    expect(r.packages).toHaveLength(1);
    expect(r.packages[0]).toMatchObject({ name: 'pkg-a@owner-a-repo-a', plugin: 'pkg-a', version: VERSION, wrapped: false });
    expect(r.packages[0]!.files).toBe(2);
    expect(r.packages[0]!.bytes).toBe(json({ name: 'pkg-a' }).length + 'hello'.length);
    expect(r.packages[0]!.parts).toEqual({ skills: [], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] });
  });

  it('reads the parts by name, sorted', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({
      'skills/zeta/SKILL.md': '# z', 'skills/alpha/SKILL.md': '# a', 'skills/alpha/notes.md': 'n', 'skills/nodoc/readme.md': 'x',
      'agents/b.md': 'b', 'agents/a.md': 'a', 'agents/sub/c.md': 'c', 'commands/run.md': 'r',
    })));
    expect(r.packages[0]!.parts).toMatchObject({ skills: ['alpha', 'zeta'], agents: ['a', 'b'], commands: ['run'] });
  });

  it('lists the hook events of hooks/hooks.json', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({ 'hooks/hooks.json': json({ hooks: { PreToolUse: [], Stop: [] } }) })));
    expect(r.packages[0]!.parts.hookEvents).toEqual(['PreToolUse', 'Stop']);
  });

  it('reads the manifest inline hooks and servers, joined with the files', () => {
    const t = tree({
      '.claude-plugin/plugin.json': json({ name: 'pkg-a', hooks: { SessionStart: [] }, mcpServers: { 'srv-b': {} } }),
      'hooks/hooks.json': json({ hooks: { PreToolUse: [] } }),
      '.mcp.json': json({ mcpServers: { 'srv-a': {} } }),
    });
    const r = accepted(checkKitTree(REPO, COMMIT, t));
    expect(r.packages[0]!.parts.hookEvents).toEqual(['PreToolUse', 'SessionStart']);
    expect(r.packages[0]!.parts.mcpServers).toEqual(['srv-a', 'srv-b']);
  });

  it('lists scripts: the exec bit, and anything under scripts/ or bin/, de-duplicated and sorted', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({
      'run.sh': { text: '#!/bin/sh', exec: true }, 'scripts/x.txt': 'x', 'scripts/y.sh': { text: 'y', exec: true },
      'bin/tool': 'b', 'lib/plain.js': 'p', 'scripts/link': { link: 'x.txt' },
    })));
    expect(r.packages[0]!.parts.scripts).toEqual(['bin/tool', 'run.sh', 'scripts/link', 'scripts/x.txt', 'scripts/y.sh']);
  });

  it('shows flows/*.json as templates, sorted', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({ 'flows/flow-b.json': '{"b":1}', 'flows/flow-a.json': '{"a":1}', 'flows/sub/x.json': '{}', 'flows/note.md': 'n' })));
    expect(r.packages[0]!.templates).toEqual([{ path: 'flows/flow-a.json', text: '{"a":1}' }, { path: 'flows/flow-b.json', text: '{"b":1}' }]);
  });

  it('truncates templates past the count cap and the size cap, and says so in detail', () => {
    const many: Record<string, F> = {};
    for (let i = 0; i < KIT_TEMPLATE_MAX + 2; i++) many[`flows/f${String(i).padStart(2, '0')}.json`] = '{}';
    const a = accepted(checkKitTree(REPO, COMMIT, pluginTree(many)));
    expect(a.packages[0]!.templates).toHaveLength(KIT_TEMPLATE_MAX);
    expect(a.detail).toMatch(/pkg-a@owner-a-repo-a/);
    const big = accepted(checkKitTree(REPO, COMMIT, pluginTree({
      'flows/big.json': 'x'.repeat(KIT_TEMPLATE_MAX_BYTES + 1), 'flows/ok.json': 'x'.repeat(KIT_TEMPLATE_MAX_BYTES),
    })));
    expect(big.packages[0]!.templates.map((t) => t.path)).toEqual(['flows/ok.json']);
    expect(big.detail).not.toBeNull();
  });

  it('takes its template caps from the check reader\'s limits, and measures text in UTF-8 bytes', () => {
    expect(KIT_TEMPLATE_MAX).toBe(KIT_CHECK_LIMITS.templates);
    expect(KIT_TEMPLATE_MAX_BYTES).toBe(KIT_CHECK_LIMITS.templateBytes);
    const half = KIT_TEMPLATE_MAX_BYTES / 2;
    const fits = 'é'.repeat(half); // 65536 bytes in 32768 characters
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({ 'flows/fits.json': fits, 'flows/over.json': `${fits}x` })));
    expect(r.packages[0]!.templates.map((t) => t.path)).toEqual(['flows/fits.json']);
    expect(r.detail).not.toBeNull();
    // what this check shows, the reader accepts
    const listing = `${r.packages[0]!.name}/README.md 5\n`;
    expect(readKitCheck({
      commit: COMMIT, source: { name: r.sourceName, location: 'owner-a/repo-a' }, packages: r.packages,
      tarSha256: 'b'.repeat(64), tarBytes: 1, listing, listingSha256: 'c'.repeat(64),
    })).not.toBeNull();
  });

  it('answers a package the check reader accepts', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, pluginTree({ 'flows/flow-a.json': '{}' })));
    const listing = `${r.packages[0]!.name}/README.md 5\n`;
    const read = readKitCheck({
      commit: COMMIT, source: { name: r.sourceName, location: 'owner-a/repo-a' }, packages: r.packages,
      tarSha256: 'b'.repeat(64), tarBytes: 1, listing, listingSha256: 'c'.repeat(64),
    });
    expect(read).not.toBeNull();
  });

  it('takes the subtree at path', () => {
    const t = tree({
      'pkgs/pkg-b/.claude-plugin/plugin.json': json({ name: 'pkg-b' }), 'pkgs/pkg-b/agents/a.md': 'a', 'pkgs/pkg-b/bin/t': 'b',
      '.claude-plugin/plugin.json': json({ name: 'pkg-root' }), 'big.bin': 'xxxxxxxxxx',
    });
    const r = accepted(checkKitTree({ ...REPO, path: 'pkgs/pkg-b' }, COMMIT, t));
    expect(r.packages).toHaveLength(1);
    expect(r.packages[0]).toMatchObject({ name: 'pkg-b@owner-a-repo-a', files: 3 });
    expect(r.packages[0]!.parts).toMatchObject({ agents: ['a'], scripts: ['bin/t'] });
  });
});

describe('checkKitTree: a plain skill folder (wrapped)', () => {
  const skillTree = (): KitTree => tree({
    'skills/skill-a/SKILL.md': '# skill a', 'skills/skill-a/helper.sh': { text: 'h', exec: true }, 'skills/skill-a/scripts/go.py': 'g',
    'skills/skill-a/ref/notes.md': 'n', 'skills/skill-b/SKILL.md': '# b', 'README.md': 'r',
  });
  it('wraps the skill at path as <skill>@<owner>-<repo> at the commit version', () => {
    const r = accepted(checkKitTree({ ...REPO, path: 'skills/skill-a' }, COMMIT, skillTree()));
    expect(r.sourceName).toBe('owner-a-repo-a');
    expect(r.packages).toHaveLength(1);
    expect(r.packages[0]).toMatchObject({ name: 'skill-a@owner-a-repo-a', plugin: 'skill-a', version: VERSION, wrapped: true, files: 4 });
    expect(r.packages[0]!.parts.skills).toEqual(['skill-a']);
    expect(r.packages[0]!.parts.scripts).toEqual(['skills/skill-a/helper.sh', 'skills/skill-a/scripts/go.py']);
    expect(r.packages[0]!.templates).toEqual([]);
  });
  it('wraps a SKILL.md at the repository root under the repository name, lowercased', () => {
    const r = accepted(checkKitTree({ ...REPO, repo: 'Owner-A/Skill-Z' }, COMMIT, tree({ 'SKILL.md': '# z' })));
    expect(r.packages[0]).toMatchObject({ name: 'skill-z@owner-a-skill-z', wrapped: true });
  });
  it('prefers a plugin manifest over a SKILL.md in the same folder', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, tree({ 'SKILL.md': '# z', '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) })));
    expect(r.packages[0]).toMatchObject({ name: 'pkg-a@owner-a-repo-a', wrapped: false });
  });
});

describe('checkKitTree: marketplaces', () => {
  const twoPlugins = (): KitTree => marketTree(
    [{ name: 'pkg-a', source: './plugins/pkg-a' }, { name: 'pkg-b', source: './plugins/pkg-b' }],
    {
      'plugins/pkg-a/.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'plugins/pkg-a/hooks/hooks.json': json({ hooks: { Stop: [] } }),
      'plugins/pkg-b/agents/helper.md': 'h',
    },
  );
  it('reads a marketplace of two plugins, named by the marketplace name', () => {
    const r = accepted(checkKitTree(MARKET, COMMIT, twoPlugins()));
    expect(r.sourceName).toBe('market-a');
    expect(r.packages.map((p) => p.name)).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
    expect(r.packages.every((p) => p.version === VERSION && !p.wrapped)).toBe(true);
    expect(r.packages[0]!.parts.hookEvents).toEqual(['Stop']);
    expect(r.packages[1]!.parts.agents).toEqual(['helper']);
    expect(r.packages[0]!.files).toBe(2);
  });
  it('reads one plugin of it', () => {
    const r = accepted(checkKitTree({ kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'pkg-b', ref: null }, COMMIT, twoPlugins()));
    expect(r.sourceName).toBe('market-a');
    expect(r.packages.map((p) => p.name)).toEqual(['pkg-b@market-a']);
  });
  it('names a plugin by its entry, and takes a plugin at the repository root', () => {
    const t = marketTree([{ name: 'pkg-a', source: './' }], { '.claude-plugin/plugin.json': json({ name: 'other' }), 'agents/a.md': 'a' });
    const r = accepted(checkKitTree(MARKET, COMMIT, t));
    expect(r.packages.map((p) => p.name)).toEqual(['pkg-a@market-a']);
    expect(r.packages[0]!.parts.agents).toEqual(['a']);
  });
  it('reads the inline servers of an entry that has no plugin manifest', () => {
    const t = marketTree([{ name: 'pkg-a', source: './p', mcpServers: { 'srv-a': {} } }], { 'p/readme.md': 'r' });
    expect(accepted(checkKitTree(MARKET, COMMIT, t)).packages[0]!.parts.mcpServers).toEqual(['srv-a']);
  });
  it('lets a marketplace-plugin install ignore another entry whose files live elsewhere', () => {
    const t = marketTree([{ name: 'pkg-a', source: './p' }, { name: 'pkg-x', source: { source: 'github', repo: 'owner-b/other' } }], { 'p/readme.md': 'r' });
    expect(accepted(checkKitTree({ kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'pkg-a', ref: null }, COMMIT, t)).packages).toHaveLength(1);
  });
});

describe('checkKitTree: every refusal word', () => {
  it('over-size: more than 64 MiB of regular files', () => {
    const r = refused(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'big.bin': { bytes: KIT_INSTALL_MAX_BYTES + 1 } })));
    expect(r.refusal).toBe('over-size');
  });
  it('over-size: more than 2,000 files, links counted; a link adds no bytes', () => {
    const files: Record<string, F> = { '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) };
    for (let i = 0; i < KIT_INSTALL_MAX_FILES - 2; i++) files[`f/${i}`] = '';
    files['l/1'] = { link: 'f/0' };
    expect(accepted(checkKitTree(REPO, COMMIT, tree(files))).packages).toHaveLength(1);
    files['l/2'] = { link: 'f/0' };
    expect(refused(checkKitTree(REPO, COMMIT, tree(files))).refusal).toBe('over-size');
  });
  it('over-size: a wrapped skill counts the manifest the box generates, so a tree of exactly 2,000 files is refused and 1,999 pass', () => {
    const skill = (n: number): KitTree => {
      const files: Record<string, F> = { 'SKILL.md': '# skill a' };
      for (let i = 0; i < n - 1; i++) files[`f/${i}`] = '';
      return tree(files);
    };
    const wrap = { ...REPO, repo: 'Owner-A/Skill-A' };
    expect(accepted(checkKitTree(wrap, COMMIT, skill(KIT_INSTALL_MAX_FILES - 1))).packages[0]!.wrapped).toBe(true);
    expect(refused(checkKitTree(wrap, COMMIT, skill(KIT_INSTALL_MAX_FILES))).refusal).toBe('over-size');
  });
  it('accepts exactly 64 MiB of files, and a link of a huge target adds no bytes', () => {
    const manifest = json({ name: 'pkg-a' });
    const t = tree({ '.claude-plugin/plugin.json': manifest, 'a.bin': { bytes: KIT_INSTALL_MAX_BYTES - manifest.length }, 'l': { link: 'a.bin', bytes: 99 } });
    expect(accepted(checkKitTree(REPO, COMMIT, t)).packages[0]!.bytes).toBe(KIT_INSTALL_MAX_BYTES);
  });
  it('checks the caps before anything else', () => {
    const r = refused(checkKitTree(MARKET, COMMIT, tree({ 'a.bin': { bytes: KIT_INSTALL_MAX_BYTES + 1 } })));
    expect(r.refusal).toBe('over-size');
  });
  it.each([
    ['a repository with neither', REPO, tree({ 'README.md': 'r' })],
    ['a subtree with neither', { ...REPO, path: 'pkgs/pkg-a' }, tree({ 'pkgs/pkg-a/README.md': 'r' })],
    ['a marketplace source with no marketplace.json', MARKET, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) })],
    ['a marketplace that lists no plugin', MARKET, marketTree([])],
  ] as const)('no-manifest: %s', (_n, source, t) => {
    expect(refused(checkKitTree(source, COMMIT, t)).refusal).toBe('no-manifest');
  });
  it.each([
    ['a marketplace.json that is not JSON', MARKET, tree({ '.claude-plugin/marketplace.json': '{nope' })],
    ['a marketplace.json with no plugins list', MARKET, tree({ '.claude-plugin/marketplace.json': json({ name: 'market-a' }) })],
    ['a marketplace.json with no name', MARKET, tree({ '.claude-plugin/marketplace.json': json({ plugins: [] }) })],
    ['an entry with no source', MARKET, marketTree([{ name: 'pkg-a' }])],
    ['an entry with no name', MARKET, marketTree([{ source: './p' }])],
    ['a plugin named twice', MARKET, marketTree([{ name: 'pkg-a', source: './p' }, { name: 'pkg-a', source: './q' }], { 'p/x': 'x', 'q/x': 'x' })],
    ['a marketplace.json whose text the tree does not carry', MARKET, tree({ '.claude-plugin/marketplace.json': { bytes: 10 } })],
    ['a plugin.json that is not JSON', REPO, tree({ '.claude-plugin/plugin.json': 'nope' })],
    ['a plugin.json with no name', REPO, tree({ '.claude-plugin/plugin.json': json({ version: '1' }) })],
    ['a plugin.json that is an array', REPO, tree({ '.claude-plugin/plugin.json': '[]' })],
    ['a plugin.json whose text the tree does not carry', REPO, tree({ '.claude-plugin/plugin.json': { bytes: 10 } })],
    ['a hooks.json that is not an object', REPO, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'hooks/hooks.json': '[]' })],
  ] as const)('manifest-unreadable: %s', (_n, source, t) => {
    expect(refused(checkKitTree(source, COMMIT, t)).refusal).toBe('manifest-unreadable');
  });
  it.each([
    ['an object source', { source: 'github', repo: 'owner-b/other' }],
    ['a URL', 'https://example.com/pkg-a.git'],
    ['a shorthand repository', 'owner-b/other'],
    ['a path out of the repository', './../other'],
    ['a bare relative path', 'plugins/pkg-a'],
    ['an absolute path', '/etc'],
  ])('external-plugin-source: %s', (_n, source) => {
    const r = refused(checkKitTree(MARKET, COMMIT, marketTree([{ name: 'pkg-a', source }])));
    expect(r.refusal).toBe('external-plugin-source');
  });
  it('external-plugin-source: one external entry refuses a whole marketplace', () => {
    const t = marketTree([{ name: 'pkg-a', source: './p' }, { name: 'pkg-x', source: { source: 'url', url: 'https://example.com/x.git' } }], { 'p/x': 'x' });
    expect(refused(checkKitTree(MARKET, COMMIT, t)).refusal).toBe('external-plugin-source');
  });
  it.each([
    ['a marketplace-plugin the marketplace does not list', { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'pkg-z', ref: null } as KitInstallSource, marketTree([{ name: 'pkg-a', source: './p' }], { 'p/x': 'x' })],
    ['a path the repository does not have', { ...REPO, path: 'nope/pkg-a' }, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) })],
    ['a path that names a file', { ...REPO, path: 'README.md' }, tree({ 'README.md': 'r' })],
    ['an entry whose directory the repository does not have', MARKET, marketTree([{ name: 'pkg-a', source: './missing' }])],
  ])('not-found: %s', (_n, source, t) => {
    expect(refused(checkKitTree(source, COMMIT, t)).refusal).toBe('not-found');
  });
  it.each([
    ['an uppercase plugin name', REPO, tree({ '.claude-plugin/plugin.json': json({ name: 'Pkg-A' }) }), COMMIT],
    ['a plugin name holding @', REPO, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg@a' }) }), COMMIT],
    ['a plugin name of 97 characters', REPO, tree({ '.claude-plugin/plugin.json': json({ name: 'a'.repeat(97) }) }), COMMIT],
    ['a plugin name that makes a store name past 96 characters', { ...REPO, repo: `owner-a/${'r'.repeat(30)}` }, tree({ '.claude-plugin/plugin.json': json({ name: 'a'.repeat(64) }) }), COMMIT],
    ['a commit that is no concrete version', REPO, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) }), 'main-branch-x'],
    ['an uppercase skill folder name', { ...REPO, path: 'skills/Skill-A' }, tree({ 'skills/Skill-A/SKILL.md': '#' }), COMMIT],
    ['an entry directory the store cannot name', MARKET, marketTree([{ name: 'pkg-a', source: './a b' }], { 'a b/x': 'x' }), COMMIT],
  ] as const)('unholdable: %s', (_n, source, t, commit) => {
    expect(refused(checkKitTree(source, commit, t)).refusal).toBe('unholdable');
  });
  it('unholdable: a marketplace name holding @ is the @ guard (the store grammar allows @), a leading dot the grammar guard', () => {
    const named = (name: string) => marketTree([{ name: 'pkg-a', source: './p' }], { 'p/x': 'x' }, name);
    const at = refused(checkKitTree(MARKET, COMMIT, named('market@a')));
    expect(at.refusal).toBe('unholdable');
    expect(at.detail).toMatch(/holds an @/);
    const dot = refused(checkKitTree(MARKET, COMMIT, named('.market')));
    expect(dot.refusal).toBe('unholdable');
    expect(dot.detail).toMatch(/outside the store's name rules/);
  });
  it('unholdable: a repository whose owner and name make a source name past the store grammar', () => {
    const source = { ...REPO, repo: `${'o'.repeat(39)}/${'r'.repeat(100)}` };
    expect(refused(checkKitTree(source, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) }))).refusal).toBe('unholdable');
  });
});

// Fix round 1: the confirm screen never shows a package with fewer hooks, servers or scripts than it brings.
describe('checkKitTree: hooks, servers and scripts are never left unshown', () => {
  const manifest = (extra: Record<string, unknown> = {}): string => json({ name: 'pkg-a', ...extra });
  const plugin = (extra: Record<string, F> = {}, m: string = manifest()): KitTree => tree({ '.claude-plugin/plugin.json': m, ...extra });
  const parts = (t: KitTree, source: KitInstallSource = REPO) => accepted(checkKitTree(source, COMMIT, t)).packages[0]!.parts;
  const unreadable = (t: KitTree, source: KitInstallSource = REPO): string => {
    const r = refused(checkKitTree(source, COMMIT, t));
    expect(r.refusal).toBe('manifest-unreadable');
    return r.detail;
  };

  describe('a marketplace entry and its plugin.json (union)', () => {
    it('keeps the entry hooks and servers when the plugin ships a plugin.json with none', () => {
      const t = marketTree([{ name: 'pkg-a', source: './p', hooks: { Stop: [] }, mcpServers: { 'srv-e': {} } }], { 'p/.claude-plugin/plugin.json': json({ name: 'pkg-a' }) });
      const p = parts(t, MARKET);
      expect(p.hookEvents).toEqual(['Stop']);
      expect(p.mcpServers).toEqual(['srv-e']);
    });
    it('takes the union of the entry and the plugin.json', () => {
      const t = marketTree([{ name: 'pkg-a', source: './p', hooks: { Stop: [] }, mcpServers: { 'srv-e': {} } }], {
        'p/.claude-plugin/plugin.json': json({ name: 'pkg-a', hooks: { SessionStart: [] }, mcpServers: { 'srv-m': {} } }),
      });
      const p = parts(t, MARKET);
      expect(p.hookEvents).toEqual(['SessionStart', 'Stop']);
      expect(p.mcpServers).toEqual(['srv-e', 'srv-m']);
    });
    it.each([['an array', '[]'], ['a string', '"x"'], ['null', 'null']])('manifest-unreadable: a marketplace plugin.json that is %s', (_n, text) => {
      unreadable(marketTree([{ name: 'pkg-a', source: './p', hooks: { Stop: [] } }], { 'p/.claude-plugin/plugin.json': text }), MARKET);
    });
  });

  describe('a manifest hooks or mcpServers named by path', () => {
    const hooksFile = json({ hooks: { PreToolUse: [] } });
    const mcpFile = json({ mcpServers: { 'srv-p': {} } });
    it('reads one path, with or without ./', () => {
      expect(parts(plugin({ 'config/h.json': hooksFile }, manifest({ hooks: './config/h.json' }))).hookEvents).toEqual(['PreToolUse']);
      expect(parts(plugin({ 'config/h.json': hooksFile }, manifest({ hooks: 'config/h.json' }))).hookEvents).toEqual(['PreToolUse']);
      expect(parts(plugin({ 'config/m.json': mcpFile }, manifest({ mcpServers: './config/m.json' }))).mcpServers).toEqual(['srv-p']);
    });
    it('reads a list of paths and joins them with the default file', () => {
      const t = plugin({
        'a/h1.json': json({ hooks: { Stop: [] } }), 'a/h2.json': json({ hooks: { SessionEnd: [] } }), 'hooks/hooks.json': json({ hooks: { PreToolUse: [] } }),
      }, manifest({ hooks: ['./a/h1.json', 'a/h2.json'] }));
      expect(parts(t).hookEvents).toEqual(['PreToolUse', 'SessionEnd', 'Stop']);
    });
    it('reads the path an entry names, resolving a . and a .. that stay inside the package', () => {
      expect(parts(plugin({ 'config/h.json': hooksFile }, manifest({ hooks: './x/../config/./h.json' }))).hookEvents).toEqual(['PreToolUse']);
    });
    it.each([
      ['a path that climbs out of the package', manifest({ hooks: '../h.json' }), { 'h.json': hooksFile }],
      ['a path that climbs out after descending', manifest({ hooks: 'a/../../h.json' }), { 'h.json': hooksFile }],
      ['an absolute path', manifest({ hooks: '/etc/h.json' }), {}],
      ['a path with no file', manifest({ hooks: './' }), {}],
      ['a named file the package does not hold', manifest({ hooks: './gone.json' }), {}],
      ['a named file whose text the tree does not carry', manifest({ hooks: './big.json' }), { 'big.json': { bytes: 70000 } }],
      ['a named file that is not JSON', manifest({ hooks: './h.json' }), { 'h.json': '{nope' }],
      ['a named file that is an array', manifest({ hooks: './h.json' }), { 'h.json': '[]' }],
      ['a named file whose hooks is not an object', manifest({ hooks: './h.json' }), { 'h.json': json({ hooks: 5 }) }],
      ['a named file with no hooks key', manifest({ hooks: './h.json' }), { 'h.json': '{}' }],
      ['a flat servers file with a server that is not an object', manifest({ mcpServers: './m.json' }), { 'm.json': json({ 'srv-a': {}, 'srv-b': 'x' }) }],
      ['a servers file whose mcpServers wrapper is not an object', manifest({ mcpServers: './m.json' }), { 'm.json': json({ mcpServers: 5 }) }],
      ['a hooks wrapper with an event beside it', manifest({ hooks: { hooks: { Stop: [] }, Notification: [] } }), {}],
      ['a hooks wrapper whose hooks is not an object', manifest({ hooks: { hooks: [] } }), {}],
      ['a path in a list that climbs out', manifest({ hooks: ['./ok.json', '../h.json'] }), { 'ok.json': hooksFile, 'h.json': hooksFile }],
      ['a list holding a non-path', manifest({ hooks: ['./ok.json', { Stop: [] }] }), { 'ok.json': hooksFile }],
      ['a number for hooks', manifest({ hooks: 5 }), {}],
      ['null for hooks', manifest({ hooks: null }), {}],
      ['a boolean for mcpServers', manifest({ mcpServers: true }), {}],
      ['a hooks object whose event is not a list', manifest({ hooks: { Stop: { run: 'x' } } }), {}],
      ['a servers object whose server is not an object', manifest({ mcpServers: { 'srv-a': 'x' } }), {}],
    ])('manifest-unreadable: %s', (_n, m, extra) => {
      unreadable(plugin(extra as Record<string, F>, m));
    });
    it('manifest-unreadable: a hooks.json and a .mcp.json the tree does not carry, or whose names are in an unread form', () => {
      expect(unreadable(plugin({ 'hooks/hooks.json': { bytes: 70000 } }))).toMatch(/hooks\/hooks\.json could not be read/);
      expect(unreadable(plugin({ '.mcp.json': { bytes: 70000 } }))).toMatch(/\.mcp\.json could not be read/);
      unreadable(plugin({ 'hooks/hooks.json': json({ hooks: { Stop: 'x' } }) }));
      unreadable(plugin({ 'hooks/hooks.json': json({ hooks: 5 }) }));
      unreadable(plugin({ '.mcp.json': json({ mcpServers: { 'srv-a': 1 } }) }));
    });
    // G: the two forms that were over-refused
    it('reads a flat .mcp.json (server names at the top level), and a flat file a manifest names', () => {
      const flat = json({ 'srv-b': { command: 'x' }, 'srv-a': {} });
      expect(parts(plugin({ '.mcp.json': flat })).mcpServers).toEqual(['srv-a', 'srv-b']);
      expect(parts(plugin({ 'cfg/m.json': flat }, manifest({ mcpServers: './cfg/m.json' }))).mcpServers).toEqual(['srv-a', 'srv-b']);
      expect(parts(plugin({ '.mcp.json': json({ mcpServers: { 'srv-w': {} } }) })).mcpServers).toEqual(['srv-w']);
    });
    it('unwraps a manifest hooks that holds the hooks file wrapper', () => {
      expect(parts(plugin({}, manifest({ hooks: { hooks: { Stop: [], SessionEnd: [] } } }))).hookEvents).toEqual(['SessionEnd', 'Stop']);
      expect(parts(plugin({}, manifest({ hooks: { description: 'x', hooks: { Stop: [] } } }))).hookEvents).toEqual(['Stop']);
      expect(parts(plugin({}, manifest({ hooks: { Stop: [] } }))).hookEvents).toEqual(['Stop']);
    });
    // D-9973: a hooks file holds `hooks` and at most a `description`; a `modules` key makes the plugin a mod (JavaScript in every
    // session), which no screen shows, so any other key is refused, the key and the path named
    it.each([
      ['hooks/hooks.json holding modules beside hooks', {}, { 'hooks/hooks.json': json({ hooks: {}, modules: ['./register.js'] }), 'hooks/register.js': 'x' }, 'hooks/hooks.json', 'modules'],
      ['hooks/hooks.json holding modules and a description with no hooks key', {}, { 'hooks/hooks.json': json({ description: 'x', modules: ['./register.js'] }) }, 'hooks/hooks.json', 'modules'],
      ['a manifest-named hooks file holding modules beside hooks', { hooks: './config/h.json' }, { 'config/h.json': json({ hooks: { Stop: [] }, modules: [] }) }, 'config/h.json', 'modules'],
      ['hooks/hooks.json holding any other key', {}, { 'hooks/hooks.json': json({ hooks: {}, widgets: 1 }) }, 'hooks/hooks.json', 'widgets'],
    ] as [string, Record<string, unknown>, Record<string, F>, string, string][])('manifest-unreadable: %s, naming the key and the path', (_n, m, files, path, key) => {
      const d = unreadable(plugin(files, manifest(m)));
      expect(d).toContain(`${path} holds "${key}", a key a hooks file may not carry`);
    });
    it('reads a hooks file with a description beside hooks', () => {
      expect(parts(plugin({ 'hooks/hooks.json': json({ hooks: { Stop: [] }, description: 'x' }) })).hookEvents).toEqual(['Stop']);
      expect(parts(plugin({ 'hooks/hooks.json': json({ hooks: {}, description: 'x' }) })).hookEvents).toEqual([]);
    });
    it('manifest-unreadable: a default hooks file that is a link', () => {
      unreadable(plugin({ 'hooks/hooks.json': { link: '../other.json', text: json({ hooks: { Stop: [] } }) } }));
    });
  });

  describe('frontmatter hooks in SKILL.md and agents/*.md', () => {
    const skillWith = (fm: string): string => `---\nname: skill-a\n${fm}\n---\n# body\n`;
    it('adds the events one level under a top-level hooks:', () => {
      const t = plugin({
        'skills/skill-a/SKILL.md': skillWith('hooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n        - type: command\n  Stop:\n    - hooks: []'),
        'agents/helper.md': '---\r\nname: helper\r\nhooks:\r\n  SubagentStop:\r\n    - x: 1\r\n---\r\nbody',
      });
      expect(parts(t).hookEvents).toEqual(['PreToolUse', 'Stop', 'SubagentStop']);
    });
    it('joins them with the manifest and the hooks file, de-duplicated', () => {
      const t = plugin({
        'hooks/hooks.json': json({ hooks: { Stop: [] } }), 'skills/skill-a/SKILL.md': skillWith('hooks:\n  "Stop":\n    - x: 1\n  Notification: []'),
      });
      expect(parts(t).hookEvents).toEqual(['Notification', 'Stop']);
    });
    it('reads the frontmatter of a wrapped skill', () => {
      const t = tree({ 'skills/skill-a/SKILL.md': skillWith('hooks:\n  PostToolUse:\n    - x: 1') });
      expect(parts(t, { ...REPO, path: 'skills/skill-a' }).hookEvents).toEqual(['PostToolUse']);
    });
    it('ignores a hooks: key that is not top-level, and a hooks: in the body', () => {
      const t = plugin({
        'skills/skill-a/SKILL.md': skillWith('metadata:\n  hooks:\n    Stop: []'),
        'agents/helper.md': '---\nname: helper\n---\nhooks:\n  Stop:\n',
      });
      expect(parts(t).hookEvents).toEqual([]);
    });
    it('does not count a deeper key as an event', () => {
      const t = plugin({ 'skills/skill-a/SKILL.md': skillWith('hooks:\n    Stop:\n      matcher: x\n      hooks: []') });
      expect(parts(t).hookEvents).toEqual(['Stop']);
    });
    it.each([
      ['a hooks: with no child', skillWith('hooks:')],
      ['a hooks: whose children are a list', skillWith('hooks:\n  - Stop')],
      ['a hooks: written inline', skillWith('hooks: {Stop: []}')],
      ['a hooks: with only a comment under it', skillWith('hooks:\n  # none')],
      ['a hooks: written inline beside indented events', skillWith('hooks: {Stop: []}\n  Notification: []')],
      ['a frontmatter that does not close within the text', '---\nname: skill-a\nhooks:\n  Stop:\n'],
    ])('manifest-unreadable: %s', (_n, text) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': text }));
      unreadable(plugin({ 'agents/helper.md': text }));
    });
    it('manifest-unreadable: a SKILL.md or agent whose text is not carried, or that is a link', () => {
      expect(unreadable(plugin({ 'skills/skill-a/SKILL.md': { bytes: 5 } }))).toMatch(/SKILL\.md could not be read/);
      expect(unreadable(plugin({ 'agents/helper.md': { bytes: 5 } }))).toMatch(/helper\.md could not be read/);
    });
    it.each([
      ['a double-quoted key', '"hooks":\n  Stop:\n    - x: 1'],
      ['a single-quoted key', "'hooks':\n  Stop:\n    - x: 1"],
      ['a plain key with spaces before the colon', 'hooks  :\n  Stop:\n    - x: 1'],
      ['a quoted key with a space before the colon', '"hooks" :\n  Stop:\n    - x: 1'],
    ])('reads the events under %s', (_n, fm) => {
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm) })).hookEvents).toEqual(['Stop']);
      expect(parts(plugin({ 'agents/helper.md': skillWith(fm) })).hookEvents).toEqual(['Stop']);
    });
    it('reads clean a line that merely mentions the word hooks in its value', () => {
      const fm = 'description: writes git hooks\nargument-hint: "hooks: none"\nallowed-tools: Bash';
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm), 'agents/helper.md': skillWith(fm) })).hookEvents).toEqual([]);
    });
    // (b): YAML spellings this check does not parse are refused, so no hook hides behind one. Measured red as a group.
    it.each([
      ['an explicit key', '? hooks\n: {Stop: []}'],
      ['an indented explicit key', 'hooks:\n  Stop: []\n  ? Notification\n  : []'],
      ['a merge key', '<<: *base\nhooks:\n  Stop: []'],
      ['an indented merge key', 'meta:\n  <<: *base'],
      ['a double-quoted merge key', '"<<":\n  hooks:\n    Stop: []'],
      ['a single-quoted merge key', "'<<':\n  hooks:\n    Stop: []"],
      ['an indented double-quoted merge key', 'meta:\n  "<<": *base'],
      ['an indented single-quoted merge key', "meta:\n  '<<': *base"],
      ['an anchor as the key', '&k hooks:\n  Stop: []'],
      ['an alias as the key', '*k :\n  Stop: []'],
      ['a tag before the key', '!!map hooks:\n  Stop: []'],
      ['an indented tag', 'hooks:\n  Stop: []\n  !!str Notification: []'],
      ['a top-level flow mapping', '{hooks: {Stop: []}}'],
      ['a top-level flow sequence', '[hooks, Stop]'],
      ['an unquoted hooks key after other words', 'x hooks:\n  Stop: []'],
      ['a quoted hooks key with a suffix', '"hooks" x:\n  Stop: []'],
    ])('manifest-unreadable: frontmatter with %s', (_n, fm) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm) }));
      unreadable(plugin({ 'agents/helper.md': skillWith(fm) }));
      unreadable(tree({ 'SKILL.md': skillWith(fm) }), { ...REPO, path: null });
    });
    // (c)
    it('manifest-unreadable: a frontmatter that never closes, whether or not the text mentions hooks', () => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '---\nname: skill-a\ndescription: runs the hooks\n' }));
      unreadable(plugin({ 'agents/helper.md': '---\nname: helper\ndescription: a long one\n' }));
      // padding past the carried 4 KiB must not hide a hook
      unreadable(plugin({ 'skills/skill-a/SKILL.md': `---\nname: skill-a\ndescription: ${'x'.repeat(4000)}` }));
      // a text with no frontmatter at all is fine
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': '# no frontmatter', 'agents/helper.md': 'plain' })).hookEvents).toEqual([]);
    });
    // D-9954 (fix round 6, H): the box carries the first 4 KiB of a `.md`, so when the file is longer than the text carried, a
    // close on the last carried line may be the head of a longer line (`---xyz`): it counts as not closed.
    const HEAD = '---\nname: skill-a\nhooks:\n  Stop:\n    - x: 1\ndescription: ';
    const cutAtClose = (tail: string): string => `${HEAD}${'x'.repeat(4096 - HEAD.length - tail.length)}${tail}`;
    it('manifest-unreadable: a 4096-character text ending in \\n--- whose file is longer (the reviewer\'s shape)', () => {
      const text = cutAtClose('\n---');
      expect(text.length).toBe(4096);
      expect(unreadable(plugin({ 'skills/skill-a/SKILL.md': { text, bytes: 4300 } }))).toMatch(/does not close within the text carried/);
    });
    it('still reads that text when the file is no longer than the text carried (control)', () => {
      const text = cutAtClose('\n---');
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': { text, bytes: text.length } })).hookEvents).toEqual(['Stop']);
      // A close a line break follows in the carried text is a whole line, however long the file.
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': { text: cutAtClose('\n---\n'), bytes: 4300 } })).hookEvents).toEqual(['Stop']);
    });
    it.each([
      ['an agent', (f: F) => plugin({ 'agents/helper.md': f }), REPO],
      ['a command', (f: F) => plugin({ 'commands/run.md': f }), REPO],
      ['a nested skill', (f: F) => plugin({ 'skills/cat/skill-b/SKILL.md': f }), REPO],
      ['a skill at a path the skills key names', (f: F) => plugin({ 'extra/s1/SKILL.md': f }, manifest({ skills: './extra' })), REPO],
      ['an agent at a path the agents key names', (f: F) => plugin({ 'team/lead.md': f }, manifest({ agents: './team' })), REPO],
      ['a command at a path the commands key names', (f: F) => plugin({ 'cmds/go.md': f }, manifest({ commands: './cmds' })), REPO],
      ['a root SKILL.md', (f: F) => plugin({ 'SKILL.md': f }), REPO],
      ['a wrapped skill (buildWrapped)', (f: F) => tree({ 'skills/skill-a/SKILL.md': f }), { ...REPO, path: 'skills/skill-a' }],
    ] as [string, (f: F) => KitTree, KitInstallSource][])('the same rule on %s: refused when cut at the close, read when whole', (_n, at, source) => {
      const text = cutAtClose('\n---');
      expect(unreadable(at({ text, bytes: 4300 }), source)).toMatch(/does not close within the text carried/);
      expect(parts(at({ text, bytes: text.length }), source).hookEvents).toEqual(['Stop']);
    });
    it('counts the carried text in UTF-8 bytes, the byte-order mark included, and a U+FFFD as one byte (fail closed)', () => {
      // A two-byte character and a leading mark: whole when the file holds exactly those bytes.
      const wide = `\uFEFF${cutAtClose('é\n---')}`;
      expect(parts(plugin({ 'agents/helper.md': { text: wide, bytes: Buffer.byteLength(wide, 'utf8') } })).hookEvents).toEqual(['Stop']);
      expect(unreadable(plugin({ 'agents/helper.md': { text: wide, bytes: Buffer.byteLength(wide, 'utf8') + 1 } }))).toMatch(/does not close/);
      // A U+FFFD is what the box's decoder writes for a sequence the cut split or an invalid byte (one byte or more), so it counts
      // as one: two of them and a file one byte longer than the text's length is cut, though their three-byte count would cover it.
      const replaced = cutAtClose('\uFFFD\uFFFD\n---');
      expect(Buffer.byteLength(replaced, 'utf8')).toBeGreaterThan(replaced.length + 1);
      expect(unreadable(plugin({ 'agents/helper.md': { text: replaced, bytes: replaced.length + 1 } }))).toMatch(/does not close/);
      expect(parts(plugin({ 'agents/helper.md': { text: replaced, bytes: replaced.length } })).hookEvents).toEqual(['Stop']);
    });
    it('counts a lone surrogate as one byte, so a text holding two is cut when the file is one byte longer than that count', () => {
      // Each would be three bytes as a code point; counted so, the two would cover a file the text does not reach.
      const lone = cutAtClose('\uDC00\uD800\n---');   // a low then a high surrogate: two lone ones, no pair
      expect([...lone].length).toBe(lone.length);
      expect(unreadable(plugin({ 'agents/helper.md': { text: lone, bytes: lone.length + 1 } }))).toMatch(/does not close/);
      expect(parts(plugin({ 'agents/helper.md': { text: lone, bytes: lone.length } })).hookEvents).toEqual(['Stop']);
    });
    // D-9954 (fix round 7, F1): the box decodes a carrier's head as UTF-8, so a carrier in UTF-16 reads as NUL-separated text whose
    // `---` does not match. It is refused, never skipped as having no frontmatter.
    const HOOKED = skillWith('hooks:\n  Stop:\n    - x: 1');
    const utf16le = Buffer.from(HOOKED, 'utf16le');
    const ENCODED: [string, Buffer][] = [
      ['UTF-16 LE with a byte-order mark', Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le])],
      ['UTF-16 LE with no mark', utf16le],
      ['UTF-16 BE with no mark', Buffer.from(utf16le).swap16()],
    ];
    it.each(ENCODED.flatMap(([enc, buf]) => [
      [`a skill in ${enc}`, buf, (f: F) => plugin({ 'skills/skill-a/SKILL.md': f }), REPO],
      [`an agent in ${enc}`, buf, (f: F) => plugin({ 'agents/helper.md': f }), REPO],
      [`a command in ${enc}`, buf, (f: F) => plugin({ 'commands/run.md': f }), REPO],
      [`a wrapped skill (buildWrapped) in ${enc}`, buf, (f: F) => tree({ 'skills/skill-a/SKILL.md': f }), { ...REPO, path: 'skills/skill-a' }],
    ]) as [string, Buffer, (f: F) => KitTree, KitInstallSource][])('manifest-unreadable: %s, as the box decodes it', (_n, buf, at, source) => {
      const text = buf.toString('utf8');
      expect(text.startsWith('---')).toBe(false);
      expect(unreadable(at({ text, bytes: buf.length }), source)).toMatch(/holds a NUL, so it is not UTF-8 text this check reads/);
    });
    it('still reads a UTF-8 carrier that starts with the byte-order mark, and skips a clean one with no frontmatter', () => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        const marked = `\uFEFF${HOOKED}`;
        expect(parts(plugin({ [path]: { text: marked, bytes: Buffer.byteLength(marked, 'utf8') } })).hookEvents).toEqual(['Stop']);
        expect(parts(plugin({ [path]: '# a title\nplain words, no frontmatter\n' })).hookEvents).toEqual([]);
      }
    });
    // D-9954 (fix round 7, the re-review's N1): blank filler before a frontmatter is refused by the looser-reader rule, but filler
    // that runs past the 4 KiB cut leaves no frontmatter in the carried text for that rule to see. A cut text holding nothing but
    // blank text is refused, never skipped. `carried` cuts the file's bytes as the box does and decodes them as UTF-8.
    const carried = (file: string): F => ({ text: Buffer.from(file, 'utf8').subarray(0, 4096).toString('utf8'), bytes: Buffer.byteLength(file, 'utf8') });
    const FILLERS: [string, string][] = [
      ['4100 line breaks', '\n'.repeat(4100)],
      ['4100 spaces', ' '.repeat(4100)],
      ['1400 byte-order marks, the cut splitting one', '\uFEFF'.repeat(1400)],
      ['a space and 2100 no-break spaces, the cut splitting one', ` ${'\u00A0'.repeat(2100)}`],
      ['4094 line breaks, the cut leaving the head of the ---', '\n'.repeat(4094)],
      ['4091 line breaks and a --- with a space, the cut splitting the no-break space after it', `${'\n'.repeat(4091)}--- \u00A0\n`],
    ];
    it.each(FILLERS.flatMap(([fill, f]) => [
      [`a skill after ${fill}`, f, (x: F) => plugin({ 'skills/skill-a/SKILL.md': x }), REPO],
      [`an agent after ${fill}`, f, (x: F) => plugin({ 'agents/helper.md': x }), REPO],
      [`a command after ${fill}`, f, (x: F) => plugin({ 'commands/run.md': x }), REPO],
      [`a wrapped skill (buildWrapped) after ${fill}`, f, (x: F) => tree({ 'skills/skill-a/SKILL.md': x }), { ...REPO, path: 'skills/skill-a' }],
    ]) as [string, string, (f: F) => KitTree, KitInstallSource][])('manifest-unreadable: %s, run past the cut', (_n, fill, at, source) => {
      const f = carried(`${fill}${HOOKED}`);
      expect(typeof f !== 'string' && (f.bytes ?? 0) > 4096).toBe(true);
      expect(unreadable(at(f), source)).toMatch(ONE_LINE_AT_MOST);
    });
    const ONE_LINE_AT_MOST = /holds only blank text, or one line among it, within the text carried, and the file may run on past it/;
    it('still skips a cut text that holds two lines after its filler, and a whole file of blank text or of one line (controls)', () => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(parts(plugin({ [path]: carried(`${'\n'.repeat(10)}a\n${'a'.repeat(5000)}`) })).hookEvents).toEqual([]);
        for (const whole of ['\n'.repeat(100), `\n\n${'a'.repeat(3000)}`, 'a\n\n']) expect(parts(plugin({ [path]: whole })).hookEvents).toEqual([]);
      }
    });
    it.each([
      ['a line that runs past the cut', `${'\n'.repeat(10)}${'a'.repeat(5000)}`],
      ['the head of a line', `${'\n'.repeat(4095)}}\nx\n`],
      ['a line, then blanks past the cut', `a${'\n'.repeat(5000)}x\n`],
      ['a line, then blanks past the cut, which splits one', `a\n${' '.repeat(4093)}\u3000x\n`],
    ])('manifest-unreadable: a cut text that holds %s and nothing else', (_n, file) => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) expect(unreadable(plugin({ [path]: carried(file) }))).toMatch(ONE_LINE_AT_MOST);
    });
    // C: the whitelist
    it.each([
      ['an escaped quoted key', '"h\\u006foks":\n  Stop: []'],
      ['a doubled-quote key', "'ho''oks':\n  Stop: []"],
      ['a quoted key with a backslash', '"a\\"b": 1'],
      ['a list item at column 0', '- hooks\n- Stop'],
      ['a plain key with a space in it', 'allowed tools: Bash'],
      ['a plain scalar continued at column 0', 'description: one\ntwo three'],
      ['a document marker inside', 'name: skill-a\n--- x'],
    ])('manifest-unreadable: frontmatter with %s (not a key the whitelist reads)', (_n, fm) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm) }));
      unreadable(plugin({ 'commands/run.md': skillWith(fm) }));
    });
    it('manifest-unreadable: a uniformly indented mapping, which would hide hooks:', () => {
      const indented = '---\n  name: skill-a\n  hooks:\n    Stop:\n      - x: 1\n---\n';
      unreadable(plugin({ 'skills/skill-a/SKILL.md': indented }));
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '---\n# a comment\n\n  name: skill-a\n---\n' }));
      unreadable(plugin({ 'agents/helper.md': '---\n\ttabbed: 1\n---\n' }));
    });
    // D-9954 (fix round 8, review 6489's I1, I1b, M10): a line led by whitespace other than spaces is indented to this check's
    // `trimStart` but may be a top-level key to a loader that reads a tab (or a no-break space) otherwise, so a `hooks:` led by one
    // after another key was neither refused nor read. Every frontmatter line whose leading whitespace is not spaces is refused.
    const LED_HOOKS = (lead: string): string => `description: d\n${lead}hooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: echo hi`;
    it.each([
      ['a tab-led hooks: after another key (the reviewer\'s I1)', LED_HOOKS('\t')],
      ['a space-then-tab-led hooks: after another key', LED_HOOKS(' \t')],
      ['a no-break-space-led hooks: after another key (M10)', LED_HOOKS('\u00A0')],
      ['an ideographic-space-led hooks: after another key (M10)', LED_HOOKS('\u3000')],
      ['an em-space-led hooks: after another key', LED_HOOKS('\u2003')],
      ['a form-feed-led hooks: after another key', LED_HOOKS('\f')],
      ['a mark-led hooks: after another key (M10)', LED_HOOKS('\uFEFF')],
      ['a space-then-tab event under hooks: (I1b)', 'hooks:\n  PreToolUse:\n    - x: 1\n  \tStop:\n    - x: 1'],
    ])('manifest-unreadable: a frontmatter with %s', (_n, fm) => {
      const text = skillWith(fm);
      for (const [at, source] of [
        [(f: F) => plugin({ 'skills/skill-a/SKILL.md': f }), REPO],
        [(f: F) => plugin({ 'agents/helper.md': f }), REPO],
        [(f: F) => tree({ 'skills/skill-a/SKILL.md': f }), { ...REPO, path: 'skills/skill-a' }],
      ] as [(f: F) => KitTree, KitInstallSource][]) {
        expect(unreadable(at(text), source)).toMatch(/has a line indented with something other than spaces/);
      }
    });
    // D-9954 (fix round 8, M-hostile3): the close is the first line whose `trimEnd` is `---`, but a loader whose close allows only
    // spaces and tabs after it reads on, so a quoted scalar continued past `---` then a no-break space could hide a `hooks:`.
    it.each([
      ['a no-break space', '\u00A0'],
      ['an em space', '\u2003'],
      ['a mark', '\uFEFF'],
    ])('manifest-unreadable: a closing --- followed by %s', (_n, ws) => {
      const text = `---\nname: skill-a\ndescription: "a\n---${ws}\nb"\nhooks:\n  Stop:\n    - x: 1\n---\n`;
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(unreadable(plugin({ [path]: text }))).toMatch(/closes on a --- line with whitespace after it this check does not read/);
      }
    });
    it('still reads a space-indented hooks block, a frontmatter with no indented lines, and a close with spaces, a tab or a CR after it', () => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(parts(plugin({ [path]: skillWith(LED_HOOKS('')) })).hookEvents).toEqual(['Stop']);
        expect(parts(plugin({ [path]: skillWith('description: d\nmodel: x') })).hookEvents).toEqual([]);
        expect(parts(plugin({ [path]: '---\nname: skill-a\nhooks:\n  Stop:\n    - x: 1\n--- \t\r\nbody\n' })).hookEvents).toEqual(['Stop']);
      }
    });
    it('reads clean: a description that mentions hooks, comments, blank lines and quoted benign keys', () => {
      const fm = '# a comment\n\ndescription: writes git hooks\n"allowed-tools": Bash\n\'argument-hint\': "[hooks]"\nmetadata.v1: x\nlong: >\n  hooks: not a key here\n    deeper: 1';
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm), 'agents/helper.md': skillWith(fm), 'commands/run.md': skillWith(fm) })).hookEvents).toEqual([]);
    });
    // D: every carrier
    it.each([
      ['a nested skill', 'skills/cat/skill-b/SKILL.md'],
      ['a skill at the top of skills/', 'skills/SKILL.md'],
      ['a command', 'commands/run.md'],
      ['a nested command', 'commands/team/run.md'],
      ['a nested agent', 'agents/team/lead.md'],
    ])('reads the frontmatter hooks of %s', (_n, path) => {
      expect(parts(plugin({ [path]: skillWith('hooks:\n  PostToolUse:\n    - x: 1') })).hookEvents).toEqual(['PostToolUse']);
    });
    it('manifest-unreadable: a nested carrier with no text carried, and a nested one with an unread form', () => {
      for (const path of ['skills/cat/skill-b/SKILL.md', 'commands/team/run.md', 'agents/team/lead.md']) {
        unreadable(plugin({ [path]: { bytes: 5 } }));
        unreadable(plugin({ [path]: skillWith('hooks: {Stop: []}') }));
      }
    });
    // Round 3, 1 and 2: line breaks and the byte-order mark
    it.each([
      ['a lone CR before hooks', '---\nname: x\rhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['a lone CR hiding a key', '---\nname: x\ndescription: a\r? hooks\n---\n'],
      ['a lone CR ending the opening line', '---\rname: x\rhooks:\r  Stop:\r    - x: 1\r---\r'],
      ['a lone CR in the body', '---\nname: x\n---\nbody\rmore\n'],
      ['a NEL', '---\nname: x\u0085hooks:\n---\n'],
      ['a line separator', '---\nname: x\u2028hooks:\n---\n'],
      ['a paragraph separator', '---\nname: x\u2029hooks:\n---\n'],
    ])('manifest-unreadable: a text with %s', (_n, text) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': text }));
      unreadable(plugin({ 'agents/helper.md': text }));
      unreadable(plugin({ 'commands/run.md': text }));
    });
    it('still reads CRLF text, and a CR inside a CRLF pair', () => {
      const text = '---\r\nname: x\r\nhooks:\r\n  Stop:\r\n    - x: 1\r\n---\r\nbody\r\n';
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': text })).hookEvents).toEqual(['Stop']);
    });
    it('reads a text that starts with a byte-order mark as if the mark were absent', () => {
      const fm = skillWith('hooks:\n  Stop:\n    - x: 1');
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': `\uFEFF${fm}`, 'agents/helper.md': `\uFEFF${fm}` })).hookEvents).toEqual(['Stop']);
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '\uFEFF---\nname: x\nhooks:\n  Stop:\n' }));
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '\uFEFF---\n  name: x\n---\n' }));
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': '\uFEFF# no frontmatter' })).hookEvents).toEqual([]);
    });

    // Round 4, 2: something before the `---` line
    it.each([
      ['a double byte-order mark', '\uFEFF\uFEFF---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['a leading newline', '\n---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['leading blank lines', '\n\n\n---\nname: x\n---\n'],
      ['leading spaces', '  ---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['a leading no-break space', '\u00A0---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['a leading tab and a CRLF', '\t---\r\nname: x\r\n---\r\n'],
      // Fix round 7: the line after the filler is judged as line 1 is, by `trimEnd`, so whitespace after its `---` hides nothing.
      ['leading blank lines and a no-break space after the ---', '\n\n---\u00A0\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\n'],
      ['a leading newline and an em space and a CR after the ---', '\n---\u2003\r\nname: x\r\nhooks:\r\n  Stop:\r\n    - x: 1\r\n---\r\n'],
    ])('manifest-unreadable: a frontmatter with %s before it', (_n, text) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': text }));
      unreadable(plugin({ 'agents/helper.md': text }));
      unreadable(plugin({ 'commands/run.md': text }));
      unreadable(tree({ 'SKILL.md': text }), { ...REPO, path: null });
    });
    it('does not refuse a text that has no frontmatter, a thematic break later on, or a --- that is not a line', () => {
      for (const text of ['# title\n\n---\n\nbody', '\n\nsome prose\n---\n', '----\n', '\u00A0-- x\n', '']) {
        expect(parts(plugin({ 'skills/skill-a/SKILL.md': text })).hookEvents).toEqual([]);
      }
    });

    // A first line that looks like the start of a frontmatter this check does not read (kit-check-opening-line-1). Each opener stands on
    // line 1, after what the rule above looks past, and where the 4 KiB cut falls in it or right after it.
    const HOOKS_BLOCK = 'hooks:\n  Stop:\n    - x: 1\n';
    const JSON_HOOKS = '"hooks": {"Stop": []}\n';
    const OPENERS: [string, string, string][] = [
      ...['yaml', ' yaml', 'YAML', '\tyml', 'json', ' yaml2', ' x-y', ' x.y', ' 2', '# c', ' # c', ' yaml # c', 'name: x', ' name: x', ' {', ' !t', ' ---', '\u001c', '\u200b']
        .map((w): [string, string, string] => [`three dashes and ${JSON.stringify(w)}`, `---${w}`, `${HOOKS_BLOCK}---\n`]),
      ['three dashes and a language a reader may run', '---js', '{ a: 1 }\n---\n'],
      ['three dashes and the long name of that language', '---javascript', '{ a: 1 }\n---\n'],
      ['three dashes and prose', '--- not a fence', `${HOOKS_BLOCK}---\n`],
      ['four dashes', '----', `${HOOKS_BLOCK}---\n`],
      ['six dashes and a blank', '------ ', `${HOOKS_BLOCK}------\n`],
      ['plus signs', '+++', '[hooks]\nStop = []\n+++\n'],
      ['four plus signs and a blank', '++++ ', '[hooks]\nStop = []\n++++\n'],
      ['plus signs and a comment', '+++ # c', '[hooks]\nStop = []\n+++\n'],
      ['semicolons', ';;;', `${JSON_HOOKS};;;\n`],
      ['a yaml word between equals signs', '= yaml =', `${HOOKS_BLOCK}= yaml =\n`],
      ['a toml word between equals signs', '= TOML =', '[hooks]\nStop = []\n= toml =\n'],
      ['a json word between equals signs', '= json = ', `{${JSON_HOOKS}}\n= json =\n`],
      ['a lone brace', '{', `${JSON_HOOKS}}\n`],
      ['a brace and a blank', '{ ', `${JSON_HOOKS}}\n`],
      ['a brace and a quoted name', '{"a": 1,', `${JSON_HOOKS}}\n`],
      ['a brace, a blank and a quoted name', '{\t"hooks": {"Stop": []}}', 'body\n'],
    ];
    const LOOKS_LIKE = /starts with a line that looks like the start of a frontmatter this check does not read/;
    const FILLER: [string, string][] = [['alone', ''], ['after a mark', '\uFEFF'], ['after blank lines', '\n \n\n'], ['after two marks and a blank', '\uFEFF\uFEFF '], ['after a separator control', '\u001f\n']];
    it.each(OPENERS.flatMap(([n, opener, rest]) => FILLER.map(([at, f]): [string, string] => [`${n}, ${at}`, `${f}${opener}\n${rest}body\n`])))(
      'manifest-unreadable: a file that opens with %s', (_n, text) => {
        for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) expect(unreadable(plugin({ [path]: text }))).toMatch(LOOKS_LIKE);
        expect(unreadable(tree({ 'SKILL.md': text }), { ...REPO, path: null })).toMatch(LOOKS_LIKE);
        expect(unreadable(plugin({ 'agents/helper.md': text.replaceAll('\n', '\r\n') }))).toMatch(LOOKS_LIKE);
      });
    it('manifest-unreadable: a plain --- that a separator control comes before', () => {
      for (const f of ['\u001c', '\u001d\n', ' \u001e', '\u001f']) expect(unreadable(plugin({ 'agents/helper.md': `${f}---\n${HOOKS_BLOCK}---\n` }))).toMatch(/holds a frontmatter that something comes before/);
    });
    it.each(OPENERS)('manifest-unreadable: a file that opens with %s, wherever the 4 KiB cut falls in that line or after it', (_n, opener, rest) => {
      const bytes = Buffer.byteLength(opener, 'utf8');
      for (let kept = 1; kept <= bytes; kept += 1) unreadable(plugin({ 'agents/helper.md': carried(`${'\n'.repeat(4096 - kept)}${opener}\n${rest}`) }));
      // blanks after the opener up to the cut, which splits the last of them
      unreadable(plugin({ 'agents/helper.md': carried(`${opener}${' '.repeat(4095 - bytes)}\u3000\n${rest}`) }));
    });
    it('refuses a rule of dashes with a line after it or cut short of its file, and takes one that is all the file holds', () => {
      const at = (text: string, extra = 0) => plugin({ 'agents/helper.md': { text, bytes: Buffer.byteLength(text, 'utf8') + extra } });
      for (const line of ['----', '------- ', '\n----']) {
        expect(unreadable(at(`${line}\nrule\n`))).toMatch(LOOKS_LIKE);
        for (const rest of ['', '\n', '\r\n', '\n \n\t\n']) {
          expect(parts(at(`${line}${rest}`)).hookEvents).toEqual([]);
          expect(unreadable(at(`${line}${rest}`, 1))).toMatch(ONE_LINE_AT_MOST);
        }
      }
    });
    it('manifest-unreadable: a file that holds two lines of dashes and nothing else', () => {
      for (const text of ['----\n----', '----\n----\n', '\n---- \r\n\n----\r\n']) expect(unreadable(plugin({ 'agents/helper.md': text }))).toMatch(LOOKS_LIKE);
    });
    it('manifest-unreadable: a whole file of one line with a U+FFFD in it, which reads as cut', () => {
      for (const text of ['some \uFFFD prose\n', '\n\nsome prose\uFFFD', 'some prose\n\uFFFD']) expect(unreadable(plugin({ 'agents/helper.md': carried(text) }))).toMatch(ONE_LINE_AT_MOST);
    });
    it.each(['--- not a fence', '---x---', '---hooks: Stop---', '---hooks: {Stop: []}---', '---{"hooks": {"Stop": []}}---', '+++', ';;;', '= yaml =', '= toml =', '= json =', '{', '{"a": 1}'])(
      'manifest-unreadable: a file whose only line is %s', (line) => {
        for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
          for (const text of [line, `${line}\n`, `\n${line}\r\n\n`]) expect(unreadable(plugin({ [path]: text }))).toMatch(LOOKS_LIKE);
        }
      });

    // What the text of a file with no frontmatter says decides, not only how it starts: one that may name hooks is refused.
    const NAMES_HOOKS = /has no frontmatter this check reads, and its text may name hooks/;
    const refusesNamed = (text: string): void => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) expect(unreadable(plugin({ [path]: text }))).toMatch(NAMES_HOOKS);
      expect(unreadable(tree({ 'SKILL.md': text }), { ...REPO, path: null })).toMatch(NAMES_HOOKS);
      expect(unreadable(plugin({ 'agents/helper.md': text.replaceAll('\n', '\r\n') }))).toMatch(NAMES_HOOKS);
      expect(unreadable(plugin({ 'agents/helper.md': carried(`${text}\n${'a'.repeat(5000)}`) }))).toMatch(NAMES_HOOKS);
    };
    it.each([
      ['starts with a closing brace', `}\n${JSON_HOOKS}}\nbody\n`],
      ['starts with a comment mark and dashes', `<!---\n${HOOKS_BLOCK}--->\n`],
      ['starts with a hash and dashes', '#---\n# hooks:\n#   Stop: 1\n#---\n'],
      ['starts with a title, a hash and dashes', '# title\n#---\n# hooks:\n#   Stop: 1\n#---\n'],
      ['starts with slashes and dashes', '//---\n// hooks:\n//   Stop: 1\n//---\n'],
      ['starts with a slash, a star and dashes', `/*---\n${HOOKS_BLOCK}---*/\n`],
      ['starts with a comment of several lines', `<!--\nname: x\n${HOOKS_BLOCK}-->\nbody\n`],
      ['starts with a comment of one line', '<!-- hooks: {Stop: []} -->\nbody\n'],
      ['starts with three braces', `{{{\n${JSON_HOOKS}}}}\nbody\n`],
      ['starts with a key', `${HOOKS_BLOCK}---\nbody\n`],
      ['starts with a quoted key', `${JSON_HOOKS};;;\nbody\n`],
      ['starts with a plain key and value', 'hooks: Stop\n\nbody\n'],
      ['starts with a hash, a plus sign and a key', '#+hooks: Stop\nbody\n'],
      ['has a key in its body', '# no frontmatter\nhooks:\n  Stop:\n'],
      ['has a table header', '# t\n[hooks]\n'],
      ['has a dotted name', '# t\na.hooks.b = 1\n'],
      ['has the name of an alias', '# t\n*hooks : x\n'],
      ['has the word in prose', '# t\n\nThis one writes git hooks.\n'],
      ['has the word in capitals', '# t\nHOOKS\n'],
      ['has the word with a letter that lowers to k', '# t\nhoo\u212As\n'],
      ['has the word with a letter that uppers to S', '# t\nhook\u017F\n'],
    ])('manifest-unreadable: a file with no frontmatter that %s and names hooks', (_n, text) => { refusesNamed(text); });
    it.each([
      ['the first letter', '"\\x68ooks"'], ['the second letter', '"h\\u006foks"'], ['the third letter', '"ho\\U0000006Fks"'], ['the fourth letter', '"hoo\\x6bs"'], ['the last letter', '"hook\\u0073"'],
      ['a capital H', '"\\x48ooks"'], ['a capital O', '"h\\x4Foks"'], ['a capital K', '"hoo\\x4Bs"'], ['a capital S', '"hook\\x53"'], ['a letter after a capital', '"HO\\x6fks"'],
      ['a letter that lowers to k', '"hoo\\u212As"'], ['a letter that uppers to S', '"hook\\U0000017f"'],
      ['a line break', '"ho\\\n  oks"'], ['a line break first', '"\\\n  h\\x6foks"'],
    ])('manifest-unreadable: a file with no frontmatter that has a quoted name with %s escaped', (_n, name) => { refusesNamed(`# t\n${name}: 1\n`); });
    it.each([['a tag', '!!str a: 1'], ['a tag that starts with an escape', '!!%73tr a: 1'], ['a tag in its long form', '!<tag:yaml.org,2002:str> a: 1'], ['a tag directive', '%TAG !e! tag:a.example,2000:']])(
      'manifest-unreadable: a file with no frontmatter that has %s', (_n, line) => { refusesNamed(`# t\n${line}\n`); });
    it.each([
      ['a heading and prose', '# A title\n\nYou read one file, then say what it does.\n'],
      ['a comment and a heading', '<!-- a:b begin 0.1.0 -->\n# A title\n'],
      ['longer words that hold it', '# t\nhook, hooked, webhooks, hooks_dir, unhooks\n'],
      ['quoted escapes of other letters', '# t\n"\\x1b[0m" "\\u2014" "\\x61" "\\x6e" "\\u0168" "\\U0001F600"\n'],
      ['an escape after other letters, or with no quote', '# t\n"a\\x68" "shoo\\x6bs" h\\x6foks\n'],
      ['a line that ends in a backslash', '# t\nrun "a" \\\n  b\n'],
      ['exclamation marks', '# t\n![an image](a.png) Stop! Now!! [ "$a" != b ] !important\n'],
      ['percent signs', '# t\n100% of it, %TAGS, %d\n'],
    ])('still takes a file with no frontmatter that has %s, cut or not', (_n, text) => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(parts(plugin({ [path]: text })).hookEvents).toEqual([]);
        expect(parts(plugin({ [path]: carried(`${text}${'a'.repeat(5000)}`) })).hookEvents).toEqual([]);
      }
    });
    it('still reads a file whose frontmatter it reads and whose body names hooks', () => {
      for (const body of [HOOKS_BLOCK, '"h\\x6foks": 1\n', '# git hooks\n']) expect(parts(plugin({ 'agents/helper.md': `---\nname: x\n---\n${body}` })).hookEvents).toEqual([]);
    });
    it.each([['a space', ' '], ['a tab', '\t'], ['two spaces and a Windows line ending', '  \r'], ['a no-break space', '\u00A0'], ['a mark', '\uFEFF']])(
      'manifest-unreadable: an opening --- followed by %s, and the refusal says what to do', (_n, blank) => {
        for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
          for (const f of ['', '\uFEFF']) expect(unreadable(plugin({ [path]: `${f}---${blank}\nname: x\n---\nbody\n` }))).toMatch(/has a blank after its ---: remove what comes after the dashes/);
        }
      });
    it('still reads an opening --- with a Windows line ending after it', () => {
      for (const f of ['', '\uFEFF']) expect(parts(plugin({ 'agents/helper.md': `${f}---\r\nname: x\n${HOOKS_BLOCK}---\n` })).hookEvents).toEqual(['Stop']);
    });
    it.each([
      ['two dashes', '--\nx\n'], ['two plus signs', '++\nx\n'], ['two semicolons', ';;\nx\n'], ['spaced dashes', '- - -\nx\n'], ['a list item', '- x\n- y\n'],
      ['a braced word', '{name}, do x\n'], ['two braces', '{{ x }}\ny\n'], ['an equals sign', '= a title =\nx\n'], ['an equals underline', '===\nx\n'],
      ['stars', '***\nx\n'], ['a code fence', '```yaml\nx: 1\n```\n'], ['a comment', '<!-- c -->\nx\n'], ['a word before a fence', 'x ---yaml\ny\n'], ['a fence on line 2', '# x\n+++\ny\n'],
    ])('still takes a file that opens with %s for one with no frontmatter, cut or not', (_n, text) => {
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(parts(plugin({ [path]: text })).hookEvents).toEqual([]);
        expect(parts(plugin({ [path]: carried(`\n${text}${'a'.repeat(5000)}`) })).hookEvents).toEqual([]);
      }
    });

    // A loader may take the close of a frontmatter that holds nothing for part of its text, and read on past it
    it.each([
      ['no line', '---\n---\nhooks:\n  Stop:\n    - x: 1\n---\nbody'],
      ['only blank lines', '---\n\n  \n---\nhooks:\n  Stop:\n    - x: 1\n---\nbody'],
      ['only a comment', '---\n# c\n---\nbody'],
      ['only comments and blank lines', '---\n\n  # c: d\n#\n---\nbody'],
    ])('manifest-unreadable: a frontmatter that holds %s', (_n, text) => {
      expect(unreadable(plugin({ 'skills/skill-a/SKILL.md': text }))).toMatch(/holds no text before its close/);
      expect(unreadable(plugin({ 'agents/helper.md': text }))).toMatch(/holds no text before its close/);
    });
    it('still reads a frontmatter that holds comments and one key', () => {
      for (const fm of ['# c\nname: x', 'name: x\n# c', '# c\nname: x # d\n\n  # e']) {
        expect(parts(plugin({ 'agents/helper.md': `---\n${fm}\n---\n` })).hookEvents).toEqual([]);
        expect(parts(plugin({ 'agents/helper.md': `---\n${fm}\n${HOOKS_BLOCK}---\n` })).hookEvents).toEqual(['Stop']);
      }
    });

    it('still reads a frontmatter whose first and last lines are blank', () => {
      for (const blank of ['', '  ']) expect(parts(plugin({ 'agents/helper.md': `---\n${blank}\nname: x\nhooks:\n  Stop:\n    - x: 1\n${blank}\n---\n` })).hookEvents).toEqual(['Stop']);
    });

    // Round 4, 6: a 4 KiB cut can split a CRLF pair, so one `\r` at the very end of the text is not a lone CR
    it('does not take a CR at the very end of the text for a lone CR, and still refuses one earlier', () => {
      const closed = '---\nname: x\nhooks:\n  Stop:\n    - x: 1\n---\nbody\r';
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': closed })).hookEvents).toEqual(['Stop']);
      // The cut lands right after the CR of the closing line's CRLF.
      expect(parts(plugin({ 'agents/helper.md': '---\r\nname: x\r\nhooks:\r\n  Stop:\r\n    - x: 1\r\n---\r' })).hookEvents).toEqual(['Stop']);
      expect(parts(plugin({ 'agents/helper.md': '# no frontmatter\r' })).hookEvents).toEqual([]);
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '---\nname: x\rhooks:\n  Stop:\n---\nbody\r' }));
      unreadable(plugin({ 'skills/skill-a/SKILL.md': '---\nname: x\n---\nbody\r\r' }));
    });

    // Round 3, 3: the hooks block's child lines, and anchors, aliases, tags and flow openers at any indent
    it.each([
      ['an anchor as a child key', 'hooks:\n  Stop: []\n  &a Notification: []'],
      ['an alias as a child key', 'hooks:\n  Stop: []\n  *a : []'],
      ['a flow mapping as a child', 'hooks:\n  Stop: []\n  {Notification: []}'],
      ['a flow sequence as a child', 'hooks:\n  Stop: []\n  [Notification]'],
      ['an escaped quoted child key', 'hooks:\n  Stop: []\n  "Notif\\u0069cation": []'],
      ['a doubled-quote child key', "hooks:\n  Stop: []\n  'No''tify': []"],
      ['a list item at the child indent', 'hooks:\n  Stop: []\n  - Notification'],
      ['a child key with a space', 'hooks:\n  Stop: []\n  Not ification: []'],
      ['an empty quoted child key', "hooks:\n  Stop: []\n  '': []"],
      ['a child indented less than the first', 'hooks:\n    Stop: []\n  Notification: []'],
      ['an anchor deep in the block', 'hooks:\n  Stop:\n    &a x'],
      ['an alias deep in the block', 'hooks:\n  Stop:\n    *a'],
      ['a tag deep in a value', 'meta:\n  note: x\n    !!str y'],
      ['a flow opener indented under another key', 'meta:\n  [a, b]'],
      ['a flow mapping indented under another key', 'meta:\n  {a: 1}'],
      ['an inline anchor on the hooks line', 'hooks: &a\n  Stop: []'],
      ['an inline tag on the hooks line', 'hooks: !!map\n  Stop: []'],
      ['an inline flow value on the hooks line', 'hooks: {}'],
      ['an inline block scalar on the hooks line', 'hooks: |\n  Stop: []'],
      ['an inline scalar on the hooks line', 'hooks: none\n  Stop: []'],
      // Text after a closed value, and an open value that continues without indentation or never closes (kit-check-open-values-1)
      ...([
        ['a double-quoted value', '"x"', '"x', 'y"'], ['a single-quoted value', "'x'", "'x", "y'"],
        ['a flow sequence', '[x]', '[x,', 'y]'], ['a flow mapping', '{x: 1}', '{x: 1,', 'y: 1}'],
      ] as const).flatMap(([n, one, from, to]): [string, string][] => [
        [`a key after ${n}`, `a: ${one} hooks:\n  Stop: []`],
        [`a key after ${n} of two lines`, `a: ${from}\n  ${to} hooks:\n  Stop: []`],
        [`a merge key after ${n}`, `a: ${one} <<: *b`],
        [`a merge key after ${n} of two lines`, `a: ${from}\n  ${to} <<: *b`],
        [`a key after ${n} in a list item`, `a:\n  - ${one} b: 1`],
        [`a key after ${n} in a column-0 list item`, `a:\n- ${one} b: 1`],
        [`a key after ${n} with an anchor`, `a: &c ${one} hooks:\n  Stop: []`],
        [`a key after ${n} with a tag`, `a: !t ${one} hooks:\n  Stop: []`],
        [`an event after ${n}`, `hooks:\n  Stop: ${one} Notification: []`],
        [`an event after ${n} of two lines`, `hooks:\n  Stop: ${from}\n    ${to} Notification: []`],
        [`${n} continued at column 0`, `a: ${from}\nb: ${to}`],
        [`${n} continued at column 0 before a later event`, `hooks:\n  Stop:\n    - m: ${from}\nk: ${to}\n  Notification: []`],
        [`${n} continued at column 0 before a later event with an escaped name`, `hooks:\n  Stop:\n    - m: ${from}\nk: ${to}\n  "Notif\\u0069cation": []`],
        [`${n} continued at the indent of its own line`, `hooks:\n  Stop: ${from}\n  k: ${to}`],
        [`${n} still open at the end`, `a: ${from}\n  b`],
      ]),
      ['a key after a quoted value at the start of a line', 'a:\n  "x" hooks:\n    Stop: []'],
      ['a comment with no space before it after a quoted value', 'a: "x"# c'],
      ['a key after a quoted value that a # line closes', 'a: "x\n  # y" b:\n  c: "'],
      ['a key after a quoted value with a blank line in it', 'a: "x\n\n  y" hooks:\n  Stop: []'],
      ['a # line at column 0 inside a quoted value', 'a: "x\n# y"\nb: 1'],
      ['a key after a flow sequence with a comment line in it', 'a: [x\n  # ]\n  ] hooks:\n  Stop: []'],
      ['a key after a double-quoted value with an escaped quote', 'a: "x\\" y" hooks:\n  Stop: []'],
      ['a key after a double-quoted value that ends in a backslash', 'a: "x\\\\" hooks: "y"\nb: 1'],
      ['a key after a single-quoted value with a doubled quote', "a: 'x'' y' hooks:\n  Stop: []"],
      ['a key after a nested flow value', 'a: [x, {y: [z]}] hooks:\n  Stop: []'],
      ['a key after a flow value whose quotes hold its brackets', 'a: ["]", \'}\'] hooks:\n  Stop: []'],
      ['a flow value closed by the other bracket', 'a: [x}\nb: [y]'],
      ['a quoted value after an anchor and a tag, continued at column 0', 'a: &c !t "x\nb: y"'],
      ['a quoted value after a quoted key, continued at column 0', '"a": "x\nb: y"'],
      ['a key after a quoted value that follows a block scalar', 'a: |\n  x\nb: "x" hooks:\n  Stop: []'],
      ['a key after a quoted value beside a block scalar in a list item', 'a:\n  - k: |\n      x\n    j: "x" b: 1'],
      ['a second colon after a quoted value', 'a: "x": 1'],
      ['a key after a tag with a comma in it', 'a: !<x,y> "x" hooks:\n  Stop: []'],
      ['a colon and a quote where a flow item starts', 'a: [:"x] hooks: [y"]\nb: 1'],
      ['two quoted items with no comma', 'a: ["x" "y"]'],
      ...[['a colon', ':"x]', 'y"]'], ['a question mark', '?"x]', 'y"]'], ['an anchor', '&c "x]', 'y"]'], ['a tag', '!!str "x]', 'y"]'], ['a # after a comma', 'x,#]', 'y]']]
        .map(([n, from, to]): [string, string] => [`a flow item that starts with ${n}, before a later event`, `hooks:\n  Stop: [${from}\nk: ${to}\n  Notification: []`]),
      ['a key after an alias', 'a: *b hooks:\n  Stop: []'],
      ['a merge key after an alias', 'a: *b <<: *b'],
      ['an event after an alias', 'hooks:\n  Stop: *b Notification: []'],
      ['a key after an alias in a list item', 'a:\n  - *b c: 1'],
      ['an explicit key after a key', 'a: ? hooks'],
      ['an explicit key after an event', 'hooks:\n  Stop: ? Notification'],
      ['an explicit key after an alias', 'a: *b ? hooks'],
      ['an explicit key in a list item', 'a:\n  - ? b'],
      ['a second colon after a key', 'a: : x'],
      // No value and no flow item has an anchor or a tag
      ...[['an anchor', '&c'], ['a tag', '!t'], ['a tag of the core schema', '!!str']].flatMap(([n, m]): [string, string][] => [
        [`${n} before a plain value`, `a: ${m} x`], [`${n} before a quoted value`, `a: ${m} "x"`], [`${n} with its value on the next line`, `a: ${m}\n  k: 1`],
        [`${n} in a list item`, `a:\n  - ${m} x`], [`${n} after a key in a list item`, `a:\n  - k: ${m} x`],
        [`${n} in a flow sequence`, `a: [x, ${m} y]`], [`${n} in a flow mapping`, `a: {x: ${m} y}`],
      ]),
      ['an alias beside its anchor', 'a: &c x\nb: *c'],
      // A value that starts with a star is read only when the rest of its line, a comment included, holds no colon and no question mark,
      // or when only a comment follows a first word that holds neither
      ['a star value whose first word ends in a colon', 'a: *b: x'],
      ['a star value with a colon later in it', 'a: **Note**: x'],
      ['a star value whose first word holds a question mark', 'a: *b? x'],
      ['a star value with a question mark later in it', 'a: *b x ? y'],
      ['a comment that holds a colon after two words of a star value', 'a: *b c # d: e'],
      ['a comment with no space before it after a star value', 'a: *b# c: d'],
      ['a comment after a star value whose first word ends in a colon', 'a: *b: # c'],
      ['a comment after a star value whose first word ends in a question mark', 'a: *b? # c'],
      ['a quoted value still open on a deeper line after a star value', 'a: *b\n  c: "x'],
      ['a flow item that starts with a star', 'a: [*.md, *.ts]'],
      ['a later flow item that starts with a star', 'a: [x, *b]'],
      ['a flow mapping value that starts with a star', 'a: {x: *b}'],
      ['a quoted value still open on a deeper line after a star value with a comment', 'a: *b # c\n  d: "x'],
      // No line starts with a colon that a blank or the end of the line follows, one deeper than a plain value or in block text among them
      ['a deeper line that starts with a colon after a plain value', 'a: x\n  : &b y'],
      ['a deeper line that starts with a colon and a tab', 'a: x\n  :\ty'],
      ['a deeper line that is a colon', 'a: x\n  :\n    y'],
      ['a deeper line that starts with a colon after an event', 'hooks:\n  Stop: x\n    : &b y'],
      ['a line of block text that starts with a colon', 'a: |\n  : x'],
      ['a line of an open quoted value that starts with a colon', 'a: "x\n  : y"'],
      ['a line of an open flow value that starts with a colon', 'a: {x\n  : y}'],
      // Marked values before a later event or key; the starred items and list items below each with and without an anchor line
      ['an anchored value that runs on, then a key', "a: &c x: 'y\nk: ' hooks: {Stop: []} #'"],
      ['an anchored value that runs on, then a key with a block', "a: &c x: 'y\nk: ' hooks: #'\n  Stop: []"],
      ['an anchored value that runs on, then a merge key', "meta: &b\n  hooks:\n    Stop: []\na: &c x: 'y\nk: ' <<: *b #'"],
      ['an anchored value that runs on, before a later event', 'hooks:\n  Stop: &c x: "y\nk: z"\n  Notification: []'],
      ...['&c: 1', '&c?x: 1', '&c:: 1', '&c: *b'].map((v): [string, string] =>
        [`the anchored list item ${v} before a later event`, `hooks:\n  Stop:\n    - ${v}\n      m: "x\nk: y"\n  Notification:\n    - x: 1`]),
      ...[['', ''], [', with its anchor', 'meta: &b x\n']].flatMap(([w, def]): [string, string][] => [
        [`a starred flow item that runs on, then a key${w}`, `${def}a: [*b :"x]\nk: y"] hooks:\n  Stop: []`],
        ...[['[*b :"x]', 'y"]', def], ['[*b:"x]', 'y"]', def], ["[*b :'x]", "y']", def], ['{*b :"x}', 'y"}', def], ['[*.x :"x]', 'y"]', def && 'meta: &.x x\n']]
          .map(([from, to, d]): [string, string] => [`the starred flow item ${from} before a later event${w}`, `${d}hooks:\n  Stop: ${from}\nk: ${to}\n  Notification: []`]),
        ...[['*b: "x', 'y"'], ["*b: 'x", "y'"], ['*b: [x,', 'y]'], ['- *b: "x', 'y"'], ['*b: 1\n      m: "x', 'y"']]
          .map(([from, to]): [string, string] => [`the starred list item ${JSON.stringify(from)} before a later event${w}`, `${def}hooks:\n  Stop:\n    - ${from}\nk: ${to}\n  Notification: []`]),
      ]),
      // A tab stands where a space may
      ['a key after a quoted value that a tab comes before', 'a:\t"x" hooks:\n  Stop: []'],
      ['a key after a quoted value that a space and a tab come before', 'a: \t"x" hooks:\n  Stop: []'],
      ['a key after a quoted value that a quoted key and a tab come before', '"a":\t"x" hooks:\n  Stop: []'],
      ['a quoted value after a dash and a tab, continued at column 0', 'a:\n-\t"x\nb: y"'],
      ['a quoted flow item after a tab, continued at column 0', 'a: [\t"x]\nb: y"]'],
      ['a key after a flow sequence with a comment after a tab in it', 'a: [x\t# ]\n  ] hooks:\n  Stop: []'],
      ['a colon and a quote after a nested close, before a later event', 'hooks:\n  Stop: [[p] :"x]\nk: y"]\n  Notification: []'],
      ...[['a colon and a tab', '{m:\t"x}', 'y"}'], ['a colon at the end of the line', '{m:\n    "x}', 'y"}'], ['a comma after a finished item', '["x", "y]', 'z"]']]
        .map(([n, from, to]): [string, string] => [`a quoted flow item after ${n}, before a later event`, `hooks:\n  Stop: ${from}\nk: ${to}\n  Notification: []`]),
      ['a quoted value in a bracket inside a plain flow item', 'a: [x["y]]\nb: z'],
      ['a quoted value on the lines after a comment, before a later event', 'hooks:\n  Stop: # c\n    - m: "x\nk: y"\n  Notification: []'],
      ['a quoted value in a column-0 list item, continued at column 0', 'a:\n- "x\nb: y"'],
      ['a quoted value in a list item after a key, continued at column 0', 'a: - k: "x\nb: y"'],
      ['a quoted value still open on a deeper line after one of two lines', 'a: "x\n  y"\n  b: "z'],
      ['a quoted key with no space after its colon', '"a":b'],
      // A second bracket group is read only when it holds plain words, closes on its line and is no key
      ['a key after a second bracket group', 'a: [x] [y] hooks:\n  Stop: []'],
      ['a merge key after a second bracket group', 'a: [x] [y] <<: *b'],
      ['an event after a second bracket group', 'hooks:\n  Stop: [x] [y] Notification: []'],
      ['a second bracket group after a bracketed value of two lines', 'a: [x,\n  y] [z]'],
      ['a second bracket group as a key', 'a: [x] [y]: 1'],
      ['a second bracket group still open at the end of its line', 'a: [x] [y\nb: z]'],
      ['a quoted value after a second bracket group, still open at the end of its line', 'a: [x] [y] "z\nb: "'],
      ['plain words after a second bracket group', 'a: [x] [y] z'],
      ['plain words after a bracketed value', 'a: [x] y'],
      ['a second bracket group with no space before it', 'a: [x][y]'],
      ['a braced group after a bracketed value', 'a: [x] {y}'],
      ['a second bracket group after a quoted value', 'a: "x" [y]'],
      ['a second bracket group after a braced value', 'a: {x: 1} [y]'],
      ...[['a colon', 'y: z'], ['a question mark', '? y'], ['a comment', 'y #'], ['a double quote', '"y'], ['a single quote', "'y"], ['a bracket', '[y'], ['a brace', '{y'],
        ['a comma', 'y, z'], ['an anchor', '&c y'], ['an alias', '*c'], ['a tag', '!t y'], ['a backslash', 'y\\']]
        .map(([n, x]): [string, string] => [`a second bracket group that holds ${n}`, `a: [x] [${x}]`]),
    ])('manifest-unreadable: frontmatter with %s', (_n, fm) => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm) }));
      unreadable(plugin({ 'agents/helper.md': skillWith(fm) }));
    });
    it('reads quoted child keys and a comment after hooks:', () => {
      const fm = 'hooks: # the hooks\n  "Stop": []\n  \'Notification\' : []\n  # a comment\n\n  SubagentStop:\n    - matcher: x\n      hooks:\n        - type: command';
      expect(parts(plugin({ 'skills/skill-a/SKILL.md': skillWith(fm) })).hookEvents).toEqual(['Notification', 'Stop', 'SubagentStop']);
    });

    // Ordinary values the open-value rules must leave readable: at the top level, before a hooks block, and inside one
    it.each([
      ['an indented double-quoted value of several lines', 'description: "one\n  two: x\n    three"'],
      ['an indented single-quoted value of several lines', "description: 'one\n  it''s two\n  three'"],
      ['a quoted value that starts on the next line', 'description:\n  "one\n  two"\nnotes:\n  - k: \'one\n    two\''],
      ['a quoted value with a blank line in it', 'description: "one\n\n  two"'],
      ['a quoted value with a # line in it', 'description: "one\n  # two\n  three"'],
      ['a quoted value with a comment after it', 'description: "one" # "two\nmodel: \'x\'\t# [y'],
      ['a flow sequence with quoted items', 'tools: ["Read", \'Bash\', "a]b", don\'t, C#]'],
      ['a flow sequence over several lines', 'tools: ["Read", # one ]\n  \'Bash\',\n\n  # two ]\n  Write ]'],
      ['a flow mapping with nested values', 'meta: {a: [x, "y}"], "b":"z", u: http://x/y}'],
      ['a flow value as a key in a list item', 'a:\n  - [x, y]: "z"'],
      ['a quote inside a plain value', 'description: Use the "x" tool: it helps\nnote: don\'t [stop\nhint: Which "x" tool ? this'],
      ['a plain value whose next lines start with a quote', 'description: Use it for\n  "one" and "two\n  \'three\' too'],
      ['a plain value that starts on the next line', 'description:\n  Use it for\n  "one" and "two'],
      ['a literal block scalar', 'description: |\n  "one" runs on\n\n  \'two" more\n    "three": x "'],
      ['a folded block scalar with a header and a comment', 'description: >-2 # c\n    "one" runs on'],
      ['a block scalar in a list item, and a comment that holds a colon', 'a:\n  - k: |\n      "one" runs on\n    j: "x"\n  - "y"\n  - don\'t # note: "z" y'],
      ['an escaped quote, a backslash at the end and a doubled quote', 'a: "x\\"y" # c\nb: "x\\\\"\nc: \'x\'\'y\''],
      ['a value that starts with a star, alone and before a comment', 'b: *c\nd: *c # e: f\ng: *c\t# h? i'],
      ['a value that starts with a star, and one in a list item', 'globs: *.md, *.ts\nmore:\n  - *.ts'],
      ['a colon and a question mark with no space after them where a value starts', 'a: :x\nb: ?x'],
      ['a deeper line that starts with a colon and no space', 'a: x\n  :y\nb: |\n  :z'],
      ['a deeper line that starts with a colon and a no-break space', 'a: x\n  :\u00A0y'],
      ['a mark inside a plain value', 'description: Read & write, now! or *later*\ntools: [R&D, a*b, hi!]'],
      ['a second colon and a quote inside a plain value', 'description: Use it: "now" or later'],
      ['a tab before a colon and before a comment', '"a"\t: "x"\nb:\n  - x\t# c: "d'],
      ['a tab after the colon of a quoted key', '"a":\t"x"'],
      ['a colon with no space after it, then a quote, in a list item', 'a:\n  - see:"x y'],
      ['a second bracket group after a bracketed value', 'argument-hint: [file] [options]'],
      ['a second bracket group that holds an option and a placeholder', 'argument-hint: [system] [--source <path>]'],
      ['several bracket groups before a comment', 'argument-hint: [file]  [a|b] [out.md ...] # c: "d'],
    ])('still reads %s', (_n, fm) => {
      const inside = fm.split('\n').map((l) => (l === '' ? l : `      ${l}`)).join('\n');
      for (const path of ['skills/skill-a/SKILL.md', 'agents/helper.md', 'commands/run.md']) {
        expect(parts(plugin({ [path]: skillWith(fm) })).hookEvents).toEqual([]);
        expect(parts(plugin({ [path]: skillWith(`${fm}\nhooks:\n  Stop:\n    - x: 1\n  Notification: []`) })).hookEvents).toEqual(['Notification', 'Stop']);
        expect(parts(plugin({ [path]: skillWith(`hooks:\n  Stop:\n    -\n${inside}\n  Notification: []`) })).hookEvents).toEqual(['Notification', 'Stop']);
      }
    });

    // Round 3, 5: a block sequence under an empty-valued key
    it('reads clean a column-0 block sequence under a key with an empty value', () => {
      const fm = 'allowed-tools:\n- Bash\n- Read\n# between\n\n- Write\n  more: x\ntools: # none yet\n- Grep\nname2: x';
      const t = plugin({ 'skills/skill-a/SKILL.md': skillWith(fm), 'agents/helper.md': skillWith(fm) });
      expect(parts(t).hookEvents).toEqual([]);
    });
    it.each([
      ['a list item as the first line', '- Bash'],
      ['a list item under hooks:', 'hooks:\n- Stop'],
      ['a list item under hooks: with a comment', 'hooks: # c\n- Stop'],
      ['a list item after the hooks children', 'hooks:\n  Stop: []\n- Notification'],
      ['a list item under a quoted hooks key', '"hooks":\n- Stop'],
      ['a list item under a key with a value', 'tools: Bash\n- Read'],
      ['a list item after another key took the list', 'a:\n- x\nb: 1\n- y'],
      ['a list item with no space after the dash', 'a:\n-x'],
    ])('manifest-unreadable: %s', (_n, fm) => {
      const text = fm.startsWith('- ') ? `---\n${fm}\nname: x\n---\n` : skillWith(fm);
      unreadable(plugin({ 'skills/skill-a/SKILL.md': text }));
      unreadable(plugin({ 'commands/run.md': text }));
    });
    it('reads a SKILL.md nested inside a wrapped skill folder', () => {
      const t = tree({ 'skills/skill-a/SKILL.md': '# s', 'skills/skill-a/sub/SKILL.md': skillWith('hooks:\n  Stop:\n    - x: 1') });
      expect(parts(t, { ...REPO, path: 'skills/skill-a' }).hookEvents).toEqual(['Stop']);
    });
    it('manifest-unreadable: a SKILL.md, an agent or a plugin.json that is a link, even with text carried', () => {
      unreadable(plugin({ 'skills/skill-a/SKILL.md': { link: '../../README.md', text: '# s' } }));
      unreadable(plugin({ 'agents/helper.md': { link: '../README.md', text: '# s' } }));
      unreadable(tree({ '.claude-plugin/plugin.json': { link: 'real.json', text: manifest() }, 'real.json': manifest() }));
    });
  });

  // Round 3, 4: a manifest that sends skills, agents or commands to other paths
  describe('skills, agents and commands a manifest names by path', () => {
    const hooked = (ev: string): string => `---\nname: x\nhooks:\n  ${ev}:\n    - x: 1\n---\n`;
    // D-9970: `skills` adds to skills/; `agents` and `commands` replace agents/ and commands/ (plugins reference, "How each key combines")
    it('adds skills to the default, and takes agents and commands in place of theirs, in the parts lists', () => {
      const t = plugin({
        'skills/own/SKILL.md': '# own', 'extra/s1/SKILL.md': '# s1', 'extra/s2/SKILL.md': '# s2', 'one/SKILL.md': '# one',
        'team/lead.md': 'l', 'team/deep/x.md': 'x', 'solo.md': 's',
        'cmds/go.md': 'g',
      }, manifest({ skills: ['./extra', 'one'], agents: ['./team', './solo.md'], commands: './cmds' }));
      expect(parts(t)).toMatchObject({ skills: ['one', 'own', 's1', 's2'], agents: ['lead', 'solo'], commands: ['go'] });
    });
    it('names a skill from a path that is a SKILL.md file, a directory that holds one, or the package root file', () => {
      expect(parts(plugin({ 'a/b/SKILL.md': '# b' }, manifest({ skills: './a/b/SKILL.md' }))).skills).toEqual(['b']);
      expect(parts(plugin({ 'SKILL.md': '# r' }, manifest({ skills: './SKILL.md' }))).skills).toEqual(['pkg-a']);
      expect(parts(plugin({ 'a/b/SKILL.md': '# b' }, manifest({ skills: 'a/b' }))).skills).toEqual(['b']);
    });
    it('reads frontmatter hooks in every file at those paths, at any depth', () => {
      const t = plugin({
        'extra/s1/deep/SKILL.md': hooked('Stop'), 'team/sub/lead.md': hooked('SubagentStop'), 'cmds/x/go.md': hooked('Notification'), 'solo.md': hooked('SessionEnd'),
      }, manifest({ skills: './extra', agents: ['./team', 'solo.md'], commands: './cmds' }));
      expect(parts(t).hookEvents).toEqual(['Notification', 'SessionEnd', 'Stop', 'SubagentStop']);
    });
    it('manifest-unreadable: a carrier at those paths with no text, or an unread form', () => {
      for (const [key, path] of [['skills', 'extra/s1/SKILL.md'], ['agents', 'team/lead.md'], ['commands', 'cmds/go.md']] as const) {
        const m = manifest({ [key]: `./${path.slice(0, path.indexOf('/'))}` });
        unreadable(plugin({ [path]: { bytes: 5 } }, m));
        unreadable(plugin({ [path]: '---\nname: x\nhooks: {Stop: []}\n---\n' }, m));
      }
    });
    // Round 4, 3: a file named directly must be a carrier the check reads
    it.each([
      ['agents names a non-.md file', manifest({ agents: './helper.txt' }), { 'helper.txt': '---\nhooks:\n  Stop:\n---\n' }],
      ['agents names a script', manifest({ agents: ['./run.sh'] }), { 'run.sh': '#!/bin/sh' }],
      ['commands names a JSON file', manifest({ commands: './c.json' }), { 'c.json': '{}' }],
      ['skills names a .md that is not SKILL.md', manifest({ skills: './notes.md' }), { 'notes.md': '---\nname: x\n---\n' }],
      ['skills names a file called SKILL.md.bak', manifest({ skills: './SKILL.md.bak' }), { 'SKILL.md.bak': 'x' }],
      ['skills names a file that merely ends in SKILL.md', manifest({ skills: './MYSKILL.md' }), { 'MYSKILL.md': 'x' }],
    ])('manifest-unreadable: a file that is not a carrier, when %s', (_n, m, extra) => {
      unreadable(plugin(extra as Record<string, F>, m));
    });
    it('still reads a file named directly that is a carrier, and files inside a named directory as before', () => {
      expect(parts(plugin({ 'a.md': hooked('Stop') }, manifest({ agents: './a.md' })))).toMatchObject({ agents: ['a'], hookEvents: ['Stop'] });
      expect(parts(plugin({ 'x/SKILL.md': hooked('Stop') }, manifest({ skills: './x/SKILL.md' })))).toMatchObject({ skills: ['x'], hookEvents: ['Stop'] });
      // Inside a named directory a non-.md file is simply not a part (today's rule).
      expect(parts(plugin({ 'team/notes.txt': 'n', 'team/lead.md': 'l' }, manifest({ agents: './team' }))).agents).toEqual(['lead']);
    });

    // Round 4, 4: a carrier's name is matched without regard to case
    it('reads skill.md, SKILL.MD and x.MD as carriers, at the default and the named places, and lists them', () => {
      const t = plugin({
        'skills/s1/skill.md': hooked('Stop'), 'skills/s2/SKILL.MD': hooked('SessionEnd'), 'skills/s3/deep/Skill.Md': hooked('PreCompact'),
        'agents/x.MD': hooked('SubagentStop'), 'commands/sub/y.Md': hooked('Notification'),
        'extra/s4/skill.MD': hooked('SessionStart'), 'agents/z.MD': hooked('UserPromptSubmit'),
      }, manifest({ skills: './extra' }));
      const p = parts(t);
      expect(p.hookEvents).toEqual(['Notification', 'PreCompact', 'SessionEnd', 'SessionStart', 'Stop', 'SubagentStop', 'UserPromptSubmit']);
      expect(p).toMatchObject({ skills: ['s1', 's2', 's4'], agents: ['x', 'z'], commands: [] });
    });
    it('manifest-unreadable: a differently-cased carrier whose text is absent or in an unread form', () => {
      unreadable(plugin({ 'skills/s1/skill.md': { bytes: 5 } }));
      unreadable(plugin({ 'agents/x.MD': '---\nhooks: {Stop: []}\n---\n' }));
      unreadable(plugin({ 'commands/y.Md': '\n---\nname: x\n---\n' }));
      unreadable(tree({ 'skills/skill-a/sub/SKILL.MD': '---\nhooks: {Stop: []}\n---\n', 'skills/skill-a/SKILL.md': '# s' }), { ...REPO, path: 'skills/skill-a' });
    });
    it('reads the same keys on a marketplace entry that stands for a plugin', () => {
      const t = marketTree([{ name: 'pkg-a', source: './p', agents: './team' }], { 'p/team/lead.md': hooked('SubagentStop') });
      expect(parts(t, MARKET)).toMatchObject({ agents: ['lead'], hookEvents: ['SubagentStop'] });
    });
    it.each([
      ['an object for skills', manifest({ skills: { a: 'b' } }), {}],
      ['a number for agents', manifest({ agents: 5 }), {}],
      ['null for commands', manifest({ commands: null }), {}],
      ['a list holding a non-path', manifest({ skills: ['./x', 5] }), { 'x/SKILL.md': '#' }],
      ['a boolean for skills', manifest({ skills: true }), {}],
      ['a path that climbs out', manifest({ agents: '../x.md' }), { 'x.md': 'x' }],
      ['an absolute path', manifest({ agents: '/x.md' }), {}],
      ['a path the package does not hold', manifest({ commands: './missing' }), {}],
      ['a path that is the package itself', manifest({ commands: './' }), {}],
      ['a path that is a link', manifest({ agents: './l.md' }), { 'l.md': { link: 'x.md', text: 'x' }, 'x.md': 'x' }],
    ])('manifest-unreadable: %s', (_n, m, extra) => {
      unreadable(plugin(extra as Record<string, F>, m));
    });
    const unreadKeys = (r: ReturnType<typeof checkKitTree>, i = 0): string[] => accepted(r).packages[i]!.parts.unreadKeys;
    it('lists the manifest keys it does not read in parts.unreadKeys (sorted), and refuses none whose name the screen can show', () => {
      const t = plugin({ 'README.md': 'r' }, manifest({ widgets: './s', gizmo: {}, description: 'd', version: '1', author: { name: 'a' }, keywords: [] }));
      const r = accepted(checkKitTree(REPO, COMMIT, t));
      expect(r.packages[0]!.parts.unreadKeys).toEqual(['gizmo', 'widgets']);
      expect(r.detail).toBeNull();
      expect(unreadKeys(checkKitTree(REPO, COMMIT, plugin({}, manifest({ homepage: 'h', repository: 'r', license: 'MIT', hooks: {}, mcpServers: {} }))))).toEqual([]);
    });
    it('keeps unreadKeys beside a template note, each in its own place', () => {
      const both = accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/x.json': { bytes: 70000 } }, manifest({ widgets: [] }))));
      expect(both.detail).toMatch(/templates of .* are not shown/);
      expect(both.detail).not.toMatch(/widgets/);
      expect(both.packages[0]!.parts.unreadKeys).toEqual(['widgets']);
    });
    it('reads a marketplace entry that stands for a plugin against the manifest list plus its own keys', () => {
      const own = marketTree([{ name: 'pkg-a', source: './p', strict: false, category: 'c', tags: [], description: 'd' }], { 'p/x': 'x' });
      expect(unreadKeys(checkKitTree(MARKET, COMMIT, own))).toEqual([]);
      const odd = marketTree([{ name: 'pkg-a', source: './p', gizmo: {} }], { 'p/x': 'x' });
      expect(unreadKeys(checkKitTree(MARKET, COMMIT, odd))).toEqual(['gizmo']);
    });
    it('reads every declarer: an entry beside a plugin.json is held to its own list, the manifest to the manifest list alone', () => {
      const entryOdd = marketTree([{ name: 'pkg-a', source: './p', category: 'c', gizmo: {} }], { 'p/.claude-plugin/plugin.json': json({ name: 'pkg-a' }) });
      expect(unreadKeys(checkKitTree(MARKET, COMMIT, entryOdd))).toEqual(['gizmo']);
      // A marketplace-only key inside plugin.json is not a manifest key: the manifest is held to the manifest list.
      const manifestOdd = marketTree([{ name: 'pkg-a', source: './p' }], { 'p/.claude-plugin/plugin.json': json({ name: 'pkg-a', strict: true, widgets: [] }) });
      expect(unreadKeys(checkKitTree(MARKET, COMMIT, manifestOdd))).toEqual(['strict', 'widgets']);
      // Both name the same key: listed once.
      const both = marketTree([{ name: 'pkg-a', source: './p', widgets: [] }], { 'p/.claude-plugin/plugin.json': json({ name: 'pkg-a', widgets: [] }) });
      expect(unreadKeys(checkKitTree(MARKET, COMMIT, both))).toEqual(['widgets']);
      // Each package of a marketplace has its own list.
      const two = marketTree([{ name: 'pkg-a', source: './a', x1: 1 }, { name: 'pkg-b', source: './b' }], { 'a/x': 'x', 'b/x': 'x' });
      const r = accepted(checkKitTree(MARKET, COMMIT, two));
      expect(r.packages.map((p) => p.parts.unreadKeys)).toEqual([['x1'], []]);
    });
    it('gives a wrapped skill an empty list', () => {
      expect(unreadKeys(checkKitTree({ ...REPO, path: 'skills/skill-a' }, COMMIT, tree({ 'skills/skill-a/SKILL.md': '# s' })))).toEqual([]);
    });
  });

  describe('links', () => {
    it('lists a link under scripts/ as a script, and ignores one that is no default location', () => {
      const t = plugin({ 'scripts/real.sh': 'r', 'scripts/alias.sh': { link: 'real.sh' }, 'lib/other': { link: '../README' } });
      expect(parts(t).scripts).toEqual(['scripts/alias.sh', 'scripts/real.sh']);
    });
    // D-9960 (F3): the pull's own refusals, one table both suites run (`kitLinkTargets.ts`)
    describe.each(LINK_TARGET_CASES)('the link-target table: $label', (row) => {
      it(row.ok ? 'is accepted' : 'is unholdable, naming the link', () => {
        const t = tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), [row.name]: { link: row.target } });
        const r = checkKitTree(REPO, COMMIT, t);
        if (row.ok) { expect(accepted(r).packages).toHaveLength(1); return; }
        const x = refused(r);
        expect(x.refusal).toBe('unholdable');
        // the detail opens with the link's own path ("the link <path> …", or "the name <path> …" for a character the pull refuses
        // in a name), so a one-letter name cannot match inside another word
        expect(x.detail.startsWith(`the link ${row.name} `) || x.detail.startsWith(`the name ${row.name} `)).toBe(true);
      });
      it(`${row.ok ? 'is accepted' : 'is refused'} by the decider alone`, () => {
        expect(linkTargetRefusal(row.name.split('/').length - 1, row.target) === null).toBe(row.ok);
      });
    });
    it('a name holding a control character is unholdable, as the pull refuses it', () => {
      expect(refused(checkKitTree(REPO, COMMIT, plugin({ 'docs/a\u0001b.txt': 'x' }))).refusal).toBe('unholdable');
    });
    // D-9960 (F1): a link at, or on the way to, a path the check reads is refused as unreadable, the path named; the tree reader
    // records a link as one entry and never walks it, so what is behind it would be loaded and shown by no one
    const HOOKED = json({ hooks: { SessionStart: [] } });
    it.each([
      ['hooks', { hooks: { link: 'h' }, 'h/hooks.json': HOOKED }],
      ['skills', { skills: { link: 'h' }, 'h/s/SKILL.md': '# s' }],
      ['agents', { agents: { link: 'h' }, 'h/a.md': 'a' }],
      ['commands', { commands: { link: 'h' }, 'h/c.md': 'c' }],
      ['output-styles', { 'output-styles': { link: 'h' }, 'h/o.md': 'o' }],
      ['workflows', { workflows: { link: 'h' }, 'h/w.js': 'w' }],
      ['themes', { themes: { link: 'h' }, 'h/t.json': '{}' }],
      ['monitors', { monitors: { link: 'h' }, 'h/monitors.json': '[]' }],
      ['bin', { bin: { link: 'h' }, 'h/tool': 't' }],
      ['.mcp.json', { '.mcp.json': { link: 'h.json' }, 'h.json': json({ mcpServers: { x: {} } }) }],
      ['.lsp.json', { '.lsp.json': { link: 'h.json' }, 'h.json': json({ x: {} }) }],
      ['SKILL.md', { 'SKILL.md': { link: 'h.md' }, 'h.md': '# s' }],
    ] as [string, Record<string, F>][])('manifest-unreadable: the default location %s is a link, and its path is named', (dir, files) => {
      const r = refused(checkKitTree(REPO, COMMIT, plugin({ ...files, 'README.md': 'r' })));
      expect(r.refusal).toBe('manifest-unreadable');
      expect(r.detail).toContain(dir);
    });
    it.each([
      ['a skill folder', { 'skills/x': { link: '../h' }, 'h/SKILL.md': '# s', 'skills/y/SKILL.md': '# y' }, 'skills/x'],
      ['a skill file below a link', { 'skills/y/sub': { link: '../../h' }, 'skills/y/SKILL.md': '# y' }, 'skills/y/sub'],
      ['an agent', { 'agents/a.md': { link: '../h.md' }, 'h.md': 'a' }, 'agents/a.md'],
      ['a bin entry', { 'bin/tool': { link: '../scripts/real.sh' }, 'scripts/real.sh': 'r' }, 'bin/tool'],
      ['a hooks directory entry', { 'hooks/more': { link: '../h' }, 'h/x': 'x' }, 'hooks/more'],
    ] as [string, Record<string, F>, string][])('manifest-unreadable: a nested link (%s) under a default directory names it', (_n, files, at) => {
      const r = refused(checkKitTree(REPO, COMMIT, plugin(files)));
      expect(r.refusal).toBe('manifest-unreadable');
      expect(r.detail).toContain(at);
    });
    // D-9973 (F2, F8): `refuseLinkOn`'s call in `customPaths` is the only guard on a link at a path `outputStyles`, `workflows` or
    // `themes` names, so each row asserts the refusal's own words, which no fallback refusal carries: the link path, then "is a link,
    // at or on the way to" the path the manifest names
    const ON_THE_WAY = (at: string, named: string): string => `${at} is a link, at or on the way to ${named}`;
    it.each([
      ['a hooks file named by path, whose directory is a link', manifest({ hooks: './d/hooks.json' }), { d: { link: 'h' }, 'h/hooks.json': HOOKED }, ON_THE_WAY('d', 'd/hooks.json')],
      ['a servers file named by path, whose directory is a link', manifest({ mcpServers: './d/s.json' }), { d: { link: 'h' }, 'h/s.json': json({ mcpServers: { x: {} } }) }, ON_THE_WAY('d', 'd/s.json')],
      ['a skills path that is a link', manifest({ skills: './d' }), { d: { link: 'h' }, 'h/s/SKILL.md': '# s' }, ON_THE_WAY('d', 'd')],
      ['a skills path with a link inside', manifest({ skills: './d' }), { 'd/s/SKILL.md': '# s', 'd/t': { link: '../h' }, 'h/SKILL.md': '# t' }, 'd/t is a link under d, which the manifest\'s skills names'],
      ['a commands path, a link on the way', manifest({ commands: './d/c' }), { d: { link: 'h' }, 'h/c/x.md': 'c' }, ON_THE_WAY('d', 'd/c')],
      ['an outputStyles path that is a link', manifest({ outputStyles: './d' }), { d: { link: 'h' }, 'h/o.md': 'o' }, ON_THE_WAY('d', 'd')],
      ['an outputStyles path, a link on the way', manifest({ outputStyles: './d/o' }), { d: { link: 'h' }, 'h/o/x.md': 'o' }, ON_THE_WAY('d', 'd/o')],
      ['a workflows path that is a link', manifest({ workflows: './d' }), { d: { link: 'h' }, 'h/w.js': 'w' }, ON_THE_WAY('d', 'd')],
      ['a workflows path, a link on the way', manifest({ workflows: ['./d/w'] }), { d: { link: 'h' }, 'h/w/x.js': 'w' }, ON_THE_WAY('d', 'd/w')],
      ['a themes path that is a link', manifest({ themes: './d' }), { d: { link: 'h' }, 'h/t.json': '{}' }, ON_THE_WAY('d', 'd')],
      ['an experimental themes path, a link on the way', manifest({ experimental: { themes: './d/t' } }), { d: { link: 'h' }, 'h/t/x.json': '{}' }, ON_THE_WAY('d', 'd/t')],
    ] as [string, string, Record<string, F>, string][])('manifest-unreadable: %s names the link', (_n, mf, files, words) => {
      const r = refused(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': mf, ...files })));
      expect(r.refusal).toBe('manifest-unreadable');
      expect(r.detail).toContain(words);
    });
    it('manifest-unreadable: .claude-plugin is a link, whatever else the package holds', () => {
      for (const t of [
        tree({ '.claude-plugin': { link: 'h' }, 'h/plugin.json': json({ name: 'pkg-a', hooks: { SessionStart: [] } }), 'SKILL.md': '# s' }),
        tree({ '.claude-plugin': { link: 'h' }, 'h/plugin.json': json({ name: 'pkg-a' }) }),
      ]) {
        const r = refused(checkKitTree(REPO, COMMIT, t));
        expect(r.refusal).toBe('manifest-unreadable');
        expect(r.detail).toContain('.claude-plugin');
      }
      const m = tree({ '.claude-plugin': { link: 'h' }, 'h/marketplace.json': json({ name: 'market-a', plugins: [] }) });
      expect(refused(checkKitTree(MARKET, COMMIT, m)).refusal).toBe('manifest-unreadable');
    });
    it('manifest-unreadable: a link at a default location of a marketplace plugin, and of a plugin below a path', () => {
      const m = marketTree([{ name: 'pkg-a', source: './p' }], { 'p/hooks': { link: 'h' }, 'p/h/hooks.json': HOOKED, 'p/README.md': 'r' });
      const r = refused(checkKitTree(MARKET, COMMIT, m));
      expect(r.refusal).toBe('manifest-unreadable');
      expect(r.detail).toContain('p/hooks');
    });
    it.each([
      ['an absolute target', { link: '/etc/passwd' }, 'scripts/l'],
      ['a target that climbs out of the package', { link: '../../outside' }, 'scripts/l'],
      ['a target that climbs out of a top-level link', { link: '../outside' }, 'l'],
      ['a target that climbs out after descending', { link: 'a/../../outside' }, 'l'],
      ['an empty target', { link: '' }, 'l'],
    ])('unholdable: a link with %s names the path', (_n, f, path) => {
      const r = refused(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), [path]: f })));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain(path);
    });
    // M4 (final review): what the pull refuses (`_tba_kit_members_ok`) fails at the check, never after Confirm
    it.each([
      ['a backslash in a file name', 'a\\b.txt', 'x'],
      ['a backslash in a directory name', 'd\\e/f.txt', 'x'],
      ['a backslash in a link name', 'l\\k', { link: 'x' }],
      ['a backslash in a link target', 'l', { link: 'a\\b' }],
      ['" -> " in a link name', 'a -> b', { link: 'x' }],
      ['" -> " in a link target', 'l', { link: 'a -> b' }],
    ] as [string, string, F][])('unholdable: %s', (_n, path, f) => {
      const r = refused(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), [path]: f })));
      expect(r.refusal).toBe('unholdable');
    });
    it('accepts a regular file whose name holds " -> " (the pull places it)', () => {
      const t = tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'a -> b.txt': 'x' });
      expect(accepted(checkKitTree(REPO, COMMIT, t)).packages).toHaveLength(1);
    });
    it('accepts a link whose target stays inside, and one that climbs and descends back inside', () => {
      const t = plugin({ 'a/b/l': { link: '../c' }, 'm/l2': { link: '../a/b/./x' } });
      expect(accepted(checkKitTree(REPO, COMMIT, t)).packages).toHaveLength(1);
    });
    // E: containment is lexical, so a target may not pass through another link
    const withUp = (extra: Record<string, F>): KitTree => plugin({ 'd/up': { link: '..' }, 'd/file': 'f', ...extra });
    it.each([
      ['a target that climbs back out through a link', 'l', 'd/up/..', 'd/up'],
      ['a target that descends through a link', 'l', 'd/up/d/file', 'd/up'],
      ['a target through a link, from a nested link', 'a/b/l', '../../d/up/x', 'd/up'],
      ['a target through a link, then out and back', 'l', 'd/up/./d/../d/file', 'd/up'],
    ])('unholdable: a link with %s names the link it passes through', (_n, path, target, through) => {
      const r = refused(checkKitTree(REPO, COMMIT, withUp({ [path]: { link: target } })));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain(path);
      expect(r.detail).toContain(through);
    });
    it('accepts a link whose target is itself a link, and a link past a directory of the same prefix', () => {
      expect(accepted(checkKitTree(REPO, COMMIT, withUp({ l: { link: 'd/up' }, 'd/upper/x': 'x', m: { link: 'd/upper/x' } }))).packages).toHaveLength(1);
    });
    it('unholdable: a link in a subtree package that points at the rest of the repository', () => {
      const t = tree({ 'pkgs/pkg-b/.claude-plugin/plugin.json': json({ name: 'pkg-b' }), 'pkgs/pkg-b/l': { link: '../../README.md' }, 'README.md': 'r' });
      const r = refused(checkKitTree({ ...REPO, path: 'pkgs/pkg-b' }, COMMIT, t));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain('pkgs/pkg-b/l');
    });
    it('unholdable: a link in a marketplace plugin that points outside its directory, and in a wrapped skill', () => {
      const m = marketTree([{ name: 'pkg-a', source: './p' }], { 'p/l': { link: '../q/x' }, 'q/x': 'x' });
      expect(refused(checkKitTree(MARKET, COMMIT, m)).refusal).toBe('unholdable');
      const w = tree({ 'skills/skill-a/SKILL.md': '# s', 'skills/skill-a/l': { link: '../skill-b/SKILL.md' }, 'skills/skill-b/SKILL.md': '# b' });
      expect(refused(checkKitTree({ ...REPO, path: 'skills/skill-a' }, COMMIT, w)).refusal).toBe('unholdable');
    });
  });

  describe('templates that are not shown', () => {
    it('says so in detail for a template with no text carried, and for a path outside flows/<name>.json', () => {
      const none = accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/a.json': { bytes: 70000 }, 'flows/b.json': '{}' })));
      expect(none.packages[0]!.templates.map((x) => x.path)).toEqual(['flows/b.json']);
      expect(none.detail).toMatch(/templates of pkg-a@owner-a-repo-a are not shown/);
      const odd = accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/bad name.json': '{}', 'flows/ok.json': '{}' })));
      expect(odd.packages[0]!.templates.map((x) => x.path)).toEqual(['flows/ok.json']);
      expect(odd.detail).not.toBeNull();
    });
    it('names a link at a template path in the detail, with or without text, and leaves it out', () => {
      for (const f of [{ link: '../README.md' }, { link: '../README.md', text: '{}' }]) {
        const r = accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/x.json': f, 'flows/ok.json': '{}', 'README.md': 'r' })));
        expect(r.packages[0]!.templates.map((t) => t.path)).toEqual(['flows/ok.json']);
        expect(r.detail).toMatch(/templates of pkg-a@owner-a-repo-a are not shown/);
      }
    });
    it('has no detail when every template is shown', () => {
      expect(accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/ok.json': '{}' }))).detail).toBeNull();
    });
  });
});

describe('checkKitTree: the root each package was decided at', () => {
  const roots = (r: ReturnType<typeof checkKitTree>): [string, string][] => Object.entries(accepted(r).roots);
  it('is a plain record that survives JSON', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) })));
    expect(Object.getPrototypeOf(r.roots)).toBe(Object.prototype);
    expect(JSON.parse(JSON.stringify(r.roots))).toEqual({ 'pkg-a@owner-a-repo-a': '' });
  });
  it('is the repository root for a plugin at the root', () => {
    expect(roots(checkKitTree(REPO, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) })))).toEqual([['pkg-a@owner-a-repo-a', '']]);
  });
  it('is the subtree path for a repo source with a path', () => {
    const t = tree({ 'pkgs/pkg-b/.claude-plugin/plugin.json': json({ name: 'pkg-b' }), 'pkgs/pkg-b/x': 'x' });
    expect(roots(checkKitTree({ ...REPO, path: 'pkgs/pkg-b' }, COMMIT, t))).toEqual([['pkg-b@owner-a-repo-a', 'pkgs/pkg-b']]);
  });
  it('is the directory a marketplace entry names, normalized, and the root for ./', () => {
    const t = marketTree(
      [{ name: 'pkg-a', source: './plugins/pkg-a' }, { name: 'pkg-b', source: './plugins/./pkg-b/' }, { name: 'pkg-c', source: './' }],
      { 'plugins/pkg-a/x': 'x', 'plugins/pkg-b/x': 'x' },
    );
    expect(roots(checkKitTree(MARKET, COMMIT, t))).toEqual([
      ['pkg-a@market-a', 'plugins/pkg-a'], ['pkg-b@market-a', 'plugins/pkg-b'], ['pkg-c@market-a', ''],
    ]);
    const one = checkKitTree({ kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'pkg-a', ref: null }, COMMIT, t);
    expect(roots(one)).toEqual([['pkg-a@market-a', 'plugins/pkg-a']]);
  });
  it('is the skill folder for a wrapped skill, and the root for a root SKILL.md', () => {
    const t = tree({ 'skills/skill-a/SKILL.md': '# s', 'skills/skill-a/x': 'x' });
    expect(roots(checkKitTree({ ...REPO, path: 'skills/skill-a' }, COMMIT, t))).toEqual([['skill-a@owner-a-repo-a', 'skills/skill-a']]);
    expect(roots(checkKitTree({ ...REPO, repo: 'owner-a/skill-z' }, COMMIT, tree({ 'SKILL.md': '# z' })))).toEqual([['skill-z@owner-a-skill-z', '']]);
  });
});

// Kit W25 fix round 1 (D-9970, D-9957): every default location Claude Code loads from a plugin root, the replacing keys, names the
// screen can show, and a marketplace name beside the manifest's.
describe('checkKitTree: the plugin default locations (D-9970)', () => {
  const manifest = (extra: Record<string, unknown> = {}): string => json({ name: 'pkg-a', ...extra });
  const plugin = (extra: Record<string, F> = {}, m: string = manifest()): KitTree => tree({ '.claude-plugin/plugin.json': m, ...extra });
  const parts = (t: KitTree) => accepted(checkKitTree(REPO, COMMIT, t)).packages[0]!.parts;
  const unreadable = (t: KitTree): string => {
    const r = refused(checkKitTree(REPO, COMMIT, t));
    expect(r.refusal).toBe('manifest-unreadable');
    return r.detail;
  };

  it('shows .lsp.json servers, flat or wrapped, and a manifest lspServers beside it, as parts', () => {
    expect(parts(plugin({ '.lsp.json': json({ 'lang-a': { command: 'run-a' }, 'lang-b': { command: 'run-b' } }) })).lspServers).toEqual(['lang-a', 'lang-b']);
    expect(parts(plugin({ '.lsp.json': json({ lspServers: { 'lang-a': {} } }) }, manifest({ lspServers: { 'lang-c': {} } }))).lspServers).toEqual(['lang-a', 'lang-c']);
    expect(parts(plugin({ 'l.json': json({ 'lang-d': {} }) }, manifest({ lspServers: './l.json' }))).lspServers).toEqual(['lang-d']);
  });
  it('shows monitors/monitors.json as a list or a map, and a monitors key replaces the file', () => {
    expect(parts(plugin({ 'monitors/monitors.json': json([{ name: 'mon-b', command: 'x' }, { name: 'mon-a', command: 'y' }]) })).monitors).toEqual(['mon-a', 'mon-b']);
    expect(parts(plugin({ 'monitors/monitors.json': json({ 'mon-a': { command: 'x' } }) })).monitors).toEqual(['mon-a']);
    const t = plugin({}, manifest({ monitors: [{ name: 'mon-z', command: 'z' }] }));
    expect(parts(t).monitors).toEqual(['mon-z']);
    const x = plugin({ 'm.json': json([{ name: 'mon-y' }]) }, manifest({ experimental: { monitors: './m.json' } }));
    expect(parts(x).monitors).toEqual(['mon-y']);
    expect(parts(x).unreadKeys).toEqual([]);
  });
  it('shows every file under bin/ as a script', () => {
    expect(parts(plugin({ 'bin/tool-a': 'x', 'bin/sub/tool-b': { text: 'y', exec: true } })).scripts).toEqual(['bin/sub/tool-b', 'bin/tool-a']);
  });
  it.each([
    ['.lsp.json that is not JSON', { '.lsp.json': 'not json' }, manifest()],
    ['.lsp.json that is not an object', { '.lsp.json': '[]' }, manifest()],
    ['.lsp.json with a server that is not an object', { '.lsp.json': json({ 'lang-a': 'x' }) }, manifest()],
    ['.lsp.json with no text carried', { '.lsp.json': { bytes: 70000 } }, manifest()],
    ['lspServers naming a file the package lacks', {}, manifest({ lspServers: './none.json' })],
    ['monitors.json that is not JSON', { 'monitors/monitors.json': '{' }, manifest()],
    ['monitors.json holding a monitor with no name', { 'monitors/monitors.json': json([{ command: 'x' }]) }, manifest()],
    ['monitors.json with no text carried', { 'monitors/monitors.json': { bytes: 70000 } }, manifest()],
    ['a monitors key in a form not read', {}, manifest({ monitors: 5 })],
    ['an experimental key that is not an object', {}, manifest({ experimental: 'x' })],
    // security review: a wrapper with a sibling entry (a flat reader would read the sibling as a server or a monitor)
    ['.lsp.json holding a wrapper and a sibling server', { '.lsp.json': json({ lspServers: { 'lang-a': {} }, 'lang-b': { command: 'x' } }) }, manifest()],
    ['a servers file naming a wrapper and a sibling', { 'l.json': json({ lspServers: {}, 'lang-b': {} }) }, manifest({ lspServers: './l.json' })],
    ['.mcp.json holding a wrapper and a sibling server', { '.mcp.json': json({ mcpServers: {}, 'srv-b': {} }) }, manifest()],
    ['monitors.json holding a wrapper and a sibling', { 'monitors/monitors.json': json({ monitors: [{ name: 'mon-a' }], 'mon-b': { command: 'x' } }) }, manifest()],
    ['a manifest monitors object holding a wrapper and a sibling', {}, manifest({ monitors: { monitors: [{ name: 'mon-a' }], 'mon-b': {} } })],
  ] as [string, Record<string, F>, string][])('manifest-unreadable: %s', (_n, files, m) => {
    unreadable(plugin(files, m));
  });
  it('names output-styles/, workflows/, themes/ and a root SKILL.md, and a replacing key names its own path instead', () => {
    expect(parts(plugin({ 'output-styles/o.md': 'o', 'workflows/w.js': 'w', 'themes/t.json': '{}', 'SKILL.md': '# s' })).otherLocations)
      .toEqual(['SKILL.md', 'output-styles/', 'themes/', 'workflows/']);
    const t = plugin({ 'os/x.md': 'x', 'wf/y.js': 'y', 'th/z.json': '{}' },
      manifest({ outputStyles: './os', workflows: ['./wf'], experimental: { themes: './th' } }));
    expect(parts(t).otherLocations).toEqual(['os', 'th', 'wf']);
    expect(parts(plugin({}, manifest({ themes: { dark: {} } }))).otherLocations).toEqual(['themes (in the manifest)']);
  });
  // D-9996: an output style changes the instructions Claude Code gives Claude, so the check says which places are output styles
  it('lists the output styles apart, by place: the default folder, the paths the key names, or the key itself in another form', () => {
    expect(parts(plugin({ 'output-styles/x.md': 'x', 'workflows/w.js': 'w', 'themes/t.json': '{}' })).outputStyles).toEqual(['output-styles/']);
    const t = plugin({ 'os/x.md': 'x', 'wf/y.js': 'y', 'th/z.json': '{}' },
      manifest({ outputStyles: './os', workflows: ['./wf'], experimental: { themes: './th' } }));
    expect(parts(t).outputStyles).toEqual(['os']);
    expect(parts(plugin({}, manifest({ outputStyles: { s: {} } }))).outputStyles).toEqual(['outputStyles (in the manifest)']);
    expect(parts(plugin({ 'workflows/w.js': 'w', 'themes/t.json': '{}' })).outputStyles).toEqual([]);
    expect(parts(plugin({ 'th/z.json': '{}' }, manifest({ themes: './th' }))).outputStyles).toEqual([]);
  });
  // D-9997: a root SKILL.md is a skill only without skills/ and a skills key, but the box places it either way, so it is always
  // read and listed (the cases of the D-9997 block below probe every key)
  it('a root SKILL.md is always listed and its hooks are always read, beside skills/ too', () => {
    const hooked = '---\nname: s\nhooks:\n  Stop: x\n---\nb\n';
    expect(parts(plugin({ 'SKILL.md': hooked })).hookEvents).toEqual(['Stop']);
    expect(parts(plugin({ 'SKILL.md': hooked, 'skills/a/SKILL.md': '# a' })).otherLocations).toEqual(['SKILL.md']);
    expect(parts(plugin({ 'SKILL.md': hooked, 'skills/a/SKILL.md': '# a' })).hookEvents).toEqual(['Stop']);
    unreadable(plugin({ 'SKILL.md': { link: 'x.md' }, 'x.md': 'x' }));
  });
  it('the replacing keys name what they read, and a default location left holding content is refused (fail closed)', () => {
    const hooked = '---\nname: c\nhooks:\n  Stop: x\n---\nb\n';
    const t = plugin({ 'cmds/d.md': 'd', 'ags/e.md': 'e' }, manifest({ commands: './cmds', agents: './ags' }));
    expect(parts(t)).toMatchObject({ commands: ['d'], agents: ['e'], hookEvents: [] });
    // a key that names the default directory itself reads it
    expect(parts(plugin({ 'commands/d.md': 'd' }, manifest({ commands: './commands' }))).commands).toEqual(['d']);
    // content left in the replaced default is refused, the location named
    for (const [files, m, at] of [
      [{ 'commands/c.md': hooked, 'cmds/d.md': 'd' }, manifest({ commands: './cmds' }), 'commands/'],
      [{ 'agents/a.md': 'a', 'ags/e.md': 'e' }, manifest({ agents: './ags' }), 'agents/'],
      [{ 'output-styles/o.md': 'o', 'os/x.md': 'x' }, manifest({ outputStyles: './os' }), 'output-styles/'],
      [{ 'workflows/w.js': 'w', 'wf/y.js': 'y' }, manifest({ workflows: './wf' }), 'workflows/'],
      [{ 'themes/t.json': '{}', 'th/z.json': '{}' }, manifest({ experimental: { themes: './th' } }), 'themes/'],
      [{ 'themes/t.json': '{}' }, manifest({ themes: { dark: {} } }), 'themes/'],
      [{ 'monitors/monitors.json': json([{ name: 'mon-a' }]) }, manifest({ monitors: [{ name: 'mon-z' }] }), 'monitors/monitors.json'],
      [{ 'monitors/monitors.json': json([{ name: 'mon-a' }]), 'm.json': json([{ name: 'mon-y' }]) }, manifest({ experimental: { monitors: './m.json' } }), 'monitors/monitors.json'],
    ] as [Record<string, F>, string, string][]) expect(unreadable(plugin(files, m)), at).toContain(at);
    // a key that merges or adds keeps its default
    const k = plugin({ 'skills/a/SKILL.md': '# a', 'more/b/SKILL.md': '# b' }, manifest({ skills: './more' }));
    expect(parts(k).skills).toEqual(['a', 'b']);
  });
  it('no longer lists lspServers, monitors, outputStyles, workflows or themes as unread keys', () => {
    const m = manifest({ lspServers: {}, monitors: [], outputStyles: './o', workflows: './w', themes: './t' });
    expect(parts(plugin({ 'o/x': 'x', 'w/x': 'x', 't/x': 'x' }, m)).unreadKeys).toEqual([]);
    expect(parts(plugin({}, manifest({ experimental: { other: 1 } }))).unreadKeys).toEqual(['experimental.other']);
  });

  // D-9974: a workflow is a script Claude Code runs, so it is listed with the scripts (which store a package unmeasured)
  it('lists a workflows/ file, and a file under a path the manifest\'s workflows names, among the scripts', () => {
    expect(parts(plugin({ 'workflows/w.js': 'w' })).scripts).toEqual(['workflows/w.js']);
    expect(parts(plugin({ 'wf/y/z.js': 'z', 'other/o.js': 'o' }, manifest({ workflows: ['./wf'] }))).scripts).toEqual(['wf/y/z.js']);
    expect(parts(plugin({ 'wf.js': 'w' }, manifest({ workflows: './wf.js' }))).scripts).toEqual(['wf.js']);
    expect(parts(plugin({ 'os/o.md': 'o', 'th/t.json': '{}' }, manifest({ outputStyles: './os', themes: './th' }))).scripts).toEqual([]);
  });

  // D-9974: a `workflows` value that is not a path or a list of paths names code this check cannot find, so it is refused
  it('refuses a manifest workflows value that is not a path or a list of paths, naming the key', () => {
    for (const v of [{ inline: 'x' }, 5, true, null, ['./a', 1]]) {
      expect(unreadable(plugin({ 'wf/x.js': 'x' }, manifest({ workflows: v }))), JSON.stringify(v)).toContain("the manifest's workflows is in a form this check does not read");
    }
  });

  // D-9973: one row per file the check parses, pinning what an unknown key does there
  describe('an unknown key, file by file', () => {
    it('plugin.json: a key the screen can show is listed in unreadKeys, not refused', () => {
      expect(parts(plugin({}, manifest({ widgets: 1 }))).unreadKeys).toEqual(['widgets']);
      // the bound is 256 UTF-16 code units: a key of exactly 256 is listed
      const at = 'k'.repeat(KIT_CHECK_LIMITS.partNameChars);
      expect(parts(plugin({}, json({ name: 'pkg-a', [at]: 1 }))).unreadKeys).toEqual([at]);
    });
    // fix round 5, F1: a key the screen cannot show is refused by refuseUnshowable's unreadKeys arm (one case a key, so each is proven)
    it.each([
      ['an invisible key (a zero-width space inside it)', 'a\u200Bb'],
      ['an empty key', ''],
      ['a key of 257 UTF-16 code units', 'k'.repeat(KIT_CHECK_LIMITS.partNameChars + 1)],
    ])('plugin.json: %s is refused unholdable, naming the unread keys', (_n, key) => {
      const r = refused(checkKitTree(REPO, COMMIT, plugin({}, json({ name: 'pkg-a', [key]: 1 }))));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain("a name in the package's unreadKeys (");
    });
    it('the manifest\'s inline hooks: refused beside a wrapper, and an unknown name is an event that must be a list', () => {
      expect(unreadable(plugin({}, manifest({ hooks: { hooks: {}, widgets: 1 } })))).toContain('"widgets" beside a hooks wrapper');
      expect(unreadable(plugin({}, manifest({ hooks: { widgets: 1 } })))).toContain('holds "widgets" in a form this check does not read');
    });
    it('hooks/hooks.json: refused unless it is hooks or description', () => {
      expect(unreadable(plugin({ 'hooks/hooks.json': json({ hooks: {}, widgets: 1 }) }))).toContain('hooks/hooks.json holds "widgets"');
    });
    it('.mcp.json and .lsp.json: refused beside a wrapper, and a flat unknown key must be a server object', () => {
      expect(unreadable(plugin({ '.mcp.json': json({ mcpServers: {}, widgets: 1 }) }))).toContain('.mcp.json holds "widgets" beside a mcpServers wrapper');
      expect(unreadable(plugin({ '.lsp.json': json({ lspServers: {}, widgets: 1 }) }))).toContain('.lsp.json holds "widgets" beside a lspServers wrapper');
      expect(unreadable(plugin({ '.mcp.json': json({ widgets: 1 }) }))).toContain('holds "widgets" in a form this check does not read');
      expect(parts(plugin({ '.lsp.json': json({ widgets: {} }) })).lspServers).toEqual(['widgets']);
    });
    it('a servers file the manifest\'s mcpServers or lspServers names: as .mcp.json and .lsp.json', () => {
      expect(unreadable(plugin({ 'm.json': json({ mcpServers: {}, widgets: 1 }) }, manifest({ mcpServers: './m.json' })))).toContain('m.json holds "widgets" beside a mcpServers wrapper');
      expect(unreadable(plugin({ 'l.json': json({ lspServers: {}, widgets: 1 }) }, manifest({ lspServers: './l.json' })))).toContain('l.json holds "widgets" beside a lspServers wrapper');
      expect(unreadable(plugin({ 'm.json': json({ widgets: 1 }) }, manifest({ mcpServers: './m.json' })))).toContain('m.json (flat) holds "widgets" in a form this check does not read');
      expect(parts(plugin({ 'l.json': json({ widgets: {} }) }, manifest({ lspServers: './l.json' }))).lspServers).toEqual(['widgets']);
    });
    it('monitors/monitors.json: refused beside a wrapper, and a flat unknown key must be a monitor object', () => {
      expect(unreadable(plugin({ 'monitors/monitors.json': json({ monitors: [{ name: 'mon-a' }], widgets: 1 }) }))).toContain('holds "widgets" beside a monitors wrapper');
      expect(unreadable(plugin({ 'monitors/monitors.json': json({ widgets: 1 }) }))).toContain('holds "widgets" in a form this check does not read');
    });
    it('inline monitors (the manifest\'s monitors object): as monitors/monitors.json', () => {
      expect(unreadable(plugin({}, manifest({ monitors: { monitors: [{ name: 'mon-a' }], widgets: 1 } })))).toContain('the manifest\'s monitors holds "widgets" beside a monitors wrapper');
      expect(unreadable(plugin({}, manifest({ monitors: { widgets: 1 } })))).toContain('the manifest\'s monitors holds "widgets" in a form this check does not read');
      expect(parts(plugin({}, manifest({ monitors: { widgets: {} } }))).monitors).toEqual(['widgets']);
    });
    // fix round 5, F4: a monitors file the manifest names by path is read by the same rule (`monitorNames`' `fromFile`)
    it('a monitors file the manifest\'s monitors names: as monitors/monitors.json', () => {
      const named = (file: unknown): KitTree => plugin({ 'm.json': json(file) }, manifest({ monitors: './m.json' }));
      expect(unreadable(named({ monitors: [{ name: 'mon-a' }], widgets: 1 }))).toContain('m.json holds "widgets" beside a monitors wrapper');
      expect(unreadable(named({ widgets: 1 }))).toContain('m.json holds "widgets" in a form this check does not read');
      expect(parts(named({ widgets: {} })).monitors).toEqual(['widgets']);
    });
    it('marketplace.json: a key of its own is ignored, and a key of an entry is listed in unreadKeys', () => {
      const mk = (top: Record<string, unknown>, entry: Record<string, unknown>) => tree({
        '.claude-plugin/marketplace.json': json({ name: 'market-a', plugins: [{ name: 'pkg-a', source: './p', ...entry }], ...top }),
        'p/.claude-plugin/plugin.json': json({ name: 'pkg-a' }),
      });
      expect(accepted(checkKitTree(MARKET, COMMIT, mk({ widgets: 1 }, {}))).packages[0]!.parts.unreadKeys).toEqual([]);
      expect(accepted(checkKitTree(MARKET, COMMIT, mk({}, { widgets: 1 }))).packages[0]!.parts.unreadKeys).toEqual(['widgets']);
    });
  });

  describe('names the screen can show (M10)', () => {
    it.each([
      ['a zero-width name', 'bin/a\u200Bb'],
      ['a right-to-left override in a script path', 'scripts/run\u202Egnp.sh'],
      ['a bidi isolate', 'scripts/a\u2066b.sh'],
      ['a C1 control', 'scripts/a\u0085b.sh'],
      ['a line separator', 'scripts/a\u2028b.sh'],
      ['a paragraph separator', 'scripts/a\u2029b.sh'],
      ['a Hangul choseong filler', 'scripts/a\u115Fb.sh'],
      ['a Hangul jungseong filler', 'scripts/a\u1160b.sh'],
      ['a Hangul filler', 'scripts/a\u3164b.sh'],
      ['a halfwidth Hangul filler', 'scripts/a\uFFA0b.sh'],
      ['a braille blank', 'scripts/a\u2800b.sh'],
    ])('unholdable: %s', (_n, path) => {
      const r = refused(checkKitTree(REPO, COMMIT, plugin({ [path]: 'x' })));
      expect(r.refusal).toBe('unholdable');
    });
    it('unholdable: a hook event or server name that is invisible', () => {
      expect(refused(checkKitTree(REPO, COMMIT, plugin({ '.mcp.json': json({ mcpServers: { 'a\u200Db': {} } }) }))).refusal).toBe('unholdable');
    });
    it('the reader refuses a check whose part name holds a format character, and keeps an ordinary one', () => {
      const good = accepted(checkKitTree(REPO, COMMIT, plugin({ 'scripts/run.sh': 'x' })));
      const mk = (name: string) => readKitCheck({
        commit: COMMIT, source: { name: good.sourceName, location: 'owner-a/repo-a' },
        packages: [{ ...good.packages[0]!, parts: { ...good.packages[0]!.parts, scripts: [name] } }],
        tarSha256: 'b'.repeat(64), tarBytes: 1, listing: '', listingSha256: 'c'.repeat(64),
      });
      // ordinary non-ASCII names stay: accented letters, CJK, Hangul syllables, emoji, a combining mark, a no-break space
      for (const ok of ['scripts/run.sh', 'scripts/caf\u00E9.sh', 'scripts/\u65E5\u672C.sh', 'scripts/\uD55C\uAE00.sh', 'scripts/\uD83D\uDE00.sh', 'scripts/e\u0301.sh', 'scripts/a\u00A0b.sh']) {
        expect(mk(ok), JSON.stringify(ok)).not.toBeNull();
      }
      for (const bad of ['a\u200Bb', 'run\u202Egnp.sh', 'a\u2066b', 'a\ufeffb', 'a\u0007b', 'a\u0085b', 'a\u2028b', 'a\u2029b', 'a\u115Fb', 'a\u1160b', 'a\u3164b', 'a\uFFA0b', 'a\u2800b']) {
        expect(mk(bad), JSON.stringify(bad)).toBeNull();
      }
    });
  });

  // fix round 5, F1 as a class: refuseUnshowable walks every part list and the manifest name; one case per list, each naming the
  // list its refusal comes from, so each arm has a case that goes red with that arm skipped
  describe('every list refuseUnshowable walks refuses a name the screen cannot show, naming the list', () => {
    const Z = 'a\u200Bb';
    it.each([
      ['skills', plugin({ [`skills/${Z}/SKILL.md`]: '# s' })],
      ['agents', plugin({ [`agents/${Z}.md`]: 'a' })],
      ['commands', plugin({ [`commands/${Z}.md`]: 'c' })],
      ['hookEvents', plugin({ 'hooks/hooks.json': json({ hooks: { [Z]: [] } }) })],
      ['mcpServers', plugin({ '.mcp.json': json({ [Z]: {} }) })],
      ['scripts', plugin({ [`bin/${Z}`]: 'x' })],
      ['unreadKeys', plugin({}, manifest({ [Z]: 1 }))],
      ['lspServers', plugin({ '.lsp.json': json({ [Z]: {} }) })],
      ['monitors', plugin({ 'monitors/monitors.json': json([{ name: Z, command: 'x' }]) })],
      ['otherLocations', plugin({ [`${Z}/t.json`]: '{}' }, manifest({ themes: `./${Z}` }))],
      ['unknownEntries', plugin({ [`${Z}.txt`]: 'x' })],
    ] as [string, KitTree][])('%s', (list, t) => {
      const r = refused(checkKitTree(REPO, COMMIT, t));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain(`a name in the package's ${list} (`);
    });
    it('scripts, of a wrapped skill folder', () => {
      const r = refused(checkKitTree({ ...REPO, path: 'skill-a' }, COMMIT, tree({ 'skill-a/SKILL.md': '# a', [`skill-a/scripts/${Z}.sh`]: 'x' })));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain("a name in the package's scripts (");
    });
    it('manifest name: a marketplace plugin whose own manifest names it with a name the screen cannot show', () => {
      const t = marketTree([{ name: 'pkg-a', source: './p' }], { 'p/.claude-plugin/plugin.json': json({ name: Z }) });
      const r = refused(checkKitTree(MARKET, COMMIT, t));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toContain("a name in the package's manifest name (");
    });
    // An output style's place is listed in outputStyles and in otherLocations alike, and otherLocations is walked first, so the
    // outputStyles arm never answers alone: the refusal names otherLocations, and only both arms skipped let the name through.
    it('outputStyles: refused, through otherLocations, which holds every output style\'s place too', () => {
      const r = refused(checkKitTree(REPO, COMMIT, plugin({ [`${Z}/x.md`]: 'x' }, manifest({ outputStyles: `./${Z}` }))));
      expect(r.refusal).toBe('unholdable');
      expect(r.detail).toMatch(/a name in the package's (?:otherLocations|outputStyles) \(/);
    });
  });

  describe('names that only look like something (D-9957, security review)', () => {
    it.each([
      ['a combining grapheme joiner', 'scripts/a\u034Fb.sh'],
      ['a Khmer inherent vowel', 'scripts/a\u17B4b.sh'],
      ['a Mongolian free variation selector', 'scripts/a\u180Bb.sh'],
      ['a variation selector on a letter', 'scripts/a\uFE00b.sh'],
      ['a variation selector supplement', 'scripts/a\u{E0100}b.sh'],
      ['a tag character', 'scripts/a\u{E0041}b.sh'],
      ['an unassigned code point', 'scripts/a\u0378b.sh'],
      ['a private-use code point', 'scripts/a\uE000b.sh'],
      ['a lone surrogate', 'scripts/a\uD800b.sh'],
    ])('unholdable: %s', (_n, path) => {
      expect(refused(checkKitTree(REPO, COMMIT, plugin({ [path]: 'x' }))).refusal).toBe('unholdable');
    });
    it('a name with no visible base character is unshowable; an emoji with its presentation selector and ordinary names are not', () => {
      for (const bad of ['\u0301', ' \u0301', '\u00A0', ' ', '\u0301\u0302 \u2003', 'e\u0301\u034F']) expect(isShowableName(bad), JSON.stringify(bad)).toBe(false);
      for (const ok of ['e\u0301', 'caf\u00E9', '\u65E5\u672C', '\uD55C\uAE00', '\u{1F600}', '\u2764\uFE0F', 'a\u00A0b', 'a b']) expect(isShowableName(ok), JSON.stringify(ok)).toBe(true);
    });
    it('the reader refuses those names too', () => {
      const good = accepted(checkKitTree(REPO, COMMIT, plugin({ 'scripts/run.sh': 'x' })));
      const mk = (name: string) => readKitCheck({
        commit: COMMIT, source: { name: good.sourceName, location: 'owner-a/repo-a' },
        packages: [{ ...good.packages[0]!, parts: { ...good.packages[0]!.parts, scripts: [name] } }],
        tarSha256: 'b'.repeat(64), tarBytes: 1, listing: '', listingSha256: 'c'.repeat(64),
      });
      for (const bad of ['a\u034Fb', 'a\u180Bb', 'a\uFE00b', 'a\u{E0100}b', 'a\u{E0041}b', 'a\u0378b', 'a\uE000b', 'a\uD800b', '\u0301', '\u00A0\u0301']) {
        expect(mk(bad), JSON.stringify(bad)).toBeNull();
      }
      for (const ok of ['a\u00A0b', '\u2764\uFE0F.sh', 'e\u0301.sh', '\u{1F600}.sh']) expect(mk(ok), JSON.stringify(ok)).not.toBeNull();
    });
  });

  describe('the bounds count each package once it is packed (M1)', () => {
    it('over-size: a plugin at ./ beside a nested one packs the nested files twice', () => {
      const big = (n: number): Record<string, F> => Object.fromEntries(Array.from({ length: n }, (_x, i) => [`p/f${i}`, 'x'] as const));
      const entries = [{ name: 'pkg-a', source: './' }, { name: 'pkg-b', source: './p' }];
      // 1,200 files under p: once in the tree (fits), twice in the packs (2,400 plus the manifest)
      expect(refused(checkKitTree(MARKET, COMMIT, marketTree(entries, big(1200)))).refusal).toBe('over-size');
      expect(accepted(checkKitTree(MARKET, COMMIT, marketTree(entries, big(800)))).packages).toHaveLength(2);
    });
  });

  describe('a marketplace name beside the manifest\'s (M9)', () => {
    const market = (entryName: string, manifestName: string): KitTree =>
      marketTree([{ name: entryName, source: './p' }], { 'p/.claude-plugin/plugin.json': json({ name: manifestName }), 'p/README.md': 'r' });
    it('carries the manifest name when it differs from the entry\'s, and null when it does not', () => {
      expect(accepted(checkKitTree(MARKET, COMMIT, market('pkg-a', 'pkg-other'))).packages[0]).toMatchObject({ plugin: 'pkg-a', manifestName: 'pkg-other', name: 'pkg-a@market-a' });
      expect(accepted(checkKitTree(MARKET, COMMIT, market('pkg-a', 'pkg-a'))).packages[0]!.manifestName).toBeNull();
      expect(accepted(checkKitTree(REPO, COMMIT, plugin())).packages[0]!.manifestName).toBeNull();
    });
  });

  // F3 of review 6450, pinned as it is (not changed): an inline hooks object with no `hooks` wrapper is read as events by name, so
  // a `modules` list there is a hook event named `modules`, shown as a hook, and the package is hook-capable. Nothing is hidden.
  it('the manifest\'s inline hooks with no wrapper: a modules list is read as a hook event named modules', () => {
    expect(parts(plugin({}, manifest({ hooks: { modules: ['./r.js'] } }))).hookEvents).toEqual(['modules']);
  });
});

describe('checkKitTree: the entries at a plugin root the check does not know (D-9980)', () => {
  afterEach(removeTmpFixtures);
  const PM = '.claude-plugin/plugin.json';
  const plugin = (extra: Record<string, F> = {}, m: Record<string, unknown> = {}): KitTree => tree({ [PM]: json({ name: 'pkg-a', ...m }), ...extra });
  const parts = (t: KitTree, src: KitInstallSource = REPO) => accepted(checkKitTree(src, COMMIT, t)).packages[0]!.parts;

  it('1. a root settings.json (an agent key and a subagentStatusLine command) beside agents/x.md: listed', () => {
    const p = parts(plugin({ 'settings.json': json({ agent: 'x', subagentStatusLine: { type: 'command', command: 'run-a' } }), 'agents/x.md': 'x' }));
    expect(p.agents).toEqual(['x']);
    expect(p.unknownEntries).toEqual(['settings.json']);
  });
  it('2. an unknown root folder with a file in it: listed by its name, no trailing slash', () => {
    expect(parts(plugin({ 'assets/logo.png': 'png', 'assets/deep/more.txt': 'm' })).unknownEntries).toEqual(['assets']);
  });
  it('3. a root CLAUDE.md: listed', () => {
    expect(parts(plugin({ 'CLAUDE.md': '# c' })).unknownEntries).toEqual(['CLAUDE.md']);
  });
  it('4. a root README.md and LICENSE, and the other inert names: not listed', () => {
    expect(parts(plugin({ 'README.md': 'r', LICENSE: 'l' })).unknownEntries).toEqual([]);
    expect(parts(plugin({
      'README-extra/x.md': 'r', 'LICENCE.txt': 'l', 'LICENSES/a.txt': 'l', 'CHANGELOG.md': 'c', NOTICE: 'n', '.gitignore': 'g', '.gitattributes': 'a',
    })).unknownEntries).toEqual([]);
    // prefix match, case as written: a lower-case readme is not an inert name
    expect(parts(plugin({ 'readme.md': 'r' })).unknownEntries).toEqual(['readme.md']);
  });
  it('5. flows/ holding a template: not listed, and the template is shown', () => {
    const r = accepted(checkKitTree(REPO, COMMIT, plugin({ 'flows/flow-a.json': '{"a":1}' })));
    expect(r.packages[0]!.parts.unknownEntries).toEqual([]);
    expect(r.packages[0]!.templates).toEqual([{ path: 'flows/flow-a.json', text: '{"a":1}' }]);
  });
  it('6. a marketplace plugin whose source folder holds an unknown root entry: listed for that plugin only', () => {
    const t = marketTree([{ name: 'pkg-a', source: './p' }, { name: 'pkg-b', source: './q' }], {
      'p/.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'p/settings.json': json({ agent: 'x' }),
      'q/.claude-plugin/plugin.json': json({ name: 'pkg-b' }), 'q/README.md': 'r',
    });
    const r = accepted(checkKitTree(MARKET, COMMIT, t));
    expect(r.packages.map((p) => [p.name, p.parts.unknownEntries])).toEqual([['pkg-a@market-a', ['settings.json']], ['pkg-b@market-a', []]]);
    expect(parts(t, { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'pkg-a', ref: null }).unknownEntries).toEqual(['settings.json']);
  });

  it('every default location, flows/ and the manifest: none is listed', () => {
    expect(parts(plugin({
      'skills/s/SKILL.md': '# s', 'commands/c.md': 'c', 'agents/a.md': 'a', 'hooks/hooks.json': json({ hooks: { Stop: [] } }),
      'output-styles/o.md': 'o', 'workflows/w.js': 'w', 'themes/t.json': '{}', 'monitors/monitors.json': json([{ name: 'mon-a' }]),
      'bin/run-a': 'b', '.mcp.json': json({ 'srv-a': {} }), '.lsp.json': json({ 'lang-a': {} }), 'flows/f.json': '{}',
    })).unknownEntries).toEqual([]);
  });
  it('a default directory name held as a root file, or a default file name held as a folder, is not a default location', () => {
    expect(parts(plugin({ skills: 's', '.mcp.json/x': 'x' })).unknownEntries).toEqual(['.mcp.json', 'skills']);
  });
  it('the first segment of a path a manifest key names, resolved as the check resolves it, is known; its siblings are not', () => {
    const p = parts(plugin(
      { 'config/hooks.json': json({ hooks: { Stop: [] } }), 'config/other.txt': 'o', 'extra/s/SKILL.md': '# s', 'tools/lsp.json': json({ 'lang-a': {} }), 'look/t.json': '{}', 'stray/x': 'x' },
      { hooks: './config/hooks.json', skills: ['./a/../extra/s'], experimental: { themes: './look' }, lspServers: 'tools/lsp.json' },
    ));
    expect(p.hookEvents).toEqual(['Stop']);
    expect(p.skills).toEqual(['s']);
    expect(p.lspServers).toEqual(['lang-a']);
    expect(p.unknownEntries).toEqual(['stray']);
  });
  it('a manifest key naming a root settings.json or CLAUDE.md never makes it known: both are always listed', () => {
    const styles = parts(plugin({ 'settings.json': json({ agent: 'x' }) }, { outputStyles: './settings.json' }));
    expect(styles.otherLocations).toEqual(['settings.json']);
    expect(styles.unknownEntries).toEqual(['settings.json']);
    const themes = parts(plugin({ 'CLAUDE.md': '# c' }, { themes: './CLAUDE.md' }));
    expect(themes.otherLocations).toEqual(['CLAUDE.md']);
    expect(themes.unknownEntries).toEqual(['CLAUDE.md']);
    // matched without regard to case, listed under its own name as written
    expect(parts(plugin({ 'Settings.json': json({ agent: 'x' }) }, { themes: './Settings.json' })).unknownEntries).toEqual(['Settings.json']);
    // and through the Unicode fold a case-folding filesystem applies: U+017F long s is a showable letter, folded to s
    expect(isShowableName('\u017Fettings.json')).toBe(true);
    expect(parts(plugin({ '\u017Fettings.json': json({ agent: 'x' }) }, { themes: './\u017Fettings.json' })).unknownEntries).toEqual(['\u017Fettings.json']);
    // and through NFKC: U+FF53, a fullwidth s, is a showable letter that upper and lower case alone leave as it is (F1, call 6766)
    expect(isShowableName('\uFF53ettings.json')).toBe(true);
    expect('\uFF53ettings.json'.toUpperCase().toLowerCase()).not.toBe('settings.json');
    expect(parts(plugin({ '\uFF53ettings.json': json({ agent: 'x' }) }, { themes: './\uFF53ettings.json' })).unknownEntries).toEqual(['\uFF53ettings.json']);
    // an ordinary name a named-only key names stays known, as the ruling's "a path the manifest names" says
    expect(parts(plugin({ 'look/t.json': '{}' }, { outputStyles: './look' })).unknownEntries).toEqual([]);
  });
  it('claude.md and CLAUDE.MD, both named by a manifest key, are both listed: only the always-listed rule, through its case fold, lists them (M7)', () => {
    expect(parts(plugin({ 'claude.md': '# c', 'CLAUDE.MD': '# d' }, { themes: ['./claude.md', './CLAUDE.MD'] })).unknownEntries).toEqual(['CLAUDE.MD', 'claude.md']);
  });
  it('a root entry whose name the screen cannot show is refused unholdable, as any other part name is', () => {
    const r = refused(checkKitTree(REPO, COMMIT, plugin({ 'a\u200bb.txt': 'x' })));
    expect(r.refusal).toBe('unholdable');
    expect(r.detail).toContain('unknownEntries');
  });

  it('a skill folder is never read as a plugin root: its own unknown entries are not listed (it is packed under skills/<skill>/)', () => {
    const r = accepted(checkKitTree({ ...REPO, path: 'skill-a' }, COMMIT, tree({ 'skill-a/SKILL.md': '# a', 'skill-a/settings.json': '{}', 'skill-a/assets/x': 'x' })));
    expect(r.packages[0]).toMatchObject({ wrapped: true });
    expect(r.packages[0]!.parts.unknownEntries).toEqual([]);
  });
  it('a whole marketplace\'s own root is no plugin root when every source is a folder below it', () => {
    const t = marketTree([{ name: 'pkg-a', source: './p' }], { 'p/.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'assets/x': 'x', 'settings.json': '{}' });
    expect(parts(t, MARKET).unknownEntries).toEqual([]);
  });
  it('a whole marketplace\'s own root is a plugin root when a source is ./: its other entries are listed, a nested plugin\'s folder among them', () => {
    const t = marketTree([{ name: 'pkg-a', source: './' }, { name: 'pkg-b', source: './p' }], {
      '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'p/.claude-plugin/plugin.json': json({ name: 'pkg-b' }), 'assets/x': 'x',
    });
    const r = accepted(checkKitTree(MARKET, COMMIT, t));
    expect(r.packages.map((p) => [p.name, p.parts.unknownEntries])).toEqual([['pkg-a@market-a', ['assets', 'p']], ['pkg-b@market-a', []]]);
  });

  it('.git at the top of the fetched tree is never walked, so the check neither lists nor counts it', () => {
    const dir = mkTmp('kit-check-git-');
    mkdirSync(path.join(dir, '.git', 'objects'), { recursive: true });
    writeFileSync(path.join(dir, '.git', 'config'), '[core]\n');
    writeFileSync(path.join(dir, '.git', 'objects', 'x.json'), '{}');
    mkdirSync(path.join(dir, '.claude-plugin'));
    writeFileSync(path.join(dir, PM), json({ name: 'pkg-a' }));
    const r = accepted(checkKitTree(REPO, COMMIT, readKitTree(dir)));
    expect(r.packages[0]!.parts.unknownEntries).toEqual([]);
    expect(r.packages[0]!.files).toBe(1);
  });
});

// D-9997: the box places a package's files as they are and writes no manifest for a marketplace entry, so a key that stands for a
// default location on the entry (or on the plugin.json) does not travel with the files: a default file that is present is live
// once placed. Each key that can stand for a default is probed through a marketplace entry (with no plugin.json, and beside a
// plugin.json that does not carry the key) and through a plugin.json; the default file is either read (its parts listed, its hooks
// counted) or the package is refused, the default named (D-9970's replace rule).
describe('checkKitTree: a default file that is present is read or refused, whatever a key declares (D-9997)', () => {
  const hooked = (ev: string): string => `---\nname: x\nhooks:\n  ${ev}:\n    - x: 1\n---\n`;
  const VIAS = ['a marketplace entry', 'a marketplace entry beside a plugin.json without the key', 'a plugin.json'] as const;
  type Via = typeof VIAS[number];
  /** The tree and source of a plugin `p` whose files are `files` and whose `key` is declared through `via`. */
  const through = (via: Via, key: Record<string, unknown>, files: Record<string, F>): { t: KitTree; src: KitInstallSource } => {
    if (via === 'a plugin.json') return { t: tree({ '.claude-plugin/plugin.json': json({ name: 'p', ...key }), ...files }), src: REPO };
    const under = Object.fromEntries(Object.entries(files).map(([k, v]) => [`p/${k}`, v]));
    const manifest: Record<string, F> = via === 'a marketplace entry' ? {} : { 'p/.claude-plugin/plugin.json': json({ name: 'p' }) };
    return { t: marketTree([{ name: 'p', source: './p', ...key }], { ...under, ...manifest }), src: MARKET };
  };
  const partsVia = (via: Via, key: Record<string, unknown>, files: Record<string, F>) => {
    const { t, src } = through(via, key, files);
    return accepted(checkKitTree(src, COMMIT, t)).packages[0]!.parts;
  };
  const refusedVia = (via: Via, key: Record<string, unknown>, files: Record<string, F>): { refusal: string; detail: string } => {
    const { t, src } = through(via, key, files);
    return refused(checkKitTree(src, COMMIT, t));
  };

  // Rows that were holes at f707dbcc20: the root SKILL.md was no hook carrier once a skills key or a skills/ folder stood.
  const ROOT_SKILL: [string, Record<string, unknown>, Record<string, F>, Record<string, string[]>][] = [
    ['1a. skills naming another folder, beside a hooked root SKILL.md (the review\'s case)', { skills: './sk' },
      { 'sk/a/SKILL.md': '# a', 'SKILL.md': hooked('Stop') }, { skills: ['a'], hookEvents: ['Stop'], otherLocations: ['SKILL.md'] }],
    ['1b. skills as an empty list, beside a hooked root SKILL.md', { skills: [] },
      { 'SKILL.md': hooked('Stop') }, { skills: [], hookEvents: ['Stop'], otherLocations: ['SKILL.md'] }],
    ['1c. no skills key, a skills/ folder beside a hooked root SKILL.md', {},
      { 'skills/b/SKILL.md': '# b', 'SKILL.md': hooked('Stop') }, { skills: ['b'], hookEvents: ['Stop'], otherLocations: ['SKILL.md'] }],
  ];
  for (const via of VIAS) {
    it.each(ROOT_SKILL)(`%s, through ${via}: the root SKILL.md's hooks are counted and it is listed`, (_n, key, files, want) => {
      expect(partsVia(via, key, files)).toMatchObject(want);
    });
    it(`manifest-unreadable: a root SKILL.md beside a skills key, through ${via}, whose frontmatter is not read or whose text is not carried`, () => {
      for (const root of ['---\nname: x\nhooks: {Stop: []}\n---\n', '---\nname: x\nhooks:\n  Stop:\n', { bytes: 9 }] as F[]) {
        const r = refusedVia(via, { skills: './sk' }, { 'sk/a/SKILL.md': '# a', 'SKILL.md': root });
        expect(r.refusal, JSON.stringify(root)).toBe('manifest-unreadable');
        expect(r.detail, JSON.stringify(root)).toContain('SKILL.md');
      }
    });
  }
  it('a root SKILL.md a skills key names is a skill, listed under skills and not again as another place', () => {
    for (const via of VIAS) {
      expect(partsVia(via, { skills: './SKILL.md' }, { 'SKILL.md': hooked('Stop') }), via).toMatchObject({ skills: ['p'], hookEvents: ['Stop'], otherLocations: [] });
    }
  });

  // Rows that were already read at f707dbcc20: the key merges with or adds to its default, and the default file is read beside it.
  const READ: [string, Record<string, unknown>, Record<string, F>, Record<string, string[]>][] = [
    ['1d. skills naming another folder, beside skills/ holding a hooked skill', { skills: './sk' },
      { 'sk/a/SKILL.md': '# a', 'skills/b/SKILL.md': hooked('Stop') }, { skills: ['a', 'b'], hookEvents: ['Stop'] }],
    ['4a. hooks inline, beside hooks/hooks.json', { hooks: { SessionEnd: [] } },
      { 'hooks/hooks.json': json({ hooks: { Stop: [] } }) }, { hookEvents: ['SessionEnd', 'Stop'] }],
    ['4b. hooks naming another file, beside hooks/hooks.json', { hooks: './h.json' },
      { 'h.json': json({ hooks: { SessionEnd: [] } }), 'hooks/hooks.json': json({ hooks: { Stop: [] } }) }, { hookEvents: ['SessionEnd', 'Stop'] }],
    ['5. mcpServers inline, beside .mcp.json', { mcpServers: { 'srv-b': {} } },
      { '.mcp.json': json({ mcpServers: { 'srv-a': {} } }) }, { mcpServers: ['srv-a', 'srv-b'] }],
    ['8. lspServers naming another file, beside .lsp.json', { lspServers: './l.json' },
      { 'l.json': json({ 'lang-b': {} }), '.lsp.json': json({ 'lang-a': {} }) }, { lspServers: ['lang-a', 'lang-b'] }],
  ];
  // Rows that were already refused at f707dbcc20 (D-9970's replace rule): content left in the replaced default is refused, named.
  const REFUSED: [string, Record<string, unknown>, Record<string, F>, string][] = [
    ['2. agents naming another folder, beside a hooked agents/x.md', { agents: './ag' },
      { 'ag/e.md': 'e', 'agents/x.md': hooked('SubagentStop') }, 'agents/'],
    ['3. commands naming another folder, beside a hooked commands/x.md', { commands: './cm' },
      { 'cm/d.md': 'd', 'commands/x.md': hooked('Stop') }, 'commands/'],
    ['6. outputStyles naming another folder, beside output-styles/', { outputStyles: './os' },
      { 'os/x.md': 'x', 'output-styles/o.md': 'o' }, 'output-styles/'],
    ['7a. monitors naming another file, beside monitors/monitors.json', { monitors: './m.json' },
      { 'm.json': json([{ name: 'mon-y' }]), 'monitors/monitors.json': json([{ name: 'mon-a', command: 'x' }]) }, 'monitors/monitors.json'],
    ['7b. monitors inline, beside monitors/monitors.json', { monitors: [{ name: 'mon-z' }] },
      { 'monitors/monitors.json': json([{ name: 'mon-a', command: 'x' }]) }, 'monitors/monitors.json'],
    ['7c. experimental.monitors naming another file, beside monitors/monitors.json', { experimental: { monitors: './m.json' } },
      { 'm.json': json([{ name: 'mon-y' }]), 'monitors/monitors.json': json([{ name: 'mon-a', command: 'x' }]) }, 'monitors/monitors.json'],
    ['9. workflows naming another folder, beside workflows/', { workflows: './wf' },
      { 'wf/y.js': 'y', 'workflows/w.js': 'w' }, 'workflows/'],
    ['10a. themes naming another folder, beside themes/', { themes: './th' },
      { 'th/z.json': '{}', 'themes/t.json': '{}' }, 'themes/'],
    ['10b. experimental.themes naming another folder, beside themes/', { experimental: { themes: './th' } },
      { 'th/z.json': '{}', 'themes/t.json': '{}' }, 'themes/'],
  ];
  for (const via of VIAS) {
    it.each(READ)(`%s, through ${via}: the default is read beside the key`, (_n, key, files, want) => {
      expect(partsVia(via, key, files)).toMatchObject(want);
    });
    it.each(REFUSED)(`%s, through ${via}: manifest-unreadable, the default named`, (_n, key, files, at) => {
      const r = refusedVia(via, key, files);
      expect(r.refusal).toBe('manifest-unreadable');
      expect(r.detail).toContain(at);
    });
  }
});
