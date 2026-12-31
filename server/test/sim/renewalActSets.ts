// The renewal act's L1 deciders, their oracles and their mutant sets (Overlord W1a renewal act, Task 4; the floors rule is
// D-8217's): `renewalPermit`, `renewalFeed`, `renewAnswerEvent`, `renewOwed`, `actsOfStep`, `renewalItemStanding`,
// `renewalHoldsMail` and `cardReadEventOf` (`renewalFeed.ts`), `overlordFirst` (`renewalOrder.ts`), `drainVerdict`
// (`renewalDrain.ts`) and `compactRefusal` (`compactOwner.ts`); and one act's re-check, `raiseDegraded` (`renewalActs.ts`, wave
// 352's fix round 1), run on a real store. Each set's cases are written ONCE here: `continuity-renewal-feed.test.ts` runs every
// one of them against the real modules (the raise cases since wave 354), and `mutation-floors.test.ts` runs them against each
// textual mutant.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { GENERATION_STATES, RENEWAL_LANE_PERIOD_MS, type GenerationState } from '../../../shared/continuity.js';
import { ITEM_STATES, OPEN_ITEM_STATES, type ItemState } from '../../../shared/ledgers.js';
import type { HibernateLive, HibernateMark, HibernateRow } from '../../src/coord/hibernate.js';
import type { RenewKind, RenewResult, SessionHost } from '../../src/continuity/sessionHost.js';
import type { RenewalAct } from '../../src/continuity/renewalFeed.js';
import { openCoordDb } from '../../src/coord/db.js';
import { CoordStore } from '../../src/coord/store.js';
import { mkTmp } from '../tmpHelpers.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/continuity');
type FeedModule = typeof import('../../src/continuity/renewalFeed.js');
type OrderModule = typeof import('../../src/continuity/renewalOrder.js');
type DrainModule = typeof import('../../src/continuity/renewalDrain.js');
type CompactModule = typeof import('../../src/continuity/compactOwner.js');
type ActsModule = typeof import('../../src/continuity/renewalActs.js');

// ------------------------------------------------------------------------------------------------------------ overlordFirst

export function overlordFirstCases(m: OrderModule): Record<string, SuiteCase> {
  return {
    'a coordinator renews only while the Overlord is active or has no live generation': () => {
      for (const s of GENERATION_STATES) expect(m.overlordFirst(s), s).toBe(s === 'active');
      expect(m.overlordFirst('none')).toBe(true);
      expect(m.overlordFirst('unmeasured')).toBe(false);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ renewalPermit

const SOFT_START = { start: true } as const;
const SOFT_WAIT = { start: false, waitFor: 'no-break' } as const;

export function permitCases(m: FeedModule): Record<string, SuiteCase> {
  // `why` and `resumedLongFed` (wave 357): a hard-cap due, with nothing fed this pass, which the resumed-long bound never holds.
  const base = { isCoordinator: true, cls: 'hard' as const, why: 'hard-cap' as const, resumedLongFed: 0, canRenew: true, roleChanged: false,
    holdOff: false, overlord: 'none' as const, soft: SOFT_WAIT };
  return {
    'a hard trigger starts whatever the soft answer, and keeps its class': () => {
      expect(m.renewalPermit(base)).toEqual({ feed: true, cls: 'hard' });
    },
    'without hibernate-fresh nothing starts, before any other wait': () => {
      expect(m.renewalPermit({ ...base, canRenew: false, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'a coordinator waits for the Overlord, hard included; an unmeasured Overlord waits too': () => {
      expect(m.renewalPermit({ ...base, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, overlord: 'unmeasured' })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, overlord: 'active' })).toEqual({ feed: true, cls: 'hard' });
    },
    'a session that is not a coordinator never waits for the Overlord': () => {
      expect(m.renewalPermit({ ...base, isCoordinator: false, overlord: 'draining' })).toEqual({ feed: true, cls: 'hard' });
    },
    'a soft trigger takes the soft answer: its wait, or a start': () => {
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: SOFT_WAIT })).toEqual({ feed: false, waitFor: 'no-break' });
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: { start: false, waitFor: 'unmeasured' } })).toEqual({ feed: false, waitFor: 'unmeasured' });
      expect(m.renewalPermit({ ...base, cls: 'soft', soft: SOFT_START })).toEqual({ feed: true, cls: 'soft' });
    },
    'a hold-off that stands holds a hard trigger too, after the host and before the Overlord (review 2149 F1)': () => {
      expect(m.renewalPermit({ ...base, holdOff: true })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, cls: 'soft', soft: SOFT_START })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, overlord: 'draining' })).toEqual({ feed: false, waitFor: 'hold-off' });
      expect(m.renewalPermit({ ...base, holdOff: true, canRenew: false })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'a coordinator whose role no longer reads as one waits, before the hold-off (review 2149 F12)': () => {
      expect(m.renewalPermit({ ...base, roleChanged: true })).toEqual({ feed: false, waitFor: 'role-changed' });
      expect(m.renewalPermit({ ...base, roleChanged: true, holdOff: true })).toEqual({ feed: false, waitFor: 'role-changed' });
      expect(m.renewalPermit({ ...base, roleChanged: true, canRenew: false })).toEqual({ feed: false, waitFor: 'capability-missing' });
    },
    'holdOffStands: a hold-off stands until the generation\'s age reaches its end': () => {
      expect(m.holdOffStands({ generationAgeObservedMs: 9, holdOffUntilObservedMs: 10 })).toBe(true);
      expect(m.holdOffStands({ generationAgeObservedMs: 10, holdOffUntilObservedMs: 10 })).toBe(false);
      expect(m.holdOffStands({ generationAgeObservedMs: 0, holdOffUntilObservedMs: null })).toBe(false);
    },
    'the Overlord wait comes before the soft answer': () => {
      expect(m.renewalPermit({ ...base, cls: 'soft', overlord: 'carded', soft: SOFT_START })).toEqual({ feed: false, waitFor: 'overlord-first' });
      expect(m.renewalPermit({ ...base, cls: 'soft', overlord: 'carded', soft: SOFT_WAIT })).toEqual({ feed: false, waitFor: 'overlord-first' });
    },
  };
}

// ------------------------------------------------------------------------------------------------------------- renewalFeed

const T0 = 1_000_000;
const feed = (m: FeedModule, over: Partial<Parameters<FeedModule['renewalFeed']>[0]>) => m.renewalFeed({
  state: 'active', deadlineAt: null, now: T0, due: null, drained: false, handoverAt: null, renudged: false, unansweredClaimAt: null,
  disarmed: false, ...over,
});

export function feedCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'active: a permitted due is fed; nothing else is': () => {
      expect(feed(m, { due: { cls: 'soft' } })).toEqual([{ kind: 'due', cls: 'soft' }]);
      expect(feed(m, { drained: true, handoverAt: T0 - 1 })).toEqual([]);
    },
    'degraded: only a hard due is fed': () => {
      expect(feed(m, { state: 'degraded', due: { cls: 'hard' } })).toEqual([{ kind: 'due', cls: 'hard' }]);
      expect(feed(m, { state: 'degraded', due: { cls: 'soft' } })).toEqual([]);
    },
    'a due is fed only from rest': () => {
      for (const s of GENERATION_STATES.filter((x) => x !== 'active' && x !== 'degraded')) {
        expect(feed(m, { state: s, due: { cls: 'hard' } }).some((e) => e.kind === 'due'), s).toBe(false);
      }
    },
    'draining: drained is fed when measured, then the deadline when it has passed': () => {
      expect(feed(m, { state: 'draining', deadlineAt: T0 + 1, drained: true })).toEqual([{ kind: 'drained' }]);
      expect(feed(m, { state: 'draining', deadlineAt: T0 + 1, drained: false })).toEqual([]);
      // Drained is measured now: at or after the deadline it is too late, and the deadline is fed alone.
      expect(feed(m, { state: 'draining', deadlineAt: T0, drained: true })).toEqual([{ kind: 'deadline' }]);
    },
    'checkpointed: a handover written before the deadline is fed before it (m6); one written at or after it is not': () => {
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 6, drained: true })).toEqual([{ kind: 'handover' }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 5, drained: true })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, handoverAt: T0 - 1, drained: true })).toEqual([{ kind: 'handover' }]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, drained: true })).toEqual([]);
    },
    'checkpointed: a note written while the session is not drained (the turn the ask started) waits; the deadline still clears (wave 357, H)': () => {
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 + 5, handoverAt: T0 - 1, drained: false })).toEqual([]);
      expect(feed(m, { state: 'checkpointed', deadlineAt: T0 - 5, handoverAt: T0 - 6, drained: false })).toEqual([{ kind: 'deadline' }]);
    },
    'carded: nudge-due once its nudge point (the deadline less the lane period) has passed, never twice': () => {
      const deadlineAt = T0 + RENEWAL_LANE_PERIOD_MS;
      expect(feed(m, { state: 'carded', deadlineAt })).toEqual([{ kind: 'nudge-due' }]);
      expect(feed(m, { state: 'carded', deadlineAt: deadlineAt + 1 })).toEqual([]);
      expect(feed(m, { state: 'carded', deadlineAt, renudged: true })).toEqual([]);
      // At or after the deadline no nudge is fed: the card is not asked of a generation that degrades now (review 2149 F15).
      expect(feed(m, { state: 'carded', deadlineAt: T0 })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'carded', deadlineAt: T0 + 1 })).toEqual([{ kind: 'nudge-due' }]);
      expect(m.nudgeAtOf(deadlineAt)).toBe(T0);
    },
    'clearing: a try claimed and never answered is fed as after the first half at the deadline, before it (review 2149 F6)': () => {
      expect(feed(m, { state: 'clearing', deadlineAt: T0, unansweredClaimAt: T0 - 50 })).toEqual([{ kind: 'host-failed', afterEnd: true }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0 + 1, unansweredClaimAt: T0 - 50 })).toEqual([]);
      expect(feed(m, { state: 'carded', deadlineAt: T0 + RENEWAL_LANE_PERIOD_MS + 1, unansweredClaimAt: T0 - 50 })).toEqual([]);
    },
    'wave 356: at the clearing deadline, a process that ran a lane period before the episode began is fed host-kept, after every answer and before the deadline': () => {
      const ep = T0 - 90_000;
      const asleepNever = { kind: 'measured', value: null } as const;
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: ep - RENEWAL_LANE_PERIOD_MS, episodeFrom: ep, hibernatedAt: asleepNever }))
        .toEqual([{ kind: 'host-kept' }, { kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, unansweredClaimAt: T0 - 50, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever }))
        .toEqual([{ kind: 'host-failed', afterEnd: true }, { kind: 'host-kept' }, { kind: 'deadline' }]);
      // Not before the deadline, never in another state, and never on a process a lane period young, unmeasured or unread.
      expect(feed(m, { state: 'clearing', deadlineAt: T0 + 1, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([]);
      for (const s of GENERATION_STATES.filter((x) => x !== 'clearing')) {
        expect(feed(m, { state: s, deadlineAt: T0, processStartedAt: ep - 3_600_000, episodeFrom: ep, hibernatedAt: asleepNever }).some((e) => e.kind === 'host-kept'), s).toBe(false);
      }
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: ep - RENEWAL_LANE_PERIOD_MS + 1, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: null, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, episodeFrom: ep, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: 1, hibernatedAt: asleepNever })).toEqual([{ kind: 'deadline' }]);
    },
    'wave 356 fix round 1 (F1): a hibernated marker from the episode means ccd stopped the roll part-way, so a kept process is not fed host-kept': () => {
      const ep = T0 - 90_000;
      const old = ep - 3_600_000;
      const at = (value: number | null) => ({ kind: 'measured', value }) as const;
      // A marker written in the episode (or within the clock margin before it): the roll began, so the item is raised.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep + 20_000) })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep) })).toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep - RENEWAL_LANE_PERIOD_MS) })).toEqual([{ kind: 'deadline' }]);
      // An unmeasured marker proves nothing, as an unmeasured process start does; an unread one (absent) feeds nothing either.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: { kind: 'unmeasured', why: 'no registry row' } }))
        .toEqual([{ kind: 'deadline' }]);
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep })).toEqual([{ kind: 'deadline' }]);
      // Control: a marker from before the episode (beyond the margin) is an earlier sleep, and the kept process is fed host-kept.
      expect(feed(m, { state: 'clearing', deadlineAt: T0, processStartedAt: old, episodeFrom: ep, hibernatedAt: at(ep - RENEWAL_LANE_PERIOD_MS - 1) }))
        .toEqual([{ kind: 'host-kept' }, { kind: 'deadline' }]);
    },
    'wave 356: a late proof plans the settle with its proof in words, and nothing else does': () => {
      const proof = { kind: 'late-proof', readAt: Date.UTC(2026, 11, 8, 18, 55, 32), passedAt: Date.UTC(2026, 11, 8, 18, 56, 10) } as const;
      expect(m.actsOfStep(['settle-item'], 'degraded', proof)).toEqual([{ kind: 'settle-item',
        why: 'The server proved the session itself after the renewal degraded: its conversation read its current card by 2026-12-08T18:55:32.000Z and passed a start round at 2026-12-08T18:56:10.000Z, so it is working again.' }]);
      expect(m.actsOfStep(['settle-item'], 'degraded', { kind: 'deadline' })).toEqual([]);
    },
    'wave 356: itemsToSettle takes the stay\'s degraded items still open, and no other': () => {
      const p = m.renewalItemPrefix('s-a', 3);
      const it = (title: string, state: ItemState) => ({ title, state, raisedAt: T0, closedAt: null });
      const items = [it(`${p}: x`, 'open'), it(`${p}: y`, 'checking'), it(`${p}: z`, 'done'), it(`${p}: w`, 'dismissed'),
        it(`${p}: v`, 'withdrawn'), it(`${m.renewalItemPrefix('s-a', 3, 'unit')}: u`, 'open'), it(`${m.renewalItemPrefix('s-a', 4)}: t`, 'open'),
        // Wave 363: a degrade that followed exit 6 is a degrade's item, but a late proof leaves it open as it leaves exit 6's own.
        it(`${m.renewalItemHead('s-a', 3, { about: 'kill-failed' })}: s`, 'open')];
      expect(m.itemsToSettle(items, p)).toEqual([items[0]]);
    },
    'a disarmed live walk is fed disarmed alone in every renewing state, and nothing at rest (review 2149 F13)': () => {
      for (const s of GENERATION_STATES) {
        const renewing = ['draining', 'checkpointed', 'clearing', 'carded', 'probing'].includes(s);
        expect(feed(m, { state: s, deadlineAt: renewing ? T0 : null, drained: true, disarmed: true, due: { cls: 'hard' } }), s)
          .toEqual(renewing ? [{ kind: 'disarmed' }] : s === 'active' || s === 'degraded' ? [{ kind: 'due', cls: 'hard' }] : []);
      }
    },
    'every state with a deadline gets one when it has passed, and only then': () => {
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(feed(m, { state: s, deadlineAt: T0 }).at(-1), s).toEqual({ kind: 'deadline' });
        expect(feed(m, { state: s, deadlineAt: T0 + 1 }).some((e) => e.kind === 'deadline'), s).toBe(false);
      }
    },
    'a handover counts for the walk only when written since checkpointed began, and for a seal only from the walk\'s stored entry': () => {
      expect(m.handoverSince(T0, T0)).toBe(T0);
      expect(m.handoverSince(T0 - 1, T0)).toBeNull();
      expect(m.handoverSince(null, T0)).toBeNull();
      // Wave 358: the seal's window opens at the walk's stored entry into checkpointed, a note at the entry itself included, and
      // it has no end, so a late deadline beat never drops a note of this walk.
      expect(m.handoverInRenewal(T0, { kind: 'entry', at: T0 })).toBe(true);
      expect(m.handoverInRenewal(T0 - 1, { kind: 'entry', at: T0 })).toBe(false);
      expect(m.handoverInRenewal(T0 + 3_600_000, { kind: 'entry', at: T0 })).toBe(true);
      // With no stored entry, wave 357 fix round 1's episode form (F2): the window opens after the newest earlier episode.
      expect(m.handoverInRenewal(T0 + 1, { kind: 'episode', earlier: T0 })).toBe(true);
      expect(m.handoverInRenewal(T0, { kind: 'episode', earlier: T0 })).toBe(false);
      expect(m.handoverInRenewal(T0 - 3_600_000, { kind: 'episode', earlier: null })).toBe(true);
    },
    'beforeDeadline: strictly before, and a state with no deadline takes every fact': () => {
      expect(m.beforeDeadline(T0 - 1, T0)).toBe(true);
      expect(m.beforeDeadline(T0, T0)).toBe(false);
      expect(m.beforeDeadline(T0 + 1, null)).toBe(true);
    },
  };
}

