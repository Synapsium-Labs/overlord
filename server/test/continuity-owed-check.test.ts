// The live check the Overlord owes, and the words a session that is not verified carries (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2), beside the scenarios of
// `continuity-shown-questions.test.ts`: what the scenarios could not say before the record existed.
//
//   * An unreadable record, and one from before the rule, count as owed. Both run over a database that was made and used under the
//     schema before migration 195 and then opened by this build, so the migration itself is what is read.
//   * The session is told of its later check.
//   * A renewal that stops before the old conversation ends begins no debt; one that ended it, or may have, does.
//   * A debt is never paid by a question asked before it, whatever the clock says: the store marks the questions, by no time.
//   * A rehearsed renewal leaves a session that is not verified so, with its reason.
//   * The reason a session is not verified reaches the fleet frame as the word this server sends.
//
// Each case drives the real store, card door, check door, lane and authority reader over synthetic sessions.
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import Fastify from 'fastify';
import { CONTINUITY_LANE, INVARIANTS_LANE } from '../../shared/lane-arm.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { SECRET_MASK } from '../../shared/api.js';
import { NOT_VERIFIED_WORDS } from '../../shared/sessionGeneration.js';
import { RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { ladderConditionInputs, ladderRead, NO_WITNESS_YET } from '../src/coord/overlordLadderRead.js';
import { shownFactsOf } from '../src/continuity/card.js';
import { fleetGenerationOf } from '../src/continuity/fleetGeneration.js';
import { generationsPass, type GenReadings } from '../src/continuity/generationsLane.js';
import { oweLiveCheckInTx } from '../src/continuity/owedCheckStore.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import type { RenewGuard } from '../src/continuity/renewalPreCall.js';
import type { RegistryUuidRead } from '../src/coord/incarnationRebindPolicy.js';
import { ccdOverlordBody } from '../src/coord/overlordBody.js';
import { overlordLanePortOf } from '../src/coord/overlordRoutes.js';
import { POOL_SET_CAP, ROUTE_CAP } from '../src/ccdargv.js';
import { endOverlordGeneration, genExpectOf, genViewOf, restampOverlordGeneration } from '../src/continuity/continuityStore.js';
import { OVERLORD_SPOT_PROBE_BODY, SPOT_PROBE_BODY, SPOT_PROBE_SUBJECT } from '../src/continuity/renewalFeed.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import type { RenewResult } from '../src/continuity/sessionHost.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { ccdSource } from './ccdWsHelpers.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { mkTmp } from './tmpHelpers.js';

const OVERLORD = 'overlord-quiet-otter';
const COORDINATOR = 'lane-a-project-a';
const SLOT = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE overlord_live_check')) + 1;

/** One installation over the database at `file`: a designated Overlord whose chosen level is full. */
function installation(file: string, id = OVERLORD, from: number | null = null) {
  const s = new CoordStore(openCoordDb(file));
  let wall = from ?? Number((s.db.prepare('SELECT max(receivedAt) AS at FROM continuity_starts').get() as { at: number | null }).at ?? 1_786_000_000_000) + 3_600_000;
  let chance = 2; let ids = wall % 1_000_000_000; let notes = 0; let due = false; let kept = false;
  let uuid = '11111111-1111-4111-8111-111111111111';
  const answers: RenewResult[] = []; const logs: string[] = []; const memo = new Set<string>();
  const mails: { readonly to: string; readonly subject: string; readonly body: string }[] = [];
  const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
    uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
  const retried = new Set<number>(); const emptyTries = new Map();
  let held: { readonly answer: Promise<RenewResult>; called: boolean } | null = null; const degraded: string[] = [];
  const actor = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
    .operator(gateActorOf('operator-a', '0123456789abcdef'));
  const journal = { appendInTx: () => ({ ok: true, kind: 'appended', record: {} }) } as never;
  const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
  const app = Fastify();
  registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
    gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
    cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
    operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
  // A context at its hard cap in a session with nothing running: a renewal is due at once.
  const full: GenReadings = { usage: { kind: 'reading', uuid: null, usage: { ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: 900_000,
    ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false } }, compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain: { held: false } };
  const gen = () => { const r = s.liveGenerations(); return r.ok ? r.rows.find((g) => g.sessionId === id) : undefined; };
  let planned: ReturnType<typeof generationsPass>['planned'] = [];
  const pass = (times = 1): void => {
    for (let i = 0; i < times; i += 1) {
      wall += 1_000;
      const g = gen();
      planned = generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: (l) => { logs.push(l); }, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], canRenew: true, listedAt: wall + 1,
          readings: new Map(!due || g === undefined ? [] : [[g.id, kept ? { ...full, processStartedAt: 1, hibernatedAt: { kind: 'measured' as const, value: null } } : full]]) }).planned;
      for (const p of planned) if (p.act.kind === 'raise-item' && p.act.standing !== true) degraded.push(p.act.why);
    }
  };
  let calls = 0;
  /** `between` runs after the call is claimed and before its own turn, as whatever else is on the session's queue does. `lasting`: the
   *  call is refused before it is made, for good (true) or for a cause that passes (`passing`). */
  const act = async (lasting: boolean | 'passing' = false, between = (): void => undefined): Promise<void> => {
    await runRenewalActs({ coord: s, now: () => wall, log: () => undefined, memo,
      turns: { locked: (_id: string, fn: () => Promise<unknown>) => fn(), call: (_id: string, _hold: boolean, fn: () => Promise<unknown>) => { between(); return fn(); } },
      mail: (to: string, subject: string, body: string) => { mails.push({ to, subject, body }); return true; },
      ...(lasting === false ? {} : { beforeRenew: async () => ({ ok: false as const, step: 'designation' as const, detail: 'd', lasting: lasting === true }) }),
      host: { renew: async () => { calls += 1; if (held === null) return answers.shift() ?? { kind: 'started' }; held.called = true; return held.answer; }, deliver: async () => ({ kind: 'sent' }),
        contextUsage: async () => ({ kind: 'unmeasured', why: 'unread' }), receipt: async () => ({ kind: 'none' }) } } as never, planned);
  };
  /** The planned acts with the Overlord's write-set as it is in production: the real port, over the real body, over a runner that only
   *  records what it was asked to run. `reg` is the registry's word at each asking, `onWrite` runs while ccd takes a write. */
  const sent: string[] = [];
  const port = (onWrite: (argv: string) => void = () => undefined) => overlordLanePortOf({
    serial: async <T>(fn: () => Promise<T>): Promise<T> => fn(), clock: { wall: () => wall }, coord: s, settle: {} as never,
    facts: { roster: () => ROSTER, limits: async () => Object.fromEntries(ROSTER.accounts.map((a) => [a.id, limit()])), shares: async () => ({ kind: 'absent' }) },
    body: ccdOverlordBody({ fleetState: () => ({ ccdVerbs: [ROUTE_CAP, POOL_SET_CAP, 'keep-awake-v1'] }), projects: async () => [], rowOf: async () => ({ kind: 'found' }),
      generationOf: async () => ({ kind: 'absent' }), stop: async () => ({ ok: true, absent: false }), env: {},
      runCcd: async (argv: readonly string[]) => { const line = argv.join(' '); sent.push(line); onWrite(line);
        return { ran: true, ok: true, stdout: `released ${id}\n`, stderr: '', killed: false, signal: null, exitCode: 0 }; } } as never) } as never);
  const actThroughPort = async (o: { reg?: () => RegistryUuidRead; onWrite?: (argv: string) => void } = {}): Promise<string[]> => {
    sent.length = 0; const lane = port(o.onWrite);
    await runRenewalActs({ coord: s, now: () => wall, log: (l: string) => { logs.push(l); }, memo, mail: () => true, registryUuid: async () => o.reg?.() ?? { kind: 'measured', uuid },
      turns: { locked: (_id: string, fn: () => Promise<unknown>) => fn(), call: (_id: string, _hold: boolean, fn: () => Promise<unknown>) => fn() },
      beforeRenew: (t: { sessionId: string }, guard: RenewGuard) => lane.beforeRenew(t.sessionId, guard),
      host: { renew: async () => { calls += 1; return { kind: 'started' }; }, deliver: async () => ({ kind: 'sent' }), contextUsage: async () => ({ kind: 'unmeasured', why: 'unread' }),
        receipt: async () => ({ kind: 'none' }) } } as never, planned);
    return [...sent];
  };
  /** The renew call goes out and hangs: what it answers, once it does. A server that stops never hears it. */
  const send = async (): Promise<(say: RenewResult) => Promise<void>> => {
    let say: (r: RenewResult) => void = () => undefined;
    const mine = { answer: new Promise<RenewResult>((r) => { say = r; }), called: false }; held = mine;
    const done = act();
    for (let i = 0; i < 1_000 && !mine.called; i += 1) await new Promise((r) => { setImmediate(r); });
    expect(mine.called).toBe(true); held = null;
    return async (r) => { say(r); await done; };
  };
  const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
  const readCard = async (fair: boolean, spoil = (): void => undefined): Promise<void> => {
    for (let i = 0; fair && i < 3; i += 1) {
      wall += 1_000; notes += 1;
      s.appendNote({ identity: id, sessionId: id, generationId: gen()?.id ?? null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next: `act ${notes}`,
        revises: null, closes: false, at: wall });
    }
    wall += 1_000;
    let hash = '';
    for (let page = 1, pages = 1; page <= pages; page += 1) {
      const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
      const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string };
      pages = b.pages; hash = b.hash;
    }
    spoil();
    pass(); if (asked().length === 0) pass();
  };
  const answer = async (say?: string, meanwhile = (): void => undefined): Promise<string> => {
    const open = asked(); wall += 1_000;
    if (open.length === 0) return 'none';
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
      payload: { byId: id, byUuid: uuid, roundId: open[0]!.roundId, answers: open.map((q) => ({ id: q.qid, answer: say ?? q.expected })) } });
    const verdict = (res.json() as { verdict?: string }).verdict ?? 'none';
    meanwhile(); pass(2);
    return verdict;
  };
  /** This session's generation as the fleet frame carries it. */
  const frame = () => {
    const rows = s.liveGenerations();
    const designation = { kind: 'row', live: OVERLORD, pending: null, pendingKind: null, term: 1, stopsOwed: [] } as const;
    return fleetGenerationOf(rows.ok ? { ok: true, rows: rows.rows, designation } : { ok: false, what: 'the generations' }, id, undefined,
      { wallMs: wall, monoMs: wall, proc: 'p1', live: s.renewalSwitch() === 'live' });
  };
  const words = ['overlord-route-v1', 'overlord-answer-v1']; const lifted = () => 'lifted' as const;
  return {
    s, gen, pass, act, actThroughPort, port, sent, uuid: () => uuid, send, asked, readCard, answer, mails, logs, degraded,
    wait: (ms: number): void => { wall += ms; },
    now: (): number => wall,
    /** The old conversation's process is still running, whatever the host answered. */
    foundAlive: (): void => { kept = true; },
    planned: () => planned,
    /** How many renew calls reached the host. */
    calls: () => calls,
    turn: (to: 'live' | 'shadow'): void => { wall += 1_000; s.setLaneArm(CONTINUITY_LANE, to, wall); },
    /** The first designation of a new installation; `pending` runs while it waits to go live. */
    designate: (pending = (): void => undefined): void => {
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
      expect(s.designatePending(journal, { sessionId: OVERLORD, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: 'op-1' }).ok).toBe(true);
      pending();
      expect(s.goLive(journal, OVERLORD, uuid, wall)).toMatchObject({ ok: true, changed: true });
    },
    /** The Overlord is retired, and then the same session is designated again. */
    retired: (): void => { wall += 1_000; expect(s.retire(journal, { actor, at: wall, opKey: `op-${wall}` })).toMatchObject({ ok: true, changed: true }); },
    designated: (): void => {
      wall += 1_000;
      expect(s.designatePending(journal, { sessionId: OVERLORD, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: `op-${wall}` })).toMatchObject({ ok: true });
      expect(s.goLive(journal, OVERLORD, uuid, wall)).toMatchObject({ ok: true, changed: true });
    },
    /** A start's report as the hook sends it, before the lane has read it. `late`: how long before now the hook says it began. */
    report: (source: string, from: string = OVERLORD, late = 0): void => {
      wall += 1_000;
      expect(s.insertStart({ sessionId: from, reportId: `report-${source}-${wall}`, uuid, source, model: null, rowIncarnation: 'inc-1', reportedAt: wall - late, receivedAt: wall }))
        .toMatchObject({ ok: true, fresh: true });
    },
    begin: (): void => {
      wall += 1_000;
      const mine = (s.db.prepare('SELECT count(*) AS n FROM continuity_starts').get() as { n: number }).n + 1;
      uuid = `${String(mine).repeat(8).slice(0, 8)}-1111-4111-8111-111111111111`;
      s.insertStart({ sessionId: id, reportId: `report-${mine}`, uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
      pass();
    },
    /** The Overlord's authority with every other cause lifted; a standing safeguard would show as such. */
    level: (): string => {
      const r = ladderRead(s, { ...ladderConditionInputs({ coord: s, serverCaps: words }), 'off-model': lifted, 'launch-profile-unengaged': lifted, 'rung-word-missing': lifted,
        'shared-user': lifted, 'load-past-95': lifted, 'no-witness-since-boot': lifted }, NO_WITNESS_YET, words);
      return r.kind === 'measured' && r.rows.standing.length === 0 ? r.effective.rung : 'a safeguard';
    },
    renewalDue: (say: RenewResult): void => { answers.push(say); due = true; pass(); expect(gen()?.state).toBe('draining'); },
    renewalOver: (): void => { due = false; },
    renewalStands: (): void => { due = true; },
    /** The word the fleet frame carries for this session, or null. */
    why: (): string | null => { const g = frame(); return g.kind === 'live' ? g.notVerified?.why ?? null : null; },
    frame,
    close: async (): Promise<void> => { await app.close(); s.db.close(); },
  };
}

/** Put the database at `file` back to the schema before the debt's migration, its rows as they were, and `edit` it. */
function beforeTheRule(file: string, edit: (db: DatabaseSync) => void = () => undefined): void {
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE overlord_live_check');
  db.exec('ALTER TABLE continuity_card_reads DROP COLUMN shown');
  for (const column of ['notVerified', 'provenBy', 'notVerifiedBy', 'failedAt', 'promptWaitsSince', 'promptWrite', 'begunUnder']) db.exec(`ALTER TABLE continuity_generations DROP COLUMN ${column}`);
  for (const column of ['waitCause', 'waitAt']) db.exec(`ALTER TABLE continuity_renew_calls DROP COLUMN ${column}`);
  db.exec('ALTER TABLE continuity_probes DROP COLUMN askedLive');
  db.exec('ALTER TABLE continuity_probes DROP COLUMN switchChanged');
  db.exec('ALTER TABLE continuity_probes DROP COLUMN beforeDebt');
  edit(db);
  db.exec(`PRAGMA user_version = ${SLOT - 1}`);
  db.close();
}
const editing = (file: string, sql: string): void => { const db = new DatabaseSync(file); db.exec(sql); db.close(); };

/** An installation used under the schema before the rule: its Overlord started, was checked and passed. `switched`: that was while
 *  renewal was live, and renewal is off again; otherwise its switch was never touched. */
async function used(switched: boolean): Promise<string> {
  const file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
  const f = installation(file); f.designate();
  if (switched) f.turn('live');
  f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
  if (switched) f.turn('shadow');
  f.pass();
  expect(f.gen()).toMatchObject({ state: 'active' });
  expect(f.level()).toBe('full');
  await f.close();
  return file;
}

describe('the live check the Overlord owes, over a database from before the rule', () => {
  // One database file a case, here and for the restarts below: building one is most of the time, and a slow disk takes seconds over it.
  for (const [name, switched, edit, want] of [
    ['never changed there, so nothing is owed', false, '', ['none', 'full', 'full']],
    ['changed, and off again', true, '', ['owed', 'chat', 'chat']],
    ['changed, and live', true, "UPDATE lane_arm_settings SET choice = 'live' WHERE lane = 'continuity'", ['owed', 'chat', 'chat']],
    ['no record of the switch', false, "DELETE FROM lane_arm_settings WHERE lane = 'continuity'", ['owed', 'chat', 'chat']],
  ] as const) it(`a record from before the rule is owed, unless the renewal switch was never changed on that installation: ${name}`, async () => {
    expect(SLOT).toBeGreaterThan(1);
    const file = await used(switched);
    beforeTheRule(file, (db) => { if (edit !== '') db.exec(edit); });
    const f = installation(file);
    const at = f.s.liveCheck(); const first = f.level(); f.pass(3);
    expect([at.state, first, f.level()]).toEqual(want);
    await f.close();
  });

  for (const [name, edit] of [
    ['as migrated, the control', ''],
    ['a word this build does not know', "UPDATE overlord_live_check SET state = 'waived'"],
    ['a word in another case', "UPDATE overlord_live_check SET state = 'None'"],
    ['a time that is no number', "UPDATE overlord_live_check SET at = 'never'"],
    ['a lost row', 'DELETE FROM overlord_live_check'],
  ] as const) it(`a record this build cannot read is owed, and a fair live check pays it: ${name}`, async () => {
    const file = await used(false); beforeTheRule(file);
    const g = installation(file); expect(g.s.liveCheck().state).toBe('none'); await g.close(); // the migration has run
    if (edit !== '') editing(file, edit);
    const f = installation(file); const first = f.level(); f.pass(3); const later = f.level();
    f.turn('live'); f.pass(); await f.readCard(true); const verdict = await f.answer(); const paid = f.level(); f.turn('shadow'); f.pass();
    const owed = edit === '' ? 'full' : 'chat';
    expect([first, later, verdict, paid, f.level()]).toEqual([owed, owed, 'passed', 'full', 'full']);
    await f.close();
  });

  it('a record this build cannot read is owed: the whole table does not read', async () => {
    const file = await used(false); editing(file, 'DROP TABLE overlord_live_check');
    const f = installation(file); expect([f.s.liveCheck().state, f.level()]).toEqual(['owed', 'chat']); await f.close();
  });
});

describe('a record of a passed check that is lost', () => {
  it('is owed until a new fair live check passes: the check that passed before the loss pays nothing, whatever the switch does', async () => {
    const read: Record<string, unknown> = {}; const row = 'UPDATE overlord_live_check SET';
    const want = { lost: ['chat', 'chat'], off: ['chat', 'chat'], asked: 0, again: ['chat', true, 'passed', 'full'], later: 'full' };
    const names: string[] = [];
    for (const [name, edit] of [
      ['a lost row', 'DELETE FROM overlord_live_check'],
      ['a word this build does not know', `${row} state = 'waived'`],
      ['passed, by no generation', `${row} generationId = NULL`],
      ['passed, by generation 0', `${row} generationId = 0`],
      ['passed, by a generation that is no number', `${row} generationId = 'one'`],
      ['a time before all time', `${row} at = -1`],
      ['a time that is no whole number', `${row} at = 1.5`],
      ['a time too large to hold', `${row} at = 9007199254740993`],
      ['nothing owed, and yet a generation', `${row} state = 'none'`],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      expect(await f.answer()).toBe('passed'); expect(f.level()).toBe('full');
      f.s.db.exec(edit); names.push(name);
      const lost = [f.level()]; f.pass(3); lost.push(f.level());
      f.turn('shadow'); const off = [f.level()]; f.pass(3); off.push(f.level());
      f.turn('live'); f.pass(3); const asked = f.asked().length;
      await f.readCard(true); const again = [f.level(), f.asked().length > 0, await f.answer(), f.level()];
      f.turn('shadow'); f.pass(3);
      read[name] = { lost, off, asked, again, later: f.level() };
      await f.close();
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, want])));
  });

  const LOST = 'DELETE FROM overlord_live_check'; const UNKNOWN = "UPDATE overlord_live_check SET state = 'waived'";
  for (const [name, edit, migrated, seen] of [
    ['a lost row, seen before the restart', LOST, false, true],
    ['a lost row, lost while closed', LOST, false, false],
    ['an unknown word, seen before the restart', UNKNOWN, false, true],
    ['an unknown word, written while closed', UNKNOWN, false, false],
    ['a lost row on a migrated database', LOST, true, false],
    ['an unknown word on a migrated database', UNKNOWN, true, false],
  ] as const) it(`stays owed over a restart, and over one on a migrated database, until a new fair live check passes: ${name}`, async () => {
    let file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
    if (migrated) { file = await used(false); beforeTheRule(file); }
    const f = installation(file);
    if (migrated) { f.turn('live'); f.pass(); } else { f.designate(); f.turn('live'); f.begin(); }
    await f.readCard(true); expect(await f.answer(), name).toBe('passed'); expect(f.level(), name).toBe('full'); expect(f.s.liveCheck().state, name).toBe('passed');
    if (seen) { f.s.db.exec(edit); f.pass(3); }
    await f.close(); if (!seen) editing(file, edit);
    const g = installation(file); const idle = [g.level()]; for (let i = 0; i < 4; i += 1) { g.pass(); idle.push(g.level()); }
    const asked = g.asked().length; g.wait(60_000); await g.readCard(true);
    expect({ idle, asked, again: [g.level(), await g.answer(), g.level()] }).toEqual({ idle: Array(5).fill('chat'), asked: 0, again: ['chat', 'passed', 'full'] });
    await g.close();
  });

  it('is not paid by the older pass where the clock stepped back before the loss was seen', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    expect(await f.answer()).toBe('passed'); f.s.db.exec('DELETE FROM overlord_live_check');
    f.wait(-600_000); f.pass(3); expect([f.level(), f.asked().length]).toEqual(['chat', 0]);
    f.wait(660_000); await f.readCard(true); expect([f.level(), await f.answer(), f.level()]).toEqual(['chat', 'passed', 'full']);
    await f.close();
  });

  it('a pass whose recording failed over a known debt is offered again, and pays it with no new question', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    f.s.db.exec("CREATE TRIGGER stuck BEFORE UPDATE ON overlord_live_check BEGIN SELECT RAISE(ABORT, 'not now'); END");
    const debt = f.s.liveCheck(); expect(debt.state).toBe('owed'); expect(debt.at).toBeGreaterThan(0);
    expect(await f.answer()).toBe('passed'); f.pass(3); expect(f.level()).toBe('chat'); expect(f.s.liveCheck()).toEqual(debt);
    f.s.db.exec('DROP TRIGGER stuck'); f.pass();
    expect([f.level(), f.s.liveCheck().state, f.asked().length]).toEqual(['full', 'passed', 0]);
    await f.close();
  });

  it('is not lost by a read that fails once: the record stands when it reads again', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    expect(await f.answer()).toBe('passed'); const stood = f.s.liveCheck();
    f.s.db.exec('ALTER TABLE overlord_live_check RENAME TO overlord_live_away'); expect(f.level()).toBe('chat'); f.pass(3); expect(f.level()).toBe('chat');
    f.s.db.exec('ALTER TABLE overlord_live_away RENAME TO overlord_live_check'); expect(f.s.liveCheck()).toEqual(stood); f.pass(); expect(f.level()).toBe('full');
    await f.close();
  });
});

