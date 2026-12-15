// Task 6n (`admission-wake-provenance-writer`; spec 2026-12-13 section 4, "Upgrade and older writer"): the evidence table is
// forward-only, so a database upgraded from the version before it holds no evidence for the mail an older build sent, an older
// build's wake written against the newer database leaves existing evidence alone and writes none of its own, and a retry of that
// old wake by the newer build binds nothing.
//
// The tree holds no older build, so `oldBuildWake` below stands in for one. WHAT IS FROZEN: only the base's (043630c7ff)
// observation step, kept as a copy of its SQL: the run read under the OLD predicate (idle state, still waiting, the same refusal,
// some claimant: no claimant or programme comparison), the duplicate check, and the `run_events` insert. The copy is on purpose and
// is never edited to follow `queueAdmissionWake`; it names the new table nowhere, as the old build never knew it. WHAT IS TODAY'S
// LIVE CODE, REUSED: `insertSystemMailTx` (the mail, its delivery and envelope) and `CoordStore.markAdmissionWoken` (the stamp), and
// the fixture's `openRun`, `stampAdmissionWait` and `admissionWaiters`. That is sound because the spec keeps the mail helper and the
// delivery schema unchanged (§2), and this task changes neither the stamp nor the mail writers, so an older build's mail and stamp
// writes are today's byte for byte; the one thing that differs between the builds, and the only thing the cases need an old build
// for, is the observation step, which is why it alone is copied.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { admissionWakeDetail, admissionWakeMail, type AdmissionWaiter } from '../src/coord/admissionWake.js';
import { queueAdmissionWake } from '../src/coord/admissionWakeTx.js';
import { insertSystemMailTx } from '../src/coord/rundefsTx.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
/** Found by its DDL, never hard-coded. 0 while no migration creates the table (the base), which every case then refuses. */
const SLOT = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE admission_wake_mail')) + 1;
const userVersion = (d: DatabaseSync): number => (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

/** A database file at the version just before the evidence table: the migrations before its slot, applied as `openCoordDb` applies them. */
function oldFile(): string {
  expect(SLOT, 'no MIGRATIONS entry creates admission_wake_mail').toBeGreaterThan(1);
  const p = path.join(mkTmp('ccrc-admission-wake-upgrade-'), '.ccrc', 'coord.db');
  mkdirSync(path.dirname(p), { recursive: true });
  const raw = new DatabaseSync(p);
  raw.exec('PRAGMA foreign_keys = ON');
  tx(raw, () => { for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!); raw.exec(`PRAGMA user_version = ${SLOT - 1}`); });
  expect(userVersion(raw)).toBe(SLOT - 1);
  raw.close();
  return p;
}

/** A refused, waiting run read back as the lane reads it. */
function waiterOf(coord: CoordStore, program: string, claimedBy: string, at: number): AdmissionWaiter {
  const o = coord.openRun({ program, title: program, project: PROJECT, wave: 1, waveOf: 1, claimedBy });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  coord.stampAdmissionWait(o.id, at);
  const w = coord.admissionWaiters().find((x) => x.runId === o.id);
  if (w === undefined) throw new Error('fixture: no waiter');
  return w;
}

/** FROZEN: the base's `queueAdmissionWake` (insert, mail and stamp), with `insertObservation`'s admission arm as the base wrote it. */
function oldBuildWake(coord: CoordStore, w: AdmissionWaiter, at: number): 'recorded' | 'duplicate' | 'run-gone' {
  return tx(coord.db, () => {
    const run = coord.db.prepare(
      "SELECT state FROM runs WHERE id = ? AND state IN ('planned','awaiting-review','merging','closing') AND admissionWaitSince IS NOT NULL " +
      "AND lastRefusedAt = ? AND claimedBy <> ''",
    ).get(w.runId, w.lastRefusedAt) as { state: string } | undefined;
    if (run === undefined) return 'run-gone';
    const detail = admissionWakeDetail(w);
    if (coord.db.prepare('SELECT 1 AS x FROM run_events WHERE runId = ? AND detail = ? LIMIT 1').get(w.runId, detail) !== undefined) {
      coord.markAdmissionWoken(w.runId, at);
      return 'duplicate';
    }
    coord.db.prepare('INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)')
      .run(w.runId, at, run.state, run.state, 'operator', detail);
    const words = admissionWakeMail(w);
    insertSystemMailTx(coord, { program: w.program }, {
      fromId: 'operator', toId: w.claimedBy, runId: w.runId, kind: 'status', subject: words.subject, body: words.body,
    });
    coord.markAdmissionWoken(w.runId, at);
    return 'recorded';
  });
}

