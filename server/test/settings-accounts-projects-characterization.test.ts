// Settings plan 2026-12-13, wave S4, Task 1: the CHARACTERIZATION of the four door groups S4 extracts into deciders and acts:
// the account lane switch (`POST /api/accounts/:id/enable` and `/disable`), the account facts (`POST /api/accounts/:id/set`),
// the account pool (`POST /api/pools/accounts/:id`, inline in `server.ts`), the project pool (`POST /api/projects/:project/pool`,
// inline in `server.ts`) and the project's linking (`POST /api/projects/:project/linking`, `linking/routes.ts`). It pins
// today's behaviour, green on `main` BEFORE the extraction, and the extraction commits must leave this file unchanged and
// green (a move commit changes behaviour nowhere; an intended change is a commit of its own).
//
// Every case goes through HTTP (`app.inject`), so what is pinned is the status, the answer body and the side effects, never
// a function's name:
//   - the two lane routes and `set` mount `registerAccountRoutes` on a bare Fastify over recording fakes (the account gate,
//     the `AccountOps` port, the audit writer, the roster `view` and `laneOf`), the idiom of the per-door suites
//     `account-routes-check.test.ts` and `account-routes-write.test.ts`, but with no launcher, so each case can hand the
//     door the exact `AccountOpResult` it wants to read;
//   - the pool doors and the linking write mount the real server (`buildServer`) over a fixture home, as
//     `pool-accounts-route.test.ts`, `project-pool-route.test.ts` and `linking-routes.test.ts` do: a real `CoordStore` over a
//     fixture `coord.db`, the real local io over a fixture registry directory, and a recording fake `ccd` runner.
// Each describe pins, for one door: (1) the order of its refusals (what answers before what, and which side effects a
// refusal leaves undone), (2) every refusal's status and answer body, exactly, (3) the effect a good call has and the answer
// it reads back, and (4) the audit rows or stored values after it.
//
// Fixture HOMEs only (`mkTmp`); names are neutral (`lane-a`, `lane-b`, `pool-a`, `pool-b`, `project-a`, `node-1`).
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { ACCOUNT_CAPS, type LaneWire, type RosterWire } from '../../shared/api.js';
import { buildServer, type Deps } from '../src/server.js';
import { loadConfig } from '../src/config.js';
import { Tmux, type Runner } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { PoolEdgeLog } from '../src/coord/pooledgelog.js';
import { POOLS_DIR_NAME } from '../src/pools.js';
import { refuseRoute } from '../src/refuse.js';
import { gateActorOf, type AccountAudit, type AccountEventInput } from '../src/accounts/audit.js';
import { AuthAttempts } from '../src/accounts/attempts.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { AccountOpFields, AccountOpResult, AccountOps } from '../src/accounts/ops.js';
import { registerAccountRoutes } from '../src/accounts/routes.js';
import { DEFAULT_TEST_ROSTER, seedRoster } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
const homes: string[] = [];
let coords: CoordStore[] = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
  for (const c of coords) c.db.close();
  coords = [];
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true });
});

const answer = (r: { statusCode: number; json: () => unknown }): [number, unknown] => [r.statusCode, r.json()];

// ── the account lane routes and `set`, over recording fakes ─────────────────────────────────────────────────────────────────

/** The account gate's ask, as the route made it. */
interface Ask { cap: string | null; stepUp?: boolean }
/** One op call, as the route made it. */
interface OpCall { sub: string; id: string | null; fields: AccountOpFields; stdin: string | null }

const DEVICE = 'device-a';
const SESSION_HASH = 'abcdef0123456789';
const NODE = 'node-1';
const ROSTER_VIEW = [{ id: 'lane-a', label: 'lane-a' }, { id: 'lane-b', label: 'lane-b' }] as unknown as RosterWire[];
const LANE_VIEW = { state: 'lane-state-as-read' } as unknown as LaneWire;
const EXITED_OK: AccountOpResult = { kind: 'exited', code: 0, stdout: '' };
const refusedBy = (error: string, extra: Record<string, unknown> = {}): AccountOpResult =>
  ({ kind: 'exited', code: 1, stdout: `${JSON.stringify({ ok: false, error, detail: 'a sentence that must never cross', ...extra })}\n` });

interface AccountRigOpts {
  /** `'all'`: the gate refuses every ask (`unauthenticated`); `'step-up'`: it refuses only an ask that wants the step-up. */
  refuse?: 'all' | 'step-up';
  /** What the op answers (default: exited 0). */
  result?: AccountOpResult;
  /** What `view` answers for the lane; `null`: the roster no longer holds it. */
  lane?: LaneWire | null;
}

