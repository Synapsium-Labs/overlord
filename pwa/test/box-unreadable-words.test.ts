// Pins the two `box-unreadable` sentences: they never advise clearing the box (desktop polish wave 256, ticket box-unreadable-advice-words).
import { describe, expect, it, vi } from 'vitest';
import { sendErrorText, submitErrorText, ApiError } from '../src/lib/api';
import { refusalWords } from '../src/overlord/useOverlordChat';
import { createSessionStore } from '../src/stores/session';

const SEND = 'The session’s input box can’t be read from here, so nothing was sent. In the terminal, check what the box holds before you send or change it — clearing it loses that text.';
const SUBMIT = 'The box can’t be read from here, so Enter was not pressed. In the terminal, check what the box holds before you send or change it — clearing it loses that text.';
const WARNING = ' — clearing it loses that text.';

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
      expect(s.endsWith(WARNING)).toBe(true);
      const advice = s.slice(0, -WARNING.length);   // the warning stripped, no other part may mention a clear
      expect(advice).not.toMatch(/clear/i);
      expect(advice).not.toMatch(/ctrl-c/i);
      expect(advice).not.toMatch(/send again/i);
      expect(advice).toMatch(/check what the box holds before you send or change it/);
      expect(advice).toMatch(/terminal/);
    }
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