// --------------------------------------------------------------------------------------------- renewAnswerEvent / renewOwed

const ANSWERS: Record<RenewKind, RenewResult> = {
  started: { kind: 'started' }, refused: { kind: 'refused', reason: 'busy' }, 'kill-failed': { kind: 'kill-failed' },
  'capability-missing': { kind: 'capability-missing' }, 'wake-failed': { kind: 'wake-failed' },
  'wake-unrestored': { kind: 'wake-unrestored' }, unproven: { kind: 'unproven' }, unreachable: { kind: 'unreachable', detail: 'x' },
};

export function answerCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'each renew answer lands on its side of the receipt\'s first half; unknown and unproven count as after it': () => {
      expect(Object.fromEntries(Object.entries(ANSWERS).map(([k, r]) => [k, m.renewAnswerEvent(r)]))).toEqual({
        started: { kind: 'host-ended' },
        refused: { kind: 'host-busy' }, 'kill-failed': { kind: 'host-failed', afterEnd: false },
        'capability-missing': { kind: 'host-failed', afterEnd: false, cannot: true },
        'wake-failed': { kind: 'host-gave-up' }, 'wake-unrestored': { kind: 'host-failed', afterEnd: true },
        unproven: { kind: 'host-failed', afterEnd: true }, unreachable: { kind: 'host-failed', afterEnd: true },
      });
      // #5670 (slice restart-when-idle): ccd's `busy`, whatever its detail, and its `marker` over a working turn wait for the session to
      // be idle. Every other word it refuses with is one answer, and only a host that cannot renew at all is told apart from it. ccd's
      // own list of words is run through the machine and the store in `continuity-owed-check.test.ts`.
      for (const r of [{ reason: 'busy' }, { reason: 'busy', cause: 'mid-turn' }, { reason: 'busy', cause: 'unrecognised' }, { reason: 'marker', cause: 'working' }]) {
        expect(m.renewAnswerEvent({ kind: 'refused', ...r }), JSON.stringify(r)).toEqual({ kind: 'host-busy' });
      }
      for (const r of [{ reason: 'held' }, { reason: 'opted-out' }, { reason: 'marker' }, { reason: 'marker', cause: 'failed' }, { reason: 'marker', cause: 'nothing-readable' },
        { reason: 'marker', cause: 'unrecognised' }, { reason: 'held', cause: 'working' }, { reason: 'a-later-word' }]) {
        expect(m.renewAnswerEvent({ kind: 'refused', ...r }), JSON.stringify(r)).toEqual({ kind: 'host-failed', afterEnd: false });
      }
    },
    '#5670: the live check a step says the Overlord owes: begun by an end or a call that may have ended it, taken back only over an unclear answer with the old process alive': () => {
      const calls = (...answers: (string | null)[]) => ({ ok: true as const, calls: answers.map((answer, i) => ({ try: i + 1, answer })) }) as unknown as NonNullable<Parameters<FeedModule['liveCheckDebt']>[4]>;
      const lost = { ok: false, detail: 'd' } as unknown as NonNullable<Parameters<FeedModule['liveCheckDebt']>[4]>;
      // Outside clearing no call was made, so only the step's own word begins one.
      expect([m.liveCheckDebt('draining', 'active', false, true, null), m.liveCheckDebt('clearing', 'clearing', true, false, null), m.liveCheckDebt('probing', 'active', true, true, calls('unreachable'))]).toEqual([null, 'begins', 'begins']);
      const over = (kept: boolean, ended: boolean, c: ReturnType<typeof calls>, next: GenerationState = 'active') => m.liveCheckDebt('clearing', next, ended, kept, c);
      for (const kept of [false, true]) {
        // No call, a definite refusal: nothing was ended. No answer yet, an end, the old conversation put back, a word not known, calls
        // that do not read: owed, and no process found alive takes it back.
        for (const c of [calls(), calls('refused'), calls('refused', 'kill-failed', 'capability-missing')]) expect([null, 'taken-back'], JSON.stringify([kept, c])).toContain(over(kept, false, c));
        for (const c of [calls(null), calls('started'), calls('wake-failed'), calls('wake-unrestored'), calls('unproven'), calls('a-later-word'), calls('unreachable', null), calls('unreachable', 'started'), lost]) {
          expect(over(kept, false, c), JSON.stringify([kept, c])).toBe('begins');
        }
      }
      for (const c of [calls('unreachable'), calls('refused', 'unreachable'), calls('unreachable', 'unreachable')]) {
        expect([over(false, false, c), over(true, false, c), over(true, false, c, 'clearing'), over(true, false, c, 'degraded')], JSON.stringify(c)).toEqual(['begins', 'taken-back', null, 'taken-back']);
      }
      expect([over(true, false, calls()), over(false, false, calls('refused')), over(false, true, calls('refused'))]).toEqual([null, null, 'begins']);
    },
    'a clearing generation owes its current try once, and nothing outside clearing': () => {
      expect(m.renewOwed('clearing', 1, [])).toBe(1);
      expect(m.renewOwed('clearing', 1, [1])).toBeNull();
      expect(m.renewOwed('clearing', 2, [1])).toBe(2);
      expect(m.renewOwed('clearing', 0, [])).toBeNull();
      for (const s of GENERATION_STATES.filter((x) => x !== 'clearing')) expect(m.renewOwed(s, 1, []), s).toBeNull();
    },
    'a step\'s acts: the checkpoint, the ask, the nudge, the hold-off and the item; never a renew, a hold or a mint': () => {
      expect(m.actsOfStep(['hold-deliveries', 'release-deliveries', 'start-probes', 'mint-next', 'end-this', 'renew'], 'clearing', { kind: 'deadline' })).toEqual([]);
      expect(m.actsOfStep(['release-deliveries', 'resume-work'], 'probing', { kind: 'probes', passed: true })).toEqual([{ kind: 'resume-work' }]);
      expect(m.actsOfStep(['assemble-checkpoint', 'ask-handover'], 'draining', { kind: 'drained' }))
        .toEqual([{ kind: 'assemble-checkpoint' }, { kind: 'ask-handover' }]);
      expect(m.actsOfStep(['release-deliveries', 'set-hold-off'], 'clearing', { kind: 'host-failed', afterEnd: false })).toEqual([{ kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['renudge-card', 'start-probes'], 'probing', { kind: 'probes', passed: false })).toEqual([{ kind: 'renudge-card' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'carded', { kind: 'deadline' }))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('carded', { kind: 'deadline' }) }, { kind: 'set-hold-off' }]);
    },
    'every step into degraded sets the hold-off too; the item follows the renewal\'s last answer (review 2149 F1, F5)': () => {
      const refused = { kind: 'host-failed', afterEnd: false } as const;
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', refused))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', refused) }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', { kind: 'host-gave-up' }))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', { kind: 'host-gave-up' }) }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', { kind: 'deadline' }, 'unproven'))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', { kind: 'deadline' }), about: 'unproven' }, { kind: 'set-hold-off' }]);
      expect(m.actsOfStep(['release-deliveries', 'set-hold-off'], 'draining', { kind: 'deadline' })).toEqual([{ kind: 'set-hold-off' }]);
      // Wave 361: a refusal before the call degrades with its own words, which step refused and its detail.
      const lasting = { kind: 'refused-before-call', lasting: true, why: 'the set write was refused: route exited 2' } as const;
      expect(m.degradeWhy('clearing', lasting)).toBe('the set write was refused: route exited 2');
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', lasting))
        .toEqual([{ kind: 'raise-item', why: 'the set write was refused: route exited 2', refused: true }, { kind: 'set-hold-off' }]);
      // Review 5778 F3: only a refusal before the call marks its item `refused`, so only it reads the refusal how lines.
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'probing', { kind: 'probes', passed: false } as const))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('probing', { kind: 'probes', passed: false } as const) }, { kind: 'set-hold-off' }]);
      // Review 5795 N3: and only a lasting one. Since #5670 a passing refusal degrades nothing, so this step is a constructed one.
      const passing = { kind: 'refused-before-call', lasting: false, why: 'the limits could not be read' } as const;
      expect(m.actsOfStep(['release-deliveries', 'raise-item'], 'clearing', passing))
        .toEqual([{ kind: 'raise-item', why: 'the limits could not be read' }, { kind: 'set-hold-off' }]);
    },
    'exit 6 raises its own item wherever its answer left the generation, the failed stay it is put back to included (#5670); no other answer does (review 2149 F4, review 5795 N1), by every state (R3-5)': () => {
      const kill = ANSWERS['kill-failed']!;
      const raise = { kind: 'raise-item', why: 'ccd could not end its conversation', about: 'kill-failed' };
      for (const [k, r] of Object.entries(ANSWERS)) {
        for (const s of GENERATION_STATES) {
          if (k !== 'kill-failed') { expect(m.answerActs(r, { kind: 'fed', next: s }), `${k} ${s}`).toEqual([]); continue; }
          const after = s === 'degraded' ? 'still-failed' : s === 'active' ? 'active' : s === 'clearing' ? 'retry' : 'unread';
          expect(m.answerActs(kill, { kind: 'fed', next: s }), String(s)).toEqual([{ ...raise, after }]);
          // Review 5833 F5: a generation that moved on says it degraded only when it holds `degraded` now.
          expect(m.answerActs(kill, { kind: 'moved', now: s }), `moved ${s}`).toEqual([{ ...raise, after: s === 'degraded' ? 'degraded' : 'unread' }]);
        }
      }
      expect(m.answerActs(kill, { kind: 'moved', now: 'gone' })).toEqual([{ ...raise, after: 'unread' }]);
      expect(m.answerActs(kill, { kind: 'unfed' })).toEqual([{ ...raise, after: 'unread' }]);
      // #5670: exit 6 degrades nothing by itself. A degrade that follows it later (the clearing deadline, after a try that may have
      // ended the conversation) names its own cause and keeps the answer it followed, so its item says the unit was stopped too.
      const deadline = { kind: 'deadline' } as const;
      expect(m.actsOfStep(['raise-item', 'set-hold-off'], 'clearing', deadline, 'kill-failed'))
        .toEqual([{ kind: 'raise-item', why: m.degradeWhy('clearing', deadline), about: 'kill-failed' }, { kind: 'set-hold-off' }]);
    },
    'an item\'s words by its act (review 5795 N1 to N3): exit 6\'s item that did not degrade never says degraded; the standing raise and a lasting refusal read their own how lines': () => {
      const o = m.RENEWAL_ITEM_HOME.overlord!;
      const c = m.RENEWAL_ITEM_HOME.coordinator!;
      const kill = { kind: 'raise-item', why: 'w', about: 'kill-failed' } as const;
      for (const after of ['active', 'still-failed', 'retry', 'degraded', 'unread'] as const) {
        for (const home of [o, c]) {
          const w = m.itemWordsOf({ ...kill, after }, home);
          // The two arms that met a degrade say so as a fact; none carries the role's degraded sentence, which the degrade's own item does.
          expect(w.stands, after).not.toMatch(after === 'degraded' || after === 'still-failed' ? /chat rung/ : /degraded|chat rung/);
          expect(w.stands, after).toBe(`${m.itemStandsWords('kill-failed')} ${home.killed.after[after]}`);
          expect(w.how, after).toEqual(home.killed.how);
        }
        // Review 6733 F2: a coordinator's says nothing a degrade's how lines say: no degrades in a row, no notice, no closing by the server.
        const said = m.itemWordsOf({ ...kill, after }, c);
        expect(said.how.join(' '), after).not.toMatch(/degrad|was told|closes this item itself|Overlord/);
        expect(said.stands, after).not.toMatch(/Overlord/);
        expect(said.how, after).toEqual(['Open the session and check that it is working.', 'A later renewal does not close this item: tick it once you have checked.']);
      }
      expect(c.killed.after).toEqual({
        active: 'The server stepped the session back to active on its current conversation; whether it works is not measured.',
        'still-failed': 'This renewal changed nothing else: the session is still degraded from an earlier renewal.',
        retry: o.killed.after.retry, degraded: o.killed.after.degraded, unread: o.killed.after.unread,
      });
      // Review 5813: each says only what the server measured when it is raised: the step (R3-6), another try and no outcome (R3-2).
      expect(o.killed!.after.active).toMatch(/stepped the Overlord back to active/);
      expect(o.killed!.after.active).not.toMatch(/back at work/);
      expect(o.killed!.after.retry).toMatch(/goes on to another try/);
      expect(o.killed!.after.retry).not.toMatch(/is tried again/);
      // Review 5833 F6: no promise of a later item, which an item already open, or no programme, can stand in for.
      expect(o.killed!.after.retry).not.toMatch(/separate item/);
      expect(o.killed!.after.degraded).toMatch(/had already degraded when ccd answered/);
      // #5670: put back in the failed stay it left: this renewal failed nothing new, and it says nothing of verification.
      expect(o.killed!.after['still-failed']).toMatch(/still degraded from an earlier renewal/);
      for (const words of Object.values(o.killed!.after)) expect(words).not.toMatch(/verif/i);
      // A degrade's exit-6 item, and every other item, is a degrade's: the role's sentence follows the session's.
      expect(m.itemWordsOf(kill, o)).toEqual({ stands: `${m.itemStandsWords('kill-failed')} ${o.degraded}`, how: o.how });
      expect(m.itemWordsOf({ kind: 'raise-item', why: 'w' }, o)).toEqual({ stands: o.degraded, how: o.how });
      expect(m.itemWordsOf({ kind: 'raise-item', why: 'w', refused: true }, o).how).toEqual(o.refusedHow);
      expect(m.itemWordsOf({ kind: 'raise-item', why: 'w', standing: true }, o)).toEqual({ stands: o.degraded, how: o.standingHow });
      expect(o.standingHow!.join(' ')).toMatch(/reason was not recorded/);
      expect(o.standingHow!.join(' ')).toMatch(/starts at once unless a hold-off is current/);
      expect(o.standingHow!.join(' ')).not.toMatch(/Read the reason above/);
      // The coordinator reads its own lines for all three.
      for (const x of [{ refused: true }, { standing: true }, {}] as const) {
        expect(m.itemWordsOf({ kind: 'raise-item', why: 'w', ...x }, c), JSON.stringify(x)).toEqual({ stands: m.itemStandsWords(undefined), how: c.how });
      }
    },
    'a degraded generation re-plans its item on every pass while none stands on its programme; no other state does (review 2149 F3)': () => {
      for (const s of GENERATION_STATES) {
        expect(m.standingActs(s, 'none'), s).toEqual(s === 'degraded' ? [{ kind: 'raise-item', why: expect.any(String), standing: true }] : []);
      }
      expect(m.standingActs('degraded', 'stands')).toEqual([]);
      expect(m.standingActs('degraded', 'no-programme')).toEqual([]);
      expect(m.renewalItemPrefix('a', 2)).toBe('Renewal of a (generation 2) degraded');
      expect(m.renewalItemPrefix('a', 2, 'unit')).toBe('Renewal of a (generation 2) stopped its unit');
    },
    'wave 363 (review 5813 R3-1, R3-2): an item\'s title by its kind: a degrade under the degraded head, after exit 6 with its tail; exit 6\'s own item under its own; neither prefix starts the other': () => {
      const deg = m.renewalItemPrefix('a', 2);
      const unit = m.renewalItemPrefix('a', 2, 'unit');
      expect(m.renewalItemKindOf({})).toBe('degrade');
      for (const after of ['active', 'still-failed', 'retry', 'unread'] as const) expect(m.renewalItemKindOf({ after }), after).toBe('unit');
      expect(m.renewalItemHead('a', 2, {})).toBe(deg);
      expect(m.renewalItemHead('a', 2, { about: 'unproven' })).toBe(deg);
      expect(m.renewalItemHead('a', 2, { about: 'kill-failed' })).toBe(`${deg}${m.UNIT_STOPPED_TAIL}`);
      for (const after of ['active', 'retry', 'unread'] as const) expect(m.renewalItemHead('a', 2, { about: 'kill-failed', after }), after).toBe(unit);
      expect(unit.startsWith(deg) || deg.startsWith(unit)).toBe(false);
      expect(`${deg}${m.UNIT_STOPPED_TAIL}`.startsWith(unit)).toBe(false);
      // Both kinds read back their generation, the coordinator's binding move (D-9495) included.
      expect(m.renewalItemGenerationOf('a', `${m.renewalItemHead('a', 2, { about: 'kill-failed' })}: w`)).toBe(2);
      expect(m.renewalItemGenerationOf('a', `${unit}: w`)).toBe(2);
    },
    'an item raised in this stay stands in every state; one of an earlier stay while it waits, or once closed in this stay (wave 352)': () => {
      const p = m.renewalItemPrefix('a', 2);
      const waits = (s: ItemState): boolean => OPEN_ITEM_STATES.includes(s);
      // A waiting item has no close time; a closed one (done, dismissed, withdrawn) was closed at `closedAt`.
      const item = (state: ItemState, raisedAt: number, closedAt: number, title = `${p}: why`) =>
        ({ title, state, raisedAt, closedAt: waits(state) ? null : closedAt });
      const STAY = 1_000;
      for (const s of ITEM_STATES) {
        // Raised in this stay, at its entry or after it: the item stands, whatever its state.
        expect(m.renewalItemStanding([item(s, STAY, STAY + 1)], p, STAY), `${s} at the entry`).toBe(true);
        expect(m.renewalItemStanding([item(s, STAY + 5, STAY + 6)], p, STAY), `${s} after it`).toBe(true);
        // Raised at the entry and closed by a wall clock that stepped back before the stay (review 5412 F7): its raise time
        // still makes it this stay's, so the close time is not the only clause that can hold it.
        expect(m.renewalItemStanding([item(s, STAY, STAY - 1)], p, STAY), `${s} at the entry, closed before it by the clock`).toBe(true);
        // Raised in an earlier stay and closed before this one began: it stands only while it still waits on the operator.
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY - 1)], p, STAY), `${s} earlier`).toBe(waits(s));
        // Raised in an earlier stay and closed during this one, at its entry or after it: the answer covers this stay (fix round 1, F1).
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY)], p, STAY), `${s} earlier, closed at the entry`).toBe(true);
        expect(m.renewalItemStanding([item(s, STAY - 10, STAY + 5)], p, STAY), `${s} earlier, closed in the stay`).toBe(true);
      }
      // No item, or only items of another generation, another session or the exit-6 item: none stands (review 2149 F3).
      expect(m.renewalItemStanding([], p, STAY)).toBe(false);
      expect(m.renewalItemStanding([item('done', STAY, STAY + 1, `${m.renewalItemPrefix('a', 3)}: why`)], p, STAY)).toBe(false);
      expect(m.renewalItemStanding([item('open', STAY, STAY, `${m.renewalItemPrefix('a', 2, 'unit')}: why`)], p, STAY)).toBe(false);
      // Wave 363 (review 5813 R3-1): a degrade that followed exit 6 is a degrade's item, so it stands for the degrade prefix.
      expect(m.renewalItemStanding([item('open', STAY, STAY, `${m.renewalItemHead('a', 2, { about: 'kill-failed' })}: why`)], p, STAY)).toBe(true);
      expect(m.renewalItemStanding([item('open', STAY, STAY, 'Something else')], p, STAY)).toBe(false);
    },
    'the item\'s words are true for each answer (review 2149 F5): asleep on 4, nothing proven on 5, the old conversation on 7': () => {
      expect(m.itemStandsWords('wake-failed')).toMatch(/sleep/);
      expect(m.itemStandsWords('wake-unrestored')).toMatch(/no conversation running/);
      expect(m.itemStandsWords('unproven')).toMatch(/old conversation/);
      expect(m.itemStandsWords('kill-failed')).toMatch(/unsupervised/);
      expect(m.itemStandsWords(undefined)).toMatch(/current conversation/);
      for (const a of ['wake-failed', 'wake-unrestored', 'unproven', 'unreachable', 'kill-failed']) expect(m.itemAboutOf(a), a).toBe(a);
      for (const a of ['started', 'refused', 'capability-missing', null]) expect(m.itemAboutOf(a), String(a)).toBeUndefined();
    },
    'the degraded item says why, by the state left and the event': () => {
      expect(m.degradeWhy('probing', { kind: 'probes', passed: false })).toMatch(/second probe round failed/);
      expect(m.degradeWhy('clearing', { kind: 'deadline' })).toMatch(/clearing deadline/);
      expect(m.degradeWhy('carded', { kind: 'deadline' })).toMatch(/card/);
      expect(m.degradeWhy('clearing', { kind: 'host-gave-up' })).toMatch(/could not wake/);
      expect(m.degradeWhy('carded', { kind: 'disarmed' })).toMatch(/switched off/);
    },
  };
}

