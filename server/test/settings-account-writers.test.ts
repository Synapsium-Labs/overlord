// Settings plan 2026-12-13, wave S4, Task 2 (C1): the account writers, `accounts.<id>.enabled` (through the `enable` and `disable`
// verbs) and `accounts.<id>.costliestClassIncluded` (through `set` as `fableBilling`), and their decider
// (`accounts/rosterFactsDecide.ts`). Real writers over fakes for the op (a recording `AccountOps` whose answer each case picks, and
// which moves the fixture's kill-switch marker or reloads its roster the way the real op does) and for the io (a registry
// listing the fixture holds, with a hook that runs just before the n-th listing). Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { ACCOUNT_CAPS } from '../../shared/api.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import type { FableBilling } from '../../shared/rosterFacts.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { gateActorOf, type AccountEventInput } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { AccountOpFields, AccountOpResult } from '../src/accounts/ops.js';
import {
  costliestClassOf, decideAccountEnabledWrite, decideCostliestWrite, decideRosterFactsSet, fableBillingOf,
} from '../src/accounts/rosterFactsDecide.js';
import { accountActorOf, accountIdOfPath, accountSettingWriters, type AccountSettingWriterDeps } from '../src/accounts/settingWriters.js';
import type { SettingWriter } from '../src/settings/ports.js';
import { disabledLanesOf } from '../src/limits.js';

const ENABLED = 'accounts.lane-a.enabled';
const COSTLIEST = 'accounts.lane-a.costliestClassIncluded';
const IDENTITY = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) });
/** The account gate's operator, as the identity adapter mints it (a literal is not one). */
const gateOperator = (label: string, hash: string): RecordedActor => IDENTITY.operator(gateActorOf(label, hash));
const ACTOR = gateOperator('device-a', '0123abcd');
/** The console sign-in's operator: an `operator` too, but its issuer is `session-cookie` and its subject `device:<label>`. */
const consoleOperator = (label: string): RecordedActor => {
  const c = IDENTITY.console(true, label);
  if (c.kind !== 'signed-in') throw new Error('not signed in');
  return c.actor;
};
const ok = (stdout = '{"ok":true}'): AccountOpResult => ({ kind: 'exited', code: 0, stdout });
const refusal = (error: string, extra: Record<string, unknown> = {}): AccountOpResult =>
  ({ kind: 'exited', code: 1, stdout: JSON.stringify({ ok: false, error, ...extra }) });

interface RigOpts {
  /** The lanes the roster holds, and each one's stored billing. */
  roster?: Record<string, FableBilling | null>;
  /** The lanes whose kill-switch marker stands at the start. */
  disabled?: readonly string[];
  caps?: readonly string[] | null;
  /** What the fake op answers; it moves the fixture's state first unless `effect` is false. */
  answer?: (sub: string, fields: AccountOpFields) => AccountOpResult;
  /** Whether a good answer actually moves the marker or the roster (false: the box said ok and nothing changed; `unset`: a
   *  `set` leaves the roster fact with no value at all). */
  effect?: boolean | 'unset';
  unlistable?: boolean;
  /** Every listing from the n-th (1-based) on fails. */
  unlistableFrom?: number;
  /** Runs just before the n-th (1-based) registry listing, so a state change lands DURING that listing. */
  beforeList?: (n: number, h: { disabled: Set<string> }) => void;
}

