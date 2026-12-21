// Shared fixtures of the run notice provenance suites (desktop polish wave 254, second slice): `run-notice-provenance.test.ts`'s
// transaction cases, `run-notice-provenance-faults.test.ts` and `run-notice-provenance-lanes.test.ts`. A fixture coord.db, the
// evidence readers, and the one wrapper the fault and lane cases share: a `Proxy` over the real store that wraps named members.
// Neutral names throughout; nothing here reaches a live home.
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { expect } from 'vitest';
import { mergingAtDetail } from '../../shared/landing.js';
import { openCoordDb } from '../src/coord/db.js';
import type { LandingControlRead } from '../src/coord/radar.js';
import type { LandingAdvance } from '../src/coord/landingEntry.js';
import { CoordStore } from '../src/coord/store.js';
import { idleNudgeOpenRunOf } from '../src/coord/coordBallLane.js';
import { CONTROL_BASE_SHA, CONTROL_HEAD_SHA, CONTROL_NOW, controlRead, landingStoreOver } from './landingFixture.js';
import { mkTmp } from './tmpHelpers.js';

export const COORD = 'coord-a';
export const WORKER = 'worker-a';
export const HEAD = 'a'.repeat(40);

export const newStore = (prefix = 'ccrc-run-notice-'): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp(prefix), '.ccrc', 'coord.db')));

/** A dispatched, working run of `WORKER` for `COORD`, assigned at 1_000. */
export function workingRun(s: CoordStore): number {
  const r = s.openRun({ program: 'prog-a', title: 'notice', project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD }) as { id: number };
  s.dispatchRun({ runId: r.id, sessionId: WORKER, workspace: 'ws-a', branch: 'ws/ws-a', resumed: false, clearedAt: null, items: [] });
  expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
  s.db.prepare('UPDATE runs SET dispatchedAt = 1000 WHERE id = ?').run(r.id);
  return r.id;
}

/** A run at `planned`, never moved (no transition row), bound to its session with `setSession` and not at open (M1). */
export function plannedRun(s: CoordStore, o: { sessionId?: string; claimedBy?: string } = {}): number {
  const r = s.openRun({ program: 'prog-a', title: 'planned', project: 'project-a', wave: 1, waveOf: 1, claimedBy: o.claimedBy ?? COORD });
  if (!('id' in r)) throw new Error('fixture: openRun refused');
  s.setSession(r.id, o.sessionId ?? WORKER);
  return r.id;
}

/** A run waiting at `merging` in a new live episode (the checks lane's fixture shape). */
export function mergingRun(s: CoordStore): { runId: number; e: number } {
  const o = s.openRun({ program: 'prog-a', title: 'landing', project: 'project-a', wave: 2, waveOf: 2, claimedBy: COORD });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  s.setSession(o.id, WORKER);
  for (const to of ['dispatched', 'working', 'awaiting-review'] as const) expect(s.advance(o.id, to, 'test').ok, to).toBe(true);
  expect(s.advance(o.id, 'merging', 'coordinator', mergingAtDetail(HEAD, 42, 'live')).ok).toBe(true);
  return { runId: o.id, e: s.currentEpisode(o.id)!.e };
}

export const runRow = (s: CoordStore, runId: number) => {
  const r = s.run(runId);
  if (!r.ok || r.run === null) throw new Error('fixture: run unreadable');
  return r.run;
};

export interface EvidenceRow { mailId: number; runId: number; program: string; eventId: number; notice: string }
/** Every evidence row, oldest mail first. */
export const evidenceRows = (s: CoordStore): EvidenceRow[] => s.db.prepare(
  'SELECT mailId, runId, program, eventId, notice FROM admission_wake_mail ORDER BY mailId').all() as unknown as EvidenceRow[];

/** The evidence rows of one mail (zero or one). */
export const evidenceOf = (s: CoordStore, mailId: number): EvidenceRow[] => evidenceRows(s).filter((r) => r.mailId === mailId);

