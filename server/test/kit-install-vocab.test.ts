// Kit W25, Task 2: the install vocabulary (`shared/kitInstall.ts`), its two nested readers, the four test box frames and the
// op's request and reply readers. One reader per wire shape: each refuses a shape it does not accept, an extra field included.
import { describe, it, expect } from 'vitest';
import {
  KIT_DELIVERY_REFUSALS, KIT_DELIVERY_REFUSAL_MAP, KIT_DELIVERY_REFUSAL_SENTENCE, KIT_FETCH_REFUSALS, KIT_FETCH_REFUSAL_MAP,
  KIT_FETCH_REFUSAL_SENTENCE, KIT_INSTALL_STATES, KIT_INSTALL_TTL_MS, kitListingText, readKitCheck, readKitInstallSource,
  type KitCheck,
} from '../../shared/kitInstall.js';
import { readTestboxFrame, TESTBOX_FRAME_TYPE_MAP, TESTBOX_PROTO } from '../../shared/testbox.js';
import {
  TESTBOX_KIT_DEADLINE_MS, TESTBOX_KIT_OP, readTestboxKitReply, readTestboxKitReq, type TestboxKitReq,
} from '../../shared/agent-protocol.js';

const ID = 'a'.repeat(32);
const SHA = 'b'.repeat(64);
const COMMIT = 'c'.repeat(40);

describe('readKitInstallSource', () => {
  const repo = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };
  it('reads the three kinds', () => {
    expect(readKitInstallSource(repo)).toEqual(repo);
    expect(readKitInstallSource({ ...repo, path: 'pkgs/pkg-a', ref: 'v1.0.0' })).toEqual({ ...repo, path: 'pkgs/pkg-a', ref: 'v1.0.0' });
    for (const ref of ['refs/heads/main', 'refs/tags/v1', 'pull/1/head']) expect(readKitInstallSource({ ...repo, ref })).toEqual({ ...repo, ref });
    const mp = { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'skill-a', ref: 'main' };
    expect(readKitInstallSource(mp)).toEqual(mp);
    const m = { kind: 'marketplace', repo: 'owner-a/market-a', ref: null };
    expect(readKitInstallSource(m)).toEqual(m);
  });

  it.each([
    ['an extra field on a repo', { ...repo, extra: 1 }],
    ['an extra field on a marketplace', { kind: 'marketplace', repo: 'owner-a/market-a', ref: null, extra: 1 }],
    ['a missing field', { kind: 'repo', repo: 'owner-a/repo-a', path: null }],
    ['an unknown kind', { ...repo, kind: 'url' }],
    ['a repo with no owner', { ...repo, repo: 'repo-a' }],
    ['an owner starting with a dash', { ...repo, repo: '-a/repo-a' }],
    ['an owner of 40 characters', { ...repo, repo: `${'a'.repeat(40)}/repo-a` }],
    ['a repo name with a space', { ...repo, repo: 'owner-a/repo a' }],
    ['a repo name of 101 characters', { ...repo, repo: `owner-a/${'a'.repeat(101)}` }],
    ['a repo name of .', { ...repo, repo: 'owner-a/.' }],
    ['a repo name of ..', { ...repo, repo: 'owner-a/..' }],
    ['a marketplace repo named ..', { kind: 'marketplace', repo: 'owner-a/..', ref: null }],
    ['a ref holding ..', { ...repo, ref: 'a..b' }],
    ['a ref starting with a dash', { ...repo, ref: '-x' }],
    ['a ref starting with a slash', { ...repo, ref: '/x' }],
    ['a ref holding //', { ...repo, ref: 'a//b' }],
    ['a ref of 129 characters', { ...repo, ref: 'a'.repeat(129) }],
    ['an empty ref', { ...repo, ref: '' }],
    ['a pull ref', { ...repo, ref: 'refs/pull/1/head' }],
    ['a merge ref', { ...repo, ref: 'refs/pull/1/merge' }],
    ['a full ref outside branches and tags', { ...repo, ref: 'refs/notes/x' }],
    ['a pull ref on a marketplace plugin', { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'skill-a', ref: 'refs/pull/2/head' }],
    ['a pull ref on a marketplace', { kind: 'marketplace', repo: 'owner-a/market-a', ref: 'refs/pull/2/head' }],
    ['a path with a .. segment', { ...repo, path: 'a/../b' }],
    ['a path that is ..', { ...repo, path: '..' }],
    ['a path with a . segment', { ...repo, path: './a' }],
    ['an absolute path', { ...repo, path: '/a' }],
    ['a path with an empty segment', { ...repo, path: 'a//b' }],
    ['a path of 257 bytes', { ...repo, path: 'a'.repeat(257) }],
    ['a plugin with an @', { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'a@b', ref: null }],
    ['an uppercase plugin', { kind: 'marketplace-plugin', repo: 'owner-a/market-a', plugin: 'Skill-a', ref: null }],
    ['an array', []],
    ['null', null],
    ['a string', 'owner-a/repo-a'],
  ])('refuses %s', (_why, v) => {
    expect(readKitInstallSource(v)).toBeNull();
  });

  it('accepts a path of exactly 256 bytes and a dotted segment name', () => {
    expect(readKitInstallSource({ ...repo, path: 'a'.repeat(256) })).not.toBeNull();
    expect(readKitInstallSource({ ...repo, path: 'a/.hidden/b..c' })).not.toBeNull();
  });
});

