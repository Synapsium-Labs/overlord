/**
 * THE CARD'S GATHERER (Overlord design spec §3.3.3 C38, §3.3.9 C49 to C52; plan `w1a-card.md` Task 3). L3, context C3: it
 * reads one session's facts from `CoordStore` and the registry, once per request, and decides nothing; the role is
 * `cardRoleOf`'s (L1) and the text the renderers' (`card.ts`).
 *
 * EVERY DISTINCTION IS KEPT. A read that failed, or threw, is a fact of its own (`unmeasured`, naming what could not be
 * read), and the card renders it as a line. It is never an empty list, which would read as "nothing there".
 *
 * ABSOLUTE STAMPS ONLY (plan review A4). Every time a fact carries is a row's own stamp (a mail's send time, an item's
 * raise time, a decision's time), never an age computed at the request, so unchanged rows give one snapshot and one hash.
 *
 * THE READS (measured in Task 3 Step 1, named in the departures note): the runs, through the binding's own readers
 * (ARCH-62 and ARCH-42: no run/session equality is decided here): `bindingsOf`'s open runs it claims (`claimant`) and
 * works (`worker`), each hydrated by `run(id)` for its state and kind, and the newest run in its binding series
 * (`bindingRunsOf`) for a session that claims no open run; the open claimants (`openCoordinatorIds`) for the
 * role; a child's run kind (`run`), the claims (`activeClaims`, by holder), declared intent (the delegation checkpoint's
 * `coordinatorIntentByParent` on the registry incarnation, `unmeasured` while the checkpoint is not ready: the coordinator's
 * ruling F4 on review 2023), the items (`itemsFor`, all programmes, once, the hold disregarded: the session's raised items,
 * each programme's open items, and the held items of the runs it claims), each programme's goals and modifications
 * (`goalsFor`), and the outstanding mail (`outstandingMailFor`). The notes piece adds the identity's live notes
 * (`liveNotes`, each key measured now through `noteKeyReader`, the note door's own reader) and the checkpoint: what the generation
 * the identity's live one replaced stored at its renewal (`liveGenerations`, then `checkpointBefore`, which finds that
 * generation by its place in the line, reads no state column and answers its outcome; read only at `renewed`). The timers piece adds the session's own pending timers
 * (`pendingTimersOf`, oldest due first), each carried with `timerPreview`'s cut of its note and never the note itself.
 * `overlord-v1` adds, for the Overlord's renderer only, the private store's unsettled messages (`unsettledFacts`, facts and
 * never text), through the port this gatherer declares (`CardMessagesPort`).
 */
import { OUTSTANDING_DELIVERY_STATES, type ChildMark, type ChildReclaimGeneration, type RunKind } from '../../../shared/api.js';
import {
  CARD_MAIL_MAX, type CardCharacterName, type CardCheckpoint, type CardClaim, type CardFacts, type CardGoal, type CardHistory, type CardItem, type CardMail,
  type CardMessage, type CardNextSteps, type CardNote, type CardProgramme, type CardReadyProgramme, type CardRenderer, type CardRun, type CardTimer,
  type CardWorkState, type Fact,
} from '../../../shared/continuity-card.js';
import { noteKeyText } from '../../../shared/continuity.js';
import { ratificationOf, type Ratification } from '../../../shared/ledgers.js';
import { itemPlainText } from '../../../shared/itemText.js';
import type { StepSuspension, UnmeasuredReason } from '../../../shared/unattended.js';
import type { CoordStore } from '../coord/store.js';
import type { Incarnation } from '../coord/runBinding.js';
import { startKeyOf, type StartSource } from '../coord/moveScope.js';
import type { ReadyList } from '../coord/unattended.js';
import type { WorkState } from '../../../shared/work-state.js';
import { workStatePrintable, type WorkStateRun } from './workState.js';
import { operatorWasShown, type ItemRow } from '../coord/ledgersStore.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import { designationFactFrom, identityOf, roleFactsOf, type DesignationFact } from '../roleOf.js';
import { CARD_REGISTRY_UNREAD, cardRoleOf, oneLine, type CardRole } from './card.js';
import { callerIncarnation, noteKeyReader, type NoteKeysCaller } from './noteKeys.js';
import { noteKeyFact } from './notes.js';
import { timerPreview } from './timers.js';

