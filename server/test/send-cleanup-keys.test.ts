// The sender's cleanup keys, `C-u` and the pop of a saved draft, never touch a person's text (#6005). Text is the sender's own only
// when the WHOLE box equals the lines tmux confirmed this call wrote; a start in common proves nothing. Anything else in the box: no
// key, the box and the stash both stay, and the warn line says where the draft is.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renewalHostOf } from '../src/continuity/renewalWiring.js';
import { Tmux, type ExecResult } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { ECHO_BUDGET_MS, ECHO_POLL_MS, sendPrompt, type SendResult } from '../src/inject/send.js';
import { INJECTED_PROMPTS } from '../../shared/injected-prompts.mjs';
import { notRun, terminal, tmux, type Terminal } from './renewalTargetWorld.js';

const ID = 'lane-a-project-a';
const DRAFT = 'half a thought';
const TEXT = 'please look at the failing build and say what broke';
const LINES = `${TEXT}\nand a second line\nand a third line`;
let warned: string[] = [];
beforeEach(() => { warned = []; vi.spyOn(console, 'warn').mockImplementation((l: unknown) => { warned.push(String(l)); }); });
afterEach(() => { vi.restoreAllMocks(); });

type Opts = NonNullable<Parameters<typeof sendPrompt>[3]>;
const send = (t: Terminal, text = TEXT, opts: Opts = { onDraft: 'stash' }): Promise<SendResult> => sendPrompt({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, text, opts);
const count = (t: Terminal, key: string): number => t.keys.filter((k) => k === key).length;
/** `then` runs as the first look after `key` was taken `n` times. */
function afterKey(t: Terminal, key: string | ((k: string) => boolean), n: number, then: () => void): void {
  const is = typeof key === 'string' ? (k: string) => k === key : key; let seen = 0;
  t.at = (what, k) => { if (what === 'look' && seen >= n) { t.at = null; then(); } if (what === 'key' && is(k)) seen += 1; };
}
const literal = (k: string): boolean => k.length > 8;

const FAILS: [string, ExecResult][] = [['never started', notRun('spawn')], ['was refused by tmux', { ...tmux(1), stderr: "can't find pane" }], ['timed out', notRun('timeout')], ['lost its link', notRun('transport')]];
const FIRST_PROMPTS = ['renewal-first-prompt', 'coordinator-renewal-first-prompt', 'overlord-first-prompt'] as const;

describe('text typed over a saved draft after a first line that went nowhere', () => {
  describe.each(FAILS)('the line %s', (_f, answer) => {
    describe.each(FIRST_PROMPTS)('%s', (type) => {
      it.each([1, 8])('%d characters that match its start: both texts kept, no cleanup key', async (n) => {
        const t = terminal(); t.box = DRAFT; t.fails = { answer }; const typed = INJECTED_PROMPTS[type].text.slice(0, n);
        afterKey(t, literal, 1, () => { t.box = typed; });
        const host = renewalHostOf({ tmux: new Tmux(t.run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 } } } as never, { startsOf: () => ({ ok: true, rows: [] }) } as never);
        expect((await host.deliver(ID, type)).kind).not.toBe('sent');
        expect([t.box, t.stash, t.sent]).toEqual([typed, DRAFT, []]); expect([count(t, 'C-u'), count(t, 'C-s'), count(t, 'Enter')]).toEqual([0, 1, 0]);
        expect(warned.join('\n')).toContain("with the draft still in Claude Code's stash");
      });
    });
    it('different text: both kept', async () => {
      const t = terminal(); t.box = DRAFT; t.fails = { answer }; afterKey(t, literal, 1, () => { t.box = 'their own'; });
      expect(await send(t)).toMatchObject({ ok: false, error: 'type-failed' }); expect([t.box, t.stash]).toEqual(['their own', DRAFT]); expect(count(t, 'C-u')).toBe(0);
    });
    it('the very words of the line, typed by hand: still not confirmed, so both are kept', async () => {
      const t = terminal(); t.box = DRAFT; t.fails = { answer }; afterKey(t, literal, 1, () => { t.box = TEXT; });
      await send(t); expect([t.box, t.stash]).toEqual([TEXT, DRAFT]); expect(count(t, 'C-u')).toBe(0);
    });
    it('control: an empty box gets the draft back', async () => {
      const t = terminal(); t.box = DRAFT; t.fails = { answer }; await send(t);
      expect([t.box, t.stash]).toEqual([DRAFT, null]); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([0, 2]);
    });
  });
  it.each([1, 8])('part of the line went in before it was cut off (%d characters): not confirmed, so both are kept', async (lands) => {
    const t = terminal(); t.box = DRAFT; t.fails = { answer: notRun('timeout'), lands }; await send(t);
    expect([t.box, t.stash]).toEqual([TEXT.slice(0, lands), DRAFT]); expect(count(t, 'C-u')).toBe(0);
  });
});

