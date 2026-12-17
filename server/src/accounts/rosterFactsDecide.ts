// The account doors' deciders (settings plan 2026-12-13, wave S4, Task 2). L1, context C1: pure, no I/O. Lifted out of
// `POST /api/accounts/:id/set` (`routes.ts#registerAccountWriteRoutes`) so the door and the settings writers
// (`settingWriters.ts#accountSettingWriters`) decide with one rule: the set door's body check.
import { isLaneIdentity } from '../../../shared/accounts.js';
import { ORG_CLEAR_WORD, orgLabelVerdict } from '../../../shared/roster.js';
import { FABLE_BILLINGS, type FableBilling, type RosterFactsChange } from '../../../shared/rosterFacts.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';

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

// ── the settings writers' decisions ────────────────────────────────────────────────────────────────────────────────

/** The catalogue entries the account writers write: their paths and defaults, read by `documentValue`. */
export const ACCOUNT_ENABLED_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'accounts.<id>.enabled')!;
export const ACCOUNT_COSTLIEST_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'accounts.<id>.costliestClassIncluded')!;

/** What the writers' decisions answer, for one change: the door's refusal, unchanged; a live state that could not be measured
 *  `unmeasured`; a live state that is not the change's `from` (`null`, the document's default, read by `documentValue`) `moved`;
 *  the live state again `unchanged`; else the write. The skew gate and the verb's own refusals are the act's. */
export type AccountWriteDecision<W> =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly write: W };

/** An account's kill switch as the registry reads it now: on, off, or not measured (the registry did not list). */
export type AccountEnabledNow = 'on' | 'off' | 'unmeasured';

/** The switch's value: an account is on or off, so `to` must be a boolean, else `bad-request`. */
export function decideAccountEnabledBody(to: unknown): { readonly ok: true; readonly enable: boolean } | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string } {
  return typeof to === 'boolean' ? { ok: true, enable: to }
    : { ok: false, word: 'bad-request', detail: 'an account is on or off: the value is true or false' };
}

/** The switch's decision: the value's shape, then the moved check against the live state. */
export function decideAccountEnabledWrite(from: unknown, to: unknown, live: AccountEnabledNow): AccountWriteDecision<{ readonly enable: boolean }> {
  const b = decideAccountEnabledBody(to);
  if (!b.ok) return { kind: 'refused', word: b.word, detail: b.detail };
  if (live === 'unmeasured') return { kind: 'unmeasured', why: 'the registry could not be listed, so the account\'s kill switch is not measured' };
  const now = live === 'on';
  const was = documentValue(ACCOUNT_ENABLED_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the account is ${live} now` };
  return b.enable === now ? { kind: 'unchanged' } : { kind: 'write', write: { enable: b.enable } };
}

/** The costliest class's change as the set door's body (its check is `decideRosterFactsSet`, reused, never re-spelled), or the
 *  refusal for a value that is not a boolean. */
export function decideCostliestBody(to: unknown): { readonly ok: true; readonly body: { readonly fableBilling: FableBilling } } | { readonly ok: false; readonly detail: string } {
  if (typeof to !== 'boolean') return { ok: false, detail: 'the costliest class is included or not: the value is true or false' };
  return { ok: true, body: { fableBilling: fableBillingOf(to) } };
}

/** The costliest class's decision over the roster's own fact (`null` for a fact nobody set, which reads as the entry's default):
 *  the body refusal, then the moved check, then the write's fields. */
export function decideCostliestWrite(
  from: unknown, to: unknown, live: FableBilling | null,
): AccountWriteDecision<{ readonly fields: Readonly<Record<string, string>> }> {
  const b = decideCostliestBody(to);
  if (!b.ok) return { kind: 'refused', word: 'bad-request', detail: b.detail };
  const d = decideRosterFactsSet(b.body);
  if (!d.ok) return { kind: 'refused', word: 'bad-request', detail: d.word };
  const now = documentValue(ACCOUNT_COSTLIEST_ENTRY, costliestClassOf(live));
  const was = documentValue(ACCOUNT_COSTLIEST_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the class is ${now ? 'included' : 'not included'} now` };
  return to === now ? { kind: 'unchanged' } : { kind: 'write', write: { fields: d.fields } };
}
