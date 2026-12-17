// Settings plan 2026-12-13, wave S3, Task 1: the CHARACTERIZATION of every door S3 extracts into a decider, an act and a
// writer. It pins today's behaviour, green on `main` BEFORE the extraction, and the extraction commits must leave this
// file unchanged and green (a move commit changes behaviour nowhere; an intended change is a commit of its own).
//
// Every case goes through HTTP (`app.inject`) on a bare Fastify, the idiom of `roll-idle-route.test.ts` and
// `stall-settings-route.test.ts`: a real `CoordStore` over a fixture `coord.db`, a real `NotifyLog`, the real local io
// over a fixture registry directory, and for the three verb-backed doors a recording fake `ccd` runner that raises or
// lowers the verb's own marker the way the verb does. Each describe pins, for one door:
//   (1) a good body's status and the stored value after it, read through the store's own getter;
//   (2) a bad body's status, error word and detail, exactly;
//   (3) the feed row's kind, title and body, exactly, on a change, and no row for a write that changes nothing;
//   (4) the door's own gates (sign-in, a pause, the ccd capability skew, a confirm key).
// Fixture HOMEs only; names are neutral (`lane-a`, `node-a`, `probe-browser`).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import { registerUpdateRoutes } from '../src/update/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { noticeSink } from '../src/notice.js';
import { Bus } from '../src/bus.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import type { Runner } from '../src/exec.js';
import type { FleetIO } from '../src/io.js';
import type { FleetState } from '../src/fleetstate.js';
import { COLLECT_CAP, LEASE_AUDIT_CAP, RECLAIM_PAUSE_CAP } from '../src/ccdargv.js';
import { notRanSentence } from '../src/unmeasured.js';
import { FleetIdentityCell } from '../src/fleetidentity.js';
import { collectLaneJournalAt, defaultCollectLaneJournalPath } from '../src/coord/collectLaneJournal.js';
import type { CollectLaneWriteRequest } from '../src/collectLane.js';
import { UpdateIntentLog, defaultUpdateIntentLogPath } from '../src/coord/updateintentlog.js';
import { UPDATE_GATE_CAP } from '../src/update/resolve.js';
import { FLEET_LABEL } from '../src/update/inventory.js';
import type { NodeMeasurement } from '../src/coord/store.js';
import { COORDINATOR_PAUSE_MARKER, DELEGATION_ADOPT_MARKER, PANE_SCOPE_STOP_LIVE_MARKER, SCOPE_SWEEP_BUSY_LIVE_MARKER } from '../../shared/switches.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
});

const NODE_A = 'node-a';
const MEASURED_AT = 1_790_000_000_000;
const WALL = 1_790_000_100_000;
const COLLECT_CAPS: readonly string[] = ['ws-audit', 'ws-collect', COLLECT_CAP, RECLAIM_PAUSE_CAP];

/** Each verb's marker, and the argument that raises it. The fake runner below does what the real verb does to the file. */
const VERB_MARKERS: Readonly<Record<string, { readonly marker: string; readonly raised: string }>> = {
  'scope-sweep-busy': { marker: SCOPE_SWEEP_BUSY_LIVE_MARKER, raised: 'on' },
  'delegation-adopt': { marker: DELEGATION_ADOPT_MARKER, raised: 'on' },
  'pane-scope-stop': { marker: PANE_SCOPE_STOP_LIVE_MARKER, raised: 'live' },
};

interface RigOpts {
  authEnabled?: boolean;
  /** `false`: the armed gate let the request through with no session (`NO_SESSION`). */
  session?: boolean;
  device?: string | null;
  /** `false`: a server built with no coordination store. */
  coord?: boolean;
  /** Marker names planted in the registry directory before the first request. */
  names?: readonly string[];
  /** The fleet box's measured `ccd caps`. Absent: no `fleetState` at all (the caps were never read). */
  verbs?: readonly string[];
  /** The ccd runner underneath; absent, the recording fake that moves the verb's marker. */
  runner?: Runner;
  /** The registry will not list. */
  unlistable?: boolean;
  /** Wire the collect lane's journal and the fleet identity (`collect-lane` answers 501 without them). */
  collect?: boolean;
}

/** The routes of `registerCoordRoutes` on a bare Fastify, over a fixture home. */
const rig = async (o: RigOpts = {}) => {
  const home = mkTmp('ccrc-settings-automation-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const n of o.names ?? []) writeFileSync(path.join(reg, n), '');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const argvs: string[][] = [];
  const fake: Runner = async (_cmd, args) => {
    argvs.push([...args]);
    const row = VERB_MARKERS[args[0] ?? ''];
    if (row !== undefined) {
      const file = path.join(reg, row.marker);
      if (args[2] === row.raised) writeFileSync(file, '');
      else rmSync(file, { force: true });
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, o.runner ?? fake);
  const cell = new FleetIdentityCell();
  expect(cell.publish(cell.epochNow(), { kind: 'known', nodeId: NODE_A, measuredAt: MEASURED_AT })).toEqual({ kind: 'published' });
  const journal = collectLaneJournalAt(defaultCollectLaneJournalPath(base.cfg.ccrcDir));
  const verbs = o.verbs ?? (o.collect === true ? COLLECT_CAPS : undefined);
  const state: FleetState | undefined = verbs === undefined ? undefined
    : { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [...verbs] };
  const io: FleetIO = o.unlistable !== true ? base.io : {
    ...base.io,
    readdirMeasured: async () => ({ ok: false as const, reason: 'unreadable' as const }),
    readdir: async () => null,
  };
  const deps: Deps = {
    ...base, io, notifyLog, cfg: { ...base.cfg, authEnabled: o.authEnabled ?? false },
    ...(o.coord === false ? {} : { coord }),
    ...(state === undefined ? {} : { fleetState: state }),
    ...(o.collect === true ? { fleetIdentity: cell, collectLane: { journal, bootNonce: 'boot-1' } } : {}),
  };
  const sessionAuth = (): GateDecision => (o.session === false ? NO_SESSION
    : { allow: true, verdict: 'ok', reason: 'session', device: o.device ?? null });
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null }, undefined);
  apps.push(app);
  return { app, coord, journal, argvs, home, reg, marker: (verb: string): string => path.join(reg, VERB_MARKERS[verb]!.marker) };
};

