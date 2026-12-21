// Kit W25, Task 7: the four install doors (`server/src/kit/installRoutes.ts`) through the real account gate and the real lane, over a
// fixture coordination database, a scripted test box (`FleetIO.testboxKit`) and a scripted delivery port (`TestboxAdminOps`).
// Nothing reaches a box. The rules each have a case that goes red without them: dark is `auth-off` on all four; a Decline, an
// expiry, a stale revision, a refused step-up and a fleet with no `kit-install-v1` make ZERO box acts and zero pulls; a Decline
// sends exactly one `drop`; a Confirm sends release, pull and drop in that order; a second Confirm after `stored` runs nothing;
// a pull that fails and a second Confirm runs a second pull and records the row; the boot settle frees the start door.
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestboxKitReply, TestboxKitReq } from '../../shared/agent-protocol.js';
import { KIT_INSTALL_TTL_MS, type KitCheck } from '../../shared/kitInstall.js';
import { createAccountGate } from '../src/accounts/gate.js';
import { parseCookies, SESSION_COOKIE } from '../src/auth/cookie.js';
import { KIT_INSTALL_CAP } from '../src/ccdargv.js';
import { createInstallLane, type InstallLane } from '../src/kit/installLane.js';
import { registerKitInstallRoutes } from '../src/kit/installRoutes.js';
import { applySeed, installViewOf, setLayer, startInstall } from '../src/kit/kitStore.js';
import { MASKED_GET_ROUTES } from '../src/server.js';
import { refuseRoute } from '../src/refuse.js';
import { CoordStore } from '../src/coord/store.js';
import type { FlowLayerReads } from '../src/kit/flowLayerRead.js';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows.js';
import { VERSION, checkOf, idOf, openFresh, SOURCE } from './kitInstallFixtures.js';

const CONSOLE = 'http://127.0.0.1:7788';
const COOKIE = `${SESSION_COOKIE}=session-token-a`;
const SRC = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };

type KitAnswer = (req: TestboxKitReq) => TestboxKitReply | Promise<TestboxKitReply>;
type PullAnswer = () => { kind: 'exited'; code: number; stdout: string } | { kind: 'lost' };
const pullOk = (id: string, names = ['pkg-a@repo-a']): ReturnType<PullAnswer> => ({
  kind: 'exited', code: 0, stdout: JSON.stringify({ ok: true, install: id, placed: names.map((name) => ({ name, version: VERSION, outcome: 'staged' })) }),
});
const refusal = (code: string): ReturnType<PullAnswer> => ({ kind: 'exited', code: 4, stdout: JSON.stringify({ ok: false, code }) });

interface Rig {
  app: FastifyInstance; db: DatabaseSync; lane: InstallLane;
  /** Every box act and pull, in order: `fetch`, `release`, `drop`, `pull`. */
  calls: string[];
  clock: { now: number };
  steppedUp: Set<string>;
  caps: { verbs: string[] };
  kit: { answer: KitAnswer }; pull: { answer: PullAnswer };
  post(url: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }>;
  get(url: string): Promise<{ status: number; json: Record<string, unknown> }>;
}

const apps: FastifyInstance[] = [];
afterEach(async () => { for (const a of apps.splice(0)) await a.close(); vi.restoreAllMocks(); });

