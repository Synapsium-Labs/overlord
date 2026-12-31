// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 5.4 and 5.5): the staging run as the
// server drives it, with the box's answers played one by one: what a failed link, a restart of this server and a report of either kind leave
// in the records, which a fresh process reads.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestboxTwgFailure } from '../../shared/agent-protocol.js';
import type { TwgStagingReport, TwgStagingSigned, TwgStagingStateFrame } from '../../shared/twgStaging.js';
import { twgStagingPassed } from '../src/kit/twgArm.js';
import { checkTwgNetwork, twgNetworkOf } from '../src/kit/twgNetwork.js';
import type { TwgRecordKind, TwgRecords } from '../src/kit/twgRecords.js';
import { makeTwgStaging, type TwgStaging, type TwgStagingDeps } from '../src/kit/twgStagingJob.js';
import { passingReport, STAGING_PINS, STAGING_START } from './twgStagingFixture.js';

const CODE = 'WXYZ-2345';
const PROMPT = { url: `https://auth.atlassian.com/oauth/activate?user_code=${CODE}`, code: CODE, expiresAt: 99 };
type Sent = Omit<TwgStagingSigned, 'key'>;
type Say = (f: Sent) => Partial<TwgStagingStateFrame> | TestboxTwgFailure;

const live: TwgStaging[] = [];
afterEach(async () => { for (const s of live.splice(0)) await s.stop(); vi.restoreAllMocks(); });

/** The records of one installation, kept as text as the database keeps them, and a server over them. `say` is the box's answer to a frame. */
function rig(o: { full?: boolean } = {}) {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const rows = new Map<TwgRecordKind, string>();
  const failing = new Set<TwgRecordKind>();
  const records: TwgRecords = {
    read: (kind) => (rows.has(kind) ? { kind: 'read', value: JSON.parse(rows.get(kind)!) as unknown } : { kind: 'absent' }),
    write: (kind, value) => { if (failing.has(kind)) return false; rows.set(kind, JSON.stringify(value)); return true; },
  };
  const box = {
    say: ((f) => (f.act === 'start' ? { known: true, step: 'sign-in', prompt: PROMPT } : { known: true, step: 'reads' })) as Say, value: null as TestboxTwgFailure | null, off: false,
    /** What happens while a value is on its way, and while the answer to a frame is. */
    valueWait: async (): Promise<void> => undefined, answerWait: async (_f: Sent): Promise<void> => undefined,
  };
  const sent: Sent[] = [];
  const passed = vi.fn(async () => undefined);
  let last: Sent;
  const up = (): TwgStaging => {
    const deps: TwgStagingDeps = {
      records, signingOff: () => box.off, host: () => 'elsewhere', contractHolds: () => true, pins: STAGING_PINS, now: () => 7, pollMs: 5, passed,
      sign: (f) => { last = f; return { signed: JSON.stringify(f), signature: 'c2ln' }; },
      box: (async (req: { act: string }) => {
        if (req.act === 'value') {
          await box.valueWait();
          return box.value === null ? { ok: true, reply: { t: 'twg.value', value: 'v', expiresAt: 9 }, handle: 1 } : { ok: false, reason: box.value };
        }
        const f = last;
        sent.push(f);
        await box.answerWait(f);
        const a = box.say(f);
        return typeof a === 'string' ? { ok: false, reason: a }
          : { ok: true, reply: { t: 'twg.state', jobId: f.jobId, refusal: null, known: false, step: null, prompt: null, end: null, report: null, ...a } };
      }) as unknown as TwgStagingDeps['box'],
    };
    const s = makeTwgStaging(deps);
    live.push(s);
    return s;
  };
  const record = (kind: TwgRecordKind): Record<string, unknown> | undefined => (rows.has(kind) ? JSON.parse(rows.get(kind)!) as Record<string, unknown> : undefined);
  const passes = (): boolean => twgStagingPassed(record('staging'), STAGING_PINS.manifest, STAGING_PINS.runDigest);
  if (o.full === true) rows.set('staging', JSON.stringify({ v: 1, manifest: STAGING_PINS.manifest, runDigest: STAGING_PINS.runDigest, verdict: 'passed', at: 1 }));
  return { box, sent, up, record, records, passes, passed, failing };
}
const ended = (report: unknown, end: TwgStagingStateFrame['end'] = 'reported') => (): Partial<TwgStagingStateFrame> => ({ known: true, step: 'ended', end, report });
const settled = async (s: TwgStaging): Promise<void> => { await vi.waitFor(() => { expect(s.answer().job?.end).not.toBeNull(); }, 5000); };
/** A job under way: its id. */
async function begun(s: TwgStaging, values: object = STAGING_START): Promise<string> {
  const a = await s.start(values);
  expect(a.kind).toBe('started');
  return a.kind === 'started' ? a.job : '';
}
const run = async (r: ReturnType<typeof rig>, over: Partial<TwgStagingReport>, values: object = STAGING_START): Promise<TwgStaging> => {
  const s = r.up();
  r.box.say = () => ({ known: true, step: 'sign-in', prompt: PROMPT });
  const job = await begun(s, values);
  r.box.say = ended(passingReport(job, over));
  await settled(s);
  return s;
};

