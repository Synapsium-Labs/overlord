// The flow canvas's pure geometry and decisions (Kit wave 18, plan decision 6). Ring L1: no React, no api, no DOM. It imports
// types, and the words (`flowWords.ts`, also L1) a failed programmes read says.
import type { FlowBlock, FlowDoc, FlowProgrammeRow } from '../../../shared/flows';
import { FLOW_PROGRAMMES_BAD_ROW, FLOW_PROGRAMMES_NO_LIST, failWord } from './flowWords';

/** A step's drawn size, in the diagram's pixels. */
export const STEP_W = 176;
export const STEP_H = 64;
/** The radius of an outcome handle's transparent hit circle: the diagram draws it and `linkRelease` decides by it. */
export const HANDLE_HIT_R = 12;

/** A client point in the diagram's own pixels, given the svg's box on the screen (`getBoundingClientRect`). The svg has no
 *  viewBox, so one diagram pixel is one CSS pixel. The caller reads the box at each move and at the release, so a scroll
 *  during a drag does not move the point. */
export function toDiagram(origin: { left: number; top: number }, client: { x: number; y: number }): { x: number; y: number } {
  return { x: client.x - origin.left, y: client.y - origin.top };
}

/** The step a point falls on, by the blocks' own stored places: the last block in the document whose `STEP_W` by `STEP_H` box
 *  holds the point, edges included, so the one drawn on top wins; null over no step. The connect gesture's hit test (Kit wave
 *  18). */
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

/** What the release of a pointer drag from an outcome handle means. `handle` is the handle's centre, `press` the point where the
 *  pointer went down (anywhere in the handle's hit circle) and `at` the pointer's own point at release, all in diagram pixels.
 *  The release is a `press`, the handle's click, when it is within the hit circle of the handle's centre (on the edge too), or
 *  within `slop` of the point the pointer went down (strictly less, as the step move's own slop is: a movement under it is a
 *  click). `slop` is the pointer's own, which the caller picks for a mouse or a finger. Beyond both, over no step is `missed`,
 *  and over a step a `connect` to it, the source's own step included: a deliberate release in its own step's body is a loop the
 *  validator judges (call 5833). The handle sits on its step's bottom edge and the circle's upper half lies over the step's
 *  body, so without the two a short slide would land there and write a loop by accident; a press near the circle's edge whose
 *  release is at least the slop from its press, into the body, still connects. */
export function linkRelease(doc: FlowDoc, handle: { x: number; y: number }, press: { x: number; y: number }, at: { x: number; y: number }, slop: number): { kind: 'press' } | { kind: 'missed' } | { kind: 'connect'; to: string } {
  if (Math.hypot(at.x - handle.x, at.y - handle.y) <= HANDLE_HIT_R) return { kind: 'press' };
  if (Math.hypot(at.x - press.x, at.y - press.y) < slop) return { kind: 'press' };
  const to = blockAt(doc, at);
  return to === null ? { kind: 'missed' } : { kind: 'connect', to };
}

/** Whether a waiting connection still names an outcome the draft has: false for none, for a step that is gone and for an
 *  outcome it no longer has. */
export function wireLive(doc: FlowDoc, w: { block: string; outcome: string } | null): boolean {
  return w !== null && doc.blocks.some((b) => b.id === w.block && b.outcomes.includes(w.outcome));
}

/** Whether Escape has a connection to end: a handle waiting whose outcome the draft still has, or a pointer drag from one that
 *  Escape has not already cancelled. A wire or a link that is merely set, with its outcome gone, is no connection: Escape is
 *  then the browser's (Kit wave 18, fix round 2: F2). */
export function escapeEnds(doc: FlowDoc, wire: { block: string; outcome: string } | null, link: { block: string; outcome: string; off: boolean } | null): boolean {
  return wireLive(doc, wire) || (link !== null && !link.off && wireLive(doc, link));
}

/** What a press of step `id` means: while a connection waits (`pending`, already live) the step is its target; otherwise the
 *  step is selected. */
export function pressMeans<W extends { block: string; outcome: string }>(pending: W | null, id: string): { kind: 'connect'; wire: W; to: string } | { kind: 'select'; id: string } {
  return pending === null ? { kind: 'select', id } : { kind: 'connect', wire: pending, to: id };
}

export type FlowProgrammesRows = FlowProgrammeRow[] | 'loading' | { failed: string };

/** `rows` are the last good answer (or `loading`, or the first read's failure). `stale` is the newest failure's word while the
 *  rows shown come from an earlier read, null after a good one: a failure never clears good rows, and never hides itself. */
export interface FlowProgrammesView { rows: FlowProgrammesRows; stale: string | null }

/** What one answer of the programmes read does to the view. A good answer is `{ programmes: [...] }` of objects and replaces the
 *  rows. An answer with no list, or a list holding anything that is not an object (a `null`, a number, a string, an array), is
 *  a failed read, never an empty list and never a throw. A failure after a good read keeps the rows and says why they may be
 *  old; a failure with no good read yet is the rows' own failure. */
export function readProgrammes(prev: FlowProgrammesView, outcome: { ok: true; raw: unknown } | { ok: false; err: unknown }): FlowProgrammesView {
  let why: string;
  if (outcome.ok) {
    const list = (outcome.raw as { programmes?: unknown } | null)?.programmes;
    if (Array.isArray(list) && list.every((r) => typeof r === 'object' && r !== null && !Array.isArray(r))) return { rows: list as FlowProgrammeRow[], stale: null };
    why = failWord(new Error(Array.isArray(list) ? FLOW_PROGRAMMES_BAD_ROW : FLOW_PROGRAMMES_NO_LIST));
  } else {
    why = failWord(outcome.err);
  }
  return Array.isArray(prev.rows) ? { rows: prev.rows, stale: why } : { rows: { failed: why }, stale: null };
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
