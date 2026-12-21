// The two stamp prechecks (Overlord W2, request record PR B, second part; task note
// docs/superpowers/programs/overlord/w2-request-record-b2.md §4): the request store's two plans and the act writer's plan ask the
// sequence line's verdict (the time, the actor) and, for the act writer, the checks' serialisation, BEFORE anything is appended,
// so an apply cannot refuse after a door's journal record (review 4156 C1; act rows A1, limit 6). Before this piece each of these
// inputs planned `ok` and then threw inside the apply. Fixture databases in temp dirs only, neutral names, never the live HOME.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyRequestInsertInTx, planRequestInsertInTx, planRequestMoveInTx, type RequestInsertInput, type RequestMoveInput,
} from '../src/coord/overlordRequestStore.js';
import { writeActInTx, type ActJournalPort, type ActWrite } from '../src/coord/overlordActsStore.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { SEQUENCE_ACTOR_MAX } from '../../shared/overlord-sequence.js';
import { allowFor } from './actCases.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-stamp-pre-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-stamp-pre-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const AT = 1_800_000_000_000;
const insertInput = (over: Partial<RequestInsertInput> = {}): RequestInsertInput => ({
  origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [], cites: [], journalHighest: null,
  actor: 'overlord', actorId: 'overlord-a', at: AT, ...over,
});
const openOne = (db: DatabaseSync): number => tx(db, () => {
  const p = planRequestInsertInTx(db, insertInput());
  if (!p.ok) throw new Error(p.why);
  return applyRequestInsertInTx(db, p.plan).row.id;
});
const moveInput = (id: number, over: Partial<RequestMoveInput> = {}): RequestMoveInput => ({
  id, move: 'escalate', actor: 'overlord', actorId: 'overlord-a', at: AT + 1, expectRevision: 0, reason: 'needs-start', promiseAt: null,
  set: {}, ...over,
});
const planInsert = (db: DatabaseSync, over: Partial<RequestInsertInput>) => tx(db, () => planRequestInsertInTx(db, insertInput(over)));
const planMove = (db: DatabaseSync, id: number, over: Partial<RequestMoveInput>) => tx(db, () => planRequestMoveInTx(db, moveInput(id, over)));

describe('follow-up (a): the request store plans ask the stamp verdict and the times', () => {
  it('CONTROL: a well-formed insert and a well-formed escalate plan ok', () => {
    const db = openDb();
    expect(planInsert(db, {}).ok).toBe(true);
    expect(planMove(db, openOne(db), {}).ok).toBe(true);
  });

  it('the insert plan refuses a time the line refuses (negative, fractional, past a safe integer) as bad-field, before any write', () => {
    const db = openDb();
    for (const at of [-1, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
      const p = planInsert(db, { at });
      expect(p, String(at)).toMatchObject({ ok: false, why: 'bad-field', detail: 'line: bad-at' });
    }
  });

  it('the insert plan refuses an actor id the line refuses (empty, or longer than the line holds) as bad-field', () => {
    const db = openDb();
    expect(planInsert(db, { actorId: '' })).toMatchObject({ ok: false, why: 'bad-field', detail: 'line: bad-actor' });
    expect(planInsert(db, { actorId: 'a'.repeat(SEQUENCE_ACTOR_MAX + 1) })).toMatchObject({ ok: false, why: 'bad-field', detail: 'line: bad-actor' });
  });

  it('the move plan refuses a time or a promise that is not a safe count as bad-field', () => {
    const db = openDb();
    const id = openOne(db);
    for (const over of [{ at: -1 }, { at: 0.5 }, { at: Number.NaN }, { promiseAt: 1.5 }, { promiseAt: -3 }] as Partial<RequestMoveInput>[]) {
      expect(planMove(db, id, over), JSON.stringify(over)).toMatchObject({ ok: false, why: 'bad-field' });
    }
  });

  it('the move plan refuses an actor id the line refuses when the state word changes, as bad-field', () => {
    const db = openDb();
    const id = openOne(db);
    expect(planMove(db, id, { actorId: '' })).toMatchObject({ ok: false, why: 'bad-field' });
    expect(planMove(db, id, { actorId: 'a'.repeat(SEQUENCE_ACTOR_MAX + 1) })).toMatchObject({ ok: false, why: 'bad-field' });
  });
});

// ------------------------------------------------------------------------------------------------------------- the act writer

interface Counting extends ActJournalPort { appends: number }
const counting = (): Counting => {
  const j: Counting = { appends: 0, appendInTx(_db, records, apply) { j.appends += 1; apply(); return { ok: true as const, sequence: records.length }; } };
  return j;
};
let opSeed = 0;
const actInput = (over: Partial<ActWrite> = {}): ActWrite => {
  const base: Omit<ActWrite, 'allow'> = {
    kind: 'relay', effect: null, programme: null, cell: 'allow', state: 'done', target: { kind: 'request', id: 7, revision: 0 },
    targets: [{ kind: 'request', id: '7', revision: 0 }], requestId: 7, widens: null, opens: null, summary: 'route it', why: 'its owner',
    authority: 'own', actor: serverActorOf('lane-a'), identityStrength: 'attributed', isolation: 'shared-user',
    fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: (++opSeed).toString(16).padStart(32, '0'), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' },
    checks: [], journalHighest: null, ...over,
  };
  const allow = allowFor(mayAct, { act: base.kind, effect: null, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId });
  return { ...base, allow };
};
const actRows = (db: DatabaseSync): number => (db.prepare('SELECT count(*) AS n FROM overlord_acts').get() as { n: number }).n;

describe('follow-up (b): the act writer asks the line verdict and the checks serialisation before the append', () => {
  it('CONTROL: a well-formed write appends once and writes its row', () => {
    const db = openDb();
    const j = counting();
    expect(tx(db, () => writeActInTx(db, j, actInput(), AT)).ok).toBe(true);
    expect([j.appends, actRows(db)]).toEqual([1, 1]);
  });

  it('a time the act line refuses is bad-row before the append: no append, no row', () => {
    const db = openDb();
    for (const at of [-1, 2.5]) {
      const j = counting();
      expect(tx(db, () => writeActInTx(db, j, actInput(), at)), String(at)).toMatchObject({ ok: false, error: 'bad-row', detail: 'act line: bad-at' });
      expect([j.appends, actRows(db)], String(at)).toEqual([0, 0]);
    }
  });

  it('checks that cannot be serialised are bad-row before the append: no append, no row', () => {
    const db = openDb();
    const j = counting();
    const w = actInput({ checks: [{ row: 'programme.pick', n: 1n }] as unknown as ActWrite['checks'] });
    expect(tx(db, () => writeActInTx(db, j, w, AT))).toMatchObject({ ok: false, error: 'bad-row' });
    expect([j.appends, actRows(db)]).toEqual([0, 0]);
  });
});