/** `registerAccountRoutes` on a bare Fastify; `lane-a` is rostered with a provider, `lane-b` with none, the rest unknown. */
const accountRig = async (o: AccountRigOpts = {}) => {
  const asks: Ask[] = [];
  const ops: OpCall[] = [];
  const rows: AccountEventInput[] = [];
  const views: string[] = [];
  const gate: AccountGate = (_req, reply, ask) => {
    asks.push({ cap: ask.cap, ...(ask.stepUp === undefined ? {} : { stepUp: ask.stepUp }) });
    reply.header('cache-control', 'no-store');
    if (o.refuse === 'all') { refuseRoute(reply, 'unauthenticated'); return { pass: false }; }
    if (o.refuse === 'step-up' && ask.stepUp === true) { refuseRoute(reply, 'step-up-required'); return { pass: false }; }
    return { pass: true, actor: gateActorOf(DEVICE, SESSION_HASH), sessionIdHash: SESSION_HASH };
  };
  const audit = { write: (e: AccountEventInput) => { rows.push(e); return { ok: true, id: rows.length }; } } as unknown as AccountAudit;
  const run: AccountOps['run'] = async (sub, id, fields, stdin) => {
    ops.push({ sub, id, fields, stdin: stdin === undefined ? null : stdin.toString('utf8') });
    return o.result ?? EXITED_OK;
  };
  const app = Fastify();
  registerAccountRoutes(app, {
    gate, ops: { run }, audit,
    laneOf: (id) => (id === 'lane-a' ? { provider: 'anthropic' } : id === 'lane-b' ? { provider: null } : null),
    view: async (id) => { views.push(id); return { roster: ROSTER_VIEW, lane: o.lane === undefined ? LANE_VIEW : o.lane }; },
    fleetIdentity: () => NODE,
    laneState: async () => { throw new Error('not reached by these doors'); },
    sessionsOn: async () => { throw new Error('not reached by these doors'); },
    attempts: new AuthAttempts(),
    authStatus: async () => { throw new Error('not reached by these doors'); },
    mask: (v) => v,
  });
  apps.push(app);
  /** The audit rows, as the writer was handed them, with the actor as its stored text. */
  const written = () => rows.map((r) => ({ ...r, actor: String(r.actor) }));
  return { app, asks, ops, views, written };
};

const ACTOR_TEXT = `${DEVICE} ${SESSION_HASH.slice(0, 8)}`;
const CAP = ACCOUNT_CAPS[0];
const postAccount = (app: FastifyInstance, id: string, sub: string, payload?: unknown) =>
  app.inject({ method: 'POST', url: `/api/accounts/${id}/${sub}`, ...(payload === undefined ? {} : { payload: payload as never }) });

/** The verb's refusal envelope or the op's own outcome, and the answer a lane route (and `set`) maps it to. */
const MAPPED: readonly { name: string; result: AccountOpResult; status: number; body: Record<string, unknown>; outcome: string; code: string }[] = [
  { name: 'a non-zero exit with no envelope', result: { kind: 'exited', code: 1, stdout: 'not json\n' }, status: 409, body: { ok: false, error: 'lane-act-refused' }, outcome: 'failed', code: 'lane-act-refused' },
  { name: 'last-enabled-home', result: refusedBy('last-enabled-home'), status: 409, body: { ok: false, error: 'last-enabled-home' }, outcome: 'refused', code: 'last-enabled-home' },
  { name: 'lane-busy', result: refusedBy('lane-busy'), status: 409, body: { ok: false, error: 'lane-busy' }, outcome: 'refused', code: 'lane-busy' },
  { name: 'not-ready with a reason the vocabulary names', result: refusedBy('not-ready', { reason: 'not-checked' }), status: 503, body: { ok: false, error: 'not-ready', reason: 'not-checked' }, outcome: 'refused', code: 'not-ready' },
  { name: 'not-ready with a reason it does not name', result: refusedBy('not-ready', { reason: 'a free sentence' }), status: 503, body: { ok: false, error: 'not-ready' }, outcome: 'refused', code: 'not-ready' },
  { name: 'unknown-id', result: refusedBy('unknown-id'), status: 404, body: { ok: false, error: 'not-found' }, outcome: 'refused', code: 'not-found' },
  { name: 'a plain verb code', result: refusedBy('some-verb-code'), status: 409, body: { ok: false, error: 'lane-act-refused', verbCode: 'some-verb-code' }, outcome: 'refused', code: 'lane-act-refused' },
  { name: 'a verb code that is not a plain word', result: refusedBy('Not A Plain Word'), status: 409, body: { ok: false, error: 'lane-act-refused' }, outcome: 'refused', code: 'lane-act-refused' },
  { name: 'a timeout', result: { kind: 'timeout' }, status: 502, body: { ok: false, error: 'outcome-unknown' }, outcome: 'unknown', code: 'outcome-unknown' },
  { name: 'a lost answer', result: { kind: 'lost' }, status: 502, body: { ok: false, error: 'outcome-unknown' }, outcome: 'unknown', code: 'outcome-unknown' },
  { name: 'an output past its cap', result: { kind: 'too-large' }, status: 502, body: { ok: false, error: 'outcome-unknown' }, outcome: 'unknown', code: 'outcome-unknown' },
  { name: 'a verb that never started', result: { kind: 'not-started' }, status: 503, body: { ok: false, error: 'unavailable' }, outcome: 'failed', code: 'unavailable' },
  { name: 'an arm that cannot run the sub', result: { kind: 'unsupported' }, status: 501, body: { ok: false, error: 'unsupported' }, outcome: 'refused', code: 'unsupported' },
];

