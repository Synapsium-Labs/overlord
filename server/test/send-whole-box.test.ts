// Before EVERY Enter that submits text, a fresh capture shows the whole box, from its marker row to its closing rule, equal to the text
// this call typed (#6005). An extra row, a longer or another draft, a blank, failed or stale capture: no Enter, no clear, no retyping,
// and never `ok`. `ok` comes only from a later capture that shows the text gone.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INJECTED_PROMPTS } from '../../shared/injected-prompts.mjs';
import { IDLE_COMPACT_NUDGE_PROMPT } from '../../shared/api.js';
import { operatorMessageSubject } from '../../shared/operatorMessages.js';
import { FIXED_LINE_MAIL, mailNudgeOf } from '../src/coord/envelope.js';
import { renewalHostOf } from '../src/continuity/renewalWiring.js';
import type { RenewalPrompt } from '../src/continuity/sessionHost.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { sendPrompt, submitEnter, type SendResult } from '../src/inject/send.js';
import { rowsAsTyped } from '../src/inject/typedRows.js';
import { notRun, terminal, type Terminal } from './renewalTargetWorld.js';

afterEach(() => { vi.restoreAllMocks(); });

const ID = 'lane-a-project-a';
const TYPES = ['renewal-first-prompt', 'renewal-continue', 'overlord-first-prompt', 'coordinator-renewal-first-prompt', 'renewal-continue-nudge'] as const satisfies readonly RenewalPrompt[];
const keysOf = (t: Terminal): string => t.keys.map((k) => (k.length > 8 ? 'line' : k)).join(',');
const enters = (t: Terminal): number => t.keys.filter((k) => k === 'Enter').length;

/** `then` runs right after the first Enter was taken by the terminal. */
function afterFirstEnter(t: Terminal, then: () => void): void {
  let seen = false;
  t.at = (what, key) => { if (seen && what === 'look') { t.at = null; then(); } if (what === 'key' && key === 'Enter') seen = true; };
}
/** `then` runs right before the capture that follows the typing. */
function afterTyping(t: Terminal, then: () => void): void {
  let seen = false;
  t.at = (what, key) => { if (seen && what === 'look') { t.at = null; then(); } if (what === 'key' && key.length > 8) seen = true; };
}

describe.each(TYPES)('%s, through the renewal host', (type) => {
  const text = INJECTED_PROMPTS[type].text;
  const deliver = (t: Terminal) => renewalHostOf({ tmux: new Tmux(t.run), queue: new KeyedQueue(), time: { clock: { wall: () => 0 } } } as never,
    { startsOf: () => ({ ok: true, rows: [] }) } as never).deliver(ID, type);

  describe.each([['one row', 200], ['a wrapped display', 60]] as const)('on %s', (_d, cols) => {
    const at = (): Terminal => { const t = terminal(); t.cols = text.length > 190 && cols === 200 ? 400 : cols; return t; };
    it.each([['on the same line', ' and then some'], ['on a row of its own', '\nand then some']])('extra text %s after the typing: no Enter, nothing cleared, not sent', async (_n, extra) => {
      const t = at(); afterTyping(t, () => { t.box += extra; });
      expect((await deliver(t)).kind).toBe('refused');
      expect(keysOf(t)).toBe('line'); expect([t.box, t.sent]).toEqual([text + extra, []]);
    });
    it.each([['on the same line', ' and then some'], ['on a row of its own', '\nand then some']])('extra text %s after an ignored first Enter: no second one, not sent', async (_n, extra) => {
      const t = at(); t.swallow = 1; afterFirstEnter(t, () => { t.box += extra; });
      expect((await deliver(t)).kind).toBe('refused');
      expect(keysOf(t)).toBe('line,Enter'); expect([t.box, t.sent]).toEqual([text + extra, []]);
    });
    it.each<[string, () => string | null]>([['blank', () => ''], ['failed', () => null]])('captures %s after the first Enter: no second one, not sent', async (_n, look) => {
      const t = at(); t.swallow = 1; afterFirstEnter(t, () => { t.look = look; });
      expect((await deliver(t)).kind).toBe('refused');
      expect(keysOf(t)).toBe('line,Enter'); expect([t.box, t.sent]).toEqual([text, []]);
    });
    // A space inside a row, away from any join: the one that ends the first word is on the first row on every display here.
    const edits: [string, (b: string) => string][] = [['removed', (b) => b.replace(' ', '')], ['added', (b) => b.replace(' ', '  ')]];
    it.each(edits)('one space %s inside a row after the typing: no Enter, not sent', async (_n, edit) => {
      const t = at(); afterTyping(t, () => { t.box = edit(t.box); });
      expect((await deliver(t)).kind).toBe('refused'); expect(keysOf(t)).toBe('line'); expect([t.box, t.sent]).toEqual([edit(text), []]);
    });
    it.each(edits)('one space %s inside a row after an ignored first Enter: no second one, not sent', async (_n, edit) => {
      const t = at(); t.swallow = 1; afterFirstEnter(t, () => { t.box = edit(t.box); });
      expect((await deliver(t)).kind).toBe('refused'); expect(keysOf(t)).toBe('line,Enter'); expect([t.box, t.sent]).toEqual([edit(text), []]);
    });
    it('control: an ignored first Enter and the box unchanged and readable is exactly one more Enter, sent once', async () => {
      const t = at(); t.swallow = 1;
      expect(await deliver(t)).toEqual({ kind: 'sent' }); expect(keysOf(t)).toBe('line,Enter,Enter'); expect(t.sent).toEqual([text]);
    });
    it('control: a first Enter that worked is the only one', async () => {
      const t = at(); expect(await deliver(t)).toEqual({ kind: 'sent' }); expect(keysOf(t)).toBe('line,Enter'); expect(t.sent).toEqual([text]);
    });
  });
});