describe('a run under way', () => {
  it('is not ended by a link that fails, in either half of an ask, and says why until the box answers again', async () => {
    const r = rig();
    const s = r.up();
    const job = await begun(s);
    for (const [fail, word] of [['timeout', 'timeout'], ['transport', 'unreachable'], ['no-op', 'fleet-not-ready'], ['box-unsupported', 'box-unsupported']] as const) {
      r.box.value = fail;
      await vi.waitFor(() => { expect(s.answer().job).toEqual({ id: job, run: 'full', step: s.answer().job!.step, end: null, grantMayRemain: false, trouble: word }); });
      r.box.value = null;
      r.box.say = () => fail;
      const n = r.sent.length;
      await vi.waitFor(() => { expect(r.sent.length).toBeGreaterThan(n + 1); });
      expect(s.answer().job).toMatchObject({ end: null, trouble: word });
    }
    r.box.say = () => ({ known: true, step: 'writes' });
    await vi.waitFor(() => { expect(s.answer().job).toEqual({ id: job, run: 'full', step: 'writes', end: null, grantMayRemain: false }); });
  });
  it('refuses a second start and keeps the first, whichever run either is', async () => {
    const r = rig();
    const s = r.up();
    const job = await begun(s);
    expect(await s.start({ ...STAGING_START, run: 'limited' })).toEqual({ kind: 'refused', word: 'twg-busy' });
    expect(r.sent.filter((f) => f.act === 'start')).toHaveLength(1);
    expect(s.answer().job?.id).toBe(job);
  });
  it('that ended before any prompt is refused by a word, ends as the box says, and lets the next one start', async () => {
    const r = rig();
    r.box.say = ended(null, 'failed');
    const s = r.up();
    expect(await s.start(STAGING_START)).toEqual({ kind: 'refused', word: 'twg-sign-in-unreadable' });
    expect(s.answer().job).toMatchObject({ end: 'failed', step: 'ended', grantMayRemain: true });
    r.box.say = () => ({ known: true, step: 'sign-in', prompt: PROMPT });
    await begun(s);
  });
  it('whose start was sent and never answered is told to stop, and one that was never sent leaves the record as it was', async () => {
    const r = rig();
    r.box.say = (f) => (f.act === 'start' ? 'timeout' : { known: true, step: 'sign-out' });
    const s = r.up();
    expect(await s.start(STAGING_START)).toEqual({ kind: 'refused', word: 'timeout' });
    await vi.waitFor(() => { expect(r.sent.at(-1)!.act).toBe('cancel'); });
    expect(r.sent.at(-1)!.start).toBeNull();
    const q = rig();
    q.box.value = 'transport';
    const t = q.up();
    expect(await t.start(STAGING_START)).toEqual({ kind: 'refused', word: 'unreachable' });
    expect(t.answer().job).toBeNull();
    expect(q.sent).toEqual([]);
  });
  it('told to stop is told again until it ends, a cancel that brought nothing back among them', async () => {
    const r = rig();
    const s = r.up();
    const job = await begun(s);
    r.box.say = () => 'transport';
    expect(await s.cancel()).toEqual({ kind: 'asked', cancelled: true });
    const n = r.sent.length;
    await vi.waitFor(() => { expect(r.sent.length).toBeGreaterThan(n); });
    expect(r.sent.slice(n - 1).every((f) => f.act === 'cancel' && f.jobId === job)).toBe(true);
  });
});