// --------------------------------------------------------------------------------------------------------- renewalHoldsMail

export function holdsMailCases(m: FeedModule): Record<string, SuiteCase> {
  const peer = { fromId: 'lane-a-project-a', subject: 'hello' };
  const ask = { fromId: 'operator', subject: m.RENEWAL_HANDOVER_SUBJECT };
  return {
    'deliveries are held from draining to probing, and released at rest': () => {
      for (const s of GENERATION_STATES) {
        expect(m.renewalHoldsMail(s, peer), s).toBe(['draining', 'checkpointed', 'clearing', 'carded', 'probing'].includes(s));
      }
      expect(m.renewalHoldsMail(undefined, peer)).toBe(false);
    },
    'the handover ask passes the gate; the same subject from anyone else does not; an unread origin is held': () => {
      expect(m.renewalHoldsMail('checkpointed', ask)).toBe(false);
      expect(m.renewalHoldsMail('checkpointed', { fromId: 'coordinator', subject: m.RENEWAL_HANDOVER_SUBJECT })).toBe(true);
      expect(m.renewalHoldsMail('checkpointed', { fromId: 'operator', subject: 'stall-check' })).toBe(true);
      expect(m.renewalHoldsMail('checkpointed', null)).toBe(true);
    },
    'the handover ask passes only while the note is asked for: draining and checkpointed (review 2149 F10)': () => {
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(m.renewalHoldsMail(s, ask), s).toBe(s !== 'draining' && s !== 'checkpointed');
      }
    },
    'the probe notice passes only in probing, where its start round waits; the same subject from anyone else does not (wave 350)': () => {
      const notice = { fromId: 'operator', subject: m.SPOT_PROBE_SUBJECT };
      for (const s of ['draining', 'checkpointed', 'clearing', 'carded', 'probing'] as GenerationState[]) {
        expect(m.renewalHoldsMail(s, notice), s).toBe(s !== 'probing');
      }
      expect(m.renewalHoldsMail('probing', { fromId: 'lane-a-project-a', subject: m.SPOT_PROBE_SUBJECT })).toBe(true);
      expect(m.renewalHoldsMail('probing', ask)).toBe(true);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------- drainVerdict

const NOW = 50_000_000;
const ROW: HibernateRow = {
  id: 'lane-a-project-a', status: 'idle', archivedAt: null, bucket: 'idle', held: null, unmeasured: [], statusUnmeasured: false,
  dialogPending: false, background: null, subagents: null, stranded: null, swapBlocked: null, substrate: null,
};
const MARK: Extract<HibernateMark, { ok: true }> = { ok: true, state: 'done', bg: 0, crons: 0, turnAt: NOW - 2_000, stopAt: NOW - 1_000, restartAt: null };
const LIVE = (word = 'idle', mark: HibernateMark = MARK): HibernateLive => ({ kind: 'read', word: { ok: true, word }, mark });

export function drainCases(m: DrainModule): Record<string, SuiteCase> {
  return {
    'a finished turn of an idle pane is drained at once: no quiet window': () => {
      expect(m.drainVerdict(ROW, LIVE(), NOW)).toEqual({ held: false });
    },
    'the facts a renewal sets aside do not hold: a done badge, a programme hold': () => {
      expect(m.drainVerdict({ ...ROW, bucket: 'done', held: 'program:a wave:1/2' }, LIVE(), NOW)).toEqual({ held: false });
    },
    'the facts it keeps hold: a running turn, a menu, background work, subagents, scheduled work, an unfinished marker': () => {
      expect(m.drainVerdict(ROW, LIVE('busy'), NOW)).toEqual({ held: true, reason: 'live-word' });
      expect(m.drainVerdict({ ...ROW, dialogPending: true }, LIVE(), NOW)).toMatchObject({ held: true });
      expect(m.drainVerdict({ ...ROW, background: 'shell' } as unknown as HibernateRow, LIVE(), NOW)).toEqual({ held: true, reason: 'background' });
      expect(m.drainVerdict({ ...ROW, subagents: [{ id: 'x' }] } as unknown as HibernateRow, LIVE(), NOW)).toEqual({ held: true, reason: 'roster' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, crons: 1 }), NOW)).toEqual({ held: true, reason: 'scheduled' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, bg: 1 }), NOW)).toEqual({ held: true, reason: 'marker-background' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ...MARK, state: 'working' }), NOW)).toEqual({ held: true, reason: 'marker' });
    },
    'an unread live state and an unmeasured pane hold, never drain': () => {
      expect(m.drainVerdict(ROW, { kind: 'unread' }, NOW)).toEqual({ held: true, reason: 'unmeasured' });
      expect(m.drainVerdict(ROW, { kind: 'read', word: { ok: false, reason: 'unmeasured' }, mark: MARK }, NOW)).toEqual({ held: true, reason: 'unmeasured' });
      expect(m.drainVerdict(ROW, LIVE('idle', { ok: false, reason: 'unreadable' }), NOW)).toEqual({ held: true, reason: 'marker' });
    },
  };
}

// ----------------------------------------------------------------------------------------------------------- compactRefusal

export function compactCases(m: CompactModule): Record<string, SuiteCase> {
  return {
    'compact is refused while continuity and launch-profile are both live, with the reason; any other field passes': () => {
      const rows = (...on: string[]) => (lane: string): boolean => on.includes(lane);
      expect(m.compactRefusal('compact', rows('continuity', 'launch-profile'))).toBe(m.COMPACT_OWNED_DETAIL);
      for (const f of ['class', 'effort', 'subagent', 'workflow', 'browser']) expect(m.compactRefusal(f, rows('continuity', 'launch-profile')), f).toBeNull();
    },
    'one row in shadow, or both, and the doors write compact as before (review 2149 F11)': () => {
      const rows = (...on: string[]) => (lane: string): boolean => on.includes(lane);
      expect(m.compactRefusal('compact', rows('continuity'))).toBeNull();
      expect(m.compactRefusal('compact', rows('launch-profile'))).toBeNull();
      expect(m.compactRefusal('compact', rows())).toBeNull();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------- cardReadEventOf

/** A `carded` generation's card read as the lane feeds it, and as the probe door's `carded` window reads it (wave 351 F2; the
 *  mutant set is wave 354's, A6). */
export function cardReadEventCases(m: FeedModule): Record<string, SuiteCase> {
  return {
    'no read is no event': () => {
      expect(m.cardReadEventOf(null, T0)).toBeNull();
      expect(m.cardReadEventOf(null, null)).toBeNull();
    },
    'a read before the deadline is fed, matching only when it was of the current card': () => {
      expect(m.cardReadEventOf({ at: T0 - 1, current: true }, T0)).toEqual({ kind: 'card-read', hashMatches: true });
      expect(m.cardReadEventOf({ at: T0 - 1, current: false }, T0)).toEqual({ kind: 'card-read', hashMatches: false });
    },
    'a read at or after the deadline is not fed (m6), current or not': () => {
      for (const at of [T0, T0 + 1]) {
        expect(m.cardReadEventOf({ at, current: true }, T0), String(at)).toBeNull();
        expect(m.cardReadEventOf({ at, current: false }, T0), String(at)).toBeNull();
      }
    },
    'a state with no deadline takes every read': () => {
      expect(m.cardReadEventOf({ at: T0 + 1, current: true }, null)).toEqual({ kind: 'card-read', hashMatches: true });
      expect(m.cardReadEventOf({ at: T0 + 1, current: false }, null)).toEqual({ kind: 'card-read', hashMatches: false });
    },
  };
}

// ------------------------------------------------------------------------------------------------------ hibernatedReadingOf

/** The registry row's hibernated marker as the generations lane's gather reads it (wave 356 fix round 2, F1 and F2): measured
 *  only when the row's read of the marker was measured, so a roll ccd stopped part-way is never read as "no marker". */
export function hibernatedReadingCases(m: FeedModule): Record<string, SuiteCase> {
  const clean = { hibernatedAt: null, lifecycleUnmeasured: [] } as const;
  return {
    'no registry row is unmeasured': () => {
      expect(m.hibernatedReadingOf(undefined)).toEqual({ kind: 'unmeasured', why: 'no registry row' });
    },
    'a stop stamp that did not read is unmeasured, whatever time the row carries': () => {
      expect(m.hibernatedReadingOf({ ...clean, lifecycleUnmeasured: ['stopped'] })).toEqual({ kind: 'unmeasured', why: 'stop stamp unreadable' });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: ['started', 'stopped'] }).kind).toBe('unmeasured');
    },
    'a listed marker that did not read, with no stop stamp, is unmeasured, never "no marker" (F1)': () => {
      expect(m.hibernatedReadingOf({ ...clean, plainFieldUnreadable: true }))
        .toEqual({ kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: [], plainFieldUnreadable: true }).kind).toBe('unmeasured');
    },
    'a listed marker with a time is measured with that time': () => {
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: [] })).toEqual({ kind: 'measured', value: T0 });
      expect(m.hibernatedReadingOf({ hibernatedAt: T0, lifecycleUnmeasured: ['started'] })).toEqual({ kind: 'measured', value: T0 });
    },
    'no marker is a measured null': () => {
      expect(m.hibernatedReadingOf(clean)).toEqual({ kind: 'measured', value: null });
    },
  };
}

