// D-9772: `runHealth`'s coordinator-kickoff read searches the partial index `mail_runless_by_subject`, never every run-less
// mail row. Every `run(id)` of a claimed run makes that read, so on a live database its plan decides whether the server's
// event loop holds for seconds a tick (measured 46 ms a call before the index, 0.1 ms after on a copy of the same rows).
import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS, COORD_SCHEMA_VERSION } from '../src/coord/schema.js';
import { KICKOFF_PENDING_SQL } from '../src/coord/store.js';

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const dbPath = (): string => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ccrc-kickoff-idx-'));
  dirs.push(d);
  return path.join(d, 'coord.db');
};
const SLOT = MIGRATIONS.findIndex((m) => m.includes('mail_runless_by_subject')) + 1;
const plan = (db: DatabaseSync, n: number): string =>
  (db.prepare(`EXPLAIN QUERY PLAN ${KICKOFF_PENDING_SQL(n)}`).all('kickoff', ...Array<string>(n).fill('coord-a')) as { detail: string }[])
    .map((r) => r.detail).join(' ; ');

describe('the coordinator-kickoff read\'s index (D-9772)', () => {
  it('is its own migration entry, after every entry main carried when it was written', () => {
    expect(SLOT).toBeGreaterThanOrEqual(177);
    expect(MIGRATIONS.slice(0, SLOT - 1).some((m) => m.includes('mail_runless_by_subject'))).toBe(false);
  });

  it('a fresh database plans the read through mail_runless_by_subject, for one coordinator and for several', () => {
    const db = openCoordDb(dbPath());
    expect(db.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: COORD_SCHEMA_VERSION });
    for (const n of [1, 3]) expect(plan(db, n), `n=${n}`).toContain('USING INDEX mail_runless_by_subject');
    db.close();
  });

  it('a database at the version before it gains the index and keeps its mail', () => {
    const p = dbPath();
    const raw = new DatabaseSync(p);
    raw.exec('BEGIN');
    for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!);
    raw.exec(`PRAGMA user_version = ${SLOT - 1}`);
    raw.exec("INSERT INTO mail (at, fromId, fromUuid, toId, runId, kind, subject, body) VALUES (5, 'operator', 'u', 'coord-a', NULL, 'status', 'kickoff', 'x')");
    raw.exec('COMMIT');
    expect(plan(raw, 1)).not.toContain('mail_runless_by_subject');
    raw.close();
    const db = openCoordDb(p);
    expect(plan(db, 1)).toContain('USING INDEX mail_runless_by_subject');
    expect(db.prepare('SELECT count(*) AS n FROM mail').get()).toMatchObject({ n: 1 });
    db.close();
  });
});