describe('the refusal vocabularies', () => {
  it('every fetch refusal and every delivery refusal has a sentence, and each table is exactly its map', () => {
    expect(Object.keys(KIT_FETCH_REFUSAL_SENTENCE).sort()).toEqual([...KIT_FETCH_REFUSALS].sort());
    expect(Object.keys(KIT_DELIVERY_REFUSAL_SENTENCE).sort()).toEqual([...KIT_DELIVERY_REFUSALS].sort());
    expect(KIT_FETCH_REFUSALS).toEqual(Object.keys(KIT_FETCH_REFUSAL_MAP));
    expect(KIT_DELIVERY_REFUSALS).toEqual(Object.keys(KIT_DELIVERY_REFUSAL_MAP));
    for (const s of [...Object.values(KIT_FETCH_REFUSAL_SENTENCE), ...Object.values(KIT_DELIVERY_REFUSAL_SENTENCE)]) {
      expect(s).toMatch(/^[A-Z].*\.$/);
      expect(s.length).toBeLessThan(140);
    }
  });

  it('interrupted is in both, with a sentence of its own in each', () => {
    expect(KIT_FETCH_REFUSALS).toContain('interrupted');
    expect(KIT_DELIVERY_REFUSALS).toContain('interrupted');
    expect(KIT_FETCH_REFUSAL_SENTENCE.interrupted).not.toBe(KIT_DELIVERY_REFUSAL_SENTENCE.interrupted);
  });

  it('the manifest-unreadable and unholdable sentences name the causes they cover (a link, a replaced folder; an unshowable part name, a refused link target)', () => {
    expect(KIT_FETCH_REFUSAL_SENTENCE['manifest-unreadable']).toMatch(/link/);
    expect(KIT_FETCH_REFUSAL_SENTENCE['manifest-unreadable']).toMatch(/replaced/);
    expect(KIT_FETCH_REFUSAL_SENTENCE.unholdable).toMatch(/part name/);
    expect(KIT_FETCH_REFUSAL_SENTENCE.unholdable).toMatch(/link/);
  });

  it('keeps the words the plan names', () => {
    expect(KIT_FETCH_REFUSAL_SENTENCE['over-size']).toBe('The package is larger than the store takes (64 MiB or 2,000 files).');
    // 15, and the Atlassian CLI release's two (Kit wave 23): the release that fails a check, and the box not applied yet.
    expect(KIT_FETCH_REFUSALS).toHaveLength(17);
    expect(KIT_DELIVERY_REFUSALS).toHaveLength(17);
    // M7 (check-mismatch, store-unreadable), M3 (kit-disk-full) and D-9971 (seed-first): each has its own sentence
    for (const w of ['check-mismatch', 'store-unreadable'] as const) expect(KIT_FETCH_REFUSAL_SENTENCE[w].length).toBeGreaterThan(10);
    for (const w of ['kit-disk-full', 'seed-first'] as const) expect(KIT_DELIVERY_REFUSAL_SENTENCE[w].length).toBeGreaterThan(10);
    expect(KIT_INSTALL_STATES).toEqual(['fetching', 'checked', 'refused', 'placing', 'stored', 'delivery-failed', 'declined', 'expired']);
    expect(KIT_INSTALL_TTL_MS).toBe(24 * 3_600_000);
  });
});

