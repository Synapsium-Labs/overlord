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
import { installViewOf, setLayer, startInstall } from '../src/kit/kitStore.js';
import { MASKED_GET_ROUTES } from '../src/server.js';
import { refuseRoute } from '../src/refuse.js';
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

function rig(o: { enabled?: boolean; db?: DatabaseSync; check?: KitCheck } = {}): Rig {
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
  registerKitInstallRoutes(app, { gate, db: () => db, lane: () => lane, fleetState: () => ({ ccdVerbs: caps.verbs }), now: () => clock.now });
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

describe('the gates', () => {
  it('dark: all four doors refuse auth-off, and nothing starts', async () => {
    const r = rig({ enabled: false });
    for (const [method, url, body] of [
      ['POST', '/api/kit/installs', { source: SRC }], ['GET', '/api/kit/installs', undefined],
      ['POST', `/api/kit/installs/${idOf(1)}/confirm`, { revision: 1, trustSource: false }], ['POST', `/api/kit/installs/${idOf(1)}/decline`, { revision: 1 }],
    ] as const) {
      const res = method === 'GET' ? await r.get(url) : await r.post(url, body);
      expect([res.status, res.json['error']], `${method} ${url}`).toEqual([501, 'auth-off']);
    }
    expect(r.calls).toEqual([]);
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