// ------------------------------------------------------------------------------------------- raiseDegraded's own re-check

const ACT_COORD = 'lane-a-project-a';

/** The act's re-check before it raises (fix round 1 of wave 352, F2): an item answered between the lane's plan and the act
 *  stands, and a process with no memo of the raise (a restart) asks the store. Each case runs the act on its own store, one
 *  programme whose work run the coordinator claims, and gives each run of the act a fresh memo, as a restarted server has. */
export function raiseActCases(m: ActsModule): Record<string, SuiteCase> {
  const STAY = 5_000;
  const KILL_DEGRADE: RenewalAct = { kind: 'raise-item', why: 'ccd could not end its conversation', about: 'kill-failed' };
  const target = { genId: 1, identity: ACT_COORD, sessionId: ACT_COORD, role: 'coordinator' as const, n: 1, startId: 1, cls: 'hard' as const, episode: STAY };
  const setUp = () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-raise-act-'), '.ccrc', 'coord.db')));
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ACT_COORD);
    // No live generation row: the act takes the target's episode as the stay.
    const mails: string[] = [];
    // `memo`: the acts' memo, kept across calls as the watcher keeps it (wave 396); a fresh one per call unless one is passed.
    // `over`: the target's fields a case changes (wave 399: a session that claims no programme).
    const logs: string[] = [];
    const actOf = (act: RenewalAct, now: number, episode = STAY, memo = new Set<string>(), over: Partial<typeof target> = {}) => m.runRenewalActs({
      coord: s, host: {} as SessionHost,
      mail: (to: string, subject: string) => { mails.push(`${to} ${subject}`); return true; }, now: () => now,
      log: (line: string) => { logs.push(line); }, memo }, [{ target: { ...target, episode, ...over }, act }]);
    // The per-stay rule's own path (D-9771: a plain degrade takes the streak's): a degrade after exit 6.
    const run = (now: number) => actOf(KILL_DEGRADE, now);
    const plain = (now: number, episode: number) => actOf({ kind: 'raise-item', why: 'its renewal did not complete' }, now, episode);
    const items = () => s.db.prepare('SELECT state FROM operator_items ORDER BY id').all();
    // An item of an earlier stay, still open, raised as the act raises them (review 5833 F1).
    const earlier = (title: string) => s.raiseItem({ program: 'prog-a', runId: null, raisedBy: ACT_COORD, kind: 'do', title, why: 'w', how: ['h'],
      options: null, neededBy: 'soon', soonLabel: 'renewal', secretSlot: null, operatorClass: 'O5' }, STAY - 100, 'ccrc');
    const titles = () => (s.db.prepare('SELECT title FROM operator_items ORDER BY id').all() as { title: string }[]).map((x) => x.title);
    const programmes = () => (s.db.prepare('SELECT program FROM operator_items ORDER BY id').all() as { program: string }[]).map((x) => x.program);
    // The coordinator's claim moves to another programme (a newer work run it claims), so the item programme is prog-b now.
    const claimMoves = () => {
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-b', 'Q', 2, 'active')");
      s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-b', 1, 2, 'project-a', 'working', ?, 2, 'work')").run(ACT_COORD);
    };
    return { s, run, actOf, plain, items, earlier, titles, programmes, claimMoves, mails, logs };
  };
  return {
    'with no item for the stay, the act raises one (control)': async () => {
      const f = setUp();
      expect((await f.run(STAY + 1)).raised).toBe(1);
      expect(f.items()).toEqual([{ state: 'open' }]);
    },
    'a raise planned before the stay\'s item was answered raises no second one, with no memo of the first': async () => {
      const f = setUp();
      await f.run(STAY + 1);
      const id = (f.s.db.prepare('SELECT id FROM operator_items').get() as { id: number }).id;
      expect(f.s.moveItem(id, 'dismiss', 'operator', {}, STAY + 2, { programmeHasOpenRun: false }).ok).toBe(true);
      expect((await f.run(STAY + 3)).raised).toBe(0);
      expect(f.items()).toEqual([{ state: 'dismissed' }]);
    },
    'a degrade after exit 6 is raised while an earlier stay\'s plain degrade item is still open, so exit 6 is reported (review 5833 F1)': async () => {
      const f = setUp();
      f.earlier(`Renewal of ${ACT_COORD} (generation 1) degraded: its renewal did not complete`);
      expect((await f.actOf(KILL_DEGRADE, STAY + 1)).raised).toBe(1);
      expect(f.titles()[1]).toBe(`Renewal of ${ACT_COORD} (generation 1) degraded with its unit stopped: ccd could not end its conversation`);
    },
    'an earlier stay\'s item that already says the unit stopped, still open, stands for a degrade after exit 6 (control)': async () => {
      const f = setUp();
      f.earlier(`Renewal of ${ACT_COORD} (generation 1) degraded with its unit stopped: ccd could not end its conversation`);
      expect((await f.actOf(KILL_DEGRADE, STAY + 1)).raised).toBe(0);
      expect(f.items()).toEqual([{ state: 'open' }]);
    },
    'D-9771: a plain degrade is told to the session once a generation, and reaches the operator only on its third stay in a row': async () => {
      const f = setUp();
      const notice = `${ACT_COORD} renewal degraded (generation 1)`;
      expect((await f.plain(STAY + 1, STAY)).raised).toBe(0);
      expect(f.mails).toEqual([notice]);
      // The same stay again (a standing re-plan, a restart): noted once, told once.
      expect((await f.plain(STAY + 2, STAY)).raised).toBe(0);
      // A second stay of the same generation: noted, not told again, and still short of the run.
      expect((await f.plain(STAY + 3, STAY + 100)).raised).toBe(0);
      expect(f.items()).toEqual([]);
      expect(f.mails).toEqual([notice]);
      // The third stay in a row raises the one item.
      expect((await f.plain(STAY + 4, STAY + 200)).raised).toBe(1);
      expect(f.items()).toEqual([{ state: 'open' }]);
      expect(f.mails).toEqual([notice]);
    },
    'D-9771: a run raises one item: a fourth stay, and a fifth after the item was dismissed, raise none': async () => {
      const f = setUp();
      for (let k = 0; k < 3; k++) await f.plain(STAY + 1 + k, STAY + 100 * k);
      expect(f.items()).toEqual([{ state: 'open' }]);
      expect((await f.plain(STAY + 10, STAY + 300)).raised).toBe(0);
      const id = (f.s.db.prepare('SELECT id FROM operator_items').get() as { id: number }).id;
      expect(f.s.moveItem(id, 'dismiss', 'operator', {}, STAY + 11, { programmeHasOpenRun: false }).ok).toBe(true);
      expect((await f.plain(STAY + 12, STAY + 400)).raised).toBe(0);
      expect(f.items()).toEqual([{ state: 'dismissed' }]);
    },
    'wave 396: the memo is keyed by the programme: a claim moved within the stay is raised on its new programme, as after a restart': async () => {
      const f = setUp();
      const memo = new Set<string>();
      expect((await f.actOf(KILL_DEGRADE, STAY + 1, STAY, memo)).raised).toBe(1);
      // The same programme again: the store check skips it, and the memo with it.
      expect((await f.actOf(KILL_DEGRADE, STAY + 2, STAY, memo)).raised).toBe(0);
      f.claimMoves();
      expect((await f.actOf(KILL_DEGRADE, STAY + 3, STAY, memo)).raised).toBe(1);
      expect(f.programmes()).toEqual(['prog-a', 'prog-b']);
      // A fresh memo (a restart) agrees: nothing more on either programme.
      expect((await f.actOf(KILL_DEGRADE, STAY + 4, STAY, new Set())).raised).toBe(0);
      expect((await f.actOf(KILL_DEGRADE, STAY + 5, STAY, memo)).raised).toBe(0);
    },
    'wave 396: the memo is keyed by the head: exit 6\'s own item and a degrade after exit 6 in one stay are each raised once': async () => {
      const f = setUp();
      const memo = new Set<string>();
      expect((await f.actOf({ kind: 'raise-item', why: 'ccd could not end its conversation', about: 'kill-failed', after: 'degraded' }, STAY + 1, STAY, memo)).raised).toBe(1);
      expect((await f.actOf(KILL_DEGRADE, STAY + 2, STAY, memo)).raised).toBe(1);
      expect(f.titles()).toEqual([`Renewal of ${ACT_COORD} (generation 1) stopped its unit: ccd could not end its conversation`,
        `Renewal of ${ACT_COORD} (generation 1) degraded with its unit stopped: ccd could not end its conversation`]);
    },
    'wave 399, arm 3: with no programme to raise on, the log line is printed once per generation and head, so exit 6\'s own line still prints after a degrade\'s': async () => {
      const f = setUp();
      const memo = new Set<string>();
      // A coordinator that claims no run: no programme can be read, so each act only logs.
      const none = { sessionId: 'session-b', identity: 'session-b' };
      const lines = () => f.logs.filter((l) => l.includes('claims no programme that could be read'));
      const exit6Own: RenewalAct = { kind: 'raise-item', why: 'ccd could not end its conversation', about: 'kill-failed', after: 'degraded' };
      expect((await f.actOf(KILL_DEGRADE, STAY + 1, STAY, memo, none)).raised).toBe(0);
      expect(lines()).toHaveLength(1);
      expect((await f.actOf(exit6Own, STAY + 2, STAY, memo, none)).raised).toBe(0);
      expect(lines()).toHaveLength(2);
      // Each head's line once a generation: asking either again prints nothing more, and nothing is raised.
      await f.actOf(KILL_DEGRADE, STAY + 3, STAY, memo, none);
      await f.actOf(exit6Own, STAY + 4, STAY, memo, none);
      expect(lines()).toHaveLength(2);
      expect(f.items()).toEqual([]);
    },
    'wave 396: the standing raise of a stay that followed exit 6 raises the degrade after exit 6\'s item beside an earlier stay\'s plain one (control: the act was ready)': async () => {
      const f = setUp();
      f.earlier(`Renewal of ${ACT_COORD} (generation 1) degraded: its renewal did not complete`);
      expect((await f.actOf({ kind: 'raise-item', why: 'its renewal did not complete', about: 'kill-failed', standing: true }, STAY + 1)).raised).toBe(1);
      expect(f.titles()[1]).toBe(`Renewal of ${ACT_COORD} (generation 1) degraded with its unit stopped: its renewal did not complete`);
      const [, raised] = f.s.db.prepare('SELECT why FROM operator_items ORDER BY id').all() as { why: string }[];
      expect(raised!.why).toContain('could not end the conversation (exit 6)');
    },
  };
}

/** Wave 356: the late proof's settle act, on a real store. */
export function settleActCases(m: ActsModule): Record<string, SuiteCase> {
  const N = 2;
  const target = { genId: 1, identity: ACT_COORD, sessionId: ACT_COORD, role: 'coordinator' as const, n: N, startId: 1, cls: null, episode: 5_000 };
  const WHY = 'proved late';
  const setUp = () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-settle-act-'), '.ccrc', 'coord.db')));
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ACT_COORD);
    const raise = (title: string) => s.raiseItem({ program: 'prog-a', runId: null, raisedBy: ACT_COORD, kind: 'do', title, why: 'w', how: ['h'],
      options: null, neededBy: 'soon', soonLabel: 'renewal', secretSlot: null, operatorClass: 'O5' }, 5_000, 'ccrc');
    const logs: string[] = [];
    const run = (role: 'coordinator' | 'overlord' = 'coordinator', quiet = false) => m.runRenewalActs({ coord: s, host: {} as SessionHost, mail: () => true,
      now: () => 9_000, log: (line: string) => { logs.push(line); }, memo: new Set() },
    [{ target: { ...target, role }, act: { kind: 'settle-item', why: WHY, ...(quiet ? { quiet: true as const } : {}) } }]);
    const rows = () => s.db.prepare('SELECT state FROM operator_items ORDER BY id').all();
    return { s, raise, run, rows, logs };
  };
  const DEGRADED = `Renewal of ${ACT_COORD} (generation ${N}) degraded: x`;
  const UNIT = `Renewal of ${ACT_COORD} (generation ${N}) stopped its unit: x`;
  return {
    'an open degraded item is settled by the server, once, with the proof as its note': async () => {
      const f = setUp();
      f.raise(DEGRADED);
      expect((await f.run()).settled).toBe(1);
      expect((await f.run()).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'done' }]);
      expect(f.s.db.prepare("SELECT act, actor, note FROM operator_item_events WHERE act = 'settle'").all()).toEqual([{ act: 'settle', actor: 'ccrc', note: WHY }]);
    },
    'an item the operator ticked is left checking': async () => {
      const f = setUp();
      const id = f.raise(DEGRADED);
      expect(f.s.moveItem(id, 'tick', 'operator', { answer: null }, 6_000, { programmeHasOpenRun: true }).ok).toBe(true);
      expect((await f.run()).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'checking' }]);
    },
    'exit 6\'s item and a degrade after exit 6 (wave 363) are left open; another generation\'s plain degrade item is settled (D-9771)': async () => {
      const f = setUp();
      f.raise(UNIT);
      f.raise(`Renewal of ${ACT_COORD} (generation ${N}) degraded with its unit stopped: x`);
      f.raise(`Renewal of ${ACT_COORD} (generation ${N - 1}) degraded: x`);
      f.raise(`Renewal of lane-b-project-a (generation ${N}) degraded: x`);
      expect((await f.run()).settled).toBe(1);
      expect(f.rows()).toEqual([{ state: 'open' }, { state: 'open' }, { state: 'done' }, { state: 'open' }]);
    },
    'D-9771: a quiet settle (a passed probe round) that finds nothing logs nothing': async () => {
      const f = setUp();
      expect((await f.run('coordinator', true)).settled).toBe(0);
      expect(f.logs.filter((l) => l.includes('holds no open item titled'))).toEqual([]);
    },
    'a role with no programme settles nothing': async () => {
      const f = setUp();
      f.raise(DEGRADED);
      expect((await f.run('overlord')).settled).toBe(0);
      expect(f.rows()).toEqual([{ state: 'open' }]);
    },
    'a settle that finds no open item says so, naming the programme and the prefix (fix round 1, m2)': async () => {
      const f = setUp();
      f.raise(UNIT);
      expect((await f.run()).settled).toBe(0);
      const said = f.logs.filter((l) => l.includes('holds no open item titled'));
      expect(said, f.logs.join('\n')).toHaveLength(1);
      expect(said[0]).toContain('programme prog-a');
      expect(said[0]).toContain(`"Renewal of ${ACT_COORD} (generation …`);
    },
  };
}

// ------------------------------------------------------------------------------------------- D-9771: a degrade's report

