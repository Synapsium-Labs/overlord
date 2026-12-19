// The mail lane's prompt, in every form the server types today, as the fixture the console's tests read
// (desktop polish wave 176). The console draws a user turn that begins with the mail prompt's head as one quiet line;
// its tests must be fed the real prompts, and they may read `server/test/fixtures/` but not server source
// (`.github/ci/reach.mjs` READS, pinned by `ci-reach-census.test.ts`). This suite holds the fixture equal to the
// server's own renderers, so a renderer that changes its words reds here and the fixture is rendered again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeTmpFixtures } from './tmpHelpers.js';
import { NOW, ID, PEER, emptyBox, echoedBox, sendCalls, literalSends, primed, designate, queueMail, queueBuilt, sweepMany, mailForHeldRow } from './helpers/reportHoldSweep.js';
import { INJECTED_PROMPTS } from '../../shared/injected-prompts.mjs';
import { renderInboxWakeBody, renderInboxWakeLine, renderSpotProbeLine } from '../../shared/overlordInbox.js';
import { renderProviderRetryLine } from '../../shared/provider-retry.js';
import { PROGRAM_SLUG_MAX_CHARS } from '../../shared/api.js';
import { operatorMessageSubject } from '../../shared/operatorMessages.js';
import {
  FIXED_LINE_MAIL, renderMailNudge, renderOperatorMessageNudge, renderPairStandsLine, renderTimerFiredLine, type FixedLineMailRow,
} from '../src/coord/envelope.js';
import fixture from './fixtures/mail-prompt-forms.json' with { type: 'json' };

// The forms census reads the rows by the HOLD COLUMN, never by a row's name: a row held until acked is never typed, so it
// has no form on the console. A row that later loses that hold re-enters the census by itself and reds until it has a form.
// HELD_ROWS is the filter's complement, which the suite below holds never typed (coordinator's ruling, call 1943).
const FORMS_CENSUS = FIXED_LINE_MAIL.filter((r) => r.hold !== 'acked');
const HELD_ROWS = FIXED_LINE_MAIL.filter((r) => !FORMS_CENSUS.includes(r));

describe('the mail prompt forms fixture is what the server types', () => {
  it('each form, rendered by the server\'s own renderer', () => {
    expect(fixture.forms).toEqual({
      generic: renderMailNudge(fixture.self),
      operatorMessage: renderOperatorMessageNudge(42),
      inboxWake: renderInboxWakeLine({ ok: true, body: { keys: [], waiting: 2, firstDue: { kind: 'by', at: 90_000 } } }, 0),
      inboxWakeLapsed: renderInboxWakeLine({ ok: true, body: { keys: [], waiting: 1, firstDue: { kind: 'by', at: 0 } } }, 5),
      inboxWakeUnreadable: renderInboxWakeLine({ ok: false }, 0),
      spotProbe: renderSpotProbeLine(),
      timerFired: renderTimerFiredLine('timer: 2 due (7, 8)'),
      timerFiredUncounted: renderTimerFiredLine(''),
      pairStands: renderPairStandsLine('pair: overlap:prog-a:prog-b#2'),
      pairStandsUnreadable: renderPairStandsLine(''),
      providerRetry: renderProviderRetryLine(),
    });
  });

  it('each begins with the mail prompt\'s head, followed by a space', () => {
    const head = INJECTED_PROMPTS['mail-nudge'].text;
    for (const [name, text] of Object.entries(fixture.forms)) expect(text.startsWith(`${head} `), name).toBe(true);
  });

  // Review 3737 A8: the lines the lane can type are the table that chooses them (`FIXED_LINE_MAIL`, read by `mailNudgeOf`)
  // plus the generic nudge. Every row's line, rendered from the table itself, begins with the head, so a new fixed-line
  // mail whose line does not is red here before the console draws it as a person's bubble; and each row the table holds
  // has a form in the fixture the console's tests read.
  it('every line the lane can type, read from the table that chooses it, begins with the head', () => {
    const head = INJECTED_PROMPTS['mail-nudge'].text;
    for (const row of FIXED_LINE_MAIL) {
      for (const mail of [{ subject: '', body: '' }, { subject: 'operator message 42', body: '{}' }]) {
        expect(row.line(mail, 0).startsWith(`${head} `), `${row.name} (${JSON.stringify(mail)})`).toBe(true);
      }
    }
    expect(renderMailNudge(fixture.self).startsWith(`${head} `)).toBe(true);
    const FORM_OF: Record<string, string> = { 'operator-message': 'operatorMessage', 'spot-probe': 'spotProbe', 'inbox-wake': 'inboxWake',
      'provider-retry': 'providerRetry', timer: 'timerFired', pair: 'pairStands' };
    expect(FORMS_CENSUS.map((r) => FORM_OF[r.name] ?? `no fixture form for the row ${r.name}`).sort())
      .toEqual(Object.keys(FORM_OF).map((k) => FORM_OF[k]!).sort());
  });

  // The census's other direction, in this same suite: every row the forms census leaves out is a row the lane never types, so
  // "left out of the forms" and "never typed" are held equal. The list is the filter's complement, never a name.
  it('the census is not widened by a second hold word: the timer and pair rows, the `card` rows, are in it', () => {
    const card = FIXED_LINE_MAIL.filter((r) => r.hold === 'card');
    expect(card.map((r) => r.name)).toEqual(['timer', 'pair']);
    for (const r of card) expect(FORMS_CENSUS).toContain(r);
    expect(FORMS_CENSUS.map((r) => r.hold)).not.toContain('acked');
    expect(HELD_ROWS.length + FORMS_CENSUS.length).toBe(FIXED_LINE_MAIL.length);
    expect(HELD_ROWS.length).toBeGreaterThan(0);
  });
});

