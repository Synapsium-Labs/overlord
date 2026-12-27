// A renewal check asks only what the session was shown, and a check with nothing fair to ask is not measured (spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2, plan
// `docs/superpowers/plans/2026-12-26-renewal-checks.md`, slice `shown-questions`): strict expected failures, one per
// scenario, each under its issued id. The implementation PR removes only the `.fails` markers.
//
// Each case is whole in itself, as the review gate reads a new test file. Between them they drive the real store, card door,
// check door, generations lane, authority reader and fleet assembly over synthetic sessions in a database of their own. They read
// what those answer today: the questions asked, the generation's `state` and `proven`, the acts planned and the authority.
// `active` with `proven` false is what the specification calls running and not verified. One field is new: the fleet frame's
// `notVerified`, `{ why }`, which this slice names and which is typed here by hand. No case names anything else that the
// implementation has yet to choose, so where a check that asked nothing after a compaction or on the spot is recorded is not
// asserted here.
//
// `must` holds a case's control: one that reads false is an unhandled rejection, which fails the run with the marker or without
// it. A fixture that throws is not told apart from the expected failure while the marker stands, so the cases were also run with
// the markers off, where each stops on its own assertion. That assertion comes first, and what stands after it in a case is
// first reached by an implementation.
import { describe, expect, it } from 'vitest';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { SECRET_MASK } from '../../shared/api.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { ladderConditionInputs, ladderRead, NO_WITNESS_YET } from '../src/coord/overlordLadderRead.js';
import { generationsPass, type EmptyTries, type GenReadings } from '../src/continuity/generationsLane.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import { renewalHoldsMail, renewalItemPrefix } from '../src/continuity/renewalFeed.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import type { RenewResult } from '../src/continuity/sessionHost.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { loadConfig } from '../src/config.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { localIO } from '../src/io.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { scaled } from './timeScale.js';

