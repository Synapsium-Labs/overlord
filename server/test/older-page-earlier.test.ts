// Overlord wave 375 (renewal keeps chat history): older pages reach the session's earlier conversations. Three layers:
// the continuation codec (a page of an earlier conversation, and the entry that asks for the conversation before one), the
// pure decisions over the generation chain (`chainStep`, `earlierMember`), and the stream over fixture homes with a real
// coordination store. Fixture homes only; the identity tokens are set by a wrapper over the local adapter, as
// `session-older-page.test.ts` does.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_TICK, SessionStream } from '../src/sessionws.js';
import type { Deps } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { ccdRunner } from '../src/lifecycle.js';
import { Tmux, type Runner } from '../src/exec.js';
import { localIO, type FleetIO } from '../src/io.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { ContinuationKey, PROCESS_CONTINUATION_KEY, readContinuationPayload } from '../src/transcript/continuation.js';
import {
  chainStep, earlierEnd, earlierFileOf, earlierMember, earlierNewestAnswer, gateOlderPage, type ChainFacts,
} from '../src/transcript/olderPageGate.js';
import type { SessionStreamMsg } from '../../shared/api.js';
import { OLDER_PAGE_ENDS, type OlderPageAnswer } from '../../shared/olderPage.js';
import { mkTmp } from './tmpHelpers.js';
import { seedRoster } from './helpers.js';
import { fakeTime } from './fakeTime.js';

afterEach(() => { for (const s of streams.splice(0)) s.stop(); });

const SESSION = 'claude-a-project-f';
const UUID_A = 'a'.repeat(8) + '-aaaa-aaaa-aaaa-' + 'a'.repeat(12);
const UUID_B = 'b'.repeat(8) + '-bbbb-bbbb-bbbb-' + 'b'.repeat(12);
const UUID_C = 'c'.repeat(8) + '-cccc-cccc-cccc-' + 'c'.repeat(12);
const UUID_X = 'd'.repeat(8) + '-dddd-dddd-dddd-' + 'd'.repeat(12);
const INC = '11111111-1111-4111-8111-111111111111';
const INC_OTHER = '22222222-2222-4222-8222-222222222222';
const WORKDIR = '/data/projects/project-f';
const MUNGED = '-data-projects-project-f';
const PID = 40613;
const TOKEN = '1'.repeat(64);

