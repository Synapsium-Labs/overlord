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
import { readAttachedIssues } from '../src/linking/attachedIssues.js';

// The reader, spied on and passed through unchanged (review 5897's O1): a case can see whether the watcher reached the read at
// all, not only whether Linear was asked. Each call is told apart by its `ccrcDir`, which is the rig's own fixture HOME.
vi.mock('../src/linking/attachedIssues.js', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/linking/attachedIssues.js')>();
  return { ...m, readAttachedIssues: vi.fn(m.readAttachedIssues) };
});
const reader = vi.mocked(readAttachedIssues);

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
/** The Linear services the read needs besides the fetch; `without` leaves one out. */
type LinearService = 'linearRate' | 'linearJournal' | 'linearPolicy';

interface Rig {
  coord: CoordStore; watcher: FleetWatcher; asked: { slot: number; url: string }[];
  /** The rig's own `ccrcDir`, which tells its reads of the reader from another case's. */
  ccrcDir: string;
  /** How many times the PR sweep read the project (`pr-state`): a pass that reached the visibility step. */
  prReads: () => number;
  /**
   * How many times the team link decided the project: a write of its candidates, or an automatic link that took. The team link
   * runs after the read step in the same awaited chain (`measureVisibility`: the visibility tick, `readAttached`, `linkTeams`),
   * so once this moves, that pass's read has asked everything it was going to ask and its answer is kept. It is the positive
   * signal a "not asked" check waits for (review 5897's F2), in place of a fixed wait for a read the sweep never awaits.
   */
  decided: () => number;
  /** The merged pull request URLs the NEXT PR sweep reads. */
  setUrls: (urls: readonly string[]) => void;
  /** How Linear answers from now on (not `off`, which is decided when the rig is built). */
  setLinear: (mode: Exclude<LinearMode, 'off'>) => void;
}

/**
 * A fixture HOME with project `demo` (one workspace session, under the projects root), a pull request sweep that reads `urls`
 * merged (newest first, in the order given), a repository measured public, and the capture's two workspaces with their team
 * keys (`extra` adds keys to a slot). `linear` answers each call: the live answer by default; `off` builds no Linear services.
 * `without` leaves one service out and keeps the fetch, so an ask would still be counted.
 */
async function rig(opts: {
  urls?: readonly string[]; extra?: Record<number, string[]>; linear?: LinearMode; without?: LinearService;
} = {}): Promise<Rig> {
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
  if (opts.without !== undefined) delete linear[opts.without];
  const deps = withFakeClock({ ...base, ...linear, cfg: { ...base.cfg, projectsRoot: path.join(home, 'projects') }, coord });
  const candidates = vi.spyOn(coord, 'recordTeamCandidates');
  const autoLink = vi.spyOn(coord, 'linkTeamAuto');
  const decided = (): number => candidates.mock.calls.filter(([p]) => p === PROJECT).length
    + autoLink.mock.calls.filter(([p], i) => p === PROJECT && autoLink.mock.results[i]?.value === true).length;
  return {
    coord, watcher: quietAtTestEnd(new FleetWatcher(deps, new Bus(), 10_000)), asked, ccrcDir: deps.cfg.ccrcDir, prReads: () => prReads,
    decided, setUrls: (u) => { urls = u; }, setLinear: (m) => { mode = m; },
  };
}

