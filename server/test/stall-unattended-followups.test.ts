// The follow-ups of U1's review round 2 (coordinator unattended work, plan 2026-12-12, wave M2's step 0): a failed marker read
// is named by its own word, the active review runs are read in all three active states, and the count-only pass counts a
// review-only programme. Each is a few lines over `helpers/unattendedGateFixture.ts`, in the gate's idiom. Neutral names only.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { H, T0, WORKER, World } from './helpers/unattendedGateFixture.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});


describe('F1: a marker read that fails is named by the marker, not by the produced time', () => {
  // `workerRunFacts` folded a failed marker read and a marker with no `producedAt` into one `producedUnread`, and `producedAt` comes
  // first in `movingOf`'s order, so `markerUnread` never reached `lastUnmeasuredWhy`. The marker's failure wins.
  it('A\'s marker cannot be parsed: the programme reads unmeasured by `markerUnread`, and no episode opens', async () => {
    const world = await World.standard();
    writeFileSync(path.join(world.home, '.cc-sessions', `${WORKER}.turn.json`), '{ not a marker');
    await world.run(3);
    expect(world.episodes()).toEqual([]);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'markerUnread' });
  });

  it('a marker that reads but carries no `producedAt` (an older hook\'s line) still reads `producedUnread`', async () => {
    const world = await World.standard();
    world.setIdle(WORKER, T0 - 2 * H, { producedAt: undefined });
    await world.run(3);
    expect(world.episodes()).toEqual([]);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'producedUnread' });
  });
});
