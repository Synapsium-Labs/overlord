// D-8808 (Linear hierarchy wave 8, Task 8.3): the attached-issues read, wired. The watcher's PR sweep keeps each project's merged
// pull request URLs (`mergedPullUrlsOf`); on the visibility step's cadence it asks one due project's URLs of every connected
// workspace (`readAttachedIssues`, through `runCcrcOp` and the one rate service), keeps the tally it measured, and hands it to the
// team link as its `attached` input. Linear is faked at `callLinear`'s FetchLike with the LIVE fixture (`attachedLiveFixture.ts`,
// the one capture of #3123); nothing reaches a network. The cadence (`attachedReadDue`, L1) is tested on its own below.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Runner } from '../src/exec.js';
import type { Deps } from '../src/deps.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { putLinearSlot } from '../src/linear/store.js';
import { keyTailOf } from '../src/linear/connection.js';
import type { FetchLike } from '../src/linear/client.js';
import { valueDigestHex } from '../src/token/files.js';
import { VISIBILITY_MAX_AGE_MS, VISIBILITY_RETRY_MS, attachedReadDue } from '../src/linking/policy.js';
import { PR_SWEEP_MS } from '../src/laneSchedule.js';
import { LIVE, LIVE_TEAM, liveAnswer } from './attachedLiveFixture.js';
import { linearAnswer, RATELIMITED_ERRORS } from './linearFetchFake.js';
import { linearServicesFake } from './linearServicesFake.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { testDeps, withFakeClock } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
const SESSION = 'demo-quiet-basin';
/** The capture's two workspaces, as fixture slots: `workspace-1` and `workspace-2`, each with a key built at run time. */
const SLOTS = [
  { id: '00000000-0000-4000-8000-0000000000a1', urlKey: 'ws-one', name: 'Workspace One', key: `lin_api_${'a'.repeat(40)}` },
  { id: '00000000-0000-4000-8000-0000000000a2', urlKey: 'ws-two', name: 'Workspace Two', key: `lin_api_${'b'.repeat(40)}` },
] as const;
/** A team's fixture UUID (kind word 1): serial `<slot><i>` in hex, so `10`..`1a` for the first slot's eleven keys (`1b` when the
 *  shared-key case adds a twelfth) and `20`..`25` for the second slot's six. */
const teamId = (slot: number, i: number): string => `00000000-0001-4000-8000-0000000000${slot}${i.toString(16)}`;

type LinearMode = 'live' | 'rate-limited' | 'off';

interface Rig {
  coord: CoordStore; watcher: FleetWatcher; asked: { slot: number; url: string }[];
  /** How many times the PR sweep read the project (`pr-state`): a pass that reached the visibility step. */
  prReads: () => number;
  /** The merged pull request URLs the NEXT PR sweep reads. */
  setUrls: (urls: readonly string[]) => void;
  /** How Linear answers from now on (not `off`, which is decided when the rig is built). */
  setLinear: (mode: Exclude<LinearMode, 'off'>) => void;
}

/**
 * A fixture HOME with project `demo` (one workspace session, under the projects root), a pull request sweep that reads `urls`
 * merged (newest first, in the order given), a repository measured public, and the capture's two workspaces with their team
 * keys (`extra` adds keys to a slot). `linear` answers each call: the live answer by default; `off` builds no Linear services.
 */
