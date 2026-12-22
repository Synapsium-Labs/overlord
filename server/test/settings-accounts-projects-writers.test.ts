// Settings plan 2026-12-13, wave S4: planner and Apply cases for the accounts' and projects' settings through the REAL writers.
// One bare Fastify holds the settings doors (`registerSettingsRoutes` for the export, `registerSettingsApplyRoutes` for Check and
// Apply) over a real `CoordStore` on a fixture home and the real `gatherReadings`. The writers table is filled by
// `registerSettingWriters` from the three real factories: `accountSettingWriters` (over a fake reconciling account op that moves the
// registry's kill-switch marker and reloads the roster's `fableBilling` the way the real op does), `poolSettingWriters` (a real
// store and journal, and a ccd runner that writes or removes the project's pool file as the verb does) and `linkingSettingWriters`
// (the real store). The `projects` source lists two projects and reads their pools through the same registry files. Each case
// asserts the plan line (verdict, class, step-up, why or warning) or Apply's outcome and the store or file it moved. Neutral names
// only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { ACCOUNT_CAPS } from '../../shared/api.js';
import { parseRoster } from '../../shared/roster.js';
import type { SettingsChanges, SettingsPlan } from '../../shared/settingsDoc.js';
import { gateActorOf, type AccountActor } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { AccountOpResult } from '../src/accounts/ops.js';
import { accountSettingWriters } from '../src/accounts/settingWriters.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { authorityFold } from '../src/coord/overlordAuthority.js';
import { PoolEdgeLog } from '../src/coord/pooledgelog.js';
import { CoordStore } from '../src/coord/store.js';
import type { Runner } from '../src/exec.js';
import { localIO, type FleetIO } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { linkingSettingWriters } from '../src/linking/settingWriters.js';
import { poolSettingWriters } from '../src/poolSettingWriters.js';
import { POOLS_DIR_NAME, poolFor, readProjectPools } from '../src/pools.js';
import { refuseRoute } from '../src/refuse.js';
import { registerSettingsApplyRoutes } from '../src/settings/applyRoutes.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';
import { gatherReadings } from '../src/settings/readings.js';
import { SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { seedRoster } from './helpers.js';
import { noFreshBox } from './settingsFixture.js';

const IDENTITY = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) });
import { mkTmp } from './tmpHelpers.js';

const ENABLED = 'accounts.lane-a.enabled';
const COSTLIEST = 'accounts.lane-a.costliestClassIncluded';
const APOOL = 'accounts.lane-a.pool';
const PPOOL = 'projects.project-a.pool';
const TREAT = 'projects.project-a.treatAsPublic';

const acct = (id: string) => ({
  id, label: id, configDirSuffix: `.${id}`, exec: id === 'lane-a' ? { kind: 'upstream' } : { kind: 'generated', provider: 'anthropic' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic',
});
const ROSTER = { version: 1, accounts: [acct('lane-a'), acct('lane-b')] };

const homes: string[] = [];
const stores: CoordStore[] = [];
const apps: FastifyInstance[] = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
  for (const s of stores.splice(0)) s.db.close();
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true });
});

interface RigOpts {
  /** Whether the step-up has been taken. Default taken. */
  steppedUp?: boolean;
  /** What the account op answers for a sub (it moves the fixture only for a good answer, as the real op does). */
  accountAnswer?: (sub: string, id: string | null) => AccountOpResult;
  /** The ccd runner's verb: write the tag (default) or do nothing. */
  verb?: 'write' | 'nothing';
  /** Drop the account factory from the writers table (mutant M-a). */
  skipAccountWriters?: boolean;
  /** The projects source answers `{ok:false}`. */
  projectsUnlisted?: boolean;
  /** The roster cannot be read by the readings (the `accounts` section is unreadable). */
  rosterUnreadable?: boolean;
  /** The registry cannot be listed by the readings and the writers (every account's `enabled` is unreadable). */
  registryUnlistable?: boolean;
}

const ok: AccountOpResult = { kind: 'exited', code: 0, stdout: '{"ok":true}' };
const refusal = (error: string): AccountOpResult => ({ kind: 'exited', code: 1, stdout: JSON.stringify({ ok: false, error }) });

