// Kit wave 23 PR B, slice 3, the parts of the capture's words and binding that the pinned scenarios (`twg-capture.test.ts`) leave
// open: the one reader of the source and of the recorded contract, the reserved source name in the box's own check, the source row,
// and the gateway row's package. Pure functions and a fixture database; nothing is fetched.
import { describe, expect, it, vi } from 'vitest';
import { GATEWAY_SERVICES } from '../../shared/gateway.js';
import { checkKitTree, type KitTree } from '../../shared/kitCheck.js';
import {
  KIT_TWG_PLUGIN, KIT_TWG_RECORD_LIMITS, KIT_TWG_SOURCE_NAME, readKitCheck, readKitInstallSource, readTwgMeasured, type KitCheck, type KitInstallSource,
} from '../../shared/kitInstall.js';
import { TWG_MANIFEST, TWG_RELEASE } from '../../shared/twgManifest.js';
import { checkMatchesSource, sourceNameTakenOf, sourceRowOf, twgContentIdOf } from '../src/kit/installDecide.js';
import { createInstallLane } from '../src/kit/installLane.js';
import { installViewOf, installsView, markInstall, recordCheck, recordInstall, startInstall } from '../src/kit/kitStore.js';
import { checkOf, idOf, openFresh } from './kitInstallFixtures.js';

const ASKED = { kind: 'twg-release', manifest: TWG_MANIFEST.id } as const satisfies KitInstallSource;
const RECORD = {
  v: 1, manifest: TWG_MANIFEST.id, version: TWG_RELEASE.version, sha256: TWG_RELEASE.sha256,
  leaves: { 'jira workitem get': { options: ['--fields', '-o'], positionals: 1 } }, upgrade: { exit: 4, code: 'UPGRADE_REQUIRED', message: 'no longer supported' },
} as const;
/** A capture's check, bound to this server's pins, then changed by `over`. */
const captured = (over: Record<string, unknown> = {}): Record<string, unknown> => {
  const plain = checkOf({ plugins: [KIT_TWG_PLUGIN], source: KIT_TWG_SOURCE_NAME, twg: RECORD });
  const commit = twgContentIdOf(TWG_MANIFEST.id, TWG_RELEASE.sha256, plain.tarSha256);
  return { ...plain, commit, source: { name: KIT_TWG_SOURCE_NAME, location: TWG_MANIFEST.id }, packages: plain.packages.map((p) => ({ ...p, version: commit.slice(0, 12) })), ...over };
};
const read = (v: unknown): KitCheck => { const c = readKitCheck(v); if (c === null) throw new Error('the fixture is off the reader\'s grammar'); return c; };