function rig(o: { enabled?: boolean; db?: DatabaseSync; check?: KitCheck; flowReads?: FlowLayerReads } = {}): Rig {
  const db = o.db ?? openFresh();
  const calls: string[] = [];
  const clock = { now: 10_000 };
  const caps = { verbs: [KIT_INSTALL_CAP] };
  const steppedUp = new Set<string>();
  const check = o.check ?? checkOf();
  const kit: { answer: KitAnswer } = {
    answer: (req) => {
      const f = { installId: req.installId };
      if (req.act === 'fetch') return { ok: true, reply: { t: 'kit.state', ...f, state: 'ended', refusal: null, detail: null, check } };
      return { ok: true, reply: { t: 'kit.acted', ...f, act: req.act, outcome: 'done' } };
    },
  };
  const pull: { answer: PullAnswer } = { answer: () => pullOk(idOf(1)) };
  const io = { testboxKit: async (req: TestboxKitReq): Promise<TestboxKitReply> => { calls.push(req.act); return kit.answer(req); } };
  const admin = { run: async (sub: string) => { calls.push(sub === 'kit-pull' ? 'pull' : sub); return pull.answer(); } };
  const lane = createInstallLane({ db: () => db, io: () => io, admin: () => admin as never, now: () => clock.now, newId: (() => { let n = 0; return () => idOf(++n); })() });
  const gate = createAccountGate({
    enabled: o.enabled ?? true, origin: CONSOLE,
    sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) !== undefined
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    fleetState: () => ({ ccdVerbs: [] }),
    stepUp: {
      requireRecentAssertion: () => (req, reply) => {
        const t = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
        if (t !== undefined && steppedUp.has(t)) return false;
        void refuseRoute(reply, 'step-up-required');
        return true;
      },
    },
  });
  const app = Fastify({ logger: false });
  registerKitInstallRoutes(app, { gate, db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: caps.verbs }), now: () => clock.now,
    ...(o.flowReads === undefined ? {} : { flowReads: () => o.flowReads }) });
  apps.push(app);
  return {
    app, db, lane, calls, clock, steppedUp, caps, kit, pull,
    async post(url, body) {
      const res = await app.inject({ method: 'POST', url, headers: { cookie: COOKIE, 'content-type': 'application/json' }, payload: JSON.stringify(body ?? {}) });
      return { status: res.statusCode, json: res.json() as Record<string, unknown> };
    },
    async get(url) {
      const res = await app.inject({ method: 'GET', url, headers: { cookie: COOKIE } });
      return { status: res.statusCode, json: res.json() as Record<string, unknown> };
    },
  };
}

/** Starts install 1 and lets its fetch end: it reads `checked` at revision 1. */
async function checked(r: Rig): Promise<string> {
  const res = await r.post('/api/kit/installs', { source: SRC });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  await r.lane.drain();
  return res.json['id'] as string;
}
const stateOf = (r: Rig, id: string): string => {
  const v = installViewOf(r.db, id, r.clock.now);
  return v.kind === 'read' && v.value !== null ? `${v.value.state}${v.value.refusal === null ? '' : `:${v.value.refusal}`}` : 'none';
};
const confirm = (r: Rig, id: string, body: Record<string, unknown> = { revision: 1, trustSource: false }) => r.post(`/api/kit/installs/${id}/confirm`, body);
const callsAfterCheck = (r: Rig): string[] => r.calls.filter((c) => c !== 'fetch');

describe('the seed comes first (D-9971)', () => {
  it('a start before the seed is refused seed-first with no box act; after an empty seed it proceeds', async () => {
    const db = openFresh({ seeded: false });
    const r = rig({ db });
    const refused = await r.post('/api/kit/installs', { source: SRC });
    expect(refused.status).toBe(409);
    expect(refused.json['error']).toBe('seed-first');
    expect(r.calls).toEqual([]);
    expect(db.prepare('SELECT count(*) AS n FROM kit_installs').get()).toEqual({ n: 0 });
    // a seed of homes with no plugin: a 'seed' event, no package row
    expect(applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] }, 'actor-a', 5)).toBe('seeded');
    const id = await checked(r);
    expect(stateOf(r, id)).toBe('checked');
  });
  it('a Confirm on a store that lost its seed fails the delivery seed-first and records nothing', async () => {
    const r = rig();
    const id = await checked(r);
    r.db.prepare("DELETE FROM kit_events WHERE act = 'seed'").run();
    expect((await confirm(r, id)).status).toBe(200);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:seed-first');
    expect(r.db.prepare('SELECT count(*) AS n FROM kit_packages').get()).toEqual({ n: 0 });
  });
});

describe('the gates', () => {
  it.each([
    ['POST', '/api/kit/installs', { source: SRC }], ['GET', '/api/kit/installs', undefined],
    ['POST', `/api/kit/installs/${idOf(1)}/confirm`, { revision: 1, trustSource: false }], ['POST', `/api/kit/installs/${idOf(1)}/decline`, { revision: 1 }],
  ] as const)('dark: %s %s refuses auth-off and nothing starts', async (method, url, body) => {
    const r = rig({ enabled: false });
    const res = method === 'GET' ? await r.get(url) : await r.post(url, body);
    expect([res.status, res.json['error']]).toEqual([501, 'auth-off']);
    expect(r.calls).toEqual([]);
    expect(r.db.prepare('SELECT * FROM kit_installs').all()).toEqual([]);
  });

  it('GET /api/kit/installs goes through the answer hook\'s mask', () => {
    expect(MASKED_GET_ROUTES.has('/api/kit/installs')).toBe(true);
  });
});

