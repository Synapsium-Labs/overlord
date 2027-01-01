// `sendPrompt`'s `beforeTyping` (#5670): asked once, after every check that types nothing has passed and before the first character,
// so a caller can store that its text is about to be typed. A pane that refuses is never asked about.
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { renewalActsOf, renewalHostOf } from '../src/continuity/renewalWiring.js';
import { typedNothing } from '../src/continuity/renewalFeed.js';
import { Tmux, type ExecResult, type Runner } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { sendPrompt, type SendResult } from '../src/inject/send.js';
import { localIO } from '../src/io.js';
import { boxed } from './ccdWsHelpers.js';
import { mkTmp } from './tmpHelpers.js';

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
    const target = { genId: 7, identity: 'lane-a-proj', sessionId: 'lane-a-proj', role: 'coordinator', n: 2, startId: 1, episode: 0,
      meant: { identity: 'lane-a-proj', term: 0, rowIncarnation: null, state: 'carded', probeRounds: 0, scopeMark: 1, designation: 'not-asked' } };
    let begun = 0;
    // The registry names the conversation the prompt is for.
    const registryDir = mkTmp('ccrc-before-typing-'); for (const [k, v] of [['uuid', 'u'], ['wrapper', 'lane-a'], ['workdir', registryDir]]) writeFileSync(path.join(registryDir, `lane-a-proj.${k}`), v!);
    const coord = { startsOf: () => ({ ok: true, rows: [{ id: 1, uuid: 'u', source: 'startup' }] }), renewalSwitch: () => 'live', renewalScopeMark: () => ({ ok: true, mark: 1 }),
      designationRead: () => ({ kind: 'not-designated', row: null }), generationsCursor: () => ({ ok: true, lastStartId: 1 }), cardReadOfStart: () => ({ ok: true, read: null }), beginCardWindow: () => { begun += 1; return { changed: true }; },
      liveGenerations: () => ({ ok: true, rows: [{ id: 7, identity: 'lane-a-proj', sessionId: 'lane-a-proj', term: 0, rowIncarnation: null, startId: 1, probeRounds: 0, state: 'carded', walk: 'live', promptWaitsSince: 1 }] }) };
    const wiring = renewalActsOf({ io: localIO, cfg: { registryDir }, tmux: new Tmux(run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 }, scheduler: { after: () => () => undefined } } } as never, coord as never, [], {} as never, async () => ({ ok: false }), null);
    await wiring.run([{ target, act: { kind: 'first-prompt' } }] as never);
    expect(begun).toBe(windows);
  });
});

describe('sendPrompt asks stillMeant at each of its steps', () => {
  const ANSWERS = [['stop', () => 'stop' as const], ['a throw, which has not said go', (): 'stop' => { throw new Error('unreadable'); }]] as const;
  const MOMENTS = ['queue', 'first-key', 'typing', 'enter', 'enter-again'] as const;
  // A pane with a draft, whose first Enter puts nothing through: every moment comes. `keys` is what went out before the stop.
  it.each(ANSWERS.flatMap(([name, answer]) => ([
    ['queue', []], ['first-key', []], ['typing', ['C-s', 'C-s']], ['enter', ['C-s', 'text']], ['enter-again', ['C-s', 'text', 'Enter']],
  ] as const).map(([at, keys]) => ({ name, answer, at, keys }))))('$name at "$at"', async ({ answer, at, keys }) => {
    let box = boxed(DRAFT); let held: string | null = null; let looks = 0; const order: string[] = []; const asked: string[] = [];
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'capture-pane') looks += 1;
      if (args[0] === 'send-keys') {
        const key = args.at(-1)!; order.push(args.includes('-l') ? 'text' : key);
        if (args.includes('-l')) box = ` › stashed ·\n${boxed(key)}`;
        else if (key === 'C-s') { const back: string | null = held; held = back === null ? DRAFT : null; box = back === null ? ` › stashed ·\n${boxed()}` : boxed(back); }
      }
      return { ran: true, code: 0, stdout: args[0] === 'capture-pane' ? box : '', stderr: '' };
    };
    const res = await sendPrompt({ tmux: new Tmux(run), queue: new KeyedQueue(), sleep: async () => undefined }, 'lane-a', 'hello',
      { onDraft: 'stash', stillMeant: (now) => { asked.push(now); return now === at ? answer() : 'go'; } });
    expect(res).toMatchObject({ ok: false, error: 'target-moved' });
    expect(asked).toEqual(MOMENTS.slice(0, MOMENTS.indexOf(at) + 1));
    expect(order.slice(0, keys.length)).toEqual(keys); expect(order.filter((k) => k === 'text').length).toBe(keys.filter((k) => k === 'text').length);
    expect(order.filter((k) => k === 'Enter').length).toBe(keys.filter((k) => k === 'Enter').length);
    // Asked first of all as the queue takes it up: a line stopped there does not even look at the pane.
    if (at === 'queue') expect([looks, order]).toEqual([0, []]);
  });
});

