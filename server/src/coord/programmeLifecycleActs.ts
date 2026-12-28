// L3 adapter, context Coordination: the programme lifecycle's composite acts and reads for its doors (programme lifecycle
// spec 2026-11-24 §5, §6, §8, §11, §13; W2; D-8987, D-8989, D-8992, D-8993). Each `…InTx` runs inside its caller's
// transaction (`CoordStore`'s one-line delegates hold it) and writes through the lifecycle's one writer
// (`programmeLifecycleStore.ts`: the decision, the binding, the placeholder and the events) and the items' one writer
// (`ledgersStore.ts`: the item and its event), so an act and its record are one transaction. It decides nothing a door
// decides: the edge's guards are `programmeEdgePolicy.ts`'s (L1). It names the handle by `import type`.
import type { DatabaseSync } from 'node:sqlite';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { LINEAR_SYNC_PROGRAMME } from '../../../shared/plan.js';
import { ITEM_STATES, OPEN_ITEM_STATES, endProgrammeAction, isEndProgrammeAction } from '../../../shared/ledgers.js';
import {
  type CoordinatorWithoutProgramme, type NoProgrammeWhy, type ProgrammeClaimConflict, type ProgrammeEndOutcome,
  type ProgrammeHistoryEntry, type ProgrammeHistoryEvent,
} from '../../../shared/programmeLifecycle.js';
import { HISTORY_RANK, mergePage, windowOf, type HistoryPageQuery, type HistoryRank, type HistoryWindow, type RankedEvent } from './programmeHistoryPolicy.js';
import * as lifecycle from './programmeLifecycleStore.js';
import type { LifecycleRowFacts } from './programmeLifecycleView.js';
import { itemById, moveItemInTx, raiseItemCheckedInTx, type ItemRow } from './ledgersStore.js';
import { confirmEndDecision } from './programmeEdgePolicy.js';

const TERMINAL_SQL = `('${TERMINAL_RUN_STATES.join("','")}')`;

/** The start door's write (spec §5's start row): a free, well-formed slug (the door shaped it), minted `active` with its
 *  `started` event, and, when a session is named, bound in the same transaction after R11 rule 4: a session that owns a live
 *  real programme, or claims an open run in one it does not own, is refused `owns-another-programme`, naming it; its unfiled
 *  placeholder is withdrawn first, so the partial unique index never fires. Nothing is written on a refusal. */
export function startNamedInTx(
  db: DatabaseSync,
  input: { readonly slug: string; readonly title: string; readonly actor: lifecycle.ProgrammeActor; readonly why: string;
    readonly coordinator: { readonly session: string; readonly uuid: string | null } | null },
  now: number,
): { readonly ok: true } | { readonly ok: false; readonly why: 'slug-taken' | 'owns-another-programme'; readonly by?: string } {
  if (lifecycle.programmeRowOf(db, input.slug) !== null || input.slug === LINEAR_SYNC_PROGRAMME) return { ok: false, why: 'slug-taken' };
  const c = input.coordinator;
  if (c !== null) {
    const owned = lifecycle.ownedLiveProgrammeOf(db, c.session, c.uuid, null) ?? lifecycle.foreignOpenClaimOf(db, c.session, null);
    if (owned !== null) return { ok: false, why: 'owns-another-programme', by: owned };
    const own = lifecycle.programmeOf(db, c.session, c.uuid);
    if (own !== null && own.placeholder === 'unfiled') {
      lifecycle.fileInTx(db, own.slug, { kind: 'withdrawn' }, input.actor, `its coordinator was given ${input.slug}`, now);
    }
  }
  const minted = lifecycle.mintInTx(db, { slug: input.slug, title: input.title, state: 'active', actor: input.actor, why: input.why,
    coordinator: c }, now);
  if (!minted.ok) throw new Error(`startNamedInTx: ${minted.kind} ${minted.by} passed the start's own check`);
  return { ok: true };
}