const TEXT = 'please look at the failing build and say what broke';
type Opts = NonNullable<Parameters<typeof sendPrompt>[3]>;
const send = (t: Terminal, text = TEXT, opts: Opts = { onDraft: 'stash' }): Promise<SendResult> => sendPrompt({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, text, opts);

/** The ways a send reaches its Enters: into an empty box, over a stash that is not its own, around a draft it saved, and finishing its
 *  own text that an earlier call left in the box. */
const PATHS: [string, (t: Terminal) => void, Opts][] = [
  ['an empty box', () => undefined, { onDraft: 'stash' }],
  ['over a stash held before', (t) => { t.stash = 'someone saved this earlier'; }, { onDraft: 'stash' }],
  ['around a draft it saved', (t) => { t.box = 'half a thought'; }, { onDraft: 'stash' }],
  ['its own text, resumed', (t) => { t.box = TEXT; }, { onDraft: 'stash', resumeIfOwn: true }],
  ['its own text, resumed whole', (t) => { t.box = TEXT; }, { resumeIfOwn: 'whole' }],
];
describe.each(PATHS)('a send into %s', (name, set, opts) => {
  const resumed = name.startsWith('its own');
  const start = (): Terminal => { const t = terminal(); set(t); return t; };
  // The first Enter works; before the next look a person's new draft is in the box.
  it.each([['24 characters', 24], ['23 characters', 23], ['no character', 0]])('a new draft that shares %s with ours after the first Enter worked is never submitted', async (_n, shared) => {
    const t = start(); const draft = `${TEXT.slice(0, shared)}~ a person's own words`;
    afterFirstEnter(t, () => { t.box = draft; });
    const res = await send(t, TEXT, opts);
    expect(enters(t)).toBe(1); expect(t.sent).toEqual([TEXT]); expect(t.box).toBe(draft);
    // By its marker row, a draft that starts as ours does may be ours. A whole resume goes by our last characters, and those left.
    if (shared === 24 && opts.resumeIfOwn !== 'whole') expect(res).toMatchObject({ ok: false });
    if (!res.ok) expect(res).not.toHaveProperty('submittable');
  });
  it.each([['an extra row', `${TEXT}\nmore`], ['a longer draft', `${TEXT} more`], ['words in front of ours', `wait, ${TEXT}`], ['a row above ours', `wait\n${TEXT}`]])('%s after an ignored first Enter: no second one, not ok, nothing cleared', async (_n, box) => {
    const t = start(); t.swallow = 1; afterFirstEnter(t, () => { t.box = box; });
    const res = await send(t, TEXT, opts);
    expect(res).toMatchObject({ ok: false }); expect(res).not.toHaveProperty('submittable'); expect(enters(t)).toBe(1); expect([t.box, t.sent]).toEqual([box, []]);
    expect(t.keys).not.toContain('C-u');
  });
  it.each<[string, (string | null)[]]>([
    ['eight blank captures', Array(8).fill('')], ['eight failed captures', Array(8).fill(null)], ['one stale match and seven blanks', [undefined as never, ...Array(7).fill('')]],
  ])('%s, then a draft with nothing of ours: that draft is not submitted', async (_n, looks) => {
    const t = start(); let i = 0;
    afterFirstEnter(t, () => { const stale = TEXT; const now = t.box; t.box = stale; t.look = () => { const v = looks[i]; i += 1; if (i === 2 && looks[0] === undefined) t.box = now; if (i > looks.length) { t.look = null; t.box = 'a person\'s own words'; return undefined; } return v; }; });
    await send(t, TEXT, opts);
    expect(enters(t)).toBe(1); expect(t.sent).toEqual([TEXT]);
  });
  it('one failed capture right before the second Enter stops it', async () => {
    const t = start(); t.swallow = 1; let looks = 0;
    afterFirstEnter(t, () => { t.look = () => { looks += 1; return looks >= 8 ? null : undefined; }; });
    expect(await send(t, TEXT, opts)).toMatchObject({ ok: false }); expect(enters(t)).toBe(1); expect(t.sent).toEqual([]);
  });
  it('control: an ignored first Enter with everything readable and unchanged is exactly one more', async () => {
    const t = start(); t.swallow = 1; expect(await send(t, TEXT, opts)).toMatchObject({ ok: true }); expect(enters(t)).toBe(2); expect(t.sent).toEqual([TEXT]);
    expect(t.lines).toHaveLength(resumed ? 0 : 1);
  });
  if (resumed) {
    it.each([['an extra row', `${TEXT}\nmore`], ['a longer draft', `${TEXT} more`]])('%s that came right before the first Enter: none is pressed', async (_n, box) => {
      const t = start(); let looks = 0; t.at = (what) => { if (what === 'look') { looks += 1; if (looks === 2) t.box = box; } };
      expect(await send(t, TEXT, opts)).toMatchObject({ ok: false, error: 'draft-present', draft: box }); expect(t.keys).toEqual([]);
    });
    it('the box emptied right before the first Enter: none is pressed, and it is not ok', async () => {
      const t = start(); let looks = 0; t.at = (what) => { if (what === 'look') { looks += 1; if (looks === 2) t.box = ''; } };
      expect(await send(t, TEXT, opts)).toMatchObject({ ok: false, error: opts.resumeIfOwn === 'whole' ? 'nothing-to-submit' : 'draft-present' }); expect(t.keys).toEqual([]);
    });
  }
});

describe('spaces are compared row by row', () => {
  const wraps = (words: boolean): Terminal => { const t = terminal(); t.cols = 40; t.words = words; return t; };
  const LONG = `please read https://example.test/${'a-long-path/'.repeat(6)}end and  say what   broke there today`;
  it.each([['at spaces', true], ['wherever the row is full', false]])('control: unchanged text the terminal wraps %s, a long word included, is one Enter', async (_n, words) => {
    for (const text of [TEXT, LONG, `${LONG}\n\n    an indented line under a blank one\n${LONG}`]) {
      const t = wraps(words); expect(await send(t, text), text).toEqual({ ok: true }); expect(enters(t)).toBe(1); expect(t.sent).toEqual([text]);
    }
  });
  it.each<[string, (b: string) => string]>([
    ['a double space made single', (b) => b.replace('and  say', 'and say')], ['a space more in a later row', (b) => b.replace('broke there', 'broke  there')], ['a space inside the long word', (b) => b.replace('https://ex', 'https:// ex')],
    ['an indent lost', (b) => b.replace('    an ind', 'an ind')], ['an indent grown', (b) => b.replace('    an ind', '     an ind')], ['a blank row more at the end', (b) => `${b}\n`], ['the blank row gone', (b) => b.replace('\n\n', '\n')],
    ['a line broken in two', (b) => b.replace('an indented line', 'an\nindented line')], ['two lines joined', (b) => b.replace('short\nand', 'short and')],
  ])('%s: no Enter, and none after an ignored first', async (_n, edit) => {
    const text = `${LONG}\n\n    an indented line under a blank one\nshort\nand over`; expect(edit(text)).not.toBe(text);
    const first = wraps(true); first.at = (what) => { if (what === 'look' && first.lines.length === 5) { first.at = null; first.box = edit(first.box); } };
    expect(await send(first, text)).toMatchObject({ ok: false }); expect(enters(first)).toBe(0); expect(first.box).toBe(edit(text));
    const second = wraps(true); second.swallow = 1; afterFirstEnter(second, () => { second.box = edit(second.box); });
    expect(await send(second, text)).toMatchObject({ ok: false }); expect(enters(second)).toBe(1); expect(second.sent).toEqual([]);
  });
  // A line over 800 characters is a paste chip on Linux, and was drawn as text on macOS (`renderedAsTyped`, guard 3).
  it('a line over the paste floor drawn in full: one Enter unchanged, none with a space less', async () => {
    const text = `${LONG} `.repeat(7).trim(); expect(text.length).toBeGreaterThan(800);
    const same = wraps(true); same.cols = 200; expect(await send(same, text)).toEqual({ ok: true }); expect([enters(same), same.sent]).toEqual([1, [text]]);
    const cut = wraps(true); cut.cols = 200; cut.at = (what) => { if (what === 'look' && cut.lines.length > 0 && cut.box === text) cut.box = text.replace('and  say', 'and say'); };
    expect(await send(cut, text)).toMatchObject({ ok: false }); expect(enters(cut)).toBe(0);
  });
  it('at the row limit too: one space less in a row in view', async () => {
    const text = Array.from({ length: 30 }, (_v, i) => `row number ${i + 1} of this message`).join('\n');
    const t = terminal(); t.height = 50; t.at = (what) => { if (what === 'look' && t.lines.length === 30) { t.at = null; t.box = t.box.replace('row number 25', 'rownumber 25'); } };
    expect(await send(t, text)).toMatchObject({ ok: false }); expect(enters(t)).toBe(0);
  });
});

// A tab this call typed is one tab, or one to eight spaces, in the row (no recorded capture shows how it is drawn). Nothing else is looser.
describe('a typed tab', () => {
  const CODE = 'if (ready) {\n\treturn  first\tsecond;\t// both of them\n\t\t  deeper still\n}\nwhy does this fail today?';
  const EARLY = 'say\twhat broke in the last build of the day';
  const typed = async (tab: string, text: string, edit?: (box: string) => string): Promise<{ t: Terminal; res: SendResult }> => {
    const t = terminal(); t.tab = tab;
    if (edit !== undefined) { expect(edit(text)).not.toBe(text); t.at = (what) => { if (what === 'look' && t.box === text) t.box = edit(text); }; }
    return { t, res: await send(t, text) };
  };
  it.each([['one space', ' '], ['four spaces', '    '], ['eight spaces', '        '], ['a tab', '\t']])('drawn as %s: exactly one Enter', async (_n, tab) => {
    for (const text of [CODE, EARLY]) { const { t, res } = await typed(tab, text); expect(res).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [text]]); }
  });
  it.each([['nothing', ''], ['nine spaces', ' '.repeat(9)], ['another character', '→']])('drawn as %s: no Enter, nothing cleared or typed again, not ok', async (_n, tab) => {
    for (const text of [CODE, EARLY]) { const { t, res } = await typed(tab, text); expect(res).toMatchObject({ ok: false }); expect(t.keys.filter((k) => k === 'Enter' || k === 'C-u' || k === 'C-s')).toEqual([]); expect(t.lines).toEqual(text.split('\n')); expect(t.box).toBe(text); }
  });
  it.each<[string, (b: string) => string]>([['one letter changed beside it', (b) => b.replace('\tsecond', '\tsecand')], ['one space removed elsewhere in its row', (b) => b.replace('return  first', 'return first')],
    ['one space removed after two tabs, below the least they take', (b) => b.replace('\t\t  deeper', 'deeper')], ['a tab where a space was typed', (b) => b.replace('of them', 'of\tthem')],
  ])('%s: no Enter', async (_n, edit) => {
    const { t, res } = await typed('    ', CODE, edit); expect(res).toMatchObject({ ok: false }); expect(enters(t)).toBe(0); expect(t.box).toBe(edit(CODE));
  });
  it('at the row limit too: the first row in view may begin after a tab', async () => {
    const text = Array.from({ length: 30 }, (_v, i) => `row\tnumber ${i + 1}\tof this message`).join('\n'); const t = terminal(); t.height = 50; t.tab = '    ';
    expect(await send(t, text)).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [text]]);
  });
  it('none of the renewal prompts, the mail notices or the idle nudge holds a tab', () => {
    const mail = { fromId: 'lane-b-project-a', subject: 'news' };
    const lines = [...Object.values(INJECTED_PROMPTS).map((p) => p.text), IDLE_COMPACT_NUDGE_PROMPT, mailNudgeOf(ID, mail).line, mailNudgeOf(ID, mail, undefined, 0, true).line,
      ...FIXED_LINE_MAIL.flatMap((r) => [operatorMessageSubject(7), 'timer: 2 due', 'pair: x#1'].map((subject) => (r.name === 'operator-message' ? r.line({ subject: operatorMessageSubject(7), body: '' }, 0) : r.line({ subject, body: '' }, 0))))];
    expect(lines.filter((l) => l === '' || l.includes('\t'))).toEqual([]);
  });
});

