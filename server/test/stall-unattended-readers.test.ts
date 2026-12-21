// The four readers the unattended-step lane needs, each beside its owner (plan `2026-12-12-coordinator-unattended-work.md`
// Task U1-3; spec §3.7 and §3.9): `liveProgrammeBlocksOf` (the call record), `activeBoundProgrammesOf` (the programme
// lifecycle store), `stallSelfNoticeAt` (the stall watch's pure input) and `runTipSeenAt` (the tip row). Each is a read:
// the tip read writes nothing. Neutral names only (prog-a, lane-a).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { NewCall } from '../src/coord/coordCalls.js';
import { stallSelfNoticeAt, type StallMailRow, type StallSessionInput } from '../src/coord/stall.js';
import { runTipSeenAt, noteRunTip } from '../src/coord/runTipStore.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-unattended-readers-'), '.ccrc', 'coord.db')));
const block = (o: Partial<NewCall> = {}): NewCall => ({
  class: 'block', runId: null, question: null, options: null, chosen: 'waiting on disk', why: 'full', reversible: true,
  wakeOn: 'disk', ...o,
});

describe('liveProgrammeBlocksOf: a programme block, whoever made it', () => {
  it('reads a programme-scoped block of any coordinator and never a run-scoped one', () => {
    const s = store();
    for (const p of ['prog-a', 'prog-b']) s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, 'active')").run(p, p);
    const runId = Number(s.db.prepare(
      "INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES ('prog-a', 1, 1, 'demo', 'working', 'lane-a-one', 1)",
    ).run().lastInsertRowid);
    const a = s.insertCall('prog-a', 'lane-a-one', block(), null, NOW);
    const b = s.insertCall('prog-a', 'lane-a-two', block({ chosen: 'a second hand' }), null, NOW + 1);
    s.insertCall('prog-a', 'lane-a-one', block({ runId }), null, NOW + 2); // names a run: not the programme's
    s.insertCall('prog-b', 'lane-a-one', block(), null, NOW + 3); // another programme
    s.insertCall('prog-a', 'lane-a-one', { ...block(), class: 'routine', wakeOn: null }, null, NOW + 4); // not a block
    expect(s.liveProgrammeBlocksOf('prog-a', NOW + 10).map((r) => r.id)).toEqual([a, b]);
    expect(s.liveProgrammeBlocksOf('prog-b', NOW + 10)).toHaveLength(1);
    expect(s.liveProgrammeBlocksOf('prog-absent', NOW + 10)).toEqual([]);
  });

  it('uses the live predicate: a woken block and a lapsed one are not read', () => {
    const s = store();
    s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'prog-a', 1, 'active')").run();
    const woken = s.insertCall('prog-a', 'lane-a-one', block(), null, NOW);
    const kept = s.insertCall('prog-a', 'lane-a-one', block(), null, NOW + 1);
    expect(s.markBlockWoken(woken, NOW + 5)).toBe(true);
    expect(s.liveProgrammeBlocksOf('prog-a', NOW + 10).map((r) => r.id)).toEqual([kept]);
    const lapsed = s.callById(kept)!.expiresAt!;
    expect(s.liveProgrammeBlocksOf('prog-a', lapsed)).toEqual([]);
  });
});

describe('activeBoundProgrammesOf: the active, non-placeholder programmes with a bound coordinator', () => {
  const put = (s: CoordStore, slug: string, o: { state?: string; placeholder?: string | null; coordinator?: string | null; uuid?: string | null }): void => {
    s.db.prepare('INSERT INTO programs (slug, title, createdAt, state, placeholder, coordinator, coordinatorUuid) VALUES (?, ?, 1, ?, ?, ?, ?)')
      .run(slug, slug, o.state ?? 'active', o.placeholder ?? null, o.coordinator ?? null, o.uuid ?? null);
  };

  it('lists an active bound programme with its program, coordinator and coordinatorUuid', () => {
    const s = store();
    put(s, 'prog-a', { coordinator: 'lane-a-one', uuid: 'u-1' });
    expect(s.activeBoundProgrammesOf()).toEqual([{ program: 'prog-a', coordinator: 'lane-a-one', coordinatorUuid: 'u-1' }]);
  });

  it('does not list a paused programme, a placeholder, or one with no coordinator', () => {
    const s = store();
    put(s, 'prog-a', { coordinator: 'lane-a-one', uuid: 'u-1' });
    put(s, 'prog-paused', { state: 'paused', coordinator: 'lane-a-two', uuid: 'u-2' });
    put(s, 'prog-ended', { state: 'done', coordinator: 'lane-a-three', uuid: 'u-3' });
    put(s, 'prog-holder', { placeholder: 'unfiled', coordinator: 'lane-a-four', uuid: 'u-4' });
    put(s, 'prog-none', { coordinator: null });
    expect(s.activeBoundProgrammesOf().map((r) => r.program)).toEqual(['prog-a']);
  });
});