/** Run one sweep, and wait until the team link has decided the project after it (so the read step before it is over). */
async function sweep(r: Rig): Promise<void> {
  const before = r.decided();
  await r.watcher.tick();
  await vi.waitFor(() => expect(r.decided()).toBeGreaterThan(before), { timeout: 10_000 });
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
  /**
   * One more PR pass: tick, wait until the sweep has read the project again, then until the team link has decided it after the
   * read step (`Rig.decided`). The read is never awaited by the sweep, so this is what lets a case say "not asked" at once: the
   * pass's read has already decided whether to ask, and asked, by the time the team link writes.
   */
  const pass = async (r: Rig): Promise<void> => {
    const reads = r.prReads();
    const decided = r.decided();
    await r.watcher.tick();
    await vi.waitFor(() => expect(r.prReads()).toBeGreaterThan(reads), { timeout: 10_000 });
    await vi.waitFor(() => expect(r.decided()).toBeGreaterThan(decided), { timeout: 10_000 });
  };
  /** Two of the live answer's issues: one team's, below `TEAM_LINK_MIN_IDS`, so the project stays unkeyed and only offered. */
  const TWO = LIVE.urls.slice(1, 3);
  const OTHER_TWO = LIVE.urls.slice(0, 2);
  /** Three of the live answer's issues: at `TEAM_LINK_MIN_IDS`, so a measured read of them links the project. */
  const THREE = LIVE.urls.slice(0, 3);
  const offeredTwo = { teamKey: null, teamCandidates: [{ key: LIVE_TEAM, workspaceId: SLOTS[1].id, evidence: { kind: 'pr-attachments', ids: 2, of: 2 } }] };

  it('an unkeyed project is asked once, again after the measured day, and at once when its URLs change', async () => {
    const r = await rig({ urls: TWO });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo), { timeout: 10_000 });
    expect(r.asked).toHaveLength(4);
    advance(PR_SWEEP_MS + 1);
    await pass(r);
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
    expect(r.asked).toHaveLength(asked);
    done(r);
  });

  it('a read Linear refused is unmeasured, never zero: nothing links, and it is asked again after the retry interval, not a day', async () => {
    const r = await rig({ linear: 'rate-limited' });
    await sweep(r);
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.coord.linkingOf(PROJECT)).toMatchObject({ teamKey: null, teamLink: null, teamCandidates: [] });
    const asked = r.asked.length;
    advance(PR_SWEEP_MS + 1);                               // a pass before the retry interval: not asked
    await pass(r);
    expect(r.asked).toHaveLength(asked);
    advance(VISIBILITY_RETRY_MS);                           // past the retry interval, far short of a day: asked again
    await pass(r);
    await vi.waitFor(() => expect(r.asked.length).toBeGreaterThan(asked), { timeout: 10_000 });
    done(r);
  });

  it('a refused read after a measured one keeps the measured tally, never a zero (A5)', async () => {
    // The second read asks three URLs whose measured answer would LINK the project (three issues of one team), so a refusal
    // that did not take effect reads as a link, not as the same offer (review 5897's F3).
    const r = await rig({ urls: TWO });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo), { timeout: 10_000 });
    r.setLinear('rate-limited');
    r.setUrls(THREE);                                       // new URLs: due at once
    advance(PR_SWEEP_MS + 1);
    await pass(r);
    expect(r.asked.length).toBeGreaterThan(4);              // the refused read did ask
    expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo);
    done(r);
  });

  it('control for A5: the same second read, measured, links the project', async () => {
    // What A5 would see if Linear answered: the three URLs are decisive. Without this, A5's "still offered" could hold because
    // the second read never happened or was not decisive.
    const r = await rig({ urls: TWO });
    await sweep(r);
    await vi.waitFor(() => expect(r.coord.linkingOf(PROJECT)).toMatchObject(offeredTwo), { timeout: 10_000 });
    r.setUrls(THREE);
    advance(PR_SWEEP_MS + 1);
    await pass(r);
    expect(r.coord.linkingOf(PROJECT)).toMatchObject({
      teamKey: LIVE_TEAM, teamLink: { source: 'auto', evidence: { kind: 'pr-attachments', ids: 3, of: 3 } },
    });
    done(r);
  });
});

describe('with the read off, the decision is today\'s (D-8808)', () => {
  const readsOf = (r: Rig): number => reader.mock.calls.filter(([d]) => d.ccrcDir === r.ccrcDir).length;

  it('no Linear services: the public repository with no other evidence links nothing, and the read is never attempted', async () => {
    // Pins the decision, and (review 5897's O1) that the watcher never reaches the reader: with no services the rig installs no
    // Linear fetch, so an ask could not be counted (review 5894 A1), and a read attempted anyway would throw inside the reader,
    // be caught and logged, and leave the decision unchanged. The reader's spy sees the attempt either way.
    const r = await rig({ linear: 'off' });
    await sweep(r);
    expect(r.coord.linkingOf(PROJECT)).toMatchObject({ teamKey: null, teamLink: null, teamCandidates: [] });
    expect(readsOf(r)).toBe(0);
    done(r);
  });

  it.each(['linearRate', 'linearJournal', 'linearPolicy'] as const)(
    'without %s, the read is never attempted and nothing is asked, though the fetch is there (O1)', async (without) => {
      const r = await rig({ without });
      await sweep(r);                                       // the team link decided, so this pass's read step is over
      expect(readsOf(r)).toBe(0);
      expect(r.asked).toEqual([]);
      expect(r.coord.linkingOf(PROJECT)).toMatchObject({ teamKey: null, teamLink: null, teamCandidates: [] });
      done(r);
    });

  it('control for O1: with every service, the reader is called once, with the project\'s URLs', async () => {
    // Without this, a spy that never saw the watcher's call (a mock that did not reach `watch.ts`) would pass the cases above.
    const r = await rig();
    await sweep(r);
    expect(readsOf(r)).toBe(1);
    expect(reader.mock.calls.find(([d]) => d.ccrcDir === r.ccrcDir)?.[2]).toEqual(LIVE.urls);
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
