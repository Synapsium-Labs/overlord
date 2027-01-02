// Desktop polish wave 257 (#3482): the input box is the glyph row under a plain first-column rule, closed by the last
// first-column rule. The residual shapes wave 185 left open (`send-tall-box.test.ts`'s old pins (a), (b), (c), (d), (e)),
// and the one reading of a post-Enter capture with a menu up.
//
// SYNTHETIC PANES. Every pane built here is BUILT HERE, not captured, and each builder's comment names the frame case it
// follows (the recorded 2.1.348 grammar: a tall box draws a count rule `─── ↑ N more ───…` as its top, the hint row
// `ctrl+g to edit in Vim` above it, and no prompt glyph on its first row in view; a short box draws a plain rule above
// and below it). The recorded panes used (`cc300-paste-empty-box.txt`, `cc300-ask-1q-open.txt`, `cc280-permission.txt`)
// are read as they are, except that our text is spliced into the empty box's marker row by hand.
//
// RED FIRST. Each case in "the residuals" states, in a comment, the keys main's sender pressed on that pane. Every one
// was run on main before the rule was written and was red there.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KeyedQueue } from '../src/inject/queue.js';
import { sendPrompt, draftOfMeasured } from '../src/inject/send.js';
import { hasMenu, stripSgr } from '../src/pane/dialog.js';
import { Tmux, type Runner } from '../src/exec.js';
import { renderMailNudge } from '../src/coord/envelope.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const noSleep = async () => {};

/** Tmux backed by a fake runner: capture-pane returns scripted panes in order (the last one repeats). */
function fakeTmux(panes: string[]) {
  const calls: string[][] = [];
  let capIdx = 0;
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'capture-pane') {
      const pane = panes[Math.min(capIdx, panes.length - 1)]!;
      capIdx++;
      return { ran: true, code: 0, stdout: pane, stderr: '' };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  return { tmux: new Tmux(run), calls };
}
const keys = (calls: string[][]) => calls.filter((c) => c[1] === 'send-keys').map((c) => c[c.length - 1]!);
/** The named keys pressed, the literal sends (the typed text) left out. */
const pressed = (calls: string[][]) => calls.filter((c) => c[1] === 'send-keys' && !c.includes('-l')).map((c) => c[c.length - 1]!);
/** A clock that moves 50 ms a read, so a press loop on a pane that never changes ends on its budget. */
const ticking = () => { let t = 0; return () => (t += 50); };

const W = 220;
const NUDGE = renderMailNudge('x');
/** The mail lane's own options for the generic nudge (`watch.ts`'s send, `resumeRuleOf`'s generic answer). */
const LANE = { onDraft: 'stash', resumeIfOwn: true, holdIfAutoContinueArmed: true } as const;

/** A past user turn as Claude Code draws it above the box (2.1.300 and 2.1.348 alike): glyph, grey background. */
const pastTurn = (t: string) => `\x1b[38;5;246m\x1b[48;5;237m❯ \x1b[38;5;231m${t}\x1b[39m\x1b[49m`;
const PLAIN_RULE = `\x1b[38;5;244m${'─'.repeat(W)}\x1b[39m`;
/** The recorded 2.1.348 count rule of a box taller than its row cap: three rule characters, the count, then rule to the
 *  pane's width. */
const recordedTall = (n: number): string => { const h = `─── ↑ ${n} more `; return `\x1b[38;5;244m${h}${'─'.repeat(W - [...h].length)}\x1b[39m`; };
/** The row above a tall box's top, recorded on 2.1.348. */
const HINT = `${' '.repeat(197)}ctrl+g to edit in Vim`;
const FOOT = ['  \x1b[38;5;220m⏵⏵ auto mode on\x1b[39m'];

/** A past turn on as many rows as it takes at the pane's width, the first one drawn with the glyph. */
function turnRows(t: string, w = W - 4): string[] {
  const rows: string[] = [];
  let rest = t;
  while (rest.length > w) { const cut = rest.lastIndexOf(' ', w); rows.push(rest.slice(0, cut)); rest = rest.slice(cut + 1); }
  rows.push(rest);
  return [pastTurn(rows[0]!), ...rows.slice(1).map((r) => `  ${r}`)];
}
const DRAFT20 = Array.from({ length: 20 }, (_, i) => `  person line ${157 + i} of the draft they are still writing`);