describe('sendPrompt asks beforeLook before each look that a key can follow', () => {
  /** A pane with a draft whose first Enter puts nothing through: what was looked at, asked and pressed, in order. `slow` answers later. */
  async function order(beside: (() => Promise<void>) | undefined, stillMeant: () => 'go' | 'stop' = () => 'go') {
    let box = boxed(DRAFT); let held: string | null = null; const seen: string[] = []; let enters = 0;
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'capture-pane') seen.push('look');
      if (args[0] === 'send-keys') {
        const key = args.at(-1)!; seen.push(args.includes('-l') ? 'text' : key);
        if (args.includes('-l')) box = ` › stashed ·\n${boxed(key)}`;
        else if (key === 'C-s') { const back: string | null = held; held = back === null ? DRAFT : null; box = back === null ? ` › stashed ·\n${boxed()}` : boxed(back); }
        else if (key === 'Enter') { enters += 1; if (enters === 2) { box = boxed(DRAFT); held = null; } }
      }
      return { ran: true, code: 0, stdout: args[0] === 'capture-pane' ? box : '', stderr: '' };
    };
    const res = await sendPrompt({ tmux: new Tmux(run), queue: new KeyedQueue(), sleep: async () => undefined }, 'lane-a', 'hello',
      { onDraft: 'stash', stillMeant: () => { seen.push('judged'); return stillMeant(); }, ...(beside === undefined ? {} : { beforeLook: () => { seen.push('asked'); return beside().then(() => { seen.push('told'); }); } }) });
    return { res, seen };
  }
  it('before every key: the question, its answer, only then the look, the judgement, and the key with nothing between', async () => {
    const { res, seen } = await order(() => new Promise((r) => { setImmediate(r); })); expect(res).toMatchObject({ ok: true });
    const keys = seen.flatMap((s, i) => (['C-s', 'text', 'Enter'].includes(s) ? [i] : []));
    expect(keys.map((i) => seen[i])).toEqual(['C-s', 'text', 'Enter', 'Enter']);
    for (const i of keys) expect(seen.slice(i - 4, i), `key ${i}`).toEqual(['asked', 'told', 'look', 'judged']);
    expect(seen.slice(0, 3)).toEqual(['asked', 'told', 'judged']);
  });
  // A draft of three rows, replaced: `edited` is the question before which a person types into what is left of it, counted from 1.
  it.each([['before a second clear', 3, 1], ['never', 0, 4]] as const)('an edit made while the question is out, %s: cleared no further', async (_n, edited, clears) => {
    const rows = ['one', 'two', 'three']; const keys: string[] = []; let asked = 0;
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'send-keys') { const key = args.at(-1)!; keys.push(args.includes('-l') ? 'text' : key); if (key === 'C-u') rows.pop(); if (args.includes('-l')) rows.push(key); if (key === 'Enter') rows.length = 0; }
      return { ran: true, code: 0, stdout: args[0] === 'capture-pane' ? boxed(rows.join('\n  ')) : '', stderr: '' };
    };
    const beforeLook = async (): Promise<void> => { asked += 1; const mine = asked === edited; await new Promise((r) => { setImmediate(r); }); if (mine) rows.push('a word of mine'); await new Promise((r) => { setImmediate(r); }); };
    const res = await sendPrompt({ tmux: new Tmux(run), queue: new KeyedQueue(), sleep: async () => undefined }, 'lane-a', 'hello', { onDraft: 'replace', beforeLook, stillMeant: () => 'go' });
    if (edited > 0) { expect(res).toMatchObject({ ok: false, error: 'draft-clear-failed' }); expect(keys).toEqual(['C-u']); expect(rows).toEqual(['one', 'two', 'a word of mine']); }
    else { expect(res).toMatchObject({ ok: true }); expect(keys).toEqual([...Array.from({ length: clears - 1 }, () => 'C-u'), 'text', 'Enter']); }
  });
  it('a question that throws has not been answered: no key, whatever stillMeant says', async () => {
    const { res, seen } = await order(async () => { throw new Error('link dropped'); }); expect(res).toMatchObject({ ok: false, error: 'target-moved' });
    expect(seen).toEqual(['asked']);
  });
  it('and nothing of it for a caller that gives none', async () => {
    const { res, seen } = await order(undefined); expect(res).toMatchObject({ ok: true }); expect(seen).not.toContain('asked');
  });
});

