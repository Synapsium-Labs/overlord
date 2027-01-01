// A line that renewal types is for one conversation, at one moment (#6002, wave 431): it is asked again as the session's queue takes
// it up, right before its first key of any kind, right before its first character and right before every Enter, over the raw rows.
// Changed or unreadable: it stops there, it is never tried again and never aimed at what came after, and a person's draft is kept.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INJECTED_PROMPTS } from '../../shared/injected-prompts.mjs';
import type { FleetRole } from '../../shared/fleetRoles.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { designationMarkOf, lineVerdict, ownStartStands, plannedFor, type LineFacts, type LineMoment } from '../src/continuity/lineTarget.js';
import type { ActTarget, PlannedAct } from '../src/continuity/generationsLane.js';
import type { RenewalAct } from '../src/continuity/renewalFeed.js';
import { REGISTRY_READ_MS, registryUuidInTime } from '../src/continuity/renewalWiring.js';
import { systemTimePorts } from '../src/time/system.js';
import { recordFirstPrompts, restartBody, type StartStepsDeps } from '../src/coord/overlordStartSteps.js';
import { removeTmpFixtures } from './tmpHelpers.js';
import { PERIOD, targetWorld, uuidOf, type TargetWorld, type Who } from './renewalTargetWorld.js';

afterEach(() => { vi.restoreAllMocks(); });
afterEach(removeTmpFixtures);

const DRAFT = 'a person was writing this';
const FIRST = { coordinator: INJECTED_PROMPTS['coordinator-renewal-first-prompt'].text, overlord: INJECTED_PROMPTS['overlord-first-prompt'].text } as const;

/** Runs `then` once, in the one window named: nothing else happens between it and the next key. */
function inWindow(w: TargetWorld, at: LineMoment, then: () => void): void {
  if (at === 'queue') { w.onTurn(1, then); return; }
  if (at === 'enter-again') w.t.swallow = 1;
  const hit = (what: 'look' | 'key', key: string): boolean => (at === 'first-key' ? what === 'look'
    : what === 'key' && (at === 'typing' ? key === 'C-s' : at === 'enter' ? key.length > 8 : key === 'Enter'));
  w.t.at = (what, key) => { if (hit(what, key)) { w.t.at = null; then(); } };
}
/** The same for the registry, which is asked before each look: a change in the first look itself is seen only before the next one, so here
 *  it comes while the question before that look is still to be asked. */
function registryWindow(w: TargetWorld, at: LineMoment, then: () => void): void {
  if (at !== 'first-key') { inWindow(w, at, then); return; }
  w.x.reading = () => { w.x.reading = null; then(); };
}
/** What each moment leaves behind over a person's draft: our keys, and how many Enters of them. */
const MOMENTS: [LineMoment, RegExp, number][] = [
  ['queue', /^$/, 0], ['first-key', /^$/, 0], ['typing', /^C-s,C-s$/, 0], ['enter', /^C-s,line,(C-u,)+C-s$/, 0], ['enter-again', /^C-s,line,Enter,(C-u,)+C-s$/, 1],
];
const keysOf = (w: TargetWorld): string => w.t.keys.map((k) => (k.length > 8 ? 'line' : k)).join(',');

type Change = [name: string, change: (w: TargetWorld) => void, after?: (w: TargetWorld) => void];
const CHANGES: Change[] = [
  ['a card read is stored, that no pass has seen', (w) => { w.readCard(); }],
  ['the session starts anew, that no pass has seen', (w) => { w.begin(); }],
  ['the session compacts', (w) => { w.report({ source: 'compact', uuid: uuidOf(2) }); }],
  ['the generation moves on', (w) => { w.sql("UPDATE continuity_generations SET state = 'probing' WHERE state = 'carded'"); }],
  ['the term moves on', (w) => { w.sql("UPDATE continuity_generations SET term = term + 1 WHERE state <> 'ended'"); }],
  ['renewal is switched off', (w) => { w.flip('off'); }],
  ['renewal is switched off and on again', (w) => { w.flip('off'); w.flip('live'); }],
  ['the generations cannot be read', (w) => { w.sql('ALTER TABLE continuity_generations RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO continuity_generations'); }],
  ['the starts cannot be read', (w) => { w.sql('ALTER TABLE continuity_starts RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO continuity_starts'); }],
  ['the card reads cannot be read', (w) => { w.sql('ALTER TABLE continuity_card_reads RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO continuity_card_reads'); }],
  ['the changes of the switch cannot be read', (w) => { w.sql('ALTER TABLE renewal_scope_changes RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO renewal_scope_changes'); }],
];
const OVERLORD_CHANGES: Change[] = [
  ['the designation moves on', (w) => { w.sql('UPDATE overlord_designation SET term = term + 1'); }],
  ['the designation cannot be read', (w) => { w.sql('ALTER TABLE overlord_designation RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO overlord_designation'); }],
];

