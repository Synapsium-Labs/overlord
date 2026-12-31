// A renewal that meets a busy session, walked (#5670, spec 2026-12-26-renewal-checks-design.md section 3, slice restart-when-idle):
// the wait, its limit, the owed first prompt, and both across a new server process. The real store, generations lane, acts and ccd
// adapter; ccd and the pane are scripted, so nothing here reaches a session. The cases in the three groups named by role run for a
// coordinator and for the Overlord, though a coordinator has no step before a restart call to fail; a retire and a go-live are the
// Overlord's alone.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import type { CardFacts } from '../../shared/continuity-card.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { HIBERNATE_FRESH_CAP } from '../src/ccdargv.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { GenReadings } from '../src/continuity/generationsLane.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { BeforeRenewAnswer } from '../src/continuity/renewalPreCall.js';
import type { CcdResult } from '../src/coord/ports.js';
import { INJECTED_PROMPTS } from '../../shared/injected-prompts.mjs';
import { FIRST_PROMPT_OF_ROLE, RENUDGE_PROMPT_OF_ROLE } from '../src/continuity/renewalFeed.js';
import type { ExecResult, Runner, SessionVerdict } from '../src/exec.js';
import type { SendResult } from '../src/inject/send.js';
import { boxed } from './ccdWsHelpers.js';
import { cardShown } from './sim/cardShown.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); });
afterEach(removeTmpFixtures);

const IDS = { coordinator: 'lane-a-project-a', overlord: 'overlord-quiet-otter' } as const;
const PERIOD = 30_000;
const LIMIT = 600_000;
const T0 = 1_786_000_000_000;
const uuidOf = (n: number): string => `${String(n).repeat(8).slice(0, 8)}-1111-4111-8111-111111111111`;
const ccd = (exitCode: number, stderr = ''): CcdResult => ({ ran: true, ok: exitCode === 0, stdout: '', stderr, killed: false, signal: null, exitCode });
const LOST: CcdResult = { ran: false, reason: 'transport', detail: 'x', ok: false, stdout: '', stderr: 'link dropped', killed: 'unmeasured', signal: 'unmeasured' };
const says = (words: string): CcdResult => ccd(3, `ccd: session-busy: ${words}; nothing was touched\n`);
const BUSY = 'busy — mid-turn';
const WORKING = 'marker — the turn marker reads working, not done';
const mark = (state: string): GenReadings['turn'] => ({ ok: true, state }) as never;
const NO_MARK: GenReadings['turn'] = { ok: false, reason: 'absent' };

const FACTS: CardFacts = {
  sessionId: IDS.coordinator, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 41, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true }, itemsRaised: { kind: 'read', value: [] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
};

type Who = 'coordinator' | 'overlord';
/** The server's modules as a new process loads them: none of their memory is an earlier process's. */
const freshProcess = async () => ({
  db: await import('../src/coord/db.js'), store: await import('../src/coord/store.js'), rows: await import('../src/continuity/continuityStore.js'),
  machine: await import('../src/continuity/generationMachine.js'), lane: await import('../src/continuity/generationsLane.js'),
  acts: await import('../src/continuity/renewalActs.js'), host: await import('../src/continuity/ccdSessionHost.js'),
  audit: await import('../src/accounts/audit.js'), identity: await import('../src/auth/attributionIdentity.js'),
  wiring: await import('../src/continuity/renewalWiring.js'), exec: await import('../src/exec.js'), queue: await import('../src/inject/queue.js'),
});

