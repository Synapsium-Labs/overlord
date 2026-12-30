// `sendPrompt`'s `beforeTyping` (#5670): asked once, after every check that types nothing has passed and before the first character,
// so a caller can store that its text is about to be typed. A pane that refuses is never asked about.
import { describe, expect, it } from 'vitest';
import { renewalActsOf, renewalHostOf } from '../src/continuity/renewalWiring.js';
import { Tmux, type Runner } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { sendPrompt, type SendResult } from '../src/inject/send.js';
import { boxed } from './ccdWsHelpers.js';

const DRAFT = 'half a thought';
const MENU = 'Do you want to proceed?\n❯ 1. Yes\n  2. No\n\nEnter to confirm · Esc to cancel\n';

/** One send into a pane showing `pane`: what was asked and pressed, in order. */
async function sent(pane: string | null, word: 'go' | 'stop', opts: Partial<Parameters<typeof sendPrompt>[3]> = {}): Promise<{ res: SendResult; order: string[] }> {
  const order: string[] = []; let box = pane; let draft: string | null = null;
  const run: Runner = async (_cmd, args) => {
    if (args[0] === 'capture-pane') return box === null ? { ran: true, code: 1, stdout: '', stderr: "can't find pane" } : { ran: true, code: 0, stdout: box, stderr: '' };
    if (args[0] === 'send-keys') {
      const key = args.at(-1)!; order.push(args.includes('-l') ? 'text' : key);
      if (args.includes('-l')) box = boxed(key);
      else if (key === 'Enter') box = boxed();
      // Claude Code's prompt stash: a draft goes in and its indicator shows; on an empty box it comes back.
      else if (key === 'C-s') { const back: string | null = draft; draft = back === null ? DRAFT : null; box = back === null ? ` › stashed ·\n${boxed()}` : boxed(back); }
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const res = await sendPrompt({ tmux: new Tmux(run), queue: new KeyedQueue(), sleep: async () => undefined }, 'lane-a', 'hello', {
    onDraft: 'stash', refuseIfTurnRunning: true, ...opts, beforeTyping: () => { order.push('asked'); return word; } });
  return { res, order };
}

describe('sendPrompt asks beforeTyping just before the first character', () => {
  it('once, before the text and its Enter', async () => {
    const { res, order } = await sent(boxed(), 'go');
    expect(res).toMatchObject({ ok: true }); expect(order).toEqual(['asked', 'text', 'Enter']);
  });
  it('types nothing when the caller says stop', async () => {
    const { res, order } = await sent(boxed(), 'stop');
    expect(res).toEqual({ ok: false, error: 'target-moved' }); expect(order).toEqual(['asked']);
  });
  it.each([
    ['a turn is running', `✻ Working… (3s · esc to interrupt)\n${boxed()}`, 'turn-running'], ['a dialog is open', MENU, 'dialog-open'],
    ['there is no input box', 'some text\n', 'box-unreadable'], ['the session is gone', null, 'not-alive'],
  ] as const)('is not asked when %s', async (_name, pane, error) => {
    const { res, order } = await sent(pane, 'go');
    expect(res).toMatchObject({ ok: false, error }); expect(order).toEqual([]);
  });
  it('gives back a draft it stashed when the caller says stop', async () => {
    const { res, order } = await sent(boxed(DRAFT), 'stop');
    expect(res).toMatchObject({ ok: false, error: 'target-moved' }); expect(order).toEqual(['C-s', 'asked', 'C-s']);
  });
  it('the renewal host passes it to every prompt it types', async () => {
    for (const key of ['renewal-first-prompt', 'coordinator-renewal-first-prompt', 'overlord-first-prompt', 'renewal-continue', 'renewal-continue-nudge'] as const) {
      const run: Runner = async (_cmd, args) => ({ ran: true, code: 0, stdout: args[0] === 'capture-pane' ? boxed() : '', stderr: '' });
      const host = renewalHostOf({ tmux: new Tmux(run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 } } } as never, { startsOf: () => ({ ok: true, rows: [] }) } as never);
      let asked = 0;
      expect(await host.deliver('lane-a-proj', key, () => { asked += 1; return 'stop'; }), key).toEqual({ kind: 'refused', reason: 'target-moved' });
      expect(asked, key).toBe(1);
    }
  });
  it.each([
    ['tmux says the session is gone', "can't find session: cc-lane-a-proj", 1], ['tmux gives no such answer', 'error connecting to the server', 0],
  ] as const)('the renewal wiring asks tmux itself once a pane cannot be read: %s', async (_name, stderr, windows) => {
    // The pane cannot be read in either case, so only the second question tells them apart.
    const run: Runner = async (_cmd, args) => ({ ran: true, code: 1, stdout: '', stderr: args[0] === 'has-session' ? stderr : "can't find pane" });
    const target = { genId: 7, identity: 'lane-a-proj', sessionId: 'lane-a-proj', role: 'coordinator', n: 2, startId: 1, episode: 0 };
    let begun = 0;
    const coord = { startsOf: () => ({ ok: true, rows: [] }), beginCardWindow: () => { begun += 1; return { changed: true }; },
      liveGenerations: () => ({ ok: true, rows: [{ id: 7, sessionId: 'lane-a-proj', state: 'carded', walk: 'live', promptWaitsSince: 1 }] }) };
    const wiring = renewalActsOf({ tmux: new Tmux(run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 } } } as never, coord as never, [], {} as never, async () => ({ ok: false }), null);
    await wiring.run([{ target, act: { kind: 'first-prompt' } }] as never);
    expect(begun).toBe(windows);
  });
});