describe('start', () => {
  it('answers an id, fetches off the request, and the install reads checked', async () => {
    const r = rig();
    const id = await checked(r);
    expect(id).toBe(idOf(1));
    expect(r.calls).toEqual(['fetch']);
    const list = await r.get('/api/kit/installs');
    expect(list.status).toBe(200);
    expect((list.json['installs'] as { id: string; state: string; revision: number }[]).map((i) => [i.id, i.state, i.revision])).toEqual([[idOf(1), 'checked', 1]]);
  });

  it('refuses a source the reader refuses as bad-source, and a second start while one is fetching as busy', async () => {
    const r = rig();
    expect((await r.post('/api/kit/installs', { source: { kind: 'repo', repo: 'nope', path: null, ref: null } })).json['error']).toBe('bad-source');
    expect((await r.post('/api/kit/installs', {})).json['error']).toBe('bad-source');
    let release: () => void = () => undefined;
    const held = new Promise<void>((res) => { release = res; });
    const answer = r.kit.answer;
    r.kit.answer = async (req) => { await held; return answer(req); };
    expect((await r.post('/api/kit/installs', { source: SRC })).status).toBe(200);
    expect((await r.post('/api/kit/installs', { source: SRC })).json['error']).toBe('busy');
    release();
    await r.lane.drain();
    expect((await r.post('/api/kit/installs', { source: SRC })).status).toBe(200);
    await r.lane.drain();
  });

  it('records the box\'s refusal word, and a fleet with no testbox-kit op as fleet-not-ready', async () => {
    const r = rig();
    r.kit.answer = (req) => ({ ok: true, reply: { t: 'kit.state', installId: req.installId, state: 'refused', refusal: 'not-found', detail: 'no such ref', check: null } });
    const id = await checked(r);
    expect(stateOf(r, id)).toBe('refused:not-found');
    r.kit.answer = () => ({ ok: false, reason: 'no-op' });
    const id2 = await checked(r);
    expect(stateOf(r, id2)).toBe('refused:fleet-not-ready');
  });

  it('refuses a check whose listing does not hash to its listingSha256', async () => {
    const r = rig();
    const bad = { ...checkOf(), listingSha256: 'e'.repeat(64) };
    r.kit.answer = (req) => ({ ok: true, reply: { t: 'kit.state', installId: req.installId, state: 'ended', refusal: null, detail: null, check: bad } });
    expect(stateOf(r, await checked(r))).toBe('refused:fetch-failed');
    // M8: the box has packed and kept the tar, so the refusal on this side drops it
    expect(r.calls).toEqual(['fetch', 'drop']);
  });

  // I3 (final review): the check is bound to what the operator typed, before anything is stored or trusted.
  it('I3 and M7, M8: a check whose repository is not the one typed is refused check-mismatch (not fetch-failed), drops the tar and stores nothing; another letter case is the same repository', async () => {
    const other = checkOf(); other.source.location = 'owner-b/repo-b';
    const r = rig({ check: other });
    const id = await checked(r);
    expect(stateOf(r, id)).toBe('refused:check-mismatch');
    expect(r.calls).toEqual(['fetch', 'drop']);
    const v = installViewOf(r.db, id, r.clock.now);
    expect(v.kind === 'read' && v.value?.detail).toContain('another repository');
    expect(r.db.prepare('SELECT * FROM kit_sources').all()).toEqual([]);
    const cased = checkOf(); cased.source.location = 'OWNER-A/Repo-A';
    const r2 = rig({ check: cased });
    expect(stateOf(r2, await checked(r2))).toBe('checked');
  });

  it('M2: the detail the box sent with the check reaches the install\'s view', async () => {
    const r = rig();
    r.kit.answer = (req) => ({ ok: true, reply: { t: 'kit.state', installId: req.installId, state: 'ended', refusal: null, detail: 'A submodule was left out.', check: checkOf() } });
    const id = await checked(r);
    const v = installViewOf(r.db, id, r.clock.now);
    expect(v.kind === 'read' && v.value).toMatchObject({ state: 'checked', detail: 'A submodule was left out.' });
  });

  it('I3 and M7: two packages for a repository request are refused check-mismatch', async () => {
    const r = rig({ check: checkOf({ plugins: ['pkg-a', 'pkg-b'] }) });
    expect(stateOf(r, await checked(r))).toBe('refused:check-mismatch');
  });

  it('M7, M8: a kit store that cannot be read at the source-name check is refused store-unreadable (not fetch-failed), and the tar is dropped', async () => {
    const r = rig();
    const fetchAnswer = r.kit.answer;
    // a source row that no longer parses appears while the box fetches: the start door has read the store, the name check then cannot
    r.kit.answer = (req) => {
      if (req.act === 'fetch') r.db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('broken', 'no-such-kind', 'x/y', 1, 'seed', 1, 'a')").run();
      return fetchAnswer(req);
    };
    const id = await checked(r);
    // the install's own view reads the store too, so the row is read raw
    expect(r.db.prepare('SELECT state, refusal FROM kit_installs WHERE id = ?').get(id)).toEqual({ state: 'refused', refusal: 'store-unreadable' });
    expect(r.calls).toEqual(['fetch', 'drop']);
  });

  it('M8: a source name that stands as another repository drops the tar too', async () => {
    const r = rig();
    r.db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('repo-a', 'github', 'owner-b/repo-b', 0, 'seed', 1, 'a')").run();
    expect(stateOf(r, await checked(r))).toBe('refused:source-name-taken');
    expect(r.calls).toEqual(['fetch', 'drop']);
  });

  it('M8: an older box\'s check the strict reader refuses (box-unsupported on the fetch) has packed and kept the tar, so the drop is sent', async () => {
    const r = rig();
    r.kit.answer = (req) => (req.act === 'fetch' ? { ok: false, reason: 'box-unsupported' } : { ok: true, reply: { t: 'kit.acted', installId: req.installId, act: req.act, outcome: 'done' } });
    expect(stateOf(r, await checked(r))).toBe('refused:box-unsupported');
    expect(r.calls).toEqual(['fetch', 'drop']);
  });

  it('M8: the box\'s own refusal, a lost link and a fleet that is not ready keep no tar this side knows of, so no drop is sent', async () => {
    for (const answer of [
      (req: TestboxKitReq): TestboxKitReply => ({ ok: true, reply: { t: 'kit.state', installId: req.installId, state: 'refused', refusal: 'not-found', detail: null, check: null } }),
      (): TestboxKitReply => ({ ok: false, reason: 'transport' }),
      (): TestboxKitReply => ({ ok: false, reason: 'no-op' }),
    ]) {
      const r = rig();
      r.kit.answer = answer;
      await checked(r);
      expect(r.calls).toEqual(['fetch']);
    }
  });
});

