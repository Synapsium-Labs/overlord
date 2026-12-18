import type { ChildMark, RunKind, SessionRole } from '../../shared/api.js';
import { FLEET_ROLES, type FleetRole } from '../../shared/fleetRoles.js';
import { OVERLORD_PROJECT, OVERLORD_TITLE, type DesignationRead, type PendingKind } from '../../shared/overlord-designation.js';

/** L1 policy, context C3 (Session Conversation): decides a fleet session's role from measured facts, with no
 *  I/O. The table it reads is `FLEET_ROLES` (L0); the decision order is Overlord design spec §3.3.9
 *  (`docs/superpowers/specs/2026-11-09-overlord-design.md`), Table 3.3.9a plus its typed undecided answers.
 *  An unmeasured fact is never read as `no`: it yields an undecided reading naming the two roles it cannot
 *  tell apart. It also decides, from the same designation fact, which of the Overlord's bodies the console's
 *  fleet list shows (`fleetListed`, Overlord wave 392). */
export type RoleFactWord = 'yes' | 'no' | 'unmeasured';

export interface RoleFacts {
  /** §3.1: the designation naming this session. No reader before W1, so callers pass 'none'. */
  readonly designation: 'none' | 'pending' | 'live';
  /** §9.5: a row the audit lane wrote for this session. No lane before its wave: false. */
  readonly auditBody: boolean;
  /** §9.5: a row the replay lane wrote for this session. No lane before its wave: false. */
  readonly replayBody: boolean;
  /** W2r: a row the research lane wrote for this session. No lane before its PR (the spawn route), so false. Tested before
   *  the child mark: a research child carries one, and its role is the researcher's whatever that mark says. */
  readonly researchBody: boolean;
  readonly child: ChildMark;
  /** The kind of the run `child.runId` names; 'unmeasured' when not read. Read only when child.kind is 'child'. */
  readonly childRunKind: RunKind | 'unmeasured';
  /** `claimedBy` on a run that is not terminal (`openCoordinatorIds`' question). */
  readonly claimsOpenRun: RoleFactWord;
  /** Declared coordinator intent on the current incarnation (`deriveCoordinatorIntentByParent`'s question). */
  readonly declaredIntent: RoleFactWord;
}

export const ROLE_AMBIGUITIES = {
  'worker-or-reviewer': ['worker', 'reviewer'],
  'coordinator-or-plain': ['coordinator', 'plain'],
} as const satisfies Record<string, readonly FleetRole[]>;

export type RoleAmbiguity = keyof typeof ROLE_AMBIGUITIES;

export type RoleReading =
  | { readonly kind: 'role'; readonly role: FleetRole }
  | { readonly kind: 'undecided'; readonly between: RoleAmbiguity };

const is = (role: FleetRole): RoleReading => ({ kind: 'role', role });
const between = (a: RoleAmbiguity): RoleReading => ({ kind: 'undecided', between: a });

export function roleOf(f: RoleFacts): RoleReading {
  if (f.designation === 'pending' || f.designation === 'live') return is('overlord');
  if (f.auditBody) return is('auditor');
  if (f.replayBody) return is('replay');
  if (f.researchBody) return is('researcher');
  if (f.child.kind === 'unreadable') return between('worker-or-reviewer');
  if (f.child.kind === 'child') {
    if (f.childRunKind === 'work') return is('worker');
    if (f.childRunKind === 'review') return is('reviewer');
    return between('worker-or-reviewer');
  }
  if (f.claimsOpenRun === 'yes' || f.declaredIntent === 'yes') return is('coordinator');
  if (f.claimsOpenRun === 'no' && f.declaredIntent === 'no') return is('plain');
  return between('coordinator-or-plain');
}

/** The view: the role's `sessionRole` column; an undecided reading reads its first member's (all members agree). */
export function sessionRoleOfReading(r: RoleReading): SessionRole {
  const role = r.kind === 'role' ? r.role : ROLE_AMBIGUITIES[r.between][0];
  return FLEET_ROLES[role].sessionRole;
}

/** What the fleet frame measures for the role: the `.child` axis, and the designation `sessionRoleOf`'s caller passes
 *  (Overlord wave 392; `none` here). The lanes have no reader before their waves; claim and intent are not read on this
 *  path, so they are 'unmeasured'. */
