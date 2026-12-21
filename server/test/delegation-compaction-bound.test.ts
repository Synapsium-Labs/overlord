// D-9879, D-9880, D-9881: the compaction's pre-check, its persisted day, and the recovery's end line.
//
// The pre-check (`DelegationCompactionBounder`) decides a skip from the journal's prefix at or below the cut point, and must never decide
// one the full planner would not: the pure rows below feed BOTH the same records and compare their answers on every fixture shape the
// rule turns on (an empty journal, nothing before the floor, a prefix under, exactly at and over the minimum share, a journal entirely
// before the floor, an anchor-limited cut, and carrying that pulls a large prefix under the share). The durable rows show the pre-check
// reads only the prefix. The lane rows show a restart on a spent day does not plan again. Every file is in a FIXTURE directory.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DelegationEventEnvelopeV1 } from '../../shared/api.js';
import { formatDelegationInstant, type DelegationCheckpointV1, type DelegationJournalEntryV1, type DelegationJournalRecordV1 } from '../src/coord/delegation-model.js';
import { DELEGATION_JOURNAL_FILE, DELEGATION_RETENTION_FLOOR_MS, buildDelegationJournalRecord, type DelegationFilePort } from '../src/coord/delegation-journal.js';
import { delegationRecordNaming } from '../src/coord/delegation-checkpoint.js';
import { recoverDelegation } from '../src/coord/delegation-recovery.js';
import { nodeDelegationFilePort } from '../src/coord/delegation-file-port.js';
import { DELEGATION_COMPACTION_DAY_FILE, DelegationDurability } from '../src/coord/delegation-durability.js';
import {
  DELEGATION_COMPACTION_MIN_SHARE,
  DelegationCompactionBounder,
  DelegationCompactionPlanner,
  type DelegationCompactionBoundVerdict,
} from '../src/coord/delegation-compaction.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { localIO } from '../src/io.js';
import { FleetWatcher } from '../src/watch.js';
import { CoordStore } from '../src/coord/store.js';
import { openCoordDb } from '../src/coord/db.js';
import { DELEGATION_EVENTS_CAP } from '../src/coord/delegation-model.js';
import { seedRoster, testDeps } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const D0 = Date.UTC(2026, 9, 1);
const iso = (ms: number): string => formatDelegationInstant(ms);
const PARENT = 'lane-a-demo';
const INC = 'g1';

let serial = 0;
const base = (ms: number) => {
  const n = ++serial;
  return {
    v: 1 as const, observedAt: iso(ms), sessionId: PARENT, parentIncarnation: INC, claudeSessionId: '11111111-2222-3333-4444-555555555555',
    eventId: createHash('sha256').update(`bound-event-${n}`).digest('hex'), bucket: '2026100100', startOffset: n * 100, endOffset: n * 100 + 99,
  };
};
const sessionStart = (ms: number): DelegationEventEnvelopeV1 => ({ ...base(ms), eventKind: 'SessionStart', source: 'startup' });
/** A subagent that never stops: its identity record is carried (K3) while it is at or below the cut point. */
const activeAgent = (ms: number, agentId: string): DelegationEventEnvelopeV1 => ({ ...base(ms), eventKind: 'SubagentStart', agentId, agentType: null });

/** A chain from sequence 1, each event accepted at its own instant. */
function chainOf(events: readonly (readonly [DelegationEventEnvelopeV1, number])[]): DelegationJournalRecordV1[] {
  const out: DelegationJournalRecordV1[] = [];
  let prev: string | null = null;
  events.forEach(([event, ms], i) => {
    const entry: DelegationJournalEntryV1 = { kind: 'evidence-accepted', event };
    const r = buildDelegationJournalRecord({ sequence: i + 1, acceptedAt: iso(ms), previousDigest: prev, entry });
    out.push(r);
    prev = r.digest;
  });
  return out;
}

/** Old records (accepted on day 0, before the 10-day floor at NOW) then new ones (day 11, inside it). */
const NOW = D0 + 12 * DAY;
function journal(old: number, fresh: number, oldAgents = 0): DelegationJournalRecordV1[] {
  const ev: Array<readonly [DelegationEventEnvelopeV1, number]> = [];
  for (let i = 0; i < oldAgents; i++) ev.push([activeAgent(D0 + i * MIN, `agent-${i}`), D0 + i * MIN + 1000]);
  for (let i = oldAgents; i < old; i++) ev.push([sessionStart(D0 + i * MIN), D0 + i * MIN + 1000]);
  for (let i = 0; i < fresh; i++) ev.push([sessionStart(D0 + 11 * DAY + i * MIN), D0 + 11 * DAY + i * MIN + 1000]);
  return chainOf(ev);
}

type Decision = 'nothing-to-cut' | 'below-share' | 'cut';