describe('a debt that begins while the clock stands before the questions already asked', () => {
  type Installed = ReturnType<typeof installation>;
  const BACK = -600_000;
  /** An Overlord whose live check passed, at the operator's full level. `later`: not its start check, which had no record to ask from, but the next one. */
  const verified = async (later = false): Promise<Installed> => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
    await f.readCard(true, () => { if (later) f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL'); });
    if (later) { expect(f.why()).toBe('no-record'); await f.readCard(false); }
    expect(await f.answer()).toBe('passed'); expect([f.level(), f.s.liveCheck().state]).toEqual(['full', 'passed']);
    return f;
  };
  const idle = (f: Installed): string[] => { const seen = [f.level()]; for (let i = 0; i < 3; i += 1) { f.pass(); seen.push(f.level()); } return seen; };
  const CHAT = Array(4).fill('chat');
  /** The clock is past every answer and every start again; a new fair live check. */
  const caughtUp = (f: Installed): void => {
    const { last } = f.s.db.prepare('SELECT max((SELECT max(coalesce(answeredAt, askedAt)) FROM continuity_probes), (SELECT max(receivedAt) FROM continuity_starts)) AS last').get() as { last: number };
    f.wait(Math.max(0, last + 1_000 - f.now()));
  };
  const checked = async (f: Installed): Promise<unknown[]> => { caughtUp(f); await f.readCard(true); return [f.level(), f.asked().length > 0, await f.answer(), f.level()]; };
  const PAID = ['chat', true, 'passed', 'full'];

  it('a new conversation, and a start of any kind, owes a check that no earlier pass pays, at once and on idle passes', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const [step, later] of [[BACK, false], [BACK, true], [0, false]] as const) {
      for (const how of ['another conversation', 'startup', 'resume', 'clear'] as const) {
        const f = await verified(later); f.wait(step);
        if (how === 'another conversation') f.begin(); else f.report(how);
        const seen = idle(f); const asked = f.asked().length;
        // A conversation reported before the one that runs is not followed, so the next one is what can be asked.
        if (how === 'another conversation' && step < 0) { caughtUp(f); f.begin(); }
        const name = `${how}, ${step}, ${later ? 'a later check' : 'the start check'}`; names.push(name);
        read[name] = { seen, asked, again: await checked(f), later: idle(f) };
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, { seen: CHAT, asked: 0, again: PAID, later: Array(4).fill('full') }])));
  });

  it('holds on both sides of the running conversation\'s own start, to the millisecond', async () => {
    const read: Record<string, unknown> = {};
    for (const by of [1, 0, -1]) {
      const f = await verified(); const n = f.gen()!.n;
      const { began } = f.s.db.prepare('SELECT receivedAt AS began FROM continuity_starts').get() as { began: number };
      f.wait(began + by - 1_000 - f.now()); f.report('startup'); expect(f.now()).toBe(began + by);
      read[by] = [idle(f), f.gen()!.n - n]; // a start reported before the running one's is not followed: the old generation stays
      await f.close();
    }
    expect(read).toEqual({ 1: [CHAT, 1], 0: [CHAT, 1], '-1': [CHAT, 0] });
  });

  it('holds whichever clock stepped back: the one the start was reported by, the one it was received by, or both', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const how of ['startup', 'resume', 'clear'] as const) {
      for (const [clock, reported, received] of [['both', BACK, BACK], ['the reporter\'s alone', BACK, 0], ['the server\'s alone', 0, BACK]] as const) {
        const f = await verified(); const n = f.gen()!.n;
        f.wait(received); f.report(how, OVERLORD, received - reported);
        const name = `${how}, ${clock}`; names.push(name);
        // Dated before the running conversation by its reporter, a start is not followed, so only then does the old pass stand by.
        read[name] = [idle(f), f.gen()!.n - n === (reported < 0 ? 0 : 1)];
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((k) => [k, [CHAT, true]])));
  });

  it('is not paid by a question that stood open as it began, and was answered after', async () => {
    for (const step of [BACK, 0]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      expect(f.asked().length).toBeGreaterThan(0); f.wait(step); f.report('startup', OVERLORD, 3_600_000);
      expect(await f.answer()).toBe('passed'); expect(f.gen()).toMatchObject({ n: 1, state: 'active', proven: true });
      expect([idle(f), f.s.liveCheck().state]).toEqual([CHAT, 'owed']);
      expect(await checked(f)).toEqual(PAID);
      await f.close();
    }
  });

  it('verifies no session by a later check that stood open as it began: the next read is asked about', async () => {
    for (const step of [BACK, 0]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(false); expect(f.why()).toBe('nothing-fair');
      await f.readCard(true); expect(f.asked().length).toBeGreaterThan(0); f.wait(step); f.report('startup', OVERLORD, 3_600_000);
      expect(await f.answer()).toBe('passed');
      expect([idle(f), f.gen()!.proven, f.why()]).toEqual([CHAT, false, 'nothing-fair']);
      expect(await checked(f)).toEqual(PAID); expect([f.gen()!.proven, f.why()]).toEqual([true, null]);
      await f.close();
    }
  });

  it('holds for reports that arrive out of order', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const [name, arrive] of [
      ['one that began before the running conversation, received now', (f: Installed) => { f.report('startup', OVERLORD, 3_600_000); }],
      ['the same, received by a clock that stepped back', (f: Installed) => { f.wait(BACK); f.report('startup', OVERLORD, 3_600_000); }],
      ['two in one pass, the later first, by a clock that stepped back', (f: Installed) => { f.wait(BACK); f.report('clear'); f.report('startup', OVERLORD, 5_000); }],
      ['one before the clock stepped back and one after, in one pass', (f: Installed) => { f.report('startup'); f.wait(BACK); f.report('clear'); }],
      ['one before the clock stepped back and one after, a pass between them', (f: Installed) => { f.report('startup'); f.pass(); f.wait(BACK); f.report('clear'); }],
    ] as const) {
      const f = await verified(); arrive(f); const seen = idle(f);
      caughtUp(f); f.begin(); names.push(name);
      read[name] = { seen, again: await checked(f) };
      await f.close();
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, { seen: CHAT, again: PAID }])));
  });

  it('holds wherever a debt begins or is stored again', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const [name, owe] of [
      ['a renewal that ended the old conversation, which is then found alive', async (f: Installed, step: number) => {
        f.foundAlive(); f.renewalDue({ kind: 'started' }); f.pass(); f.wait(step); await f.act();
        expect(f.gen()).toMatchObject({ state: 'clearing', hostEnded: true });
        f.renewalStands(); f.wait(600_000 - step); f.pass(); f.renewalOver(); expect(f.gen()).toMatchObject({ state: 'active', proven: true });
      }],
      ['the Overlord goes live again', async (f: Installed, step: number) => { f.wait(step); f.s.db.exec('BEGIN'); restampOverlordGeneration(f.s.db, OVERLORD, 1, f.now(), true); f.s.db.exec('COMMIT'); }],
      ['the Overlord moves to a session with a live pass of its own', async (f: Installed, step: number) => {
        f.s.db.exec('UPDATE continuity_generations SET identity = sessionId'); f.wait(step);
        f.s.db.exec('BEGIN'); expect(restampOverlordGeneration(f.s.db, OVERLORD, 2, f.now(), true).changed).toBe(true); f.s.db.exec('COMMIT');
      }],
      ['a lost row', async (f: Installed, step: number) => { f.s.db.exec('DELETE FROM overlord_live_check'); f.wait(step); }],
      ['a word this build does not know', async (f: Installed, step: number) => { f.s.db.exec("UPDATE overlord_live_check SET state = 'waived'"); f.wait(step); }],
      // The new debt is written over the lost row before any pass has seen that it was lost.
      ['a lost row, then a start reported before anything read it', async (f: Installed, step: number) => { f.s.db.exec('DELETE FROM overlord_live_check'); f.wait(step); f.report('startup'); }],
      ['a word this build does not know, then a start', async (f: Installed, step: number) => { f.s.db.exec("UPDATE overlord_live_check SET state = 'waived'"); f.wait(step); f.report('resume'); }],
      // Two debts, the second one dated before the first.
      ['a start, and one more after the clock', async (f: Installed, step: number) => { f.report('startup', OVERLORD, 3_600_000); f.wait(step); f.report('clear', OVERLORD, 3_600_000); }],
    ] as const) {
      for (const step of [BACK, 0]) {
        const f = await verified(); await owe(f, step); const at = `${name}, ${step}`; names.push(at);
        expect(f.s.liveCheck().state, at).toBe('owed');
        read[at] = { seen: idle(f), again: await checked(f) };
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, { seen: CHAT, again: PAID }])));
  });

  it('a question left open as it began gives way to one over the next read, whatever kind it is and though its generation has failed since', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const how of ['a later check', 'a check after a compaction', 'a start check, never answered']) {
      for (const step of [BACK, 0]) {
        const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
        if (how !== 'a start check, never answered') { await f.readCard(false); expect(f.why()).toBe('nothing-fair'); }
        await f.readCard(true); const [open] = f.asked(); expect(open).toBeDefined();
        if (how === 'a check after a compaction') f.s.db.exec("UPDATE continuity_probes SET kind = 'compaction'");
        f.wait(step); f.report('startup', OVERLORD, 3_600_000); f.pass(2);
        expect(f.asked()[0]?.roundId).toBe(open!.roundId); // no new read of the card yet, so nothing new to ask from
        if (how === 'a start check, never answered') { f.wait(900_000 - step); f.pass(2); expect(f.gen()!.state).toBe('degraded'); }
        caughtUp(f); await f.readCard(true); const name = `${how}, ${step}`; names.push(name);
        read[name] = [f.asked().length > 0, f.asked()[0]?.roundId === open!.roundId, await f.answer(), f.s.liveCheck().state, f.gen()!.state];
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, [true, false, 'passed', 'passed', 'active']])));
  });

  it('a question left open is not taken from a session that owes nothing', async () => {
    const f = installation(':memory:'); f.designate(); f.begin(); await f.readCard(false); await f.readCard(true);
    const [open] = f.asked(); f.s.db.exec('UPDATE continuity_probes SET beforeDebt = 1');
    f.wait(60_000); await f.readCard(true);
    expect(f.asked()[0]?.roundId).toBe(open!.roundId);
    await f.close();
  });

  it('a change of the switch while the clock stands back leaves a check asked before it unpaid', async () => {
    for (const answered of [true, false]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      f.s.db.exec("CREATE TRIGGER stuck BEFORE UPDATE ON overlord_live_check BEGIN SELECT RAISE(ABORT, 'not now'); END");
      const before = f.asked()[0]!.roundId; if (answered) expect(await f.answer()).toBe('passed');
      f.wait(BACK); f.turn('shadow'); f.turn('live'); f.s.db.exec('DROP TRIGGER stuck');
      expect([idle(f), f.s.liveCheck().state]).toEqual([CHAT, 'owed']);
      expect(f.asked().map((q) => q.roundId)).not.toContain(before); // the change closed an open one, and another may stand in its place
      expect(await checked(f)).toEqual(PAID);
      await f.close();
    }
  });

  it('a pass whose recording failed is still offered again after the clock stepped back, and pays nothing once a new debt began', async () => {
    for (const renewed of [false, true]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      f.s.db.exec("CREATE TRIGGER stuck BEFORE UPDATE ON overlord_live_check WHEN NEW.state = 'passed' BEGIN SELECT RAISE(ABORT, 'not now'); END");
      expect(await f.answer()).toBe('passed'); f.pass(3); expect(f.level()).toBe('chat');
      f.wait(BACK); if (renewed) f.report('startup');
      f.s.db.exec('DROP TRIGGER stuck'); f.pass(3);
      expect([f.level(), f.asked().length]).toEqual([renewed ? 'chat' : 'full', 0]);
      await f.close();
    }
  });

  it('is paid by a check asked after it, though the clock stepped back since it began', async () => {
    const f = await verified(); f.wait(600_000); f.s.db.exec('DELETE FROM overlord_live_check'); f.pass(); const { at } = f.s.liveCheck();
    f.wait(-300_000); await f.readCard(true); expect(f.asked().length).toBeGreaterThan(0); expect(f.now()).toBeLessThan(at);
    expect([f.level(), await f.answer(), f.level()]).toEqual(['chat', 'passed', 'full']);
    await f.close();
  });
});