async function world(who: Who) {
  const ID = IDS[who];
  const file = path.join(mkTmp('ccrc-renew-wait-'), '.ccrc', 'coord.db');
  let m = await freshProcess(); let s = new m.store.CoordStore(m.db.openCoordDb(file));
  let wall = T0; let ids = 0; let starts = 0; let proc = 1; let uuid = uuidOf(1); let snaps = 0;
  const logs: string[] = [];
  /** What the session does, and what the server and ccd each see of it. */
  const x = {
    full: false,
    /** The drain and the turn marker the server reads; `undefined` drain: not read. */
    sees: (): { drain: DrainRead | undefined; turn: GenReadings['turn'] } => ({ drain: { held: false }, turn: mark('done') }),
    /** What ccd answers a restart; exit 0 lands the fresh conversation's start. */
    ccd: (): CcdResult => ccd(0),
    /** What the pane answers a prompt. */
    pane: (): SendResult => ({ ok: true }),
    /** A terminal the prompts go to through the real host, sender and tmux adapter, in place of `pane`. */
    tmux: null as Runner | null,
    /** Whether the session itself is there, asked apart from any look at its pane. */
    session: async (): Promise<SessionVerdict> => ({ verdict: 'live' }),
    /** Runs between the claim and the call, as whatever else is on the session's queue does. */
    between: (): void => undefined,
    /** Runs while a prompt looks at the pane, before its first key, and right after that key. */
    looking: async (): Promise<void> => undefined,
    typing: async (): Promise<void> => undefined,
    /** Is a prompt typed without asking the caller first, as a host that does not know the question does? */
    unasked: false,
    /** The Overlord's write-set step before each restart call. */
    before: (): BeforeRenewAnswer => ({ ok: true }),
    /** Did the designation's own start type this generation's first prompt? */
    designated: false,
  };
  const calls: number[] = []; const prompts: { at: number; ok: boolean }[] = [];
  /** Every line whose first key was pressed: a first prompt (it asks before that key), or any other. */
  const typed: ('owed' | 'other')[] = [];
  const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { ids += 1; return ids % n; },
    uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
  let kept = { retried: new Set<number>(), emptyTries: new Map() as never, memo: new Set<string>() };
  const begin = (): void => {
    starts += 1; uuid = uuidOf(starts);
    if (!s.insertStart({ sessionId: ID, reportId: `r-${starts}`, uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall }).ok) throw new Error('start');
  };
  const gen = () => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows.find((g) => g.sessionId === ID)!; };
  const readings = (): GenReadings => ({ usage: { kind: 'reading', uuid: null, usage: { ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null,
    ctxTokens: x.full ? 900_000 : 10_000, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false } }, compactions: { kind: 'absent' },
  behind: { kind: 'measured', value: false }, turn: x.sees().turn, ...(x.sees().drain === undefined ? {} : { drain: x.sees().drain! }) });
  /** One lane pass at this moment, and its acts. */
  const pass = async (): Promise<void> => {
    const g = s.liveGenerations().ok ? gen() : undefined;
    const r = m.lane.generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: `p${proc}`, log: (l) => { logs.push(l); }, retried: kept.retried, emptyTries: kept.emptyTries },
      { registry: [{ id: ID, uuid, lane: 'lane-a', child: { kind: 'none' } }], canRenew: true, listedAt: wall + 1, readings: g === undefined ? new Map() : new Map([[g.id, readings()]]) });
    if (!r.live) return;
    const host = m.host.ccdSessionHost({
      runCcd: async () => { calls.push(wall); const a = x.ccd(); if (a.ok) begin(); return a; },
      fleetState: { ccdVerbs: ['hibernate', HIBERNATE_FRESH_CAP] }, usage: async () => ({ kind: 'absent' }), startsOf: (id, n) => s.startsOf(id, n), log: (l) => { logs.push(l); },
      // As `sendPrompt` does: every look that types nothing first, then the caller's word, then the first key.
      send: async (_id, _key, beforeTyping) => {
        const a = x.pane(); prompts.push({ at: wall, ok: a.ok }); await x.looking();
        if (!a.ok && a.error !== 'verify-failed') return a;
        if (!x.unasked && beforeTyping?.() === 'stop') return { ok: false, error: 'target-moved' };
        typed.push(beforeTyping === undefined ? 'other' : 'owed'); await x.typing();
        return a;
      },
    });
    if (x.tmux !== null) {
      host.deliver = m.wiring.renewalHostOf({ tmux: new m.exec.Tmux(x.tmux), queue: new m.queue.KeyedQueue(), time: { clock: { wall: () => wall } } } as never, s).deliver;
    }
    await m.acts.runRenewalActs({ coord: s, host, now: () => wall, log: (l) => { logs.push(l); }, memo: kept.memo, mail: () => true, designationPrompted: () => x.designated, beforeRenew: async () => x.before(),
      sessionVerdict: () => x.session(),
      turns: { locked: (_id, fn) => fn(), call: (_id, _hold, fn) => { x.between(); return fn(); } } }, r.planned);
  };
  if (who === 'overlord') {
    const actor = m.identity.attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }).operator(m.audit.gateActorOf('operator-a', '0123456789abcdef'));
    const journal = { appendInTx: () => ({ ok: true, kind: 'appended', record: {} }) } as never;
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
    expect(s.designatePending(journal, { sessionId: ID, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: 'op-1' }).ok).toBe(true);
    begin(); await pass();
    expect(s.goLive(journal, ID, uuid, wall)).toMatchObject({ ok: true, changed: true });
  } else {
    s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(ID);
    begin(); await pass();
  }
  s.setLaneArm(CONTINUITY_LANE, 'live', wall);
  const w = {
    x, calls, prompts, typed, logs, gen, pass, begin,
    /** The renewal's stored calls, oldest first. */
    stored: () => s.db.prepare('SELECT answer, waitCause FROM continuity_renew_calls ORDER BY at, try').all().map((r) => ({ ...r })),
    now: () => wall,
    /** Time passes with no lane pass. */
    wait: (ms: number): void => { wall += ms; },
    /** `ms` pass, the lane looking every 30 seconds, the last look at the end exactly. */
    go: async (ms: number): Promise<void> => { const end = wall + ms; while (wall < end) { wall = Math.min(end, wall + PERIOD); await pass(); } },
    /** The server stops and a new process opens the same database. */
    reopen: async (): Promise<void> => {
      s.db.close(); vi.resetModules(); m = await freshProcess(); s = new m.store.CoordStore(m.db.openCoordDb(file)); proc += 1;
      kept = { retried: new Set(), emptyTries: new Map() as never, memo: new Set() };
    },
    sql: (q: string): void => { s.db.exec(q); },
    /** The Overlord is retired; answers its generation's row as that leaves it. */
    retire: (): unknown => {
      const { id } = gen(); s.db.exec('BEGIN'); m.rows.endOverlordGeneration(s.db, ID, wall); s.db.exec('COMMIT');
      return { ...s.db.prepare('SELECT state, promptWaitsSince, deadlineAt FROM continuity_generations WHERE id = ?').get(id) };
    },
    /** What a go-live writes on the Overlord's generation, at this moment. */
    goLive: (): void => { const g = gen(); s.db.exec('BEGIN'); m.rows.restampOverlordGeneration(s.db, ID, g.term + 1, wall, true); s.db.exec('COMMIT'); },
    /** A generation's row, ended or not. */
    row: (id: number): unknown => ({ ...s.db.prepare('SELECT state, promptWaitsSince FROM continuity_generations WHERE id = ?').get(id) }),
    /** What the lane's own gather reads for this session, its drain counted. */
    gather: async (): Promise<{ drain: DrainRead | undefined; drains: number }> => {
      let drains = 0;
      const r = await m.lane.gatherGenerationReadings(s, { usage: async () => ({ kind: 'absent' }), eventsStamp: async () => ({ ok: false, reason: 'absent' }),
        journalStamp: async () => ({ ok: false, reason: 'absent' }), compactions: async () => ({ kind: 'absent' }), turnMark: async () => NO_MARK, processStartedAt: async () => 100,
        release: async () => ({ kind: 'installed', at: 200 }), drainOf: async () => { drains += 1; return HELD.drain; } } as never, new Map());
      return { drain: r.get(gen().id)?.drain, drains };
    },
    items: () => (s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n,
    stays: () => (s.db.prepare('SELECT count(*) AS n FROM continuity_degrade_stays').get() as { n: number }).n,
    readCard: (): void => {
      snaps += 1; const id = `snap-${snaps}`; const hash = `${'c'.repeat(60)}${1000 + snaps}`; const facts = snapshotFactsJson(FACTS);
      if (!s.insertSnapshot({ id, sessionId: ID, at: wall, facts, hash }).ok) throw new Error('snapshot');
      if (!s.insertCardRead({ sessionId: ID, uuid, snapshotId: id, hash, pages: 1, at: wall, shown: cardShown(facts) }).ok) throw new Error('read');
    },
    /** The renewal falls due and the lane walks it to its first restart call, which ccd answers with `answer`. */
    refused: async (answer: CcdResult): Promise<number> => {
      x.full = true; x.ccd = () => answer;
      for (let i = 0; i < 12 && calls.length === 0; i += 1) await w.go(PERIOD);
      expect(calls).toHaveLength(1);
      return calls[0]!;
    },
    close: (): void => { s.db.close(); },
  };
  // At rest and proven, whatever the first start walked through.
  const g = gen();
  expect(s.stepGeneration(g.id, m.rows.genExpectOf(g), m.machine.GEN_ACTIVE, true, wall).changed).toBe(true);
  prompts.length = 0; logs.length = 0;
  return w;
}
type World = Awaited<ReturnType<typeof world>>;
/** What the session is, as a renewal that stopped leaves it. */
const shown = (w: World) => { const { id, n, state, walk, proven, deadlineAt } = w.gen(); return { id, n, state, walk, proven, deadlineAt }; };
const HELD = { drain: { held: true, reason: 'live-word' } as DrainRead, turn: mark('working') };