/** Both deciders over the same records, at uniform 100-byte positions (both read positions only as byte arithmetic). */
function both(records: readonly DelegationJournalRecordV1[], checkpoint?: DelegationCheckpointV1): { planner: Decision; bound: DelegationCompactionBoundVerdict; fed: number } {
  const cp = checkpoint ?? recoverDelegation(null, records).state.checkpoint;
  const planner = new DelegationCompactionPlanner({ checkpoint: cp, ready: true, nowMs: NOW, floorMs: DELEGATION_RETENTION_FLOOR_MS, naming: delegationRecordNaming });
  const bounder = new DelegationCompactionBounder({ checkpoint: cp, nowMs: NOW, floorMs: DELEGATION_RETENTION_FLOOR_MS });
  let fed = 0;
  let open = true;
  records.forEach((r, i) => {
    planner.add(r, { offset: i * 100, length: 100 });
    if (open) { fed++; open = bounder.add(r, { offset: i * 100, length: 100 }); }
  });
  const bytes = records.length * 100;
  const plan = planner.finish(bytes);
  const { verdict, bound } = bounder.finish(bytes, { bytes: 0, lines: 0 });
  const decision: Decision = plan.cutThrough === 0 ? 'nothing-to-cut' : plan.worthwhile ? 'cut' : 'below-share';
  // The rule the pre-check rests on: whenever the planner cuts anything, the bound's prefix IS the planner's cut.
  if (plan.cutThrough > 0) {
    expect(bound.prefixRecords, 'the prefix is the planner\'s cut records').toBe(plan.cutRecords);
    expect(bound.prefixBytes, 'the prefix bytes are the planner\'s cut bytes').toBe(plan.cutBytes);
  } else {
    expect(bound.prefixRecords).toBe(0);
  }
  // A skip the bound decides is the planner's own answer; `plan` defers, and is never a case the planner calls nothing-to-cut.
  if (verdict === 'plan') expect(decision).not.toBe('nothing-to-cut');
  else expect(decision).toBe(verdict);
  return { planner: decision, bound: verdict, fed };
}

describe('D-9879: the pre-check decides the same as the full planner (pure)', () => {
  it('an empty journal: both answer nothing-to-cut', () => {
    expect(both([], recoverDelegation(null, []).state.checkpoint)).toMatchObject({ planner: 'nothing-to-cut', bound: 'nothing-to-cut', fed: 0 });
  });

  it('nothing before the floor: both answer nothing-to-cut, and the bound reads one record', () => {
    expect(both(journal(0, 8))).toEqual({ planner: 'nothing-to-cut', bound: 'nothing-to-cut', fed: 1 });
  });

  it('a prefix under the minimum share (1 of 8): both answer below-share, and the bound stops after the prefix', () => {
    expect(DELEGATION_COMPACTION_MIN_SHARE).toBe(0.25);
    expect(both(journal(1, 7))).toEqual({ planner: 'below-share', bound: 'below-share', fed: 2 });
  });

  it('a prefix of exactly the minimum share (2 of 8): the bound defers and the planner cuts (the share is inclusive)', () => {
    expect(both(journal(2, 6))).toEqual({ planner: 'cut', bound: 'plan', fed: 3 });
  });

  it('a prefix over the minimum share (5 of 8): the bound defers and the planner cuts', () => {
    expect(both(journal(5, 3))).toEqual({ planner: 'cut', bound: 'plan', fed: 6 });
  });

  it('every record before the floor: the anchor limits the cut to all but the last record; the bound defers and the planner cuts', () => {
    expect(both(journal(8, 0))).toEqual({ planner: 'cut', bound: 'plan', fed: 8 });
  });

  it('every record before the floor, but an anchor at record 2: the cut is record 1 alone, and both answer below-share', () => {
    const records = journal(8, 0);
    const early = recoverDelegation(null, records.slice(0, 2)).state.checkpoint;
    expect(both(records, early)).toEqual({ planner: 'below-share', bound: 'below-share', fed: 2 });
  });

  it('a large prefix that carrying pulls under the share (3 of 8, two of them carried): the bound defers and the planner skips', () => {
    expect(both(journal(3, 5, 2))).toEqual({ planner: 'below-share', bound: 'plan', fed: 4 });
  });
});

// ── the durable step ───────────────────────────────────────────────────────────────────────────────────────────────────

const opened: DelegationDurability[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((d) => d.close().catch(() => undefined))); vi.restoreAllMocks(); });

/** The node port, counting the bytes read from the journal. */
function countingPort(): { port: DelegationFilePort; journalRead: () => number } {
  let n = 0;
  const port: DelegationFilePort = {
    ...nodeDelegationFilePort,
    openRead: async (p) => {
      const h = await nodeDelegationFilePort.openRead(p);
      if (h === null || path.basename(p) !== DELEGATION_JOURNAL_FILE) return h;
      return { size: () => h.size(), close: () => h.close(), read: async (at, len) => { const b = await h.read(at, len); n += b.length; return b; } };
    },
  };
  return { port, journalRead: () => n };
}