/** The store reads the gatherer makes, declared by this consumer. */
export type CardFactsCoord = Pick<CoordStore, 'bindingsOf' | 'bindingRunsOf' | 'openCoordinatorIds' | 'run' | 'activeClaims'
  | 'outstandingMailFor' | 'itemsFor' | 'goalsFor' | 'liveNotes' | 'claimsProgramme' | 'itemById' | 'liveGenerations'
  | 'checkpointBefore' | 'pendingTimersOf' | 'designationRead' | 'faceSettings' | 'faceNames' | 'firstMoveSince' | 'startById' | 'firstStartSince'
  // R1-1: the lead rule's stored scope and its key's outcome, and the ready list's bound programmes and step words. The card reads
  // the store through its own coord, as every read here does (slug card-reads-store-through-coord).
  | 'activeBoundProgrammesOf' | 'stepWordsAt' | 'startScopeOf' | 'outcomeBefore'>;

export interface CardFactsDeps {
  readonly coord: CardFactsCoord;
  /** The session's registry record's child mark, or `CARD_REGISTRY_UNREAD` when the registry could not say (the row is
   *  unmeasurable, the registry unlistable): then no role is ruled out, never "not a child" and never "a child". */
  childMark(id: string): Promise<ChildMark | typeof CARD_REGISTRY_UNREAD>;
  /** The registry row's incarnation (`childReclaimGenerationRead`): the key declared intent is stored under. */
  incarnation(id: string): Promise<ChildReclaimGeneration>;
  /** Declared coordinator intent on one incarnation, from the delegation checkpoint (`intentOfCheckpoint`, the one reader,
   *  `declaredIntent.ts`), or `not-ready` while the delegation lane has no ready checkpoint. */
  declaredIntent(id: string, incarnation: string): boolean | 'not-ready';
  /** The private store's text-free reads (a `miss` note's key, and the Overlord's unsettled list), resolved when the card is
   *  gathered; absent or null on a server without the store, where a `message` key reads `unmeasured` and so does the list. */
  readonly messages?: () => CardMessagesPort | null | undefined;
  /** The session's folded work state under one key (session, registry incarnation, run or null), or that it could not be read.
   *  Absent on a server without the store: the card then carries no work state field. */
  readonly workState?: (sessionId: string, incarnation: string, runId: number | null) => { readonly ok: true; readonly state: WorkState } | { readonly ok: false };
  /** Whether the work-state Shadow lanes row is Live; an unreadable or absent row is `false` (F15). */
  readonly workStateLive?: () => boolean;
  /** The ready-list reader (R1-1), bound by the server to `unattendedWiring.ts#readyListFor` over its own plan store and the
   *  watcher's verdicts, at the card's time, with the fleet's pause marker as the registry listing measured it (`unread` when
   *  the listing could not be read); `null` when the server has no store to read. The card decides what an unread marker
   *  means (`readyListFactOf`). Absent on a server without it: the card then carries no `readyList` field, and renders no
   *  Next steps items 3 and 4. */
  readonly readyLists?: (now: number) => Promise<CardReadyReader | null>;
}

/** What the server binds for the card's ready list: the pause marker's word and the reader, asked with `paused`. */
export interface CardReadyReader {
  readonly pause: 'set' | 'clear' | 'unread';
  readonly listOf: (program: string, paused: boolean) => ReadyList;
}

/** The word `readyStepsOf` gives a pause marker it could not read, taken by name (a rename is a compile error here). */
const PAUSE_UNREAD = 'pause-unread' satisfies UnmeasuredReason;

/** One programme's list under the measured pause word. An unread marker asks the reader as if clear and keeps only a `held`
 *  answer (a hold `readyStepsOf` checks before the pause, such as `plan-ended`); anything else is `unmeasured: pause-unread`,
 *  never a list a pause might have stopped (review 6057 F4). */
export function readyListUnder(reader: CardReadyReader, program: string): ReadyList {
  if (reader.pause !== 'unread') return reader.listOf(program, reader.pause === 'set');
  const l = reader.listOf(program, false);
  return l.kind === 'held' ? l : { kind: 'unmeasured', why: PAUSE_UNREAD };
}

/** The private store's reads the card makes, declared by this consumer: a `message` note key's owner (`messageSessionOf`, the
 *  notes' narrow port `NoteKeysMessages`, unchanged), and the Overlord's unsettled list (`unsettledFacts`: facts, never text). */
export type CardMessagesPort = Pick<OperatorModelStore, 'messageSessionOf' | 'unsettledFacts'>;
/** The two noun phrases an unmeasured messages fact may carry, and no other (call 1374): the store could not be read; this
 *  server has no private store. The store's reason is logged at the gather, never carried, because `snapshotFactsJson`
 *  stores a fact whole and the snapshot id is its sha256 (review 3889 F1). */
