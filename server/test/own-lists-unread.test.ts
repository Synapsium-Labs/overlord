// A box answer whose own-lists result this side's reader refuses (another release's shape) is told apart from no answer
// (Overlord own lists W3, Task 1, review 6121 F1): `ownListsResultUnread`, the `unread` outcome of the reply reader and
// `ownListsReplyUnread`, and the one "every check clean" rule. An older server's outcome map lacks the word `unread`, so its
// reader refuses such a reply as it refuses any unknown outcome and the answer counts as it does today (not testable here).
import { describe, expect, it } from 'vitest';
import {
  OWN_LISTS_UNREAD_DETAIL, TESTBOX_CAPTURE_OUTCOME_MAP, ownListsReplyUnread, readTestboxCaptureReply,
} from '../../shared/agent-protocol.js';
import {
  OWN_LISTS_CHECKS, OWN_LISTS_NAME_MAX, everyOwnListsCheckClean, ownListsResultUnread, readOwnListsCaptureResult,
} from '../../shared/ownListsResult.js';
import { START_LOADS_MAX_LIST } from '../../shared/overlord-sandbox.js';

const BUILD = '2.1.332';
const ROLE = 'overlord';
const goodResult = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  recipe: 'own-lists', version: '0123456789abcdef', build: BUILD, role: ROLE, digest: 'b'.repeat(64), word: 'listed',
  skills: ['alpha', 'beta'], agents: ['agent-a'], builtInTypes: ['Explore'],
  evidence: OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null })), detail: null, ...over,
});
const manyNames = Array.from({ length: START_LOADS_MAX_LIST + 1 }, (_, i) => `n${String(i).padStart(5, '0')}`);

describe('ownListsResultUnread: the one test of a result whose shape this side refuses', () => {
  it.each<[string, Record<string, unknown>]>([
    ['an extra key', { futureKey: 1 }],
    ['a list over the cap', { skills: manyNames }],
    ['a name over 128 characters', { agents: ['x'.repeat(OWN_LISTS_NAME_MAX + 1)] }],
    ['an unknown word', { word: 'future-word' }],
  ])('is true for a result naming the build and role with %s', (_n, over) => {
    const raw = goodResult(over);
    expect(readOwnListsCaptureResult(raw, BUILD, ROLE)).toBeNull();
    expect(ownListsResultUnread(raw, BUILD, ROLE)).toBe(true);
  });
  it('is false for a result the reader accepts', () => {
    expect(ownListsResultUnread(goodResult(), BUILD, ROLE)).toBe(false);
  });
  it('is false for a result naming another build or another role (still a fault)', () => {
    expect(ownListsResultUnread(goodResult({ futureKey: 1 }), '2.1.333', ROLE)).toBe(false);
    expect(ownListsResultUnread(goodResult({ futureKey: 1 }), BUILD, 'researcher')).toBe(false);
  });
  it('is false for a non-object and for a result that does not name the recipe', () => {
    for (const v of [null, undefined, 'x', 7, [], [goodResult()]]) expect(ownListsResultUnread(v, BUILD, ROLE)).toBe(false);
    const { recipe: _r, ...noRecipe } = goodResult({ futureKey: 1 });
    expect(ownListsResultUnread(noRecipe, BUILD, ROLE)).toBe(false);
    expect(ownListsResultUnread(goodResult({ recipe: 'frames', futureKey: 1 }), BUILD, ROLE)).toBe(false);
  });
});

describe('everyOwnListsCheckClean: the one rule', () => {
  const clean = OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null }));
  it('is true when every check is named and clean', () => expect(everyOwnListsCheckClean(clean)).toBe(true));
  it('is false when one check is missing or not clean', () => {
    expect(everyOwnListsCheckClean(clean.slice(1))).toBe(false);
    expect(everyOwnListsCheckClean(clean.map((e, i) => (i === 0 ? { ...e, clean: false } : e)))).toBe(false);
    expect(everyOwnListsCheckClean([])).toBe(false);
  });
  // Review 6176 F5: the rule is "each check named once and clean", not "each check has some clean entry".
  it('is false when a check is named twice, once not clean and once clean, or twice clean', () => {
    expect(everyOwnListsCheckClean([{ ...clean[0]!, clean: false }, ...clean])).toBe(false);
    expect(everyOwnListsCheckClean([...clean, { ...clean[0]!, clean: false }])).toBe(false);
    expect(everyOwnListsCheckClean([clean[0]!, ...clean])).toBe(false);
  });
});