describe('what begins the debt, and what does not', () => {
  it('a renewal that stops before the old conversation ends begins none, and one that ended it does', async () => {
    const read: Record<string, unknown> = {};
    for (const stopped of ['refused', 'refused for good', 'switched off', 'its work never settled', 'ended'] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      expect(f.s.liveCheck().state).toBe('passed');
      f.renewalDue(stopped === 'ended' ? { kind: 'started' } : { kind: 'refused', reason: 'busy' });
      if (stopped === 'refused' || stopped === 'refused for good' || stopped === 'ended') { f.pass(); await f.act(stopped === 'refused for good'); }
      if (stopped === 'its work never settled') { f.renewalOver(); f.wait(24 * 3_600_000); }
      f.renewalOver();
      if (stopped === 'switched off') f.turn('shadow');
      f.pass(2);
      read[stopped] = f.s.liveCheck().state;
      await f.close();
    }
    expect(read).toEqual({ refused: 'passed', 'refused for good': 'passed', 'switched off': 'passed', 'its work never settled': 'passed', ended: 'owed' });
  });

  it('begins with the report of a start that opens a new conversation of the Overlord while renewal is live, before anything reads it', async () => {
    const read: Record<string, unknown> = {};
    for (const [name, source, from, to] of [
      ['started', 'startup', OVERLORD, 'live'], ['cleared', 'clear', OVERLORD, 'live'], ['resumed', 'resume', OVERLORD, 'live'],
      // A compaction keeps the conversation, and a fork is another one.
      ['compacted', 'compact', OVERLORD, 'live'], ['forked', 'fork', OVERLORD, 'live'],
      ['another session', 'startup', COORDINATOR, 'live'], ['while renewal is off', 'startup', OVERLORD, 'shadow'],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      if (to === 'shadow') f.turn('shadow');
      expect(f.s.liveCheck().state).toBe('passed');
      f.report(source, from);
      read[name] = f.s.liveCheck().state;
      await f.close();
    }
    expect(read).toEqual({ started: 'owed', cleared: 'owed', resumed: 'owed', compacted: 'passed', forked: 'passed', 'another session': 'passed',
      'while renewal is off': 'passed' });
  });

  it('does not begin again with a report the hook sends a second time', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    const { reportId, uuid } = f.s.db.prepare('SELECT reportId, uuid FROM continuity_starts ORDER BY id DESC LIMIT 1').get() as { reportId: string; uuid: string };
    expect(f.s.insertStart({ sessionId: OVERLORD, reportId, uuid, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: f.now(), receivedAt: f.now() }))
      .toMatchObject({ ok: true, fresh: false });
    expect([f.s.liveCheck().state, f.level()]).toEqual(['passed', 'full']); f.pass(2); expect(f.level()).toBe('full');
    await f.close();
  });

  it('begins when a session becomes the Overlord while renewal is live, and where the switch cannot be read', () => {
    const read: Record<string, unknown> = {};
    for (const [name, edit] of [['off', ''], ['live', "UPDATE lane_arm_settings SET choice = 'live' WHERE lane = 'continuity'"],
      ['a word this build does not know, which renews nobody', "UPDATE lane_arm_settings SET choice = 'sometimes' WHERE lane = 'continuity'"],
      ['unread', 'ALTER TABLE lane_arm_settings RENAME TO lane_arm_lost']] as const) {
      const f = installation(':memory:');
      if (edit !== '') f.s.db.exec(edit);
      f.designate(); const bound = f.s.liveCheck().state; // no start of it was read yet, so only the go-live can say it
      f.s.db.exec("UPDATE overlord_live_check SET state = 'none'"); f.report('startup');
      read[name] = [bound, f.s.liveCheck().state];
      void f.close();
    }
    expect(read).toEqual({ off: ['none', 'none'], live: ['owed', 'owed'],
      'a word this build does not know, which renews nobody': ['none', 'none'], unread: ['owed', 'owed'] });
  });

  it('begins for a start that was reported or designated while renewal was off, once it is a live one', () => {
    const none = (f: ReturnType<typeof installation>): void => f.s.db.exec("UPDATE overlord_live_check SET state = 'none'");
    // Reported in a rehearsal, and renewal is on by the time the lane reads it: its walk is live.
    const late = installation(':memory:'); late.designate(); late.report('startup'); late.turn('live'); expect(late.s.liveCheck().state).toBe('none');
    late.pass(); expect(late.gen()?.walk).toBe('live'); expect(late.s.liveCheck().state).toBe('owed'); void late.close();
    // Started live while its designation was pending, and renewal is off as it goes live: the walk says what the start was.
    const bound = installation(':memory:');
    bound.designate(() => { bound.turn('live'); bound.begin(); expect(bound.gen()?.walk).toBe('live'); bound.turn('shadow'); none(bound); });
    expect(bound.s.liveCheck().state).toBe('owed'); void bound.close();
  });

  it('a change of the switch closes the open start question as not measured, and leaves one after a compaction to be answered', async () => {
    for (const kind of ['start', 'compaction'] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      if (kind === 'compaction') f.s.db.exec("UPDATE continuity_probes SET kind = 'compaction'");
      const open = f.asked().length; expect(open).toBeGreaterThan(0);
      f.turn('shadow');
      expect(f.asked().length, kind).toBe(kind === 'start' ? 0 : open);
      const rows = f.s.db.prepare('SELECT DISTINCT answer, grade, switchChanged FROM continuity_probes').all();
      expect(rows, kind).toEqual([{ answer: null, grade: kind === 'start' ? 'unmeasured' : null, switchChanged: 1 }]);
      await f.close();
    }
  });

  it('a start check answered right with no record that it was asked live leaves a session under live renewal not verified for that reason', async () => {
    const read: Record<string, unknown> = {};
    for (const id of [OVERLORD, COORDINATOR]) for (const recorded of [true, false]) {
      const f = installation(':memory:', id); f.designate();
      if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
      f.turn('live'); f.begin(); await f.readCard(true); expect(f.asked().length).toBeGreaterThan(0);
      if (!recorded) f.s.db.exec('UPDATE continuity_probes SET askedLive = 0');
      expect(await f.answer()).toBe('passed'); read[`${id}, ${recorded}`] = [f.gen()!.state, f.gen()!.proven, f.why()];
      await f.close();
    }
    expect(read).toEqual(Object.fromEntries([OVERLORD, COORDINATOR].flatMap((id) => [[`${id}, true`, ['active', true, null]], [`${id}, false`, ['active', false, 'no-live-check']]])));
  });

  it('turning renewal on verifies no session whose rehearsal was not measured', async () => {
    const f = installation(':memory:', COORDINATOR); f.designate();
    for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    f.begin(); await f.readCard(false); expect(f.why()).toBe('nothing-fair');
    f.turn('live'); f.pass(2);
    expect(f.gen()).toMatchObject({ state: 'active', proven: false }); expect(f.why()).toBe('nothing-fair');
    await f.close();
  });

  it('a rehearsed renewal leaves a session that is not verified so, with its reason, however the rehearsal ends', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const id of [COORDINATOR, OVERLORD]) {
      for (const why of ['nothing-fair', 'no-record'] as const) {
        for (const end of ['its time runs out', 'renewal goes on in the middle of it', 'two of them, one after the other'] as const) {
          const f = installation(':memory:', id); f.designate();
          if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
          f.turn('live'); f.begin();
          await f.readCard(why === 'no-record', () => { if (why === 'no-record') f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL'); });
          expect(f.why()).toBe(why); f.turn('shadow'); f.pass();
          const walk = (): void => {
            f.renewalStands(); for (let i = 0; i < 10 && f.gen()!.walk === null; i += 1) f.pass();
            expect(f.gen()).toMatchObject({ walk: 'shadow', shadowState: 'draining', state: 'active' }); f.renewalOver();
          };
          for (let i = end === 'two of them, one after the other' ? 2 : 1; i > 0; i -= 1) {
            walk(); if (end === 'renewal goes on in the middle of it') break;
            for (let j = 0; j < 20 && f.gen()!.walk !== null; j += 1) { f.wait(3_600_000); f.pass(); }
            expect(f.gen()!.walk).toBeNull();
          }
          const rested = [f.gen()!.proven, f.why()];
          f.turn('live'); f.pass(2);
          const on = [f.gen()!.state, f.gen()!.proven, f.why(), f.asked().length];
          f.wait(60_000); await f.readCard(true); const asked = f.asked().length > 0; const said = await f.answer();
          const name = `${id === OVERLORD ? 'the Overlord' : 'a coordinator'}, ${why}, ${end}`; names.push(name);
          read[name] = { rested, on, later: [asked, said, f.gen()!.proven, f.why()], level: id === OVERLORD ? f.level() : 'none' };
          await f.close();
        }
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => { const why = n.includes('nothing-fair') ? 'nothing-fair' : 'no-record';
      return [n, { rested: [false, why], on: ['active', false, why, 0], later: [true, 'passed', true, null], level: n.startsWith('the Overlord') ? 'full' : 'none' }]; })));
  });

  it('a live renewal that fails still drops the reason: the failure is what stands', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(false); expect(f.gen()!.notVerified).toBe('nothing-fair');
    f.renewalDue({ kind: 'wake-failed' }); f.pass(); f.renewalOver(); await f.act(); expect(f.calls()).toBe(1);
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false, notVerified: null });
    await f.close();
  });

  it('a later check that passes in a rehearsal still verifies a coordinator, and drops the reason', async () => {
    const f = installation(':memory:', COORDINATOR); f.designate();
    for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    f.begin(); await f.readCard(false); expect(f.why()).toBe('nothing-fair');
    await f.readCard(true); expect(await f.answer()).toBe('passed');
    expect([f.gen()!.proven, f.why()]).toEqual([true, null]);
    await f.close();
  });

  it('a start check that was not measured after a wrong answer is said to fail its renewal, not to leave it unverified', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    expect(await f.answer('no such answer')).toBe('failed');
    await f.readCard(true, () => { f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL'); });
    expect(f.gen()!.state).toBe('degraded');
    const said = f.logs.filter((l) => l.includes('was not measured'));
    expect(said).toEqual([expect.stringContaining('no-record')]); expect(said[0]).toContain('its renewal fails'); expect(said[0]).not.toContain('not verified');
    await f.close();
  });

  it('a check that was not measured after a wrong answer gives the operator its reason in plain words', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    expect(await f.answer('no such answer')).toBe('failed');
    await f.readCard(true, () => { f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL'); });
    expect([f.gen()!.state, f.degraded]).toEqual(['degraded', ['it answered its first check wrongly, and its second check could not be measured']]);
    await f.close();
  });

  it('a question keeps whether renewal was live as it was asked', async () => {
    const read: unknown[] = [];
    for (const to of ['live', 'shadow'] as const) {
      const f = installation(':memory:'); f.designate(); if (to === 'live') f.turn('live');
      f.begin(); await f.readCard(true); read.push(f.s.db.prepare('SELECT DISTINCT askedLive FROM continuity_probes').all());
      await f.close();
    }
    expect(read).toEqual([[{ askedLive: 1 }], [{ askedLive: 0 }]]);
  });

  it('is the Overlord\'s alone: a coordinator\'s renewal that ended its old conversation begins none', async () => {
    const f = installation(':memory:', COORDINATOR); f.designate(); for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    f.renewalDue({ kind: 'started' }); f.pass(); await f.act();
    expect(f.gen()?.hostEnded).toBe(true); expect(f.s.liveCheck().state).toBe('none');
    await f.close();
  });

  it('the same word written again is no change of the switch: a question asked before it still counts', async () => {
    const levels: string[] = [];
    for (const press of ['live', 'shadow'] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      f.turn(press); if (press === 'shadow') f.turn('live');
      const verdict = await f.answer(); levels.push(`${verdict} ${f.level()}`); await f.close();
    }
    expect(levels).toEqual(['passed full', 'none chat']);
  });
});

