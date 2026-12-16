// The operator's "Move to vN" decisions (Kit wave 17; plan `docs/superpowers/plans/2026-12-15-kit-flows-move-vn.md`,
// Decisions 3 to 6, D-9753, D-9754, D-9755). Ring: L1, context Coordination (C5): pure, no I/O. A programme pins one flow
// version; the operator moves it to a newer published one after a preview. This file decides what the preview shows, where
// the programme lands, what refuses the move and what the coordinator is told. The store and the route (L3, L4) read the
// facts, ask these and act on the answer; they compare nothing themselves.
import {
  flowMoveSeenOf, renderFlowPrompt, type FlowDoc, type FlowMovePreview, type FlowPosition, type FlowMoveSource, type FlowMoveMappingKind,
} from '../../../shared/flows.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import { LEDGER_ROUTE_REFUSALS } from '../../../shared/refusal.js';
import type { FlowNeedsView } from '../../../shared/kit.js';
import { needsRefusalOf, type DoorRefusal } from './doors.js';

/** The two shapes of a move's body, `decideMoveBody`'s answers less `ok`. */
export type MoveBody =
  | { apply: false; from: number; to: number }
  | { apply: true; from: number; to: number; current: string | null; source: FlowMoveSource | null;
      mapping: FlowMoveMappingKind; target: string | null; block: string | null };

export type MoveRefusal = DoorRefusal | { ok: false; refusal: 'programme-ended' | 'superseded'; detail: string };

/** The step a programme is at, and whose word says so: a coordinator's report (`report`) or the runs (`run`). */
export type CurrentBlock = { blockId: string; source: FlowMoveSource };

/** The block the newer of the last reported outcome and the last move led to; a tie goes to the move; null for neither.
 *  The newer record leads even when its block is null (a move that placed nothing), so an older outcome's block never
 *  outlives a move. */
export function ledBlockOf(
  outcome: { nextBlock: string; at: number } | null, move: { toBlock: string | null; at: number } | null,
): string | null {
  if (outcome === null) return move === null ? null : move.toBlock;
  if (move === null) return outcome.nextBlock;
  return move.at >= outcome.at ? move.toBlock : outcome.nextBlock;
}

/** Where the programme is now. A led block that is a non-protocol block of the document is the coordinator's word
 *  (`report`); a protocol block is an observation of the run machine, so the position answers it (`run`). */
export function currentFlowBlockOf(doc: FlowDoc, position: FlowPosition, led: string | null): CurrentBlock | null {
  const ledBlock = led === null ? undefined : doc.blocks.find((b) => b.id === led);
  if (ledBlock !== undefined && ledBlock.kind !== 'protocol') return { blockId: ledBlock.id, source: 'report' };
  return position.blockId === null ? null : { blockId: position.blockId, source: 'run' };
}

/** What a move from `from` to `to` would do. `positionOnTo` is the caller's read of the runs against the newer document
 *  (`position.ts#flowPositionOf`), which finds a protocol block by its step, so a renamed id still lands. */
export function flowMovePreviewOf(i: {
  from: FlowDoc; to: FlowDoc; fromVersion: number; toVersion: number; current: CurrentBlock | null; positionOnTo: FlowPosition;
}): FlowMovePreview {
  const titleIn = (d: FlowDoc, id: string): string | null => d.blocks.find((b) => b.id === id)?.title ?? null;
  const kept = i.current !== null && i.current.source === 'report' ? i.to.blocks.find((b) => b.id === i.current!.blockId) : undefined;
  const mapping: FlowMovePreview['mapping'] = i.current !== null && i.current.source === 'report'
    ? kept !== undefined
      ? { kind: 'maps', blockId: kept.id, title: kept.title }
      : { kind: 'pick', options: i.to.blocks.map((b) => ({ blockId: b.id, title: b.title })) }
    : { kind: 'run', position: i.positionOnTo };
  const changedPrompts: FlowMovePreview['changedPrompts'] = [];
  for (const after of i.to.blocks) {
    const before = i.from.blocks.find((b) => b.id === after.id);
    if (before === undefined) continue;
    const b = renderFlowPrompt(before, {}).text;
    const a = renderFlowPrompt(after, {}).text;
    if (a !== b) changedPrompts.push({ blockId: after.id, title: after.title, before: b, after: a });
  }
  return {
    from: i.fromVersion, to: i.toVersion,
    current: i.current === null ? null : { blockId: i.current.blockId, title: titleIn(i.from, i.current.blockId), source: i.current.source },
    mapping, changedPrompts,
    removedBlocks: i.from.blocks.filter((b) => !i.to.blocks.some((t) => t.id === b.id)).map((b) => ({ blockId: b.id, title: b.title })),
  };
}

const refuse = (refusal: 'bad-request' | 'not-found' | 'conflict', detail: string): DoorRefusal => ({ ok: false, refusal, detail });

/** The words for an approval gate's item that is still open: the decider's refusal and the store's `held` answer (the
 *  door) both say them, spelled here once. */
export function moveHeldDetail(g: { itemId: number; blockId: string; version: number }): string {
  return `item ${g.itemId} waits on the approval gate ${g.blockId} of version ${g.version}: answer or dismiss it, then move`;
}

/** Whether the move may go ahead, and where it lands, in the refusal order of the plan (first match answers). An apply is
 *  bound to the preview the operator saw: it carries the four facts of `flowMoveSeenOf`, and any that differs from the
 *  fresh preview's is `superseded`, before the pick checks. A preview
 *  (`apply: false`) answers the same pass shape after the checks that need no `current`; `toBlock` is null for a pick, since
 *  nothing is picked yet, and for a run mapping, which records no block (see the `run` case). */
