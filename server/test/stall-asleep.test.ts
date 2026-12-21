// The stall watch's `asleep` arm (D-9723): a worker the waiting-worker sleep lane put to sleep on a run that is
// still open was held `lifecycle-stopped` for good, so a run could sit `working` for weeks once the sleep lane's own
// notices (`WORKER_ASLEEP_MAILS_PER_RUN`) were spent. The arm keys on the sleep's own instant (`asleepSince`, the
// registry's hibernated time): ASLEEP_STALL_MS after it, ONE report to the run's coordinator asking it to close, abandon or
// wake the run; ASLEEP_OPERATOR_MS after that report, if the worker still sleeps on the same open run, ONE operator push.
// A wave-2 arm: shadow until `stall-watch-w2-live` (D-3605), and its coordinator mail holds under `mail-disabled`.
import { describe, it, expect } from 'vitest';
import {
  stallVerdict, stallNotifyDelivery, stallFacts, stallReportKind, stallPushRoute, isStallKebab, rungRecipient, STALL_REPORT_PREFIX,
} from '../src/coord/stall.js';
import type {
  StallArming, StallInput, StallNotice, StallRunRow, StallVerdict, StallWorker, TurnMarkRead, StallW2Facts,
} from '../src/coord/stall.js';
import {
  stallAsleepStep, stallAsleepReportMail, stallAsleepPushText, ASLEEP_STALL_MS, ASLEEP_OPERATOR_MS, type StallAsleepNotify,
} from '../src/coord/stallAsleep.js';
import { STALL_ARMS } from '../../shared/stall-watch.js';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-14T12:00:00Z');
const WORKER = 'demo-worker';
const COORD = 'demo-calm-mesa';
const DISPATCHED = NOW - 40 * DAY;
const ASLEEP_AT = NOW - 8 * DAY;

const W2_LIVE: StallArming = { disabled: false, live: true, escalate: true, w2Live: true };
const ARMED_W1: StallArming = { disabled: false, live: true, escalate: true, w2Live: false };

function runRow(over: Partial<StallRunRow> = {}): StallRunRow {
  return {
    id: 4242, kind: 'work', state: 'working', sessionId: WORKER, claimedBy: COORD, dispatchedAt: DISPATCHED,
    program: 'demo-program', wave: 3, waveOf: 5, project: 'demo', workspace: 'demo-ws', ...over,
  };
}
type PresentWorker = Extract<StallWorker, { present: true }>;
function stoppedWorker(over: Partial<PresentWorker> = {}): PresentWorker {
  return {
    present: true, unmeasured: false, lifecycle: 'stopped', limits: { five: 1, seven: 2 }, dialogPending: false,
    stranded: false, swapBlocked: false, live: { ok: false, reason: 'no-pane' }, hookAsk: { kind: 'none' },
    askRow: { kind: 'none' }, autoContinueHeldAt: null, ...over,
  };
}
const MARK: TurnMarkRead = {
  crons: 0, ok: true, sessionId: 'uuid-1', state: 'done', event: 'Stop', at: ASLEEP_AT - H, turnAt: ASLEEP_AT - 2 * H,
  stopAt: ASLEEP_AT - H, bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [],
  graceUntil: null,
};
function w2(over: Partial<StallW2Facts> = {}): StallW2Facts {
  return { mark: MARK, hook: { ok: false, reason: 'absent' }, deliveries: [], absentSince: null, deadSince: null, markUnreadableSince: null, ...over };
}
interface Over {
  primary?: Partial<StallRunRow>; worker?: StallWorker; notices?: readonly StallNotice[]; arming?: StallArming;
  paused?: boolean; noW2?: boolean;
}
function input(over: Over = {}): StallInput {
  const primary = runRow(over.primary);
  return {
    subject: { primary, runs: [primary] }, worker: over.worker ?? stoppedWorker(), mail: [], notices: over.notices ?? [],
    arming: over.arming ?? W2_LIVE, coordinationPaused: over.paused ?? false, coordinator: null, activation: { kind: 'none' },
    ...(over.noW2 === true ? {} : { w2: w2() }),
  };
}
/** The lane's two calls, in its order: the run verdict, then the arm's step over it on the hibernated time. */
const step = (inp: StallInput, asleepSince: number | null = ASLEEP_AT, now = NOW): StallVerdict | StallAsleepNotify =>
  stallAsleepStep(inp, stallVerdict(inp, now), asleepSince, now);