describe('kitListingText', () => {
  it('prefixes each package, sorts lines and packages by bytes, and ends every line with a newline', () => {
    const text = kitListingText([
      { name: 'pkg-b@market-a', lines: ['z 1', 'B 2'] },
      { name: 'pkg-a@market-a', lines: ['b 1', 'a -> c', 'a 3'] },
    ]);
    expect(text).toBe('pkg-a@market-a/a -> c\npkg-a@market-a/a 3\npkg-a@market-a/b 1\npkg-b@market-a/B 2\npkg-b@market-a/z 1\n');
  });
  it('is empty for no lines', () => {
    expect(kitListingText([])).toBe('');
    expect(kitListingText([{ name: 'pkg-a@market-a', lines: [] }])).toBe('');
  });
});

const checkOf = (): KitCheck => {
  const lines = ['a.md 3', 'skills/skill-a/SKILL.md 10'];
  return {
    commit: COMMIT,
    source: { name: 'market-a', location: 'owner-a/market-a' },
    packages: [{
      name: 'pkg-a@market-a', plugin: 'pkg-a', manifestName: null, version: '1.0.0', bytes: 13, files: 2, wrapped: false,
      parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] },
      templates: [{ path: 'flows/flow-a.json', text: 'hey' }],
    }],
    tarSha256: SHA, tarBytes: 2048,
    listing: kitListingText([{ name: 'pkg-a@market-a', lines }]), listingSha256: 'd'.repeat(64),
  };
};

