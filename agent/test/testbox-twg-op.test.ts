// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.4): the fleet agent's `testbox-twg`
// op over a stand-in box, for what the pinned cases do not measure: how long a connection that holds a one-time value waits for its `send`,
// how often its handle works, and how many wait at once. Its settings printer is a fixture's; nothing reaches a real box or a real tool.
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { WebSocketServer, type WebSocket as WsSocket } from 'ws';
import { TESTBOX_PROTO, type StatusAnswer } from '../../shared/testbox.js';
import { boundedExec } from '../src/testbox/exec.js';
import { testboxTwgOpOf } from '../src/testboxTwgOp.js';
import { makeFixture } from './helpers.js';

const STATUS: StatusAnswer = {
  t: 'status', state: 'ok', reason: null, serviceVersion: '1.0.0', proto: TESTBOX_PROTO, release: 'v0.0.900',
  tools: { node: '22.99.1', npm: '10.9.0', tmux: '3.4', git: '2.43.0', python3: '3.12.3', chrome: '131.0.6778.85' },
  sync: { state: 'idle', detail: null, at: null }, runs: { inProgress: 0, limit: 2 }, queueDepth: 0,
  pristine: [], failedKeys: [], heldRunUsers: [], repositories: [{ name: 'project-a', mirrorPath: '/srv/mirror/project-a.git' }],
};
const FAILED = { reason: 'transport' };

const closing: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const c of closing.splice(0)) await c(); });

/** A box that gives each connection a value and answers a signed frame, the op, and a fixture home whose settings name that box. */
async function rig(twgHoldMs?: number) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  const signed: string[] = [];
  let given = 0;
  let closed = 0;
  wss.on('connection', (ws: WsSocket) => {
    ws.on('close', () => { closed += 1; });
    ws.on('message', (raw) => {
      const f = JSON.parse(String(raw)) as { t: string; signed?: string };
      if (f.t === 'hello') ws.send(JSON.stringify(STATUS));
      if (f.t === 'twg.value-ask') { given += 1; ws.send(JSON.stringify({ t: 'twg.value', value: `${'v'.repeat(42)}${String(given)}`, expiresAt: 99 })); }
      if (f.t === 'twg.staging') {
        signed.push(f.signed!);
        ws.send(JSON.stringify({ t: 'twg.state', jobId: 'a'.repeat(32), refusal: null, known: true, step: 'reads', prompt: null, end: null, report: null }));
      }
    });
  });
  const home = makeFixture().home;
  mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const launcher = path.join(home, '.local', 'bin', 'ccrc');
  writeFileSync(launcher, '#!/bin/sh\ncat "$HOME/knobs.out"\n');
  chmodSync(launcher, 0o755);
  writeFileSync(path.join(home, '.ccrc', 'testbox.token'), 'fixture-token\n');
  writeFileSync(path.join(home, 'knobs.out'), [
    ['CCRC_TESTBOX_URL', '', `ws://127.0.0.1:${String((wss.address() as { port: number }).port)}`, 'the fixture'],
    ['CCRC_TESTBOX_TOKEN_FILE', '~/.ccrc/testbox.token', '~/.ccrc/testbox.token', 'default'],
    ['CCRC_TESTBOX_STATUS_DEADLINE', '3s', '5s', 'the fixture'], ['CCRC_TESTBOX_POLL', '30s', '45s', 'the fixture'],
  ].map((f) => `${f.join('\x1f')}\n`).join(''));
  const op = testboxTwgOpOf();
  closing.push(() => new Promise<void>((r) => { op.close(); for (const c of wss.clients) c.terminate(); wss.close(() => r()); }));
  const seams = { exec: boundedExec, agentPath: '/usr/bin:/bin', userBus: {}, now: () => 0, twgDeadlineMs: 5_000, ...(twgHoldMs === undefined ? {} : { twgHoldMs }) };
  return {
    signed, closed: () => closed,
    value: async (): Promise<string> => {
      const a = await op.run({ act: 'value' }, seams, home);
      expect(a, JSON.stringify(a)).toMatchObject({ reply: { t: 'twg.value' }, handle: expect.any(String) as string });
      return (a as { handle: string }).handle;
    },
    send: (handle: string, text = 'signed') => op.run({ act: 'send', handle, signed: text, signature: 'c2ln' }, seams, home),
  };
}
async function until(fn: () => boolean, what: string, ms = 10_000): Promise<void> {
  for (const end = Date.now() + ms; !fn();) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 20)); }
}

describe('the staging op\'s handles', () => {
  it('work once: a second send on one reaches no box, and its connection is closed', async () => {
    const r = await rig();
    const handle = await r.value();
    expect(await r.send(handle, 'first')).toMatchObject({ reply: { t: 'twg.state', known: true } });
    expect(await r.send(handle, 'second')).toEqual(FAILED);
    expect(r.signed).toEqual(['first']);
    await until(() => r.closed() === 1, 'the connection\'s end');
  });
  it('are gone at their first use, not at its answer: of two sends at once, one reaches the box', async () => {
    const r = await rig();
    const handle = await r.value();
    const [first, second] = await Promise.all([r.send(handle, 'first'), r.send(handle, 'second')]);
    expect(first).toMatchObject({ reply: { t: 'twg.state', known: true } });
    expect(second).toEqual(FAILED);
    expect(r.signed).toEqual(['first']);
  });
  it('wait eight at a time: a ninth takes the oldest one\'s place, whose connection is closed and whose handle is refused', async () => {
    const r = await rig();
    const handles: string[] = [];
    for (let i = 0; i < 8; i++) handles.push(await r.value());
    expect(new Set(handles).size).toBe(8);
    expect(r.closed()).toBe(0);
    handles.push(await r.value());
    await until(() => r.closed() === 1, 'the oldest connection\'s end');
    expect(await r.send(handles[0]!)).toEqual(FAILED);
    expect(r.signed).toEqual([]);
    for (const h of [handles[1]!, handles[8]!]) expect(await r.send(h)).toMatchObject({ reply: { t: 'twg.state' } });
  });
  it('end with their value: a connection nobody sends on is closed, and its handle is refused', async () => {
    const r = await rig(150);
    const handle = await r.value();
    await until(() => r.closed() === 1, 'the connection\'s end');
    expect(await r.send(handle)).toEqual(FAILED);
    expect(r.signed).toEqual([]);
  });
});

it('the op\'s file imports nothing that starts a process: its one spawn is the settings printer\'s, through the shared op', () => {
  const text = readFileSync(path.resolve('src', 'testboxTwgOp.ts'), 'utf8');
  const from = [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
  expect(from).toEqual([
    'node:crypto', 'node:os', '../../shared/agent-protocol.js', '../../shared/testbox.js', '../../shared/twgStaging.js', './testboxOp.js',
  ]);
  expect(text).not.toMatch(/child_process|\bspawn\s*\(|\bexecFile\b/);
});