const postTo = (app: FastifyInstance, url: string, payload?: unknown) =>
  app.inject({ method: 'POST', url, ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const getFrom = (app: FastifyInstance, url: string) => app.inject({ method: 'GET', url });
/** Every feed row, oldest first, as `[kind, title, body]`. */
const feed = (coord: CoordStore): [string, string, string][] => coord.feedEvents(50).map((e) => [e.kind, e.title, e.body]);
const answer = (r: { statusCode: number; json: () => unknown }): [number, unknown] => [r.statusCode, r.json()];

// ── stall watch ───────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/stall-watch', () => {
  const URL = '/api/coord/stall-watch';
  const storedLevel = (coord: CoordStore): unknown => { const r = coord.stallSettings(); return r.kind === 'row' ? r.row.level : r.kind; };
  const storedQuiet = (coord: CoordStore): unknown => { const r = coord.stallSettings(); return r.kind === 'row' ? r.row.quietMs : r.kind; };

  it('a level that turns no stage on is written at once; the stored row moves and the feed names the change and the actor', async () => {
    const t = await rig();
    expect(storedLevel(t.coord)).toBe('follow');
    const r = await postTo(t.app, URL, { level: 'off' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ok: true, chosen: { level: 'off', quietMs: 'default', stored: 'row' } });
    expect(storedLevel(t.coord)).toBe('off');
    expect(feed(t.coord)).toEqual([['coord', 'stall watch changed', "level: Follow the fleet box's files → Off; by flag-off"]]);
  });

  it('armed, the actor is the signed-in device; a quiet time raise needs no confirm and is written', async () => {
    const t = await rig({ authEnabled: true, device: 'probe-browser' });
    const r = await postTo(t.app, URL, { quietMs: 3 * 3_600_000 });
    expect(r.statusCode).toBe(200);
    expect(storedQuiet(t.coord)).toBe(3n * 3_600_000n);
    expect(feed(t.coord)).toEqual([['coord', 'stall watch changed', 'quiet time: 2 h (built-in) → 3 h; by device:probe-browser']]);
  });

  it('the same body again changes nothing and records no feed row', async () => {
    const t = await rig();
    await postTo(t.app, URL, { level: 'off' });
    expect((await postTo(t.app, URL, { level: 'off' })).statusCode).toBe(200);
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('a level that turns a stage on answers 409 confirm-required with the effect and its key, and writes nothing; the key then writes', async () => {
    const t = await rig();
    const asked = await postTo(t.app, URL, { level: 'check' });
    expect(asked.statusCode).toBe(409);
    const b = asked.json() as { ok: boolean; error: string; effect: unknown; effectKey: string };
    expect([b.ok, b.error]).toEqual([false, 'confirm-required']);
    expect(b.effect).toMatchObject({ measured: true, turnsOn: ['checks', 'busyGate'], turnsOff: [], leavesWave2: false });
    expect(b.effectKey).toMatch(/^[0-9a-f]{8}$/);
    expect(storedLevel(t.coord)).toBe('follow');
    expect(feed(t.coord)).toEqual([]);
    const ok = await postTo(t.app, URL, { level: 'check', confirm: b.effectKey });
    expect(ok.statusCode).toBe(200);
    expect(storedLevel(t.coord)).toBe('check');
    expect(feed(t.coord)).toEqual([['coord', 'stall watch changed', "level: Follow the fleet box's files → Check silent workers; by flag-off"]]);
  });

  it('a bad body is 400 bad-request with the decider\'s detail, exactly, and writes nothing', async () => {
    const t = await rig();
    const cases: [unknown, string][] = [
      [[], 'body must be an object'],
      [{}, 'at least one of level or quietMs must be given'],
      [{ colour: 'red' }, 'unknown key colour: a write names only level, quietMs and confirm'],
      [{ level: 'loud' }, 'level must be follow or one of off, log, check, alert, deliver, all'],
      [{ quietMs: 5 }, "quietMs must be 'default' or a whole number of milliseconds from 1800000 to 43200000 in steps of 1800000"],
      [{ level: 'off', confirm: 7 }, 'confirm must be a string'],
    ];
    for (const [body, detail] of cases) {
      expect(answer(await postTo(t.app, URL, body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request', detail }]);
    }
    expect(storedLevel(t.coord)).toBe('follow');
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── plain auto memory ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/plain-auto-memory', () => {
  const URL = '/api/coord/plain-auto-memory';

  it('a good choice is written, answers the view, and is recorded once with its before and after and the actor', async () => {
    const t = await rig({ authEnabled: true, device: 'probe-browser' });
    expect(t.coord.plainAutoMemorySettings()).toEqual({ kind: 'row', choice: 'off' });
    const r = await postTo(t.app, URL, { choice: 'on' });
    expect(answer(r)).toEqual([200, { ok: true, choice: 'on', default: 'off', choices: ['off', 'on'] }]);
    expect(t.coord.plainAutoMemorySettings()).toEqual({ kind: 'row', choice: 'on' });
    expect(feed(t.coord)).toEqual([['coord', 'plain auto memory changed', 'auto memory for plain sessions: off -> on; by device:probe-browser']]);
  });

  it('the same choice again writes nothing new and records no feed row', async () => {
    const t = await rig();
    await postTo(t.app, URL, { choice: 'off' });
    expect(feed(t.coord)).toEqual([]);
  });

  it('a bad body is 400 bad-request naming the choices, and writes nothing', async () => {
    const t = await rig();
    for (const bad of [{ choice: 'ON' }, { choice: true }, {}, undefined]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
        .toEqual([400, { ok: false, error: 'bad-request', detail: 'choice must be one of off, on' }]);
    }
    expect(t.coord.plainAutoMemorySettings()).toEqual({ kind: 'row', choice: 'off' });
  });
});

// ── coordinator advisor ───────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/coordinator-advisor', () => {
  const URL = '/api/coord/coordinator-advisor';
  const DEFAULT = { choice: 'off', cap: 12, scope: { kind: 'all' } };

  it('a good body is written (the ids sorted), answers the view, and the feed names both sides and the actor', async () => {
    const t = await rig();
    const r = await postTo(t.app, URL, { choice: 'fable', cap: 8, scope: { kind: 'sessions', ids: ['lane-b-project-b', 'lane-a-project-a'] } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ok: true, setting: { choice: 'fable', cap: 8, scope: { kind: 'sessions', ids: ['lane-a-project-a', 'lane-b-project-b'] } } });
    expect(t.coord.coordinatorAdvisorSettings()).toMatchObject({ kind: 'row' });
    expect(feed(t.coord)).toEqual([['coord', 'coordinator advisor changed',
      'coordinator advisor: off, cap 12, every coordinator -> fable, cap 8, lane-a-project-a lane-b-project-b; by flag-off']]);
  });

  it('the same body again records no feed row', async () => {
    const t = await rig();
    await postTo(t.app, URL, DEFAULT);
    expect(feed(t.coord)).toEqual([]);
  });

  it('a bad choice, cap or scope is 400 bad-request with the one detail, exactly, and writes nothing', async () => {
    const t = await rig();
    const detail = "choice must be one of off, opus, fable, cap 1..200, scope {kind:'all'} or {kind:'sessions', ids} (1..16 session ids)";
    for (const bad of [{ choice: 'sonnet', cap: 5, scope: { kind: 'all' } }, { choice: 'opus', cap: 0, scope: { kind: 'all' } },
      { choice: 'opus', cap: 5, scope: { kind: 'sessions', ids: [] } }, { choice: 'opus', cap: 5 }, {}]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad)).toEqual([400, { ok: false, error: 'bad-request', detail }]);
    }
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── dispatch abandon ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/dispatch-abandon', () => {
  const URL = '/api/coord/dispatch-abandon';

  it('off then on are each stored and answer the view; each change is one feed row, a repeat none', async () => {
    const t = await rig();
    expect(t.coord.dispatchAbandonSetting()).toMatchObject({ kind: 'row', choice: 'on' });
    const off = await postTo(t.app, URL, { choice: 'off' });
    expect(off.statusCode).toBe(200);
    expect(off.json()).toMatchObject({ ok: true, stored: 'off', armed: false });
    expect(t.coord.dispatchAbandonSetting()).toMatchObject({ kind: 'row', choice: 'off' });
    await postTo(t.app, URL, { choice: 'off' });
    const on = await postTo(t.app, URL, { choice: 'on' });
    expect(on.json()).toMatchObject({ ok: true, stored: 'on', armed: true });
    expect(feed(t.coord)).toEqual([
      ['coord', 'dispatch abandon changed', 'abandoning dispatches that never came back: on -> off; by flag-off'],
      ['coord', 'dispatch abandon changed', 'abandoning dispatches that never came back: off -> on; by flag-off'],
    ]);
  });

  it('armed, the feed names the signed-in device', async () => {
    const t = await rig({ authEnabled: true, device: 'probe-browser' });
    await postTo(t.app, URL, { choice: 'off' });
    expect(feed(t.coord)[0]![2]).toBe('abandoning dispatches that never came back: on -> off; by device:probe-browser');
  });

  it('a bad body is 400 bad-request with the detail, exactly, and writes nothing', async () => {
    const t = await rig();
    for (const bad of [{}, { choice: 'ON' }, { choice: true }, { choice: 'off', extra: 1 }, ['off']]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
        .toEqual([400, { ok: false, error: 'bad-request', detail: "the body is {choice:'on'|'off'} and nothing else" }]);
    }
    expect(t.coord.dispatchAbandonSetting()).toMatchObject({ kind: 'row', choice: 'on' });
  });

  it('a table that cannot be read refuses 503 state-unreadable and writes nothing', async () => {
    const t = await rig();
    t.coord.db.exec('DROP TABLE dispatch_abandon_settings');
    const r = await postTo(t.app, URL, { choice: 'off' });
    expect([r.statusCode, (r.json() as { error: string }).error]).toEqual([503, 'state-unreadable']);
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── run close ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/run-close', () => {
  const URL = '/api/coord/run-close';

  it('a choice is stored for its own group only, answers the view, and each change is one feed row naming the actor', async () => {
    const t = await rig();
    expect(t.coord.runCloseChoice('never-started')).toBe('shadow');
    const on = await postTo(t.app, URL, { group: 'never-started', choice: 'on' });
    expect(on.statusCode).toBe(200);
    expect((on.json() as { groups: { group: string; state: string }[] }).groups.map((g) => [g.group, g.state]))
      .toEqual([['never-started', 'on'], ['claimant-crashed', 'shadow'], ['claimant-gone', 'shadow']]);
    expect([t.coord.runCloseChoice('never-started'), t.coord.runCloseChoice('claimant-crashed')]).toEqual(['on', 'shadow']);
    await postTo(t.app, URL, { group: 'never-started', choice: 'on' });
    await postTo(t.app, URL, { group: 'claimant-crashed', choice: 'off' });
    expect(feed(t.coord)).toEqual([
      ['coord', 'run close changed', 'the never-started run-close group: shadow -> on; by flag-off'],
      ['coord', 'run close changed', 'the claimant-crashed run-close group: shadow -> off; by flag-off'],
    ]);
  });

  it('a bad body is 400 bad-request with the detail, exactly, and writes nothing', async () => {
    const t = await rig();
    const detail = "the body is {group:'never-started'|'claimant-crashed'|'claimant-gone', choice:'off'|'shadow'|'on'} and nothing else";
    for (const bad of [{}, { group: 'never-started' }, { group: 'nope', choice: 'on' }, { group: 'never-started', choice: 'live' },
      { group: 'never-started', choice: 'on', extra: 1 }, ['on']]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad)).toEqual([400, { ok: false, error: 'bad-request', detail }]);
    }
    expect(t.coord.runCloseChoice('never-started')).toBe('shadow');
  });

  it('while coordination is paused `on` is refused 409 coordination-paused; `off` and `shadow` still go through', async () => {
    const t = await rig({ names: [COORDINATOR_PAUSE_MARKER] });
    expect(answer(await postTo(t.app, URL, { group: 'never-started', choice: 'on' })))
      .toEqual([409, { ok: false, error: 'coordination-paused', detail: 'coordination-paused' }]);
    expect(t.coord.runCloseChoice('never-started')).toBe('shadow');
    expect((await postTo(t.app, URL, { group: 'never-started', choice: 'off' })).statusCode).toBe(200);
    expect((await postTo(t.app, URL, { group: 'never-started', choice: 'shadow' })).statusCode).toBe(200);
    expect(feed(t.coord).map((f) => f[2])).toEqual([
      'the never-started run-close group: shadow -> off; by flag-off',
      'the never-started run-close group: off -> shadow; by flag-off',
    ]);
  });

  it('a registry that will not list refuses `on` 503 registry-unread', async () => {
    const t = await rig({ unlistable: true });
    expect(answer(await postTo(t.app, URL, { group: 'never-started', choice: 'on' })))
      .toEqual([503, { ok: false, error: 'registry-unread', detail: 'registry-unread' }]);
    expect(t.coord.runCloseChoice('never-started')).toBe('shadow');
  });
});

// ── collect lane ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/collect-lane', () => {
  const URL = '/api/coord/collect-lane';
  const storeWrite = (t: Awaited<ReturnType<typeof rig>>, req: CollectLaneWriteRequest): void => {
    const w = t.coord.setCollectLane(req, WALL, t.journal);
    expect(w.kind, w.kind === 'refused' ? `${w.code}: ${w.detail}` : w.kind).toBe('written');
  };
  const retire = (t: Awaited<ReturnType<typeof rig>>): void =>
    storeWrite(t, { kind: 'retire', expected: t.coord.collectLaneRow(), expectedJournal: t.journal.read() });
  const live = (t: Awaited<ReturnType<typeof rig>>): void =>
    storeWrite(t, { kind: 'live', fleetNodeId: NODE_A, expected: t.coord.collectLaneRow(), expectedJournal: t.journal.read() });

  it('Live while sign-in is dark is 403 sign-in-unarmed, with or without a key; nothing is written', async () => {
    const t = await rig({ collect: true });
    const before = t.coord.collectLaneRow();
    for (const body of [{ choice: 'live' }, { choice: 'live', confirm: '0123abcd' }]) {
      expect(answer(await postTo(t.app, URL, body)), JSON.stringify(body)).toEqual([403, { ok: false, error: 'sign-in-unarmed' }]);
    }
    expect(t.coord.collectLaneRow()).toEqual(before);
    expect(feed(t.coord)).toEqual([]);
  });

  it('Live armed with no session is 403 sign-in-unarmed too', async () => {
    const t = await rig({ collect: true, authEnabled: true, session: false });
    expect(answer(await postTo(t.app, URL, { choice: 'live' }))).toEqual([403, { ok: false, error: 'sign-in-unarmed' }]);
  });

  it('a bad body is 400 bad-request with a detail, and the first refusal precedes the sign-in refusal', async () => {
    const t = await rig({ collect: true });
    const cases: [unknown, string][] = [
      [[], 'body must be an object'],
      [{ choice: 'live', extra: 1 }, 'unknown key extra: a request names only choice and confirm'],
      [{ choice: 'LIVE' }, 'choice must be off or live'],
      [{ choice: 'live', confirm: 'XYZ' }, 'confirm must be the eight lowercase hex characters a 409 answered with'],
    ];
    for (const [body, detail] of cases) {
      const r = await postTo(t.app, URL, body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect((r.json() as { error: string }).error).toBe('bad-request');
      expect((r.json() as { detail: string }).detail, JSON.stringify(body)).toBe(detail);
    }
  });

  it('Live signed in with no key is 409 confirm-required with the facts and the key, and writes nothing; the key then writes Live', async () => {
    const t = await rig({ collect: true, authEnabled: true, device: 'probe-browser' });
    retire(t);
    const before = t.coord.collectLaneRow();
    const asked = await postTo(t.app, URL, { choice: 'live' });
    expect(asked.statusCode).toBe(409);
    const body = asked.json() as { confirmKey: string };
    expect(body).toEqual({
      ok: false, error: 'confirm-required', confirmKey: expect.stringMatching(/^[0-9a-f]{8}$/),
      facts: { node: { nodeId: NODE_A, measuredAt: MEASURED_AT }, caps: { collect: true, reclaimPause: true }, paused: false,
        marker: 'absent', repair: null, attention: null },
    });
    expect(t.coord.collectLaneRow()).toEqual(before);
    expect(feed(t.coord)).toEqual([]);
    const ok = await postTo(t.app, URL, { choice: 'live', confirm: body.confirmKey });
    expect(ok.statusCode, ok.body).toBe(200);
    // The fixture's own retire wrote generation 1; this Live is the second write.
    expect((ok.json() as { stored: unknown }).stored).toMatchObject({ read: 'row', choice: 'live', fleetNodeId: NODE_A, generation: 2 });
    expect(t.coord.collectLaneRow()).toMatchObject({ kind: 'row', row: { choice: 'live', fleetNodeId: NODE_A, generation: 2n } });
    expect(feed(t.coord)).toHaveLength(1);
    expect(feed(t.coord)).toEqual([['coord', 'temp root collector setting changed',
      'choice off → live for fleet node node-a (generation 2); by device:probe-browser']]);
  });

  it('Off dark, past the latch, writes and records the change; Off again records none', async () => {
    const t = await rig({ collect: true });
    retire(t);
    live(t);
    const off = await postTo(t.app, URL, { choice: 'off' });
    expect(off.statusCode, off.body).toBe(200);
    expect(t.coord.collectLaneRow()).toMatchObject({ kind: 'row', row: { choice: 'off', fleetNodeId: null } });
    expect(feed(t.coord)).toEqual([['coord', 'temp root collector setting changed',
      'choice live for fleet node node-a → off (generation 3); by flag-off']]);
    expect((await postTo(t.app, URL, { choice: 'off' })).statusCode).toBe(200);
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('without the lane\'s journal the door answers 501 not-configured, after the body parses', async () => {
    const t = await rig();
    expect(answer(await postTo(t.app, URL, { choice: 'off' }))).toEqual([501, { ok: false, error: 'not-configured' }]);
    expect((await postTo(t.app, URL, {})).statusCode).toBe(400);
  });
});

// ── scope sweep ───────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/scope-sweep', () => {
  const URL = '/api/coord/scope-sweep';

  it('on runs `ccd scope-sweep-busy --state on` and answers the registry read after it; off lowers it again', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'] });
    expect(answer(await postTo(t.app, URL, { on: true }))).toEqual([200, { ok: true, stop: 'clear', busy: 'set' }]);
    expect(existsSync(t.marker('scope-sweep-busy'))).toBe(true);
    expect(answer(await postTo(t.app, URL, { on: false }))).toEqual([200, { ok: true, stop: 'clear', busy: 'clear' }]);
    expect(existsSync(t.marker('scope-sweep-busy'))).toBe(false);
    expect(t.argvs).toEqual([['scope-sweep-busy', '--state', 'on'], ['scope-sweep-busy', '--state', 'off']]);
  });

  it('a change is one feed row naming the actor; the same state again records none', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'], authEnabled: true, device: 'probe-browser' });
    await postTo(t.app, URL, { on: true });
    await postTo(t.app, URL, { on: true });
    expect(feed(t.coord)).toEqual([['coord', 'scope sweep busy arm changed', "stopping a dead session's busy scopes: clear -> set; by device:probe-browser"]]);
    const c = await rig({ verbs: ['scope-sweep-busy'] });
    await postTo(c.app, URL, { on: true });
    await postTo(c.app, URL, { on: true });
    expect(feed(c.coord)).toEqual([['coord', 'scope sweep busy arm changed', "stopping a dead session's busy scopes: clear -> set; by flag-off"]]);
  });

  it('a bad body is 400 bad-request with the detail, exactly, and runs nothing', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'] });
    for (const bad of [undefined, {}, { on: 'true' }, { on: true, state: 'on' }, ['on']]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
        .toEqual([400, { ok: false, error: 'bad-request', detail: 'the body is {on: boolean} and nothing else' }]);
    }
    expect(t.argvs).toEqual([]);
  });

  it('a fleet whose ccd lists no scope-sweep-busy is refused 501 unsupported, and nothing runs', async () => {
    const t = await rig({ verbs: ['coord-pause'] });
    expect(answer(await postTo(t.app, URL, { on: true }))).toEqual([501, { ok: false, error: 'unsupported' }]);
    expect(t.argvs).toEqual([]);
  });

  it('a verb that never ran answers its own reason (502 fleetFailed); one that failed answers its stderr', async () => {
    const notRan = await rig({ verbs: ['scope-sweep-busy'], runner: async () => ({ ran: false, reason: 'transport', detail: 'the link dropped', code: 1, stdout: '', stderr: 'forged' }) });
    expect(answer(await postTo(notRan.app, URL, { on: true }))).toEqual([502, { ok: false, error: 'fleetFailed',
      detail: notRanSentence('ccd scope-sweep-busy', { ran: false, reason: 'transport', detail: 'the link dropped' }) }]);
    const failed = await rig({ verbs: ['scope-sweep-busy'], runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not raise' }) });
    expect(answer(await postTo(failed.app, URL, { on: true }))).toEqual([502, { ok: false, error: 'fleetFailed', stderr: 'could not raise' }]);
    expect(feed(failed.coord)).toEqual([]);
  });
});

// ── delegation adopt ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/delegation-adopt', () => {
  const URL = '/api/coord/delegation-adopt';
  const BOTH = ['delegation-adopt', LEASE_AUDIT_CAP];

  it('on while sign-in is dark is 403 sign-in-unarmed with its detail, and nothing runs; off stays open', async () => {
    const t = await rig({ verbs: BOTH });
    expect(answer(await postTo(t.app, URL, { on: true })))
      .toEqual([403, { ok: false, error: 'sign-in-unarmed', detail: 'turning adoption on needs a signed-in operator' }]);
    expect(t.argvs).toEqual([]);
    expect(answer(await postTo(t.app, URL, { on: false }))).toMatchObject([200, { ok: true, state: 'clear' }]);
    expect(t.argvs).toEqual([['delegation-adopt', '--state', 'off']]);
  });

  it('on armed with no session is refused sign-in-unarmed too', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true, session: false });
    expect((await postTo(t.app, URL, { on: true })).json()).toMatchObject({ error: 'sign-in-unarmed' });
  });

  it('signed in, on runs `ccd delegation-adopt --state on`, answers the view read after it, and records the change', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true, device: 'probe-browser' });
    const r = await postTo(t.app, URL, { on: true });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true, state: 'set', caps: { verb: 'present', audit: 'present' }, refused: { on: null, off: null }, adoption: null });
    expect(existsSync(t.marker('delegation-adopt'))).toBe(true);
    expect(t.argvs).toEqual([['delegation-adopt', '--state', 'on']]);
    expect(feed(t.coord)).toEqual([['coord', 'delegation keep switch changed', 'keeping finished delegated worktrees: clear -> set; by device:probe-browser']]);
    await postTo(t.app, URL, { on: true });
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('the caps skew: no verb is 501 fleet-switch-missing, no audit cap is 409 fleet-audit-missing, unread caps are 503 fleet-caps-unmeasured', async () => {
    const detail = (verb: string, audit: string): string => `the fleet box's ccd caps: switch ${verb}, check ${audit}`;
    const noVerb = await rig({ verbs: [LEASE_AUDIT_CAP], authEnabled: true });
    expect(answer(await postTo(noVerb.app, URL, { on: true }))).toEqual([501, { ok: false, error: 'fleet-switch-missing', detail: detail('absent', 'present') }]);
    expect(answer(await postTo(noVerb.app, URL, { on: false }))).toEqual([501, { ok: false, error: 'fleet-switch-missing', detail: detail('absent', 'present') }]);
    const noAudit = await rig({ verbs: ['delegation-adopt'], authEnabled: true });
    expect(answer(await postTo(noAudit.app, URL, { on: true }))).toEqual([409, { ok: false, error: 'fleet-audit-missing', detail: detail('present', 'absent') }]);
    const unread = await rig({ authEnabled: true });
    expect(answer(await postTo(unread.app, URL, { on: true }))).toEqual([503, { ok: false, error: 'fleet-caps-unmeasured', detail: detail('unmeasured', 'unmeasured') }]);
    for (const t of [noVerb, noAudit, unread]) expect(t.argvs).toEqual([]);
  });

  it('a bad body is 400 bad-request with the detail, exactly', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true });
    for (const bad of [undefined, {}, { on: 'yes' }, { on: true, state: 'on' }]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
        .toEqual([400, { ok: false, error: 'bad-request', detail: 'the body is {on: boolean} and nothing else' }]);
    }
    expect(t.argvs).toEqual([]);
  });

  it('a verb that never ran answers its own reason (502 fleetFailed); one that failed answers its stderr', async () => {
    const notRan = await rig({ verbs: BOTH, authEnabled: true, runner: async () => ({ ran: false, reason: 'transport', detail: 'the link dropped', code: 1, stdout: '', stderr: 'forged' }) });
    expect(answer(await postTo(notRan.app, URL, { on: true }))).toEqual([502, { ok: false, error: 'fleetFailed',
      detail: notRanSentence('ccd delegation-adopt', { ran: false, reason: 'transport', detail: 'the link dropped' }) }]);
    const failed = await rig({ verbs: BOTH, authEnabled: true, runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not raise' }) });
    expect(answer(await postTo(failed.app, URL, { on: true }))).toEqual([502, { ok: false, error: 'fleetFailed', stderr: 'could not raise' }]);
  });
});

