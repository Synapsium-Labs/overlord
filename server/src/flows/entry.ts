// The engine's entry into the block a reported outcome leads to (Kit wave 15, plan `2026-12-03-kit-flows-engine-live.md`
// Decisions 1 to 3, task B1). Ring: L1, context Coordination (C5): pure, no I/O, no store and no clock. The outcome door
// (`outcomeRoute.ts`, L4) reads the row's state and the programme's run facts, asks here, and hands the answer to the store's
// one write (`flowsStore.ts#recordFlowEntry`), which records the row and, for a send, queues the mail in one transaction.
//
// PROTOCOL BLOCKS AND MEASURED GATES ARE OBSERVATIONS (spec §5, §11): a `next` that is a protocol step or a PR-state or attested
// gate is `observe <step>` or `measure <gate>` whatever the row says, and nothing is sent. Only an instruction or skill block (a
// send) or, since Kit wave 16, an approval gate (a raise of the operator's item) is entered, and only while the `flows-engine`
// row is Live; in Shadow its entry is `shadow` and the run facts are not even read. The engine writes no run.
//
// THE TARGET is the session the block's role names (Decision 1's table): the coordinator is the session that reported; a
// worker is the session of the programme's current work run, while that run is active; a reviewer is the session of its one
// open review run. A target that cannot be named is `held <why>`, decided once and never retried. A prompt naming a value
// the door does not have is held too (`held missing <vars>`): a prompt with an unfilled `{{var}}` is never sent.
//
// THE STORED ENTRY IS THE ANSWER (review 4868 N1): `entered` below is what the row records and the door answers, word for
// word; a send's words carry the mail id, which only the store's transaction knows, so they are made by `enteredSent`.
import { ACTIVE_RUN_STATES } from '../../../shared/api.js';
import { FLOW_STEP_SUBJECT, renderFlowPrompt, type FlowBlock, type FlowDoc, type FlowVar } from '../../../shared/flows.js';
import { ITEM_OPTIONS_MAX } from '../../../shared/ledgers.js';
import type { RaiseItemInput } from '../coord/ledgersStore.js';
import { approvalItemOf } from './gatePass.js';
import { currentWorkRun, type FlowWorkRun } from './position.js';

/** The session roles a block can be entered for; `operator` is no session (validator rule 5: only a gate has it). */
export type FlowEntryRole = 'coordinator' | 'worker' | 'reviewer';

/** One work run with the session dispatch minted for it (null until dispatch mints the workspace). */
export interface FlowEntryWorkRun extends FlowWorkRun { sessionId: string | null }

/** The one programme's run facts the entry reads (`flowsStore.ts#flowEntryFacts`): its work runs and its OPEN review runs,
 *  each with its session. Read only while the row is Live. */
export interface FlowEntryFacts {
  works: readonly FlowEntryWorkRun[];
  /** The programme's review runs outside the terminal states, in any order. */
  reviews: readonly { id: number; sessionId: string | null }[];
  /** Kit wave 16 (D-9713): the programme's OPEN items raised for an approval gate, one per gate block at most. */
  openGateItems: readonly { blockId: string; itemId: number }[];
}

/** The mail a send queues: `toId` is the session, `run` the envelope's programme and wave. */
export interface FlowEntrySendMail {
  role: FlowEntryRole; toId: string; runId: number | null;
  run: { program: string; wave: number | null; waveOf: number | null } | null;
  subject: string; body: string;
}

export type FlowEntryDecision =
  | { entry: 'shadow' | 'observe' | 'measure' | 'held'; entered: string }
  | ({ entry: 'send' } & FlowEntrySendMail)
  /** Kit wave 16: an approval gate's item for the operator; the store raises it and records `enteredRaised(itemId)`. */
  | { entry: 'raise'; item: RaiseItemInput }
  | { refuse: 'key-required'; detail: string };

/** What the entry's write does besides the row: record the decided words, send the step's mail, or raise the approval gate's
 *  item (Kit wave 16), which the row then links by `gateItemId`. Declared here, beside the decision it is made from, and
 *  re-exported by `flowsStore.ts`, so imports point inward (final review I1). */
export type FlowEntryWriteInput = { kind: 'record'; entered: string } | ({ kind: 'send' } & FlowEntrySendMail)
  | { kind: 'raise'; item: RaiseItemInput };

