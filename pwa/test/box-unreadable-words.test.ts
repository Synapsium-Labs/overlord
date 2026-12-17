// Pins the two `box-unreadable` sentences: they never advise clearing the box, never promise that nothing was sent,
// and the send sentence tells the person to discard the bubble if they send from the terminal (desktop polish wave 256,
// ticket box-unreadable-advice-words, reviews 6164 and 6175).
import { describe, expect, it, vi } from 'vitest';
import { sendErrorText, submitErrorText, ApiError } from '../src/lib/api';
import { refusalWords } from '../src/overlord/useOverlordChat';
import { createSessionStore } from '../src/stores/session';

const SEND = 'The session’s input box can’t be read from here, so sending stopped. Part of this message may already be in the session or in its box: look at the terminal before you send or change anything — clearing the box loses what it holds. If you send it from the terminal, discard it here, so Retry doesn’t send it twice.';
const SUBMIT = 'The box can’t be read from here, so Enter was not pressed. Look at the terminal before you send or change anything — clearing the box loses what it holds.';
const WARNING = ' — clearing the box loses what it holds.';
const DISCARD = 'If you send it from the terminal, discard it here, so Retry doesn’t send it twice.';
// Every spelling of advice to clear the box: the word, the keys in their spellings, and the words for emptying it.
const CLEARING = [/clear/i, /ctrl[-+ ]?c\b/i, /\^c/i, /\besc/i, /\bempty/i, /\bwipe/i, /\bdelete/i, /\bc-u\b/i, /ctrl[-+ ]?u\b/i, /\^u/i, /\berase/i, /\breset/i, /backspace/i, /start over/i, /send again/i];

describe('box-unreadable words (desktop polish wave 256)', () => {
  it('pins the send sentence', () => {
    expect(sendErrorText('box-unreadable')).toBe(SEND);
    expect(sendErrorText('box-unreadable', true)).toBe(SEND);
    expect(sendErrorText('box-unreadable', false)).toBe(SEND);
  });
  it('pins the submit sentence', () => {
    expect(submitErrorText('box-unreadable')).toBe(SUBMIT);
  });
  it('never advises clearing the box', () => {
    for (const s of [sendErrorText('box-unreadable'), submitErrorText('box-unreadable')]) {
      expect(s).toContain(WARNING);
      const advice = s.replace(WARNING, ' ');   // the warning stripped, no other part may advise a clear
      for (const p of CLEARING) expect(advice, String(p)).not.toMatch(p);
      expect(advice).toMatch(/look at the terminal before you send or change anything/i);
    }
  });
  it('claims only what every arm proves', () => {
    // The send arms after typing may follow an auto-submit split, so the send sentence never says nothing was sent.
    expect(sendErrorText('box-unreadable')).not.toMatch(/nothing (?:was |has been )?sent|not (?:been )?sent|n[’']t (?:been )?sent|never sent|no part/i);
    expect(sendErrorText('box-unreadable')).toMatch(/Part of this message may already be in the session or in its box/);
    // The Send it rescue answers before its one Enter, so it may say so.
    expect(submitErrorText('box-unreadable')).toMatch(/Enter was not pressed/);
  });
  it('tells the person to discard the message here if they send it from the terminal', () => {
    expect(sendErrorText('box-unreadable').endsWith(DISCARD)).toBe(true);
    // The Send it toast's bubble resumes on Retry and types nothing, so its sentence gives no Retry reason (review 6175 F1).
    expect(submitErrorText('box-unreadable')).not.toMatch(/Retry|discard/i);
  });
  it('the Overlord chat shows the new sentence', () => {
    expect(refusalWords('box-unreadable')).toBe(SEND);
  });
  it("the session store's failed bubble carries the new sentence", async () => {
    const prompt = vi.fn().mockRejectedValueOnce(new ApiError(409, { ok: false, error: 'box-unreadable' }));
    const store = createSessionStore('s1', { api: { prompt } });
    await store.getState().send('my message');
    const bubble = store.getState().pending[0]!;
    expect(bubble.error).toBe(SEND);
    expect(bubble.code).toBe('box-unreadable');
  });
});
