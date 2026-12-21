// Kit W25, Task 5 (plan docs/superpowers/plans/2026-12-18-kit-w25-install.md; D-9954). The fleet agent's `testbox-kit` op, in
// the `testbox-capture-op.test.ts` idiom: the op body (`kitTestbox`) against a fixture settings printer and an in-process
// WebSocket server standing in for the test box, and the wire (a REAL agent over loopback against a fixture HOME): the op is
// listed in `ready.ops`, its request is read by `readTestboxKitReq` before any connection, and it reaches no exec path.
// Nothing reaches a real box or a real tool.
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import type { RunningAgent } from '../src/server.js';
import { kitTestbox } from '../src/testboxKitOp.js';
import {
  TESTBOX_KIT_OP, readTestboxKitReply, type AgentReady, type TestboxKitReq,
} from '../../shared/agent-protocol.js';
import { CAP_WORD } from '../../shared/api.js';
import { TESTBOX_PROTO, readTestboxFrame, type StatusAnswer } from '../../shared/testbox.js';
import { boot, makeFixture, TestClient } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const US = '\x1f';
const ID = 'ab'.repeat(16);
const OTHER_ID = 'cd'.repeat(16);
const HASH = 'e'.repeat(64);
const SOURCE = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: 'main' } as const;
const FETCH: TestboxKitReq = { act: 'fetch', installId: ID, source: SOURCE };
const RELEASE: TestboxKitReq = { act: 'release', installId: ID, tarSha256: HASH };
const DROP: TestboxKitReq = { act: 'drop', installId: ID };

interface World { home: string; agentPath: string; calls(): string[] }

/** A fixture HOME whose launcher prints the settings (`knobs.out`) and logs its argv; a token file beside it. */
function world(o: { url?: string } = {}): World {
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
    ['CCRC_TESTBOX_URL', '', o.url ?? '', 'the fixture'],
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
  t: 'kit.state', installId: ID, state: 'queued', refusal: null, detail: null, check: null, ...o,
});
const REFUSED = state({ state: 'refused', refusal: 'box-busy' });
const ENDED_REFUSAL = state({ state: 'ended', refusal: 'fetch-failed', detail: 'no such repository' });
const CHECK = {
  commit: 'a'.repeat(40), source: { name: 'owner-a--repo-a', location: 'owner-a/repo-a' },
  packages: [{
    name: 'pkg-a@owner-a--repo-a', plugin: 'pkg-a', manifestName: null, version: '1.0.0', bytes: 10, files: 1, wrapped: false,
    parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] }, templates: [],
  }],
  tarSha256: HASH, tarBytes: 100, listing: 'pkg-a@owner-a--repo-a/README.md 10\n', listingSha256: 'f'.repeat(64),
};
const ENDED_CHECK = state({ state: 'ended', check: CHECK });
const acted = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ t: 'kit.acted', installId: ID, act: 'release', outcome: 'done', ...o });