describe('a renewal check asks only what the session was shown (strict expected failures until the implementation PR)', () => {
  // @promise OVD-S214
  it('an Overlord whose card shows no sent message, run, claim or item is asked about none of them', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // A check after a start, one after a compaction, one on the spot, and the later check of a session whose start check had nothing
    // fair to ask, each over four draws of the questions.
    const unseen: Record<string, string[]> = { start: [], compaction: [], spot: [], later: [] };
    for (const [seed, check] of [1, 2, 3, 4].flatMap((n) => ['start', 'compaction', 'spot', 'later'].map((c) => [n, c] as const))) {
      let chance: number = seed;
      const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0; let depth = 0; let readings = new Map<number, GenReadings>();
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings, listedAt: wall + 1 });
      };
      // What the lane reads of a session that has just compacted, or of an idle one a step deeper in its context: a check is due.
      const reads = (what: string): void => {
        wall += 1_000; depth += 60_000;
        const line = { at: wall, trigger: 'auto', transcript: null, scope: 'main' };
        const usage = { ts: wall / 1_000, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: depth, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false };
        const r = s.liveGenerations();
        readings = new Map([[r.ok ? r.rows[0]?.id ?? 0 : 0, { behind: { kind: 'measured', value: false }, ...(what === 'compaction'
          ? { usage: { kind: 'absent' }, turn: { ok: false, reason: 'absent' }, compactions: { kind: 'lines', lines: [{ ...line, phase: 'pre' }, { ...line, phase: 'post' }], skipped: 0, eventsAbsent: false } }
          : { usage: { kind: 'reading', uuid: null, usage }, turn: { ok: true, state: 'done' }, compactions: { kind: 'absent' } }) } as GenReadings]]);
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const send = (count: number, length: number): number[] => Array.from({ length: count }, (_, i) => {
        const m = s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: id, runId: null, kind: 'status', subject: `s${i} ${'x'.repeat(length)}`, body: 'b', artifacts: [] });
        s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(wall - 100_000 + i * 1_000, m.id);
        return s.queueDelivery(m.id, id, '<mail/>').id;
      });
      const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const note = (next: string, revises: number | null = null): number => {
        wall += 1_000;
        const live = s.liveGenerations();
        const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
        return r.ok ? r.id : 0;
      };
      const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
      try {
        s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
          VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
        s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
        s.setLaneArm(CONTINUITY_LANE, 'live', 1);
        registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
          gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
          cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
          operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
        // Delivery ids stand apart from every other id, so one in a question can only be a sent message.
        s.db.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('mail_deliveries', 900)");
        const sent = send(4, 10);
        must(sent.join() === '901,902,903,904' && s.outstandingMailFor(id).length === 4, 'four sent messages are outstanding');
        s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(id);
        must(s.claimAttempt({ project: 'project-a', paths: ['server/a.ts', 'pwa/b.ts', 'docs/c.md'], sessionId: id, uuid, runId: null, intent: 'i', now: wall }).ok, 'a claim is held');
        for (const title of ['one', 'two', 'three']) {
          wall += 1_000;
          s.raiseItem({ program: 'prog-a', runId: null, raisedBy: id, kind: 'do', title, why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
        }
        // A check midway needs a session at work, so its start check has the notes to ask about and is answered rightly.
        const three = (): number[] => ['merge the wave', 'ask the operator', 'send the review'].map((next) => note(`${next} ${wall}`));
        const midway = check === 'compaction' || check === 'spot';
        // The notes are the only rows this card shows, so they are all a question may be about.
        const look = (): void => { unseen[check]?.push(...asked().map((q) => q.question).filter((q) => !/^(Which of these notes|What does your note) /.test(q))); };
        const first = midway ? three() : [];
        begin('startup');
        let text = await readCard();
        must(text.includes('role overlord') && !/Mail delivery|Runs you|Claims you|Open items/.test(text), 'the card is the Overlord\'s and shows none of the rows');
        pass(); pass();
        must(now().state !== 'carded', 'the card read is taken');
        if (check !== 'start') {
          if (asked().length > 0) await answer((q) => q.expected);
          pass();
          if (midway) must(now().state === 'active' && now().proven === true, 'the session is at work');
          if (check === 'spot') {
            // A check on the spot asks one question, so which kind is drawn is chance. Here only one kind can be: the notes are closed
            // and four messages are new, so whatever is asked is about a message, and this card shows none.
            wall += 200_000; send(4, 10); for (const x of first) note('done', x);
            must(!/merge the wave|Mail delivery|Runs you|Claims you|Open items/.test(await readCard()), 'the card read again shows no note and none of the rows');
            reads('spot'); pass(); look();
          }
          // Four more messages and three more notes since, and the card read again shows the notes and no message.
          wall += 200_000; send(4, 10); three();
          text = await readCard();
          must(/merge the wave/.test(text) && !/Mail delivery|Runs you|Claims you|Open items/.test(text), 'the card read again shows the notes and none of the rows');
          if (midway) { reads(check); pass(); must(asked().length > 0 && asked().every((q) => q.kind === check), `a ${check} check is open`); }
          else { pass(); pass(); if (asked().length === 0) unseen['later']?.push('no later check'); }
        }
        look();
      } finally { await app.close(); s.db.close(); }
    }
    expect({ start: [...new Set(unseen['start'])], compaction: [...new Set(unseen['compaction'])], spot: [...new Set(unseen['spot'])], later: [...new Set(unseen['later'])] })
      .toEqual({ start: [], compaction: [], spot: [], later: [] });
  });

  // @promise OVD-S215
  it('a coordinator whose card shows its four newest sent messages is still asked about the last one, and offered only those four', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    let chance = 1;
    const id = 'lane-a-project-a'; const uuid = '11111111-1111-4111-8111-111111111111';
    const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
    let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
    const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
      uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
    const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
    const pass = (): void => {
      wall += 1_000;
      generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
      { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: wall + 1 });
    };
    const begin = (source: string): void => {
      starts += 1; wall += 1_000;
      s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
      pass();
    };
    const readCard = async (): Promise<string> => {
      wall += 1_000;
      let text = ''; let hash = '';
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
        const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
        pages = b.pages; hash = b.hash; text += b.text;
      }
      return text;
    };
    const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
    const send = (count: number, length: number): number[] => Array.from({ length: count }, (_, i) => {
      const m = s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: id, runId: null, kind: 'status', subject: `s${i} ${'x'.repeat(length)}`, body: 'b', artifacts: [] });
      s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(wall - 100_000 + i * 1_000, m.id);
      return s.queueDelivery(m.id, id, '<mail/>').id;
    });
    const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
    try {
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(id);
      s.setLaneArm(CONTINUITY_LANE, 'live', 1);
      registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
        gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
        cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
        operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
      const sent = send(8, 1_100);
      begin('startup');
      // Items another session raised fill the part of the card that is always kept, until four messages fit beside them.
      let shown = sent; let items = 0;
      while (shown.length > 4 && items < 60) {
        for (let i = items === 0 ? 30 : 1; i > 0; i -= 1) {
          items += 1;
          s.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: `t${items} ${'y'.repeat(1_000)}`, why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
        }
        const text = await readCard();
        shown = sent.filter((x) => text.includes(`Mail delivery ${x} `));
      }
      must(shown.join() === sent.slice(4).join(), 'the card shows the four newest sent messages and no older one');
      pass(); pass();
      must(now().state === 'probing', 'the check is open');
      const q = asked().find((x) => x.question === 'Which of these deliveries was sent last?');
      // Holds today: the last one is asked about, and the answer expected is a message the card shows.
      must(q !== undefined && q.expected === String(sent[7]), 'the question about the last sent message is asked, and expects it');
      expect((q?.choices ?? []).filter((x) => !shown.map(String).includes(x))).toEqual([]);
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S216
  it('a coordinator whose trimmed card dropped its newest sent message is neither asked about it nor expected to answer it', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // Three cuts of the notes beside the messages: all of them, long, so that their words are nowhere on the card; all of them,
    // short, so that the closing next steps, which are never cut, still repeat their words; and all but the three newest. For each,
    // the questions that name a row the card left out, in a start check, in one after a compaction and in one on the spot.
    const named: { cut: string; check: string; messages: string[][]; notes: string[][]; claim: string[][] }[] = [];
    for (const [n, cut] of (['long notes', 'short notes', 'all but three notes'] as const).entries()) {
      let chance = n + 1;
      const id = 'lane-a-project-a'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0; let depth = 0; let readings = new Map<number, GenReadings>();
      const entropy = { hex: (x: number) => 'a'.repeat(2 * x), below: (x: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % x; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings, listedAt: wall + 1 });
      };
      const live = () => { const r = s.liveGenerations(); return r.ok ? r.rows[0] : undefined; };
      // What the lane reads of a session that has just compacted, or of an idle one a step deeper in its context: a check is due.
      const reads = (check: 'compaction' | 'spot'): void => {
        wall += 1_000; depth += 60_000;
        const line = { at: wall, trigger: 'auto', transcript: null, scope: 'main' };
        const usage = { ts: wall / 1_000, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: depth, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false };
        readings = new Map([[live()?.id ?? 0, { behind: { kind: 'measured', value: false }, ...(check === 'compaction'
          ? { usage: { kind: 'absent' }, turn: { ok: false, reason: 'absent' }, compactions: { kind: 'lines', lines: [{ ...line, phase: 'pre' }, { ...line, phase: 'post' }], skipped: 0, eventsAbsent: false } }
          : { usage: { kind: 'reading', uuid: null, usage }, turn: { ok: true, state: 'done' }, compactions: { kind: 'absent' } }) } as GenReadings]]);
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const answer = async (): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: q.expected })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const send = (count: number, length: number): number[] => Array.from({ length: count }, (_, i) => {
        const m = s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: id, runId: null, kind: 'status', subject: `s${i} ${'x'.repeat(length)}`, body: 'b', artifacts: [] });
        s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(wall - 100_000 + i * 1_000, m.id);
        return s.queueDelivery(m.id, id, '<mail/>').id;
      });
      try {
        s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
        s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(id);
        s.setLaneArm(CONTINUITY_LANE, 'live', 1);
        registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
          gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
          cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
          operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
        // Delivery ids stand apart from every other id, so one in a question can only be a sent message.
        s.db.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('mail_deliveries', 900)");
        const sent = send(4, 10);
        must(s.claimAttempt({ project: 'project-a', paths: ['server/a.ts', 'pwa/b.ts', 'docs/c.md'], sessionId: id, uuid, runId: null, intent: 'i', now: wall }).ok, 'a claim is held');
        begin('startup');
        // Past a size, the card's closing block names the notes by id only: long notes pass it, three short ones do not.
        const long = cut === 'short notes' ? '' : ` ${'é'.repeat(470)}`; const count = cut === 'all but three notes' ? 8 : 3;
        const written: { id: number; next: string }[] = [];
        const put = (next: string): { id: number; next: string } => {
          wall += 1_000;
          const r = s.appendNote({ identity: id, sessionId: id, generationId: live()?.id ?? null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: `w${long}`, next: `${next}${long}`, revises: null, closes: false, at: wall });
          return { id: r.ok ? r.id : 0, next };
        };
        const write = (): void => { for (let i = 0; i < count; i += 1) written.push(put(`fold sheet ${'abcdefghijklmnop'[written.length]}.`)); };
        write();
        // Items another session raised fill the part of the card that is always kept, until the notes named above are cut.
        let text = ''; let items = 0;
        const kept = () => written.filter((x) => text.includes(`Note ${x.id} (`));
        for (let more = count === 3 ? 60 : 20; more > 0 && items < 70; more = kept().length > 3 ? 1 : 0) {
          for (; more > 0; more -= 1) {
            items += 1;
            s.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: `t${items} ${'y'.repeat(1_000)}`, why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
          }
          text = await readCard();
        }
        // What the card last read left out, and what it must have for this cut to be the one named.
        const lostNow = () => {
          const lost = { messages: sent.filter((x) => !text.includes(`Mail delivery ${x} `)).map(String), notes: written.filter((x) => !kept().includes(x)), claim: !text.includes('Claims you hold') };
          must(sent.join() === '901,902,903,904' && written.every((x) => x.id > 0), 'the messages and the notes are written');
          if (count === 3) must(text.includes('mail:904') && lost.messages.includes('904') && lost.claim, 'the card names the newest message as left out, and leaves out the claim');
          must(kept().map((x) => x.id).join() === (count === 3 ? '' : written.slice(-3).map((x) => x.id).join()), `${cut}: the card keeps the three newest notes, or none`);
          must(lost.notes.every((x) => text.includes(x.next) === (cut === 'short notes')), 'the closing next steps repeat the words of a short note only');
          return lost;
        };
        let lost = lostNow();
        // One more note since that read. The check rests on what the read showed, not on what the record holds by now.
        const since = put('fold sheet z.'); must(since.id > 0, 'a note is written after the read');
        const look = (check: string): void => {
          const about = (row: (q: ReturnType<typeof asked>[number], words: string) => boolean) => asked().filter((q) => row(q, [q.expected, ...(q.choices ?? [])].join(' '))).map((q) => [q.question, q.expected.slice(0, 20)]);
          named.push({ cut, check, messages: about((_, words) => lost.messages.some((x) => words.split(' ').includes(x))),
            notes: about((q, words) => /notes? /.test(q.question) && [...lost.notes, since].some((x) => `${q.question} ${words}`.split(' ').includes(String(x.id)) || words.includes(x.next))),
            claim: about((q, words) => lost.claim && /claim|a\.ts|b\.ts|c\.md/.test(`${q.question} ${words}`)) });
        };
        pass(); pass();
        must(live()?.state === 'probing', 'the check is open');
        const fair = () => asked().some((q) => q.question.startsWith('What did the operator rule on item')) && (count === 3 || asked().some((q) => q.question.startsWith('What does your note')));
        must(fair(), 'an item the card shows is asked about, and a note where it shows any');
        look('start');
        must(await answer() === 'passed', 'the right answers pass'); pass();
        reads('compaction'); pass();
        must(asked().every((q) => q.kind === 'compaction') && fair(), 'the same is asked after a compaction');
        look('compaction'); await answer(); pass();
        // A check on the spot draws on what was written since: as many notes again, and the card read again cuts them in the same way.
        write(); text = await readCard(); lost = lostNow();
        reads('spot'); pass(); look('spot');
        must(count === 3 || asked().length > 0, 'a check on the spot is open where the card shows a note');
      } finally { await app.close(); s.db.close(); }
    }
    expect(named).toEqual(['long notes', 'short notes', 'all but three notes'].flatMap((cut) => ['start', 'compaction', 'spot'].map((check) => ({ cut, check, messages: [], notes: [], claim: [] }))));
  });

  // @promise OVD-S217
  it('a card read with no record of the sections it showed gives a check that is not measured', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    let chance = 1;
    const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
    const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
    let wall = 1_786_000_000_000; let ids = 0; let starts = 0; let depth = 0; let readings = new Map<number, GenReadings>();
    const acts: string[] = []; const latches: string[] = [];
    const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
      uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
    const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
    const pass = (): void => {
      wall += 1_000;
      const r = generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries,
        latch: (cause) => { latches.push(cause); return { ok: true }; } },
      { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings, listedAt: wall + 1 });
      acts.push(...r.planned.map((p) => p.act.kind));
    };
    // What the lane reads of a session that has just compacted, or of an idle one a step deeper in its context: a check is due.
    const reads = (check: 'compaction' | 'spot'): void => {
      wall += 1_000; depth += 60_000;
      const line = { at: wall, trigger: 'auto', transcript: null, scope: 'main' };
      const usage = { ts: wall / 1_000, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: depth, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false };
      const r = s.liveGenerations();
      readings = new Map([[r.ok ? r.rows[0]?.id ?? 0 : 0, { behind: { kind: 'measured', value: false }, ...(check === 'compaction'
        ? { usage: { kind: 'absent' }, turn: { ok: false, reason: 'absent' }, compactions: { kind: 'lines', lines: [{ ...line, phase: 'pre' }, { ...line, phase: 'post' }], skipped: 0, eventsAbsent: false } }
        : { usage: { kind: 'reading', uuid: null, usage }, turn: { ok: true, state: 'done' }, compactions: { kind: 'absent' } }) } as GenReadings]]);
    };
    const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
      const rows = asked(); wall += 1_000;
      const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
        payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
      return (res.json() as { verdict: string }).verdict;
    };
    const begin = (source: string): void => {
      starts += 1; wall += 1_000;
      s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
      pass();
    };
    const readCard = async (): Promise<string> => {
      wall += 1_000;
      let text = ''; let hash = '';
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
        const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
        pages = b.pages; hash = b.hash; text += b.text;
      }
      return text;
    };
    const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
    const note = (next: string, revises: number | null = null): number => {
      wall += 1_000;
      const live = s.liveGenerations();
      const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
      return r.ok ? r.id : 0;
    };
    const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
    // What the fleet frame says of the session's generation, assembled over a registry of this one session held in memory.
    const frame = async (): Promise<{ readonly kind?: string; readonly notVerified?: { readonly why: string } }> => {
      const cfg = loadConfig({ CCRC_HOME: '/nonexistent/fixture', CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') });
      const kept = new Map(Object.entries({ uuid, wrapper: 'lane-a', project: 'project-a', workdir: '/nonexistent/fixture/project-a', started: '1' }).map(([k, v]) => [path.join(cfg.registryDir, `${id}.${k}`), v]));
      const io = { ...localIO, readdir: async (p: string) => (p === cfg.registryDir ? [...kept.keys()].map((k) => path.basename(k)) : localIO.readdir(p)),
        readFileMeasured: async (p: string) => { const content = kept.get(p); return content === undefined ? localIO.readFileMeasured(p) : { ok: true as const, content }; } };
      const rows = await assembleFleet(io, cfg, new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), liveStateReaderOver(io), Math.floor(wall / 1_000), { coord: s });
      return (rows.find((x) => x.id === id)?.generation ?? {}) as { kind?: string; notVerified?: { why: string } };
    };
    try {
      s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
        VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.setLaneArm(CONTINUITY_LANE, 'live', 1);
      registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
        gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
        cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
        operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
      // An earlier renewal of this session failed, and its item is open.
      s.raiseItem({ program: 'overlord', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: renewalItemPrefix(id, 1), why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
      const written = ['merge the wave', 'ask the operator', 'send the review'].map((next) => note(next));
      must(written.every((x) => x > 0), 'three notes are written');
      begin('startup');
      must((await readCard()).includes('merge the wave'), 'the card shows the notes');
      // The same read as a build before this change stored it: its six columns and nothing about sections.
      const forget = (): void => {
        const old = s.db.prepare('SELECT snapshotId, hash, pages, at FROM continuity_card_reads ORDER BY id DESC').get() as { snapshotId: string; hash: string; pages: number; at: number };
        s.db.exec('DELETE FROM continuity_card_reads');
        s.db.prepare('INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at) VALUES (?, ?, ?, ?, ?, ?)').run(id, uuid, old.snapshotId, old.hash, old.pages, old.at);
      };
      forget();
      pass(); pass();
      must(now().state !== 'carded', 'the old read is taken as a read of the current card');
      // Nothing is asked, the fleet frame says that the session is not verified, and why, and the earlier failure is left as it was.
      expect({ asked: asked().map((q) => q.question), ...now(), why: /\S/.test((await frame()).notVerified?.why ?? ''), acts: acts.filter((a) => a === 'raise-item' || a === 'settle-item'), latches })
        .toEqual({ asked: [], state: 'active', proven: false, why: true, acts: [], latches: [] });

      // Read again with its sections on record, the same card is asked about, and the right answers verify the session.
      note('close the round'); await readCard(); pass(); pass();
      expect(await answer((q) => q.expected)).toBe('passed');
      pass();
      expect(now()).toEqual({ state: 'active', proven: true });
      // From here on a check that is not measured changes nothing: the session stays verified, and no act or safeguard follows.
      acts.length = 0;
      for (const check of ['compaction', 'spot'] as const) {
        // No record of the sections: nothing is asked.
        note(`before the ${check} check`); await readCard(); forget();
        reads(check);
        for (const nth of [1, 2]) { pass(); expect({ check, nth, asked: asked().length, ...now() }).toEqual({ check, nth, asked: 0, state: 'active', proven: true }); }
        // The sections are on record and the answer cannot be judged: the round is recorded as not measured.
        note(`at the ${check} check`); await readCard();
        reads(check); pass();
        expect(asked().map((q) => q.kind)).toContain(check);
        expect(await answer(() => SECRET_MASK)).toBe('unmeasured');
        for (const wait of [0, 3_600_000]) { wall += wait; pass(); expect({ check, wait, asked: asked().length, ...now() }).toEqual({ check, wait, asked: 0, state: 'active', proven: true }); }
      }
      expect({ acts: acts.filter((a) => a === 'raise-item' || a === 'settle-item' || a === 'resume-work'), latches }).toEqual({ acts: [], latches: [] });
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S218
  it('kinds of question that nothing composes count neither as failed beside a right answer nor as passed on their own', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const alone: { state: string | undefined; proven: boolean | undefined }[] = [];
    for (const [seed, fair] of [[1, true], [2, false]] as const) {
      let chance = seed;
      const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: wall + 1 });
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const note = (next: string, revises: number | null = null): number => {
        wall += 1_000;
        const live = s.liveGenerations();
        const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
        return r.ok ? r.id : 0;
      };
      const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
      try {
        s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
          VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
        s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
        s.setLaneArm(CONTINUITY_LANE, 'live', 1);
        registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
          gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
          cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
          operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
        const unbuilt = FLEET_ROLES.overlord.probeSet.filter((k) => !['fact', 'temporal', 'abstention', 'continuation'].includes(k));
        must(unbuilt.length > 0, 'kinds that nothing composes are named for an Overlord');
        // Three notes with one next act between them give one question, which was written last: one fair question is enough.
        if (fair) for (let i = 0; i < 3; i += 1) note('merge the wave');
        begin('startup');
        await readCard(); pass(); pass();
        must(asked().every((q) => !unbuilt.includes(q.cls)), 'no such kind is asked');
        must(asked().length === (fair ? 1 : 0), 'one question is asked when the card shows the notes, and none when it does not');
        if (fair) { must(await answer((q) => q.expected) === 'passed', 'the right answers pass'); pass(); }
        // Holds today: beside a right answer, a kind that nothing composes is no failure.
        if (fair) must(now().state === 'active' && now().proven === true, 'a session that answers rightly is verified');
        else alone.push(now());
      } finally { await app.close(); s.db.close(); }
    }
    expect(alone).toEqual([{ state: 'active', proven: false }]);
  });

  // @promise OVD-S219
  it('a renewed session whose card holds nothing fair to ask goes back to work not verified, with no failure and no safeguard', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const rig = (id: string) => {
      let chance = 1; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
      const acts: string[] = []; const latches: string[] = [];
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const generation = () => { const r = s.liveGenerations(); return r.ok ? r.rows[0] : undefined; };
      const pass = (): void => {
        wall += 1_000;
        // The session is idle, and its programme's ready list reads and holds nothing: what the lane asks before it wakes a coordinator.
        const idle = { usage: { kind: 'absent' }, turn: { ok: false, reason: 'absent' }, compactions: { kind: 'absent' }, behind: { kind: 'measured', value: false }, drain: { held: false } } as unknown as GenReadings;
        const r = generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries,
          latch: (cause) => { latches.push(cause); return { ok: true }; },
          readyListOf: () => ({ kind: 'read', ready: [], notReady: new Map(), progress: new Map(), counts: { skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 }, hasCurrentPhase: true }) },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map([[generation()?.id ?? 0, idle]]), names: [], listedAt: wall + 1 });
        acts.push(...r.planned.map((p) => p.act.kind));
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const note = (next: string): boolean => {
        wall += 1_000;
        return s.appendNote({ identity: id, sessionId: id, generationId: generation()?.id ?? null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises: null, closes: false, at: wall }).ok;
      };
      // What the fleet frame says of the session's generation, assembled over a registry of this one session held in memory.
      const frame = async (): Promise<{ readonly kind?: string; readonly notVerified?: { readonly why: string } }> => {
        const cfg = loadConfig({ CCRC_HOME: '/nonexistent/fixture', CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') });
        const kept = new Map(Object.entries({ uuid, wrapper: 'lane-a', project: 'project-a', workdir: '/nonexistent/fixture/project-a', started: '1' }).map(([k, v]) => [path.join(cfg.registryDir, `${id}.${k}`), v]));
        const io = { ...localIO, readdir: async (p: string) => (p === cfg.registryDir ? [...kept.keys()].map((k) => path.basename(k)) : localIO.readdir(p)),
          readFileMeasured: async (p: string) => { const content = kept.get(p); return content === undefined ? localIO.readFileMeasured(p) : { ok: true as const, content }; } };
        const rows = await assembleFleet(io, cfg, new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), liveStateReaderOver(io), Math.floor(wall / 1_000), { coord: s });
        return (rows.find((x) => x.id === id)?.generation ?? {}) as { kind?: string; notVerified?: { why: string } };
      };
      const now = () => ({ state: generation()?.state, proven: generation()?.proven });
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.setLaneArm(CONTINUITY_LANE, 'live', 1);
      registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
        gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
        cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
        operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
      return { s, acts, latches, pass, begin, readCard, asked, answer, note, frame, now, later: (ms: number) => { wall += ms; }, at: () => wall, close: async () => { await app.close(); s.db.close(); } };
    };
    const overlord = (r: ReturnType<typeof rig>) => r.s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
      VALUES (1, 'overlord-quiet-otter', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
    const open: ReturnType<typeof rig>[] = [];
    // Every arm runs, with its controls, before the one comparison at the end.
    const seen: unknown[] = []; const why = async (r: ReturnType<typeof rig>): Promise<boolean> => /\S/.test((await r.frame()).notVerified?.why ?? '');
    const fresh = (id: string): ReturnType<typeof rig> => { const r = rig(id); open.push(r); return r; };
    try {
      const a = fresh('overlord-quiet-otter'); overlord(a);
      // An earlier renewal of this session failed: its item is open and its safeguard stands.
      const failedBefore = (r: ReturnType<typeof rig>): void => { r.s.raiseItem({ program: 'overlord', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: renewalItemPrefix('overlord-quiet-otter', 1), why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, r.at()); };
      failedBefore(a);
      a.s.db.exec("INSERT INTO overlord_latches (cause, cap, detail, raisedAt, raisedBy) VALUES ('probes-failed-twice', 'chat', 'd', 1, 'lane')");
      const earlier = () => ({ items: a.s.db.prepare('SELECT closedAt FROM operator_items').all().map((x) => x['closedAt']),
        safeguards: a.s.db.prepare('SELECT clearedAt FROM overlord_latches').all().map((x) => x['clearedAt']), settling: a.acts.filter((x) => x === 'settle-item') });
      a.begin('startup');
      a.begin('clear');
      must((await a.readCard()).includes('No unsettled operator messages, notes or checkpoint'), 'the fresh conversation\'s card holds nothing');
      a.pass(); a.pass();
      const after = { asked: a.asked().length, ...a.now() };
      // An hour on, past every deadline of the walk.
      a.later(3_600_000); a.pass();
      // Holds today: nothing is asked, the session is back at work, and no failure item or safeguard is raised.
      must(after.asked === 0 && after.state === 'active' && a.now().state === 'active', 'nothing is asked and the session is back at work');
      must(!a.acts.includes('raise-item') && a.latches.length === 0, 'no failure item and no safeguard is raised');
      // It settles nothing the earlier failure left, and the fleet frame says that the session is not verified, and why.
      seen.push({ arm: 'nothing fair', after, later: a.now(), raised: [...a.acts.filter((x) => x === 'raise-item'), ...a.latches], earlier: earlier(), why: await why(a) });

      // The same frame says nothing of the kind for a session whose check passed.
      const b = fresh('overlord-quiet-otter'); overlord(b);
      for (const next of ['merge the wave', 'ask the operator', 'send the review']) must(b.note(next), 'a note is written');
      b.begin('startup'); await b.readCard(); b.pass(); b.pass();
      must(await b.answer((q) => q.expected) === 'passed', 'the right answers pass'); b.pass();
      seen.push({ arm: 'passed', ...b.now(), kind: (await b.frame()).kind, says: 'notVerified' in await b.frame() });

      // A coordinator carries on in the same way: its held message is let through, it is woken to its work, and nothing is raised.
      const c = fresh('lane-a-project-a');
      c.s.db.exec("UPDATE programs SET coordinator = 'lane-a-project-a' WHERE slug = 'prog-a'");
      // Two open runs of one programme, one note and one message: rows on its card, and none of them enough for a question.
      for (const wave of [1, 2]) c.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', 'lane-a-project-a', 1, 'work')").run(wave);
      must(c.note('merge the wave'), 'a note is written');
      const mail = c.s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: 'lane-a-project-a', runId: null, kind: 'status', subject: 'status', body: 'b', artifacts: [] });
      const delivery = c.s.queueDelivery(mail.id, 'lane-a-project-a', '<mail/>').id;
      const held = (): boolean => renewalHoldsMail(c.now().state, { fromId: 'lane-c-project-a', subject: 'status' });
      c.begin('startup');
      must((await c.readCard()).includes('role coordinator') && held() && !c.acts.includes('wake'), 'the coordinator\'s message is held and it is not woken while it is checked');
      c.pass(); c.pass();
      const through = { asked: c.asked().length, held: held() };
      c.s.markDelivered(delivery, c.at()); c.pass();
      c.later(3_600_000); c.pass();
      // The wake is what carries a coordinator on: a planned `resume-work` types nothing for its role, so it is not asked for.
      seen.push({ arm: 'a coordinator', through, ...c.now(), woken: c.acts.includes('wake'),
        raised: [...c.acts.filter((x) => x === 'raise-item' || x === 'settle-item'), ...c.latches], why: await why(c) });

      // What the card was drawn from cannot be read: the check waits and tries again, and only its time limit ends it.
      for (const mended of [true, false]) {
        const d = fresh('overlord-quiet-otter'); overlord(d); failedBefore(d);
        for (const next of ['merge the wave', 'ask the operator', 'send the review']) must(d.note(next), 'a note is written');
        d.begin('startup'); await d.readCard();
        const facts = d.s.db.prepare('SELECT facts FROM continuity_snapshots').get()?.['facts'] as string;
        d.s.db.exec("UPDATE continuity_snapshots SET facts = '{'");
        d.pass(); d.pass(); d.pass();
        const waits = { asked: d.asked().length, ...d.now() };
        if (mended) { d.s.db.prepare('UPDATE continuity_snapshots SET facts = ?').run(facts); d.pass(); }
        else { d.later(3_600_000); d.pass(); d.pass(); }
        const ends = { waits, asks: d.asked().length > 0, ...d.now(), raised: [...d.acts.filter((x) => x === 'raise-item' || x === 'settle-item'), ...d.latches] };
        seen.push(mended ? { arm: 'unread, then read', ...ends } : { arm: 'never read', ...ends, why: await why(d) });
      }
      const waits = { asked: 0, state: 'probing', proven: false };
      expect(seen).toEqual([
        { arm: 'nothing fair', after: { asked: 0, state: 'active', proven: false }, later: { state: 'active', proven: false }, raised: [],
          earlier: { items: [null], safeguards: [null], settling: [] }, why: true },
        { arm: 'passed', state: 'active', proven: true, kind: 'live', says: false },
        { arm: 'a coordinator', through: { asked: 0, held: false }, state: 'active', proven: false, woken: true, raised: [], why: true },
        { arm: 'unread, then read', waits, asks: true, state: 'probing', proven: false, raised: [] },
        { arm: 'never read', waits, asks: false, state: 'active', proven: false, raised: [], why: true },
      ]);
    } finally { for (const r of open) await r.close(); }
  });

  // @promise OVD-S220
  it('an answer that cannot be judged is not measured: the check is not passed, and the renewal is not failed for it', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    let chance = 1;
    const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
    const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
    let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
    const acts: string[] = []; const latches: string[] = [];
    const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
      uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
    const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
    const pass = (): void => {
      wall += 1_000;
      const r = generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries,
        latch: (cause) => { latches.push(cause); return { ok: true }; } },
      { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: wall + 1 });
      acts.push(...r.planned.map((p) => p.act.kind));
    };
    const begin = (source: string): void => {
      starts += 1; wall += 1_000;
      s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
      pass();
    };
    const readCard = async (): Promise<string> => {
      wall += 1_000;
      let text = ''; let hash = '';
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
        const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
        pages = b.pages; hash = b.hash; text += b.text;
      }
      return text;
    };
    const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
    const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
      const rows = asked(); wall += 1_000;
      const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
        payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
      return (res.json() as { verdict: string }).verdict;
    };
    const note = (next: string, revises: number | null = null): number => {
      wall += 1_000;
      const live = s.liveGenerations();
      const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
      return r.ok ? r.id : 0;
    };
    const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
    // What the fleet frame says of the session's generation, assembled over a registry of this one session held in memory.
    const frame = async (): Promise<{ readonly kind?: string; readonly notVerified?: { readonly why: string } }> => {
      const cfg = loadConfig({ CCRC_HOME: '/nonexistent/fixture', CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') });
      const kept = new Map(Object.entries({ uuid, wrapper: 'lane-a', project: 'project-a', workdir: '/nonexistent/fixture/project-a', started: '1' }).map(([k, v]) => [path.join(cfg.registryDir, `${id}.${k}`), v]));
      const io = { ...localIO, readdir: async (p: string) => (p === cfg.registryDir ? [...kept.keys()].map((k) => path.basename(k)) : localIO.readdir(p)),
        readFileMeasured: async (p: string) => { const content = kept.get(p); return content === undefined ? localIO.readFileMeasured(p) : { ok: true as const, content }; } };
      const rows = await assembleFleet(io, cfg, new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), liveStateReaderOver(io), Math.floor(wall / 1_000), { coord: s });
      return (rows.find((x) => x.id === id)?.generation ?? {}) as { kind?: string; notVerified?: { why: string } };
    };
    try {
      s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
        VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.setLaneArm(CONTINUITY_LANE, 'live', 1);
      registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
        gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
        cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
        operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
      // An earlier renewal of this session failed, and its item is open.
      s.raiseItem({ program: 'overlord', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: renewalItemPrefix(id, 1), why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
      const written = ['merge the wave', 'ask the operator', 'send the review'].map((next) => note(next));
      must(written.every((x) => x > 0), 'three notes are written');
      begin('startup');
      await readCard(); pass(); pass();
      must(asked().length > 0 && asked().every((q) => q.choices !== null), 'the notes on the card are asked about, with answers to choose from');
      // An answer that is only the mask fits every choice, so it proves nothing either way.
      // Holds today: the round is graded not measured, and the session is not verified by it.
      must(await answer(() => SECRET_MASK) === 'unmeasured', 'the round is graded not measured');
      pass();
      must(now().proven === false, 'the round does not count as passed');
      wall += 3_600_000; pass();
      // No item is raised and the earlier failure's is not settled, and the fleet frame says that the session is not verified, and why.
      const items = () => acts.filter((a) => a === 'raise-item' || a === 'settle-item'); const why = async (): Promise<boolean> => /\S/.test((await frame()).notVerified?.why ?? '');
      expect({ ...now(), items: items(), latches, why: await why() }).toEqual({ state: 'active', proven: false, items: [], latches: [], why: true });
      // The way to be verified stays open: the card is read again, a fair check follows it, and the right answers verify the session.
      // A later answer that cannot be judged either leaves the session as it was.
      expect(asked().length).toBe(0);
      for (const [say, verdict, proven] of [[SECRET_MASK, 'unmeasured', false], ['', 'passed', true]] as const) {
        note(`before the check that is ${verdict}`); await readCard(); pass(); pass();
        expect(now()).toEqual({ state: 'active', proven: false });
        expect(await answer((q) => say || q.expected)).toBe(verdict);
        pass();
        expect(now()).toEqual({ state: 'active', proven });
        if (!proven) expect({ items: items(), latches, why: await why() }).toEqual({ items: [], latches: [], why: true });
      }
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S221
  it('a fair question answered wrongly still fails the renewal when the next round has nothing fair to ask', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // The first start round rests on the card read that opened the check. The second takes account of the card as it was read again:
    // the specification has a wrong answer followed by a round with nothing fair to ask, and since the first read had a fair question
    // and does not change, only a newer read can leave none. So here the second round has nothing fair to ask, although the first
    // read still holds the notes. In the last arm the notes are still there, and it is the answer to the second round that cannot be
    // judged: that measures nothing either.
    const ended: { state: string | undefined; proven: boolean | undefined }[] = [];
    const still: { asked: number; state: string | undefined; proven: boolean | undefined }[] = [];
    for (const second of ['left alone', 'answered', 'not judged'] as const) {
      let chance = 1;
      const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: wall + 1 });
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const note = (next: string, revises: number | null = null): number => {
        wall += 1_000;
        const live = s.liveGenerations();
        const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
        return r.ok ? r.id : 0;
      };
      const now = () => { const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; return { state: g?.state, proven: g?.proven }; };
      try {
        s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
          VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
        s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
        s.setLaneArm(CONTINUITY_LANE, 'live', 1);
        registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
          gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
          cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
          operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
        // Four sent messages, a second apart, which this card never shows: no check may fall back on them, at any reading.
        for (let i = 0; i < 4; i += 1) {
          wall += 1_000;
          const m = s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: id, runId: null, kind: 'status', subject: `s${i}`, body: 'b', artifacts: [] });
          s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(wall, m.id);
          s.queueDelivery(m.id, id, '<mail/>');
        }
        const written = ['merge the wave', 'ask the operator', 'send the review'].map((next) => note(next));
        must(written.every((x) => x > 0), 'three notes are written');
        begin('startup');
        must((await readCard()).includes('merge the wave'), 'the first card shows the notes');
        pass(); pass();
        must(asked().length > 0 && await answer(() => 'wrong') === 'failed', 'a fair question is answered wrongly');
        pass();
        if (second === 'not judged') note('close the round'); else for (const x of written) note('done', x);
        must((await readCard()).includes('merge the wave') === (second === 'not judged'), 'the card read again shows the notes in the last arm only');
        pass(); pass();
        if (second === 'not judged') must(await answer(() => SECRET_MASK) === 'unmeasured', 'the second round is graded not measured');
        // Whatever the next round still asks is answered rightly: a right answer to an unfair question must not undo the failure.
        if (second === 'answered' && asked().length > 0) await answer((q) => q.expected);
        pass();
        wall += 3_600_000; pass();
        // Holds today: with nothing answered in the next round, the wrong answer fails the renewal.
        if (second === 'left alone') must(now().state === 'degraded' && now().proven === false, 'the renewal fails when the next round is left alone');
        else ended.push(now());
        if (second === 'not judged') continue;
        // Read again an hour later, the card still shows nothing that can be asked fairly: that proves nothing, so it stays failed.
        must(!(await readCard()).includes('merge the wave'), 'the card read a third time shows no note');
        pass(); pass(); pass();
        still.push({ asked: asked().length, ...now() });
      } finally { await app.close(); s.db.close(); }
    }
    expect(ended).toEqual([{ state: 'degraded', proven: false }, { state: 'degraded', proven: false }]);
    expect(still).toEqual([{ asked: 0, state: 'degraded', proven: false }, { asked: 0, state: 'degraded', proven: false }]);
  });

  // @promise OVD-S222
  it('a session that is running and not verified is verified by a later fair check that passes', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // Both roles that are checked take the same way: an Overlord, whose live check is owed, and a coordinator, which owes none.
    const seen: unknown[] = [];
    for (const role of ['overlord', 'coordinator'] as const) {
      let chance = 1;
      const id = role === 'overlord' ? 'overlord-quiet-otter' : 'lane-a-project-a'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0;
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: wall + 1 });
      };
      const begin = (source: string): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        return text;
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      const answer = async (say: (q: { readonly expected: string }) => string): Promise<string> => {
        const rows = asked(); wall += 1_000;
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuid, roundId: rows[0]?.roundId, answers: rows.map((q) => ({ id: q.qid, answer: say(q) })) } });
        return (res.json() as { verdict: string }).verdict;
      };
      const note = (next: string, revises: number | null = null): number => {
        wall += 1_000;
        const live = s.liveGenerations();
        const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
        return r.ok ? r.id : 0;
      };
      // What the fleet frame says of the session's generation, assembled over a registry of this one session held in memory.
      const frame = async (): Promise<{ readonly kind?: string; readonly notVerified?: { readonly why: string } }> => {
        const cfg = loadConfig({ CCRC_HOME: '/nonexistent/fixture', CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') });
        const kept = new Map(Object.entries({ uuid, wrapper: 'lane-a', project: 'project-a', workdir: '/nonexistent/fixture/project-a', started: '1' }).map(([k, v]) => [path.join(cfg.registryDir, `${id}.${k}`), v]));
        const io = { ...localIO, readdir: async (p: string) => (p === cfg.registryDir ? [...kept.keys()].map((k) => path.basename(k)) : localIO.readdir(p)),
          readFileMeasured: async (p: string) => { const content = kept.get(p); return content === undefined ? localIO.readFileMeasured(p) : { ok: true as const, content }; } };
        const rows = await assembleFleet(io, cfg, new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), liveStateReaderOver(io), Math.floor(wall / 1_000), { coord: s });
        return (rows.find((x) => x.id === id)?.generation ?? {}) as { kind?: string; notVerified?: { why: string } };
      };
      // The session's state, and whether the frame says that it is not verified.
      const now = async () => {
        const r = s.liveGenerations(); const g = r.ok ? r.rows[0] : undefined; const f = await frame();
        return { state: g?.state, proven: g?.proven, frame: f.kind, says: 'notVerified' in f };
      };
      try {
        if (role === 'overlord') s.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
          VALUES (1, '${id}', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
        s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
        // Two open runs of one programme make the other session its coordinator, and are not enough for a question.
        if (role === 'coordinator') for (const wave of [1, 2]) s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, id);
        s.setLaneArm(CONTINUITY_LANE, 'live', 1);
        registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
          gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
          cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
          operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
        begin('startup');
        must((await readCard()).includes(`role ${role}`), `the ${role} reads its own card`); pass(); pass();
        const before = await now();
        // Read again with nothing fair on it, the card proves nothing, and a month does not either: the way to be verified has no time limit.
        await readCard(); pass(); pass(); wall += 30 * 86_400_000; pass();
        const nothing = { asked: asked().length, ...await now() };
        // A fair check answered wrongly leaves the session at work and not verified, and one reading of the card opens one check.
        for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(next);
        must((await readCard()).includes('merge the wave'), `the ${role}'s card read again shows three notes`);
        pass(); pass();
        const verdict = asked().length > 0 ? await answer(() => 'wrong') : 'no check';
        pass(); pass();
        const wrong = { verdict, asked: asked().length, ...await now() };
        note('close the round'); await readCard(); pass(); pass();
        const later = asked().length > 0 ? await answer((q) => q.expected) : 'no check';
        pass();
        seen.push({ role, before, nothing, wrong, later, after: await now() });
      } finally { await app.close(); s.db.close(); }
    }
    const unverified = { state: 'active', proven: false, frame: 'live', says: true };
    // Once the later check has passed, the frame no longer says that the session is not verified.
    expect(seen).toEqual(['overlord', 'coordinator'].map((role) => ({ role, before: unverified, nothing: { asked: 0, ...unverified },
      wrong: { verdict: 'failed', asked: 0, ...unverified }, later: 'passed', after: { state: 'active', proven: true, frame: 'live', says: false } })));
  });

  // @promise OVD-S224
  it('an Overlord whose live start is not verified has Chat only, with no safeguard to clear, until a fair live check passes', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const read: { arm: string; levels: string; checks: string }[] = [];
    const first = 'overlord-quiet-otter'; const second = 'overlord-brisk-heron';
    const actor = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
      .operator(gateActorOf('operator-a', '0123456789abcdef'));
    // Every arm opens its own copy of one migrated database: replaying the migrations for each would take most of the case's time.
    const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-shown-')); const migrated = path.join(dir, 'coord.db'); openCoordDb(migrated).close(); let copies = 0;
    const journal = { appendInTx: () => ({ ok: true, kind: 'appended', record: {} }) } as never;

    /** One installation: a designated Overlord whose chosen level is full, every cause but the generation's own lifted. */
    const open = (arm: string, renewal: 'live' | 'shadow') => {
      let chance = 2; let wall = 1_786_000_000_000; let ids = 0; let starts = 0; let notes = 0; let ops = 0;
      let id = first; let due = false; let given: GenReadings | null = null; let capped = false; let planned: ReturnType<typeof generationsPass>['planned'] = [];
      const uuids = new Map([[first, '11111111-1111-4111-8111-111111111111']]); const latches: string[] = []; const answers: RenewResult[] = []; const renewed: string[] = [];
      const levels: string[] = []; const checks: string[] = []; let items = 0;
      copies += 1; const own = path.join(dir, `arm-${copies}.db`); copyFileSync(migrated, own);
      let s = new CoordStore(openCoordDb(own)); let app = Fastify(); let proc = 1; const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map(); const memo = new Set<string>();
      // A context at its hard cap, in a session with nothing running: a renewal is due at once.
      const full: GenReadings = { usage: { kind: 'reading', uuid: null, usage: { ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: 900_000,
        ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false } }, compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
      behind: { kind: 'measured', value: false }, drain: { held: false } };
      const rows = () => { const r = s.liveGenerations(); return r.ok ? r.rows : []; };
      const pass = (times = 1): void => {
        for (let i = 0; i < times; i += 1) {
          wall += 1_000;
          planned = generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: `p${proc}`, log: () => undefined, retried, emptyTries,
            latch: (cause) => { latches.push(cause); return { ok: true }; } },
          { registry: [...uuids].map(([i2, uuid]) => ({ id: i2, uuid, lane: 'lane-a', child: { kind: 'none' as const } })), canRenew: true, listedAt: wall + 1,
            readings: new Map(due || given !== null ? rows().map((g) => [g.id, given ?? full] as const) : []) }).planned;
          items += planned.filter((p) => p.act.kind === 'raise-item').length;
        }
      };
      /** Take the planned acts on a host that answers a renewal from `answers`; no new conversation ever comes of one. `during` happens while
       *  the host is still answering. */
      const act = async (lasting = false, during = (): void => undefined): Promise<void> => { await runRenewalActs({ coord: s, now: () => wall, log: () => undefined, memo, mail: () => true,
        ...(lasting ? { beforeRenew: async () => ({ ok: false as const, step: 'designation' as const, detail: 'd', lasting }) } : {}),
        host: { renew: async (who: string) => { renewed.push(who); during(); return answers.shift() ?? { kind: 'started' }; }, deliver: async () => ({ kind: 'sent' }),
          contextUsage: async () => ({ kind: 'unmeasured', why: 'unread' }), receipt: async () => ({ kind: 'none' }) } as never }, planned); };
      const begin = (source = 'startup'): void => {
        starts += 1; wall += 1_000;
        const uuid = `${String(starts).repeat(8)}-1111-4111-8111-111111111111`; uuids.set(id, uuid);
        s.insertStart({ sessionId: id, reportId: `report-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const asked = () => { const r = s.openProbeRound(id); return r.ok ? r.rows : []; };
      /** Read the whole card, after three new notes when `fair`: with them it holds a fair question, with none it holds nothing to ask.
       *  `spoil` changes the record of that read before the lane sees it. */
      const readCard = async (fair: boolean, spoil = (): void => undefined): Promise<string> => {
        for (let i = 0; fair && i < 3; i += 1) {
          wall += 1_000; notes += 1;
          s.appendNote({ identity: id, sessionId: id, generationId: rows().find((g) => g.sessionId === id)?.id ?? null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next: `act ${notes}`, revises: null, closes: false, at: wall });
        }
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: id, byUuid: uuids.get(id) ?? '', page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
          pages = b.pages; hash = b.hash; text += b.text;
        }
        spoil();
        // The lane asks on its first or its second pass; the clock stops on the one that asked.
        pass(); if (asked().length === 0) pass();
        return text;
      };
      /** The open check answered, rightly unless `say` is given: its grade, or `none` when no check is open or the door refuses it. */
      const send = async (say?: string): Promise<string> => {
        const open2 = asked(); wall += 1_000;
        if (open2.length === 0) return 'none';
        const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/probe`, headers,
          payload: { byId: id, byUuid: uuids.get(id), roundId: open2[0]?.roundId, answers: open2.map((q) => ({ id: q.qid, answer: say ?? q.expected })) } });
        return (res.json() as { verdict?: string }).verdict ?? 'none';
      };
      const answer = async (say?: string): Promise<void> => { checks.push(await send(say)); };
      /** A fair check: the card read again, its question answered, and the lane's next passes. */
      const check = async (say?: string): Promise<void> => { await readCard(true); await answer(say); pass(2); };
      const words = ['overlord-route-v1', 'overlord-answer-v1']; const lifted = () => 'lifted' as const;
      const level = (): string => {
        const r = ladderRead(s, { ...ladderConditionInputs({ coord: s, serverCaps: words }), 'off-model': lifted, 'launch-profile-unengaged': lifted, 'rung-word-missing': lifted,
          'shared-user': () => (capped ? 'standing' : 'lifted'), 'load-past-95': lifted, 'no-witness-since-boot': lifted }, NO_WITNESS_YET, words);
        return r.kind === 'measured' && r.rows.standing.length === 0 && latches.length === 0 ? r.effective.rung : 'a safeguard';
      };
      const look = (): void => { levels.push(level()); };
      /** The level at once, after the lane's next pass and after three more. */
      const watch = (): void => { look(); pass(); look(); pass(3); look(); };
      const turn = (to: 'live' | 'shadow', after = 1_000): void => { wall += after; s.setLaneArm(CONTINUITY_LANE, to, wall); };
      const designate = (who: string): void => { ops += 1;
        must(s.designatePending(journal, { sessionId: who, deadlineAt: wall + 1e9, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, actor, at: wall, opKey: `op-${ops}` }).ok, 'an attempt is recorded'); };
      const bind = (): void => { const r = s.goLive(journal, id, uuids.get(id) ?? 'none', wall); must(r.ok && r.changed, 'the designation goes live'); };
      s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
      s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
      turn(renewal); designate(first); bind();
      const serve = (): void => registerContinuityRoutes(app, { coord: s, mailToken: () => 'f'.repeat(64), attribute: async () => ({ ok: true }), attributeReader: async () => ({ ok: true }), wall: () => wall,
        gate: async () => ({ kind: 'pass', caller: {} as never, generation: null }), setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
        cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'value', v: 'inc-1' }), declaredIntent: () => false },
        operatorModel: () => ({ unsettledFacts: () => ({ kind: 'measured', value: [] }), messageSessionOf: () => ({ kind: 'unmeasured', why: 'no store' }) }) });
      serve();
      return { db: () => s.db, now: () => wall, begin, pass, act, readCard, asked, send, answer, check, look, watch, turn, designate, bind, rows, renewed,
        /** The generation's state and whether it is proven, and that the lane planned a failure item, if it ever did. */
        record: (): void => { const g = rows()[0]; checks.push(`${g?.state} ${g?.proven}${items === 0 ? '' : ' with an item'}`); },
        as: (who: string): void => { id = who; }, say: (what: string): void => { checks.push(what); }, cap: (on: boolean): void => { capped = on; }, later: (ms: number): void => { wall += ms; },
        /** A renewal falls due, and the host will answer it so. */
        renewalDue: (say: RenewResult): void => { answers.push(say); due = true; pass(); must(rows()[0]?.state === 'draining', `${arm}: a renewal began`); },
        renewalOver: (): void => { due = false; },
        /** What the lane reads of every session from now on, or nothing. */
        give: (reading: GenReadings | null): void => { given = reading; },
        /** The server stops, and starts again on its database file with nothing kept in memory. */
        restart: async (): Promise<void> => { await app.close(); s.db.close(); s = new CoordStore(openCoordDb(own)); app = Fastify(); serve(); proc += 1; retried.clear(); emptyTries.clear(); memo.clear(); },
        /** The safeguard a start that failed twice raises, as today; the operator clears it. */
        cleared: (): void => { must(latches.splice(0).join() === 'probes-failed-twice', `${arm}: a start that fails twice raises its safeguard`); },
        move: (who: string): void => { must(s.rebindPending({ sessionId: who, deadlineAt: wall + 1e9, actor, at: wall }).ok, 'a move is recorded'); id = who; },
        retire: (): void => { ops += 1; must(s.retire(journal, { actor, at: wall, opKey: `op-${ops}` }).ok, 'the Overlord is retired'); },
        done: async (): Promise<void> => { read.push({ arm, levels: levels.join(' '), checks: checks.join(' ') }); await app.close(); s.db.close(); } };
    };
    /** A live start whose card holds nothing fair to ask. */
    const unverified = async (arm: string) => { const f = open(arm, 'live'); f.begin(); await f.readCard(false); return f; };
    /** A live start with a fair question, answered rightly. */
    const verified = async (arm: string, renewal: 'live' | 'shadow' = 'live') => { const f = open(arm, renewal); f.begin(); await f.check(); f.look(); return f; };

    try {
      // Renewal off, and on again; then a fair live check gives back the level the operator chose, under every other cap.
      const a = await unverified('off and on'); a.look(); a.turn('shadow'); a.watch(); a.turn('live'); a.watch(); await a.check(); a.look(); a.cap(true); a.look(); await a.done();
      const a2 = await unverified('off twice'); a2.turn('shadow'); a2.pass(); a2.turn('live'); a2.pass(); a2.turn('shadow'); a2.watch(); a2.turn('live'); a2.pass(); await a2.check(); a2.look(); await a2.done();
      // Off while the live start is still running: before its card is read, with its question open, and after one wrong answer. A rehearsal's
      // pass ends nothing. What an open question is told once renewal is off is not in the specification, so that answer is not recorded.
      for (const running of ['no card yet', 'a question open', 'one wrong answer']) {
        const f = open(`off during a start: ${running}`, 'live'); f.begin(); if (running === 'a question open') await f.readCard(true); if (running === 'one wrong answer') await f.check('wrong');
        f.look(); f.turn('shadow'); f.watch(); await f.readCard(true); if (running === 'a question open') await f.send(); else await f.answer(); f.watch(); await f.done();
      }
      // A new start while renewal is off, and that rehearsal's own pass.
      for (const source of ['startup', 'clear', 'resume']) {
        const f = await unverified(`a new start while off: ${source}`); f.turn('shadow'); f.pass(); f.begin(source); f.look(); await f.check(); f.watch();
        f.turn('live'); f.watch(); await f.check(); f.look(); await f.done();
      }
      // A later check while renewal is off opens because of the debt, and its pass is a rehearsal's: the debt stands until a live one.
      const z = await unverified('a rehearsed later check'); z.turn('shadow'); z.pass(); await z.check(); z.watch(); z.turn('live'); z.pass(); z.look(); await z.check(); z.look(); await z.done();
      // The debt alone opens the next one too, when the rehearsed pass left nothing else on the record; a second pass ends no more than the first.
      const z2 = await unverified('a second later check while off'); z2.turn('shadow'); z2.pass(); await z2.check(); await z2.check(); z2.watch(); await z2.done();
      // Nor does a check of another kind, asked after a compaction and passed while renewal is off.
      const cp = await unverified('a compaction check passed in a rehearsal'); cp.turn('shadow'); cp.pass(); await cp.check();
      const line = { at: cp.now() + 1_000, trigger: 'auto', transcript: null, scope: 'main' };
      cp.give({ usage: { kind: 'absent' }, turn: { ok: false, reason: 'absent' }, behind: { kind: 'measured', value: false }, drain: { held: false },
        compactions: { kind: 'lines', lines: [{ ...line, phase: 'pre' }, { ...line, phase: 'post' }], skipped: 0, eventsAbsent: false } } as unknown as GenReadings);
      cp.later(5_000); cp.pass(2); must(cp.asked()[0]?.kind === 'compaction', 'a check after a compaction is open');
      await cp.readCard(true); await cp.answer(); cp.pass(2); cp.give(null); cp.look(); cp.begin(); cp.watch(); await cp.done();
      // Nor does what follows a rehearsed pass, once or twice: a server restart, a new start, a move, or a retirement and a new designation.
      // Once a live check has paid the debt, none of them brings it back.
      for (const next of ['restart', 'a new start', 'a move', 'a retirement']) {
        const f = await unverified(`${next} after a rehearsed pass`); f.turn('shadow'); f.pass(); await f.check();
        const step = async (who: string): Promise<void> => {
          if (next === 'restart') await f.restart(); else if (next === 'a move') f.move(who); else if (next === 'a retirement') { f.retire(); f.pass(); f.as(who); f.designate(who); }
          if (next !== 'restart') f.begin(); if (next === 'a move' || next === 'a retirement') f.bind(); f.pass(); f.look();
        };
        await step(second); await step(first); f.turn('live'); if (next === 'restart') await f.restart(); f.pass(); f.look(); await f.check(); f.look();
        f.turn('shadow'); await step(second); await f.done();
      }
      // Nor, with renewal on, does turning it off and on again, or a server restart: what was paid stays paid.
      const v = await verified('verified live, off and on'); v.turn('shadow'); v.pass(); v.turn('live'); v.watch(); await v.done();
      const w = await unverified('restart while live after paid'); await w.check(); w.look(); await w.restart(); w.pass(); w.look(); await w.done();
      // Only ever rehearsed: nothing is owed. While renewal is on it is not verified, and off again before a live start the level is read again.
      const b = await verified('only rehearsed', 'shadow'); b.watch(); b.turn('live'); b.watch(); b.turn('shadow'); b.watch(); await b.done();
      const c = open('only rehearsed, nothing fair to ask', 'shadow'); c.begin(); c.look(); await c.readCard(false); c.watch(); await c.done();
      // Later wrong answers are no failed rehearsal, and one given while renewal is on leaves no debt behind; a rehearsal that failed holds Chat
      // only, as today, until a right answer.
      const c2 = open('only rehearsed, two wrong later answers', 'shadow'); c2.begin(); await c2.readCard(false); await c2.check('wrong'); await c2.check('wrong'); c2.watch(); await c2.done();
      const c3 = await verified('only rehearsed, a wrong answer while live', 'shadow'); c3.turn('live'); c3.pass(); await c3.check('wrong'); c3.look(); c3.turn('shadow'); c3.watch(); await c3.done();
      const c4 = open('a rehearsal that failed', 'shadow'); c4.begin(); await c4.check('wrong'); c4.look(); await c4.check('wrong'); c4.watch(); await c4.check(); c4.look(); await c4.done();
      const c5 = open('a rehearsal that failed, then live', 'shadow'); c5.begin(); await c5.check('wrong'); await c5.check('wrong'); c5.turn('live'); c5.watch(); await c5.done();
      const c6 = open('a rehearsal that ran out of time', 'shadow'); c6.begin(); c6.later(3_600_000); c6.pass(2); c6.watch(); await c6.done();
      // A check whose question and answer span a change of the switch does not count, and another one is opened: also when the switch
      // moved off and on in the very millisecond of the question, before the lane's next pass, and when it moved between the answer and
      // the pass that records it. A change may also close the open round, and the specification does not say what a question answered across
      // one is told: that answer is sent and not recorded. With no change the same answer counts.
      for (const of of ['the start', 'a later check']) {
        for (const change of ['a change', 'a change at once', 'off at the answer', 'a change after the answer', 'off when it is recorded', 'no change']) {
          const f = of === 'the start' ? open(`${change} during ${of}`, 'live') : await unverified(`${change} during ${of}`); if (of === 'the start') f.begin();
          await f.readCard(true); const at = f.asked()[0]?.askedAt; const step = change === 'a change at once' ? 0 : 1_000;
          if (at !== f.now()) f.say('no question at this moment');
          const across = async (): Promise<void> => { await f.send(); };
          const answered = change === 'no change' || change === 'a change after the answer' || change === 'off when it is recorded'; if (answered) await f.answer();
          if (change !== 'no change') { f.turn('shadow', step); if (change === 'off at the answer') await across(); if (change === 'off when it is recorded') f.pass(); f.turn('live', step); }
          if (!answered && change !== 'off at the answer') await across();
          f.watch(); if (change !== 'no change') { await f.check(); f.look(); } await f.done();
        }
      }
      // Nor does a question asked in a rehearsal count once renewal is live: turned live before the answer, in the question's own
      // millisecond too, or between the answer and the pass that records it.
      for (const of of ['the start', 'a later check']) {
        for (const change of ['asked while off, answered live', 'asked while off, live at once', 'answered while off, recorded live']) {
          const f = of === 'the start' ? open(`${change}: ${of}`, 'shadow') : await unverified(`${change}: ${of}`); if (of === 'the start') f.begin(); else { f.turn('shadow'); f.pass(); }
          await f.readCard(true); if (f.asked()[0]?.askedAt !== f.now()) f.say('no question at this moment');
          const answered = change === 'answered while off, recorded live'; if (answered) await f.answer();
          f.turn('live', change === 'asked while off, live at once' ? 0 : 1_000);
          if (!answered) await f.send();
          f.watch(); await f.check(); f.look(); await f.done();
        }
      }
      // Nor does one that spans a change and a server restart, with the question open over both.
      const cr = open('a change and a restart with a question open', 'live'); cr.begin(); await cr.readCard(true); must(cr.asked().length > 0, 'a question is open'); cr.turn('shadow'); cr.turn('live'); await cr.restart();
      await cr.send(); cr.pass(2); cr.look(); cr.turn('shadow'); cr.watch(); cr.begin(); cr.watch(); await cr.done();
      // A live check that is answered and not passed ends nothing: wrong, or not to be judged, at the start and later. A right one then does.
      for (const [say, how] of [['wrong', 'answered wrongly'], [SECRET_MASK, 'not judged']] as const) {
        const f = await unverified(`a later check ${how}`); await f.check(say); f.watch(); f.turn('shadow'); f.watch(); f.turn('live'); f.pass(); await f.check(); f.look(); await f.done();
      }
      // Nor does a live answer that cannot be judged when a rehearsed pass came before it.
      const nj = await unverified('not judged after a rehearsed pass'); nj.turn('shadow'); nj.pass(); await nj.check(); nj.turn('live'); nj.pass(); await nj.check(SECRET_MASK); nj.look();
      nj.turn('shadow'); nj.watch(); nj.begin(); nj.watch(); await nj.done();
      // Nor does a start that is not measured for either other reason: its read has no record of the sections it showed, as a build before this
      // change stored it, or what its card was drawn from could not be read before the time limit.
      for (const why of ['no record of what was shown', 'facts never readable']) {
        const f = open(`the start not measured: ${why}`, 'live'); f.begin();
        await f.readCard(true, () => {
          if (why === 'facts never readable') { f.db().exec("UPDATE continuity_snapshots SET facts = '{'"); return; }
          const old = f.db().prepare('SELECT sessionId, uuid, snapshotId, hash, pages, at FROM continuity_card_reads ORDER BY id DESC').get() as Record<string, string | number>;
          f.db().exec('DELETE FROM continuity_card_reads');
          f.db().prepare('INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at) VALUES (?, ?, ?, ?, ?, ?)').run(...['sessionId', 'uuid', 'snapshotId', 'hash', 'pages', 'at'].map((k) => old[k] ?? null));
        });
        if (f.asked().length > 0) f.say('asked'); if (why === 'facts never readable') { f.later(3_600_000); f.pass(2); }
        f.look(); f.turn('shadow'); f.watch(); await f.done();
      }
      // A second wrong later answer is no failed start: the session stays running and not verified, with no failure item and no safeguard, so a
      // right one still gives the level back by itself.
      const y = await unverified('two wrong later answers'); await y.check('wrong'); y.look(); await y.check('wrong'); y.watch(); y.record(); await y.check(); y.look(); await y.done();
      const g = open('the start not judged', 'live'); g.begin(); await g.check(SECRET_MASK); g.watch(); g.turn('shadow'); g.watch(); g.turn('live'); g.pass(); await g.check(); g.look(); await g.done();
      const h = open('the start answered wrongly, then rightly', 'live'); h.begin(); await h.check('wrong'); h.look(); await h.check(); h.look(); await h.done();
      // A start that failed: once its safeguard is cleared the check is still owed, and a later right answer ends the debt.
      const k = open('the start failed', 'live'); k.begin(); await k.check('wrong'); k.look(); await k.check('wrong'); k.cleared(); k.watch(); k.turn('shadow'); k.watch(); k.turn('live'); k.pass(); await k.check(); k.look(); await k.done();
      // One that ran out of time, its card never read, owes its check too.
      const t = open('a live start runs out of time', 'live'); t.begin(); t.later(3_600_000); t.pass(2); t.look(); t.turn('shadow'); t.watch(); t.begin(); await t.check(); t.look(); await t.done();
      // So does one that failed in either other way, read as above after a new start: a failed start holds Chat only by itself.
      for (const failed of ['answered wrongly twice', 'its question never answered']) {
        const f = open(`a failed live start, then a new one: ${failed}`, 'live'); f.begin();
        if (failed === 'answered wrongly twice') { await f.check('wrong'); await f.check('wrong'); f.cleared(); } else { await f.readCard(true); f.later(3_600_000); f.pass(2); }
        f.turn('shadow'); f.pass(); f.begin(); await f.check(); f.look(); await f.done();
      }
      // Nor does a failed start's later check end it when its question and answer span a change of the switch.
      const kr = open('a change during the later check of a failed live start', 'live'); kr.begin(); await kr.check('wrong'); await kr.check('wrong'); kr.cleared();
      await kr.readCard(true); if (kr.asked()[0]?.askedAt !== kr.now()) kr.say('no question at this moment'); kr.turn('shadow'); kr.turn('live'); await kr.send(); kr.watch(); await kr.done();
      // The server restarts: while the start runs, once it ended not verified, and once the old conversation ended.
      const r1 = open('a server restart during the start', 'live'); r1.begin(); await r1.restart(); r1.look(); r1.turn('shadow'); r1.watch(); r1.turn('live'); r1.pass(); await r1.check(); r1.look(); await r1.done();
      const r2 = await unverified('a server restart after the start'); await r2.restart(); r2.look(); r2.turn('shadow'); await r2.restart(); r2.watch(); r2.begin(); r2.watch(); await r2.done();
      const r3 = await verified('a server restart after the old conversation ended'); r3.renewalDue({ kind: 'started' }); r3.pass(); await r3.act();
      must(r3.renewed.length === 1 && r3.rows()[0]?.hostEnded === true, 'the host ended the old conversation'); r3.renewalOver(); await r3.restart(); r3.look(); r3.turn('shadow'); r3.watch(); r3.begin(); r3.watch(); await r3.done();
      // A live renewal that ended the old conversation, and no new one came: off, then a start by hand.
      for (const off of ['at once', 'after it failed', 'with a new start in the same pass']) {
        const f = await verified(`the old conversation ended, off ${off}`); f.renewalDue({ kind: 'started' }); f.pass(); f.look(); await f.act();
        must(f.renewed.length === 1 && f.rows()[0]?.hostEnded === true, 'the host ended the old conversation'); f.renewalOver(); f.look();
        if (off === 'after it failed') { f.later(600_000); f.pass(); must(f.rows()[0]?.state === 'degraded', 'the renewal failed'); }
        f.turn('shadow'); f.look(); if (off === 'with a new start in the same pass') f.begin(); else { f.pass(); f.look(); } f.begin(); f.watch(); await f.done();
      }
      // The same when renewal is turned off while the host is still answering: the renewal that ends the conversation is a live one.
      const hs = await verified('off while the host answers'); hs.renewalDue({ kind: 'started' }); hs.pass(); await hs.act(false, () => hs.turn('shadow'));
      must(hs.renewed.length === 1, 'the host was asked once'); hs.renewalOver(); hs.look(); hs.pass(); hs.look(); hs.begin(); hs.watch(); await hs.done();
      // Nor did one come when the host answers that the old conversation ended and that it could not wake a fresh one.
      for (const kind of ['wake-failed', 'wake-unrestored'] as const) {
        const f = await verified(`the old conversation ended, ${kind}`); f.renewalDue({ kind }); f.pass(); await f.act(); must(f.renewed.length === 1, 'the host was asked once');
        f.renewalOver(); f.pass(); f.turn('shadow'); f.pass(); f.begin(); f.watch(); await f.done();
      }
      // One that stopped before the old conversation ended owes nothing.
      for (const stopped of ['refused', 'switched off']) {
        const f = await verified(`stopped before the end: ${stopped}`); f.renewalDue({ kind: 'refused', reason: 'busy' });
        if (stopped === 'refused') { f.pass(); await f.act(); must(f.renewed.length === 1, 'the host was asked once'); }
        f.renewalOver(); f.pass(); f.look(); f.turn('shadow'); f.watch(); f.begin(); f.watch(); await f.done();
      }
      // Nor does it end a debt that already stands, after a rehearsed pass. The new start is what shows it where a stopped renewal fails the
      // session, which then holds Chat only by itself.
      for (const stopped of ['refused', 'switched off', 'refused for good']) {
        const f = await unverified(`standing debt, renewal ${stopped}`); f.turn('shadow'); f.pass(); await f.check(); f.turn('live'); f.pass(); f.look();
        f.renewalDue({ kind: 'refused', reason: 'busy' }); if (stopped !== 'switched off') { f.pass(); await f.act(stopped === 'refused for good'); must(stopped !== 'refused' || f.renewed.length === 1, 'the host was asked once'); }
        f.renewalOver(); f.pass(); if (stopped === 'refused for good') must(f.rows()[0]?.state === 'degraded', 'a lasting refusal fails the renewal');
        f.turn('shadow'); f.watch(); f.begin(); f.look(); await f.done();
      }
      // The debt is the Overlord's: on another session, or designated again after a retire, it is still owed.
      for (const how of ['moved', 'moved before its start', 'retired']) {
        const f = await unverified(`the Overlord ${how}`); f.turn('shadow'); f.pass();
        if (how === 'retired') { f.retire(); f.pass(); f.as(second); f.designate(second); } else f.move(second);
        if (how !== 'moved before its start') f.begin();
        f.bind(); f.watch(); if (how === 'moved before its start') f.begin();
        await f.check(); f.watch(); f.turn('live'); f.pass(); await f.check(); f.look(); await f.done();
      }
      // A move or a new designation while renewal is on is a live start of the Overlord, though its session starts before it is bound.
      for (const how of ['moved', 'retired']) {
        const f = await verified(`a verified Overlord ${how} while live`); if (how === 'retired') { f.retire(); f.pass(); f.as(second); f.designate(second); } else f.move(second);
        f.begin(); f.bind(); f.pass(); f.look(); f.turn('shadow'); f.watch(); await f.done();
      }
      // Retired between the end of the old conversation and a new one: the debt began at that end, so it is carried as well.
      const u = await verified('host ended, off, retire, designate'); u.renewalDue({ kind: 'started' }); u.pass(); await u.act(); u.renewalOver();
      u.turn('shadow'); u.retire(); u.pass(); u.as(second); u.designate(second); u.begin(); u.bind(); u.watch(); await u.done();
      // Beside a verified Overlord a coordinator goes back to work not verified: that is not the Overlord's, so its level stays.
      const e = await verified('a coordinator beside it'); const other = 'lane-a-project-a'; e.as(other);
      for (const wave of [1, 2]) e.db().prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, other);
      e.begin(); must((await e.readCard(false)).includes('role coordinator'), 'the coordinator reads its own card'); e.watch();
      const beside = e.rows().find((g) => g.sessionId === other); e.say(`${beside?.state} ${beside?.proven}`); await e.done();
      // Nor is another session's passed live check the Overlord's: the Overlord still owes its own.
      const ot = await unverified('another session passes a live check'); ot.as(other);
      for (const wave of [1, 2]) ot.db().prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, other);
      ot.begin(); await ot.check(); must(ot.rows().find((g) => g.sessionId === other)?.proven === true, 'the other session is verified'); ot.as(first); ot.look(); ot.turn('shadow'); ot.watch(); await ot.done();
      // A verified Overlord's next live start owes a check of its own, and passing it pays the debt in full, whichever way it began: at
      // the end of the old conversation, or with a start by hand.
      const n1 = await verified('a verified Overlord renewed'); n1.renewalDue({ kind: 'started' }); n1.pass(); await n1.act();
      must(n1.renewed.length === 1 && n1.rows()[0]?.hostEnded === true, 'the host ended the old conversation'); n1.renewalOver(); n1.look();
      n1.begin('clear'); n1.look(); await n1.check(); n1.look(); n1.turn('shadow'); n1.watch(); await n1.done();
      const n2 = await verified('a verified Overlord started by hand'); n2.begin(); n2.look(); n2.turn('shadow'); n2.watch(); n2.turn('live'); n2.pass(); await n2.check(); n2.look(); await n2.done();
      const byHand = await verified('a verified Overlord cleared by hand'); byHand.begin('clear'); byHand.look(); byHand.turn('shadow'); byHand.watch(); byHand.begin(); byHand.watch(); await byHand.done();
      const d = await verified('a verified Overlord moved'); d.turn('shadow'); d.pass(); d.move(second); d.begin(); d.bind(); d.watch(); await d.done();
      const d2 = await verified('a verified Overlord retired'); d2.turn('shadow'); d2.pass(); d2.retire(); d2.pass(); d2.as(second); d2.designate(second); d2.begin(); d2.bind(); d2.watch(); await d2.done();
    } finally { rmSync(dir, { recursive: true, force: true }); }

    const chat = (times: number): string => Array.from({ length: times }, () => 'chat').join(' '); const full = (times: number): string => Array.from({ length: times }, () => 'full').join(' ');
    expect(read).toEqual([
      { arm: 'off and on', levels: `${chat(7)} full advise`, checks: 'passed' },
      { arm: 'off twice', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'off during a start: no card yet', levels: chat(7), checks: 'passed' },
      { arm: 'off during a start: a question open', levels: chat(7), checks: '' },
      { arm: 'off during a start: one wrong answer', levels: chat(7), checks: 'failed passed' },
      { arm: 'a new start while off: startup', levels: `${chat(7)} full`, checks: 'passed passed' },
      { arm: 'a new start while off: clear', levels: `${chat(7)} full`, checks: 'passed passed' },
      { arm: 'a new start while off: resume', levels: `${chat(7)} full`, checks: 'passed passed' },
      { arm: 'a rehearsed later check', levels: `${chat(4)} full`, checks: 'passed passed' },
      { arm: 'a second later check while off', levels: chat(3), checks: 'passed passed' },
      { arm: 'a compaction check passed in a rehearsal', levels: chat(4), checks: 'passed passed' },
      { arm: 'restart after a rehearsed pass', levels: `${chat(3)} ${full(2)}`, checks: 'passed passed' },
      { arm: 'a new start after a rehearsed pass', levels: `${chat(3)} ${full(2)}`, checks: 'passed passed' },
      { arm: 'a move after a rehearsed pass', levels: `${chat(3)} ${full(2)}`, checks: 'passed passed' },
      { arm: 'a retirement after a rehearsed pass', levels: `${chat(3)} ${full(2)}`, checks: 'passed passed' },
      { arm: 'verified live, off and on', levels: full(4), checks: 'passed' },
      { arm: 'restart while live after paid', levels: full(2), checks: 'passed' },
      { arm: 'only rehearsed', levels: `${full(4)} ${chat(3)} ${full(3)}`, checks: 'passed' },
      { arm: 'only rehearsed, nothing fair to ask', levels: full(4), checks: '' },
      { arm: 'only rehearsed, two wrong later answers', levels: full(3), checks: 'failed failed' },
      { arm: 'only rehearsed, a wrong answer while live', levels: `full chat ${full(3)}`, checks: 'passed failed' },
      { arm: 'a rehearsal that failed', levels: `full ${chat(3)} full`, checks: 'failed failed passed' },
      { arm: 'a rehearsal that failed, then live', levels: chat(3), checks: 'failed failed' },
      { arm: 'a rehearsal that ran out of time', levels: chat(3), checks: '' },
      { arm: 'a change during the start', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'a change at once during the start', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'off at the answer during the start', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'a change after the answer during the start', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'off when it is recorded during the start', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'no change during the start', levels: 'chat full full', checks: 'passed' },
      { arm: 'a change during a later check', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'a change at once during a later check', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'off at the answer during a later check', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'a change after the answer during a later check', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'off when it is recorded during a later check', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'no change during a later check', levels: 'chat full full', checks: 'passed' },
      { arm: 'asked while off, answered live: the start', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'asked while off, live at once: the start', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'answered while off, recorded live: the start', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'asked while off, answered live: a later check', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'asked while off, live at once: a later check', levels: `${chat(3)} full`, checks: 'passed' },
      { arm: 'answered while off, recorded live: a later check', levels: `${chat(3)} full`, checks: 'passed passed' },
      { arm: 'a change and a restart with a question open', levels: chat(7), checks: '' },
      { arm: 'a later check answered wrongly', levels: `${chat(6)} full`, checks: 'failed passed' },
      { arm: 'a later check not judged', levels: `${chat(6)} full`, checks: 'unmeasured passed' },
      { arm: 'not judged after a rehearsed pass', levels: chat(7), checks: 'passed unmeasured' },
      { arm: 'the start not measured: no record of what was shown', levels: chat(4), checks: '' },
      { arm: 'the start not measured: facts never readable', levels: chat(4), checks: '' },
      { arm: 'two wrong later answers', levels: `${chat(4)} full`, checks: 'failed failed active false passed' },
      { arm: 'the start not judged', levels: `${chat(6)} full`, checks: 'unmeasured passed' },
      { arm: 'the start answered wrongly, then rightly', levels: 'chat full', checks: 'failed passed' },
      { arm: 'the start failed', levels: `${chat(7)} full`, checks: 'failed failed passed' },
      { arm: 'a live start runs out of time', levels: chat(5), checks: 'passed' },
      { arm: 'a failed live start, then a new one: answered wrongly twice', levels: 'chat', checks: 'failed failed passed' },
      { arm: 'a failed live start, then a new one: its question never answered', levels: 'chat', checks: 'passed' },
      { arm: 'a change during the later check of a failed live start', levels: chat(3), checks: 'failed failed' },
      { arm: 'a server restart during the start', levels: `${chat(4)} full`, checks: 'passed' },
      { arm: 'a server restart after the start', levels: chat(7), checks: '' },
      { arm: 'a server restart after the old conversation ended', levels: `full ${chat(7)}`, checks: 'passed' },
      { arm: 'the old conversation ended, off at once', levels: `${full(2)} ${chat(6)}`, checks: 'passed' },
      { arm: 'the old conversation ended, off after it failed', levels: `${full(2)} ${chat(6)}`, checks: 'passed' },
      { arm: 'the old conversation ended, off with a new start in the same pass', levels: `${full(2)} ${chat(5)}`, checks: 'passed' },
      { arm: 'off while the host answers', levels: `full ${chat(5)}`, checks: 'passed' },
      { arm: 'the old conversation ended, wake-failed', levels: `full ${chat(3)}`, checks: 'passed' },
      { arm: 'the old conversation ended, wake-unrestored', levels: `full ${chat(3)}`, checks: 'passed' },
      { arm: 'stopped before the end: refused', levels: full(8), checks: 'passed' },
      { arm: 'stopped before the end: switched off', levels: full(8), checks: 'passed' },
      { arm: 'standing debt, renewal refused', levels: chat(5), checks: 'passed' },
      { arm: 'standing debt, renewal switched off', levels: chat(5), checks: 'passed' },
      { arm: 'standing debt, renewal refused for good', levels: chat(5), checks: 'passed' },
      { arm: 'the Overlord moved', levels: `${chat(6)} full`, checks: 'passed passed' },
      { arm: 'the Overlord moved before its start', levels: `${chat(6)} full`, checks: 'passed passed' },
      { arm: 'the Overlord retired', levels: `${chat(6)} full`, checks: 'passed passed' },
      { arm: 'a verified Overlord moved while live', levels: `full ${chat(4)}`, checks: 'passed' },
      { arm: 'a verified Overlord retired while live', levels: `full ${chat(4)}`, checks: 'passed' },
      { arm: 'host ended, off, retire, designate', levels: `full ${chat(3)}`, checks: 'passed' },
      { arm: 'a coordinator beside it', levels: full(4), checks: 'passed active false' },
      { arm: 'another session passes a live check', levels: chat(4), checks: 'passed' },
      { arm: 'a verified Overlord renewed', levels: `full ${chat(2)} ${full(4)}`, checks: 'passed passed' },
      { arm: 'a verified Overlord started by hand', levels: `full ${chat(4)} full`, checks: 'passed passed' },
      { arm: 'a verified Overlord cleared by hand', levels: `full ${chat(7)}`, checks: 'passed' },
      { arm: 'a verified Overlord moved', levels: full(4), checks: 'passed' },
      { arm: 'a verified Overlord retired', levels: full(4), checks: 'passed' },
    ]);
    // Its own time limit: under a strict expected failure a run that is only slow would read as the failure.
  }, scaled(120_000));
});