/** D-9771: the streak, the item's owing and standing, the standing re-plan's word, the settle's reach and the notice. */
export function degradeStreakCases(m: FeedModule): Record<string, SuiteCase> {
  const S = 'a';
  const item = (title: string, state: ItemState, raisedAt: number, closedAt: number | null = null) => ({ title, state, raisedAt, closedAt });
  const deg = (n: number): string => `${m.renewalItemPrefix(S, n)}: x`;
  return {
    'the streak counts the uncleared stays and the current one once, from the first noted': () => {
      const rows = [{ genId: 1, stayAt: 10, at: 100 }, { genId: 2, stayAt: 20, at: 200 }];
      expect(m.degradeStreakOf(rows, { genId: 2, stayAt: 20, at: 999 })).toEqual({ stays: 2, since: 100 });
      expect(m.degradeStreakOf(rows, { genId: 2, stayAt: 30, at: 300 })).toEqual({ stays: 3, since: 100 });
      expect(m.degradeStreakOf([], { genId: 3, stayAt: 5, at: 50 })).toEqual({ stays: 1, since: 50 });
      expect(m.degradeStayNoted(rows, 2, 20)).toBe(true);
      expect(m.degradeStayNoted(rows, 2, 21)).toBe(false);
      expect(m.degradeStayNoted(rows, 3, 20)).toBe(false);
    },
    'the item is owed at the role\'s raiseAfter and not before: three for a coordinator, one for the Overlord': () => {
      expect(m.DEGRADE_ITEM_AFTER).toBe(3);
      expect(m.RENEWAL_ITEM_HOME.coordinator!.raiseAfter).toBe(m.DEGRADE_ITEM_AFTER);
      expect(m.RENEWAL_ITEM_HOME.overlord!.raiseAfter).toBe(1);
      expect(m.degradeItemOwed(3, { stays: 2, since: 0 })).toBe(false);
      expect(m.degradeItemOwed(3, { stays: 3, since: 0 })).toBe(true);
      expect(m.degradeItemOwed(1, { stays: 1, since: 0 })).toBe(true);
    },
    'only a degrade that did not follow exit 6 takes the streak': () => {
      expect(m.degradeTakesStreak({})).toBe(true);
      expect(m.degradeTakesStreak({ about: 'unproven' })).toBe(true);
      expect(m.degradeTakesStreak({ about: 'kill-failed' })).toBe(false);
      expect(m.degradeTakesStreak({ about: 'kill-failed', after: 'active' })).toBe(false);
      expect(m.degradeTakesStreak({ after: 'retry' })).toBe(false);
    },
    'an item stands for the run: a degrade item open or checking, of any generation, or raised or closed since the run began': () => {
      const since = 1_000;
      expect(m.degradeItemStands([item(deg(1), 'open', 10)], S, since)).toBe(true);
      expect(m.degradeItemStands([item(deg(1), 'checking', 10)], S, since)).toBe(true);
      expect(m.degradeItemStands([item(deg(1), 'done', 10, 20)], S, since)).toBe(false);
      expect(m.degradeItemStands([item(deg(2), 'dismissed', 10, since)], S, since)).toBe(true);
      expect(m.degradeItemStands([item(deg(2), 'done', since, since + 1)], S, since)).toBe(true);
      expect(m.degradeItemStands([item(deg(2), 'done', since - 1, since - 1)], S, since)).toBe(false);
      // A degrade after exit 6 reports the degrade too; exit 6's own item, and another session's, never stand.
      expect(m.degradeItemStands([item(`${m.renewalItemPrefix(S, 1)}${m.UNIT_STOPPED_TAIL}: x`, 'open', 10)], S, since)).toBe(true);
      expect(m.degradeItemStands([item(`${m.renewalItemPrefix(S, 1, 'unit')}: x`, 'open', 10)], S, since)).toBe(false);
      expect(m.degradeItemStands([item(`${m.renewalItemPrefix('ab', 1)}: x`, 'open', 10)], S, since)).toBe(false);
    },
    'the standing re-plan: a stay not noted is owed its act; then the item only when owed, on a programme, with none standing': () => {
      const f = (noted: boolean, owed: boolean, program: boolean, stands: boolean) => m.degradedItemStanding({ noted, owed, program, stands });
      expect(f(false, false, false, false)).toBe('none');
      expect(f(false, true, true, true)).toBe('none');
      expect(f(true, false, true, false)).toBe('not-owed');
      expect(f(true, true, false, false)).toBe('no-programme');
      expect(f(true, true, true, true)).toBe('stands');
      expect(f(true, true, true, false)).toBe('none');
      expect(m.standingActs('degraded', 'not-owed')).toEqual([]);
    },
    'a proof settles the session\'s open degrade items of every generation; never exit 6\'s, a degrade after it, a checking one or another session\'s': () => {
      const items = [item(deg(1), 'open', 1), item(deg(2), 'open', 2), item(deg(2), 'checking', 3),
        item(`${m.renewalItemPrefix(S, 2, 'unit')}: x`, 'open', 4), item(`${m.renewalItemPrefix(S, 2)}${m.UNIT_STOPPED_TAIL}: x`, 'open', 5),
        item(`${m.renewalItemPrefix('b', 2)}: x`, 'open', 6)];
      expect(m.degradedItemsToSettle(items, S).map((i) => i.raisedAt).sort()).toEqual([1, 2]);
      expect(m.renewalSessionPrefix(S)).toBe('Renewal of a (generation ');
    },
    'the notice: its subject names the generation, and its body the reason and the role\'s ask': () => {
      expect(m.degradeNoticeSubject(4)).toBe('renewal degraded (generation 4)');
      expect(m.degradeNoticeBody('coordinator', 4, 'why')).toBe(`Your renewal degraded in generation 4: why. ${m.DEGRADED_NOTICE_ASK}`);
      expect(m.degradeNoticeBody('overlord', 4, 'why')).toBe(`Your renewal degraded in generation 4: why. ${m.OVERLORD_DEGRADED_NOTICE_ASK}`);
    },
    'a passed probe round plans the quiet settle, beside the carry-on line': () => {
      expect(m.actsOfStep(['release-deliveries', 'resume-work', 'settle-item', 'wake-if-work'], 'probing', { kind: 'probes', passed: true }))
        .toEqual([{ kind: 'resume-work' }, { kind: 'settle-item', why: m.RENEWED_PROOF_WORDS, quiet: true }]);
      // #5670: a session that ran and was not verified never failed, so its later check settles an earlier item in those words too.
      expect(m.actsOfStep(['settle-item'], 'active', { kind: 'late-proof', readAt: 1, passedAt: 2 }))
        .toEqual([{ kind: 'settle-item', why: m.RENEWED_PROOF_WORDS, quiet: true }]);
    },
    ...tailCases(m),
  };
}

// ------------------------------------------------------------------------- wave 396: the standing check knows the tail

/** Wave 396: the standing re-plan's deciders take the stay's tail (`degradeStayTailed`), so a degrade after exit 6 whose raise
 *  was lost is reported with exit 6's words (arm 1), and an earlier stay's plain item no longer hides it (arm 2). These cases
 *  run the deciders' composition, not the lane: `plan` composes the tail, the owing, the standing, the word and the act, which
 *  the lane's standing check (`generationsLane.ts#itemStandingOf`) passes since wave 399; the lane's own cases, end to end, are
 *  in `continuity-renewal-acts.test.ts` (`wave 396, arm 1` and `arm 2`, both roles). With `tail: 'absent'` it composes them as
 *  `main` does. */
