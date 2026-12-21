// The SQL of `claude_build_own_lists`, the own-lists capture's results (Overlord own lists W2; spec
// docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md section 4.3). In `claudeBuildFramesStore.ts`' idiom: every
// function takes the store's `DatabaseSync` and is synchronous, and `CoordStore` keeps one-line delegates, so its methods are
// the table's only writers, and the capture lane (`buildCaptureLane.ts`) their only caller. What a row means is
// `shared/ownListsLane.ts`'s. NOTHING HERE TOUCHES `claude_builds`, `claude_build_deliveries` OR `claude_build_frames`.
//
// A row's result fields (`version`, `word`, the three lists, `evidence`, `at`) are set together and read WHOLE or all null: a
// row whose stored word, version, lists or evidence the reader does not accept reads with all seven null (a build asked again,
// never an error), while its attempts and retry clock stay readable.
import type { DatabaseSync } from 'node:sqlite';
import { compareClaudeVersions, isClaudeVersion } from '../../../shared/claudeVersion.js';
import { DELIVERY_NOT_SENT_MAP, type DeliveryNotSent } from '../../../shared/deliveryResult.js';
import type { ClaudeCodeOwnLists } from '../../../shared/overlord-sandbox.js';
import { ownListsServedOf, type OwnListsRow, type OwnListsToStore, type OwnListsTryOutcome } from '../../../shared/ownListsLane.js';
import {
  OWN_LISTS_CHECK_MAP, OWN_LISTS_VERSION_SHAPE, OWN_LISTS_WORD_MAP, isOwnListsRole, type OwnListsEvidence, type OwnListsWord,
} from '../../../shared/ownListsResult.js';

interface Row {
  build: string; digest: string; role: string; version: string | null; word: string | null; skills: string | null; agents: string | null;
  builtInTypes: string | null; evidence: string | null; at: number | null; attempts: number; lastAttemptAt: number | null; notSent: string | null;
  faults: number; faultVersion: string | null; unreads: number; unreadVersion: string | null;
}

const COLUMNS = 'build, digest, role, version, word, skills, agents, builtInTypes, evidence, at, attempts, lastAttemptAt, notSent, faults, faultVersion, unreads, unreadVersion';

/** A stored count read whole: a non-negative safe integer, else 0 (the table's CHECK keeps a negative out; a REAL or TEXT gets by). */
const countOf = (v: number): number => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
/** A stored version stamp: a string, else null. */
const stampOf = (v: string | null): string | null => (typeof v === 'string' ? v : null);

/** A word of a vocabulary map, by its own property only (the delivery store's rule). */
const ownWord = <T extends string>(map: Record<T, true>, v: string | null): v is T => v !== null && Object.prototype.hasOwnProperty.call(map, v);

function parsed(text: string | null): unknown {
  if (text === null) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}
/** A stored JSON array of strings, or null when it is not one. */
function stringList(text: string | null): string[] | null {
  const v = parsed(text);
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v as string[] : null;
}
/** A stored evidence list: a JSON array of `{check, clean, detail}` with known checks, or null. */
function evidenceList(text: string | null): OwnListsEvidence[] | null {
  const v = parsed(text);
  if (!Array.isArray(v)) return null;
  const out: OwnListsEvidence[] = [];
  for (const e of v) {
    if (typeof e !== 'object' || e === null || Array.isArray(e)) return null;
    const { check, clean, detail } = e as { check?: unknown; clean?: unknown; detail?: unknown };
    if (typeof check !== 'string' || !ownWord(OWN_LISTS_CHECK_MAP, check) || typeof clean !== 'boolean' || (detail !== null && typeof detail !== 'string')) return null;
    out.push({ check, clean, detail });
  }
  return out;
}

type Result = Pick<OwnListsRow, 'version' | 'word' | 'skills' | 'agents' | 'builtInTypes' | 'evidence' | 'at'>;
const NO_RESULT: Result = { version: null, word: null, skills: null, agents: null, builtInTypes: null, evidence: null, at: null };

/** The seven result fields when they make one whole result, else all null. */
function wholeOf(r: Row): Result {
  if (r.version === null || !OWN_LISTS_VERSION_SHAPE.test(r.version) || !ownWord(OWN_LISTS_WORD_MAP, r.word) || r.at === null) return NO_RESULT;
  const evidence = evidenceList(r.evidence);
  if (evidence === null) return NO_RESULT;
  const word: OwnListsWord = r.word;
  if (word !== 'listed') {
    return r.skills === null && r.agents === null && r.builtInTypes === null ? { version: r.version, word, skills: null, agents: null, builtInTypes: null, evidence, at: r.at } : NO_RESULT;
  }
  const skills = stringList(r.skills);
  const agents = stringList(r.agents);
  const builtInTypes = stringList(r.builtInTypes);
  return skills === null || agents === null || builtInTypes === null ? NO_RESULT : { version: r.version, word, skills, agents, builtInTypes, evidence, at: r.at };
}

/** Every row, newest build first, then by digest. A build off the version grammar and a role that is not an own-lists role are
 *  left out; a result the reader does not accept whole reads with its seven result fields null (asked again, never an error).
 *  Throws when the table cannot be read: the caller says so. */