/** The session runs another conversation that no start has reported, or the registry cannot say which. */
const NAMED: [string, (w: TargetWorld) => void][] = [
  ['names another conversation', (w) => { w.name(uuidOf(99)); }], ['has no row for it', (w) => { w.unregister('gone'); }], ['cannot be read', (w) => { w.unregister('unreadable'); }],
];
const PROCESSES = [['this process', false], ['a new process', true]] as const;
const stored = (w: TargetWorld): { since: number | null; write: string | null } => { const g = w.gen(); return { since: g.promptWaitsSince, write: g.promptWrite }; };

/** Restarted, its fresh conversation minted, and the first prompt planned and not yet taken. */
async function promptPlanned(who: Who): Promise<{ w: TargetWorld; p: readonly PlannedAct[] }> {
  const w = await targetWorld(who); await w.restarted(); w.wait(PERIOD); const p = w.plan();
  expect(p.map((a) => a.act.kind)).toContain('first-prompt'); expect(w.gen()).toMatchObject({ n: 2, state: 'carded' });
  return { w, p };
}
const typedFirst = (w: TargetWorld, who: Who): number => w.t.lines.filter((l) => l === FIRST[who]).length;

describe.each(['coordinator', 'overlord'] as const)('the first prompt of the %s', (who) => {
  const changes = who === 'overlord' ? [...CHANGES, ...OVERLORD_CHANGES] : CHANGES;
  describe.each(MOMENTS)('asked again at "%s"', (at, keys, enters) => {
    it.each(changes)('stops when %s', async (_name, change, after) => {
      const { w, p } = await promptPlanned(who); w.t.box = DRAFT;
      inWindow(w, at, () => { change(w); });
      await w.act(p);
      expect(w.t.at).toBeNull();
      expect(keysOf(w)).toMatch(keys); expect(w.t.keys.filter((k) => k === 'Enter')).toHaveLength(enters);
      expect(w.t.sent).toEqual([]); expect([w.t.box, w.t.stash]).toEqual([DRAFT, null]);
      expect(w.logs.join('\n')).toContain(enters > 0 ? 'the first prompt: not confirmed' : at === 'enter' ? 'the first prompt: typed and not submitted' : 'the first prompt: not typed: its target changed');
      after?.(w);
      expect(w.s.db.prepare('SELECT promptWrite FROM continuity_generations WHERE n = 2').get()).not.toEqual({ promptWrite: 'sent' });
      w.close();
    });
  });

  it('control: nothing changed, and it is typed and submitted once, the draft given back', async () => {
    const { w, p } = await promptPlanned(who); w.t.box = DRAFT;
    await w.act(p);
    expect(keysOf(w)).toBe('C-s,line,Enter'); expect(w.t.sent).toEqual([FIRST[who]]); expect([w.t.box, w.t.stash]).toEqual([DRAFT, null]);
    w.close();
  });
  it('control: an ignored first Enter and nothing changed is exactly one more Enter', async () => {
    const { w, p } = await promptPlanned(who); w.t.swallow = 1;
    await w.act(p);
    expect(keysOf(w)).toBe('line,Enter,Enter'); expect(w.t.sent).toEqual([FIRST[who]]);
    w.close();
  });
  it('control: the same switch word written again is no change', async () => {
    const { w, p } = await promptPlanned(who);
    inWindow(w, 'queue', () => { w.flip('live'); });
    await w.act(p); expect(w.t.sent).toEqual([FIRST[who]]);
    w.close();
  });

  it.each([['this process', false], ['a new process', true]] as const)('is never tried again after it stopped, in %s, though the session waits and nothing else changes', async (_n, fresh) => {
    for (const [change, after] of [[CHANGES[6]![1], undefined], [CHANGES[9]![1], CHANGES[9]![2]]] as const) {
      const { w, p } = await promptPlanned(who);
      inWindow(w, 'first-key', () => { change(w); });
      await w.act(p); after?.(w);
      if (fresh) await w.reopen();
      await w.go(4 * PERIOD);
      expect(typedFirst(w, who)).toBe(0); expect(w.t.sent).toEqual([]);
      w.close();
    }
  });

  it.each([['this process', false], ['a new process', true]] as const)('one that waited behind a running turn stops for good too, in %s', async (_n, fresh) => {
    const { w, p } = await promptPlanned(who);
    w.t.running = true; await w.act(p); expect(w.gen().promptWaitsSince).not.toBeNull();
    w.t.running = false; w.wait(PERIOD); const again = w.plan(); expect(again.map((a) => a.act.kind)).toContain('first-prompt');
    inWindow(w, 'first-key', () => { w.flip('off'); w.flip('live'); });
    await w.act(again); expect(w.gen().promptWaitsSince).toBeNull();
    if (fresh) await w.reopen();
    await w.go(4 * PERIOD);
    expect(w.t.lines).toEqual([]);
    w.close();
  });

  it('a reading that throws stops the line for good, as one that fails does', async () => {
    const { w, p } = await promptPlanned(who);
    vi.spyOn(w.s, 'cardReadOfStart').mockImplementationOnce(() => { throw new Error('locked'); });
    await w.act(p); expect(w.t.keys).toEqual([]); expect(w.logs.join('\n')).toContain('not typed: its target changed (a reading failed: locked)');
    await w.go(4 * PERIOD); expect(w.t.lines).toEqual([]);
    w.close();
  });

  it('one stopped before typing counts as passed over; one stopped after it, or over a target nobody could read, as failed', async () => {
    const seen: [number, number][] = [];
    for (const [at, change] of [['first-key', CHANGES[6]![1]], ['enter', CHANGES[6]![1]], ['first-key', (w: TargetWorld): void => { vi.spyOn(w.s, 'cardReadOfStart').mockImplementationOnce(() => { throw new Error('locked'); }); }]] as const) {
      const { w, p } = await promptPlanned(who); inWindow(w, at, () => { change(w); });
      const r = await w.act(p); expect(w.t.sent).toEqual([]); seen.push([r.failed, r.skipped]); w.close();
    }
    expect(seen).toEqual([[0, 1], [1, 0], [1, 0]]);
  });

  it('one whose wait cannot be ended in the store is remembered in this process', async () => {
    const { w, p } = await promptPlanned(who);
    w.t.running = true; await w.act(p); w.t.running = false; w.wait(PERIOD); const again = w.plan();
    inWindow(w, 'first-key', () => { w.sql("ALTER TABLE continuity_generations RENAME TO lost"); });
    await w.act(again); w.sql('ALTER TABLE lost RENAME TO continuity_generations');
    expect(w.gen().promptWaitsSince).not.toBeNull();
    // The store works again: the next look ends the wait, so the card's window runs and the generation has an end.
    await w.go(PERIOD); expect(w.gen().promptWaitsSince).toBeNull();
    await w.go(4 * PERIOD); expect(w.t.lines).toEqual([]); expect(w.gen().state).not.toBe('carded');
    w.close();
  });

  it.each([['this process', false], ['a new process', true]] as const)('a conversation that replaced this one gets its own prompt, once, from %s', async (_n, fresh) => {
    const { w, p } = await promptPlanned(who); w.t.box = DRAFT;
    inWindow(w, 'typing', () => { w.begin(); });
    await w.act(p); expect(w.t.lines).toEqual([]);
    if (fresh) await w.reopen();
    await w.go(PERIOD); w.readCard(); await w.go(2 * PERIOD);
    expect(w.gen().n).toBe(3); expect(w.t.sent.filter((l) => l === FIRST[who])).toHaveLength(1); expect(w.t.box).toBe(DRAFT);
    w.close();
  });

  it('a new process of the session with no saved draft takes no key at all', async () => {
    const { w, p } = await promptPlanned(who); w.t.box = DRAFT;
    // The pane is a new Claude Code between our C-s and our first character: its box is empty and it holds no stash.
    inWindow(w, 'typing', () => { w.begin(); w.t.at = (what) => { if (what === 'look') { w.t.at = null; w.t.box = ''; w.t.stash = null; } }; });
    await w.act(p);
    expect(keysOf(w)).toBe('C-s'); expect([w.t.box, w.t.stash, w.t.sent]).toEqual(['', null, []]);
    w.close();
  });

  describe.each(MOMENTS)('the registry, read again at "%s"', (at, keys, enters) => {
    it.each(NAMED)('no key follows when it %s: the draft is given back, and the prompt stays owed', async (_name, change) => {
      const { w, p } = await promptPlanned(who); w.t.box = DRAFT; const own = w.uuid(); const now = w.now();
      registryWindow(w, at, () => { change(w); });
      const r = await w.act(p);
      expect([w.t.at, w.x.reading]).toEqual([null, null]); expect(keysOf(w)).toMatch(keys); expect(w.t.keys.filter((k) => k === 'Enter')).toHaveLength(enters);
      expect(w.t.sent).toEqual([]); expect([w.t.box, w.t.stash]).toEqual([DRAFT, null]);
      expect([r.failed, r.skipped]).toEqual([0, 1]); expect(stored(w)).toEqual({ since: now, write: null });
      expect(w.logs.filter((l) => l.includes('the first prompt waits: '))).toHaveLength(1);
      // Still not the conversation it is for: no key, and not a second line in the log.
      w.t.keys.length = 0; w.wait(PERIOD); await w.act(p.map((a) => ({ ...a }))); expect(w.t.keys).toEqual([]);
      w.name(own); await w.go(PERIOD);
      expect(w.t.sent).toEqual([FIRST[who]]); expect([w.t.box, w.t.stash]).toEqual([DRAFT, null]); expect(stored(w)).toEqual({ since: null, write: 'sent' });
      w.close();
    });
  });

  // The registry is slow to answer, and a person edits the box while it is asked: the look that follows shows the edit (#6005).
  it.each<[string, string, (key: string) => boolean, string]>([
    ['its first Enter', '', (k) => k.length > 8, 'line'], ['its second Enter', '', (k) => k === 'Enter', 'line,Enter'], ['its first character', DRAFT, (k) => k === 'C-s', 'C-s'],
  ])('an edit made while the registry is asked, before %s: no key follows, and the edit stays', async (_n, box, after, keys) => {
    const { w, p } = await promptPlanned(who); w.t.box = box; if (keys.endsWith('Enter')) w.t.swallow = 1; let edited = '';
    w.t.at = (what, key) => { if (what === 'key' && after(key)) { w.t.at = null; w.x.reading = () => { w.x.reading = null; edited = `${w.t.box} and a word of mine`; w.t.box = edited; }; } };
    await w.act(p);
    expect(edited).not.toBe(''); expect(keysOf(w)).toBe(keys); expect([w.t.box, w.t.sent]).toEqual([edited, []]);
    w.close();
  });
  it('control: the same slow answers and no edit are one Enter', async () => {
    const { w, p } = await promptPlanned(who); let reads = 0; w.x.reading = () => { reads += 1; };
    await w.act(p); expect(reads).toBeGreaterThan(2); expect(keysOf(w)).toBe('line,Enter'); expect(w.t.sent).toEqual([FIRST[who]]);
    w.close();
  });

  it.each(PROCESSES)('a prompt the registry stopped keeps the time it first waited from, and is typed once later, by %s', async (_n, fresh) => {
    for (const at of ['first-key', 'enter'] as const) {
      const { w, p } = await promptPlanned(who); w.t.box = DRAFT; const own = w.uuid(); const since = w.now();
      w.t.running = true; await w.act(p); expect(stored(w)).toEqual({ since, write: null });
      w.t.running = false; w.wait(PERIOD); const again = w.plan(); expect(again.map((a) => a.act.kind)).toContain('first-prompt');
      inWindow(w, at, () => { w.name(uuidOf(99)); });
      await w.act(again); expect(stored(w)).toEqual({ since, write: null }); expect([w.t.box, w.t.sent]).toEqual([DRAFT, []]);
      if (fresh) await w.reopen();
      w.name(own); await w.go(PERIOD); expect(w.t.sent).toEqual([FIRST[who]]); expect(w.t.box).toBe(DRAFT);
      w.close();
    }
  });

  describe('typed into an empty box when the registry stops it', () => {
    /** Typed, and left there unsubmitted, `at` the Enter that was not pressed. */
    async function left(at: 'enter' | 'enter-again', change: (w: TargetWorld) => void = (w) => { w.name(uuidOf(99)); }) {
      const { w, p } = await promptPlanned(who); const own = w.uuid(); const since = w.now();
      inWindow(w, at, () => { change(w); });
      await w.act(p);
      expect(keysOf(w)).toBe(at === 'enter' ? 'line' : 'line,Enter'); expect([w.t.box, w.t.sent]).toEqual([FIRST[who], []]);
      expect(stored(w)).toEqual({ since, write: 'begun' }); expect(w.logs.join('\n')).toContain('the first prompt waits, typed and not submitted: ');
      w.t.keys.length = 0; w.logs.length = 0;
      return { w, own, since };
    }
    const said = (w: TargetWorld): number => w.logs.filter((l) => l.includes('the first prompt')).length;

    it.each(NAMED)('it stays there while the registry %s, and no key is pressed', async (_n, change) => {
      for (const at of ['enter', 'enter-again'] as const) {
        const { w, since } = await left(at, change);
        await w.act(w.plan()); w.wait(PERIOD); await w.act(w.plan());
        expect(w.t.keys).toEqual([]); expect(w.t.box).toBe(FIRST[who]); expect(stored(w)).toEqual({ since, write: 'begun' }); expect(said(w)).toBe(0);
        w.close();
      }
    });
    it.each(PROCESSES)('and is submitted, never typed again, once it names the conversation again: by %s', async (_n, fresh) => {
      for (const at of ['enter', 'enter-again'] as const) {
        const { w, own } = await left(at); if (fresh) await w.reopen();
        w.name(own); await w.go(PERIOD);
        expect(keysOf(w)).toBe('Enter'); expect(typedFirst(w, who)).toBe(1); expect(w.t.sent).toEqual([FIRST[who]]); expect(stored(w)).toEqual({ since: null, write: 'sent' });
        w.close();
      }
    });
    it('the later try asks every question again, before its second Enter too', async () => {
      const { w, own, since } = await left('enter'); w.name(own); w.wait(PERIOD); const again = w.plan();
      expect(again.map((a) => a.act.kind)).toContain('first-prompt');
      w.t.swallow = 1; w.t.at = (what, key) => { if (what === 'key' && key === 'Enter') { w.t.at = null; w.unregister('gone'); } };
      await w.act(again); expect(keysOf(w)).toBe('Enter'); expect([w.t.sent, w.t.box]).toEqual([[], FIRST[who]]); expect(stored(w)).toEqual({ since, write: 'begun' });
      w.name(own); await w.go(PERIOD); expect(w.t.sent).toEqual([FIRST[who]]); expect(typedFirst(w, who)).toBe(1);
      w.close();
    });
    it.each<[string, (w: TargetWorld) => void]>([
      ['renewal is switched off and on again', (w) => { w.flip('off'); w.flip('live'); }], ['another conversation starts', (w) => { w.begin(); }],
    ])('the later try presses nothing when %s', async (_n, change) => {
      const { w, own } = await left('enter'); w.name(own); w.wait(PERIOD); const again = w.plan();
      inWindow(w, 'queue', () => { change(w); });
      await w.act(again); expect(w.t.keys).toEqual([]); expect(w.t.sent).toEqual([]); expect(w.gen().promptWaitsSince).toBeNull();
      expect(w.logs.filter((l) => l.includes('the first prompt: '))).toEqual([expect.stringContaining('the first prompt: typed before and not submitted: its target changed (')]);
      w.close();
    });
    it.each(PROCESSES)('anything else in the box ends it: no key, said once, no second copy and no reminder, by %s', async (_n, fresh) => {
      for (const box of [`${FIRST[who]} and mine`, `mine ${FIRST[who]}`, FIRST[who].slice(0, -1), DRAFT, '']) {
        const { w, own } = await left('enter'); w.t.box = box; if (fresh) await w.reopen();
        w.name(own); await w.go(5 * PERIOD);
        expect(w.t.keys).toEqual([]); expect([w.t.box, w.t.sent]).toEqual([box, []]); expect(typedFirst(w, who)).toBe(1); expect(w.t.lines).toHaveLength(1);
        expect(w.logs.filter((l) => l.includes('the first prompt was typed before and could not be submitted ('))).toHaveLength(1); expect(stored(w).since).toBeNull();
        w.close();
      }
    });
    it('a box that cannot be read, or a turn that runs, leaves it waiting, with no key and no line', async () => {
      const { w, own, since } = await left('enter'); w.name(own);
      w.t.look = () => null; await w.go(PERIOD); w.t.look = null; w.t.running = true; await w.go(PERIOD); w.t.running = false;
      expect(w.t.keys).toEqual([]); expect(said(w)).toBe(0); expect(stored(w)).toEqual({ since, write: 'begun' });
      await w.go(PERIOD); expect(w.t.sent).toEqual([FIRST[who]]); expect(typedFirst(w, who)).toBe(1);
      w.close();
    });
    it('a wait that cannot be written is a failure, and the prompt is not typed again', async () => {
      const { w, p } = await promptPlanned(who); const own = w.uuid();
      vi.spyOn(w.s, 'holdFirstPrompt').mockReturnValue({ changed: false });
      inWindow(w, 'enter', () => { w.name(uuidOf(99)); });
      const r = await w.act(p); expect([r.failed, r.skipped]).toEqual([1, 0]); expect(w.logs.join('\n')).toContain("the first prompt's wait could not be written, and it was typed and not submitted (");
      w.name(own); await w.go(4 * PERIOD); expect(typedFirst(w, who)).toBe(1); expect(w.t.sent).toEqual([]);
      w.close();
    });
  });

  it('the reminder of an unread card stops the same way', async () => {
    const { w, p } = await promptPlanned(who); await w.act(p); w.t.keys.length = 0; w.t.lines.length = 0; w.t.sent.length = 0;
    let due: readonly PlannedAct[] = [];
    for (let i = 0; i < 6 && !due.some((a) => a.act.kind === 'renudge-card'); i += 1) { w.wait(PERIOD); due = w.plan(); }
    expect(due.map((a) => a.act.kind)).toContain('renudge-card'); expect(w.gen().state).toBe('carded');
    inWindow(w, 'queue', () => { w.readCard(); });
    await w.act(due); expect(w.t.keys).toEqual([]); expect(w.logs.join('\n')).toContain('the renudge-card: not typed: its target changed (the session read its card)');
    w.close();
  });
  it('control: and is typed once when nothing changed', async () => {
    const { w, p } = await promptPlanned(who); await w.act(p); w.t.sent.length = 0;
    for (let i = 0; i < 3; i += 1) await w.go(PERIOD);
    expect(w.t.sent).toHaveLength(1);
    w.close();
  });
});