// ── Shadow lanes rows ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/lane-arm', () => {
  const URL = '/api/coord/lane-arm';

  it('Live while sign-in is dark is 403 sign-in-unarmed, and so is Live armed with no session; nothing is written', async () => {
    for (const o of [{ authEnabled: false }, { authEnabled: true, session: false }]) {
      const t = await rig(o);
      expect(answer(await postTo(t.app, URL, { lane: 'roster-card', choice: 'live', confirm: 'roster-card:shadow:0' })), JSON.stringify(o))
        .toEqual([403, { ok: false, error: 'sign-in-unarmed' }]);
      expect(t.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
      expect(feed(t.coord)).toEqual([]);
      expect((await postTo(t.app, URL, { lane: 'roster-card', choice: 'shadow' })).statusCode, 'Shadow is never refused for it').toBe(200);
    }
  });

  it('Live signed in with no key is 409 confirm-required with the facts and the key, and writes nothing; the key writes it and one feed row names the change', async () => {
    const t = await rig({ authEnabled: true, device: 'probe-browser' });
    const asked = await postTo(t.app, URL, { lane: 'roster-card', choice: 'live' });
    expect(asked.statusCode).toBe(409);
    const body = asked.json() as { confirmKey: string; facts: Record<string, unknown> };
    expect(body).toMatchObject({ ok: false, error: 'confirm-required', lane: 'roster-card', facts: { stored: 'shadow', updatedAt: 0 } });
    expect(typeof body.confirmKey).toBe('string');
    expect(t.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
    expect(feed(t.coord)).toEqual([]);
    const ok = await postTo(t.app, URL, { lane: 'roster-card', choice: 'live', confirm: body.confirmKey });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as { lanes: { lane: string; stored: string; live: boolean }[] }).lanes.find((l) => l.lane === 'roster-card'))
      .toMatchObject({ stored: 'live', live: true });
    expect(t.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'live' });
    expect(feed(t.coord)).toEqual([['coord', 'shadow lane changed', 'roster-card: shadow -> live; by device:probe-browser']]);
  });

  it('Shadow needs no key and is one feed row; Shadow again records none', async () => {
    const t = await rig({ authEnabled: true });
    t.coord.setLaneArm('roster-card', 'live', 5);
    expect((await postTo(t.app, URL, { lane: 'roster-card', choice: 'shadow' })).statusCode).toBe(200);
    expect(t.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'shadow' });
    await postTo(t.app, URL, { lane: 'roster-card', choice: 'shadow' });
    expect(feed(t.coord)).toEqual([['coord', 'shadow lane changed', 'roster-card: live -> shadow; by unmeasured']]);
  });

  it('a bad body is 400 bad-request with the detail, exactly, and writes nothing', async () => {
    const t = await rig({ authEnabled: true });
    for (const bad of [[], {}, { lane: 'nope', choice: 'live' }, { lane: 'roster-card', choice: 'on' }, { lane: 'roster-card', choice: 'live', extra: 1 },
      { lane: 'roster-card', choice: 'live', confirm: '' }]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
        .toEqual([400, { ok: false, error: 'bad-request', detail: "the body is {lane, choice:'shadow'|'live', confirm?} and nothing else" }]);
    }
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── pane scope stop ───────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/pane-scope-stop', () => {
  const URL = '/api/coord/pane-scope-stop';

  it('live and shadow run `ccd pane-scope-stop --state` and answer `requested`, never the measured state; no feed row', async () => {
    const t = await rig({ verbs: ['pane-scope-stop'] });
    expect(answer(await postTo(t.app, URL, { state: 'live' }))).toEqual([200, { ok: true, requested: 'live' }]);
    expect(existsSync(t.marker('pane-scope-stop'))).toBe(true);
    expect(answer(await postTo(t.app, URL, { state: 'shadow' }))).toEqual([200, { ok: true, requested: 'shadow' }]);
    expect(existsSync(t.marker('pane-scope-stop'))).toBe(false);
    expect(t.argvs).toEqual([['pane-scope-stop', '--state', 'live'], ['pane-scope-stop', '--state', 'shadow']]);
    expect(feed(t.coord)).toEqual([]);
  });

  it('a verb that ran but changed nothing still answers `requested`: the route never reads the marker', async () => {
    const t = await rig({ verbs: ['pane-scope-stop'], runner: async () => ({ ran: true, code: 0, stdout: '', stderr: '' }) });
    expect(answer(await postTo(t.app, URL, { state: 'live' }))).toEqual([200, { ok: true, requested: 'live' }]);
    expect(existsSync(t.marker('pane-scope-stop'))).toBe(false);
  });

  it('a bad body is 400 bad-request with no detail, and runs nothing', async () => {
    const t = await rig({ verbs: ['pane-scope-stop'] });
    for (const bad of [undefined, {}, { state: 'on' }, { state: true }, { state: 'live', x: 1 }, ['live']]) {
      expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad)).toEqual([400, { ok: false, error: 'bad-request' }]);
    }
    expect(t.argvs).toEqual([]);
  });

  it('a fleet whose ccd lists no pane-scope-stop is refused 501 unsupported, and nothing runs', async () => {
    const t = await rig({ verbs: ['coord-pause'] });
    expect(answer(await postTo(t.app, URL, { state: 'live' }))).toEqual([501, { ok: false, error: 'unsupported' }]);
    expect(t.argvs).toEqual([]);
  });

  it('a verb that never ran answers its own reason (502 fleetFailed); one that failed answers its stderr', async () => {
    const notRan = await rig({ verbs: ['pane-scope-stop'], runner: async () => ({ ran: false, reason: 'transport', detail: 'the link dropped', code: 1, stdout: '', stderr: 'forged' }) });
    expect(answer(await postTo(notRan.app, URL, { state: 'live' }))).toEqual([502, { ok: false, error: 'fleetFailed',
      detail: notRanSentence('ccd pane-scope-stop', { ran: false, reason: 'transport', detail: 'the link dropped' }) }]);
    const failed = await rig({ verbs: ['pane-scope-stop'], runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not lower' }) });
    expect(answer(await postTo(failed.app, URL, { state: 'shadow' }))).toEqual([502, { ok: false, error: 'fleetFailed', stderr: 'could not lower' }]);
  });
});

