// Settings plan 2026-12-13, wave S2, Task 4: a stale paste (D-9659). While the export it came from is held, Apply's refusal
// lists the key that moved; once a seventeenth export has evicted it, `moved` is `null` (unknown) and Apply still refuses
// `stale`, writing nothing. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import { SETTINGS_HELD_MAX } from '../src/settings/routes.js';
import { exportDoc, openApply, post, type ApplyWorld } from './settingsApplyFixture.js';

const ROLL = 'retiring.automation.rollIdle';
const CAP = 'fleet.workersCap';

let world: ApplyWorld | undefined;
afterEach(async () => { await world?.app.close(); world = undefined; });

describe('Apply refuses a stale paste (D-9659)', () => {
  it('lists the moved key while the snapshot is held, and moved null once a seventeenth export evicts it', async () => {
    const w = (world = openApply({ armed: true, writers: { [ROLL]: {} } }));
    const old = await exportDoc(w);
    const text = JSON.stringify({ version: 1, revision: old.revision, retiring: { automation: { rollIdle: 'off' } } });

    // The live document moves under the paste: another session set the workers cap.
    w.state.set(CAP, 7);
    const held = await post(w, 'apply', text);
    expect(held.statusCode).toBe(409);
    expect(held.json()).toMatchObject({ error: 'stale', moved: [CAP] });
    // Check says the same, as a plan.
    const plan = await post(w, 'plan', text);
    expect((plan.json() as { plan: { stale: unknown } }).plan.stale).toEqual({ moved: [CAP] });

    // Seventeen more exports, each of a different document, evict the old revision.
    for (let n = 0; n < SETTINGS_HELD_MAX + 1; n++) {
      w.state.set(CAP, 8 + n);
      await exportDoc(w);
    }
    const evicted = await post(w, 'apply', text);
    expect(evicted.statusCode).toBe(409);
    expect(evicted.json()).toMatchObject({ error: 'stale', moved: null });
    expect(w.writes).toEqual([]);
  });
});