// The box shows 20 rows here, and one clear takes at most 24 presses.
describe('a draft taller than the box, which the caller asked to replace', () => {
  const tall = Array.from({ length: 22 }, (_v, i) => `draft row ${i + 1}`).join('\n');
  it('is cleared to its end, hidden rows and all, and the text goes in alone', async () => {
    const t = terminal(); t.height = 50; t.box = tall;
    expect(await send(t, TEXT, { onDraft: 'replace' })).toEqual({ ok: true }); expect([t.sent, t.box]).toEqual([[TEXT], '']);
  });
  it('words that arrive while it is cleared stop it', async () => {
    const t = terminal(); t.height = 50; t.box = tall; let n = 0;
    t.at = (what, key) => { if (what === 'key' && key === 'C-u') n += 1; if (what === 'look' && n === 3) { n += 1; t.box += '\nand new words'; } };
    expect(await send(t, TEXT, { onDraft: 'replace' })).toMatchObject({ ok: false }); expect(t.lines).toEqual([]); expect(t.box).toMatch(/and new words$/);
  });
});

describe('a later line that fails, after lines that went in', () => {
  /** The third line fails; two are confirmed. */
  const start = (answer: ExecResult, lands = 0): Terminal => {
    const t = terminal(); t.box = DRAFT; let lines = 0;
    t.at = (what, k) => { if (what === 'key' && literal(k)) { lines += 1; if (lines === 3) { t.fails = { answer, lands }; t.at = null; } } };
    return t;
  };
  it.each(FAILS)('it %s: the two confirmed lines are the whole box, so they are cleared and the draft comes back', async (_f, answer) => {
    const t = start(answer); expect(await send(t, LINES)).toMatchObject({ ok: false, error: 'type-failed' });
    expect([t.box, t.stash]).toEqual([DRAFT, null]); expect(count(t, 'C-u')).toBeGreaterThan(0);
  });
  it('a tab in the confirmed lines, drawn as four spaces: still ours, so they are cleared and the draft comes back', async () => {
    const t = start(notRun('spawn')); t.tab = '    ';
    expect(await send(t, `${TEXT}\tthen stop\n\tand a second line\nand a third line`)).toMatchObject({ ok: false, error: 'type-failed' });
    expect([t.box, t.stash]).toEqual([DRAFT, null]); expect(count(t, 'C-u')).toBeGreaterThan(0);
  });
  it('part of the third is in the box: more than was confirmed, so both are kept', async () => {
    const t = start(notRun('timeout'), 5); await send(t, LINES);
    expect([t.box, t.stash]).toEqual([`${TEXT}\nand a second line\nand a`, DRAFT]); expect(count(t, 'C-u')).toBe(0);
  });
});