describe('a row that ends where the terminal broke it', () => {
  const sentAs = async (text: string, cols: number, setup: (t: Terminal) => void = () => undefined): Promise<{ t: Terminal; res: SendResult }> => {
    const t = terminal(); t.cols = cols; t.words = true; setup(t); return { t, res: await send(t, text) };
  };
  // What a message may hold where a row happens to end: each is sent with one Enter.
  it.each<[string, string]>([
    ['a run of spaces longer than the room a full row may leave', `${'word '.repeat(8)}end${' '.repeat(18)}and then the rest of it`],
    ['two words joined by a space that does not break', `${'word '.repeat(8)}no: 1000\u00a0000\u00a0000\u00a0000 kilograms and more words after it`],
    ['a line in another alphabet', 'Это обычное сообщение на другом языке, которое не помещается в одну строку и переносится дальше'],
  ])('%s', async (_n, text) => {
    const { t, res } = await sentAs(text, 60); expect(res).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [text]]);
  });
  it.each<[string, number, number]>([['a last row that is exactly full leaves a blank one for the caret: one Enter', 58, 1], ['a blank row under a short one is a row more: no Enter', 30, 0]])('%s', async (_n, length, n) => {
    const text = 'y'.repeat(length); const t = terminal(); t.cols = 60; const rule = '─'.repeat(60);
    t.look = () => (t.box === text ? `${rule}\n❯ ${text}\n  \n${rule}\n` : undefined);
    expect((await send(t, text)).ok).toBe(n === 1); expect(enters(t)).toBe(n);
  });
  it('an accent the terminal draws as one letter and the text spells as two is the same text', async () => {
    const text = 'please try another place today, the cafe\u0301 is closed'; const t = terminal(); t.at = (what) => { if (what === 'look') t.box = t.box.normalize('NFC'); };
    expect(await send(t, text)).toEqual({ ok: true }); expect(enters(t)).toBe(1);
  });
  it('a line break put into a half-full row of another alphabet: no Enter', async () => {
    const text = 'Это обычное сообщение на другом языке, и потом ещё немного слов'; const t = terminal(); t.cols = 60; t.words = true;
    const broken = text.replace('и потом', '\nи потом'); afterTyping(t, () => { t.box = broken; });
    expect(await send(t, text)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, broken]);
  });
  it('the first line\'s indent taken out of a box below its row limit: no Enter', async () => {
    const text = '    indented first line of the message\nand the second one'; const t = terminal(); t.height = 50; afterTyping(t, () => { t.box = text.trimStart(); });
    expect(await send(t, text)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, text.trimStart()]);
  });
});