describe('Confirm', () => {
  it('sends release, pull and drop in that order, records the row, and a second Confirm runs nothing', async () => {
    const r = rig();
    const id = await checked(r);
    const res = await confirm(r, id);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
    expect(stateOf(r, id)).toBe('stored');
    expect(r.db.prepare('SELECT name, version FROM kit_packages').all()).toEqual([{ name: 'pkg-a@repo-a', version: VERSION }]);
    const again = await confirm(r, id, { revision: 3, trustSource: false });
    expect(again.json['error']).toBe('not-checked');
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
  });

  it('a pull that fails, then a second Confirm, runs a second pull and records the row', async () => {
    const r = rig();
    const id = await checked(r);
    r.pull.answer = () => refusal('kit-hash-mismatch');
    expect((await confirm(r, id)).status).toBe(200);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:kit-hash-mismatch');
    expect(r.db.prepare('SELECT * FROM kit_packages').all()).toEqual([]);
    expect(callsAfterCheck(r)).toEqual(['release', 'pull']);
    r.pull.answer = () => pullOk(id);
    const second = await confirm(r, id, { revision: 3, trustSource: false });
    expect(second.status, JSON.stringify(second.json)).toBe(200);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'release', 'pull', 'drop']);
    expect(stateOf(r, id)).toBe('stored');
    expect(r.db.prepare('SELECT name FROM kit_packages').all()).toEqual([{ name: 'pkg-a@repo-a' }]);
  });

  it('a release that is not done is delivery-failed with no pull: absent, mismatch, and an unanswered release (unknown, not retried)', async () => {
    const cases: [KitAnswer, string][] = [
      [(req) => ({ ok: true, reply: { t: 'kit.acted', installId: req.installId, act: 'release', outcome: 'absent' } }), 'delivery-failed:kit-tar-absent'],
      [(req) => ({ ok: true, reply: { t: 'kit.acted', installId: req.installId, act: 'release', outcome: 'mismatch' } }), 'delivery-failed:kit-hash-mismatch'],
      [() => ({ ok: false, reason: 'box-unsupported' }), 'delivery-failed:box-unsupported'],
      [() => ({ ok: false, reason: 'transport' }), 'delivery-failed:box-unreachable'],
    ];
    for (const [answer, want] of cases) {
      const r = rig();
      const id = await checked(r);
      const fetchAnswer = r.kit.answer;
      r.kit.answer = (req) => (req.act === 'release' ? answer(req) : fetchAnswer(req));
      await confirm(r, id);
      await r.lane.drain();
      expect(stateOf(r, id)).toBe(want);
      expect(callsAfterCheck(r)).toEqual(['release']);
    }
  });

  it('a pull whose outcome is unknown (the link was lost) is delivery-failed pull-failed, and sends no drop', async () => {
    const r = rig();
    const id = await checked(r);
    r.pull.answer = () => ({ kind: 'lost' });
    await confirm(r, id);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:pull-failed');
    expect(callsAfterCheck(r)).toEqual(['release', 'pull']);
  });

  it('a pull that placed other packages than were checked is refused, and records nothing', async () => {
    const r = rig();
    const id = await checked(r);
    r.pull.answer = () => pullOk(id, ['pkg-z@repo-a']);
    await confirm(r, id);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:pull-failed');
    expect(r.db.prepare('SELECT * FROM kit_packages').all()).toEqual([]);
  });

  it('trusting the source asks the step-up, and with it sets the source trusted', async () => {
    const r = rig();
    const id = await checked(r);
    const refused = await confirm(r, id, { revision: 1, trustSource: true });
    expect([refused.status, refused.json['error']]).toEqual([403, 'step-up-required']);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual([]);
    expect(stateOf(r, id)).toBe('checked');
    r.steppedUp.add('session-token-a');
    expect((await confirm(r, id, { revision: 1, trustSource: true })).status).toBe(200);
    await r.lane.drain();
    expect(r.db.prepare('SELECT trusted FROM kit_sources').all()).toEqual([{ trusted: 1 }]);
  });

  it('a package a layer already names asks the step-up, with no trust asked', async () => {
    const r = rig();
    const id = await checked(r);
    setLayer(r.db, { scope: 'project', key: 'proj-a', packages: ['pkg-a@repo-a'] }, 'actor-a', 1);
    const refused = await confirm(r, id);
    expect(refused.json['error']).toBe('step-up-required');
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual([]);
    r.steppedUp.add('session-token-a');
    expect((await confirm(r, id)).status).toBe(200);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
  });

  it.each([
    ['a stale revision', async (r: Rig, id: string) => confirm(r, id, { revision: 0, trustSource: false }), 'stale-revision'],
    ['an expired install', async (r: Rig, id: string) => { r.clock.now += KIT_INSTALL_TTL_MS; return confirm(r, id); }, 'expired'],
    ['a fleet with no kit-install-v1', async (r: Rig, id: string) => { r.caps.verbs = []; return confirm(r, id); }, 'fleet-not-ready'],
    ['a malformed body', async (r: Rig, id: string) => confirm(r, id, { revision: '1' }), 'bad-request'],
    ['an unknown install', async (r: Rig) => confirm(r, idOf(77)), 'unknown-install'],
  ])('%s makes zero box acts and zero pulls', async (_name, act, word) => {
    const r = rig();
    const id = await checked(r);
    const res = await act(r, id);
    expect(res.json['error']).toBe(word);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual([]);
  });
});

