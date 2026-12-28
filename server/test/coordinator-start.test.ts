// Resume brings a programme back to work: `POST /api/programmes/:slug/coordinator/start`. The decision and the brief are pure;
// the door is driven over a real coord.db and a fixture registry, with the workspace create stood in by one that writes the
// registry row ccd would; the last block runs the server's own create. Fixture HOME only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { hashLine } from '../src/auth/secret.js';
import { Bus } from '../src/bus.js';
import { WS_TITLE_CAP } from '../src/ccdargv.js';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { programmeDoors } from '../src/coord/programmeLifecycleRoutes.js';
import { coordinatorReadingOf } from '../src/coord/programmeCoordinatorReading.js';
import { otherLaneReadsOf } from '../src/coord/otherLaneReads.js';
import { attributionVerdict, registryRowOf, registryUuidOf } from '../src/coord/attribution.js';
import type { MintCoordinatorWorkspace } from '../src/coord/coordinatorStart.js';
import {
  BRIEF_WHY_MAX, coordinatorStartBrief, coordinatorStartDecision, coordinatorWorkspaceNames, type CoordinatorStartFacts,
} from '../src/coord/coordinatorStartPolicy.js';
import { MAIL_BODY_MAX_BYTES, PROGRAM_KICKOFF_SUBJECT } from '../../shared/api.js';
import { ITEM_TEXT_MAX } from '../../shared/ledgers.js';
import { seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

describe('coordinatorStartDecision', () => {
  const d = (f: Partial<CoordinatorStartFacts>) => coordinatorStartDecision({ stored: 'paused', placeholder: null, bound: null, claimants: [], ...f });
  it('starts one when nobody holds the programme, or whoever held it is gone', () => {
    expect(d({})).toEqual({ ok: true, kind: 'start' });
    expect(d({ stored: 'active' })).toEqual({ ok: true, kind: 'start' });
    expect(d({ bound: { session: 's', state: 'gone', current: true }, claimants: [{ session: 't', state: 'gone' }] })).toEqual({ ok: true, kind: 'start' });
  });
  it('keeps a live coordinator of a paused programme, and one whose conversation moved on; an active one it holds is refused', () => {
    expect(d({ bound: { session: 's', state: 'alive', current: true } })).toEqual({ ok: true, kind: 'keep', session: 's' });
    expect(d({ stored: 'active', bound: { session: 's', state: 'alive', current: false } })).toEqual({ ok: true, kind: 'keep', session: 's' });
    expect(d({ stored: 'active', bound: { session: 's', state: 'alive', current: true } })).toMatchObject({ ok: false, why: 'programme-has-coordinator', by: 's' });
  });
  it('doubt never starts a second coordinator, and a live claimant of its open runs refuses', () => {
    expect(d({ bound: { session: 's', state: 'unmeasured', current: true } })).toMatchObject({ ok: false, why: 'coordinator-unmeasured', by: 's' });
    expect(d({ claimants: [{ session: 't', state: 'unmeasured' }] })).toMatchObject({ ok: false, why: 'coordinator-unmeasured', by: 't' });
    expect(d({ claimants: [{ session: 't', state: 'alive' }] })).toMatchObject({ ok: false, why: 'programme-has-coordinator', by: 't' });
  });
  it('refuses an ended, unreadable or placeholder programme', () => {
    expect(d({ stored: 'done' })).toMatchObject({ why: 'programme-ended' });
    expect(d({ stored: 'zzz' })).toMatchObject({ why: 'programme-unknown' });
    expect(d({ placeholder: 'unfiled' })).toMatchObject({ why: 'programme-provisional' });
  });
});

describe('coordinatorStartBrief', () => {
  const base = { slug: 'prog-p', title: 'Programme P', why: 'new tools and models', openRuns: [], lastWave: null, plan: { epics: 0, tickets: 0, ticketsDone: 0 } };
  it('names the programme, its ledger, the skill and the operator\'s reason', () => {
    const b = coordinatorStartBrief(base);
    for (const s of ['`prog-p` (Programme P)', 'docs/superpowers/programs/prog-p.md', 'ccrc-coordinator skill', 'new tools and models', 'its first is wave 1', 'no plan on the console']) expect(b).toContain(s);
  });
  it('says where the runs stand, and never wave 1 of a programme that ran', () => {
    expect(coordinatorStartBrief({ ...base, lastWave: 4 })).toContain('the next one is wave 5');
    const open = coordinatorStartBrief({ ...base, lastWave: 4, openRuns: [7, 9] });
    expect(open).toContain('Its open runs are #7, #9.');
    expect(open).toContain('do not open them again');
    for (const b of [coordinatorStartBrief({ ...base, lastWave: 4 }), open]) expect(b).not.toContain('wave 1.');
  });
  it('sends it to its plan against the reason', () => {
    expect(coordinatorStartBrief({ ...base, plan: { epics: 12, tickets: 52, ticketsDone: 3 } })).toContain('12 epics and 52 tickets, 3 of them done');
  });
  it('always fits the mail cap, whatever the operator wrote', () => {
    const b = coordinatorStartBrief({ ...base, slug: 'p'.repeat(64), title: '😀'.repeat(100), why: '😀'.repeat(ITEM_TEXT_MAX), openRuns: Array.from({ length: 500 }, (_, i) => 1_000_000 + i), lastWave: 9 });
    expect(Buffer.byteLength(b, 'utf8')).toBeLessThanOrEqual(MAIL_BODY_MAX_BYTES);
    expect(b).toContain('…');
    expect(BRIEF_WHY_MAX).toBeLessThan(ITEM_TEXT_MAX);
  });
});

interface Rig { app: FastifyInstance; coord: CoordStore; home: string; minted: Parameters<MintCoordinatorWorkspace>[0][]; dark: { on: boolean } }

/** prog-p: paused, in project-a, no coordinator, never ran. `mint` stands in for the box: it writes the row and answers its id. */
async function rig(opts: { mint?: (r: Rig) => MintCoordinatorWorkspace; panes?: readonly string[] } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-coordinator-start-');
  seedRow(home, 'lane-x', { project: 'project-a' });
  const deps = testDeps(home);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES ('prog-p', 'Programme P', 1, 'paused', 'project-a')").run();
  const r = { coord, home, minted: [], dark: { on: false } } as unknown as Rig;
  const tmux = { sessionVerdict: async (id: string) => ({ verdict: (opts.panes ?? []).includes(id) ? 'live' : 'gone' }) } as never;
  const mint: MintCoordinatorWorkspace = opts.mint?.(r) ?? (async (m) => {
    r.minted.push(m);
    seedRow(home, `project-a-${m.name}`, { project: 'project-a' });
    return { kind: 'started', id: `project-a-${m.name}` };
  });
  const doors = programmeDoors({
    coord, now: () => Date.now(), authEnabled: true,
    gate: (_q, reply, ask) => {
      expect(ask.stepUp).toBe(true);
      if (!r.dark.on) return { pass: true, actor: 'device:stepped' as never, sessionIdHash: 'h' };
      reply.code(501).send({ ok: false, error: 'auth-off' });
      return { pass: false };
    },
    identity: { operator: (a) => ({ subject: String(a) }) as never },
    sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: 'phone' }) as never,
    withAbandon: (async () => undefined) as never, sendClose: (reply) => reply, changed: () => undefined,
    ports: { reclaim: { coord, io: deps.io, cfg: deps.cfg, tmux, otherLaneReads: otherLaneReadsOf({ coord, io: deps.io, cfg: deps.cfg }) }, serial: (fn) => fn(),
      readingOf: (s) => coordinatorReadingOf(deps.io, deps.cfg, s), attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
      registryUuidOf: (id) => registryUuidOf(deps.io, deps.cfg, id), registryRowOf: (id) => registryRowOf(deps.io, deps.cfg, id), mint },
  });
  app = Fastify({ logger: false });
  app.post('/api/programmes/:slug/coordinator/start', (q, reply) => doors.startCoordinator(q, reply));
  r.app = app;
  return r;
}
const start = (r: Rig, slug = 'prog-p', body: unknown = { why: 'new tools and models' }) =>
  r.app.inject({ method: 'POST', url: `/api/programmes/${slug}/coordinator/start`, payload: body as never });
