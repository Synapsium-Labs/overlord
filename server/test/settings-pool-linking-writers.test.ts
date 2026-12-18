// Settings plan 2026-12-13, wave S4, Task 2 (settings-2c): the pool doors' and the linking door's deciders, acts and settings
// writers, over a real `CoordStore` on a fixture `coord.db`, the real local io on a fixture registry, and a recording fake `ccd`.
// The doors themselves are pinned by `settings-accounts-projects-characterization.test.ts`, which stays unchanged.
//
// Per writer: the check (refusal, warning), the write (applied only for a state re-measured, unchanged, moved, unmeasured,
// refused), and each guard with its race. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ProjectLinkingWire } from '../../shared/api.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { PoolEdgeLog } from '../src/coord/pooledgelog.js';
import { CoordStore } from '../src/coord/store.js';
import type { Runner } from '../src/exec.js';
import type { FleetState } from '../src/fleetstate.js';
import { localIO, type FleetIO } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { applyLinkingWrite, linkingSettingWriters } from '../src/linking/settingWriters.js';
import {
  decideTreatAsPublicWrite, overridePrivatePublicVerdict, treatAsPublicBody, treatAsPublicGuard,
} from '../src/linking/policy.js';
import { decideAccountPoolWrite, decideProjectPoolWrite, type PoolLive } from '../src/poolSettingDecide.js';
import { applyAccountPools, applyProjectPool, poolSettingWriters, type PoolSettingWriterDeps } from '../src/poolSettingWriters.js';
import { POOLS_DIR_NAME, poolFor, readProjectPools } from '../src/pools.js';
import { CCD_ARGV } from '../src/ccdargv.js';
import { seedRoster } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const ACCOUNT = 'accounts.<id>.pool';
const PROJECT = 'projects.<name>.pool';
const TREAT = 'projects.<name>.treatAsPublic';
const ACTOR = { kind: 'operator', subject: 'device-a 0123abcd' } as unknown as RecordedActor;
const WS = '00000000-0000-4000-8000-000000000001';
const NOW = 1_790_000_000_000;
const VERB = CCD_ARGV.projectPoolClear('project-a')[0]!;

const acct = (id: string, pool?: string) => ({
  id, label: id, configDirSuffix: `.${id}`, exec: id === 'acct-a' ? { kind: 'upstream' } : { kind: 'generated', provider: 'anthropic' },
  homeAble: true, hue: 'cyan', telemetry: 'anthropic',
  ...(pool === undefined ? {} : { pool }),
});
/** `acct-a` carries no pool; `acct-b` DECLARES `pool-d` in the accounts file. */
const ROSTER = { version: 1, accounts: [acct('acct-a'), acct('acct-b', 'pool-d')] };

const homes: string[] = [];
const stores: CoordStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.db.close();
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true });
});

const change = (path_: string, from: unknown, to: unknown): ResolvedChange => ({ path: path_, from, to: { value: to } });

interface Rig {
  readonly home: string;
  readonly coord: CoordStore;
  readonly poolEdgeLog: PoolEdgeLog;
  readonly cfg: ReturnType<typeof loadConfig>;
  readonly poolsDir: string;
  /** The argv every ccd call carried, in order. */
  readonly calls: string[][];
  /** Every registry listing the act made, in order, with the count of ccd calls made before it. */
  readonly listings: number[];
}

interface RigOpts {
  /** What the fake verb does: write the tag (the default), do nothing (a box that declines), or write these bytes. */
  readonly verb?: 'write' | 'nothing' | { readonly bytes: string };
  readonly ccdCode?: number;
  readonly verbs?: readonly string[] | null;
  /** Runs before the n-th (1-based) registry listing, so a change can land just before the act's read. */
  readonly beforeListing?: (n: number, rig: Rig) => void;
}

