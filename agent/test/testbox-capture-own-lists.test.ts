// The `testbox-capture` op's own-lists recipe (Overlord own lists W1b; spec docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md
// section 4.3, "The wire, every change additive"), the frames file's twin in `testbox-capture-op-frames.test.ts`'s idiom: the
// agent's request check through a REAL agent over loopback, the op body against a fixture settings printer and an in-process
// stand-in box, the box that predates the recipe, and the test service's gate and the desk's answer. The recipe names a ROLE,
// never a part. Own lists W1c wires the runner: a desk whose runner runs the recipe passes the submission's role to it and
// answers its result on `ownLists`; a service whose runner does not (an older wiring) still refuses the submission at the frame.
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import type { RunningAgent } from '../src/server.js';
import { captureTestbox } from '../src/testboxOp.js';
import { OWN_LISTS_UNREAD_DETAIL, readTestboxCaptureReply, TESTBOX_CAPTURE_DEADLINE_MS, type TestboxCaptureReply } from '../../shared/agent-protocol.js';
import type { CaptureAnswer, CaptureSubmit } from '../../shared/claudeBuildCapture.js';
import type { FleetRole } from '../../shared/fleetRoles.js';
import { OWN_LISTS_CHECKS, OWN_LISTS_ROLES } from '../../shared/ownListsResult.js';
import { readTestboxFrame, TESTBOX_PROTO, type StatusAnswer } from '../../shared/testbox.js';
import {
  CAPTURE_DEADLINE_MARGIN_MS, CAPTURE_LATE_DETAIL, CAPTURE_TIMINGS, captureEnv, capturePaths, captureSettings, captureWorstCaseMs, ownListsStartsLate, ownListsWorstCaseMs,
  type BuildFileFacts,
} from '../src/testbox/capture.js';
import { composeOwnListsLaunch, recorderSettingsOf } from '../src/testbox/captureOwnLists.js';
import { launchRowOf } from '../../shared/launchRow.js';
import { CaptureDesk, type CaptureDeskDeps, type CaptureRunnerLike } from '../src/testbox/captureDesk.js';
import { CaptureRunner, type CaptureRun } from '../src/testbox/captureRunner.js';
import { captureDeskComposed, captureRecorder, captureRunnerFor, compiledRecorder } from '../src/testbox/main.js';
import { nodeOwnListsFs } from '../src/testbox/captureOwnListsChecks.js';
import type { TestboxConfig } from '../src/testbox/config.js';
import type { MirrorOps } from '../src/testbox/mirror.js';
import { TestboxService, type Conn, type ServiceSettings } from '../src/testbox/service.js';
import type { SystemManager } from '../src/testbox/systemd.js';
import { boot, makeFixture, TestClient } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const US = '\x1f';
const BUILD = '2.1.150';
const ID = 'ab'.repeat(16);
const ROLE: FleetRole = 'overlord';
const resultOf = (role: FleetRole, build = BUILD): Record<string, unknown> => ({
  recipe: 'own-lists', version: 'abcdef0123456789', build, role, digest: 'c'.repeat(64), word: 'listed',
  skills: ['alpha', 'beta'], agents: ['agent-a'], builtInTypes: ['Explore'],
  evidence: OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null })), detail: null,
});
const RESULT = resultOf(ROLE);
const PASS = { build: BUILD, pass: true, cwd: true, output: 'ok' };

interface World { home: string; agentPath: string; calls(): string[] }