// ── the workers cap ───────────────────────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/coord/caps', () => {
  const URL = '/api/coord/caps';

  it('a number writes an override, answers the cap in force, and the feed says from what to what', async () => {
    const t = await rig({ authEnabled: true, device: 'probe-browser' });
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 3 });
    expect(t.coord.capMode()).toBe('automatic');
    const r = await postTo(t.app, URL, { maxConcurrentWorkers: 5 });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ok: true, caps: { maxConcurrentWorkers: 5 }, capNow: { mode: 'override', cap: 5 } });
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 5 });
    expect(t.coord.capMode()).toBe('override');
    expect(feed(t.coord)).toEqual([['coord', 'caps changed', 'workers automatic (3, host unmeasured) → 5']]);
  });

  it('{mode:"automatic"} clears the override, keeps the stored number, and the feed says so', async () => {
    const t = await rig();
    await postTo(t.app, URL, { maxConcurrentWorkers: 5 });
    const back = await postTo(t.app, URL, { mode: 'automatic' });
    expect(back.statusCode).toBe(200);
    expect(back.json()).toMatchObject({ ok: true, caps: { maxConcurrentWorkers: 5 }, capNow: { mode: 'automatic', cap: 5 } });
    expect(t.coord.capMode()).toBe('automatic');
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 5 });
    expect(feed(t.coord).map((f) => f[2])).toEqual([
      'workers automatic (3, host unmeasured) → 5',
      'workers 5 → automatic (5, host unmeasured)',
    ]);
  });

  it('a bad body is 400 bad-request with the decider\'s detail, exactly, and writes nothing', async () => {
    const t = await rig();
    const cases: [unknown, string][] = [
      [[], 'body must be an object'],
      [{}, 'at least one of maxConcurrentWorkers must be given'],
      [{ mode: 'auto' }, 'mode must be automatic or override'],
      [{ mode: 'override' }, 'mode override needs maxConcurrentWorkers'],
      [{ mode: 'automatic', maxConcurrentWorkers: 4 }, 'mode automatic takes no maxConcurrentWorkers: the cap is derived from the fleet host'],
      [{ maxConcurrentWorkers: 0 }, 'maxConcurrentWorkers must be an integer between 1 and 64'],
      [{ maxConcurrentWorkers: 'x' }, 'maxConcurrentWorkers must be an integer between 1 and 64'],
    ];
    for (const [body, detail] of cases) {
      expect(answer(await postTo(t.app, URL, body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request', detail }]);
    }
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 3 });
    expect(feed(t.coord)).toEqual([]);
  });

  it('a retired dial from an older console is accepted, writes nothing and records nothing', async () => {
    const t = await rig();
    const r = await postTo(t.app, URL, { maxSessionsPerDay: 9 });
    expect(r.statusCode).toBe(200);
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 3 });
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── no coordination store ─────────────────────────────────────────────────────────────────────────────────────────────────
describe('the store-backed doors on a server built with no coordination store', () => {
  it('each answers 501 not-configured to a good body', async () => {
    const t = await rig({ coord: false });
    const doors: [string, unknown][] = [
      ['/api/coord/stall-watch', { level: 'off' }], ['/api/coord/plain-auto-memory', { choice: 'on' }],
      ['/api/coord/coordinator-advisor', { choice: 'off', cap: 12, scope: { kind: 'all' } }], ['/api/coord/dispatch-abandon', { choice: 'on' }],
      ['/api/coord/run-close', { group: 'never-started', choice: 'off' }], ['/api/coord/lane-arm', { lane: 'roster-card', choice: 'shadow' }],
      ['/api/coord/caps', { maxConcurrentWorkers: 5 }],
    ];
    for (const [url, body] of doors) expect(answer(await postTo(t.app, url, body)), url).toEqual([501, { ok: false, error: 'not-configured' }]);
  });
});

// ── renewal mode and the renewal backstop ─────────────────────────────────────────────────────────────────────────────────
describe('the continuity doors: renewal mode and the renewal backstop', () => {
  const NOW = 1_800_000_000_000;
  const continuityRig = async (o: { operator?: string } = {}) => {
    const home = mkTmp('ccrc-settings-automation-continuity-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
    await notifyLog.load();
    const app = Fastify({ logger: false });
    const unasked = async (): Promise<never> => { throw new Error('these doors read no registry'); };
    registerContinuityRoutes(app, {
      coord, mailToken: () => 'f'.repeat(64), wall: () => NOW, attribute: unasked, attributeReader: unasked, setterStamp: unasked,
      cardRegistry: { childMark: unasked, incarnation: unasked, declaredIntent: () => false },
      notice: noticeSink({ notifyLog, coord }),
      ...(o.operator === undefined ? {} : { operatorActor: () => o.operator! }),
    } as unknown as Parameters<typeof registerContinuityRoutes>[1]);
    await app.ready();
    apps.push(app);
    return { app, coord };
  };

  describe('POST /api/coord/renewal-mode', () => {
    const URL = '/api/coord/renewal-mode';

    it('a good mode is written, answers the view, and the feed names both sides and the actor', async () => {
      const t = await continuityRig({ operator: 'device:probe-browser' });
      expect(t.coord.renewalModeSetting()).toEqual({ kind: 'absent' });
      const r = await postTo(t.app, URL, { mode: 'on-schedule' });
      expect(answer(r)).toEqual([200, { ok: true, mode: 'on-schedule', default: 'when-away', choices: ['when-away', 'on-schedule'] }]);
      expect(t.coord.renewalModeSetting()).toEqual({ kind: 'row', mode: 'on-schedule' });
      expect(feed(t.coord)).toEqual([['coord', 'renewal mode changed', 'when soft renewals happen: when-away -> on-schedule; by device:probe-browser']]);
    });

    it('with no operator actor wired the feed says flag-off; the same mode again records none', async () => {
      const t = await continuityRig();
      await postTo(t.app, URL, { mode: 'on-schedule' });
      await postTo(t.app, URL, { mode: 'on-schedule' });
      expect(feed(t.coord)).toEqual([['coord', 'renewal mode changed', 'when soft renewals happen: when-away -> on-schedule; by flag-off']]);
    });

    it('a bad body is 400 bad-request naming the modes, and writes nothing', async () => {
      const t = await continuityRig();
      for (const bad of [{ mode: 'sometimes' }, { mode: 3 }, {}, undefined]) {
        expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
          .toEqual([400, { ok: false, error: 'bad-request', detail: 'mode must be one of when-away, on-schedule' }]);
      }
      expect(t.coord.renewalModeSetting()).toEqual({ kind: 'absent' });
      expect(feed(t.coord)).toEqual([]);
    });
  });

  describe('/api/continuity/renewal-backstop', () => {
    const URL = '/api/continuity/renewal-backstop';

    it('a good body is written and read back, and the door records no feed row', async () => {
      const t = await continuityRig();
      expect(answer(await getFrom(t.app, URL))).toEqual([200, { ok: true, hour: 4, zone: 'UTC', isDefault: true, setAt: 0 }]);
      const r = await postTo(t.app, URL, { hour: 23, zone: 'UTC' });
      expect(answer(r)).toEqual([200, { ok: true, hour: 23, zone: 'UTC', isDefault: false, setAt: NOW }]);
      expect(t.coord.backstopRead()).toEqual({ ok: true, backstop: { hour: 23, zone: 'UTC', isDefault: false, setAt: NOW } });
      expect(answer(await getFrom(t.app, URL))).toEqual([200, { ok: true, hour: 23, zone: 'UTC', isDefault: false, setAt: NOW }]);
      expect(feed(t.coord)).toEqual([]);
    });

    it('a bad hour is 400 bad-request with the hour detail, exactly', async () => {
      const t = await continuityRig();
      for (const bad of [{ hour: 24, zone: 'UTC' }, { hour: -1, zone: 'UTC' }, { hour: 4.5, zone: 'UTC' }, { hour: '4', zone: 'UTC' }, { zone: 'UTC' }, {}]) {
        expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad))
          .toEqual([400, { ok: false, error: 'bad-request', detail: 'hour must be a whole number from 0 to 23' }]);
      }
      expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: 4, zone: 'UTC', isDefault: true } });
    });

    it('a body with no zone, an empty zone or a zone Intl refuses is 400 bad-request with the zone detail, exactly', async () => {
      const t = await continuityRig();
      const detail = 'zone must be an IANA time zone name of at most 64 characters';
      for (const bad of [{ hour: 4 }, { hour: 4, zone: '' }, { hour: 4, zone: 'Not/AZone' }, { hour: 4, zone: 7 }]) {
        expect(answer(await postTo(t.app, URL, bad)), JSON.stringify(bad)).toEqual([400, { ok: false, error: 'bad-request', detail }]);
      }
      expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: 4, zone: 'UTC', isDefault: true } });
    });

    it('a missing row reads `unavailable` with the store\'s detail, never the default; a write over it is write-failed', async () => {
      const t = await continuityRig();
      t.coord.db.exec('DELETE FROM renewal_backstop_settings');
      expect(answer(await getFrom(t.app, URL))).toEqual([503, { ok: false, error: 'unavailable', detail: 'renewal_backstop_settings has no row' }]);
      expect(answer(await postTo(t.app, URL, { hour: 3, zone: 'UTC' })))
        .toEqual([503, { ok: false, error: 'write-failed', detail: 'renewal_backstop_settings could not be written' }]);
    });
  });
});