/** The proposal's raise (spec §8): its decide item and the `end-proposed` event, in one transaction. Returns the item id. */
export function proposeEndInTx(
  db: DatabaseSync,
  input: { readonly slug: string; readonly by: string; readonly outcome: ProgrammeEndOutcome; readonly why: string;
    readonly evidence: readonly string[]; readonly via: 'door' | 'plan';
    readonly item: { title: string; why: string; how: string[]; options: string[]; recommended: number; recommendedWhy: string } },
  now: number,
): number {
  const id = raiseItemCheckedInTx(db, {
    program: input.slug, runId: null, raisedBy: input.by, kind: 'decide', ...input.item, neededBy: 'soon', soonLabel: null,
    secretSlot: null, action: endProgrammeAction(input.outcome), heldUntil: null,
  }, now, 'coordinator');
  lifecycle.appendEventInTx(db, { program: input.slug, edge: 'end-proposed', actor: { kind: 'coordinator', id: input.by },
    why: input.why, detail: { outcome: input.outcome, evidence: input.evidence, item: id, via: input.via } }, now);
  return id;
}

export type ConfirmEndResult =
  | { readonly ok: true; readonly slug: string; readonly outcome: ProgrammeEndOutcome; readonly released: string | null }
  | { readonly ok: false; readonly why: 'not-open' | Exclude<ReturnType<typeof confirmEndDecision>, { ok: true }>['why']; readonly detail: string };

/** The confirm (spec §5's confirm row): the item is an open end proposal; the programme may end (`confirmEndDecision`, L1:
 *  Open, Idle or Paused, readable, no open run, else the item stays open); the item moves `act` and `decideInTx` ends the
 *  programme with the proposal's outcome, its evidence and the item id, which releases the binding (R11 rule 6), all in
 *  one transaction. */
export function confirmEndInTx(db: DatabaseSync, itemId: number, actor: lifecycle.ProgrammeActor, now: number): ConfirmEndResult {
  const item = itemById(db, itemId);
  if (item === null || !isEndProgrammeAction(item.action) || !OPEN_ITEM_STATES.includes(item.state)) {
    return { ok: false, why: 'not-open', detail: `item ${itemId} is not an open end proposal` };
  }
  const row = lifecycle.programmeRowOf(db, item.program);
  if (row === null) return { ok: false, why: 'programme-ended', detail: `programme ${item.program} is gone` };
  const may = confirmEndDecision({ stored: row.state, placeholder: row.placeholder, openRuns: lifecycle.runFactsOf(db, item.program).open });
  if (!may.ok) return { ok: false, why: may.why, detail: `programme ${item.program}: ${may.detail}` };
  const moved = moveItemInTx(db, itemId, 'act', 'operator', {}, now, { programmeHasOpenRun: false });
  if (!moved.ok) return { ok: false, why: 'not-open', detail: `item ${itemId} is ${item.state}` };
  const proposed = proposalEventOf(db, item.program, itemId);
  const outcome = item.action.outcome;
  const d = lifecycle.decideInTx(db, { slug: item.program, to: outcome, edge: 'ended', actor, why: proposed?.why ?? item.why,
    detail: { item: itemId, evidence: proposed?.evidence ?? [], proposedBy: item.raisedBy } }, now);
  if (!d.ok) throw new Error(`confirmEndInTx: ${d.kind} over a live programme`);
  return { ok: true, slug: item.program, outcome, released: d.released };
}

/** The proposal's own `end-proposed` event (its why and evidence), read back for the end it is confirmed into. */
function proposalEventOf(db: DatabaseSync, slug: string, itemId: number): { why: string; evidence: unknown } | null {
  const r = db.prepare(
    "SELECT why, detail FROM programme_events WHERE program = ? AND edge = 'end-proposed' AND json_extract(detail, '$.item') = ? " +
    'ORDER BY id DESC LIMIT 1',
  ).get(slug, itemId) as { why: string; detail: string | null } | undefined;
  if (r === undefined) return null;
  const detail = r.detail === null ? null : JSON.parse(r.detail) as { evidence?: unknown };
  return { why: r.why, evidence: detail?.evidence ?? [] };
}

/** The decline (spec §5's decline row): the item moves `decline` and `end-declined` is recorded, with `dark` (the door's
 *  `flag-off` mark while sign-in is dark) in its detail; the answer names the coordinator bound at this moment (null when
 *  there is none), whom the door mails in this transaction. */
