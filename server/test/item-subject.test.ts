// D-9770 (plan `docs/superpowers/plans/2026-12-15-server-item-subject.md`): a server item's subject. The decider
// (`shared/ledgers.ts#subjectRaiseOf`) keeps one open item per subject and quiets a subject for a cool-down after its last item
// closed; the store's subject entry (`ledgersStore.ts#raiseSubjectItemInTx`) asks it before the one insert and writes the
// subject with the row; every other entry refuses a subject. Migration 181 adds the column and its partial index. Fixture
// coord.db files only; neutral names (prog-a).
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { ITEM_SUBJECT_COOLDOWN_MS, subjectRaiseOf } from '../../shared/ledgers.js';
import {
  moveItemInTx, raiseItem, raiseItemCheckedInTx, raiseItemWithMail, raiseSubjectItemInTx, settleItemCheckedInTx, type SubjectRaiseInput,
} from '../src/coord/ledgersStore.js';
import { tx } from '../src/coord/tx.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const HOUR = 3600 * 1000;
const mk = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-item-subject-'), '.ccrc', 'coord.db'));
const input = (subject = 'subject-a', title = 'A machinery notice'): SubjectRaiseInput => ({
  program: 'prog-a', runId: null, raisedBy: 'ccrc', kind: 'do', title, why: 'The server saw it.', how: ['Look at it'],
  options: null, neededBy: 'later', soonLabel: null, secretSlot: null, operatorClass: 'O4', subject,
});
const raiseOn = (db: DatabaseSync, at: number, i: SubjectRaiseInput = input()) => tx(db, () => raiseSubjectItemInTx(db, i, at));
const rows = (db: DatabaseSync) => db.prepare('SELECT id, state, subject FROM operator_items ORDER BY id').all() as { id: number; state: string; subject: string | null }[];

describe('subjectRaiseOf: one open item per subject, and a cool-down after its last close', () => {
  it.each([
    ['no history raises', { openId: null, lastClosedAt: null }, NOW, { act: 'raise' }],
    ['an open item is kept', { openId: 7, lastClosedAt: NOW - HOUR }, NOW, { act: 'keep', id: 7 }],
    ['a close an hour ago cools until the window ends', { openId: null, lastClosedAt: NOW - HOUR }, NOW,
      { act: 'cooling', until: NOW - HOUR + ITEM_SUBJECT_COOLDOWN_MS }],
    ['a close one millisecond inside the window still cools', { openId: null, lastClosedAt: NOW - ITEM_SUBJECT_COOLDOWN_MS + 1 }, NOW,
      { act: 'cooling', until: NOW + 1 }],
    ['a close exactly one window ago raises', { openId: null, lastClosedAt: NOW - ITEM_SUBJECT_COOLDOWN_MS }, NOW, { act: 'raise' }],
  ] as const)('%s', (_name, h, now, want) => {
    expect(subjectRaiseOf(h, now)).toEqual(want);
  });

  it('the window is 24 hours', () => {
    expect(ITEM_SUBJECT_COOLDOWN_MS).toBe(24 * HOUR);
  });
});

