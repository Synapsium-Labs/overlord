// L3 adapter, context C3 (Session Conversation): the live check the Overlord owes (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2, "A live check stays owed until it is passed"), the one
// row of `overlord_live_check` (migration 195). This file is the row's ONE writer: `oweLiveCheckInTx` begins the debt inside the
// transaction that ends the Overlord's conversation or opens a new one while renewal is live, and `recordLivePass` ends it, for
// a start round that was asked and passed while renewal was live and its switch was not touched. `settleLiveCheck` stores a record
// that was lost as a debt from the moment it is seen.
//
// WHICH QUESTIONS CAME FIRST IS MARKED, NEVER COMPARED BY TIME. A debt that begins, begins again or is stored for a lost record
// marks every question asked until then (`continuity_probes.beforeDebt`), in its own transaction, as a change of the switch does.
// A stored time cannot say it: the wall clock can step back, and a start can be reported out of order. `at` is only when.
//
// The debt is the Overlord's and not a session's, so the row names no session: a restart, a new generation, a move, and a
// retirement with a new designation all leave it. Nothing here ends it but the pass, and one thing takes it back: a renewal that
// began it on an unclear answer and then found the old conversation still running (`takeBackLiveCheckInTx`, section 3). The row
// keeps what stood before for that alone (`begunBy`, migration 196), and only where this renewal began the debt.
//
// THE READ NEVER GUESSES A PASS. A lost row, a word this build does not know, a row whose fields do not fit its word and a read
// that fails all answer `owed`. A check that passed before the loss pays none of them: nothing says when that debt began.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from '../coord/tx.js';
import { proofCounts } from './generationMachine.js';

/** `owed`: a live check is due. `none`: nothing was ever owed here. `passed`: the last debt was paid. */
export const LIVE_CHECK_STATES = ['owed', 'none', 'passed'] as const;
export type LiveCheckState = (typeof LIVE_CHECK_STATES)[number];
const isLiveCheckState = (v: unknown): v is LiveCheckState => typeof v === 'string' && (LIVE_CHECK_STATES as readonly string[]).includes(v);

export interface LiveCheck {
  readonly state: LiveCheckState;
  /** The generation whose live check passed last, or null: while renewal is live, only that generation is verified. */
  readonly generationId: number | null;
  /** When it last changed, by the wall clock. It decides nothing: `continuity_probes.beforeDebt` says what was asked before a debt. */
  readonly at: number;
}

const OWED_UNREAD: LiveCheck = { state: 'owed', generationId: null, at: 0 };

/** The row, or `lost` for one that is gone or that no writer here could have written: a word it does not know, a time that is no
 *  whole number from 0, or a generation where the word names none, and none where `passed` must. The migration's row is dated 0.
 *  THROWS where the read itself fails, which says nothing of the row. */
function readLiveCheck(db: DatabaseSync): LiveCheck | 'lost' {
  const whole = (column: string, from: number): string => `CASE WHEN typeof(${column}) = 'integer' AND ${column} BETWEEN ${from} AND ${Number.MAX_SAFE_INTEGER} THEN ${column} END`;
  const r = db.prepare(`SELECT state, generationId IS NULL AS unnamed, ${whole('generationId', 1)} AS gen, ${whole('at', 0)} AS since FROM overlord_live_check WHERE id = 1`)
    .get() as { state: unknown; unnamed: number; gen: number | null; since: number | null } | undefined;
  if (r === undefined || !isLiveCheckState(r.state) || r.since === null) return 'lost';
  if (r.state === 'passed' ? r.gen === null : r.unnamed !== 1) return 'lost';
  return { state: r.state, generationId: r.gen, at: r.since };
}

/** The debt as stored; anything this build cannot read is owed. */
export function liveCheckOf(db: DatabaseSync): LiveCheck {
  try { const r = readLiveCheck(db); return r === 'lost' ? OWED_UNREAD : r; } catch { return OWED_UNREAD; }
}

/** The row's one write, inside the caller's transaction. `begunBy`: the renewal a debt began with, or null. */
function writeLiveCheckInTx(db: DatabaseSync, c: LiveCheck, begunBy: string | null = null): void {
  db.prepare('INSERT INTO overlord_live_check (id, state, generationId, at, begunBy) VALUES (1, ?, ?, ?, ?) '
    + 'ON CONFLICT (id) DO UPDATE SET state = excluded.state, generationId = excluded.generationId, at = excluded.at, begunBy = excluded.begunBy')
    .run(c.state, c.generationId, c.at, begunBy);
}

/** One renewal of one generation, as its calls name it (`RenewCallKey`): the generation and the time it entered `clearing`. */
export interface RenewalEpisode { readonly generationId: number; readonly episode: number }
/** `begunBy` as stored: the renewal whose answer began a debt nothing owed before, and the record that stood until then. */
interface BegunBy extends RenewalEpisode { readonly prior: LiveCheck }

