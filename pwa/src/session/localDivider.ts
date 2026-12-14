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