const rig = async (o: RigOpts = {}) => {
  const home = mkTmp('ccrc-settings-accounts-projects-');
  homes.push(home);
  seedRoster(home, ROSTER);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const cfg = loadConfig({ CCRC_HOME: home });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  stores.push(coord);
  const poolEdgeLog = new PoolEdgeLog(path.join(home, '.ccrc', 'pool-edges.log'));
  const poolsDir = path.join(home, '.cc-sessions', POOLS_DIR_NAME);
  const state = { registryUnlistable: o.registryUnlistable === true };
  const io: FleetIO = {
    ...localIO,
    readdirMeasured: (dir, ...rest) => (state.registryUnlistable && dir === cfg.registryDir
      ? Promise.resolve({ ok: false as const, reason: 'unreadable' as const }) : localIO.readdirMeasured(dir, ...rest)),
  };
  // The account op: what `ccrc account <sub>` does to the registry marker and the roster, for a good answer.
  const accountRuns: { sub: string; id: string | null; fields: Readonly<Record<string, string>> }[] = [];
  const accountOps = {
    run: async (sub: string, id: string | null, fields: Readonly<Record<string, string>>): Promise<AccountOpResult> => {
      accountRuns.push({ sub, id, fields });
      const a = (o.accountAnswer ?? (() => ok))(sub, id);
      if (a.kind === 'exited' && a.code === 0 && id !== null) {
        const marker = path.join(cfg.registryDir, `${id}-disabled`);
        if (sub === 'disable') writeFileSync(marker, '');
        if (sub === 'enable') rmSync(marker, { force: true });
        if (sub === 'set' && fields['fableBilling'] !== undefined) {
          const next = { ...ROSTER, accounts: cfg.roster.accounts.map((x) => ({
            ...acct(x.id), ...(x.id === id ? { fableBilling: fields['fableBilling'] } : x.fableBilling === null ? {} : { fableBilling: x.fableBilling }),
          })) };
          cfg.roster = parseRoster(next);
        }
      }
      return a;
    },
  };
  // The ccd runner under the pool writer: the verb writes or removes `<registry>/pools/<project>`.
  const ccdCalls: string[][] = [];
  const run: Runner = async (_cmd, args) => {
    ccdCalls.push([...args]);
    if (o.verb !== 'nothing') {
      mkdirSync(poolsDir, { recursive: true });
      const project = args[args.indexOf('--project') + 1]!;
      if (args.includes('--clear')) rmSync(path.join(poolsDir, project), { force: true });
      else writeFileSync(path.join(poolsDir, project), args[args.indexOf('--pool') + 1]!);
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const readPools = () => readProjectPools(io, cfg, (timeoutMs, signal) => io.readdir(cfg.registryDir, timeoutMs, signal), 10_000);

  const writers = new Map<string, SettingWriter>();
  if (o.skipAccountWriters !== true) {
    registerSettingWriters(writers, accountSettingWriters({
      ops: accountOps, laneOf: (id) => (cfg.roster.byId.has(id) ? { provider: 'anthropic' } : null), fleetIdentity: () => 'node-1',
      cfg, io, fleetState: () => ({ connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [ACCOUNT_CAPS[0]] }),
    }));
  }
  registerSettingWriters(writers, poolSettingWriters({
    coord, poolEdgeLog, cfg, readPool: async (name) => poolFor(await readPools(), name), runCcd: ccdRunner(run, cfg), fleetState: () => undefined,
  }));
  registerSettingWriters(writers, linkingSettingWriters({ coord, now: () => 1_800_000_000_000 }));

  const read = () => gatherReadings({
    cfg: o.rosterUnreadable === true
      ? { ...cfg, roster: { get accounts(): never { throw new Error('the roster could not be read'); } } as never } : cfg,
    io, coord, decisions: undefined,
    box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) },
    capNow: undefined,
    projects: { list: async () => (o.projectsUnlisted === true ? { ok: false as const, why: 'the projects could not all be listed' }
      : { ok: true as const, projects: await (async () => {
        const pools = await readPools();
        return ['project-a', 'project-b'].map((name) => ({ name, pool: poolFor(pools, name) }));
      })() }) },
  });

  const app = Fastify({ logger: false });
  apps.push(app);
  const t = { app, coord, home, reg, cfg, poolsDir, accountRuns, ccdCalls, writers, read, steppedUp: o.steppedUp ?? true, state };
  const gate: AccountGate = (_req, reply, ask) => {
    if (ask.stepUp === true && !t.steppedUp) { void refuseRoute(reply, 'step-up-required'); return { pass: false }; }
    return { pass: true, actor: { kind: 'device' } as unknown as AccountActor, sessionIdHash: 'h' };
  };
  const sessionAuth = () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }) as never;
  const snapshots = new SettingsSnapshots();
  registerSettingsRoutes(app, { authEnabled: true, sessionAuth, mailToken: () => null, snapshots, freshBox: noFreshBox, read });
  registerSettingsApplyRoutes(app, {
    freshBox: noFreshBox, read, snapshots, writers, gate,
    operator: (): RecordedActor => IDENTITY.operator(gateActorOf('device-a', '0123abcd')),
    serial: (fn) => fn(), authority: () => authorityFold([]), decisionRows: () => null, masker: { maskDeep: (v) => v },
  });
  return t;
};
type Rig = Awaited<ReturnType<typeof rig>>;