/** A fixture HOME whose launcher prints the settings and logs its argv; a token file beside it. */
function world(url = ''): World {
  const home = makeFixture().home;
  mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  const launcher = path.join(home, '.local', 'bin', 'ccrc');
  writeFileSync(launcher, [
    '#!/bin/sh',
    `printf 'ccrc' >> "$HOME/calls.log"`,
    `for a in "$@"; do printf ' %s' "$a" >> "$HOME/calls.log"; done`,
    `printf '\\n' >> "$HOME/calls.log"`,
    `while IFS= read -r l || [ -n "$l" ]; do printf '%s\\n' "$l"; done < "$HOME/knobs.out"`,
    '',
  ].join('\n'));
  chmodSync(launcher, 0o755);
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  writeFileSync(path.join(home, '.ccrc', 'testbox.token'), 'fixture-token\n');
  writeFileSync(path.join(home, 'knobs.out'), [
    ['CCRC_TESTBOX_URL', '', url, 'the fixture'],
    ['CCRC_TESTBOX_TOKEN_FILE', '~/.ccrc/testbox.token', '~/.ccrc/testbox.token', 'default'],
    ['CCRC_TESTBOX_STATUS_DEADLINE', '3s', '1s', 'the fixture'],
    ['CCRC_TESTBOX_POLL', '30s', '45s', 'the fixture'],
  ].map((f) => f.join(US)).join('\n') + '\n');
  return {
    home, agentPath: '/usr/bin:/bin',
    calls: () => (existsSync(path.join(home, 'calls.log')) ? readFileSync(path.join(home, 'calls.log'), 'utf8').split('\n').filter((l) => l !== '') : []),
  };
}

const STATUS: StatusAnswer = {
  t: 'status', state: 'ok', reason: null, serviceVersion: '1.0.0', proto: TESTBOX_PROTO, release: 'v0.0.900',
  tools: { node: '22.99.1', npm: '10.9.0', tmux: '3.4', git: '2.43.0', python3: '3.12.3', chrome: '131.0.6778.85' },
  sync: { state: 'idle', detail: null, at: null }, runs: { inProgress: 0, limit: 2 }, queueDepth: 0,
  pristine: [], failedKeys: [], heldRunUsers: [], repositories: [{ name: 'project-a', mirrorPath: '/srv/mirror/project-a.git' }],
};
const state = (o: Record<string, unknown>): Record<string, unknown> => ({
  t: 'capture.state', captureId: ID, build: BUILD, state: 'queued', refusal: null, detail: null, position: 1, result: null, ...o,
});

interface Box { url: string; frames: Record<string, unknown>[]; close(): Promise<void> }
const boxes: Box[] = [];
async function box(onSubmit: (ws: WsSocket, submit: Record<string, unknown>) => void = () => {}): Promise<Box> {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  const frames: Record<string, unknown>[] = [];
  wss.on('connection', (ws: WsSocket) => {
    let first = true;
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as Record<string, unknown>;
      if (first) { first = false; ws.send(JSON.stringify(STATUS)); return; }
      frames.push(m);
      onSubmit(ws, m);
    });
  });
  const b: Box = {
    url: `ws://127.0.0.1:${(wss.address() as { port: number }).port}`, frames,
    close: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(() => r()); }),
  };
  boxes.push(b);
  return b;
}
const send = (ws: WsSocket, ...fs: unknown[]): void => { for (const f of fs) ws.send(JSON.stringify(f)); };

let agent: RunningAgent | undefined;
const clients: TestClient[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) c.ws.close();
  await agent?.close();
  agent = undefined;
  for (const b of boxes.splice(0)) await b.close();
});

type Recipe = 'build-trust' | 'delivery' | 'frames' | 'own-lists';
const run = async (w: World, recipe: Recipe, role: FleetRole | undefined = recipe === 'own-lists' ? ROLE : undefined): Promise<TestboxCaptureReply> => {
  const part = recipe === 'delivery' || recipe === 'frames' ? 1 : undefined;
  const reply = await captureTestbox(BUILD, {
    exec: (await import('../src/testbox/exec.js')).boundedExec, agentPath: w.agentPath, userBus: {}, now: () => 0,
    randomId: () => ID, deadlineMs: 5000,
  }, w.home, recipe, part, role);
  expect(readTestboxCaptureReply(reply, BUILD, recipe, part, role), JSON.stringify(reply)).toEqual(reply);
  return reply;
};