describe.each(['coordinator', 'overlord'] as const)('the wait of a refused renewal: the %s', (who) => {
  it('restarts once when the reply ends, with no call into it, and no failure or item', async () => {
    const w = await world(who); let until = Infinity;
    const from = await w.refused(says(WORKING));
    w.x.sees = () => (w.now() < until ? HELD : { drain: { held: false }, turn: mark('done') });
    expect(w.gen()).toMatchObject({ state: 'clearing', attempts: 2, hostEnded: false });
    await w.go(240_000);
    expect(w.calls).toEqual([from]); expect(w.gen().state).toBe('clearing'); expect(w.gen().deadlineAt).toBe(from + LIMIT);
    until = w.now() + 1; w.x.ccd = () => ccd(0);
    await w.go(PERIOD);
    expect(w.calls).toHaveLength(2);
    await w.go(PERIOD);
    expect(w.gen()).toMatchObject({ state: 'carded', n: 2 });
    expect(w.prompts.filter((p) => p.ok)).toHaveLength(1);
    expect([w.items(), w.stays()]).toEqual([0, 0]);
    w.close();
  });

  it('stops 10 minutes after the first refusal exactly, as it was, naming busy in the log', async () => {
    const w = await world(who); const was = shown(w);
    const from = await w.refused(says('busy — status-unreadable: no status in /srv/box/1.json'));
    w.x.sees = () => HELD;
    await w.go(from + LIMIT - 1 - w.now());
    expect(w.gen().state).toBe('clearing');
    w.wait(1); await w.pass();
    expect(w.now()).toBe(from + LIMIT); expect(shown(w)).toEqual(was); expect(w.calls).toHaveLength(1);
    expect(w.gen().holdOffUntilObservedMs).not.toBeNull();
    const stop = w.logs.filter((l) => l.includes('stopped'));
    // The session's id, and the cause somewhere after it.
    expect(stop).toHaveLength(1); expect(stop[0]!.split(IDS[who]).slice(1).join('')).toContain('busy: status-unreadable');
    expect(w.logs.join('\n')).not.toContain('/srv/box');
    expect([w.items(), w.stays()]).toEqual([0, 0]);
    w.close();
  });

  it('a session idle at the limit is not restarted: the renewal is over', async () => {
    const w = await world(who); const from = await w.refused(says(BUSY));
    w.x.sees = () => (w.now() < from + LIMIT ? HELD : { drain: { held: false }, turn: mark('done') });
    w.x.ccd = () => ccd(0);
    await w.go(LIMIT);
    expect(w.now()).toBe(from + LIMIT); expect(w.calls).toHaveLength(1); expect(w.gen().state).toBe('active');
    w.close();
  });

  it.each([[BUSY, WORKING], [WORKING, BUSY]])('a refusal that changes its word (%s, then %s) does not begin the 10 minutes again', async (first, then) => {
    const w = await world(who); const from = await w.refused(says(first));
    w.x.ccd = () => says(then);
    await w.go(LIMIT - PERIOD);
    // The server reads the session idle all along here, so ccd is asked at every look, and refuses at every one.
    expect(w.calls.length).toBeGreaterThan(5); expect(w.gen().state).toBe('clearing');
    const asked = w.calls.length;
    await w.go(PERIOD);
    expect(w.now()).toBe(from + LIMIT); expect(w.gen().state).toBe('active'); expect(w.calls).toHaveLength(asked);
    w.close();
  });

  it('survives a new server process: the same limit, no call into the reply, and the restart when it ends', async () => {
    const w = await world(who); const from = await w.refused(says(WORKING)); w.x.sees = () => HELD;
    await w.go(180_000); await w.reopen(); await w.go(180_000);
    expect(w.calls).toHaveLength(1); expect(w.gen()).toMatchObject({ state: 'clearing', deadlineAt: from + LIMIT });
    w.x.sees = () => ({ drain: { held: false }, turn: mark('done') }); w.x.ccd = () => ccd(0);
    await w.go(2 * PERIOD);
    expect(w.calls).toHaveLength(2); expect(w.gen()).toMatchObject({ n: 2, state: 'carded' });
    w.close();
  });

  it('a server that was away as the limit passed stops at its first look, and makes no call', async () => {
    const w = await world(who); await w.refused(says(BUSY)); w.x.ccd = () => ccd(0);
    w.wait(LIMIT + 45_000); await w.reopen(); await w.pass();
    expect(w.calls).toHaveLength(1); expect(w.gen().state).toBe('active');
    w.close();
  });

  it('a call that waited its turn past the limit is not made', async () => {
    const w = await world(who); const from = await w.refused(says(BUSY)); w.x.sees = () => HELD;
    await w.go(LIMIT - PERIOD);
    w.x.sees = () => ({ drain: { held: false }, turn: mark('done') }); w.x.ccd = () => ccd(0);
    w.x.between = () => { w.wait(from + LIMIT - w.now()); };
    w.wait(PERIOD - 1); await w.pass(); w.x.between = () => undefined;
    expect(w.now()).toBe(from + LIMIT); expect(w.calls).toHaveLength(1);
    await w.pass();
    expect(w.gen().state).toBe('active'); expect(w.logs.some((l) => l.includes('stopped') && l.includes('busy'))).toBe(true);
    w.close();
  });

  it('a drain that is not read never holds the first call, holds the next one while the newest call was refused, and does not move the limit', async () => {
    const w = await world(who); const from = await w.refused(says(WORKING)); w.x.ccd = () => ccd(0);
    for (const drain of [undefined, { held: true, reason: 'unmeasured' }] as const) {
      w.x.sees = () => ({ drain: drain as DrainRead | undefined, turn: mark('done') });
      await w.go(240_000);
      expect(w.calls).toHaveLength(1);
    }
    await w.go(from + LIMIT - w.now());
    expect(w.calls).toHaveLength(1); expect(w.gen().state).toBe('active');
    w.close();
  });

  it('a drain held by a turn marker that reads working holds the next call, as any reply the server sees does', async () => {
    const w = await world(who); await w.refused(says(WORKING)); w.x.ccd = () => ccd(0);
    w.x.sees = () => ({ drain: { held: true, reason: 'marker' }, turn: mark('working') });
    await w.go(240_000); expect(w.calls).toHaveLength(1); expect(w.gen().state).toBe('clearing');
    // The control: the same drain over a marker that no longer reads working holds nothing.
    w.x.sees = () => ({ drain: { held: true, reason: 'marker' }, turn: mark('failed') });
    await w.go(PERIOD); expect(w.calls).toHaveLength(2);
    w.close();
  });

  it('a drain that is not read holds the next call after a second refusal too', async () => {
    const w = await world(who); await w.refused(says(BUSY)); await w.go(PERIOD); expect(w.calls).toHaveLength(2);
    w.x.ccd = () => ccd(0);
    for (const drain of [undefined, { held: true, reason: 'unmeasured' }] as const) {
      w.x.sees = () => ({ drain: drain as DrainRead | undefined, turn: mark('done') });
      await w.go(120_000); expect(w.calls).toHaveLength(2);
    }
    w.x.sees = () => ({ drain: { held: false }, turn: mark('done') }); await w.go(PERIOD); expect(w.calls).toHaveLength(3);
    w.close();
  });

  it('a deadline that moves back to within one look of now is judged at the next look, which reads the session again', async () => {
    const w = await world(who); await w.refused(says(BUSY)); w.x.ccd = () => LOST; await w.go(PERIOD);
    const lost = w.calls.at(-1)!; expect(w.calls).toHaveLength(2); w.x.sees = () => HELD;
    // The server is away past the lost call's 90 seconds, which its first look back writes.
    w.wait(100_000); await w.pass(); expect(w.gen()).toMatchObject({ state: 'clearing', deadlineAt: lost + 90_000 });
    w.wait(1_000); await w.pass(); expect(w.gen().state).toBe('degraded');
    w.close();
  });

  it('the cause is ccd\'s own word, whatever turn began during the call', async () => {
    for (const [line, waits] of [[WORKING, true], ['marker — the turn marker reads failed, not done', false], ['marker — the turn marker reads nothing readable, not done', false]] as const) {
      // What the server reads right after the call: a turn that began meanwhile, a marker that was never there, one that is done.
      for (const turn of [mark('working'), NO_MARK, mark('done')]) {
        const w = await world(who); const was = shown(w);
        await w.refused(says(line)); w.x.sees = () => ({ drain: { held: true, reason: 'live-word' }, turn });
        await w.go(PERIOD);
        expect(w.calls, line).toHaveLength(1);
        if (waits) expect(w.gen().state, line).toBe('clearing'); else expect(shown(w), line).toEqual(was);
        w.close();
      }
    }
  });

  it('a lasting refusal after a busy one ends the renewal at once, as it was', async () => {
    for (const line of ['held — a program has declared it', 'opted-out — a no-roll marker', 'marker — the turn marker reads failed, not done']) {
      const w = await world(who); const was = shown(w); await w.refused(says(BUSY));
      w.x.ccd = () => says(line); await w.go(PERIOD);
      expect(w.calls, line).toHaveLength(2); expect(shown(w), line).toEqual(was); expect([w.items(), w.stays()], line).toEqual([0, 0]);
      expect(w.stored(), `${line}: only a refusal that waits is stored as a wait`).toEqual([{ answer: 'refused', waitCause: 'busy: mid-turn' }, { answer: 'refused', waitCause: null }]);
      w.close();
    }
  });

  it('a step before the call that fails for the moment does not end the wait; one that lasts does', async () => {
    const step = (lasting: boolean): BeforeRenewAnswer => ({ ok: false, step: 'facts', detail: 'd', lasting });
    const w = await world(who); await w.refused(says(BUSY)); w.x.before = () => step(false); w.x.ccd = () => ccd(0);
    await w.go(2 * PERIOD);
    // Only the Overlord has the step: a coordinator's restart has gone through.
    if (who === 'coordinator') { expect(w.gen()).toMatchObject({ n: 2, state: 'carded' }); w.close(); return; }
    expect(w.gen().state).toBe('clearing'); expect(w.calls).toHaveLength(1);
    w.x.before = () => ({ ok: true }); await w.go(2 * PERIOD);
    expect(w.calls).toHaveLength(2); expect(w.gen()).toMatchObject({ n: 2, state: 'carded' }); expect([w.items(), w.stays()]).toEqual([0, 0]);
    w.close();
    const l = await world(who); await l.refused(says(BUSY)); l.x.before = () => step(true); await l.go(PERIOD);
    expect(l.gen().state).not.toBe('clearing'); expect(l.calls).toHaveLength(1);
    l.close();
    // It begins no 10 minutes of its own: failing all along, the renewal stops at the same limit.
    const s = await world(who); const was = shown(s); const from = await s.refused(says(BUSY)); s.x.before = () => step(false);
    await s.go(from + LIMIT - 1 - s.now()); expect(s.gen()).toMatchObject({ state: 'clearing', deadlineAt: from + LIMIT });
    s.wait(1); await s.pass(); expect(shown(s)).toEqual(was); expect(s.calls).toHaveLength(1); expect([s.items(), s.stays()]).toEqual([0, 0]);
    s.close();
  });

  it('a pane ccd cannot read, or a dialog it finds open, waits too, though the server reads the session idle all along', async () => {
    for (const line of ['busy — pane-unreadable: tmux capture-pane rc=3', 'busy — no-box: no input box on screen, a dialog is open']) {
      const w = await world(who); await w.refused(says(line)); await w.go(120_000);
      expect(w.gen().state, line).toBe('clearing'); expect(w.prompts, line).toEqual([]); const asked = w.calls.length;
      w.x.ccd = () => ccd(0); await w.go(2 * PERIOD);
      expect(w.calls.length, line).toBe(asked + 1); expect(w.gen(), line).toMatchObject({ n: 2, state: 'carded' }); expect([w.items(), w.stays()], line).toEqual([0, 0]);
      w.close();
    }
  });

  it('the six words nobody has ruled on end the renewal at once, as it was, and nothing is noted', async () => {
    for (const word of ['draft', 'background', 'scheduled', 'recent-swap', 'attached', 'unplaced']) {
      const w = await world(who); const was = shown(w); await w.refused(says(`${word} — d`)); await w.go(PERIOD);
      expect(w.calls, word).toHaveLength(1); expect(shown(w), word).toEqual(was); expect(w.gen().holdOffUntilObservedMs, word).not.toBeNull();
      expect([w.items(), w.stays(), w.prompts.length], word).toEqual([0, 0, 0]);
      w.close();
    }
  });

  it('the lane\'s own gather reads the drain of a renewal that waits', async () => {
    const w = await world(who); await w.refused(says(BUSY));
    expect(await w.gather()).toEqual({ drain: HELD.drain, drains: 1 });
    w.close();
  });

  it('half a stored wait is a row that does not read, never "no wait": nothing is judged and no call is made', async () => {
    const w = await world(who); await w.refused(says(BUSY)); w.sql('UPDATE continuity_renew_calls SET waitAt = NULL WHERE waitCause IS NOT NULL');
    await w.go(120_000);
    expect(w.gen().state).toBe('clearing'); expect(w.calls).toHaveLength(1); expect(w.logs.some((l) => l.includes('does not read'))).toBe(true);
    w.close();
  });

  it('the wait is written on the live columns alone, never on a rehearsal\'s', async () => {
    const w = await world(who); const from = await w.refused(says(BUSY)); w.x.sees = () => HELD;
    await w.go(PERIOD); const row = w.gen();
    expect(row).toMatchObject({ deadlineAt: from + LIMIT, shadowState: null, shadowDeadlineAt: null, promptWaitsSince: null });
    w.close();
  });

  it('a lost answer after a refusal is asked again, though never into a reply the server sees, and fails 90 seconds after its call', async () => {
    const w = await world(who); await w.refused(says(BUSY));
    w.x.ccd = () => LOST; await w.go(PERIOD);
    const lost = w.calls.at(-1)!; expect(w.calls).toHaveLength(2);
    w.x.sees = () => HELD; await w.go(PERIOD);
    expect(w.calls).toHaveLength(2); expect(w.gen().deadlineAt).toBe(lost + 90_000);
    w.x.sees = () => ({ drain: undefined, turn: NO_MARK }); await w.go(PERIOD);
    expect(w.calls).toHaveLength(3);
    await w.go(lost + 90_000 - w.now());
    expect(w.gen().state).toBe('degraded');
    w.close();
  });

  it('a first call nobody answers fails at 90 seconds, as before', async () => {
    const w = await world(who); w.x.sees = () => ({ drain: { held: false }, turn: mark('done') });
    const from = await w.refused(LOST); w.x.sees = () => HELD;
    await w.go(from + 90_000 - 1 - w.now()); expect(w.gen().state).toBe('clearing');
    w.wait(1); await w.pass(); expect(w.gen().state).toBe('degraded');
    w.close();
  });

  it('each renewal has its own 10 minutes', async () => {
    const w = await world(who); const first = await w.refused(says(BUSY)); w.x.sees = () => HELD; await w.go(LIMIT);
    expect(w.gen().state).toBe('active');
    w.x.sees = () => ({ drain: { held: false }, turn: mark('done') });
    for (let i = 0; i < 40 && w.calls.length === 1; i += 1) await w.go(PERIOD);
    const second = w.calls[1]!; expect(second).toBeGreaterThan(first + 2 * LIMIT - PERIOD);
    w.x.sees = () => HELD; await w.go(second + LIMIT - 1 - w.now()); expect(w.gen().state).toBe('clearing');
    w.wait(1); await w.pass(); expect(w.gen().state).toBe('active');
    w.close();
  });
});

