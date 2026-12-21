// Overlord W2, the label queue's measured sources (plan w2-label-queue.md, PR B, Tasks 7 and 8; spec §3.7 H6, "Labels come only
// from the operator or from measured rows"): the `MeasuredLabels` adapter over `coord.db`, one reader per source. Task 7:
// `operator-answer`, the `goals.conflict` row's label from the operator's ruling of the pair episode the record was asked under.
// Task 8: `routed-to`, the routing rows' label from the owner that acknowledged its request and never declined it, joined to the
// record through the request's `open-request` act's stored checks. Each reader reads its rows and writes nothing (a write spy); a
// source it cannot read throws, never answers "no label".
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { canonicalJson } from '../../shared/api.js';
import { DECISION_QUESTIONS, type DecisionCheck, type DecisionRowId } from '../../shared/decisionModel.js';
import type { RequestActor, RequestMove } from '../../shared/overlordRequests.js';
import { pairKeyOf, type GoalConflictChoice, type PairEvidence } from '../../shared/programmeFacts.js';
import { openCoordDb } from '../src/coord/db.js';
import { recordDecision } from '../src/coord/decisionModelStore.js';
import { acceptedOwner, goalsConflictJoin, goalsConflictLabel, routedToLabel, routingCheckRecord } from '../src/coord/labelQueue.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, movesMeasuredOf, movesOf, planRequestInsertInTx, planRequestMoveInTx, type RequestMoveInput,
} from '../src/coord/overlordRequestStore.js';
import { openRequestActChecks } from '../src/coord/overlordActsStore.js';
import { tx } from '../src/coord/tx.js';
import { measuredLabelsOf } from '../src/coord/labelSources.js';
import { labelledCasesOf, labelRecordOf } from '../src/coord/labelQueueStore.js';
import { GOALS_ASK_TOKEN_HEX, goalsAskToken, goalsConflictAsks } from '../src/coord/overlaps.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterAll(() => removeTmpFixtures());

/** The decision model's own hash port, as the composition root builds it. */
const hash = (state: unknown): string => createHash('sha256').update(canonicalJson(state) ?? JSON.stringify(state)).digest('hex');
const GC: DecisionRowId = 'goals.conflict';
const GC_REV = DECISION_QUESTIONS[GC].revision;
const A = 'prog-a';
const B = 'prog-b';
const KEY = pairKeyOf('goal-conflict', A, B);
const T0 = Date.UTC(2026, 11, 1);

function freshDb(): DatabaseSync {
  return openCoordDb(path.join(mkTmp('ccrc-label-sources-'), 'coord.db'));
}