describe('our own whole text, both Enters swallowed over a saved draft', () => {
  const stuck = (): Terminal => { const t = terminal(); t.box = DRAFT; t.swallow = 2; return t; };
  it.each([['one line', TEXT, 0], ['three lines', LINES, 0], ['one line that wraps', TEXT, 30]])('%s: cleared, and the draft comes back', async (_n, text, cols) => {
    const t = stuck(); if (cols > 0) t.cols = cols;
    expect(await send(t, text)).toMatchObject({ ok: false, error: 'enter-ignored-restored' }); expect([t.box, t.stash, t.sent]).toEqual([DRAFT, null, []]);
  });
  it.each<[string, string]>([['an extra row', `${LINES}\nmine`], ['words added to the last row', `${LINES} mine`], ['only the start of ours', TEXT], ['words of their own', 'mine']])(
    'the box shows %s between a look and the next C-u: no further key, both kept', async (_n, box) => {
      const t = stuck(); afterKey(t, 'C-u', 1, () => { t.box = box === TEXT ? `${TEXT.slice(0, 8)}` : box; }); const now = box === TEXT ? TEXT.slice(0, 8) : box;
      await send(t, LINES); expect([t.box, t.stash]).toEqual([now, DRAFT]); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([1, 1]);
    });
  it.each<[string, () => string | null]>([['fails', () => null], ['shows no box', () => 'nothing here\n'], ['shows a dialog', () => 'Do you want to proceed?\n❯ 1. Yes\n  2. No\n\nEnter to confirm · Esc to cancel\n']])(
    'a look between two C-u %s: no further key', async (_n, look) => {
      const t = stuck(); afterKey(t, 'C-u', 1, () => { t.look = look; });
      await send(t, LINES); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([1, 1]); expect(t.stash).toBe(DRAFT);
    });
  it('one space changed inside our text before the first C-u: not wholly ours, so no key', async () => {
    const t = stuck(); t.at = (what) => { if (what === 'look' && count(t, 'Enter') === 2) t.box = t.box.replace('look at', 'lookat'); };
    await send(t, LINES); expect([t.box, t.stash]).toEqual([LINES.replace('look at', 'lookat'), DRAFT]); expect(count(t, 'C-u')).toBe(0);
  });
  it('text that appears once the box is clear, before the pop: no pop', async () => {
    const t = stuck(); const look = { n: 0 };
    // The clear's own last look sees an empty box; the next one, right before the pop, sees a person's text.
    t.at = (what) => { if (what === 'look' && count(t, 'C-u') > 0 && t.box === '') { look.n += 1; if (look.n === 2) { t.at = null; t.box = TEXT.slice(0, 8); } } };
    await send(t); expect([t.box, t.stash]).toEqual([TEXT.slice(0, 8), DRAFT]); expect(count(t, 'C-s')).toBe(1);
  });
});

// A row costs two kills, and each kill a look before the next: at 50 ms a look and 50 ms a wait, nineteen rows are 37 kills in under 4 s.
// The pane is as tall as the fleet's, 50 rows, where a box is at its row limit with twenty: one of them could be out of view.
// So after two ignored Enters, no clearing key goes out; the text stays.
describe('how long one clean-up of our own text may take', () => {
  const rows = (n: number): string => Array.from({ length: n }, (_v, i) => `row ${i + 1} of our own message`).join('\n');
  /** Both Enters swallowed over a saved draft, a look taking `look` ms from the first kill on. */
  async function cleaned(n: number, look: number) {
    const t = terminal(); t.box = DRAFT; t.swallow = 2; t.twoKills = true; t.height = 50; let clock = 0; let first: number | null = null; let last = 0;
    t.at = (what, key) => { if (what === 'look' && first !== null) clock += look; if (what === 'key' && key === 'C-u') { first ??= clock; last = clock; } };
    const res = await sendPrompt({ tmux: new Tmux(t.run), queue: new KeyedQueue(), now: () => clock, sleep: async (ms) => { clock += ms; } }, ID, rows(n), { onDraft: 'stash' });
    return { t, res, took: last - first! };
  }
  it('nineteen rows, one under the limit, are cleared to the last one, and the draft comes back', async () => {
    const { t, res } = await cleaned(19, 50); expect(count(t, 'C-u')).toBe(37); expect([t.box, t.stash]).toEqual([DRAFT, null]); expect(res).toMatchObject({ ok: false, error: 'enter-ignored-restored' });
  });
  it('twenty rows, the limit: after two ignored Enters, no clearing key goes out; the text stays in the box, the draft in the stash, and the log says where it is', async () => {
    const { t, res } = await cleaned(20, 50); expect(count(t, 'Enter')).toBe(2); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([0, 1]); expect([t.box, t.stash]).toEqual([rows(20), DRAFT]); expect(res).toMatchObject({ ok: false, error: 'enter-ignored' });
    expect(warned.filter((l) => l.includes("with the draft still in Claude Code's stash (the box holds text this send cannot prove its own)"))).toHaveLength(1);
  });
  it('looks that are slow end it at its limit: what is left stays, and so does the draft in the stash', async () => {
    const { t, took } = await cleaned(19, 1000); expect(t.box).toMatch(/^row 1 of our own message\n/); expect(t.stash).toBe(DRAFT); expect(count(t, 'C-s')).toBe(1);
    expect(took).toBeGreaterThan(3000); expect(took).toBeLessThanOrEqual(6000 + 1050);
  });
});