describe('readKitCheck', () => {
  it('reads a check and returns an equal value', () => {
    expect(readKitCheck(checkOf())).toEqual(checkOf());
  });
  it('reads unread keys and returns them as sent', () => {
    const c = checkOf();
    const withKeys = { ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, unreadKeys: ['lspServers', 'outputStyles'] } }] };
    expect(readKitCheck(withKeys)).toEqual(withKeys);
  });
  it('refuses an extra field at every level', () => {
    const c = checkOf();
    expect(readKitCheck({ ...c, x: 1 })).toBeNull();
    expect(readKitCheck({ ...c, source: { ...c.source, x: 1 } })).toBeNull();
    expect(readKitCheck({ ...c, packages: [{ ...c.packages[0], x: 1 }] })).toBeNull();
    expect(readKitCheck({ ...c, packages: [{ ...c.packages[0], parts: { ...c.packages[0]!.parts, x: [] } }] })).toBeNull();
    expect(readKitCheck({ ...c, packages: [{ ...c.packages[0], templates: [{ path: 'flows/flow-a.json', text: 'x', x: 1 }] }] })).toBeNull();
  });
  it.each([
    ['a short commit', (c: KitCheck) => ({ ...c, commit: 'c'.repeat(39) })],
    ['an uppercase tar hash', (c: KitCheck) => ({ ...c, tarSha256: 'B'.repeat(64) })],
    ['a short listing hash', (c: KitCheck) => ({ ...c, listingSha256: 'd'.repeat(63) })],
    ['a negative size', (c: KitCheck) => ({ ...c, tarBytes: -1 })],
    ['no packages', (c: KitCheck) => ({ ...c, packages: [] })],
    ['a package the store cannot hold (leading dash)', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, name: '-a@market-a', plugin: '-a' }] })],
    ['a version that is not concrete', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, version: 'main' }] })],
    ['a name that is not plugin@source', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, plugin: 'pkg-b' }] })],
    ['a duplicate package', (c: KitCheck) => ({ ...c, packages: [c.packages[0]!, c.packages[0]!] })],
    ['a listing line under no package', (c: KitCheck) => ({ ...c, listing: 'other@market-a/a 1\n' })],
    ['a listing with no final newline', (c: KitCheck) => ({ ...c, listing: 'pkg-a@market-a/a 1' })],
    ['a template path with ..', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, templates: [{ path: '../a', text: 'x' }] }] })],
    ['a template path outside flows/', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, templates: [{ path: 'a.md', text: 'x' }] }] })],
    ['a template path that is not .json', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, templates: [{ path: 'flows/flow-a.md', text: 'x' }] }] })],
    ['a template stem that is two segments', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, templates: [{ path: 'flows/x/flow-a.json', text: 'x' }] }] })],
    ['a template with no stem', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, templates: [{ path: 'flows/.json', text: 'x' }] }] })],
    // The listing is rebuilt under the new name, so only the name rule can refuse these (not the listing's package prefix).
    ['a package of another source (pkg-a@other-source under market-a)', (c: KitCheck) => ({
      ...c, packages: [{ ...c.packages[0]!, name: 'pkg-a@other-source' }],
      listing: kitListingText([{ name: 'pkg-a@other-source', lines: ['a.md 3'] }]),
    })],
    ['a plugin that holds an @', (c: KitCheck) => ({
      ...c, packages: [{ ...c.packages[0]!, plugin: 'pkg-a@market-a', name: 'pkg-a@market-a@market-a' }],
      listing: kitListingText([{ name: 'pkg-a@market-a@market-a', lines: ['a.md 3'] }]),
    })],
    ['a source name off the store grammar', (c: KitCheck) => ({ ...c, source: { ...c.source, name: '-m' } })],
    ['a package with no unreadKeys', (c: KitCheck) => {
      const { unreadKeys: _u, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    // a check from a test box built before D-9970/D-9957 lacks these fields: the reader refuses it, so the agent's frame reader
    // answers `box-unsupported` to the server (fail closed, never a check with fewer parts shown)
    ['a package from an older box, with no lspServers', (c: KitCheck) => {
      const { lspServers: _l, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    ['a package from an older box, with no monitors', (c: KitCheck) => {
      const { monitors: _m, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    ['a package from an older box, with no otherLocations', (c: KitCheck) => {
      const { otherLocations: _o, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    // and one built before D-9980 lacks the unknown root entries: refused alike, so the console reads `box-unsupported`
    ['a package from an older box, with no unknownEntries', (c: KitCheck) => {
      const { unknownEntries: _e, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    // and one built before D-9996 lacks the output styles' list: refused alike, so the console reads `box-unsupported`
    ['a package from an older box, with no outputStyles', (c: KitCheck) => {
      const { outputStyles: _s, ...rest } = c.packages[0]!.parts;
      return { ...c, packages: [{ ...c.packages[0]!, parts: rest }] };
    }],
    ['an output style whose name is not showable', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, outputStyles: ['a\u200bb'] } }] })],
    ['an unknown root entry that is not showable', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, unknownEntries: ['a\u200bb'] } }] })],
    ['a package from an older box, with no manifestName', (c: KitCheck) => {
      const { manifestName: _n, ...rest } = c.packages[0]!;
      return { ...c, packages: [rest] };
    }],
    ['unreadKeys that is not a list',(c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, unreadKeys: 'x' } }] })],
    ['an unread key with a control character', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, unreadKeys: ['a\nb'] } }] })],
    ['more unread keys than a part list may hold', (c: KitCheck) => ({
      ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, unreadKeys: Array.from({ length: 2001 }, (_x, i) => `k${i}`) } }],
    })],
    ['a part name with a control character', (c: KitCheck) => ({ ...c, packages: [{ ...c.packages[0]!, parts: { ...c.packages[0]!.parts, skills: ['a\nb'] } }] })],
  ])('refuses %s', (_why, mut) => {
    expect(readKitCheck(mut(checkOf()))).toBeNull();
  });
  it('refuses a non-object', () => {
    expect(readKitCheck(null)).toBeNull();
    expect(readKitCheck([])).toBeNull();
  });

  const withTemplates = (templates: { path: string; text: string }[]) => ({ ...checkOf(), packages: [{ ...checkOf().packages[0]!, templates }] });
  const flows = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `flows/flow-${i}.json`, text: '{}' }));

  it('takes 16 templates a package and refuses 17 (plan Decision 9)', () => {
    expect(readKitCheck(withTemplates(flows(16)))).not.toBeNull();
    expect(readKitCheck(withTemplates(flows(17)))).toBeNull();
  });

  it('measures a template text in UTF-8 bytes: 65536 bytes of two-byte text reads, one byte more does not', () => {
    const edge = 'é'.repeat(32768);
    expect(edge.length).toBe(32768);
    expect(readKitCheck(withTemplates([{ path: 'flows/flow-a.json', text: edge }]))).not.toBeNull();
    expect(readKitCheck(withTemplates([{ path: 'flows/flow-a.json', text: `${edge}a` }]))).toBeNull();
    // Under 65536 UTF-16 units, over 65536 bytes: a count of units would let it through.
    expect(readKitCheck(withTemplates([{ path: 'flows/flow-a.json', text: 'é'.repeat(32769) }]))).toBeNull();
  });

  it('measures the listing in UTF-8 bytes against 4 MiB', () => {
    const lineOf = (i: number) => `pkg-a@market-a/${'é'.repeat(2000)}${i} 1\n`;
    const listing = (n: number) => Array.from({ length: n }, (_, i) => lineOf(i)).join('');
    const under = listing(1000);
    const over = listing(1100);
    expect(Buffer.byteLength(under)).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(Buffer.byteLength(over)).toBeGreaterThan(4 * 1024 * 1024);
    expect(over.length).toBeLessThan(4 * 1024 * 1024);
    expect(readKitCheck({ ...checkOf(), listing: under })).not.toBeNull();
    expect(readKitCheck({ ...checkOf(), listing: over })).toBeNull();
  });
});

