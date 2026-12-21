// The unattended-step lane's vocabulary (coordinator unattended work design 2026-12-12 §3.2, §4.1, §6.4, §13; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-2). L0: this file imports no `node:` module (the PWA bundles
// `shared/`), and its one import is the stall-watch switch's marker name from `switches.ts`, another L0 file. Every word is spelled ONCE here, and every list a caller needs is derived from the
// table or the list that holds the word, never kept by hand a second time (the single-source rule).
//
// What is NOT here: a source word. An episode keeps its ticket's own `source` (spec Table 9), and a ticket that no
// phase lists is `unsequenced`, never a source of readiness.
import { STALL_WATCH_DISABLED_MARKER } from './switches.js';

/** Why a candidate ticket is not ready (Figure 1, spec §3.1 and §3.2). Counted per programme, never an episode. */
export const UNATTENDED_CLASSES = ['failed-retry', 'unsequenced', 'sequenced', 'deferred', 'not-candidate'] as const;
export type UnattendedClass = (typeof UNATTENDED_CLASSES)[number];

/** The sub-word of `unsequenced` for a candidate in an active epic of a plan with no current phase: a diagnostic subtotal
 *  only (`unsequencedActiveEpic`, Table 9b). Not a source word, because an unphased plan's tickets are never ready. */
export const UNSEQUENCED_SUB_WORD = 'active-epic';

/** The programme-wide holds that end an episode (spec §3.7, Table 3's words): `held:<word>`. A moving run is a
 *  suspension, never a hold, so it is not here. */
export const HELD_WORDS = ['paused', 'programme-paused', 'programme-done', 'programme-abandoned', 'plan-ended'] as const;
export type HeldWord = (typeof HELD_WORDS)[number];

/** What counts as progress and ends an episode `progress:<what>` (spec Table 5, the left column). */
export const PROGRESS_WORDS = ['run-opened', 'ticket-dropped', 'ticket-done', 'carried-out', 'epic-dropped'] as const;
export type ProgressWord = (typeof PROGRESS_WORDS)[number];

/** The end words that carry a qualifier, `<prefix>:<what>`, each prefix with the words it qualifies: `progress:<what>`,
 *  `held:<word>` and `not-ready:<class>` (the class Figure 1 gave the ticket). One table, so a prefix is spelled once. */
export const NOT_READY_WORD = 'not-ready';
export const END_QUALIFIERS = {
  progress: PROGRESS_WORDS,
  held: HELD_WORDS,
  [NOT_READY_WORD]: UNATTENDED_CLASSES,
} as const;
export type EndPrefix = keyof typeof END_QUALIFIERS;
/** The prefixes, in the table's order. */
export const END_PREFIXES = Object.keys(END_QUALIFIERS) as EndPrefix[];
/** The end words that stand alone (spec §4.1). */
export const END_WORDS = ['coordinator-changed', 'gap'] as const;
export type EndWord = (typeof END_WORDS)[number];

type Qualifier<P extends EndPrefix> = (typeof END_QUALIFIERS)[P][number];
/** An episode's `endedBy` (spec Table 9): one qualified word, or a standing one. */
export type UnattendedEnd = EndWord | { [P in EndPrefix]: `${P}:${Qualifier<P>}` }[EndPrefix];
/** The one spelling of a qualified end word. */
export function endWordOf<P extends EndPrefix>(prefix: P, what: Qualifier<P>): `${P}:${Qualifier<P>}` {
  return `${prefix}:${what}`;
}

