// The box-and-members step both skins read (left-panel-programme-first; plan 2026-12-15, Task 1). Lifted unchanged from
// Instrument's Status view (`statusGroups.ts#statusView`, Task G3, D-7333), so the Status view and the left panel read
// one derivation of "which coordinators are boxes, and who works in each". Nothing here renders.
//
// Given the fleet's tree (`fleetTree`), each card's open work is its programmes' boxes (G2's `programmeBoxes`). A box's
// members are its children on its own card, then its far workers: rows of other cards' `elsewhere` whose claimant is the
// box, each in its card's order and read with the hue of the programme it works for. A spawn is no member: this model
// draws sessions only. A box whose coordinator is measured dead (`coordinatorPresence` over `coordOf`, the same lookup
// the orphan marker reads: 'hibernated' and an unmeasured presence are not gone) is GONE: it still draws, but it heads
// none of its workers, which stay rows of their own, so it has no members and only its own coordinator's ask makes it
// need you (G3's fix-round 2 ruling). `drawn` is every id a box draws: each head, gone ones included, and each member.
import type { FleetSession } from '../../../shared/api';
import type { FleetTreeGroup } from './fleetTree';
import {
  boxNeeds, boxOrder, boxState, programmeBoxes, rowRun, type BoxState, type ProgHue, type ProgrammeBoxView,
} from './programmeBoxes';
import { coordinatorPresence } from './presence';
import { operatorAsk } from './rollup';
import { runLastMove } from './runWords';

/** What a box's state reads besides the runs (Task G1c, D-7380; the same three inputs `cardBoxes` takes for a project card):
 *  the instant it is read at, the stall watch's own quiet time (null when the runs frame carries none, so no box stalls,
 *  D-7376) and the operator's pause (D-7373, the coord frame's). */
export interface BoxClock {
  readonly now: number;
  readonly quietMs: number | null;
  readonly paused: boolean;
}

/** No threshold and no pause: a view handed no clock reads every box moving. */
export const NO_CLOCK: BoxClock = { now: 0, quietMs: null, paused: false };

/** One session working in a box, with the hue of the programme it works for (undefined when no hue is known for it). */
export interface BoxMember { readonly session: FleetSession; readonly hue: ProgHue | undefined }

/** A programme box: G2's view and state, the project card it belongs to, and its members. */
export interface FleetBox {
  readonly view: ProgrammeBoxView;
  readonly state: BoxState;
  readonly project: string;
  /** Every member: its children on its own card, then its far workers, each in its card's order. Empty for a gone box. */
  readonly members: readonly BoxMember[];
  /** Its coordinator is measured dead: it heads none of its workers, which are rows of their own with the orphan marker. */
  readonly gone: boolean;
}

/** The fleet's boxes in `boxOrder` (by rank, then the longest quiet first among boxes whose move is known; a box with an
 *  unknown move keeps the tree's card order within its rank), and the ids they draw. A box's move is its runs'
 *  (`runLastMove`) and its state is `boxState`'s over `clock`, as on its project card (Task G1c, D-7380). `coordOf` and
 *  `frameSeen` are what the orphan marker reads: a coordinator they measure dead keeps none of its workers. */
export function fleetBoxes(
  tree: readonly FleetTreeGroup[], coordOf: (id: string) => FleetSession | null, frameSeen: boolean, clock: BoxClock,
): { readonly boxes: readonly FleetBox[]; readonly drawn: ReadonlySet<string> } {
  const cards = tree.map((g) => ({
    project: g.project, runs: [...g.runs, ...g.claimed], prog: programmeBoxes(g.rows, g.runs, g.claimed, runLastMove, g.hues),
  }));
  // Each box's members: its children on its own card, and its far workers, rows of other cards' `elsewhere`. Each is
  // read on the card that draws it, with the hue of the programme it works for. A spawn is no member: the Status view
  // draws sessions only.
  const heads = new Set(cards.flatMap(({ prog }) => prog.boxes.map((b) => b.coordinatorId)));
  const gone = new Set([...heads].filter((id) => {
    const presence = coordinatorPresence(id, coordOf(id), frameSeen);
    return presence === 'dead';
  }));
  const members = new Map<string, BoxMember[]>();
  // A box's own children first, then its far workers, each in its card's order.
  const placed = [
    ...cards.flatMap((c) => c.prog.boxes.flatMap((b) => b.children.map((row) => [c, b.coordinatorId, row] as const))),
    ...cards.flatMap((c) => c.prog.elsewhere.map((row) => [c, rowRun(row, c.runs)?.claimedBy ?? null, row] as const)),
  ];
  for (const [{ runs, prog }, by, row] of placed) {
    if (by === null || !heads.has(by) || gone.has(by) || row.kind !== 'session') continue;
    const member = { session: row.session, hue: prog.hues.get(rowRun(row, runs)?.program ?? '') };
    members.set(by, [...(members.get(by) ?? []), member]);
  }
  // Drawn by a box: its coordinator, as its head, and every member, in its tray or nowhere.
  const drawn = new Set([...heads, ...[...members.values()].flat().map((m) => m.session.id)]);
  const boxes = cards.flatMap(({ project, prog }) => prog.boxes.map((view): FleetBox => {
    const mine = members.get(view.coordinatorId) ?? [];
    return {
      view, project, members: mine,
      // A gone box's children are rows of their own, so only its coordinator's own ask makes it need you.
      state: boxState(view, gone.has(view.coordinatorId) ? operatorAsk(view.coordinator)
        : boxNeeds(view) || mine.some((m) => operatorAsk(m.session)), clock.now, clock.quietMs, clock.paused),
      gone: gone.has(view.coordinatorId),
    };
  })).sort(boxOrder);
  return { boxes, drawn };
}
