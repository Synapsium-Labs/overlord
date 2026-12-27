// L3 adapter, context C3 (Session Conversation): the live check the Overlord owes (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2, "A live check stays owed until it is passed"), the one
// row of `overlord_live_check` (migration 195). This file is the row's ONE writer: `oweLiveCheckInTx` begins the debt inside the
// transaction that ends the Overlord's conversation or opens a new one while renewal is live, and `recordLivePass` ends it, for
// a start round that was asked and passed while renewal was live and its switch was not touched.
//
// The debt is the Overlord's and not a session's, so the row names no session: a restart, a new generation, a move, and a
// retirement with a new designation all leave it. Nothing here ends it but the pass.
//
// THE READ NEVER GUESSES A PASS. A lost row, a word this build does not know and a read that fails all answer `owed`.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from '../coord/tx.js';

/** `owed`: a live check is due. `none`: nothing was ever owed here. `passed`: the last debt was paid. */
export const LIVE_CHECK_STATES = ['owed', 'none', 'passed'] as const;
export type LiveCheckState = (typeof LIVE_CHECK_STATES)[number];
const isLiveCheckState = (v: unknown): v is LiveCheckState => typeof v === 'string' && (LIVE_CHECK_STATES as readonly string[]).includes(v);

export interface LiveCheck {
  readonly state: LiveCheckState;
  /** The generation whose live check passed last, or null: while renewal is live, only that generation is verified. */
  readonly generationId: number | null;
  /** When the debt began, for `owed`: a round asked before it cannot pay it. */
  readonly at: number;
}

const OWED_UNREAD: LiveCheck = { state: 'owed', generationId: null, at: 0 };

/** The debt as stored; anything this build cannot read is owed. */
export function liveCheckOf(db: DatabaseSync): LiveCheck {
  try {
    const r = db.prepare('SELECT state, generationId, at FROM overlord_live_check WHERE id = 1').get() as Record<string, unknown> | undefined;
    if (r === undefined || !isLiveCheckState(r.state) || typeof r.at !== 'number') return OWED_UNREAD;
    return { state: r.state, generationId: typeof r.generationId === 'number' ? r.generationId : null, at: r.at };
  } catch { return OWED_UNREAD; }
}

/** The row's one write, inside the caller's transaction. */
function writeLiveCheckInTx(db: DatabaseSync, c: LiveCheck): void {
  db.prepare('INSERT INTO overlord_live_check (id, state, generationId, at) VALUES (1, ?, ?, ?) '
    + 'ON CONFLICT (id) DO UPDATE SET state = excluded.state, generationId = excluded.generationId, at = excluded.at').run(c.state, c.generationId, c.at);
}

/** The debt begins at `at`, INSIDE the caller's transaction, so it is stored at the moment the conversation ended or began. A
 *  debt that already stands is dated again: a round asked in the conversation before this one never pays for this one. */
export function oweLiveCheckInTx(db: DatabaseSync, at: number): void {
  writeLiveCheckInTx(db, { state: 'owed', generationId: null, at });
}

/** The debt ends, in one transaction that reads everything it rests on again: the round is a start round of the Overlord's
 *  generation, every question of it was asked while renewal was live, answered and graded `pass`, none was made short by a
 *  failed read, the switch was not changed since the ask (`switchChanged`), it was asked no earlier than the debt began, and the
 *  generation is running and proven. `live` is the caller's reading of the switch, asked inside the transaction. */
export function recordLivePass(db: DatabaseSync, generationId: number, roundId: string, live: () => boolean, at: number): { changed: boolean } {
  try {
    return tx(db, () => {
      if (!live()) return { changed: false };
      const held = liveCheckOf(db);
      if (held.state === 'passed' && held.generationId === generationId) return { changed: false };
      const g = db.prepare("SELECT 1 FROM continuity_generations WHERE id = ? AND identity = 'overlord' AND state = 'active' AND proven = 1").get(generationId);
      if (g === undefined) return { changed: false };
      const r = db.prepare("SELECT count(*) AS n, sum(kind = 'start' AND grade = 'pass' AND answeredAt IS NOT NULL AND roundUnmeasured = 0 "
        + 'AND askedLive = 1 AND switchChanged = 0 AND askedAt >= ?) AS fair FROM continuity_probes WHERE roundId = ? AND generationId = ?')
        .get(held.state === 'owed' ? held.at : 0, roundId, generationId) as { n: number; fair: number | null };
      if (r.n === 0 || r.fair !== r.n) return { changed: false };
      writeLiveCheckInTx(db, { state: 'passed', generationId, at });
      return { changed: true };
    });
  } catch (e) {
    console.warn(`ccrc-server: continuity: the live check of generation ${generationId} could not be recorded as passed: ${e instanceof Error ? e.message : String(e)}`);
    return { changed: false };
  }
}
