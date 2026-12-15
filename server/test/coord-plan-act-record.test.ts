// Coordinator unattended work, Task M1-3 (plan `docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md`, spec §13):
// each plan writer records its act in `coord_plan_acts` inside its own transaction and only when its statement changed a
// row, and `firstMoveSince` is the one reader of moves, scoped to a span's steps. FIXTURE coord.db files only.
import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import {
  applyPlanChanges, markTicketDone, writePhaseRef, MIGRATION_PLAN_BY, NO_PLAN_CHANGES, type PlanChanges,
} from '../src/coord/planStore.js';
import { PLAN_ACT_KINDS, firstMoveSince, notePlanActInTx, type PlanActKind } from '../src/coord/planActStore.js';
import * as moveScopeModule from '../src/coord/moveScope.js';
import { moveScopeOf, type MoveScope } from '../src/coord/moveScope.js';
import { mkTmp } from './tmpHelpers.js';

let db: DatabaseSync;
let coord: CoordStore;
beforeEach(() => {
  coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-plan-acts-'), '.ccrc', 'coord.db')));
  db = coord.db;
});

interface Act { at: number; session: string; program: string; kind: string; ticketId: number | null; epicId: number | null }
const acts = (): Act[] => db.prepare('SELECT at, session, program, kind, ticketId, epicId FROM coord_plan_acts ORDER BY id').all() as unknown as Act[];
const kinds = (): string[] => acts().map((a) => a.kind);
const idOf = (table: 'plan_tickets' | 'plan_epics' | 'plan_phases', key: string, program = 'prog-a'): number =>
  (db.prepare(`SELECT id FROM ${table} WHERE program = ? AND key = ?`).get(program, key) as { id: number }).id;

const epic = (key: string, ordinal: number) => ({ key, project: 'project-a', waves: [ordinal], ordinal, title: key, summary: 's' });
const ticket = (epicKey: string, key: string) => ({
  program: null, epicKey, checkpointKey: null, key, kind: 'work' as const, title: key, body: 'b', project: 'project-a', source: 'plan' as const,
});
const changes = (over: Partial<PlanChanges>): PlanChanges => ({ ...NO_PLAN_CHANGES(), ...over });
const put = (c: PlanChanges, by = 'session-a', now = 100, program = 'prog-a'): void =>
  applyPlanChanges(db, program, c, by, now, { home: 'project-a', title: program, state: 'paused' } as never);
const phases = (keys: string[], refs: { phaseKey: string; kind: 'epic' | 'ticket'; key: string }[] = []): PlanChanges['phases'] => ({
  phases: { insert: keys.map((k, i) => ({ key: k, ordinal: i + 1, title: k, summary: 's' })), update: [], drop: [] }, refs,
});

/** prog-a: epics e1 (tickets ta, tb) and e2 (ticket tc); no phases. Acts of this seeding are cleared. */
const seed = (): void => {
  put(changes({
    epics: { insert: [epic('e1', 1), epic('e2', 2)], update: [], drop: [] },
    tickets: { insert: [ticket('e1', 'ta'), ticket('e1', 'tb'), ticket('e2', 'tc')], update: [], drop: [] },
  }));
  db.exec('DELETE FROM coord_plan_acts');
};
const addPhases = (keys: string[], refs: { phaseKey: string; kind: 'epic' | 'ticket'; key: string }[] = [], by = 'session-a', now = 110): void =>
  put(changes({ phases: phases(keys, refs) }), by, now);
const BOOM = "CREATE TRIGGER act_boom BEFORE INSERT ON coord_plan_acts BEGIN SELECT RAISE(ABORT, 'act refused'); END";

describe('the act kinds', () => {
  it('are one derived list of eight', () => {
    expect([...PLAN_ACT_KINDS].sort()).toEqual(['block-ticket', 'carry', 'epic-dropped', 'phase-declared', 'ref-added', 'ref-removed', 'ticket-done', 'ticket-dropped']);
  });
});

