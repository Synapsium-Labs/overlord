// Kit W24, Task 6 (D-9906): arming a Kit launch row Live asks the fleet box's package store. The L1 verdict (`kitArm.ts`), the shared
// rule's Kit arm (`laneArm.ts#laneArmRowRefusal`) and the read composition (`kitArmRead.ts#kitArmReadFor`) over a real `CoordStore`
// and a stub ccd. Fixtures are neutral: `pkg-a@src-a`, lane-a.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import { CCD_ARGV, KIT_HOMES_CAP, type CcdArgv } from '../src/ccdargv.js';
import { decideLaneArmCoordLive, laneArmRefusalOf, laneArmRowRefusal, laneArmRowViewOf, type LaneArmKitRead } from '../src/coord/laneArm.js';
import { decideLaneArmStartLane } from '../src/coord/overlordAutoStart.js';
import { W1A_ARM_ROWS, isW1aArmRow } from '../src/continuity/quiz.js';
import { kitArmNamesOf, kitArmReadsFlows, kitArmVerdictOf,kitArmWordsOf, layerStoreCheckNeededOf, layerStoreRefusalOf, layerStoreWordOf, STORE_UNMEASURED_DETAIL, type KitArmVerdict } from '../src/kit/kitArm.js';
import { kitArmReadFor, type KitArmReadDeps } from '../src/kit/kitArmRead.js';
import type { KitStoreView } from '../src/kit/decideKit.js';
import { applySeed, setLayer } from '../src/kit/kitStore.js';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows.js';
import { GATEWAY_SERVICE_PACKAGES } from '../../shared/gateway.js';
import { TWG_ARM_CAUSE_TEXT } from '../src/kit/twgArm.js';
import { KIT_GATEWAY_CLI_LANE, KIT_ROLE_LANES, LANE_ARM_LANES, LANE_ARM_TEXT, kitLaunchRoleOfLane, type KitLaunchRole } from '../../shared/lane-arm.js';
import type { CcrcPackageState, KitLayer, KitPackage, PackageStoreState, SeedPlan } from '../../shared/kit.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const pkg = (name: string, version: string): KitPackage => ({
  name, version, source: 'src-a', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
});
const storeOf = (packages: KitPackage[]): KitStoreView => ({
  packages: new Map(packages.map((p) => [p.name, p])),
  sources: new Map([['src-a', { name: 'src-a', kind: 'github' as const, location: 'org-a/src-a', trusted: true }]]),
});
const layer = (scope: 'role' | 'project', key: string, packages: string[]): KitLayer => ({ scope, key, packages });
const held = (...p: [string, string[]][]): PackageStoreState => ({ state: 'read', packages: p.map(([name, versions]) => ({ name, versions })) });
const CCRC_READ: CcrcPackageState = { state: 'read', version: '0123456789ab', skills: [] };

describe('kitArmNamesOf', () => {
  const layers = [
    layer('role', 'worker', ['pkg-b@src-a', 'pkg-a@src-a', 'ccrc']),
    layer('role', 'reviewer', ['pkg-r@src-a']),
    layer('project', 'project-a', ['pkg-p@src-a', 'pkg-a@src-a']),
    layer('project', 'project-b', ['pkg-q@src-a', GATEWAY_SERVICE_PACKAGES[0]!]),
  ];
  it('the role layer, every project layer and (reviewer, worker) the flow packages; sorted, unique, ccrc and gateway dropped', () => {
    expect(kitArmNamesOf('worker', layers, ['pkg-f@src-a', 'pkg-a@src-a'])).toEqual(['pkg-a@src-a', 'pkg-b@src-a', 'pkg-f@src-a', 'pkg-p@src-a', 'pkg-q@src-a']);
    expect(kitArmNamesOf('reviewer', layers, ['pkg-f@src-a'])).toEqual(['pkg-a@src-a', 'pkg-f@src-a', 'pkg-p@src-a', 'pkg-q@src-a', 'pkg-r@src-a']);
  });
  it('plain and overlord take no flow packages, and another role\'s layer is not theirs; project layers are', () => {
    expect(kitArmNamesOf('plain', layers, ['pkg-f@src-a'])).toEqual(['pkg-a@src-a', 'pkg-p@src-a', 'pkg-q@src-a']);
    expect(kitArmNamesOf('overlord', layers, ['pkg-f@src-a'])).toEqual(['pkg-a@src-a', 'pkg-p@src-a', 'pkg-q@src-a']);
  });
  // Final review M5: one answer for which roles compose a pinned flow, shared by the names and by the read that fetches the flows.
  it('kitArmReadsFlows is true for the reviewer and the worker only, and agrees with what kitArmNamesOf adds', () => {
    expect((Object.keys(KIT_ROLE_LANES) as KitLaunchRole[]).filter((r) => kitArmReadsFlows(r)).sort()).toEqual(['reviewer', 'worker']);
    for (const role of Object.keys(KIT_ROLE_LANES) as KitLaunchRole[]) {
      expect(kitArmNamesOf(role, [], ['pkg-f@src-a']).includes('pkg-f@src-a'), role).toBe(kitArmReadsFlows(role));
    }
  });
});

