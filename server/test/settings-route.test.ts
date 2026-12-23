// Settings plan 2026-12-13, wave S1, Task 4: `GET /api/settings`, a dual-credential read. Armed with no credential it is
// refused 401 before any read; with a session, or with the box token and no session, it answers the document, which the
// shared check accepts, and holds the revision's snapshot. Neutral names only: this repository is public.
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import {
  changesOf, checkDocumentText, documentValue, isUnreadableMark, liveValueAt, type SettingsDocument,
} from '../../shared/settingsDoc.js';
import type { GateDecision } from '../src/auth/gate.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { SETTINGS_HELD_MAX, SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { composeDocument } from '../src/settings/compose.js';
import { boxSourceOf, gatherReadings, type BoxSettingsSource } from '../src/settings/readings.js';
import type { CoordCapNow } from '../../shared/runCap.js';
import { SETTINGS_CATALOGUE, wordsOf } from '../../shared/settingsCatalogue.js';
import { capNowOf } from '../src/coord/caps.js';
import { CoordStore } from '../src/coord/store.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import type { AuthorityAppender, RungMoveInput } from '../src/coord/overlordLadderStore.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { BoxSettingsHeld } from '../src/update/boxSettings.js';
import { openCoordDb } from '../src/coord/db.js';
import { DatabaseSync } from 'node:sqlite';
import { example1, noFreshBox } from './settingsFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { buildServer } from '../src/server.js';
import { testDeps } from './helpers.js';

const TOKEN = 'fixture-box-token-0123456789abcdef';
const SESSION_COOKIE = 'fixture-session';

const sessionAuth = (req: FastifyRequest): GateDecision => (String(req.headers.cookie ?? '').includes(SESSION_COOKIE)
  ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
  : { allow: false, verdict: 'no-session', reason: 'refused', device: null } as unknown as GateDecision);

let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

const open = (authEnabled: boolean): { app: FastifyInstance; snapshots: SettingsSnapshots; reads: () => number } => {
  const a = Fastify({ logger: false });
  const snapshots = new SettingsSnapshots();
  let reads = 0;
  registerSettingsRoutes(a, { authEnabled, sessionAuth, mailToken: () => TOKEN, snapshots, freshBox: noFreshBox,
    read: async () => { reads += 1; return example1(); } });
  app = a;
  return { app: a, snapshots, reads: () => reads };
};

describe('GET /api/settings (S1 Task 4)', () => {
  it('armed, with no credential, is refused 401 before any read', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(401);
    expect(w.reads()).toBe(0);
  });

  it('armed, with a wrong box token and no session, is refused 401', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { [MAIL_TOKEN_HEADER]: 'not-the-token' } });
    expect(res.statusCode).toBe(401);
  });

  it('armed, with a session, answers a document the shared check accepts, and holds its snapshot', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie: `s=${SESSION_COOKIE}` } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { ok, document } = res.json() as { ok: boolean; document: { revision: string } };
    expect(ok).toBe(true);
    expect(checkDocumentText(JSON.stringify(document, null, 2)).ok).toBe(true);
    expect(w.snapshots.held(document.revision)).toEqual(document);
  });

  it('armed, with the box token and no session, answers the document', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { [MAIL_TOKEN_HEADER]: TOKEN } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { ok: boolean }).ok).toBe(true);
  });

  it('dark, it answers with no credential, as every dual-credential read does', async () => {
    const w = open(false);
    expect((await w.app.inject({ method: 'GET', url: '/api/settings' })).statusCode).toBe(200);
  });
});