describe('the two route writes before the Overlord\'s restart (#6002)', () => {
  type Made = ReturnType<typeof installation>;
  /** A proven Overlord whose live restart is planned and not yet taken. */
  const restartPlanned = async (file = ':memory:'): Promise<Made> => {
    const f = installation(file); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    f.renewalDue({ kind: 'started' }); f.pass(); f.renewalOver(); expect(f.planned().map((p) => p.act)).toContainEqual({ kind: 'renew', try: 1 });
    return f;
  };
  const words = (f: Made): (string | null)[] => (f.s.db.prepare('SELECT answer FROM continuity_renew_calls ORDER BY try').all() as { answer: string | null }[]).map((c) => c.answer);
  const SET = /^route --session overlord-quiet-otter .*poolset=/; const CLASS = /^route --session overlord-quiet-otter .*class=opus/;
  const other = { kind: 'measured', uuid: '99999999-1111-4111-8111-111111111111' } as const;
  /** What changes, and what the held try leaves: the answers on its claims, and whether the next pass plans the same try again. */
  const CHANGES: [string, (f: Made) => { reg?: () => RegistryUuidRead } | void, (string | null)[], boolean][] = [
    ['renewal goes to Shadow', (f) => { f.turn('shadow'); }, [], false],
    ['renewal goes to Shadow and Live again', (f) => { f.turn('shadow'); f.turn('live'); }, [], false],
    ['the switch cannot be read', (f) => { f.s.db.exec('ALTER TABLE lane_arm_settings RENAME TO lost'); }, [], false],
    ['the switch\'s changes cannot be read', (f) => { f.s.db.exec('ALTER TABLE renewal_scope_changes RENAME TO lost'); }, [], false],
    ['a different startup is recorded', (f) => { f.s.insertStart({ sessionId: OVERLORD, reportId: 'report-other', uuid: other.uuid, source: 'startup', model: null, rowIncarnation: 'inc-1', reportedAt: f.now(), receivedAt: f.now() }); }, [], false],
    ['a cleared conversation is recorded', (f) => { f.s.insertStart({ sessionId: OVERLORD, reportId: 'report-other', uuid: other.uuid, source: 'clear', model: null, rowIncarnation: 'inc-1', reportedAt: f.now(), receivedAt: f.now() }); }, [], false],
    ['the starts cannot be read', (f) => { f.s.db.exec('ALTER TABLE continuity_starts RENAME TO lost'); }, [], false],
    ['the generation moves on', (f) => { f.s.db.exec("UPDATE continuity_generations SET attempts = attempts + 1 WHERE state = 'clearing'"); }, [], false],
    ['the registry names another conversation', () => ({ reg: () => other }), [], true],
    ['the registry has no row', () => ({ reg: () => ({ kind: 'absent' }) }), [], true],
    ['the registry cannot be read', () => ({ reg: () => ({ kind: 'unmeasured', detail: 'x' }) }), [], true],
  ];
  it.each(CHANGES)('neither goes out, and no restart, when between the plan and the act %s', async (_name, change, answers, again) => {
    const f = await restartPlanned(); const o = change(f) ?? {};
    expect(await f.actThroughPort(o)).toEqual([]); expect(f.calls()).toBe(0); expect(words(f)).toEqual(answers);
    if (again) { f.pass(); expect(f.planned().map((p) => p.act)).toContainEqual({ kind: 'renew', try: 1 }); expect(await f.actThroughPort()).toHaveLength(2); expect(f.calls()).toBe(1); }
    await f.close();
  });
  it('a fresh conversation that is recorded already is told as that, and not as one to wait for', async () => {
    const f = await restartPlanned(); CHANGES.find(([n]) => n === 'a different startup is recorded')![1](f); f.logs.length = 0;
    await f.actThroughPort(); expect(f.logs.filter((l) => l.includes('try 1 not made: '))).toHaveLength(1); expect(f.logs.join('\n')).not.toContain('try 1 waits');
    await f.close();
  });
  it('a try held because renewal was switched off and on is never made under the new switch', async () => {
    const f = await restartPlanned(); f.turn('shadow'); f.turn('live'); await f.actThroughPort();
    for (let i = 0; i < 3; i += 1) { f.pass(); expect(f.planned().filter((p) => p.act.kind === 'renew')).toEqual([]); expect(await f.actThroughPort()).toEqual([]); }
    expect([f.calls(), f.level(), f.s.liveCheck().state]).toEqual([0, 'full', 'passed']);
    await f.close();
  });
  const rows = (f: Made): unknown[] => f.s.db.prepare('SELECT * FROM continuity_renew_calls ORDER BY try').all();
  const word = { gone: { kind: 'absent' }, unread: { kind: 'unmeasured', detail: 'x' } } as const;
  // A database of its own on disk, which a new process opens again: what this one remembered is gone with it.
  const heldOnDisk = async (how: keyof typeof word): Promise<{ f: Made; again: () => Promise<Made> }> => {
    const file = path.join(mkTmp('ccrc-began-under-'), 'coord.db'); const f = await restartPlanned(file);
    expect(await f.actThroughPort({ reg: () => word[how] })).toEqual([]); expect(rows(f)).toEqual([]);
    return { f, again: async () => { const at = f.now(); await f.close(); return installation(file, OVERLORD, at); } };
  };
  it.each((['gone', 'unread'] as const).flatMap((how) => [[how, 'this process'], [how, 'a new process']] as const))('the registry %s, then renewal off and on: %s writes nothing and restarts nothing, and nor does a later pass', async (how, by) => {
    const { f, again } = await heldOnDisk(how); f.turn('shadow'); f.turn('live'); const g = by === 'this process' ? f : await again(); const own = g.uuid();
    for (let i = 0; i < 3; i += 1) { g.pass(); expect(await g.actThroughPort({ reg: () => ({ kind: 'measured', uuid: own }) })).toEqual([]); if (i === 1) { g.turn('shadow'); g.turn('live'); } }
    expect([g.calls(), rows(g)]).toEqual([0, []]); await g.close();
  });
  it('control: the registry gone and then back, with renewal on all the time: both writes and one restart, by a new process too', async () => {
    for (const fresh of [false, true]) {
      const { f, again } = await heldOnDisk('gone'); const g = fresh ? await again() : f;
      g.pass(); expect(await g.actThroughPort()).toHaveLength(2); expect(g.calls()).toBe(1); await g.close();
    }
  });
  it('a switch changed between the two writes: no class, no restart, and nothing more on a later pass', async () => {
    const f = await restartPlanned(); expect(await f.actThroughPort({ onWrite: () => { f.turn('shadow'); f.turn('live'); } })).toHaveLength(1);
    for (let i = 0; i < 3; i += 1) { f.pass(); expect(await f.actThroughPort()).toEqual([]); }
    expect([f.calls(), rows(f)]).toEqual([0, []]); await f.close();
  });
  it.each([['this process', false], ['a new process', true]] as const)('a store that refuses the claim as renewal goes off and on makes nothing good later, in %s', async (_n, fresh) => {
    const file = path.join(mkTmp('ccrc-began-under-'), 'coord.db'); const f = await restartPlanned(file);
    f.s.db.exec("CREATE TEMP TRIGGER no_claim BEFORE INSERT ON main.continuity_renew_calls BEGIN SELECT RAISE(ABORT, 'disk'); END");
    f.turn('shadow'); f.turn('live'); expect(await f.actThroughPort()).toEqual([]); f.s.db.exec('DROP TRIGGER no_claim');
    let g = f; if (fresh) { const at = f.now(); await f.close(); g = installation(file, OVERLORD, at); }
    for (let i = 0; i < 2; i += 1) { g.pass(); expect(await g.actThroughPort()).toEqual([]); }
    expect([g.calls(), rows(g)]).toEqual([0, []]); await g.close();
  });
  it('control: a store that refuses the claim once with nothing switched is a failure, and the restart is made on the next pass', async () => {
    const f = await restartPlanned(); f.s.db.exec("CREATE TEMP TRIGGER no_claim BEFORE INSERT ON main.continuity_renew_calls BEGIN SELECT RAISE(ABORT, 'disk'); END");
    await f.actThroughPort(); expect([f.calls(), rows(f)]).toEqual([0, []]); expect(f.logs.join('\n')).toContain('its claim could not be written');
    f.s.db.exec('DROP TRIGGER no_claim'); f.pass(); await f.actThroughPort(); expect([f.calls(), words(f)]).toEqual([1, ['started']]); await f.close();
  });
  it('a claim that stands unanswered is another try\'s: a switch that changed leaves it as it is, and nothing goes out', async () => {
    const f = await restartPlanned(); const g = f.gen()!; expect(f.s.claimRenewCall({ generationId: g.id, episode: g.enteredAt, try: 1 }, f.now())).toEqual({ ok: true, claimed: true });
    const before = rows(f); f.turn('shadow'); f.turn('live'); expect(await f.actThroughPort()).toEqual([]); expect([f.calls(), rows(f)]).toEqual([0, before]);
    f.pass(); expect(await f.actThroughPort()).toEqual([]); expect([f.calls(), rows(f), words(f)]).toEqual([0, before, [null]]); await f.close();
  });
  it.each(CHANGES)('the class does not go out, and no restart, when while the set is written %s', async (_name, change, answers) => {
    const f = await restartPlanned(); let o: { reg?: () => RegistryUuidRead } = {}; const own = f.uuid();
    const sent = await f.actThroughPort({ reg: () => o.reg?.() ?? { kind: 'measured', uuid: own }, onWrite: () => { o = change(f) ?? {}; } });
    expect(sent).toHaveLength(1); expect(sent[0]).toMatch(SET); expect(f.calls()).toBe(0); expect(words(f)).toEqual(answers);
    await f.close();
  });
  it('control: nothing changed, and the set, the class and one restart go out', async () => {
    const f = await restartPlanned(); const sent = await f.actThroughPort();
    expect(sent).toHaveLength(2); expect(sent[0]).toMatch(SET); expect(sent[1]).toMatch(CLASS); expect([f.calls(), words(f)]).toEqual([1, ['started']]);
    await f.close();
  });
  it('control: what renewal owns is still cleaned up after it is switched off', async () => {
    const f = await restartPlanned(); f.turn('shadow'); expect(await f.actThroughPort()).toEqual([]);
    expect(await f.port().drain([OVERLORD])).toEqual({ stopped: [OVERLORD], owed: [] });
    expect(f.sent.map((l) => l.split(' ')[0])).toEqual(['keep-awake', 'route', 'route']); expect(f.sent[1]).toMatch(/poolset=( |$)/);
    await f.close();
  });
});

describe('renewal switched off, or the Overlord retired, while a renewal\'s call may have ended the old conversation', () => {
  type Made = ReturnType<typeof installation>;
  /** An Overlord whose live check passed, its live renewal in `clearing` with the renew call planned and not yet made. */
  const clearing = async (file = ':memory:', id = OVERLORD): Promise<Made> => {
    const f = installation(file, id); f.designate();
    if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    if (id === OVERLORD) expect([f.level(), f.s.liveCheck().state]).toEqual(['full', 'passed']);
    f.renewalDue({ kind: 'started' }); f.pass(); f.renewalOver();
    expect(f.gen()).toMatchObject({ state: 'clearing', walk: 'live', hostEnded: false });
    return f;
  };
  /** The level at once, over `n` passes, and what is stored at the end. */
  const seen = (f: Made, n = 3): unknown[] => { const l = [f.level()]; for (let i = 0; i < n; i += 1) { f.pass(); l.push(f.level()); } return [...l, f.s.liveCheck().state]; };
  const CHAT = ['chat', 'chat', 'chat', 'chat', 'owed']; const FULL = ['full', 'full', 'full', 'full', 'passed'];
  const unfed = (f: Made): void => f.s.db.exec("CREATE TRIGGER unfed BEFORE UPDATE ON continuity_generations BEGIN SELECT RAISE(ABORT, 'not now'); END");
  /** The claim of the renewal's current try, stored with no answer and no call behind it. */
  const claimed = (f: Made): void => { const g = f.gen()!; expect(f.s.claimRenewCall({ generationId: g.id, episode: g.enteredAt, try: g.attempts }, f.now())).toEqual({ ok: true, claimed: true }); };
  const lost = 'ALTER TABLE continuity_renew_calls RENAME TO calls_lost';
  const answers = (f: Made): unknown[] => (f.s.db.prepare('SELECT answer FROM continuity_renew_calls ORDER BY try').all() as { answer: unknown }[]).map((r) => r.answer);

  for (const order of ['before the switch-off', 'after it and its passes', 'after it, before any pass'] as const) {
    it(`a call never answered, the server restarted: Chat from the switch-off on, with the new start ${order}`, async () => {
      const file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
      const before = await clearing(file); await before.send(); expect(answers(before)).toEqual([null]); await before.close();
      const f = installation(file); expect(answers(f)).toEqual([null]);
      // The first reading of the store opened again, renewal still live and no pass run yet.
      expect([f.level(), f.s.renewalSwitch(), f.s.liveCheck().state]).toEqual(['chat', 'live', 'passed']);
      if (order === 'before the switch-off') f.begin();
      f.turn('shadow'); const off = f.level();
      if (order !== 'after it, before any pass') expect(seen(f)).toEqual(CHAT);
      if (order !== 'before the switch-off') f.begin();
      expect([off, ...seen(f)]).toEqual(['chat', ...CHAT]);
      await f.close();
    });
  }

  it('an answer that the conversation ended, written and never fed: Chat from the switch-off on, and through the new start', async () => {
    const f = await clearing(); unfed(f); await f.act(); f.s.db.exec('DROP TRIGGER unfed');
    expect([answers(f), f.gen()!.state, f.gen()!.hostEnded, f.level()]).toEqual([['started'], 'clearing', false, 'chat']);
    f.turn('shadow'); expect(seen(f)).toEqual(CHAT); f.begin(); expect(seen(f)).toEqual(CHAT);
    await f.close();
  });

  it('an answer that does not say whether the conversation ended, written and never fed: Chat from the switch-off on', async () => {
    const read: Record<string, unknown> = {};
    for (const say of [{ kind: 'unproven', detail: 'd' }, { kind: 'unreachable', detail: 'd' }, { kind: 'wake-unrestored', detail: 'd' }] as const) {
      const f = await clearing(); unfed(f); const answer = await f.send(); await answer(say as RenewResult); f.s.db.exec('DROP TRIGGER unfed');
      expect([answers(f), f.gen()!.state, f.s.liveCheck().state]).toEqual([[say.kind], 'clearing', 'passed']);
      f.turn('shadow'); read[say.kind] = seen(f);
      await f.close();
    }
    expect(read).toEqual({ unproven: CHAT, unreachable: CHAT, 'wake-unrestored': CHAT });
  });

  it('calls that cannot be read at the switch-off, or a row of them that does not read: Chat, from the switch-off on', async () => {
    for (const [name, edit] of [['the table', lost], ['a row', "INSERT INTO continuity_renew_calls (generationId, episode, try, at, answer) SELECT id, enteredAt, 1, 1, x'00' FROM continuity_generations WHERE state = 'clearing'"],
      ['a word this build does not know', "INSERT INTO continuity_renew_calls (generationId, episode, try, at, answer) SELECT id, enteredAt, 1, 1, 'host-failed' FROM continuity_generations WHERE state = 'clearing'"]] as const) {
      const f = await clearing(); f.s.db.exec(edit);
      f.turn('shadow'); expect(seen(f), name).toEqual(CHAT);
      await f.close();
    }
  });

  it('every call of the renewal is asked about, in whichever order they answered: one that may have ended it is enough', async () => {
    const read: Record<string, unknown> = {};
    for (const [first, second] of [['refused', null], [null, 'refused'], ['refused', 'started'], ['refused', 'refused']] as const) {
      const f = await clearing();
      const put = f.s.db.prepare("INSERT INTO continuity_renew_calls (generationId, episode, try, at, answer) SELECT id, enteredAt, ?, 1, ? FROM continuity_generations WHERE state = 'clearing'");
      put.run(1, first); put.run(2, second);
      f.turn('shadow'); read[`${first}, ${second}`] = seen(f);
      await f.close();
    }
    expect(read).toEqual({ 'refused, null': CHAT, 'null, refused': CHAT, 'refused, started': CHAT, 'refused, refused': FULL });
  });

  it('a switch row that is gone or holds no word, written live again in the middle of a check, is a change: the question asked before it pays nothing', async () => {
    const levels: string[] = [];
    for (const row of ["DELETE FROM lane_arm_settings WHERE lane = 'continuity'", "UPDATE lane_arm_settings SET choice = x'00' WHERE lane = 'continuity'", ''] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(f.asked().length).toBeGreaterThan(0);
      if (row !== '') f.s.db.exec(row);
      f.turn('live'); const verdict = await f.answer(); levels.push(`${verdict} ${f.level()}`); await f.close();
    }
    expect(levels).toEqual(['none chat', 'none chat', 'passed full']); // the control: the row reads, and the same word is no change
  });

  it('a rehearsed step begins no debt, whatever it says of the old conversation', async () => {
    const f = installation(':memory:'); f.designate(); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    f.renewalStands(); f.pass(); f.renewalOver();
    const g = f.gen()!; expect(g.walk).toBe('shadow'); const before = f.s.liveCheck().state;
    expect(f.s.stepGeneration(g.id, genExpectOf(g), { ...genViewOf(g, false), state: 'clearing', tries: 1, hostEnded: true }, false, f.now(), null, undefined, 'begins')).toEqual({ changed: true });
    expect([before, f.s.liveCheck().state, f.level()]).toEqual(['none', 'none', 'full']);
    await f.close();
  });

  it('another lane switched in the middle of such a call marks no question and begins no debt', async () => {
    const f = await clearing(); const answer = await f.send();
    f.s.setLaneArm(INVARIANTS_LANE, 'live', f.now()); f.s.setLaneArm(INVARIANTS_LANE, 'shadow', f.now());
    expect(f.s.liveCheck().state).toBe('passed');
    expect(f.s.db.prepare('SELECT count(*) AS n FROM continuity_probes WHERE switchChanged = 1 OR beforeDebt = 1').get()).toEqual({ n: 0 });
    await answer({ kind: 'refused', reason: 'busy' }); expect(seen(f)).toEqual(FULL);
    await f.close();
  });

  it('a call in flight and answered after the switch-off, with no restart: Chat from the switch-off on, whatever it answers and whenever', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const say of [{ kind: 'started' }, { kind: 'unreachable', detail: 'd' }, { kind: 'refused', reason: 'busy' }] as const) {
      for (const when of ['before the walk is ended', 'after it'] as const) {
        const f = await clearing(); const answer = await f.send();
        f.turn('shadow'); const off = [f.level()];
        if (when === 'after it') { f.pass(); off.push(f.level()); expect(f.gen()).toMatchObject({ state: 'active', walk: null }); }
        await answer(say); const name = `${say.kind}, ${when}`; names.push(name);
        expect(answers(f), name).toEqual([say.kind]);
        off.push(...seen(f) as string[]); f.begin(); off.push(...seen(f) as string[]);
        read[name] = [...new Set(off)];
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, ['chat', 'owed']])));
  });

  it('a later fair check that passes while renewal is live again brings back the level the operator chose, in the old conversation and in a new one', async () => {
    for (const fresh of [false, true]) {
      const f = await clearing(); await f.send(); f.turn('shadow'); f.pass(2); if (fresh) f.begin();
      // A rehearsed pass pays nothing. A new conversation has less than a minute to read its card.
      if (!fresh) f.wait(60_000);
      await f.readCard(true); expect([await f.answer(), f.level()]).toEqual(['passed', 'chat']);
      f.turn('live'); expect(seen(f)).toEqual(CHAT);
      f.wait(60_000); await f.readCard(true);
      expect([f.level(), await f.answer(), ...seen(f)]).toEqual(['chat', 'passed', ...FULL]);
      await f.close();
    }
  });

  it('owes nothing, and keeps the operator\'s level, where no call was claimed or its answer says that nothing was ended', async () => {
    const read: Record<string, unknown> = {};
    for (const say of [null, { kind: 'refused', reason: 'busy' }, { kind: 'capability-missing' }, { kind: 'kill-failed' }] as const) {
      const f = await clearing();
      if (say !== null) { unfed(f); const answer = await f.send(); await answer(say); f.s.db.exec('DROP TRIGGER unfed'); expect(f.gen()!.state).toBe('clearing'); }
      expect(answers(f)).toEqual(say === null ? [] : [say.kind]);
      f.turn('shadow'); const off = seen(f); f.begin(); read[say?.kind ?? 'no call'] = [off, seen(f)];
      await f.close();
    }
    expect(read).toEqual({ 'no call': [FULL, FULL], refused: [FULL, FULL], 'capability-missing': [FULL, FULL], 'kill-failed': [FULL, FULL] });
  });

  it('a call that stands claimed after the switch-off, before the walk is ended, is Chat at once and owed for as the walk ends; so are calls that do not read then', async () => {
    const f = await clearing(); f.turn('shadow'); expect([f.level(), f.s.liveCheck().state]).toEqual(['full', 'passed']); // no call yet
    // No call goes out now, so the claim is written as a server that died before the switch-off was seen would leave it.
    claimed(f); expect(seen(f)).toEqual(CHAT); expect(f.gen()).toMatchObject({ state: 'active', walk: null });
    await f.close();
    const h = await clearing(); h.turn('shadow'); claimed(h); h.begin(); expect(seen(h)).toEqual(CHAT); await h.close(); // and its new start came first
    const g = await clearing(); g.turn('shadow'); g.s.db.exec(lost); expect(seen(g)).toEqual(CHAT); expect(g.gen()!.state).toBe('active');
    await g.close();
  });

  it('while renewal is live, a call that is out is Chat until it answers: a definite refusal gives the level back and owes nothing, any other answer owes', async () => {
    const read: Record<string, unknown> = {};
    for (const say of [{ kind: 'refused', reason: 'busy' }, { kind: 'capability-missing' }, { kind: 'kill-failed' }, { kind: 'started' }, { kind: 'unreachable', detail: 'd' }] as const) {
      const f = await clearing(); const planned = f.level(); const answer = await f.send();
      const out = [f.level(), f.s.liveCheck().state]; await answer(say);
      read[say.kind] = [planned, out, seen(f)];
      await f.close();
    }
    const back = ['full', ['chat', 'passed'], FULL]; const gone = ['full', ['chat', 'passed'], CHAT];
    expect(read).toEqual({ refused: back, 'capability-missing': back, 'kill-failed': back, started: gone, unreachable: gone });
  });

  it('a call that stands claimed while its answer cannot be read, renewal live, is Chat', async () => {
    const f = await clearing(); await f.send(); f.s.db.exec(lost); expect([f.gen()!.state, f.level()]).toEqual(['clearing', 'chat']); await f.close();
  });

  it('no call goes out once renewal is off: one planned before the switch-off is answered as refused, nothing is owed and the walk ends on the next pass', async () => {
    for (const id of [OVERLORD, COORDINATOR]) {
      const f = await clearing(':memory:', id); f.turn('shadow'); await f.act();
      expect([f.calls(), answers(f), f.gen()!.state, f.gen()!.hostEnded], id).toEqual([0, ['refused'], 'clearing', false]);
      if (id === OVERLORD) expect(seen(f)).toEqual(FULL); else f.pass();
      expect(f.gen(), id).toMatchObject({ state: 'active', walk: null, proven: true, hostEnded: false }); expect(f.degraded).toEqual([]);
      await f.close();
    }
  });

  it('one held while it was only planned, and renewal switched on again before the next pass, goes back at its time limit and owes nothing', async () => {
    const f = await clearing(); f.turn('shadow'); await f.act(); f.turn('live');
    // Until the limit the walk stands, and no second call is planned for it.
    for (let i = 0; i < 3; i += 1) { f.pass(); expect(f.planned().filter((p) => p.act.kind === 'renew'), `pass ${i + 1}`).toEqual([]); await f.act(); }
    expect([f.calls(), answers(f), f.gen()!.state, f.level(), f.s.liveCheck().state]).toEqual([0, ['refused'], 'clearing', 'full', 'passed']);
    f.wait(3_600_000); f.pass();
    expect(f.gen()).toMatchObject({ state: 'active', walk: null, proven: true, hostEnded: false });
    expect([f.calls(), f.degraded, seen(f)]).toEqual([0, [], FULL]);
    await f.close();
  });

  it('one claimed before the switch-off does not go out either; the switch-off could not know that, so the check it owed stays owed', async () => {
    const f = await clearing(); await f.act(false, () => { expect(answers(f)).toEqual([null]); f.turn('shadow'); });
    expect([f.calls(), answers(f)]).toEqual([0, ['refused']]); expect(seen(f)).toEqual(CHAT); expect(f.gen()).toMatchObject({ state: 'active', walk: null });
    await f.close();
  });

  it('no call goes out while the switch cannot be read, and the renewal goes back as after a refusal', async () => {
    const f = await clearing(); f.s.db.exec('ALTER TABLE lane_arm_settings RENAME TO lane_arm_lost'); await f.act();
    expect([f.calls(), answers(f)]).toEqual([0, ['refused']]);
    f.s.db.exec('ALTER TABLE lane_arm_lost RENAME TO lane_arm_settings');
    expect(f.gen()).toMatchObject({ state: 'active', proven: true, hostEnded: false }); expect(seen(f)).toEqual(FULL);
    await f.close();
  });

  it('the time limit ends the walk the same way: an answer never fed, or a call claimed only past the limit, is Chat at once and owed for', async () => {
    const f = await clearing(); unfed(f); await f.act(); f.s.db.exec('DROP TRIGGER unfed'); f.wait(3_600_000);
    expect(seen(f)).toEqual(CHAT); expect(f.gen()!.state).toBe('active'); await f.close();
    const g = await clearing(); g.wait(3_600_000); await g.send();
    expect(seen(g)).toEqual(CHAT); expect(g.gen()!.state).toBe('active'); await g.close();
    // The control: no call was ever made.
    const h = await clearing(); h.wait(3_600_000); h.renewalOver(); h.pass(); expect([h.gen()!.state, h.level(), h.s.liveCheck().state]).toEqual(['active', 'full', 'passed']); await h.close();
  });

  it('the Overlord retired in the middle of such a call, and designated again with renewal off, keeps Chat', async () => {
    const read: Record<string, unknown> = {};
    for (const called of [true, false]) {
      const g = await clearing(); if (called) await g.send();
      g.retired(); g.turn('shadow'); g.designated(); read[called ? 'called' : 'not called'] = seen(g);
      await g.close();
    }
    expect(read).toEqual({ called: CHAT, 'not called': FULL });
  });

  it('renewal that goes on, or another session\'s generation that ends, begins no debt over a call in flight', async () => {
    const f = await clearing(); const answer = await f.send();
    f.s.db.exec("DELETE FROM lane_arm_settings WHERE lane = 'continuity'"); f.turn('live'); // the lost switch is written live again
    f.s.db.exec('BEGIN'); endOverlordGeneration(f.s.db, 'overlord-other', f.now()); f.s.db.exec('COMMIT'); // a pending body that failed
    expect(f.s.liveCheck().state).toBe('passed');
    await answer({ kind: 'refused', reason: 'busy' }); expect(seen(f)).toEqual(FULL);
    await f.close();
  });

  it('is the Overlord\'s alone, and another live state than `clearing` has no call to ask about', async () => {
    const f = await clearing(':memory:', COORDINATOR); await f.send(); f.turn('shadow'); f.pass(2); expect(f.s.liveCheck().state).toBe('none'); await f.close();
    const g = installation(':memory:'); g.designate(); g.turn('live'); g.begin(); await g.readCard(true); expect(await g.answer()).toBe('passed');
    g.renewalDue({ kind: 'started' }); g.renewalOver(); g.s.db.exec(lost); // draining, and the calls do not read
    g.turn('shadow'); expect(seen(g)).toEqual(FULL); await g.close();
  });
});

