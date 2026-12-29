// L4 delivery, context C12 (Kit): the staging run as this server drives it (Kit wave 23 PR B, slice 4; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 5.4 and 5.5): one job at a time, asked for through the fleet agent
// until it ends. `twgStagingJudge.ts` decides what its report comes to, and `twgRecords.ts` keeps the job, the verdict and both reports.
//
// EACH FRAME IS SIGNED FOR ONE VALUE. The box gives a value on a connection, and the frame that names it goes out on the same one. The
// operator's switch against signing is read before each frame: while it stands nothing is sent and the last step known is kept.
//
// THE DEVICE CODE IS ANSWERED ONCE, to the caller of `start`, and is held nowhere here: no record, no line and no later answer has it.
//
// WHAT ENDS A JOB is the box's own word, never a silence: an ask that failed is made again. The record is written before the start is
// sent, so a server that stops in between takes the job up again, and a start whose answer was lost is cancelled rather than forgotten.
//
// A STOP HOLDS OVER A START UNDER WAY. Before the start's frame has left, the stop ends the job here and no frame leaves. After it, the box
// is told, and the job goes on until the box says that it ended. Either way the start answers that it was stopped, and never the code.
import { randomBytes } from 'node:crypto';
import type { TestboxTwgFailure, TestboxTwgReply, TestboxTwgReq } from '../../../shared/agent-protocol.js';
import { TWG_REFUSALS, type RouteRefusal, type TwgRefusal } from '../../../shared/refusal.js';
import {
  readTwgStagingReport, readTwgStagingStart, twgGrantMayRemain, TWG_STAGING_END_MAP, TWG_STAGING_RUN_MAP, TWG_STAGING_STEP_MAP, type TwgStagingAct, type TwgStagingAnswer,
  type TwgStagingEnd, type TwgStagingSigned, type TwgStagingStart, type TwgStagingStateFrame, type TwgStagingStep,
} from '../../../shared/twgStaging.js';
import type { TwgHost } from './twgArm.js';
import type { TwgRecords } from './twgRecords.js';
import { readTwgJudged, readTwgLimited, twgReportIsOurs, twgStagingJudged, type TwgStagingPins } from './twgStagingJudge.js';

/** How long this server waits between two asks. CHOSEN, not measured: a full run takes minutes. */
export const TWG_POLL_MS = 3_000;

/** The `staging-job` record. `start` holds the values the operator entered while the run goes on, so its report is still searched for them
 *  after a restart, and is null once it has ended. `act` is what the next ask is: a job that was told to stop is told again until it ends. */
interface JobRecord {
  v: 1; id: string; run: TwgStagingStart['run']; step: TwgStagingStep; end: TwgStagingEnd | null; grantMayRemain: boolean;
  act: 'ask' | 'cancel'; start: TwgStagingStart | null;
}
function readJob(v: unknown): JobRecord | null {
  if (typeof v !== 'object' || v === null) return null;
  const j = v as Partial<Record<keyof JobRecord, unknown>>;
  const word = (map: object, x: unknown): boolean => typeof x === 'string' && Object.hasOwn(map, x);
  const start = j.start === null ? null : readTwgStagingStart(j.start);
  const holds = j.v === 1 && typeof j.id === 'string' && word(TWG_STAGING_RUN_MAP, j.run) && word(TWG_STAGING_STEP_MAP, j.step)
    && (j.end === null || word(TWG_STAGING_END_MAP, j.end)) && typeof j.grantMayRemain === 'boolean' && (j.act === 'ask' || j.act === 'cancel')
    && (j.end !== null || start !== null);
  return holds ? { ...(j as JobRecord), start } : null;
}

export interface TwgStagingDeps {
  readonly records: TwgRecords;
  /** The fleet agent's operation. It never rejects. */
  readonly box: <R extends TestboxTwgReq>(req: R) => Promise<TestboxTwgReply<R>>;
  /** The signed text and its signature, or null for a frame out of shape. */
  readonly sign: (frame: Omit<TwgStagingSigned, 'key'>) => { signed: string; signature: string } | null;
  /** The operator's switch against signing stands. */
  readonly signingOff: () => boolean;
  readonly host: () => TwgHost;
  /** The recorded contract holds every operation of the pinned release. */
  readonly contractHolds: () => boolean;
  readonly pins: TwgStagingPins;
  readonly now: () => number;
  readonly pollMs: number;
  /** A pass was stored. It never rejects. */
  readonly passed: () => Promise<void>;
}

export type TwgStagingStartAnswer =
  | { kind: 'started'; job: string; url: string; code: string; expiresAt: number }
  | { kind: 'refused'; word: RouteRefusal; detail?: string };