const rig = (o: RigOpts = {}) => {
  const disabled = new Set(o.disabled ?? []);
  const billings = new Map<string, FableBilling | null>(Object.entries(o.roster ?? { 'lane-a': null }));
  const calls: { sub: string; id: string | null; fields: AccountOpFields; stdin: Buffer | undefined }[] = [];
  const rows: AccountEventInput[] = [];
  const listed = { n: 0 };
  const cfg = {
    registryDir: '/fixture/registry',
    roster: { byId: new Map<string, { fableBilling: FableBilling | null }>() } as never,
  } as AccountSettingWriterDeps['cfg'] & { roster: { byId: Map<string, { fableBilling: FableBilling | null }> } };
  const sync = (): void => {
    cfg.roster = { byId: new Map([...billings].map(([id, fableBilling]) => [id, { fableBilling }])) } as never;
  };
  sync();
  const deps: AccountSettingWriterDeps = {
    ops: {
      run: async (sub, id, fields, stdin) => {
        calls.push({ sub, id, fields, stdin });
        const a = (o.answer ?? (() => ok()))(sub, fields);
        if (a.kind === 'exited' && a.code === 0 && o.effect !== false && id !== null) {
          if (sub === 'enable') disabled.delete(id);
          if (sub === 'disable') disabled.add(id);
          if (sub === 'set' && (fields['fableBilling'] === 'included' || fields['fableBilling'] === 'credits')) {
            billings.set(id, o.effect === 'unset' ? null : fields['fableBilling']);
            sync();
          }
        }
        return a;
      },
    },
    audit: { write: (row: AccountEventInput) => { rows.push(row); return { ok: true } as never; } },
    fleetIdentity: () => 'node-1',
    laneOf: (id) => (billings.has(id) ? { provider: 'anthropic' } : null),
    cfg,
    io: {
      readdirMeasured: async () => {
        listed.n += 1;
        o.beforeList?.(listed.n, { disabled });
        return o.unlistable === true || (o.unlistableFrom !== undefined && listed.n >= o.unlistableFrom) ? { ok: false as const, reason: 'unreadable' as const }
          : { ok: true as const, entries: [...disabled].map((id) => `${id}-disabled`).concat(['lane-a.json']) };
      },
    },
    fleetState: () => (o.caps === null ? undefined
      : { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [...(o.caps ?? [ACCOUNT_CAPS[0]])] }),
  };
  return { writers: accountSettingWriters(deps), calls, rows, listed, disabled, billings };
};

const change = (p: string, from: unknown, to: unknown): ResolvedChange => ({ path: p, from, to: { value: to } });
const writerOf = (w: ReadonlyMap<string, SettingWriter>, p: string): SettingWriter => {
  const one = w.get(p.replace(/^accounts\.[^.]+\./, 'accounts.<id>.'));
  if (one === undefined) throw new Error(`no writer for ${p}`);
  return one;
};

// ── the deciders ────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the account deciders', () => {
  it('the costliest class has ONE mapping each way: included is true, credits false, unset null', () => {
    expect(costliestClassOf('included')).toBe(true);
    expect(costliestClassOf('credits')).toBe(false);
    expect(costliestClassOf(null)).toBeNull();
    expect(fableBillingOf(true)).toBe('included');
    expect(fableBillingOf(false)).toBe('credits');
  });

  it('decideAccountEnabledWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, on)', () => {
    expect(decideAccountEnabledWrite(null, 'off', 'on')).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideAccountEnabledWrite(null, false, 'unmeasured')).toMatchObject({ kind: 'unmeasured' });
    expect(decideAccountEnabledWrite(true, false, 'off')).toMatchObject({ kind: 'moved' });
    expect(decideAccountEnabledWrite(null, true, 'on')).toEqual({ kind: 'unchanged' });
    expect(decideAccountEnabledWrite(false, false, 'off')).toEqual({ kind: 'unchanged' });
    expect(decideAccountEnabledWrite(null, false, 'on')).toEqual({ kind: 'write', write: { enable: false } });
    expect(decideAccountEnabledWrite(false, true, 'off')).toEqual({ kind: 'write', write: { enable: true } });
  });

  it('decideCostliestWrite: the body through the set door\'s own check, an unset fact reads as the default (false)', () => {
    expect(decideCostliestWrite(null, 'yes', null)).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideCostliestWrite(null, true, null)).toEqual({ kind: 'write', write: { fields: { fableBilling: 'included' } } });
    expect(decideCostliestWrite(null, false, null)).toEqual({ kind: 'unchanged' });
    expect(decideCostliestWrite(true, false, 'included')).toEqual({ kind: 'write', write: { fields: { fableBilling: 'credits' } } });
    expect(decideCostliestWrite(true, true, 'credits')).toMatchObject({ kind: 'moved' });
    expect(decideCostliestWrite(false, true, 'included')).toMatchObject({ kind: 'moved' });
  });

  it('decideRosterFactsSet keeps the door\'s refusals in order and returns the verb\'s fields and the stated account apart', () => {
    expect(decideRosterFactsSet(null)).toEqual({ ok: false, word: 'bad-request' });
    expect(decideRosterFactsSet({})).toEqual({ ok: false, word: 'bad-request' });
    expect(decideRosterFactsSet({ fableBilling: 'free' })).toEqual({ ok: false, word: 'bad-request' });
    expect(decideRosterFactsSet({ limit: '1', fableBilling: 'credits' })).toEqual({ ok: false, word: 'bad-request' });
    expect(decideRosterFactsSet({ fableBilling: 'credits', placement: 'any' })).toMatchObject({
      ok: true, fields: { placement: 'any', fableBilling: 'credits' }, stated: undefined,
    });
  });

  it('disabledLanesOf is the one narrowing of a registry listing to the lanes the kill switch holds off', () => {
    expect([...disabledLanesOf(['lane-a-disabled', 'lane-b.json', 'x-disabled-y', 'disabled'])]).toEqual(['lane-a']);
  });
});