describe('what a card showed', () => {
  it('a fact its role does not draw is read and empty, one that did not read stays so, and a row stands while its section was kept', () => {
    const failed = { kind: 'unmeasured', why: 'the registry did not read' } as const;
    const note = (id: number) => ({ id, at: id, kind: 'thread' as const, key: 'k', keyFact: 'live' as const, waitsOn: 'w', next: 'n' });
    const run = { id: 41, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' as const };
    const facts = { sessionId: OVERLORD, role: 'overlord', roleWhy: 'w', at: 0, runs: { kind: 'read', value: [run] }, ledger: failed, claims: failed,
      intent: { kind: 'read', value: false }, itemsRaised: failed, mailOutstanding: failed, mailMore: false, notes: { kind: 'read', value: [note(1), note(2)] },
      checkpoint: { kind: 'read', value: null }, history: { kind: 'read', value: { verb: 'v', node: null } }, timers: { kind: 'read', value: [] } } as unknown as CardFacts;
    const none = { kind: 'read', value: [] };
    expect(shownFactsOf(facts, { card: 'overlord', kept: ['note:2', 'runs'] })).toMatchObject({ runs: none, claims: none, itemsRaised: none, ledger: none, mailOutstanding: none,
      notes: { kind: 'read', value: [note(2)] } });
    expect(shownFactsOf(facts, { card: 'coordinator', kept: ['note:1', 'runs'] })).toMatchObject({ runs: { kind: 'read', value: [run] }, claims: failed, itemsRaised: failed,
      mailOutstanding: failed, notes: { kind: 'read', value: [note(1)] } });
  });
});

describe('what ends the debt: the store decides, whatever it is offered', () => {
  it('a card read again between the answer that pays the debt and the pass that records it opens no further check', async () => {
    const reread = "INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at, shown) SELECT sessionId, uuid, snapshotId, hash, pages, at + 1000000, shown FROM continuity_card_reads ORDER BY id DESC LIMIT 1";
    const read: Record<string, unknown> = {};
    for (const spent of [false, true]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      f.s.db.exec('DELETE FROM overlord_live_check'); f.wait(60_000); await f.readCard(true); expect(f.gen()).toMatchObject({ state: 'active', proven: true });
      // The control: an answer that pays nothing, so the new read is asked about.
      const verdict = await f.answer(undefined, () => { f.s.db.exec(reread); if (spent) f.s.db.exec('UPDATE continuity_probes SET beforeDebt = 1'); });
      read[spent ? 'asked before the debt' : 'asked since'] = [verdict, f.level(), f.asked().length > 0];
      await f.close();
    }
    expect(read).toEqual({ 'asked since': ['passed', 'full', false], 'asked before the debt': ['passed', 'chat', true] });
  });

  it('takes only a start round of the running, verified Overlord, asked and passed in full while renewal is live and since the debt began', async () => {
    const read: Record<string, boolean> = {};
    const probes = 'UPDATE continuity_probes SET'; const generation = 'UPDATE continuity_generations SET';
    for (const [name, edit] of [
      ['as passed', ''],
      ['renewal is off now', "UPDATE lane_arm_settings SET choice = 'shadow' WHERE lane = 'continuity'"],
      ['a switch word this build does not know', "UPDATE lane_arm_settings SET choice = 'sometimes' WHERE lane = 'continuity'"],
      ['the switch does not read', 'ALTER TABLE lane_arm_settings RENAME TO lane_arm_lost'],
      ['asked in a rehearsal', `${probes} askedLive = 0`],
      ['the switch was changed since', `${probes} switchChanged = 1`],
      ['asked before the debt began', `${probes} beforeDebt = 1`],
      ['asked before the debt began, and dated after it', `${probes} beforeDebt = 1, askedAt = askedAt + 60000`],
      ['one question asked before the debt began', `${probes} beforeDebt = 1 WHERE qid = 'p1'`],
      ['asked after the debt began, and dated before it', 'UPDATE overlord_live_check SET at = (SELECT max(askedAt) + 60000 FROM continuity_probes)'],
      ['the record is lost', 'DELETE FROM overlord_live_check'],
      ['asked, and the debt began in the same millisecond', `UPDATE overlord_live_check SET at = (SELECT max(askedAt) FROM continuity_probes); ${probes} beforeDebt = 1`],
      ['the debt began, and it was asked in the same millisecond', 'UPDATE overlord_live_check SET at = (SELECT max(askedAt) FROM continuity_probes)'],
      ['made short by a failed read', `${probes} roundUnmeasured = 1`],
      ['one answer wrong', `${probes} grade = 'fail' WHERE qid = 'p1'`],
      ['one question open', `${probes} answeredAt = NULL WHERE qid = 'p1'`],
      ['a check after a compaction', `${probes} kind = 'compaction'`],
      ['another session', `${generation} identity = sessionId || '-b'`],
      ['not verified', `${generation} proven = 0`],
      ['verified in a rehearsal', `${generation} provenBy = 'rehearsal'`],
      ['verified, and no record says by which check', `${generation} provenBy = NULL`],
      ['not running', `${generation} state = 'degraded'`],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
      const [q] = f.asked(); expect(await f.answer()).toBe('passed'); expect(f.s.liveCheck().state).toBe('passed');
      f.s.db.exec("UPDATE overlord_live_check SET state = 'owed', generationId = NULL, at = 0");
      if (edit !== '') f.s.db.exec(edit);
      read[name] = f.s.recordLivePass(f.gen()!.id, q!.roundId, 1).changed;
      expect(f.s.liveCheck().state, name).toBe(read[name] ? 'passed' : 'owed');
      expect(f.s.recordLivePass(f.gen()!.id, 'r-unknown', 1).changed, name).toBe(false);
      await f.close();
    }
    expect(Object.keys(read).filter((k) => read[k])).toEqual(['as passed', 'asked after the debt began, and dated before it', 'the debt began, and it was asked in the same millisecond']);
  });
});

describe('whose check the record names', () => {
  /** A designated Overlord whose live start check passed, at the operator's full level. */
  const verified = async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true);
    expect(await f.answer()).toBe('passed'); expect([f.level(), f.s.liveCheck()]).toEqual(['full', expect.objectContaining({ state: 'passed', generationId: f.gen()!.id })]);
    return f;
  };

  it('a pass recorded for another generation leaves this one at Chat, read at once and before any pass of the lane', async () => {
    const other = 'UPDATE overlord_live_check SET generationId = generationId + 1';
    const edited = await verified(); edited.s.db.exec(other); expect(edited.level()).toBe('chat');
    // Its own pass still stands, asked live since any debt, so the lane records it again.
    edited.pass(3); expect(edited.level()).toBe('full'); await edited.close();
    // The control: the same record, and questions asked before a debt, which nothing can record again.
    const marked = await verified(); marked.s.db.exec(`${other}; UPDATE continuity_probes SET beforeDebt = 1`); expect(marked.level()).toBe('chat');
    marked.pass(3); expect(marked.level()).toBe('chat'); await marked.close();
  });

  it('a live pass of the conversation before, and a rehearsed one of its own, leave it at Chat once renewal is on again', async () => {
    const f = await verified(); const before = f.gen()!.id; f.turn('shadow'); f.pass();
    f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
    expect(f.gen()).toMatchObject({ state: 'active', proven: true }); expect(f.gen()!.id).not.toBe(before);
    expect([f.level(), f.s.liveCheck()]).toEqual(['full', expect.objectContaining({ state: 'passed', generationId: before })]); // only rehearsed, and renewal is off
    f.turn('live'); const on = [f.level()]; for (let i = 0; i < 3; i += 1) { f.pass(); on.push(f.level()); }
    expect(on).toEqual(Array(4).fill('chat'));
    await f.readCard(true); expect([f.level(), await f.answer(), f.level()]).toEqual(['chat', 'passed', 'full']);
    await f.close();
  });

  it('a generation that is not proven by a live check stays at Chat, though the record names it as passed', async () => {
    // No writer of this build leaves the two so. A database from before the origin was kept does (its live pass has no origin).
    for (const row of ['proven = 0', "provenBy = 'rehearsal'", 'provenBy = NULL', "provenBy = 'a-later-word'"]) {
      const f = await verified(); f.s.db.exec(`UPDATE continuity_generations SET ${row}`);
      expect(f.s.liveCheck(), row).toMatchObject({ state: 'passed', generationId: f.gen()!.id }); expect(f.level(), row).toBe('chat');
      await f.close();
    }
  });

  it('an open start question asked before its session began to run is not closed for another, and one asked since is', async () => {
    const read: Record<string, unknown> = {};
    for (const by of [-1, 0]) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(false); await f.readCard(true);
      const g = f.gen()!; const [q] = f.asked(); expect([g.state, q!.kind]).toEqual(['active', 'start']);
      f.s.db.prepare('UPDATE continuity_probes SET askedAt = ?').run(g.enteredAt + by);
      const w = f.s.openRound({ roundId: 'r-next', sessionId: OVERLORD, generationId: g.id, kind: 'start', snapshotId: null, depthTokens: null, modelClass: null, roundUnmeasured: false,
        askedAt: f.now(), supersedes: q!.roundId, askedLive: true, questions: [{ qid: 'p1', cls: q!.cls, question: 'another', choices: null, expected: 'x' }] });
      read[by] = [w, f.asked()[0]!.roundId === q!.roundId]; await f.close();
    }
    expect(read).toEqual({ '-1': [{ ok: false, kind: 'open' }, true], 0: [{ ok: true }, false] });
  });
});