/** The nine suspensions as ONE table of word to kind and side (spec Table 5a). `kind` says what happens after one clears
 *  (a deferring one lets the next idle pass act at once; a blocking one waits a grace first). `side` says whose fact it is:
 *  a STEP-side word is a fact about the step or its programme, stored per episode and the only kind that stops a step
 *  standing ready; a COORDINATOR-side word is a fact about the coordinator, read live by each pass and stored nowhere.
 *  `limit` is coordinator-side: its one source is the coordinator's own account (`stall.ts#stallLimited` through the judged
 *  session input), and no dispatch refuses on an account limit (review round 4's F2).
 *  The ORDER is each side's precedence: the step side stores the first of `moving`, `cap-full`, `block` that holds; a pass
 *  names the live coordinator side by the first of `busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`, `limit`,
 *  `renewing`. */
export const SUSPENSIONS = {
  moving: { kind: 'deferring', side: 'step' },
  'cap-full': { kind: 'blocking', side: 'step' },
  block: { kind: 'blocking', side: 'step' },
  busy: { kind: 'deferring', side: 'coordinator' },
  dialog: { kind: 'deferring', side: 'coordinator' },
  'queued-mail': { kind: 'deferring', side: 'coordinator' },
  'coordinator-unmeasured': { kind: 'deferring', side: 'coordinator' },
  limit: { kind: 'blocking', side: 'coordinator' },
  renewing: { kind: 'blocking', side: 'coordinator' },
} as const satisfies Record<string, { readonly kind: 'deferring' | 'blocking'; readonly side: 'step' | 'coordinator' }>;
export type Suspension = keyof typeof SUSPENSIONS;
/** Every suspension word, in the table's order. */
export const SUSPENSION_WORDS = Object.keys(SUSPENSIONS) as Suspension[];

type OnSide<S extends 'step' | 'coordinator'> = { [W in Suspension]: (typeof SUSPENSIONS)[W]['side'] extends S ? W : never }[Suspension];
/** The step-side words (`moving`, `cap-full`, `block`), derived from the table. */
export type StepSuspension = OnSide<'step'>;
/** The coordinator-side words (`busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`, `limit`, `renewing`), derived from the table. */
export type CoordSuspension = OnSide<'coordinator'>;
/** The step side in its precedence order, derived from the table. */
export const STEP_SUSPENSIONS = SUSPENSION_WORDS.filter((w): w is StepSuspension => SUSPENSIONS[w].side === 'step');
/** The coordinator side in its precedence order, derived from the table. */
export const COORD_SUSPENSIONS = SUSPENSION_WORDS.filter((w): w is CoordSuspension => SUSPENSIONS[w].side === 'coordinator');
export function isStepSuspension(v: unknown): v is StepSuspension {
  return typeof v === 'string' && (STEP_SUSPENSIONS as readonly string[]).includes(v);
}
export function isCoordSuspension(v: unknown): v is CoordSuspension {
  return typeof v === 'string' && (COORD_SUSPENSIONS as readonly string[]).includes(v);
}

/** Why a programme's reading is unmeasured (spec §3.9, Table 9b's `lastUnmeasuredWhy`): a failed read's own name rides
 *  beside these, a run's unmeasured fact by its own name (D-9679). The last five are the ticket half's own failures, each a
 *  kebab word spelled here and nowhere else (the decider takes them from this list): the fleet pause marker unread, the
 *  programme's stored state in doubt, a ticket's status in doubt, a done ticket's evidence unread, and a ready ticket whose
 *  numeric plan id was not read. */
export const UNMEASURED_REASONS = [
  'in-place-run', 'no-judged-input', 'no-plan-store',
  'pause-unread', 'programme-state-unknown', 'ticket-state-unknown', 'evidence-unread', 'ticket-id-unread',
] as const;
export type UnmeasuredReason = (typeof UNMEASURED_REASONS)[number];
/** Why a coordinator's start is unmeasured for the resumption measure (spec §13). `stall-watch-disabled` is the switch's own
 *  marker name, imported and never respelled: `single-definition/update-stall.test.ts` holds its one TS holder to
 *  `shared/switches.ts`. */
