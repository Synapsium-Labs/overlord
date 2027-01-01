// L1, context C3 (Session Conversation): what a line that renewal types was planned for, and whether that still stands (#6002). Pure.
//
// A planned line waits: behind other acts, for its session's queue, for looks at the pane, for the box to show it. Meanwhile the
// generation can end or move on, the session can be started anew, renewal can be switched off (and on again), the Overlord can be
// designated anew, and the card the line asks for can be read. So every line carries what it was planned for (`PlannedFor`, taken
// where it is planned), and it is asked again at queue entry, right before its first key and right before every Enter
// (`inject/send.ts`'s `stillMeant`). Changed or not read: it stops, and it is never aimed at what came after. It is
// never tried again either, but for a first prompt that the registry alone stopped, which stays owed (`renewalActs.ts#lineOf`).
//
// THE RAW ROWS ARE ASKED, not only the generation's row: a start and a card read are stored when they are reported, and the row
// follows them a lane pass later. So is the registry, last: the session can run another conversation that no start has reported yet.
import type { GenerationState } from '../../../shared/continuity.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import type { DesignationRead } from '../../../shared/overlord-designation.js';
import type { RegistryUuidRead } from '../coord/incarnationRebindPolicy.js';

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
/** Who the Overlord is designated to be, in one word to compare: the session and the term, live or pending. Not its conversation: that is
 *  bound again as each fresh one settles, and the starts say it already. Only the Overlord's lines ask; every other role's word is
 *  always the same. */
export function designationMarkOf(role: FleetRole, read: DesignationRead): string {
  if (role !== 'overlord') return 'not-asked';
  if (read.kind === 'unmeasured') return DESIGNATION_UNREAD;
  if (read.kind === 'designated') return `designated:${read.sessionId}:${read.term}`;
  return `pending:${read.row?.pending?.sessionId ?? ''}:${read.row?.term ?? ''}`;
}

export const plannedFor = (g: TargetRow & { readonly role: FleetRole }, scope: { readonly ok: true; readonly mark: number } | { readonly ok: false }, designation: DesignationRead): PlannedFor => ({
  identity: g.identity, term: g.term, rowIncarnation: g.rowIncarnation, state: g.state, probeRounds: g.probeRounds,
  scopeMark: scope.ok ? scope.mark : null, designation: designationMarkOf(g.role, designation),
});

/** Which line it is. `card`: the first prompt and the reminder of `carded`, which ask for the session's card. `state`: every other
 *  line (the second round's reminder in `probing`, the carry-on line, the continue nudge). */
export type LineKind = 'card' | 'state';
export const lineKindOf = (state: GenerationState): LineKind => (state === 'carded' ? 'card' : 'state');

/** One moment's readings, all of them raw. `judged`: the last start the lane has judged. `card`: a card read stored for the
 *  target's start. `named`: the conversation the registry names, absent where no registry is wired (a test). */
export interface LineFacts {
  readonly row: { readonly kind: 'live'; readonly g: TargetRow } | { readonly kind: 'gone' } | { readonly kind: 'unread'; readonly detail: string };
  readonly renewal: 'live' | 'off' | 'unread';
  readonly scope: { readonly ok: true; readonly mark: number } | { readonly ok: false; readonly detail: string };
  readonly designation: DesignationRead;
  readonly starts: { readonly ok: true; readonly rows: readonly StartRead[] } | { readonly ok: false; readonly detail: string };
  readonly judged: { readonly ok: true; readonly lastStartId: number } | { readonly ok: false; readonly detail: string };
  readonly card: { readonly ok: true; readonly read: object | null } | { readonly ok: false; readonly detail: string };
  readonly named?: RegistryUuidRead;
}
/** `by`: the registry alone stopped the line, and every stored row still says it stands. */
export type LineVerdict = { readonly stands: true } | { readonly stands: false; readonly why: 'changed' | 'unread'; readonly detail: string; readonly by?: 'registry' };
/** What the verdict needs of an act's target. */
export interface LineTarget { readonly sessionId: string; readonly role: FleetRole; readonly startId: number; readonly meant?: PlannedFor }

/** One of a session's starts, as the checks read it. */
export interface StartRead { readonly id: number; readonly uuid: string; readonly source: string }
/** The first start of ANOTHER conversation after `from` that the lane has not judged yet, or undefined. A compaction, and a resume of
 *  the same conversation, are none; one the lane judged and left the generation standing on is none either. */
export function unjudgedConversation(rows: readonly StartRead[], from: StartRead, lastJudgedId: number): StartRead | undefined {
  return rows.find((s) => s.id > from.id && s.id > lastJudgedId && s.source !== 'compact' && s.uuid !== from.uuid);
}

/** Is the conversation the registry names this one? The one rule for a line and for a restart. */
export type NamedVerdict = { readonly same: true } | { readonly same: false; readonly why: 'changed' | 'unread'; readonly detail: string };
export function namedVerdict(own: Pick<StartRead, 'uuid'>, named: RegistryUuidRead): NamedVerdict {
  switch (named.kind) {
    case 'measured': return named.uuid === own.uuid ? { same: true } : { same: false, why: 'changed', detail: 'the registry names another conversation' };
    case 'absent': return { same: false, why: 'unread', detail: 'the registry has no row for the session' };
    case 'unmeasured': return { same: false, why: 'unread', detail: `the registry's conversation could not be read (${named.detail})` };
    default: { const never: never = named; return never; }
  }
}