async function durable(dir: string, port: DelegationFilePort, warn: (m: string) => void = () => {}): Promise<DelegationDurability> {
  let u = 0;
  const d = await DelegationDurability.open({ dir, projection: null, port, now: () => NOW, randomUUID: () => `00000000-0000-4000-8000-${String(++u).padStart(12, '0')}`, warn });
  opened.push(d);
  return d;
}
const apply = (d: DelegationDurability, events: readonly DelegationEventEnvelopeV1[]) =>
  d.applyAccepted({ accepted: events.map((event) => ({ event, acceptedAt: iso(Date.parse(event.observedAt) + 1000) })), cursor: null, interval: null });

describe('D-9879: compactJournal runs the pre-check first and reads only the prefix', () => {
  it('a below-share skip reads the prefix and the last byte, not the journal, and the planner never runs', async () => {
    const dir = mkTmp('ccrc-deleg-bound-');
    const { port, journalRead } = countingPort();
    const d = await durable(dir, port);
    await apply(d, Array.from({ length: 4 }, (_, i) => sessionStart(D0 + i * MIN)));
    await apply(d, Array.from({ length: 1200 }, (_, i) => sessionStart(D0 + 11 * DAY + i * 1000)));
    const size = statSync(path.join(dir, DELEGATION_JOURNAL_FILE)).size;
    const before = journalRead();
    const planner = vi.spyOn(DelegationCompactionPlanner.prototype, 'add');
    const out = await d.compactJournal(NOW, DELEGATION_RETENTION_FLOOR_MS);
    expect(out).toMatchObject({ kind: 'bounded', reason: 'below-share', bound: { prefixRecords: 4, journalBytes: size } });
    expect(planner, 'the full planner did not run').not.toHaveBeenCalled();
    expect(size, 'the journal spans several read chunks').toBeGreaterThan(2 * (1 << 18));
    expect(journalRead() - before, 'the last byte and one 256 KiB chunk, never the whole journal').toBeLessThanOrEqual((1 << 18) + 1);
  });

  it('a prefix at or over the share runs the full planner, which cuts as it did before the pre-check', async () => {
    const dir = mkTmp('ccrc-deleg-bound-');
    const d = await durable(dir, nodeDelegationFilePort);
    await apply(d, Array.from({ length: 60 }, (_, i) => sessionStart(D0 + i * MIN)));
    await apply(d, Array.from({ length: 20 }, (_, i) => sessionStart(D0 + 11 * DAY + i * MIN)));
    const planner = vi.spyOn(DelegationCompactionPlanner.prototype, 'add');
    const out = await d.compactJournal(NOW, DELEGATION_RETENTION_FLOOR_MS);
    expect(out).toMatchObject({ kind: 'compacted', plan: { cutRecords: 60, cutThrough: 60 } });
    expect(planner).toHaveBeenCalled();
  });

  it('a journal whose last byte is not LF is left to the full plan, which refuses it as before', async () => {
    const dir = mkTmp('ccrc-deleg-bound-');
    const d = await durable(dir, nodeDelegationFilePort);
    await apply(d, Array.from({ length: 4 }, (_, i) => sessionStart(D0 + 11 * DAY + i * MIN)));
    writeFileSync(path.join(dir, DELEGATION_JOURNAL_FILE), Buffer.concat([readFileSync(path.join(dir, DELEGATION_JOURNAL_FILE)), Buffer.from('{"torn')]));
    await expect(d.compactJournal(NOW, DELEGATION_RETENTION_FLOOR_MS)).rejects.toThrow();
  });
});

describe('D-9881: every recovery ends with one line that measures it', () => {
  it('the open\'s recovery says ready, how long, and how many records it read and replayed', async () => {
    const dir = mkTmp('ccrc-deleg-bound-');
    const warn: string[] = [];
    const d = await durable(dir, nodeDelegationFilePort, (m) => warn.push(m));
    await apply(d, Array.from({ length: 3 }, (_, i) => sessionStart(D0 + 11 * DAY + i * MIN)));
    warn.length = 0;
    await d.recover();
    expect(warn).toEqual([expect.stringMatching(/^ccrc-server: delegation recovery ended in \d+ ms: ready; 3 records read, 0 replayed$/)]);
  });

  it('a failed recovery says where it failed', async () => {
    const dir = mkTmp('ccrc-deleg-bound-');
    writeFileSync(path.join(dir, 'delegation-checkpoint.json'), 'not json\n');
    const warn: string[] = [];
    await durable(dir, nodeDelegationFilePort, (m) => warn.push(m));
    expect(warn.at(-1)).toMatch(/^ccrc-server: delegation recovery ended in \d+ ms: failed at checkpoint-decode: malformed-json; 0 records read, 0 replayed$/);
  });
});