describe('the workers cap is read from the cap now, never from the stored number (S1, fast run on PR #4907)', () => {
  // No coordination store is handed over, so a reading of the stored number or its mode could only come from `capNow`.
  const readWith = async (capNow: (() => CoordCapNow) | undefined) => composeDocument(await gatherReadings({
    cfg: { roster: { accounts: [] } as never, authEnabled: false, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
    io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
    coord: undefined, decisions: undefined, box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) },
    capNow,
  }));
  const derived = { kind: 'measured', cap: 16 } as unknown as CoordCapNow['derived'];
  const fleet = (doc: Record<string, unknown>) => (doc['fleet'] as Record<string, unknown>)['workersCap'];
  const measured = (doc: Record<string, unknown>) => (doc['measured'] as Record<string, unknown>)['workersCap'];

  it('automatic: the setting is "auto" and the measured row is the cap in force', async () => {
    const doc = await readWith(() => ({ mode: 'automatic', cap: 16, derived })) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe('auto');
    expect(measured(doc)).toBe(16);
  });

  it('override: the setting is the operator\'s number, and so is the cap in force', async () => {
    const doc = await readWith(() => ({ mode: 'override', cap: 12, derived })) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe(12);
    expect(measured(doc)).toBe(12);
  });

  it('with no reader, both are unreadable, never a default', async () => {
    const doc = await readWith(undefined) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toEqual({ unreadable: true });
    expect(measured(doc)).toEqual({ unreadable: true });
  });

  // Review 5952's F1: under an override, a live adaptive block lowers the cap in force below the operator's number. The
  // setting is the override (the ceiling, `caps.ts#ceilingOf`), and only the measured row moves with the block.
  const adaptiveNow = (mode: 'override' | 'automatic'): CoordCapNow => capNowOf({ maxConcurrentWorkers: 12 }, mode,
    { kind: 'unmeasured', why: 'no-reading' }, {
      read: { kind: 'row', row: { effective: 6, ceiling: 12, movedAt: 1_000, move: 'lower', signals: [], lastLowerAt: 1_000, lastRaiseAt: null } },
      armed: true, now: 2_000, lanePassAt: 1_990,
    });

  it('override with a live adaptive block in force: the setting is the override, the measured row the lowered cap', async () => {
    const now = adaptiveNow('override');
    expect([now.cap, now.adaptive?.ceiling], 'the fixture is a lowered block under a ceiling of 12').toEqual([6, 12]);
    const doc = await readWith(() => now) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe(12);
    expect(measured(doc)).toBe(6);
  });

  it('automatic with a live adaptive block in force: the setting is "auto", the measured row the lowered cap', async () => {
    const doc = await readWith(() => adaptiveNow('automatic')) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe('auto');
    expect(measured(doc)).toBe(6);
  });
});

/** Every reading over stub owners, with the box source and the coordination store handed over. */
const gatherWith = async (over: { box?: BoxSettingsSource; coord?: CoordStore }) => composeDocument(await gatherReadings({
  cfg: { roster: { accounts: [] } as never, authEnabled: false, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
  io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
  coord: over.coord, decisions: undefined, box: over.box ?? { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) },
  capNow: undefined,
})) as unknown as Record<string, Record<string, unknown>>;

describe('boxSourceOf, fed a version-2 box document (review 5952\'s F2)', () => {
  // A version-2 is-set row carries key, state and `from`, never a value (`BoxSettingRowV2`'s second arm): whether the key is
  // set is its `from`, never the absent value.
  const isSet = SETTINGS_CATALOGUE.filter((e) => e.box !== undefined && e.value.kind === 'status').map((e) => e.box!);
  const held = (rows: readonly { key: string; from: string }[]): BoxSettingsHeld => ({ read: { state: 'ok', doc: {
    v: 2, at: 1, reader: 'timer', settings: rows.map((r) => ({ key: r.key, state: 'ok', from: r.from })),
    deadline: { plainMs: 1, minMs: 1, maxMs: 1 }, backups: { state: 'unmeasured', why: 'none' }, disk: { state: 'unmeasured', why: 'none' },
  } as never } });
  const nodeA = { nodes: () => [{ nodeId: 'node-a', role: 'fleet' }] } as unknown as Pick<CoordStore, 'nodes'>;
  const exportOf = async (from: string) => {
    const box = boxSourceOf(nodeA, () => new Map([['node-a', held(isSet.map((key) => ({ key, from })))]]));
    const doc = await gatherWith({ box });
    return isSet.map((key) => (doc['retiring']!['node-a'] as Record<string, unknown>)[key]);
  };

  it('the port hands the row over as it came: no value, and its from', () => {
    const box = boxSourceOf(nodeA, () => new Map([['node-a', held([{ key: isSet[0]!, from: 'file' }])]]));
    expect(box.key('node-a', isSet[0]!)).toEqual({ value: null, from: 'file' });
  });

  it.each(['file', 'environment'])('an is-set key whose from is %s exports {"set":true}', async (from) => {
    expect(isSet.length, 'the catalogue holds is-set box keys').toBeGreaterThan(0);
    expect(await exportOf(from)).toEqual(isSet.map(() => ({ set: true })));
  });

  it.each(['default', 'empty', 'sized'])('an is-set key whose from is %s exports {"set":false}', async (from) => {
    expect(await exportOf(from)).toEqual(isSet.map(() => ({ set: false })));
  });
});

