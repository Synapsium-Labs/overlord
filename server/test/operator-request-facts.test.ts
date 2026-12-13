// Overlord W2, operator request doors Task 2: `tapFactsOf`, the facts a tap is decided from (plan
// `w2-operator-request-doors.md` section 1 OD2 and section 4). Rows come through the stores' own writers (the request insert and move,
// `writeActInTx`, `settleActInTx`, `setActOutcomeInTx`), never a raw INSERT. Fixture databases in temp dirs only, neutral names.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { setActOutcomeInTx, settleActInTx, writeActInTx, type ActJournalPort, type ActWrite } from '../src/coord/overlordActsStore.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, planRequestInsertInTx, planRequestMoveInTx, type RequestMoveInput,
} from '../src/coord/overlordRequestStore.js';
import { tapFactsOf } from '../src/coord/operatorRequestFacts.js';
import { actRow } from '../../shared/overlord.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { allowFor } from './actCases.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-tap-facts-template-'), 'coord.db');
  openCoordDb(template).close();
}, 120_000);
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-tap-facts-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const AT = 1_800_000_000_000;
const ACTOR = serverActorOf('lane-a');

const journal = (): ActJournalPort => ({
  appendInTx(_db: DatabaseSync, records: readonly unknown[], apply: () => void) { apply(); return { ok: true as const, sequence: records.length }; },
});

let opSeed = 0;
const opKey = (): string => (++opSeed).toString(16).padStart(32, '0');
let nextTarget = 100;
/** One act write with a fresh allow minted for exactly that write, as the model files do. */
const actInput = (over: Partial<ActWrite> = {}): ActWrite => {
  const n = nextTarget++;
  const kind = 'relay';
  const base: Omit<ActWrite, 'allow'> = {
    kind, effect: null, programme: null, cell: 'allow', state: 'done', target: { kind: 'request', id: n, revision: 0 },
    targets: [{ kind: 'request', id: String(n), revision: 0 }], requestId: n, widens: null, opens: null, summary: 'route it', why: 'its owner',
    authority: 'own', actor: ACTOR, identityStrength: 'attributed', isolation: 'shared-user', fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: opKey(), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' }, checks: [], journalHighest: null, ...over,
  };
  const allow = over.allow ?? allowFor(mayAct, { act: base.kind, effect: base.effect, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId,
    answer: actRow(kind)?.answer === true ? { kind: 'answer', evidence: 'enough', askOrAct: 'act', blindCheck: 'clear-yes' } : undefined });
  return { ...base, allow };
};
const writeAct = (db: DatabaseSync, over: Partial<ActWrite> = {}): number => {
  const r = tx(db, () => writeActInTx(db, journal(), actInput(over), AT));
  if (!r.ok) throw new Error(`write refused: ${r.error} ${r.detail}`);
  return r.act.id;
};

const openRequest = (db: DatabaseSync): number => tx(db, () => {
  const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [],
    cites: [], journalHighest: null, actor: 'overlord', actorId: 'overlord-a', at: AT });
  if (!p.ok) throw new Error(`open refused: ${p.why}`);
  return applyRequestInsertInTx(db, p.plan).row.id;
});
const ACTOR_ID = { overlord: 'overlord-a', owner: 'lane-a', server: 'server', operator: 'acct:operator-a' } as const;
/** One move, optionally carrying an act; answers the revision the request stands at after it. */
const move = (db: DatabaseSync, id: number, m: RequestMoveInput['move'], over: Partial<RequestMoveInput> = {}, actId: number | null = null): number =>
  tx(db, () => {
    const actor = over.actor ?? 'overlord';
    const p = planRequestMoveInTx(db, { id, move: m, actor, actorId: ACTOR_ID[actor], at: AT + 10, expectRevision: null, reason: null,
      promiseAt: null, set: {}, ...over });
    if (!p.ok) throw new Error(`${m} refused: ${p.why}`);
    return applyRequestMoveInTx(db, p.plan, actId).row.revision;
  });
const route = (db: DatabaseSync, id: number): number => move(db, id, 'route', { set: { owner: 'prog-a' } });
const measured = (db: DatabaseSync, id: number, revision: number) => {
  const r = tapFactsOf(db, id, revision);
  if (r.kind !== 'measured') throw new Error(`unmeasured: ${r.why}`);
  return r.facts;
};

describe('tapFactsOf: lastMove and ownerAcknowledged', () => {
  it('reads the open move of a fresh request, unacknowledged', () => {
    const db = openDb();
    const id = openRequest(db);
    expect(measured(db, id, 0)).toEqual({ ownerAcknowledged: false, lastMove: { move: 'open', actorKind: 'overlord' }, raced: [] });
  });

  it('reads a routed request: the route is the last move and nothing is acknowledged', () => {
    const db = openDb();
    const id = openRequest(db);
    const rev = route(db, id);
    expect(measured(db, id, rev)).toMatchObject({ ownerAcknowledged: false, lastMove: { move: 'route', actorKind: 'overlord' } });
  });

  it('reads an acknowledged request: the owner move is last and acknowledged', () => {
    const db = openDb();
    const id = openRequest(db);
    route(db, id);
    const rev = move(db, id, 'acknowledge', { actor: 'owner', actorId: 'lane-a', promiseAt: AT + 3_600_000 });
    expect(measured(db, id, rev)).toEqual({ ownerAcknowledged: true, lastMove: { move: 'acknowledge', actorKind: 'owner' }, raced: [] });
  });
});