// ── the persisted day, through the real lane ──────────────────────────────────────────────────────────────────────────

/** 10:00 UTC, a fixed wall instant, and its UTC day number. */
const AT = Date.UTC(2026, 9, 15, 10);
const AT_DAY = Math.floor(AT / DAY);
const worlds: Array<{ watcher: FleetWatcher; coord: CoordStore }> = [];
afterEach(async () => { for (const w of worlds.splice(0)) { await w.watcher.closeDelegation(); w.coord.db.close(); } });

function home(): string {
  const h = mkTmp('ccrc-deleg-day-');
  seedRoster(h);
  mkdirSync(path.join(h, '.cc-sessions'), { recursive: true });
  mkdirSync(path.join(h, '.ccrc'), { recursive: true });
  return h;
}
/** One server process over `h`: a fresh lane, so nothing of an earlier one's memory carries over. */
function lane(h: string) {
  const cfg = loadConfig({ CCRC_HOME: h, CCRC_PROJECTS_ROOT: mkTmp('ccrc-deleg-day-projects-') } as never);
  const coord = new CoordStore(openCoordDb(path.join(h, '.ccrc', 'coord.db')));
  const clock = { ms: 0 };
  const watcher = quietAtTestEnd(new FleetWatcher({ ...testDeps(h), cfg, coord, io: localIO, monotonicMs: () => clock.ms,
    fleetState: { connected: true, downSince: null, ccdVerbs: ['caps', DELEGATION_EVENTS_CAP] },
  } as never, new Bus(), 10_000));
  watcher.setDelegationSeams({ loopTurn: async () => {} });
  const w = { watcher, coord };
  worlds.push(w);
  return { ...w, clock };
}
type Lane = ReturnType<typeof lane>;
async function open(l: Lane, now: number): Promise<DelegationDurability> {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  return (await l.watcher.delegationApplier())!;
}
async function pass(l: Lane, now: number): Promise<void> {
  l.clock.ms += MIN;
  vi.spyOn(Date, 'now').mockReturnValue(now);
  (l.watcher as unknown as { delegationCensus: unknown }).delegationCensus = { measuredAt: now, projects: new Map(), incarnations: new Map() };
  await l.watcher.sweepDelegation([], []);
}
async function restart(l: Lane): Promise<void> {
  await l.watcher.closeDelegation();
  l.coord.db.close();
  worlds.splice(worlds.findIndex((w) => w.watcher === l.watcher), 1);
}
const dayFile = (h: string): string => path.join(h, '.ccrc', DELEGATION_COMPACTION_DAY_FILE);

describe('D-9880: the spent compaction day survives a restart', () => {
  it('a restart on the day already spent does not plan again; the next UTC day does', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = home();
    const first = lane(h);
    const d1 = await open(first, AT);
    const c1 = vi.spyOn(d1, 'compactJournal');
    await pass(first, AT + MIN);
    expect(c1).toHaveBeenCalledTimes(1);
    expect(readFileSync(dayFile(h), 'utf8')).toBe(`${AT_DAY}\n`);
    await restart(first);

    const second = lane(h);
    const d2 = await open(second, AT + HOUR);
    const c2 = vi.spyOn(d2, 'compactJournal');
    await pass(second, AT + HOUR + MIN);
    expect(c2, 'the restarted process read the spent day: no second plan that day').not.toHaveBeenCalled();
    await pass(second, AT + DAY);
    expect(c2, 'the next UTC day plans').toHaveBeenCalledExactlyOnceWith(AT + DAY, DELEGATION_RETENTION_FLOOR_MS);
    expect(readFileSync(dayFile(h), 'utf8')).toBe(`${AT_DAY + 1}\n`);
  });

  it('a day file for another day, or none, plans; an unreadable one is warned and plans', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = home();
    writeFileSync(dayFile(h), 'garbage');
    const l = lane(h);
    const d = await open(l, AT);
    const c = vi.spyOn(d, 'compactJournal');
    await pass(l, AT + MIN);
    expect(c).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.map((x) => String(x[0]))).toContain('ccrc-server: delegation compaction day file unreadable (not one day number and LF); planning as if no day were spent');
    expect(readFileSync(dayFile(h), 'utf8')).toBe(`${AT_DAY}\n`);
  });

  it('a day file that cannot be written is warned, and the attempt still runs', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const l = lane(home());
    const d = await open(l, AT);
    vi.spyOn(d, 'recordCompactionDay').mockRejectedValue(new Error('disk full (fixture)'));
    const c = vi.spyOn(d, 'compactJournal');
    await pass(l, AT + MIN);
    expect(c).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.map((x) => String(x[0]))).toContain('ccrc-server: delegation compaction day file not written: disk full (fixture)');
  });
});