const RUNNING: SendResult = { ok: false, error: 'turn-running' };
/** Renewed, with the fresh conversation still replying, so its first prompt was refused. */
async function replying(who: Who): Promise<World> {
  const w = await world(who); w.x.pane = () => RUNNING; w.x.full = true;
  for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
  expect(w.gen()).toMatchObject({ n: 2, state: 'carded' }); w.x.full = false;
  return w;
}

describe.each(['coordinator', 'overlord'] as const)('the owed first prompt: the %s', (who) => {
  it.each([91_000, 900_000])('a reply of %i ms after the restart: the prompt is typed once, when it ends, and the card is awaited from then', async (reply) => {
    const w = await replying(who); const from = w.prompts[0]!.at;
    w.x.pane = () => (w.now() < from + reply ? RUNNING : { ok: true });
    await w.go(from + reply - 1 - w.now());
    expect(w.gen()).toMatchObject({ state: 'carded', renudged: false }); expect(w.prompts.filter((p) => p.ok)).toEqual([]);
    expect(w.gen().promptWaitsSince, 'since the first refusal, whatever the later ones').toBe(from);
    expect(w.logs.filter((l) => l.includes('first prompt')), 'said once, not at every look').toHaveLength(1);
    w.wait(1); await w.pass(); const typed = w.now();
    expect(w.prompts.filter((p) => p.ok)).toEqual([{ at: typed, ok: true }]); expect(w.gen().deadlineAt).toBe(typed + 45_000);
    w.wait(10_000); w.readCard(); await w.pass();
    expect(w.gen().state).toBe('probing'); expect(w.prompts.filter((p) => p.ok)).toHaveLength(1);
    expect([w.items(), w.stays()]).toEqual([0, 0]);
    w.close();
  });

  it('is still owed in a new server process, and typed once', async () => {
    const w = await replying(who); await w.go(300_000); await w.reopen(); await w.go(300_000);
    expect(w.gen().state).toBe('carded'); expect(w.prompts.filter((p) => p.ok)).toEqual([]);
    w.x.pane = () => ({ ok: true }); await w.go(PERIOD); await w.reopen(); await w.go(PERIOD - 1);
    expect(w.prompts.filter((p) => p.ok).length).toBe(1 + (w.gen().renudged ? 1 : 0));
    w.close();
  });

  it('a prompt the designation\'s own start typed meanwhile is not typed again, and the card is awaited from then', async () => {
    const w = await replying(who); await w.go(120_000); w.x.designated = true; w.x.pane = () => ({ ok: true }); const tried = w.prompts.length;
    w.wait(PERIOD); await w.pass();
    expect(w.prompts).toHaveLength(tried); expect(w.gen()).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
    w.close();
  });

  it('the next generation inherits no wait: its own prompt has the ordinary window', async () => {
    const w = await replying(who); await w.go(120_000); expect(w.gen().promptWaitsSince).not.toBeNull();
    // A later start (the operator restarts it, say) ends the waiting generation, and its prompt with it.
    const before = w.gen().id; w.x.pane = () => ({ ok: true }); w.wait(1_000); w.begin(); await w.pass();
    expect(w.gen().id).not.toBe(before); expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
    w.close();
  });

  it('the generation a later start ends waits for nothing', async () => {
    const w = await replying(who); await w.go(120_000); const { id, promptWaitsSince } = w.gen(); expect(promptWaitsSince).not.toBeNull();
    w.wait(1_000); w.begin(); await w.pass();
    expect(w.gen().id).not.toBe(id); expect(w.row(id)).toEqual({ state: 'ended', promptWaitsSince: null });
    w.close();
  });

  it('a card read during the reply counts, and the prompt is then no longer owed', async () => {
    const w = await replying(who); await w.go(120_000); w.readCard(); w.x.pane = () => ({ ok: true });
    const tried = w.prompts.length; await w.go(PERIOD);
    expect(w.gen()).toMatchObject({ state: 'probing', promptWaitsSince: null }); expect(w.prompts.length).toBe(tried);
    w.close();
  });

  it('a prompt that waited stays owed behind every answer that typed nothing, and is typed once when the pane is free', async () => {
    for (const error of ['dialog-open', 'auto-continue-armed', 'stash-occupied', 'stash-failed', 'box-unreadable'] as const) {
      const w = await replying(who); w.x.pane = () => ({ ok: false, error }); await w.go(120_000);
      expect(w.gen(), error).toMatchObject({ state: 'carded', deadlineAt: null, renudged: false }); expect(w.typed, error).toEqual([]);
      w.x.pane = () => ({ ok: true }); await w.go(PERIOD);
      expect(w.typed, error).toEqual(['owed']); expect(w.gen(), error).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
      w.close();
    }
  });

  it('one look at the pane that failed is not a session that is gone: the prompt stays owed, and is typed once when the pane reads idle', async () => {
    const readings: Record<string, () => Promise<SessionVerdict>> = {
      'the session is there': async () => ({ verdict: 'live' }),
      'whether it is there could not be read': async () => ({ verdict: 'unknown', detail: 'link dropped' }),
      'the question itself failed': async () => { throw new Error('link dropped'); },
    };
    for (const [name, session] of Object.entries(readings)) {
      const w = await replying(who); await w.go(300_000); const since = w.gen().promptWaitsSince; expect(since, name).not.toBeNull();
      w.x.pane = () => ({ ok: false, error: 'not-alive' }); w.x.session = session; await w.go(PERIOD);
      expect(w.gen(), name).toMatchObject({ state: 'carded', promptWaitsSince: since, deadlineAt: null, renudged: false }); expect(w.typed, name).toEqual([]);
      w.x.pane = () => ({ ok: true }); await w.go(PERIOD);
      expect(w.typed, name).toEqual(['owed']); expect(w.gen(), name).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
      w.wait(10_000); w.readCard(); await w.go(PERIOD);
      expect(w.gen().state, name).toBe('probing'); expect(w.typed, name).toEqual(['owed']); expect([w.items(), w.stays()], name).toEqual([0, 0]);
      w.close();
    }
  });

  it('a prompt that waited is owed no more once a key was pressed, nor behind a session that is measured gone: the ordinary window begins', async () => {
    for (const error of ['verify-failed', 'not-alive'] as const) {
      const w = await replying(who); w.x.pane = () => ({ ok: false, error }); w.x.session = async () => ({ verdict: error === 'not-alive' ? 'gone' : 'live' }); await w.go(PERIOD);
      expect(w.gen(), error).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
      expect(w.logs.some((l) => l.includes(`the first-prompt was not delivered (${error})`)), error).toBe(true);
      await w.go(45_000); expect(w.gen().state, error).toBe('degraded'); expect(w.typed.filter((k) => k === 'owed'), error).toHaveLength(error === 'verify-failed' ? 1 : 0);
      w.close();
    }
  });

  it('a generation that moved on during the look at the pane is typed nothing', async () => {
    const w = await replying(who); w.x.pane = () => ({ ok: true });
    w.x.looking = async () => { w.sql(`UPDATE continuity_generations SET term = term + 1 WHERE id = ${w.gen().id}`); };
    await w.go(PERIOD);
    expect(w.typed).toEqual([]); expect(w.logs.some((l) => l.includes('the card\'s window could not be written'))).toBe(true);
    w.close();
  });

  it('a server that dies while a look at the pane is out still owes the prompt, and types it once', async () => {
    const w = await replying(who); await w.go(120_000); const since = w.gen().promptWaitsSince;
    let out = (): void => undefined; const looked = new Promise<void>((r) => { out = r; });
    w.x.looking = () => { out(); return new Promise(() => undefined); };
    w.wait(PERIOD); void w.pass(); await looked; await w.reopen();
    w.x.looking = async () => undefined;
    expect(w.gen()).toMatchObject({ promptWaitsSince: since, deadlineAt: null });
    await w.go(300_000); expect(w.gen().state).toBe('carded'); expect(w.typed).toEqual([]);
    w.x.pane = () => ({ ok: true }); await w.go(PERIOD);
    expect(w.typed).toEqual(['owed']);
    w.close();
  });

  it('a server that dies after the prompt\'s first key never types it again: its card has the ordinary window', async () => {
    const w = await replying(who); await w.go(120_000); w.x.pane = () => ({ ok: true });
    let out = (): void => undefined; const pressed = new Promise<void>((r) => { out = r; });
    w.x.typing = () => { out(); return new Promise(() => undefined); };
    w.wait(PERIOD); void w.pass(); await pressed; const at = w.now(); await w.reopen(); w.x.typing = async () => undefined;
    expect(w.gen()).toMatchObject({ promptWaitsSince: null, deadlineAt: at + 45_000 });
    await w.go(PERIOD); expect(w.typed).toEqual(['owed']); await w.go(PERIOD); expect(withheld(w)).toEqual([BEGUN]);
    w.close();
  });

  it('a prompt that never waited keeps the window its restart gave it, however long the look before its first key took', async () => {
    const w = await world(who); let restarted = 0; w.x.full = true;
    w.x.looking = async () => { restarted ||= w.now(); w.wait(5_000); };
    for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
    expect(w.typed).toEqual(['owed']); expect(w.now()).toBe(restarted + 5_000);
    expect(w.gen()).toMatchObject({ promptWrite: 'sent', deadlineAt: restarted + 45_000 });
    w.close();
  });

  it('an ordinary late card read is still too late, and one behind a prompt refused before any key is not', async () => {
    for (const pane of [{ ok: true }, { ok: false, error: 'dialog-open' }] as const) {
      const w = await replyingNot(who, pane); const at = w.now();
      expect(w.gen()).toMatchObject(pane.ok ? { promptWaitsSince: null, deadlineAt: at + 45_000 } : { promptWaitsSince: at, deadlineAt: null });
      w.wait(46_000); w.readCard(); await w.pass();
      expect(w.gen().state).toBe(pane.ok ? 'degraded' : 'probing');
      w.close();
    }
  });

  it.each([
    [{ ok: false, error: 'dialog-open' }, 'refused before its first key (dialog-open)'], [{ ok: false, error: 'box-unreadable' }, 'refused before its first key (box-unreadable)'],
    [{ ok: false, error: 'stash-occupied' }, 'refused before its first key (stash-occupied)'], [{ ok: false, error: 'stash-failed' }, 'refused before its first key (stash-failed)'],
    [{ ok: false, error: 'auto-continue-armed' }, 'refused before its first key (auto-continue-armed)'], [{ ok: false, error: 'not-alive' }, 'refused before its first key (not-alive)'],
    [RUNNING, 'the new conversation is replying'], ['throws', 'the session could not be reached, and nothing was typed'],
  ] as const)('a prompt refused at its first look with none of it typed is owed from then, and goes out once when the pane is free: %o', async (answer, words) => {
    for (const newProcess of [false, true]) {
      const w = await world(who); w.x.full = true; w.x.pane = () => { if (answer === 'throws') throw new Error('ssh /srv/box: link dropped'); return answer; };
      for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
      w.x.full = false; const at = w.now(); expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: at, promptWrite: null, deadlineAt: null });
      if (newProcess) await w.reopen();
      await w.go(120_000); expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: at, deadlineAt: null, renudged: false }); expect(w.typed).toEqual([]);
      const said = w.logs.filter((l) => l.includes('the first prompt waits')); expect(said).toHaveLength(1); expect(said[0]!.endsWith(`the first prompt waits: ${words}`), said[0]).toBe(true);
      expect(w.logs.join('\n')).not.toContain('/srv/box');
      w.x.pane = () => ({ ok: true }); w.wait(1_000); await w.pass(); const sent = w.now();
      expect(w.typed).toEqual(['owed']); expect(w.gen()).toMatchObject({ promptWaitsSince: null, promptWrite: 'sent', deadlineAt: sent + 45_000 });
      w.wait(10_000); w.readCard(); await w.pass(); expect(w.gen().state).toBe('probing'); expect(w.typed).toEqual(['owed']);
      w.close();
    }
  });

  it('control: a prompt to a session measured gone is owed nothing: the ordinary window runs, with no reminder', async () => {
    for (const waited of [false, true]) {
      const w = await world(who); w.x.full = true; w.x.session = async () => ({ verdict: 'gone' }); w.x.pane = () => (waited ? RUNNING : { ok: false, error: 'not-alive' });
      for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
      w.x.full = false; w.x.pane = () => ({ ok: false, error: 'not-alive' }); if (waited) await w.go(PERIOD);
      expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: null, promptWrite: null, deadlineAt: w.now() + 45_000 });
      w.x.pane = () => ({ ok: true }); w.wait(15_000); await w.pass(); expect(withheld(w)).toEqual([UNSAID]);
      w.wait(30_000); await w.pass(); expect(w.gen().state).toBe('degraded'); expect(w.typed).toEqual([]);
      w.close();
    }
  });

  it('a prompt that waited is typed once also by a host that never asked before its first key', async () => {
    const w = await replying(who); await w.go(PERIOD); w.x.unasked = true; w.x.pane = () => ({ ok: true }); await w.go(PERIOD); const sent = w.now();
    expect(w.gen()).toMatchObject({ promptWaitsSince: null, promptWrite: 'sent', deadlineAt: sent + 45_000 });
    w.wait(10_000); await w.pass(); expect(w.typed).toEqual(['owed']);
    w.close();
  });

  it('a prompt the designation\'s own start typed is stored as sent, waited for or not, so its one reminder follows', async () => {
    for (const waited of [false, true]) {
      const w = await world(who); w.x.full = true; w.x.designated = !waited; if (waited) w.x.pane = () => RUNNING;
      for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
      w.x.full = false; w.x.designated = true; w.x.pane = () => ({ ok: true }); if (waited) await w.go(PERIOD);
      expect(w.typed).toEqual([]); expect(w.gen()).toMatchObject({ promptWaitsSince: null, promptWrite: 'sent', deadlineAt: w.now() + 45_000 });
      w.wait(15_000); await w.pass(); expect(w.typed).toEqual(['other']); expect(withheld(w)).toEqual([]);
      w.close();
    }
  });
});
it('an Overlord retired while its first prompt waits leaves an ended generation that waits for nothing', async () => {
  const w = await replying('overlord'); await w.go(120_000); expect(w.gen().promptWaitsSince).not.toBeNull();
  expect(w.retire()).toEqual({ state: 'ended', promptWaitsSince: null, deadlineAt: null });
  w.close();
});

