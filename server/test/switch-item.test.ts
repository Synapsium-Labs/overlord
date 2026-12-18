// Overlord wave 311 (switch items, run 4796): the L1 decider of the operator's act on a switch item, and the raise's refusal.
// Plan `docs/superpowers/plans/2026-12-03-switch-item-act.md` §2.2. The act's route-level answers are pinned beside the
// Shadow lanes door's in `switch-item-act.test.ts`.
import { describe, it, expect } from 'vitest';
import {
  SWITCH_ITEM_ACTORS, decideSwitchItemAct, isSwitchItemActor, laneArmReadsTarget, switchItemDoneNote, switchItemRaiseRefusal, switchItemTickDetail,
} from '../src/coord/switchItem.js';
import { decideLaneArmPost, laneArmRowViewOf, type LaneArmBaseline, type LaneArmKitRead, type LaneArmRead } from '../src/coord/laneArm.js';
import { LANE_ARM_TEXT, type LaneArmChoice, type LaneArmLane } from '../../shared/lane-arm.js';
import type { ActorWire } from '../../shared/overlord-identity.js';

const OPERATOR: ActorWire = { kind: 'operator', subject: 'device-a 0123abcd', issuer: 'account-gate', strength: 'operator' };
const NOT_ENTRUSTED: readonly ActorWire[] = [
  { kind: 'session', subject: 'lane-a-project-a', issuer: 'attribution', strength: 'attributed' },
  { kind: 'server', subject: 'renewal', issuer: 'server', strength: 'attributed' },
  { kind: 'operator', subject: 'device:phone', issuer: 'session-cookie', strength: 'operator' },
  { kind: 'operator', subject: 'device-a 0123abcd', issuer: 'account-gate', strength: 'attributed' },
];
const EXISTS: LaneArmBaseline = { ok: true, exists: true };
const MISSING: LaneArmBaseline = { ok: true, exists: false };

const row = (lane: LaneArmLane, choice: string, updatedAt = 0) => laneArmRowViewOf(lane, { kind: 'row', choice, updatedAt, importedAt: null, imported: null });
const unreadable = (lane: LaneArmLane) => laneArmRowViewOf(lane, { kind: 'unreadable', detail: 'no table' } satisfies LaneArmRead);
/** The package store's measurement for a Kit row (Kit W24): what the act's door awaited before it asked. */
const KIT_OK: LaneArmKitRead = { kind: 'read', verdict: { kind: 'ok' } };
const KIT_GAPS: LaneArmKitRead = { kind: 'read', verdict: { kind: 'gaps', storeAbsent: false, gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] } };
const act = (o: { actor?: ActorWire; lane?: LaneArmLane; target?: LaneArmChoice; stored?: string; baseline?: LaneArmBaseline; confirm?: string | null; gate?: string | null; kit?: LaneArmKitRead }) => {
  const lane = o.lane ?? 'kit-launch';
  return decideSwitchItemAct({
    actor: o.actor ?? OPERATOR, action: { lane, target: o.target ?? 'live' }, row: row(lane, o.stored ?? 'shadow'),
    baseline: o.baseline ?? EXISTS, recorded: { ok: true, value: 0 }, kit: o.kit ?? KIT_OK, confirm: o.confirm ?? null, ...(o.gate === undefined ? {} : { gate: o.gate }),
  });
};

describe('who may perform a switch item', () => {
  it('the table holds one row today: the operator the account gate minted', () => {
    expect(SWITCH_ITEM_ACTORS).toEqual([{ kind: 'operator', issuer: 'account-gate', strength: 'operator' }]);
    expect(isSwitchItemActor(OPERATOR)).toBe(true);
  });

  it('every other actor is refused at the decider, before the row is read, whatever the row and target', () => {
    for (const actor of NOT_ENTRUSTED) {
      expect(isSwitchItemActor(actor), actor.subject).toBe(false);
      for (const target of ['live', 'shadow'] as const) {
        const v = act({ actor, target, stored: target === 'live' ? 'shadow' : 'live', confirm: 'kit-launch:shadow:0' });
        expect(v.kind, `${actor.kind}/${actor.issuer}/${actor.strength} ${target}`).toBe('unentrusted');
        // A row already at the target does not let it through either.
        expect(act({ actor, target, stored: target }).kind).toBe('unentrusted');
      }
    }
  });
});

