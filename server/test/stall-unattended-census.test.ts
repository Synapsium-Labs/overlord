// The unattended lane's negatives (coordinator unattended work design 2026-12-12 §6.7, Table 10; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-8). Three guards, each red by a mutant of its own:
//
// 1. THE IMPORT CENSUS. `coord/unattendedLane.ts` and `coord/unattended.ts` import no dispatch module, nothing that execs, drives
//    tmux or types a prompt, no plan writer by import, not the call-record writer, nothing that schedules; and neither calls `setTimeout`
//    or `setInterval`. Read through the scan parser's import list, type-only edges included (`ImportEdge.typeOnly` is NOT filtered
//    out), so neither file may even NAME a type declared in a forbidden module. The designed lane passes it: the cap arrives as
//    the lane's own `UnattendedCap`, built in the wiring file, and the blocks through the store's delegate. The wiring file is
//    not in the census: it is the stall pass's side of the seam.
// 2. THE ONE-READER TABLES (review round 3's A7): `READY_COUNT_CONSUMERS`, `MOVE_CONSUMERS`, `SCOPE_WRITERS` and
//    `START_KEY_USERS`. They land EMPTY in U1 (no consumer of the ready count, of moves or of a scope key exists in this tree
//    yet); each later wave adds its rows in the commit that adds its consumer. The machinery below checks every row through
//    `scan/symbols.ts#sourceOfSymbol` (a row whose symbol does not resolve is a dead name, and fails), and its rules are held by
//    control cases over fixture sources, so an empty table is not an unchecked one.
// 3. THE DISABLED SWEEP: with `stall-watch-disabled` standing the stall pass returns before it reads anything, so the lane writes no
//    programme row, no episode, no step word and no line, and no count rises (the count-only calls sit after that return).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { STALL_WATCH_DISABLED_MARKER } from '../../shared/switches.js';
import { callsIn, parsedFile, sourceOfSymbol, symbolOf } from './scan/symbols.js';
import { parseSource, type ImportEdge } from './scan/parse.js';
import { T0, World } from './helpers/unattendedGateFixture.js';

// ── 1. the import census ─────────────────────────────────────────────────────────────────────────────────────────────────

const LANE_FILES = ['server/src/coord/unattendedLane.ts', 'server/src/coord/unattended.ts'] as const;

/** The modules a lane file may never import (resolved, `.js` dropped, relative to `server/src`). Dispatch modules (the cap arrives as
 *  the lane's own tagged fact), the call-record writer and its door, the plan's act writer and its routes, and whatever execs,
 *  drives tmux, types a prompt or schedules. */
const FORBIDDEN_MODULES = new Set([
  'coord/dispatch', 'coord/dispatchDecide',
  'coord/coordCallsStore', 'coord/coordCalls', 'coord/coordCallsRoute',
  'coord/planActStore', 'coord/planRoutes', 'coord/mirrorplan',
  'exec', 'retireExecutor', 'laneSchedule', 'pty', 'sessionws', 'inject/send',
]);
/** A module-name shape that is forbidden whatever its place: a prompt sender, a tmux driver, a scheduler or a timer. */
const FORBIDDEN_SHAPE = /(^|\/)(inject\/[^/]*|[^/]*tmux[^/]*|[^/]*sendPrompt[^/]*|[^/]*schedul[^/]*|[^/]*timer[^/]*|[^/]*poller?)$/i;
/** Node modules a lane file may never load: a process, a worker, a timer. */
const FORBIDDEN_NODE = /^node:(child_process|cluster|worker_threads|timers|timers\/promises)$/;
/** Names no import may bind, wherever it comes from. */
const FORBIDDEN_NAMES = new Set(['sendPrompt', 'exec', 'execFile', 'spawn', 'fork', 'setTimeout', 'setInterval', 'setImmediate']);
/** The ONE planStore edge a lane file may hold: the plan store port's type, which `ticketFactsOf` takes. (`planStore.ts` also holds
 *  the plan's writers, so nothing else of it may be named.) This is an IMPORT census (spec §6.7's scope): the port's type is a
 *  shape over every plan-store function, its writers included, so a writer CALL through `deps.plan` would pass it. Known limit
 *  (U1 review F4): narrowing `deps.plan` to a read-only `Pick` needs U0's `readPlanView` and `workMapFactsOf` to take that `Pick`
 *  too; follow-up `unattended-plan-read-pick`. */