describe('POST /api/accounts/:id/enable and /disable', () => {
  for (const sub of ['enable', 'disable'] as const) {
    describe(sub, () => {
      it('asks the account gate first, with the first cap word and no step-up, and a refusal runs no op and writes no row', async () => {
        const t = await accountRig({ refuse: 'all' });
        const r = await postAccount(t.app, 'lane-a', sub);
        expect(answer(r)).toEqual([401, { ok: false, error: 'unauthenticated' }]);
        expect(r.headers['cache-control']).toBe('no-store');
        expect(t.asks).toEqual([{ cap: CAP }]);
        expect(t.ops).toEqual([]);
        expect(t.written()).toEqual([]);
        // The gate answers before the id is read: a bad id and an unknown id are not told apart from it.
        const bad = await postAccount(t.app, 'a%20b', sub);
        expect(answer(bad)).toEqual([401, { ok: false, error: 'unauthenticated' }]);
      });

      it('an id off the account grammar is 400 bad-account-id, with no op and no audit row', async () => {
        const t = await accountRig();
        expect(answer(await postAccount(t.app, 'a%20b', sub))).toEqual([400, { ok: false, error: 'bad-account-id' }]);
        expect(t.ops).toEqual([]);
        expect(t.written()).toEqual([]);
        expect(t.views).toEqual([]);
      });

      it('an id the roster lacks is 404 not-found, with no op and no audit row', async () => {
        const t = await accountRig();
        expect(answer(await postAccount(t.app, 'lane-zz', sub))).toEqual([404, { ok: false, error: 'not-found' }]);
        expect(t.ops).toEqual([]);
        expect(t.written()).toEqual([]);
        expect(t.views).toEqual([]);
      });

      it('a good run calls the op with the sub, the id and no fields, writes one ok row, and answers the re-read roster and lane', async () => {
        const t = await accountRig();
        const r = await postAccount(t.app, 'lane-a', sub);
        expect(answer(r)).toEqual([200, { ok: true, roster: ROSTER_VIEW, lane: LANE_VIEW }]);
        expect(r.headers['cache-control']).toBe('no-store');
        expect(t.ops).toEqual([{ sub, id: 'lane-a', fields: {}, stdin: null }]);
        expect(t.views).toEqual(['lane-a']);
        expect(t.written()).toStrictEqual([{ act: sub, laneId: 'lane-a', provider: 'anthropic', outcome: 'ok', fleetIdentity: NODE, actor: ACTOR_TEXT }]);
      });

      it('a lane the roster carries with no provider writes the row with provider null', async () => {
        const t = await accountRig();
        expect((await postAccount(t.app, 'lane-b', sub)).statusCode).toBe(200);
        expect(t.written()).toStrictEqual([{ act: sub, laneId: 'lane-b', provider: null, outcome: 'ok', fleetIdentity: NODE, actor: ACTOR_TEXT }]);
      });

      it('sends no body field to the op, whatever the request carries', async () => {
        const t = await accountRig();
        await postAccount(t.app, 'lane-a', sub, { force: true, fields: { a: 'b' } });
        expect(t.ops).toEqual([{ sub, id: 'lane-a', fields: {}, stdin: null }]);
      });

      for (const m of MAPPED) {
        it(`${m.name}: ${m.status} ${String(m.body['error'])}, one audit row (${m.outcome}), and the lane is not re-read`, async () => {
          const t = await accountRig({ result: m.result });
          const r = await postAccount(t.app, 'lane-a', sub);
          expect(answer(r)).toEqual([m.status, m.body]);
          expect(t.ops).toHaveLength(1);
          expect(t.views).toEqual([]);
          expect(t.written()).toStrictEqual([{
            act: sub, laneId: 'lane-a', provider: 'anthropic', outcome: m.outcome, code: m.code, fleetIdentity: NODE, actor: ACTOR_TEXT,
          }]);
        });
      }

      it('a lane the roster lost between the act and the read answers 404 not-found, after the ok row was written', async () => {
        const t = await accountRig({ lane: null });
        expect(answer(await postAccount(t.app, 'lane-a', sub))).toEqual([404, { ok: false, error: 'not-found' }]);
        expect(t.ops).toHaveLength(1);
        expect(t.written()).toStrictEqual([{ act: sub, laneId: 'lane-a', provider: 'anthropic', outcome: 'ok', fleetIdentity: NODE, actor: ACTOR_TEXT }]);
      });
    });
  }
});