/** The renewal the standing debt began with, or null: none, or a value this build does not read, which is never taken back. */
function begunByOf(db: DatabaseSync): BegunBy | null {
  const r = db.prepare("SELECT begunBy FROM overlord_live_check WHERE id = 1 AND state = 'owed'").get() as { begunBy: unknown } | undefined;
  if (typeof r?.begunBy !== 'string') return null;
  try {
    const b = JSON.parse(r.begunBy) as { generationId?: unknown; episode?: unknown; prior?: { state?: unknown; generationId?: unknown; at?: unknown } } | null;
    const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
    const p = b?.prior;
    if (!whole(b?.generationId) || !whole(b.episode) || !whole(p?.at)) return null;
    if (p.state === 'none' && p.generationId === null) return { generationId: b.generationId, episode: b.episode, prior: { state: 'none', generationId: null, at: p.at } };
    if (p.state === 'passed' && whole(p.generationId) && p.generationId > 0) return { generationId: b.generationId, episode: b.episode, prior: { state: 'passed', generationId: p.generationId, at: p.at } };
    return null;
  } catch { return null; }
}
const sameRenewal = (a: RenewalEpisode | null, b: RenewalEpisode): a is RenewalEpisode => a !== null && a.generationId === b.generationId && a.episode === b.episode;

/** The debt begins at `at`, INSIDE the caller's transaction, so it is stored at the moment the conversation ended or began. Every
 *  question asked until now is marked with it, so none of them ever pays, whatever the clock said then or says now. A debt that
 *  already stands begins again: a round asked in the conversation before this one never pays for this one.
 *  `renewal`: the renewal whose answer began it, which may take it back (`takeBackLiveCheckInTx`) while nothing else began one. A
 *  debt from before that renewal, a lost record and a debt anything else begins name none, so nothing takes them back. */
export function oweLiveCheckInTx(db: DatabaseSync, at: number, renewal: RenewalEpisode | null = null): void {
  db.prepare('UPDATE continuity_probes SET beforeDebt = 1 WHERE beforeDebt = 0').run();
  const begun = ((): BegunBy | null => {
    if (renewal === null) return null;
    const held = readLiveCheck(db);
    if (held === 'lost') return null;
    if (held.state !== 'owed') return { ...renewal, prior: held };
    const standing = begunByOf(db);
    return sameRenewal(standing, renewal) ? standing : null;
  })();
  writeLiveCheckInTx(db, { state: 'owed', generationId: null, at }, begun === null ? null : JSON.stringify(begun));
}

/** The renewal stopped with the old conversation still running (#5670, `liveCheckDebt`): the debt it began, and no other, is taken
 *  back INSIDE the caller's transaction, and the record that stood before it stands again. */
export function takeBackLiveCheckInTx(db: DatabaseSync, renewal: RenewalEpisode): { changed: boolean } {
  const begun = readLiveCheck(db) === 'lost' ? null : begunByOf(db);
  if (!sameRenewal(begun, renewal)) return { changed: false };
  writeLiveCheckInTx(db, (begun as BegunBy).prior);
  return { changed: true };
}

/** A lost record becomes a debt that begins now: only a check asked after the loss was seen can pay it. A record that reads is left
 *  alone, and so is one whose read fails: it may read again, and it is owed until then. */
export function settleLiveCheck(db: DatabaseSync, at: number): { changed: boolean } {
  try {
    return tx(db, () => {
      if (readLiveCheck(db) !== 'lost') return { changed: false };
      oweLiveCheckInTx(db, at);
      return { changed: true };
    });
  } catch { return { changed: false }; }
}

/** The debt ends, in one transaction that reads everything it rests on again: the round is a start round of the Overlord's
 *  generation, every question of it was asked while renewal was live, answered and graded `pass`, none was made short by a
 *  failed read, the switch was not changed since the ask (`switchChanged`), no debt began since it (`beforeDebt`), and the
 *  generation is running and proven by a live check. A lost record is never paid: `settleLiveCheck` stores its debt first. `live` is the caller's reading of the switch, asked inside the transaction. */
export function recordLivePass(db: DatabaseSync, generationId: number, roundId: string, live: () => boolean, at: number): { changed: boolean } {
  try {
    return tx(db, () => {
      if (!live()) return { changed: false };
      const held = readLiveCheck(db);
      if (held === 'lost') return { changed: false };
      if (held.state === 'passed' && held.generationId === generationId) return { changed: false };
      const g = db.prepare("SELECT proven, provenBy FROM continuity_generations WHERE id = ? AND identity = 'overlord' AND state = 'active'")
        .get(generationId) as { proven: unknown; provenBy: unknown } | undefined;
      if (g === undefined || !proofCounts({ proven: g.proven === 1, provenBy: typeof g.provenBy === 'string' ? g.provenBy : null }, true)) return { changed: false };
      const r = db.prepare("SELECT count(*) AS n, sum(kind = 'start' AND grade = 'pass' AND answeredAt IS NOT NULL AND roundUnmeasured = 0 "
        + 'AND askedLive = 1 AND switchChanged = 0 AND beforeDebt = 0) AS fair FROM continuity_probes WHERE roundId = ? AND generationId = ?')
        .get(roundId, generationId) as { n: number; fair: number | null };
      if (r.n === 0 || r.fair !== r.n) return { changed: false };
      writeLiveCheckInTx(db, { state: 'passed', generationId, at });
      return { changed: true };
    });
  } catch (e) {
    console.warn(`ccrc-server: continuity: the live check of generation ${generationId} could not be recorded as passed: ${e instanceof Error ? e.message : String(e)}`);
    return { changed: false };
  }
}
