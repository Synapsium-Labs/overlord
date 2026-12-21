// Task 6n (`admission-wake-provenance-writer`; spec 2026-12-13 "Admission wake notice provenance", section 4): the admission
// wake's one transaction (`admissionWakeTx.ts#queueAdmissionWake`) records which run and programme it verified for a new notice,
// in `admission_wake_mail`, in the same transaction as the notice.
//
// The first describe is a CHARACTERISATION, green on the base before any source change: it pins what today's transaction writes
// for a new wake and for a duplicate (the observation row, the mail, the delivery, the waiter's wake stamp and the scoped
// capacity blocks), so the change that follows moves only the rows it means to. The rest is one describe per row of the spec's
// section 4 table, reached as the table says: a stale candidate and a duplicate by calling the transaction directly with a
// hand-built waiter or observation row, faults through a wrapped watcher coordination port, and the older writer in
// `admission-wake-provenance-upgrade.test.ts`.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { admissionWakeDetail, type AdmissionWaiter } from '../src/coord/admissionWake.js';
import { queueAdmissionWake } from '../src/coord/admissionWakeTx.js';
import { insertSystemMailTx, queueRunlessNotice, queueSystemMail } from '../src/coord/rundefsTx.js';
import { admissionWakePass } from '../src/coord/admissionWakeLane.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';