interface Box { url: string; frames: Record<string, unknown>[]; sockets: WsSocket[]; close(): Promise<void> }
const boxes: Box[] = [];
/** The stand-in box: it answers the hello with `answer` and runs `onFrame` on each frame after it. */
async function box(
  onFrame: (ws: WsSocket, frame: Record<string, unknown>) => void = () => {}, answer: unknown = STATUS,
): Promise<Box> {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  const frames: Record<string, unknown>[] = [];
  const sockets: WsSocket[] = [];
  wss.on('connection', (ws: WsSocket) => {
    sockets.push(ws);
    let first = true;
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as Record<string, unknown>;
      if (first) { first = false; ws.send(JSON.stringify(answer)); return; }
      frames.push(m);
      onFrame(ws, m);
    });
  });
  const port = (wss.address() as { port: number }).port;
  const b: Box = {
    url: `ws://127.0.0.1:${port}`, frames, sockets,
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

const run = async (w: World, req: TestboxKitReq, extra: { kitDeadlineMs?: number; kitActDeadlineMs?: number } = {}) => {
  const answer = await kitTestbox(req, {
    exec: (await import('../src/testbox/exec.js')).boundedExec, agentPath: w.agentPath, userBus: {}, now: () => 0,
    kitDeadlineMs: extra.kitDeadlineMs ?? 5000, kitActDeadlineMs: extra.kitActDeadlineMs ?? 5000,
  }, w.home);
  // Every answer the op gives is one the server's reader accepts, or a failure word it knows.
  expect(readTestboxKitReply(answer, req), JSON.stringify(answer)).not.toBeNull();
  return answer;
};

describe('kitTestbox (Kit W25, Task 5)', () => {
  it('the fixtures are frames the box side reads', () => {
    for (const f of [REFUSED, ENDED_REFUSAL, ENDED_CHECK, acted(), state({ state: 'running' })]) {
      expect(readTestboxFrame(JSON.stringify(f)).ok, JSON.stringify(f)).toBe(true);
    }
  });

  it('fetch: sends one kit.submit and returns the ended state with its check, ignoring queued and running', async () => {
    const b = await box((ws) => send(ws, state({ state: 'queued' }), state({ state: 'running' }), ENDED_CHECK));
    expect(await run(world({ url: b.url }), FETCH)).toEqual({ reply: ENDED_CHECK });
    expect(b.frames).toEqual([{ t: 'kit.submit', installId: ID, source: SOURCE }]);
  });

  it('fetch: an ended state carrying a refusal, and a refused state, are answers', async () => {
    const b1 = await box((ws) => send(ws, ENDED_REFUSAL));
    expect(await run(world({ url: b1.url }), FETCH)).toEqual({ reply: ENDED_REFUSAL });
    const b2 = await box((ws) => send(ws, REFUSED));
    expect(await run(world({ url: b2.url }), FETCH)).toEqual({ reply: REFUSED });
  });

  it('fetch: a frame of another type, or for another install, is not the answer', async () => {
    const b = await box((ws) => send(ws,
      state({ installId: OTHER_ID, state: 'ended', refusal: 'fetch-failed' }),
      acted({ installId: ID }),
      { t: 'capture.state', captureId: ID },
      REFUSED));
    expect(await run(world({ url: b.url }), FETCH)).toEqual({ reply: REFUSED });
  });

  it('release: sends one kit.act with the hash and returns the box\'s kit.acted', async () => {
    const b = await box((ws) => send(ws, acted()));
    expect(await run(world({ url: b.url }), RELEASE)).toEqual({ reply: acted() });
    expect(b.frames).toEqual([{ t: 'kit.act', installId: ID, act: 'release', tarSha256: HASH }]);
  });

  it('drop: sends one kit.act with no hash and returns the box\'s kit.acted', async () => {
    const b = await box((ws) => send(ws, acted({ act: 'release' }), acted({ act: 'drop', outcome: 'absent' })));
    expect(await run(world({ url: b.url }), DROP)).toEqual({ reply: acted({ act: 'drop', outcome: 'absent' }) });
    expect(b.frames).toEqual([{ t: 'kit.act', installId: ID, act: 'drop', tarSha256: null }]);
  });

  it('a box that closes on kit.submit answers box-unsupported', async () => {
    const b = await box((ws) => ws.close(1008, 'unknown frame type'));
    expect(await run(world({ url: b.url }), FETCH)).toEqual({ reason: 'box-unsupported' });
  });

  it('a box that closes on kit.act with the policy code answers box-unsupported', async () => {
    const b = await box((ws) => ws.close(1008, 'unknown frame type'));
    expect(await run(world({ url: b.url }), RELEASE)).toEqual({ reason: 'box-unsupported' });
  });

  // I4 (final review): only the policy close says the box is too old; a restart or a drop is a lost connection.
  it('a box that closes with another code after the frame (going away, a clean close, a dropped connection) answers transport, never box-unsupported', async () => {
    for (const req of [FETCH, RELEASE, DROP]) {
      const away = await box((ws) => ws.close(1001, 'going away'));
      expect(await run(world({ url: away.url }), req)).toEqual({ reason: 'transport' });
      const plain = await box((ws) => ws.close());
      expect(await run(world({ url: plain.url }), req)).toEqual({ reason: 'transport' });
      const dropped = await box((ws) => ws.terminate());
      expect(await run(world({ url: dropped.url }), req)).toEqual({ reason: 'transport' });
    }
  });

  it('a kit.state for this install that the frame reader refuses answers box-unsupported', async () => {
    const b = await box((ws) => send(ws, state({ state: 'ended', refusal: 'not-a-refusal' })));
    expect(await run(world({ url: b.url }), FETCH)).toEqual({ reason: 'box-unsupported' });
  });

  it('a box that never answers the frame answers timeout, for a fetch and for an act', async () => {
    const b = await box();
    expect(await run(world({ url: b.url }), FETCH, { kitDeadlineMs: 150 })).toEqual({ reason: 'timeout' });
    expect(await run(world({ url: b.url }), RELEASE, { kitActDeadlineMs: 150 })).toEqual({ reason: 'timeout' });
    // A fetch whose box only ever says queued is a timeout too.
    const q = await box((ws) => send(ws, state({ state: 'queued' })));
    expect(await run(world({ url: q.url }), FETCH, { kitDeadlineMs: 150 })).toEqual({ reason: 'timeout' });
  });

  it('transport: no settings URL, nothing listening, a bad status answer; nothing is submitted', async () => {
    const w0 = world();
    expect(await run(w0, FETCH)).toEqual({ reason: 'transport' });
    expect(w0.calls()).toEqual(['ccrc test --testbox-knobs host']);
    const dead = await box();
    const w1 = world({ url: dead.url });
    await dead.close();
    expect(await run(w1, FETCH)).toEqual({ reason: 'transport' });
    const bad = await box(undefined, { t: 'kit.acted', installId: ID, act: 'drop', outcome: 'done' });
    expect(await run(world({ url: bad.url }), DROP)).toEqual({ reason: 'transport' });
    expect(bad.frames).toEqual([]);
  });

  it('always closes the socket', async () => {
    const b = await box((ws) => send(ws, REFUSED));
    await run(world({ url: b.url }), FETCH);
    for (let i = 0; i < 100 && b.sockets.some((s) => s.readyState !== s.CLOSED); i++) await new Promise((r) => setTimeout(r, 10));
    expect(b.sockets.map((s) => s.readyState)).toEqual([3]);
  });
});

describe('the testbox-kit op on the wire', () => {
  async function connect(w: World, seams: Record<string, unknown> = {}): Promise<TestClient> {
    agent = await boot({ home: w.home, projectsRoot: mkTmp('tbk-projects-'), outside: mkTmp('tbk-outside-') }, {
      testboxSeams: { agentPath: w.agentPath, now: () => 0, ...seams },
    });
    const c = new TestClient(agent.port);
    clients.push(c);
    return c;
  }
  const res = (c: TestClient, id: number) =>
    c.waitFor((m) => (m as { t?: string; id?: number }).t === 'res' && (m as { id?: number }).id === id) as Promise<Record<string, unknown>>;

  it('is listed in ready.ops, on CAP_WORD', async () => {
    const c = await connect(world());
    const ops = (await c.hello() as AgentReady).ops!;
    expect(TESTBOX_KIT_OP).toBe('testbox-kit');
    expect(ops).toContain(TESTBOX_KIT_OP);
    expect(ops.filter((x) => !CAP_WORD.test(x))).toEqual([]);
  });

  it('answers the reply as the res body, which the server reader accepts, for each act', async () => {
    const b = await box((ws, f) => send(ws, f['t'] === 'kit.submit' ? ENDED_CHECK : acted({ act: f['act'] })));
    const c = await connect(world({ url: b.url }));
    await c.hello();
    let id = 4;
    for (const req of [FETCH, RELEASE, DROP]) {
      c.send({ t: 'req', id, op: 'testbox-kit', ...req });
      const r = await res(c, id);
      expect(r['ok']).toBe(true);
      expect(readTestboxKitReply(r, req), req.act).toMatchObject({ ok: true });
      id++;
    }
  });

  it('answers a reason when the box is unsupported', async () => {
    const b = await box((ws) => ws.close(1008, 'unknown frame type'));
    const c = await connect(world({ url: b.url }));
    await c.hello();
    c.send({ t: 'req', id: 4, op: 'testbox-kit', ...FETCH });
    const r = await res(c, 4);
    expect(r).toMatchObject({ ok: true, reason: 'box-unsupported' });
    expect(readTestboxKitReply(r, FETCH)).toEqual({ ok: false, reason: 'box-unsupported' });
  });

  it('refuses an off-grammar request as a bad request before any connection: nothing runs, nothing is sent', async () => {
    const b = await box();
    const w = world({ url: b.url });
    const c = await connect(w);
    await c.hello();
    const bad: Record<string, unknown>[] = [
      { act: 'fetch', installId: ID, source: { ...SOURCE, repo: '../etc/passwd' } },
      { act: 'fetch', installId: ID, source: { ...SOURCE, path: '../x' } },
      { act: 'fetch', installId: ID, source: { ...SOURCE, extra: 1 } },
      { act: 'fetch', installId: ID },
      { act: 'fetch', installId: 'short', source: SOURCE },
      { act: 'fetch', installId: ID, source: SOURCE, url: 'ws://elsewhere.invalid' },
      { act: 'release', installId: ID },
      { act: 'release', installId: ID, tarSha256: 'xyz' },
      { act: 'drop', installId: ID, tarSha256: HASH },
      { act: 'swap', installId: ID },
      {},
    ];
    let id = 10;
    for (const body of bad) {
      c.send({ t: 'req', id, op: 'testbox-kit', ...body });
      expect(await res(c, id), JSON.stringify(body)).toMatchObject({ ok: false, err: 'bad-request' });
      id++;
    }
    expect(w.calls()).toEqual([]);
    expect(b.sockets).toEqual([]);
    expect(b.frames).toEqual([]);
  });
});

describe('the testbox-kit op is not an exec path', () => {
  const code = (src: string): string => src.split('\n').filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l)).map((l) => l.replace(/\s\/\/.*$/, '')).join('\n');
  const EXEC_PATH = /\b(?:isExecAllowed|runExec|resolveSpawnCmd|checkPath)\s*\(|\bEXEC_WHITELIST\b|child_process|\bspawn\s*\(|\bexecFile\s*\(/;
  it('the op module names no exec-surface symbol, and its case in the agent calls the op body once', () => {
    const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
    const kitOp = code(readFileSync(path.join(src, 'testboxKitOp.ts'), 'utf8'));
    expect(kitOp).not.toMatch(EXEC_PATH);
    const server = readFileSync(path.join(src, 'server.ts'), 'utf8');
    const at = server.indexOf("case 'testbox-kit': {", server.indexOf('async function handleReq('));
    expect(at).toBeGreaterThanOrEqual(0);
    const rest = server.slice(at);
    const body = rest.slice(0, /\n    (?:case '|default:)/.exec(rest.slice(10))!.index + 10);
    expect(code(body)).not.toMatch(EXEC_PATH);
    expect(code(body).match(/\bkitTestbox\s*\(/g)?.length).toBe(1);
  });
});