describe('Decline', () => {
  it('declines and sends exactly one drop for its id, no release and no pull', async () => {
    const r = rig();
    const id = await checked(r);
    const res = await r.post(`/api/kit/installs/${id}/decline`, { revision: 1 });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['drop']);
    expect(stateOf(r, id)).toBe('declined');
    expect((await r.post(`/api/kit/installs/${id}/decline`, { revision: 2 })).json['error']).toBe('not-checked');
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['drop']);
  });

  it('a stale revision and an expired install decline nothing and send nothing', async () => {
    const r = rig();
    const id = await checked(r);
    expect((await r.post(`/api/kit/installs/${id}/decline`, { revision: 0 })).json['error']).toBe('stale-revision');
    r.clock.now += KIT_INSTALL_TTL_MS;
    expect((await r.post(`/api/kit/installs/${id}/decline`, { revision: 1 })).json['error']).toBe('expired');
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual([]);
  });
});

const addSource = (db: DatabaseSync, kind: string, location: string, trusted = 1): void => {
  db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('repo-a', ?, ?, ?, 'seed', 1, 'a')").run(kind, location, trusted);
};

describe('a source name that already stands as another repository (Decision 3, S4)', () => {
  it('a check naming it is refused source-name-taken when it is recorded, and stores nothing', async () => {
    const r = rig();
    addSource(r.db, 'github', 'owner-b/repo-b');
    const id = await checked(r);
    expect(stateOf(r, id)).toBe('refused:source-name-taken');
    expect(r.db.prepare('SELECT * FROM kit_packages').all()).toEqual([]);
    expect(r.db.prepare('SELECT location, trusted FROM kit_sources').all()).toEqual([{ location: 'owner-b/repo-b', trusted: 1 }]);
  });

  it('the same source at the same location is no conflict', async () => {
    const r = rig();
    addSource(r.db, 'github', 'owner-a/repo-a');
    expect(stateOf(r, await checked(r))).toBe('checked');
  });

  it('I2: an install typed in another letter case of the stored repository is not refused', async () => {
    const r = rig();
    addSource(r.db, 'github', 'Owner-A/Repo-A');
    expect(stateOf(r, await checked(r))).toBe('checked');
  });

  it('a row that appears between the check and Confirm aborts the delivery record: delivery-failed source-name-taken, nothing written, no trust', async () => {
    const r = rig();
    const id = await checked(r);
    addSource(r.db, 'github', 'owner-b/repo-b', 0);
    r.steppedUp.add('session-token-a');
    expect((await confirm(r, id, { revision: 1, trustSource: true })).status).toBe(200);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:source-name-taken');
    expect(r.db.prepare('SELECT * FROM kit_packages').all()).toEqual([]);
    expect(r.db.prepare('SELECT location, trusted FROM kit_sources').all()).toEqual([{ location: 'owner-b/repo-b', trusted: 0 }]);
    expect(r.db.prepare("SELECT * FROM kit_events WHERE act = 'trust'").all()).toEqual([]);
    // no Confirm can change that, so the box's kept tar is dropped; the delivered bytes already stand in the fleet box's store
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
  });
});