describe('the Overlord\'s account set (review 5952\'s F8)', () => {
  // Carry 5924-r3 F8(c): a pasted list sets `pools` and leaves `untagged` as stored, so the export's list is the named pools.
  const designated = (accountPools: { pools: string[]; untagged: boolean }) => ({ designationRead: () => ({
    kind: 'designated', sessionId: 'lane-a', term: 1, row: { model: 'opus', accountPools },
  }) }) as unknown as CoordStore;
  const pools = async (accountPools: { pools: string[]; untagged: boolean }) => (await gatherWith({ coord: designated(accountPools) }))['overlord']!['accountPools'];

  it('a set with named pools exports them, untagged or not', async () => {
    expect(await pools({ pools: ['pool-a'], untagged: true })).toEqual(['pool-a']);
    expect(await pools({ pools: ['pool-a'], untagged: false })).toEqual(['pool-a']);
  });
  it('an untagged set with no named pools exports "auto"', async () => {
    expect(await pools({ pools: [], untagged: true })).toBe('auto');
  });
});

describe('a collection whose source is unmeasured is unreadable, never dropped (review 5952\'s F11)', () => {
  it('the shadow lanes (each row unreadable with no coordination store, since S3 reads them) and the Linear secret slots, which this build has no reader for, are marked unreadable', async () => {
    const doc = await gatherWith({});
    // S3 moved the Shadow lanes from one unreadable collection to one reader per row: with no store each row is unreadable.
    const lanes = (doc['retiring'] as Record<string, Record<string, unknown>>)['lanes']!;
    expect(lanes['roster-card']).toEqual({ unreadable: true });
    expect(Object.values(lanes).every((v) => JSON.stringify(v) === '{"unreadable":true}')).toBe(true);
    expect((doc['secrets'] as Record<string, unknown>)['linear:<name>']).toEqual({ unreadable: true });
    expect(doc['measured']!['unreadable']).toEqual(expect.arrayContaining(['retiring.lanes.roster-card', 'secrets.linear:<name>']));
  });
  it('a listed box whose settings are unmeasured has its measured slice ceiling unreadable', async () => {
    const box: BoxSettingsSource = { nodes: () => ({ ok: true, nodes: [{ nodeId: 'node-a', role: 'fleet' }] }), key: () => ({ unmeasured: 'not read yet' }) };
    const doc = await gatherWith({ box });
    expect((doc['measured']!['node-a'] as Record<string, unknown>)['sessionSliceMemoryMax']).toEqual({ unreadable: true });
  });
  it('with no coordination store the box source answers why, so the boxes are unreadable, never {} (review 5959\'s F8)', async () => {
    const box = boxSourceOf(undefined, () => undefined);
    expect(box.nodes()).toEqual({ ok: false, why: 'this server has no coordination store' });
    const doc = await gatherWith({ box });
    expect(doc['boxes']).toEqual({ unreadable: true });
    expect(doc['measured']!['unreadable']).toContain('boxes');
  });
  it('F9: when the boxes cannot be listed, the per-node rows under retiring and measured are unreadable with the same why', async () => {
    const doc = await gatherWith({ box: boxSourceOf(undefined, () => undefined) });
    expect((doc['retiring'] as Record<string, unknown>)['<node>']).toEqual({ unreadable: true });
    expect((doc['measured'] as Record<string, unknown>)['<node>']).toEqual({ unreadable: true });
    expect(doc['measured']!['unreadable']).toEqual(expect.arrayContaining(['boxes', 'retiring.<node>', 'measured.<node>']));
  });
  it('F8: GET /api/settings with no coordination store answers the boxes unreadable, through the route', async () => {
    const a = Fastify({ logger: false });
    app = a;
    registerSettingsRoutes(a, { authEnabled: false, sessionAuth, mailToken: () => TOKEN, snapshots: new SettingsSnapshots(),
      freshBox: async () => boxSourceOf(undefined, () => undefined),
      read: () => gatherReadings({
        cfg: { roster: { accounts: [] } as never, authEnabled: false, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
        io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
        coord: undefined, decisions: undefined, box: boxSourceOf(undefined, () => undefined), capNow: undefined,
      }) });
    const res = await a.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(200);
    const { document } = res.json() as { document: Record<string, Record<string, unknown>> };
    expect(document['boxes']).toEqual({ unreadable: true });
    expect(document['measured']!['unreadable']).toContain('boxes');
  });
  it('F8 through the composition root: buildServer with no coordination store answers the boxes unreadable', async () => {
    const a = await buildServer(testDeps(mkTmp('ccrc-settings-nocoord-')));
    app = a;
    const res = await a.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(200);
    const { document } = res.json() as { document: Record<string, Record<string, unknown>> };
    expect(document['boxes']).toEqual({ unreadable: true });
    expect(document['measured']!['unreadable']).toContain('boxes');
  });
  it('review 5989 F1: the export the composition root answers, marks and all, checks ok against itself, and one value changed in it is one change', async () => {
    const a = await buildServer(testDeps(mkTmp('ccrc-settings-roundtrip-')));
    app = a;
    const res = await a.inject({ method: 'GET', url: '/api/settings' });
    const { document } = res.json() as { document: SettingsDocument };
    // It holds each kind of mark the reviewer named: a secret, a key with no reader, a retiring row with no reader and a
    // collection with no reader.
    for (const p of ['secrets.consolePassphrase', 'fleet.approvalsOnSingleBox', 'retiring.continuity.renewalMode', 'projects']) {
      expect([p, isUnreadableMark(liveValueAt(document, p))]).toEqual([p, true]);
    }
    expect(checkDocumentText(JSON.stringify(document, null, 2), document)).toMatchObject({ ok: true });
    // One readable choice or switch changed to another value: Check answers that one change and nothing else. With no store
    // few keys read; the first one that is not read-only (the sign-in switch, today) is enough.
    const entry = SETTINGS_CATALOGUE.find((e) => !e.path.includes('<') && e.write !== 'read-only'
      && ['choice', 'switch-choice', 'bool'].includes(e.value.kind)
      && liveValueAt(document, e.path) !== undefined && !isUnreadableMark(liveValueAt(document, e.path)));
    if (entry === undefined) throw new Error('no readable choice in the export');
    const now = documentValue(entry, liveValueAt(document, entry.path));
    const next = entry.value.kind === 'bool' ? now !== true : wordsOf(entry)!.find((w) => w !== now)!;
    const paste = structuredClone(document) as Record<string, unknown>;
    const keys = entry.path.split('.');
    let node = paste;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys.at(-1)!] = next;
    const text = JSON.stringify(paste, null, 2);
    const checked = checkDocumentText(text, document);
    if (!checked.ok || !('paste' in checked)) throw new Error(`the check refused the edited export: ${JSON.stringify(checked)}`);
    expect(changesOf(document, checked.paste)).toEqual([{ path: entry.path, from: liveValueAt(document, entry.path), to: next }]);
    const plan = await a.inject({ method: 'POST', url: '/api/settings/plan', payload: { text } });
    expect(plan.statusCode).toBe(200);
    expect((plan.json() as { plan: { lines: { path: string }[] } }).plan.lines.map((l) => l.path)).toEqual([entry.path]);
  });
  it('review 6268\'s F5 (call 6403): the composition root registers the S4 account writers, so Check answers the account door\'s own word, never Do it there', async () => {
    // Apply refuses `auth-off` while sign-in is dark, as this fixture runs, so the pin is Check: it reads the same writer table
    // `buildServer` fills, and plans `do-it-there` for a key with no writer.
    const a = await buildServer(testDeps(mkTmp('ccrc-settings-s4-registered-')));
    app = a;
    const { document } = (await a.inject({ method: 'GET', url: '/api/settings' })).json() as { document: SettingsDocument };
    const accounts = liveValueAt(document, 'accounts') as Record<string, Record<string, unknown>>;
    const id = Object.keys(accounts).find((k) => !isUnreadableMark(accounts[k]!['costliestClassIncluded']));
    if (id === undefined) throw new Error('no account with a readable costliest class in the export');
    const path = `accounts.${id}.costliestClassIncluded`;
    const now = documentValue(SETTINGS_CATALOGUE.find((e) => e.path === 'accounts.<id>.costliestClassIncluded')!, liveValueAt(document, path));
    const paste = structuredClone(document) as unknown as { accounts: Record<string, Record<string, unknown>> };
    paste.accounts[id]!['costliestClassIncluded'] = now !== true;
    const plan = await a.inject({ method: 'POST', url: '/api/settings/plan', payload: { text: JSON.stringify(paste, null, 2) } });
    expect(plan.statusCode).toBe(200);
    const lines = (plan.json() as { plan: { lines: { path: string; verdict: string }[] } }).plan.lines;
    expect(lines.map((l) => l.path)).toEqual([path]);
    // This fixture has no fleet link, so the account door's own cap check refuses `unsupported`: an answer only the registered
    // S4 writer's `check` gives. With no writer the line would plan `do-it-there`.
    expect(lines[0]).toMatchObject({ verdict: 'refused', why: 'unsupported: unsupported' });
  });
  it('review 6356\'s F1 (call 6430): the composition root asks projectsListingVerdict, so a project entry the walk cannot read plans refused, unmeasured, never Do it there', async () => {
    // A fixture projects root with one ordinary project and one entry the walk cannot list: a dangling symlink, which the
    // walk's type probe (`lifecycle.ts`'s `unlistedEntry`) names unreadable whatever the user id. The registry is listed.
    const home = mkTmp('ccrc-settings-s4-unread-project-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    mkdirSync(path.join(home, 'projects', 'project-a'), { recursive: true });
    symlinkSync(path.join(home, 'projects', 'no-such-target'), path.join(home, 'projects', 'project-b'));
    const a = await buildServer(testDeps(home));
    app = a;
    const { document } = (await a.inject({ method: 'GET', url: '/api/settings' })).json() as { document: SettingsDocument };
    expect(isUnreadableMark(liveValueAt(document, 'projects'))).toBe(true);
    const text = JSON.stringify({ version: 1, changes: [{ path: 'projects.project-b.pool', from: null, to: 'pool-a' }] });
    const plan = await a.inject({ method: 'POST', url: '/api/settings/plan', payload: { text } });
    expect(plan.statusCode).toBe(200);
    const lines = (plan.json() as { plan: { lines: { path: string; verdict: string; why: string }[] } }).plan.lines;
    expect(lines.map((l) => [l.path, l.verdict, l.why]))
      .toEqual([['projects.project-b.pool', 'refused', 'unmeasured: a section above this key could not be read']]);
  });
  it('a collection the store measures as empty stays empty', async () => {
    const doc = await gatherWith({ box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) } });
    expect(doc['boxes']).toEqual({});
    expect(doc['measured']!['unreadable']).not.toContain('boxes');
  });
});