/** A decision the store can write: every one but the refusal of a keyless live send. */
export type FlowEntryWritable = Exclude<FlowEntryDecision, { refuse: 'key-required' }>;

/** The ONE mapping from a decided entry to the store's write input (final review I1): the outcome door and the tick door both
 *  call it, so neither repeats the three arms. */
export function entryWriteOf(d: FlowEntryWritable): FlowEntryWriteInput {
  if (d.entry === 'raise') return { kind: 'raise', item: d.item };
  if (d.entry === 'send') { const { entry: _send, ...mail } = d; return { kind: 'send', ...mail }; }
  return { kind: 'record', entered: d.entered };
}

export interface FlowEntryInput {
  /** The pinned version's document and the block the reported outcome leads to (`decideOutcome`'s `next`). */
  doc: FlowDoc; next: string;
  /** The pin, for the body's footer line. */
  flowId: number; version: number;
  /** The row's state: Shadow, or Live with the programme's run facts read for it. */
  engine: { live: false } | { live: true; facts: FlowEntryFacts };
  /** The reporting session, the programme's bound coordinator (the door checked it by its current uuid). */
  reporter: string;
  slug: string;
  /** Whether the report carries a `key` (Decision 3: a live send requires one). */
  hasKey: boolean;
  /** The kickoff prefix of each role's brief, handed in by the door's registration (nothing under `flows/` imports the
   *  dispatch module, a run writer). */
  prefixes: { worker: string; reviewer: string };
}

/** A send's stored entry and the door's `entered`, made inside the store's transaction once the mail id exists. */
export const enteredSent = (role: FlowEntryRole, toId: string, mailId: number): string => `sent ${role} ${toId} mail ${mailId}`;

/** The variable the live entry fills that the door's shadow verdict cannot: the run's id, from the step's run (`decideEntry`'s
 *  `vars`; the door fills `programme.slug` for both). */
const ENTRY_FILLS: readonly string[] = ['run.id'] satisfies readonly FlowVar[];

/** Whether a recorded shadow verdict (`outcome.ts#wouldSendOf`) names a value Live would hold it for (review 4899 F2): its
 *  `missing=` list names a variable other than the one the entry fills. No list, or `missing=none`, is not held. */
export function shadowVerdictHolds(wouldSend: string): boolean {
  const list = / missing=(\S+)$/.exec(wouldSend)?.[1];
  if (list === undefined || list === 'none') return false;
  return list.split(',').some((v) => !ENTRY_FILLS.includes(v));
}

/** Whether `next` is a block the engine enters (an instruction, a skill or, since Kit wave 16, an approval gate): the only
 *  `next` for which `decideEntry` reads the row and the run facts, so the door reads the facts only then (a protocol step, a
 *  PR-state or attested gate or a missing block answers the same whatever the row says, and a store read that cannot answer
 *  must not refuse an observation). */
export function entersStep(doc: FlowDoc, next: string): boolean {
  const b = doc.blocks.find((x) => x.id === next);
  return b?.kind === 'instruction' || b?.kind === 'skill' || (b?.kind === 'gate' && b.gate?.kind === 'approval');
}

/** The engine's state as it stands once the operator's tick has settled the gate item `itemId` (D-9735, review 6019 F1): that
 *  item no longer holds its gate (D-9713), so a gate whose outcome leads back to itself raises a fresh item. The tick door reads
 *  the facts before its transaction, while the item is still open, and decides the next entry against these. Pure. */
export function engineAfterSettling(engine: FlowEntryInput['engine'], itemId: number): FlowEntryInput['engine'] {
  if (!engine.live) return engine;
  return { live: true, facts: { ...engine.facts, openGateItems: engine.facts.openGateItems.filter((o) => o.itemId !== itemId) } };
}

const held = (why: string): FlowEntryDecision => ({ entry: 'held', entered: `held ${why}` });
const isActive = (state: string): boolean => (ACTIVE_RUN_STATES as readonly string[]).includes(state);

type Target = { toId: string; run: { id: number; wave: number | null; waveOf: number | null } | null } | { why: string };