it('an Overlord that goes live while its first prompt waits owes that prompt no more, and no reminder follows', async () => {
  const w = await replying('overlord'); await w.go(120_000); expect(w.gen().promptWaitsSince).not.toBeNull();
  w.x.pane = () => ({ ok: true }); w.goLive(); expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
  await w.go(PERIOD); expect(w.typed).toEqual([]);
  w.close();
});
it('an Overlord that goes live while its first prompt is typed, or after it, keeps that the prompt was sent', async () => {
  for (const during of [true, false]) {
    const w = await replying('overlord'); w.x.pane = () => ({ ok: true });
    if (during) w.x.typing = async () => { w.goLive(); };
    await w.go(PERIOD); w.x.typing = async () => undefined; if (!during) w.goLive();
    expect(w.gen()).toMatchObject({ state: 'carded', promptWrite: 'sent', renudged: false });
    await w.go(PERIOD); expect(w.typed).toEqual(['owed', 'other']);
    w.close();
  }
});

/** Renewed, and the first prompt answered `pane` at once. */
async function replyingNot(who: Who, pane: SendResult): Promise<World> {
  const w = await world(who); w.x.pane = () => pane; w.x.full = true;
  for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
  w.x.full = false; return w;
}

/** What tmux answered: it ran and exited `code` by itself, or the call never ran, or may not have. */
const tmux = (code: number, more: { killed?: boolean; signal?: string | null } = { killed: false, signal: null }): ExecResult =>
  ({ ran: true, code, stdout: '', stderr: code === 0 ? '' : 'no current client', ...more });
