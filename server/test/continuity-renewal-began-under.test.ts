// A renewal is made only under the renewal switch it began under (#6002). The count of the switch's changes is stored as the renewal
// begins, and every later pass, try and process compares that with the count as it is then, so a switch turned off and on again in
// between restarts nothing, whoever looks and however late. The Overlord's two route writes are in `continuity-owed-check.test.ts`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PERIOD, ccd, targetWorld, type TargetWorld } from './renewalTargetWorld.js';

afterEach(() => { vi.restoreAllMocks(); });

const ROLES = ['coordinator', 'overlord'] as const;
const HELD = [['gone', 'gone'], ['not readable', 'unreadable']] as const;
const PROCESSES = [['this process', false], ['a new process', true]] as const;
const rearm = (w: TargetWorld): void => { w.flip('off'); w.flip('live'); };
/** The renewal in flight, by what never changes while it is. */
const walk = (w: TargetWorld): readonly unknown[] => { const g = w.gen(); return [g.id, g.state, g.enteredAt, g.attempts]; };
/** A restart planned, and held because the registry could not say which conversation is there: nothing was called or claimed. */
async function heldRestart(who: (typeof ROLES)[number], how: 'gone' | 'unreadable'): Promise<{ w: TargetWorld; own: string }> {
  const w = await targetWorld(who); const p = await w.owed(); const own = w.uuid(); w.unregister(how); await w.act(p);
  expect([w.calls, w.claims(), w.gen().state]).toEqual([[], [], 'clearing']);
  return { w, own };
}