/** Follows frame case `cap-over` (2.1.348): a 50-row pane, `above` rows at the top, blanks, `rowAbove`, the box's `top`, its
 *  20 rows with NO glyph in view, a plain bottom rule and the footer. */
function tallPane(above: string[], top: string, rowAbove = ''): string {
  const fill = 50 - above.length - 1 - 2 - DRAFT20.length - FOOT.length;
  return [...above, ...Array<string>(Math.max(0, fill)).fill(''), rowAbove, top, ...DRAFT20, PLAIN_RULE, ...FOOT].join('\n') + '\n';
}

/** Follows frame case `cap` (2.1.348): a short box. Earlier turn, a plain top rule, the glyph on the first row, the rest
 *  of the rows indented, a plain bottom rule and the footer. */
function capPane(rows: readonly string[]): string {
  return ['\x1b[38;5;231m⏺\x1b[39m ok', '', PLAIN_RULE, `\x1b[39m❯ ${rows[0]}`, ...rows.slice(1).map((r) => (r === '' ? '' : `  ${r}`)), PLAIN_RULE, ...FOOT].join('\n') + '\n';
}
/** `text` wrapped at spaces on rows of `w` characters, as the build wraps a line longer than the box. */
function wrapped(text: string, w: number): string[] {
  const rows: string[] = [];
  let rest = text;
  while (rest.length > w) { const cut = rest.lastIndexOf(' ', w); rows.push(rest.slice(0, cut)); rest = rest.slice(cut + 1); }
  rows.push(rest);
  return rows;
}

async function lane(pane: string, text: string, opts: object) {
  const { tmux, calls } = fakeTmux([pane]);
  const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep, now: ticking() }, 'x', text, opts);
  return { res, keys: keys(calls) };
}