describe('POST /api/accounts/:id/set', () => {
  const set = (t: Awaited<ReturnType<typeof accountRig>>, body?: unknown, id = 'lane-a') => postAccount(t.app, id, 'set', body);
  const refusedRow = (code: string, laneId = 'lane-a') =>
    ({ act: 'set', laneId, provider: laneId === 'lane-a' ? 'anthropic' : null, outcome: 'refused', code, fleetIdentity: NODE, actor: ACTOR_TEXT });

  it('asks the account gate first, with the first cap word and no step-up; a refusal runs no op and writes no row', async () => {
    const t = await accountRig({ refuse: 'all' });
    expect(answer(await set(t, { placement: 'overflow' }))).toEqual([401, { ok: false, error: 'unauthenticated' }]);
    expect(answer(await set(t, { placement: 'overflow' }, 'a%20b'))).toEqual([401, { ok: false, error: 'unauthenticated' }]);
    expect(t.asks).toEqual([{ cap: CAP }, { cap: CAP }]);
    expect(t.ops).toEqual([]);
    expect(t.written()).toEqual([]);
  });

  it('an id off the account grammar is 400 bad-account-id and an unknown one 404 not-found, each before the body is read, with no row', async () => {
    const t = await accountRig();
    expect(answer(await set(t, [], 'a%20b'))).toEqual([400, { ok: false, error: 'bad-account-id' }]);
    expect(answer(await set(t, [], 'lane-zz'))).toEqual([404, { ok: false, error: 'not-found' }]);
    expect(t.ops).toEqual([]);
    expect(t.written()).toEqual([]);
  });

  describe('a bad body is 400 bad-request with a refused audit row, and no op, no step-up and no re-read', () => {
    const cases: [string, unknown][] = [
      ['an array', []],
      ['no body at all', undefined],
      ['no known key', {}],
      ['every known key undefined', { stated: undefined }],
      ['an unknown key beside a known one', { placement: 'overflow', colour: 'red' }],
      ['an unknown key alone', { colour: 'red' }],
      ['a key a later wave owns', { limit: 5, placement: 'overflow' }],
      ['fableBilling not in included|credits', { fableBilling: 'free' }],
      ['fableBilling not a string', { fableBilling: true }],
      ['continuity not on|off', { continuity: 'maybe' }],
      ['continuity not a string', { continuity: true }],
      ['placement not a string', { placement: 7 }],
      ['org not a string', { org: 7 }],
      ['org off the label shape (upper case)', { org: 'Org-A' }],
      ['org off the label shape (empty)', { org: '' }],
      ['org off the label shape (too long)', { org: `a${'b'.repeat(32)}` }],
      ['org off the label shape (a leading digit)', { org: '1org' }],
    ];
    for (const [name, body] of cases) {
      it(name, async () => {
        const t = await accountRig();
        expect(answer(await set(t, body))).toEqual([400, { ok: false, error: 'bad-request' }]);
        expect(t.asks).toEqual([{ cap: CAP }]);
        expect(t.ops).toEqual([]);
        expect(t.views).toEqual([]);
        expect(t.written()).toStrictEqual([refusedRow('bad-request')]);
      });
    }

    it('and a bad body beside a widening fact is refused before the step-up is asked', async () => {
      const t = await accountRig();
      expect(answer(await set(t, { fableBilling: 'included', placement: 7 }))).toEqual([400, { ok: false, error: 'bad-request' }]);
      expect(t.asks).toEqual([{ cap: CAP }]);
    });
  });

  it('an org shaped like an organization id is 400 org-looks-like-an-id, with its row, before any op and any step-up', async () => {
    for (const org of ['0123456789abcdef0123456789abcdef', '01234567-89ab-cdef-0123-456789abcdef', '0123456789ABCDEF0123456789ABCDEF']) {
      const t = await accountRig();
      expect(answer(await set(t, { org, continuity: 'on' })), org).toEqual([400, { ok: false, error: 'org-looks-like-an-id' }]);
      expect(t.asks).toEqual([{ cap: CAP }]);
      expect(t.ops).toEqual([]);
      expect(t.written()).toStrictEqual([refusedRow('org-looks-like-an-id')]);
    }
  });

  it('a stated account off the identity grammar is 400 bad-stated, with its row, before any op and any step-up', async () => {
    const bad: unknown[] = [7, '', '   ', 'a\nb', 'x'.repeat(2000)];
    for (const stated of bad) {
      const t = await accountRig();
      expect(answer(await set(t, { stated, fableBilling: 'included' })), String(stated).slice(0, 20)).toEqual([400, { ok: false, error: 'bad-stated' }]);
      expect(t.asks).toEqual([{ cap: CAP }]);
      expect(t.ops).toEqual([]);
      expect(t.written()).toStrictEqual([refusedRow('bad-stated')]);
    }
  });

  describe('the step-up for a widening fact', () => {
    it("fableBilling 'included' asks the gate a second time, with the step-up, before the op, and passes it the field", async () => {
      const t = await accountRig();
      expect(answer(await set(t, { fableBilling: 'included' }))).toEqual([200, { ok: true, roster: ROSTER_VIEW, lane: LANE_VIEW }]);
      expect(t.asks).toEqual([{ cap: CAP }, { cap: CAP, stepUp: true }]);
      expect(t.ops).toEqual([{ sub: 'set', id: 'lane-a', fields: { fableBilling: 'included' }, stdin: null }]);
    });

    it("continuity 'on' asks the step-up too", async () => {
      const t = await accountRig();
      expect((await set(t, { continuity: 'on' })).statusCode).toBe(200);
      expect(t.asks).toEqual([{ cap: CAP }, { cap: CAP, stepUp: true }]);
      expect(t.ops).toEqual([{ sub: 'set', id: 'lane-a', fields: { continuity: 'on' }, stdin: null }]);
    });

    it('a refused step-up answers the gate\'s own refusal, runs no op, re-reads nothing and writes no row', async () => {
      for (const body of [{ fableBilling: 'included' }, { continuity: 'on' }, { placement: 'overflow', fableBilling: 'included' }]) {
        const t = await accountRig({ refuse: 'step-up' });
        expect(answer(await set(t, body)), JSON.stringify(body)).toEqual([403, { ok: false, error: 'step-up-required' }]);
        expect(t.asks).toEqual([{ cap: CAP }, { cap: CAP, stepUp: true }]);
        expect(t.ops).toEqual([]);
        expect(t.views).toEqual([]);
        expect(t.written()).toEqual([]);
      }
    });

    it("a narrowing or neutral fact asks no step-up, and the same refusing gate lets it through", async () => {
      const cases: [unknown, Record<string, string>][] = [
        [{ fableBilling: 'credits' }, { fableBilling: 'credits' }],
        [{ continuity: 'off' }, { continuity: 'off' }],
        [{ org: 'org-a' }, { org: 'org-a' }],
        [{ org: 'none' }, { org: 'none' }],
        [{ placement: 'overflow' }, { placement: 'overflow' }],
      ];
      for (const [body, fields] of cases) {
        const t = await accountRig({ refuse: 'step-up' });
        expect((await set(t, body)).statusCode, JSON.stringify(body)).toBe(200);
        expect(t.asks, JSON.stringify(body)).toEqual([{ cap: CAP }]);
        expect(t.ops).toEqual([{ sub: 'set', id: 'lane-a', fields, stdin: null }]);
      }
    });
  });

  it('hands the op every field the body carries, as strings, and the stated account on stdin and never as a field', async () => {
    const t = await accountRig();
    const r = await set(t, { stated: 'person-a', placement: 'overflow', fableBilling: 'credits', continuity: 'off', org: 'org-a' });
    expect(answer(r)).toEqual([200, { ok: true, roster: ROSTER_VIEW, lane: LANE_VIEW }]);
    expect(t.ops).toEqual([{
      sub: 'set', id: 'lane-a',
      fields: { placement: 'overflow', fableBilling: 'credits', continuity: 'off', org: 'org-a' },
      stdin: 'person-a',
    }]);
    expect(t.views).toEqual(['lane-a']);
  });

  it('writes one ok row for a good run, with the lane\'s provider', async () => {
    const t = await accountRig();
    await set(t, { placement: 'overflow' });
    expect(t.written()).toStrictEqual([{ act: 'set', laneId: 'lane-a', provider: 'anthropic', outcome: 'ok', fleetIdentity: NODE, actor: ACTOR_TEXT }]);
  });

  for (const m of MAPPED) {
    it(`${m.name}: ${m.status} ${String(m.body['error'])}, one audit row (${m.outcome}), and the lane is not re-read`, async () => {
      const t = await accountRig({ result: m.result });
      expect(answer(await set(t, { placement: 'overflow' }))).toEqual([m.status, m.body]);
      expect(t.ops).toHaveLength(1);
      expect(t.views).toEqual([]);
      expect(t.written()).toStrictEqual([{
        act: 'set', laneId: 'lane-a', provider: 'anthropic', outcome: m.outcome, code: m.code, fleetIdentity: NODE, actor: ACTOR_TEXT,
      }]);
    });
  }

  it('a verb refusal of its own bad-stated and org-looks-like-an-id crosses as the same word', async () => {
    for (const code of ['bad-stated', 'org-looks-like-an-id']) {
      const t = await accountRig({ result: refusedBy(code) });
      expect(answer(await set(t, { placement: 'overflow' }))).toEqual([400, { ok: false, error: code }]);
    }
  });

  it('a lane the roster lost between the act and the read answers 404 not-found, after the ok row was written', async () => {
    const t = await accountRig({ lane: null });
    expect(answer(await set(t, { placement: 'overflow' }))).toEqual([404, { ok: false, error: 'not-found' }]);
    expect(t.written()).toStrictEqual([{ act: 'set', laneId: 'lane-a', provider: 'anthropic', outcome: 'ok', fleetIdentity: NODE, actor: ACTOR_TEXT }]);
  });
});

