// The update intent's body decider (update-management W2, design 2026-09-20 §12; moved here from `update/routes.ts` by settings plan
// 2026-12-13, wave S3, Task 2, unchanged, so the door and `updateIntentSetting.ts` import one decider with no import cycle). L1,
// context C7 (`update/**`): pure. `routes.ts` re-exports all three names, so its importers read them where they always did.
import { isAutoMode, isNotifyMode, isUpdateChannel } from '../../../shared/api.js';
import type { UpdateIntentPatch } from '../coord/store.js';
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