describe('the put writes its acts, in its own transaction', () => {
  it('a phase declared, a ticket reference and an epic reference each leave one act under the putter and the programme', () => {
    seed();
    addPhases(['p1'], [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }, { phaseKey: 'p1', kind: 'epic', key: 'e2' }], 'session-a', 120);
    expect(acts()).toEqual([
      { at: 120, session: 'session-a', program: 'prog-a', kind: 'phase-declared', ticketId: null, epicId: null },
      { at: 120, session: 'session-a', program: 'prog-a', kind: 'ref-added', ticketId: idOf('plan_tickets', 'ta'), epicId: idOf('plan_epics', 'e1') },
      { at: 120, session: 'session-a', program: 'prog-a', kind: 'ref-added', ticketId: null, epicId: idOf('plan_epics', 'e2') },
    ]);
  });

  it('a ticket drop and an epic drop each leave their act, the ticket one naming its epic', () => {
    seed();
    put(changes({
      epics: { insert: [], update: [], drop: [{ id: idOf('plan_epics', 'e2'), why: 'w' }] },
      tickets: { insert: [], update: [], drop: [{ id: idOf('plan_tickets', 'tb'), why: 'w' }] },
    }), 'session-a', 130);
    expect(acts()).toEqual([
      { at: 130, session: 'session-a', program: 'prog-a', kind: 'epic-dropped', ticketId: null, epicId: idOf('plan_epics', 'e2') },
      { at: 130, session: 'session-a', program: 'prog-a', kind: 'ticket-dropped', ticketId: idOf('plan_tickets', 'tb'), epicId: idOf('plan_epics', 'e1') },
    ]);
  });

  it('a repeated ticket drop and a repeated epic drop change no row and write no second act (review 5906 F3)', () => {
    seed();
    const drops = (): PlanChanges => changes({
      epics: { insert: [], update: [], drop: [{ id: idOf('plan_epics', 'e2'), why: 'first' }] },
      tickets: { insert: [], update: [], drop: [{ id: idOf('plan_tickets', 'tb'), why: 'first' }] },
    });
    put(drops(), 'session-a', 130);
    const rows = (): unknown => [
      db.prepare("SELECT state, droppedWhy FROM plan_epics WHERE key = 'e2'").get(), db.prepare("SELECT state, droppedWhy FROM plan_tickets WHERE key = 'tb'").get(),
    ];
    const after = rows();
    // The same drops again, straight through the writer (the put's own verdict would stop most repeats earlier).
    const again = drops();
    again.epics.drop[0]!.why = 'second';
    again.tickets.drop[0]!.why = 'second';
    put(again, 'session-b', 131);
    expect(rows()).toEqual(after);
    expect(kinds()).toEqual(['epic-dropped', 'ticket-dropped']);
  });

  it('the put writes no kind that belongs to another door', () => {
    seed();
    addPhases(['p1'], [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }]);
    put(changes({ tickets: { insert: [], update: [], drop: [{ id: idOf('plan_tickets', 'tb'), why: 'w' }] } }));
    expect(new Set(kinds())).toEqual(new Set(['phase-declared', 'ref-added', 'ticket-dropped']));
  });

  it('a throw while the act is written leaves neither the plan change nor the act', () => {
    seed();
    db.exec(BOOM);
    expect(() => addPhases(['p1'])).toThrow(/act refused/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM plan_phases').get()).toEqual({ n: 0 });
    expect(() => put(changes({ tickets: { insert: [], update: [], drop: [{ id: idOf('plan_tickets', 'ta'), why: 'w' }] } }))).toThrow(/act refused/);
    expect(db.prepare("SELECT state FROM plan_tickets WHERE key = 'ta'").get()).toEqual({ state: 'open' });
    expect(acts()).toEqual([]);
  });
});

