// The local-divider predicate, read by the session store and the chat items.
// The minting (`localDivider`, its counter and its clock) stays in the store.
import type { ChatEvent } from '../../../shared/api';

/** A divider `stores/session.ts` minted, stamped with the PHONE's clock — never a
 *  transcript time. Exported so every reader of event time skips it the same
 *  way (`stores/session.ts#newestTranscriptTs`, the quiet-gap divider in `ChatList`). */
export const isLocalDivider = (e: ChatEvent): boolean =>
  e.kind === 'system' && e.uuid.startsWith('local-');

/** The boundary a `rotated` frame leaves between the kept conversation above and the new one below (Overlord wave 375).
 *  Inside the `local-` namespace, so `isLocalDivider` holds for it. */
export const ROTATION_PREFIX = 'local-rotated-';

/** The boundary a `renewed` older page draws when there is no rotation row to reuse (a fresh open: the page is the
 *  session's earlier conversation, and the rows below it are the conversation that followed). */
export const BOUNDARY_PREFIX = 'local-boundary-';

export const isRotationRow = (e: ChatEvent): boolean => e.kind === 'system' && e.uuid.startsWith(ROTATION_PREFIX);

export const isBoundaryRow = (e: ChatEvent): boolean => e.kind === 'system' && e.uuid.startsWith(BOUNDARY_PREFIX);

/** A rotation or boundary row's id names the conversation ABOVE it (review round 2 of wave 375, F1): `<prefix><seq>.<uuid>`,
 *  so a `renewed` page spends only the row that names its own conversation. With none on screen the id names nothing. */
export const boundaryRowId = (prefix: string, seq: number, above: string | null): string =>
  above === null || above === '' ? `${prefix}${seq}` : `${prefix}${seq}.${above}`;

/** The conversation a rotation or boundary row names above it, or null (another row, or one that names none). */
export const conversationAboveOf = (e: ChatEvent): string | null => {
  if (e.kind !== 'system' || (!isRotationRow(e) && !isBoundaryRow(e))) return null;
  const at = e.uuid.indexOf('.');
  return at < 0 ? null : e.uuid.slice(at + 1);
};