describe('how long the clear of a draft the caller asked to replace may take', () => {
  it('looks that are slow end it at 3 s: nothing is typed, and what is left of the draft stays', async () => {
    const t = terminal(); t.box = Array.from({ length: 10 }, (_v, i) => `a person's row ${i + 1}`).join('\n'); let clock = 0; let first: number | null = null; let last = 0;
    t.at = (what, key) => { if (what === 'look' && first !== null) clock += 500; if (what === 'key' && key === 'C-u') { first ??= clock; last = clock; } };
    const res = await sendPrompt({ tmux: new Tmux(t.run), queue: new KeyedQueue(), now: () => clock, sleep: async (ms) => { clock += ms; } }, ID, 'our message', { onDraft: 'replace' });
    expect(res.ok).toBe(false); expect(t.lines).toEqual([]); expect(t.box).toMatch(/^a person's row 1\n/); expect(last - first!).toBeGreaterThan(1500); expect(last - first!).toBeLessThanOrEqual(3000 + 700);
  });
});

describe('the other clears look before every press too', () => {
  const OLD = 'the first line of an old draft\nits second\nits third';
  it("'replace', the operator's own: clears what they were shown, then sends", async () => {
    const t = terminal(); t.box = OLD; expect(await send(t, TEXT, { onDraft: 'replace' })).toEqual({ ok: true }); expect(t.sent).toEqual([TEXT]);
  });
  it("'replace' stops at text that was not there, and says what is left", async () => {
    const t = terminal(); t.box = OLD; afterKey(t, 'C-u', 1, () => { t.box = 'newer words'; });
    expect(await send(t, TEXT, { onDraft: 'replace' })).toEqual({ ok: false, error: 'draft-clear-failed', draft: 'newer words' }); expect(count(t, 'C-u')).toBe(1); expect(t.lines).toEqual([]);
  });
  it("'replace' stops at a row put on top of the draft, in a box that shows all its rows", async () => {
    const t = terminal(); t.box = OLD; afterKey(t, 'C-u', 1, () => { t.box = `mine on top\n${t.box}`; });
    expect(await send(t, TEXT, { onDraft: 'replace' })).toEqual({ ok: false, error: 'draft-clear-failed', draft: 'mine on top' }); expect(count(t, 'C-u')).toBe(1); expect(t.lines).toEqual([]);
  });
  it('a /clear the caller left there is cleared; one a person changed meanwhile is not', async () => {
    const t = terminal(); t.box = '/clear'; expect(await send(t, TEXT, { ownStrandedClear: true })).toEqual({ ok: true }); expect(t.sent).toEqual([TEXT]);
    const u = terminal(); u.box = '/clear'; afterKey(u, 'C-u', 1, () => { u.box = 'mine now'; }); u.at = ((at) => (w: 'look' | 'key', k: string) => at?.(w, k))(u.at);
    expect(await send(u, TEXT, { ownStrandedClear: true })).toMatchObject({ ok: false }); expect(u.box).toBe('mine now'); expect(count(u, 'C-u')).toBe(1);
  });
  const CLIP = '/home/u/.cc-clips/lane-a-project-a/shot.png';
  it('an attachment that never echoed, with other text in the box: no C-u at all', async () => {
    const t = terminal(); afterKey(t, literal, 1, () => { t.box = 'their own words'; });
    expect(await send(t, TEXT, { attachments: [CLIP] })).toMatchObject({ ok: false, error: 'verify-failed', draft: 'their own words' }); expect(count(t, 'C-u')).toBe(0); expect(t.box).toBe('their own words');
  });
  it('an attachment that shows up whole only after the wait is ours, and is cleared', async () => {
    const t = terminal(); let looks = 0;
    t.look = () => { if (t.lines.length === 0) return undefined; looks += 1; return looks > ECHO_BUDGET_MS / ECHO_POLL_MS + 1 ? undefined : `${'─'.repeat(40)}\n❯ \n${'─'.repeat(40)}\n`; };
    const res = await send(t, TEXT, { attachments: [CLIP] });
    expect(res).toMatchObject({ ok: false, error: 'verify-failed' }); expect(res).not.toHaveProperty('draft'); expect([t.box, t.sent]).toEqual(['', []]);
  });
  it('and one of twelve rows to its last one, at two presses a row', async () => {
    const t = terminal(); t.twoKills = true; let looks = 0; const text = Array.from({ length: 12 }, (_v, i) => `row ${i + 1} of it`).join('\n');
    t.look = () => { if (t.lines.length === 0) return undefined; looks += 1; return looks > ECHO_BUDGET_MS / ECHO_POLL_MS + 1 ? undefined : `${'─'.repeat(40)}\n❯ \n${'─'.repeat(40)}\n`; };
    expect(await send(t, text, { attachments: [CLIP] })).toMatchObject({ ok: false, error: 'verify-failed' }); expect([t.box, t.sent]).toEqual(['', []]); expect(count(t, 'C-u')).toBeGreaterThan(20);
  });
  it('an attachment the box never shows: nothing can be proven ours, so no C-u', async () => {
    const t = terminal(); t.look = () => (t.lines.length === 0 ? undefined : `${'─'.repeat(40)}\n❯ \n${'─'.repeat(40)}\n`);
    expect(await send(t, TEXT, { attachments: [CLIP] })).toMatchObject({ ok: false, error: 'verify-failed' }); expect(count(t, 'C-u')).toBe(0);
  });
});

// A capture can end above a row the box holds: its first row is there and its closing rule is not. Such a box is neither empty nor ours.
describe('a look that ends before the closing rule', () => {
  /** The box cut off below its first row. */
  const cut = (t: Terminal): string => `${t.stash === null ? '' : ' › stashed ·\n'}${'─'.repeat(t.cols)}\n❯ ${t.box.split('\n')[0]}\n`;
  /** From the look for which `when` holds on, `n` looks are cut. */
  const cutWhen = (t: Terminal, when: () => boolean, n = Infinity, then: () => void = () => undefined): void => {
    let left = n; let on = false;
    t.look = () => { if (!on && when()) { on = true; then(); } if (!on || left <= 0) return undefined; left -= 1; return cut(t); };
  };
  const stuck = (): Terminal => { const t = terminal(); t.box = DRAFT; t.swallow = 2; t.twoKills = true; return t; };
  const TWO = `${TEXT}\nand a second line`;
  const kept = (t: Terminal, box: string, kills: number): void => {
    expect([t.box, t.stash, t.sent]).toEqual([box, DRAFT, []]); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([kills, 1]); expect(warned.join('\n')).toContain("with the draft still in Claude Code's stash");
  };
  it("between two kills, over a person's new row: no further key, both texts kept", async () => {
    const t = stuck(); cutWhen(t, () => count(t, 'C-u') === 1, 1, () => { t.box += 'new words of theirs'; });
    expect(await send(t, TWO)).toMatchObject({ ok: false, error: 'enter-ignored' }); kept(t, `${TEXT}\nnew words of theirs`, 1);
  });
  it.each<[string, (t: Terminal) => void]>([['the same row in view', (t) => { t.look = null; }], ['a look with no box in it', (t) => { t.look = () => 'nothing here\n'; }]])('control, %s: one kill, both texts kept', async (_n, show) => {
    const t = stuck(); afterKey(t, 'C-u', 1, () => { t.box += 'new words of theirs'; show(t); });
    await send(t, TWO); kept(t, `${TEXT}\nnew words of theirs`, 1);
  });
  it('control, nobody typed: cleared, and the draft comes back', async () => {
    const t = stuck(); expect(await send(t, TWO)).toMatchObject({ ok: false, error: 'enter-ignored-restored' }); expect([t.box, t.stash]).toEqual([DRAFT, null]);
  });
  it('once our text is gone, over a row below an empty first one: not read as empty, no pop', async () => {
    const t = stuck(); cutWhen(t, () => count(t, 'C-u') === 1, Infinity, () => { t.box = '\ntheirs'; }); await send(t); kept(t, '\ntheirs', 1);
  });
  it('at the pop alone: no pop', async () => {
    const t = stuck(); let empty = 0; cutWhen(t, () => count(t, 'C-u') > 0 && t.box === '' && ++empty === 2, Infinity, () => { t.box = '\ntheirs'; }); await send(t); kept(t, '\ntheirs', 1);
  });
  it('at the first look of the give-back, over an empty first row: no pop', async () => {
    const t = terminal(); t.box = DRAFT; t.fails = { answer: notRun('spawn') }; cutWhen(t, () => t.lines.length > 0, 1, () => { t.box = '\ntheirs'; });
    expect(await send(t)).toMatchObject({ ok: false, error: 'type-failed' }); kept(t, '\ntheirs', 0); expect(warned.join('\n')).toContain('the whole box is not in the capture');
  });
  it('after the key that saves the draft: not read as empty, so nothing is typed and no second key is pressed', async () => {
    const t = terminal(); t.box = DRAFT; cutWhen(t, () => count(t, 'C-s') === 1, Infinity, () => { t.box = '\ntheirs'; });
    expect(await send(t)).toMatchObject({ ok: false, error: 'stash-failed' }); expect(t.lines).toEqual([]); kept(t, '\ntheirs', 0);
  });
  it('after the send: the draft is not reported as restored', async () => {
    const t = terminal(); t.box = DRAFT; cutWhen(t, () => t.sent.length > 0);
    expect(await send(t)).toEqual({ ok: true, draftRestore: 'restore-unverified' }); expect([t.box, count(t, 'C-s')]).toEqual([DRAFT, 1]);
  });
  it('where a first line was refused: the look could not say whether anything went in', async () => {
    const t = terminal(); t.fails = { answer: tmux(1) }; cutWhen(t, () => t.lines.length > 0);
    expect(await send(t, TEXT, { beforeTyping: () => 'go' })).toMatchObject({ ok: false, error: 'type-failed', typeStop: { line: 'first', why: 'refused', look: 'unread' } });
  });
  // The first look of a send: what stands below it is not known, so the box is not taken as empty and not as a draft either.
  it.each<[string, Opts, string]>([['a draft below an empty first row, to be saved', { onDraft: 'stash' }, '\nNew human text'], ['the same, refused on any draft', {}, '\nNew human text'], ['the same, to be replaced', { onDraft: 'replace' }, '\nNew human text'],
    ['a draft whose first row shows, to be saved', { onDraft: 'stash' }, 'first row\nNew human text'], ['our own text with theirs below it, resumed', { resumeIfOwn: true }, `${TEXT}\nNew human text`], ['the same, resumed whole', { resumeIfOwn: 'whole' }, `${TEXT}\nNew human text`],
    ['a /clear the caller left there, theirs below it', { ownStrandedClear: true }, '/clear\ntheirs'],
    ['an attachment', { attachments: ['/home/u/.cc-clips/lane-a-project-a/shot.png'] }, '\nNew human text'], ['an empty box', {}, '']])('the first look, %s: unreadable, no key at all, and the box as it was', async (_n, opts, box) => {
    const t = terminal(); t.box = box; cutWhen(t, () => true, 1);
    expect(await send(t, TEXT, opts)).toMatchObject({ ok: false, error: 'box-unreadable' }); expect([t.keys, t.lines, t.box, t.stash]).toEqual([[], [], box, null]);
  });
  it('control, the whole box in the first look: the draft is saved, our text is sent and the draft comes back', async () => {
    const t = terminal(); t.box = '\nNew human text';
    expect(await send(t, TEXT, { onDraft: 'stash' })).toEqual({ ok: true, draftRestore: 'restored' }); expect([t.sent, t.box, t.stash]).toEqual([[TEXT], '\nNew human text', null]);
  });
  it.each<[string, Opts, string]>([['a /clear the caller left there', { ownStrandedClear: true }, '/clear'], ["a draft the caller asked to replace", { onDraft: 'replace' }, 'an old draft']])('%s, cut once it is gone: nothing is typed', async (_n, opts, box) => {
    const t = terminal(); t.box = box; cutWhen(t, () => count(t, 'C-u') === 1, Infinity, () => { t.box = '\ntheirs'; });
    expect(await send(t, TEXT, opts)).toEqual({ ok: false, error: 'box-unreadable' }); expect([t.keys, t.box]).toEqual([['C-u'], '\ntheirs']);
  });
  it('an attachment that never echoed: the box is unreadable, never read as cleared', async () => {
    const t = terminal(); cutWhen(t, () => t.lines.length > 0, Infinity, () => { t.box = '\ntheirs'; });
    expect(await send(t, TEXT, { attachments: ['/home/u/.cc-clips/lane-a-project-a/shot.png'] })).toMatchObject({ ok: false, error: 'box-unreadable' }); expect([count(t, 'C-u'), t.box]).toEqual([0, '\ntheirs']);
  });
  it('a retry whose text leaves between its two looks: unreadable, not "nothing to submit"', async () => {
    const t = terminal(); t.box = TEXT; let looks = 0; cutWhen(t, () => ++looks === 2, Infinity, () => { t.box = '\ntheirs'; });
    expect(await send(t, TEXT, { resumeIfOwn: 'whole' })).toMatchObject({ ok: false, error: 'box-unreadable' }); expect(t.keys).toEqual([]);
  });
});

// The spaces a row starts with are text: a person who only moved a row has changed it.
describe('a row whose indent a person changed', () => {
  const ROWS = ['  first of ours', '    second of ours', 'third of ours'] as const;
  const OURS = ROWS.join('\n');
  const stuck = (): Terminal => { const t = terminal(); t.box = DRAFT; t.swallow = 2; return t; };
  const CHANGES: [string, 0 | 1, string][] = [['added to the first row', 0, `  ${ROWS[0]}`], ['taken from the first row', 0, ROWS[0].trim()], ['changed on the first row', 0, `\u2003${ROWS[0].trim()}`],
    ['added to a later row', 1, `   ${ROWS[1]}`], ['taken from a later row', 1, ROWS[1].trim()], ['changed on a later row', 1, `  ${ROWS[1].trim()}`]];
  describe.each(CHANGES)('%s', (_n, at, now) => {
    const change = (t: Terminal): void => { const rows = t.box.split('\n'); rows[at] = now; t.box = rows.join('\n'); };
    it('before the first kill: no key, both texts kept', async () => {
      const t = stuck(); t.at = (what) => { if (what === 'look' && count(t, 'Enter') === 2) { t.at = null; change(t); } };
      await send(t, OURS); expect([t.box, t.stash]).toEqual([ROWS.map((r, i) => (i === at ? now : r)).join('\n'), DRAFT]); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([0, 1]);
    });
    it('between two kills: no further key, both texts kept', async () => {
      const t = stuck(); afterKey(t, 'C-u', 1, () => { change(t); });
      expect(await send(t, OURS)).toMatchObject({ ok: false, error: 'enter-ignored' }); expect([t.box, t.stash]).toEqual([[ROWS[0], ROWS[1]].map((r, i) => (i === at ? now : r)).join('\n'), DRAFT]); expect([count(t, 'C-u'), count(t, 'C-s')]).toEqual([1, 1]);
    });
  });
  it.each([0, 24])('control, untouched (rows cut at %i columns, 0 for none): cleared, and the draft comes back', async (cols) => {
    const t = stuck(); if (cols > 0) t.cols = cols; expect(await send(t, OURS)).toMatchObject({ ok: false, error: 'enter-ignored-restored' }); expect([t.box, t.stash]).toEqual([DRAFT, null]);
  });
});

// A person's spaces in front of a row the terminal wrapped: the row's own indent is two columns, and a space more is text. The row
// breaks at `at`, one past a space, so nothing of our own text starts it. Every case types over a saved draft, through the renewal host.
describe.each(FIRST_PROMPTS)('%s, a wrapped row whose start a person changed', (type) => {
  const text = INJECTED_PROMPTS[type].text; const at = text.indexOf(' ', 39) + 1;
  const put = (what: string) => (box: string): string => box.slice(0, at) + what + box.slice(at);
  const EDITS: [string, (box: string) => string][] = [['two spaces', put('  ')], ['one space', put(' ')], ['a wide space', put('\u2003')], ['a space that does not break', put('\u00a0')], ['a tab', put('\t')],
    ['a wide space that ends the row above', (b) => `${b.slice(0, at - 1)}\u2003${b.slice(at - 1)}`], ['a changed letter', (b) => `${b.slice(0, at)}~${b.slice(at + 1)}`]];
  const MOMENTS: [string, number, number][] = [['on the first look after the typing', 0, 0], ['at the first swallowed Enter', 1, 1], ['at the second swallowed Enter', 2, 2]];
  const world = (swallow: number): Terminal => { const t = terminal(); t.cols = at + 2; t.box = DRAFT; t.swallow = swallow; return t; };
  const deliver = (t: Terminal) => renewalHostOf({ tmux: new Tmux(t.run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 } } } as never, { startsOf: () => ({ ok: true, rows: [] }) } as never).deliver(ID, type);
  describe.each(MOMENTS)('%s', (_m, swallow, pressed) => {
    it.each(EDITS)('%s: no Enter, no cleanup key, nothing typed again, both texts kept', async (_n, edit) => {
      const t = world(swallow); const changed = edit(text); let typed = 0; let entered = 0;
      t.at = (what, key) => {
        if (what === 'key' && literal(key)) typed += 1;
        if (what === 'key' && key === 'Enter') entered += 1;
        if (what === 'look' && typed === 1 && entered === pressed) { t.at = null; t.box = edit(t.box); }
      };
      expect((await deliver(t)).kind).toBe('refused');
      expect([t.box, t.stash, t.sent]).toEqual([changed, DRAFT, []]); expect([count(t, 'Enter'), count(t, 'C-u'), count(t, 'C-s'), t.lines.length]).toEqual([pressed, 0, 1, 1]);
    });
    it('control, unchanged: sent, or cleared once both Enters were swallowed, and the draft comes back', async () => {
      const t = world(swallow); const sent = swallow < 2;
      expect((await deliver(t)).kind).toBe(sent ? 'sent' : 'refused');
      expect([t.box, t.stash, t.sent]).toEqual([DRAFT, null, sent ? [text] : []]); expect([count(t, 'Enter'), t.lines.length]).toEqual([Math.min(2, swallow + 1), 1]); expect(count(t, 'C-u') > 0).toBe(!sent);
    });
  });
});