describe('what the lane itself plans, by its own steps', () => {
  it.each(['coordinator', 'overlord'] as const)('the reminder of a second start check is for the round the step leaves the %s in, and is typed', async (who) => {
    const { w, p } = await promptPlanned(who); await w.act(p); w.readCard();
    for (let i = 0; i < 4 && w.gen().state !== 'probing'; i += 1) await w.go(PERIOD);
    expect(w.gen()).toMatchObject({ state: 'probing', probeRounds: 0 }); w.t.sent.length = 0;
    const open = w.s.openProbeRound(w.ID); if (!open.ok || open.rows.length === 0) throw new Error('no open round');
    expect(w.s.answerRound(open.rows[0]!.roundId, w.ID, open.rows.map((q) => ({ qid: q.qid, answer: 'x', grade: 'fail' })), 'unmeasured', w.now()).ok).toBe(true);
    w.wait(PERIOD); const due = w.plan();
    expect(due.map((a) => a.act.kind)).toContain('renudge-card'); expect(w.gen()).toMatchObject({ state: 'probing', probeRounds: 1 });
    await w.act(due); expect(w.t.sent).toHaveLength(1);
    w.close();
  });
  it('the first prompt of a first generation, minted from a start the lane had passed, is typed', async () => {
    const w = await targetWorld('coordinator'); w.sql('PRAGMA foreign_keys = OFF; DELETE FROM continuity_generations');
    w.wait(PERIOD); const p = w.plan(); expect(p.map((a) => a.act)).toEqual([{ kind: 'first-prompt' }]); expect(w.gen()).toMatchObject({ n: 1, state: 'carded' });
    await w.act(p); expect(w.t.sent).toEqual([FIRST.coordinator]);
    w.close();
  });
});