const countOf = (s: CoordStore, table: string): number => (s.db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
/** The rows a notice writes, counted: observation rows, mail, deliveries and evidence. */
export interface Counts { events: number; mails: number; deliveries: number; evidence: number }
export const countsOf = (s: CoordStore): Counts => ({
  events: countOf(s, 'run_events'), mails: countOf(s, 'mail'), deliveries: countOf(s, 'mail_deliveries'), evidence: countOf(s, 'admission_wake_mail'),
});

/** Keep a separate active run so the idle-nudge reader has a timestamp even while the noticed run is terminal. */
export function readerOpenRun(s: CoordStore): void {
  const r = s.openRun({ program: 'prog-a', title: 'reader', project: 'project-a', wave: 9, waveOf: null, claimedBy: COORD });
  if (!('id' in r)) throw new Error('fixture: reader run refused');
  s.setSession(r.id, 'reader-worker');
  expect(s.advance(r.id, 'dispatched', 'test').ok).toBe(true);
  expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
}

/** Readers of run events, sampled without treating mail activity or newly raised items as run events. */
export const readerSnapshot = (s: CoordStore, runId: number, program = 'prog-a', claimant = COORD) => {
  const nudge = idleNudgeOpenRunOf(s, claimant);
  const activity = s.childStaleActivity('reader-a', runId);
  const history = s.programmeHistory(program);
  expect(activity).toMatchObject({ ok: true, runAt: expect.any(Number), mailAt: null });
  expect(history).not.toBeNull();
  expect(nudge).toMatchObject({ ok: true, lastEventAt: expect.any(Number) });
  return { events: countsOf(s).events, activity, nudgeAt: nudge === null || !nudge.ok ? nudge : nudge.lastEventAt, history };
};

/** Compare the anchor-read, mail-insert and evidence-insert portions separately, inside the notice transaction. */
export function inspectNoticeReaders(real: CoordStore, run: () => number, subject: string | RegExp, inject?: 'dedupe' | 'anchor' | 'after-evidence') {
  let before: ReturnType<typeof readerSnapshot> | undefined;
  let checks = 0;
  let starts = 0;
  const differences: string[] = [];
  const pairs: { before: ReturnType<typeof readerSnapshot>; after: ReturnType<typeof readerSnapshot> }[] = [];
  const compare = (stage: string) => {
    const next = readerSnapshot(real, run());
    if (before === undefined || !isDeepStrictEqual(next, before)) differences.push(stage);
    if (before !== undefined) pairs.push({ before, after: next });
    before = next;
  };
  return {
    wraps: {
      hasOutstandingMail: (call: Member, args: unknown[]) => {
        const match = args[1] === run() && typeof args[3] === 'string' &&
          (typeof subject === 'string' ? args[3] === subject : subject.test(args[3]));
        if (match) { before = readerSnapshot(real, run()); starts += 1; }
        const result = call(...args);
        if (match) {
          if (inject === 'dedupe') real.recordRunEvent(run(), 'test', 'reader probe');
          compare('dedupe');
        }
        return result;
      },
      runNoticeAnchor: (call: Member, args: unknown[]) => {
        compare('before-anchor');
        const result = call(...args);
        if (inject === 'anchor') real.recordRunEvent(run(), 'test', 'reader probe');
        compare('anchor');
        return result;
      },
      insertMail: (call: Member, args: unknown[]) => {
        compare('before-mail');
        const result = call(...args);
        compare('mail');
        return result;
      },
      insertRunNoticeMail: (call: Member, args: unknown[]) => {
        compare('before-evidence');
        const result = call(...args);
        if (inject === 'after-evidence') real.recordRunEvent(run(), 'test', 'reader probe');
        compare('after-evidence');
        checks += 1;
        return result;
      },
    },
    checked: () => checks,
    started: () => starts,
    finish: () => compare('after-send'),
    assertUnchanged: () => { for (const pair of pairs) expect(pair.after).toStrictEqual(pair.before); },
    differences: () => differences,
  };
}

/** A run's observation rows with their ids (`runEvents` carries none), oldest first. */
export const eventsOf = (s: CoordStore, runId: number): { id: number; detail: string }[] => s.db.prepare(
  'SELECT id, detail FROM run_events WHERE runId = ? AND detail IS NOT NULL ORDER BY id').all(runId) as unknown as { id: number; detail: string }[];

/** The notice mail the server sent (`fromId` operator), oldest first. */
export const operatorMail = (s: CoordStore): { id: number; toId: string; runId: number | null; subject: string }[] => s.db.prepare(
  "SELECT id, toId, runId, subject FROM mail WHERE fromId = 'operator' ORDER BY id").all() as unknown as { id: number; toId: string; runId: number | null; subject: string }[];

type Member = (...args: unknown[]) => unknown;
/** What a wrapped member does: `call` runs the real member (on the store, or on the proxy when `mode` is `unbound`), `self` is
 *  the real store. Return the real answer or any other answer, or throw. */
export type Wrap = (call: Member, args: unknown[], self: CoordStore) => unknown;

/** A `Proxy` over the real store whose named members run through their wrapper. `bound` (the default) hands every other
 *  member, and the real member under a wrapper, the real store as `this`: the store's own `this.` calls reach the real
 *  members, so a lane's calls through the proxy are the only ones a wrapper sees. `unbound` returns the target's members
 *  as they are and runs a wrapped real member with the proxy as `this`, so the store's own `this.` calls inside one of its
 *  methods (the landing cue's apply) pass through the proxy too. */
export function wrapStore(real: CoordStore, wraps: Readonly<Record<string, Wrap>>, mode: 'bound' | 'unbound' = 'bound'): CoordStore {
  return new Proxy(real, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, target) as unknown;
      if (typeof v !== 'function') return v;
      const wrap = typeof prop === 'string' ? wraps[prop] : undefined;
      if (wrap === undefined) return mode === 'bound' ? (v as Member).bind(target) : v;
      return function wrapped(this: unknown, ...args: unknown[]): unknown {
        const on = mode === 'bound' ? target : this;
        return wrap((...a: unknown[]) => (v as Member).apply(on, a), args, real);
      };
    },
  });
}

