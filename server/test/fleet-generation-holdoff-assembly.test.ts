// The hold-off on the fleet frame, assembled (wave 410, fix round 1 of review 6536, F1, F4 and F5; fix round 2 of review 6537,
// M1 and M2): a stored generation whose accumulator the real generations lane advanced on a FRACTIONAL clock, a real
// `setHoldOff`, the watcher's clock sample of that pass, and the frame each delivery path builds from it.
//   * On b2eaf0a4 the first two cases fail early, at the watcher's missing `currentGenerationLane`. The first pins that the end
//     reaches the frame through the one reader as a whole number, anchored to the lane's observation; the fraction cancels in
//     it, so the rounding itself is pinned by the pure cases in `fleet-generation-holdoff.test.ts`. The second pins F5: two
//     frames built 2 s apart carry the same end. Removing the `generationLane` wiring in `fleet.ts` reds both.
//   * The delivery cases red when the watcher's own frame, `GET /api/fleet` or the cold `/ws/fleet` frame stops passing the
//     sample, and the armed case when the sample stops saying the pass was live.
// Fixture home and ids only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import type { FleetSession } from '../../shared/api.js';
import { HOLD_OFF_MS, RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { sessionGenerationOf } from '../../shared/sessionGeneration.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { genExpectOf, type MintInput } from '../src/continuity/continuityStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { localIO } from '../src/io.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { buildServer } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { fakeTime, FAKE_T0 } from './fakeTime.js';
import { DEFAULT_TEST_ROSTER, seedRoster, testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const ID = 'claude-demo';
const NOW = FAKE_T0;
const FRACTION_MS = 30_000.4183;
const dead = new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' }));

const seedSession = (home: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'demo', workdir: `/data/projects/${ID}`, uuid: '1'.repeat(36), started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${ID}.${k}`), v);
};

/** A watcher on a fake clock over a fixture home with one live coordinator generation of `ID`, whose accumulator the lane has
 *  advanced to `FRACTION_MS` over two passes, and a hold-off set on it by the store's own writer. */
interface HoldOffFixture {
  readonly w: FleetWatcher; readonly coord: CoordStore; readonly home: string; readonly advance: (ms: number) => void;
  readonly deps: never; readonly bus: Bus;
  /** Move the watcher's lane clock one lane period on, so its throttle lets the next pass run. */
  readonly nextLanePeriod: () => void;
}
async function withHoldOff(run: (o: HoldOffFixture) => Promise<void>): Promise<void> {
  const home = mkTmp('ccrc-holdoff-asm-');
  seedRoster(home, DEFAULT_TEST_ROSTER);
  seedSession(home);
  const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const time = fakeTime({ wallMs: NOW, monoMs: 1_000_000.125 });
  let mono = 1_000_000_000;
  const deps = { ...testDeps(home), cfg, coord, time: time.ports, monotonicMs: () => mono };
  const bus = new Bus();
  const w = new FleetWatcher(deps as never, bus, 10_000);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const start = coord.insertStart({ sessionId: ID, reportId: 'r-holdoff-1', uuid: '11111111-2222-3333-4444-555555555555',
      source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
    if (!start.ok) throw new Error('start not recorded');
    const mint: MintInput = { identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId: start.id,
      startReportedAt: NOW, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000,
      proc: 'proc-before', now: NOW };
    if (!coord.mintGeneration(mint, null, false).ok) throw new Error('mint');
    // The first pass re-anchors the stamp on this process; the second, a fractional lane period later, observes that much.
    await w.sweepGenerations([], NOW);
    time.advance(FRACTION_MS);
    mono += RENEWAL_LANE_PERIOD_MS;
    await w.sweepGenerations([], NOW + FRACTION_MS);
    const listed = coord.liveGenerations();
    if (!listed.ok) throw new Error(listed.detail);
    const g = listed.rows[0]!;
    expect(g.observed.ms).toBeCloseTo(FRACTION_MS, 6);
    expect(Number.isInteger(g.observed.ms)).toBe(false);
    if (!coord.setHoldOff(g.id, genExpectOf(g)).changed) throw new Error('hold-off not set');
    await run({ w, coord, home, advance: (ms) => time.advance(ms), deps: deps as never, bus,
      nextLanePeriod: () => { mono += RENEWAL_LANE_PERIOD_MS; } });
  } finally {
    warn.mockRestore();
    await quietWatcher(w);
    coord.db.close();
  }
}

const rowOf = (fleet: FleetSession[]): FleetSession => fleet.find((s) => s.id === ID)!;
const assemble = (home: string, coord: CoordStore, w: FleetWatcher, nowS: number): Promise<FleetSession[]> =>
  assembleFleet(localIO, loadConfig({ CCRC_HOME: home }), dead, liveStateReaderOver(localIO), nowS, {
    coord, generationHeadroom: w.currentGenerationHeadroom(), generationLane: w.currentGenerationLane(),
  });

describe('the hold-off reaches the console through the assembly (F1, F4)', { timeout: 60_000 }, () => {
  it('a hold-off set on a fractional accumulator reads, by the one reader, as a whole-ms end the lane observation anchors', async () => {
    await withHoldOff(async ({ w, coord, home }) => {
      const sample = w.currentGenerationLane();
      expect(sample).not.toBeNull();
      const g = sessionGenerationOf(rowOf(await assemble(home, coord, w, Math.floor((NOW + FRACTION_MS) / 1000))));
      expect(g.kind).toBe('live');
      if (g.kind !== 'live') return;
      // The pass's mode rides with it: this fixture's continuity row is not armed, so the pass, and the frame, are in shadow.
      expect(sample!.live).toBe(false);
      expect(g.lane).toBe('shadow');
      expect(g.holdOff).not.toBeNull();
      expect(Number.isSafeInteger(g.holdOff!.until)).toBe(true);
      // Observed 30 000.4183 ms at wall NOW + 30 000.4183, and the store set the end at the whole 30 000 + HOLD_OFF_MS.
      expect(g.holdOff!.until).toBe(NOW + 30_000 + HOLD_OFF_MS);
    });
  });
});

describe('the end does not move from frame to frame between lane passes (F5)', { timeout: 60_000 }, () => {
  it('two frames built 2 s apart within one lane period carry the same end', async () => {
    await withHoldOff(async ({ w, coord, home, advance }) => {
      const nowS = Math.floor((NOW + FRACTION_MS) / 1000);
      const first = rowOf(await assemble(home, coord, w, nowS)).generation;
      advance(2_000);
      const second = rowOf(await assemble(home, coord, w, nowS + 2)).generation;
      expect(first).toHaveProperty('holdOff');
      expect(second).toEqual(first);
    });
  });
});

/** The end and the mode the fixture's pass puts on every frame: its continuity row is not armed, so the pass is in shadow. */
const expectSampled = (s: FleetSession | undefined): void => {
  expect(s).toBeDefined();
  const g = sessionGenerationOf(s!);
  expect(g.kind).toBe('live');
  if (g.kind !== 'live') return;
  expect(g.holdOff).toEqual({ until: NOW + 30_000 + HOLD_OFF_MS });
  expect(g.lane).toBe('shadow');
};

/** The first `fleet` frame a new `/ws/fleet` client is sent. */
const firstFleetFrame = (port: number): Promise<FleetSession[]> => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/fleet`);
  const t = setTimeout(() => { ws.close(); reject(new Error('no fleet frame')); }, 10_000);
  ws.on('error', (e) => { clearTimeout(t); reject(e); });
  ws.on('message', (d) => {
    const m = JSON.parse(String(d)) as { type?: string; sessions?: FleetSession[] };
    if (m.type !== 'fleet') return;
    clearTimeout(t);
    ws.close();
    resolve(m.sessions ?? []);
  });
});

describe('every delivery path passes the lane\'s sample (review 6537 M1)', { timeout: 60_000 }, () => {
  it('the watcher\'s own frame carries the end and the mode', async () => {
    await withHoldOff(async ({ w }) => {
      await w.tick();
      const fleet = w.currentFleet();
      expect(fleet).not.toBeNull();
      expectSampled(fleet!.find((s) => s.id === ID));
    });
  });

  it('GET /api/fleet carries them', async () => {
    await withHoldOff(async ({ w, deps, bus }) => {
      const app = await buildServer(deps, bus, w);
      try {
        const res = await app.inject({ method: 'GET', url: '/api/fleet' });
        expect(res.statusCode).toBe(200);
        expectSampled((res.json() as { sessions: FleetSession[] }).sessions.find((s) => s.id === ID));
      } finally {
        await app.close();
      }
    });
  });

  it('the cold /ws/fleet frame, assembled before the watcher\'s first broadcast, carries them', async () => {
    await withHoldOff(async ({ w, deps, bus }) => {
      expect(w.currentFleet()).toBeNull();
      const app = await buildServer(deps, bus, w);
      try {
        await app.listen({ host: '127.0.0.1', port: 0 });
        const addr = app.server.address();
        const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
        expectSampled((await firstFleetFrame(port)).find((s) => s.id === ID));
      } finally {
        await app.close();
      }
    });
  });
});