describe('the fetch\'s catch after a check came back (Minor c)', () => {
  it('an error after the box answered a check still sends the drop, and the install ends interrupted when its row can be written', async () => {
    const r = rig();
    const fetchAnswer = r.kit.answer;
    // the store goes away while the box fetches: recording the check throws, then the end cannot be written either
    r.kit.answer = (req) => { const a = fetchAnswer(req); if (req.act === 'fetch') r.db.close(); return a; };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await r.post('/api/kit/installs', { source: SRC });
    expect(res.status).toBe(200);
    await r.lane.drain();
    expect(r.calls).toEqual(['fetch', 'drop']);
  });
  it('an error before any check came back sends no drop (nothing is known to be kept)', async () => {
    const r = rig();
    r.kit.answer = () => { throw new Error('link fault'); };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await r.post('/api/kit/installs', { source: SRC });
    await r.lane.drain();
    expect(r.calls).toEqual(['fetch']);
  });
});

describe('a release answer that is not for this request (M2)', () => {
  it.each([
    ['another frame', (req: TestboxKitReq) => ({ ok: true, reply: { t: 'kit.state', installId: req.installId, state: 'ended', refusal: null, detail: null, check: checkOf() } }) as TestboxKitReply],
    ['another install', (_req: TestboxKitReq) => ({ ok: true, reply: { t: 'kit.acted', installId: idOf(99), act: 'release', outcome: 'mismatch' } }) as TestboxKitReply],
    ['another act', (req: TestboxKitReq) => ({ ok: true, reply: { t: 'kit.acted', installId: req.installId, act: 'drop', outcome: 'mismatch' } }) as TestboxKitReply],
  ])('%s is delivery-failed pull-failed, never a hash mismatch, and no pull runs', async (_name, answer) => {
    const r = rig();
    const id = await checked(r);
    const fetchAnswer = r.kit.answer;
    r.kit.answer = (req) => (req.act === 'release' ? answer(req) : fetchAnswer(req));
    await confirm(r, id);
    await r.lane.drain();
    expect(stateOf(r, id)).toBe('delivery-failed:pull-failed');
    expect(callsAfterCheck(r)).toEqual(['release']);
  });
});