export function declineEndInTx(
  db: DatabaseSync, itemId: number, actor: lifecycle.ProgrammeActor, why: string, now: number,
  dark: Readonly<Record<string, unknown>> = {},
): { readonly ok: true; readonly slug: string; readonly coordinator: string | null; readonly item: ItemRow } | { readonly ok: false; readonly detail: string } {
  const item = itemById(db, itemId);
  if (item === null || !isEndProgrammeAction(item.action)) return { ok: false, detail: `item ${itemId} is not an end proposal` };
  const moved = moveItemInTx(db, itemId, 'decline', 'operator', {}, now, { programmeHasOpenRun: true });
  if (!moved.ok) return { ok: false, detail: `item ${itemId} is ${item.state}, not open` };
  const coordinator = lifecycle.programmeRowOf(db, item.program)?.coordinator ?? null;
  lifecycle.appendEventInTx(db, { program: item.program, edge: 'end-declined', actor, why, detail: { item: itemId, coordinator, ...dark } }, now);
  return { ok: true, slug: item.program, coordinator, item: moved.item };
}

/** The bound coordinator's withdraw of the proposal (spec §5's withdraw row): the item moves `withdraw` and `end-withdrawn`
 *  is recorded. False when the move is refused. */
export function withdrawEndInTx(db: DatabaseSync, item: ItemRow, by: string, now: number): boolean {
  const moved = moveItemInTx(db, item.id, 'withdraw', 'coordinator', {}, now, { programmeHasOpenRun: true });
  if (!moved.ok) return false;
  lifecycle.appendEventInTx(db, { program: item.program, edge: 'end-withdrawn', actor: { kind: 'coordinator', id: by },
    why: 'withdrawn by its coordinator', detail: { item: item.id } }, now);
  return true;
}

/** Withdraw the programme's open end proposal as the system because a run opened (spec §8, `openRun`'s transaction): the
 *  item settles with `why` and `end-withdrawn` is recorded with it. False when none is open. An end closes its proposal
 *  in `decideInTx` instead, recorded on the end's own event. */
export function settleEndProposalInTx(db: DatabaseSync, slug: string, why: string, now: number): boolean {
  const item = lifecycle.openEndProposalOf(db, slug);
  if (item === null) return false;
  const moved = moveItemInTx(db, item.id, 'settle', 'ccrc', { note: why }, now, { programmeHasOpenRun: true });
  if (!moved.ok) return false;
  lifecycle.appendEventInTx(db, { program: slug, edge: 'end-withdrawn', actor: { kind: 'system', id: 'unmeasured' }, why,
    detail: { item: item.id } }, now);
  return true;
}

/** The ids of the programme's open runs (any non-terminal state), lowest first: what an Abandoned end with `abandonRuns` ends. */
export function openRunIdsOf(db: DatabaseSync, slug: string): number[] {
  return (db.prepare(`SELECT id FROM runs WHERE program = ? AND state NOT IN ${TERMINAL_SQL} ORDER BY id`).all(slug) as { id: number }[])
    .map((r) => r.id);
}

/** The sessions that claim an open run of the programme, one each, by id. */
export function openClaimantsOf(db: DatabaseSync, slug: string): string[] {
  return (db.prepare(`SELECT DISTINCT claimedBy AS s FROM runs WHERE program = ? AND claimedBy IS NOT NULL AND state NOT IN ${TERMINAL_SQL} ORDER BY claimedBy`)
    .all(slug) as { s: string }[]).map((r) => r.s);
}

/** What a coordinator start needs of the programme: where its session is started, its title, and where its runs and plan stand. */
export interface ProgrammeStartFacts {
  readonly title: string;
  readonly homeProject: string | null;
  readonly lastWave: number | null;
  readonly plan: { readonly epics: number; readonly tickets: number; readonly ticketsDone: number };
}
export function startFactsOf(db: DatabaseSync, slug: string): ProgrammeStartFacts {
  const p = db.prepare('SELECT title, homeProject FROM programs WHERE slug = ?').get(slug) as { title: string; homeProject: string | null } | undefined;
  if (p === undefined) throw new Error(`startFactsOf: no programme ${slug}`);
  const { w } = db.prepare('SELECT max(wave) AS w FROM runs WHERE program = ?').get(slug) as { w: number | null };
  // Dropped epics and tickets are not work the coordinator is asked to read.
  const { e } = db.prepare("SELECT count(*) AS e FROM plan_epics WHERE program = ? AND state <> 'dropped'").get(slug) as { e: number };
  const t = db.prepare("SELECT count(*) AS n, coalesce(sum(state = 'done'), 0) AS d FROM plan_tickets WHERE program = ? AND state <> 'dropped'")
    .get(slug) as { n: number; d: number };
  return { title: p.title, homeProject: p.homeProject, lastWave: w, plan: { epics: e, tickets: t.n, ticketsDone: t.d } };
}