describe('sendPrompt says where its typing stopped, to a caller that gave beforeTyping', () => {
  const OK: ExecResult = { ran: true, code: 0, stdout: '', stderr: '', killed: false, signal: null };
  const REFUSED: ExecResult = { ...OK, code: 1, stderr: "can't find pane" };
  const lost = (reason: 'spawn' | 'transport' | 'timeout'): ExecResult => ({ ran: false, reason, detail: 'd', code: 1, stdout: '', stderr: 'd' });
  /** `text` typed into an empty box, its line number `at` answered `answer`; the pane then shows `after`. How often it was looked at too. */
  async function stopped(text: string, at: number, answer: ExecResult, after: string | null, given = true) {
    let lines = 0; let looks = 0; let pane: string | null = boxed(); const order: string[] = [];
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'capture-pane') { looks += 1; return pane === null ? REFUSED : { ...OK, stdout: pane }; }
      if (args[0] !== 'send-keys') return OK;
      if (!args.includes('-l')) { order.push(args.at(-1)!); return OK; }
      lines += 1; order.push('text'); if (lines !== at) return OK;
      pane = after; looks = 0; return answer;
    };
    const res = await sendPrompt({ tmux: new Tmux(run), queue: new KeyedQueue(), sleep: async () => undefined }, 'lane-a', text,
      { onDraft: 'stash', ...(given ? { beforeTyping: () => 'go' as const } : {}) });
    return { res, order, looks };
  }
  it.each([
    ['tmux refused it: the box is empty', REFUSED, boxed(), 'refused', 'empty', 1], ['tmux refused it: the box holds text', REFUSED, boxed('hel'), 'refused', 'holds-text', 1],
    ['tmux refused it: the pane cannot be read', REFUSED, null, 'refused', 'unread', 1], ['tmux refused it: there is no box', REFUSED, 'some text\n', 'refused', 'unread', 1],
    ['tmux refused it: a dialog is open', REFUSED, MENU, 'refused', 'unread', 1],
    ['its command never started', lost('spawn'), boxed(), 'spawn', 'not-taken', 0], ['the link failed', lost('transport'), boxed(), 'transport', 'not-taken', 0],
    ['the call timed out', lost('timeout'), boxed(), 'timeout', 'not-taken', 0],
    ['it was killed', { ...REFUSED, killed: true }, boxed(), 'cut-short', 'not-taken', 0], ['it died of a signal', { ...REFUSED, signal: 'SIGTERM' }, boxed(), 'cut-short', 'not-taken', 0],
    ['nobody measured how it ended', { ran: true, code: 1, stdout: '', stderr: '' }, boxed(), 'unmeasured', 'not-taken', 0],
  ] as const)('at the first line: %s', async (_name, answer, after, why, look, looks) => {
    const s = await stopped('hello', 1, answer, after);
    expect(s).toEqual({ res: { ok: false, error: 'type-failed', typeStop: { line: 'first', why, look } }, order: ['text'], looks });
  });
  it('at a later line, whose first line is in the box, with no look', async () => {
    expect(await stopped('hello\nagain', 2, REFUSED, boxed())).toEqual({
      res: { ok: false, error: 'type-failed', typeStop: { line: 'later', why: 'refused', look: 'not-taken' } }, order: ['text', 'M-Enter', 'text'], looks: 0 });
  });
  it('and says and looks at nothing more for any other caller', async () => {
    expect(await stopped('hello', 1, REFUSED, boxed(), false)).toEqual({ res: { ok: false, error: 'type-failed' }, order: ['text'], looks: 0 });
  });
  it('and only a first line that provably put nothing in counts as nothing typed', () => {
    const lines = ['first', 'later'] as const; const whys = ['spawn', 'transport', 'timeout', 'refused', 'cut-short', 'unmeasured'] as const;
    const looks = ['empty', 'holds-text', 'unread', 'not-taken'] as const;
    const nothing = lines.flatMap((line) => whys.flatMap((why) => looks.map((look) => ({ line, why, look })))).filter(typedNothing);
    expect(nothing.map((s) => `${s.line} ${s.why} ${s.look}`)).toEqual(['first spawn empty', 'first spawn holds-text', 'first spawn unread', 'first spawn not-taken', 'first refused empty']);
    expect(typedNothing(undefined)).toBe(false);
  });
});