/** What `runNoticeAnchor` answers. */
export type AnchorRead = NonNullable<ReturnType<CoordStore['runNoticeAnchor']>>;
/** A `Proxy` over the real store whose `runNoticeAnchor` answers `rewrite(realAnswer)`: another claimant, worker or
 *  programme, or `null` for an absent run. The run itself is unchanged. */
export const wrapAnchor = (real: CoordStore, rewrite: (read: AnchorRead | null) => AnchorRead | null): CoordStore =>
  wrapStore(real, { runNoticeAnchor: (call, args) => rewrite(call(...args) as AnchorRead | null) });

/** `wrap`, run on the first call only: later calls go straight to the real member. */
export const once = (wrap: Wrap): Wrap => {
  let spent = false;
  return (call, args, self) => {
    if (spent) return call(...args);
    spent = true;
    return wrap(call, args, self);
  };
};

/** The two members that write an observation row. `insertStallObservation` carries its expectation as a fourth argument,
 *  `insertObservation` as `when.expect`. */
export const carriesExpectation = (member: 'insertStallObservation' | 'insertObservation', args: unknown[]): boolean =>
  member === 'insertStallObservation' ? args[3] !== undefined : (args[3] as { expect?: unknown } | undefined)?.expect !== undefined;

/** Both observation members wrapped to run `rewrite(realStore, runId)` once, immediately before the `nth` (1-based) insert that
 *  CARRIES an expectation: an unmailed row written earlier in the pass never triggers it (S2). The rewrite is the run's
 *  claimant or worker changing under the lane between its read and its write. `calls` counts the expecting inserts seen. */