describe.each(ROLES)('a restart of the %s that the registry held', (who) => {
  describe.each(HELD)('its row %s', (_h, how) => {
    it.each(PROCESSES)('is not made by %s once renewal went off and on again, however often it is looked at', async (_p, fresh) => {
      const { w, own } = await heldRestart(who, how); const was = walk(w);
      rearm(w); w.name(own); w.wait(29_000); if (fresh) await w.reopen();
      for (let i = 0; i < 2; i += 1) { await w.pass(); expect(walk(w)).toEqual(was); expect([w.calls, w.claims()]).toEqual([[], []]); w.wait(1_000); }
      // Turned off and on once more: no second change makes the first one good.
      rearm(w); await w.pass(); expect(walk(w)).toEqual(was); expect([w.calls, w.claims()]).toEqual([[], []]);
      w.close();
    });
    it('control: renewal stays off, and it is not made', async () => {
      const { w, own } = await heldRestart(who, how); w.flip('off'); w.name(own); await w.go(4 * PERIOD); expect([w.calls, w.claims()]).toEqual([[], []]); w.close();
    });
    it.each(PROCESSES)('control: renewal stays on, and %s makes it once', async (_p, fresh) => {
      const { w, own } = await heldRestart(who, how); w.flip('live'); w.name(own); w.wait(29_000); if (fresh) await w.reopen();
      await w.pass(); expect(w.calls).toHaveLength(1); w.x.full = false; await w.go(2 * PERIOD); expect(w.calls).toHaveLength(1);
      w.close();
    });
  });
  it('a renewal that had only just begun as the switch changed comes to its restart and does not make it', async () => {
    const w = await targetWorld(who); w.x.full = true;
    for (let i = 0; i < 12 && w.gen().state === 'active'; i += 1) { w.wait(PERIOD); w.plan(); if (w.gen().state !== 'active') break; }
    expect(w.gen().state).not.toBe('active'); rearm(w);
    // The pass that takes it to its restart plans none, and says why once.
    let planned: readonly { readonly act: { readonly kind: string } }[] = []; for (let i = 0; i < 12 && w.gen().state !== 'clearing'; i += 1) { w.wait(PERIOD); w.logs.length = 0; planned = w.plan(); }
    expect(planned.filter((p) => p.act.kind === 'renew')).toEqual([]); expect(w.logs.filter((l) => l.includes('its restart is not made: renewal was switched off and on again'))).toHaveLength(1);
    expect(w.gen().state).toBe('clearing'); w.wait(1_000); await w.pass(); expect([w.calls, w.claims()]).toEqual([[], []]);
    w.close();
  });
  it.each([['and then the switch changed: that is what the log names', true], ['control: and nothing else, so busy is named', false]] as const)('a restart ccd refused as busy, %s', async (_n, changed) => {
    const w = await targetWorld(who); w.x.ccd = () => ccd(3, 'ccd: session-busy: busy — mid-turn; nothing was touched\n'); await w.act(await w.owed()); if (changed) rearm(w);
    w.logs.length = 0; for (let i = 0; i < 24 && w.gen().state === 'clearing'; i += 1) await w.go(PERIOD); expect(w.gen().state).not.toBe('clearing');
    const names = (word: string): number => w.logs.filter((l) => l.includes(word)).length; expect([names('its restart is not made: renewal was switched off and on again'), names('the session was still busy')]).toEqual(changed ? [1, 0] : [0, 1]);
    w.close();
  });
  it.each<[string, (w: TargetWorld) => void]>([
    ['what it began under is not known', (w) => { w.sql('UPDATE continuity_generations SET begunUnder = NULL'); }],
    ['the switch\'s changes cannot be read', (w) => { w.sql('ALTER TABLE renewal_scope_changes RENAME TO lost'); }],
  ])('is not planned while %s', async (_n, change) => {
    const { w, own } = await heldRestart(who, 'gone'); w.name(own); change(w); w.wait(1_000);
    expect(w.plan().filter((p) => p.act.kind === 'renew')).toEqual([]); w.close();
  });
  it.each<[string, (w: TargetWorld) => void, (w: TargetWorld) => void]>([
    ['renewal goes off and on again', rearm, () => undefined],
    ['its row cannot be read', (w) => { w.sql("UPDATE continuity_generations SET observed = 'x'"); }, () => undefined],
    ['the switch\'s changes cannot be read', (w) => { w.sql('ALTER TABLE renewal_scope_changes RENAME TO lost'); }, (w) => { w.sql('ALTER TABLE lost RENAME TO renewal_scope_changes'); }],
  ])('claims nothing when %s between the plan and the act', async (_n, change, after) => {
    const w = await targetWorld(who); const p = await w.owed(); change(w); await w.act(p); after(w);
    expect([w.calls, w.claims()]).toEqual([[], []]); w.close();
  });
  it('a renewal that begins while the switch\'s changes cannot be read is not known to be under any, and makes no restart when they can be again', async () => {
    const w = await targetWorld(who); w.x.full = true; w.sql('ALTER TABLE renewal_scope_changes RENAME TO lost');
    for (let i = 0; i < 12 && w.gen().state === 'active'; i += 1) { w.wait(PERIOD); w.plan(); }
    expect([w.gen().state === 'active', w.gen().begunUnder]).toEqual([false, null]); w.sql('ALTER TABLE lost RENAME TO renewal_scope_changes');
    for (let i = 0; i < 12 && w.gen().state !== 'clearing'; i += 1) { w.wait(PERIOD); await w.pass(); }
    expect(w.gen().state).toBe('clearing'); await w.go(2 * PERIOD); expect([w.calls, w.claims()]).toEqual([[], []]);
    w.close();
  });
  it('ends as any renewal that came to nothing does, and one that begins after that is made under the switch it began under', async () => {
    const { w, own } = await heldRestart(who, 'gone'); const id = w.gen().id; rearm(w); w.name(own);
    for (let i = 0; i < 60 && w.gen().state === 'clearing'; i += 1) await w.go(PERIOD);
    expect([w.gen().id, w.gen().state, w.calls, w.claims()]).toEqual([id, 'active', [], []]); expect(w.items()).toBe(0);
    for (let i = 0; i < 400 && w.calls.length === 0; i += 1) await w.go(PERIOD);
    expect(w.calls).toHaveLength(1);
    w.close();
  });
});
