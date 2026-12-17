// The collect lane's settings-writer decider (settings plan 2026-12-13, wave S3). L1, context C4 (the owner of the collector's
// switch, `collectLane.ts`, which this file imports one way: `collectLane.ts` never imports it): pure. It holds what only the
// settings writer asks (`coord/workspaceSettingActs.ts#collectLaneWriter`); the door's own deciders, including
// `collectLaneSignInRefusal`, stay beside `decideCollectLaneBody` in `collectLane.ts`.
import type { CollectLaneChoice } from '../../shared/api.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../shared/settingsCatalogue.js';
import { documentValue } from '../../shared/settingsDoc.js';
import {
  COLLECT_LANE_WORD_MAX, collectBoundedWords, decideCollectLaneBody, measureCollectLaneRow, type CollectLaneRowRead,
} from './collectLane.js';

/** The catalogue entry the settings writer writes (settings plan 2026-12-13, wave S3): found by its switch row. */
export const COLLECT_LANE_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === 'collect-lane-choice')!;

/** What the settings writer does with one change (plan section 3, the writer contract): the door's body refusal, unchanged
 *  (`decideCollectLaneBody` over `{choice}`: the writer never supplies a confirm key); a row that is absent, cannot be read or is
 *  malformed `unmeasured`, as the door answers `state-unmeasurable` for it; a stored choice that is not the change's `from`
 *  (`null`, the document's default, read by `documentValue`) `moved`; the stored choice again `unchanged`; else the write. The
 *  door's sign-in, listing, marker and confirm refusals are asked over the facts the act measures
 *  (`decideCollectLaneBody`, `collectLaneSignInRefusal` and `decideCollectLanePost`). */
export type CollectLaneSettingWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly choice: CollectLaneChoice };

export function decideCollectLaneSettingWrite(from: unknown, to: unknown, live: CollectLaneRowRead): CollectLaneSettingWriteDecision {
  const b = decideCollectLaneBody({ choice: to });
  if (!b.ok) return { kind: 'refused', word: 'bad-request', detail: b.detail };
  const m = measureCollectLaneRow(live);
  if (m.kind !== 'seed' && m.kind !== 'row') {
    return { kind: 'unmeasured', why: m.kind === 'malformed' ? `the collector's settings row holds a value this build cannot read (${m.field})`
      : m.kind === 'unreadable' ? "the collector's settings row cannot be read" : "the collector's settings row is missing" };
  }
  const was = documentValue(COLLECT_LANE_ENTRY, from);
  if (was !== m.row.choice) return { kind: 'moved', detail: `the setting is ${collectBoundedWords(m.row.choice, COLLECT_LANE_WORD_MAX)} now` };
  return b.request.choice === m.row.choice ? { kind: 'unchanged' } : { kind: 'write', choice: b.request.choice };
}