describe('a stop while the start is under way', () => {
  /** A wait the case ends, and the moment it began. */
  const gate = () => {
    let [begin, open] = [(): void => undefined, (): void => undefined];
    const begun = new Promise<void>((r) => { begin = r; });
    const opened = new Promise<void>((r) => { open = r; });
    return { begun, open: () => open(), wait: async (): Promise<void> => { begin(); await opened; } };
  };
  const STOPPED = { kind: 'refused', word: 'twg-staging-stopped' };

  it('and its value on the way ends the job there: no frame leaves, and no older record is written back over it', async () => {
    const r = rig();
    const s = r.up();
    // An older run that ended, which is what a start that never left puts back.
    await run(r, {});
    const older = r.record('staging-job')!['id'];
    const g = gate();
    r.box.valueWait = g.wait;
    const t = r.up();
    const n = r.sent.length;
    const starting = t.start(STAGING_START);
    await g.begun;
    expect(await t.cancel()).toEqual({ kind: 'asked', cancelled: true });
    // The start that was stopped has not been answered yet, so another one waits for it.
    expect(await t.start(STAGING_START)).toEqual({ kind: 'refused', word: 'twg-busy' });
    g.open();
    expect(await starting).toEqual(STOPPED);
    expect(r.sent.length, 'nothing was sent').toBe(n);
    expect(t.answer().job).toMatchObject({ end: 'cancelled', step: 'ended', grantMayRemain: false });
    expect(r.record('staging-job')).toMatchObject({ end: 'cancelled', start: null });
    expect(r.record('staging-job')!['id']).not.toBe(older);
    await s.stop();
  });
  it('and its value on the way ends the job there in a server that has sent a start before, too', async () => {
    const r = rig();
    const s = await run(r, {});
    expect(r.sent.some((f) => f.act === 'start')).toBe(true);
    const older = s.answer().job!.id;
    const g = gate();
    r.box.valueWait = g.wait;
    // What the box would say of a job it never heard of.
    r.box.say = () => ({ known: false });
    const n = r.sent.length;
    const starting = s.start(STAGING_START);
    await g.begun;
    const stopping = s.cancel();
    g.open();
    expect(await stopping).toEqual({ kind: 'asked', cancelled: true });
    expect(await starting).toEqual(STOPPED);
    expect(r.sent.length, 'nothing was sent').toBe(n);
    expect(s.answer().job).toMatchObject({ end: 'cancelled', step: 'ended', grantMayRemain: false });
    expect(s.answer().job!.id).not.toBe(older);
  });
  it('and its value never coming leaves the stop standing too', async () => {
    const r = rig();
    const g = gate();
    r.box.valueWait = g.wait;
    r.box.value = 'transport';
    const s = r.up();
    const starting = s.start(STAGING_START);
    await g.begun;
    await s.cancel();
    g.open();
    expect(await starting).toEqual(STOPPED);
    expect(r.record('staging-job')).toMatchObject({ end: 'cancelled' });
  });
  it.each<[string, Say]>([
    ['the start is answered with its code', () => ({ known: true, step: 'sign-in', prompt: PROMPT })],
    ['the start\'s answer is lost', () => 'timeout'],
  ])('and its frame sent tells the box, and follows the run until the box says it ended: %s', async (_name, answered) => {
    const r = rig();
    const g = gate();
    let up = false;
    r.box.answerWait = async (f) => { if (f.act === 'start') { await g.wait(); up = true; } };
    // Until the start has reached the box, the box knows no such job.
    r.box.say = (f) => (f.act === 'start' ? answered(f) : up ? { known: true, step: 'sign-out' } : { known: false });
    const s = r.up();
    const starting = s.start(STAGING_START);
    await g.begun;
    expect(await s.cancel()).toEqual({ kind: 'asked', cancelled: true });
    expect(r.sent.map((f) => f.act)).toEqual(['start', 'cancel']);
    expect(s.answer().job, 'a box that has not read the start yet ends nothing').toMatchObject({ end: null });
    g.open();
    const said = await starting;
    expect(said).toEqual(STOPPED);
    expect(JSON.stringify(said)).not.toContain(CODE);
    const n = r.sent.length;
    await vi.waitFor(() => { expect(r.sent.length).toBeGreaterThan(n + 1); });
    expect(r.sent.slice(1).every((f) => f.act === 'cancel' && f.start === null)).toBe(true);
    expect(s.answer().job).toMatchObject({ end: null, step: 'sign-out' });
    r.box.say = ended(null, 'cancelled');
    await settled(s);
    expect(s.answer().job).toMatchObject({ end: 'cancelled' });
  });
  it('and its frame refused by the box ends the job as stopped, with nothing signed in anywhere', async () => {
    const r = rig();
    const g = gate();
    r.box.answerWait = async (f) => { if (f.act === 'start') await g.wait(); };
    r.box.say = (f) => (f.act === 'start' ? { refusal: 'twg-box-busy' } : { known: false });
    const s = r.up();
    const starting = s.start(STAGING_START);
    await g.begun;
    await s.cancel();
    g.open();
    expect(await starting).toEqual(STOPPED);
    expect(r.record('staging-job')).toMatchObject({ end: 'cancelled', grantMayRemain: false });
  });
  it('that the box answered with the end leaves that end standing when the start\'s own answer is lost', async () => {
    const r = rig();
    const g = gate();
    r.box.answerWait = async (f) => { if (f.act === 'start') await g.wait(); };
    r.box.say = (f) => (f.act === 'start' ? 'timeout' : ended(null, 'cancelled')());
    const s = r.up();
    const starting = s.start(STAGING_START);
    await g.begun;
    await s.cancel();
    const end = r.record('staging-job');
    expect(end).toMatchObject({ end: 'cancelled' });
    g.open();
    expect(await starting).toEqual(STOPPED);
    expect(r.record('staging-job')).toEqual(end);
  });
});

