// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.4). L3: the fleet agent's
// `testbox-twg` op, the `testbox-kit` op's sibling (`testboxKitOp.ts`): the same settings read, connection, hello and status answer.
//
// IT IS TWO REQUESTS OVER ONE BOX CONNECTION, because the box takes a signed frame only with the one-time value it gave on that connection.
// `value` opens the connection, asks for the value and answers it with a random handle; `send` puts the signed text on the connection that
// handle names, waits for the box's `twg.state` and closes it. A handle works once. A connection nobody sends on is closed when the value
// can no longer work, and at most `MAX_OPEN` wait.
//
// The agent signs nothing and reads neither the text nor the signature: a session on this host can call the box too, which is why the box
// asks for the server's signature and the agent only relays. The text reaches no spawn, path, argv or environment, and no log line; the only
// spawn is the fixed settings printer (agent/CLAUDE.md, the `testbox` ops' class). Never throws.
//
// The reasons are `testbox-kit`'s: before the box's status answer any fault is `transport`; after it a close with the policy code (1008), and a
// frame of ours the box's reader refuses, is `box-unsupported`, the deadline is `timeout`, and any other close is `transport`.
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { TESTBOX_TWG_DEADLINE_MS, type TestboxTwgReq } from '../../shared/agent-protocol.js';
import { readTestboxFrame, type TestboxFrame } from '../../shared/testbox.js';
import { TWG_VALUE_MS } from '../../shared/twgStaging.js';
import { POLICY_CLOSE_CODE, boxTarget, readKnobs, wsUrl, type BoxTarget, type TestboxOpSeams } from './testboxOp.js';

type Reason = 'timeout' | 'transport' | 'box-unsupported';
export type TestboxTwgOpAnswer = { readonly reply: Record<string, unknown>; readonly handle?: string } | { readonly reason: Reason };

/** What the op's tests may replace: the wait for a state, and how long an unused connection is kept. */
export interface TestboxTwgSeams {
  readonly twgDeadlineMs?: number;
  readonly twgHoldMs?: number;
}

/** The most connections that wait for their `send`. The server asks one at a time; more is a caller's fault, and the oldest gives way. */
const MAX_OPEN = 8;

/** One connection to the box after its status answer. */
interface Line {
  /** Sends one frame and waits for the box's `t` frame. */
  ask(frame: object, t: TestboxFrame['t'], waitMs: number): Promise<{ readonly frame: TestboxFrame } | { readonly reason: Reason }>;
  close(): void;
  onClose(f: () => void): void;
}

/** Opens a line: the connection, the hello and the status answer, within the settings' own deadline. */
function openLine(t: BoxTarget): Promise<Line | null> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try { ws = new WebSocket(wsUrl(t.url)); } catch { resolve(null); return; }
    let open = false;
    let over: Reason | null = null;
    let waiting: { t: string; done: (a: { frame: TestboxFrame } | { reason: Reason }) => void } | null = null;
    const closed: (() => void)[] = [];
    const close = (): void => { try { ws.close(); } catch { /* closed */ } };
    const end = (why: Reason): void => {
      if (over !== null) return;
      over = why;
      clearTimeout(timer);
      close();
      if (!open) resolve(null);
      waiting?.done({ reason: why });
      for (const f of closed) f();
    };
    const timer = setTimeout(() => end('transport'), t.deadlineMs);
    const line: Line = {
      ask: (frame, want, waitMs) => new Promise((settle) => {
        if (over !== null) { settle({ reason: 'transport' }); return; }
        const late = setTimeout(() => end('timeout'), waitMs);
        waiting = { t: want, done: (a) => { clearTimeout(late); waiting = null; settle(a); } };
        ws.send(JSON.stringify(frame));
      }),
      close: () => end('transport'),
      onClose: (f) => { closed.push(f); },
    };
    ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'hello', token: t.token })));
    ws.addEventListener('message', (e) => {
      const text = typeof e.data === 'string' ? e.data : Buffer.from(e.data as ArrayBuffer).toString('utf8');
      if (!open) {
        const r = readTestboxFrame(text);
        if (!r.ok || r.value.t !== 'status') { end('transport'); return; }
        open = true;
        clearTimeout(timer);
        resolve(line);
        return;
      }
      // Whether a frame is the one waited for is read off its own type, so one the reader refuses is still told apart.
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { return; }
      if (waiting === null || typeof raw !== 'object' || raw === null || (raw as { t?: unknown }).t !== waiting.t) return;
      const r = readTestboxFrame(text);
      if (r.ok) waiting.done({ frame: r.value }); else end('box-unsupported');
    });
    ws.addEventListener('close', (e) => end(open && e.code === POLICY_CLOSE_CODE ? 'box-unsupported' : 'transport'));
    ws.addEventListener('error', () => end('transport'));
  });
}

/** The op, and the connections that wait for their `send`, one for the agent's process. */
export interface TestboxTwgOp {
  run(req: TestboxTwgReq, seams: TestboxOpSeams & TestboxTwgSeams, home?: string): Promise<TestboxTwgOpAnswer>;
  /** Closes every connection that waits. */
  close(): void;
}

export function testboxTwgOpOf(): TestboxTwgOp {
  const held = new Map<string, { line: Line; timer: ReturnType<typeof setTimeout> }>();
  /** The connection of `handle`, which is no longer waiting. */
  const take = (handle: string): Line | null => {
    const h = held.get(handle);
    if (h === undefined) return null;
    held.delete(handle);
    clearTimeout(h.timer);
    return h.line;
  };

  const value = async (seams: TestboxOpSeams & TestboxTwgSeams, home: string): Promise<TestboxTwgOpAnswer> => {
    const target = boxTarget(home, await readKnobs(home, seams.agentPath, seams));
    if (!('url' in target)) return { reason: 'transport' };
    const line = await openLine(target);
    if (line === null) return { reason: 'transport' };
    const got = await line.ask({ t: 'twg.value-ask' }, 'twg.value', target.deadlineMs);
    if ('reason' in got) return got;
    const handle = randomBytes(24).toString('base64url');
    const timer = setTimeout(() => take(handle)?.close(), seams.twgHoldMs ?? TWG_VALUE_MS);
    held.set(handle, { line, timer });
    line.onClose(() => { take(handle); });
    for (const old of [...held.keys()].slice(0, -MAX_OPEN)) take(old)?.close();
    return { reply: got.frame as unknown as Record<string, unknown>, handle };
  };

  return {
    async run(req, seams, home = os.homedir()) {
      try {
        if (req.act === 'value') return await value(seams, home);
        const line = take(req.handle);
        if (line === null) return { reason: 'transport' };
        const got = await line.ask({ t: 'twg.staging', signed: req.signed, signature: req.signature }, 'twg.state', seams.twgDeadlineMs ?? TESTBOX_TWG_DEADLINE_MS);
        line.close();
        return 'reason' in got ? got : { reply: got.frame as unknown as Record<string, unknown> };
      } catch {
        return { reason: 'transport' };
      }
    },
    close() { for (const handle of [...held.keys()]) take(handle)?.close(); },
  };
}
