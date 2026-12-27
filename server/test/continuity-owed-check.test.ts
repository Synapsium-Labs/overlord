// The live check the Overlord owes, and the words a session that is not verified carries (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2), beside the scenarios of
// `continuity-shown-questions.test.ts`: what the scenarios could not say before the record existed.
//
//   * An unreadable record, and one from before the rule, count as owed. Both run over a database that was made and used under the
//     schema before migration 195 and then opened by this build, so the migration itself is what is read.
//   * The session is told of its later check.
//   * A renewal that stops before the old conversation ends begins no debt; one that ended it, or may have, does.
//   * The reason a session is not verified reaches the fleet frame as the word this server sends.
//
// Each case drives the real store, card door, check door, lane and authority reader over synthetic sessions.
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import Fastify from 'fastify';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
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
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import { OVERLORD_SPOT_PROBE_BODY, SPOT_PROBE_BODY, SPOT_PROBE_SUBJECT } from '../src/continuity/renewalFeed.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import type { RenewResult } from '../src/continuity/sessionHost.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { mkTmp } from './tmpHelpers.js';

const OVERLORD = 'overlord-quiet-otter';
const COORDINATOR = 'lane-a-project-a';
const SLOT = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE overlord_live_check')) + 1;

/** One installation over the database at `file`: a designated Overlord whose chosen level is full. */
function installation(file: string, id = OVERLORD) {
  const s = new CoordStore(openCoordDb(file));
  let wall = Number((s.db.prepare('SELECT max(receivedAt) AS at FROM continuity_starts').get() as { at: number | null }).at ?? 1_786_000_000_000) + 3_600_000;
  let chance = 2; let ids = wall % 1_000_000_000; let notes = 0; let due = false;
  let uuid = '11111111-1111-4111-8111-111111111111';
  const answers: RenewResult[] = []; const logs: string[] = []; const memo = new Set<string>();
  const mails: { readonly to: string; readonly subject: string; readonly body: string }[] = [];
  const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
    uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
  const retried = new Set<number>(); const emptyTries = new Map();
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
          readings: new Map(due && g !== undefined ? [[g.id, full]] : []) }).planned;
    }
  };
  const act = async (lasting = false): Promise<void> => {
    await runRenewalActs({ coord: s, now: () => wall, log: () => undefined, memo,
      mail: (to: string, subject: string, body: string) => { mails.push({ to, subject, body }); return true; },
      ...(lasting ? { beforeRenew: async () => ({ ok: false as const, step: 'designation' as const, detail: 'd', lasting }) } : {}),
      host: { renew: async () => answers.shift() ?? { kind: 'started' }, deliver: async () => ({ kind: 'sent' }),
        contextUsage: async () => ({ kind: 'unmeasured', why: 'unread' }), receipt: async () => ({ kind: 'none' }) } } as never, planned);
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
  const answer = async (say?: string): Promise<string> => {
    const open = asked(); wall += 1_000;
    if (open.length === 0) return 'none';
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
      payload: { byId: id, byUuid: uuid, roundId: open[0]!.roundId, answers: open.map((q) => ({ id: q.qid, answer: say ?? q.expected })) } });
    const verdict = (res.json() as { verdict?: string }).verdict ?? 'none';
    pass(2);
    return verdict;
  };
  const words = ['overlord-route-v1', 'overlord-answer-v1']; const lifted = () => 'lifted' as const;
  return {
    s, gen, pass, act, asked, readCard, answer, mails, logs,
    wait: (ms: number): void => { wall += ms; },
    planned: () => planned,
    turn: (to: 'live' | 'shadow'): void => { wall += 1_000; s.setLaneArm(CONTINUITY_LANE, to, wall); },
    /** The first designation of a new installation; `pending` runs while it waits to go live. */
    designate: (pending = (): void => undefined): void => {
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
      expect(s.designatePending(journal, { sessionId: OVERLORD, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: 'op-1' }).ok).toBe(true);
      pending();
      expect(s.goLive(journal, OVERLORD, uuid, wall)).toMatchObject({ ok: true, changed: true });
    },
    /** A start's report as the hook sends it, before the lane has read it. */
    report: (source: string, from: string = OVERLORD): void => {
      wall += 1_000;
      expect(s.insertStart({ sessionId: from, reportId: `report-${source}-${wall}`, uuid, source, model: null, rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall }))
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
    /** The word the fleet frame carries for this session, or null. */
    why: (): string | null => {
      const rows = s.liveGenerations();
      const designation = { kind: 'row', live: OVERLORD, pending: null, pendingKind: null, term: 1, stopsOwed: [] } as const;
      const g = fleetGenerationOf(rows.ok ? { ok: true, rows: rows.rows, designation } : { ok: false, what: 'the generations' }, id);
      return g.kind === 'live' ? g.notVerified?.why ?? null : null;
    },
    close: async (): Promise<void> => { await app.close(); s.db.close(); },
  };
}