export const CARD_MESSAGES_UNREAD_WHAT = 'the private store';
export const CARD_MESSAGES_NO_STORE_WHAT = 'the private store, which this server does not have';

/** The Overlord's unsettled messages, facts only, field for field (I8: never trimmed here or on the card). A failed read is
 *  one of the two fixed phrases, and its reason one server log line (the card door gathers once per request, never on a poll,
 *  so the line repeats only as the operator's reads do). */
function overlordMessagesOf(store: CardMessagesPort | null): Fact<readonly CardMessage[]> {
  if (store === null) return unmeasured(CARD_MESSAGES_NO_STORE_WHAT);
  let why: string;
  try {
    const r = store.unsettledFacts();
    if (r.kind === 'measured') return read(r.value.map((m) => ({ id: m.id, at: m.at, term: m.term, state: m.state, cut: m.cut })));
    why = r.why;
  } catch (err) {
    why = err instanceof Error ? err.message : String(err);
  }
  console.warn(`ccrc-server: the card could not read the private store's unsettled messages: ${oneLine(why)}`);
  return unmeasured(CARD_MESSAGES_UNREAD_WHAT);
}

const WORK_STATE_WHAT = 'your work state';

/**
 * The work state's card field (collaboration section 3, Task 6; Q1, F3, F4). ABSENT (`undefined`) unless the row is Live and
 * there is a state worth printing, so a shadow row, an empty or `done` state and a closed run's state leave the facts, the
 * snapshot id and the text as main's. A read that fails is an `unmeasured` fact, never an absent field: the registry
 * incarnation unreadable, the binding unreadable, the entries unreadable. An `absent` incarnation (a stampless writer) holds no
 * key, so no section. The run is the card's own binding read (`bindingsOf(id).card`), keyed as the door keys it: the open run,
 * or the newest bound run when it is terminal (its state is then not printable), else null.
 */