describe('plan phase-ref writes its act, in its own transaction', () => {
  it('an insert is a ref-added under the caller, with the ticket\'s epic; an epic reference names the epic alone', () => {
    seed(); addPhases(['p1']); db.exec('DELETE FROM coord_plan_acts');
    const p1 = idOf('plan_phases', 'p1');
    writePhaseRef(db, { kind: 'insert', phaseId: p1, refKind: 'ticket', refId: idOf('plan_tickets', 'tc') }, 'session-b', 200);
    writePhaseRef(db, { kind: 'insert', phaseId: p1, refKind: 'epic', refId: idOf('plan_epics', 'e1') }, 'session-b', 201);
    expect(acts()).toEqual([
      { at: 200, session: 'session-b', program: 'prog-a', kind: 'ref-added', ticketId: idOf('plan_tickets', 'tc'), epicId: idOf('plan_epics', 'e2') },
      { at: 201, session: 'session-b', program: 'prog-a', kind: 'ref-added', ticketId: null, epicId: idOf('plan_epics', 'e1') },
    ]);
  });

  it('a removed reference leaves a ref-removed act although its row is gone', () => {
    seed(); addPhases(['p1'], [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }]); db.exec('DELETE FROM coord_plan_acts');
    const row = db.prepare('SELECT id FROM plan_phase_refs').get() as { id: number };
    writePhaseRef(db, { kind: 'delete', refRowId: row.id }, 'session-b', 210);
    expect(db.prepare('SELECT COUNT(*) AS n FROM plan_phase_refs').get()).toEqual({ n: 0 });
    expect(acts()).toEqual([
      { at: 210, session: 'session-b', program: 'prog-a', kind: 'ref-removed', ticketId: idOf('plan_tickets', 'ta'), epicId: idOf('plan_epics', 'e1') },
    ]);
  });

  it('a delete of a row that is not there writes no act', () => {
    seed();
    writePhaseRef(db, { kind: 'delete', refRowId: 999 }, 'session-b', 210);
    expect(acts()).toEqual([]);
  });

  it('a carry names its session and the PHASE\'s programme, not the ticket\'s own', () => {
    seed(); addPhases(['p1', 'p2']); db.exec('DELETE FROM coord_plan_acts');
    db.prepare("UPDATE plan_tickets SET program = 'prog-z' WHERE key = 'ta'").run();
    const ta = db.prepare("SELECT id FROM plan_tickets WHERE key = 'ta'").get() as { id: number };
    writePhaseRef(db, { kind: 'carry', fromPhaseId: idOf('plan_phases', 'p1'), toPhaseId: idOf('plan_phases', 'p2'), ticketId: ta.id }, 'session-b', 220);
    expect(acts()).toEqual([
      { at: 220, session: 'session-b', program: 'prog-a', kind: 'carry', ticketId: ta.id, epicId: idOf('plan_epics', 'e1') },
    ]);
  });

  it('a repeated insert writes no second act', () => {
    seed(); addPhases(['p1']); db.exec('DELETE FROM coord_plan_acts');
    const w = { kind: 'insert', phaseId: idOf('plan_phases', 'p1'), refKind: 'ticket', refId: idOf('plan_tickets', 'ta') } as const;
    writePhaseRef(db, w, 'session-b', 230);
    writePhaseRef(db, w, 'session-b', 231);
    expect(kinds()).toEqual(['ref-added']);
  });

  it('a change whose phase row cannot be read throws and rolls back rather than committing without its act (review 5906 F7)', () => {
    seed();
    // The foreign key normally refuses such a row first; with it off, the act's own read of the phase is what refuses.
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      expect(() => writePhaseRef(db, { kind: 'insert', phaseId: 999, refKind: 'ticket', refId: idOf('plan_tickets', 'ta') }, 'session-b', 235))
        .toThrow(/no phase 999/);
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM plan_phase_refs').get()).toEqual({ n: 0 });
    expect(acts()).toEqual([]);
  });

  it('a repeated carry to the same phase changes no row and writes no second act (review 5906 F3)', () => {
    seed(); addPhases(['p1', 'p2', 'p3'], [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }]); db.exec('DELETE FROM coord_plan_acts');
    const w = { kind: 'carry', fromPhaseId: idOf('plan_phases', 'p1'), toPhaseId: idOf('plan_phases', 'p2'), ticketId: idOf('plan_tickets', 'ta') } as const;
    writePhaseRef(db, w, 'session-b', 240);
    const refs = (): unknown => db.prepare('SELECT phaseId, kind, refId, carriedTo, carriedAt FROM plan_phase_refs ORDER BY id').all();
    const after = refs();
    writePhaseRef(db, w, 'session-b', 241);
    expect(refs()).toEqual(after);       // the carry's time stays the first one's
    expect(kinds()).toEqual(['carry']);
    // A carry of the same reference on to another phase is a change, and its own act.
    writePhaseRef(db, { ...w, toPhaseId: idOf('plan_phases', 'p3') }, 'session-b', 242);
    expect(kinds()).toEqual(['carry', 'carry']);
  });

  it('the door writes no kind that belongs to another door', () => {
    seed(); addPhases(['p1', 'p2']); db.exec('DELETE FROM coord_plan_acts');
    const p1 = idOf('plan_phases', 'p1');
    const ta = idOf('plan_tickets', 'ta');
    writePhaseRef(db, { kind: 'insert', phaseId: p1, refKind: 'ticket', refId: ta }, 'session-b', 1);
    writePhaseRef(db, { kind: 'carry', fromPhaseId: p1, toPhaseId: idOf('plan_phases', 'p2'), ticketId: ta }, 'session-b', 2);
    writePhaseRef(db, { kind: 'delete', refRowId: (db.prepare('SELECT id FROM plan_phase_refs WHERE phaseId = ? LIMIT 1').get(p1) as { id: number }).id }, 'session-b', 3);
    writePhaseRef(db, { kind: 'none' }, 'session-b', 4);
    expect(kinds()).toEqual(['ref-added', 'carry', 'ref-removed']);
  });

  it('a throw while the act is written leaves no reference, no carry and no deletion', () => {
    seed(); addPhases(['p1', 'p2'], [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }]); db.exec('DELETE FROM coord_plan_acts');
    const p1 = idOf('plan_phases', 'p1');
    const ta = idOf('plan_tickets', 'ta');
    db.exec(BOOM);
    const refs = (): unknown => db.prepare('SELECT phaseId, kind, refId, carriedTo FROM plan_phase_refs ORDER BY id').all();
    const before = refs();
    expect(() => writePhaseRef(db, { kind: 'insert', phaseId: p1, refKind: 'ticket', refId: idOf('plan_tickets', 'tb') }, 'session-b', 1)).toThrow(/act refused/);
    expect(() => writePhaseRef(db, { kind: 'carry', fromPhaseId: p1, toPhaseId: idOf('plan_phases', 'p2'), ticketId: ta }, 'session-b', 2)).toThrow(/act refused/);
    expect(() => writePhaseRef(db, { kind: 'delete', refRowId: (db.prepare('SELECT id FROM plan_phase_refs').get() as { id: number }).id }, 'session-b', 3)).toThrow(/act refused/);
    expect(refs()).toEqual(before);
  });
});