describe('a flow that already names the package (M3)', () => {
  /** A real store with a default flow whose skill block names `pkg-a:x`, and one programme pinned to it. */
  function flowWorld(): { db: DatabaseSync; coord: CoordStore } {
    const db = openFresh();
    const coord = new CoordStore(db);
    const base = skeletonFlowDoc('Flow A');
    const doc: FlowDoc = { ...base, blocks: [...base.blocks, { id: 'skill-1', kind: 'skill', title: 'skill-1', role: 'worker', skill: 'pkg-a:x', outcomes: ['done'], at: { x: 0, y: 0 } }] };
    const flow = coord.createFlow(doc, null, 1);
    expect(coord.publishFlow(flow, doc, 2)).toMatchObject({ ok: true });
    expect(coord.setDefaultFlow(flow)).toEqual({ ok: true });
    const run = coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a-programme-a' });
    expect('id' in run).toBe(true);
    return { db, coord };
  }

  it('asks the step-up with no layer and no trust asked, and sends nothing without it', async () => {
    const w = flowWorld();
    const r = rig({ db: w.db, flowReads: w.coord });
    const id = await checked(r);
    const refused = await confirm(r, id);
    expect([refused.status, refused.json['error']]).toEqual([403, 'step-up-required']);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual([]);
    r.steppedUp.add('session-token-a');
    expect((await confirm(r, id)).status).toBe(200);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
  });

  it('a flow read that fails names every package (fail closed), so the step-up asks', async () => {
    const w = flowWorld();
    const broken = { ...w.coord, listFlows: () => { throw new Error('boom'); } } as unknown as FlowLayerReads;
    const r = rig({ db: w.db, flowReads: broken });
    const id = await checked(r);
    expect((await confirm(r, id)).json['error']).toBe('step-up-required');
  });

  it('with no flow naming it, no step-up is asked', async () => {
    const db = openFresh();
    const r = rig({ db, flowReads: new CoordStore(db) });
    const id = await checked(r);
    expect((await confirm(r, id)).status).toBe(200);
    await r.lane.drain();
  });
});

describe('racing doors (M6)', () => {
  it('two Confirms of the same screen: exactly one wins, the other is refused and makes no box act', async () => {
    const r = rig();
    const id = await checked(r);
    const [a, b] = await Promise.all([confirm(r, id), confirm(r, id)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(['busy', 'stale-revision', 'not-checked']).toContain((a.status === 200 ? b : a).json['error']);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
    expect(stateOf(r, id)).toBe('stored');
  });

  it('a Confirm racing a Decline: exactly one wins, and the loser sends nothing', async () => {
    const r = rig();
    const id = await checked(r);
    const [c, d] = await Promise.all([confirm(r, id), r.post(`/api/kit/installs/${id}/decline`, { revision: 1 })]);
    expect([c.status, d.status].sort()).toEqual([200, 409]);
    await r.lane.drain();
    if (c.status === 200) {
      expect(callsAfterCheck(r)).toEqual(['release', 'pull', 'drop']);
      expect(stateOf(r, id)).toBe('stored');
    } else {
      expect(callsAfterCheck(r)).toEqual(['drop']);
      expect(stateOf(r, id)).toBe('declined');
    }
  });

  it('a Decline racing a Confirm in the other order is the same: one winner', async () => {
    const r = rig();
    const id = await checked(r);
    const [d, c] = await Promise.all([r.post(`/api/kit/installs/${id}/decline`, { revision: 1 }), confirm(r, id)]);
    expect([c.status, d.status].sort()).toEqual([200, 409]);
    await r.lane.drain();
    expect(callsAfterCheck(r)).toEqual(d.status === 200 ? ['drop'] : ['release', 'pull', 'drop']);
  });
});

describe('the boot settle', () => {
  it('ends a fetching row left by a restart, so the start door answers and is not busy', async () => {
    const db = openFresh();
    expect(startInstall(db, { id: idOf(50), at: 1, actor: 'actor-a', source: SOURCE })).toBe('started');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = rig({ db });
    expect(stateOf(r, idOf(50))).toBe('refused:interrupted');
    expect((await r.post('/api/kit/installs', { source: SRC })).status).toBe(200);
    await r.lane.drain();
  });
});