describe('the kit frames (readTestboxFrame)', () => {
  const ok = (o: unknown): boolean => readTestboxFrame(JSON.stringify(o)).ok;
  const source = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };
  const submit = { t: 'kit.submit', installId: ID, source };
  const state = (o: Record<string, unknown>) => ({ t: 'kit.state', installId: ID, state: 'running', refusal: null, detail: null, check: null, ...o });

  it('the four types are in the family, and the protocol is not bumped', () => {
    for (const t of ['kit.submit', 'kit.state', 'kit.act', 'kit.acted']) expect(Object.keys(TESTBOX_FRAME_TYPE_MAP)).toContain(t);
    expect(TESTBOX_PROTO).toBe(1);
  });

  it('kit.submit round-trips, and refuses an extra field, a bad id and a bad source', () => {
    expect(readTestboxFrame(JSON.stringify(submit))).toEqual({ ok: true, value: submit });
    expect(ok({ ...submit, extra: 1 })).toBe(false);
    expect(ok({ ...submit, installId: 'A'.repeat(32) })).toBe(false);
    expect(ok({ ...submit, installId: 'a'.repeat(31) })).toBe(false);
    expect(ok({ ...submit, source: { ...source, extra: 1 } })).toBe(false);
    expect(ok({ ...submit, source: { ...source, ref: '..' } })).toBe(false);
    const { source: _s, ...none } = submit;
    expect(ok(none)).toBe(false);
  });

  it('kit.state: queued, running, refused and ended each read; the cross-field rules hold', () => {
    expect(ok(state({}))).toBe(true);
    expect(ok(state({ state: 'queued' }))).toBe(true);
    expect(ok(state({ state: 'refused', refusal: 'box-busy', detail: 'x' }))).toBe(true);
    expect(ok(state({ state: 'refused', refusal: 'box-busy' }))).toBe(true);
    expect(ok(state({ state: 'ended', check: checkOf() }))).toBe(true);
    expect(ok(state({ state: 'ended', refusal: 'no-manifest', detail: 'x' }))).toBe(true);
    expect(ok(state({ extra: 1 }))).toBe(false);
    expect(ok(state({ state: 'refused' }))).toBe(false);
    expect(ok(state({ state: 'running', refusal: 'box-busy' }))).toBe(false);
    expect(ok(state({ state: 'running', check: checkOf() }))).toBe(false);
    expect(ok(state({ state: 'ended' }))).toBe(false);
    expect(ok(state({ state: 'ended', refusal: 'no-manifest', check: checkOf() }))).toBe(false);
    // A check names what it left out (a gitlink, truncated templates) in `detail` (plan Decisions 9 and 13).
    expect(ok(state({ state: 'ended', check: checkOf(), detail: 'x' }))).toBe(true);
    expect(ok(state({ state: 'queued', detail: 'x' }))).toBe(false);
    expect(ok(state({ state: 'running', detail: 'x' }))).toBe(false);
    expect(ok(state({ state: 'refused', refusal: 'kit-tar-absent' }))).toBe(false);
    expect(ok(state({ state: 'ended', check: { ...checkOf(), extra: 1 } }))).toBe(false);
  });

  it('kit.act: a release carries a hash and a drop none', () => {
    const rel = { t: 'kit.act', installId: ID, act: 'release', tarSha256: SHA };
    const drop = { t: 'kit.act', installId: ID, act: 'drop', tarSha256: null };
    expect(readTestboxFrame(JSON.stringify(rel))).toEqual({ ok: true, value: rel });
    expect(readTestboxFrame(JSON.stringify(drop))).toEqual({ ok: true, value: drop });
    expect(ok({ ...rel, tarSha256: null })).toBe(false);
    expect(ok({ ...rel, tarSha256: 'B'.repeat(64) })).toBe(false);
    expect(ok({ ...drop, tarSha256: SHA })).toBe(false);
    expect(ok({ ...rel, extra: 1 })).toBe(false);
    expect(ok({ ...rel, act: 'confirm' })).toBe(false);
  });

  it('kit.acted: the three outcomes, mismatch only on a release', () => {
    const base = { t: 'kit.acted', installId: ID, act: 'release', outcome: 'done' };
    for (const outcome of ['done', 'absent', 'mismatch']) expect(ok({ ...base, outcome })).toBe(true);
    expect(ok({ ...base, act: 'drop', outcome: 'absent' })).toBe(true);
    expect(ok({ ...base, act: 'drop', outcome: 'mismatch' })).toBe(false);
    expect(ok({ ...base, outcome: 'gone' })).toBe(false);
    expect(ok({ ...base, extra: 1 })).toBe(false);
  });
});