describe('captureTestbox with the own-lists recipe', () => {
  it('sends the recipe and the role (no part) and answers the own-lists result, with no trust verdict, delivery or frames', async () => {
    const b = await box((ws) => send(ws, state({ ownLists: null }), state({ state: 'ended', position: null, ownLists: RESULT })));
    const r = await run(world(b.url), 'own-lists');
    expect(b.frames).toEqual([{ t: 'capture.submit', captureId: ID, build: BUILD, recipe: 'own-lists', role: ROLE }]);
    expect(r).toMatchObject({ outcome: 'answered', result: null, ownLists: { word: 'listed', build: BUILD, role: ROLE } });
    expect(r).not.toHaveProperty('delivery');
    expect(r).not.toHaveProperty('frames');
  });

  it('an ended frame whose own-lists result this side\'s reader refuses (another release\'s shape) answers unread, with ownLists null', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: { ...RESULT, futureKey: 1 } })));
    expect(await run(world(b.url), 'own-lists')).toEqual({
      outcome: 'unread', refusal: null, result: null, detail: OWN_LISTS_UNREAD_DETAIL, ownLists: null,
    });
  });

  it('a result of an unread shape that is not on an ended frame, or names another build or role, or is no object, stays unanswered', async () => {
    const odd = { ...RESULT, futureKey: 1 };
    for (const ol of [{ ...odd, build: '2.1.151' }, { ...odd, role: 'researcher' }, { ...odd, recipe: 'other' }, 'text', 7]) {
      const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: ol })));
      expect(await run(world(b.url), 'own-lists'), JSON.stringify(ol)).toMatchObject({ outcome: 'unanswered', ownLists: null });
    }
  });

  it('an unread-shaped result on a frame that is not an ended state stays unanswered', async () => {
    const b = await box((ws) => send(ws, state({ state: 'queued', ownLists: { ...RESULT, futureKey: 1 } })));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'unanswered', ownLists: null });
  });

  it('an unread-shaped result on a frame whose envelope is itself malformed stays unanswered', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, extra: 1, ownLists: { ...RESULT, futureKey: 1 } })));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'unanswered', ownLists: null });
  });

  it('the researcher role rides the submission as asked', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: resultOf('researcher') })));
    const r = await run(world(b.url), 'own-lists', 'researcher');
    expect(b.frames).toEqual([{ t: 'capture.submit', captureId: ID, build: BUILD, recipe: 'own-lists', role: 'researcher' }]);
    expect(r).toMatchObject({ outcome: 'answered', ownLists: { role: 'researcher' } });
  });

  it('a result for another role than the one submitted is no answer, and the detail names both', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: resultOf('researcher') })));
    expect(await run(world(b.url), 'own-lists', 'overlord')).toMatchObject({
      outcome: 'unanswered', ownLists: null, detail: expect.stringMatching(/a result for role researcher, not the role overlord submitted/),
    });
  });

  it('an own-lists submission\'s state frame naming frames is off its shape', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, frames: null })));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'unanswered', ownLists: null, detail: expect.stringMatching(/off its own-lists submission's shape/) });
  });

  it('an own-lists submission\'s state frame naming ownLists beside frames is refused by the frame reader', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: null, frames: null })));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'unanswered', ownLists: null, detail: expect.stringMatching(/beside frames: a capture runs one recipe/) });
  });

  it('an own-lists submission\'s state frame without ownLists is off its shape', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null })));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'unanswered', ownLists: null, detail: expect.stringMatching(/off its own-lists submission's shape/) });
  });

  it('a build-trust, delivery or frames submission\'s state frame naming ownLists is off its shape, in the other direction', async () => {
    for (const recipe of ['build-trust', 'delivery', 'frames'] as const) {
      const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: null })));
      expect(await run(world(b.url), recipe), recipe).toMatchObject({ outcome: 'unanswered', detail: expect.stringMatching(/off its .* submission's shape/) });
    }
  });

  it('a build-trust reply carries none of the recipe fields', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, result: PASS })));
    expect(await run(world(b.url), 'build-trust')).toEqual({ outcome: 'answered', refusal: null, result: PASS, detail: null });
  });

  it('an own-lists reply that never reached the box still carries ownLists: null, and never the other recipes\' fields', async () => {
    const r = await run(world(), 'own-lists');
    expect(r).toMatchObject({ outcome: 'unconfigured', ownLists: null });
    expect(r).not.toHaveProperty('delivery');
    expect(r).not.toHaveProperty('frames');
  });

  // m7: a box service that predates the recipe reads `capture.submit` with the keys it knew (`t`, `captureId`, `build`, and
  // `recipe` with `part`), refuses the unknown `role` as an extra field and closes the connection as a policy refusal.
  it('a box that predates the recipe refuses the unknown role key at the frame: the op answers not-taken, with ownLists: null', async () => {
    const OLD_KEYS = ['t', 'captureId', 'build', 'recipe', 'part'];
    const b = await box((ws, m) => {
      const extra = Object.keys(m).find((k) => !OLD_KEYS.includes(k));
      if (extra !== undefined) ws.close(1008, `capture.submit: extra field ${extra}`);
      else send(ws, state({ state: 'ended', position: null, result: PASS }));
    });
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'not-taken', ownLists: null, detail: expect.stringMatching(/the box refused the frame: capture.submit: extra field role/) });
  });

  it('a box that refuses the own-lists submission at the frame (this wave\'s service) is not-taken', async () => {
    const b = await box((ws) => ws.close(1008, 'own-lists is not a recipe this box runs'));
    expect(await run(world(b.url), 'own-lists')).toMatchObject({ outcome: 'not-taken', ownLists: null, detail: expect.stringMatching(/own-lists is not a recipe this box runs/) });
  });
});

