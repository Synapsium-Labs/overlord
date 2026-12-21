// The unattended-step lane's Shadow lanes row (plan `2026-12-12-coordinator-unattended-work.md` Task U1-2; spec §6.6):
// `stall-unattended`, last in the card's order, no shadow log file (its record is its three tables), a floor of 20 from
// the first merge, and a gate until the live wave (U5) lifts it, so Live is refused `lane-gated` at every door. Its
// vocabulary (`shared/unattended.ts`, L0) names every word once. The floor's refusal itself, with the count it reads, is
// pinned in U1-6. Neutral names only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Bus } from '../src/bus.js';
import { type GateDecision } from '../src/auth/gate.js';
import { laneArmRowViewOf } from '../src/coord/laneArm.js';
import {
  LANE_ARM_LANES, LANE_ARM_RECORD_MIN, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT, STALL_PRODUCED_LANE, STALL_UNATTENDED_LANE,
  isLaneArmLane, laneArmGate, laneArmLive,
} from '../../shared/lane-arm.js';
import {
  COORD_SUSPENSIONS, END_PREFIXES, END_WORDS, HELD_WORDS, PROGRESS_WORDS, SUSPENSIONS, SUSPENSION_WORDS, STEP_SUSPENSIONS,
  UNATTENDED_CLASSES, UNATTENDED_MAIL_PREFIX, UNATTENDED_RUNGS, UNMEASURED_REASONS, UNMEASURED_START_REASONS, UNSEQUENCED_SUB_WORD,
  endWordOf, isCoordSuspension, isStepSuspension,
} from '../../shared/unattended.js';
import { STALL_WATCH_DISABLED_MARKER } from '../../shared/switches.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { REPO_ROOT } from './scan/symbols.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { readFileSync } from 'node:fs';

const apps: FastifyInstance[] = [];
afterEach(async () => { while (apps.length) await apps.pop()!.close(); });

const SIGNED_IN: GateDecision = { allow: true, verdict: 'ok', reason: 'session', device: null };
const setup = async () => {
  const home = mkTmp('ccrc-unattended-lane-arm-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home);
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled: true }, coord };
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), () => SIGNED_IN, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
  apps.push(app);
  return { app, coord };
};
const LANE = STALL_UNATTENDED_LANE;

describe('the stall-unattended Shadow lanes row', () => {
  it('is listed last, reads shadow with no stored choice, has no shadow log and a floor of 20', () => {
    expect(LANE).toBe('stall-unattended');
    expect(isLaneArmLane(LANE)).toBe(true);
    expect(LANE_ARM_LANES[LANE_ARM_LANES.length - 1]).toBe(LANE);
    expect(LANE_ARM_LANES.indexOf(LANE)).toBe(LANE_ARM_LANES.indexOf(STALL_PRODUCED_LANE) + 1);
    expect(LANE_ARM_SHADOW_LOGS[LANE]).toBeNull();
    expect(LANE_ARM_RECORD_MIN[LANE]).toBe(20);
    const view = laneArmRowViewOf(LANE, { kind: 'absent' });
    expect(view).toMatchObject({ lane: LANE, stored: 'absent', live: false });
    const row = LANE_ARM_TEXT.rows[LANE];
    expect(row.legend.length).toBeGreaterThan(0);
    expect(row.shadowNote.length).toBeGreaterThan(0);
    expect(row.liveNote.length).toBeGreaterThan(0);
  });

  // U5-2 re-keyed this case: U1-2's row was gated until delivery existed (spec §6.6); the live wave lifts the gate in the same
  // change that adds delivery, so a stored live now reads Live and only the floor stands between the door and Live.
  it('is not gated: laneArmGate answers null, its text holds no gate words, and a stored live reads Live', () => {
    const gate = laneArmGate(LANE);
    expect(gate).toBeNull();
    expect(LANE_ARM_TEXT.rows[LANE].gate).toBeNull();
    expect(laneArmLive('live', gate)).toBe(true);
    expect(laneArmRowViewOf(LANE, { kind: 'row', choice: 'live', updatedAt: 9, importedAt: null, imported: null }))
      .toMatchObject({ stored: 'live', live: true });
  });

  it('the door refuses Live below the floor `shadow-record-short`, with the span in digest words, and accepts it at the floor', async () => {
    const { app, coord } = await setup();
    const post = () => app.inject({ method: 'POST', url: '/api/coord/lane-arm', payload: { lane: LANE, choice: 'live', confirm: `${LANE}:shadow:0` } });
    // An empty record: no digest, and a short span.
    const empty = await post();
    expect(empty.statusCode).toBe(REFUSAL_STATUS['shadow-record-short']);
    expect(empty.json()).toMatchObject({ ok: false, error: 'shadow-record-short', detail: LANE_ARM_TEXT.recordShortDigests(0, 20, '0 programmes over 0 days') });
    // 20 digests, all on one programme and one day: the count is met and the span is not.
    seedDigests(coord, 20, 1, 1, 0);
    const short = await post();
    expect(short.statusCode).toBe(REFUSAL_STATUS['shadow-record-short']);
    expect(short.json()).toMatchObject({ error: 'shadow-record-short', detail: LANE_ARM_TEXT.recordShortDigests(20, 20, '1 programmes over 1 days') });
    // 20 more over three programmes and three days: the floor holds, and Live is stored.
    seedDigests(coord, 20, 3, 3, 100);
    const met = await post();
    expect(met.statusCode).toBe(200);
    expect(met.json()).toMatchObject({ ok: true });
    expect(laneArmRowViewOf(LANE, coord.laneArmSetting(LANE))).toMatchObject({ stored: 'live', live: true });
  });
});