function tailCases(m: FeedModule): Record<string, SuiteCase> {
  const S = 'a';
  const GEN = 7; const N = 1; const EPISODE = 1_000; const STAY = 2_000;
  const item = (title: string, state: ItemState, raisedAt: number, closedAt: number | null = null) => ({ title, state, raisedAt, closedAt });
  const plainTitle = `${m.renewalItemPrefix(S, N)}: its renewal did not complete`;
  const tailedTitle = `${m.renewalItemPrefix(S, N)}${m.UNIT_STOPPED_TAIL}: ccd could not end its conversation`;
  const unitTitle = `${m.renewalItemPrefix(S, N, 'unit')}: ccd could not end its conversation`;
  const kill = [{ answer: 'kill-failed' }];
  const read = (calls: readonly { answer: string | null }[] = kill, stays: readonly { genId: number; stayAt: number; at: number }[] = []) =>
    ({ episode: { ok: true as const, episode: EPISODE }, calls: { ok: true as const, calls }, stays, genId: GEN, stayAt: STAY });
  const NOTED = [{ genId: GEN, stayAt: STAY, at: STAY + 1 }];
  type Plan = { noted: boolean; raiseAfter: number; items: ReturnType<typeof item>[]; stays?: readonly { genId: number; stayAt: number; at: number }[];
    calls?: readonly { answer: string | null }[]; tail?: 'absent' };
  const plan = (p: Plan): readonly RenewalAct[] => {
    const stays = p.stays ?? (p.noted ? NOTED : []);
    // The lane passes `tailed` for the word `tailed` alone, and waits the pass on `unread` (wave 399), which no plan here reads.
    const tailed = p.tail === 'absent' ? undefined : m.degradeStayTailed(read(p.calls, stays)) === 'tailed';
    const streak = m.degradeStreakOf(stays, { genId: GEN, stayAt: STAY, at: STAY + 1 });
    const owed = m.degradeItemOwed(p.raiseAfter, streak, tailed);
    const stands = m.degradedStayItemStands(p.items, S, { n: N, stayAt: STAY, since: streak.since, ...(tailed === undefined ? {} : { tailed }) });
    return m.standingActs('degraded', m.degradedItemStanding({ noted: p.noted, owed, program: true, stands, ...(tailed === undefined ? {} : { tailed }) }));
  };
  const TAILED = [{ kind: 'raise-item', why: 'its renewal did not complete', about: 'kill-failed', standing: true }];
  const PLAIN = [{ kind: 'raise-item', why: 'its renewal did not complete', standing: true }];
  return {
    'wave 396, arm 1, the deciders\' composition (the lane\'s cases are its own): a degrade after exit 6 whose raise was lost, with no item: the deciders plan the tailed standing raise, owed at once, for either role': () => {
      for (const raiseAfter of [1, m.DEGRADE_ITEM_AFTER]) {
        // Lost by a crash before the note, or by a throwing raise after it.
        for (const noted of [false, true]) {
          expect(plan({ noted, raiseAfter, items: [] }), `raiseAfter ${raiseAfter}, noted ${noted}`).toEqual(TAILED);
        }
      }
      // What `main` composes: a plain raise without exit 6's words, or nothing for a coordinator short of its streak.
      expect(plan({ noted: false, raiseAfter: 1, items: [], tail: 'absent' })).toEqual(PLAIN);
      expect(plan({ noted: true, raiseAfter: m.DEGRADE_ITEM_AFTER, items: [], tail: 'absent' })).toEqual([]);
    },
    'wave 396, arm 2, the deciders\' composition (the lane\'s cases are its own): a degrade after exit 6 whose raise was lost while an earlier stay\'s plain degrade item stands: the deciders plan the tailed raise': () => {
      for (const state of ['open', 'checking'] as const) {
        const items = [item(plainTitle, state, STAY - 500)];
        for (const noted of [false, true]) expect(plan({ noted, raiseAfter: 1, items }), `${state}, noted ${noted}`).toEqual(TAILED);
        // `main` finds the plain item and plans nothing.
        expect(plan({ noted: true, raiseAfter: 1, items, tail: 'absent' }), state).toEqual([]);
      }
      // Another generation's degrade item of the session, open, does not hide it either.
      expect(plan({ noted: true, raiseAfter: 1, items: [item(`${m.renewalItemPrefix(S, N + 1)}: x`, 'open', STAY - 500)] })).toEqual(TAILED);
    },
    'wave 396: what stands for a tailed stay: its own tailed item, an earlier stay\'s still waiting, or any item of the generation raised in the stay': () => {
      const stands = (items: ReturnType<typeof item>[]): boolean => m.tailedItemStands(items, S, N, STAY);
      expect(stands([])).toBe(false);
      expect(stands([item(tailedTitle, 'open', STAY + 5)])).toBe(true);
      expect(stands([item(tailedTitle, 'dismissed', STAY + 5, STAY + 6)])).toBe(true);
      expect(stands([item(tailedTitle, 'open', STAY - 500)])).toBe(true);
      expect(stands([item(tailedTitle, 'done', STAY - 500, STAY - 10)])).toBe(false);
      // The step's own plain item, and exit 6's own item raised after the degrade (review 5833 F5), raised in the stay.
      expect(stands([item(plainTitle, 'open', STAY)])).toBe(true);
      expect(stands([item(unitTitle, 'open', STAY + 1)])).toBe(true);
      // An earlier stay's plain item (review 5833 F1) and exit 6's own item of an earlier stay (review 5813 R3-2) never do,
      // nor another generation's or another session's item raised in the stay.
      expect(stands([item(plainTitle, 'open', STAY - 1)])).toBe(false);
      expect(stands([item(unitTitle, 'open', STAY - 1)])).toBe(false);
      expect(stands([item(`${m.renewalItemPrefix(S, N + 1)}: x`, 'open', STAY + 1)])).toBe(false);
      expect(stands([item(`${m.renewalItemPrefix('ab', N)}: x`, 'open', STAY + 1)])).toBe(false);
      // The lane's question by the tail: a tailed stay asks this rule, any other the streak's.
      const open = [item(plainTitle, 'open', STAY - 500)];
      expect(m.degradedStayItemStands(open, S, { n: N, stayAt: STAY, since: 0, tailed: true })).toBe(false);
      expect(m.degradedStayItemStands(open, S, { n: N, stayAt: STAY, since: 0, tailed: false })).toBe(true);
      expect(m.degradedStayItemStands(open, S, { n: N, stayAt: STAY, since: 0 })).toBe(true);
    },
    'wave 396: a tailed stay an item already stands for plans nothing, and one not yet noted is re-planned plain, for its notice': () => {
      expect(plan({ noted: true, raiseAfter: 1, items: [item(tailedTitle, 'open', STAY + 5)] })).toEqual([]);
      expect(plan({ noted: true, raiseAfter: m.DEGRADE_ITEM_AFTER, items: [item(unitTitle, 'open', STAY + 1)] })).toEqual([]);
      // Not noted (its notice owed), with exit 6's own item raised in the stay: the plain re-plan, as `main` plans it, so a
      // coordinator short of its streak gets its notice and no second item.
      expect(plan({ noted: false, raiseAfter: m.DEGRADE_ITEM_AFTER, items: [item(unitTitle, 'open', STAY + 1)] })).toEqual(PLAIN);
      expect(m.degradedItemStanding({ noted: false, owed: true, program: true, stands: true, tailed: true })).toBe('none');
      expect(m.degradedItemStanding({ noted: false, owed: true, program: false, stands: false, tailed: true })).toBe('none-tailed');
      expect(m.degradedItemStanding({ noted: true, owed: true, program: false, stands: false, tailed: true })).toBe('no-programme');
      expect(m.degradedItemStanding({ noted: true, owed: false, program: true, stands: false, tailed: true })).toBe('not-owed');
      for (const s of GENERATION_STATES) expect(m.standingActs(s, 'none-tailed'), s).toEqual(s === 'degraded' ? TAILED : []);
    },
    'wave 396: the tail is the newest answered try of the newest renewal before the stay, with no noted stay of the generation between': () => {
      // Every read here succeeds, so the answer is `tailed` or `untailed`; the failed reads are asked by word below.
      const t = (calls: readonly { answer: string | null }[], stays: readonly { genId: number; stayAt: number; at: number }[] = []): boolean => {
        const tail = m.degradeStayTailed(read(calls, stays));
        expect(tail).not.toBe('unread');
        return tail === 'tailed';
      };
      expect(t(kill)).toBe(true);
      // A claim never answered after exit 6 keeps it (wave 363 F4); a later different answer ends it; an earlier one does not.
      expect(t([{ answer: 'kill-failed' }, { answer: null }])).toBe(true);
      expect(t([{ answer: 'kill-failed' }, { answer: 'unreachable' }])).toBe(false);
      expect(t([{ answer: 'unreachable' }, { answer: 'kill-failed' }])).toBe(true);
      expect(t([{ answer: 'wake-failed' }])).toBe(false);
      expect(t([{ answer: null }])).toBe(false);
      expect(t([])).toBe(false);
      // A stay of the generation noted between the episode and this stay: a later walk degraded again, after no answer of its own.
      expect(t(kill, [{ genId: GEN, stayAt: EPISODE + 10, at: EPISODE + 11 }])).toBe(false);
      // A stay at or before the episode, this stay itself, and another generation's stay leave it.
      expect(t(kill, [{ genId: GEN, stayAt: EPISODE - 10, at: EPISODE - 9 }])).toBe(true);
      expect(t(kill, [{ genId: GEN, stayAt: EPISODE, at: EPISODE + 1 }])).toBe(true);
      expect(t(kill, [{ genId: GEN, stayAt: STAY, at: STAY + 1 }])).toBe(true);
      expect(t(kill, [{ genId: GEN + 1, stayAt: EPISODE + 10, at: EPISODE + 11 }])).toBe(true);
      // A renewal that began in the millisecond the stay was written is the stay's own (the lane reads at or before it).
      const base = read();
      expect(m.degradeStayTailed({ ...base, episode: { ok: true, episode: STAY } })).toBe('tailed');
      // No renewal before the stay is no tail.
      expect(m.degradeStayTailed({ ...base, episode: { ok: true, episode: null }, calls: null })).toBe('untailed');
      expect(m.degradeStayTailed({ ...base, calls: null })).toBe('untailed');
      // Wave 399 (review 6318 F2): a read that failed is its own word, never no tail, whatever the other read says.
      expect(m.degradeStayTailed({ ...base, episode: { ok: false } })).toBe('unread');
      expect(m.degradeStayTailed({ ...base, episode: { ok: false }, calls: null })).toBe('unread');
      expect(m.degradeStayTailed({ ...base, calls: { ok: false } })).toBe('unread');
      expect(m.degradeStayTailed({ ...base, episode: { ok: true, episode: null }, calls: { ok: false } })).toBe('unread');
      expect(m.newestAnswerAbout([{ answer: 'kill-failed' }, { answer: 'unproven' }, { answer: null }])).toBe('unproven');
    },
    'wave 396: with the tail absent or false the deciders answer as before this wave': () => {
      for (const tailed of [undefined, false]) {
        const t = tailed === undefined ? {} : { tailed };
        expect(m.degradeItemOwed(3, { stays: 2, since: 0 }, tailed)).toBe(false);
        expect(m.degradeItemOwed(3, { stays: 3, since: 0 }, tailed)).toBe(true);
        for (const noted of [false, true]) for (const owed of [false, true]) for (const program of [false, true]) for (const stands of [false, true]) {
          expect(m.degradedItemStanding({ noted, owed, program, stands, ...t }), `${noted} ${owed} ${program} ${stands}`)
            .toBe(!noted ? 'none' : !owed ? 'not-owed' : !program ? 'no-programme' : stands ? 'stands' : 'none');
        }
      }
      expect(m.degradeItemOwed(3, { stays: 1, since: 0 }, true)).toBe(true);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ wakeOwed

/** `wakeOwed` (plan M2-3, spec §10.4): one case per condition, in the order the decider asks them. */
export function wakeOwedCases(m: FeedModule): Record<string, SuiteCase> {
  type Facts = Parameters<FeedModule['wakeOwed']>[0];
  type Prog = Facts['programmes'][number];
  const READY: Prog = { ready: { kind: 'read', steps: 1, unsequenced: 0 }, standing: 1, moved: false };
  const base: Facts = { live: true, idle: { held: false }, nudgeHold: null, queued: false, programmes: [READY],
    block: { resume: false, thread: false }, woken: false, phaseWoken: false };
  const w = (over: Partial<Facts>): ReturnType<FeedModule['wakeOwed']> => m.wakeOwed({ ...base, ...over });
  const WAKE = { kind: 'wake', phase: false };
  const hold = (why: string, detail?: string) => (detail === undefined ? { kind: 'hold', why } : { kind: 'hold', why, detail });
  const prog = (over: Partial<Prog>): Prog => ({ ...READY, ...over });
  return {
    'every condition met: a ready step standing, idle, no hold, nothing queued, no move: wake': () => { expect(w({})).toEqual(WAKE); },
    'a generation that is not live holds not-live, before every other word': () => {
      expect(w({ live: false, idle: undefined, queued: true })).toEqual(hold('not-live'));
    },
    'an unread drain is never idle': () => { expect(w({ idle: undefined })).toEqual(hold('not-idle', 'unread')); },
    'a held drain holds not-idle with its reason': () => { expect(w({ idle: { held: true, reason: 'live-word' } })).toEqual(hold('not-idle', 'live-word')); },
    'a standing idle-nudge hold (an open ask, its kill switch, operator-typed) holds nudge-hold with its word': () => {
      expect(w({ nudgeHold: 'ask' })).toEqual(hold('nudge-hold', 'ask'));
      expect(w({ nudgeHold: 'operator-typed' })).toEqual(hold('nudge-hold', 'operator-typed'));
    },
    'a queued delivery holds queued, and one that could not be measured holds as one, saying so': () => {
      expect(w({ queued: true })).toEqual(hold('queued'));
      expect(w({ queued: 'unmeasured' })).toEqual(hold('queued', 'unmeasured'));
    },
    'every bound programme held holds held; one that is not held keeps the wake': () => {
      const held = prog({ ready: { kind: 'held' }, standing: 0 });
      expect(w({ programmes: [held] })).toEqual(hold('held'));
      expect(w({ programmes: [held, held], block: { resume: true, thread: true } })).toEqual(hold('held'));
      expect(w({ programmes: [held, READY] })).toEqual(WAKE);
    },
    'a ready-step move since the start holds moved, and one that could not be measured holds as one, saying so': () => {
      expect(w({ programmes: [prog({ moved: true })] })).toEqual(hold('moved'));
      expect(w({ programmes: [prog({ moved: 'unmeasured' })] })).toEqual(hold('moved', 'unmeasured'));
      expect(w({ programmes: [READY, prog({ moved: true })] })).toEqual(hold('moved'));
    },
    'the conditions are asked in order: queued before held before moved before the work': () => {
      const held = prog({ ready: { kind: 'held' }, moved: true });
      expect(w({ queued: true, programmes: [held] })).toEqual(hold('queued'));
      expect(w({ programmes: [held] })).toEqual(hold('held'));
      expect(w({ programmes: [prog({ moved: true }), prog({ ready: { kind: 'held' } })] })).toEqual(hold('moved'));
      expect(w({ nudgeHold: 'ask', queued: true })).toEqual(hold('nudge-hold', 'ask'));
      expect(w({ idle: undefined, nudgeHold: 'ask' })).toEqual(hold('not-idle', 'unread'));
    },
    'a ready step standing wakes; none standing and an empty block holds no-work': () => {
      expect(w({ programmes: [prog({ standing: 0 })] })).toEqual(hold('no-work'));
    },
    'the handover note\'s resume is work, though no ready step stands': () => {
      expect(w({ programmes: [prog({ standing: 0 })], block: { resume: true, thread: false } })).toEqual(WAKE);
    },
    'a live thread note is work, though no ready step stands': () => {
      expect(w({ programmes: [prog({ standing: 0 })], block: { resume: false, thread: true } })).toEqual(WAKE);
    },
    'a programme with no open run still wakes: the programmes are the bound ones, and a block alone is work': () => {
      expect(w({ programmes: [], block: { resume: true, thread: false } })).toEqual(WAKE);
      expect(w({ programmes: [] })).toEqual(hold('no-work'));
    },
    'a held programme\'s standing steps are no work': () => {
      expect(w({ programmes: [prog({ ready: { kind: 'held' }, standing: 3 }), prog({ standing: 0 })] })).toEqual(hold('no-work'));
    },
    'the notice of this trigger: work already woken holds woken': () => { expect(w({ woken: true })).toEqual(hold('woken')); },
    'the phase wake: no ready step and an unsequenced candidate wakes with the phase key': () => {
      const gap = prog({ ready: { kind: 'read', steps: 0, unsequenced: 2 }, standing: 0 });
      expect(w({ programmes: [gap] })).toEqual({ kind: 'wake', phase: true });
    },
    'the phase wake once a generation: its own notice holds woken with the phase detail, and the trigger\'s notice does not hold it': () => {
      const gap = prog({ ready: { kind: 'read', steps: 0, unsequenced: 1 }, standing: 0 });
      expect(w({ programmes: [gap], phaseWoken: true })).toEqual(hold('woken', 'phase'));
      expect(w({ programmes: [gap], woken: true })).toEqual({ kind: 'wake', phase: true });
    },
    'the phase wake fires on `unsequenced` above 0, never on no candidate': () => {
      expect(w({ programmes: [prog({ ready: { kind: 'read', steps: 0, unsequenced: 0 }, standing: 0 })] })).toEqual(hold('no-work'));
    },
    'the phase wake is for no ready step: ready steps standing take the ordinary wake, and ready steps with none standing hold no-work': () => {
      expect(w({ programmes: [prog({ ready: { kind: 'read', steps: 2, unsequenced: 3 }, standing: 0 })] })).toEqual(hold('no-work'));
      expect(w({ programmes: [prog({ ready: { kind: 'read', steps: 1, unsequenced: 3 }, standing: 0 })] })).toEqual(hold('no-work'));
      expect(w({ programmes: [prog({ ready: { kind: 'read', steps: 2, unsequenced: 3 }, standing: 1 })] })).toEqual(WAKE);
    },
    'a ready list that could not be read is no gap': () => {
      expect(w({ programmes: [prog({ ready: { kind: 'unmeasured' }, standing: 0 })] })).toEqual(hold('no-work'));
    },
    'a held programme is no gap either': () => {
      expect(w({ programmes: [prog({ ready: { kind: 'held' }, standing: 0 }), prog({ standing: 0 })] })).toEqual(hold('no-work'));
    },
    'ordinary work wins over the gap: a woken trigger holds woken, never falls through to the phase wake': () => {
      const gap = prog({ ready: { kind: 'read', steps: 0, unsequenced: 2 }, standing: 0 });
      expect(w({ programmes: [gap, READY], woken: true })).toEqual(hold('woken'));
    },
  };
}

// --------------------------------------------------------------------------------------------------------------- the sets

const FEED_TS = path.join(SRC, 'renewalFeed.ts');
const allFeed = (m: FeedModule): Record<string, SuiteCase> =>
  ({ ...permitCases(m), ...feedCases(m), ...answerCases(m), ...holdsMailCases(m) });

const PERMIT_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'P1 the host unchecked', old: "  if (!i.canRenew) return { feed: false, waitFor: 'capability-missing' };\n", new: '' },
    { id: 'P2 a hard coordinator skips the Overlord', old: "if (i.isCoordinator && !overlordFirst(i.overlord))", new: "if (i.isCoordinator && i.cls === 'soft' && !overlordFirst(i.overlord))" },
    { id: 'P3 a hard trigger takes the soft answer', old: "if (i.cls === 'soft' && !i.soft.start)", new: 'if (!i.soft.start)' },
    { id: 'P4 the soft answer before the Overlord', old: "  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };\n  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };",
      new: "  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };\n  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };" },
    { id: 'P5 a hard trigger ignores the hold-off', old: "  if (i.holdOff) return { feed: false, waitFor: 'hold-off' };\n", new: '' },
    { id: 'P6 the role not re-read', old: "  if (i.roleChanged) return { feed: false, waitFor: 'role-changed' };\n", new: '' },
    { id: 'P7 a hold-off that ended still stands', old: 't.generationAgeObservedMs < t.holdOffUntilObservedMs', new: 't.generationAgeObservedMs <= t.holdOffUntilObservedMs' },
  ],
  suite: allFeed,
};

const FEED_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    // Wave 356 moved the deadline's push below the clearing re-measure, so the deadline is put first by `unshift`.
    { id: 'F1 the deadline fed first', old: "  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push({ kind: 'deadline' });",
      new: "  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.unshift({ kind: 'deadline' });" },
    { id: 'F2 a late fact fed', old: 'const events = stamped.filter((s) => beforeDeadline(s.at, f.deadlineAt))', new: 'const events = stamped.filter(() => true)' },
    { id: 'F3 the boundary inclusive', old: 'return deadlineAt === null || at < deadlineAt;', new: 'return deadlineAt === null || at <= deadlineAt;' },
    { id: 'F4 a soft due from degraded', old: "(f.state === 'degraded' && f.due.cls === 'hard')", new: "f.state === 'degraded'" },
    { id: 'F5 the nudge every pass', old: "if (f.state === 'carded' && !f.renudged && f.deadlineAt !== null", new: "if (f.state === 'carded' && f.deadlineAt !== null" },
    { id: 'F6 the nudge point at the deadline', old: 'return deadlineAt - RENEWAL_LANE_PERIOD_MS;', new: 'return deadlineAt;' },
    { id: 'F7 the deadline one tick late', old: 'if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push', new: 'if (f.deadlineAt !== null && f.now > f.deadlineAt) events.push' },
    { id: 'F8 drained outside draining', old: "if (f.state === 'draining' && f.drained)", new: 'if (f.drained)' },
    { id: 'F9 an earlier renewal\'s handover counts', old: 'return handoverAt !== null && handoverAt >= checkpointedSince ? handoverAt : null;', new: 'return handoverAt;' },
    { id: 'F10 the seal takes any note', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return true;' },
    { id: 'F12 a nudge at the deadline', old: ' && f.now < f.deadlineAt) {', new: ') {' },
    { id: 'F13 an unanswered try read as before the first half', old: "event: { kind: 'host-failed', afterEnd: true } });", new: "event: { kind: 'host-failed', afterEnd: false } });" },
    { id: 'F14 an unanswered try ignored', old: "  if (f.state === 'clearing' && f.unansweredClaimAt !== null", new: "  if (false && f.state === 'clearing' && f.unansweredClaimAt !== null" },
    { id: 'F15 a disarmed walk walks on', old: "  if (f.disarmed && RENEWING_STATES.has(f.state)) return [{ kind: 'disarmed' }];\n", new: '' },
    // Wave 356, cause B: the clearing deadline's re-measure.
    { id: 'F16 the re-measure dropped', old: "events.push({ kind: 'host-kept' });", new: '' },
    { id: 'F17 no margin on the process start', old: 'processStartedAt <= episodeFrom - RENEWAL_LANE_PERIOD_MS', new: 'processStartedAt <= episodeFrom' },
    { id: 'F18 an unmeasured process read as kept', old: "return typeof processStartedAt === 'number' && episodeFrom !== undefined &&", new: "return processStartedAt == null || episodeFrom !== undefined &&" },
    { id: 'F19 the re-measure before the deadline', old: "if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(", new: "if (f.state === 'clearing' && processKept(" },
    // Wave 356 fix round 1 (F1): a hibernated marker from the episode keeps the degrade.
    { id: 'F21 the hibernated marker ignored', old: " && hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null || hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS)", new: '' },
    { id: 'F22 an unmeasured marker read as none', old: "hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null ||", new: "(hibernatedAt?.kind !== 'measured' || hibernatedAt.value === null ||" },
    { id: 'F23 no margin on the marker', old: 'hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS', new: 'hibernatedAt.value < episodeFrom' },
    { id: 'F20 the re-measure in every state', old: "if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(", new: "if (f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(" },
    // Wave 357 fix round 1 (F2): the seal's window opens at the newest earlier renewal episode.
    { id: 'F11 the seal window takes a note of the earlier episode itself', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return window.earlier === null || handoverAt >= window.earlier;' },
    { id: 'F24 no earlier renewal seals no note', old: 'return window.earlier === null || handoverAt > window.earlier;', new: 'return window.earlier !== null && handoverAt > window.earlier;' },
    // Wave 358: the stored entry opens the window when there is one.
    { id: 'F25 a note at the stored entry itself refused', old: "if (window.kind === 'entry') return handoverAt >= window.at;", new: "if (window.kind === 'entry') return handoverAt > window.at;" },
    { id: 'F26 the stored entry ignored: any note', old: "if (window.kind === 'entry') return handoverAt >= window.at;", new: "if (window.kind === 'entry') return true;" },
  ],
  suite: allFeed,
};

