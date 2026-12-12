// Overlord W2, the label queue's measured sources (spec 2026-11-09 §3.7 H6, "Labels come only from the operator or from measured
// rows"; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md, PR B, Tasks 7 and 8). Ring: L3, context
// Coordination (C5). The `MeasuredLabels` adapter (`labelQueuePorts.ts`, declared by its consumer, `labelQueueStore.ts`'s
// `labelledCasesOf`), composed of one reader per source, each run only for the rows its table entry names:
// - `operator-answer` (Task 7): the `goals.conflict` row, from the operator's ruling of the pair episode a record was asked under
//   (`programme_pairs`, overlaps B).
//
// READ, NEVER COPIED (LQ8). Each reader reads its rows at each call and writes nothing (`label-sources.test.ts`'s write spy), so a
// measured label is never stored. Every rule is `labelQueue.ts`' (L1): the join, the choice table's label. This file reads and
// asks them, and holds no admission logic (that stays the decision model's).
//
// UNREAD IS NOT "NO LABEL". A source the reader cannot read throws, as the port's failure contract says, and its caller reads the
// row as unmeasured: a ruling the store cannot read, a table that cannot be read. A record whose own parts this build cannot read
// is skipped, because the store already counts that state unmeasured and leaves it out of the cases.
import type { DatabaseSync } from 'node:sqlite';
import { DECISION_QUESTIONS, type DecisionRowId } from '../../../shared/decisionModel.js';
import { goalsConflictJoin, goalsConflictLabel, type LabelSource } from './labelQueue.js';
import type { MeasuredLabels } from './labelQueuePorts.js';
import { newestRecordPartsOf } from './labelQueueStore.js';
import { pairEpisodeRulings } from './programmePairsStore.js';

type MeasuredSource = Exclude<LabelSource, 'label-queue'>;
type MeasuredLabel = ReturnType<MeasuredLabels['labelsFor']>[number];

/** What the readers need beside the handle. */
export interface LabelSourceDeps {
  /** The decision model's own hash port, the one the composition root gives the decision model's caller: the `operator-answer`
   *  reader recomputes each episode's signal token through `overlaps.ts#goalsAskToken` with it, as the overlaps arm wrote it. */
  readonly stateHash: (state: unknown) => string;
}

interface SourceReader {
  /** The rows this reader answers; a row its source names but this list does not is read by no reader. */
  readonly rows: readonly DecisionRowId[];
  read(db: DatabaseSync, deps: LabelSourceDeps, row: DecisionRowId, revision: string): readonly MeasuredLabel[];
}

/** Task 7: each record of the row at the revision, joined to its pair episode, labelled by that episode's ruling. A key's episodes
 *  are read once per call. */
function operatorAnswerLabels(db: DatabaseSync, deps: LabelSourceDeps, row: DecisionRowId, revision: string): readonly MeasuredLabel[] {
  const out: MeasuredLabel[] = [];
  const episodesOf = new Map<string, ReturnType<typeof pairEpisodeRulings>>();
  for (const r of newestRecordPartsOf(db, row, revision)) {
    if (r.parts === 'unreadable') continue;
    const join = goalsConflictJoin(r.parts.refs, r.parts.inline);
    if (join === 'unjoinable') continue;
    let episodes = episodesOf.get(join.key);
    if (episodes === undefined) {
      episodes = pairEpisodeRulings(db, join.key);
      episodesOf.set(join.key, episodes);
    }
    const label = goalsConflictLabel(join, episodes, deps.stateHash);
    if (label === 'unreadable') throw new Error(`${row}: a pair's ruling could not be read, so the row's measured labels are unmeasured`);
    if (typeof label === 'object') out.push({ stateHash: r.stateHash, source: 'operator-answer', label: label.label, at: label.at });
  }
  return out;
}

/** One reader per measured source. `overturn` and `outcome` have none until W3's rows add theirs. */
const READERS: Readonly<Partial<Record<MeasuredSource, SourceReader>>> = {
  'operator-answer': { rows: ['goals.conflict'], read: operatorAnswerLabels },
};

/** The adapter: for a row, each measured source its catalogue row names, read by that source's reader when the reader answers the
 *  row. A row with no measured source answers none. */
export function measuredLabelsOf(db: DatabaseSync, deps: LabelSourceDeps): MeasuredLabels {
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