describe('plan ticket-done writes its act, in its own transaction', () => {
  it('writes ticket-done under the caller and the ticket\'s own programme, once', () => {
    seed();
    const ta = idOf('plan_tickets', 'ta');
    markTicketDone(db, ta, { pr: 5 }, 'session-b', 300);
    markTicketDone(db, ta, { pr: 5 }, 'session-b', 301);
    expect(acts()).toEqual([{ at: 300, session: 'session-b', program: 'prog-a', kind: 'ticket-done', ticketId: ta, epicId: idOf('plan_epics', 'e1') }]);
  });

  it('a ticket a run holds writes none', () => {
    seed();
    const ta = idOf('plan_tickets', 'ta');
    db.prepare('UPDATE plan_tickets SET runId = 1 WHERE id = ?').run(ta);
    markTicketDone(db, ta, { pr: 5 }, 'session-b', 300);
    expect(acts()).toEqual([]);
  });

  it('a throw while the act is written leaves the ticket open', () => {
    seed();
    db.exec(BOOM);
    expect(() => markTicketDone(db, idOf('plan_tickets', 'ta'), { pr: 5 }, 'session-b', 300)).toThrow(/act refused/);
    expect(db.prepare("SELECT state FROM plan_tickets WHERE key = 'ta'").get()).toEqual({ state: 'open' });
  });

  it('a ticket of no programme writes no act (the table\'s programme is not null)', () => {
    seed();
    db.prepare("UPDATE plan_tickets SET program = NULL WHERE key = 'ta'").run();
    const ta = (db.prepare("SELECT id FROM plan_tickets WHERE key = 'ta'").get() as { id: number }).id;
    markTicketDone(db, ta, { pr: 5 }, 'session-b', 300);
    expect(db.prepare("SELECT state FROM plan_tickets WHERE key = 'ta'").get()).toEqual({ state: 'done' });
    expect(acts()).toEqual([]);
  });
});

