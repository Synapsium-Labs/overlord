// D-9885: the run series (`CoordStore.seriesRows`' `sessionId … OR claimedBy …`) searches an index on
// each arm of its OR, never every run. The statement is the store's own, captured as it runs, so a change to its SQL is
// planned here as it ships. Measured on a copy of one fleet's runs: 98 one-session series reads 220 ms before the index,
// 47 ms after. The coordinator-kickoff read keeps its own plan (`coord-kickoff-index.test.ts`).
import { describe, it, expect, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS, COORD_SCHEMA_VERSION } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const dbPath = (): string => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ccrc-series-idx-'));
  dirs.push(d);
  return path.join(d, 'coord.db');
};
const SLOT = MIGRATIONS.findIndex((m) => m.includes('runs_by_claimed')) + 1;

/** Every statement `read` prepares on `s`, with the arguments it ran with. */
function captured(s: CoordStore, read: () => unknown): { sql: string; args: unknown[] }[] {
  const out: { sql: string; args: unknown[] }[] = [];
  const real = s.db.prepare.bind(s.db);
  const spy = vi.spyOn(s.db, 'prepare').mockImplementation((sql: string) => {
    const st = real(sql);
    const keep = (m: 'all' | 'get') => (...args: unknown[]) => { out.push({ sql, args }); return (st[m] as (...a: unknown[]) => unknown)(...args); };
    return Object.assign(Object.create(st) as object, { all: keep('all'), get: keep('get') }) as typeof st;
  });
  try { read(); } finally { spy.mockRestore(); }
  return out;
}
const planOf = (db: DatabaseSync, st: { sql: string; args: unknown[] }): string =>
  (db.prepare(`EXPLAIN QUERY PLAN ${st.sql}`).all(...(st.args as never[])) as { detail: string }[]).map((r) => r.detail).join(' ; ');

/** Two programmes, each with a coordinator and two workers, each worker with one mail. */
function seed(s: CoordStore): void {
  for (const p of ['a', 'b']) {
    for (const w of [1, 2]) {
      const r = s.openRun({ program: `programme-${p}`, title: 't', programmeTitle: 't', project: 'project-a', wave: w, waveOf: null, claimedBy: `coord-${p}` });
      if (!('id' in r)) throw new Error('openRun refused');
      s.setSession(r.id, `worker-${p}${w}`, 1);
      const m = s.insertMail({ fromId: `coord-${p}`, fromUuid: 'u', toId: `worker-${p}${w}`, runId: r.id, kind: 'status', subject: 's', body: 'b', artifacts: [] });
      s.queueDelivery(m.id, `worker-${p}${w}`, 'e');
    }
  }
}
const seriesSql = (s: CoordStore, ids: string[]) => captured(s, () => s.bindingRunsFor(ids)).find((c) => c.sql.includes('claimedBy IN'))!;

describe('the run series\' claimant index (D-9885)', () => {
  it('is its own migration entry, after every entry main carried when it was written', () => {
    expect(SLOT).toBeGreaterThanOrEqual(187);
    expect(MIGRATIONS.slice(0, SLOT - 1).some((m) => m.includes('runs_by_claimed'))).toBe(false);
  });

  it('a fresh database plans the series through both arms\' indexes, for one session and for several, never a scan', () => {
    const db = openCoordDb(dbPath());
    expect(db.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: COORD_SCHEMA_VERSION });
    const s = new CoordStore(db);
    seed(s);
    for (const ids of [['worker-a1'], ['worker-a1', 'coord-a', 'coord-b']]) {
      const plan = planOf(db, seriesSql(s, ids));
      expect(plan, `${ids.length} ids`).toContain('USING INDEX runs_by_claimed');
      expect(plan, `${ids.length} ids`).toContain('USING INDEX runs_by_session');
      expect(plan, `${ids.length} ids`).not.toMatch(/SCAN runs\b/);
    }
    db.close();
  });

  it('a database at the version before it gains the index and keeps its runs and mail', () => {
    const p = dbPath();
    const raw = new DatabaseSync(p);
    raw.exec('BEGIN');
    for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!);
    raw.exec(`PRAGMA user_version = ${SLOT - 1}`);
    raw.exec('COMMIT');
    const before = new CoordStore(raw);
    seed(before);
    expect(planOf(raw, seriesSql(before, ['worker-a1']))).not.toContain('runs_by_claimed');
    raw.close();
    const db = openCoordDb(p);
    const s = new CoordStore(db);
    expect(planOf(db, seriesSql(s, ['worker-a1']))).toContain('USING INDEX runs_by_claimed');
    expect(db.prepare('SELECT count(*) AS n FROM runs').get()).toMatchObject({ n: 4 });
    expect(db.prepare('SELECT count(*) AS n FROM mail_deliveries').get()).toMatchObject({ n: 4 });
    db.close();
  });
});