const EVIDENCE: PairEvidence = { sources: ['claim-history'], paths: [], pathsCut: false, claimIds: [1, 2, 3], prs: [], triples: 2, hotPaths: [] };
/** One episode of the pair, closed or standing, ruled or not; `ruled: 'bad'` stores a word out of the choice table. */
function episode(db: DatabaseSync, n: number, o: { closed?: boolean; ruled?: GoalConflictChoice | 'bad'; at?: number } = {}): void {
  const at = o.at ?? T0 + n * 1000;
  db.prepare(`INSERT INTO programme_pairs (pairKey, kind, progA, progB, episode, firstSeenAt, lastSeenAt, evidence, closedAt, closedWhy,
    ruled, ruledAt, ruledBy) VALUES (?, 'goal-conflict', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    KEY, A, B, n, at, at, JSON.stringify(EVIDENCE), o.closed === true ? at + 500 : null, o.closed === true ? 'lapsed' : null,
    o.ruled ?? null, o.ruled === undefined ? null : at + 100, o.ruled === undefined ? null : 'operator');
}

/** The record the overlaps arm's ask leaves for an episode: its fields and refs from `goalsConflictAsks` itself, so the join is
 *  measured against the producer's own signal, never a copy of its format. */
let recAt = T0;
function askRecord(db: DatabaseSync, n: number, o: { revision?: string } = {}): { id: number; stateHash: string } {
  const plan = goalsConflictAsks(
    [{ sighting: { key: KEY, kind: 'goal-conflict', a: A, b: B, evidence: EVIDENCE, newestAt: T0 }, episode: n, goalsA: null, goalsB: null }],
    'shadow', () => ({ inShort: 'ship the thing', doneWhen: null }), (key, ep) => goalsAskToken(hash, key, ep));
  const ask = plan.asks[0]!;
  const stateHash = hash(ask.fields);
  const r = recordDecision(db, {
    row: GC, revision: o.revision ?? GC_REV, modelId: 'model-a', hostKind: 'local', origin: 'http://127.0.0.1:1', stateHash, lineGen: 0,
    verdict: 'yes', p: 0.9, band: 'likely', ms: 5, refs: { ...ask.refs }, inline: { ...ask.fields }, at: (recAt += 1000),
  });
  return { id: r.id, stateHash };
}

/** A handle that records every statement prepared or run through it. */
function spy(db: DatabaseSync): { db: DatabaseSync; sql: string[] } {
  const sql: string[] = [];
  const wrapped = new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') return (s: string) => { sql.push(s); return target.prepare(s); };
      if (prop === 'exec') return (s: string) => { sql.push(s); return target.exec(s); };
      const v = Reflect.get(target, prop) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db: wrapped, sql };
}
const writes = (sql: readonly string[]): string[] => sql.filter((s) => !/^\s*SELECT\b/i.test(s));

describe('operator-answer: goals.conflict from the ruling of the episode a record was asked under (Task 7)', () => {
  it('a ruled episode labels the record asked under it, by the choice table: a-first and b-first yes, both-stand no', () => {
    const db = freshDb();
    episode(db, 1, { closed: true, ruled: 'a-first' });
    episode(db, 2, { closed: true, ruled: 'both-stand' });
    episode(db, 3, { ruled: 'b-first' });
    const r1 = askRecord(db, 1);
    const r2 = askRecord(db, 2);
    const r3 = askRecord(db, 3);
    const out = measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV);
    expect([...out].sort((x, y) => x.at - y.at)).toEqual([
      { stateHash: r1.stateHash, source: 'operator-answer', label: 'yes', at: T0 + 1000 + 100 },
      { stateHash: r2.stateHash, source: 'operator-answer', label: 'no', at: T0 + 2000 + 100 },
      { stateHash: r3.stateHash, source: 'operator-answer', label: 'yes', at: T0 + 3000 + 100 },
    ]);
  });

  it('an unruled episode gives none', () => {
    const db = freshDb();
    episode(db, 1);
    askRecord(db, 1);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toEqual([]);
  });

  it("a later episode's ruling never labels an earlier record, and an earlier ruling never a later one", () => {
    const db = freshDb();
    episode(db, 1, { closed: true });
    episode(db, 2, { closed: true, ruled: 'a-first' });
    episode(db, 3);
    askRecord(db, 1);
    const r2 = askRecord(db, 2);
    askRecord(db, 3);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toEqual([
      { stateHash: r2.stateHash, source: 'operator-answer', label: 'yes', at: T0 + 2000 + 100 },
    ]);
  });

  it('a record whose pair holds episodes, none with its token, throws: a changed hash would otherwise drop every label unseen', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'a-first' });
    askRecord(db, 2);
    expect(() => measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow(/goals\.conflict/);
  });

  it('a record whose pair holds no episode at all gives none', () => {
    const db = freshDb();
    askRecord(db, 2);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toEqual([]);
  });

  it('an unjoinable record throws: a ref that is not one slug, or a signal with no token before its colon (coordinator ruling F3)', () => {
    const a = freshDb();
    episode(a, 1, { ruled: 'a-first' });
    const ra = askRecord(a, 1);
    a.prepare(`UPDATE decision_records SET refs = json_set(refs, '$.b', json('["${B}"]')) WHERE id = ?`).run(ra.id);
    expect(() => measuredLabelsOf(a, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow(/goals\.conflict/);
    const b = freshDb();
    episode(b, 1, { ruled: 'a-first' });
    const rb = askRecord(b, 1);
    b.prepare("UPDATE decision_records SET inline = json_set(inline, '$.signal', 'short: 2 A, B, A') WHERE id = ?").run(rb.id);
    expect(() => measuredLabelsOf(b, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow(/goals\.conflict/);
  });

  it('a ruling the store cannot read throws: unread is never "no label"', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'bad' });
    askRecord(db, 1);
    expect(() => measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow(/goals\.conflict/);
  });

  it('a record whose parts this build cannot read is skipped (the skip only withholds a label), and the others still label', () => {
    const db = freshDb();
    episode(db, 1, { closed: true, ruled: 'a-first' });
    episode(db, 2, { ruled: 'both-stand' });
    const bad = askRecord(db, 1);
    const good = askRecord(db, 2);
    db.prepare("UPDATE decision_records SET refs = 'not json' WHERE id = ?").run(bad.id);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toEqual([
      { stateHash: good.stateHash, source: 'operator-answer', label: 'no', at: T0 + 2000 + 100 },
    ]);
  });

  it('a pairs table that cannot be read throws', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'a-first' });
    askRecord(db, 1);
    db.exec('DROP TABLE programme_pairs');
    expect(() => measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow();
  });

  it("a record of another revision is not labelled at this one, and this one's rows answer none for another row", () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'a-first' });
    askRecord(db, 1, { revision: 'older-revision-00' });
    const m = measuredLabelsOf(db, { stateHash: hash });
    expect(m.labelsFor(GC, GC_REV)).toEqual([]);
    expect(m.labelsFor(GC, 'older-revision-00')).toHaveLength(1);
    expect(m.labelsFor('relay.method', DECISION_QUESTIONS['relay.method'].revision)).toEqual([]);
  });

  it('the reader writes nothing: every statement it prepares is a SELECT', () => {
    const db = freshDb();
    episode(db, 1, { closed: true, ruled: 'a-first' });
    episode(db, 2);
    askRecord(db, 1);
    askRecord(db, 2);
    const s = spy(db);
    expect(measuredLabelsOf(s.db, { stateHash: hash }).labelsFor(GC, GC_REV)).toHaveLength(1);
    expect(s.sql.length).toBeGreaterThan(0);
    expect(writes(s.sql)).toEqual([]);
  });

  it('the composed LabelledCases answers the ruled case with its newest record\'s refs and inline fields', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'both-stand' });
    askRecord(db, 1);
    const cases = labelledCasesOf(db, measuredLabelsOf(db, { stateHash: hash })).casesFor(GC, GC_REV);
    expect(cases).toHaveLength(1);
    expect(cases[0]!.label).toBe('no');
    expect(cases[0]!.refs).toEqual({ a: A, b: B });
    expect(Object.keys(cases[0]!.inline ?? {}).sort()).toEqual(['a', 'b', 'signal']);
  });
});

describe('the operator-answer deciders (Task 7, L1)', () => {
  const tok = (n: number): string => goalsAskToken(hash, KEY, n);
  const signal = (n: number): string => `${tok(n)}: 2 A, B, A claim round trips within 14 days`;

  it('goalsConflictJoin: the pair key from the two programme refs, in either order, and the token the signal opens with', () => {
    expect(goalsConflictJoin({ a: A, b: B }, { a: 'x', b: 'y', signal: signal(4) })).toEqual({ key: KEY, token: tok(4) });
    expect(goalsConflictJoin({ a: B, b: A }, { a: 'x', b: 'y', signal: signal(4) })).toEqual({ key: KEY, token: tok(4) });
  });

  it('goalsConflictJoin: unjoinable without two slugs, with one slug twice, without a signal, or with no token before its colon', () => {
    expect(goalsConflictJoin({ a: A }, { signal: signal(1) })).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: [B] }, { signal: signal(1) })).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: A }, { signal: signal(1) })).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: B }, null)).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: B }, { a: 'x' })).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: B }, { signal: `short: 2 A, B, A` })).toBe('unjoinable');
    expect(goalsConflictJoin({ a: A, b: B }, { signal: tok(1) })).toBe('unjoinable');
  });

  it('goalsConflictLabel: only the episode whose token matches, its ruling through the choice table', () => {
    const join = { key: KEY, token: tok(2) };
    const ruled = (choice: GoalConflictChoice, at: number) => ({ choice, at, by: 'operator' });
    expect(goalsConflictLabel(join, [{ episode: 1, ruled: ruled('a-first', 10) }, { episode: 2, ruled: ruled('both-stand', 20) },
      { episode: 3, ruled: ruled('b-first', 30) }], hash)).toEqual({ label: 'no', at: 20 });
    expect(goalsConflictLabel(join, [{ episode: 2, ruled: ruled('b-first', 25) }], hash)).toEqual({ label: 'yes', at: 25 });
    expect(goalsConflictLabel(join, [{ episode: 2, ruled: null }], hash)).toBe('unruled');
    expect(goalsConflictLabel(join, [{ episode: 1, ruled: ruled('a-first', 10) }, { episode: 3, ruled: ruled('a-first', 30) }], hash)).toBe('token-unmatched');
    expect(goalsConflictLabel(join, [], hash)).toBe('no-episode');
    expect(goalsConflictLabel(join, [{ episode: 2, ruled: 'unreadable' }], hash)).toBe('unreadable');
  });

  it('goalsAskToken: a golden value, so the ask that writes the token and the join that reads it are not pinned only against each other', () => {
    const plain = (s: unknown): string => createHash('sha256').update(String(s)).digest('hex');
    expect(goalsAskToken(plain, 'goal-conflict:prog-a:prog-b', 3)).toBe('e6e111f7d384aa69');
    expect(goalsAskToken(plain, 'goal-conflict:prog-a:prog-b', 4)).toBe('cfcc81e5bd682ffe');
  });
});

// ── Task 8: routed-to ─────────────────────────────────────────────────────────────────────────────────────────────────────

const PICK = 'programme.pick' as const;
const ANY = 'programme.any' as const;
const OWNER = 'prog-a';
const OTHER = 'prog-c';
const ACTOR_ID: Record<RequestActor, string> = { overlord: 'overlord-a', owner: 'lane-a-project-a', server: 'server', operator: 'acct:operator-a' };
const MOVE_ACTOR: Partial<Record<RequestMove, RequestActor>> = {
  route: 'overlord', 're-relay': 'overlord', 'route-elsewhere': 'overlord', escalate: 'overlord', acknowledge: 'owner', decline: 'owner',
  take: 'operator', 'hand-back-routed': 'operator', 'hand-back-in-progress': 'operator',
};
const REASON: Partial<Record<RequestMove, RequestMoveInput['reason']>> = { decline: 'impossible', take: 'operator-took-it', escalate: 'needs-start' };

/** One request opened by the Overlord, then the moves named, each at its own time; answers the request's id. */
function request(db: DatabaseSync, moves: readonly (RequestMove | [RequestMove, string])[], t0 = T0): number {
  const id = tx(db, () => {
    const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [],
      cites: [], journalHighest: null, actor: 'overlord', actorId: ACTOR_ID.overlord, at: t0 });
    if (!p.ok) throw new Error(`open refused: ${p.why}`);
    return applyRequestInsertInTx(db, p.plan).row.id;
  });
  moves.forEach((m, i) => {
    const [move, owner] = typeof m === 'string' ? [m, undefined] : m;
    const actor = MOVE_ACTOR[move] ?? 'server';
    tx(db, () => {
      const p = planRequestMoveInTx(db, { id, move, actor, actorId: ACTOR_ID[actor], at: t0 + (i + 1) * 1000, expectRevision: null,
        reason: REASON[move] ?? null, promiseAt: null, set: owner === undefined ? {} : { owner } });
      if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
      applyRequestMoveInTx(db, p.plan, null);
    });
  });
  return id;
}

/** A routing row's record, its shortlist the `candidates` ref (the record's programme refs). */
function routingRecord(db: DatabaseSync, row: DecisionRowId, stateHash: string, o: { candidates?: readonly string[]; revision?: string;
  modelId?: string; inline?: Record<string, string | readonly string[]> } = {}): number {
  return recordDecision(db, {
    row, revision: o.revision ?? DECISION_QUESTIONS[row].revision, modelId: o.modelId ?? 'model-a', hostKind: 'local', origin: 'http://127.0.0.1:1',
    stateHash, lineGen: 0, verdict: row === PICK ? { option: OWNER } : 'yes', p: 0.9, band: 'likely', ms: 5,
    refs: { candidates: [...(o.candidates ?? [OWNER, 'prog-b'])] }, inline: o.inline ?? { request: 'route this', goals: 'the goals' }, at: (recAt += 1000),
  }).id;
}

/** A stored check, as `gatherDecisions` answers one. */
const answered = (row: DecisionRowId, recordId: number | null, revision = DECISION_QUESTIONS[row].revision): DecisionCheck => ({
  row, outcome: 'answered', revision, modelId: 'model-a', hostKind: 'local', origin: 'http://127.0.0.1:1',
  lineGen: 0, recordId, verdict: 'yes', p: 0.9, band: 'likely', ms: 5, attempts: 1, reused: false, egress: 'not-hosted',
});

/** One act row as the act writer stores it, with only what the reader reads set meaningfully; `checks` is canonical JSON of the
 *  checks, or the raw text given. */
let actN = 0;
function act(db: DatabaseSync, requestId: number | null, checks: readonly unknown[] | string, o: { kind?: string; state?: string } = {}): number {
  actN += 1;
  db.prepare(`INSERT INTO overlord_acts (id, at, sequence, kind, requestId, targets, naturalKey, naturalKind, naturalId, naturalRevision, summary,
    why, authority, reversibility, state, term, generationId, actorKind, actorSubject, actorIssuer, identityStrength, isolation, opKey, opDoor,
    opCallSha256, opSessionId, opGenerationId, checks) VALUES (?, ?, ?, ?, ?, '[]', ?, 'request', ?, 0, 'a summary', 'a why', 'own-record',
    'reversible', ?, 1, 1, 'session', 'overlord-a', 'issuer-a', 'strong', 'none', ?, 'door-a', 'sha-a', 'session-a', 1, ?)`).run(
    actN, T0, actN, o.kind ?? 'open-request', requestId, `natural-${actN}`, actN, o.state ?? 'done', `op-${actN}`,
    typeof checks === 'string' ? checks : canonicalJson(checks) ?? JSON.stringify(checks));
  return actN;
}

/** A request routed to `OWNER` and acknowledged, its open act carrying both routing rows' checks. */
function acknowledged(db: DatabaseSync, hash: string, o: { candidates?: readonly string[] } = {}): { pick: number; any: number; request: number } {
  const pick = routingRecord(db, PICK, `${hash}-pick`, o);
  const any = routingRecord(db, ANY, `${hash}-any`, o);
  const id = request(db, [['route', OWNER], 'acknowledge']);
  act(db, id, [answered(PICK, pick), answered(ANY, any)]);
  return { pick, any, request: id };
}
const labels = (db: DatabaseSync, row: DecisionRowId) => measuredLabelsOf(db, { stateHash: hash }).labelsFor(row, DECISION_QUESTIONS[row].revision);

describe('routed-to: the owner that acknowledged and never declined labels both routing rows (Task 8)', () => {
  it('an owner that acknowledged and never declined labels programme.pick with its option and programme.any yes, at the acknowledge', () => {
    const db = freshDb();
    acknowledged(db, 's1');
    expect(labels(db, PICK)).toEqual([{ stateHash: 's1-pick', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 }]);
    expect(labels(db, ANY)).toEqual([{ stateHash: 's1-any', source: 'routed-to', label: 'yes', at: T0 + 2000 }]);
  });

  it('an owner that declined gives none', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    act(db, request(db, [['route', OWNER], 'decline']), [answered(PICK, pick)]);
    expect(labels(db, PICK)).toEqual([]);
  });

  it('a request still routed gives none: the Overlord\'s route alone is never a label', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    const any = routingRecord(db, ANY, 's2');
    act(db, request(db, [['route', OWNER]]), [answered(PICK, pick), answered(ANY, any)]);
    expect(labels(db, PICK)).toEqual([]);
    expect(labels(db, ANY)).toEqual([]);
  });

  it('the operator taking a request and handing it back moves no owner: the acknowledge still labels, and a decline after a hand-back gives none', () => {
    // A decline after an acknowledge with no owner-setting move between them is unreachable through the request table (a hand-back
    // to `routed` needs a take from `routed`); the decider's own cases hold that guard.
    const db = freshDb();
    const p1 = routingRecord(db, PICK, 's1');
    act(db, request(db, [['route', OWNER], 'acknowledge', 'take', 'hand-back-in-progress']), [answered(PICK, p1)]);
    const p2 = routingRecord(db, PICK, 's2');
    act(db, request(db, [['route', OWNER], 'take', 'hand-back-routed', 'acknowledge']), [answered(PICK, p2)]);
    const p3 = routingRecord(db, PICK, 's3');
    act(db, request(db, [['route', OWNER], 'take', 'hand-back-routed', 'decline']), [answered(PICK, p3)]);
    expect(labels(db, PICK)).toEqual([
      { stateHash: 's1', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 },
      { stateHash: 's2', source: 'routed-to', label: { option: OWNER }, at: T0 + 4000 },
    ]);
  });

  it('routed elsewhere after a decline: only the new owner\'s acknowledge labels, and before it nothing does', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1', { candidates: [OWNER, OTHER] });
    const id = request(db, [['route', OWNER], 'decline', ['route-elsewhere', OTHER]]);
    act(db, id, [answered(PICK, pick)]);
    expect(labels(db, PICK)).toEqual([]);
    const pick2 = routingRecord(db, PICK, 's2', { candidates: [OWNER, OTHER] });
    act(db, request(db, [['route', OWNER], 'decline', ['route-elsewhere', OTHER], 'acknowledge']), [answered(PICK, pick2)]);
    expect(labels(db, PICK)).toEqual([{ stateHash: 's2', source: 'routed-to', label: { option: OTHER }, at: T0 + 4000 }]);
  });

  it('an accepting owner off the shortlist labels programme.pick none and programme.any no (departure: the two cannot disagree)', () => {
    const db = freshDb();
    acknowledged(db, 's1', { candidates: ['prog-b', OTHER] });
    expect(labels(db, PICK)).toEqual([{ stateHash: 's1-pick', source: 'routed-to', label: 'none', at: T0 + 2000 }]);
    expect(labels(db, ANY)).toEqual([{ stateHash: 's1-any', source: 'routed-to', label: 'no', at: T0 + 2000 }]);
  });

  it('a check not answered, or answered with no record, gives none; a refused act and another kind of act are not read', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    const id = request(db, [['route', OWNER], 'acknowledge']);
    act(db, id, [{ row: PICK, outcome: 'unavailable', why: null, ms: 0, attempts: 1 }, answered(ANY, null)]);
    act(db, id, [answered(PICK, pick)], { state: 'refused' });
    act(db, id, [answered(PICK, pick)], { kind: 'relay' });
    expect(labels(db, PICK)).toEqual([]);
    expect(labels(db, ANY)).toEqual([]);
  });

  it('a check naming an older record of the state labels the state, keyed by its hash', () => {
    const db = freshDb();
    const older = routingRecord(db, PICK, 's1', { modelId: 'model-a' });
    routingRecord(db, PICK, 's1', { modelId: 'model-b' });
    act(db, request(db, [['route', OWNER], 'acknowledge']), [answered(PICK, older)]);
    expect(labels(db, PICK)).toEqual([{ stateHash: 's1', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 }]);
  });

  it('a record of another revision is not labelled at the current one: its check, of that revision, is skipped (review 5865 A3)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1', { revision: 'older-revision-00' });
    act(db, request(db, [['route', OWNER], 'acknowledge']), [answered(PICK, pick, 'older-revision-00')]);
    expect(labels(db, PICK)).toEqual([]);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(PICK, 'older-revision-00')).toHaveLength(1);
  });

  it('checks text that is not a JSON array throws, and so does an entry this build cannot read: unread is never "no label"', () => {
    const a = freshDb();
    acknowledged(a, 's1');
    const bad = act(a, 1, '{not json');
    expect(() => labels(a, PICK)).toThrow(new RegExp(`programme\\.pick: act ${bad}'s checks could not be read`));
    const b = freshDb();
    acknowledged(b, 's1');
    const bad2 = act(b, 1, [42]);
    expect(() => labels(b, PICK)).toThrow(new RegExp(`programme\\.pick: act ${bad2}'s checks could not be read`));
    const c = freshDb();
    acknowledged(c, 's1');
    const bad3 = act(c, 1, '{"row":"programme.pick"}');
    expect(() => labels(c, PICK)).toThrow(new RegExp(`programme\\.pick: act ${bad3}'s checks could not be read`));
  });

  it('a check whose record id is not a safe integer throws: never read as a record the row does not hold (review 5884 F1)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    const id = act(db, request(db, [['route', OWNER], 'acknowledge']), [{ ...answered(PICK, pick), recordId: pick + 0.5 }]);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: act ${id}'s checks could not be read`));
  });

  it('an act whose request id this build cannot read throws: never request 0, never "no label" (review 5846 F1)', () => {
    const db = freshDb();
    acknowledged(db, 's1');
    db.prepare("UPDATE overlord_acts SET requestId = 'garbage'").run();
    expect(() => labels(db, PICK)).toThrow(/programme\.pick: act \d+'s request could not be read/);
  });

  it('an act of another revision whose request id this build cannot read throws too: its ids are read before its revision (review 5884 F1)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1', { revision: 'older-revision-00' });
    const id = act(db, request(db, [['route', OWNER], 'acknowledge']), [answered(PICK, pick, 'older-revision-00')]);
    db.prepare("UPDATE overlord_acts SET requestId = 'garbage' WHERE id = ?").run(id);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: act ${id}'s request could not be read`));
  });

  it('a move whose time this build cannot read throws: never a label at time 0 (review 5846 F1)', () => {
    const db = freshDb();
    const { request: id } = acknowledged(db, 's1');
    db.prepare("UPDATE overlord_request_moves SET at = 'later' WHERE requestId = ? AND move = 'acknowledge'").run(id);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: request ${id}'s moves could not be read`));
  });

  it('movesMeasuredOf answers unreadable for a move time that is not an integer, and the moves otherwise', () => {
    const db = freshDb();
    const id = request(db, [['route', OWNER], 'acknowledge']);
    const read = movesMeasuredOf(db, id);
    expect(read).not.toBe('unreadable');
    expect(typeof read === 'string' ? [] : read.map((m) => m.move)).toEqual(movesOf(db, id).map((m) => m.move));
    db.prepare("UPDATE overlord_request_moves SET at = 'later' WHERE requestId = ? AND move = 'route'").run(id);
    expect(movesMeasuredOf(db, id)).toBe('unreadable');
  });

  it('an acts table that cannot be read throws, and so does an act naming a request the store does not hold (review 5865 A3)', () => {
    const a = freshDb();
    acknowledged(a, 's1');
    a.exec('DROP TABLE overlord_acts');
    expect(() => labels(a, PICK)).toThrow(/programme\.pick/);
    const b = freshDb();
    const pick = routingRecord(b, PICK, 's1');
    act(b, 999, [answered(PICK, pick)]);
    expect(() => labels(b, PICK)).toThrow(/programme\.pick: request 999, which an open act names, is not held/);
  });

  it('an act naming a request the store does not hold throws even when its record\'s parts cannot be read: the skip never hides it (review 5876 R-F2)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    db.prepare("UPDATE decision_records SET inline = '[1]' WHERE id = ?").run(pick);
    act(db, 999, [answered(PICK, pick)]);
    expect(() => labels(db, PICK)).toThrow(/programme\.pick: request 999, which an open act names, is not held/);
  });

  it('an act holding two checks of the row reads the revision of the check whose record it reads, the first (review 5876 R-F4)', () => {
    const a = freshDb();
    const current = routingRecord(a, PICK, 's1');
    const older = routingRecord(a, PICK, 's2', { revision: 'older-revision-00' });
    act(a, request(a, [['route', OWNER], 'acknowledge']), [answered(PICK, current), answered(PICK, older, 'older-revision-00')]);
    expect(labels(a, PICK)).toEqual([{ stateHash: 's1', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 }]);
    const b = freshDb();
    const older2 = routingRecord(b, PICK, 's1', { revision: 'older-revision-00' });
    const current2 = routingRecord(b, PICK, 's2');
    act(b, request(b, [['route', OWNER], 'acknowledge']), [answered(PICK, older2, 'older-revision-00'), answered(PICK, current2)]);
    expect(labels(b, PICK)).toEqual([]);
  });

  it('a check of the asked revision naming a record the row does not hold at it throws: nothing deletes a record (review 5865 A3)', () => {
    const a = freshDb();
    act(a, request(a, [['route', OWNER], 'acknowledge']), [answered(PICK, 999)]);
    expect(() => labels(a, PICK)).toThrow(/programme\.pick: a check of this revision names record 999, which the row does not hold/);
    const b = freshDb();
    const pick = routingRecord(b, PICK, 's1', { revision: 'older-revision-00' });
    act(b, request(b, [['route', OWNER], 'acknowledge']), [answered(PICK, pick)]);
    expect(() => labels(b, PICK)).toThrow(new RegExp(`programme\\.pick: a check of this revision names record ${pick}, which the row does not hold`));
  });

  it('a check whose stored revision this build cannot read throws, never read as another revision (review 5865 A3)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    act(db, request(db, [['route', OWNER], 'acknowledge']), [{ ...answered(PICK, pick), revision: 7 }]);
    expect(() => labels(db, PICK)).toThrow(/programme\.pick: act \d+'s check revision could not be read/);
  });

  it('a routing record whose refs carry no candidates throws: unread is never "no label" (review 5865 F1)', () => {
    const db = freshDb();
    const one = acknowledged(db, 's1');
    db.prepare("UPDATE decision_records SET refs = '{}' WHERE id IN (?, ?)").run(one.pick, one.any);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: record ${one.pick}'s refs carry no candidates`));
    expect(() => labels(db, ANY)).toThrow(new RegExp(`programme\\.any: record ${one.any}'s refs carry no candidates`));
  });

  it('a routing record whose refs carry no candidates throws with no accepted owner too: the shortlist is read whoever owns the request (review 5876 R-F3)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1');
    db.prepare("UPDATE decision_records SET refs = '{}' WHERE id = ?").run(pick);
    act(db, request(db, [['route', OWNER]]), [answered(PICK, pick)]);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: record ${pick}'s refs carry no candidates`));
  });

  it('a routing record whose parts this build cannot read is skipped, and the others still label', () => {
    const db = freshDb();
    const one = acknowledged(db, 's1');
    acknowledged(db, 's2');
    db.prepare("UPDATE decision_records SET inline = '[1]' WHERE id = ?").run(one.pick);
    expect(labels(db, PICK)).toEqual([{ stateHash: 's2-pick', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 }]);
  });

  it('a pick record whose inline goals is a list, as decisionInlineOf stores it, reads as parts and labels (review 5884 P1)', () => {
    const db = freshDb();
    const inline = { request: 'r', goals: ['g1', 'g2'] };
    const pick = routingRecord(db, PICK, 's1', { inline });
    act(db, request(db, [['route', OWNER], 'acknowledge']), [answered(PICK, pick)]);
    expect(labelRecordOf(db, pick)).toEqual({ refs: { candidates: [OWNER, 'prog-b'] }, inline });
    expect(labels(db, PICK)).toEqual([{ stateHash: 's1', source: 'routed-to', label: { option: OWNER }, at: T0 + 2000 }]);
    expect(labelledCasesOf(db, measuredLabelsOf(db, { stateHash: hash })).casesFor(PICK, DECISION_QUESTIONS[PICK].revision))
      .toEqual([{ refs: { candidates: [OWNER, 'prog-b'] }, inline, label: { option: OWNER } }]);
  });

  it('an inline list holding a value that is not a string still reads unreadable (review 5884 P1)', () => {
    const db = freshDb();
    const pick = routingRecord(db, PICK, 's1', { inline: { request: 'r', goals: ['g1', 'g2'] } });
    db.prepare(`UPDATE decision_records SET inline = '{"request":"r","goals":["g1",2]}' WHERE id = ?`).run(pick);
    expect(labelRecordOf(db, pick)).toBe('unreadable');
  });

  it('a goals.conflict record whose signal is a list is unjoinable, never read as its token (review 5884 P1)', () => {
    const signal = [...Array<string>(GOALS_ASK_TOKEN_HEX).fill('f'), ':', 'the rest'];
    expect(goalsConflictJoin({ a: A, b: B }, { signal })).toBe('unjoinable');
  });

  it('a request move this build does not know throws (it may set an owner)', () => {
    const db = freshDb();
    const { request: id } = acknowledged(db, 's1');
    db.prepare(`INSERT INTO overlord_request_moves (requestId, move, actorKind, actor, fromState, toState, reason, actId, revision, at)
      VALUES (?, 'teleport', 'overlord', 'overlord-a', 'in-progress', 'in-progress', NULL, NULL, 9, ?)`).run(id, T0 + 9000);
    expect(() => labels(db, PICK)).toThrow(new RegExp(`programme\\.pick: request ${id}'s moves could not be read`));
  });

  it('the reader writes nothing: every statement it prepares is a SELECT', () => {
    const db = freshDb();
    acknowledged(db, 's1');
    acknowledged(db, 's2', { candidates: [OTHER] });
    const s = spy(db);
    const m = measuredLabelsOf(s.db, { stateHash: hash });
    expect(m.labelsFor(PICK, DECISION_QUESTIONS[PICK].revision)).toHaveLength(2);
    expect(m.labelsFor(ANY, DECISION_QUESTIONS[ANY].revision)).toHaveLength(2);
    expect(writes(s.sql)).toEqual([]);
  });

  it('the composed LabelledCases answers the routed case with its record\'s refs', () => {
    const db = freshDb();
    acknowledged(db, 's1');
    const cases = labelledCasesOf(db, measuredLabelsOf(db, { stateHash: hash })).casesFor(PICK, DECISION_QUESTIONS[PICK].revision);
    expect(cases).toEqual([{ refs: { candidates: [OWNER, 'prog-b'] }, inline: { request: 'route this', goals: 'the goals' }, label: { option: OWNER } }]);
  });

  it('openRequestActChecks keeps checks text it cannot parse apart from an empty list', () => {
    const db = freshDb();
    const a1 = act(db, 7, []);
    const a2 = act(db, 8, 'oops');
    act(db, null, []);
    const r = openRequestActChecks(db);
    expect(r).toEqual({ kind: 'measured', value: [{ actId: a1, requestId: 7, checks: [] }, { actId: a2, requestId: 8, checks: 'unreadable' }] });
  });

  it('openRequestActChecks answers unreadable for a request id that is not an integer, as for checks text it cannot parse', () => {
    const db = freshDb();
    const a1 = act(db, 7, []);
    const a2 = act(db, 8, []);
    db.prepare("UPDATE overlord_acts SET requestId = 'garbage' WHERE id = ?").run(a2);
    expect(openRequestActChecks(db)).toEqual({ kind: 'measured', value: [{ actId: a1, requestId: 7, checks: [] }, { actId: a2, requestId: 'unreadable', checks: [] }] });
  });
});