// ── reads ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

// The story's two sources, read by the whole story (`historyOf`) and by its pages (`historyPageOf`) alike: one SELECT and one
// row mapping each, so the two answers never read a table two ways. `PROGRAMME_EVENTS_OF` binds the slug twice (the programme's
// own events and those of every placeholder filed into it); `RUN_EVENTS_OF` once.
const PROGRAMME_EVENTS_OF = 'SELECT id, program, at, edge, fromState, toState, actorKind, actor, why, session, detail FROM programme_events ' +
  'WHERE (program = ? OR program IN (SELECT slug FROM programs WHERE filedInto = ?))';
const RUN_EVENTS_OF = 'SELECT e.id AS id, e.at AS at, e.runId AS runId, r.wave AS wave, r.kind AS kind, e.fromState AS fromState, ' +
  'e.toState AS toState, e.causedBy AS actor FROM run_events e JOIN runs r ON r.id = e.runId WHERE r.program = ?';
type ProgrammeEventRow = { id: number; program: string; at: number; edge: string; fromState: string | null; toState: string | null;
  actorKind: string; actor: string; why: string; session: string | null; detail: string | null };
type RunEventRow = { id: number; at: number; runId: number; wave: number; kind: string; fromState: string | null; toState: string; actor: string };
const programmeLine = (e: ProgrammeEventRow): Extract<ProgrammeHistoryEntry, { source: 'programme' }> => ({ source: 'programme', at: e.at,
  program: e.program, edge: e.edge, fromState: e.fromState, toState: e.toState, actorKind: e.actorKind, actor: e.actor, why: e.why,
  session: e.session, detail: e.detail === null ? null : JSON.parse(e.detail) as unknown });
const runLine = (r: RunEventRow): Extract<ProgrammeHistoryEntry, { source: 'run' }> => ({ source: 'run', at: r.at, runId: r.runId,
  wave: r.wave, kind: r.kind, fromState: r.fromState, toState: r.toState, actor: r.actor });

/** A programme's story (spec §11): its own events and those of every placeholder filed into it, with its runs' transitions,
 *  oldest first (a tie keeps the programme event before the run's, then insertion order). Null when there is no such row. */
export function historyOf(db: DatabaseSync, slug: string): ProgrammeHistoryEntry[] | null {
  if (lifecycle.programmeRowOf(db, slug) === null) return null;
  const events = db.prepare(`${PROGRAMME_EVENTS_OF} ORDER BY at, id`).all(slug, slug) as ProgrammeEventRow[];
  const runs = db.prepare(`${RUN_EVENTS_OF} ORDER BY e.at, e.id`).all(slug) as RunEventRow[];
  const out: (ProgrammeHistoryEntry & { readonly k: number; readonly id: number })[] = [
    ...events.map((e) => ({ ...programmeLine(e), k: 0, id: e.id })),
    ...runs.map((r) => ({ ...runLine(r), k: 1, id: r.id })),
  ];
  out.sort((a, b) => a.at - b.at || a.k - b.k || a.id - b.id);
  return out.map(({ k: _k, id: _id, ...e }) => e as ProgrammeHistoryEntry);
}

/** One window (`programmeHistoryPolicy.ts#windowOf`) as SQL over a source's instant and id columns, with its values. */
function windowSql(w: HistoryWindow, at: string, id: string): { sql: string; args: number[] } {
  switch (w.kind) {
    case 'all': return { sql: '', args: [] };
    case 'atMost': return { sql: ` AND ${at} <= ?`, args: [w.at] };
    case 'below': return { sql: ` AND ${at} < ?`, args: [w.at] };
    case 'tie': return { sql: ` AND (${at} < ? OR (${at} = ? AND ${id} < ?))`, args: [w.at, w.at, w.id] };
    default: { const _exhaustive: never = w; return _exhaustive; }
  }
}