describe('the start of a wrapped row', () => {
  /** What the terminal draws for its box at its row limit. */
  const shownBy = (t: Terminal): string => {
    const w = t.cols - 2; const rows = t.box.split('\n').flatMap((l) => Array.from({ length: Math.ceil(l.length / w) }, (_v, i) => l.slice(i * w, (i + 1) * w))).slice(-20);
    const rule = '─'.repeat(t.cols); const drawn = `${rule}\n${rows.map((r, i) => `${i === 0 ? '❯' : ' '} ${r}`).join('\n')}\n${rule}\n  ? for shortcuts`;
    return `${'\n'.repeat(50 - drawn.split('\n').length)}${drawn}`;
  };
  const AT = TEXT.indexOf(' ', 24) + 1; const put = (what: string) => (b: string): string => b.slice(0, AT) + what + b.slice(AT);
  const narrow = (cols: number, words = false): Terminal => { const t = terminal(); t.cols = cols; t.words = words; return t; };
  const EDITS: [string, (b: string) => string][] = [['two spaces', put('  ')], ['one space', put(' ')], ['a wide space', put('\u2003')], ['a tab', put('\t')]];
  it.each(EDITS)('our own text from an earlier call, with %s put there: no key at all', async (_n, edit) => {
    for (const resumeIfOwn of [true, 'whole'] as const) {
      const t = narrow(AT + 2); t.box = edit(TEXT);
      expect(await send(t, TEXT, { onDraft: 'stash', resumeIfOwn })).toMatchObject({ ok: false, error: 'draft-present' }); expect([t.keys, t.sent]).toEqual([[], []]);
      const late = narrow(AT + 2); late.box = TEXT; late.swallow = 1; afterFirstEnter(late, () => { late.box = edit(late.box); });
      expect(await send(late, TEXT, { onDraft: 'stash', resumeIfOwn })).toMatchObject({ ok: false }); expect([late.keys, late.sent, late.box]).toEqual([['Enter'], [], edit(TEXT)]);
    }
  });
  it('control: unchanged, it is one Enter', async () => {
    for (const resumeIfOwn of [true, 'whole'] as const) { const t = narrow(AT + 2); t.box = TEXT; expect(await send(t, TEXT, { onDraft: 'stash', resumeIfOwn })).toEqual({ ok: true }); expect([t.keys, t.sent]).toEqual([['Enter'], [TEXT]]); }
  });
  // The row above is exactly full, so the space we typed there is the first thing in the next one, or the wrap drops it.
  it.each([['drawn', false], ['dropped', true]])('our own space after a full row, %s: one Enter', async (_n, words) => {
    const t = narrow(AT + 1, words); expect(await send(t)).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [TEXT]]);
  });
  it('and a space more there: no Enter', async () => {
    const t = narrow(AT + 1); afterTyping(t, () => { t.box = put(' ')(t.box); });
    expect(await send(t)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, put(' ')(TEXT)]);
  });
  it('a run of our own spaces that goes on into the next row: one Enter, and none with one more or one less', async () => {
    const run = `${'word '.repeat(8)}end${' '.repeat(18)}and then the rest of it`;
    const sent = narrow(50); expect(await send(sent, run)).toEqual({ ok: true }); expect([enters(sent), sent.sent]).toEqual([1, [run]]);
    for (const edit of [(b: string) => b.replace('end ', 'end  '), (b: string) => b.replace('end  ', 'end ')]) {
      const t = narrow(50); afterTyping(t, () => { t.box = edit(t.box); }); expect(await send(t, run)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, edit(run)]);
    }
  });
  it.each([['after our last word', `${TEXT}\u2003`], ['on a row of its own below it', `${TEXT}\n\u2003`], ['after our last word, one that does not break', `${TEXT}\u00a0`]])('a wide space %s: no Enter, and none after an ignored first', async (_n, box) => {
    const t = terminal(); afterTyping(t, () => { t.box = box; }); expect(await send(t)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, box]);
    const late = terminal(); late.swallow = 1; afterFirstEnter(late, () => { late.box = box; }); expect(await send(late)).toMatchObject({ ok: false }); expect([enters(late), late.box, late.sent]).toEqual([1, box, []]);
  });
  // A tab at the break is drawn on both rows, its columns shared between them.
  it('a tab typed where the row breaks: one Enter, and none with more columns than a tab takes', async () => {
    const text = 'please look at the failing\tbuild and say what broke'; const tab = (n: number, more = ''): Terminal => { const t = narrow(30); t.tab = ' '.repeat(n); if (more !== '') afterTyping(t, () => { t.box = text.replaceAll('\t', more); }); return t; };
    for (const n of [1, 4, 8]) { const t = tab(n); expect(await send(t, text)).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [text]]); }
    for (const more of [' '.repeat(11), `\t\u2003`]) { const t = tab(4, more); expect(await send(t, text)).toMatchObject({ ok: false }); expect(enters(t)).toBe(0); }
  });
  it('a wide space we typed at the end of a line, taken out: no Enter', async () => {
    const text = `${TEXT}\u2003\nand a second row`; const same = terminal(); expect(await send(same, text)).toEqual({ ok: true }); expect(same.sent).toEqual([text]);
    const t = terminal(); afterTyping(t, () => undefined); t.at = (what) => { if (what === 'look' && t.lines.length === 2) t.box = text.replace('\u2003', ''); };
    expect(await send(t, text)).toMatchObject({ ok: false }); expect(enters(t)).toBe(0);
  });
  it('at the row limit, a space in front of the first row in view: no Enter', async () => {
    // The first row in view is the second half of a line: the last of our spaces ends the row above it.
    const line = `${'word '.repeat(9)}xx`; const text = `${Array.from({ length: 30 }, (_v, i) => `${line} ${i + 10} and a second half of this row that goes on`).join('\n')}\nend`;
    const at = (edit: (pane: string) => string): Terminal => { const t = narrow(50); t.height = 50; t.look = () => (t.box === text ? edit(shownBy(t)) : undefined); return t; };
    const same = at((p) => p); expect(await send(same, text)).toEqual({ ok: true }); expect(enters(same)).toBe(1);
    const t = at((p) => p.replace('❯ ', '❯  ')); expect(await send(t, text)).toMatchObject({ ok: false }); expect(enters(t)).toBe(0);
  });
  it('a space in front of our first word, or of our paste chip: no Enter', async () => {
    const t = terminal(); afterTyping(t, () => { t.box = ` ${TEXT}`; }); expect(await send(t)).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, ` ${TEXT}`]);
    for (const chip of ['  [Pasted text #1]', '[Pasted text #1]\u2003']) {
      const c = terminal(); c.look = () => (c.box === '' ? undefined : chipPane(true, chip)); const res = await send(c, 'x'.repeat(820));
      expect(res).toMatchObject({ ok: false }); expect(enters(c)).toBe(0);
    }
  });
});

describe('a text is gone only when none of it is left', () => {
  // The first Enter opened something and submitted nothing; then a person typed into the box.
  it.each<[string, string, (b: string) => string]>([
    ['a short command with a character before it', '/clear', (b) => `x${b}`], ['a short word with a word before it', 'yes', (b) => `oh ${b}`],
    ['a long text with words before and after it', TEXT, (b) => `so ${b} or not`], ['a longer text with a word before it and its end rewritten', `${TEXT}, then tell the others about it`, (b) => `so ${b.slice(0, -12)}something else`],
  ])('%s: not ok, and no second Enter', async (_n, text, edit) => {
    const t = terminal(); t.swallow = 1; afterFirstEnter(t, () => { t.box = edit(t.box); });
    expect(await send(t, text)).toMatchObject({ ok: false }); expect([enters(t), t.sent, t.box]).toEqual([1, [], edit(text)]);
  });
});

describe('a text whose Enter was ignored is held while any 24 consecutive characters of it, whitespace removed, are left', () => {
  const LETTERS = 'abcdefghijklmnopqrstuvwxyz'; const NOTICE = mailNudgeOf(ID, { fromId: 'lane-b-project-a', subject: 'news' }).line;
  it.each<[string, string, string]>([
    ['one letter changed at each end', LETTERS, 'ZbcdefghijklmnopqrstuvwxyZ'], ['two letters changed at its start', LETTERS, 'ZZcdefghijklmnopqrstuvwxyz'],
    ['the start of it with a word in front', TEXT, 'so please look at the failing build'], ['the start of a mail notice with a letter in front', NOTICE, `x ${NOTICE.slice(0, 35)}`],
    ['the whole of it with a word in front', TEXT, `so ${TEXT}`],
  ])('%s: not ok, no second Enter, nothing cleared or typed again', async (_n, text, box) => {
    const t = terminal(); t.swallow = 1; afterFirstEnter(t, () => { t.box = box; });
    const res = await send(t, text); expect(res).toMatchObject({ ok: false, error: 'enter-ignored' }); expect(res).not.toHaveProperty('submittable');
    expect(keysOf(t)).toBe('line,Enter'); expect([t.box, t.sent]).toEqual([box, []]);
  });
  it('control: a box really empty is ok', async () => {
    for (const text of [LETTERS, TEXT, NOTICE]) { const t = terminal(); expect(await send(t, text)).toEqual({ ok: true }); expect([keysOf(t), t.sent, t.box]).toEqual(['line,Enter', [text], '']); }
  });
  // The cost of it, in the safe direction: whether ours was taken is not known from such a box.
  it('a person\'s next draft that shares 24 characters with ours after a real send: not confirmed, and the draft is left alone', async () => {
    const t = terminal(); const mine = 'please look at the failing build of mine'; afterFirstEnter(t, () => { t.box = mine; });
    expect(await send(t)).toMatchObject({ ok: false, error: 'enter-ignored' }); expect([keysOf(t), t.sent, t.box]).toEqual(['line,Enter', [TEXT], mine]);
  });
  it('a very long run of backslashes in the text does not hold the server up', async () => {
    // Drawn as one paste chip, so only the reading of the text itself takes time.
    const text = `${'\\'.repeat(100_000)}x`; const t = terminal(); t.look = () => (t.box === text ? chipPane() : undefined); const from = performance.now();
    expect(await send(t, text)).toEqual({ ok: true }); expect(performance.now() - from).toBeLessThan(3000);
  });
});

