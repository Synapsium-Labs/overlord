// The update intent's body decider (update-management W2, design 2026-09-20 §12; moved here from `update/routes.ts` by settings plan
// 2026-12-13, wave S3, Task 2, unchanged, so the door and `updateIntentSetting.ts` import one decider with no import cycle). L1,
// context C7 (`update/**`): pure. `routes.ts` re-exports the body's three names, so its importers read them where they always did.
// The settings writers' write decision for the four fleet fields, `decideUpdateIntentWrite`, sits beside it (S3 fix round 1).
import { isAutoMode, isNotifyMode, isUpdateChannel } from '../../../shared/api.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import type { UpdateIntentPatch, UpdateIntentRow } from '../coord/store.js';
import { isIngestibleReleaseTag } from './resolve.js';

export const INTENT_BODY_KEYS = ['scope', 'channel', 'pinnedTag', 'auto', 'notify'] as const;

export type ParsedIntentBody =
  | { ok: true; scope: string; patch: UpdateIntentPatch }
  | { ok: false; error: 'bad-tag' | 'bad-request'; field: string };

/** The intent body, through the one guard per field. A string `pinnedTag` off
 *  the tag shape is `bad-tag` (§12's own answer for it); every other malformed
 *  input — an unknown key, a non-string scope, a value outside its vocabulary,
 *  a body that is not an object — is `bad-request` naming the field. An EMPTY
 *  patch is not refused here: `setIntent` refuses it, and one refusal is enough.
 *
 *  F11 EXTENSION (fix round 1, D-3216, coordinator's ruling on mail 2210):
 *  this route accepts a `pinnedTag` whether or not it is already a catalogue
 *  row — nothing here or in `setIntent` checks catalogue membership, so the
 *  catalogue's own ingress bound does NOT cover a pin. `isIngestibleReleaseTag`
 *  (imported from `resolve.ts`, never a second copy) is applied here too, so
 *  `v0.0.010` is refused `bad-tag` before it ever reaches the store, the same
 *  way it is skipped at the catalogue's own element parse. */
export function parseIntentBody(body: unknown): ParsedIntentBody {
  const bad = (field: string): ParsedIntentBody => ({ ok: false, error: 'bad-request', field });
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return bad('body');
  const o = body as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (!(INTENT_BODY_KEYS as readonly string[]).includes(k)) return bad(k);
  }
  const scope = o.scope;
  if (typeof scope !== 'string' || scope === '') return bad('scope');
  const patch: UpdateIntentPatch = {};
  if ('channel' in o) {
    const channel = o.channel;
    if (!isUpdateChannel(channel)) return bad('channel');
    patch.channel = channel;
  }
  if ('pinnedTag' in o) {
    const pinnedTag = o.pinnedTag;
    if (pinnedTag === null) patch.pinnedTag = null;
    else if (typeof pinnedTag !== 'string') return bad('pinnedTag');
    // Fix round 1, review round 2 (minor): `isIngestibleReleaseTag` calls
    // `isReleaseTag` itself, so checking both here was redundant.
    else if (!isIngestibleReleaseTag(pinnedTag)) {
      return { ok: false, error: 'bad-tag', field: 'pinnedTag' };
    } else patch.pinnedTag = pinnedTag;
  }
  if ('auto' in o) {
    const auto = o.auto;
    if (!isAutoMode(auto)) return bad('auto');
    patch.auto = auto;
  }
  if ('notify' in o) {
    const notify = o.notify;
    if (!isNotifyMode(notify)) return bad('notify');
    patch.notify = notify;
  }
  return { ok: true, scope, patch };
}

// ── the settings writers' write decision (settings S3 fix round 1, review 6231 F1) ─────────────────────────────────

/** The four fleet-scope fields the settings file writes, each named by its catalogue path `fleet.update.<field>`. */
export const UPDATE_INTENT_FIELDS = ['channel', 'auto', 'notify', 'pinnedTag'] as const;
export type UpdateIntentField = (typeof UPDATE_INTENT_FIELDS)[number];

const ENTRY_OF: ReadonlyMap<UpdateIntentField, SettingEntry> = new Map(UPDATE_INTENT_FIELDS.map((f) => {
  const entry = SETTINGS_CATALOGUE.find((e) => e.path === `fleet.update.${f}`);
  if (entry === undefined) throw new Error(`settings catalogue has no fleet.update.${f}`);
  return [f, entry] as const;
}));

/** One field's catalogue entry. */
export function updateIntentEntry(field: UpdateIntentField): SettingEntry {
  return ENTRY_OF.get(field)!;
}

/** One field's live value as the settings document reads it, from the fleet row (a missing row is the entry's default). */
export function updateIntentLiveOf(field: UpdateIntentField, row: UpdateIntentRow | undefined): unknown {
  return documentValue(updateIntentEntry(field), row === undefined ? null : row[field]);
}

/** The moved check: `null` when the change's `from` is still the live value, else the detail `moved` carries. The decision
 *  asks it, and the act asks it again, synchronously, right before `setIntent`, after its inventory await. */
export function updateIntentMoved(field: UpdateIntentField, from: unknown, row: UpdateIntentRow | undefined): string | null {
  const live = updateIntentLiveOf(field, row);
  return documentValue(updateIntentEntry(field), from) !== live ? `the setting is ${String(live)} now` : null;
}

export type UpdateIntentWriteDecision =
  | { readonly kind: 'refused'; readonly word: string; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly scope: string; readonly patch: UpdateIntentPatch };

/** A settings writer's write decision for one fleet field, from the change (`to` is `undefined` for a clear, which the body
 *  refuses) and the fleet row it read: the body through `parseIntentBody`; a stored channel this build cannot name is
 *  `unmeasured`; a live value that is not the change's `from` is `moved`; the live value again `unchanged`; else `write`. */
export function decideUpdateIntentWrite(
  field: UpdateIntentField, from: unknown, to: unknown, row: UpdateIntentRow | undefined,
): UpdateIntentWriteDecision {
  const p = parseIntentBody({ scope: '*', [field]: to });
  if (!p.ok) return { kind: 'refused', word: p.error, detail: `field ${p.field}` };
  if (field === 'channel' && row !== undefined && row.channel === null) {
    return { kind: 'unmeasured', why: 'the stored channel is not one this build can name' };
  }
  const moved = updateIntentMoved(field, from, row);
  if (moved !== null) return { kind: 'moved', detail: moved };
  if (to === updateIntentLiveOf(field, row)) return { kind: 'unchanged' };
  return { kind: 'write', scope: p.scope, patch: p.patch };
}
