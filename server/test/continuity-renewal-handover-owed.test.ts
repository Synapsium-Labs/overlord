// A handover request that was certainly not sent stays owed (#6002, review 6799 F1): the step that waits for the note asks once at its
// start, and a registry that could not say then which conversation runs made that the end of it, with the restart still to come.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlannedAct } from '../src/continuity/generationsLane.js';
import { PERIOD, targetWorld, uuidOf, type TargetWorld } from './renewalTargetWorld.js';

afterEach(() => { vi.restoreAllMocks(); });
const WHO = ['coordinator', 'overlord'] as const;
const asks = (w: TargetWorld): number => (w.s.db.prepare("SELECT count(*) AS n FROM mail WHERE subject = 'handover'").get() as { n: number }).n;
const ofAsk = (p: readonly PlannedAct[]): readonly PlannedAct[] => p.filter((a) => a.act.kind === 'ask-handover');
const NEVER = 'its handover note was never asked for';

/** A quiet session with an install waiting, walked every 30 s to the step that waits for its note; that pass's plan, not taken. */
async function toAsk(who: typeof WHO[number]): Promise<{ w: TargetWorld; p: readonly PlannedAct[] }> {
  const w = await targetWorld(who); w.x.quiet = true; vi.spyOn(Date, 'now').mockImplementation(() => w.now());
  for (let i = 0; i < 90; i += 1) {
    w.wait(PERIOD); const p = w.plan(); if (ofAsk(p).length > 0) { expect([w.gen().state, asks(w)]).toEqual(['checkpointed', 0]); return { w, p }; }
    await w.act(p);
  }
  throw new Error('no handover was asked for');
}
/** Passes 30 s apart while the step stands; how many it took. */
async function toRestart(w: TargetWorld): Promise<number> {
  let n = 0; while (w.gen().state === 'checkpointed' && n < 12) { n += 1; await w.go(PERIOD); } return n;
}

describe.each(WHO)('the handover request of the %s', (who) => {
  type Look = (w: TargetWorld, p: readonly PlannedAct[]) => Promise<unknown>;
  const healthy = (w: TargetWorld): void => { w.x.lag = 0; w.name(w.uuid()); };
  const LOST: [string, Look][] = [
    ['the registry has no row', async (w, p) => { w.unregister('gone'); await w.act(p); }],
    ['the registry\'s row cannot be read', async (w, p) => { w.unregister('unreadable'); await w.act(p); }],
    ['the act is never taken', async () => undefined],
    ['the registry takes 2.2 s', async (w, p) => { w.x.lag = 2_200; await w.act(p); }],
  ];
  describe.each([['the same server', false], ['a new one', true]] as const)('%s', (_s, reopen) => {
    it.each(LOST)('at the first look %s: a later pass of the step asks, once', async (_n, look) => {
      const { w, p } = await toAsk(who); await look(w, p); expect(asks(w)).toBe(0);
      if (reopen) await w.reopen(); healthy(w);
      await w.go(PERIOD); expect([asks(w), w.gen().state]).toEqual([1, 'checkpointed']);
      await toRestart(w); expect([asks(w), w.calls.length]).toEqual([1, 1]); expect(w.logs.filter((l) => l.includes(NEVER))).toEqual([]);
      w.close();
    });
    it.each([0, 50])('control: a registry that answers in %i ms is asked about once, and no later pass asks again', async (lag) => {
      const { w, p } = await toAsk(who); w.x.lag = lag; await w.act(p); expect(asks(w)).toBe(1);
      if (reopen) await w.reopen(); healthy(w);
      // The request's own deadline is as it was: six passes, and then the restart.
      expect(await toRestart(w)).toBe(6); expect([asks(w), w.calls.length]).toEqual([1, 1]);
      w.close();
    });
    it.each(['delivered', 'acked', 'rejected'])('one whose mail is %s by the next pass is not sent a second time', async (state) => {
      const { w, p } = await toAsk(who); await w.act(p); w.sql(`UPDATE mail_deliveries SET state = '${state}'`);
      if (reopen) await w.reopen();
      await toRestart(w); expect(asks(w)).toBe(1);
      w.close();
    });
  });
  it.each<[string, (now: number) => string]>([
    ['is still out', () => "state = 'queued'"], ['was delivered during it', (now) => `state = 'rejected', deliveredAt = ${now}`], ['was answered during it', (now) => `state = 'acked', deliveredAt = 1, ackedAt = ${now}`],
  ])('an earlier renewal\'s request that %s is this step\'s', async (_n, set) => {
    const { w, p } = await toAsk(who); await w.act(p); w.sql('UPDATE mail SET at = 1'); w.sql(`UPDATE mail_deliveries SET ${set(w.now())}`);
    w.wait(PERIOD); expect(ofAsk(w.plan())).toEqual([]); await toRestart(w); expect(asks(w)).toBe(1);
    w.close();
  });
  it('one of an earlier renewal, answered before this step began, is not this step\'s', async () => {
    const { w, p } = await toAsk(who); await w.act(p); w.sql("UPDATE mail SET at = 1"); w.sql("UPDATE mail_deliveries SET state = 'acked', deliveredAt = 1, ackedAt = 1");
    await w.go(PERIOD); expect(asks(w)).toBe(2);
    w.close();
  });
  it('two looks at once ask once', async () => {
    const { w, p } = await toAsk(who); w.x.lag = 50; w.wait(PERIOD); const again = w.plan(); expect(ofAsk(again)).toHaveLength(1);
    await Promise.all([w.act(p), w.act(again)]); w.sql("UPDATE mail_deliveries SET state = 'acked'"); await w.act(again); expect(asks(w)).toBe(1);
    w.close();
  });
  it('another conversation is never asked, and the step ends by its own deadline with a line that says so', async () => {
    const { w, p } = await toAsk(who); const own = w.uuid(); w.name(uuidOf(77)); await w.act(p);
    await w.go(5 * PERIOD); w.wait(PERIOD); const last = w.plan(); expect([w.gen().state, ofAsk(last)]).toEqual(['clearing', []]);
    expect(asks(w)).toBe(0); expect(w.logs.filter((l) => l.includes(NEVER))).toHaveLength(1);
    // Past the step, the same plan asks nobody either.
    w.name(own); await w.act(p); expect(asks(w)).toBe(0);
    w.close();
  });
  it('a note that is already written is not asked for, though the session is still at work', async () => {
    const { w } = await toAsk(who); w.x.atWork = true; vi.spyOn(w.s, 'handoverOf').mockReturnValue({ ok: true, handover: { at: w.now(), note: {} } } as never);
    w.wait(PERIOD); expect(ofAsk(w.plan())).toEqual([]); expect(w.gen().state).toBe('checkpointed');
    w.close();
  });
  it('whether it was asked cannot be read: nothing is sent, and the next pass that can read it asks', async () => {
    const { w, p } = await toAsk(who); w.sql('ALTER TABLE mail_deliveries RENAME TO lost'); await w.act(p); w.wait(PERIOD); expect(ofAsk(w.plan())).toEqual([]);
    w.sql('ALTER TABLE lost RENAME TO mail_deliveries'); await w.go(PERIOD); expect(asks(w)).toBe(1);
    w.close();
  });
});