async function rig(opts: { urls?: readonly string[]; extra?: Record<number, string[]>; linear?: LinearMode } = {}): Promise<Rig> {
  let urls = opts.urls ?? LIVE.urls;
  let mode: LinearMode = opts.linear ?? 'live';
  let prReads = 0;
  const home = mkTmp('ccrc-attached-wire-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  mkdirSync(path.join(home, 'projects', PROJECT), { recursive: true });
  for (const [f, v] of [['uuid', `u-${SESSION}`], ['wrapper', 'claude'], ['workdir', `/w/${SESSION}`], ['project', PROJECT],
    ['workspace', SESSION.slice(`${PROJECT}-`.length)], ['branch', `ws/${SESSION}`], ['base', 'origin/main']] as const) {
    writeFileSync(path.join(reg, `${SESSION}.${f}`), v);
  }
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  for (const [i, s] of SLOTS.entries()) {
    const keys = [...LIVE.slots[i]!.teamKeys, ...(opts.extra?.[i] ?? [])];
    await putLinearSlot(path.join(home, '.ccrc'), s.key, {
      workspaceId: s.id, name: s.name, urlKey: s.urlKey, user: 'User A',
      teams: keys.map((key, t) => ({ id: teamId(i + 1, t), key, name: `Team ${key}` })),
      teamsAt: 1, keyTail: keyTailOf(s.key), keyDigest: valueDigestHex(s.key), checkedAt: 1, outcome: 'ok',
    }, { replace: true });
  }
  const line = (): string => JSON.stringify({
    id: SESSION, project: PROJECT, repo: 'Synapsium-Labs/overlord', branch: `ws/${SESSION}`, base: 'origin/main', baseShort: 'main',
    tip: 'f'.repeat(40), ahead: 0, dirty: 0, commits: [], template: null,
    rows: urls.map((url, i) => ({
      number: Number(url.slice(url.lastIndexOf('/') + 1)), state: 'MERGED', headRefName: `ws/${SESSION}`,
      mergedAt: `2026-12-${String(12 - Math.floor(i / 3)).padStart(2, '0')}T${String(23 - i).padStart(2, '0')}:00:00Z`, url, title: 't', ours: true,
    })),
    phase: 'merged', number: 1, checkedAt: 1785300000000, reason: null,
  });
  const run: Runner = async (_c, args) => {
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
    if (args[0] === 'pr-state') { prReads += 1; return { ran: true, code: 0, stdout: `${line()}\n`, stderr: '' }; }
    if (args[0] === 'repo-visibility') {
      return { ran: true, code: 0, stdout: '{"slug":"Synapsium-Labs/overlord","visibility":"public","defaultBranch":"main","template":"absent"}\n', stderr: '' };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const asked: Rig['asked'] = [];
  const fetch: FetchLike = (_u, init) => {
    const url = (JSON.parse(init.body) as { variables: { url: string } }).variables.url;
    const slot = SLOTS.findIndex((s) => s.key === (init.headers['authorization'] ?? ''));
    asked.push({ slot, url });
    if (mode === 'rate-limited') return Promise.resolve(linearAnswer({ ok: true, status: 200, json: async () => RATELIMITED_ERRORS }));
    const a = liveAnswer(slot, url);
    return Promise.resolve(linearAnswer({ ok: true, status: a.status, json: async () => a.body }));
  };
  const base = testDeps(home, run);
  const fx = linearServicesFake();
  const linear: Partial<Deps> = opts.linear === 'off' ? {}
    : { linearRate: fx.rate, linearJournal: fx.journal, linearPolicy: fx.policy, linear: { fetch } };
  const deps = withFakeClock({ ...base, ...linear, cfg: { ...base.cfg, projectsRoot: path.join(home, 'projects') }, coord });
  return {
    coord, watcher: quietAtTestEnd(new FleetWatcher(deps, new Bus(), 10_000)), asked, prReads: () => prReads,
    setUrls: (u) => { urls = u; }, setLinear: (m) => { mode = m; },
  };
}

/** Run one sweep, and wait until the team link has run after the visibility step (the reading is stored first). */
async function sweep(r: Rig): Promise<void> {
  await r.watcher.tick();
  await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT).mode).toBe('public'), { timeout: 10_000 });
}

const done = (r: Rig): void => { r.watcher.stop(); r.coord.db.close(); };

