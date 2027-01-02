// The world of wave 431's walks (#5670, #6002, #6005): a coordinator's or the Overlord's renewal through the real lane, the real
// acts, host, sender and queue as the watcher wires them (`renewalActsOf`), over a store on disk that a new process can open
// again. Only ccd and the terminal are scripted, so nothing here reaches a session.
import { expect, vi } from 'vitest';
import { clearTimeout as endTimer, setTimeout as startTimer } from 'node:timers';
import { setTimeout as lasts } from 'node:timers/promises';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CardFacts } from '../../shared/continuity-card.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { HIBERNATE_FRESH_CAP } from '../src/ccdargv.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { GenReadings, PlannedAct } from '../src/continuity/generationsLane.js';
import type { BeforeRenewAnswer } from '../src/continuity/renewalPreCall.js';
import type { CcdResult } from '../src/coord/ports.js';
import type { ExecResult, Runner } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { cardShown } from './sim/cardShown.js';
import { mkTmp } from './tmpHelpers.js';

export type Who = 'coordinator' | 'overlord';
export const IDS = { coordinator: 'lane-a-project-a', overlord: 'overlord-quiet-otter' } as const;
export const PERIOD = 30_000;
const T0 = 1_786_000_000_000;
export const uuidOf = (n: number): string => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
export const ccd = (exitCode: number, stderr = ''): CcdResult => ({ ran: true, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
export const LOST: CcdResult = { ran: false, reason: 'transport', detail: 'x', ok: false, stdout: '', stderr: 'link dropped', killed: 'unmeasured', signal: 'unmeasured' };

const FACTS: CardFacts = {
  sessionId: IDS.coordinator, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 41, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true }, itemsRaised: { kind: 'read', value: [] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
};

export const tmux = (code: number, more: { killed?: boolean; signal?: string | null } = { killed: false, signal: null }): ExecResult =>
  ({ ran: true, code, stdout: '', stderr: code === 0 ? '' : 'no current client', ...more });
export const notRun = (reason: 'spawn' | 'transport' | 'timeout'): ExecResult => ({ ran: false, reason, detail: 'd', code: 1, stdout: '', stderr: 'd' });

/** One line in rows of `w`: cut wherever the row is full, or, with `words`, at the last space that fits (a longer word is cut). */
function wrapped(line: string, w: number, words: boolean): string[] {
  const out: string[] = []; let rest = line;
  while (rest.length > w) {
    const at = words ? rest.lastIndexOf(' ', w) : -1; const cut = at > 0 && rest.slice(0, at).trim() !== '' ? at : w;
    out.push(rest.slice(0, cut)); rest = at === cut ? rest.slice(cut).replace(/^ +/, '') : rest.slice(cut);
  }
  return [...out, rest];
}
/** The box's rows as Claude Code draws `text` in a pane this wide: a long line wraps, its words `margin` columns before the pane's end, and a pane of `height` rows keeps the last
 *  (height - 10) / 2 of them in view, `❯` on the first it shows. */
function boxRowsOf(text: string, cols: number, height: number, words: boolean, margin: number): string {
  const rows = text.split('\n').flatMap((l) => wrapped(l, cols - (words ? margin : 2), words));
  const shown = height === 0 ? rows : rows.slice(-Math.floor((height - 10) / 2));
  return shown.map((l, i) => (i === 0 ? `❯ ${l}` : `  ${l}`)).join('\n');
}
/** Claude Code's terminal as tmux shows it: a box, its prompt stash and a running turn. `at` runs just before tmux answers a
 *  look or takes a key, so a test can change the world in exactly that window. */
export interface Terminal {
  box: string; stash: string | null; running: boolean;
  /** The pane's width, and its height: 0 draws only what it shows, and then no box is ever at its row limit. */
  cols: number; height: number;
  /** Whether a long line wraps at its spaces, or wherever the row is full. */
  words: boolean;
  /** With `words`: 4 or 3. The boxes on record do not say which Claude Code keeps free (`typedRows.ts#ROW_MARGIN`). */
  margin: number;
  /** What a typed tab is drawn as. */
  tab: string;
  /** Whether a row takes two kills, as Claude Code's does: one empties it, the next joins it away. */
  twoKills: boolean;
  /** How many Enters an overlay swallows before one submits. */
  swallow: number;
  /** What a look answers in place of the pane: `null` a failed capture, a string that screen. */
  look: (() => string | null | undefined) | null;
  /** The next typed line's answer, and how many of its characters go in all the same. */
  fails: { answer: ExecResult; lands?: number } | null;
  at: ((what: 'look' | 'key', key: string) => void) | null;
  readonly keys: string[]; readonly lines: string[]; readonly sent: string[];
  readonly run: Runner;
}
export function terminal(): Terminal {
  // This terminal shows every key at once, so the sender's waits between its looks are not slept through.
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => setImmediate(fn)) as never);
  const t: Terminal = {
    box: '', stash: null, running: false, cols: 200, height: 0, words: false, margin: 4, tab: '\t', twoKills: false, swallow: 0, look: null, fails: null, at: null, keys: [], lines: [], sent: [],
    run: async (_cmd, args) => {
      if (args[0] === 'capture-pane') {
        t.at?.('look', '');
        const other = t.look?.();
        if (other === null) return tmux(1);
        const top = `${t.running ? '✻ Working… (3s · esc to interrupt)\n' : ''}${t.stash === null ? '' : ' › stashed ·\n'}`;
        const rule = '─'.repeat(t.cols); const drawn = `${top}${rule}\n${boxRowsOf(t.box.replaceAll('\t', t.tab), t.cols, t.height, t.words, t.margin)}\n${rule}\n  ? for shortcuts`;
        return { ...tmux(0), stdout: other ?? `${'\n'.repeat(Math.max(0, t.height - drawn.split('\n').length))}${drawn}` };
      }
      if (args[0] !== 'send-keys') return tmux(0);
      const key = args.at(-1)!; t.at?.('key', key); t.keys.push(key);
      if (args.includes('-l')) {
        const f = t.fails; t.fails = null; t.lines.push(key); t.box += f === null ? key : key.slice(0, f.lands ?? 0);
        return f?.answer ?? tmux(0);
      }
      if (key === 'M-Enter') t.box += '\n';
      if (key === 'C-u') { const cut = t.box.lastIndexOf('\n'); t.box = t.twoKills && cut !== t.box.length - 1 ? t.box.slice(0, cut + 1) : t.box.slice(0, Math.max(0, cut)); }
      if (key === 'Enter' && t.box !== '') {
        if (t.swallow > 0) t.swallow -= 1;
        else { t.sent.push(t.box); t.box = t.stash ?? ''; t.stash = null; }
      }
      if (key === 'C-s') [t.box, t.stash] = t.box === '' ? [t.stash ?? '', null] : ['', t.box];
      return tmux(0);
    },
  };
  return t;
}

