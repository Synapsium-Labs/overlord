// The account doors' deciders (settings plan 2026-12-13, wave S4, Task 2). L1, context C1: pure, no I/O. Lifted out of
// `POST /api/accounts/:id/set` (`routes.ts#registerAccountWriteRoutes`) so the door and the settings writers
// (`settingWriters.ts#accountSettingWriters`) decide with one rule: the set door's body check.
import { isLaneIdentity } from '../../../shared/accounts.js';
import { ORG_CLEAR_WORD, orgLabelVerdict } from '../../../shared/roster.js';
import { FABLE_BILLINGS, type FableBilling, type RosterFactsChange } from '../../../shared/rosterFacts.js';

/** Whether `b` names only `allowed` keys. A key a later wave owns (`limit`, `models`, …) is a bad request here. */
export const onlyKeys = (b: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(b).every((k) => allowed.includes(k));

/** Whether `v` is one of the closed vocabulary's words. */
export const oneOf = <T extends string>(set: readonly T[], v: unknown): v is T => typeof v === 'string' && (set as readonly string[]).includes(v);

/** The costliest class's setting as the roster's fact reads it: `included` is true, `credits` false, and a fact nobody set
 *  (`null`) is `null`, never folded into either (the setting's default is `documentValue`'s to apply). The ONE reading. */
export const costliestClassOf = (billing: FableBilling | null): boolean | null =>
  billing === null ? null : billing === 'included';

/** The costliest class's setting as the set door's `fableBilling`: true is `included`, false is `credits`. The ONE writing. */
export const fableBillingOf = (included: boolean): FableBilling => (included ? 'included' : 'credits');

/** What the set door's body check decided: the facts the body changes, the fields to run the verb with (the stated account
 *  rides stdin, apart), or the word to refuse with. The refusals are in the door's order. */
export type RosterFactsSetDecision =
  | { readonly ok: true; readonly facts: RosterFactsChange; readonly fields: Readonly<Record<string, string>>; readonly stated: string | undefined }
  | { readonly ok: false; readonly word: 'bad-request' | 'org-looks-like-an-id' | 'bad-stated' };

/** The set door's body, `{stated?, placement?, fableBilling?, continuity?, org?}` (at least one of them), or the refusal: a
 *  body that is not a plain object, a key outside the five, none of the five, a value off its grammar, `bad-request`; an
 *  organization label shaped like an organization id `org-looks-like-an-id` (account organization A3); a stated account off the
 *  lane-state file's identity grammar `bad-stated`. The step-up for a widening fact is the route's and the writer's own
 *  (`factsChangeWidens`), never decided here. */
export function decideRosterFactsSet(b: Record<string, unknown> | null): RosterFactsSetDecision {
  const facts: RosterFactsChange = {
    ...(oneOf(FABLE_BILLINGS, b?.['fableBilling']) ? { fableBilling: b?.['fableBilling'] } : {}),
    ...(b?.['continuity'] === 'on' || b?.['continuity'] === 'off' ? { continuity: b['continuity'] } : {}),
    ...(typeof b?.['org'] === 'string' ? { org: b['org'] } : {}),
  };
  const orgWord = facts.org === undefined || facts.org === ORG_CLEAR_WORD ? 'ok' : orgLabelVerdict(facts.org);
  if (b === null || !onlyKeys(b, ['stated', 'placement', 'fableBilling', 'continuity', 'org'])
      || ['stated', 'placement', 'fableBilling', 'continuity', 'org'].every((k) => b[k] === undefined)
      || (b['org'] !== undefined && (facts.org === undefined || orgWord === 'off-shape'))
      || (b['placement'] !== undefined && typeof b['placement'] !== 'string')
      || (b['fableBilling'] !== undefined && facts.fableBilling === undefined)
      || (b['continuity'] !== undefined && facts.continuity === undefined)) {
    return { ok: false, word: 'bad-request' };
  }
  // A label shaped like an organization id is refused by name, so no real id is ever stored (account organization A3).
  if (orgWord === 'looks-like-an-id') return { ok: false, word: 'org-looks-like-an-id' };
  // The stated account names a person: held to the lane-state file's identity grammar, carried on stdin, never argv.
  if (b['stated'] !== undefined && !isLaneIdentity(b['stated'])) return { ok: false, word: 'bad-stated' };
  const fields: Record<string, string> = {
    ...(typeof b['placement'] === 'string' ? { placement: b['placement'] } : {}),
    ...(facts.fableBilling !== undefined ? { fableBilling: facts.fableBilling } : {}),
    ...(facts.continuity !== undefined ? { continuity: facts.continuity } : {}),
    ...(facts.org !== undefined ? { org: facts.org } : {}),
  };
  return { ok: true, facts, fields, stated: typeof b['stated'] === 'string' ? b['stated'] : undefined };
}
