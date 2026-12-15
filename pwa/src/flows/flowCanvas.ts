// The flow canvas's pure geometry and reads (Kit wave 18, plan decision 6). Ring L1: no React, no api, no DOM.
import type { FlowBlock, FlowDoc, FlowProgrammeRow } from '../../../shared/flows';

/** A step's drawn size, in the diagram's pixels. */
export const STEP_W = 176;
export const STEP_H = 64;

/** The step a point falls on, by the blocks' own stored places: the last block in the document whose `STEP_W` by `STEP_H` box
 *  holds the point, edges included, so the one drawn on top wins; null over no step. The connect gesture's hit test (Kit wave
 *  18), which needs no DOM measurement. */
export function blockAt(doc: FlowDoc, p: { x: number; y: number }): string | null {
  for (let i = doc.blocks.length - 1; i >= 0; i--) {
    const b = doc.blocks[i]!;
    if (p.x >= b.at.x && p.x <= b.at.x + STEP_W && p.y >= b.at.y && p.y <= b.at.y + STEP_H) return b.id;
  }
  return null;
}

/** Where each of a step's outcome handles sits, relative to the step: on its bottom edge, the first 16 px in from the right,
 *  the rest leftwards 28 px apart. Above six outcomes the gap shrinks evenly so every handle stays between 16 and
 *  `STEP_W - 16`. */
export function outcomeHandles(b: FlowBlock): { outcome: string; x: number; y: number }[] {
  const right = STEP_W - 16;
  const n = b.outcomes.length;
  const gap = n > 6 ? (right - 16) / (n - 1) : 28;
  return b.outcomes.map((outcome, i) => ({ outcome, x: right - i * gap, y: STEP_H }));
}

/** The programmes standing on one step: their titles in the read's order, and whether the step is the programme's end. */
export interface LiveHere { titles: string[]; ended: boolean }

/** Where each programme stands, keyed by the draft's step id. A position names a block of the programme's PINNED version;
 *  ids are stable within a flow (design §4), so the dot is drawn on the draft's step with that id. A row with no position
 *  (an older server's), a `null` position or block, or a block the draft no longer has is skipped: it is listed in the
 *  section below the canvas and drawn nowhere (D-9803). `ended` is the draft's protocol `end` step. */
export function livePositionsOf(rows: readonly FlowProgrammeRow[], doc: FlowDoc): ReadonlyMap<string, LiveHere> {
  const blocks = new Map(doc.blocks.map((b) => [b.id, b]));
  const here = new Map<string, LiveHere>();
  for (const r of rows) {
    // `== null`: a JSON null, or an absent field, reads as not arrived, never a throw.
    const id = (r.position as FlowProgrammeRow['position'] | null | undefined)?.blockId;
    if (id == null) continue;
    const block = blocks.get(id);
    if (block === undefined) continue;
    const at = here.get(id) ?? { titles: [], ended: block.kind === 'protocol' && block.step === 'end' };
    at.titles.push(r.title);
    here.set(id, at);
  }
  return here;
}