/** `n` shadow digests, one episode each, over `programmes` programmes and `days` UTC days (round-robin), through the store's own
 *  writers (`lane-record-count.test.ts`'s idiom). `base` keeps two seedings' ticket ids apart. */
function seedDigests(coord: CoordStore, n: number, programmes: number, days: number, base: number): void {
  const T = Date.UTC(2026, 11, 14, 10, 0, 0);
  for (let i = 0; i < n; i += 1) {
    const program = `prog-${String.fromCharCode(97 + (i % programmes))}`;
    const id = 1000 + base + i;
    const startedAt = T + (i % days) * 86_400_000 + i * 1000;
    coord.openUnattended({ kind: 'open', program, ticketId: id, ticketKey: `tk-${id}`, source: 'plan', coordinator: 'coord-a', startedAt, parkedRuns: 0, stepWord: null });
    coord.markUnattendedRungs([{ key: { program, ticketId: id, startedAt }, coordinator: 'coord-a', rung: 1, viaCeiling: false, longTurn: false,
      contextAtR1: { runsInReviewOrMerging: 0, openItems: 0, asks: 0 } }], startedAt + 30 * 60_000, 'shadow', `digest-${base + i}`);
  }
}

// ── The vocabulary, each word once ────────────────────────────────────────────────────────────────────────────────────────