const notice = (mode: 'live' | 'shadow', rung: 1 | 2 | 3, key: number, at: number): StallNotice => ({ mode, arm: 'asleep', rung, key, at });
const hold = (why: string): StallVerdict => ({ act: 'hold', why } as StallVerdict);
const r1Coord = (key: number): StallAsleepNotify => ({ act: 'notify', arm: 'asleep', rung: 1, key, to: 'coordinator', coordinatorId: COORD });
const r1Op = (key: number): StallAsleepNotify => ({ act: 'notify', arm: 'asleep', rung: 1, key, to: 'operator' });
const r2Op = (key: number): StallAsleepNotify => ({ act: 'notify', arm: 'asleep', rung: 2, key, to: 'operator' });

describe('the asleep arm: its constants and vocabulary', () => {
  it('waits three days of sleep, then a day for the coordinator', () => {
    expect(ASLEEP_STALL_MS).toBe(3 * DAY);
    expect(ASLEEP_OPERATOR_MS).toBe(DAY);
  });
  it('is an arm, a kebab word and a report kind', () => {
    expect(STALL_ARMS).toContain('asleep');
    expect(isStallKebab('asleep')).toBe(true);
    expect(stallReportKind(`${STALL_REPORT_PREFIX} run 4242 — asleep: asleep 192h 0m`)).toBe('asleep');
  });
  it('rung 1 is the coordinator\'s and rung 2 the operator\'s; it has no rung 3', () => {
    expect(rungRecipient('asleep', 1)).toBe('coordinator');
    expect(rungRecipient('asleep', 2)).toBe('operator');
    expect(() => rungRecipient('asleep', 3)).toThrow(RangeError);
  });
  it('is a wave-2 arm: shadow until stall-watch-w2-live, whatever the other markers say', () => {
    expect(stallNotifyDelivery('asleep', 'coordinator', ARMED_W1, 1)).toBe('shadow');
    expect(stallNotifyDelivery('asleep', 'operator', ARMED_W1, 2)).toBe('shadow');
    expect(stallNotifyDelivery('asleep', 'coordinator', W2_LIVE, 1)).toBe('send');
    expect(stallNotifyDelivery('asleep', 'operator', W2_LIVE, 2)).toBe('send');
  });
});

