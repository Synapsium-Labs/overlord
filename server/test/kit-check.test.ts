// Kit W25, Task 3: the install check (`shared/kitCheck.ts`), one decider over an in-memory tree. One case per rule and one per
// refusal word; every refusal asserts its word and that no `packages` field is answered.
import { describe, it, expect } from 'vitest';
import {
  KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES, KIT_TEMPLATE_MAX, KIT_TEMPLATE_MAX_BYTES, checkKitTree, sourceNameTakenOf,
  type KitTree, type KitTreeEntry,
} from '../../shared/kitCheck.js';
import { readKitCheck, type KitInstallSource } from '../../shared/kitInstall.js';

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
    expect(r.packages[0]!.parts.scripts).toEqual(['bin/tool', 'run.sh', 'scripts/x.txt', 'scripts/y.sh']);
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
  it('ignores a hooks.json and a template whose text the tree does not carry', () => {
    const t = tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }), 'hooks/hooks.json': { bytes: 5 }, 'flows/a.json': { bytes: 5 } });
    const r = accepted(checkKitTree(REPO, COMMIT, t));
    expect(r.packages[0]!.parts.hookEvents).toEqual([]);
    expect(r.packages[0]!.templates).toEqual([]);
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
    ['a marketplace name holding @', MARKET, marketTree([{ name: 'pkg-a', source: './p' }], { 'p/x': 'x' }, 'market@a'), COMMIT],
    ['a marketplace name starting with a dot', MARKET, marketTree([{ name: 'pkg-a', source: './p' }], { 'p/x': 'x' }, '.market'), COMMIT],
    ['an entry directory the store cannot name', MARKET, marketTree([{ name: 'pkg-a', source: './a b' }], { 'a b/x': 'x' }), COMMIT],
  ] as const)('unholdable: %s', (_n, source, t, commit) => {
    expect(refused(checkKitTree(source, commit, t)).refusal).toBe('unholdable');
  });
  it('unholdable: a repository whose owner and name make a source name past the store grammar', () => {
    const source = { ...REPO, repo: `${'o'.repeat(39)}/${'r'.repeat(100)}` };
    expect(refused(checkKitTree(source, COMMIT, tree({ '.claude-plugin/plugin.json': json({ name: 'pkg-a' }) }))).refusal).toBe('unholdable');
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