describe('a session that is not verified', () => {
  it('is told of its later check by one mail, once the check has stood a lane period, and only while renewal is live', async () => {
    for (const [id, body] of [[OVERLORD, OVERLORD_SPOT_PROBE_BODY], [COORDINATOR, SPOT_PROBE_BODY]] as const) {
      for (const live of [true, false]) {
        const f = installation(':memory:', id); f.designate(); f.turn('live');
        if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, id);
        f.begin(); await f.readCard(false);
        expect(f.gen()).toMatchObject({ state: 'active', proven: false });
        expect(f.asked()).toEqual([]);
        if (!live) f.turn('shadow');
        await f.readCard(true);
        const round = f.asked()[0]?.roundId;
        expect(f.asked().map((q) => q.kind)).toContain('start');
        await f.act(); expect(f.mails).toEqual([]);
        f.wait(RENEWAL_LANE_PERIOD_MS);
        for (let i = 0; i < 3; i += 1) { f.pass(); await f.act(); }
        expect(f.planned().filter((p) => p.act.kind === 'start-probe').map((p) => p.act)).toEqual(live ? [{ kind: 'start-probe', roundId: round }] : []);
        expect(f.mails).toEqual(live ? [{ to: id, subject: SPOT_PROBE_SUBJECT, body }] : []);
        await f.close();
      }
    }
  });

  it('is first asked from the read that moved it on, though the same card was read again before the question', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
    await f.readCard(true, () => f.s.db.exec("UPDATE continuity_snapshots SET facts = '{' || facts")); // not readable yet, so nothing is asked
    expect(f.gen()?.state).toBe('probing'); expect(f.asked()).toEqual([]);
    f.s.db.exec("INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at, shown) SELECT sessionId, uuid, snapshotId, hash, pages, at + 60000, NULL FROM continuity_card_reads");
    f.wait(60_000); f.s.db.exec('UPDATE continuity_snapshots SET facts = substr(facts, 2)'); f.pass();
    expect(f.why()).toBe(null); expect(f.asked().length).toBeGreaterThan(0);
    await f.close();
  });

  it('is first asked from the first read of its card wherever the clock stepped to before it moved on, and never from a later one', async () => {
    const read: Record<string, unknown> = {}; const names: string[] = [];
    // The read that moved it on is marked by what it showed: one with no record is asked nothing, whatever a later read holds.
    const again = "INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at, shown) SELECT sessionId, uuid, snapshotId, hash, pages, at + 1, ";
    for (const step of [0, -1, -5_000]) {
      for (const [name, reread, shown] of [['read once', false, true], ['and read again', true, true], ['with no record, and read again with one', true, false]] as const) {
        const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
        await f.readCard(true, () => {
          f.wait(step - 1_000); // the pass that follows adds the second back
          if (!shown) f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL');
          f.s.db.exec("UPDATE continuity_snapshots SET facts = '{' || facts"); // not readable yet, so the step comes before the question
        });
        const { enteredAt } = f.gen()!; const { at } = f.s.db.prepare('SELECT at FROM continuity_card_reads').get() as { at: number };
        expect([f.gen()!.state, enteredAt - at], name).toEqual(['probing', step]);
        if (reread) f.s.db.exec(`${again}${shown ? 'NULL' : "'{\"card\":\"overlord\",\"kept\":[]}'"} FROM continuity_card_reads`);
        f.s.db.exec('UPDATE continuity_snapshots SET facts = substr(facts, 2)'); f.pass();
        const n = `${name}, ${step}`; names.push(n);
        read[n] = [f.asked().length > 0, f.why()];
        await f.close();
      }
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, n.startsWith('with no record') ? [false, 'no-record'] : [true, null]])));
  });

  it('is asked from the first of two reads of the same card made before it moved on, and asks the same question either way', async () => {
    const twice = (shown: string): string => 'INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at, shown) SELECT sessionId, uuid, snapshotId, hash, pages, at + 1, '
      + `${shown} FROM continuity_card_reads`;
    const read: Record<string, unknown> = {};
    for (const [name, sql] of [
      ['read once', ''], ['read twice', twice('shown')], ['the second with no record', twice('NULL')],
      ['the first with no record', `${twice('shown')}; UPDATE continuity_card_reads SET shown = NULL WHERE id = (SELECT min(id) FROM continuity_card_reads)`],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
      await f.readCard(true, () => { if (sql !== '') f.s.db.exec(sql); });
      read[name] = [f.gen()!.state, f.why(), f.level(), f.asked().map((q) => [q.cls, q.question, q.choices, q.expected])]; await f.close();
    }
    const [, , , questions] = read['read once'] as [string, null, string, unknown[]]; expect(questions.length).toBeGreaterThan(0);
    const asked = ['probing', null, 'chat', questions];
    // A first read with no record leaves the start check not measured. The second is then what the later check asks from, and until that is answered the session is not verified.
    expect(read).toEqual({ 'read once': asked, 'read twice': asked, 'the second with no record': asked, 'the first with no record': ['active', 'no-record', 'chat', questions] });
  });

  it('is asked from the read of its own card, not from an earlier one of another text or of other facts', async () => {
    const other = "INSERT INTO continuity_snapshots (id, sessionId, at, facts, hash, served) SELECT 'other', sessionId, at, facts, 'other', 0 FROM continuity_snapshots ORDER BY served DESC LIMIT 1";
    const own = 'UPDATE continuity_card_reads SET id = id + 10';
    for (const [name, snapshot, hash] of [['another text', 'snapshotId', "'other'"], ['other facts', "'other'", 'hash']] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
      await f.readCard(true, () => { f.s.db.exec(`${other}; ${own}; INSERT INTO continuity_card_reads (id, sessionId, uuid, snapshotId, hash, pages, at, shown) SELECT 1, sessionId, uuid, ${snapshot}, ${hash}, pages, at, NULL FROM continuity_card_reads`); });
      expect([f.gen()!.state, f.why(), f.asked().length > 0], name).toEqual(['probing', null, true]);
      await f.close();
    }
  });

  it('whose stored rows never read is not failed at the time limit: it is left not verified, whether they were first asked about before it or only then', async () => {
    const unread = `UPDATE continuity_snapshots SET facts = json_set(facts, '$.notes', json('{"kind":"unmeasured","why":"the notes did not read"}'))`;
    const read: Record<string, unknown> = {};
    for (const first of ['before the limit', 'only at the limit'] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
      // Facts that are no JSON are not composed from at all, so the first question over them waits until they are mended.
      await f.readCard(true, () => f.s.db.exec(first === 'before the limit' ? unread : "UPDATE continuity_snapshots SET facts = '{' || facts"));
      expect([f.gen()!.state, f.asked()]).toEqual(['probing', []]);
      f.wait(3_600_000);
      if (first === 'only at the limit') f.s.db.exec(`UPDATE continuity_snapshots SET facts = substr(facts, 2); ${unread}`);
      f.pass(); read[first] = [f.gen()!.state, f.why(), f.level(), f.degraded];
      await f.close();
    }
    const left = ['active', 'facts-unread', 'chat', []];
    expect(read).toEqual({ 'before the limit': left, 'only at the limit': left });
  });

  it('says once that no card read stands behind its first question, and waits', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
    await f.readCard(true, () => f.s.db.exec("UPDATE continuity_snapshots SET facts = '{' || facts")); expect(f.gen()!.state).toBe('probing');
    f.s.db.exec('DELETE FROM continuity_card_reads'); f.s.db.exec('UPDATE continuity_snapshots SET facts = substr(facts, 2)'); f.pass(4);
    expect([f.gen()!.state, f.asked().length, f.why()]).toEqual(['probing', 0, null]);
    expect(f.logs.filter((l) => l.includes('no card read'))).toEqual([expect.stringContaining('its time limit fails it')]);
    await f.close();
  });

  it('is asked on a new read of the very same card, when the read before it had no record', async () => {
    const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
    await f.readCard(true, () => f.s.db.exec('UPDATE continuity_card_reads SET shown = NULL')); f.pass(3);
    expect(f.why()).toBe('no-record'); expect(f.asked()).toEqual([]);
    await f.readCard(false);
    expect(f.s.db.prepare('SELECT count(DISTINCT hash) AS cards, count(*) AS reads FROM continuity_card_reads').get()).toEqual({ cards: 1, reads: 2 });
    expect(await f.answer()).toBe('passed'); expect(f.level()).toBe('full');
    await f.close();
  });

  it('failed, is asked again after an answer that cannot be judged where a live check is owed, and only there', async () => {
    const again: Record<string, boolean> = {};
    for (const id of [OVERLORD, COORDINATOR]) {
      const f = installation(':memory:', id); f.designate(); f.turn('live'); if (id === COORDINATOR) { for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR); }
      f.begin(); for (let i = 0; i < 2; i += 1) { await f.readCard(true); expect(await f.answer('wrong')).toBe('failed'); }
      expect(f.gen()?.state).toBe('degraded');
      await f.readCard(true); expect(await f.answer(SECRET_MASK)).toBe('unmeasured');
      await f.readCard(true); again[id] = f.asked().length > 0;
      await f.close();
    }
    expect(again).toEqual({ [OVERLORD]: true, [COORDINATOR]: false });
  });

  it('carries its reason to the fleet frame in the words this server sends, and drops it once a later check passes', async () => {
    const read: Record<string, string | null> = {};
    const start = async (spoil: string, fair: boolean) => {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
      await f.readCard(fair, () => { if (spoil !== '') f.s.db.exec(spoil); });
      return f;
    };
    const nothing = await start('', false); read['nothing-fair'] = nothing.why();
    await nothing.readCard(true); expect(await nothing.answer()).toBe('passed'); expect(nothing.why()).toBe(null); expect(nothing.level()).toBe('full'); await nothing.close();
    const none = await start('UPDATE continuity_card_reads SET shown = NULL', true); read['no-record'] = none.why(); await none.close();
    const masked = await start('', true); await masked.answer(SECRET_MASK); read['not-judged'] = masked.why(); await masked.close();
    const unread = await start("UPDATE continuity_snapshots SET facts = '{'", true); expect(unread.why()).toBe(null); unread.wait(3_600_000); unread.pass(2);
    read['facts-unread'] = unread.why(); await unread.close();
    const over = await start('', true); over.turn('shadow'); over.turn('live'); over.pass(2); read['switch-changed'] = over.why(); await over.close();
    // Checked in a rehearsal, and no word is stored: while renewal is live the frame still says it is not verified, and why.
    const rehearsed = installation(':memory:'); rehearsed.designate(); rehearsed.begin(); await rehearsed.readCard(true); expect(await rehearsed.answer()).toBe('passed');
    expect(rehearsed.why()).toBe(null); rehearsed.turn('live'); rehearsed.pass(2); expect(rehearsed.gen()?.notVerified).toBe(null); read['no-live-check'] = rehearsed.why();
    rehearsed.turn('shadow'); rehearsed.pass(2); expect(rehearsed.why()).toBe(null); await rehearsed.close();
    expect(read).toEqual(Object.fromEntries(NOT_VERIFIED_WORDS.map((w) => [w, w])));
    // The word the console was built to read first: a renamed one would show as an unknown reason.
    expect(NOT_VERIFIED_WORDS).toContain('nothing-fair');
  });
});

describe('who proved a generation, over a database from before it was kept (migration 196)', () => {
  const OWN = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN provenBy')) + 1;
  /** The database at `file` put back to the schema just before this record, its rows as they were. */
  const beforeTheRecord = (file: string): void => {
    const db = new DatabaseSync(file);
    for (const column of ['provenBy', 'notVerifiedBy', 'failedAt', 'promptWaitsSince', 'promptWrite', 'begunUnder']) db.exec(`ALTER TABLE continuity_generations DROP COLUMN ${column}`);
    for (const column of ['waitCause', 'waitAt']) db.exec(`ALTER TABLE continuity_renew_calls DROP COLUMN ${column}`);
    db.exec('ALTER TABLE overlord_live_check DROP COLUMN begunBy');
    db.exec(`PRAGMA user_version = ${OWN - 1}`); db.close();
  };
  /** What the operator and the fleet frame read, and the generation's own row. */
  const reads = (f: ReturnType<typeof installation>) => ({ level: f.level(), why: f.why(), check: f.s.liveCheck(),
    row: [f.gen()!.state, f.gen()!.proven, f.gen()!.notVerified, f.gen()!.enteredAt] });
  const NONE = { provenBy: null, notVerifiedBy: null, failedAt: null };

  for (const [name, switched, fair] of [
    ['renewal never turned on, its check passed', false, true], ['renewal never turned on, its check not measured', false, false],
    ['turned on and off again, its check passed', true, true], ['turned on and off again, its check not measured', true, false],
  ] as const) it(`every level, frame and mark reads as before with renewal off, and no origin is invented: ${name}`, async () => {
    expect(OWN).toBe(SLOT + 1);
    const file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
    const old = installation(file); old.designate(); if (switched) old.turn('live');
    old.begin(); await old.readCard(fair); if (fair) expect(await old.answer()).toBe('passed');
    if (switched) old.turn('shadow');
    old.pass(3); const before = reads(old); await old.close();
    beforeTheRecord(file);
    const f = installation(file); const first = reads(f); expect(f.gen()).toMatchObject(NONE); f.pass(3);
    expect([first, reads(f)]).toEqual([before, before]);
    expect([before.level, before.why]).toEqual([switched && !fair ? 'chat' : 'full', fair ? null : 'nothing-fair']);
    // Turned on now, a proof with no origin verifies nobody, and nothing but a check writes one. (A live round that the older
    // schema already recorded as asked and passed live is such a check.)
    if (!switched) { f.turn('live'); f.pass(3); expect([f.level(), f.why(), f.gen()!.provenBy]).toEqual(['chat', fair ? 'no-live-check' : 'nothing-fair', null]); }
    await f.close();
  });

  it('a check asked and passed live before the migration is counted again on the next pass, and one asked in a rehearsal is not', async () => {
    const read: Record<string, unknown> = {};
    for (const [name, live] of [['asked and passed live', true], ['asked in a rehearsal', false]] as const) {
      const file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
      const old = installation(file); old.designate(); if (live) old.turn('live');
      old.begin(); await old.readCard(true); expect(await old.answer(), name).toBe('passed'); if (!live) old.turn('live');
      await old.close(); beforeTheRecord(file);
      const f = installation(file); const now = (): unknown[] => [f.level(), f.why(), f.gen()!.provenBy];
      const first = now(); f.pass(3); read[name] = [first, now(), f.asked().length]; await f.close();
    }
    const none = ['chat', 'no-live-check', null];
    expect(read).toEqual({ 'asked and passed live': [none, ['full', null, 'live'], 0], 'asked in a rehearsal': [none, none, 0] });
  });

  it('from before the rule itself, an Overlord whose renewal was never turned on keeps the operator\'s level, and no origin is invented', async () => {
    const file = await used(false); beforeTheRule(file);
    const f = installation(file); expect([f.level(), f.why(), f.s.liveCheck().state]).toEqual(['full', null, 'none']);
    expect(f.gen()).toMatchObject({ proven: true, ...NONE }); f.pass(3); expect([f.level(), f.why()]).toEqual(['full', null]);
    await f.close();
  });
});