describe('an armed continuity row samples a live pass (review 6537 M2)', { timeout: 60_000 }, () => {
  it('the sample reads live, and the frame says the lane is live', async () => {
    await withHoldOff(async ({ w, coord, home, nextLanePeriod }) => {
      coord.setLaneArm(CONTINUITY_LANE, 'live', NOW);
      nextLanePeriod();
      await w.sweepGenerations([], NOW + FRACTION_MS);
      expect(w.currentGenerationLane()?.live).toBe(true);
      const g = sessionGenerationOf(rowOf(await assemble(home, coord, w, Math.floor((NOW + FRACTION_MS) / 1000))));
      expect(g.kind === 'live' ? g.lane : null).toBe('live');
    });
  });
});

// @promise OVD-S263
it.fails('a restart that falls due in the middle of a reply happens once, after that reply ends, and records no failure', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const clock = Date.now; let now = NOW; Date.now = () => now; const heard: string[] = []; const spoke = console.warn; console.warn = (...line: unknown[]) => { heard.push(line.map(String).join(' ')); };
    const OLD = 'a'.repeat(36);
    /** One coordinator on a fixture home, behind the real watcher, host adapter, mail gate and doors. Only the pane and ccd are played. */
    const world = async (o: { was?: 'verified' | 'not verified' | 'failed'; word?: 'marker' | 'busy'; detail?: string; soft?: boolean }) => {
      const home = mkTmp('ccrc-busy-restart-'); const reg = path.join(home, '.cc-sessions'); const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db'))); const t0 = now; const token = 'f'.repeat(64);
      const s = { uuid: OLD, box: '', ctx: 20_000, started: t0 - 3_600_000, since: t0 - 600_000, until: 0, hidden: false, after: 0, n: 0, read: 0, right: o.was !== 'failed' };
      const typed: { text: string; at: number; inReply: boolean }[] = []; const asked: number[] = []; const restarted: number[] = []; const taken: number[] = [];
      const replying = (): boolean => now < s.until;
      const file = (name: string, value: unknown): void => { const at = path.join(home, name); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value)); };
      const row = (id: string, uuid: string): void => { for (const [k, v] of [['wrapper', 'claude'], ['project', 'demo'], ['workdir', '/w/demo'], ['uuid', uuid], ['started', '1']] as const) file(`.cc-sessions/${id}.${k}`, v); };
      const mail = (): number => coord.queueDelivery(coord.insertMail({ fromId: 'demo-peer', fromUuid: 'c'.repeat(36), toId: ID, runId: null, kind: 'finding', subject: 'hi', body: 'held words', artifacts: [] }).id, ID, 'held words').id;
      /** What the hook and Claude Code leave on disk: a reply reads working and busy, unless the server's reads are behind (`hidden`). */
      const write = (): void => {
        const busy = replying() && !s.hidden; const at = busy ? now - 1_000 : replying() ? s.since : Math.max(s.until, s.since);
        row(ID, s.uuid);
        file(`.cc-sessions/${ID}.hookstate.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, pid: 4242, event: null, updatedAt: at, ask: null, subagents: [] });
        file('.claude/sessions/4242.json', { pid: 4242, sessionId: s.uuid, cwd: '/w/demo', name: null, nameSource: null, status: busy ? 'busy' : 'idle', statusUpdatedAt: at, startedAt: s.started, version: '2.1.220' });
        file(`.cc-sessions/${ID}.turn.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, event: busy ? 'UserPromptSubmit' : 'Stop', at, turnAt: s.started,
          stopAt: busy ? null : at, restartAt: null, bg: 0, bgKinds: '', bgIds: '', err: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 });
        file(`.cc-sessions/usage/${ID}.json`, { ts: Math.floor(now / 1000), uuid: s.uuid, model: 'claude-opus-5-5', ctxTokens: s.ctx, ctxWindow: 1_000_000, ctxPct: 1, effort: 'high', cost: 1 });
      };
      const pane = async (_cmd: string, args: readonly string[]) => {
        const ok = (stdout = '') => ({ ran: true as const, code: 0, stdout, stderr: '' });
        if (args[0] === 'has-session') return ok();
        if (args[0] === 'list-panes') return ok('4242\n');
        if (args[0] === 'capture-pane') return ok([replying() ? '✻ Working… (12s · esc to interrupt)' : 'earlier turn', '─'.repeat(60), `❯ ${s.box}`, '─'.repeat(60), '  ⏵⏵ bypass permissions on', ''].join('\n'));
        if (args[0] !== 'send-keys') return { ...ok(), code: 1 };
        if (args[3] === '-l') s.box += args[5]!;
        else if (args[3] === 'C-u') s.box = '';
        else if (args[3] === 'Enter' && s.box !== '') { typed.push({ text: s.box, at: now, inReply: replying() }); s.box = ''; }
        return ok();
      };
      const started = (): void => {
        const r = coord.insertStart({ sessionId: ID, reportId: `start-${s.n}`, uuid: s.uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: now, receivedAt: now });
        must(r.ok, 'a start is recorded');
      };
      /** ccd's fresh restart: exit 3 with its own line while the session is busy, else the old conversation ends and a new one starts. */
      const refusal = o.word === 'busy' ? `busy — ${o.detail ?? 'mid-turn'}` : 'marker — the turn marker reads working, not done';
      const answers: string[] = [];
      const runCcd = async (argv: readonly string[]) => {
        const say = (exitCode: number, stderr = '') => ({ ran: true as const, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
        if (argv[0] !== 'hibernate' || !argv.includes('--fresh')) return say(0);
        asked.push(now);
        const no = answers[0] ?? (replying() ? refusal : null);
        // ccd reads the marker file and then answers, so the file already says what the answer does. The server's reads are behind again from the next pass.
        if (no === refusal && refusal.startsWith('marker')) { const behind = s.hidden; s.hidden = false; write(); s.hidden = behind; }
        if (no !== null) return say(3, `ccd: session-busy: ${no}; nothing was touched\n`);
        restarted.push(now); s.n += 1; s.uuid = `${String(s.n).repeat(8)}-1111-4111-8111-111111111111`; s.ctx = 20_000; s.started = now; s.since = now; s.until = now + s.after;
        write(); started();
        return say(0);
      };
      const base = testDeps(home, pane);
      const deps = { ...base, coord, monotonicMs: () => now, runCcd, mailToken: token, time: { ...base.time, clock: { wall: () => now, mono: () => now - t0 } },
        fleetState: { connected: true, downSince: null, ccdVerbs: ['hibernate', 'hibernate-fresh', 'actor-flags-v1'], rosterFp: null, build: null } } as never;
      const boot = async () => { const w = new FleetWatcher(deps, new Bus(), 2000); return { w, app: await buildServer(deps, new Bus(), w) }; };
      write(); let server = await boot(); await server.w.tick();
      const get = async (url: string) => (await server.app.inject({ method: 'GET', url, headers: { 'x-ccrc-mail-token': token } })).json() as Record<string, unknown>;
      const post = async (url: string, payload: Record<string, unknown>) => (await server.app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': token }, payload: { byId: ID, byUuid: s.uuid, ...payload } })).json() as Record<string, unknown>;
      const card = async (): Promise<string> => {
        let text = ''; let hash = ''; let pages = 1;
        for (let page = 1; page <= pages; page += 1) {
          const b = await get(`/api/sessions/${ID}/card?byId=${ID}&byUuid=${s.uuid}&page=${page}${hash === '' ? '' : `&hash=${hash}`}`);
          pages = Number(b.pages); hash = String(b.hash); text += String(b.text);
        }
        return text;
      };
      /** The session, when it is not replying, does what the prompts it took ask: reads its card, answers its probes, takes its mail. */
      const act = async (): Promise<void> => {
        if (replying()) return;
        for (; s.read < typed.length; s.read += 1) {
          const t = typed[s.read]!;
          if (t.inReply) continue;
          if (t.text.includes('card')) await card();
          else for (const { deliveryId: d } of coord.outstandingMailFor(ID)) { taken.push(d); await post(`/api/mail/${d}/ack`, { fromId: ID, fromUuid: s.uuid }); }
        }
        const round = coord.openProbeRound(ID);
        if (round.ok && round.rows.length > 0) await post(`/api/sessions/${ID}/probe`, { roundId: round.rows[0]!.roundId, answers: round.rows.map((q) => ({ id: q.qid, answer: s.right ? q.expected : 'no such answer' })) });
      };
      const pass = async (ms: number): Promise<void> => { now += ms; write(); await server.w.tick(); await server.w.inFlight('generations'); await server.w.inFlight('mail'); await act(); };
      const go = async (ms: number, step = 30_000): Promise<void> => { for (let left = ms; left > 0; left -= step) await pass(Math.min(left, step)); };
      const until = async (what: string, is: () => Promise<boolean> | boolean, step = 30_000): Promise<void> => { let left = 40; for (; left > 0 && !(await is()); left -= 1) await pass(step); must(left > 0, `${o.was ?? 'verified'}: ${what}`); };
      const shown = async () => { write(); await server.w.tick(); const g = ((await get('/api/fleet')).sessions as { id: string; generation: Record<string, unknown> }[]).find((r) => r.id === ID)?.generation ?? {}; return { n: g.n, phase: g.phase ?? 'at rest', check: (g.notVerified as { why: string } | undefined)?.why ?? 'none owed' }; };
      const restart = async (): Promise<void> => { await server.app.close(); await quietWatcher(server.w); server = await boot(); };
      const open = (wave: number): number => { const r = coord.openRun({ program: 'prog-a', title: 'P', project: 'demo', wave, waveOf: 3, claimedBy: ID } as never); must('id' in r, `run ${wave} opens`); return (r as { id: number }).id; };
      let run = open(1);
      if (o.soft === true) { coord.closeRun({ runId: run, finalState: 'failed', causedBy: 'operator', handoffCommit: null, program: 'prog-a', viaClosing: false }); run = open(2); coord.setRenewalMode('on-schedule', now); }
      if (o.was !== 'not verified') for (const next of ['one', 'two', 'three']) { now += 1_000; coord.appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'the build', next: `act ${next}`, revises: null, closes: false, at: now } as never); }
      // A session that began while renewal was off was never checked live, so it runs and is not verified.
      write(); if (o.was !== 'not verified') coord.setLaneArm(CONTINUITY_LANE, 'live', now); started();
      if (o.was === 'not verified') { await go(60_000); coord.setLaneArm(CONTINUITY_LANE, 'live', now); }
      await until('the first check ends', async () => { const g = await shown(); return g.n === 1 && g.phase !== 'renewing'; }); await go(60_000);
      const was = await shown();
      must((o.was === 'failed') === (was.phase === 'degraded') && (o.was === 'not verified') === (was.check !== 'none owed'), `${o.was ?? 'verified'}: the session begins so, not ${JSON.stringify(was)}`);
      /** Its renewal falls due while it looks idle, and its reply begins at once: ccd is the first to see it, and refuses. */
      const refusedFirst = async (): Promise<number> => {
        s.ctx = 900_000; await until('it is renewing', async () => (await shown()).phase === 'renewing');
        const held = mail(); s.since = now - 600_000; s.hidden = true; s.until = now + 86_400_000;
        await until('ccd is asked', () => asked.length > 0); return held;
      };
      /** A soft renewal, up to the pass that asks for its handover note. */
      const askedForNote = async (): Promise<void> => {
        s.ctx = 100_000; await until('it is due', async () => (await shown()).phase === 'renewing', 60_000);
        await until('the handover is asked for', () => coord.outstandingMailFor(ID).some((m) => m.subject === 'handover'));
      };
      return { was, run, refusedFirst, askedForNote, home, io: base.io, file, row, mail, s, coord, typed, asked, restarted, taken, answers, replying, pass, go, until, shown, restart, get, post, card, act, write, close: async () => { await server.app.close(); await quietWatcher(server.w); coord.db.close(); } };
    };
    const read: string[][] = []; const want: string[][] = []; let done = false;
    try {
      // An idle session is restarted at its handover deadline, not a millisecond before it.
      for (const [ms, calls] of [[179_999, 0], [180_000, 1], [180_001, 1]] as const) {
        const x = await world({ soft: true }); await x.askedForNote(); await x.go(120_000); await x.pass(ms - 120_000);
        read.push(['an idle session asked for its note', `${ms} ms on`, `${x.asked.length} restart calls`]); want.push(['an idle session asked for its note', `${ms} ms on`, `${calls} restart calls`]);
        await x.close();
      }
      // In the last case the server restarts in the wait, and the new one still owes the restart when the reply ends.
      // `busy` waits whatever its detail: ccd says it for a pane it cannot read and for an open dialog too, in the words below.
      for (const [name, word, how, detail] of [
        ['ccd refuses with the turn marker, then the server sees the reply', 'marker', 'seen', undefined], ['ccd refuses with the turn marker, and the server reads idle all along', 'marker', 'hidden', undefined],
        ['ccd cannot read the pane, and the server reads idle all along', 'busy', 'hidden', 'pane-unreadable: tmux capture-pane rc=1'],
        ['ccd sees a dialog open, and the server reads idle all along', 'busy', 'hidden', 'no-box: no input box on screen, a dialog is open'], ['the handover deadline passes in the reply', 'marker', 'deadline', undefined],
        ['the server restarts in the wait, and then the reply ends', 'busy', 'restart', undefined],
      ] as const) {
        const x = await world({ word, detail, soft: how === 'deadline' });
        let t = 0;
        if (how === 'deadline') { await x.askedForNote(); t = now; await x.go(60_000); x.s.until = now + 220_000; } else { await x.refusedFirst(); x.s.hidden = how === 'hidden'; x.s.until = now + 190_000; }
        const end = x.s.until; if (how === 'restart') { await x.go(60_000); await x.restart(); } await x.go(480_000);
        // After ccd's first refusal the server does not ask again while it reads the session as busy itself. Where it reads idle it may. The first call is not held
        // back: at the handover deadline it is made in a reply the server can see.
        must(how !== 'seen' || x.asked.slice(1).every((t) => t >= end), `${name}: no second call while the server sees the reply, not ${x.asked.map((t) => t - end).join(', ')} ms from its end`);
        must(how !== 'deadline' || (x.asked[0] === t + 180_000 && x.asked.slice(1).every((at) => at >= t + 280_000)),
          `${name}: the first call at 180000 ms, in the reply, and none after it before 280000 ms, not at ${x.asked.map((at) => at - t).join(', ')} ms`);
        const at = x.restarted[0]; const g = await x.shown();
        read.push([name, `restarted ${x.restarted.length} times`, at === undefined ? 'never' : at < end ? 'in the reply' : at <= end + 60_000 ? 'as the reply ended' : 'later',
          `${g.phase}, ${g.check}`, `${((await x.get('/api/waiting')).waiting as { items: unknown[] }).items.length} items`]);
        want.push([name, 'restarted 1 times', 'as the reply ended', 'at rest, none owed', '0 items']);
        await x.close();
      }
      must(!heard.some((l) => l.includes('degraded (')), 'no renewal here is told as failed');
      done = true;
    } finally { console.warn = spoke; Date.now = clock; must(done, 'every arm ran'); }
    expect(read).toEqual(want);
}, 180_000);