describe('tapFactsOf: what raced the tap', () => {
  it('holds an Overlord drop with a done act above the tap revision, with the move row\'s state', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, act);
    const seen = rev - 1; // the tap read the request before the drop
    expect(measured(db, id, seen).raced).toEqual([{ actId: act, toState: 'dropped' }]);
  });

  it('holds a server relay-held move with a done act, whatever the actor kind', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'relay-held', { actor: 'server', reason: 'unnamed-widening' }, act);
    expect(measured(db, id, rev - 1).raced).toEqual([{ actId: act, toState: 'needs-you' }]);
  });

  it('holds a server close-unowned move with a done act', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'close-unowned', { actor: 'server' }, act);
    expect(measured(db, id, rev - 1).raced).toEqual([{ actId: act, toState: 'done' }]);
  });

  it('holds an act that is effective, and a pending act settled to done', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db, { state: 'pending' });
    expect(tx(db, () => settleActInTx(db, journal(), act, 'done', 'lane', AT + 1)).ok).toBe(true);
    const rev = move(db, id, 'escalate', { reason: 'needs-start' }, act);
    expect(measured(db, id, rev - 1).raced).toEqual([{ actId: act, toState: 'needs-you' }]);
  });

  it('leaves out an act that already has an outcome', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, act);
    const set = tx(db, () => setActOutcomeInTx(db, journal(), { id: act, outcome: 'concurred', note: null,
      actor: { kind: 'operator', subject: 'acct:operator-a' }, opKey: opKey(), at: AT + 50 }));
    expect(set).toBe('set');
    expect(measured(db, id, rev - 1).raced).toEqual([]);
  });

  it('leaves out an act that is still pending', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db, { state: 'pending' });
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, act);
    expect(measured(db, id, rev - 1).raced).toEqual([]);
  });

  it('leaves out a move at the tap revision, and one below it', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, act);
    expect(measured(db, id, rev).raced).toEqual([]);
    expect(measured(db, id, rev + 5).raced).toEqual([]);
    expect(measured(db, id, rev - 1).raced).toHaveLength(1);
  });

  it('leaves out an owner move, which carries no act', () => {
    const db = openDb();
    const id = openRequest(db);
    route(db, id);
    const rev = move(db, id, 'acknowledge', { actor: 'owner', actorId: 'lane-a', promiseAt: AT + 3_600_000 });
    expect(measured(db, id, rev - 1).raced).toEqual([]);
  });

  it('leaves out a move whose act id names no row', () => {
    const db = openDb();
    const id = openRequest(db);
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, 987_654);
    expect(measured(db, id, rev - 1).raced).toEqual([]);
  });

  it('keeps one entry for an act two moves name, in move order', () => {
    const db = openDb();
    const id = openRequest(db);
    const first = writeAct(db);
    const second = writeAct(db);
    const held = { actor: 'server', reason: 'unnamed-widening' } as const;
    const rev = move(db, id, 'relay-held', held, first);
    move(db, id, 'relay-held', held, second);
    move(db, id, 'relay-held', held, first);
    expect(measured(db, id, rev - 1).raced).toEqual([{ actId: first, toState: 'needs-you' }, { actId: second, toState: 'needs-you' }]);
  });

  it('names an act two moves carry with the NEWEST move\'s state, which decides concurred against superseded', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'route', { set: { owner: 'prog-a' } }, act);
    move(db, id, 'needs-you', { actor: 'server', reason: 'two-silent-nudges' }, act);
    expect(measured(db, id, rev - 1).raced).toEqual([{ actId: act, toState: 'needs-you' }]);
  });
});

describe('tapFactsOf: unmeasured', () => {
  it('answers unmeasured with the error text when the moves cannot be read', () => {
    const db = openDb();
    const id = openRequest(db);
    db.close();
    const r = tapFactsOf(db, id, 0);
    expect(r.kind).toBe('unmeasured');
    if (r.kind === 'unmeasured') expect(r.why.length).toBeGreaterThan(0);
  });

  it('answers unmeasured, not an empty list, when an act cannot be read', () => {
    const db = openDb();
    const id = openRequest(db);
    const act = writeAct(db);
    const rev = move(db, id, 'drop', { reason: 'dropped', set: { closeNote: 'dropped' } }, act);
    db.exec('BEGIN');
    try {
      db.exec('DROP TABLE overlord_acts');
      expect(tapFactsOf(db, id, rev - 1).kind).toBe('unmeasured');
    } finally { db.exec('ROLLBACK'); }
    expect(measured(db, id, rev - 1).raced).toHaveLength(1);
  });
});