const markerOf = (t: Rig, id: string): boolean => existsSync(path.join(t.cfg.registryDir, `${id}-disabled`));
const tagOf = (t: Rig, project: string): string | null => {
  try { return readFileSync(path.join(t.poolsDir, project), 'utf8'); } catch { return null; }
};

/** A paste of the live export with these keys set, as JSON text. */
const pasteOf = async (t: Rig, set: Record<string, unknown>): Promise<string> => {
  const res = await t.app.inject({ method: 'GET', url: '/api/settings' });
  const doc = res.json().document as { revision: string };
  const paste: Record<string, unknown> = { version: 1, revision: doc.revision };
  for (const [p, v] of Object.entries(set)) {
    const keys = p.split('.');
    let node = paste;
    for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
    node[keys.at(-1)!] = v;
  }
  return JSON.stringify(paste, null, 2);
};
/** A changes body for the same sets: `from` is stated as null (what the live reading is not). */
const changesOf = (set: Record<string, unknown>): string => JSON.stringify({
  version: 1, changes: Object.entries(set).map(([p, to]) => ({ path: p, from: null, to })),
} satisfies SettingsChanges);

type Shape = 'paste' | 'changes';
const bodyOf = async (t: Rig, set: Record<string, unknown>, shape: Shape = 'paste'): Promise<string> =>
  shape === 'paste' ? pasteOf(t, set) : changesOf(set);
const plan = async (t: Rig, set: Record<string, unknown>, shape: Shape = 'paste') => {
  const res = await t.app.inject({ method: 'POST', url: '/api/settings/plan', payload: { text: await bodyOf(t, set, shape) } });
  return { status: res.statusCode, body: res.json() as { plan: SettingsPlan } & { error?: string; problems?: { path: string; word: string }[] } };
};
const apply = async (t: Rig, set: Record<string, unknown>, shape: Shape = 'paste') => {
  const res = await t.app.inject({ method: 'POST', url: '/api/settings/apply', payload: { text: await bodyOf(t, set, shape) } });
  return { status: res.statusCode, body: res.json() as { lines: { path: string; outcome: string; detail: string | null }[]; live: Record<string, unknown>; error?: string } };
};
const lineOf = (p: SettingsPlan, at: string) => p.lines.find((l) => l.path === at)!;
const liveAt = (live: Record<string, unknown>, p: string): unknown => p.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], live);