describe('wave 257, the residuals wave 185 left open: a box with no plain first-column rule above its marker row is not the box', () => {
  const PLAIN_TOP = PLAIN_RULE;

  // (a) A past turn of our text, then only blank rows, then a tall box (no glyph in view) under a PLAIN top rule: a form no
  // build is recorded drawing, which the labelled-rule guard does not see. Follows `cap-over` with its count rule drawn
  // plain. MAIN pressed ['Enter', 'Enter'] and answered `enter-ignored`: the rows from the past turn to the top rule read
  // as a closed box holding our own text.
  it('(a) prefix: a past nudge, only blank rows, a plain top over the person\'s rows: no key, box-unreadable', async () => {
    const r = await lane(tallPane([...turnRows(NUDGE), ''], PLAIN_TOP), NUDGE, LANE);
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  // (a), whole mode. MAIN: ['Enter', 'Enter'], `enter-ignored`.
  it('(a) whole: the same over a past operator line, resumeIfOwn whole: no key, box-unreadable', async () => {
    const line = 'please look at the failing check on the release branch and tell me what broke';
    const r = await lane(tallPane([...turnRows(line), ''], PLAIN_TOP), line, { resumeIfOwn: 'whole' });
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  // (c) The residue clear: a past paste-chip turn, only blank rows, an INDENTED top over a 20-row draft. Follows `cap-over`
  // with the top indented. MAIN pressed C-u 24 times and answered `draft-clear-failed`.
  it('(c) a past chip turn above an indented top: no C-u, box-unreadable', async () => {
    const top = `  ${'─'.repeat(40)} ↑ 156 more ${'─'.repeat(40)}`;
    const r = await lane(tallPane([pastTurn('[Pasted text #1 +40 lines]'), ''], top), NUDGE, LANE);
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  // (d) A plain first-column rule in the transcript, then the recorded count rule as the box's top. Follows `cap-over-turns`
  // (2.1.348): past turn, blank, a plain rule, blank, the hint row, the count rule over the draft. MAIN pressed
  // ['Enter', 'Enter'] and answered `enter-ignored`: the past turn and the rows to the transcript's rule read as the box.
  it('(d) a past nudge, a plain rule of the transcript, then the recorded count rule: no key, box-unreadable', async () => {
    const r = await lane(tallPane([...turnRows(NUDGE), '', PLAIN_RULE, ''], recordedTall(156), HINT), NUDGE, LANE);
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  // (d), under a rule. A plain rule, the past nudge directly under it, a blank, a plain rule, blank, the hint row, the count
  // rule. MAIN (measured at Step 2 of the plan): ['Enter', 'Enter'], `enter-ignored`: the box closes at the transcript's
  // second rule, whose own top rule is the first one.
  it('(d) under a rule: the past nudge directly under a plain rule: no key, box-unreadable', async () => {
    const r = await lane(tallPane([PLAIN_RULE, ...turnRows(NUDGE), '', PLAIN_RULE, ''], recordedTall(156), HINT), NUDGE, LANE);
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  // (e) A short box that closes: a plain top, our stranded nudge wrapped on the marker row and one row below it, then a row of
  // the person's made of rule characters, then their text, then a plain bottom. Follows `cap`. MAIN pressed
  // ['Enter', 'Enter'] and answered `enter-ignored`: the person's own row of rule characters read as the closing rule, so
  // the box looked like our text alone.
  for (const [name, row] of [
    ['12 rule characters', '─'.repeat(12)],
    ['8 rule characters', '─'.repeat(8)],
    ['two rule characters six spaces apart', '─      ─'],
  ] as const) {
    it(`(e) ${name} on the person's row inside the box: the lane stashes their draft, no Enter`, async () => {
      const pane = capPane([...wrapped(NUDGE, 100), row, 'and here is what I actually want to say next']);
      const r = await lane(pane, NUDGE, LANE);
      expect(r.keys).not.toContain('Enter');
      expect(r.keys).toEqual(['C-s']);
      expect(r.res).toMatchObject({ ok: false, error: 'stash-failed' });
    });
  }
});

/**
 * (b) The stash arm on a box that follows the keys. THE MODEL, stated exactly as built:
 *  - C-s on a non-empty box stashes it whole and empties the box (a second C-s on an empty box pops the stash back);
 *  - typed text goes on the box's last line;
 *  - Enter on a non-empty box makes it a past turn, draws `after` (here nothing) and restores a held stash at once;
 *  - a box taller than 20 rows draws `top` with only its last 20 rows and no glyph; otherwise a plain top rule and the
 *    glyph on its first row;
 *  - the held-stash row ` › stashed · ctrl+s to restore` is drawn above the top rule;
 *  - the draft is 40 rows.
 * The model is stated, not recorded: no build's bytes for this exchange are on record. It follows `cap-over`.
 */
function following(top: (n: number) => string, pastOther: string) {
  const CAP = 20;
  let box: string[] = DRAFT20.map((r) => r.trim()).concat(Array.from({ length: 20 }, (_, i) => `older row ${i}`));
  let stash: string[] | null = null;
  const transcript: string[] = [...turnRows(pastOther), '', '⏺ ok'];
  const submitted: string[] = [];
  const calls: string[][] = [];
  const render = () => {
    const tall = box.length > CAP;
    const inBox = tall ? box.slice(-CAP).map((r) => `  ${r}`) : [`❯ ${box[0]}`, ...box.slice(1).map((r) => `  ${r}`)];
    const t = tall ? top(box.length - CAP) : PLAIN_RULE;
    const above = transcript.slice(-(50 - 3 - inBox.length - FOOT.length));
    const fill = 50 - above.length - 2 - 2 - inBox.length - FOOT.length;
    return [...above, ...Array<string>(Math.max(0, fill)).fill(''), stash ? ' › stashed · ctrl+s to restore' : '', t, ...inBox, PLAIN_RULE, ...FOOT].join('\n') + '\n';
  };
  const tmux = new Tmux(async (_c, args) => {
    calls.push(args);
    if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: render(), stderr: '' };
    if (args[0] === 'send-keys') {
      const k = args[args.length - 1]!;
      if (args.includes('-l')) box[box.length - 1] += k;
      else if (k === 'C-s') { if (box.join('') !== '') { stash = box; box = ['']; } else if (stash) { box = stash; stash = null; } }
      else if (k === 'M-Enter') box.push('');
      else if (k === 'C-u') box[box.length - 1] = '';
      else if (k === 'Enter' && box.join('') !== '') {
        submitted.push(box[0]!);
        transcript.push(...turnRows(box.join(' ')), '');
        box = ['']; if (stash) { box = stash; stash = null; }
      }
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  });
  return { tmux, calls, submitted };
}

describe('wave 257, residual (b): the stash arm never submits the person\'s draft', () => {
  // MAIN, on both tops: C-s, typed, Enter, Enter. The Enter after the build restored the stash read the past turn of our
  // nudge as the box, still ours, and pressed again: the person's 40-row draft was submitted.
  for (const [name, top] of [
    ['a top that starts with the count', (n: number) => `↑ ${n} more ${'─'.repeat(W - 12)}`],
    ['an indented top', (n: number) => `  ${'─'.repeat(40)} ↑ ${n} more ${'─'.repeat(40)}`],
  ] as const) {
    it(`(b) ${name}, a past turn that is not ours, nothing drawn after our turn: no key, box-unreadable, nothing submitted`, async () => {
      const m = following(top, 'an older question about the release notes');
      const res = await sendPrompt({ tmux: m.tmux, queue: new KeyedQueue(), sleep: noSleep, now: ticking() }, 'x', NUDGE, LANE);
      expect(m.submitted).toEqual([]);
      expect(keys(m.calls.map((c) => ['tmux', ...c]))).toEqual([]);
      expect(res).toMatchObject({ ok: false, error: 'box-unreadable' });
    });
  }
});

/** The empty box until our text is typed, the box holding it until our Enter, then `after` for every read. The three
 *  captures the send reads in turn, as a send over a real session reads them. */
function phased(before: string, typed: string, after: string) {
  const calls: string[][] = [];
  let phase = 0;
  const tmux = new Tmux(async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: phase === 0 ? before : phase === 1 ? typed : after, stderr: '' };
    if (args[0] === 'send-keys' && args.includes('-l')) phase = 1;
    else if (args[0] === 'send-keys' && args.at(-1) === 'Enter') phase = 2;
    return { ran: true, code: 0, stdout: '', stderr: '' };
  });
  return { tmux, calls };
}

describe('wave 257, after our Enter a menu is a turn\'s dialog: no further key', () => {
  const EMPTY_300 = readFileSync(path.join(here, 'fixtures/panes/cc300-paste-empty-box.txt'), 'utf8');
  const withText = (pane: string, text: string): string => {
    const lines = pane.split('\n');
    let marker = lines.length - 1;
    while (marker >= 0 && !lines[marker]!.includes('❯')) marker--;
    lines.splice(marker, 1, `\x1b[39m❯ ${text}`);
    return lines.join('\n');
  };

  // The permission menu (cc280-permission.txt: its past turn is `perm2`, its cursor row indented). MAIN pressed
  // ['Enter', 'Enter']: the second answered the dialog (D-9843).
  it('(D-9843) a permission dialog after our Enter: one Enter, ok, nothing pressed into the dialog', async () => {
    const after = readFileSync(path.join(here, 'fixtures/panes/cc280-permission.txt'), 'utf8');
    const { tmux, calls } = phased(EMPTY_300, withText(EMPTY_300, 'perm2'), after);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', 'perm2');
    expect(pressed(calls)).toEqual(['Enter']);
    expect(res).toEqual({ ok: true });
  });

  // The ask menu (cc300-ask-1q-open.txt: its cursor is on the first column). MAIN: one Enter, ok, since the cursor row read
  // as the box and was not our text. Red once `boxSpanOf` lands alone (the pane then reads blind, and Enter, Enter,
  // `enter-ignored`), green with the menu reading.
  it('an ask menu after our Enter: one Enter, ok', async () => {
    const after = readFileSync(path.join(here, 'fixtures/panes/cc300-ask-1q-open.txt'), 'utf8');
    const text = 'pick the tea please';
    expect(after).not.toContain(text);
    const { tmux, calls } = phased(EMPTY_300, withText(EMPTY_300, text), after);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', text);
    expect(res).toEqual({ ok: true });
    expect(pressed(calls)).toEqual(['Enter']);
  });
});

/** Four captures in turn: the empty box before our text is typed, the box holding it, the box still holding it after our
 *  FIRST Enter (the Enter was swallowed), and the emptied box after the SECOND. Each Enter moves one step. */
function swallowFirstEnter(captures: readonly [string, string, string, string]) {
  const calls: string[][] = [];
  let typed = false;
  let enters = 0;
  const tmux = new Tmux(async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: captures[!typed ? 0 : Math.min(1 + enters, 3)]!, stderr: '' };
    if (args[0] === 'send-keys' && args.includes('-l')) typed = true;
    else if (args[0] === 'send-keys' && args.at(-1) === 'Enter') enters++;
    return { ran: true, code: 0, stdout: '', stderr: '' };
  });
  return { tmux, calls };
}

describe('wave 257, D-9843 narrowed: after our Enter the box still holds our text under a menu-shaped capture, so the retry Enter is pressed', () => {
  const RULE80 = '─'.repeat(80);
  /** A pane with NO statusline row, so `promptBoxShowing` never vetoes the menu's text arms. */
  const paneOf = (above: string[], box: string[]): string => [...above, '', RULE80, ...box, RULE80, '  footer'].join('\n') + '\n';
  const boxOf = (text: string): string[] => text.split('\n').map((l, i) => (i === 0 ? `\x1b[39m❯ ${l}` : `  ${l}`));

  async function run(text: string, scrollback: string[], menuShapedAlready = false) {
    const quiet = ['  an earlier reply'];
    const empty = paneOf(quiet, ['\x1b[39m❯ ']);
    const typed = paneOf(quiet, boxOf(text));
    const swallowed = paneOf(scrollback, boxOf(text));
    const done = paneOf([...scrollback, ...turnRows(text.replace(/\n/g, ' '))], ['\x1b[39m❯ ']);
    // THE PRECONDITION: the capture seen after the first Enter reads as a menu, so only the box tells the readings apart.
    expect(hasMenu(stripSgr(swallowed)), 'the capture after the first Enter is menu-shaped').toBe(true);
    if (!menuShapedAlready) expect(hasMenu(stripSgr(typed)), 'nothing before our Enter is menu-shaped').toBe(false);
    const { tmux, calls } = swallowFirstEnter([empty, typed, swallowed, done]);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', text);
    return { res, pressed: pressed(calls) };
  }

  // Main: Enter, Enter, ok. The tip (D-9843 as first written): Enter, then a false ok with the text still in the box.
  it('a quoted "Enter to select" in scrollback, no statusline row: two Enters, ok', async () => {
    const r = await run('fix the build please', ['  the docs say: Enter to select · Esc to cancel']);
    expect(r.pressed).toEqual(['Enter', 'Enter']);
    expect(r.res).toEqual({ ok: true });
  });

  it('a past numbered-cursor turn with a second numbered row in scrollback: two Enters, ok', async () => {
    const r = await run('fix the build please', ['\x1b[38;5;246m❯ 1. an older question\x1b[39m', '  2. and its second row']);
    expect(r.pressed).toEqual(['Enter', 'Enter']);
    expect(r.res).toEqual({ ok: true });
  });

  it('our own message shaped like a menu, no statusline row: M-Enter, then two Enters, ok', async () => {
    const r = await run('1. fix the bug\n2. run the tests', [], true);
    expect(r.pressed).toEqual(['M-Enter', 'Enter', 'Enter']);
    expect(r.res).toEqual({ ok: true });
  });
});

/** A box that follows the keys, drawn as Claude Code 2.1.300 draws a short one: the marker row starts with the glyph, every
 *  row below it is indented, a plain rule above and below. Enter submits: the text becomes a past turn, the box empties. */
function followingBox() {
  const lines: string[] = [''];
  const turns: string[] = [];
  const calls: string[][] = [];
  const render = () => [...turns.map(pastTurn), '', '─'.repeat(80),
    `\x1b[39m❯ ${lines[0]}`, ...lines.slice(1).map((l) => (l === '' ? '' : `  ${l}`)), '─'.repeat(80), '  footer'].join('\n') + '\n';
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: render(), stderr: '' };
    if (args[0] === 'send-keys') {
      const key = args[args.length - 1]!;
      if (args.includes('-l')) lines[lines.length - 1] += key;
      else if (key === 'M-Enter') lines.push('');
      else if (key === 'Enter') { turns.push(lines[0]!); lines.splice(0, lines.length, ''); }
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  return { tmux: new Tmux(run), calls, turns };
}

// The TITLED TOP (final whole-branch review): in some modes (ultracode) Claude Code titles the box's top border at its right
// end, `────…──── ultracode ─`, with the glyph directly under it (`statusline.ts#TITLED_RULE_RE`, a real capture's shape).
// Main reads such a box and types into it; a span that refused it would answer box-unreadable to every send to that session.
const TITLED_TOP = `\x1b[38;5;244m${'─'.repeat(108)} ultracode ─\x1b[39m`;
const HELD = ' › stashed · ctrl+s to restore';

describe('wave 257, new behaviour under the rule: the count rule is not a title, and a stash held above a titled top is held', () => {
  // RED on main's sender: main read these panes as a box and pressed keys.
  it('the recorded count rule directly above a glyph row is not a title: it reads absent and the lane presses nothing', async () => {
    const pane = ['\x1b[38;5;231m⏺\x1b[39m ok', '', recordedTall(5), '❯ a past turn', PLAIN_RULE, '  statusline row'].join('\n') + '\n';
    expect(draftOfMeasured(pane)).toEqual({ box: 'absent' });
    const r = await lane(pane, NUDGE, LANE);
    expect(r.keys).toEqual([]);
  });

  // D-9845: the stash check reads the same titled top. A stash held above a titled box is held: C-s would pop it and destroy
  // it, so the lane answers stash-occupied and presses nothing. BEFORE D-9845 `stashHeld` read only a plain rule above the
  // marker row, so it answered "not held" here and the lane pressed C-s.
  it('a stash held above a titled top is held: stash-occupied, no key (D-9845)', async () => {
    const pane = [HELD, TITLED_TOP, '\x1b[39m❯ the person\'s draft', PLAIN_RULE, '  footer'].join('\n') + '\n';
    const r = await lane(pane, NUDGE, { onDraft: 'stash' });
    expect(r.res).toMatchObject({ ok: false, error: 'stash-occupied' });
    expect(r.keys).toEqual([]);
  });

  it('the recorded count rule under a held-stash row and directly above a glyph row is not a title: absent, no key (D-9845)', async () => {
    const pane = [HELD, recordedTall(5), '❯ a past turn', PLAIN_RULE, '  footer'].join('\n') + '\n';
    expect(draftOfMeasured(pane)).toEqual({ box: 'absent' });
    const r = await lane(pane, NUDGE, { onDraft: 'stash' });
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });
});

describe('wave 257, green controls: green on main, and after the rule', () => {
  it('a short box in the recorded grammar holding our whole nudge under a plain top is resumed with one Enter', async () => {
    const { tmux, calls } = fakeTmux([capPane(wrapped(NUDGE, W - 4)), capPane(wrapped(NUDGE, W - 4)), capPane([''])]);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', NUDGE, LANE);
    expect(res).toEqual({ ok: true });
    expect(keys(calls)).toEqual(['Enter']);
  });

  for (const [name, line] of [
    ['12 rule characters', '─'.repeat(12)],
    ['8 rule characters', '─'.repeat(8)],
    ['a labelled line', '─── notes ───'],
    ['a table\'s crossing line', `${'─'.repeat(12)}┼${'─'.repeat(12)}`],
  ] as const) {
    it(`our own message holding ${name}: typed, echoed, submitted once`, async () => {
      const { tmux, calls, turns } = followingBox();
      const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', `please read these notes\n${line}\nthe end`);
      expect(res).toEqual({ ok: true });
      expect(turns).toEqual(['please read these notes']);
      expect(keys(calls).filter((k) => k === 'Enter')).toHaveLength(1);
    });
  }

  it('a tall box in the recorded grammar reads absent and the lane presses nothing', async () => {
    const pane = tallPane(['\x1b[38;5;231m⏺\x1b[39m ok'], recordedTall(5), HINT);
    expect(draftOfMeasured(pane)).toEqual({ box: 'absent' });
    const r = await lane(pane, NUDGE, LANE);
    expect(r.keys).toEqual([]);
    expect(r.res).toMatchObject({ ok: false, error: 'box-unreadable' });
  });

  it('a pane with no rule at all reads as it did: the glyph row is the draft', () => {
    expect(draftOfMeasured('❯ hello\n')).toEqual({ box: 'present', draft: 'hello' });
  });

  // The TITLED TOP (final whole-branch review): see `TITLED_TOP` above.
  const titledPane = (marker: string) => ['\x1b[38;5;231m⏺\x1b[39m ok', '', TITLED_TOP, marker, PLAIN_RULE, '  statusline row'].join('\n') + '\n';

  it('a titled top over an empty box reads present and empty, and takes a send with one Enter', async () => {
    const empty = titledPane('\x1b[39m❯ ');
    expect(draftOfMeasured(empty)).toEqual({ box: 'present', draft: '' });
    const text = 'hello there';
    const { tmux, calls } = phased(empty, titledPane(`\x1b[39m❯ ${text}`), empty);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', text);
    expect(res).toEqual({ ok: true });
    expect(pressed(calls)).toEqual(['Enter']);
  });

  it('a titled top over a box holding a draft reads the draft', () => {
    expect(draftOfMeasured(titledPane('\x1b[39m❯ half typed note'))).toEqual({ box: 'present', draft: 'half typed note' });
  });

  it('control: a titled top with no stash row above it stashes the draft as usual: C-s pressed (D-9845)', async () => {
    const pane = ['\x1b[38;5;231m⏺\x1b[39m ok', '', TITLED_TOP, '\x1b[39m❯ the person\'s draft', PLAIN_RULE, '  footer'].join('\n') + '\n';
    const r = await lane(pane, NUDGE, { onDraft: 'stash' });
    expect(r.keys).toEqual(['C-s']);
    expect(r.res).toMatchObject({ ok: false, error: 'stash-failed' });
  });

  // Pins the rule-less capture's CLOSING ROW (D-9841). No row starts at the first column with a rule, so the capture keeps
  // main's whole reading: the box closes at the first row `isRuleRow` takes for a rule, at any indent. Here that is the
  // indented bottom rule, so the footer under it is not box content. A reading that kept main's marker row but closed
  // nothing (`close: null`) would read the footer as a row of the box: the send would refuse before typing (draft-present).
  it('a rule-less pane closes at its indented bottom rule: an empty box with a footer under it takes a send, one Enter (D-9841)', async () => {
    const rule = `  ${'─'.repeat(40)}`;
    const paneOf = (marker: string) => ['  an earlier reply', '', rule, marker, rule, '  ? for shortcuts'].join('\n') + '\n';
    const empty = paneOf('❯ ');
    const text = 'a short note for the session';
    const { tmux, calls } = phased(empty, paneOf(`❯ ${text}`), empty);
    const res = await sendPrompt({ tmux, queue: new KeyedQueue(), sleep: noSleep }, 'x', text);
    expect(res).toEqual({ ok: true });
    expect(pressed(calls)).toEqual(['Enter']);
  });

  // M6's killing case. No first-column rule in the capture, the box drawn between INDENTED rules, a held-stash row above the
  // top one. The stash check reads the row above the marker row trimmed, so it sees the held stash; a check joined to the
  // box's span would not, and would press C-s over the held stash, which destroys it.
  it('a held stash over a rule-less pane with indented rules: stash-occupied, no key', async () => {
    const rule = `  ${'─'.repeat(40)}`;
    const pane = ['  an earlier reply', ' › stashed · ctrl+s to restore', rule, '❯ the person\'s draft', rule, '  footer'].join('\n') + '\n';
    const r = await lane(pane, NUDGE, { onDraft: 'stash' });
    expect(r.res).toMatchObject({ ok: false, error: 'stash-occupied' });
    expect(r.keys).toEqual([]);
  });

  // M2's killing case. An anchored box whose last first-column rule is a LABELLED one (words on it): the capture shows the
  // top of a taller box's own count rule, not the box's close. Wave 185 reads it absent; so does the rule.
  it('an anchored box closed by a labelled rule reads absent, and the lane presses nothing', async () => {
    const labelled = `─── ↑ 3 more ${'─'.repeat(W - 13)}`;
    const pane = ['⏺ ok', '', PLAIN_RULE, '❯ a draft', '  one more row', labelled].join('\n') + '\n';
    expect(draftOfMeasured(pane)).toEqual({ box: 'absent' });
    const r = await lane(pane, NUDGE, LANE);
    expect(r.keys).toEqual([]);
  });
});