const ANSWER_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'A1 unreachable read as before the first half', old: "case 'wake-unrestored': case 'unproven': case 'unreachable': return { kind: 'host-failed', afterEnd: true };",
      new: "case 'unreachable': return { kind: 'host-failed', afterEnd: false };\n    case 'wake-unrestored': case 'unproven': return { kind: 'host-failed', afterEnd: true };" },
    { id: 'A2 unproven read as before', old: "case 'wake-unrestored': case 'unproven': case 'unreachable':", new: "case 'unproven': return { kind: 'host-failed', afterEnd: false };\n    case 'wake-unrestored': case 'unreachable':" },
    { id: 'A4 wake-failed retried', old: "case 'wake-failed': return { kind: 'host-gave-up' };", new: "case 'wake-failed': return { kind: 'host-failed', afterEnd: true };" },
    { id: 'A5 exit 6 raises no item', old: "return answer.kind !== 'kill-failed' ? []", new: "return answer.kind !== 'never' as string ? []" },
    // Wave 396 moved both onto standingActs' two lines (it gained the tailed raise); each keeps its meaning.
    { id: 'A6 the degraded item not re-planned', old: "if (state !== 'degraded') return [];", new: "if (state !== 'never' as string) return [];" },
    { id: 'A8 re-planned over an open item', old: "if (item === 'none') return [", new: "if (item !== 'no-programme') return [" },
    // Wave 352: an answered item stands for its stay. A9 is main's reading on the states (main also left out a held item,
    // which the lane's case (b2) pins, since this decider is never told whether an item is held).
    { id: 'A9 only an open item stands', old: '(i.raisedAt >= stay || OPEN_ITEM_STATES.includes(i.state) || (i.closedAt !== null && i.closedAt >= stay))', new: 'OPEN_ITEM_STATES.includes(i.state)' },
    { id: 'A10 an earlier stay\'s open item no longer stands', old: ' || OPEN_ITEM_STATES.includes(i.state) ||', new: ' ||' },
    { id: 'A11 an item of any title stands', old: 'i.title.startsWith(prefix)\n    && ', new: '' },
    { id: 'A12 an item raised at the entry is an earlier stay\'s', old: 'i.raisedAt >= stay ||', new: 'i.raisedAt > stay ||' },
    // Fix round 1 of wave 352 (F1): an answer given while the stay lasts covers it.
    { id: 'A13 an answer in a later stay does not cover it', old: ' || (i.closedAt !== null && i.closedAt >= stay)', new: '' },
    { id: 'A14 an answer at the stay\'s entry is an earlier stay\'s', old: 'i.closedAt >= stay', new: 'i.closedAt > stay' },
    { id: 'A7 every item says the session works on', old: '  switch (about) {\n', new: '  switch (undefined as ItemAbout | undefined) {\n' },
    { id: 'A3 a kill failure read as after', old: "case 'kill-failed': return { kind: 'host-failed', afterEnd: false };", new: "case 'kill-failed': return { kind: 'host-failed', afterEnd: true };" },
    // #5670: a refusal and exit 6 stopped before the restart, a host that cannot renew did not, and the debt a step begins or takes back.
    { id: 'A15 a host that cannot renew is a refusal', old: ', cannot: true };', new: ' };' },
    { id: 'A16 a refusal is a host that cannot renew', old: "{ kind: 'host-busy' } : { kind: 'host-failed', afterEnd: false };", new: "{ kind: 'host-busy' } : { kind: 'host-failed', afterEnd: false, cannot: true };" },
    { id: 'A16b a kill failure is a host that cannot renew', old: "case 'kill-failed': return { kind: 'host-failed', afterEnd: false };", new: "case 'kill-failed': return { kind: 'host-failed', afterEnd: false, cannot: true };" },
    { id: 'A17 one word alone is a stop', old: "{ kind: 'host-busy' } : { kind: 'host-failed', afterEnd: false };", new: "{ kind: 'host-busy' } : { kind: 'host-failed', afterEnd: false, ...(r.reason !== 'held' ? { cannot: true as const } : {}) };" },
    // #5670, slice restart-when-idle: which refusals wait.
    { id: 'A17b no refusal waits', old: 'return refusalWaits(r) ?', new: 'return false ?' },
    { id: 'A17c every refusal waits', old: 'return refusalWaits(r) ?', new: 'return true ?' },
    { id: 'A17d busy alone waits', old: 'return refusalWaits(r) ?', new: "return r.reason === 'busy' ?" },
    { id: 'A17e every marker refusal waits', old: 'return refusalWaits(r) ?', new: "return r.reason === 'busy' || r.reason === 'marker' ?" },
    { id: 'A18 the old process alive is not asked', old: 'if (kept && calls.ok', new: 'if (calls.ok' },
    { id: 'A19 an answer that says it ended is forgiven', old: '!callsMayHaveEnded({ ok: true, calls: calls.calls.filter((c) => c.answer !== \'unreachable\') })', new: 'true' },
    { id: 'A20 an unclear answer is never taken back', old: ".filter((c) => c.answer !== 'unreachable')", new: '' },
    { id: 'A21 taken back while it still walks', old: "return next === 'clearing' ? null : 'taken-back';", new: "return 'taken-back';" },
    { id: 'A22 taken back with no call made', old: 'calls.calls.length > 0 && ', new: '' },
    { id: 'A23 the calls begin no debt', old: "return ended || callsMayHaveEnded(calls) ? 'begins' : null;", new: "return ended ? 'begins' : null;" },
    { id: 'A24 the step begins no debt', old: "return ended || callsMayHaveEnded(calls) ? 'begins' : null;", new: "return callsMayHaveEnded(calls) ? 'begins' : null;" },
    { id: 'O1 a claimed try owed again', old: 'return claimedTries.includes(attempts) ? null : attempts;', new: 'return attempts;' },
    { id: 'O2 owed outside clearing', old: "if (state !== 'clearing' || attempts < 1) return null;", new: 'if (attempts < 1) return null;' },
    { id: 'S1 a renew run straight off a step', old: "if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off' || a === 'resume-work') out.push({ kind: a });",
      new: "if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off' || a === 'resume-work') out.push({ kind: a });\n    else if (a === 'renew') out.push({ kind: 'renew', try: 1 });" },
    { id: 'S2 the hold-off dropped', old: "a === 'renudge-card' || a === 'set-hold-off' ||", new: "a === 'renudge-card' ||" },
    // D-9704: the carry-on line a passed probe round asks for.
    { id: 'S4 the carry-on line dropped', old: " || a === 'resume-work') out.push({ kind: a });", new: ") out.push({ kind: a });" },
    { id: 'S3 a degraded generation sets no hold-off', old: "  if (actions.includes('raise-item') && !actions.includes('set-hold-off'))", new: "  if (false && actions.includes('raise-item') && !actions.includes('set-hold-off'))" },
    // Wave 356, the late proof's settle.
    { id: 'S5 the settle ignores the item\'s state', old: "i.title.startsWith(prefix) && i.state === 'open'", new: 'i.title.startsWith(prefix)' },
    { id: 'S6 the settle takes any title', old: "i.title.startsWith(prefix) && i.state === 'open'", new: "i.state === 'open'" },
    { id: 'S7 the settle not planned', old: "    else if (a === 'settle-item' && event.kind === 'late-proof') out.push", new: '    else if (false) out.push' },
    { id: 'S4 the item forgets the last answer', old: "...(about === undefined ? {} : { about })", new: '...({})' },
    // Review 5778 F3: a refusal's item is marked, and no other item is.
    { id: 'S8 a refusal\'s item unmarked', old: "about, event.kind === 'refused-before-call' && event.lasting));", new: 'about, false));' },
    { id: 'S9 every item marked a refusal', old: "about, event.kind === 'refused-before-call' && event.lasting));", new: 'about, true));' },
    // Review 5795 N1 to N3: an item's words by its act.
    { id: 'S10 every refusal marked, a passing one too', old: "about, event.kind === 'refused-before-call' && event.lasting));", new: "about, event.kind === 'refused-before-call'));" },
    { id: 'S11 the degraded sentence back on exit 6\'s own item', old: 'stands: `${itemStandsWords(a.about)} ${home.killed.after[a.after]}`',
      new: 'stands: `${itemStandsWords(a.about, home.degraded)} ${home.killed.after[a.after]}`' },
    { id: 'S11b exit 6\'s item reads the degrade\'s how lines (review 6733 F2)', old: 'how: home.killed.how }', new: 'how: home.how }' },
    // #5670: a generation exit 6 left in the failed stay it came from is said to be there, in `afterStepOf`, the written step's arm.
    { id: 'S12 exit 6 does not say the generation is still failed', old: "    case 'degraded': return 'still-failed';\n", new: "    case 'degraded': return 'unread';\n" },
    { id: 'S13 the standing raise reads the role\'s own lines', old: "[{ kind: 'raise-item', why: 'its renewal did not complete', standing: true }]", new: "[{ kind: 'raise-item', why: 'its renewal did not complete' }]" },
    { id: 'S14 a degrade after exit 6 spelled as exit 6\'s own item (R3-1)', old: "${kind === 'degrade' && a.about === 'kill-failed' ? UNIT_STOPPED_TAIL : ''}`;",
      new: "${''}`.replace(/degraded$/, a.about === 'kill-failed' ? 'stopped its unit' : 'degraded');" },
    { id: 'S15 exit 6\'s own item read as a degrade (R3-2)', old: "(a.after === undefined ? 'degrade' : 'unit')", new: "('degrade' as const)" },
    { id: 'S16 a late proof settles a degrade after exit 6', old: " && !i.title.startsWith(`${prefix}${UNIT_STOPPED_TAIL}`)", new: '' },
    { id: 'S18 an unfed exit 6 read as back to active (R3-3)', old: "    case 'unfed': return 'unread';\n", new: "    case 'unfed': return 'active';\n" },
    { id: 'S19 a generation the deadline degraded read as not known (review 5833 F5)', old: "case 'moved': return fed.now === 'degraded' ? 'degraded' : 'unread';",
      new: "case 'moved': return 'unread';" },
  ],
  suite: allFeed,
};

const HOLDS_MAIL_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'H1 the handover ask held', old: '  if (HANDOVER_STATES.has(state) && origin.subject === RENEWAL_HANDOVER_SUBJECT) return false;\n', new: '' },
    { id: 'H2 any sender\'s notice passes', old: "  if (origin === null || origin.fromId !== 'operator') return true;", new: '  if (origin === null) return true;' },
    { id: 'H3 an unread origin passes', old: "  if (origin === null || origin.fromId !== 'operator') return true;", new: "  if (origin === null) return false;\n  if (origin.fromId !== 'operator') return true;" },
    { id: 'H5 the handover ask passes in every renewing state', old: '  if (HANDOVER_STATES.has(state) && origin.subject', new: '  if (origin.subject' },
    { id: 'H4 probing released early', old: "'clearing', 'carded', 'probing']);", new: "'clearing', 'carded']);" },
    // Wave 350, the start probe race: the probe notice passes in `probing` only.
    { id: 'H6 the probe notice held in probing', old: "  return !(state === 'probing' && origin.subject === SPOT_PROBE_SUBJECT);", new: '  return true;' },
    { id: 'H7 the probe notice passes in every renewing state', old: "!(state === 'probing' && origin.subject", new: '!(origin.subject' },
  ],
  suite: allFeed,
};

const ORDER_SET: MutantSet<OrderModule> = {
  modulePath: path.join(SRC, 'renewalOrder.ts'),
  mutants: [
    { id: 'R1 an unmeasured Overlord lets a coordinator renew', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'none' || overlord === 'active' || overlord === 'unmeasured';" },
    { id: 'R2 a degraded Overlord lets a coordinator renew', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'none' || overlord === 'active' || overlord === 'degraded';" },
    { id: 'R3 no Overlord holds every coordinator', old: "return overlord === 'none' || overlord === 'active';", new: "return overlord === 'active';" },
  ],
  suite: overlordFirstCases,
};

const DRAIN_SET: MutantSet<DrainModule> = {
  modulePath: path.join(SRC, 'renewalDrain.ts'),
  mutants: [
    { id: 'D1 the done badge holds', old: "row: { ...row, bucket: 'idle', held: null },", new: "row: { ...row, held: null }," },
    { id: 'D2 a programme hold holds', old: "row: { ...row, bucket: 'idle', held: null },", new: "row: { ...row, bucket: 'idle' }," },
    { id: 'D3 a quiet window of an hour', old: '  }, now, 0);', new: '  }, now, 3_600_000);' },
    { id: 'D4 measure read as drained', old: "  if (v.act === 'hibernate') return { held: false };", new: "  if (v.act !== 'hold') return { held: false };" },
  ],
  suite: drainCases,
};

const COMPACT_SET: MutantSet<CompactModule> = {
  modulePath: path.join(SRC, 'compactOwner.ts'),
  mutants: [
    { id: 'C1 refused in shadow too', old: "return field === 'compact' && live(CONTINUITY_LANE) && live(LAUNCH_PROFILE_LANE)", new: "return field === 'compact'" },
    { id: 'C2 never refused', old: "return field === 'compact' && live(CONTINUITY_LANE) && live(LAUNCH_PROFILE_LANE) ? COMPACT_OWNED_DETAIL : null;", new: 'return null;' },
    { id: 'C3 continuity alone refuses', old: ' && live(LAUNCH_PROFILE_LANE)', new: '' },
    { id: 'C4 launch-profile alone refuses', old: ' && live(CONTINUITY_LANE)', new: '' },
  ],
  suite: compactCases,
};

const CARD_READ_EVENT_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'K1 the deadline dropped', old: '  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;', new: '  if (read === null) return null;' },
    { id: 'K2 current ignored', old: "return { kind: 'card-read', hashMatches: read.current };", new: "return { kind: 'card-read', hashMatches: true };" },
    { id: 'K3 current inverted', old: "return { kind: 'card-read', hashMatches: read.current };", new: "return { kind: 'card-read', hashMatches: !read.current };" },
    { id: 'K4 a read at the deadline fed', old: '  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;', new: '  if (read === null || !beforeDeadline(read.at - 1, deadlineAt)) return null;' },
  ],
  suite: cardReadEventCases,
};