describe('the request on the wire: the agent takes recipe own-lists with a role, and only so', () => {
  async function connect(w: World): Promise<TestClient> {
    agent = await boot({ home: w.home, projectsRoot: mkTmp('tbcol-projects-'), outside: mkTmp('tbcol-outside-') }, {
      testboxSeams: { agentPath: w.agentPath, now: () => 0, randomId: () => ID },
    });
    const c = new TestClient(agent.port);
    clients.push(c);
    return c;
  }
  const res = (c: TestClient, id: number) =>
    c.waitFor((m) => (m as { t?: string; id?: number }).t === 'res' && (m as { id?: number }).id === id) as Promise<Record<string, unknown>>;

  it.each<FleetRole>(['overlord', 'researcher'])('takes recipe: own-lists with role %s, and hands the box the own-lists submission', async (role) => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, ownLists: resultOf(role) })));
    const c = await connect(world(b.url));
    await c.hello();
    c.send({ t: 'req', id: 4, op: 'testbox-capture', build: BUILD, recipe: 'own-lists', role });
    const { t: _t, id: _id, ok, ...body } = await res(c, 4);
    expect(ok).toBe(true);
    expect(readTestboxCaptureReply(body, BUILD, 'own-lists', undefined, role)?.ownLists).toEqual(resultOf(role));
    expect(b.frames).toEqual([{ t: 'capture.submit', captureId: ID, build: BUILD, recipe: 'own-lists', role }]);
  });

  it('refuses an unknown role, a role with no surface, a missing role, a role with a part, a role beside another recipe or none, and any extra field, as a bad request; nothing runs', async () => {
    const b = await box();
    const w = world(b.url);
    const c = await connect(w);
    await c.hello();
    const bad: readonly (readonly [number, Record<string, unknown>])[] = [
      [5, { recipe: 'own-lists', role: 'bogus' }], [6, { recipe: 'own-lists', role: 'worker' }], [7, { recipe: 'own-lists' }],
      [8, { recipe: 'own-lists', role: 'overlord', part: 0 }], [9, { recipe: 'own-lists', part: 0 }], [10, { recipe: 'delivery', part: 0, role: 'overlord' }],
      [11, { recipe: 'frames', part: 0, role: 'overlord' }], [12, { role: 'overlord' }], [13, { recipe: 'own-lists', role: 7 }],
      [14, { recipe: 'own-lists', role: 'overlord', extra: 1 }], [15, { recipe: 'own-lists', role: null }], [16, { recipe: 'own-lists', role: ['overlord'] }],
    ];
    for (const [id, over] of bad) {
      c.send({ t: 'req', id, op: 'testbox-capture', build: BUILD, ...over });
      expect(await res(c, id), JSON.stringify(over)).toMatchObject({ ok: false, err: 'bad-request' });
    }
    expect(w.calls()).toEqual([]);
    expect(b.frames).toEqual([]);
  });

  it('a bad build with an own-lists recipe is bad-build, as for every recipe', async () => {
    const b = await box();
    const w = world(b.url);
    const c = await connect(w);
    await c.hello();
    c.send({ t: 'req', id: 20, op: 'testbox-capture', build: '../etc', recipe: 'own-lists', role: 'overlord' });
    expect(await res(c, 20)).toMatchObject({ ok: false, err: 'bad-build' });
    expect(w.calls()).toEqual([]);
    expect(b.frames).toEqual([]);
  });

  it('a build-trust request is taken as before (the delivery and frames op suites pin theirs)', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', position: null, result: PASS })));
    const c = await connect(world(b.url));
    await c.hello();
    c.send({ t: 'req', id: 30, op: 'testbox-capture', build: BUILD });
    expect(await res(c, 30)).toMatchObject({ ok: true, outcome: 'answered' });
    expect(b.frames).toEqual([{ t: 'capture.submit', captureId: ID, build: BUILD }]);
  });
});

