// The Overlord's four request doors' deciders (Overlord W2, request record PR B, second part; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md` §8, Tasks B3 and B4; task note
// `docs/superpowers/programs/overlord/w2-request-record-b2.md`). Ring L1, context C5: pure. No node:* import, no fs, no SQL, no
// clock; the doors in `overlordRequestRoutes.ts` (L4) gather the facts and act on these answers.
//
// - The bodies (Table 8): the open door's and the three move doors'. A bound passed is `too-large`, any other fault `bad-request`,
//   with `<why>:<field>` beside it, never text the caller sent. The field readers are the relay body's (`relayBody.ts`): one
//   reader per field shape, so an expected path is read here exactly as the relay reads it (RQ3, F12: a glob is `bad-path`).
//   The cited ids' bound and repeat are `citationVerdict`'s own first rows, asked with no facts, so a bad body never waits on a
//   read and the rule has one home.
// - The words: a refused insert plan, a refused move plan (`movePlanRefusalWord`), a may-act answer and an act writer's refusal,
//   each to its route word. The close door's operator-has-it guard (F5) and `closeUnownedVerdict` (RQ12).
// - The act: the fields the act writer takes, from the gate's pass, the gathered facts and the door's own row, and the may-act
//   facts W2 gathers (`W2Gathered`). The open door's act names its new request twice, as `opens` and as `requestId` (the
//   coordinator's call 5289), and carries the decision checks it asked, so the routed-to label reader finds them.
// - The `programme.pick` ask (RQ15, F15): the masked summary quoted, the candidates' slugs, and each one's goals text quoted
//   beside it; the refs carry the slugs and each goals version, ids only.
import {
  REQUEST_BOUNDS, ESCALATE_REASONS, isRequestState, isTerminalRequestState, type EscalateReason, type ExpectedPath, type RequestState,
} from '../../../shared/overlordRequests.js';
import type { OverlordActKind, RungCellWord } from '../../../shared/overlord.js';
import type { DecisionRowId } from '../../../shared/decisionModel.js';
import { entrustReasonText } from '../../../shared/entrust.js';
import type { DecisionFields } from './decisionModel.js';
import type { IsolationRead } from '../../../shared/isolation.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import type { CallerStrength } from '../../../shared/overlord-identity.js';
import { isMessageState } from '../../../shared/operatorMessages.js';
import { messageMove } from '../operatorModel/messages.js';
import {
  citationVerdict, closeUnownedVerdict, movePlanRefusalWord, type CitationFact, type CloseUnownedAnswer,
} from './overlordRequests.js';
import { isPlainObject, readPaths, readPositiveId, readRevision, readSlug, readText, type RelayBodyWhy } from './relayBody.js';
import type { W2Gathered } from './overlordMayActW2.js';
import type { MayActAnswer } from './overlordMayAct.js';

// ------------------------------------------------------------------------------------------------------------------- the bodies

/** The open door's body (Table 8), as accepted: `parentRequestId` null for a root, `cites` empty for the Overlord's own. */
export interface OpenRequestBody {
  readonly cites: readonly number[]; readonly summary: string; readonly expectedPaths: readonly ExpectedPath[];
  readonly parentRequestId: number | null; readonly consulted: readonly string[];
}
/** A move door's body: the revision it acted on, and the reason (drop: a text, masked by the door; escalate: one of three). */
export type MoveRequestBody =
  | { readonly door: 'drop-request'; readonly revision: number; readonly reason: string }
  | { readonly door: 'close-request'; readonly revision: number }
  | { readonly door: 'escalate-request'; readonly revision: number; readonly reason: EscalateReason };
export type RequestMoveDoor = MoveRequestBody['door'];
export type RequestDoorKind = 'open-request' | RequestMoveDoor;

/** A refused body: `too-large` for a bound passed, `bad-request` for every other fault; `detail` is `<why>:<field>` or `<why>`. */
export interface BodyRefused { readonly ok: false; readonly word: 'too-large' | 'bad-request'; readonly detail: string }
export type Parsed<T> = { readonly ok: true; readonly body: T } | BodyRefused;

