// Settings plan 2026-12-13, wave S2, Task 4: the serialiser contract. Apply holds the coordination serialiser for the
// re-plan only; a writer whose act takes the serialiser itself (as the caps door and the Overlord doors do) completes inside
// a bounded time, so Apply never nests a hold (`CoordMutex.run` is not re-entrant). Neutral names only: this repository is
// public.
import { afterEach, describe, expect, it } from 'vitest';
import { exportDoc, openApply, post, type ApplyWorld } from './settingsApplyFixture.js';

const ROLL = 'retiring.automation.rollIdle';
const CHANNEL = 'fleet.update.channel';

let world: ApplyWorld | undefined;
afterEach(async () => { await world?.app.close(); world = undefined; });

/** The answer, or `timeout` when it has not come in `ms`. */
const within = <T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> =>
  Promise.race([p, new Promise<'timeout'>((r) => { setTimeout(() => r('timeout'), ms); })]);

describe('Apply never nests a hold of the coordination serialiser', () => {
  it('two writers that each take the serialiser complete, and the re-plan took it once before them', async () => {
    const w = (world = openApply({ armed: true, writers: { [ROLL]: { serialised: true }, [CHANNEL]: { serialised: true } } }));
    const doc = await exportDoc(w);
    const text = JSON.stringify({ version: 1, revision: doc.revision, retiring: { automation: { rollIdle: 'off' } }, fleet: { update: { channel: 'dev' } } });
    const res = await within(post(w, 'apply', text), 3000);
    expect(res, 'Apply held the serialiser across a writer that takes it: a nested hold never completes').not.toBe('timeout');
    if (res === 'timeout') return;
    expect(res.statusCode).toBe(200);
    expect(w.writes.sort()).toEqual([CHANNEL, ROLL].sort());
    // One hold for the re-plan, then one per serialised write.
    expect(w.mutex.holds).toBe(3);
  });

  it('Check takes no hold at all', async () => {
    const w = (world = openApply({ armed: true, writers: { [ROLL]: { serialised: true } } }));
    const doc = await exportDoc(w);
    await post(w, 'plan', JSON.stringify({ version: 1, revision: doc.revision, retiring: { automation: { rollIdle: 'off' } } }));
    expect(w.mutex.holds).toBe(0);
  });
});
