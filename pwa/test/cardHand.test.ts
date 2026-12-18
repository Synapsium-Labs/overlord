// The card hand's press model (review 4409 E1, E2; desktop polish wave 271): one press per pointer, so a second finger
// neither overwrites nor ends another's press, and a keyboard's click lands no touch press. Pure: no DOM, no timers.
import { describe, expect, it } from 'vitest';
import {
  HAND_AT_REST, clickedPress, handCards, handStep, menuPresses,
  type HandEvent, type HandState,
} from '../src/fleet/cardHand';

const run = (...events: HandEvent[]): HandState => events.reduce(handStep, HAND_AT_REST);
// A press is a primary mouse press unless it says otherwise: a mouse press ends no other press.
const press = (
  pointerId: number, card: string | null, said: string | null | undefined = card,
  pointerType = 'mouse', primary = true,
): HandEvent => ({ kind: 'press', pointerId, pointerType, primary, card, said });
// A press whose own read said nothing (the hand is kept).
const mute = (pointerId: number, card: string | null, pointerType = 'mouse'): HandEvent =>
  ({ kind: 'press', pointerId, pointerType, primary: true, card, said: undefined });
const ids = (s: HandState): number[] => [...s.presses.keys()];

describe('the card hand model', () => {
  it('a read with no press down moves the hand', () => {
    const s = run({ kind: 'read', said: 'project-a' });
    expect(s.hand).toBe('project-a');
    expect(handStep(s, { kind: 'read', said: undefined })).toEqual(s);
  });

  it('a read while presses are down moves no hand and is recorded on every press', () => {
    const s = run(press(2, 'project-a'), press(3, 'project-b'), { kind: 'read', said: 'project-z' });
    expect(s.hand).toBeNull();
    expect(s.presses.get(2)).toMatchObject({ next: 'project-z', focus: 'project-z' });
    expect(s.presses.get(3)).toMatchObject({ next: 'project-z', focus: 'project-z' });
  });

  it('two presses are two entries, and each card is held', () => {
    const s = run({ kind: 'read', said: 'project-h' }, press(2, 'project-z'), press(3, 'project-a'));
    expect(ids(s)).toEqual([2, 3]);
    expect(handCards(s)).toEqual(new Set(['project-h', 'project-z', 'project-a']));
  });

  it('one pointer\'s tap lands its own press only', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'), { kind: 'landed', pointerId: 3 });
    expect(s.hand).toBe('project-a');
    expect(ids(s)).toEqual([2]);
    expect(handCards(s).has('project-z')).toBe(true);
  });

  it('one pointer\'s release with no click ends its own press only', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'), { kind: 'unclicked', pointerId: 2 });
    expect(ids(s)).toEqual([3]);
    expect(handCards(s).has('project-a')).toBe(true);
    expect(handCards(s).has('project-z')).toBe(false);
  });

  it('a click lands its own pointer\'s press; a keyboard click lands none', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'));
    expect(clickedPress(s, { pointerId: 3, detail: 1 })).toBe(3);
    expect(clickedPress(s, { pointerId: -1, detail: 0 })).toBeNull();
    expect(clickedPress(s, { pointerId: 9, detail: 1 })).toBeNull();
    expect(clickedPress(s, { pointerId: -1, detail: 1 })).toBeNull();
  });

  it('a landing or release of a pointer with no press down changes nothing', () => {
    const s = run(press(2, 'project-z'));
    expect(handStep(s, { kind: 'landed', pointerId: 7 })).toEqual(s);
    expect(handStep(s, { kind: 'unclicked', pointerId: 7 })).toEqual(s);
  });

  it('a press that ends with nothing said keeps the hand', () => {
    const down = run({ kind: 'read', said: 'project-a' }, mute(2, 'project-z'));
    for (const kind of ['unclicked', 'landed'] as const) {
      const s = handStep(down, { kind, pointerId: 2 });
      expect(s.hand).toBe('project-a');
      expect(s.presses.size).toBe(0);
    }
  });

  it('a click with no pointer id lands the newest press when it is a pointer\'s, none when it is a keyboard\'s', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'));
    expect(clickedPress(s, { pointerId: undefined, detail: 1 })).toBe(3);
    expect(clickedPress(s, { pointerId: undefined, detail: 0 })).toBeNull();
    expect(clickedPress(HAND_AT_REST, { pointerId: undefined, detail: 1 })).toBeNull();
  });

  it('a re-press of one pointer replaces its entry and is the newest', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'), press(2, 'project-b'));
    expect(ids(s)).toEqual([3, 2]);
    expect(s.presses.get(2)?.card).toBe('project-b');
  });

  it('a context menu ends its own pointer\'s press, every press when it names none, none for the keyboard', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'));
    expect(menuPresses(s, 2)).toEqual([2]);
    expect(menuPresses(s, undefined)).toEqual([2, 3]);
    expect(menuPresses(s, -1)).toEqual([]);
  });

  it('the window\'s blur ends every press, each with what focus said', () => {
    const s = run(press(2, 'project-z'), press(3, 'project-a'), { kind: 'read', said: 'project-b' });
    const ended = handStep(s, { kind: 'unclicked-all' });
    expect(ended.presses.size).toBe(0);
    expect(ended.hand).toBe('project-b');
    // an undefined focus leaves the hand as it was at that step
    const quiet = handStep(run({ kind: 'read', said: 'project-h' }, press(2, 'project-z')), { kind: 'unclicked-all' });
    expect(quiet.hand).toBe('project-h');
  });

  it('a primary touch press ends an earlier touch press, and the hand takes what focus said for it', () => {
    const s = run(
      { kind: 'read', said: 'project-h' }, press(2, 'project-z', 'project-z', 'touch'),
      { kind: 'read', said: 'project-b' }, press(3, 'project-a', 'project-a', 'touch'),
    );
    expect(ids(s)).toEqual([3]);
    expect(s.hand).toBe('project-b');
    expect(handCards(s).has('project-z')).toBe(false);
    // nothing said by focus: the hand is kept
    const quiet = run({ kind: 'read', said: 'project-h' }, mute(2, 'project-z', 'touch'), press(3, 'project-a', 'project-a', 'touch'));
    expect(quiet.hand).toBe('project-h');
    expect(ids(quiet)).toEqual([3]);
  });

  it('a primary touch press ends a stale press with what focus said, never with what that press itself said', () => {
    // no read between the presses: the stale press's own `next` is project-z, its `focus` is undefined
    const s = run({ kind: 'read', said: 'project-h' }, press(2, 'project-z', 'project-z', 'touch'), press(3, 'project-a', 'project-a', 'touch'));
    expect(ids(s)).toEqual([3]);
    expect(s.hand).toBe('project-h');
  });

  it('a primary re-press of the same touch or pen pointer replaces its press and does not end it', () => {
    for (const pointerType of ['touch', 'pen']) {
      const s = run(press(2, 'project-z', 'project-z', pointerType), { kind: 'read', said: 'project-b' }, press(2, 'project-a', 'project-a', pointerType));
      expect(ids(s)).toEqual([2]);
      expect(s.presses.get(2)).toMatchObject({ card: 'project-a' });
      expect(s.hand).toBeNull();
    }
  });

  it('a primary press of a pointer type that is not touch, pen or mouse ends nothing', () => {
    // '' is what the hook passes for a pointer event with no pointer type
    const s = run(press(2, 'project-z', 'project-z', ''), press(3, 'project-a', 'project-a', ''));
    expect(ids(s)).toEqual([2, 3]);
  });

  it('a non-primary touch press ends nothing', () => {
    const s = run(press(2, 'project-z', 'project-z', 'touch'), press(3, 'project-a', 'project-a', 'touch', false));
    expect(ids(s)).toEqual([2, 3]);
  });

  it('a primary mouse press does not end a touch press', () => {
    const s = run(press(2, 'project-z', 'project-z', 'touch'), press(1, 'project-a', 'project-a', 'mouse', true));
    expect(ids(s)).toEqual([2, 1]);
  });

  it('a primary touch press does not end a mouse press', () => {
    const s = run(press(1, 'project-a', 'project-a', 'mouse', true), press(2, 'project-z', 'project-z', 'touch', true));
    expect(ids(s)).toEqual([1, 2]);
  });

  it('a primary pen press ends an earlier pen press and not a touch press', () => {
    const s = run(
      press(2, 'project-z', 'project-z', 'touch'), press(4, 'project-b', 'project-b', 'pen'),
      press(5, 'project-a', 'project-a', 'pen'),
    );
    expect(ids(s)).toEqual([2, 5]);
  });

  it('the state given is never changed', () => {
    const events: HandEvent[] = [
      { kind: 'read', said: 'project-h' }, press(2, 'project-z'), press(3, 'project-a'), { kind: 'read', said: 'project-b' },
      { kind: 'landed', pointerId: 3 }, { kind: 'unclicked', pointerId: 2 }, press(4, 'project-c'), { kind: 'unclicked-all' },
    ];
    let s = HAND_AT_REST;
    for (const e of events) {
      const before = { hand: s.hand, presses: [...s.presses.entries()].map(([k, v]) => [k, { ...v }]) };
      const next = handStep(s, e);
      expect({ hand: s.hand, presses: [...s.presses.entries()].map(([k, v]) => [k, { ...v }]) }).toEqual(before);
      s = next;
    }
    expect(HAND_AT_REST.hand).toBeNull();
    expect(HAND_AT_REST.presses.size).toBe(0);
  });
});