describe('a renewal that stops before the restart (#5670, the checks design section 3)', () => {
  const BUSY: RenewResult = { kind: 'refused', reason: 'busy' };
  /** The renewal goes on until its one call is answered. */
  const refused = async (f: ReturnType<typeof installation>, say: RenewResult): Promise<void> => { f.renewalDue(say); f.pass(); f.renewalOver(); expect(f.gen()!.state).toBe('clearing'); await f.act(); expect(f.calls()).toBe(1); };
  /** A renewal ccd refused because the session is busy waits (slice restart-when-idle): it goes on, with no second call, and ends 10
   *  minutes after that refusal. */
  const waitedOut = async (f: ReturnType<typeof installation>): Promise<void> => {
    f.pass(); await f.act(); expect(f.gen()!.state).toBe('clearing');
    f.wait(600_000); f.pass(); await f.act(); expect(f.gen()!.state).not.toBe('clearing'); expect(f.calls()).toBe(1); };
  /** Every raise the lane plans or takes over the next passes, a standing item's included. */
  const raised = async (f: ReturnType<typeof installation>): Promise<string[]> => {
    const all: string[] = []; const items = (): void => { for (const p of f.planned()) if (p.act.kind === 'raise-item') all.push(p.act.why); };
    items(); for (let i = 0; i < 3; i += 1) { f.pass(); items(); await f.act(); }
    return all;
  };
  const stops = [
    ['switched off while it waited to begin', async (f: ReturnType<typeof installation>) => { f.renewalDue(BUSY); f.renewalOver(); f.turn('shadow'); }],
    ['out of time while it waited to begin', async (f: ReturnType<typeof installation>) => { f.renewalDue(BUSY); f.renewalOver(); f.wait(3_600_000); }],
    ['refused as busy, and still busy 10 minutes later', async (f: ReturnType<typeof installation>) => { await refused(f, BUSY); await waitedOut(f); }],
  ] as const;

  /** What a failed renewal leaves behind: the stays noted for the session, the operator's items, and the mail it was sent. The renewal
   *  act raises a refusal's item itself, so the lane's plan alone would not show one. */
  const left = (f: ReturnType<typeof installation>): number[] => { const stays = f.s.degradeStaysOf(OVERLORD);
    return [stays.ok ? stays.rows.length : -1, (f.s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n, f.mails.filter((m) => m.subject !== SPOT_PROBE_SUBJECT).length]; };

  it('raises nothing, notes nothing and mails nothing, planned or taken, whatever the session was; a host that cannot renew at all still fails it', async () => {
    const read: Record<string, unknown> = {}; const want: Record<string, unknown> = {};
    for (const was of ['not verified', 'verified', 'failed'] as const) for (const [how, stop] of [...stops, ['the host cannot renew', async (f: ReturnType<typeof installation>) => { await refused(f, { kind: 'capability-missing' }); }]] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin();
      if (was === 'not verified') await f.readCard(false);
      else if (was === 'verified') { await f.readCard(true); expect(await f.answer()).toBe('passed'); }
      else for (let i = 0; i < 2; i += 1) { await f.readCard(true); expect(await f.answer('no such answer')).toBe('failed'); }
      await raised(f); f.wait(24 * 3_600_000); f.pass(2);
      const state = f.gen()!.state; const said = f.degraded.length; const entered = f.gen()!.enteredAt; const before = left(f);
      await stop(f); const now = await raised(f);
      const name = `${was}, ${how}`; const fails = how === 'the host cannot renew' && was !== 'verified';
      const more = left(f).map((n, i) => n - before[i]!);
      read[name] = [f.gen()!.state, f.degraded.length - said, now.length, more, was === 'failed' && f.gen()!.enteredAt === entered];
      // The control: where the host cannot renew at all the renewal fails, as before: the new stay is noted, and the operator's item and
      // the session's notice come with the first one (its item stands, and it is told once a generation).
      want[name] = [fails ? 'degraded' : state, 0, 0, !fails ? [0, 0, 0] : was === 'failed' ? [1, 0, 0] : [1, 1, 1], was === 'failed' && !fails];
      await f.close();
    }
    expect(read).toEqual(want);
  });

  // Every word ccd refuses a renewal with, read from ccd itself: the port carries the word as text (`RenewResult`), so no type lists
  // them, and a word ccd gains is run here without an edit. The ten of today are named, so a scan that finds none is no pass.
  const WORDS = [...new Set([...ccdSource().matchAll(/\b_hib_refuse ([a-z][a-z-]*) "/g)].map((m) => m[1]!))].sort();
  /** What answers a renewal's one call. A record over the kinds, so a kind the port gains is a compile error until it is placed:
   *  `stop` leaves the session as it was. */
  const PLACED: Record<RenewResult['kind'], 'stop' | 'other'> = { refused: 'stop', 'kill-failed': 'stop',
    started: 'other', 'capability-missing': 'other', 'wake-failed': 'other', 'wake-unrestored': 'other', unproven: 'other', unreachable: 'other' };
  type Made = ReturnType<typeof installation>;
  const reached = async (f: Made, say: RenewResult, before: boolean | 'passing' = false): Promise<void> => {
    f.renewalDue(say); f.pass(); f.renewalOver(); expect(f.gen()!.state).toBe('clearing'); await f.act(before); expect(f.calls()).toBe(before === false ? 1 : 0); };
  const PASSING: readonly (readonly [string, (f: Made) => Promise<void>, readonly ('overlord' | 'coordinator')[]])[] = [
    // `busy` is the one that waits first; the port's `marker` here carries no `working`, so it is over at once like the rest.
    ...WORDS.map((reason) => [`ccd refused: ${reason}`, async (f: Made) => { await reached(f, { kind: 'refused', reason }); if (reason === 'busy') await waitedOut(f); },
      ['overlord', 'coordinator']] as const),
    // Only the Overlord's call has a step before it (`beforeRenew`).
    ['refused before the call, for a cause that passes', (f) => reached(f, { kind: 'started' }, 'passing'), ['overlord']],
    ['its kill failed', (f) => reached(f, { kind: 'kill-failed' }), ['overlord', 'coordinator']],
  ];
  const LEFT_AS: Record<string, (f: Made) => Promise<void>> = {
    verified: async (f) => { f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed'); },
    'not verified': async (f) => { f.turn('live'); f.begin(); await f.readCard(false); expect(f.why()).toBe('nothing-fair'); },
    'only rehearsed': async (f) => { f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed'); f.turn('live'); expect(f.gen()!.provenBy).toBe('rehearsal'); },
    failed: async (f) => { f.turn('live'); f.begin(); for (let i = 0; i < 2; i += 1) { await f.readCard(true); expect(await f.answer('no such answer')).toBe('failed'); } expect(f.gen()!.state).toBe('degraded'); },
  };
  /** Everything the session was: its row, its record of the owed check, the word the fleet frame carries and, for the Overlord, its
   *  authority. The time of its stay only where it is failed: a session back at work has a new one. */
  const whole = (f: Made, id: string): Record<string, unknown> => {
    const row = f.s.db.prepare('SELECT state, enteredAt, proven, provenBy, notVerified, notVerifiedBy, failedAt FROM continuity_generations WHERE sessionId = ?').get(id) as Record<string, unknown>;
    return { ...row, enteredAt: row.state === 'degraded' ? row.enteredAt : 'a new stay', why: f.why(), level: id === OVERLORD ? f.level() : 'none',
      debt: { ...f.s.db.prepare('SELECT * FROM overlord_live_check').get() as object } };
  };
  /** The stays noted for the session, the operator's items and the mail it was sent. */
  const record = (f: Made, id: string): number[] => { const stays = f.s.degradeStaysOf(id);
    return [stays.ok ? stays.rows.length : -1, (f.s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n, f.mails.filter((m) => m.subject !== SPOT_PROBE_SUBJECT).length]; };

  it('the words are ccd\'s own, and the two answers that stop before the restart are the ones placed so', () => {
    expect(WORDS).toEqual(['attached', 'background', 'busy', 'draft', 'held', 'marker', 'opted-out', 'recent-swap', 'scheduled', 'unplaced']);
    expect(Object.entries(PLACED).filter(([, p]) => p === 'stop').map(([k]) => k)).toEqual(['refused', 'kill-failed']);
  });

  for (const [role, id] of [['overlord', OVERLORD], ['coordinator', COORDINATOR]] as const) for (const [was, make] of Object.entries(LEFT_AS))
    it(`every passing refusal, and a kill that failed, leaves ${role === 'overlord' ? 'the Overlord' : 'an ordinary session'} as it was: ${was}`, async () => {
      const read: Record<string, unknown> = {}; const want: Record<string, unknown> = {}; let ran = 0;
      // The Overlord with a check it owed before the renewal, and with none; no other session owes one.
      for (const owed of role === 'overlord' ? [true, false] : [false]) for (const [how, stop, roles] of PASSING) {
        if (!roles.includes(role)) continue;
        const f = installation(':memory:', id); f.designate();
        if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
        await make(f); await raised(f); f.wait(24 * 3_600_000); f.pass(2);
        if (owed) oweLiveCheckInTx(f.s.db, f.now()); else f.s.db.exec("UPDATE overlord_live_check SET state = CASE state WHEN 'owed' THEN 'none' ELSE state END, begunBy = NULL");
        const before = whole(f, id); const noted = record(f, id); const said = f.degraded.length;
        expect([before.state, (before.debt as { state: string }).state === 'owed'], how).toEqual([was === 'failed' ? 'degraded' : 'active', owed]);
        await stop(f); const now = await raised(f);
        const name = `${how}, ${owed ? 'a check owed before it' : 'none owed'}`; ran += 1;
        const items = f.s.db.prepare('SELECT title, why, how FROM operator_items ORDER BY id').all().slice(noted[1]) as { title: string; why: string; how: string }[];
        read[name] = [whole(f, id), record(f, id).map((n, i) => n - noted[i]!), f.degraded.length - said, now, items.map((i) => [i.title.includes('stopped its unit'), /exit 6/.test(i.why), /verif/i.test(Object.values(i).join(' '))])];
        // Only a kill that failed tells the operator anything: its own item, once.
        const kill = how === 'its kill failed';
        want[name] = [before, [0, kill ? 1 : 0, 0], 0, [], kill ? [[true, true, false]] : []];
        await f.close();
      }
      expect(ran).toBe(role === 'overlord' ? 24 : 11);
      expect(read).toEqual(want);
    });

  it('a Renew now that ends on a refusal is over on the same number: it never reads as a new conversation', async () => {
    const read: Record<string, unknown> = {}; const want: Record<string, unknown> = {};
    for (const [how, stop] of PASSING.filter(([h]) => ['ccd refused: held', 'ccd refused: busy', 'its kill failed'].includes(h))) for (const [was, make] of Object.entries(LEFT_AS)) {
      const f = installation(':memory:', COORDINATOR); f.designate();
      for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
      await make(f); f.wait(24 * 3_600_000); f.pass(2); const n = f.gen()!.n;
      expect(f.s.insertRenewRequest({ sessionId: COORDINATOR, actor: 'operator', at: f.now(), live: true }).ok).toBe(true);
      await stop(f); f.pass(2);
      const frame = f.frame(); const name = `${was}, ${how}`;
      read[name] = frame.kind === 'live' ? [frame.n, frame.phase ?? 'at work', frame.notVerified !== undefined] : frame.kind;
      want[name] = [n, was === 'failed' ? 'degraded' : 'at work', was === 'not verified' || was === 'only rehearsed'];
      await f.close();
    }
    expect(Object.keys(read)).toHaveLength(12);
    expect(read).toEqual(want);
  });

  it('leaves a session that was only ever checked in a rehearsal not verified while renewal is live, with its rehearsed proof as it was', async () => {
    for (const [how, stop] of stops) {
      const f = installation(':memory:'); f.designate(); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      expect([f.level(), f.gen()!.provenBy], how).toEqual(['full', 'rehearsal']);
      f.turn('live'); f.pass(2); const before = [f.gen()!.state, f.level(), f.why()]; expect(before, how).toEqual(['active', 'chat', 'no-live-check']);
      await stop(f); const said = await raised(f); f.turn('live'); f.pass();
      expect([[f.gen()!.state, f.level(), f.why()], said, f.gen()!.proven, f.gen()!.provenBy], how).toEqual([before, [], true, 'rehearsal']);
      // Only a live pass verifies it, and then renewal off or on again changes nothing.
      f.wait(60_000); await f.readCard(true); expect(await f.answer(), how).toBe('passed');
      expect([f.level(), f.why(), f.gen()!.provenBy], how).toEqual(['full', null, 'live']);
      await f.close();
    }
  });

  it('takes back only a debt it can read as its own: one whose record does not say so stays owed', async () => {
    const mine = 'begunBy'; const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const [name, edit, want] of [
      ['as written, the control', '', ['full', 'passed']],
      ['no renewal named', `${mine} = NULL`, ['chat', 'owed']],
      ['not JSON', `${mine} = '{'`, ['chat', 'owed']],
      ['null', `${mine} = 'null'`, ['chat', 'owed']],
      ['another generation', `${mine} = json_set(${mine}, '$.generationId', 99)`, ['chat', 'owed']],
      ['another renewal of it', `${mine} = json_set(${mine}, '$.episode', 1)`, ['chat', 'owed']],
      ['an earlier record that was owed', `${mine} = json_set(${mine}, '$.prior.state', 'owed')`, ['chat', 'owed']],
      ['an earlier pass by no generation', `${mine} = json_set(${mine}, '$.prior.generationId', NULL)`, ['chat', 'owed']],
      ['an earlier record with no time', `${mine} = json_remove(${mine}, '$.prior.at')`, ['chat', 'owed']],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      const stood = f.s.liveCheck(); f.foundAlive(); await refused(f, { kind: 'unreachable', detail: 'd' }); expect([f.level(), f.s.liveCheck().state], name).toEqual(['chat', 'owed']);
      if (edit !== '') f.s.db.exec(`UPDATE overlord_live_check SET ${edit}`);
      f.renewalStands(); f.wait(600_000); f.pass(); f.renewalOver(); expect(f.gen()!.state, name).toBe('active');
      names.push(name); read[name] = [f.level(), f.s.liveCheck().state]; expect(read[name], name).toEqual(want);
      if (edit === '') expect(f.s.liveCheck()).toEqual(stood);
      await f.close();
    }
    expect(names).toHaveLength(9);
  });

  it('does not take back a debt that anything else began after the unclear answer', async () => {
    for (const [name, other] of [
      ['renewal switched off, and on again', (f: ReturnType<typeof installation>) => { f.turn('shadow'); f.turn('live'); }],
      ['a start reported', (f: ReturnType<typeof installation>) => { f.report('startup'); }],
    ] as const) {
      const f = installation(':memory:'); f.designate(); f.turn('live'); f.begin(); await f.readCard(true); expect(await f.answer()).toBe('passed');
      f.foundAlive(); await refused(f, { kind: 'unreachable', detail: 'd' }); other(f);
      f.renewalStands(); f.wait(600_000); f.pass(); f.renewalOver();
      expect([f.level(), f.s.liveCheck().state], name).toEqual(['chat', 'owed']);
      await f.close();
    }
  });
});

// What a rehearsal says of a session, and what a renewal that stops before the restart changes (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 3, slice `rehearsal-results`): one case per scenario, each
// whole in itself, as the review gate reads an appended case. They read what the
// server reports, over synthetic sessions: the session's state in the fleet frame, the failures on record, and the Overlord's authority.
// `must` holds what is already true today: a control that breaks is an unhandled rejection, which fails the run by itself, and each case
// ends with one that says every arm ran.
// @promise OVD-S232
it('a session checked in a rehearsal is not verified once renewal is on, until a live check passes', async () => {
  type Made = ReturnType<typeof installation>;
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const BOTH = [['a coordinator', COORDINATOR], ['the Overlord', OVERLORD]] as const;
  const fresh = (id: string, file = ':memory:'): Made => {
    const f = installation(file, id); f.designate();
    if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    return f;
  };
  /** The session as the fleet frame carries it, with the lane's own word on whether it renews. */
  const frame = (f: Made, id: string) => {
    const rows = f.s.liveGenerations(); const designation = { kind: 'row', live: OVERLORD, pending: null, pendingKind: null, term: 1, stopsOwed: [] } as const;
    return fleetGenerationOf(rows.ok ? { ok: true, rows: rows.rows, designation } : { ok: false, what: 'the generations' }, id, undefined,
      { wallMs: f.now(), monoMs: f.now(), proc: 'p1', live: f.s.renewalSwitch() === 'live' });
  };
  /** `verified`, `not verified`, or the phase it is in; for the Overlord its authority too. */
  const reads = (f: Made, id: string): string => {
    const g = frame(f, id);
    const word = g.kind !== 'live' ? g.kind : g.phase ?? (g.notVerified === undefined ? 'verified' : 'not verified');
    return id === OVERLORD ? `${word}, ${f.level()}` : word;
  };
  const verified = (id: string): string => (id === OVERLORD ? 'verified, full' : 'verified');
  const unverified = (id: string): string => (id === OVERLORD ? 'not verified, chat' : 'not verified');
  /** The next fair check, on a new read of the card: its grade, and what the session reads after it. */
  const checked = async (f: Made, id: string): Promise<string> => { f.wait(60_000); await f.readCard(true); const grade = await f.answer(); return `${grade}: ${reads(f, id)}`; };
  const passes = async (f: Made, what: string): Promise<void> => { await f.readCard(true); must(await f.answer() === 'passed', `${what} passes its check`); };
  const read: string[][] = []; const want: string[][] = []; let done = false;
  try {
    for (const [who, id] of BOTH) {
      for (const [name, before] of [
        ['its rehearsed check passed', async (f: Made) => { f.begin(); await passes(f, 'the rehearsal'); }],
        ['its card was never read', async (f: Made) => { f.begin(); }],
        ['its rehearsed question stood open', async (f: Made) => { f.begin(); await f.readCard(true); must(f.asked().length > 0, 'a question is open'); }],
        ['its rehearsal ran out of time', async (f: Made) => { f.begin(); f.wait(3_600_000); f.pass(2); }],
        ['its live check was not measured, and a rehearsed one passed', async (f: Made) => {
          f.turn('live'); f.begin(); await f.readCard(false); must(f.why() === 'nothing-fair', 'the live start is not verified');
          f.turn('shadow'); f.pass(); f.wait(60_000); await passes(f, 'the later rehearsal');
          read.push([who, 'a mark after a rehearsed pass, renewal still off', reads(f, id)]);
        }],
        ['it never passed a check, and no reason is stored', async (f: Made) => {
          f.turn('live'); f.begin(); await f.readCard(false); must(f.why() === 'nothing-fair', 'the live start is not verified');
          f.s.db.exec('UPDATE continuity_generations SET notVerified = NULL');
        }],
      ] as const) {
        const f = fresh(id); await before(f);
        if (name === 'its rehearsed check passed') must(reads(f, id) === verified(id), 'a rehearsed session keeps its level while renewal is off');
        f.turn('live'); f.pass(2);
        read.push([who, name, reads(f, id), await checked(f, id)]);
        if (name.startsWith('its live check')) want.push([who, 'a mark after a rehearsed pass, renewal still off', unverified(id)]);
        want.push([who, name, unverified(id), `passed: ${verified(id)}`]);
        await f.close();
      }
      // The control: a live pass stays one, whatever the switch does after it.
      const f = fresh(id); f.turn('live'); f.begin(); await passes(f, 'the live start'); const seen = [reads(f, id)];
      f.turn('shadow'); f.pass(2); seen.push(reads(f, id)); f.turn('live'); f.pass(2); seen.push(reads(f, id));
      must(seen.every((s) => s === verified(id)), `${who} checked live stays verified, off and on again: ${seen.join('; ')}`);
      await f.close();
    }
    done = true;
  } finally { must(done, 'every arm ran'); }
  expect(read).toEqual(want);
}, 60_000);

// @promise OVD-S233
it('a stored proof that does not say how it was made verifies no session while renewal is live', async () => {
  type Made = ReturnType<typeof installation>;
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const BOTH = [['a coordinator', COORDINATOR], ['the Overlord', OVERLORD]] as const;
  const fresh = (id: string, file = ':memory:'): Made => {
    const f = installation(file, id); f.designate();
    if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    return f;
  };
  /** The session as the fleet frame carries it, with the lane's own word on whether it renews. */
  const frame = (f: Made, id: string) => {
    const rows = f.s.liveGenerations(); const designation = { kind: 'row', live: OVERLORD, pending: null, pendingKind: null, term: 1, stopsOwed: [] } as const;
    return fleetGenerationOf(rows.ok ? { ok: true, rows: rows.rows, designation } : { ok: false, what: 'the generations' }, id, undefined,
      { wallMs: f.now(), monoMs: f.now(), proc: 'p1', live: f.s.renewalSwitch() === 'live' });
  };
  /** `verified`, `not verified`, or the phase it is in; for the Overlord its authority too. */
  const reads = (f: Made, id: string): string => {
    const g = frame(f, id);
    const word = g.kind !== 'live' ? g.kind : g.phase ?? (g.notVerified === undefined ? 'verified' : 'not verified');
    return id === OVERLORD ? `${word}, ${f.level()}` : word;
  };
  const verified = (id: string): string => (id === OVERLORD ? 'verified, full' : 'verified');
  const unverified = (id: string): string => (id === OVERLORD ? 'not verified, chat' : 'not verified');
  /** The next fair check, on a new read of the card: its grade, and what the session reads after it. */
  const checked = async (f: Made, id: string): Promise<string> => { f.wait(60_000); await f.readCard(true); const grade = await f.answer(); return `${grade}: ${reads(f, id)}`; };
  const passes = async (f: Made, what: string): Promise<void> => { await f.readCard(true); must(await f.answer() === 'passed', `${what} passes its check`); };
  /** The database at `file` as a build at schema `version` holds it: that build's own tables, with every row they have a place for. */
  const heldAt = (file: string, version: number, edit = ''): string => {
    const old = path.join(mkTmp('ccrc-owed-'), 'coord.db'); const db = new DatabaseSync(old, { enableForeignKeyConstraints: false });
    db.exec(`ATTACH '${file}' AS used`); db.exec('BEGIN');
    for (const m of MIGRATIONS.slice(0, version)) db.exec(m);
    const names = (sql: string): string[] => (db.prepare(sql).all() as { name: string }[]).map((r) => r.name);
    for (const table of names("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'")) {
      const there = names(`SELECT name FROM pragma_table_info('${table}', 'used')`);
      const columns = names(`SELECT name FROM pragma_table_info('${table}', 'main')`).filter((c) => there.includes(c)).map((c) => `"${c}"`).join(', ');
      db.exec(`DELETE FROM main."${table}"`);
      if (columns !== '') db.exec(`INSERT INTO main."${table}" (${columns}) SELECT ${columns} FROM used."${table}"`);
    }
    if (edit !== '') db.exec(edit);
    db.exec('COMMIT'); db.exec(`PRAGMA user_version = ${version}`); db.close();
    return old;
  };
  const read: string[][] = []; const want: string[][] = []; let done = false;
  try {
    // The schema this rule finds, over a check passed in a rehearsal, and the one before it, which kept nothing of how a check was asked, over
    // one passed live. Neither holds anything else that says the proof was a live one.
    for (const [who, id] of BOTH) {
      for (const [name, version, when] of [['the schema before this rule', SLOT, 'shadow'], ['an older one', SLOT - 1, 'live']] as const) {
        const file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
        const f = fresh(id, file); f.turn(when); f.begin(); await passes(f, 'the start'); f.pass(2); must(reads(f, id) === verified(id), 'it is verified'); await f.close();
        if (when === 'live') { const same = installation(file, id); same.pass(2); must(reads(same, id) === verified(id), 'this build\'s own live record still verifies it after a restart'); await same.close(); }
        const g = installation(heldAt(file, version, 'UPDATE continuity_generations SET proven = 1'), id); if (when === 'shadow') g.turn('live');
        must(g.s.renewalSwitch() === 'live' && g.gen()?.state === 'active', 'renewal is live and the session runs');
        g.pass(2); read.push([who, name, reads(g, id), await checked(g, id)]);
        want.push([who, name, unverified(id), `passed: ${verified(id)}`]);
        await g.close();
      }
    }
    done = true;
  } finally { must(done, 'every arm ran'); }
  expect(read).toEqual(want);
}, 60_000);

// @promise OVD-S234
it('a renewal that stops before the restart leaves the session as it was, with no failure on record and no check owed for it', async () => {
  type Made = ReturnType<typeof installation>;
  const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
  const BOTH = [['a coordinator', COORDINATOR], ['the Overlord', OVERLORD]] as const;
  const fresh = (id: string, file = ':memory:'): Made => {
    const f = installation(file, id); f.designate();
    if (id === COORDINATOR) for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    return f;
  };
  /** The session as the fleet frame carries it, with the lane's own word on whether it renews. */
  const frame = (f: Made, id: string) => {
    const rows = f.s.liveGenerations(); const designation = { kind: 'row', live: OVERLORD, pending: null, pendingKind: null, term: 1, stopsOwed: [] } as const;
    return fleetGenerationOf(rows.ok ? { ok: true, rows: rows.rows, designation } : { ok: false, what: 'the generations' }, id, undefined,
      { wallMs: f.now(), monoMs: f.now(), proc: 'p1', live: f.s.renewalSwitch() === 'live' });
  };
  /** `verified`, `not verified`, or the phase it is in; for the Overlord its authority too. */
  const reads = (f: Made, id: string): string => {
    const g = frame(f, id);
    const word = g.kind !== 'live' ? g.kind : g.phase ?? (g.notVerified === undefined ? 'verified' : 'not verified');
    return id === OVERLORD ? `${word}, ${f.level()}` : word;
  };
  const passes = async (f: Made, what: string): Promise<void> => { await f.readCard(true); must(await f.answer() === 'passed', `${what} passes its check`); };
  const failures = (f: Made, id: string): number => { const r = f.s.degradeStaysOf(id); return r.ok ? r.rows.length : -1; };
  /** The lane's next passes with their acts taken: how many failure items they planned. */
  const settle = async (f: Made): Promise<number> => {
    let raised = 0;
    for (let i = 0; i < 3; i += 1) { f.pass(); raised += f.planned().filter((p) => p.act.kind === 'raise-item').length; await f.act(); }
    return raised;
  };
  const refused: RenewResult = { kind: 'refused', reason: 'busy' }; const unsaid: RenewResult = { kind: 'unreachable', detail: 'd' };
  /** A renewal begins, and goes on until its call is planned. */
  const planned = (f: Made, say: RenewResult): void => { f.renewalDue(say); f.pass(); f.renewalOver(); must(f.gen()?.state === 'clearing' && f.calls() === 0, 'the call is planned and not made'); };
  // A restart refused as busy waits and may be asked again, for ten minutes at most (section 3), so nothing is read before the limit is
  // past and the renewal is over, and nothing is said of how often it was asked.
  const LIMIT = 3_600_000;
  const OFF_BEFORE = 'switched off between the claim and the call'; const OFF_DURING = 'switched off while the call was out, then refused as busy';
  const read: string[][] = []; const want: string[][] = []; let done = false;
  try {
    for (const [who, id] of BOTH) {
      for (const was of ['never verified', 'verified', 'failed'] as const) {
        for (const [how, stop] of [
          ['switched off while it waited to begin', async (f: Made) => { f.renewalDue(refused); f.renewalOver(); f.turn('shadow'); }],
          ['out of time while it waited to begin', async (f: Made) => { f.renewalDue(refused); f.renewalOver(); f.wait(3_600_000); }],
          ['its restart was refused as busy, until the limit ran out', async (f: Made) => { planned(f, refused); await f.act(); must(f.calls() === 1, 'the call was made'); f.wait(LIMIT); }],
          [OFF_BEFORE, async (f: Made) => { planned(f, refused); await f.act(false, () => { f.turn('shadow'); }); must(f.calls() === 0, 'the call was never made'); }],
          [OFF_DURING, async (f: Made) => { planned(f, refused); const say = await f.send(); f.turn('shadow'); f.pass(); await say(refused); f.wait(LIMIT); }],
          ['the answer did not say, and the old process was found alive', async (f: Made) => {
            f.foundAlive(); planned(f, unsaid); await f.act(); must(f.calls() === 1, 'the call was made'); must(id !== OVERLORD || f.level() === 'chat', 'the Overlord has Chat only after that answer');
            f.renewalStands(); f.wait(600_000); f.pass(); f.renewalOver();
          }],
        ] as const) {
          const f = fresh(id); f.turn('live'); f.begin();
          if (was === 'verified') await passes(f, 'the live start');
          else if (was === 'never verified') await f.readCard(false);
          else for (let i = 0; i < 2; i += 1) { await f.readCard(true); must(await f.answer('no such answer') === 'failed', 'the wrong answer fails'); }
          await settle(f);
          // The pause after a failure passes first, so that the renewal can begin.
          for (let i = 0; i < 500; i += 1) { const g = frame(f, id); if (g.kind !== 'live' || g.holdOff === undefined) break; f.wait(60_000); f.pass(); }
          const before = [reads(f, id), String(failures(f, id))];
          must(await settle(f) === 0, 'nothing more is raised for what it was');
          await stop(f); const raised = await settle(f); const after = reads(f, id);
          f.turn('live'); const later = await settle(f);
          read.push([who, was, how, after, reads(f, id), String(failures(f, id)), String(raised + later)]);
          // Renewal turned off while the call was claimed and not yet answered keeps the Overlord's check owed: Chat, and all else as before.
          const as = id === OVERLORD && (how === OFF_BEFORE || how === OFF_DURING) ? before[0]!.replace(', full', ', chat') : before[0]!;
          want.push([who, was, how, as, as, before[1]!, '0']);
          must(before[0]!.startsWith(was === 'never verified' ? 'not verified' : was === 'failed' ? 'degraded' : 'verified'), `${who} was ${was}: ${before[0]}`);
          // The check its start owed is owed still: with renewal off, only that debt holds an Overlord that is not verified at Chat.
          f.turn('shadow'); await settle(f); must(id !== OVERLORD || was !== 'never verified' || f.level() === 'chat', `${how}: the check owed before the renewal stays owed`);
          await f.close();
        }
      }
    }
    // What may have ended the old conversation still owes the check, from the first read on, renewal on or off. So does a renewal turned
    // off while its call was claimed and not yet answered, and a call that was never answered: it may still land, whatever runs then.
    for (const [what, may] of [
      [OFF_BEFORE, async (f: Made) => { planned(f, refused); await f.act(false, () => { f.turn('shadow'); }); must(f.calls() === 0, 'the call was never made'); }],
      [OFF_DURING, async (f: Made) => {
        planned(f, refused); const say = await f.send(); const out = [f.level()]; f.turn('shadow'); out.push(f.level()); f.pass(); out.push(f.level());
        must(out.every((l) => l === 'chat'), `Chat only until the call answers, not ${out.join(' ')}`); await say(refused); f.wait(LIMIT);
      }],
      ['no answer, and the old process found alive', async (f: Made) => { f.foundAlive(); planned(f, refused); await f.send(); f.renewalStands(); }],
      ['no answer', async (f: Made) => { planned(f, refused); await f.send(); }],
      ['an answer that does not read', async (f: Made) => {
        planned(f, refused); f.s.db.exec("INSERT INTO continuity_renew_calls (generationId, episode, try, at, answer) SELECT id, enteredAt, 1, 1, x'00' FROM continuity_generations WHERE state = 'clearing'");
      }],
      ['an answer that does not say, and nothing found', async (f: Made) => { planned(f, unsaid); await f.act(); }],
      ['the old conversation ended', async (f: Made) => { planned(f, { kind: 'started' }); await f.act(); }],
      ['switched off while the call was out, then the old conversation ended', async (f: Made) => { planned(f, unsaid); const say = await f.send(); f.turn('shadow'); f.pass(); await say({ kind: 'started' }); }],
      ['switched off while the call was out, then an answer that does not say', async (f: Made) => { planned(f, unsaid); const say = await f.send(); f.turn('shadow'); f.pass(); await say(unsaid); }],
    ] as const) {
      for (const was of ['verified', 'never verified'] as const) {
        for (const end of ['switched off', 'out of time'] as const) {
          const f = fresh(OVERLORD); f.turn('live'); f.begin(); if (was === 'verified') await passes(f, 'the live start'); else await f.readCard(false);
          await may(f); const seen = [f.level()]; if (end === 'switched off') f.turn('shadow'); else f.wait(3_600_000);
          seen.push(f.level()); for (let i = 0; i < 3; i += 1) { f.pass(); seen.push(f.level()); }
          f.renewalOver(); f.turn('shadow'); seen.push(f.level()); f.begin(); seen.push(f.level());
          must(seen.every((l) => l === 'chat'), `${what}, ${was}, ${end}: Chat only throughout, not ${seen.join(' ')}`);
          await f.close();
        }
      }
    }
    done = true;
  } finally { must(done, 'every arm ran'); }
  expect(read).toEqual(want);
}, 120_000);