const ALLOWED_PLAN_STORE_NAMES = new Set(['PlanStorePort']);
const TIMER_CALLS = new Set(['setTimeout', 'setInterval']);

/** Where a specifier points, relative to `server/src` with no extension (`'./dispatch.js'` from `coord/x.ts` is `coord/dispatch`);
 *  a package or `node:` specifier is returned as written. */
const resolved = (fromFile: string, specifier: string): string => {
  if (!specifier.startsWith('.')) return specifier;
  const base = path.posix.dirname(fromFile.replace(/^server\/src\//, ''));
  return path.posix.normalize(path.posix.join(base, specifier)).replace(/\.(js|ts)$/, '');
};

/** Every violation in one file's module-level imports, one sentence each. Type-only edges are walked like any other. */
export const importViolationsOf = (file: string, edges: readonly ImportEdge[]): string[] => {
  const out: string[] = [];
  for (const e of edges) {
    const target = resolved(file, e.specifier);
    const where = `${file}:${e.line} imports ${e.specifier}${e.typeOnly ? ' (type only)' : ''}`;
    if (FORBIDDEN_MODULES.has(target) || FORBIDDEN_SHAPE.test(target) || FORBIDDEN_NODE.test(target)) out.push(`${where}: a forbidden module`);
    for (const n of e.names) if (FORBIDDEN_NAMES.has(n)) out.push(`${where}: binds the forbidden name ${n}`);
    if (target === 'coord/planStore') {
      const extra = e.names.filter((n) => !ALLOWED_PLAN_STORE_NAMES.has(n));
      if (extra.length > 0) out.push(`${where}: names ${extra.join(', ')} of the plan store, which holds the plan's writers`);
    }
  }
  return out;
};
/** Every `setTimeout` or `setInterval` call in a parsed source (a member call included: `globalThis.setTimeout`). */
export const timerCallsOf = (calls: readonly { name: string | null; line: number }[]): number[] =>
  calls.filter((c) => c.name !== null && TIMER_CALLS.has(c.name)).map((c) => c.line);

describe('U1-8 Step 1: the lane files\' import census', () => {
  for (const file of LANE_FILES) {
    it(`${file} imports no dispatch, exec, tmux, prompt, plan-write, call-record-write or scheduler module, type-only edges counted`, () => {
      const parsed = parsedFile(file);
      expect(parsed.imports.length).toBeGreaterThan(0);          // the scan reads this file's imports: an empty list is a blind scan
      expect(importViolationsOf(file, parsed.imports)).toEqual([]);
    });
    it(`${file} calls neither setTimeout nor setInterval`, () => {
      expect(timerCallsOf(parsedFile(file).calls)).toEqual([]);
    });
  }

  it('the scan is not blind: the lane reads the decider, the store\'s port and the stall reader through edges the census walks', () => {
    const specs = parsedFile('server/src/coord/unattendedLane.ts').imports.map((e) => resolved('server/src/coord/unattendedLane.ts', e.specifier));
    expect(specs).toEqual(expect.arrayContaining(['coord/unattended', 'coord/stall', 'coord/planStore']));
    expect(parsedFile('server/src/coord/unattendedLane.ts').imports.some((e) => e.typeOnly)).toBe(true);   // type edges are in the list
  });

  describe('control: the census reds a fixture source', () => {
    const violations = (text: string): string[] => importViolationsOf('server/src/coord/unattendedLane.ts', parseSource(text, 'fixture.ts').imports);
    it('a value import of a dispatch module, and a TYPE-ONLY import of one', () => {
      expect(violations("import { capsMeasured } from './dispatch.js';")).toHaveLength(1);
      expect(violations("import type { CapPorts } from './dispatch.js';")).toHaveLength(1);
      expect(violations("import { type CapPorts } from './dispatchDecide.js';")).toHaveLength(1);
    });
    it('the call-record writer, the plan act writer, exec, a prompt sender, a tmux driver, a scheduler and node\'s process modules', () => {
      for (const spec of ['./coordCallsStore.js', './planActStore.js', '../exec.js', '../inject/send.js', '../tmuxDriver.js', '../laneSchedule.js',
        '../poller.js', 'node:child_process', 'node:timers']) {
        expect(violations(`import { x } from '${spec}';`), spec).toHaveLength(1);
      }
      expect(violations("import { sendPrompt } from '../somewhere.js';")).toHaveLength(1);
    });
    it('the plan store: its port\'s type passes, any other name of it does not', () => {
      expect(violations("import type { PlanStorePort } from './planStore.js';")).toEqual([]);
      expect(violations("import { applyPlanChanges } from './planStore.js';")).toHaveLength(1);
    });
    it('an ordinary module passes, and a re-export of a forbidden one does not', () => {
      expect(violations("import { notify } from '../notice.js';\nimport type { StallInput } from './stall.js';")).toEqual([]);
      expect(violations("export { capsMeasured } from './dispatch.js';")).toHaveLength(1);
    });
    it('a setTimeout call, a setInterval call and a member call of either are found; a mention is not', () => {
      const calls = (t: string) => timerCallsOf(parseSource(t, 'fixture.ts').calls);
      expect(calls('setTimeout(() => 1, 5);')).toEqual([1]);
      expect(calls('\nsetInterval(f, 1);')).toEqual([2]);
      expect(calls('globalThis.setTimeout(f, 1);')).toEqual([1]);
      expect(calls('// setTimeout(f, 1)\nconst s = "setInterval(f)";')).toEqual([]);
    });
  });
});

// ── 2. the one-reader tables ─────────────────────────────────────────────────────────────────────────────────────────────

/** One consumer or writer: the file (relative to the repository root) and the NAMED function that holds the code (an anonymous
 *  handler or a deps-literal property gets a named helper of its own, `sourceOfSymbol` keys named functions only). A consumer
 *  names only the readers it calls: a row sits in a table only for the readers its function calls. */
interface Row { readonly file: string; readonly symbol: string }

/** Consumers of the ready COUNT: each names `openUnsuspendedCountOf` (or `standsReady`) and `stepWordsAt`, and none names the
 *  stored `stepWord` outside those calls, so no consumer reads a stored word itself. U1 lands none; M2 adds `wakeFactsOf`, R1 the
 *  inbox's helper, C2 `softInputsOf`, A1 `resumptionRowsOf` and `turnEndCounts`. */
export const READY_COUNT_CONSUMERS: readonly Row[] = [
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'wakeFactsOf' },   // M2-3: the wake's standing work
  { file: 'server/src/coord/routes.ts', symbol: 'inboxReadyStepsOf' },   // R1-1: the inbox's additive readySteps
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'softInputsOf' },   // C2-1: the soft renewal's ready-unheld wait
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'resumptionRowsOf' },   // A1-1: a start row's count, over the history at the start
  { file: 'server/src/coord/unattended.ts', symbol: 'turnEndCounts' },   // A1-1: R2's rule, over the history at the turn's start
];
/** Consumers of moves: each names `firstMoveSince` and `startScopeOf` (the stored scope) and never `moveScopeOf`, so no consumer
 *  rebuilds a scope. U1 lands none; M2 adds `wakeFactsOf`, R1 `leadMoveOf`, A1 `turnEndCounts` and `fillFirstMoves`. */