describe('a start', () => {
  it('that brought no prompt is told to stop', async () => {
    const r = rig();
    r.box.say = (f) => (f.act === 'start' ? { known: true, step: 'sign-in' } : { known: true, step: 'sign-out' });
    const s = r.up();
    expect(await s.start(STAGING_START)).toEqual({ kind: 'refused', word: 'twg-sign-in-unreadable' });
    await vi.waitFor(() => { expect(r.sent.length).toBeGreaterThan(2); });
    expect(r.sent.slice(1).every((f) => f.act === 'cancel')).toBe(true);
  });
  it('whose record could not be written is refused, and nothing is sent', async () => {
    const r = rig();
    r.failing.add('staging-job');
    const s = r.up();
    expect(await s.start(STAGING_START)).toEqual({ kind: 'refused', word: 'write-failed' });
    expect(s.answer().job).toBeNull();
    expect(r.sent).toEqual([]);
  });
  it('is not signed when the operator turned signing off while its value was on the way', async () => {
    const r = rig();
    r.box.valueWait = async () => { r.box.off = true; };
    const s = r.up();
    expect(await s.start(STAGING_START)).toEqual({ kind: 'refused', word: 'twg-signing-off' });
    expect(r.sent).toEqual([]);
    expect(s.answer().job).toBeNull();
  });
  it('is not taken from an answer that names another job, and neither is a step or an end', async () => {
    const other = 'f'.repeat(32);
    const r = rig();
    const s = r.up();
    const job = await begun(s);
    r.box.say = () => ({ jobId: other, known: true, step: 'ended', end: 'failed' });
    await vi.waitFor(() => { expect(s.answer().job).toMatchObject({ id: job, trouble: 'twg-unreadable' }); });
    expect(s.answer().job).toMatchObject({ step: 'sign-in', end: null });
    const q = rig();
    q.box.say = (f) => (f.act === 'start' ? { jobId: other, known: true, step: 'sign-in', prompt: PROMPT } : { known: true, step: 'sign-out' });
    expect(await q.up().start(STAGING_START)).toEqual({ kind: 'refused', word: 'twg-unreadable' });
  });
});

describe('a restart of this server', () => {
  it('takes the run up again, and a box that no longer knows it ends it as cut off, with a grant that may remain', async () => {
    const r = rig({ full: true });
    const before = r.up();
    const job = await begun(before);
    await before.stop();
    const n = r.sent.length;
    r.box.say = () => ({ known: false });
    const s = r.up();
    expect(s.answer().job).toMatchObject({ id: job, end: null });
    s.resume();
    await settled(s);
    expect(r.sent[n]).toMatchObject({ act: 'ask', jobId: job });
    expect(s.answer().job).toEqual({ id: job, run: 'full', step: 'ended', end: 'box-restarted', grantMayRemain: true });
    expect(r.passes(), 'the pass that stood').toBe(true);
  });
  it('still searches the report for the entered values, and keeps none of them once the run has ended', async () => {
    for (const field of ['site', 'project', 'space', 'hidden'] as const) {
      const r = rig();
      const before = r.up();
      const job = await begun(before);
      await before.stop();
      expect(r.record('staging-job')!['start']).toEqual(STAGING_START);
      r.box.say = ended(passingReport(job, { slot: [{ file: `config/${STAGING_START[field]}`, mode: '600', keys: [] }] }));
      const s = r.up();
      s.resume();
      await settled(s);
      expect(s.answer().job, field).toMatchObject({ end: 'report-refused', grantMayRemain: true });
      expect(r.record('staging')).toBeUndefined();
      expect(r.record('staging-job')!['start']).toBeNull();
    }
  });
});