describe('the continuation codec: page and entry', () => {
  const witness = { at: 100, len: 8, sha256: '0'.repeat(64) };
  const cursor = { kind: 'line-start', before: 90 } as const;
  const page = { session: SESSION, path: '/p/a.jsonl', ident: TOKEN, cursor, witness };
  const payloadOf = (token: string): Record<string, unknown> =>
    JSON.parse(Buffer.from(token.split('.')[2]!, 'hex').toString('utf8')) as Record<string, unknown>;
  const flip = (token: string, at: number): string => {
    const digit = token[at]!;
    return token.slice(0, at) + (digit === '0' ? '1' : '0') + token.slice(at + 1);
  };

  it('a page token with no generation opens with generation null, and its payload carries no `g`', () => {
    const key = new ContinuationKey();
    const token = key.issue(page);
    expect(Object.keys(payloadOf(token))).toEqual(['s', 'p', 'i', 'c', 'w']);
    const opened = key.open(token);
    expect(opened).toMatchObject({ ok: true, value: { kind: 'page', session: SESSION, generation: null, cursor } });
  });

  it('a generation page round-trips: the conversation is carried as a keyed tag, never in clear', () => {
    const key = new ContinuationKey();
    const token = key.issue({ ...page, generation: UUID_A });
    expect(token).not.toContain(UUID_A);
    expect(JSON.stringify(payloadOf(token))).not.toContain(UUID_A);
    const opened = key.open(token);
    if (!opened.ok || opened.value.kind !== 'page') throw new Error('not a page');
    expect(opened.value.generation).not.toBeNull();
    expect(key.matches('conv', UUID_A, opened.value.generation!)).toBe(true);
    expect(key.matches('conv', UUID_B, opened.value.generation!)).toBe(false);
    // The next page keeps the generation and moves only the cursor.
    const next = key.open(key.reissue(opened.value, { kind: 'line-start', before: 40 }));
    expect(next).toMatchObject({ ok: true, value: { kind: 'page', generation: opened.value.generation, cursor: { before: 40 } } });
  });

  it('an entry round-trips: its payload is the session and the tag of the conversation reached', () => {
    const key = new ContinuationKey();
    const token = key.issueEntry({ session: SESSION, before: UUID_A });
    expect(Object.keys(payloadOf(token))).toEqual(['s', 'e']);
    expect(token).not.toContain(UUID_A);
    const opened = key.open(token);
    if (!opened.ok || opened.value.kind !== 'entry') throw new Error('not an entry');
    expect(opened.value.session).toBe(SESSION);
    expect(key.matches('conv', UUID_A, opened.value.before)).toBe(true);
  });

  it('one flipped hex digit of an entry, a generation page or a plain page is invalid', () => {
    const key = new ContinuationKey();
    for (const token of [key.issueEntry({ session: SESSION, before: UUID_A }), key.issue({ ...page, generation: UUID_A }), key.issue(page)]) {
      const body = token.indexOf('.', token.indexOf('.') + 1) + 1;
      for (const at of [body + 4, token.length - 1]) expect(key.open(flip(token, at))).toEqual({ ok: false, reason: 'invalid' });
    }
  });

  it('a payload that mixes the shapes, or completes neither, is invalid (decided before any field is trusted)', () => {
    const tag = (c: string): string => c.repeat(32);
    const pageFields = { s: SESSION, p: tag('a'), i: tag('b'), c: ['l', 5], w: [10, 4, tag('c')] };
    expect(readContinuationPayload(pageFields)).toMatchObject({ ok: true });
    expect(readContinuationPayload({ ...pageFields, g: tag('d') })).toMatchObject({ ok: true });
    expect(readContinuationPayload({ s: SESSION, e: tag('d') })).toMatchObject({ ok: true });
    const bad: unknown[] = [
      { ...pageFields, e: tag('d') }, { s: SESSION, e: tag('d'), g: tag('d') }, { s: SESSION, e: tag('d'), p: tag('a') },
      { s: SESSION, e: tag('d'), i: tag('b') }, { s: SESSION, e: tag('d'), c: ['l', 5] }, { s: SESSION, e: tag('d'), w: [10, 4, tag('c')] },
      { s: SESSION }, { s: SESSION, e: 'not-a-tag' }, { s: SESSION, e: 7 }, { ...pageFields, g: 'not-a-tag' }, { ...pageFields, g: 3 },
      { e: tag('d') }, null, 'x',
    ];
    for (const b of bad) expect(readContinuationPayload(b), JSON.stringify(b)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('the gate refuses an entry or a generation page issued for another session as invalid, before anything else', () => {
    const key = new ContinuationKey();
    const entry = key.issueEntry({ session: 'other-session', before: UUID_A });
    const gen = key.issue({ ...page, session: 'other-session', generation: UUID_A });
    for (const t of [entry, gen]) expect(gateOlderPage(key, t, SESSION, null, false)).toEqual({ go: false, answer: expect.objectContaining({ end: 'invalid' }) });
    // One in flight is still `busy` first.
    expect(gateOlderPage(key, entry, SESSION, null, true)).toEqual({ go: false, answer: expect.objectContaining({ end: 'busy' }) });
  });

  it('the gate answers `earlier` for a generation page and `entry` for an entry with no serving checks; a plain page keeps them', () => {
    const key = new ContinuationKey();
    const gen = gateOlderPage(key, key.issue({ ...page, generation: UUID_A }), SESSION, null, false);
    expect(gen).toMatchObject({ go: 'earlier', c: { kind: 'page' } });
    const ent = gateOlderPage(key, key.issueEntry({ session: SESSION, before: UUID_A }), SESSION, { state: 'unreadable' }, false);
    expect(ent).toMatchObject({ go: 'entry', c: { kind: 'entry' } });
    expect(gateOlderPage(key, key.issue(page), SESSION, null, false)).toMatchObject({ go: false, answer: { end: 'unmeasured' } });
    expect(gateOlderPage(key, key.issue(page), SESSION, { state: 'ok', file: '/p/other.jsonl', ident: null }, false))
      .toMatchObject({ go: false, answer: { end: 'changed' } });
    expect(gateOlderPage(key, key.issue(page), SESSION, { state: 'ok', file: '/p/a.jsonl', ident: TOKEN }, false))
      .toMatchObject({ go: true, file: '/p/a.jsonl' });
  });

  it('the reply words are the nine of wave 171 and the two of wave 375', () => {
    expect(OLDER_PAGE_ENDS).toEqual(['more', 'start', 'changed', 'absent', 'unreadable', 'unmeasured', 'invalid', 'expired', 'busy',
      'earlier-unmeasured', 'earlier-absent']);
  });
});

describe('the chain decisions', () => {
  const read = (over: Partial<Extract<ChainFacts, { kind: 'read' }>> = {}): ChainFacts => ({
    kind: 'read', session: SESSION, incarnation: INC, registryIncarnation: { kind: 'measured', incarnation: INC },
    conversation: UUID_C, ownRead: true, earlier: [UUID_A, UUID_B], otherRows: [], ...over,
  });
  const is = (u: string) => (x: string): boolean => x === u;

  describe('chainStep', () => {
    it('finds the conversation before the one reached', () => {
      expect(chainStep(read(), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'previous', uuid: UUID_A });
      expect(chainStep(read(), SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'previous', uuid: UUID_B });
    });
    it('the first conversation of the chain has none before it', () => {
      expect(chainStep(read(), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'none' });
      expect(chainStep(read({ earlier: [], conversation: UUID_C }), SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'none' });
    });
    it('no live generation is none; an unmeasured chain is unmeasured', () => {
      expect(chainStep({ kind: 'none' }, SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'none' });
      expect(chainStep({ kind: 'unmeasured', detail: 'x' }, SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'unmeasured' });
    });
    it('the stream is on a conversation the lane has not minted yet: the proven live one is the one before', () => {
      expect(chainStep(read(), SESSION, is(UUID_X), UUID_X)).toEqual({ kind: 'previous', uuid: UUID_C });
    });
    it('...but only when it read its own card, and never when it is the current one itself', () => {
      expect(chainStep(read({ ownRead: false }), SESSION, is(UUID_X), UUID_X)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ ownRead: false, earlier: [] }), SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'none' });
    });
    it('a conversation that is neither in the chain nor the current one is unmeasured', () => {
      expect(chainStep(read(), SESSION, is(UUID_X), UUID_B)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read(), SESSION, is(UUID_X), null)).toEqual({ kind: 'unmeasured' });
    });
    it('a conversation the registry\'s read lists for another row is never a step, even when the lineage lists it as earlier', () => {
      // The lineage filters other rows by identity; the registry's read (`registryRowOfSession`) by session id alone, so a
      // conversation can be in both lists. Other-row wins: the gate drops it from `earlier` (review of wave 375, F10).
      expect(chainStep(read({ otherRows: [UUID_A] }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'none' });
      expect(chainStep(read({ otherRows: [UUID_B] }), SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'previous', uuid: UUID_A });
    });
    it("another session's lineage, a null incarnation and a registry that disagrees or did not measure are unmeasured", () => {
      expect(chainStep(read({ session: 'other-session' }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ incarnation: null }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ registryIncarnation: { kind: 'measured', incarnation: INC_OTHER } }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ registryIncarnation: { kind: 'absent' } }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ registryIncarnation: { kind: 'unmeasured', detail: 'x' } }), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'unmeasured' });
    });
  });

  describe('earlierMember', () => {
    it('names a conversation of `earlier`', () => {
      expect(earlierMember(read(), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'member', uuid: UUID_A });
      expect(earlierMember(read(), SESSION, is(UUID_B), UUID_C)).toEqual({ kind: 'member', uuid: UUID_B });
    });
    it('names the proven live conversation when it is not the stream\'s current one', () => {
      expect(earlierMember(read(), SESSION, is(UUID_C), UUID_X)).toEqual({ kind: 'member', uuid: UUID_C });
      expect(earlierMember(read(), SESSION, is(UUID_C), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember(read({ ownRead: false }), SESSION, is(UUID_C), UUID_X)).toEqual({ kind: 'unmeasured' });
    });
    it('OTHER-ROW WINS for the live conversation too: one another row recorded is never a member nor a step (review finding 1)', () => {
      expect(earlierMember(read({ otherRows: [UUID_C] }), SESSION, is(UUID_C), UUID_X)).toEqual({ kind: 'unmeasured' });
      expect(chainStep(read({ otherRows: [UUID_C] }), SESSION, is(UUID_X), UUID_X)).toEqual({ kind: 'unmeasured' });
      // And an earlier one listed there by the registry's read, whatever the lineage's own list says.
      expect(earlierMember(read({ otherRows: [UUID_A] }), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
      // Another row's conversation that is not this chain's changes nothing.
      expect(earlierMember(read({ otherRows: [UUID_X] }), SESSION, is(UUID_C), UUID_X)).toEqual({ kind: 'member', uuid: UUID_C });
    });
    it('a tag that names no member (another row incarnation, an unknown conversation) is unmeasured', () => {
      expect(earlierMember(read(), SESSION, is(UUID_X), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember({ kind: 'none' }, SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember({ kind: 'unmeasured', detail: 'x' }, SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
    });
    it('the session and incarnation preconditions hold here too', () => {
      expect(earlierMember(read({ session: 'other-session' }), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember(read({ incarnation: null }), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember(read({ registryIncarnation: { kind: 'measured', incarnation: INC_OTHER } }), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
      expect(earlierMember(read({ registryIncarnation: { kind: 'absent' } }), SESSION, is(UUID_A), UUID_C)).toEqual({ kind: 'unmeasured' });
    });
  });

  describe('earlierNewestAnswer', () => {
    const key = new ContinuationKey();
    const ev = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: 'system' as const, uuid: `e${i}`, ts: '2026-11-24T10:00:00.000Z', text: `m${i}` }));
    it('a window that began at byte 0 but bound nothing (no identity token) is unmeasured, never an entry past its older records', () => {
      // `readBacklog` answers only the newest records even of a window that began at the file's first byte, so an entry
      // here would skip every record before them in silence.
      const a = earlierNewestAnswer(key, SESSION, UUID_A, '/f', { events: ev(50), offset: 9000, missing: false, measured: true, scanEnd: 0 }, false);
      expect(a.end).toBe('earlier-unmeasured');
      expect(a.events).toEqual([]);
    });
    it('an empty earlier transcript goes straight on to the conversation before it, with the boundary', () => {
      const a = earlierNewestAnswer(key, SESSION, UUID_A, '/f', { events: [], offset: 0, missing: false, measured: true, scanEnd: 0 }, true);
      expect(a.end).toBe('more');
      expect(a.renewed).toBe(true);
      expect(a.conversation).toBe(UUID_A);
      const opened = key.open(a.continuation);
      expect(opened.ok && opened.value.kind).toBe('entry');
    });
    it('the same empty window from a file whose size is not 0 (one record with no newline yet) is unmeasured (F11)', () => {
      const a = earlierNewestAnswer(key, SESSION, UUID_A, '/f', { events: [], offset: 0, missing: false, measured: true, scanEnd: 0 }, false);
      expect(a).toEqual({ type: 'older-page', events: [], gap: false, end: 'earlier-unmeasured' });
    });
  });

  describe('the end words of an earlier file, held apart (review of wave 375, F2)', () => {
    it('a ladder that searched everywhere and found nothing is `earlier-absent`; an incomplete search is `earlier-unmeasured`', () => {
      expect(earlierFileOf({ kind: 'fallback', complete: true })).toEqual({ end: 'earlier-absent' });
      expect(earlierFileOf({ kind: 'fallback', complete: false })).toEqual({ end: 'earlier-unmeasured' });
      expect(earlierFileOf({ kind: 'found', path: '/p/a.jsonl' })).toEqual({ file: '/p/a.jsonl' });
    });
    it('a read that failed: absent is `earlier-absent`, unreadable and unmeasured are `earlier-unmeasured`, changed stays', () => {
      expect(earlierEnd('absent')).toBe('earlier-absent');
      expect(earlierEnd('unreadable')).toBe('earlier-unmeasured');
      expect(earlierEnd('unmeasured')).toBe('earlier-unmeasured');
      expect(earlierEnd('changed')).toBe('changed');
    });
  });
});

// ---- the stream -----------------------------------------------------------------------------------------------------

const userLine = (uuid: string, text: string): string =>
  `${JSON.stringify({ uuid, parentUuid: null, isSidechain: false, timestamp: '2026-11-24T10:00:00.000Z', type: 'user', message: { role: 'user', content: text } })}\n`;
const transcriptOf = (n: number, prefix: string, secretAt: number[] = [], secret = ''): string =>
  Array.from({ length: n }, (_, i) => userLine(`${prefix}${i}`, secretAt.includes(i) ? `key ${secret}` : `message ${i}`)).join('');

/** A fixture home whose registry names `current` as the session's conversation; transcripts `a` (the earlier) and `b`. */
const seedHome = (home: string, current: string, files: Record<string, string>): Record<string, string> => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude-a', project: 'project-f', workdir: WORKDIR, uuid: current, started: '1', generation: INC };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${SESSION}.${k}`), v);
  const sess = path.join(home, '.claude-a', 'sessions');
  mkdirSync(sess, { recursive: true });
  writeFileSync(path.join(sess, `${PID}.json`), JSON.stringify({
    pid: PID, sessionId: current, cwd: WORKDIR, name: 'project-f-a1', status: 'idle', statusUpdatedAt: 1784582728369, version: '2.1.210',
  }));
  const tdir = path.join(home, '.claude-a', 'projects', MUNGED);
  mkdirSync(tdir, { recursive: true });
  const paths: Record<string, string> = {};
  for (const [uuid, text] of Object.entries(files)) {
    paths[uuid] = path.join(tdir, `${uuid}.jsonl`);
    writeFileSync(paths[uuid]!, text);
  }
  return paths;
};

/** The local adapter whose bounded reads carry one identity token, a log of every file it read bytes of, and a log of every
 *  path any of its calls was asked about (`touched`: a stat, a listing or a read). */
const identIO = () => {
  const reads: string[] = [];
  const touched: string[] = [];
  const base: FleetIO = Object.create(localIO, {
    readFileFromBytesMeasured: {
      // Configurable, so the logging proxy below may hand out a wrapper of it.
      configurable: true,
      value: async (...args: Parameters<FleetIO['readFileFromBytesMeasured']>) => {
        reads.push(args[0]);
        const r = await localIO.readFileFromBytesMeasured(...args);
        if (!r.ok) return r;
        const { ident: _real, ...rest } = r;
        return rest.bytes.length > 0 ? { ...rest, ident: TOKEN } : rest;
      },
    },
  });
  const io = new Proxy(base, {
    get: (t, k, r) => {
      const v: unknown = Reflect.get(t, k, r);
      if (typeof v !== 'function') return v;
      return (...args: unknown[]) => {
        if (typeof args[0] === 'string') touched.push(args[0]);
        return (v as (...a: unknown[]) => unknown).apply(t, args);
      };
    },
  });
  return { io, reads, touched };
};

const depsFor = (home: string, io: FleetIO, coord?: CoordStore): Deps => {
  const run: Runner = async (_cmd, args) => {
    if (args[0] === 'has-session') return { ran: true, code: 0, stdout: '', stderr: '' };
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: `${PID}\n`, stderr: '' };
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const cfg = loadConfig({ CCRC_HOME: home });
  return { cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io, queue: new KeyedQueue(), time: fakeTime().ports,
    ...(coord !== undefined ? { coord } : {}) };
};

const streams: SessionStream[] = [];

type Backlog = Extract<SessionStreamMsg, { type: 'backlog' }>;
const backlogsOf = (frames: SessionStreamMsg[]): Backlog[] => frames.filter((f): f is Backlog => f.type === 'backlog');
const answersOf = (frames: SessionStreamMsg[]): OlderPageAnswer[] => frames.filter((f): f is OlderPageAnswer => f.type === 'older-page');
const uuidsOf = (a: OlderPageAnswer | null): string[] => (a?.events ?? []).map((e) => ('uuid' in e ? `${e.uuid}` : '?'));
const range = (prefix: string, from: number, to: number): string[] => Array.from({ length: to - from }, (_, i) => `${prefix}${from + i}`);

let reports = 0;
/** One generation of the session: a start report, an optional card read by its own conversation, and the mint. */
const mintOf = (
  coord: CoordStore, uuid: string, o: { incarnation?: string; read?: boolean; previous?: GenRow; identity?: string } = {},
): GenRow => {
  reports += 1;
  const identity = o.identity ?? SESSION;
  const s = coord.insertStart({ sessionId: SESSION, reportId: `r-${reports}`, uuid, source: 'clear', model: null,
    rowIncarnation: o.incarnation ?? INC, reportedAt: 1, receivedAt: 1 });
  if (!s.ok) throw new Error('start not recorded');
  if (o.read !== false) {
    const snap = coord.insertSnapshot({ id: `snap-${reports}`, sessionId: SESSION, at: 5, facts: '{}', hash: `hash-${reports}` });
    if (!snap.ok) throw new Error('snapshot not recorded');
    const c = coord.insertCardRead({ sessionId: SESSION, uuid, snapshotId: `snap-${reports}`, hash: `hash-${reports}`, pages: 1, at: 10 });
    if (!c.ok) throw new Error('card read not recorded');
  }
  const m = coord.mintGeneration({ identity, sessionId: SESSION, role: 'coordinator', term: 1, rowIncarnation: o.incarnation ?? INC,
    startId: s.id, startReportedAt: 1, resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p', now: 1 },
  o.previous === undefined ? null : genExpectOf(o.previous), true);
  if (!m.ok) throw new Error(`mint: ${m.kind}`);
  const live = coord.liveGenerationOfIdentity(identity);
  if (!live.ok || live.row === null) throw new Error('no live generation');
  return live.row;
};

const newCoord = (home: string): CoordStore => {
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  return new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
};

interface Fixture {
  home: string; paths: Record<string, string>; frames: SessionStreamMsg[]; stream: SessionStream; coord: CoordStore | undefined;
  reads: string[]; touched: string[]; first: Backlog;
}

/** A started stream whose current conversation is `current`, over transcripts `files`, with a coordination store unless `coord`
 *  is false; `generations` mints the session's generations through that store before the stream starts. */
const open = async (
  current: string, files: Record<string, string>, o: { coord?: boolean; generations?: (c: CoordStore) => void } = {},
): Promise<Fixture> => {
  const home = mkTmp('ccrc-older-earlier-');
  seedRoster(home);
  const paths = seedHome(home, current, files);
  const coord = o.coord === false ? undefined : newCoord(home);
  if (coord !== undefined) o.generations?.(coord);
  const { io, reads, touched } = identIO();
  const frames: SessionStreamMsg[] = [];
  const stream = new SessionStream(depsFor(home, io, coord), new Bus(), SESSION, (m) => frames.push(m), undefined, NO_TICK);
  streams.push(stream);
  await stream.start();
  return { home, paths, frames, stream, coord, reads, touched, first: backlogsOf(frames)[0]! };
};

const ask = async (f: Pick<Fixture, 'stream' | 'frames'>, continuation: string, ms = 3000): Promise<OlderPageAnswer> => {
  const before = answersOf(f.frames).length;
  f.stream.olderPage(continuation);
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const all = answersOf(f.frames);
    if (all.length > before) return all[before]!;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('no answer');
};

const twoGenerations = (c: CoordStore): void => {
  const a = mintOf(c, UUID_A);
  mintOf(c, UUID_B, { previous: a });
};

describe('paging past the start of the current transcript into the earlier conversation', () => {
  it('walks B to its start, enters A with `renewed`, pages A to its start, and ends at `start` (A is the first)', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    expect(uuidsOf({ events: f.first.events } as OlderPageAnswer)).toEqual(range('b', 70, 120));

    const p1 = await ask(f, f.first.older!);
    expect(p1).toMatchObject({ end: 'more', gap: false });
    expect(p1).not.toHaveProperty('renewed');
    expect(uuidsOf(p1)).toEqual(range('b', 20, 70));
    const p2 = await ask(f, p1.continuation!);
    // The page reached the start of B: not `start`, an entry that asks for the conversation before it.
    expect(p2).toMatchObject({ end: 'more' });
    expect(p2).not.toHaveProperty('renewed');
    expect(uuidsOf(p2)).toEqual(range('b', 0, 20));
    expect(p2.continuation).toMatch(/^c1\.[0-9a-f]{16}\.[0-9a-f]+\.[0-9a-f]{64}$/);

    const entry = await ask(f, p2.continuation!);
    // The newest page of A names its conversation (review round 2, F1): the client spends only the row that names A on it.
    expect(entry).toMatchObject({ end: 'more', renewed: true, conversation: UUID_A, for: p2.continuation });
    expect(uuidsOf(entry)).toEqual(range('a', 70, 120));
    const a1 = await ask(f, entry.continuation!);
    expect(a1).toMatchObject({ end: 'more' });
    expect(a1).not.toHaveProperty('renewed');
    expect(a1).not.toHaveProperty('conversation');
    expect(uuidsOf(a1)).toEqual(range('a', 20, 70));
    const a2 = await ask(f, a1.continuation!);
    expect(a2).toMatchObject({ end: 'more' });
    expect(uuidsOf(a2)).toEqual(range('a', 0, 20));
    const last = await ask(f, a2.continuation!);
    expect(last).toMatchObject({ end: 'start', events: [] });
    expect(last).not.toHaveProperty('continuation');
    // The chain is read server-side: the client never named a path or a conversation, and B's pages never read A.
    expect(f.reads.filter((p) => p === f.paths[UUID_A]).length).toBeGreaterThan(0);
  });

  it('with the generations not caught up, the proven live conversation is the one before the stream\'s current one', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(60, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: (c) => { mintOf(c, UUID_A); } });
    const p1 = await ask(f, f.first.older!);
    const p2 = await ask(f, p1.continuation!);
    expect(p2).toMatchObject({ end: 'more' });
    const entry = await ask(f, p2.continuation!);
    expect(entry).toMatchObject({ end: 'more', renewed: true });
    expect(uuidsOf(entry)).toEqual(range('a', 10, 60));
    const a1 = await ask(f, entry.continuation!);
    expect(uuidsOf(a1)).toEqual(range('a', 0, 10));
    expect(await ask(f, a1.continuation!)).toMatchObject({ end: 'start', events: [] });
  });

  it('an earlier conversation of 40 events arrives whole; the page after it is empty and names the one before it', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(40, 'a'), [UUID_B]: transcriptOf(60, 'b') }, { generations: twoGenerations });
    const p1 = await ask(f, f.first.older!);
    const entry = await ask(f, p1.continuation!);
    expect(entry).toMatchObject({ end: 'more', renewed: true });
    expect(uuidsOf(entry)).toEqual(range('a', 0, 40));
    const empty = await ask(f, entry.continuation!);
    expect(empty).toMatchObject({ end: 'more', events: [] });
    expect(await ask(f, empty.continuation!)).toMatchObject({ end: 'start', events: [] });
  });
});