describe('the asleep arm: the verdict at step (3)', () => {
  it('only a lifecycle-stopped hold is stepped: any other base verdict passes through unchanged', () => {
    const running = input({ worker: stoppedWorker({ lifecycle: 'running', live: { ok: true, word: 'busy', since: NOW - 60_000 } }) });
    expect(step(running)).toEqual(stallVerdict(running, NOW));
    const none: StallVerdict = { act: 'none' };
    expect(stallAsleepStep(input(), none, ASLEEP_AT, NOW)).toBe(none);
  });
  it('a stopped worker with no sleep instant still holds lifecycle-stopped (a deliberate stop is no sleep)', () => {
    expect(step(input(), null)).toEqual(hold('lifecycle-stopped'));
    expect(stallVerdict(input(), NOW)).toEqual(hold('lifecycle-stopped'));
  });
  it('a sleep younger than ASLEEP_STALL_MS holds lifecycle-stopped; at it, one report to the coordinator keyed on the sleep', () => {
    expect(step(input(), NOW - ASLEEP_STALL_MS + 1)).toEqual(hold('lifecycle-stopped'));
    expect(step(input(), NOW - ASLEEP_STALL_MS)).toEqual(r1Coord(NOW - ASLEEP_STALL_MS));
    expect(step(input())).toEqual(r1Coord(ASLEEP_AT));
  });
  it('rung 1 goes to the operator when the run has no claimant or coordination is paused, and then no rung 2 follows', () => {
    expect(step(input({ primary: { claimedBy: null } }))).toEqual(r1Op(ASLEEP_AT));
    expect(step(input({ paused: true }))).toEqual(r1Op(ASLEEP_AT));
    const told = [notice('live', 1, ASLEEP_AT, NOW - 3 * DAY)];
    expect(step(input({ primary: { claimedBy: null }, notices: told }))).toEqual(hold('lifecycle-stopped'));
  });
  it('after rung 1 (live or shadow), rung 2 to the operator falls due ASLEEP_OPERATOR_MS later, once', () => {
    // A shadow row stands while the arm is still shadow (`shadow-rung-accounting`, D-3572): judged under the arming that wrote it.
    for (const [mode, arming] of [['live', W2_LIVE], ['shadow', ARMED_W1]] as const) {
      const r1At = NOW - ASLEEP_OPERATOR_MS;
      expect(step(input({ arming, notices: [notice(mode, 1, ASLEEP_AT, r1At + 1)] }))).toEqual(hold('lifecycle-stopped'));
      expect(step(input({ arming, notices: [notice(mode, 1, ASLEEP_AT, r1At)] }))).toEqual(r2Op(ASLEEP_AT));
      expect(step(input({ arming, notices: [notice(mode, 1, ASLEEP_AT, r1At), notice(mode, 2, ASLEEP_AT, NOW - 1)] })))
        .toEqual(hold('lifecycle-stopped'));
    }
  });
  it('once armed, a shadow rung 1 no longer stands: the live rung 1 fires (D-3572)', () => {
    expect(step(input({ notices: [notice('shadow', 1, ASLEEP_AT, NOW - 2 * DAY)] }))).toEqual(r1Coord(ASLEEP_AT));
  });
  it('rung 2 is the operator\'s even when coordination was paused after rung 1', () => {
    expect(step(input({ paused: true, notices: [notice('live', 1, ASLEEP_AT, NOW - 2 * DAY)] }))).toEqual(r2Op(ASLEEP_AT));
  });
  it('a new sleep is a new episode: rows keyed on an older sleep count for nothing', () => {
    const older = ASLEEP_AT - 10 * DAY;
    expect(step(input({ notices: [notice('live', 1, older, older + 4 * DAY), notice('live', 2, older, older + 5 * DAY)] })))
      .toEqual(r1Coord(ASLEEP_AT));
  });
  it('only an active run draws it: a parked run\'s sleeping producer holds as before', () => {
    expect(step(input({ primary: { state: 'awaiting-review' } }))).toEqual(hold('lifecycle-stopped'));
  });
  it('without the wave-2 facts, wave 1 holds lifecycle as before', () => {
    expect(step(input({ noW2: true }))).toEqual(hold('lifecycle'));
  });
  it('a sleep instant in the future, or not a safe integer, never fires', () => {
    expect(step(input(), NOW + H)).toEqual(hold('lifecycle-stopped'));
    expect(step(input(), Number.NaN)).toEqual(hold('lifecycle-stopped'));
  });
  it('under mail-disabled, the coordinator report holds and the operator push passes', () => {
    const md: StallArming = { ...W2_LIVE, mailDisabled: true };
    expect(step(input({ arming: md }))).toEqual(hold('mail-disabled'));
    expect(step(input({ arming: md, notices: [notice('live', 1, ASLEEP_AT, NOW - 2 * DAY)] }))).toEqual(r2Op(ASLEEP_AT));
  });
});

describe('the asleep arm: its texts', () => {
  const inp = input();
  const facts = stallFacts(inp);
  it('the coordinator report is a `stall:` asleep report that asks it to close, abandon or wake the run', () => {
    const t = stallAsleepReportMail(inp, facts, r1Coord(ASLEEP_AT), NOW);
    expect(t.subject.startsWith(STALL_REPORT_PREFIX)).toBe(true);
    expect(stallReportKind(t.subject)).toBe('asleep');
    expect(t.subject).toContain('run 4242');
    expect(t.body).toContain('2026-12-06');
    expect(t.body).toMatch(/close/);
    expect(t.body).toMatch(/abandon/);
    expect(t.body).toMatch(/wake/);
  });
  it('the operator pushes name the run, the worker and how long it has slept, and rung 2 says the coordinator did not act', () => {
    const p1 = stallAsleepPushText(inp, r1Op(ASLEEP_AT), NOW);
    const p2 = stallAsleepPushText(inp, r2Op(ASLEEP_AT), NOW);
    for (const p of [p1, p2]) {
      expect(p.title).toBe('⚠ asleep › demo-ws');
      expect(p.body).toContain(WORKER);
      expect(p.body).toContain('192h 0m');
    }
    expect(p2.body).toContain(COORD);
  });
  it('each text refuses the other recipient', () => {
    expect(() => stallAsleepReportMail(inp, facts, r1Op(ASLEEP_AT), NOW)).toThrow(RangeError);
    expect(() => stallAsleepPushText(inp, r1Coord(ASLEEP_AT), NOW)).toThrow(RangeError);
  });
  it('the push route is the run route, one per rung and sleep', () => {
    expect(stallPushRoute({ arm: 'asleep', rung: 2, key: ASLEEP_AT }, WORKER, 4242)).toEqual({ kind: 'run', tag: `stall-4242-asleep-2-${ASLEEP_AT}` });
  });
});