describe('the twg-release source', () => {
  it('carries a manifest id and nothing else', () => {
    expect(readKitInstallSource(ASKED)).toEqual(ASKED);
    for (const bad of [
      { kind: 'twg-release' }, { ...ASKED, ref: null }, { ...ASKED, version: '1.5.0' }, { ...ASKED, address: 'https://example.invalid/x' },
      { kind: 'twg-release', manifest: '' }, { kind: 'twg-release', manifest: 'twg-manifest-0' }, { kind: 'twg-release', manifest: '../twg-manifest-2' },
      { kind: 'twg-release', manifest: 2 }, { kind: 'twg-release', manifest: 'twg-manifest-2\n' },
    ]) expect(readKitInstallSource(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('the recorded contract in a check', () => {
  it('is required under its own source name and refused under any other', () => {
    expect(read(captured()).twg).toEqual(RECORD);
    const { twg: _twg, ...without } = captured();
    expect(readKitCheck(without)).toBeNull();
    expect(readKitCheck({ ...checkOf(), twg: RECORD })).toBeNull();
  });

  it('is read whole: an extra field, a path, option or count off its grammar, or one past a limit is not a record', () => {
    const leaf = { options: ['--fields'], positionals: 1 };
    expect(readTwgMeasured({ 'jira workitem get': leaf }, null)).toEqual({ leaves: { 'jira workitem get': leaf }, upgrade: 'unmeasured' });
    expect(readTwgMeasured({}, 'unmeasured')).toEqual({ leaves: {}, upgrade: 'unmeasured' });
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`leaf-${i}`, leaf]));
    expect(readTwgMeasured(many(KIT_TWG_RECORD_LIMITS.leaves), null)).not.toBeNull();
    for (const [what, leaves, upgrade] of [
      ['too many leaves', many(KIT_TWG_RECORD_LIMITS.leaves + 1), null],
      ['a path with a capital', { 'Jira get': leaf }, null],
      ['a leaf with another field', { get: { ...leaf, run: 'x' } }, null],
      ['an option that is no option', { get: { options: ['fields'], positionals: 0 } }, null],
      ['too many options', { get: { options: Array.from({ length: KIT_TWG_RECORD_LIMITS.options + 1 }, () => '--a'), positionals: 0 } }, null],
      ['a negative count', { get: { options: [], positionals: -1 } }, null],
      ['too many positionals', { get: { options: [], positionals: KIT_TWG_RECORD_LIMITS.positionals + 1 } }, null],
      ['leaves that are a list', [leaf], null],
      ['a refusal with another field', {}, { exit: 1, code: null, message: 'a', more: 1 }],
      ['a refusal over two lines', {}, { exit: 1, code: null, message: 'a\nb' }],
      ['a refusal with no exit', {}, { code: null, message: 'a' }],
      ['a long refusal', {}, { exit: 1, code: null, message: 'a'.repeat(KIT_TWG_RECORD_LIMITS.messageChars + 1) }],
      ['a missing refusal', {}, undefined],
    ] as const) expect(readTwgMeasured(leaves, upgrade), what).toBeNull();
    for (const over of [{ v: 2 }, { version: '1.5' }, { sha256: 'e3' }, { manifest: 'other' }, { extra: 1 }]) {
      expect(readKitCheck(captured({ twg: { ...RECORD, ...over } })), JSON.stringify(over)).toBeNull();
    }
  });
});

describe('the binding to this server\'s pins', () => {
  it('takes its own release, and names what differs otherwise', () => {
    expect(checkMatchesSource(read(captured()), ASKED)).toEqual({ ok: true });
    const other = 'twg-manifest-9';
    for (const [what, check, asked, says] of [
      ['another manifest asked for', captured(), { ...ASKED, manifest: other }, /another manifest/],
      ['another manifest answered', captured({ source: { name: KIT_TWG_SOURCE_NAME, location: other } }), ASKED, /another manifest/],
      ['a contract of another version', captured({ twg: { ...RECORD, version: '1.5.1' } }), ASKED, /another release/],
      ['another plugin', captured({ packages: (captured()['packages'] as Record<string, unknown>[]).map((p) => ({ ...p, plugin: 'pkg-a', name: `pkg-a@${KIT_TWG_SOURCE_NAME}` })), listing: '', listingSha256: 'a'.repeat(64) }), ASKED, /exactly the package/],
      ['a version that is not the id\'s', captured({ packages: (captured()['packages'] as Record<string, unknown>[]).map((p) => ({ ...p, version: '0'.repeat(12) })) }), ASKED, /works out/],
      ['an id that shares only the version\'s twelve characters', captured({ commit: `${String(captured()['commit']).slice(0, 12)}${'0'.repeat(28)}` }), ASKED, /works out/],
    ] as const) {
      const r = checkMatchesSource(read(check), asked);
      expect(r, what).toMatchObject({ ok: false, refusal: 'check-mismatch', detail: expect.stringMatching(says) });
    }
  });

  it('refuses the reserved name to a repository, in that name\'s own word', () => {
    expect(checkMatchesSource(read(captured()), { kind: 'repo', repo: 'twg/release', path: null, ref: null })).toMatchObject({ ok: false, refusal: 'source-name-taken' });
  });
});

describe('the reserved name on the test box', () => {
  const tree = (files: Record<string, string>): KitTree => ({
    entries: Object.entries(files).map(([path, text]) => ({ path, kind: 'file' as const, bytes: text.length, exec: false, target: null })), texts: new Map(Object.entries(files)),
  });
  const plugin = (name: string): Record<string, string> => ({ '.claude-plugin/plugin.json': JSON.stringify({ name }), 'skills/twg/SKILL.md': 'x' });

  it('no repository and no marketplace is checked under it; the release\'s own tree is', () => {
    const market = tree({ '.claude-plugin/marketplace.json': JSON.stringify({ name: KIT_TWG_SOURCE_NAME, plugins: [{ name: 'pkg-a', source: './' }] }), ...plugin('pkg-a') });
    for (const [what, source, t] of [
      ['a repository', { kind: 'repo', repo: 'Twg/Release', path: null, ref: null }, tree(plugin('pkg-a'))],
      ['a marketplace', { kind: 'marketplace', repo: 'owner-a/repo-a', ref: null }, market],
      ['a plugin of it', { kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', ref: null }, market],
    ] as const) expect(checkKitTree(source, 'c'.repeat(40), t), what).toMatchObject({ ok: false, refusal: 'source-name-taken' });
    const own = checkKitTree(ASKED, 'c'.repeat(40), tree(plugin(KIT_TWG_PLUGIN)));
    expect(own).toMatchObject({ ok: true, sourceName: KIT_TWG_SOURCE_NAME });
    expect(own.ok && own.packages.map((p) => p.name)).toEqual([`${KIT_TWG_PLUGIN}@${KIT_TWG_SOURCE_NAME}`]);
    expect(checkKitTree(ASKED, 'c'.repeat(40), tree(plugin('pkg-a')))).toMatchObject({ ok: false, refusal: 'no-manifest' });
    expect(checkKitTree(ASKED, 'c'.repeat(40), tree({ 'skills/twg/SKILL.md': 'x' }))).toMatchObject({ ok: false, refusal: 'no-manifest' });
  });
});

describe('the package\'s name and its source row', () => {
  it('the gateway\'s twg row reads the name the install lane stores', () => {
    expect(GATEWAY_SERVICES.twg).toMatchObject({ kind: 'cli', package: `${KIT_TWG_PLUGIN}@${KIT_TWG_SOURCE_NAME}` });
    expect(read(captured()).packages.map((p) => p.name)).toEqual([(GATEWAY_SERVICES.twg as { package: string }).package]);
  });

  it('is stored as the release\'s own address, so a later manifest is not another source', () => {
    const row = sourceRowOf({ name: KIT_TWG_SOURCE_NAME, location: TWG_MANIFEST.id });
    expect(row).toEqual({ kind: 'other', location: 'https://teamwork-graph.atlassian.com' });
    expect(sourceNameTakenOf({ name: KIT_TWG_SOURCE_NAME, location: 'twg-manifest-3' }, row)).toBe(false);
    expect(sourceNameTakenOf({ name: KIT_TWG_SOURCE_NAME, location: TWG_MANIFEST.id }, { kind: 'github', location: row.location })).toBe(true);
    expect(sourceNameTakenOf({ name: KIT_TWG_SOURCE_NAME, location: TWG_MANIFEST.id }, { kind: 'other', location: 'https://example.invalid' })).toBe(true);

    const db = openFresh();
    startInstall(db, { id: idOf(1), at: 1_000, actor: 'actor-a', source: ASKED });
    expect(recordCheck(db, idOf(1), 1_100, { kind: 'checked', check: read(captured()) }).ok).toBe(true);
    markInstall(db, idOf(1), ['checked'], 'placing');
    const view = installViewOf(db, idOf(1), 1_200);
    if (view.kind !== 'read' || view.value === null) throw new Error('no install');
    const [pkg] = view.value.check!.packages;
    expect(recordInstall(db, view.value, [{ name: pkg!.name, version: pkg!.version, outcome: 'staged' }], false, 'actor-a', 1_300)).toEqual({ ok: true });
    expect(db.prepare('SELECT name, kind, location, trusted FROM kit_sources').all().map((r) => ({ ...r }))).toEqual([{ name: KIT_TWG_SOURCE_NAME, ...row, trusted: 0 }]);
    db.close();
  });
});

describe('a contract that could not be kept', () => {
  it('leaves the package to be decided on, and says the capture must run again', async () => {
    const db = openFresh();
    db.exec('DROP TABLE kit_twg_records');
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const lane = createInstallLane({
        db: () => db, admin: () => undefined, now: () => 1_000,
        io: () => ({ testboxKit: async (r) => ({ ok: true, reply: { t: 'kit.state', installId: r.installId, state: 'ended', refusal: null, detail: null, check: read(captured()) } }) }),
      });
      lane.start('actor-a', ASKED);
      await lane.drain();
      const list = installsView(db, 1_000);
      expect(list.kind === 'read' && list.value[0]).toMatchObject({ state: 'checked', detail: expect.stringMatching(/could not be recorded .*Capture it again/) });
    } finally { warned.mockRestore(); db.close(); }
  });
});
