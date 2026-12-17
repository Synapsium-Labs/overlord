// The words and the reader for calls made for you (D-8126).
import { describe, expect, it } from 'vitest';
import type { CallView } from '../../shared/api';
import { ApiError } from '../src/lib/api';
import {
  CALL_REDIRECT_WORDS, CALL_REFUSAL_TEXT, OVERTURN_WORD, SEEN_WORD, callLine, callRedirectOf, callRefusalText, openCallsOf,
} from '../src/ledgers/callWords';
import { MIN, NOW, waitingView } from './ledgersFixture';

const call = (over: Partial<CallView> = {}): CallView => ({
  id: 1, program: 'prog-a', runId: null, madeBy: 'coord', class: 'big', question: 'Which store?', options: ['sql', 'files'],
  chosen: 'sql', why: 'it is already there', reversible: true, wakeOn: null, at: NOW - 5 * MIN, seenAt: null,
  overturnedAt: null, overturnNote: null, ...over,
});

describe('openCallsOf', () => {
  it('one programme\'s calls still to see', () => {
    const view = { ...waitingView(), calls: [call({ id: 1 }), call({ id: 2, program: 'prog-b' })], callsCleared: [call({ id: 3 })] };
    expect(openCallsOf(view, 'prog-a')).toEqual([view.calls[0]!]);
    expect(openCallsOf(view, 'prog-c')).toEqual([]);
  });
  it('an older view with no calls reads as none', () => {
    const view = waitingView();
    expect('calls' in view).toBe(false);
    expect(openCallsOf(view, 'prog-a')).toEqual([]);
  });
});

describe('words', () => {
  it('the two actions', () => {
    expect(OVERTURN_WORD).toBe('Overturn…');
    expect(SEEN_WORD).toBe('Seen');
  });
  it('a call line names the question, the choice, the reason and the age', () => {
    expect(callLine(call(), NOW)).toBe('Which store? · Chose: sql · Because: it is already there · 5m ago');
  });
  it('a call with no question or reason leaves them out', () => {
    expect(callLine(call({ question: null, why: '' }), NOW)).toBe('Chose: sql · 5m ago');
  });
});

describe('call refusals', () => {
  const refused = (error: string): ApiError => new ApiError(409, { error });
  it('each of the four has its sentence', () => {
    for (const code of ['not-coordinator', 'duplicate', 'not-big', 'unknown-call'] as const) {
      expect(callRefusalText(refused(code))).toBe(CALL_REFUSAL_TEXT[code]);
      expect(CALL_REFUSAL_TEXT[code].length).toBeGreaterThan(10);
    }
  });
  it('a code the table does not own is null', () => {
    expect(callRefusalText(refused('toString'))).toBeNull();
    expect(callRefusalText(new Error('x'))).toBeNull();
  });
});

// D-8808, D-8809: a call has an address, `?call=<id>` on the Waiting on you route; since programme console C3 (spec 2026-12-15 §6
// call 7) that address forwards to the Decisions tab of the call's programme, which is decided here.
describe('callRedirectOf', () => {
  const view = { ...waitingView(), calls: [call({ id: 1 })], callsCleared: [call({ id: 2, program: 'prog-b', seenAt: NOW - MIN })] };
  it('a call still to see, or cleared, forwards to its programme', () => {
    expect(callRedirectOf(view, 1, true)).toEqual({ at: 'to', program: 'prog-a' });
    expect(callRedirectOf(view, 2, false)).toEqual({ at: 'to', program: 'prog-b' });
  });
  it('a call in neither list is gone on the live list and unheard on the device\'s saved one; an older view is gone', () => {
    expect(callRedirectOf(view, 3, true)).toEqual({ at: 'gone' });
    expect(callRedirectOf(view, 3, false)).toEqual({ at: 'unheard' });
    expect(callRedirectOf(waitingView(), 1, true)).toEqual({ at: 'gone' });
  });
  it('a call whose programme has no page is gone, never a link to nowhere', () => {
    expect(callRedirectOf({ ...waitingView(), calls: [call({ id: 4, program: 'a.b' })] }, 4, true)).toEqual({ at: 'gone' });
  });
  it('the notices are pinned', () => {
    expect(CALL_REDIRECT_WORDS.gone).toBe('That call is no longer on this list. Its programme\'s Decisions tab still records it.');
    expect(CALL_REDIRECT_WORDS.unheard).toBe('That call is not in the list saved on this device. It opens on its programme\'s Decisions tab once the list is current.');
  });
});