describe('a session with no earlier conversation', () => {
  it('with no coordination store a page that reaches the start answers `start`, exactly as before', async () => {
    const f = await open(UUID_B, { [UUID_B]: transcriptOf(120, 'b') }, { coord: false });
    const p1 = await ask(f, f.first.older!);
    const p2 = await ask(f, p1.continuation!);
    expect(p2).toMatchObject({ end: 'start' });
    expect(p2).not.toHaveProperty('continuation');
    expect(uuidsOf(p2)).toEqual(range('b', 0, 20));
  });

  it('with a store and no generation the entry answers `start` with no events', async () => {
    const f = await open(UUID_B, { [UUID_B]: transcriptOf(120, 'b') });
    const p1 = await ask(f, f.first.older!);
    const p2 = await ask(f, p1.continuation!);
    expect(p2).toMatchObject({ end: 'more' });
    const entry = await ask(f, p2.continuation!);
    expect(entry).toMatchObject({ end: 'start', events: [] });
    expect(entry).not.toHaveProperty('continuation');
    expect(entry).not.toHaveProperty('renewed');
  });
});

describe('what the client cannot forge, and what reads nothing', () => {
  const toTheEntry = async (f: Fixture): Promise<string> => {
    const p1 = await ask(f, f.first.older!);
    const p2 = await ask(f, p1.continuation!);
    return p2.continuation!;
  };
  /** The token with one hex digit of its MAC changed: the payload stays valid JSON, so only the MAC check can refuse it
   *  (review of wave 375, F3). */
  const flipMac = (token: string): string => {
    const at = token.length - 1;
    expect(token.lastIndexOf('.')).toBe(token.length - 65);
    return token.slice(0, at) + (token[at] === '0' ? '1' : '0');
  };

  it('a tampered entry, and a tampered page of the earlier conversation, are invalid and read nothing of A', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    const entry = await toTheEntry(f);
    const before = f.reads.length;
    expect(await ask(f, flipMac(entry))).toMatchObject({ end: 'invalid', events: [] });
    expect(f.reads.length).toBe(before);
    const good = await ask(f, entry);
    expect(good).toMatchObject({ end: 'more', renewed: true });
    const after = f.reads.length;
    expect(await ask(f, flipMac(good.continuation!))).toMatchObject({ end: 'invalid', events: [] });
    expect(f.reads.length).toBe(after);
  });

  it('an entry or a generation page this process issued for another session is invalid and reads nothing', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    const before = f.reads.length;
    const other = PROCESS_CONTINUATION_KEY.issueEntry({ session: 'claude-a-project-g', before: UUID_B });
    expect(await ask(f, other)).toMatchObject({ end: 'invalid', events: [] });
    const gen = PROCESS_CONTINUATION_KEY.issue({ session: 'claude-a-project-g', path: f.paths[UUID_A]!, ident: TOKEN,
      cursor: { kind: 'line-start', before: 10 }, witness: { at: 10, len: 4, sha256: '0'.repeat(64) }, generation: UUID_A });
    expect(await ask(f, gen)).toMatchObject({ end: 'invalid', events: [] });
    expect(f.reads.length).toBe(before);
  });

  it('a page or an entry naming a conversation that is not in this session\'s chain reads nothing and answers `earlier-unmeasured`', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b'), [UUID_X]: transcriptOf(120, 'x'), [UUID_C]: transcriptOf(120, 'c') },
      { generations: (c) => {
        const a = mintOf(c, UUID_A);
        // A conversation of this session recorded under another row incarnation: `otherRows`, never `earlier`.
        mintOf(c, UUID_C, { incarnation: INC_OTHER, previous: a });
        const live = c.liveGenerationOfIdentity(SESSION);
        if (!live.ok || live.row === null) throw new Error('live');
        mintOf(c, UUID_B, { previous: live.row });
      } });
    const before = f.reads.length;
    const page = (uuid: string): string => PROCESS_CONTINUATION_KEY.issue({ session: SESSION, path: f.paths[uuid]!, ident: TOKEN,
      cursor: { kind: 'line-start', before: 10 }, witness: { at: 10, len: 4, sha256: '0'.repeat(64) }, generation: uuid });
    expect(await ask(f, page(UUID_X))).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    expect(await ask(f, page(UUID_C))).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    expect(await ask(f, PROCESS_CONTINUATION_KEY.issueEntry({ session: SESSION, before: UUID_X }))).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    expect(f.reads.length).toBe(before);
  });

  it('a live conversation another row incarnation also recorded is never entered: a start planted under this row proves nothing (review finding 1)', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(60, 'a'), [UUID_B]: transcriptOf(30, 'b') }, { generations: (c) => {
      const old = mintOf(c, UUID_A, { incarnation: INC_OTHER });
      mintOf(c, UUID_A, { previous: old });
    } });
    const p1 = await ask(f, f.first.older!);
    const before = f.reads.length;
    const entry = await ask(f, p1.continuation!);
    expect(entry).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    expect(entry).not.toHaveProperty('renewed');
    expect(f.reads.slice(before).includes(f.paths[UUID_A]!)).toBe(false);
  });

  it('an earlier conversation another identity of this session id recorded under another row is never entered (F10)', async () => {
    // The lineage filters other rows within its own identity; the registry's read sees every generation of the session id.
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(60, 'a'), [UUID_B]: transcriptOf(30, 'b') }, { generations: (c) => {
      const a = mintOf(c, UUID_A);
      mintOf(c, UUID_A, { incarnation: INC_OTHER, identity: 'another-identity' });
      mintOf(c, UUID_B, { previous: a });
    } });
    const p1 = await ask(f, f.first.older!);
    const before = f.reads.length;
    const entry = await ask(f, p1.continuation!);
    expect(entry).toMatchObject({ end: 'start', events: [] });
    expect(entry).not.toHaveProperty('renewed');
    expect(f.reads.slice(before).includes(f.paths[UUID_A]!)).toBe(false);
  });

  it('an earlier transcript whose tail names a successor is read as itself, never followed on (F2: resolveHead)', async () => {
    const marker = `${JSON.stringify({ type: 'continued-in', sessionId: UUID_A, continuedInSessionId: UUID_X })}\n`;
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(30, 'a') + marker, [UUID_X]: transcriptOf(30, 'x'), [UUID_B]: transcriptOf(30, 'b') },
      { generations: twoGenerations });
    const p1 = await ask(f, f.first.older!);
    const entry = await ask(f, p1.continuation!);
    expect(entry).toMatchObject({ end: 'more', renewed: true });
    expect(uuidsOf(entry)).toEqual(range('a', 0, 30));
    expect(f.reads.includes(f.paths[UUID_X]!)).toBe(false);
  });

  it('a page of a member whose file is not the one it was issued for is `changed`', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    const tok = PROCESS_CONTINUATION_KEY.issue({ session: SESSION, path: f.paths[UUID_B]!, ident: TOKEN,
      cursor: { kind: 'line-start', before: 10 }, witness: { at: 10, len: 4, sha256: '0'.repeat(64) }, generation: UUID_A });
    expect(await ask(f, tok)).toMatchObject({ end: 'changed', events: [] });
  });

  it('a generation page whose witness is A\'s own bytes but whose path tag names another file is `changed`, and reads no page (round 2, F7)', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    // Every binding but the path is true of A: its identity token, and the hash of the bytes the page re-reads as its witness.
    const before = Buffer.byteLength(userLine('a0', 'message 0') + userLine('a1', 'message 1'));
    const len = Buffer.byteLength(userLine('a2', 'message 2'));
    const sha256 = createHash('sha256').update(Buffer.from(transcriptOf(120, 'a')).subarray(before, before + len)).digest('hex');
    const bound = { session: SESSION, ident: TOKEN, cursor: { kind: 'line-start' as const, before }, witness: { at: before, len, sha256 },
      generation: UUID_A };
    const reads = f.reads.length;
    expect(await ask(f, PROCESS_CONTINUATION_KEY.issue({ ...bound, path: f.paths[UUID_B]! }))).toMatchObject({ end: 'changed', events: [] });
    expect(f.reads.slice(reads)).toEqual([]);
    // The same token bound to A's own path is a page of A: only the path tag refused the one above.
    const own = await ask(f, PROCESS_CONTINUATION_KEY.issue({ ...bound, path: f.paths[UUID_A]! }));
    expect(own).toMatchObject({ end: 'more' });
    expect(uuidsOf(own)).toEqual(['a0', 'a1']);
  });
});