const changed = (detail: string): LineVerdict => ({ stands: false, why: 'changed', detail });
const unread = (detail: string): LineVerdict => ({ stands: false, why: 'unread', detail });

/** Does the line's target stand? Nothing it was planned without, and nothing that cannot be read now, counts as standing. The registry is
 *  judged last, so a stop it is named for (`by`) says that nothing else changed. */
export function lineVerdict(t: LineTarget, kind: LineKind, now: LineFacts): LineVerdict {
  const stored = storedVerdict(t, kind, now);
  const own = now.starts.ok ? now.starts.rows.find((s) => s.id === t.startId) : undefined;
  if (!stored.stands || now.named === undefined || own === undefined) return stored;
  const v = namedVerdict(own, now.named);
  return v.same ? stored : { stands: false, why: v.why, detail: v.detail, by: 'registry' };
}
function storedVerdict(t: LineTarget, kind: LineKind, now: LineFacts): LineVerdict {
  const { meant } = t;
  if (meant === undefined || meant.scopeMark === null || meant.designation === DESIGNATION_UNREAD) return unread('what it was planned for was not read');
  if (now.row.kind === 'unread') return unread(`the generation could not be read (${now.row.detail})`);
  if (now.row.kind === 'gone') return changed('the generation is no longer live');
  const { g } = now.row;
  if (g.sessionId !== t.sessionId || g.identity !== meant.identity || g.startId !== t.startId || g.rowIncarnation !== meant.rowIncarnation) return changed('the session is another incarnation');
  if (g.term !== meant.term) return changed('the term moved on');
  if (g.state !== meant.state || g.probeRounds !== meant.probeRounds) return changed(`the generation moved on (${g.state})`);
  if (now.renewal !== 'live') return now.renewal === 'off' ? changed('renewal was switched off') : unread('the renewal switch could not be read');
  if (!now.scope.ok) return unread(`whether renewal was switched since could not be read (${now.scope.detail})`);
  if (now.scope.mark !== meant.scopeMark) return changed('renewal was switched off and on again');
  const designation = designationMarkOf(t.role, now.designation);
  if (designation === DESIGNATION_UNREAD) return unread('the designation could not be read');
  if (designation !== meant.designation) return changed('the designation changed');
  if (!now.starts.ok) return unread(`the session's starts could not be read (${now.starts.detail})`);
  const from = now.starts.rows.find((s) => s.id === t.startId);
  if (from === undefined) return unread(`start ${t.startId} has no row`);
  const later = now.starts.rows.filter((s) => s.id > t.startId);
  if (kind === 'card') {
    // Any later start, a compaction too: the session is past the moment this line was for.
    if (later.length > 0) return changed('the session started again');
    if (!now.card.ok) return unread(`the card reads could not be read (${now.card.detail})`);
    return now.card.read === null ? { stands: true } : changed('the session read its card');
  }
  // A line for a conversation at work outlives its compactions, and the starts the lane judged and left the generation standing on.
  if (!now.judged.ok) return unread(`the lane's place in the starts could not be read (${now.judged.detail})`);
  return unjudgedConversation(now.starts.rows, from, now.judged.lastStartId) === undefined ? { stands: true } : changed('another conversation started');
}

/** The moment a line is asked about: as the session's queue takes it up, right before its first key of any kind, right before its
 *  first character, right before its first Enter, and before an Enter pressed again. */
export type LineMoment = 'queue' | 'first-key' | 'typing' | 'enter' | 'enter-again';

/** The log's words for a line stopped at that moment: what was typed, and never that it was sent. */
export function lineStopWords(at: LineMoment, detail: string): string {
  switch (at) {
    case 'queue': case 'first-key': case 'typing': return `not typed: its target changed (${detail})`;
    case 'enter': return `typed and not submitted: its target changed (${detail})`;
    case 'enter-again': return `not confirmed: its first Enter was not seen to land, and its target changed before a second (${detail})`;
    default: { const never: never = at; return never; }
  }
}

/** The designation's own start, whose door types the Overlord's first prompt itself (Restart): is the session it started still the
 *  one designated, under the same term, as when the door decided? */
export function ownStartStands(decided: DesignationRead, now: DesignationRead): boolean {
  const mark = designationMarkOf('overlord', decided);
  return mark !== DESIGNATION_UNREAD && mark === designationMarkOf('overlord', now);
}

/** What the renewal began under, stored as it began (`continuity_generations.begunUnder`), against the marker as the same turn reads it
 *  (#6002): a switch that went off and on again reads live, and a renewal from before that makes no restart, on any pass and by any
 *  process. A count that was not read, then or now, may have moved. */
export function scopeMarkVerdict(begun: number | null, now: { readonly ok: true; readonly mark: number } | { readonly ok: false; readonly detail: string }):
  { readonly go: true } | { readonly go: false; readonly why: 'off'; readonly detail: string } {
  if (!now.ok) return { go: false, why: 'off', detail: `it could not be read whether renewal was switched since this renewal began (${now.detail})` };
  if (begun === null) return { go: false, why: 'off', detail: 'which of the renewal switch\'s changes this renewal began under is not known' };
  return begun === now.mark ? { go: true } : { go: false, why: 'off', detail: 'renewal was switched off and on again since this renewal began' };
}
