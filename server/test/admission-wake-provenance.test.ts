// Task 6n (`admission-wake-provenance-writer`; spec 2026-12-13 "Admission wake notice provenance", section 4): the admission
// wake's one transaction (`admissionWakeTx.ts#queueAdmissionWake`) records which run and programme it verified for a new notice.
//
// This file starts as a CHARACTERISATION, green on the base before any source change: it pins what today's transaction writes
// for a new wake and for a duplicate (the observation row, the mail, the delivery, the waiter's wake stamp and the scoped
// capacity blocks), so the change that follows moves only the rows it means to.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { admissionWakeDetail, type AdmissionWaiter } from '../src/coord/admissionWake.js';
import { queueAdmissionWake } from '../src/coord/admissionWakeTx.js';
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
const events = (f: Fixture, runId: number): string[] => f.coord.runEvents(runId).map((e) => e.detail);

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

    expect(events(f, w.runId)).toEqual(expect.arrayContaining([admissionWakeDetail(w)]));
    expect(events(f, w.runId).filter((d) => d === admissionWakeDetail(w))).toHaveLength(1);
    const ev = f.coord.runEvents(w.runId).find((e) => e.detail === admissionWakeDetail(w))!;
    expect(ev.at).toBe(2_000);

    const mail = mailRows(f);
    expect(mail).toEqual([{ id: q.mailId, runId: w.runId, toId: 'coord-a', fromId: 'operator', kind: 'status',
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