describe('the testbox-kit op: readTestboxKitReq and readTestboxKitReply', () => {
  const source = { kind: 'marketplace', repo: 'owner-a/market-a', ref: null } as const;
  const fetchReq: TestboxKitReq = { act: 'fetch', installId: ID, source };
  const relReq: TestboxKitReq = { act: 'release', installId: ID, tarSha256: SHA };
  const dropReq: TestboxKitReq = { act: 'drop', installId: ID };

  it('names the op and its deadline', () => {
    expect(TESTBOX_KIT_OP).toBe('testbox-kit');
    expect(TESTBOX_KIT_DEADLINE_MS).toBe(10 * 60_000);
  });

  it('reads the three requests and refuses what it does not name', () => {
    for (const r of [fetchReq, relReq, dropReq]) expect(readTestboxKitReq(r)).toEqual(r);
    expect(readTestboxKitReq({ ...fetchReq, extra: 1 })).toBeNull();
    expect(readTestboxKitReq({ ...fetchReq, source: { ...source, extra: 1 } })).toBeNull();
    expect(readTestboxKitReq({ ...relReq, tarSha256: undefined })).toBeNull();
    expect(readTestboxKitReq({ ...relReq, tarSha256: 'x' })).toBeNull();
    expect(readTestboxKitReq({ ...dropReq, tarSha256: SHA })).toBeNull();
    expect(readTestboxKitReq({ ...dropReq, installId: 'nope' })).toBeNull();
    expect(readTestboxKitReq({ ...dropReq, act: 'confirm' })).toBeNull();
    expect(readTestboxKitReq({ t: 'req', id: 1, op: TESTBOX_KIT_OP, ...dropReq })).toBeNull();
    expect(readTestboxKitReq(null)).toBeNull();
  });

  const refused = { t: 'kit.state', installId: ID, state: 'refused', refusal: 'box-busy', detail: null, check: null };
  const ended = { t: 'kit.state', installId: ID, state: 'ended', refusal: null, detail: null, check: checkOf() };
  const acted = { t: 'kit.acted', installId: ID, act: 'release', outcome: 'done' };

  it('reads a fetch answer, an act answer and a failure', () => {
    expect(readTestboxKitReply({ t: 'res', id: 3, ok: true, reply: refused }, fetchReq)).toEqual({ ok: true, reply: refused });
    expect(readTestboxKitReply({ reply: ended }, fetchReq)).toEqual({ ok: true, reply: ended });
    expect(readTestboxKitReply({ reply: acted }, relReq)).toEqual({ ok: true, reply: acted });
    expect(readTestboxKitReply({ reply: { ...acted, act: 'drop' } }, dropReq)).toEqual({ ok: true, reply: { ...acted, act: 'drop' } });
    for (const reason of ['timeout', 'transport', 'box-unsupported']) {
      expect(readTestboxKitReply({ reason }, fetchReq)).toEqual({ ok: false, reason });
    }
  });

  it('refuses an answer to another request or off its shape', () => {
    expect(readTestboxKitReply({ reply: { ...refused, state: 'running', refusal: null } }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reply: { ...refused, installId: 'e'.repeat(32) } }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reply: acted }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reply: refused }, relReq)).toBeNull();
    expect(readTestboxKitReply({ reply: { ...acted, act: 'drop' } }, relReq)).toBeNull();
    expect(readTestboxKitReply({ reply: { ...acted, extra: 1 } }, relReq)).toBeNull();
    expect(readTestboxKitReply({ reply: ended, extra: 1 }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reason: 'no-op' }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reason: 'gone' }, fetchReq)).toBeNull();
    expect(readTestboxKitReply({}, fetchReq)).toBeNull();
    expect(readTestboxKitReply(null, fetchReq)).toBeNull();
    expect(readTestboxKitReply({ reply: 'x' }, fetchReq)).toBeNull();
  });
});