export const MOVE_CONSUMERS: readonly Row[] = [
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'wakeFactsOf' },   // M2-3: the wake's move since its start
  { file: 'server/src/continuity/cardFacts.ts', symbol: 'leadMoveOf' },   // R1-1: the card's lead rule, scoped by the stored start scope
  { file: 'server/src/coord/unattended.ts', symbol: 'turnEndCounts' },   // A1-1: R2's rule holds the turn's window against the stored scope
  { file: 'server/src/coord/unattendedLane.ts', symbol: 'fillFirstMoves' },   // A1-1: a start row's first move, in its own span and scope
];
/** The scope writers (three writes by two functions once A1 lands): each names `moveScopeOf` and `noteStartScope`, and no listed
 *  consumer names either. */
export const SCOPE_WRITERS: readonly Row[] = [
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'startScopesOf' },   // M2-3: at a mint and at a compaction end
  { file: 'server/src/coord/unattendedLane.ts', symbol: 'turnStartsOf' },   // A1-1: at a working line of the coordinator's marker
];
/** Every function that turns a start into the scope key: each names `startKeyOf`, so none builds the pair itself. */
export const START_KEY_USERS: readonly Row[] = [
  // M2-3: the writer keys its rows, the reader finds the stored scope, and the wake keys a compaction's notice.
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'startScopesOf' },
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'wakeFactsOf' },
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'wakeActsOf' },
  { file: 'server/src/continuity/cardFacts.ts', symbol: 'leadMoveOf' },   // R1-1: the card's lead rule finds the stored scope by the pair
  // A1-1: the start row keys by the scope row's pair, and the turn's start and end key by the line's `turnAt`.
  { file: 'server/src/continuity/generationsLane.ts', symbol: 'resumptionRowsOf' },
  { file: 'server/src/coord/unattendedLane.ts', symbol: 'turnStartsOf' },
  { file: 'server/src/coord/unattendedLane.ts', symbol: 'turnEndsOf' },
];