function rig(opts: RigOpts = {}): { rig: Rig; poolDeps: PoolSettingWriterDeps } {
  const home = mkTmp('ccrc-settings-pool-linking-');
  homes.push(home);
  seedRoster(home, ROSTER);
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const cfg = loadConfig({ CCRC_HOME: home });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  stores.push(coord);
  const poolEdgeLog = new PoolEdgeLog(path.join(home, '.ccrc', 'pool-edges.log'));
  const poolsDir = path.join(home, '.cc-sessions', POOLS_DIR_NAME);
  const calls: string[][] = [];
  const listings: number[] = [];
  const run: Runner = async (_cmd, args) => {
    calls.push([...args]);
    if (opts.ccdCode !== undefined && opts.ccdCode !== 0) {
      return { ran: true, code: opts.ccdCode, stdout: '', stderr: 'ccd: pool tag for project-a is malformed' };
    }
    const mode = opts.verb ?? 'write';
    if (mode !== 'nothing') {
      mkdirSync(poolsDir, { recursive: true });
      const at = args.indexOf('--project');
      const project = args[at + 1]!;
      if (args.includes('--clear')) rmSync(path.join(poolsDir, project), { force: true });
      else writeFileSync(path.join(poolsDir, project), mode === 'write' ? args[args.indexOf('--pool') + 1]! : mode.bytes);
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const r: Rig = { home, coord, poolEdgeLog, cfg, poolsDir, calls, listings };
  let n = 0;
  const io: FleetIO = {
    ...localIO,
    readdir: (dir, ...rest) => {
      if (dir === cfg.registryDir) {
        n += 1;
        listings.push(calls.length);
        opts.beforeListing?.(n, r);
      }
      return localIO.readdir(dir, ...rest);
    },
  };
  const state: Pick<FleetState, 'ccdVerbs'> | undefined = opts.verbs === undefined ? undefined : { ccdVerbs: opts.verbs === null ? null : [...opts.verbs] };
  const poolDeps: PoolSettingWriterDeps = {
    coord, poolEdgeLog, cfg, runCcd: ccdRunner(run, cfg), fleetState: () => state,
    // The route's own reader (`server.ts` builds the same closure for the door), over the counting io above.
    readPool: async (project) => poolFor(await readProjectPools(
      io, cfg, (timeoutMs, signal) => io.readdir(cfg.registryDir, timeoutMs, signal), 10_000,
    ), project),
  };
  return { rig: r, poolDeps };
}

const writerOf = (deps: PoolSettingWriterDeps, p: string) => poolSettingWriters(deps).get(p)!;
const tagOf = (r: Rig, project: string): string | null => {
  try { return readFileSync(path.join(r.poolsDir, project), 'utf8'); } catch { return null; }
};
const tag = (r: Rig, project: string, name: string): void => {
  mkdirSync(r.poolsDir, { recursive: true });
  writeFileSync(path.join(r.poolsDir, project), name);
};

// ── the pool deciders ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the pool write deciders', () => {
  const at = (pool: string | null): PoolLive => ({ kind: 'measured', pool });
  it('answers the account body refusal, unmeasured, moved, unchanged, then the write, in that order', () => {
    expect(decideAccountPoolWrite(null, 'Bad Name', at(null), null)).toMatchObject({ kind: 'refused', word: 'bad-pool-name' });
    expect(decideAccountPoolWrite(null, 7, at(null), null)).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideAccountPoolWrite(null, 'pool-a', { kind: 'unmeasured', why: 'x' }, null)).toEqual({ kind: 'unmeasured', why: 'x' });
    expect(decideAccountPoolWrite(null, 'pool-a', at('pool-b'), null)).toMatchObject({ kind: 'moved' });
    expect(decideAccountPoolWrite('pool-b', 'pool-b', at('pool-b'), null)).toEqual({ kind: 'unchanged' });
    expect(decideAccountPoolWrite(null, 'pool-a', at(null), null)).toEqual({ kind: 'write', pools: ['pool-a'] });
    expect(decideAccountPoolWrite('pool-a', null, at('pool-a'), null)).toEqual({ kind: 'write', pools: [] });
    // `from` is read by `documentValue`: an absent `from` is the default, none.
    expect(decideAccountPoolWrite(undefined, 'pool-a', at(null), null)).toEqual({ kind: 'write', pools: ['pool-a'] });
  });
  it('refuses a clear over a declared pool, whatever the live pool, but writes the declared pool\'s own name', () => {
    const declared = at('pool-a');
    expect(decideAccountPoolWrite('pool-a', null, declared, 'pool-a')).toMatchObject({ kind: 'refused', word: 'declared-pool' });
    expect(decideAccountPoolWrite('pool-b', null, at('pool-b'), 'pool-a')).toMatchObject({ kind: 'refused', word: 'declared-pool' });
    expect(decideAccountPoolWrite(null, null, at('pool-a'), 'pool-a')).toMatchObject({ kind: 'refused', word: 'declared-pool' });
    expect(decideAccountPoolWrite('pool-b', 'pool-a', at('pool-b'), 'pool-a')).toEqual({ kind: 'write', pools: ['pool-a'] });
    expect(decideAccountPoolWrite('pool-a', null, at('pool-a'), null)).toEqual({ kind: 'write', pools: [] });
  });
  it('answers the project body refusal, unmeasured, moved, unchanged, then the write', () => {
    expect(decideProjectPoolWrite(null, undefined, at(null))).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideProjectPoolWrite(null, 'Bad Name', at(null))).toMatchObject({ kind: 'refused', word: 'bad-pool-name' });
    expect(decideProjectPoolWrite(null, 'pool-a', { kind: 'unmeasured', why: 'y' })).toEqual({ kind: 'unmeasured', why: 'y' });
    expect(decideProjectPoolWrite(null, 'pool-a', at('pool-b'))).toMatchObject({ kind: 'moved' });
    expect(decideProjectPoolWrite('pool-a', 'pool-a', at('pool-a'))).toEqual({ kind: 'unchanged' });
    expect(decideProjectPoolWrite(null, 'pool-a', at(null))).toEqual({ kind: 'write', pool: 'pool-a' });
    expect(decideProjectPoolWrite('pool-a', null, at('pool-a'))).toEqual({ kind: 'write', pool: null });
  });
});