describe('stallSelfNoticeAt: the newest watch notice addressed to the session', () => {
  const SESSION = 'lane-a-coord';
  const mail = (id: number, at: number, o: Partial<StallMailRow>): StallMailRow =>
    ({ id, at, runId: null, fromId: 'operator', toId: SESSION, kind: 'status', subject: 's', ...o });
  const input = (rows: readonly StallMailRow[]): StallSessionInput => ({
    sessionId: SESSION, role: 'coordinator', run: null, worker: { present: false }, mark: { ok: false, reason: 'absent' },
    liveStartedAt: null, markUnreadableSince: null, mail: rows, deliveries: [], notices: [],
    arming: { disabled: false, live: true, escalate: true }, coordinationPaused: false,
  });

  it('reads none when there is no notice', () => {
    expect(stallSelfNoticeAt(input([]))).toBeNull();
  });

  it('a stall: report and a stall-check: notice both count; the newest wins', () => {
    expect(stallSelfNoticeAt(input([mail(1, 1000, { subject: 'stall: prog-a' })]))).toBe(1000);
    expect(stallSelfNoticeAt(input([mail(1, 1000, { subject: 'stall-check: wave 2' })]))).toBe(1000);
    expect(stallSelfNoticeAt(input([
      mail(1, 1000, { subject: 'stall: prog-a' }), mail(3, 3000, { subject: 'stall-check: wave 2' }), mail(2, 2000, { subject: 'stall: prog-a' }),
    ]))).toBe(3000);
  });

  it('a coordinator\'s own mail and a notice to another session do not count', () => {
    expect(stallSelfNoticeAt(input([
      mail(1, 1000, { fromId: SESSION, subject: 'stall: mine' }),
      mail(2, 2000, { subject: 'stall: elsewhere', toId: 'lane-a-other' }),
      mail(3, 3000, { subject: 'a plain note' }),
    ]))).toBeNull();
    expect(stallSelfNoticeAt(input([mail(1, 1000, { subject: 'stall: prog-a' }), mail(4, 4000, { fromId: SESSION, subject: 'stall: mine' })]))).toBe(1000);
  });
});

describe('runTipSeenAt: the stored first-seen time, read and never written', () => {
  const rows = (db: DatabaseSync): unknown[] => db.prepare('SELECT runId, tip, seenAt FROM run_tip_seen ORDER BY runId').all();

  it('answers the stored seenAt, or none for a run never seen', () => {
    const s = store();
    expect(s.runTipSeenAt(7)).toBeNull();
    s.noteRunTip(7, 'aaa', 1000);
    expect(s.runTipSeenAt(7)).toBe(1000);
    expect(s.runTipSeenAt(8)).toBeNull();
    // After a different tip it answers the new first-seen time, as the row holds it.
    s.noteRunTip(7, 'bbb', 6000);
    expect(s.runTipSeenAt(7)).toBe(6000);
  });

  it('writes nothing: the row set and its seenAt are unchanged by a read, and a missing run gets no row', () => {
    const s = store();
    noteRunTip(s.db, 7, 'aaa', 1000);
    const before = rows(s.db);
    expect(runTipSeenAt(s.db, 7)).toBe(1000);
    expect(runTipSeenAt(s.db, 99)).toBeNull();
    expect(rows(s.db)).toEqual(before);
    expect(s.db.prepare('SELECT count(*) AS n FROM run_tip_seen').get()).toEqual({ n: 1 });
  });
});