const CLOSED_ITEM_SQL = `('${ITEM_STATES.filter((s) => !OPEN_ITEM_STATES.includes(s)).join("','")}')`;

/** One page of a programme's history (programme console C4): each asked kind's newest rows after `before`, `limit` at most per
 *  source, merged and cut by `mergePage`. Null when there is no such programme (the whole story's answer). */
export function historyPageOf(db: DatabaseSync, slug: string, q: HistoryPageQuery): { events: ProgrammeHistoryEvent[]; next: string | null } | null {
  if (lifecycle.programmeRowOf(db, slug) === null) return null;
  const read = <R>(rank: HistoryRank, select: string, at: string, id: string, args: readonly (string | number)[]): R[] => {
    const w = windowSql(windowOf(rank, q.before), at, id);
    return db.prepare(`${select}${w.sql} ORDER BY ${at} DESC, ${id} DESC LIMIT ?`).all(...args, ...w.args, q.limit) as R[];
  };
  const sources: RankedEvent[][] = [];
  if (q.kinds.has('lifecycle')) {
    sources.push(read<ProgrammeEventRow>(HISTORY_RANK.lifecycle, PROGRAMME_EVENTS_OF, 'at', 'id', [slug, slug])
      .map((e) => ({ at: e.at, rank: HISTORY_RANK.lifecycle, id: e.id, event: { kind: 'lifecycle', at: e.at, line: programmeLine(e) } })));
  }
  if (q.kinds.has('run')) {
    sources.push(read<RunEventRow>(HISTORY_RANK.run, RUN_EVENTS_OF, 'e.at', 'e.id', [slug])
      .map((r) => ({ at: r.at, rank: HISTORY_RANK.run, id: r.id, event: { kind: 'run', at: r.at, line: runLine(r) } })));
  }
  if (q.kinds.has('checkpoint')) {
    sources.push(read<{ id: number; at: number; key: string; title: string; epicKey: string }>(HISTORY_RANK.checkpoint,
      'SELECT c.id AS id, c.metAt AS at, c.key AS key, c.title AS title, e.key AS epicKey FROM plan_checkpoints c ' +
      'JOIN plan_epics e ON e.id = c.epicId WHERE e.program = ? AND c.metAt IS NOT NULL', 'c.metAt', 'c.id', [slug])
      .map((c) => ({ at: c.at, rank: HISTORY_RANK.checkpoint, id: c.id,
        event: { kind: 'checkpoint', at: c.at, checkpoint: { id: c.id, key: c.key, title: c.title, epicKey: c.epicKey } } })));
  }
  if (q.kinds.has('item')) {
    type ItemEventRow = { id: number; at: number; title: string; kind: string; operatorClass: string | null; state: string };
    const item = (rank: HistoryRank, step: 'raised' | 'settled') => (i: ItemEventRow): RankedEvent => ({ at: i.at, rank, id: i.id,
      event: { kind: 'item', at: i.at, item: { id: i.id, title: i.title, step, itemKind: i.kind, class: i.operatorClass,
        outcome: step === 'settled' ? i.state : null } } });
    const cols = 'SELECT id, title, kind, operatorClass, state, ';
    sources.push(read<ItemEventRow>(HISTORY_RANK.itemRaised, `${cols}raisedAt AS at FROM operator_items WHERE program = ?`,
      'raisedAt', 'id', [slug]).map(item(HISTORY_RANK.itemRaised, 'raised')));
    sources.push(read<ItemEventRow>(HISTORY_RANK.itemSettled,
      `${cols}closedAt AS at FROM operator_items WHERE program = ? AND state IN ${CLOSED_ITEM_SQL} AND closedAt IS NOT NULL`,
      'closedAt', 'id', [slug]).map(item(HISTORY_RANK.itemSettled, 'settled')));
  }
  if (q.kinds.has('call')) {
    sources.push(read<{ id: number; at: number; class: string; chosen: string; runId: number | null }>(HISTORY_RANK.call,
      'SELECT id, at, class, chosen, runId FROM coordinator_calls WHERE program = ?', 'at', 'id', [slug])
      .map((c) => ({ at: c.at, rank: HISTORY_RANK.call, id: c.id,
        event: { kind: 'call', at: c.at, call: { id: c.id, class: c.class, chosen: c.chosen, runId: c.runId } } })));
  }
  return mergePage(sources, q.limit);
}