describe('readTestboxCaptureReply: the outcome unread is an own-lists reply\'s word only', () => {
  const unread = { outcome: 'unread', refusal: null, result: null, detail: OWN_LISTS_UNREAD_DETAIL };
  it('the outcome map carries the word', () => expect(Object.keys(TESTBOX_CAPTURE_OUTCOME_MAP)).toContain('unread'));
  it('the detail claims no more than the test measures: a shape the reader refuses, most likely another release', () => {
    expect(OWN_LISTS_UNREAD_DETAIL).toBe("the test box answered an own-lists result in a shape this side's reader refuses, most likely from another release");
    expect(OWN_LISTS_UNREAD_DETAIL).not.toMatch(/run different releases/);
  });
  it('reads an unread own-lists reply with ownLists null', () => {
    expect(readTestboxCaptureReply({ ...unread, ownLists: null }, BUILD, 'own-lists', undefined, ROLE))
      .toEqual({ ...unread, ownLists: null });
  });
  it('refuses it for build trust, delivery and frames requests', () => {
    expect(readTestboxCaptureReply(unread, BUILD)).toBeNull();
    expect(readTestboxCaptureReply({ ...unread, delivery: null }, BUILD, 'delivery', 0)).toBeNull();
    expect(readTestboxCaptureReply({ ...unread, frames: null }, BUILD, 'frames', 0)).toBeNull();
  });
  it('refuses an unread own-lists reply that carries an ownLists result, a refusal or a result', () => {
    expect(readTestboxCaptureReply({ ...unread, ownLists: goodResult() }, BUILD, 'own-lists', undefined, ROLE)).toBeNull();
    expect(readTestboxCaptureReply({ ...unread, refusal: 'busy', ownLists: null }, BUILD, 'own-lists', undefined, ROLE)).toBeNull();
    expect(readTestboxCaptureReply({ ...unread, result: { build: BUILD }, ownLists: null }, BUILD, 'own-lists', undefined, ROLE)).toBeNull();
  });
});

describe('ownListsReplyUnread: a reply the reader refused, whose only fault is the result\'s shape', () => {
  const answered = (ownLists: unknown): Record<string, unknown> => ({ outcome: 'answered', refusal: null, result: null, detail: null, ownLists });
  const odd = goodResult({ futureKey: 1 });
  it('is true for an answered reply whose ownLists is unread', () => {
    expect(readTestboxCaptureReply(answered(odd), BUILD, 'own-lists', undefined, ROLE)).toBeNull();
    expect(ownListsReplyUnread(answered(odd), BUILD, ROLE)).toBe(true);
  });
  it('is false when the envelope is off shape', () => {
    const { refusal: _f, ...noRefusal } = answered(odd);
    expect(ownListsReplyUnread(noRefusal, BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread({ ...answered(odd), refusal: 'busy' }, BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread({ ...answered(odd), detail: 7 }, BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread({ ...answered(odd), result: { build: BUILD } }, BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread('x', BUILD, ROLE)).toBe(false);
  });
  it('is false when the outcome is not answered', () => {
    expect(ownListsReplyUnread({ ...answered(odd), outcome: 'unanswered' }, BUILD, ROLE)).toBe(false);
  });
  it('is false when ownLists is null, or the result reads, or it names another build or role', () => {
    expect(ownListsReplyUnread(answered(null), BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread(answered(goodResult()), BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread(answered(goodResult({ futureKey: 1, build: '2.1.333' })), BUILD, ROLE)).toBe(false);
    expect(ownListsReplyUnread(answered(goodResult({ futureKey: 1, role: 'researcher' })), BUILD, ROLE)).toBe(false);
  });
});