/** The caller pair the client splices into every body; the gate reads it, and the body's readers set it aside. */
const CALLER_KEYS = ['byId', 'byUuid'] as const;
const OPEN_KEYS = ['cites', 'summary', 'expectedPaths', 'parentRequestId', 'consulted'] as const;
const MOVE_KEYS: Readonly<Record<RequestMoveDoor, readonly string[]>> = {
  'drop-request': ['revision', 'reason'], 'close-request': ['revision'], 'escalate-request': ['revision', 'reason'],
};

const refuse = (why: RelayBodyWhy | 'too-many' | 'repeated', field: string | null): BodyRefused => ({
  ok: false, word: why === 'over-bound' || why === 'too-many' ? 'too-large' : 'bad-request', detail: field === null ? why : `${why}:${field}`,
});

/** The object and its keys: not a plain object, or a key outside `keys` and the caller pair, is refused before any field. */
function shaped(raw: unknown, keys: readonly string[]): BodyRefused | { readonly ok: true; readonly obj: Readonly<Record<string, unknown>> } {
  if (!isPlainObject(raw)) return refuse('not-an-object', null);
  if (Object.keys(raw).some((k) => !keys.includes(k) && !(CALLER_KEYS as readonly string[]).includes(k))) return refuse('unknown-key', null);
  return { ok: true, obj: raw };
}

/** The cited ids: an array of positive ids, then `citationVerdict`'s own bound and repeat rows, asked with no facts (any other
 *  answer means the bounds passed; the facts are read after). */
function readCites(v: unknown): BodyRefused | { readonly ok: true; readonly ids: readonly number[] } {
  if (!Array.isArray(v)) return refuse('wrong-type', 'cites');
  const ids: number[] = [];
  for (const e of v) {
    const id = readPositiveId(e);
    if (!id.ok) return refuse(id.why, 'cites');
    ids.push(id.v);
  }
  const pre = citationVerdict({ root: true, rootCites: null, now: 0, ids, facts: new Map() });
  if (pre.kind === 'refused' && pre.word === 'too-large') return refuse('too-many', 'cites');
  if (pre.kind === 'refused' && pre.word === 'bad-request') return refuse('repeated', 'cites');
  return { ok: true, ids };
}

/** The programmes the Overlord consulted: at most `REQUEST_BOUNDS.consulted` distinct programme slugs (the plan's column
 *  table: "a JSON list of at most 6 slugs"), each read by the relay's own slug reader, so free text, and with it a pasted
 *  secret, is refused `bad-slug` and never stored (review 5905 F2). A secret of letters, digits, `_` and `-` alone has a
 *  slug's shape; `consultedMaskRefusal` refuses that one, after the door has asked the masker. */
function readConsulted(v: unknown): BodyRefused | { readonly ok: true; readonly v: readonly string[] } {
  if (!Array.isArray(v)) return refuse('wrong-type', 'consulted');
  if (v.length > REQUEST_BOUNDS.consulted) return refuse('over-bound', 'consulted');
  const out: string[] = [];
  for (const e of v) {
    const t = readSlug(e);
    if (!t.ok) return refuse(t.why, 'consulted');
    if (out.includes(t.v)) return refuse('repeated', 'consulted');
    out.push(t.v);
  }
  return { ok: true, v: out };
}

/** The consulted slugs beside what the masker made of each (the door asks it): an entry the masker changed looks like a secret,
 *  and no programme slug does, so it is refused `bad-slug` like any other entry that is not a slug, and nothing is stored. */
export function consultedMaskRefusal(consulted: readonly string[], masked: readonly string[]): BodyRefused | null {
  return consulted.some((e, i) => masked[i] !== e) ? refuse('bad-slug', 'consulted') : null;
}

/** The open door's body, first refusal in Table 8's order: the object, its keys, then cites, summary, expectedPaths,
 *  parentRequestId and consulted. `cites`, `expectedPaths` and `consulted` may be absent (empty); `summary` may not. */