// ── the update intent at fleet scope ──────────────────────────────────────────────────────────────────────────────────────
describe('POST /api/updates/intent at scope *', () => {
  const URL = '/api/updates/intent';
  const NODE_ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
  const updateRig = async () => {
    const home = mkTmp('ccrc-settings-automation-update-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const base = testDeps(home);
    const deps: Deps = { ...base, coord, mailToken: 'f'.repeat(64), updateIntentLog: new UpdateIntentLog(defaultUpdateIntentLogPath(base.cfg.ccrcDir)) };
    const app = Fastify();
    registerUpdateRoutes(app, deps, () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }));
    await app.ready();
    apps.push(app);
    return { app, coord };
  };
  const plant = (coord: CoordStore, caps: readonly string[]): void => {
    const m: NodeMeasurement = {
      nodeId: NODE_ID, role: 'fleet', label: FLEET_LABEL, currentVersion: 'v0.0.9', currentSha: 'a'.repeat(40), currentRef: 'main',
      currentBuiltAt: '2026-09-22T00:00:00Z', currentDirty: false, stampRead: 'ok', installState: 'complete', provenance: 'verified',
      caps: [...caps], agentOps: [], highestVersion: 'v0.0.9', previousVersion: null, floorRead: 'measured', previousRead: 'absent',
      os: 'linux', measuredAt: 1_000, report: null,
    };
    expect(coord.upsertNodeMeasurement(m).ok).toBe(true);
  };

  it('the channel is written; the answer carries the intent and the epoch, the store reads it back, and no feed row is recorded', async () => {
    const t = await updateRig();
    const r = await postTo(t.app, URL, { scope: '*', channel: 'dev' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ ok: true, epoch: 1, intent: { scope: '*', channel: 'dev', pinnedTag: null, auto: 'off', notify: 'channel', setBy: 'pwa' } });
    expect(t.coord.intentFor('*')).toMatchObject({ channel: 'dev', pinnedTag: null, auto: 'off', notify: 'channel' });
    expect(t.coord.updateEpoch().epoch).toBe(1);
    expect(feed(t.coord)).toEqual([]);
  });

  it('notify, a pinned tag and auto off are each written at fleet scope; a null pin clears it', async () => {
    const t = await updateRig();
    expect((await postTo(t.app, URL, { scope: '*', notify: 'stable' })).statusCode).toBe(200);
    expect(t.coord.intentFor('*')).toMatchObject({ notify: 'stable' });
    expect((await postTo(t.app, URL, { scope: '*', pinnedTag: 'v0.0.10' })).statusCode).toBe(200);
    expect(t.coord.intentFor('*')).toMatchObject({ pinnedTag: 'v0.0.10', notify: 'stable' });
    expect((await postTo(t.app, URL, { scope: '*', pinnedTag: null, auto: 'off' })).statusCode).toBe(200);
    expect(t.coord.intentFor('*')).toMatchObject({ pinnedTag: null, auto: 'off' });
  });

  it('a bad value is 400 bad-request naming the field, and writes nothing', async () => {
    const t = await updateRig();
    const cases: [unknown, string][] = [
      [{ scope: '*', channel: 'nightly' }, 'channel'], [{ scope: '*', auto: 'always' }, 'auto'], [{ scope: '*', notify: 'loud' }, 'notify'],
      [{ scope: '*', pinnedTag: 9 }, 'pinnedTag'], [{ scope: '*', colour: 'red' }, 'colour'], [{ channel: 'dev' }, 'scope'],
    ];
    for (const [body, field] of cases) expect(answer(await postTo(t.app, URL, body)), JSON.stringify(body)).toEqual([400, { ok: false, error: 'bad-request', field }]);
    expect(answer(await postTo(t.app, URL, { scope: '*', pinnedTag: 'v0.0' }))).toEqual([400, { ok: false, error: 'bad-tag', field: 'pinnedTag' }]);
    expect(answer(await postTo(t.app, URL, { scope: '*' }))).toEqual([400, { ok: false, error: 'bad-request', field: 'body', detail: 'empty-patch' }]);
    expect(t.coord.updateEpoch().epoch).toBe(0);
  });

  it('auto other than off is 409 auto-needs-rollback-gate naming a node that lacks update-gate, and writes nothing', async () => {
    const t = await updateRig();
    plant(t.coord, ['verify', 'node-id', 'floor']);
    expect(answer(await postTo(t.app, URL, { scope: '*', auto: 'stable' }))).toEqual([409, { ok: false, error: 'auto-needs-rollback-gate', nodes: [NODE_ID] }]);
    expect(t.coord.intentFor('*')).toMatchObject({ auto: 'off' });
    expect(t.coord.updateEpoch().epoch).toBe(0);
    expect((await postTo(t.app, URL, { scope: '*', auto: 'off' })).statusCode, 'auto off is never gated').toBe(200);
  });

  it('auto is written once every node in scope lists update-gate', async () => {
    const t = await updateRig();
    plant(t.coord, ['verify', 'node-id', 'floor', UPDATE_GATE_CAP]);
    const r = await postTo(t.app, URL, { scope: '*', auto: 'stable' });
    expect(r.statusCode, r.body).toBe(200);
    expect(t.coord.intentFor('*')).toMatchObject({ auto: 'stable' });
  });

  it('on a server with no coordination store the door answers 501 not-configured', async () => {
    const home = mkTmp('ccrc-settings-automation-update-bare-');
    const app = Fastify();
    registerUpdateRoutes(app, testDeps(home), () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }));
    await app.ready();
    apps.push(app);
    expect(answer(await postTo(app, URL, { scope: '*', channel: 'dev' }))).toEqual([501, { ok: false, error: 'not-configured' }]);
  });
});