function workStateFactOf(
  deps: CardFactsDeps, id: string, stamp: ChildReclaimGeneration, binding: Incarnation | 'unmeasured',
): Fact<CardWorkState> | undefined {
  if (deps.workState === undefined || deps.workStateLive === undefined) return undefined;
  try { if (!deps.workStateLive()) return undefined; } catch { return undefined; }
  if (stamp.kind === 'absent') return undefined;
  if (stamp.kind === 'unreadable') return unmeasured(`${WORK_STATE_WHAT} (the registry incarnation)`);
  if (binding === 'unmeasured') return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`);
  let run: WorkStateRun;
  let runId: number | null;
  try {
    const r = deps.coord.bindingsOf(id).card(binding);
    if (!r.ok) return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`);
    run = r.openRun !== null ? { kind: 'open', id: r.openRun.id } : r.run !== null ? { kind: 'closed' } : { kind: 'none' };
    runId = r.openRun !== null ? r.openRun.id : r.run !== null ? r.run.id : null;
  } catch { return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`); }
  let state: WorkState;
  try {
    const s = deps.workState(id, stamp.v, runId);
    if (!s.ok) return unmeasured(WORK_STATE_WHAT);
    state = s.state;
  } catch { return unmeasured(WORK_STATE_WHAT); }
  if (!workStatePrintable(state, run)) return undefined;
  return read({
    goal: state.goal, phase: state.phase, reason: state.reason,
    tried: state.tried.map((t) => ({ what: t.what, why: t.why })), artifacts: state.artifacts.map((a) => ({ label: a.label, ref: a.ref })),
    unreadable: state.unreadable,
  });
}

const LEAD_UNREAD_WHAT = 'whether this generation has moved since its start';

/** What ended the handover's lead since the generation's start, or that it could not be read (never folded into "nothing yet"):
 *  the earliest of the session's first move in `programmes`, the card ledger's programmes and the session's bound ones, which the
 *  caller passes (`firstMoveSince`, the one reader of moves), and its first compaction start received after `since` (`firstStartSince`, with no window: review 5906 F4). `since`
 *  and the compaction's time are both `receivedAt`, the server's clock, the clock every move and compaction is compared on
 *  (review 5906 F2; never the hook's `reportedAt`, as `hookReportStore.ts` says of every floor). A move is read with the scope
 *  the generation's mint STORED for the programme (R1-1; spec 2026-12-12 §10.1, §11.3): the record is found by the pair
 *  `startKeyOf(start)` builds, the one builder, and a programme with no stored record counts no move, so the resume stays (the
 *  fail-safe direction); the scope is never rebuilt from the programme's ready list now. An act in a programme outside
 *  the ledger and the session's bound ones never ends the lead (review 5916 F4, call 5413; D-9633). Decides nothing: the rule that a move ends the lead is
 *  the renderer's. */
export function leadMoveOf(
  coord: Pick<CoordStore, 'firstMoveSince' | 'firstStartSince' | 'startScopeOf'>, id: string, programmes: readonly string[], since: number,
  start: StartSource,
): { readonly ok: true; readonly moved: CardNextSteps['moved'] } | { readonly ok: false } {
  try {
    let best: NonNullable<CardNextSteps['moved']> | null = null;
    const key = startKeyOf(start);
    for (const program of programmes) {
      const scope = coord.startScopeOf(id, program, key.startKind, key.at);
      if (scope === null) continue;
      const m = coord.firstMoveSince({ session: id, program, from: since, until: null, scope: scope.scope });
      if (m !== null && (best === null || m.at < best.at)) best = { at: m.at, by: 'move' };
    }
    const compaction = coord.firstStartSince(id, 'compact', since);
    if (!compaction.ok) return { ok: false };
    const s = compaction.row;
    if (s !== null && (best === null || s.receivedAt < best.at)) best = { at: s.receivedAt, by: 'compaction' };
    return { ok: true, moved: best };
  } catch {
    return { ok: false };
  }
}

const READY_LIST_WHAT = 'the ready list';

/** The coordinator's ready list (R1-1, spec §10.1 item 3, §11.1): one entry per programme the registry binds to this session
 *  (`activeBoundProgrammesOf`, by slug; never the open runs' or the ledger's programmes), each the answer of `readyStepsOf`
 *  through the server's reader mapped field for field (no second filter, no reordering) with the step-side word of the step's
 *  open episode now. A pause marker the registry listing could not read keeps a `held` answer and is otherwise unmeasured per
 *  programme (`readyListUnder`); a server with no store to read, or any throw, makes the whole fact unmeasured, never an
 *  empty list. */
async function readyListFactOf(deps: CardFactsDeps & { readonly readyLists: NonNullable<CardFactsDeps['readyLists']> }, id: string, now: number): Promise<Fact<readonly CardReadyProgramme[]>> {
  try {
    const { coord } = deps;
    const programmes = coord.activeBoundProgrammesOf().filter((p) => p.coordinator === id).map((p) => p.program).sort();
    const reader = await deps.readyLists(now);
    if (reader === null) return unmeasured(READY_LIST_WHAT);
    const words = new Map<string, StepSuspension | null>();
    for (const w of coord.stepWordsAt(programmes, now)) words.set(`${w.program}\u0000${w.ticketId}`, w.stepWord);
    return read(programmes.map((programme): CardReadyProgramme => {
      const l: ReadyList = readyListUnder(reader, programme);
      if (l.kind === 'unmeasured') return { programme, list: { kind: 'unmeasured', why: l.why } };
      if (l.kind === 'held') return { programme, list: { kind: 'held', hold: l.hold } };
      return {
        programme,
        list: {
          kind: 'read', hasCurrentPhase: l.hasCurrentPhase, unsequenced: l.counts.unsequenced,
          steps: l.ready.map((s) => ({
            ticketKey: s.ticketKey, title: s.title, epicKey: s.epic.key, phaseKey: s.phase.key, phaseNumber: s.phase.number,
            stepWord: words.get(`${programme}\u0000${s.ticketId}`) ?? null,
          })),
        },
      };
    }));
  } catch {
    return unmeasured(READY_LIST_WHAT);
  }
}

/** The history line's verb (C52). No read names a session's newest node yet (slug history-line-without-a-node). */
export const CARD_HISTORY: CardHistory = { verb: 'ccrc history describe', node: null };
/** The `now` that reads every open item whatever its hold (`itemsFor` leaves out an item held past its `now`): the gatherer
 *  then splits them by `operatorWasShown`, the hold's one rule, at the time of rendering. */
const HOLD_DISREGARDED = Number.MAX_SAFE_INTEGER;
const OUTSTANDING: ReadonlySet<string> = new Set(OUTSTANDING_DELIVERY_STATES);

const read = <T>(value: T): Fact<T> => ({ kind: 'read', value });
const unmeasured = (what: string): Fact<never> => ({ kind: 'unmeasured', what });
/** One read: its value, or `unmeasured` naming `what` when it answered a failure or threw. */
function attempt<T>(what: string, f: () => T | null): Fact<T> {
  try {
    const v = f();
    return v === null ? unmeasured(what) : read(v);
  } catch {
    return unmeasured(what);
  }
}

const cardItemOf = (i: ItemRow, held: boolean): CardItem => ({
  id: i.id, programme: i.program, kind: i.kind, state: i.state, neededBy: i.neededBy, at: i.raisedAt, text: itemPlainText(i.title),
  everTicked: i.tickedAt !== null, held,
});

/** The role read's ports: the store's two reads it makes, and the registry reads the card takes (`CardFactsDeps`). */
export type RoleReadDeps = Omit<CardFactsDeps, 'coord'> & { readonly coord: Pick<CoordStore, 'run' | 'openCoordinatorIds' | 'designationRead'> };
/** One session's role, its reason, the renderer it is drawn by, and the declared-intent fact, which is both a role input
 *  and a card field. */
export interface SessionRoleRead extends CardRole {
  readonly intent: Fact<boolean>;
  /** The designation this read made, for the identity of the generation lookups after it; `unmeasured` fails them closed. */
  readonly designation: DesignationFact | 'unmeasured';
  /** The registry incarnation this read made, so the card's later reads (the work state, Task 6) key by the same read. */
  readonly incarnation: ChildReclaimGeneration;
  /** The child mark this read made, so the card's note keys bind by the same read: the card reads the registry once. */
  readonly child: ChildMark | typeof CARD_REGISTRY_UNREAD;
}

/**
 * ONE ROLE READ (plan `w1a-timers.md` Task 4, slug one-role-read): the card and the timer set door (its cap by role) both
 * call it, so the role is assembled in one place. It reads the child mark, the registry incarnation and declared intent on
 * it, the child's run kind and the open claimants, then `cardRoleOf(roleFactsOf(…))` (L1) decides. A read that fails or
 * throws is kept apart (`CARD_REGISTRY_UNREAD`, an unreadable incarnation, `unmeasured` facts), never folded into "none".
 */
export async function sessionRoleRead(deps: RoleReadDeps, id: string): Promise<SessionRoleRead> {
  const { coord } = deps;
  let child: ChildMark | typeof CARD_REGISTRY_UNREAD;
  try { child = await deps.childMark(id); } catch { child = CARD_REGISTRY_UNREAD; }
  let incarnation: ChildReclaimGeneration;
  try { incarnation = await deps.incarnation(id); } catch { incarnation = { kind: 'unreadable' }; }

  const intent: Fact<boolean> = incarnation.kind === 'absent' ? read(false)
    : incarnation.kind === 'unreadable' ? unmeasured('declared coordinator intent (the registry incarnation)')
    : ((): Fact<boolean> => {
      let r: boolean | 'not-ready';
      try { r = deps.declaredIntent(id, incarnation.v); } catch { return unmeasured('declared coordinator intent'); }
      return r === 'not-ready' ? unmeasured('declared coordinator intent (the delegation checkpoint is not ready)') : read(r);
    })();

  const childRunKind = ((): RunKind | 'unmeasured' => {
    if (child === CARD_REGISTRY_UNREAD || child.kind !== 'child') return 'unmeasured';
    try {
      const r = coord.run(child.runId);
      return r.ok && r.run !== null ? r.run.kind : 'unmeasured';
    } catch { return 'unmeasured'; }
  })();
  let openCoordinators: ReadonlySet<string> | 'unmeasured';
  try { openCoordinators = new Set(coord.openCoordinatorIds()); } catch { openCoordinators = 'unmeasured'; }
  // The designation: an unmeasured read leaves the role unread, as an unlistable registry does (the card's unread arm).
  let designation: DesignationFact | 'unmeasured';
  try { designation = designationFactFrom(coord.designationRead()); } catch { designation = 'unmeasured'; }
  const role = cardRoleOf(child === CARD_REGISTRY_UNREAD || designation === 'unmeasured' ? CARD_REGISTRY_UNREAD : roleFactsOf(id, {
    child, childRunKind, openCoordinators, intentDeclared: intent.kind === 'read' ? intent.value : 'unmeasured', designation,
  }));
  return { ...role, intent, designation, incarnation, child };
}

/** One session's card facts, and the renderer its role is drawn by. `now` is the server's time of rendering: it is
 *  `CardFacts.at`, and the hold filter of `itemsFor` (an item still held is not yet shown to anyone). The role and the
 *  intent fact are `sessionRoleRead`'s. */
export async function gatherCardFacts(deps: CardFactsDeps, who: NoteKeysCaller, now: number):
  Promise<{ readonly facts: CardFacts; readonly renderer: CardRenderer }> {
  // The incarnation reads its own notes' programme keys (programme lifecycle W1 review, S3); a bare id compares the id alone.
  const id = typeof who === 'string' ? who : who.id;
  const { coord } = deps;
  const role = await sessionRoleRead(deps, id);
  const { intent, designation } = role;

  // The runs: the open runs it claims and the open runs it works, each read whole by its id for its state and kind.
  const bindings = coord.bindingsOf(id);
  const claimedOpen = attempt('the runs', () => { const r = bindings.claimant(); return r.ok ? r.siblings : null; });
  const workedOpen = attempt('the runs', () => { const r = bindings.worker(); return r.ok ? r.siblings : null; });
  const runs = attempt<readonly CardRun[]>('the runs', () => {
    if (claimedOpen.kind === 'unmeasured' || workedOpen.kind === 'unmeasured') return null;
    const ids = [...new Set([...claimedOpen.value, ...workedOpen.value].map((r) => r.id))].sort((a, b) => a - b);
    const out: CardRun[] = [];
    for (const runId of ids) {
      const r = coord.run(runId);
      if (!r.ok || r.run === null) return null;
      out.push({ id: runId, programme: r.run.program, wave: r.run.wave, waveOf: r.run.waveOf, state: r.run.state, planPath: null, kind: r.run.kind });
    }
    return out;
  });
  const claims = attempt<readonly CardClaim[]>('the claims', () => coord.activeClaims()
    .filter((c) => c.heldBy === id).map((c) => ({ id: c.id, paths: c.paths, runId: c.runId })));

  // Every open item, the hold disregarded, split by the hold's one rule: an item the operator is shown, and a held one,
  // which only the coordinator whose hold it is (the claimant of the item's run) sees, marked held (ruling F14).
  const allOpen = attempt('the open items', () => coord.itemsFor(null, HOLD_DISREGARDED).open);
  const claimedIds = new Set(claimedOpen.kind === 'read' ? claimedOpen.value.map((r) => r.id) : []);
  const shown = (i: ItemRow): boolean => operatorWasShown(i, now);
  const openItems: Fact<readonly CardItem[]> = allOpen.kind === 'unmeasured' ? allOpen : read(allOpen.value.flatMap((i) =>
    shown(i) ? [cardItemOf(i, false)] : i.runId !== null && claimedIds.has(i.runId) ? [cardItemOf(i, true)] : []));
  const itemsRaised: Fact<readonly CardItem[]> = allOpen.kind === 'unmeasured' ? unmeasured('the items you raised')
    : read(allOpen.value.filter((i) => i.raisedBy === id && shown(i)).map((i) => cardItemOf(i, false)));

  // The programmes: those of the session's open runs and of the items it raised, and, for a session that claims no open
  // run, the programme of the newest run in its series (C51: a coordinator between runs gets its programme's card).
  const ledger = ((): Fact<readonly CardProgramme[]> => {
    if (runs.kind === 'unmeasured' || claimedOpen.kind === 'unmeasured') return unmeasured('the programme ledger (its programmes are read from the runs)');
    if (openItems.kind === 'unmeasured') return unmeasured('the programme ledger (its open items)');
    const slugs = new Set(runs.value.map((r) => r.programme));
    if (itemsRaised.kind === 'read') for (const i of itemsRaised.value) slugs.add(i.programme);
    try {
      if (claimedOpen.value.length === 0) {
        // The newest run in the session's binding series (claimed or worked) gives the programme it is between runs of.
        const series = coord.bindingRunsOf(id);
        if (!series.ok) return unmeasured('the programme ledger (the runs it claimed)');
        const newest = [...series.runs].sort((a, b) => b.id - a.id)[0];
        if (newest !== undefined) {
          const r = coord.run(newest.id);
          if (!r.ok || r.run === null) return unmeasured('the programme ledger (the runs it claimed)');
          slugs.add(r.run.program);
        }
      }
      return read([...slugs].sort().map((slug): CardProgramme => {
        const g = coord.goalsFor(slug);
        // Each goal's `ratified` is its version's verdict (Overlord W1, portfolio B): the In short goal's is the pin's, each
        // definition-of-done line's the version that wrote the list (`doneWhenBy`), read through `ratificationOf`, with who
        // ratified it (review 2240 F8).
        const goalOf = (text: string, r: Ratification): CardGoal => (r.ratified ? { text, ratified: true, ratifiedBy: r.source.kind } : { text, ratified: false });
        const pinR = ratificationOf(g.pinRatification), doneR = ratificationOf(g.doneWhenRatification);
        const goals = [...(g.inShort === null ? [] : [goalOf(g.inShort, pinR)]), ...(g.doneWhen ?? []).map((text) => goalOf(text, doneR))];
        const decisions = g.modifications.map((m) => ({ at: m.at, text: m.ruling === null ? m.text : `${m.text} (ruling: ${m.ruling})` }));
        return { slug, goals, decisions, openItems: openItems.value.filter((i) => i.programme === slug) };
      }));
    } catch {
      return unmeasured('the programme ledger');
    }
  })();

  // One more than the card lists is read, so the card can say that more exist.
  const mailRead = attempt('the outstanding mail', () => coord.outstandingMailFor(id, CARD_MAIL_MAX + 1));
  const mailOutstanding: Fact<readonly CardMail[]> = mailRead.kind === 'unmeasured' ? mailRead : read(mailRead.value
    .slice(0, CARD_MAIL_MAX).map((m) => ({ deliveryId: m.deliveryId, fromId: m.fromId, at: m.at, subject: m.subject, parked: !OUTSTANDING.has(m.state) })));
  const mailMore = mailRead.kind === 'read' && mailRead.value.length > CARD_MAIL_MAX;

  // The notes: the identity's live ones (the identity is the session id: notes stay keyed by it, slug notes-keyed-by-session-id), each with what its key's row is now.
  // By the role read's own child mark, never a second registry read (`continuity-role-read.test.ts`: one read a card).
  const binding = await callerIncarnation(coord, id, async () => role.child);
  const keyOf = noteKeyReader(coord, who, deps.messages?.() ?? undefined, binding);
  const notes = attempt<readonly CardNote[]>('the notes', () => {
    const r = coord.liveNotes(id);
    return !r.ok ? null : r.notes.map((n) => ({
      id: n.id, at: n.at, kind: n.kind, key: noteKeyText(n.key), keyFact: noteKeyFact(keyOf(n.key), id, n.kind), waitsOn: n.waitsOn, next: n.next,
    }));
  });
  // The checkpoint: what the generation the live one replaced stored when the lane renewed it (the renewal act), read only
  // when that generation ended by a renewal (its outcome is `renewed`); a crash, a swap or a wake carries none. A read that
  // failed is `unmeasured`; no live generation, no stored checkpoint or another outcome is a read null.
  const checkpoint = ((): Fact<CardCheckpoint | null> => {
    const what = 'the checkpoint';
    try {
      if (designation === 'unmeasured') return unmeasured(what);
      const identity = identityOf(id, designation);
      const gens = coord.liveGenerations();
      if (!gens.ok) return unmeasured(what);
      const live = gens.rows.find((g) => g.identity === identity);
      if (live === undefined) return read(null);
      const c = coord.checkpointBefore(identity, live.id);
      if (!c.ok) return unmeasured(what);
      if (c.checkpoint === null || c.checkpoint.outcome !== 'renewed') return read(null);
      const { at, handover, notes: held, rulings } = c.checkpoint;
      return read({
        at,
        handover: handover === null ? null : {
          generation: handover.n, dropped: handover.dropped, cautions: handover.note.cautions, tone: handover.note.tone,
          ...(handover.note.resume === undefined ? {} : { resume: handover.note.resume }),
          threads: handover.note.threads.map((t) => ({ ref: noteKeyText(t.ref), waitsOn: t.waitsOn, next: t.next })),
        },
        notes: held.map((n) => ({ id: n.id, at: n.at, kind: n.kind, key: noteKeyText(n.key), waitsOn: n.waitsOn, next: n.next })),
        rulings: rulings.map((r) => ({ at: r.at, source: r.source, subject: r.subject, text: r.text })),
      });
    } catch {
      return unmeasured(what);
    }
  })();

  // The pending timers: the identity's, oldest due first, each note cut to its preview (the one cut, `timerPreview`). The
  // bound session's identity is the role, so its card lists the role's timers (Overlord W1); a rebind's pending body keeps its
  // own id. An unmeasured designation leaves the identity unknown, so the fact is unmeasured, as the checkpoint's is.
  const timers = attempt<readonly CardTimer[]>('your pending timers', () => {
    if (designation === 'unmeasured') return null;
    const r = coord.pendingTimersOf(identityOf(id, designation));
    return !r.ok ? null : r.rows.map((t) => ({ id: t.id, dueAt: t.dueAt, preview: timerPreview(t.note), runId: t.runId, programme: t.programme }));
  });

  // The unsettled operator messages (overlord-v1): asked of the store only when the Overlord's renderer draws the card, and
  // carried only on its facts, so every other card's facts, snapshot JSON and snapshot id are as they were (slug
  // card-messages-field-is-optional).
  const messages = role.renderer === 'overlord' ? overlordMessagesOf(deps.messages?.() ?? null) : undefined;

  // The character's name (delegated rulings PR 1): the name the operator saved for the character in force, read from the face
  // door's rows, and `null` when none is saved. Nothing defaults one, so a name reaches the card only once the operator saved
  // it. On the Overlord's card only, as `messages` is (slug card-messages-field-is-optional).
  const characterName = role.renderer === 'overlord'
    ? attempt<CardCharacterName>('your character name', () => ({ name: coord.faceNames().names[coord.faceSettings().character] ?? null }))
    : undefined;

  // The work state (collaboration section 3): present only while its row is Live and the state is worth printing, so every
  // other card's facts, snapshot JSON and snapshot id are main's (slug card-work-state-field-is-optional). The null card reads none.
  const workState = role.renderer === 'none' ? undefined : workStateFactOf(deps, id, role.incarnation, binding);

  // The next steps (coordinator unattended work M1-2): the coordinator renderer's only, so no other card's facts, snapshot JSON
  // or id move. `since` is the live generation's start as the server received it (its start row's `receivedAt`, read by id);
  // the programmes are the ledger's and the session's bound ones. Any read that fails, or a start row that is gone, is unmeasured.
  const nextSteps = role.renderer !== 'coordinator' ? undefined : ((): Fact<CardNextSteps> => {
    try {
      if (designation === 'unmeasured') return unmeasured(LEAD_UNREAD_WHAT);
      const gens = coord.liveGenerations();
      if (!gens.ok) return unmeasured(LEAD_UNREAD_WHAT);
      const identity = identityOf(id, designation);
      const live = gens.rows.find((g) => g.identity === identity);
      if (live === undefined) return read({ since: null, moved: null });
      if (ledger.kind === 'unmeasured') return unmeasured(LEAD_UNREAD_WHAT);
      const start = coord.startById(live.startId);
      if (!start.ok || start.row === null) return unmeasured(LEAD_UNREAD_WHAT);
      const since = start.row.receivedAt;
      // The key the mint stored its scope under: the outcome the line had BEFORE this generation (null on a first mint, which
      // `startKeyOf` reads as `unmeasured`), never the live row's own, which is null while it is live (slug lead-key-from-mint).
      const before = coord.outcomeBefore(identity, live.id);
      if (!before.ok) return unmeasured(LEAD_UNREAD_WHAT);
      // The programmes a move is read in: the ledger's (the session's runs and raised items) and the session's bound ones, since the
      // mint wrote its scope rows per bound programme and a bound programme with no run is in no ledger. A throw is unmeasured.
      const bound = coord.activeBoundProgrammesOf().filter((p) => p.coordinator === id).map((p) => p.program);
      const programmes = [...new Set([...ledger.value.map((p) => p.slug), ...bound])].sort();
      const lead = leadMoveOf(coord, id, programmes, since, { by: 'mint', outcome: before.outcome, startReportedAt: live.startReportedAt });
      return lead.ok ? read({ since, moved: lead.moved }) : unmeasured(LEAD_UNREAD_WHAT);
    } catch {
      return unmeasured(LEAD_UNREAD_WHAT);
    }
  })();

  // The ready list (R1-1): the coordinator renderer's only, and only on a server that bound the reader, so no other card's facts,
  // snapshot JSON or id move (slug card-ready-list-field-is-optional).
  const readyList = role.renderer === 'coordinator' && deps.readyLists !== undefined
    ? await readyListFactOf({ ...deps, readyLists: deps.readyLists }, id, now) : undefined;

  return {
    renderer: role.renderer,
    facts: {
      sessionId: id, role: role.role, roleWhy: role.roleWhy, at: now, runs, ledger, claims, intent, itemsRaised, mailOutstanding, mailMore,
      notes, checkpoint, timers, history: read(CARD_HISTORY), ...(messages === undefined ? {} : { messages }),
      ...(characterName === undefined ? {} : { characterName }),
      ...(workState === undefined ? {} : { workState }),
      ...(nextSteps === undefined ? {} : { nextSteps }),
      ...(readyList === undefined ? {} : { readyList }),
    },
  };
}