// ── the real server: the account pool, the project pool and the linking write ───────────────────────────────────────────────

const ROSTER_POOLED = {
  ...DEFAULT_TEST_ROSTER,
  accounts: DEFAULT_TEST_ROSTER.accounts.map((a) => (a.id === 'claude' ? { ...a, pool: 'pool-a' } : a)),
};

const failing: Runner = async () => ({ ran: true, code: 1, stdout: '', stderr: '' });

interface ServerOpts {
  roster?: unknown;
  runner?: Runner;
  /** A coordination store over a fixture `coord.db` (default: yes). */
  coord?: boolean;
  /** The account pool edge log beside it (default: yes). */
  poolEdgeLog?: boolean;
  deps?: Partial<Deps>;
}

const server = async (o: ServerOpts = {}) => {
  const home = mkTmp('ccrc-settings-accounts-projects-');
  homes.push(home);
  seedRoster(home, o.roster ?? ROSTER_POOLED);
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const cfg = loadConfig({ CCRC_HOME: home });
  const run = o.runner ?? failing;
  const coord = o.coord === false ? undefined : new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  if (coord !== undefined) coords.push(coord);
  const poolEdgeLog = o.poolEdgeLog === false ? undefined : new PoolEdgeLog(path.join(home, '.ccrc', 'pool-edges.log'));
  const app = await buildServer({
    cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(),
    ...(coord === undefined ? {} : { coord }), ...(poolEdgeLog === undefined || coord === undefined ? {} : { poolEdgeLog }),
    ...o.deps,
  } as Deps);
  await app.ready();
  apps.push(app);
  return { app, home, coord, cfg, poolsDir: path.join(home, '.cc-sessions', POOLS_DIR_NAME) };
};