const RAISE_ACT_SET: MutantSet<ActsModule> = {
  modulePath: path.join(SRC, 'renewalActs.ts'),
  mutants: [
    { id: 'R1 the act raises without asking the store', old: 'if (renewalItemStanding(', new: 'if (false && renewalItemStanding(' },
    // Wave 356: a second decider of standing beside `renewalItemStanding` (the settle's open-only rule read as standing).
    { id: 'R2 a second decider of standing', old: 'if (renewalItemStanding(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix, stay))',
      new: 'if (itemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix).length > 0)' },
    // Review 5833 F1: a degrade after exit 6 held back by any degrade item, so an earlier stay's plain one hides exit 6. Its id
    // is RA3, not R3, which the order set already holds (review 5843 I).
    { id: 'RA3 a degrade after exit 6 held back by a plain degrade item', old: '  const prefix = head;\n',
      new: "  const prefix = `Renewal of ${t.sessionId} (generation ${t.n}) ${a.after === undefined ? 'degraded' : 'stopped its unit'}`;\n" },
    // D-9771: the notice and the streak.
    { id: 'RS1 the streak ignored', old: '  if (!degradeItemOwed(home.raiseAfter, streak)) { r.skipped += 1; return; }\n', new: '' },
    { id: 'RS2 a second item for one run', old: '  if (degradeItemStands(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), t.sessionId, streak.since)) { r.skipped += 1; return; }\n', new: '' },
    { id: 'RS3 the session told every stay', old: '  if (!noted.first) return;\n', new: '  if (!noted.noted) return;\n' },
    { id: 'RS4 the session never told', old: '  mailOnce(deps, t, degradeNoticeSubject(t.n), degradeNoticeBody(t.role, t.n, a.why), r, say);\n', new: '' },
    { id: 'RS5 a plain degrade raised at once', old: 'if (degradeTakesStreak(a)) { raiseStreakItem(', new: 'if (false) { raiseStreakItem(' },
    { id: 'RS6 a stay never noted', old: "if (renewalItemKindOf(a) === 'degrade') noticeDegrade(", new: 'if (false) noticeDegrade(' },
    // Wave 396: the memo's key, by its programme and its head (review 5843 E called it belt-and-braces with no mutant).
    { id: 'MK1 the memo keyed without the programme', old: '`raised:${program}:${t.genId}:${stay}:${head}`', new: '`raised:${t.genId}:${stay}:${head}`' },
    { id: 'MK2 the memo keyed without the head', old: '`raised:${program}:${t.genId}:${stay}:${head}`', new: '`raised:${program}:${t.genId}:${stay}`' },
    // Wave 399: arm 3's log line keyed by the head too.
    { id: 'MK3 the none memo keyed by the generation alone', old: '`none:${t.genId}:${head}`', new: '`none:${t.genId}`' },
    { id: 'MK4 the none line printed every time', old: '    if (deps.memo?.has(k) === true) return;\n', new: '' },
  ],
  suite: raiseActCases,
};

const SETTLE_ACT_SET: MutantSet<ActsModule> = {
  modulePath: path.join(SRC, 'renewalActs.ts'),
  mutants: [
    { id: 'D1 exit 6\'s item settled too', old: 'for (const item of degradedItemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), t.sessionId)) {',
      new: "for (const item of deps.coord.itemsTitledFrom(program, t.sessionId, prefix).filter((i) => i.state === 'open')) {" },
    { id: 'D2 the settle ignores the item\'s state', old: 'for (const item of degradedItemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), t.sessionId)) {',
      new: 'for (const item of deps.coord.itemsTitledFrom(program, t.sessionId, prefix)) {' },
    // D-9771: the session's items of every generation.
    { id: 'D6 only its own generation settled', old: '  const prefix = renewalSessionPrefix(t.sessionId);\n  const now = deps.now();\n',
      new: '  const prefix = `Renewal of ${t.sessionId} (generation ${t.n}) `;\n  const now = deps.now();\n' },
    { id: 'M3 the quiet settle logs', old: 'found === 0 && a.quiet !== true', new: 'found === 0' },
    { id: 'D3 the settle in the coordinator\'s name', old: "moveItem(item.id, 'settle', 'ccrc',", new: "moveItem(item.id, 'withdraw', 'coordinator'," },
    { id: 'D4 the proof dropped from the note', old: "{ note: a.why }, now, { programmeHasOpenRun: true });\n    if (res.ok) { r.settled", new: "{ note: null }, now, { programmeHasOpenRun: true });\n    if (res.ok) { r.settled" },
    { id: 'D5 the settle never taken', old: "    case 'settle-item': return settleDegraded(deps, t, a, r, say);\n", new: "    case 'settle-item': return;\n" },
    // Fix round 1 (m2), committed in fix round 2 (F3): the empty settle's log line.
    { id: 'M2 the empty settle says nothing', old: '  if (found === 0 && a.quiet !== true) say(', new: '  if (false) say(' },
  ],
  suite: settleActCases,
};

// Wave 356 fix round 2 (F1, F2): each unmeasured arm of the marker's reading.
const HIBERNATED_READING_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'H1 no registry row read as no marker', old: "if (row === undefined) return { kind: 'unmeasured', why: 'no registry row' };",
      new: "if (row === undefined) return { kind: 'measured', value: null };" },
    { id: 'H2 an unreadable stop stamp ignored', old: "  if (row.lifecycleUnmeasured.includes('stopped')) return { kind: 'unmeasured', why: 'stop stamp unreadable' };\n", new: '' },
    { id: 'H3 an unreadable marker read as no marker', old: "  if (row.plainFieldUnreadable === true) return { kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' };\n", new: '' },
  ],
  suite: hibernatedReadingCases,
};

const WAKE_OWED_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'W1 liveness dropped', old: "  if (!f.live) return hold('not-live');\n", new: '' },
    { id: 'W2 idle dropped', old: "  if (f.idle === undefined || f.idle.held) return hold('not-idle', f.idle === undefined ? 'unread' : f.idle.reason);\n", new: '' },
    { id: 'W3 an unread drain read as idle', old: 'if (f.idle === undefined || f.idle.held) return hold(', new: 'if (f.idle !== undefined && f.idle.held) return hold(' },
    { id: 'W4 the idle nudge\'s hold dropped', old: "  if (f.nudgeHold !== null) return hold('nudge-hold', f.nudgeHold);\n", new: '' },
    { id: 'W5 queued dropped', old: "  if (f.queued !== false) return hold('queued', f.queued === 'unmeasured' ? 'unmeasured' : undefined);\n", new: '' },
    { id: 'W6 an unmeasured queue read as empty', old: 'if (f.queued !== false) return hold(', new: 'if (f.queued === true) return hold(' },
    { id: 'W7 held dropped', old: "  if (f.programmes.length > 0 && f.programmes.every((p) => p.ready.kind === 'held')) return hold('held');\n", new: '' },
    { id: 'W8 held on any one programme', old: 'f.programmes.every((p) => p.ready.kind === \'held\')', new: 'f.programmes.some((p) => p.ready.kind === \'held\')' },
    { id: 'W9 moved dropped', old: "  if (moved !== undefined) return hold('moved', moved.moved === 'unmeasured' ? 'unmeasured' : undefined);\n", new: '' },
    { id: 'W10 an unmeasured move read as none', old: 'f.programmes.find((p) => p.moved !== false)', new: 'f.programmes.find((p) => p.moved === true)' },
    { id: 'W11 the block\'s resume dropped', old: 'f.block.resume || f.block.thread || ', new: 'f.block.thread || ' },
    { id: 'W12 the block\'s thread dropped', old: 'f.block.resume || f.block.thread || ', new: 'f.block.resume || ' },
    { id: 'W13 standing steps dropped', old: ' || open.some((p) => p.standing > 0);', new: ';' },
    { id: 'W14 a held programme\'s steps count', old: "const open = f.programmes.filter((p) => p.ready.kind !== 'held');", new: 'const open = f.programmes;' },
    { id: 'W15 the notice dropped', old: "  if (work) return f.woken ? hold('woken') : { kind: 'wake', phase: false };", new: "  if (work) return { kind: 'wake', phase: false };" },
    { id: 'W16 no work falls through to the gap', old: "  if (work) return f.woken ? hold('woken') : { kind: 'wake', phase: false };\n", new: "  if (work && !f.woken) return { kind: 'wake', phase: false };\n" },
    { id: 'W17 the phase gap dropped', old: "  if (!gap) return hold('no-work');\n", new: '' },
    { id: 'W18 the phase key dropped', old: "  return f.phaseWoken ? hold('woken', 'phase') : { kind: 'wake', phase: true };", new: "  return { kind: 'wake', phase: true };" },
    { id: 'W19 the phase wake keyed on the trigger\'s notice', old: "  return f.phaseWoken ? hold('woken', 'phase')", new: "  return f.woken ? hold('woken', 'phase')" },
    { id: 'W20 the phase wake keyed on no candidate', old: 'p.ready.steps === 0 && p.ready.unsequenced > 0', new: 'p.ready.steps === 0 && p.ready.unsequenced === 0' },
    { id: 'W21 the phase wake with ready steps standing', old: 'p.ready.kind === \'read\' && p.ready.steps === 0 && p.ready.unsequenced > 0', new: 'p.ready.kind === \'read\' && p.ready.unsequenced > 0' },
    { id: 'W22 the phase wake keyed on a different count', old: 'p.ready.steps === 0 && p.ready.unsequenced > 0', new: 'p.ready.steps <= 1 && p.ready.unsequenced > 0' },
  ],
  suite: wakeOwedCases,
};

const DEGRADE_STREAK_SET: MutantSet<FeedModule> = {
  modulePath: FEED_TS,
  mutants: [
    { id: 'DS1 the current stay counted twice', old: 'degradeStayNoted(rows, current.genId, current.stayAt) ? rows : [...rows, current]', new: '[...rows, current]' },
    { id: 'DS2 the run dated from its newest stay', old: 'Math.min(...all.map((r) => r.at))', new: 'Math.max(...all.map((r) => r.at))' },
    { id: 'DS3 owed one stay early', old: 'return streak.stays >= raiseAfter;', new: 'return streak.stays + 1 >= raiseAfter;' },
    { id: 'DS4 owed at once', old: 'return streak.stays >= raiseAfter;', new: 'return true;' },
    { id: 'DS5 the threshold at two', old: 'export const DEGRADE_ITEM_AFTER = 3;', new: 'export const DEGRADE_ITEM_AFTER = 2;' },
    { id: 'DS6 a degrade after exit 6 takes the streak', old: "renewalItemKindOf(a) === 'degrade' && a.about !== 'kill-failed'", new: "renewalItemKindOf(a) === 'degrade'" },
    { id: 'DS7 only an open item stands', old: '(OPEN_ITEM_STATES.includes(i.state) || i.raisedAt >= since || (i.closedAt !== null && i.closedAt >= since))', new: 'OPEN_ITEM_STATES.includes(i.state)' },
    { id: 'DS8 an item closed in the run does not stand', old: ' || (i.closedAt !== null && i.closedAt >= since)));', new: '));' },
    { id: 'DS9 exit 6\'s own item stands', old: 'return n !== null && title.startsWith(renewalItemPrefix(sessionId, n));', new: 'return n !== null;' },
    { id: 'DS10 a stay not noted plans nothing', old: "  if (!f.noted) return f.stands ? 'none' : none;\n", new: '' },
    { id: 'DS11 not-owed re-planned', old: "if (!f.owed) return 'not-owed';", new: "if (!f.owed) return 'none';" },
    { id: 'DS12 only the newest generation settled', old: 'return [...gens].flatMap(', new: 'return [...gens].slice(-1).flatMap(' },
    { id: 'DS13 the passed round settles nothing', old: "    else if (a === 'settle-item' && event.kind === 'probes') out.push({ kind: 'settle-item', why: RENEWED_PROOF_WORDS, quiet: true });\n", new: '' },
    { id: 'DS13b a later check of a session not verified reads as a late proof', old: "    else if (a === 'settle-item' && event.kind === 'late-proof' && from === 'active') out.push({ kind: a, why: RENEWED_PROOF_WORDS, quiet: true });\n", new: '' },
    { id: 'DS14 the notice subject names no generation', old: '`renewal degraded (generation ${n})`', new: "'renewal degraded'" },
    { id: 'DS15 the Overlord waits for a run', old: 'soonLabel: null, raiseAfter: 1,', new: 'soonLabel: null, raiseAfter: DEGRADE_ITEM_AFTER,' },
    // Wave 396: the standing check knows the tail.
    { id: 'TL1 a tailed stay waits for the streak', old: '  if (tailed === true) return true;\n', new: '' },
    { id: 'TL2 a tailed stay asks the streak\'s standing', old: 'return s.tailed === true ? tailedItemStands(items, sessionId, s.n, s.stayAt) : degradeItemStands(',
      new: 'return false ? tailedItemStands(items, sessionId, s.n, s.stayAt) : degradeItemStands(' },
    { id: 'TL3 the tailed standing raise loses the tail', old: "[{ kind: 'raise-item', why: 'its renewal did not complete', about: 'kill-failed', standing: true }]",
      new: "[{ kind: 'raise-item', why: 'its renewal did not complete', standing: true }]" },
    { id: 'TL4 the tailed raise never planned', old: "  const none: ItemStanding = f.tailed === true ? 'none-tailed' : 'none';", new: "  const none: ItemStanding = 'none';" },
    { id: 'TL5 a later walk\'s degrade keeps the tail', old: '  if (r.stays.some((s) => s.genId === r.genId && s.stayAt > episode && s.stayAt < r.stayAt)) return \'untailed\';\n', new: '' },
    { id: 'TL6 the oldest answer read as the newest', old: 'itemAboutOf([...calls].reverse().find(', new: 'itemAboutOf([...calls].find(' },
    { id: 'TL7 a failed read reads as a tail', old: "  if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'unread';\n",
      new: "  if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'tailed';\n" },
    // Wave 399 (review 6318 F2): the tail read is three-valued.
    { id: 'TL12 a failed read reads as no tail', old: "  if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'unread';\n",
      new: "  if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'untailed';\n" },
    { id: 'TL13 a failed episode read passes', old: 'if (!r.episode.ok || (r.calls !== null', new: 'if ((r.calls !== null' },
    { id: 'TL14 a failed calls read passes', old: "if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'unread';", new: "if (!r.episode.ok) return 'unread';" },
    { id: 'TL8 an earlier stay\'s item of any head stands', old: '|| items.some((i) => i.raisedAt >= stayAt && renewalItemGenerationOf(',
      new: '|| items.some((i) => renewalItemGenerationOf(' },
    { id: 'TL9 only the tailed head stands for a tailed stay', old: '\n    || items.some((i) => i.raisedAt >= stayAt && renewalItemGenerationOf(sessionId, i.title) === n);', new: ';' },
    { id: 'TL10 a tailed stay not noted raises a second item', old: "  if (!f.noted) return f.stands ? 'none' : none;", new: '  if (!f.noted) return none;' },
    { id: 'TL11 another generation\'s stay between ends the tail', old: 's.genId === r.genId && s.stayAt > episode', new: 's.stayAt > episode' },
  ],
  suite: degradeStreakCases,
};

export const RENEWAL_ACT_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/continuity/renewalFeed.ts#degradeItemOwed': DEGRADE_STREAK_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewalPermit': PERMIT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#wakeOwed': WAKE_OWED_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewalFeed': FEED_SET as MutantSet<never>,
  'server/src/continuity/renewalActs.ts#settleDegraded': SETTLE_ACT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewAnswerEvent': ANSWER_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#renewalHoldsMail': HOLDS_MAIL_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#cardReadEventOf': CARD_READ_EVENT_SET as MutantSet<never>,
  'server/src/continuity/renewalFeed.ts#hibernatedReadingOf': HIBERNATED_READING_SET as MutantSet<never>,
  'server/src/continuity/renewalOrder.ts#overlordFirst': ORDER_SET as MutantSet<never>,
  'server/src/continuity/renewalDrain.ts#drainVerdict': DRAIN_SET as MutantSet<never>,
  'server/src/continuity/compactOwner.ts#compactRefusal': COMPACT_SET as MutantSet<never>,
  'server/src/continuity/renewalActs.ts#raiseDegraded': RAISE_ACT_SET as MutantSet<never>,
};
