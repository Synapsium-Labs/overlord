// The approval gate's two decisions (Kit wave 16, plan `2026-12-14-kit-flows-w4b-gates`, Decision 2). Ring: L1, context
// Coordination (C5): pure, no I/O, no store and no clock. `approvalItemOf` builds the item the engine raises for the operator
// when a reported outcome leads into an approval gate; `decideGatePass` reads the operator's answer to it. The doors (L4) raise
// the item and tick it; neither writes here.
import type { FlowBlock, FlowDoc } from '../../../shared/flows.js';
import { ITEM_OPTIONS_MAX, ITEM_TITLE_MAX, answerChoiceOf, type ItemState } from '../../../shared/ledgers.js';
import type { RaiseItemInput } from '../coord/ledgersStore.js';

const RECORDS_LINE = 'ccrc records your choice on the Flows page and tells the coordinator.';
const RECOMMENDED_WHY = 'Listed first in the flow; ccrc does not judge this step, you do.';

/** The note of the settle that closes a gate's item on the operator's tick (D-9735, ruling R11): the answer is final. */
export const GATE_ITEM_SETTLED_NOTE = 'the operator answered this approval gate; it is final and needs no confirmation';

/** The key of the outcome row a gate's tick writes (one per item). It starts with `#`, which the coordinator's report key
 *  grammar (`outcome.ts#KEY_RE`, A-Z a-z 0-9 . _ : -) cannot produce, so no coordinator report can take it first. */
export const gateTickKey = (itemId: number): string => `#gate-item-${itemId}`;

/** The item for an approval gate of 1 to `ITEM_OPTIONS_MAX` outcomes: two or more are a `decide` item whose options are the
 *  outcomes in the flow's order; one is a `do` item (its tick passes the one outcome). Class O8 (see the item's `classProof`), and no action (an action blocks the tick). Throws `RangeError` for a block that is not an
 *  approval gate and for a count outside 1 to 6: the caller (`entry.ts#decideEntry`) holds those and never asks. */
export function approvalItemOf(i: {
  doc: FlowDoc; block: FlowBlock; flowId: number; version: number; slug: string; runId: number | null;
}): RaiseItemInput {
  const { doc, block, flowId, version, slug, runId } = i;
  if (block.kind !== 'gate' || block.gate?.kind !== 'approval') throw new RangeError(`approvalItemOf: ${block.id} is not an approval gate`);
  const n = block.outcomes.length;
  if (n < 1 || n > ITEM_OPTIONS_MAX) throw new RangeError(`approvalItemOf: ${block.id} has ${n} outcomes, an item holds 1 to ${ITEM_OPTIONS_MAX}`);
  const leads = (outcome: string): string => doc.edges.find((e) => e.from === block.id && e.outcome === outcome)?.to ?? 'nowhere';
  const how = block.outcomes.length === 1
    ? [`Tick it to pass the gate: it leads to ${leads(block.outcomes[0]!)}.`, RECORDS_LINE]
    : [...block.outcomes.map((o) => `${o}: leads to ${leads(o)}.`), RECORDS_LINE];
  return {
    program: slug, runId, raisedBy: 'ccrc', kind: n === 1 ? 'do' : 'decide',
    // Cut by code points, as `endRequest.ts#endRequestTitle` does: never half of a surrogate pair.
    title: [...`${block.title} (${slug})`].slice(0, ITEM_TITLE_MAX).join(''),
    why: `Programme ${slug} reached the approval gate "${block.title}" in flow "${doc.title}" (flow ${flowId} version ${version}, step ${block.id}). The flow waits for your answer.`,
    how,
    options: n === 1 ? null : [...block.outcomes],
    neededBy: 'soon', soonLabel: null, secretSlot: null, action: null,
    ...(n === 1 ? {} : { recommended: 0, recommendedWhy: RECOMMENDED_WHY }),
    operatorClass: 'O8',
    classProof: `The operator reserved this choice by writing the approval gate "${block.title}" into flow ${flowId} version ${version} (step ${block.id}).`,
  };
}

/** The sentence a coordinator's refused confirm, return or withdraw of an approval gate's item gets, decided by the item's
 *  CURRENT state (review 6027 M1): an open item is not yet answered, a done one was. Null for every other state (withdrawn,
 *  dismissed, checking): the door then sends its generic `item <id> cannot be <verbed> from here`. `verbed` is the past participle. */
export function gateItemNotOpenDetail(state: ItemState, id: number, verbed: string): string | null {
  if (state === 'open') return `item ${id} is an approval gate's: the operator answers it, and it settles on their answer, so it cannot be ${verbed} from here (D-9735)`;
  if (state === 'done') return `item ${id} is an approval gate's: the operator answered it, and it settled on their answer, so it cannot be ${verbed} from here (D-9735)`;
  return null;
}

/** The operator's answer to a gate's item: the outcome it passes and the block that outcome leads to. A one-outcome gate
 *  passes its outcome whatever the answer is (null or the operator's note); two or more need the answer's choice (`answerChoiceOf`: the
 *  text before a decide tap's note) to be one of the outcomes. A block that is not an approval gate, and an outcome with no edge, refuse. */
export function decideGatePass(i: { doc: FlowDoc; blockId: string; answer: string | null }):
  { ok: true; outcome: string; next: string } | { ok: false; detail: string } {
  const block = i.doc.blocks.find((b) => b.id === i.blockId);
  if (block === undefined || block.kind !== 'gate' || block.gate?.kind !== 'approval') {
    return { ok: false, detail: `${i.blockId} is not an approval gate of the pinned flow` };
  }
  const outcome = block.outcomes.length === 1 ? block.outcomes[0]! : block.outcomes.find((o) => o === (i.answer === null ? null : answerChoiceOf(i.answer)));
  if (outcome === undefined) return { ok: false, detail: `answer one of: ${block.outcomes.join(', ')}` };
  const edge = i.doc.edges.find((e) => e.from === block.id && e.outcome === outcome);
  if (edge === undefined) return { ok: false, detail: `${block.id}'s ${outcome} leads nowhere in the pinned flow` };
  return { ok: true, outcome, next: edge.to };
}
