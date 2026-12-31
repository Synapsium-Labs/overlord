// L1, context C3 (Session Conversation): what a line that renewal types was planned for, and whether that still stands (#6002). Pure.
//
// A planned line waits: behind other acts, for its session's queue, for looks at the pane, for the box to show it. Meanwhile the
// generation can end or move on, the session can be started anew, renewal can be switched off (and on again), the Overlord can be
// designated anew, and the card the line asks for can be read. So every line carries what it was planned for (`PlannedFor`, taken
// where it is planned), and it is asked again at queue entry, right before its first key and right before every Enter
// (`inject/send.ts`'s `stillMeant`). Changed or not read: it stops, it is never tried again and never aimed at what came after.
//
// THE RAW ROWS ARE ASKED, not only the generation's row: a start and a card read are stored when they are reported, and the row
// follows them a lane pass later.
import type { GenerationState } from '../../../shared/continuity.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import type { DesignationRead } from '../../../shared/overlord-designation.js';

/** What a line or a restart was planned for, as the pass read it. `scopeMark`: the count of the switch's changes, null when it was
 *  not read. `designation`: `designationMarkOf`'s word. */
export interface PlannedFor {
  readonly identity: string; readonly term: number; readonly rowIncarnation: string | null;
  readonly state: GenerationState; readonly probeRounds: number;
  readonly scopeMark: number | null;
  readonly designation: string;
}

/** The generation's fields a target is made of. */
export interface TargetRow {
  readonly identity: string; readonly sessionId: string; readonly term: number; readonly rowIncarnation: string | null; readonly startId: number;
  readonly state: GenerationState; readonly probeRounds: number;
}

/** A designation that could not be read: it equals nothing, itself included. */
export const DESIGNATION_UNREAD = 'unread';
/** Who the Overlord is designated to be, in one word to compare: the session, its conversation and the term. Only the Overlord's lines
 *  ask it; every other role's word is always the same. */
export function designationMarkOf(role: FleetRole, read: DesignationRead): string {
  if (role !== 'overlord') return 'not-asked';
  if (read.kind === 'unmeasured') return DESIGNATION_UNREAD;
  if (read.kind === 'designated') return `designated:${read.sessionId}:${read.row.bound?.generation ?? ''}:${read.term}`;
  return `pending:${read.row?.pending?.sessionId ?? ''}:${read.row?.term ?? ''}`;
}

export const plannedFor = (g: TargetRow & { readonly role: FleetRole }, scope: { readonly ok: true; readonly mark: number } | { readonly ok: false }, designation: DesignationRead): PlannedFor => ({
  identity: g.identity, term: g.term, rowIncarnation: g.rowIncarnation, state: g.state, probeRounds: g.probeRounds,
  scopeMark: scope.ok ? scope.mark : null, designation: designationMarkOf(g.role, designation),
});