describe('a report', () => {
  it('that fails for any reason takes the pass away in the stored record, as a fresh process reads it', async () => {
    const { calls } = passingReport('0'.repeat(32));
    const ways: Partial<TwgStagingReport>[] = [
      { dropped: 1 }, { removed: false }, { dropped: null }, { calls: calls.slice(1) }, { refresh: null }, { slot: [{ file: 'config/a', mode: '644', keys: [] }] },
    ];
    for (const over of ways) {
      const r = rig({ full: true });
      expect(r.passes()).toBe(true);
      await (await run(r, over)).stop();
      expect(r.passes(), JSON.stringify(over).slice(0, 60)).toBe(false);
      expect(r.up().answer().full).toMatchObject({ verdict: 'failed', at: 7 });
      expect(r.passed).not.toHaveBeenCalled();
    }
  });
  it('that passes is stored and its hosts are tried once', async () => {
    const r = rig();
    await run(r, {});
    expect(r.passes()).toBe(true);
    expect(r.passed).toHaveBeenCalledTimes(1);
  });
  it('of a limited run is kept apart and never judged, and one the reader refuses leaves the last one and the pass as they were', async () => {
    const limited = { ...STAGING_START, run: 'limited' as const };
    const r = rig({ full: true });
    await (await run(r, { dropped: 4 }, limited)).stop();
    const kept = r.record('staging-limited');
    expect(kept).toMatchObject({ report: { dropped: 4 } });
    expect(r.passes()).toBe(true);
    const bad: Partial<TwgStagingReport>[] = [
      { slot: [{ file: `config/${STAGING_START.project}`, mode: '600', keys: [] }] }, { jobId: 'f'.repeat(32) }, { manifest: 'twg-manifest-0' }, { runDigest: 'e'.repeat(64) }, { sha256: 'e'.repeat(64) }, { note: 'x' } as object,
    ];
    for (const over of bad) {
      const s = await run(r, over, limited);
      expect(s.answer().job, JSON.stringify(over)).toMatchObject({ run: 'limited', end: 'report-refused' });
      expect(r.record('staging-limited')).toEqual(kept);
      expect(r.passes()).toBe(true);
      await s.stop();
    }
  });
  it('of a run that was cancelled or ran out of time judges nothing, and says only whether every slot signed out', async () => {
    for (const end of ['cancelled', 'timed-out', 'failed'] as const) for (const answered of [true, false]) {
      const r = rig({ full: true });
      const s = r.up();
      const job = await begun(s);
      r.box.say = ended(passingReport(job, { dropped: 9, logout: [{ slot: 'first', answered, exit: answered ? 0 : null }] }), end);
      await settled(s);
      expect(s.answer().job, end).toMatchObject({ end, grantMayRemain: !answered });
      expect(r.passes()).toBe(true);
    }
  });
  it('whose verdict was not kept is asked for again, and the job does not end before it is', async () => {
    const r = rig();
    r.failing.add('staging');
    const s = r.up();
    const job = await begun(s);
    r.box.say = ended(passingReport(job));
    const n = r.sent.length;
    await vi.waitFor(() => { expect(r.sent.length).toBeGreaterThan(n + 2); });
    expect(s.answer().job?.end).toBeNull();
    r.failing.clear();
    await settled(s);
    expect(r.passes()).toBe(true);
  });
});

describe('the network check', () => {
  it('tries the fixed hosts the standing pass names, each once, and a later pass is not measured until it is tried again', async () => {
    const r = rig();
    const report = passingReport('1'.repeat(32), { trace: { state: 'complete', hosts: ['<site>', 'api.atlassian.com', 'auth.atlassian.com'], unnamed: 0, outside: 0 } });
    const passAt = (at: number): boolean => r.records.write('staging', { v: 1, manifest: STAGING_PINS.manifest, runDigest: STAGING_PINS.runDigest, verdict: 'passed', reasons: [], report, at });
    const tried: string[] = [];
    const check = () => checkTwgNetwork({ records: r.records, now: () => 8, connect: async (h) => { tried.push(h); if (h === 'auth.atlassian.com') throw new Error('no'); return true; } });
    await check();
    expect(tried, 'no pass, so nothing is tried').toEqual([]);
    passAt(1);
    await check();
    expect(tried.sort()).toEqual(['api.atlassian.com', 'auth.atlassian.com']);
    const says = () => twgNetworkOf(r.record('network'), r.record('staging'));
    expect(says()).toEqual({ kind: 'unreachable', hosts: ['auth.atlassian.com'] });
    passAt(2);
    expect(says()).toEqual({ kind: 'unmeasured' });
    await check();
    expect(says()).toEqual({ kind: 'unreachable', hosts: ['auth.atlassian.com'] });
  });
});