function fixture() {
  const home = mkTmp('ccrc-admission-wake-prov-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  return { coord, home };
}
type Fixture = ReturnType<typeof fixture>;

/** A refused, waiting run of `program` claimed by `claimedBy`, read back as the lane reads it (`admissionWaiters`). */
function waiterOf(f: Fixture, over: { program?: string; claimedBy?: string; at?: number } = {}): AdmissionWaiter {
  const program = over.program ?? 'prog-a';
  const o = f.coord.openRun({ program, title: program, project: PROJECT, wave: 1, waveOf: 1, claimedBy: over.claimedBy ?? 'coord-a' });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  f.coord.stampAdmissionWait(o.id, over.at ?? 1_000);
  const w = f.coord.admissionWaiters().find((x) => x.runId === o.id);
  if (w === undefined) throw new Error('fixture: no waiter');
  return w;
}

/** A refused send-back: a dispatched run parked at review and stamped, so its waiter reads `sendBack: true`. */
function sendBackWaiterOf(f: Fixture, at = 1_000): AdmissionWaiter {
  const o = f.coord.openRun({ program: 'prog-a', title: 'prog-a', project: PROJECT, wave: 1, waveOf: 1, claimedBy: 'coord-a' });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  f.coord.markDispatched(o.id, 'prog-a-worker', 'prog-a-ws', 'ws/prog-a', false, 500);
  for (const to of ['dispatched', 'working', 'awaiting-review'] as const) {
    if (!f.coord.advance(o.id, to, 'test').ok) throw new Error(`fixture: run did not reach ${to}`);
  }
  f.coord.stampAdmissionWait(o.id, at);
  const w = f.coord.admissionWaiters().find((x) => x.runId === o.id);
  if (w === undefined || !w.sendBack) throw new Error('fixture: no send-back waiter');
  return w;
}

/** A live `capacity` block of `madeBy` (naming `runId`, or no run), as the existing wake cases park one. */
function parkCapacity(f: Fixture, runId: number | null, madeBy = 'coord-a', program = 'prog-a', at = 1_500): number {
  return f.coord.insertCall(program, madeBy, {
    class: 'block', runId, question: null, options: null, chosen: 'waiting for a slot', why: 'w', reversible: true,
    wakeOn: 'capacity' as never,
  }, 'b1', at);
}

interface MailRow { id: number; runId: number | null; toId: string; fromId: string; kind: string; subject: string; requestId: number | null }
const mailRows = (f: Fixture): MailRow[] => f.coord.db.prepare(
  'SELECT id, runId, toId, fromId, kind, subject, requestId FROM mail ORDER BY id',
).all() as unknown as MailRow[];
interface DeliveryRow { id: number; mailId: number; toId: string; state: string; envelope: string }
const deliveryRows = (f: Fixture): DeliveryRow[] => f.coord.db.prepare(
  'SELECT id, mailId, toId, state, envelope FROM mail_deliveries ORDER BY id',
).all() as unknown as DeliveryRow[];
const wokenAt = (f: Fixture, runId: number): number | null =>
  (f.coord.db.prepare('SELECT admissionWokenAt AS w FROM runs WHERE id = ?').get(runId) as { w: number | null }).w;
const events = (f: Fixture, runId: number): string[] => f.coord.runEvents(runId).flatMap((e) => (e.detail === null ? [] : [e.detail]));
const eventRows = (f: Fixture): number => (f.coord.db.prepare('SELECT count(*) AS c FROM run_events').get() as { c: number }).c;

interface EvidenceRow { mailId: number; runId: number; program: string; eventId: number }
/** The evidence table's rows. Reads `[]` while the table does not exist (the base), so a case that asserts "no evidence"
 *  is green there for the right reason and a case that asserts one row is red for the missing writer, not for the table. */
const evidence = (f: Fixture): EvidenceRow[] => {
  const t = f.coord.db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'admission_wake_mail'").get();
  return t === undefined ? [] : f.coord.db.prepare('SELECT mailId, runId, program, eventId FROM admission_wake_mail ORDER BY mailId')
    .all() as unknown as EvidenceRow[];
};

/** The observation row of an episode, hand-built exactly as `insertObservation` writes it. */
function plantObservation(f: Fixture, runId: number, w: Pick<AdmissionWaiter, 'claimedBy' | 'lastRefusedAt'>, at = 1_800): number {
  const state = (f.coord.db.prepare('SELECT state FROM runs WHERE id = ?').get(runId) as { state: string }).state;
  const r = f.coord.db.prepare(
    "INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, 'operator', ?)",
  ).run(runId, at, state, state, admissionWakeDetail(w));
  return Number(r.lastInsertRowid);
}

/** Everything one transaction may write, counted, so a case can say "nothing was written" with one comparison. */
function written(f: Fixture, runId: number): { events: string[]; eventCount: number; mail: number; deliveries: number; evidence: number; stamp: number | null } {
  return { events: events(f, runId), eventCount: eventRows(f), mail: mailRows(f).length, deliveries: deliveryRows(f).length,
    evidence: evidence(f).length, stamp: wokenAt(f, runId) };
}

/** A port that delegates to the real store (the same `db`) and overrides some members, as the spec's fault cases ask. */
function wrapped(coord: CoordStore, over: Record<string, (...a: never[]) => unknown>): CoordStore {
  return new Proxy(coord, {
    get(t, p, r) {
      if (typeof p === 'string' && Object.prototype.hasOwnProperty.call(over, p)) return over[p];
      const v = Reflect.get(t, p, r);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

describe('characterisation: what the admission wake transaction writes today (green on the base)', () => {
  it('a new wake writes one observation row, one mail from the operator to the claimant, one queued delivery, the stamp and the scoped blocks', () => {
    const f = fixture();
    const w = waiterOf(f);
    const other = waiterOf(f, { program: 'prog-b', claimedBy: 'coord-b' });
    const forRun = parkCapacity(f, w.runId);
    const forOtherRunSameClaimant = parkCapacity(f, other.runId);   // coord-a's block naming a run that is not the woken one
    const q = queueAdmissionWake(f.coord, w, 2_000);
    expect(q.queued).toBe(true);
    if (!q.queued) return;

    expect(events(f, w.runId).filter((d) => d === admissionWakeDetail(w))).toHaveLength(1);
    const ev = f.coord.runEvents(w.runId).find((e) => e.detail === admissionWakeDetail(w))!;
    expect(ev.at).toBe(2_000);

    expect(mailRows(f)).toEqual([{ id: q.mailId, runId: w.runId, toId: 'coord-a', fromId: 'operator', kind: 'status',
      subject: `capacity: room for run ${w.runId}`, requestId: null }]);
    const deliveries = deliveryRows(f);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ id: q.deliveryId, mailId: q.mailId, toId: 'coord-a', state: 'queued' });
    expect(deliveries[0]!.envelope).toContain('prog-a');

    expect(wokenAt(f, w.runId)).toBe(2_000);
    expect(wokenAt(f, other.runId)).toBeNull();
    expect(f.coord.callById(forRun)!.wokenAt).toBe(2_000);
    expect(f.coord.callById(forOtherRunSameClaimant)!.wokenAt).toBeNull();
  });

  it('a duplicate (the episode already observed, the stamp cleared) writes no mail, delivery or observation, stamps the run again and wakes no block', () => {
    const f = fixture();
    const w = waiterOf(f);
    const first = queueAdmissionWake(f.coord, w, 2_000);
    expect(first.queued).toBe(true);
    f.coord.db.prepare('UPDATE runs SET admissionWokenAt = NULL WHERE id = ?').run(w.runId);
    const late = parkCapacity(f, w.runId, 'coord-a', 'prog-a', 2_500);
    const mailBefore = mailRows(f);
    const deliveriesBefore = deliveryRows(f);
    const eventsBefore = events(f, w.runId);

    expect(queueAdmissionWake(f.coord, w, 3_000)).toEqual({ queued: false, why: 'duplicate' });
    expect(mailRows(f)).toEqual(mailBefore);
    expect(deliveryRows(f)).toEqual(deliveriesBefore);
    expect(events(f, w.runId)).toEqual(eventsBefore);
    expect(wokenAt(f, w.runId)).toBe(3_000);
    expect(f.coord.callById(late)!.wokenAt).toBeNull();
  });
});

describe('provenance: a new wake binds its mail to the run it verified (spec section 4, "New wake")', () => {
  /** Rows in other tables first, so the mail, delivery and observation ids of the wake are three different numbers. */
  function spreadIds(f: Fixture): void {
    for (let i = 0; i < 5; i++) {
      f.coord.db.prepare("INSERT INTO mail (at, fromId, fromUuid, toId, kind, subject, body) VALUES (1, 'x', 'x', 'y', 'status', ?, 'b')").run(`filler ${i}`);
    }
    for (const mailId of [1, 2]) {
      f.coord.db.prepare("INSERT INTO mail_deliveries (mailId, toId, state, envelope) VALUES (?, 'y', 'acked', 'e')").run(mailId);
    }
    for (let i = 0; i < 8; i++) f.coord.recordRunEvent(waiterOf(f, { program: `filler-${i}`, claimedBy: `filler-c-${i}` }).runId, 'test', `filler ${i}`, 1);
  }

  it('records exactly one evidence row keyed by the MAIL id, naming the measured run, programme and observation; everything agrees', () => {
    const f = fixture();
    spreadIds(f);
    const w = waiterOf(f);
    const forRun = parkCapacity(f, w.runId);
    const q = queueAdmissionWake(f.coord, w, 2_000);
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expect(new Set([q.mailId, q.deliveryId, q.eventId]).size, 'the three ids are deliberately different').toBe(3);

    const ev = f.coord.db.prepare('SELECT id FROM run_events WHERE runId = ? AND detail = ?').get(w.runId, admissionWakeDetail(w)) as { id: number };
    expect(ev.id).toBe(q.eventId);
    expect(evidence(f)).toEqual([{ mailId: q.mailId, runId: w.runId, program: 'prog-a', eventId: q.eventId }]);
    // The producer's word: the new column reads the admission wake's own word (the row reader above names the four older columns).
    expect(f.coord.db.prepare('SELECT notice FROM admission_wake_mail WHERE mailId = ?').get(q.mailId)).toEqual({ notice: 'admission-wake' });
    const mail = mailRows(f).find((m) => m.id === q.mailId)!;
    expect(mail).toMatchObject({ runId: w.runId, toId: 'coord-a', subject: `capacity: room for run ${w.runId}` });
    const delivery = deliveryRows(f).find((d) => d.id === q.deliveryId)!;
    expect(delivery.mailId).toBe(q.mailId);
    expect(delivery.envelope).toContain('prog-a');
    expect(wokenAt(f, w.runId)).toBe(2_000);
    expect(f.coord.callById(forRun)!.wokenAt).toBe(2_000);
  });

  it('a run linked to a request still sends an admission notice with no request link', () => {
    const f = fixture();
    const w = waiterOf(f);
    f.coord.db.prepare("INSERT INTO overlord_requests (id, origin, summary, state, openedAt) VALUES (7, 'operator', 's', 'open', 1)").run();
    f.coord.db.prepare('UPDATE runs SET requestId = 7 WHERE id = ?').run(w.runId);
    const q = queueAdmissionWake(f.coord, w, 2_000);
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expect(mailRows(f).find((m) => m.id === q.mailId)!.requestId).toBeNull();
    expect(evidence(f)).toEqual([{ mailId: q.mailId, runId: w.runId, program: 'prog-a', eventId: q.eventId }]);
  });

  it('a send-back waiter gets the same single evidence row, under its own subject', () => {
    const f = fixture();
    const w = sendBackWaiterOf(f);
    const q = queueAdmissionWake(f.coord, w, 2_000);
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expect(mailRows(f).find((m) => m.id === q.mailId)!.subject).toBe(`capacity: room to send back run ${w.runId}`);
    expect(evidence(f)).toEqual([{ mailId: q.mailId, runId: w.runId, program: 'prog-a', eventId: q.eventId }]);
  });
});

describe('provenance: a stale candidate leaves no writes (spec section 4, "Stale candidate")', () => {
  type Stale = { name: string; make: (f: Fixture, w: AdmissionWaiter) => AdmissionWaiter };
  const STALE: Stale[] = [
    { name: 'a changed claimant', make: (_f, w) => ({ ...w, claimedBy: 'coord-z' }) },
    { name: 'a wrong programme', make: (_f, w) => ({ ...w, program: 'prog-z' }) },
    { name: 'a newer refusal', make: (f, w) => { f.coord.stampAdmissionWait(w.runId, 1_500); return w; } },
    { name: 'no qualifying waiter (the run left its wait)', make: (f, w) => { f.coord.clearAdmissionWait(w.runId); return w; } },
  ];

  for (const s of STALE) {
    it(`${s.name}, the episode unobserved: run-gone, and no observation, mail, delivery, evidence or stamp`, () => {
      const f = fixture();
      const w = waiterOf(f);
      const stale = s.make(f, w);
      const before = written(f, w.runId);
      expect(queueAdmissionWake(f.coord, stale, 2_000)).toEqual({ queued: false, why: 'run-gone' });
      expect(written(f, w.runId)).toEqual(before);
      expect(evidence(f)).toEqual([]);
    });

    it(`${s.name}, the episode already observed: run-gone too, and the stale candidate stamps nothing`, () => {
      const f = fixture();
      const w = waiterOf(f);
      const stale = s.make(f, w);
      plantObservation(f, w.runId, stale);
      const before = written(f, w.runId);
      expect(wokenAt(f, w.runId)).toBeNull();
      expect(queueAdmissionWake(f.coord, stale, 2_000)).toEqual({ queued: false, why: 'run-gone' });
      expect(written(f, w.runId)).toEqual(before);
      expect(evidence(f)).toEqual([]);
    });
  }
});

describe('provenance: a valid duplicate or an old-format retry binds nothing (spec section 4, "Valid duplicate")', () => {
  const OLD_STAMPS: { name: string; stamp: number | null }[] = [
    { name: 'the woken stamp empty', stamp: null },
    { name: 'the woken stamp older than the refusal', stamp: 500 },
  ];
  for (const c of OLD_STAMPS) {
    it(`an existing observation, ${c.name}, and an older mail with no evidence: duplicate, no second row of any kind, no block woken, only the stamp`, () => {
      const f = fixture();
      const w = waiterOf(f);
      // The older writer's wake, by hand: its observation row and its mail, and no evidence row.
      plantObservation(f, w.runId, w, 1_800);
      const old = insertSystemMailTx(f.coord, { program: 'prog-a' }, {
        fromId: 'operator', toId: 'coord-a', runId: w.runId, kind: 'status', subject: `capacity: room for run ${w.runId}`, body: 'old',
      });
      f.coord.db.prepare('UPDATE runs SET admissionWokenAt = ? WHERE id = ?').run(c.stamp, w.runId);
      const block = parkCapacity(f, w.runId);
      const before = written(f, w.runId);

      expect(queueAdmissionWake(f.coord, w, 3_000)).toEqual({ queued: false, why: 'duplicate' });
      const after = written(f, w.runId);
      expect(after).toEqual({ ...before, stamp: 3_000 });
      expect(evidence(f)).toEqual([]);
      expect(evidence(f).some((e) => e.mailId === old.mailId)).toBe(false);
      expect(f.coord.callById(block)!.wokenAt).toBeNull();
    });
  }
});

describe('provenance: a failed required write withdraws the whole wake (spec section 4, "Evidence or later write fails")', () => {
  const THROWS = (what: string) => (): never => { throw new Error(`injected: ${what}`); };
  const FAULTS: { name: string; over: Record<string, (...a: never[]) => unknown> }[] = [
    { name: 'the evidence insert throws', over: { insertRunNoticeMail: THROWS('evidence') } },
    { name: 'the evidence insert reports no change', over: { insertRunNoticeMail: () => false } },
    { name: 'the wake stamp throws', over: { markAdmissionWoken: THROWS('stamp') } },
    { name: 'the wake stamp reports no change', over: { markAdmissionWoken: () => false } },
    { name: 'a selected block\'s stamp reports no change', over: { markBlockWoken: () => false } },
  ];

  for (const c of FAULTS) {
    it(`${c.name}: the call throws, nothing survives, and the next pass with the real store sends exactly one wake`, () => {
      const f = fixture();
      const w = waiterOf(f);
      const block = parkCapacity(f, w.runId);
      const before = written(f, w.runId);
      expect(() => queueAdmissionWake(wrapped(f.coord, c.over), w, 2_000)).toThrow();
      expect(written(f, w.runId)).toEqual(before);
      expect(f.coord.callById(block)!.wokenAt).toBeNull();
      expect(f.coord.db.prepare('SELECT 1 AS x FROM run_events WHERE runId = ? AND detail = ?').get(w.runId, admissionWakeDetail(w))).toBeUndefined();

      const q = queueAdmissionWake(f.coord, w, 3_000);
      expect(q.queued).toBe(true);
      if (!q.queued) return;
      expect(mailRows(f)).toHaveLength(1);
      expect(deliveryRows(f)).toHaveLength(1);
      expect(evidence(f)).toEqual([{ mailId: q.mailId, runId: w.runId, program: 'prog-a', eventId: q.eventId }]);
      expect(wokenAt(f, w.runId)).toBe(3_000);
      expect(f.coord.callById(block)!.wokenAt).toBe(3_000);
    });
  }

  it('the duplicate arm\'s stamp is required too: a stamp that reports no change throws, and the run keeps its old stamp', () => {
    const f = fixture();
    const w = waiterOf(f);
    plantObservation(f, w.runId, w);
    const before = written(f, w.runId);
    expect(() => queueAdmissionWake(wrapped(f.coord, { markAdmissionWoken: () => false }), w, 2_000)).toThrow();
    expect(written(f, w.runId)).toEqual(before);
    // The real store then answers the duplicate as before.
    expect(queueAdmissionWake(f.coord, w, 3_000)).toEqual({ queued: false, why: 'duplicate' });
    expect(wokenAt(f, w.runId)).toBe(3_000);
  });

  it('a block that does not match the wake is not selected, so its stamp is never asked for', () => {
    const f = fixture();
    const w = waiterOf(f);
    const other = waiterOf(f, { program: 'prog-b', claimedBy: 'coord-b' });
    parkCapacity(f, other.runId);   // coord-a's block naming another run: not selected
    expect(queueAdmissionWake(wrapped(f.coord, { markBlockWoken: () => false }), w, 2_000).queued).toBe(true);
    expect(evidence(f)).toHaveLength(1);
  });
});

describe('provenance: neighbouring producers create no such evidence (spec section 4, "Neighbouring producers")', () => {
  it('ordinary mail, a system mail and a run-less notice write no evidence', () => {
    const f = fixture();
    const w = waiterOf(f);
    f.coord.insertMail({ fromId: 'a', fromUuid: 'a', toId: 'b', runId: w.runId, kind: 'status', subject: 'ordinary', body: 'b', artifacts: [] });
    expect(queueSystemMail(f.coord, { program: 'prog-a', wave: 1, waveOf: 1 }, {
      fromId: 'operator', toId: 'coord-a', runId: w.runId, kind: 'status', subject: 'capacity: room for run 1', body: 'same words, another producer',
    }).queued).toBe(true);
    expect(queueRunlessNotice(f.coord, { toId: 'coord-a', kind: 'status', subject: 'runless', body: 'b' }).queued).toBe(true);
    expect(mailRows(f).length).toBeGreaterThanOrEqual(3);
    expect(evidence(f)).toEqual([]);
  });

  /** One REAL pass of the lane (`admissionWakePass`), over a fixture's store, as `admission-wake.test.ts` builds its own. */
  const realPass = (f: Fixture): Promise<void> => admissionWakePass({
    coord: f.coord, names: [], serial: async (fn) => fn(), workerFacts: async () => ({ kind: 'unmeasured' as const }),
    hostMachine: () => ({ kind: 'unmeasured', why: 'no-reading' }), freedSlotRecent: () => [],
    memory: { recent: [], served: new Map() }, push: () => undefined, warn: () => undefined,
  });

  it('the capacity-block-only path, driven through the real lane pass, mails the block and writes no evidence', async () => {
    const f = fixture();
    f.coord.setCaps({ maxConcurrentWorkers: 5 });
    // A capacity block naming no run, in a programme with no waiter: only the lane's own block arm (`wakeBlock`) wakes it.
    const block = parkCapacity(f, null, 'coord-a', 'prog-a', Date.now() - 60_000);
    expect(f.coord.admissionWaiters()).toEqual([]);
    await realPass(f);
    expect(f.coord.callById(block)!.wokenAt).not.toBeNull();
    expect(mailRows(f).map((m) => m.subject)).toEqual([`wake: call ${block} (capacity)`]);
    expect(evidence(f)).toEqual([]);
  });

  it('CONTROL: the same real pass over a refused run does write its evidence row', async () => {
    const f = fixture();
    f.coord.setCaps({ maxConcurrentWorkers: 5 });
    const w = waiterOf(f);
    await realPass(f);
    const mail = mailRows(f);
    expect(mail.map((m) => m.subject)).toEqual([`capacity: room for run ${w.runId}`]);
    expect(evidence(f)).toEqual([expect.objectContaining({ mailId: mail[0]!.id, runId: w.runId, program: 'prog-a' })]);
  });
});