const row = (r: Rig) => r.coord.programmeLifecycleRow('prog-p')!;
const events = (r: Rig) => r.coord.db.prepare("SELECT edge, session, why FROM programme_events WHERE program = 'prog-p' ORDER BY id").all();
const mails = (r: Rig) => r.coord.db.prepare('SELECT toId, subject, body FROM mail ORDER BY id').all() as { toId: string; subject: string; body: string }[];
const bind = (r: Rig, id: string, uuid = `u-${id}`) => r.coord.db.prepare("UPDATE programs SET coordinator = ?, coordinatorUuid = ? WHERE slug = 'prog-p'").run(id, uuid);
const openRun = (r: Rig, by: string) => r.coord.db.prepare("INSERT INTO runs (program, wave, project, state, claimedBy, openedAt, kind) VALUES ('prog-p', 3, 'project-a', 'working', ?, 1, 'work')").run(by);

describe('POST /api/programmes/:slug/coordinator/start', () => {
  it('one press: a workspace in the home project, bound, the programme active, the session briefed', async () => {
    const r = await rig();
    const res = await start(r);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ ok: true, slug: 'prog-p', session: 'project-a-prog-p', started: true, resumed: true });
    expect(r.minted).toMatchObject([{ project: 'project-a', name: 'prog-p', title: 'Programme P' }]);
    expect(row(r)).toMatchObject({ state: 'active', coordinator: 'project-a-prog-p', coordinatorUuid: 'u-project-a-prog-p' });
    expect(events(r)).toEqual([{ edge: 'coordinator', session: 'project-a-prog-p', why: 'new tools and models' }, { edge: 'resume', session: null, why: 'new tools and models' }]);
    expect(mails(r)).toMatchObject([{ toId: 'project-a-prog-p', subject: PROGRAM_KICKOFF_SUBJECT }]);
    expect(mails(r)[0]!.body).toContain('new tools and models');
  });

  it('an active programme with no coordinator gets one, and records no resume', async () => {
    const r = await rig();
    r.coord.db.prepare("UPDATE programs SET state = 'active' WHERE slug = 'prog-p'").run();
    expect((await start(r)).json()).toMatchObject({ started: true, resumed: false });
    expect(row(r).coordinator).toBe('project-a-prog-p');
  });

  it('a live coordinator is kept: resumed and briefed, no workspace', async () => {
    const r = await rig({ panes: ['lane-x'] });
    bind(r, 'lane-x');
    expect((await start(r)).json()).toEqual({ ok: true, slug: 'prog-p', session: 'lane-x', started: false, resumed: true });
    expect(r.minted).toEqual([]);
    expect(mails(r)).toMatchObject([{ toId: 'lane-x' }]);
    const again = await start(r);
    expect([again.statusCode, again.json().error, again.json().by]).toEqual([409, 'programme-has-coordinator', 'lane-x']);
  });

  it('a live coordinator whose conversation was renewed is bound again under it', async () => {
    const r = await rig({ panes: ['lane-x'] });
    bind(r, 'lane-x', 'u-before-the-renewal');
    r.coord.db.prepare("UPDATE programs SET state = 'active' WHERE slug = 'prog-p'").run();
    expect((await start(r)).json()).toMatchObject({ session: 'lane-x', started: false });
    expect(row(r).coordinatorUuid).toBe('u-lane-x');
  });

  it('a coordinator that is gone is replaced, its open runs with it', async () => {
    const r = await rig();
    rmSync(path.join(r.home, '.cc-sessions', 'lane-x.uuid'));
    bind(r, 'lane-x');
    openRun(r, 'lane-x');
    expect((await start(r)).json()).toMatchObject({ session: 'project-a-prog-p', started: true });
    expect(r.coord.db.prepare("SELECT DISTINCT claimedBy AS c FROM runs WHERE program = 'prog-p'").all()).toEqual([{ c: 'project-a-prog-p' }]);
    expect(mails(r).at(-1)!.body).toContain('Its open runs are #');
  });

  it('an archived coordinator is put away: it is replaced even while its pane still answers', async () => {
    const r = await rig({ panes: ['lane-x'] });
    writeFileSync(path.join(r.home, '.cc-sessions', 'lane-x.archived'), String(Math.floor(Date.now() / 1000)));
    bind(r, 'lane-x');
    expect((await start(r)).json()).toMatchObject({ session: 'project-a-prog-p', started: true });
  });

  it('a live session holding its open runs refuses, and starts nothing', async () => {
    const r = await rig({ panes: ['lane-x'] });
    openRun(r, 'lane-x');
    expect((await start(r)).json()).toMatchObject({ error: 'programme-has-coordinator', by: 'lane-x' });
    expect(r.minted).toEqual([]);
    expect(row(r).state).toBe('paused');
  });

  it('a workspace that does not start leaves the programme paused, with the box\'s words', async () => {
    const r = await rig({ mint: () => async () => ({ kind: 'failed', detail: 'no account available for placement' }) });
    const res = await start(r);
    expect([res.statusCode, res.json()]).toMatchObject([502, { error: 'workspace-not-started', detail: 'no account available for placement' }]);
    expect(row(r)).toMatchObject({ state: 'paused', coordinator: null });
    expect(events(r)).toEqual([]);
    expect((await start(r)).statusCode, 'the slot is freed after a failure').toBe(502);
  });

  it('a brief that cannot be queued rolls everything back, and the slot is freed', async () => {
    const r = await rig();
    r.coord.db.exec("CREATE TRIGGER no_mail BEFORE INSERT ON mail BEGIN SELECT RAISE(ABORT, 'no mail'); END");
    expect((await start(r)).statusCode).toBe(500);
    expect(row(r)).toMatchObject({ state: 'paused', coordinator: null });
    expect(events(r)).toEqual([]);
  });

  it('a name in use tries the next', async () => {
    const r = await rig({ mint: (x) => async (m) => {
      x.minted.push(m);
      if (m.name !== 'prog-p-3') return { kind: 'taken' };
      seedRow(x.home, 'project-a-prog-p-3', { project: 'project-a' });
      return { kind: 'started', id: 'project-a-prog-p-3' };
    } });
    expect((await start(r)).json()).toMatchObject({ session: 'project-a-prog-p-3' });
    expect(r.minted.map((m) => m.name)).toEqual(coordinatorWorkspaceNames('prog-p').slice(0, 3));
  });

  it('two presses start one session', async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((ok) => { release = ok; });
    let entered = (): void => undefined;
    const minting = new Promise<void>((ok) => { entered = ok; });
    const r = await rig({ mint: (x) => async (m) => {
      x.minted.push(m); entered(); await held;
      seedRow(x.home, 'project-a-prog-p', { project: 'project-a' });
      return { kind: 'started', id: 'project-a-prog-p' };
    } });
    const one = start(r).then((x) => x);
    await minting;
    expect((await start(r)).json()).toMatchObject({ error: 'coordinator-starting' });
    release();
    expect((await one).json()).toMatchObject({ started: true });
    expect(r.minted).toHaveLength(1);
  });

  it('a programme ended while its workspace was being made is not revived, and the answer names the session', async () => {
    const r = await rig({ mint: (x) => async () => {
      seedRow(x.home, 'project-a-prog-p', { project: 'project-a' });
      x.coord.db.prepare("UPDATE programs SET state = 'done', planEnd = 'done' WHERE slug = 'prog-p'").run();
      return { kind: 'started', id: 'project-a-prog-p' };
    } });
    expect((await start(r)).json()).toMatchObject({ error: 'programme-ended', session: 'project-a-prog-p' });
    expect(row(r)).toMatchObject({ state: 'done', coordinator: null });
    expect(mails(r)).toEqual([]);
  });

  it('refuses with no why, no programme, no home project, and while sign-in is dark', async () => {
    const r = await rig();
    expect((await start(r, 'prog-p', { why: ' ' })).json()).toMatchObject({ error: 'why-required' });
    expect((await start(r, 'prog-none')).json()).toMatchObject({ error: 'unknown-programme' });
    r.coord.db.prepare("UPDATE programs SET homeProject = NULL WHERE slug = 'prog-p'").run();
    expect((await start(r)).json()).toMatchObject({ error: 'no-home-project' });
    r.dark.on = true;
    expect((await start(r)).statusCode).toBe(501);
    expect(r.minted).toEqual([]);
  });
});