describe('raiseSubjectItemInTx: the store asks the subject\'s rule before its one insert', () => {
  it('raises once, writes the subject with the row, and keeps the open item on every later raise', () => {
    const db = mk();
    const first = raiseOn(db, NOW);
    expect(first.kind).toBe('raised');
    expect(raiseOn(db, NOW + HOUR)).toEqual({ kind: 'kept', id: (first as { id: number }).id });
    expect(raiseOn(db, NOW + 3 * ITEM_SUBJECT_COOLDOWN_MS)).toEqual({ kind: 'kept', id: (first as { id: number }).id });
    expect(rows(db)).toEqual([{ id: (first as { id: number }).id, state: 'open', subject: 'subject-a' }]);
  });

  it('after the server settles it, a recurrence inside the window raises nothing; the first raise after it raises one', () => {
    const db = mk();
    const first = raiseOn(db, NOW) as { id: number };
    const closedAt = NOW + HOUR;
    expect(tx(db, () => settleItemCheckedInTx(db, first.id, 'cleared', closedAt)).ok).toBe(true);
    expect(raiseOn(db, closedAt + HOUR)).toEqual({ kind: 'cooling', until: closedAt + ITEM_SUBJECT_COOLDOWN_MS });
    expect(raiseOn(db, closedAt + ITEM_SUBJECT_COOLDOWN_MS - 1)).toMatchObject({ kind: 'cooling' });
    expect(rows(db)).toHaveLength(1);
    const again = raiseOn(db, closedAt + ITEM_SUBJECT_COOLDOWN_MS);
    expect(again.kind).toBe('raised');
    expect(rows(db).map((r) => r.state)).toEqual(['done', 'open']);
  });

  it('an item the operator dismissed cools its subject the same way', () => {
    const db = mk();
    const first = raiseOn(db, NOW) as { id: number };
    expect(moveItemInTx(db, first.id, 'dismiss', 'operator', {}, NOW + 1, { programmeHasOpenRun: false }).ok).toBe(true);
    expect(raiseOn(db, NOW + 2 * HOUR)).toMatchObject({ kind: 'cooling' });
    expect(rows(db).map((r) => r.state)).toEqual(['dismissed']);
  });

  it('another subject is its own: it raises while the first cools', () => {
    const db = mk();
    const first = raiseOn(db, NOW) as { id: number };
    tx(db, () => settleItemCheckedInTx(db, first.id, 'cleared', NOW + 1));
    expect(raiseOn(db, NOW + 2, input('subject-b')).kind).toBe('raised');
    expect(raiseOn(db, NOW + 3)).toMatchObject({ kind: 'cooling' });
  });

  it('an item with no subject (a coordinator\'s, a raise from before the rule) never counts toward a subject', () => {
    const db = mk();
    raiseItem(db, { ...input(), subject: undefined }, NOW, 'ccrc');
    expect(raiseOn(db, NOW + 1).kind).toBe('raised');
  });

  it('refuses outside a transaction, and an empty subject, writing nothing', () => {
    const db = mk();
    expect(() => raiseSubjectItemInTx(db, input(), NOW)).toThrow(/no transaction/);
    expect(() => raiseOn(db, NOW, input(' '))).toThrow(RangeError);
    expect(rows(db)).toEqual([]);
  });

  it('every other entry refuses a subject, so no raise writes one past the rule', () => {
    const db = mk();
    expect(() => raiseItem(db, input(), NOW, 'ccrc')).toThrow(/raiseSubjectItemInTx/);
    expect(() => tx(db, () => raiseItemCheckedInTx(db, input(), NOW, 'ccrc'))).toThrow(/raiseSubjectItemInTx/);
    expect(() => raiseItemWithMail(db, input(), NOW, 'ccrc', () => null)).toThrow(/raiseSubjectItemInTx/);
    expect(rows(db)).toEqual([]);
  });

  it('CoordStore\'s delegate refuses one too', () => {
    const s = new CoordStore(mk());
    expect(() => s.raiseItem(input(), NOW, 'ccrc')).toThrow(/raiseSubjectItemInTx/);
  });
});

describe('migration 181: operator_items.subject and its partial index', () => {
  const SLOT = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN subject')) + 1;
  it('is one entry that adds the nullable column and the index, and nothing else', () => {
    expect(SLOT).toBeGreaterThan(0);
    expect(MIGRATIONS.filter((m) => /operator_items ADD COLUMN subject/.test(m))).toHaveLength(1);
    const raw = new DatabaseSync(':memory:');
    for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!);
    const objects = (): string[] => (raw.prepare("SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    const before = objects();
    raw.exec(MIGRATIONS[SLOT - 1]!);
    expect(objects().filter((o) => !before.includes(o))).toEqual(['operator_items_subject']);
    const col = (raw.prepare('PRAGMA table_info(operator_items)').all() as { name: string; type: string; notnull: number; dflt_value: unknown }[])
      .filter((c) => c.name === 'subject').map((c) => [c.type, c.notnull, c.dflt_value]);
    expect(col).toEqual([['TEXT', 0, null]]);
    raw.close();
  });
});