// ── an account's pool ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('accounts.<id>.pool', () => {
  it('sets a pool: applied only for the resolved pool re-read, one epoch step', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    const c = change('accounts.acct-a.pool', null, 'pool-a');
    expect(await w.check(c)).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(c)).toBe(false);
    const epoch = r.coord.poolEpoch().epoch;
    expect(await w.write(c, ACTOR)).toEqual({ kind: 'applied' });
    expect(r.coord.accountPoolEdges().get('acct-a')).toEqual(['pool-a']);
    expect(r.coord.poolEpoch().epoch).toBe(epoch + 1);
  });

  it('clears a pool: the central edge is gone and the account reads none', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    await w.write(change('accounts.acct-a.pool', null, 'pool-a'), ACTOR);
    expect(await w.write(change('accounts.acct-a.pool', 'pool-a', null), ACTOR)).toEqual({ kind: 'applied' });
    expect(r.coord.accountPoolEdges().has('acct-a')).toBe(false);
  });

  it('a central pool beats the declared one: setting over a declared pool is applied', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    // The document reads the RESOLVED pool, so `acct-b` reads its declared `pool-d`.
    expect(await w.write(change('accounts.acct-b.pool', 'pool-d', 'pool-a'), ACTOR)).toEqual({ kind: 'applied' });
    expect(r.coord.accountPoolEdges().get('acct-b')).toEqual(['pool-a']);
  });

  it('null over an account that declares a pool is refused declared-pool in check and in write, with no edge, journal line or epoch change (central pool-a over declared pool-d)', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    await w.write(change('accounts.acct-b.pool', 'pool-d', 'pool-a'), ACTOR);
    const c = change('accounts.acct-b.pool', 'pool-a', null);
    const epoch = r.coord.poolEpoch().epoch;
    const journal = readFileSync(path.join(r.home, '.ccrc', 'pool-edges.log'), 'utf8');
    const checked = await w.check(c);
    expect(checked.refusal).toMatchObject({ word: 'declared-pool' });
    expect(checked.refusal!.detail).toContain('pool-d');
    expect(checked.refusal!.detail).toContain('accounts file');
    expect(await w.write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'declared-pool' });
    expect(r.coord.accountPoolEdges().get('acct-b')).toEqual(['pool-a']);
    expect(r.coord.poolEpoch().epoch).toBe(epoch);
    expect(readFileSync(path.join(r.home, '.ccrc', 'pool-edges.log'), 'utf8')).toBe(journal);
  });

  it('null over a declared pool with no central edge is refused the same way, and nothing is written', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    const c = change('accounts.acct-b.pool', 'pool-d', null);
    const epoch = r.coord.poolEpoch().epoch;
    expect((await w.check(c)).refusal).toMatchObject({ word: 'declared-pool' });
    expect(await w.write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'declared-pool' });
    expect(r.coord.accountPoolEdges().has('acct-b')).toBe(false);
    expect(r.coord.poolEpoch().epoch).toBe(epoch);
    expect(existsSync(path.join(r.home, '.ccrc', 'pool-edges.log'))).toBe(false);
  });

  it('an unrostered account warns unknown-account, never a refusal, and still writes', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    const c = change('accounts.acct-z.pool', null, 'pool-a');
    const checked = await w.check(c);
    expect(checked.refusal).toBeNull();
    expect(checked.warning).toMatch(/^unknown-account/);
    expect(await w.write(c, ACTOR)).toEqual({ kind: 'applied' });
    expect(r.coord.accountPoolEdges().get('acct-z')).toEqual(['pool-a']);
  });

  it('refuses a pool name off the grammar and an id off the grammar, with the door\'s words and no write', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    const epoch = r.coord.poolEpoch().epoch;
    const badName = change('accounts.acct-a.pool', null, 'Bad Name');
    expect((await w.check(badName)).refusal).toMatchObject({ word: 'bad-pool-name' });
    expect(await w.write(badName, ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-pool-name' });
    const badId = change('accounts.acct%20a.pool', null, 'pool-a');
    expect((await w.check(badId)).refusal).toMatchObject({ word: 'bad-account-id' });
    expect(await w.write(badId, ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-account-id' });
    expect(r.coord.poolEpoch().epoch).toBe(epoch);
  });

  it('is moved when the resolved pool is not the change\'s from, and unchanged when it already reads the value', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, ACCOUNT);
    await w.write(change('accounts.acct-a.pool', null, 'pool-b'), ACTOR);
    const epoch = r.coord.poolEpoch().epoch;
    expect(await w.write(change('accounts.acct-a.pool', null, 'pool-a'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change('accounts.acct-a.pool', 'pool-b', 'pool-b'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(r.coord.accountPoolEdges().get('acct-a')).toEqual(['pool-b']);
    expect(r.coord.poolEpoch().epoch).toBe(epoch);
  });

  it('refuses not-configured in the door\'s word on a server with no store or no journal', async () => {
    const { poolDeps } = rig();
    const w = writerOf({ ...poolDeps, coord: undefined }, ACCOUNT);
    const c = change('accounts.acct-a.pool', null, 'pool-a');
    expect((await w.check(c)).refusal).toMatchObject({ word: 'not-configured' });
    expect(await w.write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'not-configured' });
  });

  it('the act answers the store\'s own refusal for two pools, never a silent success', () => {
    const { rig: r } = rig();
    const done = applyAccountPools({ coord: r.coord, poolEdgeLog: r.poolEdgeLog }, 'acct-a', ['pool-a', 'pool-b']);
    expect(done).toMatchObject({ ok: false, error: 'multi-pool-not-supported' });
    expect(r.coord.accountPoolEdges().has('acct-a')).toBe(false);
  });
});

// ── a project's pool ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('projects.<name>.pool', () => {
  it('sets a pool through the set argv entry and answers applied only for the tag it read back', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, PROJECT);
    const c = change('projects.project-a.pool', null, 'pool-a');
    // `pool-a` is no rostered account's pool here: a warning, not a refusal.
    expect(await w.check(c)).toMatchObject({ refusal: null, warning: expect.stringMatching(/^unknown-pool/) });
    expect(await w.check(change('projects.project-a.pool', null, 'pool-d'))).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(c)).toBe(false);
    expect(await w.write(c, ACTOR)).toEqual({ kind: 'applied' });
    expect(r.calls).toEqual([[VERB, '--project', 'project-a', '--pool', 'pool-a']]);
    expect(tagOf(r, 'project-a')).toBe('pool-a');
  });

  it('clears a pool through the clear argv entry', async () => {
    const { rig: r, poolDeps } = rig();
    tag(r, 'project-a', 'pool-a');
    const w = writerOf(poolDeps, PROJECT);
    expect(await w.write(change('projects.project-a.pool', 'pool-a', null), ACTOR)).toEqual({ kind: 'applied' });
    expect(r.calls).toEqual([[VERB, '--project', 'project-a', '--clear']]);
    expect(tagOf(r, 'project-a')).toBeNull();
  });

  it('check says unsupported on a box whose ccd lacks the verb, and the write sends nothing', async () => {
    const { rig: r, poolDeps } = rig({ verbs: ['swap'] });
    const w = writerOf(poolDeps, PROJECT);
    const c = change('projects.project-a.pool', null, 'pool-a');
    expect((await w.check(c)).refusal).toMatchObject({ word: 'unsupported' });
    expect(await w.write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'unsupported' });
    expect(r.calls).toEqual([]);
  });

  it('an absent verb list is no evidence: it proceeds', async () => {
    const { rig: r, poolDeps } = rig({ verbs: null });
    expect(await writerOf(poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR)).toEqual({ kind: 'applied' });
    expect(r.calls.length).toBe(1);
  });

  it('a ccd failure is refused with word fleetFailed and the stripped stderr as detail', async () => {
    const { poolDeps } = rig({ ccdCode: 1 });
    const done = await writerOf(poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR);
    expect(done).toMatchObject({ kind: 'refused', word: 'fleetFailed' });
    expect((done as { detail: string }).detail).toContain('pool tag for project-a is malformed');
  });

  it('a re-read that does not show the requested tag is unmeasured, naming what it reads', async () => {
    const { poolDeps } = rig({ verb: 'nothing' });
    const done = await writerOf(poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR);
    expect(done).toMatchObject({ kind: 'unmeasured' });
    expect((done as { why: string }).why).toContain('none');
    // A tag the box wrote that does not parse is unmeasured too (malformed), never untagged.
    const bad = rig({ verb: { bytes: 'Not A Pool' } });
    const again = await writerOf(bad.poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR);
    expect(again).toMatchObject({ kind: 'unmeasured' });
    expect((again as { why: string }).why).toContain('malformed');
  });

  it('a clear whose tag is still there is unmeasured', async () => {
    const { rig: r, poolDeps } = rig({ verb: 'nothing' });
    tag(r, 'project-a', 'pool-a');
    expect(await writerOf(poolDeps, PROJECT).write(change('projects.project-a.pool', 'pool-a', null), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('unknown-pool is a warning on the line, never a refusal; a rostered pool and a clear carry none', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, PROJECT);
    const unknown = await w.check(change('projects.project-a.pool', null, 'pool-zzz'));
    expect(unknown.refusal).toBeNull();
    expect(unknown.warning).toMatch(/^unknown-pool/);
    expect((await w.check(change('projects.project-a.pool', null, 'pool-d'))).warning).toBeNull();
    expect((await w.check(change('projects.project-a.pool', 'pool-d', null))).warning).toBeNull();
    // It writes all the same.
    expect(await w.write(change('projects.project-a.pool', null, 'pool-zzz'), ACTOR)).toEqual({ kind: 'applied' });
    expect(tagOf(r, 'project-a')).toBe('pool-zzz');
  });

  it('refuses a body off the door\'s shape before any I/O', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, PROJECT);
    expect((await w.check(change('projects.project-a.pool', null, 'Bad Name'))).refusal).toMatchObject({ word: 'bad-pool-name' });
    expect(await w.write(change('projects.project-a.pool', null, 7), ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(r.calls).toEqual([]);
    expect(r.listings).toEqual([]);
  });

  it('is moved when the live tag is not the change\'s from, unchanged when it already reads the value, unmeasured when unreadable', async () => {
    const { rig: r, poolDeps } = rig();
    const w = writerOf(poolDeps, PROJECT);
    tag(r, 'project-a', 'pool-b');
    expect(await w.write(change('projects.project-a.pool', null, 'pool-a'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change('projects.project-a.pool', 'pool-b', 'pool-b'), ACTOR)).toEqual({ kind: 'unchanged' });
    tag(r, 'project-a', 'Not A Pool');
    expect(await w.write(change('projects.project-a.pool', null, 'pool-a'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(r.calls).toEqual([]);
    expect(tagOf(r, 'project-a')).toBe('Not A Pool');
  });

  it('THE GUARD IS ASKED ON THE ACT\'S OWN READ: one listing before the verb, and a tag that changed before it is moved', async () => {
    // One listing precedes the verb, the act's own, so no earlier read of the writer's can go stale between its check and the verb.
    const one = rig();
    await writerOf(one.poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR);
    expect(one.rig.listings[0]).toBe(0);
    expect(one.rig.listings.filter((n) => n === 0)).toHaveLength(1);
    // A tag written just before that read is what the guard decides on: moved, and the verb never runs.
    const raced = rig({ beforeListing: (n, r) => { if (n === 1) tag(r, 'project-a', 'pool-b'); } });
    expect(await writerOf(raced.poolDeps, PROJECT).write(change('projects.project-a.pool', null, 'pool-a'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(raced.rig.calls).toEqual([]);
    expect(tagOf(raced.rig, 'project-a')).toBe('pool-b');
  });

  it('the door\'s own call (no guard) reads the tag only after the verb, as it did', async () => {
    const { rig: r, poolDeps } = rig();
    expect(await applyProjectPool(poolDeps, 'project-a', 'pool-a')).toMatchObject({ kind: 'applied', pool: { state: 'tagged', name: 'pool-a' } });
    expect(r.listings).toEqual([1]);
    const lacking = rig({ verbs: ['swap'] });
    expect(await applyProjectPool(lacking.poolDeps, 'project-a', null)).toEqual({ kind: 'unsupported' });
    const failing = rig({ ccdCode: 1 });
    expect(await applyProjectPool(failing.poolDeps, 'project-a', 'pool-a')).toMatchObject({ kind: 'failed' });
  });
});

// ── treat as public ───────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the linking door\'s private-public verdict', () => {
  const measured = (visibility: 'public' | 'private'): ProjectLinkingWire['measured'] =>
    ({ state: 'measured', visibility, slug: 'o/r', template: 'absent' as never, at: 1 });
  it('refuses private on a repository last measured public, unless private is already stored', () => {
    expect(overridePrivatePublicVerdict({ override: null, measured: measured('public') }, { override: 'private' })).toBe('override-private-public');
    expect(overridePrivatePublicVerdict({ override: 'public', measured: measured('public') }, { override: 'private' })).toBe('override-private-public');
    expect(overridePrivatePublicVerdict({ override: 'private', measured: measured('public') }, { override: 'private' })).toBeNull();
    expect(overridePrivatePublicVerdict({ override: null, measured: measured('private') }, { override: 'private' })).toBeNull();
    expect(overridePrivatePublicVerdict({ override: null, measured: { state: 'unmeasured' } }, { override: 'private' })).toBeNull();
    expect(overridePrivatePublicVerdict({ override: null, measured: measured('public') }, { override: 'public' })).toBeNull();
  });
});

describe('projects.<name>.treatAsPublic', () => {
  const seed = (r: Rig, w: { teamKey: string | null; override: 'public' | 'private' | null; workspace?: string | null }) =>
    r.coord.setLinking('project-a', w, 'seed', 1);
  const writer = (r: Rig, over: Partial<Parameters<typeof linkingSettingWriters>[0]> = {}) =>
    linkingSettingWriters({ coord: r.coord, now: () => NOW, ...over }).get(TREAT)!;
  const row = (r: Rig) => r.coord.linkingOf('project-a');
  const setBy = (r: Rig) => r.coord.db.prepare('SELECT setBy, setAt FROM project_linking WHERE project = ?').get('project-a');

  it('true stores public, keeps the team key, its source and its workspace, reads no Linear store, and records the actor and the clock', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: null, workspace: WS });
    const before = row(r);
    let reads = 0;
    const w = writer(r, { readLinearStore: async () => { reads += 1; throw new Error('no store read expected'); } });
    const c = change('projects.project-a.treatAsPublic', false, true);
    expect(await w.check(c)).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(c)).toBe(false);
    expect(await w.write(c, ACTOR)).toEqual({ kind: 'applied' });
    const after = row(r);
    expect(after.override).toBe('public');
    expect(after.teamKey).toBe('KEY');
    expect(after.teamWorkspace).toBe(WS);
    expect(after.teamLink).toEqual(before.teamLink);
    expect(reads).toBe(0);
    expect(setBy(r)).toEqual({ setBy: 'device-a 0123abcd', setAt: NOW });
  });

  it('true on a project with no key and no row stores public alone', async () => {
    const { rig: r } = rig();
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(row(r)).toMatchObject({ override: 'public', teamKey: null, mode: 'public' });
  });

  it('false over public clears the override to none, never private, and keeps the key and workspace', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: 'public', workspace: WS });
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', true, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(row(r)).toMatchObject({ override: null, teamKey: 'KEY', teamWorkspace: WS });
  });

  it('a stored private already reads false: false over it is unchanged and plans no write, true replaces it with public', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: 'private' });
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', false, false), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(row(r).override).toBe('private');
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(row(r).override).toBe('public');
  });

  it('is moved when the stored reading is not the change\'s from, and unchanged when it already reads the value', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: 'public' });
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', true, true), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(row(r).override).toBe('public');
  });

  it('refuses a body the door\'s parse refuses, in its word: a stored key off the key shape is bad-team-key', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'not a key!', override: null });
    const c = change('projects.project-a.treatAsPublic', false, true);
    expect((await writer(r).check(c)).refusal).toMatchObject({ word: 'bad-team-key' });
    expect(await writer(r).write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-team-key' });
    expect(row(r).override).toBeNull();
  });

  it('answers unavailable on a server with no store, and refuses a value that is not true or false', async () => {
    const { rig: r } = rig();
    const none = linkingSettingWriters({ now: () => NOW }).get(TREAT)!;
    const c = change('projects.project-a.treatAsPublic', false, true);
    expect((await none.check(c)).refusal).toMatchObject({ word: 'unavailable' });
    expect(await none.write(c, ACTOR)).toMatchObject({ kind: 'refused', word: 'unavailable' });
    expect(await writer(r).write(change('projects.project-a.treatAsPublic', false, 'yes'), ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-request' });
  });

  it('a write the re-read does not show is unmeasured, never applied', async () => {
    const { rig: r } = rig();
    const lying = new Proxy(r.coord, { get: (t, p) => (p === 'setLinking' ? () => undefined : Reflect.get(t, p, t)) }) as CoordStore;
    const w = linkingSettingWriters({ coord: lying, now: () => NOW }).get(TREAT)!;
    expect(await w.write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('a throw from the store is unmeasured with its message, never a rejection', async () => {
    const { rig: r } = rig();
    const throwing = new Proxy(r.coord, {
      get: (t, p) => (p === 'setLinking' ? () => { throw new Error('disk full'); } : Reflect.get(t, p, t)),
    }) as CoordStore;
    const w = linkingSettingWriters({ coord: throwing, now: () => NOW }).get(TREAT)!;
    expect(await w.write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toEqual({ kind: 'unmeasured', why: 'disk full' });
  });

  /** A store whose first `linkingOf` answer is followed by `hook`: a change that lands after the writer's own early read and
   *  before the act's. */
  const racing = (r: Rig, hook: () => void): CoordStore => {
    let reads = 0;
    return new Proxy(r.coord, {
      get: (t, p) => {
        if (p !== 'linkingOf') return Reflect.get(t, p, t);
        return (project: string) => { const v = t.linkingOf(project); if (++reads === 1) hook(); return v; };
      },
    }) as CoordStore;
  };

  it('THE GUARD IS ASKED ON THE ACT\'S OWN READ: an override that changed after the writer\'s read is moved, never written over', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: null });
    const store = racing(r, () => r.coord.setLinking('project-a', { teamKey: 'KEY', override: 'public' }, 'other', 2));
    const w = linkingSettingWriters({ coord: store, now: () => NOW }).get(TREAT)!;
    // The writer read `false` and decided to write `true`; by the act's read the row already reads `true`: moved, not a second write.
    expect(await w.write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(setBy(r)).toEqual({ setBy: 'other', setAt: 2 });
  });

  it('THE GUARD KEEPS THE KEY: a team key that changed after the writer\'s read is moved, never written back over', async () => {
    const { rig: r } = rig();
    seed(r, { teamKey: 'KEY', override: null });
    const store = racing(r, () => r.coord.setLinking('project-a', { teamKey: 'OTH', override: null }, 'other', 2));
    const w = linkingSettingWriters({ coord: store, now: () => NOW }).get(TREAT)!;
    expect(await w.write(change('projects.project-a.treatAsPublic', false, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(row(r)).toMatchObject({ teamKey: 'OTH', override: null });
  });

  it('the guard function: asked on the act\'s read, it passes the pair it built for and stops on another key or another override', () => {
    const built = { teamKey: 'KEY', override: 'public' as const };
    const live = (teamKey: string | null, override: 'public' | 'private' | null) =>
      ({ teamKey, override, measured: { state: 'unmeasured' as const } });
    expect(treatAsPublicGuard(false, true, built, live('KEY', null))).toBeNull();
    expect(treatAsPublicGuard(false, true, built, live('OTH', null))).toMatchObject({ kind: 'moved' });
    expect(treatAsPublicGuard(false, true, built, live('KEY', 'public'))).toMatchObject({ kind: 'moved' });
    expect(decideTreatAsPublicWrite(false, true, live('KEY', null))).toEqual({ kind: 'write', write: treatAsPublicBody('KEY', true) });
  });

  it('the act keeps the route\'s words: an unmeasured Linear store makes a write that needs it unavailable', async () => {
    const { rig: r } = rig();
    const done = await applyLinkingWrite({ coord: r.coord }, 'project-a', { teamKey: 'KEY', override: null }, () => ({ by: 'x', at: 1 }));
    expect(done).toEqual({ ok: false, error: 'unavailable' });
    expect(row(r).teamKey).toBeNull();
  });

});