// ── the test service's gate and the desk ────────────────────────────────────────────────────────────────────────────

const SID = (n: number): string => n.toString(16).padStart(32, '0');
const HERE = (f: string): BuildFileFacts => ({ regular: true, link: false, links: 1, real: f });
const OWN = (n: number, role: FleetRole = ROLE): CaptureSubmit => ({ t: 'capture.submit', captureId: SID(n), build: BUILD, recipe: 'own-lists', role });

class Sink {
  readonly frames: CaptureAnswer[] = [];
  send(f: CaptureAnswer): void {
    const r = readTestboxFrame(JSON.stringify(f));
    if (!r.ok) throw new Error(`the desk sent a frame the reader refuses: ${r.reason}`);
    this.frames.push(f);
  }
}

class Runner implements CaptureRunnerLike {
  readonly asked: string[] = [];
  /** Every call's arguments after the id and the build, as the desk passed them. */
  readonly calls: { recipe: string | undefined; part: number | undefined; role: string | undefined }[] = [];
  constructor(readonly ownLists?: boolean, private readonly answer: () => Promise<CaptureRun> = async () => ({ result: null, detail: 'x' })) {}
  async run(_id: string, _build: string, recipe?: string, part?: number, role?: string): Promise<CaptureRun> {
    this.asked.push(recipe ?? 'build-trust');
    this.calls.push({ recipe, part, role });
    return this.answer();
  }
}

function desk(runner: CaptureRunnerLike | null, over: Partial<CaptureDeskDeps> = {}): CaptureDesk {
  return new CaptureDesk({ role: 'test-box', runner, root: '/srv/testbox', fleetDirs: () => [], realPath: (p) => p, tmuxBase: '/tmp', buildFacts: HERE, ...over });
}

