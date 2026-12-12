// Overlord W2, the label queue's measured sources (plan w2-label-queue.md, PR B, Tasks 7 and 8; spec §3.7 H6, "Labels come only
// from the operator or from measured rows"): the `MeasuredLabels` adapter over `coord.db`, one reader per source. Task 7:
// `operator-answer`, the `goals.conflict` row's label from the operator's ruling of the pair episode the record was asked under.
// Each reader reads its rows and writes nothing (a write spy); a source it cannot read throws, never answers "no label".
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { canonicalJson } from '../../shared/api.js';
import { DECISION_QUESTIONS, type DecisionRowId } from '../../shared/decisionModel.js';
import { pairKeyOf, type GoalConflictChoice, type PairEvidence } from '../../shared/programmeFacts.js';
import { openCoordDb } from '../src/coord/db.js';
import { recordDecision } from '../src/coord/decisionModelStore.js';
import { goalsConflictJoin, goalsConflictLabel } from '../src/coord/labelQueue.js';
import { measuredLabelsOf } from '../src/coord/labelSources.js';
import { labelledCasesOf } from '../src/coord/labelQueueStore.js';
import { goalsAskToken, goalsConflictAsks } from '../src/coord/overlaps.js';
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

  it('a record whose pair holds no episode with its token gives none', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'a-first' });
    askRecord(db, 2);
    expect(measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toEqual([]);
  });

  it('a ruling the store cannot read throws: unread is never "no label"', () => {
    const db = freshDb();
    episode(db, 1, { ruled: 'bad' });
    askRecord(db, 1);
    expect(() => measuredLabelsOf(db, { stateHash: hash }).labelsFor(GC, GC_REV)).toThrow(/goals\.conflict/);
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
    expect(goalsConflictLabel(join, [{ episode: 1, ruled: ruled('a-first', 10) }, { episode: 3, ruled: ruled('a-first', 30) }], hash)).toBe('no-episode');
    expect(goalsConflictLabel(join, [], hash)).toBe('no-episode');
    expect(goalsConflictLabel(join, [{ episode: 2, ruled: 'unreadable' }], hash)).toBe('unreadable');
  });
});