/** Source with its comments blanked, so a sentence that names a reader is not a use of it. */
const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
const names = (code: string, word: string): boolean => new RegExp(`\\b${word}\\b`).test(code);

/** What one function's source says wrong under the ready-count rule: the counting reader and the history reader named, and the
 *  stored word named nowhere outside a call of one of the three readers. */
export const readyCountViolations = (source: string): string[] => {
  const code = withoutComments(source);
  const out: string[] = [];
  if (!names(code, 'openUnsuspendedCountOf') && !names(code, 'standsReady')) out.push('names neither openUnsuspendedCountOf nor standsReady');
  if (!names(code, 'stepWordsAt')) out.push('does not name stepWordsAt');
  // Blank each call of the three readers, arguments included; what is left must not name the stored word.
  let rest = code;
  for (const c of parseSource(code, 'fn.ts').calls) {
    if (c.name === 'openUnsuspendedCountOf' || c.name === 'standsReady' || c.name === 'stepWordsAt') {
      rest = rest.slice(0, c.start) + ' '.repeat(c.end - c.start) + rest.slice(c.end);
    }
  }
  if (names(rest, 'stepWord')) out.push('names the stored stepWord outside the readers\' calls');
  return out;
};
export const moveViolations = (source: string): string[] => {
  const code = withoutComments(source);
  return [
    ...(names(code, 'firstMoveSince') ? [] : ['does not name firstMoveSince']),
    ...(names(code, 'startScopeOf') ? [] : ['does not name startScopeOf']),
    ...(names(code, 'moveScopeOf') ? ['names moveScopeOf, which only a scope writer may'] : []),
  ];
};
export const scopeWriterViolations = (source: string): string[] => {
  const code = withoutComments(source);
  return [...(names(code, 'moveScopeOf') ? [] : ['does not name moveScopeOf']), ...(names(code, 'noteStartScope') ? [] : ['does not name noteStartScope'])];
};
/** A listed consumer names neither scope writer's word. */
export const consumerNamesScopeViolations = (source: string): string[] => {
  const code = withoutComments(source);
  return [...(names(code, 'moveScopeOf') ? ['names moveScopeOf'] : []), ...(names(code, 'noteStartScope') ? ['names noteStartScope'] : [])];
};
export const startKeyViolations = (source: string): string[] => (names(withoutComments(source), 'startKeyOf') ? [] : ['does not name startKeyOf']);