/** The lifecycle facts of every programme row but the reserved one, for the programmes read (spec §15). */
export function lifecycleRowsOf(db: DatabaseSync): LifecycleRowFacts[] {
  const rows = db.prepare(
    'SELECT slug, title, state, placeholder, coordinator, coordinatorUuid FROM programs WHERE slug != ? ORDER BY slug',
  ).all(LINEAR_SYNC_PROGRAMME) as { slug: string; title: string; state: string; placeholder: string | null; coordinator: string | null;
    coordinatorUuid: string | null }[];
  const conflicts = conflictsOf(db);
  return rows.map((r) => ({ ...r, ...lifecycle.runFactsOf(db, r.slug), conflict: conflicts.get(r.slug) ?? null }));
}

/** Spec §13's conflicts, derived at each read, never stored: every live real programme whose open runs a session other than
 *  its binding claims. `programme-several-claimants` when two or more sessions hold its open runs, else
 *  `session-in-several`. A conflict leaves the list the moment its runs' claimants equal the binding. */
export function conflictsOf(db: DatabaseSync): Map<string, ProgrammeClaimConflict> {
  const claims = db.prepare(
    `SELECT DISTINCT r.program AS program, r.claimedBy AS s FROM runs r JOIN programs p ON p.slug = r.program ` +
    `WHERE r.state NOT IN ${TERMINAL_SQL} AND r.claimedBy IS NOT NULL AND p.placeholder IS NULL AND p.slug != ? ` +
    "AND p.state NOT IN ('done', 'abandoned') AND (p.coordinator IS NULL OR p.coordinator != r.claimedBy) ORDER BY r.program, r.claimedBy",
  ).all(LINEAR_SYNC_PROGRAMME) as { program: string; s: string }[];
  const by = new Map<string, string[]>();
  for (const c of claims) by.set(c.program, [...(by.get(c.program) ?? []), c.s]);
  const out = new Map<string, ProgrammeClaimConflict>();
  for (const [program, claimants] of by) {
    out.set(program, { kind: claimants.length > 1 ? 'programme-several-claimants' : 'session-in-several', claimants });
  }
  return out;
}

/** Every session that has been a coordinator (a `coordinator` event named it incoming), owns no live programme now (an
 *  unfiled placeholder counts as owning one) and claims no open run (a conflict's party is listed in its conflict), with
 *  why it has none and since when, from the newest event that took its programme away (spec §6). Keyed on the session id;
 *  the door filters out sessions the registry no longer lists. */
export function coordinatorsWithoutProgrammeOf(db: DatabaseSync): CoordinatorWithoutProgramme[] {
  const sessions = (db.prepare(
    "SELECT DISTINCT session FROM programme_events WHERE edge = 'coordinator' AND session IS NOT NULL ORDER BY session",
  ).all() as { session: string }[]).map((r) => r.session);
  const out: CoordinatorWithoutProgramme[] = [];
  for (const s of sessions) {
    if (lifecycle.programmeOf(db, s, null) !== null) continue;
    const claims = db.prepare(`SELECT 1 AS x FROM runs WHERE claimedBy = ? AND state NOT IN ${TERMINAL_SQL} LIMIT 1`).get(s);
    if (claims !== undefined) continue;
    const lost = db.prepare(
      'SELECT program, at, edge, json_extract(detail, \'$.to\') AS too FROM programme_events WHERE ' +
      "(edge = 'coordinator' AND json_extract(detail, '$.from') = ?) OR (edge = 'ended' AND json_extract(detail, '$.released') = ?) " +
      "OR (edge = 'withdrawn' AND json_extract(detail, '$.coordinator') = ?) ORDER BY at DESC, id DESC LIMIT 1",
    ).get(s, s, s) as { program: string; at: number; edge: string; too: string | null } | undefined;
    if (lost === undefined) continue;
    const why: NoProgrammeWhy = lost.edge === 'ended' ? 'ended' : lost.edge === 'withdrawn' ? 'withdrawn'
      : lost.too === null ? 'released' : 'handed-over';
    out.push({ session: s, why, since: lost.at, last: lost.program });
  }
  return out;
}