describe('the routed-to deciders (Task 8, L1)', () => {
  it('routingCheckRecord: the recorded answer of the row, none without one, unreadable for what this build cannot read', () => {
    expect(routingCheckRecord([answered(ANY, 4), answered(PICK, 9)], PICK)).toBe(9);
    expect(routingCheckRecord([answered(ANY, 4)], PICK)).toBe('none');
    expect(routingCheckRecord([], PICK)).toBe('none');
    expect(routingCheckRecord([answered(PICK, null)], PICK)).toBe('none');
    expect(routingCheckRecord([{ row: PICK, outcome: 'disarmed', why: null, ms: 0, attempts: 0 }], PICK)).toBe('none');
    expect(routingCheckRecord('unreadable', PICK)).toBe('unreadable');
    expect(routingCheckRecord([null], PICK)).toBe('unreadable');
    expect(routingCheckRecord([{ outcome: 'answered' }], PICK)).toBe('unreadable');
    expect(routingCheckRecord([{ row: PICK, outcome: 'answered', recordId: '9' }], PICK)).toBe('unreadable');
    expect(routingCheckRecord([{ row: PICK, outcome: 'answered', recordId: 1.5 }], PICK)).toBe('unreadable');
  });

  it('acceptedOwner: an acknowledge after the newest owner-setting move with no decline after it', () => {
    const m = (move: string, at: number) => ({ move, at });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('acknowledge', 3)])).toEqual({ owner: OWNER, at: 3 });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('counter', 3), m('acknowledge', 4), m('block', 5), m('unblock', 6)]))
      .toEqual({ owner: OWNER, at: 4 });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1), m('acknowledge', 2)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('acknowledge', 3), m('acknowledge', 4)])).toEqual({ owner: OWNER, at: 3 });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('decline', 3)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('acknowledge', 3), m('take', 4), m('hand-back-routed', 5), m('decline', 6)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('acknowledge', 3), m('take', 4), m('route-elsewhere', 5)])).toBe('none');
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('decline', 3), m('route-elsewhere', 4), m('acknowledge', 5)])).toEqual({ owner: OWNER, at: 5 });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('re-relay', 3), m('acknowledge', 4)])).toEqual({ owner: OWNER, at: 4 });
    expect(acceptedOwner(OWNER, [m('open', 1), m('route', 2), m('teleport', 3), m('acknowledge', 4)])).toBe('unreadable');
    expect(acceptedOwner(null, [m('open', 1), m('route', 2), m('acknowledge', 3)])).toBe('unreadable');
  });

  it('routedToLabel: the option when the owner is on the shortlist, else none; programme.any yes or no to match', () => {
    expect(routedToLabel(PICK, OWNER, { candidates: [OWNER, 'prog-b'] })).toEqual({ option: OWNER });
    expect(routedToLabel(PICK, OWNER, { candidates: OWNER })).toEqual({ option: OWNER });
    expect(routedToLabel(PICK, OWNER, { candidates: ['prog-b'] })).toBe('none');
    expect(routedToLabel(ANY, OWNER, { candidates: [OWNER] })).toBe('yes');
    expect(routedToLabel(ANY, OWNER, { candidates: ['prog-b'] })).toBe('no');
    expect(routedToLabel(PICK, OWNER, {})).toBe('unjoinable');
    expect(routedToLabel(ANY, OWNER, {})).toBe('unjoinable');
  });
});