export function claudeBuildOwnListRows(db: DatabaseSync): OwnListsRow[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM claude_build_own_lists`).all() as unknown as Row[];
  const out: OwnListsRow[] = [];
  for (const r of rows) {
    if (!isClaudeVersion(r.build) || !isOwnListsRole(r.role)) continue;
    out.push({
      build: r.build, digest: r.digest, role: r.role, ...wholeOf(r), attempts: r.attempts, lastAttemptAt: r.lastAttemptAt,
      faults: countOf(r.faults), faultVersion: stampOf(r.faultVersion), unreads: countOf(r.unreads), unreadVersion: stampOf(r.unreadVersion),
      notSent: ownWord(DELIVERY_NOT_SENT_MAP, r.notSent) ? r.notSent as DeliveryNotSent : null,
    });
  }
  return out.sort((a, b) => compareClaudeVersions(b.build, a.build) || (a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : 0));
}

/** The Overlord's captured own lists for one launch digest under recipe `version`: `ownListsServedOf` (the one rule, `shared/ownListsLane.ts`)
 *  over every row, so only a clean, current `listed` row of this digest names its build. Throws when the table cannot be read: the
 *  caller fails closed (every build `unmeasured`). */
export function claudeBuildOwnLists(db: DatabaseSync, digest: string, version: string): ClaudeCodeOwnLists {
  return ownListsServedOf(claudeBuildOwnListRows(db), digest, version);
}

/** The lane tried one (build, digest) at `now` under recipe `version`: the retry clock is stamped either way; a job that went out
 *  is one more attempt and clears the why; a try that sent nothing counts none and records why. A SENT try's `outcome`
 *  (`shared/ownListsLane.ts#ownListsTryOutcome`, decided there, passed in here) moves at most one count, until a result is stored
 *  (`recordOwnLists` clears both): `fault` moves `faults`, `unread` moves `unreads`. The count becomes 1 when its stored version
 *  stamp (`faultVersion`, `unreadVersion`) is not `version` (or is null), else it adds 1, and the stamp is `version`; a sent try of
 *  outcome `none`, and a not-sent try whatever its outcome, change neither count nor stamp. The decider reads `faults` as the
 *  retry bound and `unreads` as the unread bound (`shared/ownListsLane.ts#nextOwnListsJob`). True when one row changed. */
export function markOwnListsAttempt(
  db: DatabaseSync, build: string, digest: string, role: string, now: number, tried: 'sent' | DeliveryNotSent, version: string,
  outcome: OwnListsTryOutcome = 'none',
): boolean {
  const sent = tried === 'sent';
  const fault = sent && outcome === 'fault';
  const unread = sent && outcome === 'unread';
  return Number(db.prepare(
    `INSERT INTO claude_build_own_lists (build, digest, role, attempts, lastAttemptAt, notSent, faults, faultVersion, unreads, unreadVersion)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(build, digest) DO UPDATE SET attempts = attempts + excluded.attempts, lastAttemptAt = excluded.lastAttemptAt, notSent = excluded.notSent,
       faults = CASE WHEN excluded.faults = 0 THEN faults WHEN faultVersion IS excluded.faultVersion THEN faults + 1 ELSE 1 END,
       faultVersion = CASE WHEN excluded.faults = 0 THEN faultVersion ELSE excluded.faultVersion END,
       unreads = CASE WHEN excluded.unreads = 0 THEN unreads WHEN unreadVersion IS excluded.unreadVersion THEN unreads + 1 ELSE 1 END,
       unreadVersion = CASE WHEN excluded.unreads = 0 THEN unreadVersion ELSE excluded.unreadVersion END`,
  ).run(build, digest, role, sent ? 1 : 0, now, sent ? null : tried, fault ? 1 : 0, fault ? version : null, unread ? 1 : 0, unread ? version : null).changes) === 1;
}

/** The operator's reset of a given-up capture (**Capture again**, `routes.ts`): the fault count is 0 and the retry clock is cleared,
 *  so the decider (`shared/ownListsLane.ts#nextOwnListsJob`) names the build on its next pass. `faultVersion`, the attempts, the
 *  stored result and the why stay, and so do `unreads` and `unreadVersion`: the unread bound never gives a build up and never keeps
 *  it from being asked (the cleared clock already makes it the job), so a reset has nothing of it to undo, and zeroing it would
 *  only let a build that keeps answering `unread` hold the older candidates again. The caller decided the row is given up
 *  (`ownListsGivenUp`); nothing here decides that. True when one row changed. */
export function resetOwnListsFaults(db: DatabaseSync, build: string, digest: string): boolean {
  return Number(db.prepare('UPDATE claude_build_own_lists SET faults = 0, lastAttemptAt = NULL WHERE build = ? AND digest = ?').run(build, digest).changes) === 1;
}

/** One result, an upsert: the role, version, word, the three lists (null stored as SQL NULL) and the evidence as JSON replace an
 *  older version's, `at` is `now`, the why is cleared and the fault and unread counts are 0 (a result of any word ends both
 *  bounds' counts; `faultVersion` and `unreadVersion` stay), while the attempts and the retry clock stay. The caller read the
 *  result, judged it current and decided what to store (`ownListsLane.ts#ownListsToStore`); nothing here decides any of that.
 *  True when one row changed. */
export function recordOwnLists(db: DatabaseSync, r: OwnListsToStore, now: number): boolean {
  const list = (l: readonly string[] | null): string | null => (l === null ? null : JSON.stringify(l));
  return Number(db.prepare(
    `INSERT INTO claude_build_own_lists (build, digest, role, version, word, skills, agents, builtInTypes, evidence, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(build, digest) DO UPDATE SET role = excluded.role, version = excluded.version, word = excluded.word, skills = excluded.skills,
       agents = excluded.agents, builtInTypes = excluded.builtInTypes, evidence = excluded.evidence, at = excluded.at, notSent = NULL, faults = 0, unreads = 0`,
  ).run(r.build, r.digest, r.role, r.version, r.word, list(r.skills), list(r.agents), list(r.builtInTypes), JSON.stringify(r.evidence), now).changes) === 1;
}