describe('the paths and the actor the writers read', () => {
  it('the id is the segment between accounts. and the last dot', () => {
    expect(accountIdOfPath(ENABLED)).toBe('lane-a');
    expect(accountIdOfPath('accounts.lane-a.costliestClassIncluded')).toBe('lane-a');
    expect(accountIdOfPath('boxes.node-1.x')).toBeNull();
    expect(accountIdOfPath('accounts.enabled')).toBeNull();
  });

  it('the recorded actor maps back to the gate\'s `<label> <8 hex>`, split at the LAST space', () => {
    const a = accountActorOf(ACTOR);
    expect(a === null ? null : String(a)).toBe('device-a 0123abcd');
    const spaced = accountActorOf(gateOperator('My Phone 1', 'deadbeef'));
    expect(spaced).toMatchObject({ label: 'My Phone 1', idHash8: 'deadbeef' });
  });

  it('the console sign-in\'s operator is not the gate\'s: a device labelled `phone 1a2b3c4d` is refused, nothing runs and no audit row is written', async () => {
    const cookie = consoleOperator('phone 1a2b3c4d');
    expect(cookie.kind).toBe('operator');
    expect(cookie.subject).toBe('device:phone 1a2b3c4d');
    expect(accountActorOf(cookie)).toBeNull();
    const t = rig();
    const r = await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), cookie);
    expect(r.kind).toBe('unmeasured');
    expect(t.calls).toEqual([]);
    expect(t.rows).toEqual([]);
  });

  it('a non-operator actor, and a subject that is not `<label> <8 hex>`, map to nothing', () => {
    expect(accountActorOf({ kind: 'server', subject: 'device-a 0123abcd' } as unknown as RecordedActor)).toBeNull();
    expect(accountActorOf({ kind: 'operator', subject: 'device-a' } as unknown as RecordedActor)).toBeNull();
    expect(accountActorOf({ kind: 'operator', subject: 'device-a 0123abc' } as unknown as RecordedActor)).toBeNull();
    expect(accountActorOf({ kind: 'operator', subject: ' 0123abcd' } as unknown as RecordedActor)).toBeNull();
  });
});

// ── accounts.<id>.enabled ───────────────────────────────────────────────────────────────────────────────────────────────