export function parseOpenRequestBody(raw: unknown): Parsed<OpenRequestBody> {
  const s = shaped(raw, OPEN_KEYS);
  if (!s.ok) return s;
  const o = s.obj;
  let cites: readonly number[] = [];
  if (Object.hasOwn(o, 'cites')) {
    const c = readCites(o.cites);
    if (!c.ok) return c;
    cites = c.ids;
  }
  if (!Object.hasOwn(o, 'summary')) return refuse('missing', 'summary');
  const summary = readText(o.summary, REQUEST_BOUNDS.summaryChars);
  if (!summary.ok) return refuse(summary.why, 'summary');
  let expectedPaths: readonly ExpectedPath[] = [];
  if (Object.hasOwn(o, 'expectedPaths')) {
    const p = readPaths(o.expectedPaths);
    if (!p.ok) return refuse(p.why, p.field);
    expectedPaths = p.v;
  }
  let parentRequestId: number | null = null;
  if (Object.hasOwn(o, 'parentRequestId') && o.parentRequestId !== null) {
    const p = readPositiveId(o.parentRequestId);
    if (!p.ok) return refuse(p.why, 'parentRequestId');
    parentRequestId = p.v;
  }
  let consulted: readonly string[] = [];
  if (Object.hasOwn(o, 'consulted')) {
    const c = readConsulted(o.consulted);
    if (!c.ok) return c;
    consulted = c.v;
  }
  return { ok: true, body: { cites, summary: summary.v, expectedPaths, parentRequestId, consulted } };
}

/** A move door's body: the revision (required), then the reason the door takes. Drop's is a text of at most
 *  `REQUEST_BOUNDS.closeNoteChars`; escalate's one of `ESCALATE_REASONS`; close takes none. */
export function parseMoveRequestBody(door: RequestMoveDoor, raw: unknown): Parsed<MoveRequestBody> {
  const s = shaped(raw, MOVE_KEYS[door]);
  if (!s.ok) return s;
  const o = s.obj;
  if (!Object.hasOwn(o, 'revision')) return refuse('missing', 'revision');
  const revision = readRevision(o.revision);
  if (!revision.ok) return refuse(revision.why, 'revision');
  if (door === 'close-request') return { ok: true, body: { door, revision: revision.v } };
  if (!Object.hasOwn(o, 'reason')) return refuse('missing', 'reason');
  if (door === 'escalate-request') {
    const r = o.reason;
    // A reason outside the three is refused as the relay body's `wrong-type`: no new refusal word for one field.
    if (typeof r !== 'string' || !(ESCALATE_REASONS as readonly string[]).includes(r)) return refuse('wrong-type', 'reason');
    return { ok: true, body: { door, revision: revision.v, reason: r as EscalateReason } };
  }
  const reason = readText(o.reason, REQUEST_BOUNDS.closeNoteChars);
  if (!reason.ok) return refuse(reason.why, 'reason');
  return { ok: true, body: { door, revision: revision.v, reason: reason.v } };
}

