// The linking door's act and its settings writer (settings plan 2026-12-13, wave S4, Task 2): the operator's write
// (`POST /api/projects/:project/linking`) and the setting `projects.<name>.treatAsPublic`. L4, context C4, beside the
// deciders it calls (`policy.ts`: `parseLinkingWrite`, `overridePrivatePublicVerdict`, `workspaceAfterWrite`,
// `decideTreatAsPublicWrite`). The act is lifted out of the route in `routes.ts` as it was, so the door and Apply write with one
// sequence; this file decides nothing a decider can.
import type { ProjectLinkingWire } from '../../../shared/api.js';
import { measuredTeamRoutes } from '../linear/route.js';
import type { LinearStoreRead } from '../linear/store.js';
import type { CoordStore } from '../coord/store.js';
import {
  measuredPairRoute, overridePrivatePublicVerdict, workspaceAfterWrite, writeReadsStore, type TreatAsPublicDecision,
} from './policy.js';
import type { LinkingWriteBody } from '../../../shared/linking.js';

/** What the linking write reads and writes: the store, and the Linear store read a workspace decision may need (absent: read as
 *  unreadable, so a write naming a workspace answers `unavailable`). */
export interface LinkingActDeps {
  readonly coord: Pick<CoordStore, 'linkingOf' | 'setLinking'>;
  readonly readLinearStore?: () => Promise<LinearStoreRead>;
}

/** The words an act's refusal can carry: the private-public verdict's, the workspace decision's, and `write-failed`. */
export type LinkingApplyRefusal = 'override-private-public' | 'team-unknown' | 'team-ambiguous' | 'unavailable' | 'write-failed';

export type LinkingApply =
  | { readonly ok: true; readonly linking: ProjectLinkingWire }
  | { readonly ok: false; readonly error: LinkingApplyRefusal; readonly detail?: string };

/** What the writer's guard found on the row the write was about to replace: `moved`, `unchanged` or a refusal. */
export type LinkingStop = Exclude<TreatAsPublicDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked on the act's own read of the row (`before`) immediately before the workspace decision and the write: a
 *  stop, or `null` to go on. For a body that reads no Linear store the act has no `await` between that read and `setLinking`. */
export type LinkingGuard = (before: ProjectLinkingWire) => LinkingStop | null;

export type LinkingApplyGuarded = LinkingApply | { readonly ok: false; readonly guarded: LinkingStop };

/** Who and when, read at the write itself, as the route reads them (`opts.by(req)`, `now()`): a throw from either is the act's
 *  `write-failed`, as it was inside the route's `try`. */
export type LinkingStamp = () => { readonly by: string; readonly at: number };

/** `POST /api/projects/:project/linking`'s write, over a body `parseLinkingWrite` let through and a store the caller has checked:
 *  the row before; `private` on a repository last measured public refused (`override-private-public`; a stored `private` is not
 *  re-refused); D-8808's workspace stored beside the key, decided once (`workspaceAfterWrite`) from the Linear store read when the
 *  decision needs it (`writeReadsStore`; a store not read, or a slot the answer depends on that cannot be read, answers
 *  `unavailable`, never stored as none); `setLinking`; and the row read back, so the 200 is MEASURED, not echoed. Anything thrown
 *  is `write-failed` with its message. The settings writer passes a `guard`, asked on the `before` read first. */
export function applyLinkingWrite(deps: LinkingActDeps, project: string, write: LinkingWriteBody, stamp: LinkingStamp): Promise<LinkingApply>;
export function applyLinkingWrite(
  deps: LinkingActDeps, project: string, write: LinkingWriteBody, stamp: LinkingStamp, guard: LinkingGuard,
): Promise<LinkingApplyGuarded>;
export async function applyLinkingWrite(
  deps: LinkingActDeps, project: string, write: LinkingWriteBody, stamp: LinkingStamp, guard?: LinkingGuard,
): Promise<LinkingApplyGuarded> {
  const coord = deps.coord;
  try {
    // `private` on a repository ccrc last read as public is refused: it would turn the id-writing acts on there.
    // A stored `private` is not re-refused (saving the key re-sends it); `linkingMode` already reads such a row as public.
    const before = coord.linkingOf(project);
    const stop = guard === undefined ? null : guard(before);
    if (stop !== null) return { ok: false, guarded: stop };
    const refusal = overridePrivatePublicVerdict(before, write);
    if (refusal !== null) return { ok: false, error: refusal };
    // D-8808: the workspace stored beside the key, decided once (`workspaceAfterWrite`), from the Linear store read when the
    // decision needs it (`writeReadsStore`); a store not read, or a slot the answer depends on that cannot be read, answers
    // `unmeasured` (`measuredPairRoute`), so the write is `unavailable`, never stored as none.
    const prior = { teamKey: before.teamKey, workspace: before.teamWorkspace ?? null };
    let store: LinearStoreRead | null = null;
    if (writeReadsStore(prior, write) && deps.readLinearStore !== undefined) {
      try { store = await deps.readLinearStore(); } catch { store = null; }
    }
    const decided = workspaceAfterWrite({
      before: prior, written: write, route: measuredPairRoute(store === null ? null : measuredTeamRoutes(store)),
    });
    if (!decided.ok) return { ok: false, error: decided.error };
    const { by, at } = stamp();
    coord.setLinking(project, { ...write, workspace: decided.workspace }, by, at);
    return { ok: true, linking: coord.linkingOf(project) };
  } catch (err) {
    return { ok: false, error: 'write-failed', detail: err instanceof Error ? err.message : String(err) };
  }
}
