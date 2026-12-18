/** The card hand's press model (L1, pure: no imports, no timers, no I/O, and it never changes a state it is given).
 *
 *  Review 4409 E1: the hand kept ONE press for every pointer, so a second finger's press overwrote the first's, and one
 *  pointer's release or tap ended the other's. Review 4409 E2: a keyboard's click (pointer id -1, detail 0) landed a
 *  touch press that was still waiting for its own click. Desktop polish wave 271: the hand now holds one press per
 *  pointer, keyed by its pointer id (insertion order is the press order), and a click, a tap, a release and a context
 *  menu each name the press they belong to. `useCardHand` (`FleetCards.tsx`) owns the listeners and the timers; this
 *  module decides what each event does to the hand and to the presses.
 *
 *  A press carries what it said and what any focus move since said (`next`, applied when its tap lands) and what focus
 *  alone said (`focus`, applied when it ends with no click). A focus move by any pointer is recorded on every press that
 *  is down, by design: the browser has one focus. A `HandSaid` is a card (a string), no card (null: the hand is off every
 *  card) or keep the hand (undefined: nothing said).
 *
 *  Review 6336 F2 (wave 271's fix round 1), a stale press: a primary touch or pen press ends every other held press of
 *  its own pointer type with a focus end (the hand takes what focus alone said), because a primary pointer means no
 *  other pointer of that type is down. That ends a press whose release was lost (a touch whose up and cancel never came
 *  would otherwise hold its card until the window's blur). The model is never told of a release, so it cannot tell such
 *  a press from a tap that was released and still waits for its click or its landing: the rule ends that tap too, and it
 *  never lands (review 6340 F1; `main`'s one slot lost such a tap the same way). A mouse press, a second finger's press
 *  and a press of any other pointer type end nothing. */

/** What a read says: a card, no card, or keep the hand (`undefined`). */
export type HandSaid = string | null | undefined;

/** One press that is down. `card`: the card it is down on, held beside the hand until the press ends. */
export interface HandPress {
  readonly card: string | null;
  readonly pointerType: string;
  readonly next: HandSaid;
  readonly focus: HandSaid;
}

/** The hand and the presses that are down, by pointer id. The map's insertion order is the press order. */
export interface HandState {
  readonly hand: string | null;
  readonly presses: ReadonlyMap<number, HandPress>;
}

export const HAND_AT_REST: HandState = { hand: null, presses: new Map() };

export type HandEvent =
  | { kind: 'read'; said: HandSaid }
  | { kind: 'press'; pointerId: number; pointerType: string; primary: boolean; card: string | null; said: HandSaid }
  | { kind: 'landed'; pointerId: number }
  | { kind: 'unclicked'; pointerId: number }
  | { kind: 'unclicked-all' };

/** The press `pointerId` had is over; the hand takes `said` unless it is undefined. */
function ended(s: HandState, pointerId: number, said: 'next' | 'focus'): HandState {
  const press = s.presses.get(pointerId);
  if (press === undefined) return s;
  const presses = new Map(s.presses);
  presses.delete(pointerId);
  const taken = press[said];
  return { hand: taken === undefined ? s.hand : taken, presses };
}

export function handStep(s: HandState, e: HandEvent): HandState {
  switch (e.kind) {
    case 'read': {
      if (e.said === undefined) return s;
      if (s.presses.size === 0) return { hand: e.said, presses: s.presses };
      const presses = new Map<number, HandPress>();
      for (const [id, p] of s.presses) presses.set(id, { card: p.card, pointerType: p.pointerType, next: e.said, focus: e.said });
      return { hand: s.hand, presses };
    }
    case 'press': {
      let base = s;
      if (e.primary && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
        for (const [id, p] of s.presses) {
          if (id !== e.pointerId && p.pointerType === e.pointerType) base = ended(base, id, 'focus');
        }
      }
      // Removed, then set last: a re-press of one pointer is the newest.
      const presses = new Map(base.presses);
      presses.delete(e.pointerId);
      presses.set(e.pointerId, { card: e.card, pointerType: e.pointerType, next: e.said, focus: undefined });
      return { hand: base.hand, presses };
    }
    case 'landed': return ended(s, e.pointerId, 'next');
    case 'unclicked': return ended(s, e.pointerId, 'focus');
    case 'unclicked-all': return [...s.presses.keys()].reduce((acc, id) => ended(acc, id, 'focus'), s);
  }
}

/** The cards the operator's hand is on: the hand's and every press's, no card left out. */
export function handCards(s: HandState): ReadonlySet<string> {
  const cards = new Set<string>();
  if (s.hand !== null) cards.add(s.hand);
  for (const p of s.presses.values()) if (p.card !== null) cards.add(p.card);
  return cards;
}

/** The press a click lands: a pointer id lands that press if it is down, else none (a keyboard's -1, another
 *  pointer's id); no id lands the newest press when the click has a detail (a pointer's), else none (a keyboard's). */
export function clickedPress(
  s: HandState, click: { readonly pointerId: number | undefined; readonly detail: number },
): number | null {
  if (click.pointerId !== undefined) return s.presses.has(click.pointerId) ? click.pointerId : null;
  if (click.detail <= 0) return null;
  const down = [...s.presses.keys()];
  return down.length === 0 ? null : down[down.length - 1]!;
}

/** The presses a context menu ends: the named pointer's if it is down, else none; no pointer named: every press. */
export function menuPresses(s: HandState, pointerId: number | undefined): readonly number[] {
  if (pointerId === undefined) return [...s.presses.keys()];
  return s.presses.has(pointerId) ? [pointerId] : [];
}
