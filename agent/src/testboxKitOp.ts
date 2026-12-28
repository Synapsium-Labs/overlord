// Kit W25 (plan docs/superpowers/plans/2026-12-18-kit-w25-install.md, Task 5; D-9954). L3: the fleet agent's `testbox-kit`
// op, the `testbox-capture` op's sibling (`testboxOp.ts#captureTestbox`): the same settings read through the same fixed
// settings spawn, the same connection, hello and status answer (the helpers are `testboxOp.ts`'s, shared, not copied), and
// then ONE frame for the request `validateReq` read through `readTestboxKitReq`:
//   - `fetch`: one `kit.submit`; the box's `kit.state` frames for that install are read until its `refused` or `ended` one
//     (a `queued` or `running` one is ignored), within `TESTBOX_KIT_DEADLINE_MS`;
//   - `release` or `drop`: one `kit.act`; the box's one `kit.acted` for that install and act, within
//     `TESTBOX_KIT_ACT_DEADLINE_MS`.
// The source, the install id and the hash are used only inside that one frame: they reach no spawn, no path and no
// environment. The only spawn is the fixed settings printer `readKnobs` runs (agent/CLAUDE.md, the `testbox` ops' class);
// nothing here names an exec path. Never throws.
//
// What the op came to is the wire's `{ reply }` or `{ reason }` (`readTestboxKitReply`). Before the frame was sent, any fault
// (no settings, no connection, hello or status answer) is `transport`. After it: the deadline is `timeout`; a close with the
// policy code (1008), and a frame for this install that the box's frame reader refuses, is `box-unsupported` (a box that
// predates the kit frames closes on `kit.submit` as a policy refusal); any other close or drop, and a failed connection, is
// `transport` (the box may have restarted, or acted: the server reads a release's `transport` as unknown).
import os from 'node:os';
import {
  TESTBOX_KIT_ACT_DEADLINE_MS, TESTBOX_KIT_DEADLINE_MS, readTestboxKitReply, type TestboxKitReq,
} from '../../shared/agent-protocol.js';
import { readTestboxFrame } from '../../shared/testbox.js';
import { POLICY_CLOSE_CODE, boxTarget, readKnobs, wsUrl, type BoxTarget, type TestboxOpSeams } from './testboxOp.js';

/** What the op's `res` body carries: the box's frame, or why there is none (the server's `no-op` is never sent). */
export type TestboxKitOpAnswer =
  | { readonly reply: Record<string, unknown> }
  | { readonly reason: 'timeout' | 'transport' | 'box-unsupported' };

/** What the kit op's tests may replace: the two waits. */
export interface TestboxKitSeams {
  /** How long to wait, after a `kit.submit`, for the fetch's `refused` or `ended` state. */
  readonly kitDeadlineMs?: number;
  /** How long to wait, after a `kit.act`, for its `kit.acted`. */
  readonly kitActDeadlineMs?: number;
}

type Reason = Extract<TestboxKitOpAnswer, { reason: string }>['reason'];

/** The one frame the request is sent as. */
function frameOf(req: TestboxKitReq): Record<string, unknown> {
  if (req.act === 'fetch') return { t: 'kit.submit', installId: req.installId, source: req.source };
  return { t: 'kit.act', installId: req.installId, act: req.act, tarSha256: req.act === 'release' ? req.tarSha256 : null };
}

/** One connection: the hello, the status answer, the one frame, then this install's answer. Frames of another type, for
 *  another install or (for an act) another act are not this call's and are ignored. */
function callBoxKit(t: BoxTarget, req: TestboxKitReq, waitMs: number): Promise<TestboxKitOpAnswer> {
  return new Promise((resolve) => {
    let done = false;
    let submitted = false;
    let ws: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (a: TestboxKitOpAnswer): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(); } catch { /* closed */ }
      resolve(a);
    };
    const fail = (reason: Reason): void => finish({ reason });
    timer = setTimeout(() => fail(submitted ? 'timeout' : 'transport'), t.deadlineMs);
    try { ws = new WebSocket(wsUrl(t.url)); } catch {
      fail('transport');
      return;
    }
    ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'hello', token: t.token })));
    ws.addEventListener('message', (e) => {
      const text = typeof e.data === 'string' ? e.data : Buffer.from(e.data as ArrayBuffer).toString('utf8');
      if (!submitted) {
        const r = readTestboxFrame(text);
        if (!r.ok || r.value.t !== 'status') { fail('transport'); return; }
        submitted = true;
        clearTimeout(timer);
        timer = setTimeout(() => fail('timeout'), waitMs);
        ws.send(JSON.stringify(frameOf(req)));
        return;
      }
      // Whether a frame is this call's is read off its own fields, so a frame the reader refuses is still told apart.
      let raw: unknown;
      try { raw = JSON.parse(text); } catch { return; }
      if (typeof raw !== 'object' || raw === null) return;
      const o = raw as { t?: unknown; installId?: unknown; act?: unknown };
      if (o.t !== (req.act === 'fetch' ? 'kit.state' : 'kit.acted') || o.installId !== req.installId) return;
      if (req.act !== 'fetch' && o.act !== req.act) return;
      const r = readTestboxFrame(text);
      if (!r.ok) { fail('box-unsupported'); return; }
      const f = r.value;
      if (f.t === 'kit.state' && (f.state === 'queued' || f.state === 'running')) return;
      // The server's reader is the judge of an answer: one it would refuse is no answer.
      const answer = { reply: f as unknown as Record<string, unknown> };
      if (readTestboxKitReply(answer, req) === null) { fail('box-unsupported'); return; }
      finish(answer);
    });
    // Only the box's policy refusal of a frame it does not know (1008) says the box is too old; any other close or drop, a
    // restart, a network fault or a proxy timeout among them, is a lost connection and the box may have acted: `transport`.
    ws.addEventListener('close', (e) => fail(submitted && e.code === POLICY_CLOSE_CODE ? 'box-unsupported' : 'transport'));
    ws.addEventListener('error', () => fail('transport'));
  });
}

/** The `testbox-kit` op: the request's one frame on the box named by the fleet host's settings, and the box's answer or the
 *  word for why there is none. Spawns only the settings printer; reads only the token file. Never throws. */
export async function kitTestbox(
  req: TestboxKitReq, seams: TestboxOpSeams & TestboxKitSeams, home: string = os.homedir(),
): Promise<TestboxKitOpAnswer> {
  try {
    const knobs = await readKnobs(home, seams.agentPath, seams);
    const target = boxTarget(home, knobs);
    if (!('url' in target)) return { reason: 'transport' };
    const waitMs = req.act === 'fetch' ? (seams.kitDeadlineMs ?? TESTBOX_KIT_DEADLINE_MS) : (seams.kitActDeadlineMs ?? TESTBOX_KIT_ACT_DEADLINE_MS);
    return await callBoxKit(target, req, waitMs);
  } catch {
    return { reason: 'transport' };
  }
}