export function decideMove(i: {
  pinVersion: number | null; programmeState: string; published: readonly number[]; body: MoveBody;
  /** Null: the caller could not compute one (no pin, or `to` not published), which the earlier checks refuse first. */
  preview: FlowMovePreview | null;
  openGateItem: { itemId: number; blockId: string; version: number } | null;
  /** Kit wave 19: the target version's needs against the kit store, or null when the caller read none (no needs port, or `to` not
   *  read: the earlier checks refuse that case). Only the target's needs refuse a move: a programme already pinned to a version
   *  with needs can still leave it. */
  toNeeds: FlowNeedsView | null;
}): { ok: true; toBlock: string | null; picked: boolean } | MoveRefusal {
  const { body, preview } = i;
  if (i.pinVersion === null) return refuse('conflict', 'the programme follows no flow');
  if (isEnded(i.programmeState)) {
    return { ok: false, refusal: LEDGER_ROUTE_REFUSALS.programmeEnded, detail: 'the programme has ended, so its flow pin no longer moves' };
  }
  if (body.to <= body.from) return refuse('conflict', `version ${body.to} is not newer than version ${body.from}`);
  if (!i.published.includes(body.to)) return refuse('not-found', `version ${body.to} is not published`);
  if (i.pinVersion !== body.from) return { ok: false, refusal: 'superseded', detail: `the programme now pins version ${i.pinVersion}` };
  if (i.openGateItem !== null) {
    return refuse('conflict', moveHeldDetail(i.openGateItem));
  }
  // Kit wave 19: the target's needs, through the one rule Publish and the default ask, before the preview is shown or applied.
  if (i.toNeeds !== null) {
    const needs = needsRefusalOf(i.toNeeds);
    if (needs !== null) return needs;
  }
  // No preview reaches here only when the caller could not compute one; the checks above refuse its two known causes first.
  if (preview === null) return refuse('conflict', `the move to version ${body.to} has no preview`);
  const now = preview.current?.blockId ?? null;
  const mapping = preview.mapping;
  if (body.apply) {
    // The apply is bound to what the preview showed: all four facts, not the step id alone. A report that now names the step
    // the runs placed it at changes `source` (and so the landing) under an unchanged id; that is a different preview, so
    // it answers `superseded` here, before any pick check can answer a pick the operator was never offered.
    const seen = flowMoveSeenOf(preview);
    if (body.current !== seen.current || body.source !== seen.source || body.mapping !== seen.mapping || body.target !== seen.target) {
      return { ok: false, refusal: 'superseded',
        detail: `the programme moved on since the preview: it is now at ${now ?? 'no step'}${seen.source === null ? ''
          : `, as ${seen.source === 'report' ? 'a coordinator report says' : 'its runs say'}`}` };
    }
    if (mapping.kind === 'pick') {
      if (body.block === null) return refuse('bad-request', `block: version ${body.to} has no step ${now}; pick one of its steps`);
      if (!mapping.options.some((o) => o.blockId === body.block)) return refuse('bad-request', `block: version ${body.to} has no step ${body.block}`);
    } else if (body.block !== null) {
      return refuse('bad-request', `block: only when version ${body.to} lacks the current step`);
    }
  }
  switch (mapping.kind) {
    case 'maps': return { ok: true, toBlock: mapping.blockId, picked: false };
    // A run mapping records no block: the runs decide, and `ledBlockOf` lets this newer null lead, so the next move reads
    // the runs again. A block the runs placed it at is usually a non-protocol one, which `currentFlowBlockOf` would read
    // back on the next move as the coordinator's own report.
    case 'run': return { ok: true, toBlock: null, picked: false };
    case 'pick': return body.apply ? { ok: true, toBlock: body.block, picked: true } : { ok: true, toBlock: null, picked: false };
  }
}

/** The system mail's words to the coordinator after a move: where it is and that a sent step keeps its words. It never
 *  carries a step's prompt (the coordinator's ruling A); the engine sends the next step's prompt when it enters it. */
export function flowMoveNoticeOf(i: {
  slug: string; flowId: number; from: number; to: number; preview: FlowMovePreview; toBlock: string | null; picked: boolean;
}): string {
  const at = (id: string, title: string | null | undefined): string => (title ? `${id} (${title})` : id);
  const mapping = i.preview.mapping;
  let where: string;
  switch (mapping.kind) {
    case 'maps': where = `You are at step ${at(mapping.blockId, mapping.title)}.`; break;
    case 'pick': {
      const id = i.toBlock ?? '';
      const title = mapping.options.find((o) => o.blockId === id)?.title;
      where = `Version ${i.to} has no step ${i.preview.current?.blockId ?? ''}; the operator placed you at step ${at(id, title)}.`;
      break;
    }
    case 'run': {
      const p = mapping.position;
      where = p.blockId === null
        ? `Where you are is read from your runs: ${p.why}.`
        : `You are at step ${at(p.blockId, p.blockTitle)}, read from your runs: ${p.why}.`;
      break;
    }
  }
  return [
    `The operator moved programme ${i.slug} from flow ${i.flowId} version ${i.from} to version ${i.to}.`,
    where,
    `A step already sent keeps its words; report outcomes against version ${i.to}'s steps from now on.`,
  ].join('\n');
}