describe('a writer that is no session passes its own word', () => {
  it('a sync-word write is found by no session\'s reader', () => {
    seed(); addPhases(['p1']); db.exec('DELETE FROM coord_plan_acts');
    writePhaseRef(db, { kind: 'insert', phaseId: idOf('plan_phases', 'p1'), refKind: 'ticket', refId: idOf('plan_tickets', 'ta') }, MIGRATION_PLAN_BY, 400);
    markTicketDone(db, idOf('plan_tickets', 'tb'), { pr: 1 }, MIGRATION_PLAN_BY, 401);
    expect(acts().map((a) => a.session)).toEqual([MIGRATION_PLAN_BY, MIGRATION_PLAN_BY]);
    for (const who of ['session-a', 'session-b', 'coord-a']) {
      expect(db.prepare('SELECT COUNT(*) AS n FROM coord_plan_acts WHERE session = ?').get(who)).toEqual({ n: 0 });
      // A scope that names every ticket and counts a declared phase: nothing of a sync-word writer is any session's move.
      const everything: MoveScope = { tickets: [idOf('plan_tickets', 'ta'), idOf('plan_tickets', 'tb'), idOf('plan_tickets', 'tc')], noCurrentPhase: true };
      expect(firstMoveSince(db, { session: who, program: 'prog-a', from: 0, until: null, scope: everything })).toBeNull();
    }
  });
});

// ── the reader ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const S = 'session-a';
const scope = (tickets: number[], noCurrentPhase = false): MoveScope => ({ tickets, noCurrentPhase });
const act = (kind: PlanActKind, at: number, ticketId: number | null, epicId: number | null, session = S, program = 'prog-a'): void =>
  notePlanActInTx(db, { at, session, program, kind, ticketId, epicId });
const run = (o: { ticketId: number | null; openedAt: number; dispatchedAt?: number | null; program?: string; claimedBy?: string }): number => {
  const program = o.program ?? 'prog-a';
  db.prepare("INSERT OR IGNORE INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, 'active')").run(program, program);
  return Number(db.prepare(
    "INSERT INTO runs (program, wave, project, state, kind, openedAt, dispatchedAt, claimedBy, ticketId) VALUES (?, 1, 'project-a', 'working', 'work', ?, ?, ?, ?)",
  ).run(program, o.openedAt, o.dispatchedAt ?? null, o.claimedBy ?? S, o.ticketId).lastInsertRowid);
};
const ask = (sc: MoveScope, from = 0, until: number | null = null, over: { session?: string; program?: string } = {}) =>
  firstMoveSince(db, { session: over.session ?? S, program: over.program ?? 'prog-a', from, until, scope: sc });

