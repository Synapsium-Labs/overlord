// Overlord W2, the label queue's measured sources (spec 2026-11-09 §3.7 H6, "Labels come only from the operator or from measured
// rows"; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md, PR B, Tasks 7 and 8). Ring: L3, context
// Coordination (C5). The `MeasuredLabels` adapter (`labelQueuePorts.ts`, declared by its consumer, `labelQueueStore.ts`'s
// `labelledCasesOf`), composed of one reader per source, each run only for the rows its table entry names:
// - `operator-answer` (Task 7): the `goals.conflict` row, from the operator's ruling of the pair episode a record was asked under
//   (`programme_pairs`, overlaps B).
// - `routed-to` (Task 8): the `programme.pick` and `programme.any` rows, from the owner that acknowledged its request after the
//   newest owner-setting move and never declined it (the request record), joined to the record by the request's `open-request`
//   act's stored checks (act rows A). No production writer of those checks yet: the open door that asks the two rows is request
//   record B's (RQ15), so in production this reader answers none until it lands (a known limit, with the shape it must meet).
//
// READ, NEVER COPIED (LQ8). Each reader reads its rows at each call and writes nothing (`label-sources.test.ts`'s write spy), so a
// measured label is never stored. Every rule is `labelQueue.ts`' (L1): the join, the choice table's label. This file reads and
// asks them, and holds no admission logic (that stays the decision model's).
//
// UNREAD IS NOT "NO LABEL". A source the reader cannot read throws, as the port's failure contract says, and its caller reads the
// row as unmeasured: a ruling the store cannot read, a table that cannot be read, a `goals.conflict` record whose pair or token
// this build cannot read or whose key holds episodes none of which carries its token, an act's request id or a move's time that
// is not an integer (review 5846 F1 and F3), and for `routed-to` (review 5865 F1 and A3): a routing record whose refs carry no
// `candidates` (whether or not its request has an accepted owner), a check whose stored revision this build cannot read, a check
// of the asked revision naming a record the row does not hold at it, and an act naming a request the store does not hold (even
// when its record's parts cannot be read). Nothing deletes a record or a request, so the last two are inconsistencies, not
// absences. A readable check of another revision is skipped, which follows the revision key (LQ7): it is told apart by its own
// stored `revision`. An act whose ids cannot be read (its check's record id, its request id) throws first, whatever its revision
// (review 5876 R-F7). A record whose own parts this build cannot read is skipped. That skip only withholds a label (the store's
// cases leave such a record out as well); for these three rows, which do not list `label-queue`, nothing counts it unmeasured
// (review 5865 A1, a known limit).
import { DECISION_QUESTIONS, type DecisionRowId } from '../../../shared/decisionModel.js';
import {
  acceptedOwner, goalsConflictJoin, goalsConflictLabel, routedToLabel, routingCheckRecord, type LabelSource,
} from './labelQueue.js';
import type { MeasuredLabels } from './labelQueuePorts.js';
import { newestRecordPartsOf, recordStatesOf } from './labelQueueStore.js';
import { openRequestActChecks } from './overlordActsStore.js';
import { movesMeasuredOf, requestById } from './overlordRequestStore.js';
import { pairEpisodeRulings } from './programmePairsStore.js';

type MeasuredSource = Exclude<LabelSource, 'label-queue'>;
type MeasuredLabel = ReturnType<MeasuredLabels['labelsFor']>[number];
/** The coordination handle, typed by the store that owns the records: this adapter only hands it to its owners' reads, so it
 *  imports neither `./db.js` nor `node:sqlite` (the coord ring's handle census, `single-definition/core-vocab`). */
type Db = Parameters<typeof newestRecordPartsOf>[0];

/** What the readers need beside the handle. */
export interface LabelSourceDeps {
  /** The decision model's own hash port, the one the composition root gives the decision model's caller: the `operator-answer`
   *  reader recomputes each episode's signal token through `overlaps.ts#goalsAskToken` with it, as the overlaps arm wrote it. */
  readonly stateHash: (state: unknown) => string;
}

interface SourceReader {
  /** The rows this reader answers; a row its source names but this list does not is read by no reader. */
  readonly rows: readonly DecisionRowId[];
  read(db: Db, deps: LabelSourceDeps, row: DecisionRowId, revision: string): readonly MeasuredLabel[];
}

/** Task 7: each record of the row at the revision, joined to its pair episode, labelled by that episode's ruling. A key's episodes
 *  are read once per call. */
function operatorAnswerLabels(db: Db, deps: LabelSourceDeps, row: DecisionRowId, revision: string): readonly MeasuredLabel[] {
  const out: MeasuredLabel[] = [];
  const episodesOf = new Map<string, ReturnType<typeof pairEpisodeRulings>>();
  for (const r of newestRecordPartsOf(db, row, revision)) {
    if (r.parts === 'unreadable') continue;
    const join = goalsConflictJoin(r.parts.refs, r.parts.inline);
    if (join === 'unjoinable') throw new Error(`${row}: a record's pair or token could not be read, so the row's measured labels are unmeasured`);
    let episodes = episodesOf.get(join.key);
    if (episodes === undefined) {
      episodes = pairEpisodeRulings(db, join.key);
      episodesOf.set(join.key, episodes);
    }
    const label = goalsConflictLabel(join, episodes, deps.stateHash);
    if (label === 'unreadable') throw new Error(`${row}: a pair's ruling could not be read, so the row's measured labels are unmeasured`);
    if (label === 'token-unmatched') throw new Error(`${row}: no episode of a record's pair carries its token, so the row's measured labels are unmeasured`);
    if (typeof label === 'object') out.push({ stateHash: r.stateHash, source: 'operator-answer', label: label.label, at: label.at });
  }
  return out;
}