describe('kitArmVerdictOf', () => {
  const store = storeOf([pkg('pkg-a@src-a', '1.0.0'), pkg('pkg-b@src-a', 'unknown'), pkg('pkg-c@src-a', '2.0.0')]);
  const ask = (names: string[], hold: PackageStoreState | { state: 'unmeasured' }, ccrc: CcrcPackageState | undefined = CCRC_READ, s = store) =>
    kitArmVerdictOf({ names, store: s, hold, ccrc });

  it('every name staged at its catalogue version is ok, and no names is ok even for an absent store', () => {
    expect(ask(['pkg-a@src-a', 'pkg-c@src-a'], held(['pkg-a@src-a', ['1.0.0']], ['pkg-c@src-a', ['2.0.0', '3.0.0']]))).toEqual({ kind: 'ok' });
    expect(ask([], { state: 'absent' })).toEqual({ kind: 'ok' });
    expect(ask([], held())).toEqual({ kind: 'ok' });
  });

  it('a store never measured and a store that could not be listed are their own verdicts, never gaps', () => {
    expect(ask(['pkg-a@src-a'], { state: 'unmeasured' })).toEqual({ kind: 'store-unmeasured', detail: STORE_UNMEASURED_DETAIL });
    expect(STORE_UNMEASURED_DETAIL).toBe("the fleet box's ccd does not report the package store yet: update the fleet box");
    const unreadable = ask(['pkg-a@src-a', 'pkg-x@src-a'], { state: 'unreadable', detail: 'denied under pkg-a@src-a' });
    expect(unreadable).toEqual({ kind: 'store-unreadable', detail: expect.stringContaining('denied under pkg-a@src-a') });
    expect(ask([], { state: 'unreadable', detail: 'x' }).kind).toBe('store-unreadable');
  });

  it('the ccrc package not read is its own verdict, after the store words and before any name', () => {
    expect(ask(['pkg-x@src-a'], held(), { state: 'absent' })).toMatchObject({ kind: 'ccrc-package-absent' });
    expect(ask([], held(), { state: 'unreadable' })).toMatchObject({ kind: 'ccrc-package-absent' });
    // A ccd that reported no ccrc package at all (the argument, not the default).
    expect(kitArmVerdictOf({ names: [], store, hold: held(), ccrc: undefined })).toMatchObject({ kind: 'ccrc-package-absent' });
    expect(ask([], { state: 'absent' }, { state: 'absent' })).toMatchObject({ kind: 'ccrc-package-absent' });
    expect(ask([], { state: 'unmeasured' }, { state: 'absent' }).kind).toBe('store-unmeasured');
    expect(kitArmVerdictOf({ names: [], store, hold: { state: 'unreadable', detail: 'x' }, ccrc: undefined }).kind).toBe('store-unreadable');
  });

  it('a name the catalogue lacks is unknown-package with no version; a recorded unknown is version-not-concrete with its version', () => {
    expect(ask(['pkg-x@src-a', 'pkg-b@src-a'], held())).toEqual({
      kind: 'gaps', storeAbsent: false,
      gaps: [{ name: 'pkg-b@src-a', version: 'unknown', reason: 'version-not-concrete' }, { name: 'pkg-x@src-a', version: null, reason: 'unknown-package' }],
    });
  });

  it('a version the store lacks is not-staged, whether the package is held at another version or not at all; gaps sort by name', () => {
    expect(ask(['pkg-c@src-a', 'pkg-a@src-a'], held(['pkg-a@src-a', ['0.9.0']]))).toEqual({
      kind: 'gaps', storeAbsent: false,
      gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }, { name: 'pkg-c@src-a', version: '2.0.0', reason: 'not-staged' }],
    });
  });

  it('an absent store holds nothing: every resolvable name is not-staged and storeAbsent says so', () => {
    expect(ask(['pkg-a@src-a', 'pkg-x@src-a'], { state: 'absent' })).toEqual({
      kind: 'gaps', storeAbsent: true,
      gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }, { name: 'pkg-x@src-a', version: null, reason: 'unknown-package' }],
    });
  });

  it('the words name each package and its reason', () => {
    const v = ask(['pkg-x@src-a', 'pkg-b@src-a', 'pkg-a@src-a'], held());
    if (v.kind === 'ok') throw new Error('expected gaps');
    const words = kitArmWordsOf(v);
    expect(words).toContain('pkg-x@src-a');
    expect(words).toContain('pkg-b@src-a');
    expect(words).toContain('pkg-a@src-a (version 1.0.0 is not staged)');
    expect(kitArmWordsOf({ kind: 'store-unmeasured', detail: 'because' })).toBe('because');
    expect(kitArmWordsOf({ kind: 'gaps', gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }], storeAbsent: true })).toContain('no kit package store');
  });
});