describe('the on-or-off writer', () => {
  it('holds the two writers, by their catalogue paths', () => {
    expect([...rig().writers.keys()].sort()).toEqual(['accounts.<id>.costliestClassIncluded', 'accounts.<id>.enabled']);
  });

  it('turning an account off runs `disable`, re-measures the marker, and is applied; one audit row names the actor', async () => {
    const t = rig();
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.calls).toEqual([{ sub: 'disable', id: 'lane-a', fields: {}, stdin: undefined }]);
    expect(t.disabled.has('lane-a')).toBe(true);
    expect(t.rows).toEqual([{ act: 'disable', laneId: 'lane-a', provider: 'anthropic', outcome: 'ok', fleetIdentity: 'node-1', actor: expect.anything() }]);
    expect(String(t.rows[0]!.actor)).toBe('device-a 0123abcd');
  });

  it('turning an account on runs `enable` and is applied once the marker is gone', async () => {
    const t = rig({ disabled: ['lane-a'] });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, false, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.calls.map((c) => c.sub)).toEqual(['enable']);
    expect(t.disabled.has('lane-a')).toBe(false);
  });

  it('a refusal the box decides is the line\'s write-time outcome: refused with the route word, and the audit row says refused', async () => {
    const t = rig({ answer: () => refusal('last-enabled-home') });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR))
      .toEqual({ kind: 'refused', word: 'last-enabled-home', detail: 'last-enabled-home' });
    expect(t.rows).toMatchObject([{ act: 'disable', outcome: 'refused', code: 'last-enabled-home' }]);
    expect(t.disabled.size).toBe(0);
  });

  it('a refusal that names a reason keeps it in the detail', async () => {
    const t = rig({ disabled: ['lane-a'], answer: () => refusal('not-ready', { reason: 'not-checked' }) });
    const r = await writerOf(t.writers, ENABLED).write(change(ENABLED, false, true), ACTOR);
    expect(r).toMatchObject({ kind: 'refused', word: 'not-ready' });
    expect((r as { detail: string }).detail).toContain('not-checked');
  });

  it('an outcome the box may have changed (a lost answer) is unmeasured, never refused', async () => {
    const t = rig({ answer: () => ({ kind: 'timeout' }) });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(t.rows).toMatchObject([{ outcome: 'unknown', code: 'outcome-unknown' }]);
  });

  it('a verb that said ok and left the marker where it was is unmeasured, never applied', async () => {
    const t = rig({ effect: false });
    const r = await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect((r as { why: string }).why).toContain('reads on');
  });

  it('a registry that cannot be listed after the verb ran is unmeasured, never "on"', async () => {
    const t = rig({ unlistableFrom: 2 });
    const r = await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect((r as { why: string }).why).toContain('could not be listed');
    expect(t.calls.map((c) => c.sub)).toEqual(['disable']);
  });

  it('lists the registry twice for a write: the act\'s own for its guard, then the proof', async () => {
    const t = rig();
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.listed.n).toBe(2);
  });

  it('the live state is not the change\'s from: moved, and no op runs', async () => {
    const t = rig({ disabled: ['lane-a'] });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.calls).toEqual([]);
    expect(t.rows).toEqual([]);
  });

  it('the live state already is the requested one: unchanged, and no op runs', async () => {
    const t = rig({ disabled: ['lane-a'] });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, false, false), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(t.calls).toEqual([]);
  });

  it('a state that changes as the act lists is moved, and the op never runs (the guard asks that listing)', async () => {
    const t = rig({ beforeList: (n, h) => { if (n === 1) h.disabled.add('lane-a'); } });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.calls).toEqual([]);
    expect(t.rows).toEqual([]);
    expect(t.listed.n).toBe(1);
  });

  it('an unlistable registry is unmeasured, and no op runs', async () => {
    const t = rig({ unlistable: true });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(t.calls).toEqual([]);
  });

  it('an actor that is not the account gate\'s operator is unmeasured, and nothing is listed or run', async () => {
    const t = rig();
    const stranger = { kind: 'server', subject: 'device-a 0123abcd' } as unknown as RecordedActor;
    const r = await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), stranger);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect((r as { why: string }).why).toContain('account gate');
    expect(t.calls).toEqual([]);
    expect(t.listed.n).toBe(0);
  });

  it('a value that is not a boolean is bad-request from the check and the write', async () => {
    const t = rig();
    const w = writerOf(t.writers, ENABLED);
    expect(await w.check(change(ENABLED, null, 'off'))).toEqual({ refusal: { word: 'bad-request', detail: expect.any(String) }, warning: null });
    expect(await w.write(change(ENABLED, null, 'off'), ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(t.calls).toEqual([]);
  });

  it('check asks nothing of the box: the cap, an off-grammar id and an id the roster lacks, in the door\'s order, and a good change passes', async () => {
    const t = rig();
    const w = writerOf(t.writers, ENABLED);
    expect((await w.check(change(ENABLED, null, false))).refusal).toBeNull();
    expect((await w.check(change('accounts.lane-z.enabled', null, false))).refusal).toMatchObject({ word: 'not-found' });
    expect((await w.check(change('accounts.Lane A.enabled', null, false))).refusal).toMatchObject({ word: 'bad-account-id' });
    expect(t.listed.n).toBe(0);
    expect(t.calls).toEqual([]);
    const bare = rig({ caps: [] });
    expect((await writerOf(bare.writers, ENABLED).check(change(ENABLED, null, false))).refusal).toMatchObject({ word: 'unsupported' });
    const unknown = rig({ caps: null });
    expect((await writerOf(unknown.writers, ENABLED).check(change(ENABLED, null, false))).refusal).toMatchObject({ word: 'unsupported' });
  });

  it('the write asks the cap too: a fleet without it is refused unsupported, and no op runs', async () => {
    const t = rig({ caps: [] });
    expect(await writerOf(t.writers, ENABLED).write(change(ENABLED, null, false), ACTOR)).toMatchObject({ kind: 'refused', word: 'unsupported' });
    expect(t.calls).toEqual([]);
  });

  it('asks no step-up (the door asks none; the planner asks it for a widening)', () => {
    expect(writerOf(rig().writers, ENABLED).stepUp(change(ENABLED, false, true))).toBe(false);
  });
});

// ── accounts.<id>.costliestClassIncluded ──────────────────────────────────────────────────────────────────────────────────