describe('what cannot be measured or read ends paging with its own word', () => {
  const toTheEntry = async (f: Fixture): Promise<string> => {
    const p1 = await ask(f, f.first.older!);
    return (await ask(f, p1.continuation!)).continuation!;
  };
  const files = (): Record<string, string> => ({ [UUID_A]: transcriptOf(120, 'a'), [UUID_B]: transcriptOf(120, 'b') });

  it('a chain that cannot be read (the store is closed) is `earlier-unmeasured`, with no continuation', async () => {
    const f = await open(UUID_B, files(), { generations: twoGenerations });
    const entry = await toTheEntry(f);
    f.coord!.db.close();
    const a = await ask(f, entry);
    expect(a).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    expect(a).not.toHaveProperty('continuation');
  });

  it('the registry\'s incarnation differing from the generation\'s, or absent, is `earlier-unmeasured`; Try again reads once it agrees', async () => {
    const f = await open(UUID_B, files(), { generations: twoGenerations });
    const entry = await toTheEntry(f);
    writeFileSync(path.join(f.home, '.cc-sessions', `${SESSION}.generation`), INC_OTHER);
    expect(await ask(f, entry)).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    rmSync(path.join(f.home, '.cc-sessions', `${SESSION}.generation`));
    expect(await ask(f, entry)).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    // The same continuation, asked again once the registry reads this row's incarnation: the earlier conversation's page.
    writeFileSync(path.join(f.home, '.cc-sessions', `${SESSION}.generation`), INC);
    const again = await ask(f, entry);
    expect(again).toMatchObject({ end: 'more', renewed: true });
    expect(uuidsOf(again)).toEqual(range('a', 70, 120));
  });

  it('an earlier transcript holding one record with no newline yet is `earlier-unmeasured`; an empty one goes on past it (F11)', async () => {
    const torn = userLine('a0', 'message 0').trimEnd();
    const f = await open(UUID_B, { [UUID_A]: torn, [UUID_B]: transcriptOf(30, 'b') }, { generations: twoGenerations });
    const p1 = await ask(f, f.first.older!);
    expect(await ask(f, p1.continuation!)).toMatchObject({ end: 'earlier-unmeasured', events: [] });
    writeFileSync(f.paths[UUID_A]!, '');
    const empty = await ask(f, p1.continuation!);
    expect(empty).toMatchObject({ end: 'more', renewed: true, events: [] });
    // A is the first conversation of the chain: nothing before it.
    expect(await ask(f, empty.continuation!)).toMatchObject({ end: 'start', events: [] });
  });

  it('an earlier conversation left in another account\'s dir is served by its own uuid; another uuid there is never read (F8)', async () => {
    const f = await open(UUID_B, { [UUID_B]: transcriptOf(30, 'b') }, { generations: twoGenerations });
    const elsewhere = path.join(f.home, '.claude-b', 'projects', MUNGED);
    mkdirSync(elsewhere, { recursive: true });
    writeFileSync(path.join(elsewhere, `${UUID_A}.jsonl`), transcriptOf(30, 'a'));
    writeFileSync(path.join(elsewhere, `${UUID_X}.jsonl`), transcriptOf(30, 'x'));
    const p1 = await ask(f, f.first.older!);
    const entry = await ask(f, p1.continuation!);
    expect(entry).toMatchObject({ end: 'more', renewed: true });
    expect(uuidsOf(entry)).toEqual(range('a', 0, 30));
    // A gone from there too: the conversation before B is absent, and the other uuid's file beside it is not read for it.
    rmSync(path.join(elsewhere, `${UUID_A}.jsonl`));
    expect(await ask(f, p1.continuation!)).toMatchObject({ end: 'earlier-absent', events: [] });
    expect(f.reads.includes(path.join(elsewhere, `${UUID_X}.jsonl`))).toBe(false);
  });

  it('an earlier page looks only at `<chain uuid>.jsonl` on every rung: the exact path, the own-account search, the foreign one (round 2, F6)', async () => {
    // Another conversation's file sits in every place a rung looks; A lives first under another project dir of this account
    // (the own-account search), then only in another account's dir (the foreign rung).
    const f = await open(UUID_B, { [UUID_B]: transcriptOf(30, 'b'), [UUID_X]: transcriptOf(30, 'x') }, { generations: twoGenerations });
    const own = path.join(f.home, '.claude-a', 'projects', '-data-projects-other');
    const foreign = path.join(f.home, '.claude-b', 'projects', MUNGED);
    for (const d of [own, foreign]) {
      mkdirSync(d, { recursive: true });
      writeFileSync(path.join(d, `${UUID_X}.jsonl`), transcriptOf(30, 'x'));
    }
    const p1 = await ask(f, f.first.older!);
    const onlyA = async (): Promise<void> => {
      const from = f.touched.length;
      const entry = await ask(f, p1.continuation!);
      expect(entry).toMatchObject({ end: 'more', renewed: true, conversation: UUID_A });
      expect(uuidsOf(entry)).toEqual(range('a', 0, 30));
      const files = f.touched.slice(from).filter((p) => p.endsWith('.jsonl'));
      // The exact rung missed first, so more than one place was looked at, every one of them A's own name.
      expect(files.length).toBeGreaterThan(1);
      expect(files.filter((p) => path.basename(p) !== `${UUID_A}.jsonl`)).toEqual([]);
    };
    writeFileSync(path.join(own, `${UUID_A}.jsonl`), transcriptOf(30, 'a'));
    await onlyA();
    rmSync(path.join(own, `${UUID_A}.jsonl`));
    writeFileSync(path.join(foreign, `${UUID_A}.jsonl`), transcriptOf(30, 'a'));
    await onlyA();
  });

  it('an earlier transcript that is gone is `earlier-absent`, on the entry and on a page of it', async () => {
    const f = await open(UUID_B, files(), { generations: twoGenerations });
    const entry = await toTheEntry(f);
    const good = await ask(f, entry);
    expect(good).toMatchObject({ end: 'more', renewed: true });
    rmSync(f.paths[UUID_A]!);
    expect(await ask(f, entry)).toMatchObject({ end: 'earlier-absent', events: [] });
    expect(await ask(f, good.continuation!)).toMatchObject({ end: 'earlier-absent', events: [] });
  });

  it('a page of the earlier conversation whose file changed under it is `changed`', async () => {
    const f = await open(UUID_B, files(), { generations: twoGenerations });
    const good = await ask(f, await toTheEntry(f));
    writeFileSync(f.paths[UUID_A]!, transcriptOf(120, 'z'));
    expect(await ask(f, good.continuation!)).toMatchObject({ end: 'changed', events: [] });
  });
});