export interface TwgStaging {
  start(values: unknown): Promise<TwgStagingStartAnswer>;
  /** Tells the run to stop. `cancelled` false: none was under way. */
  cancel(): Promise<{ kind: 'asked'; cancelled: boolean } | { kind: 'refused'; word: RouteRefusal }>;
  answer(): TwgStagingAnswer;
  /** Takes up a run a former process left. */
  resume(): void;
  /** Asks no more. Settles once nothing here is under way. */
  stop(): Promise<void>;
}

/** The word a door answers for an ask that brought no state back. */
const FAILURE_WORDS: Readonly<Record<TestboxTwgFailure, RouteRefusal>> = {
  'no-op': 'fleet-not-ready', timeout: 'timeout', transport: 'unreachable', 'box-unsupported': 'box-unsupported',
};
type Asked = { kind: 'state'; state: TwgStagingStateFrame } | { kind: 'none'; word: RouteRefusal; sent: boolean };

export function makeTwgStaging(d: TwgStagingDeps): TwgStaging {
  let job: JobRecord | null | undefined;
  /** A start this process is making and has not answered yet, and whether its frame has left. */
  let starting = false;
  let startSent = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  /** Why the last ask brought nothing back, for the page. */
  let trouble: RouteRefusal | null = null;
  const underWay = new Set<Promise<unknown>>();

  const recorded = (kind: 'staging-job' | 'staging' | 'staging-limited'): unknown => { const r = d.records.read(kind); return r.kind === 'read' ? r.value : undefined; };
  const current = (): JobRecord | null => (job ??= readJob(recorded('staging-job')));
  const live = (): JobRecord | null => { const j = current(); return j !== null && j.end === null ? j : null; };
  const keep = (next: JobRecord | null): boolean => { job = next; return d.records.write('staging-job', next); };
  const held = <T>(p: Promise<T>): Promise<T> => { underWay.add(p); return p.finally(() => underWay.delete(p)); };
  /** Whether the live record still wants this job to go on: it has not ended, and nobody told it to stop. */
  const wanted = (id: string): boolean => { const j = live(); return j !== null && j.id === id && j.act !== 'cancel'; };

  async function ask(act: TwgStagingAct, j: JobRecord): Promise<Asked> {
    if (d.signingOff()) return { kind: 'none', word: 'twg-signing-off', sent: false };
    const given = await d.box({ act: 'value' });
    if (!given.ok) return { kind: 'none', word: FAILURE_WORDS[given.reason], sent: false };
    if (d.signingOff()) return { kind: 'none', word: 'twg-signing-off', sent: false };
    if (act === 'start' && !wanted(j.id)) return { kind: 'none', word: 'twg-staging-stopped', sent: false };
    const pair = d.sign({ act, jobId: j.id, value: given.reply.value, expiresAt: given.reply.expiresAt, manifest: d.pins.manifest, start: act === 'start' ? j.start : null });
    if (pair === null) return { kind: 'none', word: 'internal', sent: false };
    if (act === 'start') startSent = true;
    const got = await d.box({ act: 'send', handle: given.handle, ...pair });
    if (!got.ok) return { kind: 'none', word: FAILURE_WORDS[got.reason], sent: true };
    const { jobId, refusal } = got.reply;
    // A frame the box would not read names no job.
    return jobId === j.id || (jobId === '' && refusal !== null) ? { kind: 'state', state: got.reply } : { kind: 'none', word: 'twg-unreadable', sent: true };
  }
  /** The box's own word, or `twg-unreadable` for one this server does not know. */
  const wordOf = (refusal: string): TwgRefusal => (Object.hasOwn(TWG_REFUSALS, refusal) ? refusal as TwgRefusal : 'twg-unreadable');

  /** What the box said of a job, taken once. An answer for a job that is no longer this one, or has ended, says nothing. */
  function take(id: string, s: TwgStagingStateFrame): void {
    const j = live();
    if (stopped || j === null || j.id !== id) return;
    if (s.refusal !== null) { trouble = wordOf(s.refusal); return; }
    trouble = null;
    // While the start is still out, a box that knows no such job has only not read it yet.
    if (!s.known) { if (!starting) over(j, 'box-restarted', true); return; }
    if (s.end === null) { if (s.step !== null && s.step !== j.step) keep({ ...j, step: s.step }); return; }

    const read = readTwgStagingReport(s.report, j.start!);
    const report = read !== null && twgReportIsOurs(read, j.id, d.pins) ? read : null;
    if (s.end !== 'reported') { over(j, s.end, twgGrantMayRemain(report)); return; }
    if (report === null) { over(j, 'report-refused', true); return; }
    // The report before the job's end: one that was not kept is asked for again, since the box keeps it until its next run.
    const at = d.now();
    const judged = twgStagingJudged(report, at);
    if (!(j.run === 'full' ? d.records.write('staging', judged) : d.records.write('staging-limited', { v: 1, report, at }))) return;
    over(j, 'reported', twgGrantMayRemain(report));
    if (j.run === 'full' && judged.verdict === 'passed') void held(d.passed());
  }
  function over(j: JobRecord, end: TwgStagingEnd, grantMayRemain: boolean): void {
    keep({ ...j, step: 'ended', end, grantMayRemain, start: null });
    console.warn(`ccrc-server: twg: the staging run ended (${j.run}, ${end})`);
  }

  function again(): void {
    clearTimeout(timer);
    if (stopped || starting || live() === null) return;
    timer = setTimeout(() => { void held(look()).finally(again); }, d.pollMs);
    timer.unref();
  }
  async function look(): Promise<void> {
    const j = live();
    if (j === null || starting) return;
    const a = await ask(j.act, j);
    if (a.kind === 'state') take(j.id, a.state);
    else trouble = a.word;
  }

  async function start(values: unknown): Promise<TwgStagingStartAnswer> {
    const no = (word: RouteRefusal, detail?: string): TwgStagingStartAnswer => ({ kind: 'refused', word, ...(detail === undefined ? {} : { detail }) });
    if (d.host() === 'here') return no('twg-sessions-here');
    const read = readTwgStagingStart(values);
    if (read === null) return no('twg-input-refused');
    if (!d.contractHolds()) return no('twg-contract-unmeasured');
    if (d.signingOff()) return no('twg-signing-off');
    if (starting || live() !== null) return no('twg-busy');
    const before = current();
    const j: JobRecord = { v: 1, id: randomBytes(16).toString('hex'), run: read.run, step: 'starting', end: null, grantMayRemain: false, act: 'ask', start: read };
    if (!keep(j)) { keep(before); return no('write-failed'); }
    starting = true;
    startSent = false;
    trouble = null;
    /** What stands of the job is told to stop, and one that has ended stays as it ended. */
    const tellStop = (): void => { const still = live(); if (still !== null) keep({ ...still, act: 'cancel' }); };
    try {
      const a = await ask('start', j);
      // A stop came during the wait: what the job came to is the stop's to say, so no older record is written back over it.
      const stoppedMeanwhile = !wanted(j.id);
      if (a.kind === 'none') {
        // Nothing went out, so there is no run; or it did and may have started, and without its code it is no use to anyone.
        if (a.sent) tellStop(); else if (!stoppedMeanwhile) keep(before);
        return no(stoppedMeanwhile ? 'twg-staging-stopped' : a.word);
      }
      const { state } = a;
      if (state.refusal !== null) {
        if (stoppedMeanwhile) {
          const still = live();
          if (still !== null) over(still, 'cancelled', false);
          return no('twg-staging-stopped');
        }
        keep(before);
        return no(wordOf(state.refusal), wordOf(state.refusal) === 'twg-unreadable' ? 'the test box refused with a word this server does not know' : undefined);
      }
      take(j.id, state);
      if (stoppedMeanwhile) return no('twg-staging-stopped');
      if (state.prompt === null) { tellStop(); return no('twg-sign-in-unreadable'); }
      return { kind: 'started', job: j.id, ...state.prompt };
    } finally {
      starting = false;
      again();
    }
  }

  async function cancel(): Promise<{ kind: 'asked'; cancelled: boolean } | { kind: 'refused'; word: RouteRefusal }> {
    const j = live();
    if (d.signingOff()) return { kind: 'refused', word: 'twg-signing-off' };
    if (j === null) return { kind: 'asked', cancelled: false };
    if (starting && !startSent) { over(j, 'cancelled', false); return { kind: 'asked', cancelled: true }; }
    keep({ ...j, act: 'cancel' });
    const a = await ask('cancel', j);
    if (a.kind === 'state') take(j.id, a.state);
    else trouble = a.word;
    // An ask that brought nothing back is made again with the next look, so the stop is on its way either way.
    return { kind: 'asked', cancelled: true };
  }

  return {
    start: (values) => held(start(values)),
    cancel: () => held(cancel()),
    answer() {
      const j = current();
      const staging = recorded('staging');
      const full = readTwgJudged(staging);
      return {
        ok: true,
        job: j === null ? null : { id: j.id, run: j.run, step: j.step, end: j.end, grantMayRemain: j.grantMayRemain, ...(j.end === null && trouble !== null ? { trouble } : {}) },
        full, limited: readTwgLimited(recorded('staging-limited')), signingOff: d.signingOff(),
        ...(full !== null && (full.report.manifest !== d.pins.manifest || full.report.runDigest !== d.pins.runDigest) ? { stale: true as const } : {}),
      };
    },
    resume: again,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await Promise.allSettled([...underWay]);
    },
  };
}