/** A request id from the path: canonical decimal, a positive safe integer; null otherwise. */
export function requestIdParam(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

// ---------------------------------------------------------------------------------------------------------------- the moves

/** Each move door's move of the request record (Table 8). The close door's `close-unowned` is the server's move, which the
 *  Overlord's door makes (RQ12). */
export const REQUEST_DOOR_MOVES = {
  'drop-request': { move: 'drop', actor: 'overlord' }, 'close-request': { move: 'close-unowned', actor: 'server' },
  'escalate-request': { move: 'escalate', actor: 'overlord' },
} as const satisfies Readonly<Record<RequestMoveDoor, { readonly move: string; readonly actor: 'overlord' | 'server' }>>;

/** The reason a move door's move records on the request's news row: drop's word `dropped`, escalate's own reason, close none
 *  (review 5905 F9: decided here, beside the moves, not in the route). */
export const moveReasonOf = (b: MoveRequestBody): 'dropped' | EscalateReason | null =>
  (b.door === 'drop-request' ? 'dropped' : b.door === 'escalate-request' ? b.reason : null);

/** After the open door's commit, the private-store move each citation takes (Task B3, §6): a root request spends what it
 *  cites; a child settles any other citation not yet settled. A move the private store's own decider (`messageMove`, over the
 *  move table and the event's actors) refuses for the `citing-door` actor, a child's citation the root has already spent or one
 *  already settled, is no move at all, so the door never asks the store for a move it refuses (review 5905 F3, review 5918 A2).
 *  A citation whose fact was not read as a known state is left alone too. Spend and settle never land on the delivery stage, so
 *  the delivery stamps the fact does not carry are passed as null. */
export function citationMovesOf(cites: readonly { readonly messageId: number; readonly root: boolean }[],
  facts: ReadonlyMap<number, CitationFact>): Array<{ readonly messageId: number; readonly event: 'spend' | 'settle' }> {
  const out: Array<{ readonly messageId: number; readonly event: 'spend' | 'settle' }> = [];
  for (const c of cites) {
    const event = c.root ? 'spend' : 'settle';
    const fact = facts.get(c.messageId);
    if (fact === undefined || fact.read !== 'ok' || !isMessageState(fact.state)) continue;
    if (!messageMove({ state: fact.state, queuedAt: null, deliveredAt: null, pickedUpAt: null }, event, 'citing-door').ok) continue;
    out.push({ messageId: c.messageId, event });
  }
  return out;
}

/** A door's refusal: the route word and the detail beside it. */
export interface DoorRefusal { readonly word: RouteRefusal; readonly detail: string }

/** The close door's guard before its plan (F5): a taken row, or a `needs-you` row the operator has not answered, is the
 *  operator's, whatever the server's move would say. `close-unowned` is the server's move, so the plan does not ask these. */
export function closeDoorHeldBy(row: { readonly state: string; readonly takenFrom: string | null }, answered: boolean): DoorRefusal | null {
  if (row.takenFrom !== null) return { word: 'operator-has-it', detail: 'taken' };
  if (row.state === 'needs-you' && !answered) return { word: 'operator-has-it', detail: 'not-answered' };
  return null;
}

/** The close door's rule after its plan (RQ12): `allow`, or `bad-transition` with `closeUnownedVerdict`'s word. A child is open
 *  unless its state is a terminal one this build knows. */
export function closeDoorVerdict(f: { readonly state: RequestState; readonly actKindsOnIt: readonly string[]; readonly childStates: readonly string[] }):
  DoorRefusal | null {
  const openChildren = f.childStates.filter((s) => !(isRequestState(s) && isTerminalRequestState(s))).length;
  const v: CloseUnownedAnswer = closeUnownedVerdict({ state: f.state, actKindsOnIt: f.actKindsOnIt, openChildren });
  return v === 'allow' ? null : { word: 'bad-transition', detail: v };
}

/** A refused move plan: `not-found` for an absent row, else `movePlanRefusalWord`'s word (Table 5, F5). */
export const movePlanRefusal = (why: string): DoorRefusal =>
  ({ word: why === 'not-found' ? 'not-found' : movePlanRefusalWord(why), detail: why });

/** A refused insert plan: a root citation another request holds is `said-not-operator` `spent` (Table 6's last line); a parent
 *  that is not open or is a child is `bad-transition`; a field the plan refused `bad-request`; outside a transaction
 *  `unavailable`; a wrong actor, a door's programming error, `bad-transition`. */
export function insertPlanRefusal(why: string, detail: string): DoorRefusal {
  if (why === 'root-taken') return { word: 'said-not-operator', detail: 'spent' };
  if (why === 'bad-field') return { word: 'bad-request', detail };
  if (why === 'not-in-transaction') return { word: 'unavailable', detail: why };
  return { word: 'bad-transition', detail: why };
}

/** A may-act answer that is not an allow. W2 passes no answer, grant or entry, so `defer`, `ask-is-cheaper` and
 *  `evidence-too-weak` cannot arise for these four class-none kinds; if one ever does it is held back as `operator-only`. */
export function mayActRefusal(a: Exclude<MayActAnswer, { kind: 'allowed' }>): DoorRefusal {
  if (a.kind === 'ceiling') return { word: a.verdict.word, detail: a.verdict.group };
  if (a.kind === 'entrust-refused') return { word: 'operator-only', detail: entrustReasonText(a.reason) };
  const routeWords: readonly RouteRefusal[] = ['operator-only', 'identity-too-weak', 'server-not-isolated', 'unmeasured'];
  const word = routeWords.find((w) => w === a.word);
  return { word: word ?? 'operator-only', detail: a.word };
}

/** The act writer's refusal (§4.3): the operation key reused, a natural key another act holds, the ceiling, an unread count, the
 *  journal's port, and the rest, the allow's and the row's words, are programming errors (`internal`, which the door logs). */
export function actWriteRefusal(error: string): DoorRefusal & { readonly internal: boolean } {
  const map: Readonly<Record<string, RouteRefusal>> = {
    'op-key-taken': 'op-key-reused', 'natural-key-taken': 'bad-transition', 'act-ceiling': 'act-ceiling', unmeasured: 'unmeasured',
    'journal-append': 'unavailable', 'authority-rolled-back': 'unavailable', 'authority-unmeasured': 'unavailable',
  };
  const word = map[error];
  return word === undefined ? { word: 'internal', detail: error, internal: true } : { word, detail: error, internal: false };
}

// ----------------------------------------------------------------------------------------------------------------- the act

/** The rung cell step 10 read, re-read by the door (`rungStep`): a cell this door can write, or the refusal. A `skipped` cell is
 *  never a write door's; it reads as `rung-below`. */
export function doorCellOf(step: { readonly pass: true; readonly cell: RungCellWord | 'skipped' } | { readonly pass: false }):
  Exclude<RungCellWord, 'refuse'> | DoorRefusal {
  if (!step.pass || step.cell === 'skipped' || step.cell === 'refuse') return { word: 'rung-below', detail: 'the rung moved after the gate' };
  return step.cell;
}

/** What `mayActW2` is given (§6 of the act catalogue plan): the caller's strength, the isolation read, no operator request
 *  (these four acts rest on class none), no effect and so no effect ceiling, the cell, the natural key and the generation. */
export function requestActGathered(f: {
  readonly strength: CallerStrength; readonly isolation: IsolationRead; readonly cell: Exclude<RungCellWord, 'refuse'>;
  readonly naturalKey: string; readonly generation: number;
}): W2Gathered {
  return {
    caller: f.strength, isolation: f.isolation, request: { kind: 'none' }, effectCeiling: 'not-asked', cell: f.cell,
    naturalKey: f.naturalKey, generation: f.generation,
  };
}

/** The isolation word an act row stores: the measured word, or `unmeasured`. */
export const isolationText = (r: IsolationRead): string => (r.kind === 'measured' ? r.word : 'unmeasured');

/** The act row's target and its links (§8 "Each door's act row"): the request at the revision it acted on. The open door's act
 *  names its new request as `opens` AND as `requestId` (call 5289); a move door's names its request as `requestId`. */
export function requestActLinks(kind: RequestDoorKind, id: number, revision: number): {
  readonly target: { readonly kind: 'request'; readonly id: number; readonly revision: number };
  readonly targets: readonly { readonly kind: 'request'; readonly id: string; readonly revision: number }[];
  readonly requestId: number; readonly opens: number | null;
} {
  return {
    target: { kind: 'request', id, revision }, targets: [{ kind: 'request', id: String(id), revision }],
    requestId: id, opens: kind === 'open-request' ? id : null,
  };
}

/** The act's summary and why, from text the door has already masked: the open door's summary; drop's reason, cut to the summary's
 *  bound (§8); close's and escalate's words. */
export function requestActTexts(b: { readonly kind: 'open'; readonly summary: string } | MoveRequestBody): { readonly summary: string; readonly why: string } {
  if ('kind' in b) return { summary: b.summary, why: 'opened' };
  if (b.door === 'drop-request') return { summary: b.reason.slice(0, REQUEST_BOUNDS.summaryChars), why: 'dropped' };
  if (b.door === 'escalate-request') return { summary: b.reason, why: b.reason };
  return { summary: 'closed unowned', why: 'closed unowned' };
}

// ------------------------------------------------------------------------------------------------------------- the pick ask

/** The routing rows the open door asks (RQ15). */
export const OPEN_REQUEST_ROWS: readonly DecisionRowId[] = ['programme.pick', 'programme.any'];

/** One candidate's goals as `goalsFor` read them: its version stamp (`pin:<at>` or `mod:<id>`) and its text, or unmeasured. */
export type CandidateGoals = { readonly version: string; readonly text: string } | 'unmeasured';

/** One candidate's goals from `goalsFor`'s view: the version that wrote its definition of done, else its pin by its stamp; a
 *  programme with neither has no ratifiable goals to quote, and reads as unmeasured. A read that threw is unmeasured too. */
export function candidateGoalsOf(g: {
  readonly inShort: string | null; readonly inShortAt: number | null; readonly doneWhen?: readonly string[] | null;
  readonly doneWhenVersion?: { readonly pin: { readonly inShortAt: number } } | { readonly modification: number } | null;
} | 'unmeasured', text: (g: { readonly inShort: string | null; readonly doneWhen: readonly string[] | null }) => string): CandidateGoals {
  if (g === 'unmeasured') return 'unmeasured';
  const v = g.doneWhenVersion ?? (g.inShortAt === null ? null : { pin: { inShortAt: g.inShortAt } });
  if (v === null) return 'unmeasured';
  const version = 'pin' in v ? `pin:${v.pin.inShortAt}` : `mod:${v.modification}`;
  return { version, text: text({ inShort: g.inShort, doneWhen: g.doneWhen ?? null }) };
}

/** The private store's citing read of one id, as `citationVerdict` takes it: an unreadable read is never an absent one. */
export function citationFactOf(r: { readonly kind: 'measured'; readonly value: 'absent' | {
  readonly state: string; readonly at: number; readonly sha256: string; readonly hashMatches: boolean;
} } | { readonly kind: 'unmeasured'; readonly why: string }): CitationFact {
  if (r.kind === 'unmeasured') return { read: 'unmeasured', why: r.why };
  if (r.value === 'absent') return { read: 'absent' };
  return { read: 'ok', state: r.value.state, at: r.value.at, sha256: r.value.sha256, hashMatches: r.value.hashMatches };
}

/** The open request's origin: a root's is `operator` exactly when it cites a message, else the Overlord's own; a child takes its
 *  root's (the store's insert rule). */
export function openOrigin(citesCount: number, parentOrigin: 'operator' | 'overlord' | null): 'operator' | 'overlord' {
  if (parentOrigin !== null) return parentOrigin;
  return citesCount > 0 ? 'operator' : 'overlord';
}

/** The `programme.pick` row's fields and refs (F15): the masked summary quoted; the candidates' slugs, each beside its goals text
 *  quoted, in the shortlist's order; the refs carry the slugs and the goals versions. A candidate whose goals are unmeasured is
 *  left out, so a quoted text always stands beside its own slug. */
export function pickAsk(summary: string, candidates: readonly { readonly slug: string; readonly goals: CandidateGoals }[]):
  { readonly fields: DecisionFields; readonly refs: DecisionFields } {
  const read = candidates.filter((c): c is { slug: string; goals: { version: string; text: string } } => c.goals !== 'unmeasured');
  return {
    fields: { request: summary, candidates: read.map((c) => c.slug), goals: read.map((c) => c.goals.text) },
    refs: { candidates: read.map((c) => c.slug), goals: read.map((c) => c.goals.version) },
  };
}