/** `shared/unattended.ts` with its comments removed, so a word a comment mentions is not a second definition. */
const codeOf = (): string => readFileSync(path.join(REPO_ROOT, 'shared', 'unattended.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:])\/\/.*$/gm, '$1');
const occurrences = (code: string, word: string): number =>
  [...code.matchAll(new RegExp(`(?<![\\w-])${word.replace(/[-]/g, '\\-')}(?![\\w-])`, 'g'))].length;

describe('shared/unattended.ts: the vocabulary', () => {
  it('names the five classes, the sub-word, the end words, the rungs and the mail prefix', () => {
    expect(UNATTENDED_CLASSES).toEqual(['failed-retry', 'unsequenced', 'sequenced', 'deferred', 'not-candidate']);
    expect(UNSEQUENCED_SUB_WORD).toBe('active-epic');
    expect(UNATTENDED_RUNGS).toEqual([1, 2, 3]);
    expect(UNATTENDED_MAIL_PREFIX).toBe('unattended:');
    expect(HELD_WORDS).toEqual(['paused', 'programme-paused', 'programme-done', 'programme-abandoned', 'plan-ended']);
    expect(HELD_WORDS).not.toContain('moving');
    expect(endWordOf('held', 'paused')).toBe('held:paused');
    expect(endWordOf('not-ready', 'sequenced')).toBe('not-ready:sequenced');
    expect(endWordOf('progress', PROGRESS_WORDS[0]!)).toBe(`progress:${PROGRESS_WORDS[0]}`);
    expect(END_PREFIXES).toEqual(['progress', 'held', 'not-ready']);
    expect(END_WORDS).toEqual(['coordinator-changed', 'gap']);
    expect(UNMEASURED_REASONS).toEqual([
      'in-place-run', 'no-judged-input', 'no-plan-store',
      'pause-unread', 'programme-state-unknown', 'ticket-state-unknown', 'evidence-unread', 'ticket-id-unread',
    ]);
    expect(UNMEASURED_START_REASONS).toEqual([
      'no-current-phase', 'no-recent-pass', 'compaction-unread', 'stall-watch-disabled', 'stall-watch-unread', 'scope-unread',
    ]);
  });

  it('holds the nine suspensions as one table of word to kind and side, each side in its own order', () => {
    expect(Object.keys(SUSPENSIONS)).toHaveLength(9);
    expect(SUSPENSION_WORDS).toEqual(Object.keys(SUSPENSIONS));
    expect(STEP_SUSPENSIONS).toEqual(['moving', 'cap-full', 'block']);
    expect(COORD_SUSPENSIONS).toEqual(['busy', 'dialog', 'queued-mail', 'coordinator-unmeasured', 'limit', 'renewing']);
    expect(SUSPENSIONS).toEqual({
      moving: { kind: 'deferring', side: 'step' },
      'cap-full': { kind: 'blocking', side: 'step' },
      block: { kind: 'blocking', side: 'step' },
      busy: { kind: 'deferring', side: 'coordinator' },
      dialog: { kind: 'deferring', side: 'coordinator' },
      'queued-mail': { kind: 'deferring', side: 'coordinator' },
      'coordinator-unmeasured': { kind: 'deferring', side: 'coordinator' },
      limit: { kind: 'blocking', side: 'coordinator' },
      renewing: { kind: 'blocking', side: 'coordinator' },
    });
    // `limit` is the coordinator's own account, never a step-side word (spec Table 5a, review round 4's F2).
    expect(isCoordSuspension('limit')).toBe(true);
    expect(isStepSuspension('limit')).toBe(false);
    expect(isStepSuspension('block')).toBe(true);
    expect(isCoordSuspension('block')).toBe(false);
    expect(isStepSuspension('nonsense')).toBe(false);
  });

  it('derives the two side lists from the table and the mail prefix is not a stall class prefix', () => {
    for (const w of STEP_SUSPENSIONS) expect(SUSPENSIONS[w].side).toBe('step');
    for (const w of COORD_SUSPENSIONS) expect(SUSPENSIONS[w].side).toBe('coordinator');
    expect([...STEP_SUSPENSIONS, ...COORD_SUSPENSIONS].sort()).toEqual([...SUSPENSION_WORDS].sort());
    expect(UNATTENDED_MAIL_PREFIX.startsWith('stall')).toBe(false);
  });

  it('defines each word once', () => {
    const code = codeOf();
    const words = [
      ...UNATTENDED_CLASSES, UNSEQUENCED_SUB_WORD, ...SUSPENSION_WORDS, ...HELD_WORDS, ...PROGRESS_WORDS,
      ...END_PREFIXES, ...END_WORDS, ...UNMEASURED_REASONS, ...UNMEASURED_START_REASONS,
    ];
    // The `not-ready:<class>` end is built from the class list, so a class is never respelled for it.
    // `stall-watch-disabled` is the switch marker's name, defined once in `shared/switches.ts` and imported here, so it is
    // never a literal of this file (`single-definition/update-stall.test.ts` holds that).
    const dups = words.filter((w) => occurrences(code, w) !== (w === STALL_WATCH_DISABLED_MARKER ? 0 : 1));
    expect(dups).toEqual([]);
    expect(UNMEASURED_START_REASONS).toContain(STALL_WATCH_DISABLED_MARKER);
    expect(new Set(words).size).toBe(words.length);
  });
});