describe('accounts.<id>.enabled', () => {
  it('turning an account off plans `applies` with no step-up; Apply writes the marker and the live document reads false', async () => {
    const t = await rig();
    const p = await plan(t, { [ENABLED]: false });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(lineOf(p.body.plan, ENABLED)).toMatchObject({ verdict: 'applies', stepUp: false, why: null });
    expect(p.body.plan.stepUp).toBe(false);
    const r = await apply(t, { [ENABLED]: false });
    expect(r.body.lines).toEqual([{ path: ENABLED, outcome: 'applied', detail: null }]);
    expect(t.accountRuns.map((x) => [x.sub, x.id])).toEqual([['disable', 'lane-a']]);
    expect(markerOf(t, 'lane-a')).toBe(true);
    expect(markerOf(t, 'lane-b')).toBe(false);
    expect(liveAt(r.body.live, ENABLED)).toBe(false);
  });

  it('turning it on over a disabled account plans `confirm` with the step-up (yours alone, widening); Apply removes the marker', async () => {
    const t = await rig();
    writeFileSync(path.join(t.cfg.registryDir, 'lane-a-disabled'), '');
    const p = await plan(t, { [ENABLED]: true });
    expect(lineOf(p.body.plan, ENABLED)).toMatchObject({ verdict: 'confirm', stepUp: true, yoursAlone: true, cls: 'widening', why: null });
    expect(p.body.plan.stepUp).toBe(true);
    const r = await apply(t, { [ENABLED]: true });
    expect(r.body.lines).toEqual([{ path: ENABLED, outcome: 'applied', detail: null }]);
    expect(t.accountRuns.map((x) => [x.sub, x.id])).toEqual([['enable', 'lane-a']]);
    expect(markerOf(t, 'lane-a')).toBe(false);
    // On is the default, so the document spells it `null`.
    expect(liveAt(r.body.live, ENABLED)).toBeNull();
  });

  it('turning it on without the step-up is refused by the gate and writes nothing', async () => {
    const t = await rig({ steppedUp: false });
    writeFileSync(path.join(t.cfg.registryDir, 'lane-a-disabled'), '');
    const r = await apply(t, { [ENABLED]: true });
    expect([r.status, r.body.error]).toEqual([403, 'step-up-required']);
    expect(t.accountRuns).toEqual([]);
    expect(markerOf(t, 'lane-a')).toBe(true);
  });
});

describe('accounts.<id>.costliestClassIncluded', () => {
  it('true plans `confirm` with the step-up; Apply makes fableBilling `included`, and false makes it `credits`', async () => {
    const t = await rig();
    const p = await plan(t, { [COSTLIEST]: true });
    expect(lineOf(p.body.plan, COSTLIEST)).toMatchObject({ verdict: 'confirm', stepUp: true, why: null });
    const r = await apply(t, { [COSTLIEST]: true });
    expect(r.body.lines).toEqual([{ path: COSTLIEST, outcome: 'applied', detail: null }]);
    expect(t.accountRuns.map((x) => [x.sub, x.id, x.fields])).toEqual([['set', 'lane-a', { fableBilling: 'included' }]]);
    expect(t.cfg.roster.byId.get('lane-a')!.fableBilling).toBe('included');
    expect(liveAt(r.body.live, COSTLIEST)).toBe(true);

    // Back down: a narrowing asks no step-up, and the decider writes `credits`.
    const down = await plan(t, { [COSTLIEST]: false });
    expect(lineOf(down.body.plan, COSTLIEST)).toMatchObject({ verdict: 'applies', stepUp: false });
    const back = await apply(t, { [COSTLIEST]: false });
    expect(back.body.lines).toEqual([{ path: COSTLIEST, outcome: 'applied', detail: null }]);
    expect(t.cfg.roster.byId.get('lane-a')!.fableBilling).toBe('credits');
    // `credits` is the default, so the document spells it `null`.
    expect(liveAt(back.body.live, COSTLIEST)).toBeNull();
  });

  it('null over `included` writes `credits`, per the decider', async () => {
    const t = await rig();
    await apply(t, { [COSTLIEST]: true });
    const r = await apply(t, { [COSTLIEST]: null });
    expect(r.body.lines).toEqual([{ path: COSTLIEST, outcome: 'applied', detail: null }]);
    expect(t.cfg.roster.byId.get('lane-a')!.fableBilling).toBe('credits');
  });
});

describe('accounts.<id>.pool', () => {
  // The account door warns only of an unknown account (a clear over a declared pool is refused); the `unknown-pool` warning is
  // the PROJECT door's (below). So a pool name no roster account carries is no warning here, and never a refusal.
  it('a pool no roster account carries plans `applies` with no warning and no refusal; Apply sets the central edge', async () => {
    const t = await rig();
    const p = await plan(t, { [APOOL]: 'pool-z' });
    expect(lineOf(p.body.plan, APOOL)).toMatchObject({ verdict: 'applies', stepUp: false, why: null, warning: null });
    const r = await apply(t, { [APOOL]: 'pool-z' });
    expect(r.body.lines).toEqual([{ path: APOOL, outcome: 'applied', detail: null }]);
    expect(t.coord.accountPoolEdges().get('lane-a')).toEqual(['pool-z']);
    expect(liveAt(r.body.live, APOOL)).toBe('pool-z');
  });
});

