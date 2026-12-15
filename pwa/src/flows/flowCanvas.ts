// The flow canvas's pure geometry and reads (Kit wave 18, plan decision 6). Ring L1: no React, no api, no DOM.
import type { FlowDoc, FlowProgrammeRow } from '../../../shared/flows';

/** A step's drawn size, in the diagram's pixels. */
export const STEP_W = 176;
export const STEP_H = 64;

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