/** Put the database at `file` back to the schema before the debt's migration, its rows as they were, and `edit` it. */
function beforeTheRule(file: string, edit: (db: DatabaseSync) => void = () => undefined): void {
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE overlord_live_check');
  db.exec('ALTER TABLE continuity_card_reads DROP COLUMN shown');
  db.exec('ALTER TABLE continuity_generations DROP COLUMN notVerified');
  db.exec('ALTER TABLE continuity_probes DROP COLUMN askedLive');
  db.exec('ALTER TABLE continuity_probes DROP COLUMN switchChanged');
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
  it('a record from before the rule is owed, unless the renewal switch was never changed on that installation', async () => {
    expect(SLOT).toBeGreaterThan(1);
    const read: Record<string, unknown> = {};
    for (const [name, switched, edit] of [
      ['never changed', false, ''],
      ['changed, and off again', true, ''],
      ['changed, and live', true, "UPDATE lane_arm_settings SET choice = 'live' WHERE lane = 'continuity'"],
      ['no record of the switch', false, "DELETE FROM lane_arm_settings WHERE lane = 'continuity'"],
    ] as const) {
      const file = await used(switched);
      beforeTheRule(file, (db) => { if (edit !== '') db.exec(edit); });
      const f = installation(file);
      const at = f.s.liveCheck(); const first = f.level(); f.pass(3);
      read[name] = [at.state, first, f.level()];
      await f.close();
    }
    expect(read).toEqual({
      'never changed': ['none', 'full', 'full'],
      'changed, and off again': ['owed', 'chat', 'chat'],
      'changed, and live': ['owed', 'chat', 'chat'],
      'no record of the switch': ['owed', 'chat', 'chat'],
    });
  });

  it('a record this build cannot read is owed, and a fair live check pays it', async () => {
    const read: Record<string, unknown> = {};
    for (const [name, edit] of [
      ['as migrated', ''],
      ['a word this build does not know', "UPDATE overlord_live_check SET state = 'waived'"],
      ['a word in another case', "UPDATE overlord_live_check SET state = 'None'"],
      ['a time that is no number', "UPDATE overlord_live_check SET at = 'never'"],
      ['a lost row', 'DELETE FROM overlord_live_check'],
    ] as const) {
      const file = await used(false); beforeTheRule(file);
      const g = installation(file); expect(g.s.liveCheck().state).toBe('none'); await g.close(); // the migration has run
      if (edit !== '') editing(file, edit);
      const f = installation(file); const first = f.level(); f.pass(3); const later = f.level();
      f.turn('live'); f.pass(); await f.readCard(true); const verdict = await f.answer(); const paid = f.level(); f.turn('shadow'); f.pass();
      read[name] = [first, later, verdict, paid, f.level()];
      await f.close();
    }
    const owed = ['chat', 'chat', 'passed', 'full', 'full'];
    expect(read).toEqual({ 'as migrated': ['full', 'full', 'passed', 'full', 'full'], 'a word this build does not know': owed, 'a word in another case': owed,
      'a time that is no number': owed, 'a lost row': owed });

    // A table that does not read at all is owed too.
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

  it('stays owed over a restart, and over one on a migrated database, until a new fair live check passes', async () => {
    const LOST = 'DELETE FROM overlord_live_check'; const UNKNOWN = "UPDATE overlord_live_check SET state = 'waived'";
    const read: Record<string, unknown> = {}; const names: string[] = [];
    for (const [name, edit, migrated, seen] of [
      ['a lost row, seen before the restart', LOST, false, true],
      ['a lost row, lost while closed', LOST, false, false],
      ['an unknown word, seen before the restart', UNKNOWN, false, true],
      ['an unknown word, written while closed', UNKNOWN, false, false],
      ['a lost row on a migrated database', LOST, true, false],
      ['an unknown word on a migrated database', UNKNOWN, true, false],
    ] as const) {
      let file = path.join(mkTmp('ccrc-owed-'), 'coord.db');
      if (migrated) { file = await used(false); beforeTheRule(file); }
      const f = installation(file);
      if (migrated) { f.turn('live'); f.pass(); } else { f.designate(); f.turn('live'); f.begin(); }
      await f.readCard(true); expect(await f.answer(), name).toBe('passed'); expect(f.level(), name).toBe('full'); expect(f.s.liveCheck().state, name).toBe('passed');
      if (seen) { f.s.db.exec(edit); f.pass(3); }
      await f.close(); if (!seen) editing(file, edit);
      const g = installation(file); const idle = [g.level()]; for (let i = 0; i < 4; i += 1) { g.pass(); idle.push(g.level()); }
      const asked = g.asked().length; g.wait(60_000); await g.readCard(true);
      read[name] = { idle, asked, again: [g.level(), await g.answer(), g.level()] }; names.push(name);
      await g.close();
    }
    expect(read).toEqual(Object.fromEntries(names.map((n) => [n, { idle: Array(5).fill('chat'), asked: 0, again: ['chat', 'passed', 'full'] }])));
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

  it('turning renewal on verifies no session whose rehearsal was not measured', async () => {
    const f = installation(':memory:', COORDINATOR); f.designate();
    for (const wave of [1, 2]) f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, COORDINATOR);
    f.begin(); await f.readCard(false); expect(f.why()).toBe('nothing-fair');
    f.turn('live'); f.pass(2);
    expect(f.gen()).toMatchObject({ state: 'active', proven: false }); expect(f.why()).toBe('nothing-fair');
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
      ['asked before the debt began', 'UPDATE overlord_live_check SET at = (SELECT max(askedAt) + 1 FROM continuity_probes)'],
      ['the record is lost', 'DELETE FROM overlord_live_check'],
      ['asked as the debt began', 'UPDATE overlord_live_check SET at = (SELECT max(askedAt) FROM continuity_probes)'],
      ['made short by a failed read', `${probes} roundUnmeasured = 1`],
      ['one answer wrong', `${probes} grade = 'fail' WHERE qid = 'p1'`],
      ['one question open', `${probes} answeredAt = NULL WHERE qid = 'p1'`],
      ['a check after a compaction', `${probes} kind = 'compaction'`],
      ['another session', `${generation} identity = sessionId || '-b'`],
      ['not verified', `${generation} proven = 0`],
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
    expect(Object.keys(read).filter((k) => read[k])).toEqual(['as passed', 'asked as the debt began']);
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
    expect(read).toEqual(Object.fromEntries(NOT_VERIFIED_WORDS.map((w) => [w, w])));
    // The word the console was built to read first: a renamed one would show as an unknown reason.
    expect(NOT_VERIFIED_WORDS).toContain('nothing-fair');
  });
});