function targetOf(role: FlowEntryRole, facts: FlowEntryFacts, reporter: string): Target {
  const work = currentWorkRun(facts.works);
  // `currentWorkRun` answers one of `works`, so the session is read off the same row.
  const workRow = work === null ? null : facts.works.find((w) => w.id === work.id) ?? null;
  if (role === 'coordinator') return { toId: reporter, run: workRow };
  if (role === 'worker') {
    if (workRow === null || !isActive(workRow.state) || workRow.sessionId === null) return { why: 'no-session worker' };
    return { toId: workRow.sessionId, run: workRow };
  }
  if (facts.reviews.length > 1) return { why: 'ambiguous reviewer' };
  const review = facts.reviews[0];
  if (review === undefined || review.sessionId === null) return { why: 'no-session reviewer' };
  return { toId: review.sessionId, run: { id: review.id, wave: workRow?.wave ?? null, waveOf: workRow?.waveOf ?? null } };
}

/** An approval gate as `next` (Kit wave 16, Decision 2): Shadow records `shadow`; Live holds more outcomes than an item holds
 *  (`too-many-outcomes <n>`, no key needed), holds a gate that already has an open item (`open-item <id>`, D-9713, before the
 *  key check), refuses a keyless report as a send does, and otherwise raises the item (the current work run's id, else null). */
function decideApprovalEntry(i: FlowEntryInput, b: FlowBlock): FlowEntryDecision {
  if (!i.engine.live) return { entry: 'shadow', entered: 'shadow' };
  if (b.outcomes.length > ITEM_OPTIONS_MAX) return held(`too-many-outcomes ${b.outcomes.length}`);
  const open = i.engine.facts.openGateItems.find((o) => o.blockId === b.id);
  if (open !== undefined) return held(`open-item ${open.itemId}`);
  if (!i.hasKey) return keyRequired();
  const runId = currentWorkRun(i.engine.facts.works)?.id ?? null;
  return { entry: 'raise', item: approvalItemOf({ doc: i.doc, block: b, flowId: i.flowId, version: i.version, slug: i.slug, runId }) };
}

const keyRequired = (): FlowEntryDecision =>
  ({ refuse: 'key-required', detail: 'the flows engine is live and this report enters a step: it needs a key (1 to 80 of A-Z a-z 0-9 . _ : -) so a repeat sends nothing again' });

/** The entry: `observe`/`measure` for a protocol step or a gate, `shadow` while the row is not Live, `held <why>`, a send,
 *  or a refusal of a live send that carries no key (400 before any write). A `next` naming no block and an `operator` role
 *  are held rather than thrown (D-9307): a published version's validator rules both out, and holding keeps the door total. */
export function decideEntry(i: FlowEntryInput & { hasKey: true }): FlowEntryWritable;
export function decideEntry(i: FlowEntryInput): FlowEntryDecision;
export function decideEntry(i: FlowEntryInput): FlowEntryDecision {
  const b = i.doc.blocks.find((x) => x.id === i.next);
  if (b === undefined) return held(`no-block ${i.next}`);
  if (b.kind === 'protocol') return { entry: 'observe', entered: `observe ${b.step ?? b.id}` };
  if (b.kind === 'gate' && b.gate?.kind === 'approval') return decideApprovalEntry(i, b);
  if (b.kind === 'gate') return { entry: 'measure', entered: `measure ${b.gate?.kind ?? 'gate'}` };
  if (!i.engine.live) return { entry: 'shadow', entered: 'shadow' };
  const role = b.role;
  if (role === 'operator') return held('no-session operator');
  const t = targetOf(role, i.engine.facts, i.reporter);
  if ('why' in t) return held(t.why);
  const vars: Partial<Record<FlowVar, string>> = { 'programme.slug': i.slug, ...(t.run === null ? {} : { 'run.id': String(t.run.id) }) };
  const r = renderFlowPrompt(b, vars);
  if (r.missing.length > 0) return held(`missing ${r.missing.join(',')}`);
  if (!i.hasKey) return keyRequired();
  const prefix = role === 'worker' ? i.prefixes.worker : role === 'reviewer' ? i.prefixes.reviewer : '';
  const body = `${prefix}${r.text}\n\n(flow ${i.flowId} version ${i.version}, step ${b.id})`;
  return {
    entry: 'send', role, toId: t.toId, runId: t.run?.id ?? null,
    run: t.run === null ? null : { program: i.slug, wave: t.run.wave, waveOf: t.run.waveOf },
    subject: FLOW_STEP_SUBJECT, body,
  };
}
