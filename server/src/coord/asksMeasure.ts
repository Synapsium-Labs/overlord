// The asks measure (programme console spec 2026-12-15 §5.4 item 3, wave C3). Ring L1, context C5: pure, no store, no clock (the
// caller hands `now`). The ONE reader of what a programme's items say about its asking: the store hands every item raised in the
// window with its moves (`ledgersStore.ts#askFactsSince`), and this decides which were shown, answered, sent back or withdrawn.
//
// "SENT BACK" is C2's act ("Decide this yourself", spec §5.4 item 1): an operator `withdraw` on an item that is withdrawn. No door
// writes one before C2 lands (`ITEM_TRANSITIONS` gives `withdraw` to the coordinator), so until then the figure reads 0 and every
// withdrawn item counts as withdrawn; C2 makes its act's event match `isSentBack`, or changes this one predicate.
import { ASKS_WINDOW_MS, operatorShownAt, type AsksMeasure, type ItemEventAct, type ItemActor, type ItemState } from '../../../shared/ledgers.js';

/** One item as the measure reads it: the hold rule's three times, its state and its moves (oldest first). */
export interface AskFacts {
  readonly raisedAt: number; readonly heldUntil: number | null; readonly closedAt: number | null; readonly state: ItemState;
  readonly events: readonly { readonly act: ItemEventAct | string; readonly actor: ItemActor | string }[];
}

/** The operator's acts that answer an item: a tick (with its answer or note), and the act or decline of an item with an action. */
const ANSWERING_ACTS: readonly string[] = ['tick', 'act', 'decline'] satisfies readonly ItemEventAct[];

/** Whether the operator answered the item: an answering act of theirs is in its history. A dismiss is not an answer. */
export const isAnswered = (f: AskFacts): boolean => f.events.some((e) => e.actor === 'operator' && ANSWERING_ACTS.includes(e.act));

/** Whether the operator sent the item back to its coordinator ("Decide this yourself"): it is withdrawn, by the operator. */
export const isSentBack = (f: AskFacts): boolean =>
  f.state === 'withdrawn' && f.events.some((e) => e.act === 'withdraw' && e.actor === 'operator');

/** The measure over the items raised at or after `now - ASKS_WINDOW_MS` that the operator was shown by `now` (the hold rule,
 *  `operatorShownAt`): an item settled inside its hold, or still held, never asked the operator anything. */
export function asksMeasureOf(items: readonly AskFacts[], now: number): AsksMeasure {
  const since = now - ASKS_WINDOW_MS;
  const asked = items.filter((f) => {
    const shownAt = operatorShownAt(f);
    return f.raisedAt >= since && shownAt !== null && shownAt <= now;
  });
  const answered = asked.filter(isAnswered).length;
  const sentBack = asked.filter((f) => !isAnswered(f) && isSentBack(f)).length;
  const withdrawn = asked.filter((f) => f.state === 'withdrawn' && !isAnswered(f) && !isSentBack(f)).length;
  return { since, raised: asked.length, answered, sentBack, withdrawn };
}