export const UNMEASURED_START_REASONS = [
  'no-current-phase', 'no-recent-pass', 'compaction-unread', STALL_WATCH_DISABLED_MARKER, 'stall-watch-unread', 'scope-unread',
] as const;
export type UnmeasuredStartReason = (typeof UNMEASURED_START_REASONS)[number];
/** The start's one extra word (ruling P4): a start whose stored scope is missing counts no move and carries this word, never a
 *  count. Its own list, because `UNMEASURED_START_REASONS` is pinned exactly (`stall-unattended-lane-arm.test.ts`). */
export const SCOPE_MISSING_REASONS = ['no-scope'] as const;
const [NO_SCOPE] = SCOPE_MISSING_REASONS;
const SCOPE_UNREAD = UNMEASURED_START_REASONS[5];

/** The kinds of a row of `coord_unattended_resumption` (spec §13): a coordinator's start, a turn end, and a gap, a span of a
 *  programme the lane did not observe (`stall-watch-disabled` when the watch was seen disabled inside it, else `no-recent-pass`;
 *  no turn is judged across it, and a turn over it carries its word). The gap's kind is the end word `gap`'s,
 *  the same unobserved span, spelled once (`END_WORDS`). */
export const RESUMPTION_KINDS = ['start', 'turn-end', END_WORDS[1]] as const;
export type ResumptionKind = (typeof RESUMPTION_KINDS)[number];
export function isResumptionKind(v: unknown): v is ResumptionKind {
  return typeof v === 'string' && (RESUMPTION_KINDS as readonly string[]).includes(v);
}

/** What one turn end of a coordinator is (spec §13's R2, ruling P2): `counted` (a ready step stood at the turn's start and nothing
 *  moved), `moved`, `not-ready`, and the words of a turn that cannot be judged: no `turnAt` on the line, `turnAt` after `stopAt`
 *  (a restart line carrying an older `stopAt`), a provider failure (reported apart), no stored scope, and a scope whose ready
 *  half was unread, and `no-history` (the turn began before the lane's step-side history did, so what stood ready at its start
 *  cannot be told from what the lane never recorded). `no-scope` and `scope-unread` are the start's words, taken from the lists
 *  that own them. The programme's own
 *  unmeasured word (`UNMEASURED_REASONS`, a failed read's name, `no-current-phase`, `no-recent-pass`) is a tenth answer a caller
 *  hands in and `turnEndCounts` returns as it stands, so it is not in this list. */
export const TURN_END_VERDICTS = ['counted', 'moved', NOT_READY_WORD, 'no-turn-at', 'turn-inverted', 'provider-failure', NO_SCOPE, SCOPE_UNREAD, 'no-history'] as const;
export type TurnEndVerdict = (typeof TURN_END_VERDICTS)[number];

/** How a start row reads (ruling P6, spec §13's R1): the one list of its verdicts. */
export const RESUMPTION_VERDICTS = ['unmeasured', 'zero-count', 'resumed', 'no-move-before-next-start', 'censored', 'open'] as const;
export type ResumptionVerdictWord = (typeof RESUMPTION_VERDICTS)[number];

/** The rungs of the lane's ladder: r1 and r2 mail the coordinator, r3 tells the operator (spec §6.2). */
export const UNATTENDED_RUNGS = [1, 2, 3] as const;
export type UnattendedRung = (typeof UNATTENDED_RUNGS)[number];

/** The nudge mail's subject prefix (spec §6.3): never `stall:`, which the mail push lane classes as a stall report and
 *  pushes to the operator's phone. */
export const UNATTENDED_MAIL_PREFIX = 'unattended:';
/** The lane's nudge as the mail push lane sees it (spec §6.3, U5-2): from `operator` (the stall watch's sender) under the
 *  prefix. `watch.ts#pushNewMail` records it and never pushes it. */
export function isUnattendedMail(m: { readonly fromId: string; readonly subject: string }): boolean {
  return m.fromId === 'operator' && m.subject.startsWith(UNATTENDED_MAIL_PREFIX);
}