describe('a row left out of the forms census is a row the mail lane never types', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); removeTmpFixtures(); });

  // The control: the rig does type an ordinary mail, so "nothing typed" below is not a rig that cannot type.
  it('control: an ordinary peer mail to the session is typed by the same rig', async () => {
    // Overlord wave 406, task 4: the session is the designated Overlord, which has no mail verb, so an ordinary mail types the
    // Overlord's nudge, naming its inbox door, never the generic one's client commands.
    const nudge = 'ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.';
    const { h, coord, w } = await primed([emptyBox, echoedBox(nudge), emptyBox]);
    designate(coord, ID);
    queueMail(coord, PEER, ID, ID, 'ordinary news');
    await w.sweepMail();
    expect(literalSends(h.calls)).toEqual([nudge]);
  });

  for (const row of HELD_ROWS) {
    const mail = mailForHeldRow(row);
    const shapes: [string, (h: Awaited<ReturnType<typeof primed>>) => Promise<void>][] = [
      ['unacked, over many sweeps past every back-off', async ({ w }) => { await sweepMany(w, 10); }],
      ['acked', async ({ coord, w }) => { const q = queueBuilt(coord, mail); coord.markAcked(q.id, Date.now()); await sweepMany(w, 3); }],
      ['with the mail-off marker standing', async ({ h, w }) => { writeFileSync(path.join(h.home, '.cc-sessions', 'mail-disabled'), ''); await sweepMany(w, 5); }],
      ['with the coordination-pause marker standing', async ({ h, w }) => { writeFileSync(path.join(h.home, '.cc-sessions', 'coordinator-paused'), ''); await sweepMany(w, 5); }],
    ];
    for (const [when, act] of shapes) {
      it(`the row ${row.name} (hold ${String(row.hold)}) is never typed: ${when}`, async () => {
        const rig = await primed([emptyBox]);
        designate(rig.coord, ID);
        // the acked shape queues its own delivery; the others queue theirs here
        if (when !== 'acked') queueBuilt(rig.coord, mail);
        await act(rig);
        expect(sendCalls(rig.h.calls)).toEqual([]);
      });
    }
  }
});

