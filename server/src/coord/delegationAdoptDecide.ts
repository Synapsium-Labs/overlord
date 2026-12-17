// "Keep finished delegated worktrees", the door's decider (settings plan 2026-12-13, wave S3, Task 2; D-8112, D-8113). L1, context C5
// (the owner `shared/switches.ts` names for the delegation adoption marker): pure. Lifted out of
// `POST /api/coord/delegation-adopt` so the door and the settings writer (`coordSettingActs.ts#coordSettingWriters`) decide with
// one rule: the body's shape, the sign-in refusal (`delegation-adopt-switch.ts#delegationAdoptSignInRefusal`, reused), the caps
// refusal read off the door's view, and what a write does with one change.
import type { MarkerState } from '../../../shared/api.js';
import type { DelegationAdoptOnRefusal, DelegationAdoptRequest, DelegationAdoptView } from '../../../shared/delegation-adopt.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import { delegationAdoptSignInRefusal } from './delegation-adopt-switch.js';

/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. Found by its path, not
 *  by the marker's constant: the marker's name has a closed set of holders, none of which may reach a write
 *  (`single-definition/switches-history.test.ts`), and this file needs only the entry. */
export const DELEGATION_ADOPT_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'retiring.automation.delegationAdopt')!;

export type DelegationAdoptDecision =
  | { readonly ok: true; readonly request: DelegationAdoptRequest }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{on: boolean}` and nothing else, or `bad-request`. */
export function decideDelegationAdopt(body: unknown): DelegationAdoptDecision {
  const b = body as { [K in keyof DelegationAdoptRequest]?: unknown } | null | undefined;
  if (typeof b !== 'object' || b === null || Object.keys(b).join() !== 'on' || typeof b.on !== 'boolean') {
    return { ok: false, word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' };
  }
  return { ok: true, request: { on: b.on } };
}

/** The door's sign-in refusal, asked before any I/O: `on` from a caller that is not a signed-in operator is
 *  `sign-in-unarmed`; `off` never is. */
export function decideDelegationAdoptSignIn(on: boolean, signedIn: boolean):
  { readonly word: 'sign-in-unarmed'; readonly detail: string } | null {
  const unsigned = delegationAdoptSignInRefusal(on, signedIn);
  return unsigned === null ? null : { word: unsigned, detail: 'turning adoption on needs a signed-in operator' };
}

/** The door's refusal by the fleet box's capabilities, read off the view it measured (`refused` is the rule's answer for the
 *  caller's own sign-in, which the sign-in refusal above has already settled): the rule's word and the caps it read. */
export function decideDelegationAdoptCaps(view: Pick<DelegationAdoptView, 'refused' | 'caps'>, on: boolean):
  { readonly word: DelegationAdoptOnRefusal; readonly detail: string } | null {
  const refusal = view.refused[on ? 'on' : 'off'];
  return refusal === null ? null : { word: refusal, detail: `the fleet box's ccd caps: switch ${view.caps.verb}, check ${view.caps.audit}` };
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's body refusal, unchanged; a
 *  marker that could not be measured `unmeasured`; a live marker that is not the change's `from` (`null`, the document's default,
 *  read by `documentValue`) `moved`; the live state again `unchanged`; else the write. The sign-in and caps refusals are the
 *  writer's check, over the view it measures. */
export type DelegationAdoptWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly on: boolean };

export function decideDelegationAdoptWrite(from: unknown, to: unknown, state: MarkerState): DelegationAdoptWriteDecision {
  const d = decideDelegationAdopt({ on: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  if (state === 'unmeasurable') return { kind: 'unmeasured', why: 'the registry could not be listed, so the keep marker is not measured' };
  const now = state === 'set';
  const was = documentValue(DELEGATION_ADOPT_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return d.request.on === now ? { kind: 'unchanged' } : { kind: 'write', on: d.request.on };
}

/** The record-only feed row's body for a write, or `null` when the marker did not move (no row is written). */
export function delegationAdoptFeedLine(before: MarkerState, after: MarkerState, actor: string): string | null {
  return before === after ? null : `keeping finished delegated worktrees: ${before} -> ${after}; by ${actor}`;
}