/** The source of each row, resolved by `sourceOfSymbol` (which throws, naming the symbol, when it does not resolve exactly once). */
const sourcesOf = (rows: readonly Row[]): Array<{ row: Row; source: string }> => rows.map((row) => ({ row, source: sourceOfSymbol(row.file, row.symbol) }));
const label = (r: Row): string => `${r.file}#${r.symbol}`;
/** The whole census over the four tables, as a list of sentences (empty: it holds). */
export const tableViolationsOf = (t: { ready: readonly Row[]; moves: readonly Row[]; writers: readonly Row[]; keys: readonly Row[] }): string[] => {
  const out: string[] = [];
  const each = (rows: readonly Row[], check: (s: string) => string[]): void => {
    for (const { row, source } of sourcesOf(rows)) for (const v of check(source)) out.push(`${label(row)} ${v}`);
  };
  each(t.ready, readyCountViolations);
  each(t.moves, moveViolations);
  each(t.writers, scopeWriterViolations);
  each([...t.ready, ...t.moves], consumerNamesScopeViolations);
  each(t.keys, startKeyViolations);
  return out;
};

describe('U1-8 Step 1b: the one-reader tables', () => {
  it('each row\'s symbol resolves in its file, exactly once (a row is never a dead name)', () => {
    for (const [name, rows] of Object.entries({ READY_COUNT_CONSUMERS, MOVE_CONSUMERS, SCOPE_WRITERS, START_KEY_USERS })) {
      for (const r of rows) expect(() => symbolOf(r.file, r.symbol), `${name}: ${label(r)}`).not.toThrow();
    }
  });
  it('no row repeats within its table', () => {
    for (const rows of [READY_COUNT_CONSUMERS, MOVE_CONSUMERS, SCOPE_WRITERS, START_KEY_USERS]) {
      expect(new Set(rows.map(label)).size).toBe(rows.length);
    }
  });
  it('every consumer reads the count and the moves through their one reader, every writer through the scope\'s, every key user through startKeyOf', () => {
    expect(tableViolationsOf({ ready: READY_COUNT_CONSUMERS, moves: MOVE_CONSUMERS, writers: SCOPE_WRITERS, keys: START_KEY_USERS })).toEqual([]);
  });

  describe('control: the rules red a fixture source, and pass a good one', () => {
    it('the ready count: the stored word read inline reds, a counting reader without the history reader reds, a clean consumer passes', () => {
      const good = 'function f(c, p, t) { const n = openUnsuspendedCountOf(c, p); const w = stepWordsAt(p, t); return [n, w]; }';
      expect(readyCountViolations(good)).toEqual([]);
      expect(readyCountViolations('function f(c, p, t) { const n = standsReady(c); const w = stepWordsAt(p, t); return n; }')).toEqual([]);
      expect(readyCountViolations('function f(e, p, t) { const n = openUnsuspendedCountOf(e, p); stepWordsAt(p, t); return e.stepWord === null; }')).toHaveLength(1);
      expect(readyCountViolations('function f(e, p) { return openUnsuspendedCountOf(e, p); }')).toEqual(['does not name stepWordsAt']);
      expect(readyCountViolations('function f(p, t) { return stepWordsAt(p, t); }')).toEqual(['names neither openUnsuspendedCountOf nor standsReady']);
      // a comment that names the word is not a use of it; an argument inside a reader's call is allowed
      expect(readyCountViolations('function f(e, p, t) { /* never e.stepWord */ return [openUnsuspendedCountOf(e.stepWord, p), stepWordsAt(p, t)]; }')).toEqual([]);
    });
    it('the moves: a consumer must name both readers and never rebuild a scope', () => {
      expect(moveViolations('function f(r) { const s = startScopeOf(r); return firstMoveSince(s); }')).toEqual([]);
      expect(moveViolations('function f(r) { return firstMoveSince(moveScopeOf(r)); }')).toEqual(['does not name startScopeOf', 'names moveScopeOf, which only a scope writer may']);
      expect(moveViolations('function f(r) { return startScopeOf(r); }')).toEqual(['does not name firstMoveSince']);
    });
    it('the scope writers name both writers\' words, and a listed consumer names neither', () => {
      expect(scopeWriterViolations('function f(r) { noteStartScope(moveScopeOf(r)); }')).toEqual([]);
      expect(scopeWriterViolations('function f(r) { noteStartScope(r); }')).toEqual(['does not name moveScopeOf']);
      expect(scopeWriterViolations('function f(r) { moveScopeOf(r); }')).toEqual(['does not name noteStartScope']);
      expect(consumerNamesScopeViolations('function f(r) { return firstMoveSince(startScopeOf(r)); }')).toEqual([]);
      expect(consumerNamesScopeViolations('function f(r) { return noteStartScope(r); }')).toEqual(['names noteStartScope']);
    });
    it('the key users name startKeyOf', () => {
      expect(startKeyViolations('function f(r) { return startKeyOf(r); }')).toEqual([]);
      expect(startKeyViolations('function f(r) { return { by: r.by, at: r.at }; }')).toEqual(['does not name startKeyOf']);
    });
    it('a row of a real file is checked through sourceOfSymbol: a function that reads no reader reds, and an unresolved symbol throws', () => {
      const dead: Row = { file: 'server/src/coord/unattendedLane.ts', symbol: 'noSuchFunction' };
      const real: Row = { file: 'server/src/coord/unattendedLane.ts', symbol: 'unattendedCountOnly' };
      expect(() => tableViolationsOf({ ready: [dead], moves: [], writers: [], keys: [] })).toThrow(/no symbol 'noSuchFunction'/);
      expect(tableViolationsOf({ ready: [real], moves: [], writers: [], keys: [] })).toEqual([
        `${label(real)} names neither openUnsuspendedCountOf nor standsReady`, `${label(real)} does not name stepWordsAt`]);
      expect(tableViolationsOf({ ready: [], moves: [real], writers: [], keys: [] })).toHaveLength(2);
      expect(tableViolationsOf({ ready: [], moves: [], writers: [real], keys: [] })).toHaveLength(2);
      expect(tableViolationsOf({ ready: [], moves: [], writers: [], keys: [real] })).toEqual([`${label(real)} does not name startKeyOf`]);
      expect(callsIn(symbolOf(real.file, real.symbol)).length).toBeGreaterThan(0);   // the symbol's span is the function's, not empty
    });
  });
});