describe('the act on a switch item', () => {
  it('a row that already reads the target closes the item with nothing written', () => {
    expect(act({ target: 'live', stored: 'live' })).toEqual({ kind: 'already', note: 'Kit for reviewers already read live; nothing was changed' });
    expect(act({ target: 'shadow', stored: 'shadow' })).toEqual({ kind: 'already', note: 'Kit for reviewers already read shadow; nothing was changed' });
  });

  it('otherwise the answer is the Shadow lanes decision, unchanged, for every verdict it gives', () => {
    const cases: { o: Parameters<typeof act>[0]; lane: LaneArmLane; baseline: LaneArmBaseline }[] = [
      { o: { lane: 'kit-launch', gate: 'not yet' }, lane: 'kit-launch', baseline: EXISTS },                       // gated
      { o: { lane: 'anchor-slot', baseline: MISSING, confirm: 'anchor-slot:shadow:0' }, lane: 'anchor-slot', baseline: MISSING }, // baseline-missing
      { o: { lane: 'anchor-slot', baseline: { ok: false, detail: 'no table' }, confirm: 'anchor-slot:shadow:0' }, lane: 'anchor-slot', baseline: { ok: false, detail: 'no table' } }, // unreadable
      { o: { lane: 'kit-launch' }, lane: 'kit-launch', baseline: EXISTS },                                        // confirm
      { o: { lane: 'kit-launch', confirm: 'kit-launch:shadow:0' }, lane: 'kit-launch', baseline: EXISTS },       // write live
      { o: { lane: 'kit-launch', target: 'shadow', stored: 'live' }, lane: 'kit-launch', baseline: EXISTS },     // write shadow
      { o: { lane: 'kit-launch', kit: KIT_GAPS, confirm: 'kit-launch:shadow:0' }, lane: 'kit-launch', baseline: EXISTS },   // kit-store, even with the key
      { o: { lane: 'kit-launch-worker', kit: { kind: 'not-asked' } }, lane: 'kit-launch-worker', baseline: EXISTS },        // not measured
    ];
    const kinds = new Set<string>();
    for (const c of cases) {
      const got = act(c.o);
      const target = c.o.target ?? 'live';
      const want = decideLaneArmPost({
        request: { lane: c.lane, choice: target, ...(c.o.confirm === undefined || c.o.confirm === null ? {} : { confirm: c.o.confirm }) },
        row: row(c.lane, c.o.stored ?? 'shadow'), signedIn: true, baseline: c.baseline, recorded: { ok: true, value: 0 }, kit: c.o.kit ?? KIT_OK,
        ...(c.o.gate === undefined ? {} : { gate: c.o.gate }),
      });
      expect(got).toEqual(want);
      kinds.add(got.kind);
    }
    expect([...kinds].sort()).toEqual(['baseline-missing', 'confirm', 'gated', 'kit-store', 'unreadable', 'write']);
  });

  it('Kit W24: the act on a Kit launch row refuses kit-store while the package store lacks a package, as the card\'s door does', () => {
    const refused = act({ lane: 'kit-launch-worker', kit: KIT_GAPS, confirm: 'kit-launch-worker:shadow:0' });
    expect(refused).toEqual({ kind: 'kit-store', detail: expect.stringContaining('pkg-a@src-a'), gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] });
    // A door that did not measure it refuses a Kit row's Live as unreadable; an ok measurement goes on to the key and the write.
    expect(act({ lane: 'kit-launch-worker', kit: { kind: 'not-asked' }, confirm: 'kit-launch-worker:shadow:0' })).toMatchObject({ kind: 'unreadable' });
    expect(act({ lane: 'kit-launch-worker', confirm: 'kit-launch-worker:shadow:0' })).toEqual({ kind: 'write', lane: 'kit-launch-worker', choice: 'live' });
    // Shadow never asks, and a row that is no Kit launch row never does.
    expect(act({ lane: 'kit-launch-worker', target: 'shadow', stored: 'live', kit: { kind: 'not-asked' } })).toEqual({ kind: 'write', lane: 'kit-launch-worker', choice: 'shadow' });
    expect(act({ lane: 'roster-card', kit: { kind: 'not-asked' }, confirm: 'roster-card:shadow:0' })).toEqual({ kind: 'write', lane: 'roster-card', choice: 'live' });
  });

  it('an unreadable row never reads a target, so it goes to the decision, which refuses it', () => {
    const v = decideSwitchItemAct({ actor: OPERATOR, action: { lane: 'kit-launch', target: 'shadow' }, row: unreadable('kit-launch'), baseline: EXISTS, recorded: { ok: true, value: 0 }, kit: KIT_OK, confirm: null });
    expect(v).toEqual({ kind: 'unreadable', detail: 'no table' });
  });
});

describe('the raise of a switch item', () => {
  it('refuses an unreadable row, a row already at the target, and Live on a gated row; passes otherwise', () => {
    expect(switchItemRaiseRefusal(unreadable('kit-launch'), 'live')).toEqual({ why: 'state-unreadable', detail: 'no table' });
    expect(switchItemRaiseRefusal(row('kit-launch', 'live'), 'live')).toEqual({ why: 'lane-already', detail: 'Kit for reviewers already reads live' });
    expect(switchItemRaiseRefusal(row('kit-launch', 'shadow'), 'shadow')).toEqual({ why: 'lane-already', detail: 'Kit for reviewers already reads shadow' });
    expect(switchItemRaiseRefusal(row('kit-launch', 'shadow'), 'live', 'not yet')).toEqual({ why: 'lane-gated', detail: 'not yet' });
    expect(switchItemRaiseRefusal(row('approval-park', 'shadow'), 'live')?.why).toBe('lane-gated');
    // Shadow is never gated, and an ungated Live passes.
    expect(switchItemRaiseRefusal(row('approval-park', 'live'), 'shadow', 'not yet')).toBeNull();
    expect(switchItemRaiseRefusal(row('kit-launch', 'shadow'), 'live')).toBeNull();
  });

  it('reads a target only on an exact stored choice', () => {
    expect(laneArmReadsTarget(row('kit-launch', 'live'), 'live')).toBe(true);
    expect(laneArmReadsTarget(row('kit-launch', 'later'), 'shadow')).toBe(false);
    expect(laneArmReadsTarget(laneArmRowViewOf('kit-launch', { kind: 'absent' }), 'shadow')).toBe(false);
  });
});

describe('the words', () => {
  it('the done note and the refused tick name the row and the tap', () => {
    expect(switchItemDoneNote({ lane: 'kit-gateway', target: 'live' }, false)).toBe(`${LANE_ARM_TEXT.rows['kit-gateway'].legend} set live`);
    expect(switchItemDoneNote({ lane: 'kit-gateway', target: 'shadow' }, false)).toBe(`${LANE_ARM_TEXT.rows['kit-gateway'].legend} set to shadow`);
    expect(switchItemTickDetail(842, { target: 'live' })).toContain('use Set live');
    expect(switchItemTickDetail(842, { target: 'shadow' })).toContain('use Set to shadow');
  });
});