// @promise OVD-S264
it.fails('a session still busy 10 minutes after a refused restart stops renewing, unchanged, its held messages delivered once', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const clock = Date.now; let now = NOW; Date.now = () => now; const heard: string[] = []; const spoke = console.warn; console.warn = (...line: unknown[]) => { heard.push(line.map(String).join(' ')); };
    const OLD = 'a'.repeat(36);
    /** One coordinator on a fixture home, behind the real watcher, host adapter, mail gate and doors. Only the pane and ccd are played. */
    const world = async (o: { was?: 'verified' | 'not verified' | 'failed'; word?: 'marker' | 'busy'; detail?: string; soft?: boolean }) => {
      const home = mkTmp('ccrc-busy-restart-'); const reg = path.join(home, '.cc-sessions'); const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db'))); const t0 = now; const token = 'f'.repeat(64);
      const s = { uuid: OLD, box: '', ctx: 20_000, started: t0 - 3_600_000, since: t0 - 600_000, until: 0, hidden: false, began: 0, after: 0, n: 0, read: 0, right: o.was !== 'failed', marker: '', gone: false };
      const typed: { text: string; at: number; inReply: boolean }[] = []; const asked: number[] = []; const restarted: number[] = []; const taken: number[] = [];
      const replying = (): boolean => now < s.until;
      const file = (name: string, value: unknown): void => { const at = path.join(home, name); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value)); };
      const row = (id: string, uuid: string): void => { for (const [k, v] of [['wrapper', 'claude'], ['project', 'demo'], ['workdir', '/w/demo'], ['uuid', uuid], ['started', '1']] as const) file(`.cc-sessions/${id}.${k}`, v); };
      const mail = (): number => coord.queueDelivery(coord.insertMail({ fromId: 'demo-peer', fromUuid: 'c'.repeat(36), toId: ID, runId: null, kind: 'finding', subject: 'hi', body: 'held words', artifacts: [] }).id, ID, 'held words').id;
      /** What the hook and Claude Code leave on disk: a reply reads working and busy, unless the server's reads are behind (`hidden`). */
      const write = (): void => {
        const busy = replying() && !s.hidden; const at = busy ? now - 1_000 : replying() ? s.since : Math.max(s.until, s.since);
        row(ID, s.uuid);
        file(`.cc-sessions/${ID}.hookstate.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, pid: 4242, event: null, updatedAt: at, ask: null, subagents: [] });
        file('.claude/sessions/4242.json', { pid: 4242, sessionId: s.uuid, cwd: '/w/demo', name: null, nameSource: null, status: busy ? 'busy' : 'idle', statusUpdatedAt: at, startedAt: s.started, version: '2.1.220' });
        const failed = !busy && s.marker === 'failed';
        file(`.cc-sessions/${ID}.turn.json`, !busy && s.marker === 'unreadable' ? '{"v":1,"sta' : { v: 1, state: busy ? 'working' : failed ? 'failed' : 'done', sessionId: s.uuid, event: busy ? 'UserPromptSubmit' : failed ? 'StopFailure' : 'Stop', at, turnAt: replying() && s.hidden ? s.started : Math.max(s.started, s.began),
          stopAt: busy ? null : at, restartAt: null, bg: 0, bgKinds: '', bgIds: '', err: failed ? 'invalid_request' : null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 });
        file(`.cc-sessions/usage/${ID}.json`, { ts: Math.floor(now / 1000), uuid: s.uuid, model: 'claude-opus-5-5', ctxTokens: s.ctx, ctxWindow: 1_000_000, ctxPct: 1, effort: 'high', cost: 1 });
      };
      const pane = async (_cmd: string, args: readonly string[]) => {
        const ok = (stdout = '') => ({ ran: true as const, code: 0, stdout, stderr: '' });
        if (args[0] === 'has-session') return ok();
        if (args[0] === 'list-panes') return ok('4242\n');
        if (args[0] === 'capture-pane') return ok([replying() ? '✻ Working… (12s · esc to interrupt)' : 'earlier turn', '─'.repeat(60), `❯ ${s.box}`, '─'.repeat(60), '  ⏵⏵ bypass permissions on', ''].join('\n'));
        if (args[0] !== 'send-keys') return { ...ok(), code: 1 };
        if (args[3] === '-l') s.box += args[5]!;
        else if (args[3] === 'C-u') s.box = '';
        else if (args[3] === 'Enter' && s.box !== '') { typed.push({ text: s.box, at: now, inReply: replying() }); s.box = ''; }
        return ok();
      };
      const started = (): void => {
        const r = coord.insertStart({ sessionId: ID, reportId: `start-${s.n}`, uuid: s.uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: now, receivedAt: now });
        must(r.ok, 'a start is recorded');
      };
      /** ccd's fresh restart: exit 3 with its own line while the session is busy, else the old conversation ends and a new one starts. */
      const refusal = o.word === 'busy' ? `busy — ${o.detail ?? 'mid-turn'}` : 'marker — the turn marker reads working, not done';
      const answers: string[] = [];
      const runCcd = async (argv: readonly string[]) => {
        const say = (exitCode: number, stderr = '') => ({ ran: true as const, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
        if (argv[0] !== 'hibernate' || !argv.includes('--fresh')) return say(0);
        asked.push(now);
        const no = answers[0] ?? (replying() ? refusal : null);
        // ccd reads the marker file and then answers, so the file already says what the answer does. The server's reads are behind again from the next pass.
        if (no === refusal && refusal.startsWith('marker')) { const behind = s.hidden; s.hidden = false; write(); s.hidden = behind; }
        if (answers[0] !== undefined && s.marker === '') { lasts(answers[0], s.gone); write(); }
        if (no !== null) return say(3, `ccd: session-busy: ${no}; nothing was touched\n`);
        restarted.push(now); s.n += 1; s.uuid = `${String(s.n).repeat(8)}-1111-4111-8111-111111111111`; s.ctx = 20_000; s.started = now; s.since = now; s.until = now + s.after;
        write(); started();
        return say(0);
      };
      const base = testDeps(home, pane);
      // A marker file that is gone (`gone`): the server's one read of it goes to a path where nothing is, so the real adapter answers that it is absent.
      const io = { ...base.io, readFileMeasured: (at: string, ...rest: [number?, AbortSignal?]) => base.io.readFileMeasured(s.marker === 'gone' && at.endsWith(`${ID}.turn.json`) ? `${at}.gone` : at, ...rest) };
      const deps = { ...base, io, coord, monotonicMs: () => now, runCcd, mailToken: token, time: { ...base.time, clock: { wall: () => now, mono: () => now - t0 } },
        fleetState: { connected: true, downSince: null, ccdVerbs: ['hibernate', 'hibernate-fresh', 'actor-flags-v1'], rosterFp: null, build: null } } as never;
      const boot = async () => { const w = new FleetWatcher(deps, new Bus(), 2000); return { w, app: await buildServer(deps, new Bus(), w) }; };
      write(); let server = await boot(); await server.w.tick();
      const get = async (url: string) => (await server.app.inject({ method: 'GET', url, headers: { 'x-ccrc-mail-token': token } })).json() as Record<string, unknown>;
      const post = async (url: string, payload: Record<string, unknown>) => (await server.app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': token }, payload: { byId: ID, byUuid: s.uuid, ...payload } })).json() as Record<string, unknown>;
      const card = async (): Promise<string> => {
        let text = ''; let hash = ''; let pages = 1;
        for (let page = 1; page <= pages; page += 1) {
          const b = await get(`/api/sessions/${ID}/card?byId=${ID}&byUuid=${s.uuid}&page=${page}${hash === '' ? '' : `&hash=${hash}`}`);
          pages = Number(b.pages); hash = String(b.hash); text += String(b.text);
        }
        return text;
      };
      /** The session, when it is not replying, does what the prompts it took ask: reads its card, answers its probes, takes its mail. */
      const act = async (): Promise<void> => {
        if (replying()) return;
        for (; s.read < typed.length; s.read += 1) {
          const t = typed[s.read]!;
          if (t.inReply) continue;
          if (t.text.includes('card')) await card();
          else for (const { deliveryId: d } of coord.outstandingMailFor(ID)) { taken.push(d); await post(`/api/mail/${d}/ack`, { fromId: ID, fromUuid: s.uuid }); }
        }
        const round = coord.openProbeRound(ID);
        if (round.ok && round.rows.length > 0) await post(`/api/sessions/${ID}/probe`, { roundId: round.rows[0]!.roundId, answers: round.rows.map((q) => ({ id: q.qid, answer: s.right ? q.expected : 'no such answer' })) });
      };
      const pass = async (ms: number): Promise<void> => { now += ms; write(); await server.w.tick(); await server.w.inFlight('generations'); await server.w.inFlight('mail'); await act(); };
      const go = async (ms: number, step = 30_000): Promise<void> => { for (let left = ms; left > 0; left -= step) await pass(Math.min(left, step)); };
      const until = async (what: string, is: () => Promise<boolean> | boolean, step = 30_000): Promise<void> => { let left = 40; for (; left > 0 && !(await is()); left -= 1) await pass(step); must(left > 0, `${o.was ?? 'verified'}: ${what}`); };
      const shown = async () => { write(); await server.w.tick(); const g = ((await get('/api/fleet')).sessions as { id: string; generation: Record<string, unknown> }[]).find((r) => r.id === ID)?.generation ?? {}; return { n: g.n, phase: g.phase ?? 'at rest', check: (g.notVerified as { why: string } | undefined)?.why ?? 'none owed' }; };
      const restart = async (): Promise<void> => { await server.app.close(); await quietWatcher(server.w); server = await boot(); };
      const open = (wave: number): number => { const r = coord.openRun({ program: 'prog-a', title: 'P', project: 'demo', wave, waveOf: 3, claimedBy: ID } as never); must('id' in r, `run ${wave} opens`); return (r as { id: number }).id; };
      let run = open(1);
      if (o.soft === true) { coord.closeRun({ runId: run, finalState: 'failed', causedBy: 'operator', handoffCommit: null, program: 'prog-a', viaClosing: false }); run = open(2); coord.setRenewalMode('on-schedule', now); }
      if (o.was !== 'not verified') for (const next of ['one', 'two', 'three']) { now += 1_000; coord.appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'the build', next: `act ${next}`, revises: null, closes: false, at: now } as never); }
      // A session that began while renewal was off was never checked live, so it runs and is not verified.
      write(); if (o.was !== 'not verified') coord.setLaneArm(CONTINUITY_LANE, 'live', now); started();
      if (o.was === 'not verified') { await go(60_000); coord.setLaneArm(CONTINUITY_LANE, 'live', now); }
      await until('the first check ends', async () => { const g = await shown(); return g.n === 1 && g.phase !== 'renewing'; }); await go(60_000);
      const was = await shown();
      must((o.was === 'failed') === (was.phase === 'degraded') && (o.was === 'not verified') === (was.check !== 'none owed'), `${o.was ?? 'verified'}: the session begins so, not ${JSON.stringify(was)}`);
      /** Its renewal falls due while it looks idle, and its reply begins at once: ccd is the first to see it, and refuses. */
      const refusedFirst = async (): Promise<number> => {
        s.ctx = 900_000; await until('it is renewing', async () => (await shown()).phase === 'renewing');
        const held = mail(); s.since = now - 600_000; s.hidden = true; s.until = now + 86_400_000;
        await until('ccd is asked', () => asked.length > 0); return held;
      };
      /** A soft renewal, up to the pass that asks for its handover note. */
      const askedForNote = async (): Promise<void> => {
        s.ctx = 100_000; await until('it is due', async () => (await shown()).phase === 'renewing', 60_000);
        await until('the handover is asked for', () => coord.outstandingMailFor(ID).some((m) => m.subject === 'handover'));
      };
      /** From here ccd refuses with `line`, for good, and what it says is so: the marker reads that way, or the session's row holds the file ccd names. */
      const lasts = (line: string, gone = false): void => {
        answers[0] = line; s.marker = gone ? 'gone' : line.includes('reads failed') ? 'failed' : line.includes('nothing readable') ? 'unreadable' : '';
        if (line.startsWith('opted-out')) file(`.cc-sessions/${ID}.no-roll`, ''); if (line.startsWith('held')) file(`.cc-sessions/${ID}.hold`, `program:prog-a wave:1 run:${run}`);
      };
      return { was, run, refusedFirst, askedForNote, lasts, home, io: base.io, file, row, mail, s, coord, typed, asked, restarted, taken, answers, replying, pass, go, until, shown, restart, get, post, card, act, write, close: async () => { await server.app.close(); await quietWatcher(server.w); coord.db.close(); } };
    };
    const read: string[][] = []; const want: string[][] = []; let done = false;
    try {
      // The controls: a refusal that lasts ends the renewal at once and is not tried again inside the wait. ccd is the first to see it: the server read an idle session just before.
      // ccd says the same of a marker file that is gone as of one it cannot read, and the server tells them apart, so both are played, here and after a wait.
      const lasting = ['marker — the turn marker reads nothing readable, not done', 'marker — the turn marker reads failed, not done', `opted-out — ${ID} carries a no-roll marker`, `held — ${ID} is held: a program has declared it is mid-flight here`];
      const plays = [...lasting.map((l) => [l, false] as const), [lasting[0]!, true] as const];
      for (const [line, gone] of plays) {
        const name = `${line}${gone ? ', the marker file gone' : ''}`; const x = await world({}); x.answers.push(line); x.s.gone = gone; x.s.ctx = 900_000;
        await x.until('it is renewing', async () => (await x.shown()).phase === 'renewing'); const held = x.mail();
        await x.until('ccd is asked', () => x.asked.length > 0);
        must(JSON.stringify(await x.shown()) === JSON.stringify(x.was), `${name}: the renewal ends at once, not ${JSON.stringify(await x.shown())}`);
        await x.go(540_000, 60_000); must(x.asked.length === 1 && x.taken.filter((d) => d === held).length === 1, `${name}: one call, and the held message once`);
        await x.close();
      }
      // The server looks every 30 seconds, so one arm has its last look a millisecond short of the limit, and the others look at the limit exactly: it has passed then,
      // for a session that is still busy and for one whose reply ends at that very moment. In the last arm the server restarts just before the limit and first looks
      // 30 seconds after it, and stops then.
      for (const [was, word, restart, how] of [['verified', 'marker', false, 'short'], ['verified', 'marker', false, 'idle'], ['not verified', 'busy', false, 'busy'], ['failed', 'marker', false, 'busy'], ['verified', 'busy', true, 'busy'],
        ['verified', 'busy', true, 'visible'], ['verified', 'busy', false, 'again'], ['verified', 'marker', false, 'again'], ['verified', 'busy', true, 'late']] as const) {
        const name = `${was}, refused ${word}${restart ? ', the server restarted in the wait' : ''}${how === 'visible' ? ' with the reply in its sight' : ''}${how === 'idle' ? ', idle as the limit passes' : ''}${how === 'again' ? ', then by a second reply that began a second after the first ended' : ''}${how === 'late' ? ' and again as the limit passes' : ''}`;
        // A log line's form: the fixture's own path, which says busy, taken out, and its numbers put aside.
        const x = await world({ was, word }); const form = (l: string): string => l.split(x.home).join('').replace(/\d+/g, '#'); const heardBefore = heard.length;
        // What the session has on record as a failed renewal: its stays in `degraded` that no check has cleared, and the mail that tells it of one.
        const failures = (): string => { const r = x.coord.degradeStaysOf(ID); return `${r.ok ? r.rows.length : r.detail} failures, ${x.coord.outstandingMailFor(ID).filter((m) => m.subject.includes('degraded')).length} told`; }; const had = failures();
        const held = await x.refusedFirst(); const from = x.asked[0]!; const before = x.typed.length;
        // Where the server reads idle for the first five minutes, ccd may refuse again and again: the limit still runs from the first time. Across a server
        // restart it reads idle for a minute longer, so the new server is refused as well, and that refusal is not the first.
        // In the `visible` arm it sees the reply all along, so the new server does not ask at all, and the limit runs on what the old one left.
        // `again`: seven minutes in, the first reply ends and a second begins a second later. For one look the server still reads the first one's end, then the
        // second one's own start. The limit still runs from ccd's first refusal.
        x.s.hidden = was === 'failed' || (restart && how !== 'visible'); await x.go(300_000, 60_000); if (restart) await x.restart(); else x.s.hidden = false;
        await x.pass(60_000); if (how === 'again') Object.assign(x.s, { hidden: true, since: now + 58_000, began: now + 59_000 }); await x.pass(60_000); x.s.hidden = false; await x.go(120_000, 60_000); if (how === 'short') await x.pass(59_999);
        must(now === from + (how === 'short' ? 599_999 : 540_000), 'the last pass before the limit');
        read.push([name, 'just before', (await x.shown()).phase as string, `${x.typed.length - before} typed`, how === 'visible' ? `${x.asked.length} calls in all` : 'calls not counted', failures()]);
        want.push([name, 'just before', 'renewing', '0 typed', how === 'visible' ? '1 calls in all' : 'calls not counted', had]);
        const lines = heard.length; const known = heard.slice(heardBefore).map(form); const calls = x.asked.length; if (how === 'idle') x.s.until = from + 600_000;
        if (how === 'late') await x.restart(); await x.pass(how === 'short' ? 30_001 : how === 'late' ? 90_000 : 60_000); const stopped = now; must(how === 'short' || stopped === from + (how === 'late' ? 630_000 : 600_000), 'a pass at the limit exactly, or 30 seconds after it');
        read.push([name, 'just after', JSON.stringify(await x.shown()), heard.slice(lines).some((l) => l.includes(ID) && form(l).includes('busy') && !known.includes(form(l)) && !/try \d+: refused/.test(l)) ? 'the reason: busy' : 'no reason', failures()]);
        want.push([name, 'just after', JSON.stringify(x.was), 'the reason: busy', had]);
        if (how !== 'idle') x.s.until = now + 10_000; await x.go(stopped + 570_000 - now);
        read.push([name, 'its held message', `${x.taken.filter((d) => d === held).length} taken`, `${x.typed.length - before} typed`, `${x.asked.length - calls} calls in the pause`]);
        want.push([name, 'its held message', '1 taken', '1 typed', '0 calls in the pause']);
        await x.go(150_000); read.push([name, 'after the pause', `${x.restarted.length} restarts`]); want.push([name, 'after the pause', '1 restarts']);
        await x.close();
      }
      // A refusal that lasts ends a wait that has begun, too: the reply that kept ccd busy ends, and what ccd says next is true on disk as well.
      // A server that reads that for itself may end the wait without asking again, and one that asks once a minute has asked by then.
      for (const [line, gone] of plays) {
        const name = `refused busy, then ${line}${gone ? ', the marker file gone' : ''}`; const x = await world({}); const held = await x.refusedFirst(); const calls = x.asked.length;
        x.lasts(line, gone); x.s.until = now; await x.go(90_000); const more = x.asked.length - calls;
        read.push([name, '90 seconds later', JSON.stringify(await x.shown()), more > 1 ? `${more} further calls` : 'at most 1 further call', `${x.taken.filter((d) => d === held).length} taken`]);
        want.push([name, '90 seconds later', JSON.stringify(x.was), 'at most 1 further call', '1 taken']);
        await x.close();
      }
      // The 10 minutes start afresh for each renewal: the reply outlasts the stop and the pause, and the next renewal, refused in its turn, waits as long as the first did.
      {
        const name = 'one reply through two renewals'; const x = await world({}); await x.refusedFirst(); await x.go(600_000); const calls = x.asked.length;
        await x.until('ccd is asked again after the pause', () => x.asked.length > calls); const next = x.asked[calls]!;
        await x.go(next + 570_000 - now); read.push([name, '570 s after the next refusal', (await x.shown()).phase as string, `${x.restarted.length} restarts`]); want.push([name, '570 s after the next refusal', 'renewing', '0 restarts']);
        await x.go(next + 600_000 - now); read.push([name, '600 s after the next refusal', (await x.shown()).phase as string, `${x.restarted.length} restarts`]); want.push([name, '600 s after the next refusal', 'at rest', '0 restarts']);
        await x.close();
      }
      // They start afresh after a wait that a lasting refusal ended, too: the pause passes, the session is busy again, and ccd refuses the next renewal.
      {
        const name = 'a renewal after a wait that a lasting refusal ended'; const x = await world({}); await x.refusedFirst();
        x.lasts(lasting[1]!); x.s.until = now; await x.go(90_000);
        x.answers.length = 0; x.s.marker = ''; x.s.hidden = true; x.s.until = now + 86_400_000; const calls = x.asked.length;
        await x.until('ccd is asked again after the pause', () => x.asked.length > calls); const next = x.asked[calls]!;
        await x.go(next + 570_000 - now); read.push([name, '570 s after its first refusal', (await x.shown()).phase as string, `${x.restarted.length} restarts`]); want.push([name, '570 s after its first refusal', 'renewing', '0 restarts']);
        await x.go(next + 600_000 - now); read.push([name, '600 s after its first refusal', (await x.shown()).phase as string, `${x.restarted.length} restarts`]); want.push([name, '600 s after its first refusal', 'at rest', '0 restarts']);
        await x.close();
      }
      done = true;
    } finally { console.warn = spoke; Date.now = clock; must(done, 'every arm ran'); }
    expect(read).toEqual(want);
}, 180_000);

// @promise OVD-S265
it.fails('the first prompt of a session still replying after its restart is sent once, after that reply ends', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const clock = Date.now; let now = NOW; Date.now = () => now; const heard: string[] = []; const spoke = console.warn; console.warn = (...line: unknown[]) => { heard.push(line.map(String).join(' ')); };
    const OLD = 'a'.repeat(36);
    /** One coordinator on a fixture home, behind the real watcher, host adapter, mail gate and doors. Only the pane and ccd are played. */
    const world = async (o: { was?: 'verified' | 'not verified' | 'failed'; word?: 'marker' | 'busy'; detail?: string; soft?: boolean }) => {
      const home = mkTmp('ccrc-busy-restart-'); const reg = path.join(home, '.cc-sessions'); const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db'))); const t0 = now; const token = 'f'.repeat(64);
      const s = { uuid: OLD, box: '', ctx: 20_000, started: t0 - 3_600_000, since: t0 - 600_000, until: 0, hidden: false, after: 0, n: 0, read: 0, right: o.was !== 'failed' };
      const typed: { text: string; at: number; inReply: boolean }[] = []; const asked: number[] = []; const restarted: number[] = []; const taken: number[] = [];
      const replying = (): boolean => now < s.until;
      const file = (name: string, value: unknown): void => { const at = path.join(home, name); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value)); };
      const row = (id: string, uuid: string): void => { for (const [k, v] of [['wrapper', 'claude'], ['project', 'demo'], ['workdir', '/w/demo'], ['uuid', uuid], ['started', '1']] as const) file(`.cc-sessions/${id}.${k}`, v); };
      const mail = (): number => coord.queueDelivery(coord.insertMail({ fromId: 'demo-peer', fromUuid: 'c'.repeat(36), toId: ID, runId: null, kind: 'finding', subject: 'hi', body: 'held words', artifacts: [] }).id, ID, 'held words').id;
      /** What the hook and Claude Code leave on disk: a reply reads working and busy, unless the server's reads are behind (`hidden`). */
      const write = (): void => {
        const busy = replying() && !s.hidden; const at = busy ? now - 1_000 : replying() ? s.since : Math.max(s.until, s.since);
        row(ID, s.uuid);
        file(`.cc-sessions/${ID}.hookstate.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, pid: 4242, event: null, updatedAt: at, ask: null, subagents: [] });
        file('.claude/sessions/4242.json', { pid: 4242, sessionId: s.uuid, cwd: '/w/demo', name: null, nameSource: null, status: busy ? 'busy' : 'idle', statusUpdatedAt: at, startedAt: s.started, version: '2.1.220' });
        file(`.cc-sessions/${ID}.turn.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, event: busy ? 'UserPromptSubmit' : 'Stop', at, turnAt: s.started,
          stopAt: busy ? null : at, restartAt: null, bg: 0, bgKinds: '', bgIds: '', err: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 });
        file(`.cc-sessions/usage/${ID}.json`, { ts: Math.floor(now / 1000), uuid: s.uuid, model: 'claude-opus-5-5', ctxTokens: s.ctx, ctxWindow: 1_000_000, ctxPct: 1, effort: 'high', cost: 1 });
      };
      const pane = async (_cmd: string, args: readonly string[]) => {
        const ok = (stdout = '') => ({ ran: true as const, code: 0, stdout, stderr: '' });
        if (args[0] === 'has-session') return ok();
        if (args[0] === 'list-panes') return ok('4242\n');
        if (args[0] === 'capture-pane') return ok([replying() ? '✻ Working… (12s · esc to interrupt)' : 'earlier turn', '─'.repeat(60), `❯ ${s.box}`, '─'.repeat(60), '  ⏵⏵ bypass permissions on', ''].join('\n'));
        if (args[0] !== 'send-keys') return { ...ok(), code: 1 };
        if (args[3] === '-l') s.box += args[5]!;
        else if (args[3] === 'C-u') s.box = '';
        else if (args[3] === 'Enter' && s.box !== '') { typed.push({ text: s.box, at: now, inReply: replying() }); s.box = ''; }
        return ok();
      };
      const started = (): void => {
        const r = coord.insertStart({ sessionId: ID, reportId: `start-${s.n}`, uuid: s.uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: now, receivedAt: now });
        must(r.ok, 'a start is recorded');
      };
      /** ccd's fresh restart: exit 3 with its own line while the session is busy, else the old conversation ends and a new one starts. */
      const refusal = o.word === 'busy' ? `busy — ${o.detail ?? 'mid-turn'}` : 'marker — the turn marker reads working, not done';
      const answers: string[] = [];
      const runCcd = async (argv: readonly string[]) => {
        const say = (exitCode: number, stderr = '') => ({ ran: true as const, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
        if (argv[0] !== 'hibernate' || !argv.includes('--fresh')) return say(0);
        asked.push(now);
        const no = answers[0] ?? (replying() ? refusal : null);
        if (no !== null) return say(3, `ccd: session-busy: ${no}; nothing was touched\n`);
        restarted.push(now); s.n += 1; s.uuid = `${String(s.n).repeat(8)}-1111-4111-8111-111111111111`; s.ctx = 20_000; s.started = now; s.since = now; s.until = now + s.after;
        write(); started();
        return say(0);
      };
      const base = testDeps(home, pane);
      const deps = { ...base, coord, monotonicMs: () => now, runCcd, mailToken: token, time: { ...base.time, clock: { wall: () => now, mono: () => now - t0 } },
        fleetState: { connected: true, downSince: null, ccdVerbs: ['hibernate', 'hibernate-fresh', 'actor-flags-v1'], rosterFp: null, build: null } } as never;
      const boot = async () => { const w = new FleetWatcher(deps, new Bus(), 2000); return { w, app: await buildServer(deps, new Bus(), w) }; };
      write(); let server = await boot(); await server.w.tick();
      const get = async (url: string) => (await server.app.inject({ method: 'GET', url, headers: { 'x-ccrc-mail-token': token } })).json() as Record<string, unknown>;
      const post = async (url: string, payload: Record<string, unknown>) => (await server.app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': token }, payload: { byId: ID, byUuid: s.uuid, ...payload } })).json() as Record<string, unknown>;
      const card = async (): Promise<string> => {
        let text = ''; let hash = ''; let pages = 1;
        for (let page = 1; page <= pages; page += 1) {
          const b = await get(`/api/sessions/${ID}/card?byId=${ID}&byUuid=${s.uuid}&page=${page}${hash === '' ? '' : `&hash=${hash}`}`);
          pages = Number(b.pages); hash = String(b.hash); text += String(b.text);
        }
        return text;
      };
      /** The session, when it is not replying, does what the prompts it took ask: reads its card, answers its probes, takes its mail. */
      const act = async (): Promise<void> => {
        if (replying()) return;
        for (; s.read < typed.length; s.read += 1) {
          const t = typed[s.read]!;
          if (t.inReply) continue;
          if (t.text.includes('card')) await card();
          else for (const { deliveryId: d } of coord.outstandingMailFor(ID)) { taken.push(d); await post(`/api/mail/${d}/ack`, { fromId: ID, fromUuid: s.uuid }); }
        }
        const round = coord.openProbeRound(ID);
        if (round.ok && round.rows.length > 0) await post(`/api/sessions/${ID}/probe`, { roundId: round.rows[0]!.roundId, answers: round.rows.map((q) => ({ id: q.qid, answer: s.right ? q.expected : 'no such answer' })) });
      };
      const pass = async (ms: number): Promise<void> => { now += ms; write(); await server.w.tick(); await server.w.inFlight('generations'); await server.w.inFlight('mail'); await act(); };
      const go = async (ms: number, step = 30_000): Promise<void> => { for (let left = ms; left > 0; left -= step) await pass(Math.min(left, step)); };
      const until = async (what: string, is: () => Promise<boolean> | boolean, step = 30_000): Promise<void> => { let left = 40; for (; left > 0 && !(await is()); left -= 1) await pass(step); must(left > 0, `${o.was ?? 'verified'}: ${what}`); };
      const shown = async () => { write(); await server.w.tick(); const g = ((await get('/api/fleet')).sessions as { id: string; generation: Record<string, unknown> }[]).find((r) => r.id === ID)?.generation ?? {}; return { n: g.n, phase: g.phase ?? 'at rest', check: (g.notVerified as { why: string } | undefined)?.why ?? 'none owed' }; };
      const restart = async (): Promise<void> => { await server.app.close(); await quietWatcher(server.w); server = await boot(); };
      const open = (wave: number): number => { const r = coord.openRun({ program: 'prog-a', title: 'P', project: 'demo', wave, waveOf: 3, claimedBy: ID } as never); must('id' in r, `run ${wave} opens`); return (r as { id: number }).id; };
      let run = open(1);
      if (o.soft === true) { coord.closeRun({ runId: run, finalState: 'failed', causedBy: 'operator', handoffCommit: null, program: 'prog-a', viaClosing: false }); run = open(2); coord.setRenewalMode('on-schedule', now); }
      if (o.was !== 'not verified') for (const next of ['one', 'two', 'three']) { now += 1_000; coord.appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'the build', next: `act ${next}`, revises: null, closes: false, at: now } as never); }
      // A session that began while renewal was off was never checked live, so it runs and is not verified.
      write(); if (o.was !== 'not verified') coord.setLaneArm(CONTINUITY_LANE, 'live', now); started();
      if (o.was === 'not verified') { await go(60_000); coord.setLaneArm(CONTINUITY_LANE, 'live', now); }
      await until('the first check ends', async () => { const g = await shown(); return g.n === 1 && g.phase !== 'renewing'; }); await go(60_000);
      const was = await shown();
      must((o.was === 'failed') === (was.phase === 'degraded') && (o.was === 'not verified') === (was.check !== 'none owed'), `${o.was ?? 'verified'}: the session begins so, not ${JSON.stringify(was)}`);
      /** Its renewal falls due while it looks idle, and its reply begins at once: ccd is the first to see it, and refuses. */
      const refusedFirst = async (): Promise<number> => {
        s.ctx = 900_000; await until('it is renewing', async () => (await shown()).phase === 'renewing');
        const held = mail(); s.since = now - 600_000; s.hidden = true; s.until = now + 86_400_000;
        await until('ccd is asked', () => asked.length > 0); return held;
      };
      /** A soft renewal, up to the pass that asks for its handover note. */
      const askedForNote = async (): Promise<void> => {
        s.ctx = 100_000; await until('it is due', async () => (await shown()).phase === 'renewing', 60_000);
        await until('the handover is asked for', () => coord.outstandingMailFor(ID).some((m) => m.subject === 'handover'));
      };
      return { was, run, refusedFirst, askedForNote, home, io: base.io, file, row, mail, s, coord, typed, asked, restarted, taken, answers, replying, pass, go, until, shown, restart, get, post, card, act, write, close: async () => { await server.app.close(); await quietWatcher(server.w); coord.db.close(); } };
    };
    const read: string[][] = []; const want: string[][] = []; let done = false;
    try {
      // The new conversation has 45 seconds to read its card. Three of the replies outlast that, and the prompt is still owed when they end,
      // also when the server restarts in the reply.
      for (const [name, after, hidden, again] of [['idle at once', 0, false, false], ['a short reply, and the server sees it', 40_000, false, false], ['a long reply, and the server sees it', 90_000, false, false],
        ['a long reply, and only the host sees it', 90_000, true, false], ['a long reply, and the server restarts in it', 90_000, false, true]] as const) {
        const x = await world({}); x.s.after = after; x.s.ctx = 900_000; await x.until('it is renewing', async () => (await x.shown()).phase === 'renewing');
        x.s.hidden = hidden; await x.until('it is restarted', () => x.restarted.length > 0); const end = x.restarted[0]! + after;
        if (again) { await x.go(30_000); await x.restart(); } await x.go(240_000);
        const first = x.typed.filter((t) => t.at >= x.restarted[0]! && t.text.includes('take the next steps your card ends with')); const g = await x.shown();
        const row = [name, `sent ${first.length} times`, first.every((t) => !t.inReply && t.at >= end) ? 'outside a reply' : 'into the reply', `generation ${String(g.n)} ${g.phase}, ${g.check}`];
        if (after === 0) must(row.join() === [name, 'sent 1 times', 'outside a reply', 'generation 2 at rest, none owed'].join(), `an idle session takes its first prompt: ${row.join()}`);
        read.push(row); want.push([name, 'sent 1 times', 'outside a reply', 'generation 2 at rest, none owed']);
        await x.close();
      }
      done = true;
    } finally { console.warn = spoke; Date.now = clock; must(done, 'every arm ran'); }
    expect(read).toEqual(want);
}, 180_000);

// @promise OVD-S266
it.fails('a renewal that completes or stops keeps its messages, run, worker, notes, open items and the earlier conversation', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const clock = Date.now; let now = NOW; Date.now = () => now; const heard: string[] = []; const spoke = console.warn; console.warn = (...line: unknown[]) => { heard.push(line.map(String).join(' ')); };
    const OLD = 'a'.repeat(36);
    /** One coordinator on a fixture home, behind the real watcher, host adapter, mail gate and doors. Only the pane and ccd are played. */
    const world = async (o: { was?: 'verified' | 'not verified' | 'failed'; word?: 'marker' | 'busy'; detail?: string; soft?: boolean }) => {
      const home = mkTmp('ccrc-busy-restart-'); const reg = path.join(home, '.cc-sessions'); const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db'))); const t0 = now; const token = 'f'.repeat(64);
      const s = { uuid: OLD, box: '', ctx: 20_000, started: t0 - 3_600_000, since: t0 - 600_000, until: 0, hidden: false, after: 0, n: 0, read: 0, right: o.was !== 'failed' };
      const typed: { text: string; at: number; inReply: boolean }[] = []; const asked: number[] = []; const restarted: number[] = []; const taken: number[] = [];
      const replying = (): boolean => now < s.until;
      const file = (name: string, value: unknown): void => { const at = path.join(home, name); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value)); };
      const row = (id: string, uuid: string): void => { for (const [k, v] of [['wrapper', 'claude'], ['project', 'demo'], ['workdir', '/w/demo'], ['uuid', uuid], ['started', '1']] as const) file(`.cc-sessions/${id}.${k}`, v); };
      const mail = (): number => coord.queueDelivery(coord.insertMail({ fromId: 'demo-peer', fromUuid: 'c'.repeat(36), toId: ID, runId: null, kind: 'finding', subject: 'hi', body: 'held words', artifacts: [] }).id, ID, 'held words').id;
      /** What the hook and Claude Code leave on disk: a reply reads working and busy, unless the server's reads are behind (`hidden`). */
      const write = (): void => {
        const busy = replying() && !s.hidden; const at = busy ? now - 1_000 : replying() ? s.since : Math.max(s.until, s.since);
        row(ID, s.uuid);
        file(`.cc-sessions/${ID}.hookstate.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, pid: 4242, event: null, updatedAt: at, ask: null, subagents: [] });
        file('.claude/sessions/4242.json', { pid: 4242, sessionId: s.uuid, cwd: '/w/demo', name: null, nameSource: null, status: busy ? 'busy' : 'idle', statusUpdatedAt: at, startedAt: s.started, version: '2.1.220' });
        file(`.cc-sessions/${ID}.turn.json`, { v: 1, state: busy ? 'working' : 'done', sessionId: s.uuid, event: busy ? 'UserPromptSubmit' : 'Stop', at, turnAt: s.started,
          stopAt: busy ? null : at, restartAt: null, bg: 0, bgKinds: '', bgIds: '', err: null, lostBg: 0, lostKinds: '', lostIds: '', crons: 0 });
        file(`.cc-sessions/usage/${ID}.json`, { ts: Math.floor(now / 1000), uuid: s.uuid, model: 'claude-opus-5-5', ctxTokens: s.ctx, ctxWindow: 1_000_000, ctxPct: 1, effort: 'high', cost: 1 });
      };
      const pane = async (_cmd: string, args: readonly string[]) => {
        const ok = (stdout = '') => ({ ran: true as const, code: 0, stdout, stderr: '' });
        if (args[0] === 'has-session') return ok();
        if (args[0] === 'list-panes') return ok('4242\n');
        if (args[0] === 'capture-pane') return ok([replying() ? '✻ Working… (12s · esc to interrupt)' : 'earlier turn', '─'.repeat(60), `❯ ${s.box}`, '─'.repeat(60), '  ⏵⏵ bypass permissions on', ''].join('\n'));
        if (args[0] !== 'send-keys') return { ...ok(), code: 1 };
        if (args[3] === '-l') s.box += args[5]!;
        else if (args[3] === 'C-u') s.box = '';
        else if (args[3] === 'Enter' && s.box !== '') { typed.push({ text: s.box, at: now, inReply: replying() }); s.box = ''; }
        return ok();
      };
      const started = (): void => {
        const r = coord.insertStart({ sessionId: ID, reportId: `start-${s.n}`, uuid: s.uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: now, receivedAt: now });
        must(r.ok, 'a start is recorded');
      };
      /** ccd's fresh restart: exit 3 with its own line while the session is busy, else the old conversation ends and a new one starts. */
      const refusal = o.word === 'busy' ? `busy — ${o.detail ?? 'mid-turn'}` : 'marker — the turn marker reads working, not done';
      const answers: string[] = [];
      const runCcd = async (argv: readonly string[]) => {
        const say = (exitCode: number, stderr = '') => ({ ran: true as const, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
        if (argv[0] !== 'hibernate' || !argv.includes('--fresh')) return say(0);
        asked.push(now);
        const no = answers[0] ?? (replying() ? refusal : null);
        // ccd reads the marker file and then answers, so the file already says what the answer does. The server's reads are behind again from the next pass.
        if (no === refusal && refusal.startsWith('marker')) { const behind = s.hidden; s.hidden = false; write(); s.hidden = behind; }
        if (no !== null) return say(3, `ccd: session-busy: ${no}; nothing was touched\n`);
        restarted.push(now); s.n += 1; s.uuid = `${String(s.n).repeat(8)}-1111-4111-8111-111111111111`; s.ctx = 20_000; s.started = now; s.since = now; s.until = now + s.after;
        write(); started();
        return say(0);
      };
      const base = testDeps(home, pane);
      const deps = { ...base, coord, monotonicMs: () => now, runCcd, mailToken: token, time: { ...base.time, clock: { wall: () => now, mono: () => now - t0 } },
        fleetState: { connected: true, downSince: null, ccdVerbs: ['hibernate', 'hibernate-fresh', 'actor-flags-v1'], rosterFp: null, build: null } } as never;
      const boot = async () => { const w = new FleetWatcher(deps, new Bus(), 2000); return { w, app: await buildServer(deps, new Bus(), w) }; };
      write(); let server = await boot(); await server.w.tick();
      const get = async (url: string) => (await server.app.inject({ method: 'GET', url, headers: { 'x-ccrc-mail-token': token } })).json() as Record<string, unknown>;
      const post = async (url: string, payload: Record<string, unknown>) => (await server.app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': token }, payload: { byId: ID, byUuid: s.uuid, ...payload } })).json() as Record<string, unknown>;
      const card = async (): Promise<string> => {
        let text = ''; let hash = ''; let pages = 1;
        for (let page = 1; page <= pages; page += 1) {
          const b = await get(`/api/sessions/${ID}/card?byId=${ID}&byUuid=${s.uuid}&page=${page}${hash === '' ? '' : `&hash=${hash}`}`);
          pages = Number(b.pages); hash = String(b.hash); text += String(b.text);
        }
        return text;
      };
      /** The session, when it is not replying, does what the prompts it took ask: reads its card, answers its probes, takes its mail. */
      const act = async (): Promise<void> => {
        if (replying()) return;
        for (; s.read < typed.length; s.read += 1) {
          const t = typed[s.read]!;
          if (t.inReply) continue;
          if (t.text.includes('card')) await card();
          else for (const { deliveryId: d } of coord.outstandingMailFor(ID)) { taken.push(d); await post(`/api/mail/${d}/ack`, { fromId: ID, fromUuid: s.uuid }); }
        }
        const round = coord.openProbeRound(ID);
        if (round.ok && round.rows.length > 0) await post(`/api/sessions/${ID}/probe`, { roundId: round.rows[0]!.roundId, answers: round.rows.map((q) => ({ id: q.qid, answer: s.right ? q.expected : 'no such answer' })) });
      };
      const pass = async (ms: number): Promise<void> => { now += ms; write(); await server.w.tick(); await server.w.inFlight('generations'); await server.w.inFlight('mail'); await act(); };
      const go = async (ms: number, step = 30_000): Promise<void> => { for (let left = ms; left > 0; left -= step) await pass(Math.min(left, step)); };
      const until = async (what: string, is: () => Promise<boolean> | boolean, step = 30_000): Promise<void> => { let left = 40; for (; left > 0 && !(await is()); left -= 1) await pass(step); must(left > 0, `${o.was ?? 'verified'}: ${what}`); };
      const shown = async () => { write(); await server.w.tick(); const g = ((await get('/api/fleet')).sessions as { id: string; generation: Record<string, unknown> }[]).find((r) => r.id === ID)?.generation ?? {}; return { n: g.n, phase: g.phase ?? 'at rest', check: (g.notVerified as { why: string } | undefined)?.why ?? 'none owed' }; };
      const restart = async (): Promise<void> => { await server.app.close(); await quietWatcher(server.w); server = await boot(); };
      const open = (wave: number): number => { const r = coord.openRun({ program: 'prog-a', title: 'P', project: 'demo', wave, waveOf: 3, claimedBy: ID } as never); must('id' in r, `run ${wave} opens`); return (r as { id: number }).id; };
      let run = open(1);
      if (o.soft === true) { coord.closeRun({ runId: run, finalState: 'failed', causedBy: 'operator', handoffCommit: null, program: 'prog-a', viaClosing: false }); run = open(2); coord.setRenewalMode('on-schedule', now); }
      if (o.was !== 'not verified') for (const next of ['one', 'two', 'three']) { now += 1_000; coord.appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'the build', next: `act ${next}`, revises: null, closes: false, at: now } as never); }
      // A session that began while renewal was off was never checked live, so it runs and is not verified.
      write(); if (o.was !== 'not verified') coord.setLaneArm(CONTINUITY_LANE, 'live', now); started();
      if (o.was === 'not verified') { await go(60_000); coord.setLaneArm(CONTINUITY_LANE, 'live', now); }
      await until('the first check ends', async () => { const g = await shown(); return g.n === 1 && g.phase !== 'renewing'; }); await go(60_000);
      const was = await shown();
      must((o.was === 'failed') === (was.phase === 'degraded') && (o.was === 'not verified') === (was.check !== 'none owed'), `${o.was ?? 'verified'}: the session begins so, not ${JSON.stringify(was)}`);
      /** Its renewal falls due while it looks idle, and its reply begins at once: ccd is the first to see it, and refuses. */
      const refusedFirst = async (): Promise<number> => {
        s.ctx = 900_000; await until('it is renewing', async () => (await shown()).phase === 'renewing');
        const held = mail(); s.since = now - 600_000; s.hidden = true; s.until = now + 86_400_000;
        await until('ccd is asked', () => asked.length > 0); return held;
      };
      /** A soft renewal, up to the pass that asks for its handover note. */
      const askedForNote = async (): Promise<void> => {
        s.ctx = 100_000; await until('it is due', async () => (await shown()).phase === 'renewing', 60_000);
        await until('the handover is asked for', () => coord.outstandingMailFor(ID).some((m) => m.subject === 'handover'));
      };
      return { was, run, refusedFirst, askedForNote, home, io: base.io, file, row, mail, s, coord, typed, asked, restarted, taken, answers, replying, pass, go, until, shown, restart, get, post, card, act, write, close: async () => { await server.app.close(); await quietWatcher(server.w); coord.db.close(); } };
    };
    const read: string[][] = []; const want: string[][] = []; let done = false;
    try {
      for (const how of ['it completes at once', 'it completes after a reply', 'the limit stops it', 'it is stopped while it waits for the handover note'] as const) {
        const x = await world({ soft: how.startsWith('it is stopped') });
        x.row('demo-worker', 'b'.repeat(36)); x.coord.markDispatched(x.run, 'demo-worker', 'worker', 'ws/worker', false, now);
        x.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: ID, kind: 'do', title: 'an open item', why: 'w', how: [], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null } as never, now);
        const said = `.claude/projects/-w-demo/${OLD}.jsonl`; x.file(said, `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'the earlier words' } })}\n`);
        const has = async (name: string, words: string): Promise<boolean> => (await x.io.readFile(path.join(x.home, name)))?.includes(words) ?? false;
        /** All of it, now: the runs with the worker's session, notes, card and items as the doors answer them, and the starts as the store holds them. The worker's own
         *  registry row and the earlier transcript are files this case wrote, read back: a renewal has not removed or changed them. */
        const kept = async (): Promise<string[]> => {
          const notes = (await x.get(`/api/sessions/${ID}/notes?byId=${ID}&byUuid=${x.s.uuid}`)).notes as { next: string; waitsOn: string }[]; const text = await x.card();
          const starts = x.coord.startsOf(ID, 20); const acts = ['act one', 'act two', 'act three'];
          return [`runs ${((await x.get('/api/runs')).runs as { id: number; program: string; state: string; claimedBy: string; sessionId: string | null }[]).map((r) => [r.id, r.program, r.state, r.claimedBy, r.sessionId].join('/')).sort().join(' ')}`,
            `the worker ${await has('.cc-sessions/demo-worker.uuid', 'b'.repeat(36))}`, `notes ${notes.map((n) => `${n.next}/${n.waitsOn}`).join(' ')}`, `the card shows ${acts.filter((n) => text.includes(n)).join(' ')}`,
            `items ${((await x.get('/api/waiting')).waiting as { items: { title: string }[] }).items.map((i) => i.title).join(' ')}`,
            `earlier conversation ${starts.ok && starts.rows.some((r) => r.uuid === OLD)} ${await has(said, 'the earlier words')}`];
        };
        const before = await kept(); must(before[2]!.includes('act one/the build') && before[3]!.includes('act one act two act three') && before[4] === 'items an open item' && before[5] === 'earlier conversation true true', `${how}: it begins with all of it: ${before.join('; ')}`);
        let held: number[] = []; let typed = x.typed.length;
        if (how === 'it completes at once') { x.s.ctx = 900_000; await x.until('it is renewing', async () => (await x.shown()).phase === 'renewing'); held = [x.mail()]; }
        else if (how.startsWith('it is stopped')) { await x.askedForNote(); await x.go(60_000); typed = x.typed.length; held = [x.mail()]; }
        else { held = [await x.refusedFirst()]; x.s.hidden = false; x.s.until = now + (how === 'the limit stops it' ? 610_000 : 100_000); }
        held.push(x.mail()); x.s.after = how.startsWith('it completes') ? 40_000 : 0;
        if (how.startsWith('it is stopped')) { await x.go(30_000); must(x.typed.length === typed, 'its messages are held'); x.coord.setLaneArm(CONTINUITY_LANE, 'shadow', now); }
        await x.go(how === 'it completes after a reply' || how === 'the limit stops it' ? 900_000 : 240_000);
        const g = await x.shown(); must(!how.startsWith('it completes') || x.restarted.length === 1, `${how}: it is restarted, not ${JSON.stringify(g)}`);
        const nudges = x.typed.slice(typed).filter((t) => !t.text.includes('card')); const told = x.typed.filter((t) => !t.inReply && x.restarted.some((r) => t.at >= r) && t.text.includes('take the next steps')).length;
        // Each thing the scenario names is a control of its own, ahead of the comparison that fails today: it holds with the marker and without it.
        const after = await kept(); for (const [i, had] of before.entries()) must(after[i] === had, `${how}: nothing is lost: ${had}, not ${after[i]}`);
        const taken = held.map((d) => x.taken.filter((t) => t === d).length).join(' and '); must(taken === '1 and 1', `${how}: each held message is taken once, not ${taken}`);
        must(nudges.length === 1 && !nudges[0]!.inReply, `${how}: it is told of them once, outside a reply, not ${nudges.length} times`);
        read.push([how, `it ends ${String(g.phase)}`, `${x.restarted.length} restarts`, `${x.restarted.length - told} restarted without its next steps`]);
        want.push([how, 'it ends at rest', `${how.startsWith('it completes') ? 1 : 0} restarts`, '0 restarted without its next steps']);
        await x.close();
      }
      done = true;
    } finally { console.warn = spoke; Date.now = clock; must(done, 'every arm ran'); }
    expect(read).toEqual(want);
}, 180_000);