const notRun = (reason: 'spawn' | 'transport' | 'timeout'): ExecResult => ({ ran: false, reason, detail: 'd', code: 1, stdout: '', stderr: 'd' });
/** One typed line that fails: tmux's answer, how many of its characters went in all the same, and whether the pane reads afterwards. */
interface Failed { readonly answer: ExecResult; readonly lands?: number; readonly unread?: true }

/** Claude Code's terminal as tmux shows it: a box, its prompt stash, and a running turn. */
interface Terminal {
  running: boolean; reads: boolean; box: string; stash: string | null; fails: Failed | null;
  /** Text already on its way, which lands just before the next typed line; and whether the box shows empty whatever it holds. */
  late: string; stale: boolean;
  /** Every key tmux was asked for, a typed line among them; every such line alone; and every prompt an Enter sent. */
  readonly keys: string[]; readonly lines: string[]; readonly sent: string[];
  readonly run: Runner;
}
function terminal(): Terminal {
  // This terminal shows every key at once, so the sender's waits between its looks are not slept through.
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => setImmediate(fn)) as never);
  const t: Terminal = {
    running: false, reads: true, box: '', stash: null, fails: null, late: '', stale: false, keys: [], lines: [], sent: [],
    run: async (_cmd, args) => {
      if (args[0] === 'capture-pane') {
        const top = `${t.running ? '✻ Working… (3s · esc to interrupt)\n' : ''}${t.stash === null ? '' : ' › stashed ·\n'}`;
        return t.reads ? { ...tmux(0), stdout: `${top}${boxed(t.stale ? '' : t.box)}` } : tmux(1);
      }
      if (args[0] !== 'send-keys') return tmux(0);
      const key = args.at(-1)!; t.keys.push(key);
      if (args.includes('-l')) {
        const f = t.fails; t.fails = null; t.lines.push(key); t.box += t.late + (f === null ? key : key.slice(0, f.lands ?? 0)); t.late = '';
        if (f?.unread === true) t.reads = false;
        return f?.answer ?? tmux(0);
      }
      if (key === 'Enter' && t.box !== '') { t.sent.push(t.box); t.box = t.stash ?? ''; t.stash = null; }
      if (key === 'C-s') [t.box, t.stash] = t.box === '' ? [t.stash ?? '', null] : ['', t.box];
      return tmux(0);
    },
  };
  return t;
}