export const ROLE_FACTS_CHILD_AXIS: Omit<RoleFacts, 'child'> = {
  designation: 'none', auditBody: false, replayBody: false, researchBody: false,
  childRunKind: 'unmeasured', claimsOpenRun: 'unmeasured', declaredIntent: 'unmeasured',
};

/** THE ONE DERIVATION of the wire's role, from the registry's reading of `.child` and the row's place in the
 *  designation (`designationFactOf`; Overlord wave 392): the `SessionRole` column of `roleOf` over the child axis
 *  (`ROLE_FACTS_CHILD_AXIS`) with that place. The bound and the pending body read `overlord` (`FLEET_ROLES.overlord`'s
 *  column), whatever their `.child`, as `roleOf` decides; with no place given (`none`, the default, which the stall watch's
 *  coordinator test reads) only the child axis decides, as before. `none` reads undecided
 *  coordinator-or-plain, whose view is `coordinator`; `child` (its run kind not measured here) and `unreadable` read
 *  undecided worker-or-reviewer, whose view is `child`. `unreadable` is a child: the marker file exists, which is
 *  what the start card (`session-hook.sh`'s `_hook_role_card`) tests, so the badge
 *  and the card agree on the `.child` axis, and ONLY that axis: a session whose
 *  `.child` exists, parsed or not, is a child to both, and a dispatched child is
 *  never told, or shown, that it coordinates. The card has further silences the
 *  badge does not read: a held row (`$REG/<id>.hold`), the card-off switch, and
 *  a `resume`/`fork` start. So a held row with no `.child` shows the coordinator
 *  badge although it was never given the card; both are as spec §8 asks. */
export const sessionRoleOf = (child: ChildMark, designation: RoleFacts['designation'] = 'none'): SessionRole =>
  sessionRoleOfReading(roleOf({ ...ROLE_FACTS_CHILD_AXIS, child, designation }));

/** What a caller reads about one session, before it is assembled into `RoleFacts`. */
export interface RoleFactInputs {
  /** The registry record's child mark, as read. */
  readonly child: ChildMark;
  /** The kind of the run the child mark names. Read only when `child.kind` is 'child'. */
  readonly childRunKind: RunKind | 'unmeasured';
  /** The ids that claim a run that is not terminal (`openCoordinatorIds`), or 'unmeasured'. */
  readonly openCoordinators: ReadonlySet<string> | 'unmeasured';
  /** Declared coordinator intent on the current incarnation, or 'unmeasured'. */
  readonly intentDeclared: boolean | 'unmeasured';
  /** The designation as the caller read it this pass (`designationFactFrom`). */
  readonly designation: DesignationFact;
}

/** The designation as one caller read it this pass: no row, or the ids it binds, and the ids it still owes a stop
 *  (`DesignationView.stopsOwed`; Overlord wave 397, which `fleetListed` reads). An unmeasured read never reaches
 *  here: the caller fails closed first (plan 2026-11-14 w1-designation Task 3, "What an unmeasured designation does"). */
export type DesignationFact = { readonly kind: 'none' }
  | { readonly kind: 'row'; readonly live: string | null; readonly pending: string | null;
      readonly pendingKind: PendingKind | null; readonly term: number; readonly stopsOwed: readonly string[] };

/** `pending` when the id is the pending attempt, `live` when it is the binding, `none` otherwise. */
export function designationFactOf(sessionId: string, d: DesignationFact): RoleFacts['designation'] {
  if (d.kind === 'none') return 'none';
  if (d.pending === sessionId) return 'pending';
  if (d.live === sessionId) return 'live';
  return 'none';
}

/** The Overlord's identity word: the generation identity `identityOf` answers for its body, the setter of the role's timers
 *  and the recipient of their mail (Overlord W1, the Overlord's timers). One spelling: a reserved id, never a session's. */
export const OVERLORD_IDENTITY = 'overlord';

/** X5: the generation identity of a session. `overlord` for the live bound id, and for the pending id of a
 *  `designate` attempt; the session id for everything else, a rebind's pending body included. */
export function identityOf(sessionId: string, d: DesignationFact): string {
  if (d.kind === 'none') return sessionId;
  if (d.live === sessionId) return OVERLORD_IDENTITY;
  if (d.pending === sessionId && d.pendingKind === 'designate') return OVERLORD_IDENTITY;
  return sessionId;
}