describe('the team link weighs the attached issues the live answer names (D-8808, Task 8.3)', () => {
  it('three attached issues of one team link a public repository', async () => {
    const r = await rig({ urls: LIVE.urls.slice(0, 3) });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject({
      teamKey: LIVE_TEAM, teamWorkspace: SLOTS[1].id,
      teamLink: { source: 'auto', teamName: `Team ${LIVE_TEAM}`, evidence: { kind: 'pr-attachments', ids: 3, of: 3 } },
    }), { timeout: 10_000 });
    done(r);
  });

  it('the live answer whole is decisive: ten issues of ten, all of one team in the second workspace', async () => {
    const r = await rig();
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject({
      teamKey: LIVE_TEAM, teamWorkspace: SLOTS[1].id, teamLink: { source: 'auto', evidence: { kind: 'pr-attachments', ids: 10, of: 10 } },
    }), { timeout: 10_000 });
    // Each workspace was asked each URL once, as the capture was.
    expect(r.asked).toHaveLength(2 * LIVE.urls.length);
    expect(new Set(r.asked.map((a) => `${a.slot} ${a.url}`)).size).toBe(2 * LIVE.urls.length);
    done(r);
  });

  it('attached issues name the workspace of a key two workspaces share', async () => {
    // The live team key held in BOTH workspaces (the capture shows such a key: `TEAM-J` is listed by both). Only the second
    // workspace attached issues, so the attachments name it.
    const r = await rig({ extra: { 0: [LIVE_TEAM] } });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject({
      teamKey: LIVE_TEAM, teamWorkspace: SLOTS[1].id, teamLink: { evidence: { kind: 'pr-attachments', ids: 10, of: 10 } },
    }), { timeout: 10_000 });
    done(r);
  });

});

/**
 * Review 5894 (F1, F2, A4, A5): the read's cadence and its unmeasured answers, through the watcher. Only `Date` is faked, so the
 * PR lane's clock (`monotonicMs`, which `withFakeClock` reads from `Date.now`) and the pass's own `now` move together when a case
 * moves them, past `PR_SWEEP_MS` so the next tick really reaches `readAttached`; every timer stays real.
 */
describe('the read\'s cadence through the watcher (D-8808, review 5894)', () => {
  const T0 = 1_800_000_000_000;
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: T0 }); });
  afterEach(() => { vi.useRealTimers(); });

  /** Move the wall and lane clocks on by `ms`. */
  const advance = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };
  /** One more PR pass: tick, and wait until the sweep has read the project again (the visibility step follows it). */
  const pass = async (r: Rig): Promise<void> => {
    const before = r.prReads();
    await r.watcher.tick();
    await vi.waitFor(() => expect(r.prReads()).toBeGreaterThan(before), { timeout: 10_000 });
  };
  /** Long enough for a pass's read, never awaited by the sweep, to have asked Linear had it been due (the fake answers at once). */
  const settle = (): Promise<void> => new Promise((res) => setTimeout(res, 300));
  /** Two of the live answer's issues: one team's, below `TEAM_LINK_MIN_IDS`, so the project stays unkeyed and only offered. */
  const TWO = LIVE.urls.slice(1, 3);
  const OTHER_TWO = LIVE.urls.slice(0, 2);
  const offeredTwo = { teamKey: null, teamCandidates: [{ key: LIVE_TEAM, workspaceId: SLOTS[1].id, evidence: { kind: 'pr-attachments', ids: 2, of: 2 } }] };

  it('an unkeyed project is asked once, again after the measured day, and at once when its URLs change', async () => {
    const r = await rig({ urls: TWO });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo), { timeout: 10_000 });
    expect(r.asked).toHaveLength(4);
    advance(PR_SWEEP_MS + 1);
    await pass(r);
    await settle();
    expect(r.asked).toHaveLength(4);                       // read, measured, same URLs: not asked again within the day
    advance(VISIBILITY_MAX_AGE_MS);
    await pass(r);
    await vi.waitFor(() => expect(r.asked).toHaveLength(8), { timeout: 10_000 });
    r.setUrls(OTHER_TWO);
    advance(PR_SWEEP_MS + 1);
    await pass(r);
    await vi.waitFor(() => expect(r.asked).toHaveLength(12), { timeout: 10_000 });
    expect(new Set(r.asked.slice(8).map((a) => a.url))).toEqual(new Set(OTHER_TWO));
    expect(r.coord.linkingOf(PROJECT).teamKey).toBeNull();
    done(r);
  });

  it('a keyed project is never asked through the watcher, a day later or with new URLs (A4)', async () => {
    const r = await rig();
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT).teamKey).toBe(LIVE_TEAM), { timeout: 10_000 });
    const asked = r.asked.length;
    r.setUrls(LIVE.urls.slice(0, 9));
    advance(VISIBILITY_MAX_AGE_MS + 1);
    await pass(r);
    await settle();
    expect(r.asked).toHaveLength(asked);
    done(r);
  });

  it('a read Linear refused is unmeasured, never zero: nothing links, and it is asked again after the retry interval, not a day', async () => {
    const r = await rig({ linear: 'rate-limited' });
    await sweep(r);
    await vi.waitFor(() => expect(r.asked.length).toBeGreaterThan(0), { timeout: 10_000 });
    await settle();
    expect(r.coord.linkingOf(PROJECT)).toMatchObject({ teamKey: null, teamLink: null, teamCandidates: [] });
    const asked = r.asked.length;
    advance(PR_SWEEP_MS + 1);                               // a pass before the retry interval: not asked
    await pass(r);
    await settle();
    expect(r.asked).toHaveLength(asked);
    advance(VISIBILITY_RETRY_MS);                           // past the retry interval, far short of a day: asked again
    await pass(r);
    await vi.waitFor(() => expect(r.asked.length).toBeGreaterThan(asked), { timeout: 10_000 });
    done(r);
  });

  it('a refused read after a measured one keeps the measured tally, never a zero (A5)', async () => {
    const r = await rig({ urls: TWO });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo), { timeout: 10_000 });
    r.setLinear('rate-limited');
    r.setUrls(OTHER_TWO);                                   // new URLs: due at once
    advance(PR_SWEEP_MS + 1);
    await pass(r);
    await vi.waitFor(() => expect(r.asked.length).toBeGreaterThan(4), { timeout: 10_000 });
    await settle();
    expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo);
    done(r);
  });
});

