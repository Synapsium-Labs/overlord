// Overlord W2, the operator's request doors: the refusal words a tap can answer, in the operator's words.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/apiError';
import { REQUEST_DOOR_REFUSAL_WORDS, REQUEST_DOOR_REFUSAL_TEXT, REQUEST_TAP_DETAIL_TEXT, requestDoorRefusalText } from '../src/lib/refusalWords';

const refused = (body: unknown): ApiError => new ApiError(409, body);

describe('the request doors\' refusal words', () => {
  it('holds one non-empty sentence per word, and no other key', () => {
    expect(Object.keys(REQUEST_DOOR_REFUSAL_TEXT).sort()).toEqual([...REQUEST_DOOR_REFUSAL_WORDS].sort());
    for (const word of REQUEST_DOOR_REFUSAL_WORDS) expect(REQUEST_DOOR_REFUSAL_TEXT[word].trim()).not.toBe('');
  });

  it('names every word the plan lists', () => {
    expect([...REQUEST_DOOR_REFUSAL_WORDS].sort()).toEqual([
      'auth-off', 'bad-request', 'bad-transition', 'insecure-origin', 'internal', 'not-configured', 'not-found',
      'run-unreadable', 'step-up-required', 'unauthenticated', 'unsupported',
    ]);
  });

  it('says a raced tap and a stale-state tap differently', () => {
    expect(REQUEST_TAP_DETAIL_TEXT.raced).not.toBe(REQUEST_TAP_DETAIL_TEXT.state);
    expect(requestDoorRefusalText(refused({ error: 'bad-transition', detail: 'state' }))).toBe(REQUEST_TAP_DETAIL_TEXT.state);
  });

  it('counts the acts that raced the tap', () => {
    const said = requestDoorRefusalText(refused({ error: 'bad-transition', detail: 'raced', raced: [4, 7] }));
    expect(said.startsWith(REQUEST_TAP_DETAIL_TEXT.raced)).toBe(true);
    expect(said).toContain('2');
  });

  it('answers a plain word through the table', () => {
    expect(requestDoorRefusalText(refused({ error: 'step-up-required' }))).toBe(REQUEST_DOOR_REFUSAL_TEXT['step-up-required']);
  });

  it('draws a word this build does not know, and a non-ApiError by its message', () => {
    expect(requestDoorRefusalText(refused({ error: 'brand-new' }))).toBe('Refused: brand-new');
    expect(requestDoorRefusalText(new Error('offline'))).toBe('offline');
  });
});