// ── 3. the disabled sweep ────────────────────────────────────────────────────────────────────────────────────────────────

describe('U1-8 Step 2: with stall-watch-disabled standing, the lane writes and counts nothing', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const EMPTY = { episodes: [], programmes: [], stepWords: [], floor: { digests: 0, programmes: 0, days: 0 } };

  it('from the first pass: no programme row, no episode, no step word, no line, no mail and no floor digest after an hour of passes', async () => {
    const world = await World.standard({ names: [STALL_WATCH_DISABLED_MARKER] });
    await world.run(60);
    expect(world.unattendedSnapshot()).toEqual(EMPTY);
    expect(world.anything()).toEqual({ lines: [], text: [], mail: [] });
    expect(world.programmeRow()).toBeNull();
  });

  it('after a judged hour: the watch is then disabled, and a further hour of passes leaves every row as it stood (no count rises, no lastJudgedAt moves)', async () => {
    const world = await World.standard();
    await world.run(35);                                      // B's episode is open and r1 is recorded at +30
    const before = world.unattendedSnapshot();
    expect(before.episodes).toHaveLength(1);
    expect(before.programmes).toHaveLength(1);
    const lines = world.anything();
    world.names = [STALL_WATCH_DISABLED_MARKER];
    await world.run(100, { from: 36 });
    expect(world.unattendedSnapshot()).toEqual(before);
    expect(world.anything()).toEqual(lines);
    expect(world.sent).toEqual([]);
  });

  it('control: the same world with the watch ENABLED does write (the case above would pass on a lane that never wrote)', async () => {
    const world = await World.standard();
    await world.run(35);
    const snap = world.unattendedSnapshot();
    expect(snap.programmes).toHaveLength(1);
    expect(snap.episodes).toHaveLength(1);
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });
});
