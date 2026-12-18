// Kit W25, Task 3: the install check (`shared/kitCheck.ts`), one decider over an in-memory tree. One case per rule and one per
// refusal word; every refusal asserts its word and that no `packages` field is answered.
import { describe, it, expect } from 'vitest';
import {
  KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES, KIT_TEMPLATE_MAX, KIT_TEMPLATE_MAX_BYTES, checkKitTree, sourceNameTakenOf,
  type KitTree, type KitTreeEntry,
} from '../../shared/kitCheck.js';
import { KIT_CHECK_LIMITS, readKitCheck, type KitInstallSource } from '../../shared/kitInstall.js';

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
    expect(r.packages[0]!.parts).toEqual({ skills: [], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [] });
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
        'skills/skill-b/SKILL.md': '# no frontmatter\nhooks:\n  Stop:\n',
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

  describe('links', () => {
    it('lists a link under scripts/ or bin/ as a script', () => {
      const t = plugin({ 'scripts/real.sh': 'r', 'scripts/alias.sh': { link: 'real.sh' }, 'bin/tool': { link: '../scripts/real.sh' }, 'lib/other': { link: '../README' } });
      expect(parts(t).scripts).toEqual(['bin/tool', 'scripts/alias.sh', 'scripts/real.sh']);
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

describe('sourceNameTakenOf', () => {
  const check = { source: { name: 'owner-a-repo-a', location: 'owner-a/repo-a' } };
  it('is true when another location holds the name', () => {
    expect(sourceNameTakenOf(check, [{ name: 'owner-a-repo-a', location: 'owner-b/repo-a' }])).toBe(true);
  });
  it('is false for the same location (case aside), another name, or no sources', () => {
    expect(sourceNameTakenOf(check, [{ name: 'owner-a-repo-a', location: 'owner-a/repo-a' }])).toBe(false);
    expect(sourceNameTakenOf(check, [{ name: 'owner-a-repo-a', location: 'Owner-A/Repo-A' }])).toBe(false);
    expect(sourceNameTakenOf(check, [{ name: 'market-a', location: 'owner-b/market-a' }])).toBe(false);
    expect(sourceNameTakenOf(check, [])).toBe(false);
  });
  it('is true when any one of several sources holds the name elsewhere', () => {
    expect(sourceNameTakenOf(check, [{ name: 'market-a', location: 'x/y' }, { name: 'owner-a-repo-a', location: 'owner-a/other' }])).toBe(true);
  });
});