describe('the service\'s gate and the desk: a runner that runs the recipe lifts it, one that does not keeps it', () => {
  const SETTINGS: ServiceSettings = {
    root: '/srv/testbox', workers: 2, runTmpdir: '/tmp', toolsDir: '/srv/testbox/tools', envForward: [], runUserPrefix: 'ccrc-tb-',
    reportMaxBytes: 1024, serviceUser: 'svc', runs: 2, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000,
  };
  const service = (captures: CaptureDesk): TestboxService => new TestboxService({
    settings: SETTINGS, rows: [], sys: {} as SystemManager, probe: async () => ({ ok: true }), mirror: {} as MirrorOps,
    now: () => Date.parse('2026-12-15T12:00:00Z'), chrome: '/x/chrome', release: 'v1.2.3', serviceVersion: '1.2.3', captures,
  });
  class Wire implements Conn {
    readonly frames: unknown[] = [];
    readonly refusals: string[] = [];
    send(f: unknown): void { this.frames.push(f); }
    refuse(reason: string): void { this.refusals.push(reason); }
  }

  it('the desk says it runs the recipe exactly when its runner carries the ownLists flag (a runner without it, or with it false, and no runner, do not)', () => {
    expect(desk(new Runner()).ownLists()).toBe(false);
    expect(desk(new Runner(false)).ownLists()).toBe(false);
    expect(desk(null).ownLists()).toBe(false);
    expect(desk(new Runner(true)).ownLists()).toBe(true);
  });

  it.each<[string, CaptureRunnerLike | null]>([
    ['a runner without the flag', new Runner()],
    ['a runner with only the delivery and frames drivers', { run: async () => ({ result: null, detail: 'x' }), delivers: true, frames: true }],
    ['no runner at all', null],
  ])('%s: the service closes the connection with the policy refusal, and nothing is queued or run', async (_why, runner) => {
    const svc = service(desk(runner));
    const wire = new Wire();
    svc.capture(OWN(1), wire as unknown as Conn);
    expect(wire.refusals).toEqual(['own-lists is not a recipe this box runs']);
    expect(wire.frames).toEqual([]);
    await svc.idle();
    expect(svc.status()).toMatchObject({ queueDepth: 0, runs: { inProgress: 0 } });
    if (runner instanceof Runner) expect(runner.asked).toEqual([]);
  });

  it('a trust capture on the same service still runs: the gate is the own-lists recipe\'s only', async () => {
    const runner = new Runner();
    const svc = service(desk(runner));
    const wire = new Wire();
    svc.capture({ t: 'capture.submit', captureId: SID(2), build: BUILD }, wire as unknown as Conn);
    expect(wire.refusals).toEqual([]);
    await svc.idle();
    expect(runner.asked).toEqual(['build-trust']);
  });

  it('a service whose runner runs the recipe takes the frame, hands the runner the role, and answers the result on ownLists', async () => {
    const runner = new Runner(true, async () => ({ result: null, ownLists: RESULT as never, detail: null }));
    const svc = service(desk(runner));
    const wire = new Wire();
    svc.capture(OWN(7, 'researcher'), wire as unknown as Conn);
    await svc.idle();
    expect(wire.refusals).toEqual([]);
    expect(runner.calls).toEqual([{ recipe: 'own-lists', part: undefined, role: 'researcher' }]);
    expect(wire.frames.at(-1)).toMatchObject({ state: 'ended', result: null, ownLists: { word: 'listed' } });
  });

  it('a desk handed an own-lists submission runs it: the runner is asked for recipe own-lists with the submission\'s role and no part, and its result rides ownLists, never result', async () => {
    for (const role of ['overlord', 'researcher'] as const) {
      const runner = new Runner(true, async () => ({ result: null, ownLists: resultOf(role) as never, detail: null }));
      const sink = new Sink();
      const d = desk(runner);
      d.submit(OWN(3, role), sink);
      await d.settled();
      expect(runner.calls, role).toEqual([{ recipe: 'own-lists', part: undefined, role }]);
      expect(sink.frames.map((f) => f.state)).toEqual(['queued', 'running', 'ended']);
      expect(sink.frames.at(-1)).toMatchObject({ state: 'ended', result: null, detail: null, ownLists: { role, word: 'listed' } });
      expect(sink.frames.slice(0, -1).every((f) => f.ownLists === null)).toBe(true);
      expect(d.idle()).toBe(true);
    }
  });

  it('a runner with no own-lists result answers its detail, and a runner that throws answers the runner-failed word; neither carries a result', async () => {
    const none = new Runner(true, async () => ({ result: null, ownLists: null, detail: 'the box could not read the home' }));
    const s1 = new Sink();
    const d1 = desk(none);
    d1.submit(OWN(5), s1);
    await d1.settled();
    expect(s1.frames.at(-1)).toMatchObject({ state: 'ended', result: null, ownLists: null, detail: 'the box could not read the home' });
    const bad = new Runner(true, async () => { throw new Error('boom'); });
    const s2 = new Sink();
    const d2 = desk(bad);
    d2.submit(OWN(6), s2);
    await d2.settled();
    expect(s2.frames.at(-1)).toMatchObject({ state: 'ended', result: null, ownLists: null, detail: 'the capture runner failed' });
    expect(d2.idle()).toBe(true);
  });

  it('a build-trust capture is still asked with no recipe, no part and no role', async () => {
    const runner = new Runner(true);
    const d = desk(runner);
    d.submit({ t: 'capture.submit', captureId: SID(8), build: BUILD }, new Sink());
    await d.settled();
    expect(runner.calls).toEqual([{ recipe: undefined, part: undefined, role: undefined }]);
  });

  it('an own-lists capture that waited too long is ended with no result and the late word, never run, on the own-lists worst case', async () => {
    const clock = { now: 0 };
    const gated = { release: (): void => undefined };
    const runner = new Runner(true, () => new Promise<CaptureRun>((resolve) => { gated.release = () => resolve({ result: null, ownLists: null, detail: 'x' }); }));
    const d = desk(runner, { now: () => clock.now });
    const sink = new Sink();
    d.submit(OWN(9), new Sink());
    d.submit(OWN(10), sink);
    await new Promise((r) => { setTimeout(r, 5); });
    clock.now += TESTBOX_CAPTURE_DEADLINE_MS;
    gated.release();
    await d.settled();
    expect(runner.calls).toHaveLength(1);
    expect(sink.frames.map((f) => f.state)).toEqual(['queued', 'ended']);
    expect(sink.frames.at(-1)).toMatchObject({ state: 'ended', result: null, ownLists: null, detail: CAPTURE_LATE_DETAIL });
  });

  it('the desk\'s late check for own lists is the own-lists one: it starts a capture that has waited what the own-lists worst case leaves, and one that has waited a millisecond more is late', async () => {
    const waited = TESTBOX_CAPTURE_DEADLINE_MS - ownListsWorstCaseMs(CAPTURE_TIMINGS) - CAPTURE_DEADLINE_MARGIN_MS;
    // Distinct from build trust's: the own-lists capture is shorter, so it starts where a build-trust capture would be late.
    expect(waited).toBeGreaterThan(TESTBOX_CAPTURE_DEADLINE_MS - captureWorstCaseMs(CAPTURE_TIMINGS) - CAPTURE_DEADLINE_MARGIN_MS);
    expect([ownListsStartsLate(waited, CAPTURE_TIMINGS), ownListsStartsLate(waited + 1, CAPTURE_TIMINGS)]).toEqual([false, true]);
    const clock = { now: 0 };
    const gated = { release: (): void => undefined };
    const runner = new Runner(true, () => new Promise<CaptureRun>((resolve) => { gated.release = () => resolve({ result: null, ownLists: null, detail: 'x' }); }));
    const d = desk(runner, { now: () => clock.now });
    d.submit(OWN(11), new Sink());
    d.submit(OWN(12), new Sink());
    await new Promise((r) => { setTimeout(r, 5); });
    clock.now += waited;
    gated.release();
    await new Promise((r) => { setTimeout(r, 5); });
    expect(runner.calls).toHaveLength(2);
    gated.release();
    await d.settled();
  });

  it('a runner\'s ownLists flag is whether its own-lists reads are wired, and the entry point wires them', () => {
    const dep = { root: '/srv/testbox', tmuxBase: '/tmp', recorder: ['/usr/bin/node', '/srv/rec.js'], toolsPath: () => null, launcher: { start: async () => { throw new Error('x'); } },
      standIn: async () => { throw new Error('x'); }, stepTimeoutMs: 1, exitTimeoutMs: 1, pollMs: 1, stopWaitMs: 1, standInCloseMs: 1 };
    expect(new CaptureRunner(dep).ownLists).toBe(false);
    expect(new CaptureRunner({ ...dep, ownLists: { fs: nodeOwnListsFs(), processWaitMs: 1 } }).ownLists).toBe(true);
    expect(captureRunnerFor('/srv/testbox', '/tmp', () => null).ownLists).toBe(true);
    const cfg = { root: '/srv/testbox', lines: new Map([['A_BOX_LINE', { key: 'A_BOX_LINE', def: '', value: '/srv/testbox', from: 'file' }]]) } as unknown as TestboxConfig;
    expect(captureDeskComposed(cfg, '/tmp', true).ownLists()).toBe(true);
    expect(captureDeskComposed(cfg, '/tmp', false).ownLists()).toBe(false);
  });

  it('a desk with no runner at all refuses it no-runner at the submission', () => {
    const sink = new Sink();
    desk(null).submit(OWN(4), sink);
    expect(sink.frames).toHaveLength(1);
    expect(sink.frames[0]).toMatchObject({ state: 'refused', refusal: 'no-runner', ownLists: null });
  });
});