describe('the lines of a conversation at work', () => {
  /** The session in `state`, its card read and a compaction stored, and that act planned for it as it stands. */
  async function atWork(who: Who, state: 'probing' | 'active' | 'checkpointed', act: RenewalAct, role: FleetRole = who): Promise<{ w: TargetWorld; p: PlannedAct[] }> {
    const { w, p } = await promptPlanned(who); await w.act(p); w.readCard();
    w.sql(`UPDATE continuity_generations SET state = '${state}', probeRounds = 1 WHERE state = 'carded'`);
    w.t.keys.length = 0; w.t.lines.length = 0; w.t.sent.length = 0;
    const g = w.gen();
    const target: ActTarget = { genId: g.id, sessionId: g.sessionId, identity: g.identity, role, n: g.n, startId: g.startId, cls: null, episode: g.enteredAt,
      meant: plannedFor(g, w.s.renewalScopeMark(), w.s.designationRead()) };
    return { w, p: [{ target, act }] };
  }
  describe.each(['coordinator', 'overlord'] as const)('the handover request of the %s, before it is queued', (who) => {
    const asked = (w: TargetWorld): number => (w.s.db.prepare("SELECT count(*) AS n FROM mail WHERE subject = 'handover'").get() as { n: number }).n;
    it.each(NAMED)('is not queued when the registry %s, and says so once', async (_n, change) => {
      const { w, p } = await atWork(who, 'checkpointed', { kind: 'ask-handover' } as RenewalAct); change(w);
      const r = await w.act(p); expect([asked(w), r.skipped, r.failed]).toEqual([0, 1, 0]); expect(w.logs.filter((l) => l.includes('the handover mail was not queued: '))).toHaveLength(1);
      w.close();
    });
    it('control: nothing changed, and it is queued once', async () => {
      const { w, p } = await atWork(who, 'checkpointed', { kind: 'ask-handover' } as RenewalAct); await w.act(p); expect(asked(w)).toBe(1); w.close();
    });
  });
  // A coordinator has no carry-on line, so that one is asked for as a worker's.
  const LINES: [string, Who, 'probing' | 'active', RenewalAct, FleetRole?][] = [
    ['the second round\'s reminder', 'coordinator', 'probing', { kind: 'renudge-card' }],
    ['the second round\'s reminder', 'overlord', 'probing', { kind: 'renudge-card' }],
    ['the carry-on line', 'coordinator', 'active', { kind: 'resume-work' }, 'worker'],
    ['the continue nudge', 'coordinator', 'active', { kind: 'wake', key: 'wake-1' } as RenewalAct],
  ];
  describe.each(LINES)('%s of the %s', (_name, who, state, act, role) => {
    it('is typed once, over a stored card read and a compaction', async () => {
      const { w, p } = await atWork(who, state, act, role); w.report({ source: 'compact', uuid: uuidOf(2) });
      await w.act(p); expect(w.t.sent).toHaveLength(1);
      w.close();
    });
    describe.each(MOMENTS)('the registry, read again at "%s"', (at, keys, enters) => {
      it.each(NAMED)('no key follows when it %s, the draft is given back and it is not tried again', async (_n, change) => {
        const { w, p } = await atWork(who, state, act, role); w.t.box = DRAFT; const own = w.uuid();
        registryWindow(w, at, () => { change(w); });
        await w.act(p); expect(keysOf(w)).toMatch(keys); expect(w.t.keys.filter((k) => k === 'Enter')).toHaveLength(enters);
        expect([w.t.box, w.t.stash, w.t.sent]).toEqual([DRAFT, null, []]); expect(stored(w).since).toBeNull();
        w.name(own); await w.go(PERIOD); expect(w.t.sent.filter((l) => l !== FIRST[who as 'coordinator'])).toEqual([]);
        w.close();
      });
    });
    it.each<[string, (w: TargetWorld) => void]>([
      ['the state moves on', (w) => { w.sql("UPDATE continuity_generations SET state = 'degraded' WHERE state <> 'ended'"); }],
      ['the round moves on', (w) => { w.sql("UPDATE continuity_generations SET probeRounds = 2 WHERE state <> 'ended'"); }],
      ['renewal is switched off and on again', (w) => { w.flip('off'); w.flip('live'); }],
      ['another conversation starts', (w) => { w.begin(); }],
      ['the lane\'s place in the starts cannot be read', (w) => { w.sql('ALTER TABLE continuity_cursor RENAME TO lost'); }],
    ])('stops when %s', async (_n, change) => {
      const { w, p } = await atWork(who, state, act, role); w.t.box = DRAFT;
      inWindow(w, 'typing', () => { change(w); });
      await w.act(p); expect(keysOf(w)).toBe('C-s,C-s'); expect([w.t.box, w.t.sent]).toEqual([DRAFT, []]);
      w.close();
    });
  });
});