const BEGUN = 'the reminder was withheld: the first prompt\'s typing began and it is not known whether it was sent';
const UNSAID = 'the reminder was withheld: nothing stored says the first prompt was sent';
/** The lines the log gave for a reminder that was not typed. */
const withheld = (w: World): string[] => w.logs.filter((l) => l.includes('the reminder was withheld')).map((l) => l.slice(l.indexOf('the reminder')));

/** The first failure of a prompt's first key: renewed, in front of a terminal; the prompt `waited` for a reply of `reply`, or was
 *  typed at once. `since`: when it was first owed. */
async function firstKey(who: Who, waited: boolean, fails: Failed | null, draft = '', reply = 120_000) {
  const w = await world(who); const t = terminal(); w.x.tmux = t.run; w.x.full = true; t.running = waited; t.box = draft; t.fails = fails;
  for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
  w.x.full = false; const since = w.now();
  if (waited) {
    await w.go(reply); expect(w.gen()).toMatchObject({ promptWaitsSince: since, deadlineAt: null }); expect(t.lines).toEqual([]);
    t.running = false; await w.go(PERIOD);
  }
  expect(w.gen()).toMatchObject({ n: 2, state: 'carded' });
  return { w, t, since };
}

describe.each(['coordinator', 'overlord'] as const)('a first prompt whose first key fails: the %s', (who) => {
  const FIRST = INJECTED_PROMPTS[FIRST_PROMPT_OF_ROLE[who]].text; const NUDGE = INJECTED_PROMPTS[RENUDGE_PROMPT_OF_ROLE(who)].text;

  describe.each([['that waited for a reply', true], ['typed at once', false]] as const)('%s', (_name, waited) => {
    it.each([
      ['tmux refused it, and the box is still empty', { answer: tmux(1) }], ['its command never started', { answer: notRun('spawn') }],
    ] as const)('is owed again from the same time when nothing went in, and typed once later: %s', async (_why, fails) => {
      for (const newProcess of [false, true]) {
        const { w, t, since } = await firstKey(who, waited, fails);
        const owed = { state: 'carded', promptWaitsSince: since, deadlineAt: null, renudged: false };
        expect(t.lines).toEqual([FIRST]); expect(w.gen()).toMatchObject(owed);
        if (newProcess) await w.reopen();
        t.running = true; await w.go(120_000); expect(w.gen()).toMatchObject(owed); expect(t.lines).toEqual([FIRST]);
        t.running = false; await w.go(PERIOD);
        expect(t.sent).toEqual([FIRST]); expect(w.gen()).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
        w.wait(10_000); w.readCard(); await w.pass();
        expect(w.gen().state).toBe('probing'); expect(t.sent).toEqual([FIRST]); expect([w.items(), w.stays()]).toEqual([0, 0]);
        w.close();
      }
    });

    it.each([
      ['the link failed with 60 characters in the box', { answer: notRun('transport'), lands: 60 }], ['the link failed and the box looks empty', { answer: notRun('transport') }],
      ['the call timed out and the box looks empty', { answer: notRun('timeout') }], ['the call was cut short', { answer: tmux(1, { killed: true, signal: 'SIGTERM' }) }],
      ['how the call ended was not measured', { answer: tmux(1, {}) }], ['tmux refused it, and the box holds text', { answer: tmux(1), lands: 5 }],
      ['tmux refused it, and the pane cannot be read', { answer: tmux(1), unread: true }],
    ] as const)('is never typed again when something may have gone in, and no reminder follows it: %s', async (_why, fails) => {
      for (const newProcess of [false, true]) {
        const { w, t } = await firstKey(who, waited, fails); const at = w.now();
        expect(t.keys).toEqual([FIRST]); expect(w.gen()).toMatchObject({ promptWaitsSince: null, promptWrite: 'begun', deadlineAt: at + 45_000 });
        if (newProcess) await w.reopen();
        w.wait(14_000); await w.pass(); expect(withheld(w)).toEqual([]);
        // The nudge point, a look inside the window after it, and the window's ordinary end.
        w.wait(1_000); await w.pass(); expect(withheld(w)).toEqual([BEGUN]); expect(w.gen()).toMatchObject({ state: 'carded', deadlineAt: at + 45_000 });
        if (newProcess) await w.reopen();
        w.wait(10_000); await w.pass(); w.wait(20_000); await w.pass();
        expect(w.gen().state).toBe('degraded'); expect(t).toMatchObject({ keys: [FIRST], sent: [] });
        expect(withheld(w)).toEqual([BEGUN]); expect(w.logs.filter((l) => l.includes('the first-prompt was not delivered'))).toHaveLength(1);
        w.close();
      }
    });

    it.each<[string, (t: Terminal) => void]>([
      ['its text shows in the box', (t) => { t.box = FIRST; }], ['its text lands just after a look at an empty box', (t) => { t.late = FIRST; }],
      ['its text is in a box that shows empty', (t) => { t.box = FIRST; t.stale = true; }],
    ])('is not followed by a reminder 30 seconds after its link failed, whatever the box shows: %s', async (_shape, then) => {
      for (const newProcess of [false, true]) {
        const { w, t } = await firstKey(who, waited, { answer: notRun('transport') }, '', 0); then(t);
        if (newProcess) await w.reopen();
        await w.go(PERIOD); expect(w.gen()).toMatchObject({ state: 'carded', renudged: true });
        expect(t).toMatchObject({ keys: [FIRST], sent: [] }); expect(withheld(w)).toEqual([BEGUN]);
        await w.go(PERIOD); expect(w.gen().state).toBe('degraded'); expect(t).toMatchObject({ keys: [FIRST], sent: [] });
        w.close();
      }
    });

    it('is followed by no reminder from a new server when the old one stopped at its first key, though its text may land yet', async () => {
      const w = await world(who); const t = terminal(); w.x.full = true; t.running = waited;
      let out = (): void => undefined; const asked = new Promise<true>((r) => { out = () => { r(true); }; });
      w.x.tmux = (cmd, args) => { if (!args.includes('-l')) return t.run(cmd, args); out(); return new Promise(() => undefined); };
      const until = async (): Promise<boolean> => { w.wait(PERIOD); return await Promise.race([asked, w.pass().then(() => false)]); };
      for (let i = 0; i < 12 && w.gen().n === 1; i += 1) if (await until()) break;
      if (waited) { t.running = false; expect(await until()).toBe(true); }
      const at = w.now(); await w.reopen(); w.x.full = false; w.x.tmux = t.run; t.late = FIRST;
      expect(w.gen()).toMatchObject({ n: 2, state: 'carded', promptWaitsSince: null, promptWrite: 'begun', deadlineAt: at + 45_000 });
      await w.go(PERIOD); expect(w.gen().renudged).toBe(true); expect(t.keys).toEqual([]); expect(withheld(w)).toEqual([BEGUN]);
      w.close();
    });

    it('a card read stored for this start settles it: the generation goes on, with no reminder', async () => {
      const { w, t } = await firstKey(who, waited, { answer: notRun('transport'), lands: 1_000 });
      w.wait(10_000); w.readCard(); w.wait(5_000); await w.pass();
      expect(w.gen().state).toBe('probing'); expect(t.keys).toEqual([FIRST]); expect(withheld(w)).toEqual([]);
      w.close();
    });

    it('control: a sent prompt whose card stays unread gets one reminder, at its usual time', async () => {
      for (const newProcess of [false, true]) {
        const { w, t } = await firstKey(who, waited, null); expect(w.gen().promptWrite).toBe('sent');
        if (newProcess) await w.reopen();
        w.wait(14_000); await w.pass(); expect(t.sent).toEqual([FIRST]);
        w.wait(1_000); await w.pass(); expect(t.sent).toEqual([FIRST, NUDGE]);
        w.wait(10_000); await w.pass(); expect(t.lines).toEqual([FIRST, NUDGE]); w.wait(20_000); await w.pass();
        expect(w.gen().state).toBe('degraded'); expect(t.sent).toEqual([FIRST, NUDGE]); expect(withheld(w)).toEqual([]);
        w.close();
      }
    });

    it('control: one owed again and then sent gets its one reminder, counted from when it was sent', async () => {
      const { w, t } = await firstKey(who, waited, { answer: tmux(1) }); expect(w.gen().promptWrite).toBeNull();
      await w.go(PERIOD); expect(t.sent).toEqual([FIRST]); expect(w.gen().promptWrite).toBe('sent');
      w.wait(15_000); await w.pass(); expect(t.sent).toEqual([FIRST, NUDGE]);
      w.close();
    });

    it.each([['no word, as an older build left it', 'NULL'], ['a word this build does not know', "'later'"]])('a row with %s gets no reminder', async (_name, word) => {
      const { w, t } = await firstKey(who, waited, null); w.sql(`UPDATE continuity_generations SET promptWrite = ${word} WHERE id = ${w.gen().id}`);
      w.wait(15_000); await w.pass(); expect(t.sent).toEqual([FIRST]); expect(withheld(w)).toEqual([UNSAID]);
      w.close();
    });

    it('is not typed, and stays owed, when its beginning cannot be stored, and gets no reminder when its sending cannot be', async () => {
      const refuse = (word: string): string => `CREATE TRIGGER t BEFORE UPDATE OF promptWrite ON continuity_generations WHEN NEW.promptWrite = '${word}' BEGIN SELECT RAISE(ABORT, 'x'); END`;
      for (const [word, keys, said] of [['begun', [], 'the card\'s window could not be written'], ['sent', [FIRST, 'Enter'], 'that the first prompt was sent could not be stored']] as const) {
        const w = await world(who); const t = terminal(); w.x.tmux = t.run; w.x.full = true; t.running = waited; w.sql(refuse(word));
        for (let i = 0; i < 12 && w.gen().n === 1; i += 1) await w.go(PERIOD);
        w.x.full = false; t.running = false; if (waited) await w.go(PERIOD);
        await w.go(PERIOD);
        expect(t.keys, word).toEqual(keys); expect(w.logs.some((l) => l.includes(said)), word).toBe(true);
        expect(withheld(w), word).toEqual(word === 'sent' ? [BEGUN] : []); expect(w.gen().promptWaitsSince === null, word).toBe(word === 'sent');
        w.close();
      }
    });

    it('is owed for as long as its first key puts nothing in, from the same time, and that is said once', async () => {
      const { w, t, since } = await firstKey(who, waited, { answer: tmux(1) });
      for (let i = 0; i < 5; i += 1) { t.fails = { answer: tmux(1) }; await w.go(PERIOD); }
      expect(t).toMatchObject({ lines: Array(6).fill(FIRST), sent: [] }); expect(w.gen()).toMatchObject({ state: 'carded', promptWaitsSince: since, deadlineAt: null, renudged: false });
      expect(w.logs.filter((l) => l.includes('its first key failed (refused) and nothing was typed'))).toHaveLength(1);
      await w.go(PERIOD); expect(t.sent).toEqual([FIRST]);
      w.close();
    });

    it('is never typed again by a new server when the old one died before it could say what its first key did', async () => {
      const { w, t, since } = await firstKey(who, waited, { answer: tmux(1) }); expect(w.gen().promptWaitsSince).toBe(since);
      const real = t.run; let out = (): void => undefined; const asked = new Promise<void>((r) => { out = r; });
      w.x.tmux = (cmd, args) => { if (!args.includes('-l')) return real(cmd, args); out(); return new Promise(() => undefined); };
      w.wait(PERIOD); void w.pass(); await asked; const at = w.now(); await w.reopen(); w.x.tmux = real;
      expect(w.gen()).toMatchObject({ promptWaitsSince: null, deadlineAt: at + 45_000 });
      w.wait(14_000); await w.pass(); expect(t.sent).toEqual([]);
      w.close();
    });

    it('control: a normal send is typed once, with the ordinary window', async () => {
      for (const newProcess of [false, true]) {
        const { w, t } = await firstKey(who, waited, null);
        expect(t.sent).toEqual([FIRST]); expect(w.gen()).toMatchObject({ promptWaitsSince: null, deadlineAt: w.now() + 45_000 });
        if (newProcess) await w.reopen();
        w.wait(10_000); w.readCard(); await w.pass(); expect(w.gen().state).toBe('probing'); expect(t.lines).toEqual([FIRST]);
        w.close();
      }
    });

    it('a draft stashed for it is given back when nothing went in, and again after the prompt is sent', async () => {
      for (const newProcess of [false, true]) {
        const { w, t, since } = await firstKey(who, waited, { answer: tmux(1) }, 'half a thought');
        expect(t).toMatchObject({ box: 'half a thought', stash: null, sent: [] }); expect(w.gen()).toMatchObject({ promptWaitsSince: since, deadlineAt: null });
        if (newProcess) await w.reopen();
        await w.go(PERIOD);
        expect(t).toMatchObject({ box: 'half a thought', stash: null, sent: [FIRST] }); expect(w.gen().promptWaitsSince).toBeNull();
        w.close();
      }
    });
  });
});