// ── the production recorder path ────────────────────────────────────────────────────────────────────────────────────

describe('the production recorder\'s words compose into the own-lists launch', () => {
  // The box root as the build copy accepts it (`ccd/testbox-build-copy`: letters, digits, `.`, `_`, `/` and `-`).
  const ROOTS = ['/srv/testbox', '/srv/test-box_1.2/root'];

  it.each(ROOTS)('main.ts\'s recorder words (the node binary and the compiled recorder\'s path) pass the recorder-word rule and compose for every role, on box root %s', (root) => {
    const recorder = captureRecorder();
    expect(recorder).toEqual([process.execPath, compiledRecorder()]);
    expect(recorderSettingsOf(captureSettings(recorder), recorder)).not.toBeNull();
    const p = capturePaths(root, SID(1), BUILD, '/tmp');
    for (const role of OWN_LISTS_ROLES) {
      const plan = composeOwnListsLaunch(launchRowOf(role), recorder, captureEnv(p, 1234, null));
      expect(plan, role).toMatchObject({ ok: true });
    }
  });

  it('a release tree\'s own paths pass: a tagged release directory and the system node', () => {
    const recorder = ['/usr/bin/node', '/home/svc/ccrc-versions/v1.2.3/agent/dist/agent/src/testbox/captureRecord.js'];
    expect(recorderSettingsOf(captureSettings(recorder), recorder)).not.toBeNull();
    expect(composeOwnListsLaunch(launchRowOf('overlord'), recorder, captureEnv(capturePaths('/srv/testbox', SID(1), BUILD, '/tmp'), 1234, null))).toMatchObject({ ok: true });
  });

  it('a recorder path a double quote cannot hold as one word is a refusal here, so it is red in this file and never a silent refusal on the box', () => {
    for (const bad of ['/home/svc/my release/captureRecord.js', '/home/svc/$HOME/captureRecord.js', '/home/svc/it\'s/captureRecord.js', '/home/svc/a"b/captureRecord.js']) {
      const recorder = ['/usr/bin/node', bad];
      expect(recorderSettingsOf(captureSettings(recorder), recorder), bad).toBeNull();
      expect(composeOwnListsLaunch(launchRowOf('overlord'), recorder, captureEnv(capturePaths('/srv/testbox', SID(1), BUILD, '/tmp'), 1234, null)), bad)
        .toMatchObject({ ok: false, detail: expect.stringMatching(/recorder/) });
    }
  });
});