describe('firstMoveSince', () => {
  let ta: number; let tb: number; let tc: number; let e1: number; let e2: number;
  beforeEach(() => {
    seed();
    ta = idOf('plan_tickets', 'ta'); tb = idOf('plan_tickets', 'tb'); tc = idOf('plan_tickets', 'tc');
    e1 = idOf('plan_epics', 'e1'); e2 = idOf('plan_epics', 'e2');
  });

  it('answers null when nothing stands', () => {
    expect(ask(scope([ta]))).toBeNull();
    expect(ask(scope([], true))).toBeNull();
  });

  it('answers a run opened holding a scoped ticket, then its dispatch, strictly after from', () => {
    const r = run({ ticketId: ta, openedAt: 500, dispatchedAt: 600 });
    expect(ask(scope([ta]))).toEqual({ at: 500, kind: 'run-opened', ticketId: ta, runId: r });
    expect(ask(scope([ta]), 500)).toEqual({ at: 600, kind: 'run-dispatched', ticketId: ta, runId: r });
    expect(ask(scope([ta]), 600)).toBeNull();
  });

  it('never answers a move at or after until', () => {
    run({ ticketId: ta, openedAt: 500, dispatchedAt: 600 });
    expect(ask(scope([ta]), 0, 500)).toBeNull();
    expect(ask(scope([ta]), 500, 600)).toBeNull();
    expect(ask(scope([ta]), 500, 601)?.kind).toBe('run-dispatched');
  });

  it('a run holding a ticket outside the scope is no move for it', () => {
    run({ ticketId: tc, openedAt: 500, dispatchedAt: 600 });
    run({ ticketId: null, openedAt: 510 });
    expect(ask(scope([ta, tb]))).toBeNull();
    expect(ask(scope([tc]))?.at).toBe(500);
  });

  it('answers each act kind on a scoped ticket', () => {
    const cases: [PlanActKind, number | null, number | null][] = [
      ['ref-added', ta, e1], ['ref-removed', ta, e1], ['carry', ta, e1], ['ticket-done', ta, e1], ['ticket-dropped', ta, e1],
      ['epic-dropped', null, e1],
    ];
    for (const [kind, ticketId, epicId] of cases) {
      db.exec('DELETE FROM coord_plan_acts');
      act(kind, 700, ticketId, epicId);
      expect({ kind, got: ask(scope([ta]))?.kind }).toEqual({ kind, got: kind });
      expect(ask(scope([ta]), 700)).toBeNull();
      expect(ask(scope([ta]), 0, 700)).toBeNull();
    }
  });

  it('an epic drop counts only for the epic of a scoped ticket', () => {
    act('epic-dropped', 700, null, e2);
    expect(ask(scope([ta, tb]))).toBeNull();
    expect(ask(scope([tc]))?.kind).toBe('epic-dropped');
  });

  it('an act on a ticket outside the scope is no move: a follow-up filed for a parked run leaves step B untouched', () => {
    const follow = idOf('plan_tickets', 'tc');
    act('ref-added', 700, follow, e2);
    expect(ask(scope([tb]))).toBeNull();
    expect(ask(scope([tb, follow]))?.kind).toBe('ref-added');
  });

  it('phase-declared counts for a scope with no current phase and not for one with', () => {
    act('phase-declared', 700, null, null);
    expect(ask(scope([tb], false))).toBeNull();
    expect(ask(scope([tb], true))).toEqual({ at: 700, kind: 'phase-declared', ticketId: null, runId: null });
    expect(ask(scope([], true))?.kind).toBe('phase-declared');
  });

  it('an empty ticket list matches no ticket', () => {
    run({ ticketId: ta, openedAt: 500 });
    act('ticket-done', 700, ta, e1);
    expect(ask(scope([]))).toBeNull();
  });

  it('answers the earliest of runs and acts, runs first on a tie', () => {
    act('ref-added', 550, ta, e1);
    const r = run({ ticketId: ta, openedAt: 550, dispatchedAt: 650 });
    act('ticket-done', 600, ta, e1);
    expect(ask(scope([ta]))).toEqual({ at: 550, kind: 'run-opened', ticketId: ta, runId: r });
    expect(ask(scope([ta]), 550)?.kind).toBe('ticket-done');
    expect(ask(scope([ta]), 600)?.kind).toBe('run-dispatched');
  });

  it('answers only the named programme\'s and the named session\'s moves', () => {
    run({ ticketId: ta, openedAt: 500, program: 'prog-z' });
    run({ ticketId: ta, openedAt: 510, claimedBy: 'session-b' });
    act('ticket-done', 520, ta, e1, S, 'prog-z');
    act('ticket-done', 530, ta, e1, 'session-b', 'prog-a');
    expect(ask(scope([ta]))).toBeNull();
    expect(ask(scope([], true))).toBeNull();
    expect(ask(scope([ta]), 0, null, { session: 'session-b' })?.at).toBe(510);
    expect(ask(scope([ta]), 0, null, { program: 'prog-z' })?.at).toBe(500);
    expect(ask(scope([ta]), 500, null, { program: 'prog-z' })?.at).toBe(520);
  });

  it('a scope counts neither a run holding no ticket nor an act on a ticket outside it, whatever the programme and the session', () => {
    // The scoped replacement of what the removed unscoped read counted: every run and every act of the session in the programme.
    run({ ticketId: null, openedAt: 500 });
    expect(ask(scope([ta, tb, tc], true))).toBeNull();
    act('ref-added', 710, 99999, null);
    expect(ask(scope([ta, tb, tc], false))).toBeNull();
    act('phase-declared', 700, null, null);
    expect(ask(scope([ta], false))).toBeNull();
    expect(ask(scope([ta], true))?.kind).toBe('phase-declared');
  });

  it('never answers a mail, a call record or an item', () => {
    coord.insertMail({ fromId: S, fromUuid: 'u', toId: 'coord-a', runId: null, kind: 'status', subject: 's', body: 'b', artifacts: [] });
    coord.insertCall('prog-a', S, { class: 'block', runId: null, question: null, options: null, chosen: 'c', why: 'w', reversible: true, wakeOn: null }, 'b', 600);
    coord.raiseItem({
      program: 'prog-a', runId: null, raisedBy: S, kind: 'value', title: 't', why: 'w', how: [], options: null,
      neededBy: 'soon', soonLabel: null, secretSlot: null,
    }, 650);
    expect(ask(scope([], true))).toBeNull();
    expect(ask(scope([ta, tb, tc], true))).toBeNull();
  });
});

describe('moveScopeOf, and the unscoped read is gone (R1-1)', () => {
  it('the scope is the sorted union of the ready and the open-episode tickets, deduplicated', () => {
    expect(moveScopeOf([5, 2], [9, 2], true)).toEqual({ tickets: [2, 5, 9], noCurrentPhase: false });
    expect(moveScopeOf([], [], false)).toEqual({ tickets: [], noCurrentPhase: true });
  });
  it('does not mutate its inputs', () => {
    const a = [3, 1]; moveScopeOf(a, [], true);
    expect(a).toEqual([3, 1]);
  });
  it('the module holds no unscoped marker, and a query that names none reads no move (no scope, no counted move)', () => {
    expect(Object.keys(moveScopeModule)).not.toContain('UNSCOPED');
    run({ ticketId: null, openedAt: 500 });
    // A query with no `tickets` list is a type error and a runtime refusal alike: it never reads as "every act".
    expect(() => firstMoveSince(db, { session: S, program: 'prog-a', from: 0, until: null, scope: { kind: 'unscoped' } as never })).toThrow();
  });
});