describe('the designation\'s own start', () => {
  const read = (sessionId: string, term: number): DesignationRead => ({ kind: 'designated', sessionId, term, row: { stopsOwed: [], bound: { sessionId, generation: 'g1' } } as never });
  /** Restart, its host asking `stillMeant` as the sender does, with the designation reading `now` by then. */
  async function restart(now: DesignationRead) {
    let answer: string | undefined; const d = { reading: read('overlord-quiet-otter', 3) as DesignationRead };
    const deps = {
      coord: { designationRead: () => d.reading },
      body: { ensure: async () => ({ ok: true }), keepAwake: async () => ({ ok: true, foreign: [] }) },
      host: { deliver: async (_id: string, _p: string, _b: unknown, still?: (at: string) => string) => { d.reading = now; answer = still?.('typing'); return answer === 'go' ? { kind: 'sent' } : { kind: 'refused', reason: 'target-moved' }; } },
    } as unknown as StartStepsDeps;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = await restartBody(deps, { id: 'overlord-quiet-otter', endAttempt: null, now: 1, by: 'a test' });
    return { answer, prompted: r.ok && r.prompted };
  }
  it('types for the same session, designation and term, whatever conversation it is bound to by then', async () => {
    const now = read('overlord-quiet-otter', 3);
    expect(await restart({ ...now, row: { bound: { sessionId: 'overlord-quiet-otter', generation: 'g2' } } } as never)).toEqual({ answer: 'go', prompted: true });
  });
  it.each<[string, DesignationRead]>([
    ['the term moved on', read('overlord-quiet-otter', 4)], ['another session is designated', read('overlord-calm-heron', 3)],
    ['nobody is designated', { kind: 'not-designated', row: null }], ['it cannot be read', { kind: 'unmeasured', why: 'x' }],
  ])('stops when %s', async (_n, now) => { expect(await restart(now)).toEqual({ answer: 'stop', prompted: false }); });
  it('the record of the doors\' first prompts passes both of the sender\'s questions on', async () => {
    const asked: string[] = [];
    const host = recordFirstPrompts({ deliver: async (_id, _p, before, still) => { asked.push(before?.() ?? 'no question', still?.('enter') ?? 'no question'); return { kind: 'refused', reason: 'target-moved' }; } }, () => 0).host;
    await host.deliver('overlord-quiet-otter', 'overlord-first-prompt', () => 'go', () => 'stop'); expect(asked).toEqual(['go', 'stop']);
  });
  it('and what the sender asks beside each look, with whether the line is only to be finished', async () => {
    const more = { beforeLook: async () => undefined, finish: true } as const; let got: unknown;
    const host = recordFirstPrompts({ deliver: async (_id, _p, _b, _s, m) => { got = m; return { kind: 'refused', reason: 'target-moved' }; } }, () => 0).host;
    await host.deliver('overlord-quiet-otter', 'overlord-first-prompt', undefined, undefined, more); expect(got).toBe(more);
  });
  it('an unread designation never equals itself', () => {
    expect(ownStartStands({ kind: 'unmeasured', why: 'x' }, { kind: 'unmeasured', why: 'x' })).toBe(false);
    expect(designationMarkOf('coordinator', { kind: 'unmeasured', why: 'x' })).toBe('not-asked');
  });
});

