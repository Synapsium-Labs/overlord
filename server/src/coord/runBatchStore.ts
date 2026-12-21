// The per-run facts run hydration reads for a whole batch at once (D-9884): each run's work-item tally and its unread mail,
// one statement each however many runs, so `runs()`, `programmeWorkRuns` and `runsById` cost a fixed number of statements.
//
// It sits beside `store.ts` in the same ring and context (Coordination), because it is that file's body moved out
// (`reviewCapStore.ts`'s idiom): every function takes the store's `DatabaseSync` and is synchronous, and `CoordStore` keeps
// the delegates (`itemTally`, `itemTallies`, `hydrateMeasured`). Nothing here decides anything.
import type { DatabaseSync } from 'node:sqlite';
import type { RunItemTally } from '../../../shared/api.js';

const placeholders = (n: number): string => Array.from({ length: n }, () => '?').join(',');

/** Every run in `runIds`' work-item tally in ONE statement; a run with no items reads `{done: 0, total: 0}`, and every run
 *  asked gets an entry. */
export function itemTalliesOf(db: DatabaseSync, runIds: readonly number[]): Map<number, RunItemTally> {
  const out = new Map<number, RunItemTally>(runIds.map((id) => [id, { done: 0, total: 0 }]));
  const asked = [...out.keys()];
  if (asked.length === 0) return out;
  for (const row of db.prepare(
    "SELECT runId, count(*) AS total, SUM(CASE WHEN state = 'done' THEN 1 ELSE 0 END) AS done FROM work_items " +
    `WHERE runId IN (${placeholders(asked.length)}) GROUP BY runId`,
  ).all(...asked) as unknown as { runId: number; total: number; done: number }[]) {
    out.set(Number(row.runId), { done: Number(row.done), total: Number(row.total) });
  }
  return out;
}

/** `RunSummary.unreadMail` for every run in `runs` in ONE statement: the deliveries of the run's own mail addressed to the
 *  run's worker (`sessionId`) that `unreadSql` counts (the store's outstanding-or-abandoned predicate over `d` and `rr`,
 *  passed in so it stays spelled once). A run with no worker reads 0, and so does a run with none; every run asked gets an
 *  entry. */
export function unreadMailCountsOf(
  db: DatabaseSync, runs: readonly { runId: number; sessionId: string | null }[], unreadSql: string,
): Map<number, number> {
  const out = new Map(runs.map((r) => [r.runId, 0]));
  const workerOf = new Map(runs.flatMap((r) => (r.sessionId === null ? [] : [[r.runId, r.sessionId] as const])));
  if (workerOf.size === 0) return out;
  const runIds = [...workerOf.keys()];
  const workers = [...new Set(workerOf.values())];
  for (const row of db.prepare(
    'SELECT m.runId AS runId, d.toId AS toId, count(*) AS c FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
    'LEFT JOIN runs rr ON rr.id = m.runId ' +
    `WHERE m.runId IN (${placeholders(runIds.length)}) AND d.toId IN (${placeholders(workers.length)}) AND ${unreadSql} ` +
    'GROUP BY m.runId, d.toId',
  ).all(...runIds, ...workers) as unknown as { runId: number; toId: string; c: number }[]) {
    if (workerOf.get(Number(row.runId)) === row.toId) out.set(Number(row.runId), Number(row.c));
  }
  return out;
}