/** The server's modules as a new process loads them: none of their memory is an earlier process's. */
const freshProcess = async () => ({
  db: await import('../src/coord/db.js'), store: await import('../src/coord/store.js'), rows: await import('../src/continuity/continuityStore.js'),
  machine: await import('../src/continuity/generationMachine.js'), lane: await import('../src/continuity/generationsLane.js'),
  wiring: await import('../src/continuity/renewalWiring.js'), exec: await import('../src/exec.js'), queue: await import('../src/inject/queue.js'),
  audit: await import('../src/accounts/audit.js'), identity: await import('../src/auth/attributionIdentity.js'),
});

export async function targetWorld(who: Who) {
  const ID = IDS[who];
  const file = path.join(mkTmp('ccrc-renew-target-'), '.ccrc', 'coord.db');
  /** The registry on disk, as ccd writes a session's row: what it names is read again right before each restart. */
  const registryDir = path.join(mkTmp('ccrc-renew-registry-'), '.cc-sessions'); mkdirSync(registryDir);
  const field = (name: string): string => path.join(registryDir, `${ID}.${name}`);
  let m = await freshProcess(); let s = new m.store.CoordStore(m.db.openCoordDb(file));
  let wall = T0; let ids = 0; let starts = 0; let proc = 1; let uuid = ''; let snaps = 0;
  const logs: string[] = []; const calls: string[] = [];
  const t = terminal();
  const x = {
    full: false,
    /** The session is quiet and an install waits for it, so its renewal is a soft one and asks for a handover note. */
    quiet: false,
    /** The session is at work, so no step that waits for it to rest moves on. */
    atWork: false,
    /** How long the registry takes to answer. Above 0 the server's own deadlines run too, both in real time. */
    lag: 0,
    /** What ccd answers a restart; exit 0 lands the fresh conversation's start. */
    ccd: (): CcdResult => ccd(0),
    /** The Overlord's write-set step before each restart call. */
    before: async (): Promise<BeforeRenewAnswer> => ({ ok: true }),
    /** Runs as the registry's uuid has been read, before what was read is used. */
    reading: null as (() => void) | null,
    /** Runs each time a turn asks the session's queue for its place, before it is queued: `n` counts from the last reset. */
    queued: null as ((n: number) => void) | null,
  };
  let asked = 0; let seq = 0;
  const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { ids += 1; return ids % n; },
    uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
  let kept = { retried: new Set<number>(), emptyTries: new Map() as never, memo: new Set<string>() };
  const makeQueue = () => {
    const inner = new m.queue.KeyedQueue();
    return { inner, seen: { run: <T>(id: string, fn: () => Promise<T>): Promise<T> => { asked += 1; x.queued?.(asked); return inner.run(id, fn); } } };
  };
  let queue = makeQueue();
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = tail.then(fn, fn); tail = r.catch(() => undefined); return r; };
  /** One start report of this session, or of another. */
  const report = (o: { source?: 'startup' | 'resume' | 'clear' | 'compact'; uuid?: string; at?: number; id?: string } = {}): number => {
    starts += 1;
    const r = s.insertStart({ sessionId: o.id ?? ID, reportId: `r-${starts}`, uuid: o.uuid ?? uuidOf(starts), source: o.source ?? 'startup', model: 'claude-opus-5-5',
      rowIncarnation: 'inc-1', reportedAt: o.at ?? wall, receivedAt: wall });
    if (!r.ok) throw new Error('start');
    return r.id;
  };
  let broken = false;
  /** The registry names this conversation, whether a start of it is reported or not. */
  const name = (now: string): void => { uuid = now; if (broken) rmSync(field('uuid'), { recursive: true }); broken = false; writeFileSync(field('uuid'), now); writeFileSync(field('wrapper'), 'lane-a'); writeFileSync(field('workdir'), registryDir); };
  /** Another conversation begins, and the registry says so: a fresh one, or what a `/clear` or a resume of another one reports. */
  const begin = (at?: number, source: 'startup' | 'resume' | 'clear' = 'startup'): void => { name(uuidOf(starts + 1)); report({ uuid, source, ...(at === undefined ? {} : { at }) }); };
  const gen = () => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows.find((g) => g.sessionId === ID)!; };
  const readings = (): GenReadings => ({ usage: { kind: 'reading', uuid: null, usage: { ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null,
    ctxTokens: x.full ? 900_000 : 10_000, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false } }, compactions: { kind: 'absent' },
  behind: { kind: 'measured', value: x.quiet }, turn: { ok: true, state: 'done' } as never, drain: x.atWork ? { held: true, reason: 'unmeasured' } : { held: false },
  ...(x.quiet ? { soft: { readersRunning: { kind: 'measured', value: 0 }, operatorQuietObservedMs: { kind: 'measured', value: 3_600_000 }, placeHiddenObservedMs: { kind: 'measured', value: 3_600_000 } } } : {}) });
  /** One lane pass at this moment; answers what it planned, and takes none of it. */
  const plan = (): readonly PlannedAct[] => {
    const g = s.liveGenerations().ok ? gen() : undefined;
    const r = m.lane.generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: `p${proc}`, log: (l) => { logs.push(l); }, retried: kept.retried, emptyTries: kept.emptyTries },
      { registry: [{ id: ID, uuid, lane: 'lane-a', child: { kind: 'none' } }], canRenew: true, listedAt: wall + 1, readings: g === undefined ? new Map() : new Map([[g.id, readings()]]) });
    return r.live ? r.planned : [];
  };
  /** Those acts through the watcher's own wiring. */
  const act = async (planned: readonly PlannedAct[]) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')); });
    const deps = {
      io: { ...localIO, readFileMeasured: async (f: string) => { if (x.lag > 0 && f === field('uuid')) await lasts(x.lag); const read = await localIO.readFileMeasured(f); if (f === field('uuid')) x.reading?.(); return read; } }, cfg: { registryDir }, tmux: new m.exec.Tmux(t.run), queue: queue.seen,
      runCcd: async (argv: readonly string[]) => { calls.push(argv.join(' ')); const a = x.ccd(); if (a.ok) begin(); return a; },
      fleetState: { ccdVerbs: ['hibernate', HIBERNATE_FRESH_CAP] }, time: { clock: { wall: () => wall }, scheduler: { after: (ms: number, then: () => void) => { if (x.lag === 0) return () => undefined; const h = startTimer(then, ms); return () => { endTimer(h); }; } } }, notifyLog: { append: () => true, epoch: 'e-1', flush: async () => undefined, record: (e: object) => { seq += 1; return { ...e, seq, at: wall }; } },
    } as unknown as Parameters<typeof m.wiring.renewalActsOf>[0];
    const wiring = m.wiring.renewalActsOf(deps, s as never, [], {} as never, async () => ({ ok: false }), serial, kept.memo, () => x.before());
    try { return await wiring.run(planned); } finally { warn.mockRestore(); }
  };
  const pass = async (): Promise<void> => { await act(plan()); };
  s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
  if (who === 'overlord') {
    const actor = m.identity.attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }).operator(m.audit.gateActorOf('operator-a', '0123456789abcdef'));
    const journal = { appendInTx: () => ({ ok: true, kind: 'appended', record: {} }) } as never;
    s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
    expect(s.designatePending(journal, { sessionId: ID, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: 'op-1' }).ok).toBe(true);
    begin(); await pass();
    expect(s.goLive(journal, ID, uuid, wall)).toMatchObject({ ok: true, changed: true });
  } else {
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ID);
    begin(); await pass();
  }
  /** The switch as the operator's card sets it: off is the card's `shadow`. */
  const flip = (word: 'live' | 'off'): void => { s.setLaneArm(CONTINUITY_LANE, word === 'live' ? 'live' : 'shadow', wall); };
  flip('live');
  const w = {
    ID, x, t, logs, calls, gen, plan, act, pass, begin, name, report, flip,
    /** The registry's row goes, or one that cannot be read stands in its place. */
    unregister: (how: 'gone' | 'unreadable'): void => { rmSync(field('uuid')); broken = how === 'unreadable'; if (broken) mkdirSync(field('uuid')); },
    uuid: () => uuid,
    lastStart: (): number => starts,
    get s() { return s; },
    now: () => wall,
    wait: (ms: number): void => { wall += ms; },
    /** `ms` pass, the lane looking every 30 seconds. */
    go: async (ms: number): Promise<void> => { const end = wall + ms; while (wall < end) { wall = Math.min(end, wall + PERIOD); await pass(); } },
    /** The server stops and a new process opens the same database. */
    reopen: async (): Promise<void> => {
      s.db.close(); vi.resetModules(); m = await freshProcess(); s = new m.store.CoordStore(m.db.openCoordDb(file)); proc += 1;
      kept = { retried: new Set(), emptyTries: new Map() as never, memo: new Set() }; queue = makeQueue(); asked = 0;
    },
    sql: (q: string): void => { s.db.exec(q); },
    /** `then` runs as the session's queue takes its `n`th turn from now, before that turn. */
    onTurn: (n: number, then: () => void): void => { asked = 0; x.queued = (k) => { if (k === n) { x.queued = null; void queue.inner.run(ID, async () => { then(); }); } }; },
    /** Something else holds the session's queue until the answer is called. */
    occupy: (): (() => void) => { let out = (): void => undefined; void queue.inner.run(ID, () => new Promise<void>((r) => { out = r; })); return () => { out(); }; },
    claims: (): { try: number; answer: string | null }[] =>
      (s.db.prepare('SELECT try, answer FROM continuity_renew_calls ORDER BY episode, try').all() as { try: number; answer: string | null }[]).map((r) => ({ try: Number(r.try), answer: r.answer })),
    items: () => (s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n,
    stays: () => (s.db.prepare('SELECT count(*) AS n FROM continuity_degrade_stays').get() as { n: number }).n,
    /** The conversation running now reads its whole card. */
    readCard: (): void => {
      snaps += 1; const id = `snap-${snaps}`; const hash = `${'c'.repeat(60)}${1000 + snaps}`; const facts = snapshotFactsJson(FACTS);
      if (!s.insertSnapshot({ id, sessionId: ID, at: wall, facts, hash }).ok) throw new Error('snapshot');
      if (!s.insertCardRead({ sessionId: ID, uuid, snapshotId: id, hash, pages: 1, at: wall, shown: cardShown(facts) }).ok) throw new Error('read');
    },
    /** A go-live's restamp of the Overlord's generation: its term moves on. */
    restamp: (): void => { const g = gen(); s.db.exec('BEGIN'); m.rows.restampOverlordGeneration(s.db, ID, g.term + 1, wall, true); s.db.exec('COMMIT'); },
    /** A renewal falls due and is walked until its restart is planned; that plan, not taken. */
    owed: async (): Promise<readonly PlannedAct[]> => {
      x.full = true;
      for (let i = 0; i < 12; i += 1) {
        wall += PERIOD; const p = plan();
        if (p.some((a) => a.act.kind === 'renew')) return p;
        await act(p);
      }
      throw new Error('no restart was planned');
    },
    /** Restarted: ccd answered 0, the fresh conversation's start is stored, and no pass has seen it yet. */
    restarted: async (): Promise<void> => { const p = await w.owed(); x.ccd = () => ccd(0); await act(p); x.full = false; expect(calls).toHaveLength(1); },
    close: (): void => { s.db.close(); },
  };
  // At rest and proven, whatever the first start walked through.
  const g = gen();
  expect(s.stepGeneration(g.id, m.rows.genExpectOf(g), m.machine.GEN_ACTIVE, true, wall).changed).toBe(true);
  logs.length = 0; calls.length = 0; t.keys.length = 0; t.lines.length = 0; t.sent.length = 0; t.box = '';
  return w;
}
export type TargetWorld = Awaited<ReturnType<typeof targetWorld>>;