const chipPane = (closed = true, chip = '[Pasted text #1]'): string => `${'─'.repeat(200)}\n❯ ${chip}\n${closed ? `${'─'.repeat(200)}\n  ? for shortcuts` : ''}`;
describe('our own paste chip is submitted only in a box read down to its closing rule', () => {
  const LONG = 'x'.repeat(820);
  /** A terminal that draws our long line as its chip; `closed` says whether the rule under it is in view. */
  const chips = (closed: (t: Terminal) => boolean): Terminal => { const t = terminal(); t.look = () => (t.box === LONG ? chipPane(closed(t)) : undefined); return t; };
  it('no closing rule in view: no Enter, nothing cleared, not offered', async () => {
    const t = chips(() => false); const res = await send(t, LONG);
    expect(res).toMatchObject({ ok: false }); expect(res).not.toHaveProperty('submittable'); expect(keysOf(t)).toBe('line'); expect([t.box, t.sent]).toEqual([LONG, []]);
  });
  it('no closing rule in view after an ignored first Enter: no second one, not offered', async () => {
    const t = chips((x) => enters(x) === 0); t.swallow = 1; const res = await send(t, LONG);
    expect(res).toMatchObject({ ok: false }); expect(res).not.toHaveProperty('submittable'); expect(keysOf(t)).toBe('line,Enter'); expect(t.sent).toEqual([]);
  });
  it('a blank row under it: more than our chip, no Enter', async () => {
    const t = terminal(); t.look = () => (t.box === LONG ? chipPane(true, '[Pasted text #1]\n  ') : undefined);
    expect(await send(t, LONG)).toMatchObject({ ok: false }); expect(enters(t)).toBe(0);
  });
  it('control: the whole closed box is exactly one Enter', async () => {
    const t = chips(() => true); expect(await send(t, LONG)).toEqual({ ok: true }); expect([keysOf(t), t.sent]).toEqual(['line,Enter', [LONG]]);
  });
  describe('"Send it"', () => {
    /** Our chip left by a send whose two Enters were swallowed. */
    async function left(closed: (t: Terminal) => boolean) {
      const t = chips((x) => enters(x) < 3 && closed(x)); t.swallow = 2; const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() };
      expect(await sendPrompt(d, ID, LONG, {})).toMatchObject({ ok: false, error: 'enter-ignored', draft: '[Pasted text #1]', submittable: true }); t.keys.length = 0;
      return { t, d };
    }
    it('no closing rule in view: no Enter', async () => {
      const { t, d } = await left(() => true); t.look = () => chipPane(false);
      expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-unreadable' }); expect([t.keys, t.box]).toEqual([[], LONG]);
    });
    it('control: the whole closed box is exactly one Enter', async () => {
      const { t, d } = await left(() => true); expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: true }); expect([keysOf(t), t.sent]).toEqual(['Enter', [LONG]]);
    });
    it('a chip no send of this server is known to have left there: no Enter', async () => {
      const t = chips(() => true); t.box = LONG;
      expect(await submitEnter({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
    });
    it('nor when no closing rule is in view either', async () => {
      const t = terminal(); t.look = () => chipPane(false);
      expect(await submitEnter({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-unreadable' }); expect(t.keys).toEqual([]);
    });
    it('a chip put there after ours was sent: no Enter', async () => {
      const { t, d } = await left(() => true); expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: true }); t.keys.length = 0; t.box = LONG;
      expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
    });
  });
});

describe('a box that does not end in its closing rule is never submitted', () => {
  // These panes are drawn here row by row, broken on purpose: no helper completes them.
  const RULE = '─'.repeat(200);
  it.each<[string, (text: string) => string]>([
    ['no closing rule, a footer below', (x) => `${RULE}\n❯ ${x}\n\n  ? for shortcuts\n`], ['no rule at all', (x) => `❯ ${x}\n`], ['its bottom out of view', (x) => `${RULE}\n❯ ${x}`],
  ])('%s: no Enter, nothing cleared or typed again, not ok', async (_n, draw) => {
    const typed = terminal(); typed.look = () => (typed.lines.length === 0 ? undefined : draw(TEXT));
    expect(await send(typed)).toMatchObject({ ok: false }); expect(keysOf(typed)).toBe('line'); expect([typed.box, typed.sent]).toEqual([TEXT, []]);
    const again = terminal(); again.swallow = 1; afterFirstEnter(again, () => { again.look = () => draw(TEXT); });
    const res = await send(again); expect(res).toMatchObject({ ok: false, error: 'enter-ignored' }); expect(res).not.toHaveProperty('submittable'); expect(keysOf(again)).toBe('line,Enter');
    const resumed = terminal(); resumed.box = TEXT; resumed.look = () => draw(TEXT);
    expect(await send(resumed, TEXT, { resumeIfOwn: 'whole' })).toMatchObject({ ok: false }); expect(resumed.keys).toEqual([]);
  });
});

describe('a first Enter waits for the whole text to be drawn', () => {
  it('a box still drawing our later rows is looked at again, and then submitted once', async () => {
    const t = terminal(); const text = `${TEXT}\nsecond row\nthird row`; let looks = 0;
    t.look = () => { if (t.lines.length < 3) return undefined; looks += 1; if (looks > 3) { t.look = null; return undefined; } return `${'─'.repeat(200)}\n❯ ${TEXT}\n${'─'.repeat(200)}`; };
    expect(await send(t, text)).toEqual({ ok: true }); expect(enters(t)).toBe(1); expect(t.sent).toEqual([text]);
  });
  it('a session that ends before the first Enter is said to be gone', async () => {
    const t = terminal(); const text = `${TEXT}\nsecond row`; let looks = 0;
    t.look = () => { if (t.lines.length < 2) return undefined; looks += 1; return looks === 1 ? `${'─'.repeat(200)}\n❯ ${TEXT}\n${'─'.repeat(200)}` : null; };
    expect(await send(t, text)).toEqual({ ok: false, error: 'not-alive' }); expect(enters(t)).toBe(0);
  });
  it('a box that leaves the capture before the first Enter is said to be unreadable: no Enter, our text left in it', async () => {
    const t = terminal(); const text = `${TEXT}\nsecond row`; let looks = 0;
    t.look = () => { if (t.lines.length < 2) return undefined; looks += 1; return looks === 1 ? `${'─'.repeat(200)}\n❯ ${TEXT}\n${'─'.repeat(200)}` : 'nothing like a box here\n'; };
    expect(await send(t, text)).toMatchObject({ ok: false, error: 'box-unreadable' }); expect(enters(t)).toBe(0); expect(t.box).toBe(text);
  });
  it('a box that never shows it all is refused by what it shows, with our text left in it', async () => {
    const t = terminal(); const text = `${TEXT}\nsecond row`;
    t.look = () => (t.lines.length < 2 ? undefined : `${'─'.repeat(200)}\n❯ ${TEXT}\n${'─'.repeat(200)}`);
    const res = await send(t, text);
    expect(res).toMatchObject({ ok: false, error: 'verify-failed', draft: TEXT }); expect(res).not.toHaveProperty('submittable'); expect(enters(t)).toBe(0); expect(t.box).toBe(text);
  });
});

describe('a box at its row limit, a message taller than it can show', () => {
  const lines = (n: number): string => Array.from({ length: n }, (_v, i) => `row number ${i + 1} of this message`).join('\n');
  const tall = (): Terminal => { const t = terminal(); t.height = 50; return t; };
  it.each([['one row under the limit', 19], ['at the limit', 20], ['one row over it', 21], ['far over it', 45]])('%s: submitted once', async (_n, n) => {
    const t = tall(); expect(await send(t, lines(n))).toEqual({ ok: true }); expect(enters(t)).toBe(1); expect(t.sent).toEqual([lines(n)]);
  });
  it.each([['at the limit', 20], ['over it', 30]])('%s: an ignored first Enter is exactly one more', async (_n, n) => {
    const t = tall(); t.swallow = 1; expect(await send(t, lines(n))).toEqual({ ok: true }); expect(enters(t)).toBe(2); expect(t.sent).toEqual([lines(n)]);
  });
  const changes: [string, (box: string) => string][] = [['extra text below ours', (b) => `${b}\nmore`], ['one changed row in view', (b) => b.replace('row number 15', 'row number XV')]];
  it.each(changes)('%s: no Enter, and none after an ignored first', async (_n, change) => {
    const first = tall(); first.at = (what) => { if (what === 'look' && first.lines.length === 25) { first.at = null; first.box = change(first.box); } };
    expect(await send(first, lines(25))).toMatchObject({ ok: false }); expect(enters(first)).toBe(0); expect(first.sent).toEqual([]);
    const second = tall(); second.swallow = 1; afterFirstEnter(second, () => { second.box = change(second.box); });
    expect(await send(second, lines(25))).toMatchObject({ ok: false }); expect(enters(second)).toBe(1); expect(second.sent).toEqual([]);
  });
  it.each<[string, () => string | null]>([['blank', () => ''], ['failed', () => null]])('captures %s after the first Enter: no second', async (_n, look) => {
    const t = tall(); t.swallow = 1; afterFirstEnter(t, () => { t.look = look; });
    expect(await send(t, lines(25))).toMatchObject({ ok: false }); expect(enters(t)).toBe(1);
  });
  it.each([true, 'whole'] as const)('a resume (%s) never presses Enter there: what is above cannot be seen', async (resumeIfOwn) => {
    const t = tall(); t.box = lines(25); expect(await send(t, lines(25), { resumeIfOwn })).toMatchObject({ ok: false, error: 'draft-present' }); expect(t.keys).toEqual([]);
  });
});

describe('submitEnter, the operator\'s "Send it"', () => {
  /** A send whose two Enters were both swallowed, and the queue the server keeps. */
  const CHIP = 'x'.repeat(820);
  /** A terminal that draws that long line as its paste chip, which shows nothing of what it holds: only the server's record says whose it is. */
  const chipOf = (t: Terminal) => () => (t.box === CHIP ? chipPane() : undefined);
  async function stuck(text = TEXT) {
    const t = terminal(); t.swallow = 2; t.look = chipOf(t); const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() };
    const res = await sendPrompt(d, ID, text, {}); if (res.ok) throw new Error('sent');
    expect(res).toMatchObject({ error: 'enter-ignored', submittable: true }); t.keys.length = 0;
    return { t, d, claim: res.draft! };
  }
  it.each([['one row', TEXT], ['one indented row', `    ${TEXT}`], ['a paste chip', CHIP]])('submits what the send left, %s, with one Enter', async (_n, text) => {
    const { t, d, claim } = await stuck(text); expect(await submitEnter(d, ID, claim)).toEqual({ ok: true }); expect(keysOf(t)).toBe('Enter'); expect(t.sent).toEqual([text]);
  });
  it.each([['an extra row', `${TEXT}\nmore`], ['a blank row more', `${TEXT}\n`], ['a blank row above it', `\n${TEXT}`]])('%s: no Enter, nothing sent', async (_n, box) => {
    const { t, d, claim } = await stuck(); t.box = box;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: box.startsWith('\n') ? 'blank-first-row' : 'box-mismatch' }); expect(t.keys).toEqual([]);
  });
  it('our paste chip with a person\'s row under it is not offered, and nothing sends it', async () => {
    const t = terminal(); const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() }; const both = '[Pasted text #1]\nand a thought of mine';
    afterTyping(t, () => { t.box = both; });
    const res = await sendPrompt(d, ID, 'a very long line '.repeat(60), {}); expect(res).toMatchObject({ ok: false, error: 'verify-failed' }); expect(res).not.toHaveProperty('submittable');
    expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-mismatch' }); expect([enters(t), t.box]).toEqual([0, both]);
  });
  it('our paste chip with our own rows under it, both Enters swallowed: not offered, and nothing sends it', async () => {
    const t = terminal(); t.swallow = 2; const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() }; const text = `${'x'.repeat(820)}\nand a second row`;
    t.look = () => (t.box === text ? chipPane(true, '[Pasted text #1]\n  and a second row') : undefined);
    const res = await sendPrompt(d, ID, text, {}); expect(res).toMatchObject({ ok: false, error: 'enter-ignored', draft: '[Pasted text #1]' }); expect(res).not.toHaveProperty('submittable');
    t.keys.length = 0; expect(await submitEnter(d, ID, '[Pasted text #1]')).toEqual({ ok: false, error: 'box-mismatch' }); expect([t.keys, t.box]).toEqual([[], text]);
  });
  it('a person\'s paste chip in place of our second row, which is too short to be drawn as one: no Enter, no clear', async () => {
    const t = terminal(); const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() }; const theirs = `${TEXT}\n[Pasted text #1]`;
    t.look = () => { if (t.lines.length === 2 && t.box !== theirs) t.box = theirs; return undefined; };
    expect(await sendPrompt(d, ID, `${TEXT}\nsecond row`, {})).toMatchObject({ ok: false, error: 'verify-failed' }); expect([enters(t), t.keys.includes('C-u'), t.box]).toEqual([0, false, theirs]);
  });
  // Two attempts that share a first line: a press names that line alone, so it cannot say which of them it is for.
  it('another attempt with the same first line: the first one\'s button sends nothing', async () => {
    const t = terminal(); const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() }; const a = `${TEXT}\nbody A`; const b = `${TEXT}\nbody B`;
    t.swallow = 2; const first = await sendPrompt(d, ID, a, { onDraft: 'refuse' }); expect(first).toMatchObject({ ok: false, error: 'enter-ignored', draft: TEXT }); expect(first).not.toHaveProperty('submittable');
    t.swallow = 2; const second = await sendPrompt(d, ID, b, { onDraft: 'replace' }); expect(second).toMatchObject({ ok: false, error: 'enter-ignored', draft: TEXT }); expect(second).not.toHaveProperty('submittable');
    t.keys.length = 0; expect(await submitEnter(d, ID, TEXT)).toEqual({ ok: false, error: 'box-mismatch' }); expect([t.keys, t.box, t.sent]).toEqual([[], b, []]);
  });
  it.each([['several rows', `${TEXT}\nand a second row\nand a third`, 200], ['one line that wraps', TEXT, 30]])('%s: the press would name the first row alone, so it is not offered, and an old button\'s press sends nothing', async (_n, text, cols) => {
    const t = terminal(); t.cols = cols; t.swallow = 2; const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() };
    const res = await sendPrompt(d, ID, text, {}); if (res.ok) throw new Error('sent'); expect(res.error).toBe('enter-ignored'); expect(res).not.toHaveProperty('submittable');
    t.keys.length = 0; expect(await submitEnter(d, ID, res.draft!)).toEqual({ ok: false, error: 'box-mismatch' }); expect([t.keys, t.box]).toEqual([[], text]);
  });
  it.each([['a changed row', `${TEXT}!`], ['a space in front of it', ` ${TEXT}`], ['a wide space behind it', `${TEXT}\u2003`]])('%s: no Enter, whether the send is known or not', async (_n, box) => {
    const { t, d, claim } = await stuck(); t.box = box; expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' });
    expect(await submitEnter({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect([t.keys, t.box]).toEqual([[], box]);
  });
  it('an indent changed since the send left the box: no Enter', async () => {
    const { t, d, claim } = await stuck(`    ${TEXT}`); t.box = TEXT;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect([t.keys, t.box]).toEqual([[], TEXT]);
  });
  it('an extra row under a one-row text, with nothing known of any send (a new server): no Enter', async () => {
    const t = terminal(); t.box = `${TEXT}\nmore`; const d = { tmux: new Tmux(t.run), queue: new KeyedQueue() };
    expect(await submitEnter(d, ID, TEXT)).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
    t.box = TEXT; expect(await submitEnter(d, ID, TEXT)).toEqual({ ok: true });
  });
  it('a send that pressed no key since leaves it as it was: one Enter', async () => {
    for (const text of [TEXT, CHIP]) {
      const { t, d, claim } = await stuck(text); expect(await sendPrompt(d, ID, 'another message', {})).toMatchObject({ ok: false, error: 'draft-present' });
      expect(await sendPrompt(d, ID, 'a line whose target moved', { stillMeant: () => 'stop' })).toMatchObject({ ok: false, error: 'target-moved' });
      expect(t.keys).toEqual([]); expect(await submitEnter(d, ID, claim)).toEqual({ ok: true }); expect([keysOf(t), t.sent]).toEqual(['Enter', [text]]);
    }
  });
  it.each([['was delivered', false], ['could not be typed', true]] as const)('a message that %s around it, and gave it back: still one Enter', async (_n, fails) => {
    const { t, d, claim } = await stuck(CHIP); if (fails) t.fails = { answer: notRun('spawn') };
    expect((await sendPrompt(d, ID, 'a notice that came meanwhile', { onDraft: 'stash' })).ok).toBe(!fails); expect([t.box, t.stash]).toEqual([CHIP, null]);
    t.keys.length = 0; t.sent.length = 0; expect(await submitEnter(d, ID, claim)).toEqual({ ok: true }); expect([keysOf(t), t.sent]).toEqual(['Enter', [CHIP]]);
  });
  it('an ignored Enter, and then a word in front of the text: not ok', async () => {
    const { t, d, claim } = await stuck(); t.swallow = 1; afterFirstEnter(t, () => { t.box = `so ${TEXT}`; });
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'enter-ignored' }); expect([keysOf(t), t.sent]).toEqual(['Enter', []]);
  });
  it('one plain row on a new server, no closing rule in view: no Enter', async () => {
    const t = terminal(); t.box = TEXT; t.look = () => `${'─'.repeat(200)}\n❯ ${t.box}\n`;
    expect(await submitEnter({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, TEXT)).toEqual({ ok: false, error: 'box-unreadable' }); expect([t.keys, t.box]).toEqual([[], TEXT]);
  });
  it('one plain row on a new server: one Enter, and a word put in front after an ignored one is not ok', async () => {
    const t = terminal(); t.box = TEXT; t.swallow = 1; afterFirstEnter(t, () => { t.box = `so ${TEXT}`; });
    expect(await submitEnter({ tmux: new Tmux(t.run), queue: new KeyedQueue() }, ID, TEXT)).toEqual({ ok: false, error: 'enter-ignored' }); expect(t.keys).toEqual(['Enter']);
  });
  it('no closing rule in view: no Enter, for a plain text a send left there too', async () => {
    const { t, d, claim } = await stuck(); t.look = () => `${'─'.repeat(200)}\n❯ ${TEXT}\n`;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-unreadable' }); expect(t.keys).toEqual([]);
  });
  it('nor once a retry sent it: the same chip put there again is not known to be ours', async () => {
    const { t, d, claim } = await stuck(CHIP);
    expect(await sendPrompt(d, ID, CHIP, { resumeIfOwn: 'whole' })).toEqual({ ok: true }); t.keys.length = 0; t.box = CHIP;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
  });
  it('nor once another send typed and stopped there, with no key pressed', async () => {
    const { t, d, claim } = await stuck(CHIP); t.box = '';
    t.look = () => (t.box === '' ? undefined : `${'─'.repeat(200)}\n❯ something else altogether\n${'─'.repeat(200)}`);
    expect((await sendPrompt(d, ID, 'one more message', {})).ok).toBe(false); expect(keysOf(t)).toBe('line'); t.look = chipOf(t); t.box = CHIP; t.keys.length = 0;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
  });
  it.each([['cleared it', 'replace', ''], ['saved it, and could not give it back', 'stash', 'their words']] as const)('nor once another send %s and typed nothing', async (_n, onDraft, meanwhile) => {
    const { t, d, claim } = await stuck(CHIP);
    const stillMeant = (now: string) => { if (now !== 'typing') return 'go' as const; t.box = meanwhile; return 'stop' as const; };
    expect(await sendPrompt(d, ID, 'one more message', { onDraft, stillMeant })).toMatchObject({ ok: false, error: 'target-moved' });
    expect(t.lines).not.toContain('one more message'); t.keys.length = 0; t.box = CHIP;
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
  });
  it('what an earlier send left counts no more once another send typed', async () => {
    const { t, d, claim } = await stuck(CHIP); t.box = '';
    expect(await sendPrompt(d, ID, 'something else entirely, sent since', {})).toEqual({ ok: true });
    t.box = CHIP; t.keys.length = 0; expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'box-mismatch' }); expect(t.keys).toEqual([]);
  });
  it('a new draft with our first 24 characters after its Enter worked is not submitted, and the answer is not ok', async () => {
    const { t, d, claim } = await stuck(); afterFirstEnter(t, () => { t.box = `${TEXT.slice(0, 24)}~ mine`; });
    expect(await submitEnter(d, ID, claim)).toEqual({ ok: false, error: 'enter-ignored' }); expect(keysOf(t)).toBe('Enter'); expect(t.box).toBe(`${TEXT.slice(0, 24)}~ mine`);
  });
});

