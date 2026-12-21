// L3 adapter, context C3 (Session Conversation): the Overlord's expected surface with its own lists READ FROM THE STORE (Overlord
// own lists W3, the reader switch; spec 2026-12-14-overlord-own-lists-capture-design.md sections 4.3 and 8). `sandboxCheck.ts`'s
// `expectedSurfaceOf` is pure and takes the lists as an argument; this is the one place that fetches them, so every caller that
// needs the Overlord's expected surface builds it here and none reads the table or a constant of its own.
//
// FAIL CLOSED. The lists are the builds the capture lane measured clean for THIS profile's digest under the current recipe
// version (`CoordStore.claudeBuildOwnLists`, `shared/ownListsLane.ts#ownListsServedOf`). With no store, or when the read throws
// (the table cannot be read), the lists are `{}`, so every build reads `unmeasured` and nothing is ever held on a guess. The
// decision of what a served row is stays in L1; this file only fetches and hands over.
import type { ClaudeCodeOwnLists } from '../../../shared/overlord-sandbox.js';
import { ownListsRecipeVersion } from '../../../shared/ownListsResult.js';
import type { CoordStore } from '../coord/store.js';
import { launchDigestOf } from './launchProfile.js';
import { expectedSurfaceOf, type ExpectedSurface } from './sandboxCheck.js';

/** The Overlord's expected surface, or null for a role without one. `override` (the settle wiring's test seam,
 *  `deps.overlordSandbox.ownLists`) is used as given, with no read; otherwise the lists are the store's for the Overlord's own
 *  launch digest and the current recipe version, and `{}` when `coord` is absent or its read throws. */
export function overlordExpectedSurface(
  coord: Pick<CoordStore, 'claudeBuildOwnLists'> | undefined, override?: ClaudeCodeOwnLists,
): ExpectedSurface | null {
  if (override !== undefined) return expectedSurfaceOf('overlord', override);
  let lists: ClaudeCodeOwnLists = {};
  if (coord !== undefined) {
    try { lists = coord.claudeBuildOwnLists(launchDigestOf('overlord'), ownListsRecipeVersion); } catch (e) {
      console.warn(`ccrc-server: the own-lists table could not be read, so every build reads unmeasured: ${e instanceof Error ? e.message : String(e)}`);
      lists = {};
    }
  }
  return expectedSurfaceOf('overlord', lists);
}