export function rewriteBeforeExpectingInsert(real: CoordStore, rewrite: (s: CoordStore, runId: number) => void, nth = 1,
  mode: 'bound' | 'unbound' = 'bound'): { store: CoordStore; calls: () => number; fired: () => boolean } {
  let seen = 0;
  let fired = false;
  const wrapFor = (member: 'insertStallObservation' | 'insertObservation'): Wrap => (call, args, self) => {
    if (carriesExpectation(member, args)) {
      seen += 1;
      if (seen === nth && !fired) { fired = true; rewrite(self, args[0] as number); }
    }
    return call(...args);
  };
  return {
    store: wrapStore(real, { insertStallObservation: wrapFor('insertStallObservation'), insertObservation: wrapFor('insertObservation') }, mode),
    calls: () => seen, fired: () => fired,
  };
}

/** The run's claimant changed under a lane (a reclaim or a hand-over). */
export const reclaimTo = (to: string) => (s: CoordStore, runId: number): void => { s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(to, runId); };
/** The run's worker changed under a lane (a send-back to another worker). */
export const rebindTo = (to: string) => (s: CoordStore, runId: number): void => { s.db.prepare('UPDATE runs SET sessionId = ? WHERE id = ?').run(to, runId); };

// ---- the landing cue (`CoordStore.applyLandingControl`): a store with a journal port, a merging run and a control bundle ----
export const LP = 'project-a';
export const LANDING_HC = 'c'.repeat(40);

/** A store over a fresh coord.db with the landing journal port, replayed once (`landingStoreOver`). */
export function landingStore(): CoordStore {
  const dbPath = path.join(mkTmp('ccrc-run-notice-landing-'), '.ccrc', 'coord.db');
  return landingStoreOver(openCoordDb(dbPath), dbPath);
}

const pin = (): LandingAdvance => ({ kind: 'pin', head: CONTROL_HEAD_SHA, pr: 7, mode: 'off', handoffCommit: LANDING_HC });

/** A run of `claimedBy` waiting at `merging` as the landing line's selected head (landing-next-mail's `atMerging`). */
export function landingMerging(s: CoordStore, claimedBy = COORD): number {
  const opened = s.openRun({ program: 'prog-a', title: 't', project: LP, wave: 1, waveOf: 2, claimedBy });
  if (!('id' in opened)) throw new Error('fixture openRun refused');
  s.setSession(opened.id, 'lane-a-project-a-ws1');
  for (const to of ['dispatched', 'working', 'awaiting-review'] as const) {
    if (!s.advance(opened.id, to, 'test').ok) throw new Error(`fixture advance to ${to} refused`);
  }
  if (!s.advanceLanding({ runId: opened.id, to: 'merging', causedBy: 'coordinator', landing: pin() }).ok) throw new Error('fixture pin refused');
  return opened.id;
}

/** The baseline control bundle against the fixture base, main green. */
export const landingControl = (): LandingControlRead => controlRead();

/** One apply of the cue over `store` (the real one, or a wrapper over it). */
export const applyCue = (store: CoordStore): ReturnType<CoordStore['applyLandingControl']> =>
  store.applyLandingControl({ project: LP, control: landingControl(), nowMs: CONTROL_NOW });

export { CONTROL_BASE_SHA, CONTROL_HEAD_SHA };

/** A no-run landing entry (its cue goes to its creation claimant, run-less). */
export function landingNoRunEntry(s: CoordStore, setBy = 'creator-a'): void {
  expect(s.writeLandingAuthority({ kind: 'entry', project: LP, pr: 7, pinnedSha: CONTROL_HEAD_SHA, handoffCommit: LANDING_HC, setBy }, 1000)).toMatchObject({ ok: true });
}

/** The next-to-land cue's observation rows and mail. */
export const cueMails = (s: CoordStore): { id: number; toId: string; runId: number | null; subject: string }[] => s.db.prepare(
  "SELECT id, toId, runId, subject FROM mail WHERE subject LIKE 'next-to-land:%' ORDER BY id").all() as unknown as { id: number; toId: string; runId: number | null; subject: string }[];
export const cueObservations = (s: CoordStore): { id: number; runId: number }[] => s.db.prepare(
  "SELECT id, runId FROM run_events WHERE detail LIKE 'landing:next:v1:%' ORDER BY id").all() as unknown as { id: number; runId: number }[];