describe('as registered, on a real server with sign-in armed', () => {
  it('asks the step-up, then runs the console\'s own create with the programme\'s name and title', async () => {
    const home = mkTmp('ccrc-coordinator-start-wired-');
    const ccrcDir = path.join(home, '.ccrc');
    mkdirSync(ccrcDir, { recursive: true });
    const PASS = 'a test passphrase for the start suite';
    writeFileSync(path.join(ccrcDir, 'auth.scrypt'), `${await hashLine(PASS, { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
    const coord = new CoordStore(openCoordDb(path.join(ccrcDir, 'coord.db')));
    // `phase-2` is shaped like a ticket id: it is the programme's own name here, never looked up as one.
    coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES ('phase-2', 'Phase two', 1, 'paused', 'project-a')").run();
    const adds: string[][] = [];
    const base = testDeps(home, async (_c, args) => {
      if (args[0] !== 'ws-add') return { ran: true, code: 0, stdout: '', stderr: '' };
      adds.push([...args]);
      if (adds.length === 1) return { ran: true, code: 1, stdout: '', stderr: 'ccd: slug in use: phase-2 — in the registry' };
      seedRow(home, 'project-a-phase-2-2', { project: 'project-a' });
      return { ran: true, code: 0, stdout: '', stderr: '' };
    });
    const origin = 'http://localhost:7788';
    app = await buildServer({ ...base, coord, fleetState: { connected: true, downSince: null, ccdVerbs: ['ws-add', WS_TITLE_CAP], rosterFp: null, build: null },
      cfg: { ...base.cfg, authEnabled: true, cookieSecure: false, rpId: 'localhost', origin } }, new Bus());
    const self = app;
    const login = await self.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS }, headers: { origin } });
    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    const send = (url: string, payload: object) => self.inject({ method: 'POST', url, payload, headers: { origin, cookie } });
    const url = '/api/programmes/phase-2/coordinator/start';
    expect((await send(url, { why: 'go' })).json()).toMatchObject({ error: 'step-up-required' });
    expect(adds).toEqual([]);
    expect((await send('/api/auth/step-up/passphrase', { passphrase: PASS })).statusCode).toBeLessThan(300);
    const res = await send(url, { why: 'go' });
    expect(res.json()).toEqual({ ok: true, slug: 'phase-2', session: 'project-a-phase-2-2', started: true, resumed: true });
    expect(adds.map((a) => [a[a.indexOf('--title') + 1], a.includes('project-a'), a.includes('phase-2') || a.includes('phase-2-2'), a.includes('--no-rc')]))
      .toEqual([['Phase two', true, true, false], ['Phase two', true, true, false]]);
    expect(coord.programmeLifecycleRow('phase-2')).toMatchObject({ state: 'active', coordinator: 'project-a-phase-2-2' });
  });
});