// At the end of a wrapped row only plain spaces are out of the capture, and a break is a wrap only where the next word did not fit (#6005).
describe('what a wrap may hide', () => {
  const at = (cols: number, margin = 4): Terminal => { const t = terminal(); t.cols = cols; t.words = true; t.margin = margin; return t; };
  // What a row can take is one of these: the boxes on record leave it open (`typedRows.ts#ROW_MARGIN`).
  const MARGINS = [4, 3];
  const SAY = 'please look at the failing build and say what broke';
  const SPACES = ['\u2003', '\u00a0', '\u3000', '\u2009', '\u202f'];
  const CASES: [string, number, string, string][] = [
    ...SPACES.map((c): [string, number, string, string] => [`U+${c.charCodeAt(0).toString(16).padStart(4, '0')} beside a plain space taken out`, 29, SAY.replace('failing ', `failing ${c}`), SAY]),
    ...SPACES.map((c): [string, number, string, string] => [`U+${c.charCodeAt(0).toString(16).padStart(4, '0')} made a plain space`, 29, SAY.replace('failing ', `failing${c}`), SAY]),
    ['a line break in place of a space where the next word fitted', 36, SAY, SAY.replace(' build', '\nbuild')],
  ];
  it.each(MARGINS.flatMap((m) => CASES.map(([n, ...c]) => [`${n}, a row ${m} short of the pane`, m, ...c] as const)))('%s: no Enter, first or second, resumed or typed, and nothing is cleared', async (_n, margin, cols, text, edited) => {
    expect(edited).not.toBe(text);
    const sent = at(cols, margin); afterTyping(sent, () => { sent.box = edited; });
    expect(await send(sent, text)).toMatchObject({ ok: false }); expect([enters(sent), sent.box]).toEqual([0, edited]);
    const late = at(cols, margin); late.swallow = 1; afterFirstEnter(late, () => { late.box = edited; });
    expect(await send(late, text)).toMatchObject({ ok: false }); expect([enters(late), late.box, late.sent]).toEqual([1, edited, []]);
    for (const resumeIfOwn of [true, 'whole'] as const) {
      const left = at(cols, margin); left.box = edited;
      expect(await send(left, text, { onDraft: 'refuse', resumeIfOwn })).toMatchObject({ ok: false, error: 'draft-present' }); expect([left.keys, left.box]).toEqual([[], edited]);
    }
    // Over a person's saved draft, the clean-up after the failed send clears nothing it cannot prove its own.
    const over = at(cols, margin); over.box = 'a half typed note'; afterTyping(over, () => { over.box = edited; });
    expect(await send(over, text, { onDraft: 'stash' })).toMatchObject({ ok: false }); expect([keysOf(over), over.box, over.stash]).toEqual(['C-s,line', edited, 'a half typed note']);
  });
  it.each(SPACES.flatMap((c) => [` ${c}`, `${c} `, c]))('control: %j typed at the break and left there is one Enter at every width', async (gap) => {
    const text = SAY.replace('failing ', `failing${gap}`);
    for (const margin of MARGINS) for (let cols = 24; cols <= 56; cols += 1) { const t = at(cols, margin); expect(await send(t, text), `${cols} ${margin}`).toEqual({ ok: true }); expect([enters(t), t.sent]).toEqual([1, [text]]); }
  });
  it.each(MARGINS)('at every width, a row %i short of the pane: our text as the terminal wraps it is one Enter, and a line break anywhere the next word fitted is none', async (margin) => {
    const gaps = [...SAY.matchAll(/ /g)].map((m) => m.index);
    for (let cols = 24; cols <= 56; cols += 1) {
      const same = at(cols, margin); expect(await send(same, SAY), `${cols}`).toEqual({ ok: true }); expect(enters(same)).toBe(1);
      // Where the terminal itself breaks the line, the two draw the same and nobody can tell them apart.
      const w = cols - margin; const own = new Set<number>(); let start = 0;
      while (SAY.length - start > w) { const cut = SAY.lastIndexOf(' ', start + w); own.add(cut); start = cut + 1; }
      // Nor where the next word ends at the one column no recording shows, in a terminal that does fill it (ruled open).
      const rowAt = (gap: number): number => Math.max(0, ...[...own].filter((g) => g < gap).map((g) => g + 1)); const wordEnd = (gap: number): number => (SAY.indexOf(' ', gap + 1) + SAY.length + 1) % (SAY.length + 1);
      for (const gap of gaps) if (wordEnd(gap) - rowAt(gap) === cols - 3) own.add(gap);
      for (const gap of gaps.filter((g) => !own.has(g))) {
        const edited = `${SAY.slice(0, gap)}\n${SAY.slice(gap + 1)}`; const t = at(cols, margin); afterTyping(t, () => { t.box = edited; });
        expect(await send(t, SAY), `${cols} ${gap}`).toMatchObject({ ok: false }); expect([enters(t), t.box]).toEqual([0, edited]);
      }
    }
  });
  const same = (width: number, rows: readonly string[], text: string): boolean => rowsAsTyped({ rows, width }, [text], false, () => false);
  it('the boxes of Claude Code 2.1.300 on record are read as the text they wrap', () => {
    for (const name of ['chip-above', 'paras-blank-marker', 'split-first-sent', 'with-chip']) {
      const lines = readFileSync(new URL(`./fixtures/panes/cc300-paste-tall-${name}.txt`, import.meta.url), 'utf8').split('\n').map((l) => l.trimEnd());
      const first = lines.findIndex((l, i) => /^ {2}\S/.test(l) && l.length > 200 && (lines[i + 1] ?? '').length > 200 && /^ {2}\S/.test(lines[i + 2] ?? '') && lines[i + 2]!.length < 100);
      const rows = lines.slice(first, first + 3).map((l) => l.slice(2)); expect(rows[1], name).toMatch(/^zulu /); expect(rows[2], name).toMatch(/^hotel /);
      expect(same(220, rows, rows.join(' ')), name).toBe(true);
      // Two columns wider and the same break would be one the next word had room for.
      expect(same(222, rows, rows.join(' ')), name).toBe(false);
    }
  });
  it.each<[string, number, readonly string[], string, boolean]>([
    ['wide letters that fill the row', 40, ['構'.repeat(18), '構構'], '構'.repeat(20), true], ['wide letters, with room for one more', 40, ['構'.repeat(17), '構構構'], '構'.repeat(20), false],
    ['a word after wide letters that did not fit', 40, ['構'.repeat(15), 'building'], `${'構'.repeat(15)} building`, true], ['one that did', 40, ['構'.repeat(13), 'building'], `${'構'.repeat(13)} building`, false],
    ['a sign that may be one column or two, and a word that may have fitted', 40, ['☎☎ please look at the plan', 'building'], '☎☎ please look at the plan building', false],
    ['the same with a word that did not fit either way', 40, ['☎☎ please look at the next plan', 'building'], '☎☎ please look at the next plan building', true],
    ['an accent spelled as a mark of its own is no column more', 40, ['q\u0301q\u0301q\u0301 please look at the plan', 'building'], 'q\u0301q\u0301q\u0301 please look at the plan building', false],
    ['a word as long as a row, cut where the row is full', 40, ['x'.repeat(37), 'x'.repeat(5)], 'x'.repeat(42), true], ['the same cut one column before it, which no recording rules out', 40, ['x'.repeat(36), 'x'.repeat(6)], 'x'.repeat(42), true], ['the same cut two columns before it', 40, ['x'.repeat(35), 'x'.repeat(7)], 'x'.repeat(42), false],
    ['a word that ends one column past the last', 40, ['x'.repeat(30), 'y'.repeat(7)], `${'x'.repeat(30)} ${'y'.repeat(7)}`, true], ['a word that ends at the column no recording shows', 40, ['x'.repeat(30), 'y'.repeat(6)], `${'x'.repeat(30)} ${'y'.repeat(6)}`, true], ['a word that ends at the last column on record', 40, ['x'.repeat(30), 'y'.repeat(5)], `${'x'.repeat(30)} ${'y'.repeat(5)}`, false],
    ['a caret on a row of its own after a last row that is full', 40, ['x'.repeat(37), ''], 'x'.repeat(37), true], ['the same one column short, which may be full', 40, ['x'.repeat(36), ''], 'x'.repeat(36), true], ['a blank row under one with room left', 40, ['x'.repeat(35), ''], 'x'.repeat(35), false],
    ['a caret row after a last row that a typed space fills', 40, ['x'.repeat(35), ''], `${'x'.repeat(35)} `, true], ['one that the space leaves short', 40, ['x'.repeat(34), ''], `${'x'.repeat(34)} `, false],
  ])('%s', (_n, width, rows, text, ours) => { expect(same(width, rows, text)).toBe(ours); });
});