describe('the verdict, fact by fact', () => {
  const g = { identity: 's', sessionId: 's', term: 1, rowIncarnation: 'i', startId: 5, state: 'carded', probeRounds: 0, role: 'coordinator' } as const;
  const none: DesignationRead = { kind: 'not-designated', row: null };
  const t = { sessionId: 's', role: 'coordinator', startId: 5, meant: plannedFor(g, { ok: true, mark: 7 }, none) } as const;
  const facts: LineFacts = { row: { kind: 'live', g }, renewal: 'live', scope: { ok: true, mark: 7 }, designation: none,
    starts: { ok: true, rows: [{ id: 5, uuid: 'u5', source: 'startup' }] }, judged: { ok: true, lastStartId: 5 }, card: { ok: true, read: null } };
  const start = (id: number, uuid: string, source = 'startup') => ({ ok: true as const, rows: [{ id: 5, uuid: 'u5', source: 'startup' }, { id, uuid, source }] });
  it('stands on the readings it was planned over', () => { expect(lineVerdict(t, 'card', facts)).toEqual({ stands: true }); expect(lineVerdict(t, 'state', facts)).toEqual({ stands: true }); });
  it.each<[string, Partial<LineFacts>, 'changed' | 'unread']>([
    ['another incarnation', { row: { kind: 'live', g: { ...g, rowIncarnation: 'j' } } }, 'changed'],
    ['another identity', { row: { kind: 'live', g: { ...g, identity: 'overlord' } } }, 'changed'],
    ['gone', { row: { kind: 'gone' } }, 'changed'], ['the switch unread', { renewal: 'unread' }, 'unread'],
    ['no row for its start', { starts: { ok: true, rows: [] } }, 'unread'],
  ])('%s stops both kinds', (_n, f, why) => {
    expect(lineVerdict(t, 'card', { ...facts, ...f })).toMatchObject({ stands: false, why }); expect(lineVerdict(t, 'state', { ...facts, ...f })).toMatchObject({ stands: false, why });
  });
  it.each<[string, LineFacts['named'], object]>([
    ['the conversation it is for', { kind: 'measured', uuid: 'u5' }, { stands: true }], ['another one', { kind: 'measured', uuid: 'u6' }, { stands: false, why: 'changed', by: 'registry' }],
    ['no row', { kind: 'absent' }, { stands: false, why: 'unread', by: 'registry' }], ['nothing it can read', { kind: 'unmeasured', detail: 'x' }, { stands: false, why: 'unread', by: 'registry' }],
  ])('the registry names %s', (_n, named, v) => {
    for (const kind of ['card', 'state'] as const) expect(lineVerdict(t, kind, { ...facts, named })).toMatchObject(v);
    // A target that changed for good is never told as the registry's stop.
    expect(lineVerdict(t, 'card', { ...facts, named, renewal: 'off' })).not.toHaveProperty('by');
  });
  it('the registry\'s time limit: a read that is late, or throws, has named nothing', async () => {
    vi.useFakeTimers();
    try {
      const io = (read: () => Promise<never>) => ({ io: new Proxy({}, { get: () => read }), cfg: { registryDir: '/none' }, time: systemTimePorts() }) as unknown as Parameters<typeof registryUuidInTime>[0];
      let out: unknown = null; void registryUuidInTime(io(() => new Promise(() => undefined)), 'lane-a-project-a').then((v) => { out = v; });
      await vi.advanceTimersByTimeAsync(REGISTRY_READ_MS - 1); expect(out).toBeNull();
      await vi.advanceTimersByTimeAsync(1); expect(out).toEqual({ kind: 'unmeasured', detail: 'it did not answer within 2 s' }); expect(vi.getTimerCount()).toBe(0);
      expect(await registryUuidInTime(io(async () => { throw new Error('link dropped'); }), 'lane-a-project-a')).toEqual({ kind: 'unmeasured', detail: 'link dropped' }); expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it('a line at work stands on a later start the lane judged, a resume of the same conversation and a stored card read', () => {
    expect(lineVerdict(t, 'state', { ...facts, starts: start(6, 'u6'), judged: { ok: true, lastStartId: 6 } })).toEqual({ stands: true });
    expect(lineVerdict(t, 'state', { ...facts, starts: start(6, 'u5', 'resume') })).toEqual({ stands: true });
    expect(lineVerdict(t, 'state', { ...facts, card: { ok: true, read: {} } })).toEqual({ stands: true });
    expect(lineVerdict(t, 'state', { ...facts, starts: start(6, 'u6', 'clear') })).toMatchObject({ stands: false });
  });
  it('a target that carries nothing, or was planned over a reading that failed, never stands', () => {
    expect(lineVerdict({ ...t, meant: undefined }, 'card', facts)).toMatchObject({ stands: false, why: 'unread' });
    expect(lineVerdict({ ...t, meant: plannedFor(g, { ok: false }, none) }, 'card', facts)).toMatchObject({ stands: false, why: 'unread' });
    const o = { ...g, role: 'overlord' } as const;
    expect(lineVerdict({ ...t, role: 'overlord', meant: plannedFor(o, { ok: true, mark: 7 }, { kind: 'unmeasured', why: 'x' }) }, 'card', facts)).toMatchObject({ stands: false, why: 'unread' });
  });
});