describe('the costliest-class writer', () => {
  it('true sends `fableBilling: included`, asks the step-up, and is applied once the reloaded roster reads it', async () => {
    const t = rig();
    const w = writerOf(t.writers, COSTLIEST);
    expect(w.stepUp(change(COSTLIEST, null, true))).toBe(true);
    expect(await w.write(change(COSTLIEST, null, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.calls).toEqual([{ sub: 'set', id: 'lane-a', fields: { fableBilling: 'included' }, stdin: undefined }]);
    expect(t.billings.get('lane-a')).toBe('included');
    expect(t.rows).toMatchObject([{ act: 'set', laneId: 'lane-a', outcome: 'ok' }]);
    expect(String(t.rows[0]!.actor)).toBe('device-a 0123abcd');
  });

  it('false sends `credits`, with no step-up', async () => {
    const t = rig({ roster: { 'lane-a': 'included' } });
    const w = writerOf(t.writers, COSTLIEST);
    expect(w.stepUp(change(COSTLIEST, true, false))).toBe(false);
    expect(await w.write(change(COSTLIEST, true, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.calls.map((c) => c.fields)).toEqual([{ fableBilling: 'credits' }]);
    expect(t.billings.get('lane-a')).toBe('credits');
  });

  it('a roster that does not read the requested value after the op is unmeasured, never applied', async () => {
    const t = rig({ effect: false });
    const r = await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, null, true), ACTOR);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect((r as { why: string }).why).toContain('no value');
  });

  it('an unset roster fact is not re-measured as `credits` when the op changed nothing', async () => {
    const t = rig({ effect: false, roster: { 'lane-a': 'included' } });
    expect(await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, true, false), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('review 6268\'s F2: an op that exits 0 and leaves the fact unset is unmeasured for false, never applied as `credits`', async () => {
    const t = rig({ effect: 'unset', roster: { 'lane-a': 'included' } });
    expect(await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, true, false), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(t.calls.map((c) => c.fields)).toEqual([{ fableBilling: 'credits' }]);
    expect(t.billings.get('lane-a')).toBeNull();
  });

  it('the roster\'s fact is not the change\'s from: moved, and no op runs', async () => {
    const t = rig({ roster: { 'lane-a': 'included' } });
    expect(await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, false, false), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.calls).toEqual([]);
  });

  it('the fact already reads the requested value (an unset one reads as false): unchanged, no op', async () => {
    const t = rig();
    expect(await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, null, false), ACTOR)).toEqual({ kind: 'unchanged' });
    const on = rig({ roster: { 'lane-a': 'included' } });
    expect(await writerOf(on.writers, COSTLIEST).write(change(COSTLIEST, true, true), ACTOR)).toEqual({ kind: 'unchanged' });
    expect([...t.calls, ...on.calls]).toEqual([]);
  });

  it('a refusal the box decides keeps its word; a lost answer is unmeasured', async () => {
    const refused = rig({ answer: () => refusal('lane-busy') });
    expect(await writerOf(refused.writers, COSTLIEST).write(change(COSTLIEST, null, true), ACTOR)).toMatchObject({ kind: 'refused', word: 'lane-busy' });
    const lost = rig({ answer: () => ({ kind: 'lost' } as AccountOpResult) });
    expect(await writerOf(lost.writers, COSTLIEST).write(change(COSTLIEST, null, true), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('check: the same id, roster and cap refusals, and a value that is not a boolean is bad-request', async () => {
    const t = rig();
    const w = writerOf(t.writers, COSTLIEST);
    expect((await w.check(change(COSTLIEST, null, true))).refusal).toBeNull();
    expect((await w.check(change('accounts.lane-z.costliestClassIncluded', null, true))).refusal).toMatchObject({ word: 'not-found' });
    expect((await w.check(change('accounts.Lane A.costliestClassIncluded', null, true))).refusal).toMatchObject({ word: 'bad-account-id' });
    expect((await w.check(change(COSTLIEST, null, 'yes'))).refusal).toMatchObject({ word: 'bad-request' });
    const bare = rig({ caps: [] });
    expect((await writerOf(bare.writers, COSTLIEST).check(change(COSTLIEST, null, true))).refusal).toMatchObject({ word: 'unsupported' });
    expect(t.calls).toEqual([]);
  });

  it('an actor that is not the account gate\'s operator is unmeasured, and no op runs', async () => {
    const t = rig();
    const stranger = { kind: 'session', subject: 'lane-a' } as unknown as RecordedActor;
    expect(await writerOf(t.writers, COSTLIEST).write(change(COSTLIEST, null, true), stranger)).toMatchObject({ kind: 'unmeasured' });
    expect(t.calls).toEqual([]);
  });

  it('a non-boolean step-up question answers no (nothing widens)', () => {
    expect(writerOf(rig().writers, COSTLIEST).stepUp(change(COSTLIEST, null, 'yes'))).toBe(false);
  });
});