describe('with the read off, the decision is today\'s (D-8808)', () => {
  it('no Linear services: the public repository with no other evidence links nothing', async () => {
    // Pins the decision only. With no services the rig installs no Linear fetch, so there is nothing that could count an ask
    // (review 5894 A1); that the read needs every service is `readAttached`'s first line, and the cases above reach it.
    const r = await rig({ linear: 'off' });
    await sweep(r);
    await new Promise((res) => setTimeout(res, 200));
    expect(r.coord.linkingOf(PROJECT)).toMatchObject({ teamKey: null, teamLink: null, teamCandidates: [] });
    done(r);
  });
});

describe('attachedReadDue: which project the read asks next (L1, the visibility reading\'s cadence)', () => {
  const U = ['https://github.com/owner/repo/pull/2', 'https://github.com/owner/repo/pull/1'];
  const NOW = 1_800_000_000_000;
  const row = (project: string, over: Partial<Parameters<typeof attachedReadDue>[0][number]> = {}) =>
    ({ project, urls: U, keyed: false, last: null, ...over });

  it('a project never read is due, with its URLs', () => {
    expect(attachedReadDue([row('p')], NOW)).toEqual({ project: 'p', urls: U });
  });

  it('a project with a key, or with no merged pull request read, is never asked', () => {
    expect(attachedReadDue([row('p', { keyed: true }), row('q', { urls: null }), row('r', { urls: [] })], NOW)).toBeNull();
  });

  it('a measured read of the same URLs waits a day; new URLs are due at once', () => {
    const last = { urls: U, at: NOW - 1_000, measured: true };
    expect(attachedReadDue([row('p', { last })], NOW)).toBeNull();
    expect(attachedReadDue([row('p', { last })], NOW - 1_000 + VISIBILITY_MAX_AGE_MS)).toEqual({ project: 'p', urls: U });
    expect(attachedReadDue([row('p', { last, urls: [U[0]!] })], NOW)).toEqual({ project: 'p', urls: [U[0]] });
  });

  it('an unmeasured read is retried after the visibility retry interval', () => {
    const last = { urls: U, at: NOW - 1_000, measured: false };
    expect(attachedReadDue([row('p', { last })], NOW)).toBeNull();
    expect(attachedReadDue([row('p', { last })], NOW - 1_000 + VISIBILITY_RETRY_MS)).toEqual({ project: 'p', urls: U });
  });

  it('one project at a time: a project never read goes before the oldest due one', () => {
    const old = { urls: U, at: NOW - 2 * VISIBILITY_MAX_AGE_MS, measured: true };
    expect(attachedReadDue([row('p', { last: old }), row('q')], NOW)).toEqual({ project: 'q', urls: U });
  });
});