describe('projects.<name>.pool', () => {
  it('plans `applies`; Apply runs the set verb and the live document reads the pool', async () => {
    const t = await rig();
    const p = await plan(t, { [PPOOL]: 'pool-a' });
    expect(lineOf(p.body.plan, PPOOL)).toMatchObject({ verdict: 'applies', stepUp: false, why: null });
    const r = await apply(t, { [PPOOL]: 'pool-a' });
    expect(r.body.lines).toEqual([{ path: PPOOL, outcome: 'applied', detail: null }]);
    expect(t.ccdCalls).toHaveLength(1);
    expect(tagOf(t, 'project-a')).toBe('pool-a');
    expect(liveAt(r.body.live, PPOOL)).toBe('pool-a');
  });

  it('a pool name no roster account carries plans `applies` with the door\'s unknown-pool warning, not a refusal', async () => {
    const t = await rig();
    const p = await plan(t, { [PPOOL]: 'pool-z' });
    const l = lineOf(p.body.plan, PPOOL);
    expect(l).toMatchObject({ verdict: 'applies', stepUp: false, why: null });
    expect(l.warning).toMatch(/no account on this box's accounts file carries that pool name/);
    const r = await apply(t, { [PPOOL]: 'pool-z' });
    expect(r.body.lines).toEqual([{ path: PPOOL, outcome: 'applied', detail: null }]);
    expect(tagOf(t, 'project-a')).toBe('pool-z');
  });

  it('a runner that exits 0 and writes nothing gives `unmeasured`, never `applied`', async () => {
    const t = await rig({ verb: 'nothing' });
    const r = await apply(t, { [PPOOL]: 'pool-a' });
    expect(r.body.lines).toHaveLength(1);
    expect(r.body.lines[0]).toMatchObject({ path: PPOOL, outcome: 'unmeasured' });
    expect(t.ccdCalls).toHaveLength(1);
    expect(tagOf(t, 'project-a')).toBeNull();
    expect(liveAt(r.body.live, PPOOL)).toBeNull();
  });
});

describe('projects.<name>.treatAsPublic', () => {
  it('true plans `confirm` (widening, fixed class); Apply stores the override `public`, and false clears it', async () => {
    const t = await rig();
    const p = await plan(t, { [TREAT]: true });
    expect(lineOf(p.body.plan, TREAT)).toMatchObject({ verdict: 'confirm', cls: 'widening', stepUp: true, why: null });
    const r = await apply(t, { [TREAT]: true });
    expect(r.body.lines).toEqual([{ path: TREAT, outcome: 'applied', detail: null }]);
    expect(t.coord.linkingOf('project-a').override).toBe('public');
    expect(liveAt(r.body.live, TREAT)).toBe(true);

    const back = await apply(t, { [TREAT]: false });
    expect(back.body.lines).toEqual([{ path: TREAT, outcome: 'applied', detail: null }]);
    expect(t.coord.linkingOf('project-a').override).toBeNull();
    expect(liveAt(back.body.live, TREAT)).toBeNull();
  });
});

describe('an account or a project the live document does not hold', () => {
  it('plans `do-it-there` with the place, and Apply reports each `skipped` and writes nothing', async () => {
    const t = await rig();
    const set = { 'accounts.lane-z.enabled': false, 'projects.project-z.pool': 'pool-a' };
    const p = await plan(t, set);
    expect(lineOf(p.body.plan, 'accounts.lane-z.enabled')).toMatchObject({ verdict: 'do-it-there', place: 'the Accounts screen' });
    expect(lineOf(p.body.plan, 'projects.project-z.pool')).toMatchObject({ verdict: 'do-it-there', place: 'Add project' });
    const r = await apply(t, set);
    expect(r.body.lines.map((l) => [l.path, l.outcome]).sort()).toEqual([['accounts.lane-z.enabled', 'skipped'], ['projects.project-z.pool', 'skipped']]);
    expect(t.accountRuns).toEqual([]);
    expect(t.ccdCalls).toEqual([]);
    expect(markerOf(t, 'lane-z')).toBe(false);
    expect(tagOf(t, 'project-z')).toBeNull();
  });
});

describe('a mark on an ancestor is refused `unmeasured`, never `moved` or `applies`', () => {
  const shapes: Shape[] = ['paste', 'changes'];
  /** Apply over a plan with a refused line: a paste is refused whole (`has-refused`), a changes body reports each line `refused`. */
  const expectRefusedWhole = (r: Awaited<ReturnType<typeof apply>>, shape: Shape, paths: string[]): void => {
    if (shape === 'paste') {
      expect([r.status, r.body.error]).toEqual([409, 'has-refused']);
      return;
    }
    expect(r.status).toBe(200);
    expect(r.body.lines.map((l) => [l.path, l.outcome]).sort()).toEqual(paths.map((p) => [p, 'refused']).sort());
    for (const l of r.body.lines) expect(l.detail).toMatch(/^unmeasured/);
  };

  it.each(shapes)('the projects section unreadable (%s): a project change plans refused and Apply writes nothing', async (shape) => {
    const t = await rig({ projectsUnlisted: true });
    const set = { [PPOOL]: 'pool-a', [TREAT]: true };
    const p = await plan(t, set, shape);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    for (const at of [PPOOL, TREAT]) {
      expect(lineOf(p.body.plan, at).verdict).toBe('refused');
      expect(lineOf(p.body.plan, at).why).toMatch(/^unmeasured/);
    }
    const r = await apply(t, set, shape);
    expectRefusedWhole(r, shape, [PPOOL, TREAT]);
    expect(t.ccdCalls).toEqual([]);
    expect(tagOf(t, 'project-a')).toBeNull();
    expect(t.coord.linkingOf('project-a').override).toBeNull();
  });

  it.each(shapes)('the accounts section unreadable (%s): an account change plans refused and Apply writes nothing', async (shape) => {
    const t = await rig({ rosterUnreadable: true });
    const set = { [ENABLED]: false, [COSTLIEST]: true, [APOOL]: 'pool-z' };
    const p = await plan(t, set, shape);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    for (const at of [ENABLED, COSTLIEST, APOOL]) {
      expect(lineOf(p.body.plan, at).verdict).toBe('refused');
      expect(lineOf(p.body.plan, at).why).toMatch(/^unmeasured/);
    }
    const r = await apply(t, set, shape);
    expectRefusedWhole(r, shape, [ENABLED, COSTLIEST, APOOL]);
    expect(t.accountRuns).toEqual([]);
    expect(markerOf(t, 'lane-a')).toBe(false);
    expect(t.coord.accountPoolEdges().size).toBe(0);
  });

  it.each(shapes)('a registry that cannot be listed leaves every `enabled` unreadable (%s): refused `unmeasured`, nothing written', async (shape) => {
    const t = await rig({ registryUnlistable: true });
    const p = await plan(t, { [ENABLED]: false }, shape);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(lineOf(p.body.plan, ENABLED)).toMatchObject({ verdict: 'refused' });
    expect(lineOf(p.body.plan, ENABLED).why).toMatch(/^unmeasured/);
    const r = await apply(t, { [ENABLED]: false }, shape);
    expectRefusedWhole(r, shape, [ENABLED]);
    expect(t.accountRuns).toEqual([]);
  });
});

describe('a mid-run box refusal', () => {
  it('plans `applies`, and Apply\'s line outcome is `refused` with the box\'s word; nothing else moves', async () => {
    const t = await rig({ accountAnswer: (sub) => (sub === 'disable' ? refusal('last-enabled-home') : ok) });
    const set = { [ENABLED]: false };
    const p = await plan(t, set);
    expect(lineOf(p.body.plan, ENABLED)).toMatchObject({ verdict: 'applies', stepUp: false });
    const r = await apply(t, set);
    expect(r.body.lines).toHaveLength(1);
    expect(r.body.lines[0]).toMatchObject({ path: ENABLED, outcome: 'refused' });
    expect(r.body.lines[0]!.detail).toMatch(/^last-enabled-home/);
    expect(t.accountRuns.map((x) => x.sub)).toEqual(['disable']);
    expect(markerOf(t, 'lane-a')).toBe(false);
    expect(liveAt(r.body.live, ENABLED)).toBeNull();
    expect(t.ccdCalls).toEqual([]);
    expect(t.coord.accountPoolEdges().size).toBe(0);
  });
});