// ── account pool ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/pools/accounts/:id', () => {
  const post = (app: FastifyInstance, id: string, body?: unknown) =>
    app.inject({ method: 'POST', url: `/api/pools/accounts/${id}`, ...(body === undefined ? {} : { payload: body as never }) });

  it('is 501 not-configured with no coordination store, and with a store but no pool edge log; the check comes before the id and the body', async () => {
    const none = await server({ coord: false });
    expect(answer(await post(none.app, 'a%20b', { pools: 'nope' }))).toEqual([501, { ok: false, error: 'not-configured' }]);
    expect(answer(await post(none.app, 'claude', { pools: ['pool-a'] }))).toEqual([501, { ok: false, error: 'not-configured' }]);
    const noLog = await server({ poolEdgeLog: false });
    expect(answer(await post(noLog.app, 'claude', { pools: ['pool-a'] }))).toEqual([501, { ok: false, error: 'not-configured' }]);
    expect(noLog.coord!.accountPoolEdges().size).toBe(0);
    expect(noLog.coord!.poolEpoch().epoch).toBe(0);
  });

  it('an id off the account grammar is 400 bad-account-id, before the body is read, and nothing is stored', async () => {
    const t = await server();
    for (const id of ['a%20b', encodeURIComponent(' '), 'a'.repeat(65)]) {
      expect(answer(await post(t.app, id, { pools: 'nope' })), id).toEqual([400, { ok: false, error: 'bad-account-id' }]);
    }
    expect(t.coord!.accountPoolEdges().size).toBe(0);
    expect(t.coord!.poolEpoch().epoch).toBe(0);
  });

  it('a body whose pools is missing or not an array of strings is 400 bad-request, checked before the pool names', async () => {
    const t = await server();
    for (const body of [undefined, {}, { pools: 'pool-a' }, { pools: [7] }, { pools: [null] }, { pools: ['Pool_A', 7] }, { pools: { 0: 'pool-a' } }]) {
      expect(answer(await post(t.app, 'claude', body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request' }]);
    }
    expect(t.coord!.accountPoolEdges().size).toBe(0);
  });

  it('a pool name off the grammar is 400 bad-pool-name, and nothing is stored', async () => {
    const t = await server();
    for (const pools of [['Pool_A'], [''], ['1pool'], ['pool a'], ['-pool'], ['a'.repeat(33)], ['pool-a', 'Bad']]) {
      expect(answer(await post(t.app, 'claude', { pools })), JSON.stringify(pools)).toEqual([400, { ok: false, error: 'bad-pool-name' }]);
    }
    expect(t.coord!.accountPoolEdges().size).toBe(0);
    expect(t.coord!.poolEpoch().epoch).toBe(0);
  });

  it('two pools are 400 multi-pool-not-supported with the pools named, the store refusing, and nothing is stored', async () => {
    const t = await server();
    const r = await post(t.app, 'claude', { pools: ['pool-a', 'pool-b'] });
    expect(answer(r)).toEqual([400, { ok: false, error: 'multi-pool-not-supported', pools: ['pool-a', 'pool-b'] }]);
    expect(t.coord!.accountPoolEdges().has('claude')).toBe(false);
    expect(t.coord!.poolEpoch().epoch).toBe(0);
  });

  it('a good write answers 200 {ok, epoch} with the epoch read back from the store, and the edge stored; a rostered id carries no warning', async () => {
    const t = await server();
    const r = await post(t.app, 'claude', { pools: ['pool-a'] });
    expect(answer(r)).toEqual([200, { ok: true, epoch: 1 }]);
    expect(t.coord!.poolEpoch().epoch).toBe(1);
    expect(t.coord!.accountPoolEdges().get('claude')).toEqual(['pool-a']);
    // Another account, another epoch.
    expect(answer(await post(t.app, 'claude-a', { pools: ['pool-b'] }))).toEqual([200, { ok: true, epoch: 2 }]);
    expect(t.coord!.accountPoolEdges().get('claude-a')).toEqual(['pool-b']);
    expect(t.coord!.accountPoolEdges().get('claude')).toEqual(['pool-a']);
  });

  it('an id on the grammar that the roster lacks is stored and answered with warning unknown-account', async () => {
    const t = await server();
    expect(answer(await post(t.app, 'lane-zz', { pools: ['pool-a'] }))).toEqual([200, { ok: true, epoch: 1, warning: 'unknown-account' }]);
    expect(t.coord!.accountPoolEdges().get('lane-zz')).toEqual(['pool-a']);
    // The grammar is wider than the roster's own: an upper-case id with a dot is stored too.
    expect(answer(await post(t.app, 'Lane.Zz-9', { pools: ['pool-b'] }))).toEqual([200, { ok: true, epoch: 2, warning: 'unknown-account' }]);
    expect(t.coord!.accountPoolEdges().get('Lane.Zz-9')).toEqual(['pool-b']);
  });

  it('pools [] clears a stored edge and moves the epoch; the clear of an account with no edge is answered 200 too', async () => {
    const t = await server();
    await post(t.app, 'claude', { pools: ['pool-a'] });
    expect(t.coord!.poolEpoch().epoch).toBe(1);
    const cleared = await post(t.app, 'claude', { pools: [] });
    expect(answer(cleared)).toEqual([200, { ok: true, epoch: 2 }]);
    expect(t.coord!.accountPoolEdges().has('claude')).toBe(false);
    const again = await post(t.app, 'claude-a', { pools: [] });
    expect(again.statusCode).toBe(200);
    expect(t.coord!.accountPoolEdges().has('claude-a')).toBe(false);
  });

  it('the stored edge is the one the write names: a second pool for the same account replaces the first', async () => {
    const t = await server();
    await post(t.app, 'claude', { pools: ['pool-a'] });
    expect(answer(await post(t.app, 'claude', { pools: ['pool-b'] }))).toEqual([200, { ok: true, epoch: 2 }]);
    expect(t.coord!.accountPoolEdges().get('claude')).toEqual(['pool-b']);
  });
});

// ── project pool ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/projects/:project/pool', () => {
  const post = (app: FastifyInstance, project: string, body?: unknown) =>
    app.inject({ method: 'POST', url: `/api/projects/${project}/pool`, ...(body === undefined ? {} : { payload: body as never }) });

  /** A runner that records the argv and lets a case act on the registry the way the verb does. */
  const runnerThat = (act: (argv: string[]) => void = () => {}, code = 0, stderr = '') => {
    const calls: string[][] = [];
    const run: Runner = async (_cmd, args) => {
      calls.push([...args]);
      act([...args]);
      return { ran: true, code, stdout: '', stderr };
    };
    return { run, calls };
  };
  const tagWith = (dir: string, project: string, bytes: string) => (): void => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, project), bytes);
  };

  it('a body whose pool is neither a string nor null is 400 bad-request, and ccd is not called', async () => {
    const { run, calls } = runnerThat();
    const t = await server({ runner: run });
    for (const body of [undefined, {}, { pool: 7 }, { pool: true }, { pool: ['pool-a'] }, { pool: { a: 1 } }]) {
      expect(answer(await post(t.app, 'project-a', body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request' }]);
    }
    expect(calls).toEqual([]);
  });

  it('a pool name off the grammar is 400 bad-pool-name, and ccd is not called, even when the deployed ccd lacks the verb', async () => {
    const { run, calls } = runnerThat();
    const t = await server({ runner: run, deps: { fleetState: { connected: true, downSince: null, ccdVerbs: ['swap'], rosterFp: null, build: null } } });
    for (const pool of ['', 'Pool-A', 'pool a', '1pool', 'pool_a', '-pool', 'a'.repeat(33)]) {
      expect(answer(await post(t.app, 'project-a', { pool })), pool).toEqual([400, { ok: false, error: 'bad-pool-name' }]);
    }
    expect(calls).toEqual([]);
  });

  it('is 501 unsupported when the deployed ccd lists no project-pool verb, for a set and for a clear, and ccd is not called', async () => {
    const { run, calls } = runnerThat();
    const t = await server({ runner: run, deps: { fleetState: { connected: true, downSince: null, ccdVerbs: ['swap', 'start'], rosterFp: null, build: null } } });
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([501, { ok: false, error: 'unsupported' }]);
    expect(answer(await post(t.app, 'project-a', { pool: null }))).toEqual([501, { ok: false, error: 'unsupported' }]);
    expect(calls).toEqual([]);
  });

  it('proceeds when the measured verb list names the verb, and when no list was measured at all', async () => {
    const named = runnerThat();
    const a = await server({ runner: named.run, deps: { fleetState: { connected: true, downSince: null, ccdVerbs: ['project-pool'], rosterFp: null, build: null } } });
    expect((await post(a.app, 'project-a', { pool: 'pool-a' })).statusCode).toBe(200);
    expect(named.calls).toHaveLength(1);
    const unmeasured = runnerThat();
    const b = await server({ runner: unmeasured.run });
    expect((await post(b.app, 'project-a', { pool: 'pool-a' })).statusCode).toBe(200);
    expect(unmeasured.calls).toHaveLength(1);
  });

  it('runs ccd with --pool for a set and --clear for a clear, naming the project', async () => {
    const { run, calls } = runnerThat();
    const t = await server({ runner: run });
    await post(t.app, 'project-a', { pool: 'pool-a' });
    await post(t.app, 'project-b', { pool: null });
    expect(calls).toEqual([
      ['project-pool', '--project', 'project-a', '--pool', 'pool-a'],
      ['project-pool', '--project', 'project-b', '--clear'],
    ]);
  });

  it('is 502 {ok: false, stderr} with ccd\'s own sentence, its refusal-token lines stripped, when the box refuses', async () => {
    const { run } = runnerThat(() => {}, 1, 'ccd-refusal: project-pool pool-malformed\nccd: pool tag for project-a is malformed');
    const t = await server({ runner: run });
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([502, { ok: false, stderr: 'ccd: pool tag for project-a is malformed' }]);
    expect(answer(await post(t.app, 'project-a', { pool: null }))).toEqual([502, { ok: false, stderr: 'ccd: pool tag for project-a is malformed' }]);
  });

  it('answers untagged when the verb wrote nothing, never the requested value', async () => {
    const t = await server({ runner: runnerThat().run });
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([200, { ok: true, pool: { state: 'untagged' } }]);
  });

  it('measures the registry\'s pools file for the project, not what the request asked for', async () => {
    let poolsDir = '';
    const writes = { bytes: 'pool-a' };
    const { run } = runnerThat(() => tagWith(poolsDir, 'project-a', writes.bytes)());
    const t = await server({ runner: run });
    poolsDir = t.poolsDir;
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([200, { ok: true, pool: { state: 'tagged', name: 'pool-a' } }]);
    // The verb wrote another pool than the one asked for: the answer is the file's, the warning is about the request's.
    writes.bytes = 'pool-b';
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([200, { ok: true, pool: { state: 'tagged', name: 'pool-b' } }]);
    writes.bytes = 'pool a';
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([200, { ok: true, pool: { state: 'malformed' } }]);
  });

  it('warns unknown-pool for a requested pool no rostered account carries, and does not for a rostered one or a clear', async () => {
    let poolsDir = '';
    const { run } = runnerThat((argv) => {
      mkdirSync(poolsDir, { recursive: true });
      if (argv.includes('--clear')) { rmSync(path.join(poolsDir, 'project-a'), { force: true }); return; }
      writeFileSync(path.join(poolsDir, 'project-a'), argv[argv.indexOf('--pool') + 1]!);
    });
    const t = await server({ runner: run });
    poolsDir = t.poolsDir;
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-b' }))).toEqual([200, { ok: true, pool: { state: 'tagged', name: 'pool-b' }, warning: 'unknown-pool' }]);
    expect(answer(await post(t.app, 'project-a', { pool: 'pool-a' }))).toEqual([200, { ok: true, pool: { state: 'tagged', name: 'pool-a' } }]);
    expect(answer(await post(t.app, 'project-a', { pool: null }))).toEqual([200, { ok: true, pool: { state: 'untagged' } }]);
  });
});

// ── linking ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/projects/:project/linking', () => {
  const post = (app: FastifyInstance, project: string, body?: unknown) =>
    app.inject({ method: 'POST', url: `/api/projects/${project}/linking`, ...(body === undefined ? {} : { payload: body as never }) });
  const storedBy = (coord: CoordStore, project: string): unknown =>
    coord.db.prepare('SELECT setBy FROM project_linking WHERE project = ?').get(project);

  it('is 400 bad-request for a body that is not exactly teamKey and override, and nothing is stored', async () => {
    const t = await server();
    for (const body of [undefined, [], {}, { teamKey: 'KEY' }, { override: null }, { teamKey: 'KEY', override: null, extra: 1 }, { teamKey: 'KEY', override: null, workspace: 7 }]) {
      expect(answer(await post(t.app, 'project-a', body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request' }]);
    }
    expect(t.coord!.linkingAll().size).toBe(0);
  });

  it('is 400 bad-team-key for a key off the Linear shape, checked before the override and before the store', async () => {
    const t = await server();
    for (const key of ['', '1K', 'TOO_LONG_KEY_NAME_X', 'KE Y', 'KEY-1', 7, true]) {
      expect(answer(await post(t.app, 'project-a', { teamKey: key, override: null })), String(key)).toEqual([400, { ok: false, error: 'bad-team-key' }]);
    }
    expect(answer(await post(t.app, 'project-a', { teamKey: 'KE Y', override: 'internal' }))).toEqual([400, { ok: false, error: 'bad-team-key' }]);
    expect(t.coord!.linkingAll().size).toBe(0);
  });

  it('is 400 bad-override for an override that is not private, public or null', async () => {
    const t = await server();
    for (const o of ['internal', 'PRIVATE', 1, true, '']) {
      expect(answer(await post(t.app, 'project-a', { teamKey: 'KEY', override: o })), String(o)).toEqual([400, { ok: false, error: 'bad-override' }]);
    }
    expect(t.coord!.linkingAll().size).toBe(0);
  });

  it('is 503 unavailable on a server with no coordination store, after the body is checked', async () => {
    const t = await server({ coord: false });
    expect(answer(await post(t.app, 'project-a', { teamKey: 'KEY', override: null }))).toEqual([503, { ok: false, error: 'unavailable' }]);
    expect(answer(await post(t.app, 'project-a', { teamKey: 'KE Y', override: null }))).toEqual([400, { ok: false, error: 'bad-team-key' }]);
  });

  it('stores the key upper-cased and answers the row read back, with the manual team link and the actor stored', async () => {
    const t = await server();
    const r = await post(t.app, 'project-a', { teamKey: 'key', override: 'private' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      ok: true,
      linking: {
        teamKey: 'KEY', override: 'private', measured: { state: 'unmeasured' }, mode: 'private', initiatives: 'on', linearOwner: null, ownsTeam: false,
        teamLink: { source: 'manual', at: expect.any(Number) }, teamCandidates: [], teamWorkspace: null,
      },
    });
    expect(t.coord!.linkingOf('project-a').teamKey).toBe('KEY');
    expect(t.coord!.linkingOf('project-a').override).toBe('private');
    expect(storedBy(t.coord!, 'project-a')).toEqual({ setBy: expect.any(String) });
  });

  it('stores override public and override null, answering each as read back from the store', async () => {
    const t = await server();
    const pub = await post(t.app, 'project-a', { teamKey: 'KEY', override: 'public' });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().linking).toMatchObject({ teamKey: 'KEY', override: 'public', mode: 'public' });
    expect(t.coord!.linkingOf('project-a').override).toBe('public');
    const none = await post(t.app, 'project-a', { teamKey: 'KEY', override: null });
    expect(none.statusCode).toBe(200);
    expect(none.json().linking).toMatchObject({ teamKey: 'KEY', override: null, mode: 'unknown' });
    expect(t.coord!.linkingOf('project-a').override).toBeNull();
  });

  it('teamKey null clears the key', async () => {
    const t = await server();
    await post(t.app, 'project-a', { teamKey: 'KEY', override: null });
    const r = await post(t.app, 'project-a', { teamKey: null, override: null });
    expect(r.statusCode).toBe(200);
    expect(r.json().linking).toMatchObject({ teamKey: null, override: null, mode: 'unknown' });
    expect(t.coord!.linkingOf('project-a').teamKey).toBeNull();
  });

  it('refuses override private on a project last measured public (409 override-private-public), and stores nothing', async () => {
    const t = await server();
    t.coord!.setLinking('project-a', { teamKey: 'KEY', override: null }, 'device-a', 1);
    t.coord!.recordLinkingReading('project-a', { state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 5 });
    const r = await post(t.app, 'project-a', { teamKey: 'OTHER', override: 'private' });
    expect(answer(r)).toEqual([409, { ok: false, error: 'override-private-public' }]);
    expect(t.coord!.linkingOf('project-a').override).toBeNull();
    expect(t.coord!.linkingOf('project-a').teamKey).toBe('KEY');
  });

  it('does not re-refuse a stored private on a project last measured public: saving the key re-sends it', async () => {
    const t = await server();
    t.coord!.setLinking('project-a', { teamKey: 'KEY', override: 'private' }, 'device-a', 1);
    t.coord!.recordLinkingReading('project-a', { state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 5 });
    const r = await post(t.app, 'project-a', { teamKey: 'KEY', override: 'private' });
    expect(r.statusCode).toBe(200);
    expect(r.json().linking).toMatchObject({ teamKey: 'KEY', override: 'private', mode: 'public' });
  });

  it('on a project last measured public, public and null are stored; on one measured private, private is stored', async () => {
    const t = await server();
    t.coord!.setLinking('project-a', { teamKey: 'KEY', override: null }, 'device-a', 1);
    t.coord!.recordLinkingReading('project-a', { state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 5 });
    expect((await post(t.app, 'project-a', { teamKey: 'KEY', override: 'public' })).statusCode).toBe(200);
    expect((await post(t.app, 'project-a', { teamKey: 'KEY', override: null })).statusCode).toBe(200);
    t.coord!.setLinking('project-b', { teamKey: 'KEY', override: null }, 'device-a', 1);
    t.coord!.recordLinkingReading('project-b', { state: 'measured', visibility: 'private', slug: 'owner/repo-b', template: 'absent', at: 5 });
    expect((await post(t.app, 'project-b', { teamKey: 'KEY', override: 'private' })).statusCode).toBe(200);
    expect(t.coord!.linkingOf('project-b').override).toBe('private');
  });

  it('a write that throws answers 503 write-failed with the error\'s message as detail', async () => {
    const t = await server();
    t.coord!.setLinking = () => { throw new Error('disk is full'); };
    const r = await post(t.app, 'project-a', { teamKey: 'KEY', override: null });
    expect(answer(r)).toEqual([503, { ok: false, error: 'write-failed', detail: 'disk is full' }]);
  });
});