describe('layerStoreRefusalOf (Kit W24, D-9907: what a layer write that adds a name asks of the store)', () => {
  const store = storeOf([pkg('pkg-a@src-a', '1.0.0'), pkg('pkg-b@src-a', '2.0.0'), pkg('pkg-c@src-a', '3.0.0')]);
  const STAGED_A = held(['pkg-a@src-a', ['1.0.0']]);
  const ask = (before: KitLayer | null, after: KitLayer, liveRoles: readonly KitLaunchRole[], hold: PackageStoreState | { state: 'unmeasured' },
    unreadableRoles: readonly KitLaunchRole[] = []) => layerStoreRefusalOf({ before, after, liveRoles, unreadableRoles, store, hold });
  const NOT_STAGED_B: KitArmVerdict = { kind: 'gaps', storeAbsent: false, gaps: [{ name: 'pkg-b@src-a', version: '2.0.0', reason: 'not-staged' }] };

  it('adding an unstaged package to the layer of a Live role is gaps naming only the added name', () => {
    const before = layer('role', 'worker', ['pkg-a@src-a', 'pkg-c@src-a']);   // pkg-c is not staged either, and is kept: not asked
    expect(ask(before, layer('role', 'worker', ['pkg-a@src-a', 'pkg-b@src-a', 'pkg-c@src-a']), ['worker'], STAGED_A)).toEqual(NOT_STAGED_B);
    expect(ask(null, layer('role', 'worker', ['pkg-b@src-a']), ['worker'], STAGED_A)).toEqual(NOT_STAGED_B);
  });

  it('a staged addition passes', () => {
    expect(ask(null, layer('role', 'worker', ['pkg-a@src-a']), ['worker'], STAGED_A)).toEqual({ kind: 'ok' });
  });

  it('no Live row composing the layer passes, with a store that was never measured', () => {
    const after = layer('role', 'worker', ['pkg-b@src-a']);
    expect(ask(null, after, [], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
    expect(ask(null, after, ['reviewer', 'plain', 'overlord'], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
    expect(ask(null, layer('role', 'coordinator', ['pkg-b@src-a']), ['worker'], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
  });

  it('a write that adds no name (removes one, or keeps the list) passes', () => {
    const before = layer('role', 'worker', ['pkg-a@src-a', 'pkg-b@src-a']);
    expect(ask(before, layer('role', 'worker', ['pkg-a@src-a']), ['worker'], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
    expect(ask(before, before, ['worker'], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
    expect(ask(null, layer('role', 'worker', []), ['worker'], { state: 'unmeasured' })).toEqual({ kind: 'ok' });
  });

  it('a project layer is composed by every Kit row, so any Live row asks', () => {
    const after = layer('project', 'project-a', ['pkg-b@src-a']);
    expect(ask(null, after, ['plain'], STAGED_A)).toEqual(NOT_STAGED_B);
    expect(ask(null, after, [], STAGED_A)).toEqual({ kind: 'ok' });
  });

  it('a store never measured or not listed is its own verdict, not a gap, for a write that adds a name', () => {
    const after = layer('role', 'worker', ['pkg-b@src-a']);
    expect(ask(null, after, ['worker'], { state: 'unmeasured' }).kind).toBe('store-unmeasured');
    expect(ask(null, after, ['worker'], { state: 'unreadable', detail: 'denied' })).toEqual({ kind: 'store-unreadable', detail: expect.stringContaining('denied') });
    expect(ask(null, after, ['worker'], { state: 'absent' })).toMatchObject({ kind: 'gaps', storeAbsent: true });
  });

  it('the built-in ccrc and a gateway service package are never asked of the store, and no ccrc word answers a layer write', () => {
    expect(ask(null, layer('role', 'worker', ['ccrc', 'ccrc-linear']), ['worker'], held())).toEqual({ kind: 'ok' });
  });

  it('layerStoreCheckNeededOf is the question the door asks before it reads the census', () => {
    const after = layer('role', 'worker', ['pkg-b@src-a']);
    const needed = (i: { before: KitLayer | null; after: KitLayer; liveRoles: readonly KitLaunchRole[]; unreadableRoles?: readonly KitLaunchRole[] }) =>
      layerStoreCheckNeededOf({ unreadableRoles: [], ...i });
    expect(needed({ before: null, after, liveRoles: ['worker'] })).toBe(true);
    expect(needed({ before: null, after, liveRoles: ['reviewer'] })).toBe(false);
    expect(needed({ before: after, after, liveRoles: ['worker'] })).toBe(false);
    expect(needed({ before: null, after: layer('project', 'project-a', ['pkg-a@src-a']), liveRoles: ['overlord'] })).toBe(true);
    expect(needed({ before: null, after: layer('role', 'worker', ['ccrc']), liveRoles: ['worker'] })).toBe(false);
  });

  it('a Kit row whose state cannot be read counts as composing: an adding write is checked, a removing one is not (fail closed)', () => {
    const after = layer('role', 'worker', ['pkg-b@src-a']);
    const needed = (a: KitLayer, before: KitLayer | null, unreadableRoles: readonly KitLaunchRole[]) => layerStoreCheckNeededOf({ before, after: a, liveRoles: [], unreadableRoles });
    expect(needed(after, null, ['worker'])).toBe(true);
    expect(needed(after, null, ['reviewer'])).toBe(false);                                   // another role's row is not this layer's
    expect(needed(layer('project', 'project-a', ['pkg-b@src-a']), null, ['plain'])).toBe(true);
    expect(needed(layer('role', 'worker', []), after, ['worker'])).toBe(false);                // a removal adds nothing
    expect(ask(null, after, [], STAGED_A, ['worker'])).toEqual(NOT_STAGED_B);
    expect(ask(null, layer('role', 'worker', ['pkg-a@src-a']), [], STAGED_A, ['worker'])).toEqual({ kind: 'ok' });
    expect(ask(null, after, [], { state: 'unmeasured' }, ['worker']).kind).toBe('store-unmeasured');
  });

  it('layerStoreWordOf: each non-ok verdict is the door word its own remedy needs', () => {
    expect(layerStoreWordOf({ kind: 'store-unmeasured', detail: 'old' })).toEqual({ word: 'store-unmeasured', detail: 'old', gaps: [] });
    expect(layerStoreWordOf({ kind: 'store-unreadable', detail: 'bad' })).toEqual({ word: 'store-unreadable', detail: 'bad', gaps: [] });
    expect(layerStoreWordOf({ kind: 'ccrc-package-absent', detail: 'no ccrc' })).toEqual({ word: 'kit-store', detail: 'no ccrc', gaps: [] });
    if (NOT_STAGED_B.kind !== 'gaps') throw new Error('fixture');
    expect(layerStoreWordOf(NOT_STAGED_B)).toEqual({ word: 'kit-store', detail: kitArmWordsOf(NOT_STAGED_B), gaps: NOT_STAGED_B.gaps });
  });
});

describe('laneArmRowRefusal: the Kit arm', () => {
  const OK: LaneArmKitRead = { kind: 'read', verdict: { kind: 'ok' } };
  const GAPS: KitArmVerdict = { kind: 'gaps', storeAbsent: false, gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] };
  const row = (lane: (typeof LANE_ARM_LANES)[number]) => laneArmRowViewOf(lane, { kind: 'row', choice: 'shadow', updatedAt: 0, importedAt: null, imported: null }, null);
  const ask = (lane: (typeof LANE_ARM_LANES)[number], live: boolean, kit: LaneArmKitRead) =>
    laneArmRowRefusal(lane, row(lane), live, { ok: true, exists: true }, { ok: true, value: 99 }, kit);
  const KIT_LANES = Object.values(KIT_ROLE_LANES);

  it('each Kit launch row maps to its role, and no other lane does', () => {
    for (const lane of LANE_ARM_LANES) {
      const role = kitLaunchRoleOfLane(lane);
      if ((KIT_LANES as readonly string[]).includes(lane)) expect(KIT_ROLE_LANES[role as KitLaunchRole], lane).toBe(lane);
      else expect(role, lane).toBeNull();
    }
  });

  it('a Live request that was not asked refuses every Kit launch row as unreadable, never as a pass', () => {
    for (const lane of KIT_LANES) {
      expect(ask(lane, true, { kind: 'not-asked' }), lane).toEqual({ kind: 'unreadable', detail: LANE_ARM_TEXT.kitStoreNotMeasured });
    }
  });

  it('a verdict other than ok refuses kit-store with its words and gaps; ok passes', () => {
    for (const lane of KIT_LANES) {
      expect(ask(lane, true, { kind: 'read', verdict: GAPS }), lane).toEqual({
        kind: 'kit-store', detail: expect.stringContaining('pkg-a@src-a'), gaps: GAPS.kind === 'gaps' ? GAPS.gaps : [],
      });
      expect(ask(lane, true, OK), lane).toBeNull();
    }
    expect(ask('kit-launch', true, { kind: 'read', verdict: { kind: 'store-unmeasured', detail: 'old ccd' } })).toEqual({ kind: 'kit-store', detail: 'old ccd', gaps: [] });
  });

  it('Shadow and every other lane never ask the store, whatever the kit read says', () => {
    for (const lane of LANE_ARM_LANES) {
      const refusal = (live: boolean, kit: LaneArmKitRead) => ask(lane, live, kit);
      expect(refusal(false, { kind: 'not-asked' }), `${lane} shadow`).toBeNull();
      if (!(KIT_LANES as readonly string[]).includes(lane) && lane !== KIT_GATEWAY_CLI_LANE) expect(refusal(true, { kind: 'not-asked' }), `${lane} live`).toBeNull();
    }
  });

  // Kit wave 23: the Atlassian CLI's row asks its own reading, `twgArm.ts#twgArmOf`.
  it('the Atlassian CLI row\'s Live is refused, naming every cause, until its own reading is ok; the other kind of reading never passes it', () => {
    const REFUSED: LaneArmKitRead = { kind: 'twg', verdict: { kind: 'refused', causes: ['twg-binary-unplaced', 'twg-staging-unpassed'] } };
    const r = ask(KIT_GATEWAY_CLI_LANE, true, REFUSED);
    expect(r).toEqual({ kind: 'gated', reason: LANE_ARM_TEXT.twgRefused([TWG_ARM_CAUSE_TEXT['twg-binary-unplaced'], TWG_ARM_CAUSE_TEXT['twg-staging-unpassed']]) });
    expect(ask(KIT_GATEWAY_CLI_LANE, true, { kind: 'twg', verdict: { kind: 'ok' } })).toBeNull();
    for (const other of [{ kind: 'not-asked' }, OK] as LaneArmKitRead[]) {
      expect(ask(KIT_GATEWAY_CLI_LANE, true, other)).toEqual({ kind: 'unreadable', detail: LANE_ARM_TEXT.twgNotMeasured });
    }
    expect(ask(KIT_GATEWAY_CLI_LANE, false, REFUSED), 'the way back to Shadow').toBeNull();
    for (const lane of KIT_LANES) expect(ask(lane, true, { kind: 'twg', verdict: { kind: 'ok' } }), lane).toEqual({ kind: 'unreadable', detail: LANE_ARM_TEXT.kitStoreNotMeasured });
  });

  it('the refusal word is kit-store at 409 with the gaps beside the detail', () => {
    const r = laneArmRefusalOf({ kind: 'kit-store', detail: 'words', gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] });
    expect(r).toEqual({ word: 'kit-store', detail: 'words', gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] });
  });
});

// ── the read composition ──────────────────────────────────────────────────────────────────────────────────────────────

const CAPS = { ccdVerbs: ['caps', KIT_HOMES_CAP] };
const censusLine = (extra: Record<string, unknown>): string => JSON.stringify({ v: 1, verb: 'kit-homes', ok: true, homes: [], ...extra });
const ran = (stdout: string, ok = true): CcdResult => ({ ran: true, ok, stdout, stderr: ok ? '' : 'ccd: boom', killed: false, signal: null });
const counting = (res: CcdResult): { run: RunCcd; seen: CcdArgv[] } => {
  const seen: CcdArgv[] = [];
  return { seen, run: async (argv) => { seen.push(argv); return res; } };
};
const plan = (packages: KitPackage[]): SeedPlan => ({
  homesRead: 1, homesUnread: [], packages, sources: [{ name: 'src-a', kind: 'github', location: 'org-a/src-a', trusted: true }], roleLayers: [], majority: [], leftOut: [],
});
const coordOf = (packages: KitPackage[] = [pkg('pkg-a@src-a', '1.0.0')]): CoordStore => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-kit-arm-'), 'coord.db')));
  expect(applySeed(coord.db, plan(packages), 'test', 1)).toBe('seeded');
  return coord;
};
/** `fleet` is the box's measured verbs; `'unmeasured'` is a fleet state that never measured them. */
const depsOf = (coord: CoordStore, run: RunCcd, fleet: { ccdVerbs: string[] | null } | 'unmeasured' = CAPS): KitArmReadDeps =>
  ({ coord, runCcd: run, fleetState: () => (fleet === 'unmeasured' ? { ccdVerbs: null } : fleet) });
const STAGED = censusLine({ ccrcPackage: CCRC_READ, packageStore: { state: 'read', packages: [{ name: 'pkg-a@src-a', versions: ['1.0.0'] }] } });
const EMPTY_STORE = censusLine({ ccrcPackage: CCRC_READ, packageStore: { state: 'read', packages: [] } });

describe('kitArmReadFor', () => {
  it('a Shadow choice and a lane that is no Kit launch row answer not-asked and never run ccd', async () => {
    const coord = coordOf();
    const { run, seen } = counting(ran(STAGED));
    for (const lane of LANE_ARM_LANES) expect(await kitArmReadFor(depsOf(coord, run), lane, false), `${lane} shadow`).toEqual({ kind: 'not-asked' });
    for (const lane of LANE_ARM_LANES.filter((l) => kitLaunchRoleOfLane(l) === null)) {
      expect(await kitArmReadFor(depsOf(coord, run), lane, true), `${lane} live`).toEqual({ kind: 'not-asked' });
    }
    expect(seen).toEqual([]);
  });

  it('the Atlassian CLI row\'s Live measures its own arm once, never ccd; its Shadow and every other lane never measure it', async () => {
    const coord = coordOf();
    const { run, seen } = counting(ran(STAGED));
    let asked = 0;
    const verdict = { kind: 'refused' as const, causes: ['twg-staging-unpassed' as const] };
    const deps: KitArmReadDeps = { ...depsOf(coord, run), twgArm: async () => { asked += 1; return verdict; } };
    for (const lane of LANE_ARM_LANES) await kitArmReadFor(deps, lane, false);
    for (const lane of LANE_ARM_LANES.filter((l) => kitLaunchRoleOfLane(l) === null && l !== KIT_GATEWAY_CLI_LANE)) await kitArmReadFor(deps, lane, true);
    expect(asked).toBe(0);
    expect(await kitArmReadFor(deps, KIT_GATEWAY_CLI_LANE, true)).toEqual({ kind: 'twg', verdict });
    expect([asked, seen]).toEqual([1, []]);
  });

  it('a Live worker row over a store holding what its layers compose is ok, and asked ccd once for the census', async () => {
    const coord = coordOf();
    setLayer(coord.db, layer('role', 'worker', ['pkg-a@src-a']), 'test', 2);
    const { run, seen } = counting(ran(STAGED));
    expect(await kitArmReadFor(depsOf(coord, run), 'kit-launch-worker', true)).toEqual({ kind: 'read', verdict: { kind: 'ok' } });
    expect(seen).toEqual([CCD_ARGV.kitHomes()]);
  });

  it('a package the store lacks is a gap naming it', async () => {
    const coord = coordOf();
    setLayer(coord.db, layer('role', 'worker', ['pkg-a@src-a']), 'test', 2);
    const { run } = counting(ran(EMPTY_STORE));
    expect(await kitArmReadFor(depsOf(coord, run), 'kit-launch-worker', true)).toEqual({
      kind: 'read', verdict: { kind: 'gaps', storeAbsent: false, gaps: [{ name: 'pkg-a@src-a', version: '1.0.0', reason: 'not-staged' }] },
    });
  });

  it('a project layer counts for every role; another role\'s layer for none but its own', async () => {
    const coord = coordOf([pkg('pkg-a@src-a', '1.0.0'), pkg('pkg-p@src-a', '1.0.0'), pkg('pkg-r@src-a', '1.0.0')]);
    setLayer(coord.db, layer('project', 'project-a', ['pkg-p@src-a']), 'test', 2);
    setLayer(coord.db, layer('role', 'reviewer', ['pkg-r@src-a']), 'test', 2);
    const { run } = counting(ran(STAGED));
    const gapsOf = async (lane: 'kit-launch' | 'kit-launch-worker' | 'kit-launch-plain') => {
      const r = await kitArmReadFor(depsOf(coord, run), lane, true);
      return r.kind === 'read' && r.verdict.kind === 'gaps' ? r.verdict.gaps.map((g) => g.name) : [];
    };
    expect(await gapsOf('kit-launch-plain')).toEqual(['pkg-p@src-a']);
    expect(await gapsOf('kit-launch-worker')).toEqual(['pkg-p@src-a']);
    expect(await gapsOf('kit-launch')).toEqual(['pkg-p@src-a', 'pkg-r@src-a']);
  });

  it('a pinned flow\'s package counts for a worker and a reviewer, and not for a plain session', async () => {
    const coord = coordOf([pkg('pkg-a@src-a', '1.0.0'), pkg('pkg-f@src-a', '1.0.0')]);
    const doc: FlowDoc = { ...skeletonFlowDoc('Flow A'), blocks: [...skeletonFlowDoc('Flow A').blocks,
      { id: 'skill-1', kind: 'skill', title: 'skill-1', role: 'worker', skill: 'pkg-f:x', outcomes: ['done'], at: { x: 0, y: 0 } }] };
    const id = coord.createFlow(doc, null, 1);
    expect(coord.publishFlow(id, doc, 2)).toMatchObject({ ok: true });
    expect(coord.setDefaultFlow(id)).toEqual({ ok: true });
    const opened = coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a' });
    if (!('id' in opened)) throw new Error('fixture openRun refused');
    const { run } = counting(ran(STAGED));
    const namesOf = async (lane: 'kit-launch' | 'kit-launch-worker' | 'kit-launch-plain') => {
      const r = await kitArmReadFor(depsOf(coord, run), lane, true);
      return r.kind === 'read' && r.verdict.kind === 'gaps' ? r.verdict.gaps.map((g) => g.name) : [];
    };
    expect(await namesOf('kit-launch-worker')).toEqual(['pkg-f@src-a']);
    expect(await namesOf('kit-launch')).toEqual(['pkg-f@src-a']);
    expect(await namesOf('kit-launch-plain')).toEqual([]);
  });

  it('a ccd without the census verb is store-unmeasured; unmeasured verbs, a failed run and a census with no store field keep their words', async () => {
    const coord = coordOf();
    const { run, seen } = counting(ran(STAGED));
    expect(await kitArmReadFor(depsOf(coord, run, { ccdVerbs: ['caps'] }), 'kit-launch', true)).toMatchObject({ kind: 'read', verdict: { kind: 'store-unmeasured' } });
    expect(seen).toEqual([]);
    expect(await kitArmReadFor(depsOf(coord, run, 'unmeasured'), 'kit-launch', true))
      .toEqual({ kind: 'read', verdict: { kind: 'store-unreadable', detail: expect.stringContaining('caps-unmeasured') } });
    const failed = counting(ran('', false));
    expect(await kitArmReadFor(depsOf(coord, failed.run), 'kit-launch', true))
      .toEqual({ kind: 'read', verdict: { kind: 'store-unreadable', detail: expect.stringContaining('boom') } });
    const old = counting(ran(censusLine({ ccrcPackage: CCRC_READ })));
    expect(await kitArmReadFor(depsOf(coord, old.run), 'kit-launch', true)).toMatchObject({ kind: 'read', verdict: { kind: 'store-unmeasured' } });
  });

  it('a store ccd could not list never gives gaps, and a catalogue that cannot be read is unreadable with why', async () => {
    const coord = coordOf();
    setLayer(coord.db, layer('role', 'worker', ['pkg-a@src-a']), 'test', 2);
    const unlisted = counting(ran(censusLine({ ccrcPackage: CCRC_READ, packageStore: { state: 'unreadable', detail: 'search permission denied' } })));
    expect(await kitArmReadFor(depsOf(coord, unlisted.run), 'kit-launch-worker', true))
      .toEqual({ kind: 'read', verdict: { kind: 'store-unreadable', detail: expect.stringContaining('search permission denied') } });
    coord.db.exec('DROP TABLE kit_packages');
    const { run } = counting(ran(STAGED));
    expect(await kitArmReadFor(depsOf(coord, run), 'kit-launch-worker', true))
      .toEqual({ kind: 'read', verdict: { kind: 'store-unreadable', detail: expect.stringContaining('catalogue') } });
  });
});

// Final review I2: the coordinator's box-token Live door and the Overlord's start lane skip the package store check because
// `not-w1a` answers first for a Kit launch row. That holds only while no Kit launch row is a W1a row.
describe('a Kit launch row is never a W1a row', () => {
  const KIT_LANES = Object.values(KIT_ROLE_LANES);
  const row = (lane: (typeof LANE_ARM_LANES)[number]) => laneArmRowViewOf(lane, { kind: 'row', choice: 'shadow', updatedAt: 1, importedAt: null, imported: null }, null);

  it('no Kit launch lane is in W1A_ARM_ROWS', () => {
    expect(KIT_LANES.filter((l) => isW1aArmRow(l))).toEqual([]);
    expect((W1A_ARM_ROWS as readonly string[]).filter((l) => (KIT_LANES as readonly string[]).includes(l))).toEqual([]);
  });

  it('the coordinator Live door answers not-w1a for every Kit launch lane, whatever its gate, baseline and record', () => {
    for (const lane of KIT_LANES) {
      expect(decideLaneArmCoordLive({ lane, row: row(lane), baseline: { ok: true, exists: true }, recorded: { ok: true, value: 99 }, gate: null }), lane)
        .toEqual({ kind: 'not-w1a' });
    }
  });

  it('the Overlord start lane refuses every Kit launch lane as not-w1a, ticked or not', () => {
    for (const lane of KIT_LANES) {
      for (const ticked of [true, false]) {
        expect(decideLaneArmStartLane({ lane, row: row(lane), baseline: { ok: true, exists: true }, recorded: { ok: true, value: 99 }, ticked, spent: false, gate: null }), `${lane} ${ticked}`)
          .toEqual({ kind: 'not-w1a' });
      }
    }
  });
});