describe('the masker applies to an earlier conversation exactly as to the current one', () => {
  const SECRET = `sk-ant-oat01-${'Ab3'.repeat(20)}`;

  it('a secret-shaped string in the earlier transcript reaches the client masked, on the newest page and on an older one', async () => {
    expect(SHAPE_ONLY_MASKER.maskText(SECRET)).not.toContain(SECRET);
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(120, 'a', [100, 30], SECRET), [UUID_B]: transcriptOf(120, 'b') }, { generations: twoGenerations });
    const p1 = await ask(f, f.first.older!);
    const entry = await ask(f, (await ask(f, p1.continuation!)).continuation!);
    expect(entry).toMatchObject({ renewed: true });
    expect(JSON.stringify(entry)).not.toContain(SECRET);
    expect(JSON.stringify(entry.events[30])).toContain('key ');
    const a1 = await ask(f, entry.continuation!);
    expect(JSON.stringify(a1)).not.toContain(SECRET);
    expect(JSON.stringify(a1.events)).toContain('key ');
  });
});

describe('a transcript that shrinks under the stream (D-9663)', () => {
  const untilBacklogs = async (frames: SessionStreamMsg[], n: number): Promise<void> => {
    const until = Date.now() + 8000;
    while (backlogsOf(frames).length < n && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
    expect(backlogsOf(frames)).toHaveLength(n);
  };

  it('the same conversation\'s file shrinking in place sends the backlog alone: no `rotated`, nothing claims a renewal', async () => {
    const f = await open(UUID_B, { [UUID_B]: transcriptOf(60, 'b') });
    writeFileSync(f.paths[UUID_B]!, transcriptOf(5, 'n'));
    await untilBacklogs(f.frames, 2);
    expect(f.frames.filter((m) => m.type === 'rotated')).toEqual([]);
    const second = backlogsOf(f.frames)[1]!;
    expect(second.uuid).toBe(UUID_B);
    expect(uuidsOf({ events: second.events } as OlderPageAnswer)).toEqual(range('n', 0, 5));
  });

  it('a shrink that finds the registry on a new conversation is a renewal: `rotated` with the new uuid, then its backlog', async () => {
    const f = await open(UUID_B, { [UUID_A]: transcriptOf(10, 'a'), [UUID_B]: transcriptOf(60, 'b') });
    writeFileSync(path.join(f.home, '.cc-sessions', `${SESSION}.uuid`), UUID_A);
    writeFileSync(f.paths[UUID_B]!, transcriptOf(5, 'n'));
    await untilBacklogs(f.frames, 2);
    expect(f.frames.filter((m) => m.type === 'rotated')).toEqual([{ type: 'rotated', uuid: UUID_A }]);
    expect(backlogsOf(f.frames)[1]!.uuid).toBe(UUID_A);
  });
});