// The mail lane never clears a paste chip or a ccrc-mail fence by its shape (desktop polish wave 266): that is safe only while
// the lane cannot draw one itself. Claude Code folds a typed read into a paste chip only above PASTE_COLLAPSE_FLOOR characters,
// and no line the lane types opens with a fence. This pins both, so a line that grows past the floor goes red here.
describe('up to an 80-character id, no line the mail lane types can collapse into a paste chip, and none opens a fence (desktop polish wave 266)', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const SEND_TS = readFileSync(path.join(here, '../src/inject/send.ts'), 'utf8');
  // Read from the sender's own source line (as paste-pointer-send.test.ts reads it), so send.ts gains no export.
  const FLOOR = Number(/^const PASTE_COLLAPSE_FLOOR = (\d+);$/m.exec(SEND_TS)?.[1]);
  const MAX = Number.MAX_SAFE_INTEGER;
  /** The id length at which the generic nudge first passes the floor: 80 characters fit, 81 do not. */
  const CROSSING = 81;

  const wake = renderInboxWakeBody({ keys: [], waiting: MAX, firstDue: { kind: 'by', at: MAX } });
  // A total map: a new row name is a compile error until it has an entry. Each entry is the mail that makes its row's line longest.
  const LONGEST: Record<FixedLineMailRow['name'], { readonly subject: string; readonly body: string }> = {
    // The pair line prints both slugs; its figure (266 today) rests on the slug writers' 56-character bound (`shapeProgramSlug`
    // in shared/api.ts enforces it), since neither the pair-key parser nor the renderer bounds a slug.
    pair: { subject: `pair: goal-conflict:${'p'.repeat(PROGRAM_SLUG_MAX_CHARS)}:${'q'.repeat(PROGRAM_SLUG_MAX_CHARS)}#${MAX}`, body: '' },
    timer: { subject: `timer: ${MAX} due`, body: '' },
    'operator-message': { subject: operatorMessageSubject(MAX), body: '' },
    'inbox-wake': { subject: 'inbox-wake', body: wake },
    // The rows whose line takes no input: the empty mail.
    'spot-probe': { subject: '', body: '' },
    'provider-retry': { subject: '', body: '' },
    'overlord-report': { subject: '', body: '' },
  };

  it('the floor read from the sender is 800', () => {
    expect(FLOOR).toBe(800);
  });

  it('the longest-input map names exactly the table\'s rows', () => {
    expect(Object.keys(LONGEST).sort()).toEqual(FIXED_LINE_MAIL.map((r) => r.name).sort());
  });

  it('the rows whose line reads its input are given input the line reads, so the map exercises the variable part', () => {
    const line = (name: FixedLineMailRow['name']): string => FIXED_LINE_MAIL.find((r) => r.name === name)!.line(LONGEST[name], 0);
    expect(PROGRAM_SLUG_MAX_CHARS).toBe(56);
    expect(line('pair')).toContain(`goal conflict between ${'p'.repeat(PROGRAM_SLUG_MAX_CHARS)} and ${'q'.repeat(PROGRAM_SLUG_MAX_CHARS)}, episode ${MAX}.`);
    expect(line('timer')).toContain(`${MAX} of your timers came due`);
    expect(line('operator-message')).toContain(`Operator message ${MAX}:`);
    expect(line('inbox-wake')).toContain(`${MAX} waiting in your inbox`);
    expect(line('inbox-wake')).toContain(`the first lapses in ${Math.ceil(MAX / 1000)} s`);
  });

  // The known limit: at CROSSING and above, Claude Code can fold the generic nudge into a chip of the lane's own, and the in-call chip
  // proof then submits it; a leftover one is stashed and given back, never cleared (pinned by the lane rig's 81-character
  // case in `lane-draft-never-blocks.test.ts`).
  it('the generic nudge stays at or under the collapse floor up to an 80-character id, and first exceeds it at 81', () => {
    expect(renderMailNudge('a'.repeat(CROSSING - 1)).length).toBeLessThanOrEqual(FLOOR);
    expect(renderMailNudge('a'.repeat(CROSSING)).length).toBeGreaterThan(FLOOR);
  });

  it('every fixed line, rendered by its own row at its longest inputs, stays at or under the floor and is one line', () => {
    for (const row of FIXED_LINE_MAIL) {
      const line = row.line(LONGEST[row.name], 0);
      expect(line.length, row.name).toBeLessThanOrEqual(FLOOR);
      expect(line.includes('\n'), row.name).toBe(false);
    }
  });

  it('no line opens with a fence', () => {
    const lines = [renderMailNudge('a'.repeat(CROSSING - 1)), ...FIXED_LINE_MAIL.map((row) => row.line(LONGEST[row.name], 0))];
    for (const line of lines) {
      // A fence is three or more backticks, then its info string (the mail envelope's is `ccrc-mail`). The line's head,
      // `ccrc-mail:`, begins with the info string's word but is no fence, so the backticks are what is refused here.
      expect(line.startsWith('```'), line.slice(0, 40)).toBe(false);
    }
  });
});