/** The one narrowing of a `DesignationRead` to what the deciders read; `'unmeasured'` is the caller's to fail closed on. */
export function designationFactFrom(r: DesignationRead): DesignationFact | 'unmeasured' {
  if (r.kind === 'unmeasured') return 'unmeasured';
  const row = r.row;
  if (r.kind === 'not-designated' && row === null) return { kind: 'none' };
  return {
    kind: 'row', live: r.kind === 'designated' ? r.sessionId : null,
    pending: row?.pending?.sessionId ?? null, pendingKind: row?.pending?.kind ?? null,
    term: r.kind === 'designated' ? r.term : row?.term ?? 0, stopsOwed: row?.stopsOwed ?? [],
  };
}

/** A body some Overlord start created, as its create made it: a workspace of `OVERLORD_PROJECT` titled `OVERLORD_TITLE`
 *  (`server/src/coord/overlordBody.ts`, `ws-add` with that title). A renamed body, or the project's main checkout, is not one.
 *  D-9849: nothing durable lists every attempt's id (the row keeps the last attempt, the sequence is pruned), so the body is
 *  told by what its create wrote. */
function isOverlordBodyRow(r: { readonly project: string; readonly workspace: string | null; readonly title: string | null }): boolean {
  return r.project === OVERLORD_PROJECT && r.workspace !== null && r.title === OVERLORD_TITLE;
}

/** Overlord wave 392 (`overlord-failed-start-leftovers`): the rows the console's fleet list shows, in the order given. An
 *  Overlord body is listed only while the designation binds it or waits on it (`designationFactOf` names its place), or
 *  still owes it a stop (`stopsOwed`: a stop that failed, or a create whose answer was not read, may leave it running;
 *  Overlord wave 397), so a start that never went live, a retired attempt and a body a rebind replaced (D-9848) leave no row
 *  once their stop is done, and the Overlord's body appears once (twice only while a rebind's new body waits beside the bound
 *  one, and beside any body still owed a stop). Every other row is listed as it is. A designation
 *  this read could not narrow (`unmeasured`), or no row at all, hides nothing: a row is never hidden on a guess. The list is
 *  the console's view only: the server's own lanes read the whole assembly. */
export function fleetListed<R extends { readonly id: string; readonly project: string; readonly workspace: string | null;
  readonly title: string | null }>(rows: readonly R[], d: DesignationFact | 'unmeasured'): R[] {
  if (d === 'unmeasured' || d.kind === 'none') return [...rows];
  const owed = d.stopsOwed;
  return rows.filter((r) => !isOverlordBodyRow(r) || designationFactOf(r.id, d) !== 'none' || owed.includes(r.id));
}

const word = (v: boolean | 'unmeasured'): RoleFactWord => (v === 'unmeasured' ? 'unmeasured' : v ? 'yes' : 'no');

/** THE ONE DECIDER of "this session claims an open run" (`RoleFacts.claimsOpenRun`): its id among the open claimants
 *  (`openCoordinatorIds`), or 'unmeasured' when they could not be read, never `no`. `roleFactsOf` and the linking suggest
 *  gate (`suggesterVerdict`, D-8808, review 2997 A4) both decide it here, so the role and the gate cannot disagree. Pure. */
export function claimsOpenRunOf(sessionId: string, openCoordinators: ReadonlySet<string> | 'unmeasured'): RoleFactWord {
  return openCoordinators === 'unmeasured' ? 'unmeasured' : word(openCoordinators.has(sessionId));
}

/** THE ONE ASSEMBLY of a session's `RoleFacts` (Overlord W1a, renewal deciders Task 0): every lane that asks `roleOf`
 *  about a session builds its facts here. Pure. `auditBody`, `replayBody` and `researchBody` are fixed (false) until their waves bring readers; an unmeasured input stays unmeasured, never `no`. */
export function roleFactsOf(sessionId: string, i: RoleFactInputs): RoleFacts {
  return {
    designation: designationFactOf(sessionId, i.designation), auditBody: false, replayBody: false, researchBody: false,
    child: i.child,
    childRunKind: i.child.kind === 'child' ? i.childRunKind : 'unmeasured',
    claimsOpenRun: claimsOpenRunOf(sessionId, i.openCoordinators),
    declaredIntent: word(i.intentDeclared),
  };
}