/** The stored `revision` of the row's check, the one `routingCheckRecord` read a record from (its first check of the row), as
 *  stored: a caller that finds no string reads it as unreadable (review 5865 A3). Only called after `routingCheckRecord` answered
 *  a record, so the checks are an array of objects each with a string `row`. */
function checkRevisionOf(checks: readonly unknown[] | 'unreadable', row: DecisionRowId): unknown {
  if (checks === 'unreadable') return undefined;
  const check = checks.find((c) => (c as { row: string }).row === row) as { revision?: unknown } | undefined;
  return check?.revision;
}

/** Task 8: each routing record that an `open-request` act's checks name, labelled by its request's accepted owner. A record may be
 *  named by more than one request; each gives its label, and `labelFor` keeps the newest. */
function routedToLabels(db: Db, _deps: LabelSourceDeps, row: DecisionRowId, revision: string): readonly MeasuredLabel[] {
  if (row !== 'programme.pick' && row !== 'programme.any') return [];
  const acts = openRequestActChecks(db);
  if (acts.kind === 'unmeasured') throw new Error(`${row}: the open acts could not be read, so the row's measured labels are unmeasured`);
  const requestsOf = new Map<number, number[]>();
  for (const a of acts.value) {
    const recordId = routingCheckRecord(a.checks, row);
    if (recordId === 'unreadable') throw new Error(`${row}: act ${a.actId}'s checks could not be read, so the row's measured labels are unmeasured`);
    if (a.requestId === 'unreadable') throw new Error(`${row}: act ${a.actId}'s request could not be read, so the row's measured labels are unmeasured`);
    if (recordId === 'none') continue;
    const checkRevision = checkRevisionOf(a.checks, row);
    if (typeof checkRevision !== 'string') throw new Error(`${row}: act ${a.actId}'s check revision could not be read, so the row's measured labels are unmeasured`);
    if (checkRevision !== revision) continue;
    requestsOf.set(recordId, [...(requestsOf.get(recordId) ?? []), a.requestId]);
  }
  if (requestsOf.size === 0) return [];
  const stateOf = recordStatesOf(db, row, revision);
  const partsOf = new Map(newestRecordPartsOf(db, row, revision).map((r) => [r.stateHash, r.parts]));
  const out: MeasuredLabel[] = [];
  for (const [recordId, requests] of requestsOf) {
    const stateHash = stateOf.get(recordId);
    if (stateHash === undefined) throw new Error(`${row}: a check of this revision names record ${recordId}, which the row does not hold at it, so the row's measured labels are unmeasured`);
    // A request the store does not hold throws before the unreadable-parts skip, so that skip (A1's known limit) never hides it
    // (review 5876 R-F2).
    const held = requests.map((id) => {
      const req = requestById(db, id);
      if (req === 'absent') throw new Error(`${row}: request ${id}, which an open act names, is not held, so the row's measured labels are unmeasured`);
      return { id, req };
    });
    const parts = partsOf.get(stateHash);
    if (parts === undefined || parts === 'unreadable') continue;
    for (const { id, req } of held) {
      const moves = movesMeasuredOf(db, id);
      const owner = moves === 'unreadable' ? 'unreadable' : acceptedOwner(req.owner, moves);
      if (owner === 'unreadable') throw new Error(`${row}: request ${id}'s moves could not be read, so the row's measured labels are unmeasured`);
      // The shortlist is read whoever owns the request, as the goals.conflict reader joins before it reads a ruling: a record with
      // no candidates throws with no accepted owner too (review 5876 R-F3). With no owner, the label asked for no owner is dropped.
      const label = routedToLabel(row, owner === 'none' ? '' : owner.owner, parts.refs);
      if (label === 'unjoinable') throw new Error(`${row}: record ${recordId}'s refs carry no candidates, so the row's measured labels are unmeasured`);
      if (owner === 'none') continue;
      out.push({ stateHash, source: 'routed-to', label, at: owner.at });
    }
  }
  return out;
}

/** One reader per measured source. `overturn` and `outcome` have none until W3's rows add theirs. */
const READERS: Readonly<Partial<Record<MeasuredSource, SourceReader>>> = {
  'operator-answer': { rows: ['goals.conflict'], read: operatorAnswerLabels },
  'routed-to': { rows: ['programme.pick', 'programme.any'], read: routedToLabels },
};

/** The adapter: for a row, each measured source its catalogue row names, read by that source's reader when the reader answers the
 *  row. A row with no measured source answers none. */
export function measuredLabelsOf(db: Db, deps: LabelSourceDeps): MeasuredLabels {
  return {
    labelsFor(row, revision) {
      const out: MeasuredLabel[] = [];
      for (const source of DECISION_QUESTIONS[row].labelSources) {
        if (source === 'label-queue') continue;
        const reader = READERS[source];
        if (reader !== undefined && reader.rows.includes(row)) out.push(...reader.read(db, deps, row, revision));
      }
      return out;
    },
  };
}