describe('the run-close row (review 5952\'s F15)', () => {
  afterAll(() => removeTmpFixtures());
  const runClose = async (lose: boolean) => {
    const db = openCoordDb(path.join(mkTmp('ccrc-settings-runclose-'), '.ccrc', 'coord.db'));
    if (lose) db.exec('DELETE FROM run_close_settings');
    const doc = await gatherWith({ coord: new CoordStore(db) });
    db.close();
    return ((doc['retiring'] as Record<string, Record<string, unknown>>)['automation'])!['runClose'];
  };
  it('a lost row is unreadable, never the default', async () => {
    expect(await runClose(true)).toEqual({ neverStarted: { unreadable: true }, claimantCrashed: { unreadable: true }, claimantGone: { unreadable: true } });
  });
  it('the seeded row is the default', async () => {
    expect(await runClose(false)).toEqual({ neverStarted: null, claimantCrashed: null, claimantGone: null });
  });
});

describe('the Overlord\'s rung is read from the ladder store (review 5952\'s F3)', () => {
  it('a rung moved through the store changes the export and the revision', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(MIGRATIONS.find((m) => m.includes('CREATE TABLE overlord_ladder'))!);
    db.exec(MIGRATIONS.find((m) => m.includes('CREATE TABLE overlord_sequence ('))!);
    db.prepare("INSERT INTO overlord_ladder VALUES (1, 'chat', 'old', 1, 1, NULL, NULL)").run();
    const coord = new CoordStore(db);
    const journal = { appendInTx: () => ({ ok: true, kind: 'appended', record: { sequence: 7 } }) } as unknown as AuthorityAppender;
    const identity = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) });
    const before = await gatherWith({ coord });
    expect(before['overlord']!['rung'], 'the default rung is spelled null').toBeNull();
    const moved = coord.setRung(journal, { from: 'chat', to: 'off', actor: identity.console(false, null), at: 2, opKey: 'op' } as unknown as RungMoveInput);
    expect(moved).toMatchObject({ ok: true, changed: true });
    const after = await gatherWith({ coord });
    expect(after['overlord']!['rung']).toBe('off');
    expect(after['revision']).not.toBe(before['revision']);
    db.close();
  });
});

describe('SettingsSnapshots (S1 Task 4)', () => {
  it(`holds ${SETTINGS_HELD_MAX} documents by revision, dropping the oldest first`, () => {
    const s = new SettingsSnapshots();
    const doc = (n: number) => ({ version: 1, revision: `r${n}` }) as never;
    for (let n = 0; n <= SETTINGS_HELD_MAX; n += 1) s.hold(doc(n));
    expect(s.held('r0')).toBeUndefined();
    expect(s.held('r1')).toEqual(doc(1));
    expect(s.held(`r${SETTINGS_HELD_MAX}`)).toEqual(doc(SETTINGS_HELD_MAX));
  });
});