const count = (db: DatabaseSync, table: string): number => (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
const evidenceOf = (db: DatabaseSync): { mailId: number; runId: number; program: string; eventId: number }[] =>
  db.prepare('SELECT mailId, runId, program, eventId FROM admission_wake_mail ORDER BY mailId').all() as never;
const mailIdOf = (db: DatabaseSync, runId: number): number =>
  (db.prepare('SELECT id FROM mail WHERE runId = ? ORDER BY id LIMIT 1').get(runId) as { id: number }).id;

describe('the evidence table across an upgrade and an older writer (spec section 4)', () => {
  it('upgrading a populated version-before file adds the table empty, and gives the old wake\'s mail no evidence', () => {
    const p = oldFile();
    const raw = new DatabaseSync(p);
    raw.exec('PRAGMA foreign_keys = ON');
    const before = new CoordStore(raw);
    const w = waiterOf(before, 'prog-a', 'coord-a', 1_000);
    expect(oldBuildWake(before, w, 2_000)).toBe('recorded');
    raw.close();

    const db = openCoordDb(p);
    expect(userVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admission_wake_mail'").get()).toEqual({ name: 'admission_wake_mail' });
    expect(count(db, 'admission_wake_mail')).toBe(0);
    expect(count(db, 'mail')).toBe(1);
    expect(count(db, 'run_events')).toBeGreaterThanOrEqual(1);
    db.close();
  });

  it('an older build\'s wake against the migrated file writes its wake and no evidence, and leaves an existing evidence row intact', () => {
    const p = oldFile();
    const raw = new DatabaseSync(p);
    raw.exec('PRAGMA foreign_keys = ON');
    raw.close();
    const db = openCoordDb(p);
    const coord = new CoordStore(db);

    // The newer build's own wake: one evidence row.
    const mine = waiterOf(coord, 'prog-a', 'coord-a', 1_000);
    const q = queueAdmissionWake(coord, mine, 2_000);
    expect(q.queued).toBe(true);
    const held = evidenceOf(db);
    expect(held).toHaveLength(1);

    // The older build's wake for another run, over the same file: its observation, its mail, its stamp, and nothing in the table.
    const theirs = waiterOf(coord, 'prog-b', 'coord-b', 1_100);
    const mailBefore = count(db, 'mail');
    expect(oldBuildWake(coord, theirs, 2_100)).toBe('recorded');
    expect(count(db, 'mail')).toBe(mailBefore + 1);
    expect((db.prepare('SELECT admissionWokenAt AS w FROM runs WHERE id = ?').get(theirs.runId) as { w: number }).w).toBe(2_100);
    expect(db.prepare('SELECT 1 AS x FROM run_events WHERE runId = ? AND detail = ?').get(theirs.runId, admissionWakeDetail(theirs))).toEqual({ x: 1 });
    expect(evidenceOf(db), 'the existing row is intact and the old wake added none').toEqual(held);
    db.close();
  });

  it('reopening with the newer build and retrying the old writer\'s wake is a duplicate: no evidence is backfilled for its mail', () => {
    const p = oldFile();
    const raw = new DatabaseSync(p);
    raw.exec('PRAGMA foreign_keys = ON');
    const early = new CoordStore(raw);
    const old = waiterOf(early, 'prog-a', 'coord-a', 1_000);
    expect(oldBuildWake(early, old, 2_000)).toBe('recorded');   // sent by the older build, before the upgrade
    raw.close();

    const first = openCoordDb(p);
    const mid = new CoordStore(first);
    const later = waiterOf(mid, 'prog-b', 'coord-b', 1_100);
    expect(oldBuildWake(mid, later, 2_100)).toBe('recorded');   // sent by an older build against the migrated file
    const oldMailIds = [mailIdOf(first, old.runId), mailIdOf(first, later.runId)];
    first.close();

    const db = openCoordDb(p);
    const coord = new CoordStore(db);
    // Each run's stamp is empty again, as when the old build's stamp is lost or the run is refused and read back as eligible.
    db.prepare('UPDATE runs SET admissionWokenAt = NULL').run();
    const mailBefore = count(db, 'mail');
    const eventsBefore = count(db, 'run_events');
    expect(queueAdmissionWake(coord, old, 3_000)).toEqual({ queued: false, why: 'duplicate' });
    expect(queueAdmissionWake(coord, later, 3_000)).toEqual({ queued: false, why: 'duplicate' });
    expect(count(db, 'mail')).toBe(mailBefore);
    expect(count(db, 'run_events')).toBe(eventsBefore);
    expect(evidenceOf(db).filter((e) => oldMailIds.includes(e.mailId))).toEqual([]);
    expect(evidenceOf(db)).toEqual([]);
    db.close();
  });
});
