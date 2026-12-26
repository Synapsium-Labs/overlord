// A renewal check asks only what the session was shown, and a check with nothing fair to ask is not measured (spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2, plan
// `docs/superpowers/plans/2026-12-26-renewal-checks.md`, slice `shown-questions`): strict expected failures, one per
// scenario, each under its issued id. The implementation PR removes only the `.fails` markers.
//
// Each case is whole in itself, as the review gate reads a new test file. Between them they drive the real store, card door,
// check door, generations lane, authority reader and fleet assembly over synthetic sessions in an in-memory database. They read
// what those answer today: the questions asked, the generation's `state` and `proven`, the acts planned and the authority.
// `active` with `proven` false is what the specification calls running and not verified. One field is new: the fleet frame's
// `notVerified`, `{ why }`, ruled for this slice and typed here by hand. No case names anything else that the implementation has
// yet to choose, so where a check that asked nothing after a compaction or on the spot is recorded is not asserted here.
//
// `must` holds a case's control: one that reads false is an unhandled rejection, which fails the run with the marker or without
// it. A fixture that throws is not told apart from the expected failure while the marker stands, so the cases were also run with
// the markers off, where each stops on its own assertion. That assertion comes first, and what stands after it in a case is
// first reached by an implementation.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { SECRET_MASK } from '../../shared/api.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { ladderConditionInputs, ladderRead, NO_WITNESS_YET } from '../src/coord/overlordLadderRead.js';
import { generationsPass, type EmptyTries, type GenReadings } from '../src/continuity/generationsLane.js';
import { renewalHoldsMail, renewalItemPrefix } from '../src/continuity/renewalFeed.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import { loadConfig } from '../src/config.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { localIO } from '../src/io.js';
import { liveStateReaderOver } from '../src/livestate.js';

describe('a renewal check asks only what the session was shown (strict expected failures until the implementation PR)', () => {
  // @promise OVD-S214
  it.fails('an Overlord whose card shows no sent message, run, claim or item is asked about none of them', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // A check after a start, one after a compaction, and one on the spot, each over four draws of the questions.
    const unseen: Record<string, string[]> = { start: [], compaction: [], spot: [] };
    for (const [seed, check] of [1, 2, 3, 4].flatMap((n) => ['start', 'compaction', 'spot'].map((c) => [n, c] as const))) {
      let chance: number = seed;
      const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0; let readings = new Map<number, GenReadings>();
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries },
        { registry: [{ id, uuid, lane: 'lane-a', child: { kind: 'none' } }], readings, listedAt: wall + 1 });
      };
      // What the lane reads of a session that has just compacted, or of an idle one deep enough in its context for a spot check.
      const reads = (what: string): void => {
        wall += 1_000;
        const line = { at: wall, trigger: 'auto', transcript: null, scope: 'main' };
        const usage = { ts: wall / 1_000, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: 60_000, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false };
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
      const note = (next: string): number => {
        wall += 1_000;
        const live = s.liveGenerations();
        const r = s.appendNote({ identity: id, sessionId: id, generationId: live.ok ? live.rows[0]?.id ?? null : null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises: null, closes: false, at: wall });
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
        // A later check needs a session at work, so its start check has the notes to ask about and is answered rightly.
        const three = (): void => { for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(`${next} ${wall}`); };
        if (check !== 'start') three();
        begin('startup');
        let text = await readCard();
        must(text.includes('role overlord') && !/Mail delivery|Runs you|Claims you|Open items/.test(text), 'the card is the Overlord\'s and shows none of the rows');
        pass(); pass();
        must(now().state !== 'carded', 'the card read is taken');
        if (check !== 'start') {
          await answer((q) => q.expected); pass();
          must(now().state === 'active' && now().proven === true, 'the session is at work');
          // Four more messages and three more notes since, and the card read again shows the notes and no message.
          wall += 200_000; send(4, 10); three();
          text = await readCard();
          must(/merge the wave/.test(text) && !/Mail delivery|Runs you|Claims you|Open items/.test(text), 'the card read again shows the notes and none of the rows');
          reads(check); pass();
          must(asked().length > 0 && asked().every((q) => q.kind === check), `a ${check} check is open`);
        }
        // The notes are the only rows this card shows, so they are all a question may be about.
        unseen[check]?.push(...asked().map((q) => q.question).filter((q) => !/^(Which of these notes|What does your note) /.test(q)));
      } finally { await app.close(); s.db.close(); }
    }
    expect({ start: [...new Set(unseen['start'])], compaction: [...new Set(unseen['compaction'])], spot: [...new Set(unseen['spot'])] })
      .toEqual({ start: [], compaction: [], spot: [] });
  });

  // @promise OVD-S215
  it.fails('a coordinator whose card shows its four newest sent messages is still asked about the last one, and offered only those four', async () => {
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
  it.fails('a coordinator whose trimmed card dropped its newest sent message is neither asked about it nor expected to answer it', async () => {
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
      // Delivery ids stand apart from every other id, so one in a question can only be a sent message.
      s.db.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('mail_deliveries', 900)");
      const sent = send(4, 10);
      // Three notes and a claim beside them, which the same trimming drops. The notes are long, so the card's closing block, which
      // repeats a short note's words, names these by id only and their words are nowhere on the card.
      const written = ['fold sheet one', 'fold sheet two', 'fold sheet six'].map((next) => {
        wall += 1_000;
        const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'é'.repeat(490), next: `${next} ${'é'.repeat(470)}`, revises: null, closes: false, at: wall });
        return r.ok ? r.id : 0;
      });
      must(s.claimAttempt({ project: 'project-a', paths: ['server/a.ts', 'pwa/b.ts', 'docs/c.md'], sessionId: id, uuid, runId: null, intent: 'i', now: wall }).ok, 'a claim is held');
      for (let i = 0; i < 60; i += 1) {
        s.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: `t${i} ${'y'.repeat(1_000)}`, why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
      }
      begin('startup');
      const text = await readCard();
      must(sent.join() === '901,902,903,904' && text.includes('mail:904') && !text.includes('Mail delivery 904 '), 'the card names the newest message as left out');
      must(written.every((x) => x > 0 && !text.includes(`Note ${x} (`)) && !/fold sheet|Claims you hold/.test(text), 'the card leaves out the notes and the claim');
      pass(); pass();
      must(now().state === 'probing', 'the check is open');
      must(asked().some((q) => q.question.startsWith('Which run of yours')), 'the run the card shows is asked about');
      const about = (row: RegExp) => asked().filter((q) => row.test([q.question, q.expected, ...(q.choices ?? [])].join(' '))).map((q) => [q.question, q.expected]);
      expect({ messages: about(/90[1-4]/), notes: about(/notes? |fold sheet/), claim: about(/claim|a\.ts|b\.ts|c\.md/) })
        .toEqual({ messages: [], notes: [], claim: [] });
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S217
  it.fails('a card read with no record of the sections it showed gives a check that is not measured', async () => {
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
      const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
      expect({ asked: asked().map((q) => q.question), ...now() }).toEqual({ asked: [], state: 'active', proven: false });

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
  it.fails('kinds of question that nothing composes count neither as failed beside a right answer nor as passed on their own', async () => {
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
        const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
        if (fair) for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(next);
        begin('startup');
        await readCard(); pass(); pass();
        must(asked().every((q) => !unbuilt.includes(q.cls)), 'no such kind is asked');
        must(asked().length > 0 === fair, 'a question is asked exactly when the card shows the notes');
        if (fair) { must(await answer((q) => q.expected) === 'passed', 'the right answers pass'); pass(); }
        // Holds today: beside a right answer, a kind that nothing composes is no failure.
        if (fair) must(now().state === 'active' && now().proven === true, 'a session that answers rightly is verified');
        else alone.push(now());
      } finally { await app.close(); s.db.close(); }
    }
    expect(alone).toEqual([{ state: 'active', proven: false }]);
  });

  // @promise OVD-S219
  it.fails('a renewed session whose card holds nothing fair to ask goes back to work not verified, with no failure and no safeguard', async () => {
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
        return s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises: null, closes: false, at: wall }).ok;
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
    const fresh = (id: string): ReturnType<typeof rig> => { const r = rig(id); open.push(r); return r; };
    try {
      const a = fresh('overlord-quiet-otter'); overlord(a);
      // An earlier renewal of this session failed: its item is open and its safeguard stands.
      a.s.raiseItem({ program: 'overlord', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: renewalItemPrefix('overlord-quiet-otter', 1), why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, a.at());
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
      expect({ after, later: a.now(), items: a.acts.filter((x) => x === 'raise-item'), latches: a.latches })
        .toEqual({ after: { asked: 0, state: 'active', proven: false }, later: { state: 'active', proven: false }, items: [], latches: [] });
      // It settles nothing the earlier failure left.
      expect(earlier()).toEqual({ items: [null], safeguards: [null], settling: [] });
      // The fleet frame says that the session is not verified, and why.
      expect((await a.frame()).notVerified?.why ?? '').toMatch(/\S/);

      // The same frame says nothing of the kind for a session whose check passed.
      const b = fresh('overlord-quiet-otter'); overlord(b);
      for (const next of ['merge the wave', 'ask the operator', 'send the review']) must(b.note(next), 'a note is written');
      b.begin('startup'); await b.readCard(); b.pass(); b.pass();
      must(await b.answer((q) => q.expected) === 'passed', 'the right answers pass'); b.pass();
      expect({ ...b.now(), kind: (await b.frame()).kind, says: 'notVerified' in await b.frame() }).toEqual({ state: 'active', proven: true, kind: 'live', says: false });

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
      expect({ through, ...c.now(), resumed: c.acts.includes('resume-work'), woken: c.acts.includes('wake'), raised: c.acts.filter((x) => x === 'raise-item' || x === 'settle-item'), latches: c.latches })
        .toEqual({ through: { asked: 0, held: false }, state: 'active', proven: false, resumed: true, woken: true, raised: [], latches: [] });
      expect((await c.frame()).notVerified?.why ?? '').toMatch(/\S/);

      // What the card was drawn from cannot be read: the check waits and tries again, and only its time limit ends it.
      for (const mended of [true, false]) {
        const d = fresh('overlord-quiet-otter'); overlord(d);
        for (const next of ['merge the wave', 'ask the operator', 'send the review']) must(d.note(next), 'a note is written');
        d.begin('startup'); await d.readCard();
        const facts = d.s.db.prepare('SELECT facts FROM continuity_snapshots').get()?.['facts'] as string;
        d.s.db.exec("UPDATE continuity_snapshots SET facts = '{'");
        d.pass(); d.pass(); d.pass();
        expect({ asked: d.asked().length, ...d.now() }).toEqual({ asked: 0, state: 'probing', proven: false });
        if (mended) {
          d.s.db.prepare('UPDATE continuity_snapshots SET facts = ?').run(facts); d.pass();
          expect(d.asked().length).toBeGreaterThan(0);
        } else {
          d.later(3_600_000); d.pass(); d.pass();
          expect({ asked: d.asked().length, ...d.now(), items: d.acts.filter((x) => x === 'raise-item' || x === 'settle-item'), latches: d.latches })
            .toEqual({ asked: 0, state: 'active', proven: false, items: [], latches: [] });
        }
      }
    } finally { for (const r of open) await r.close(); }
  });

  // @promise OVD-S220
  it.fails('an answer that cannot be judged is not measured: the check is not passed, and the renewal is not failed for it', async () => {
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
      const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
      expect({ ...now(), items: acts.filter((a) => a === 'raise-item'), latches }).toEqual({ state: 'active', proven: false, items: [], latches: [] });
      // The way to be verified stays open: the card is read again, a fair check follows it, and the right answers verify the session.
      // A later answer that cannot be judged either leaves the session as it was.
      expect(asked().length).toBe(0);
      for (const [say, verdict, proven] of [[SECRET_MASK, 'unmeasured', false], ['', 'passed', true]] as const) {
        note(`before the check that is ${verdict}`); await readCard(); pass(); pass();
        expect(now()).toEqual({ state: 'active', proven: false });
        expect(await answer((q) => say || q.expected)).toBe(verdict);
        pass();
        expect(now()).toEqual({ state: 'active', proven });
      }
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S221
  it.fails('a fair question answered wrongly still fails the renewal when the next round has nothing fair to ask', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    // The first start round rests on the card read that opened the check. The second is drawn from the card as it was read again, so
    // here it has nothing fair to ask, although the first read still holds the notes (ruled for this slice, 2026-12-26).
    const ended: { state: string | undefined; proven: boolean | undefined }[] = [];
    const still: { asked: number; state: string | undefined; proven: boolean | undefined }[] = [];
    for (const [seed, answered] of [[1, false], [1, true]] as const) {
      let chance: number = seed;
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
        const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
        const written = ['merge the wave', 'ask the operator', 'send the review'].map((next) => note(next));
        must(written.every((x) => x > 0), 'three notes are written');
        begin('startup');
        must((await readCard()).includes('merge the wave'), 'the first card shows the notes');
        pass(); pass();
        must(asked().length > 0 && await answer(() => 'wrong') === 'failed', 'a fair question is answered wrongly');
        pass();
        for (const x of written) note('done', x);
        must(!(await readCard()).includes('merge the wave'), 'the card read again shows no note');
        pass(); pass();
        // Whatever the next round still asks is answered rightly: a right answer to an unfair question must not undo the failure.
        if (answered && asked().length > 0) await answer((q) => q.expected);
        pass();
        wall += 3_600_000; pass();
        // Holds today: with nothing answered in the next round, the wrong answer fails the renewal.
        if (!answered) must(now().state === 'degraded' && now().proven === false, 'the renewal fails when the next round is left alone');
        else ended.push(now());
        // Read again an hour later, the card still shows nothing that can be asked fairly: that proves nothing, so it stays failed.
        must(!(await readCard()).includes('merge the wave'), 'the card read a third time shows no note');
        pass(); pass(); pass();
        still.push({ asked: asked().length, ...now() });
      } finally { await app.close(); s.db.close(); }
    }
    expect(ended).toEqual([{ state: 'degraded', proven: false }]);
    expect(still).toEqual([{ asked: 0, state: 'degraded', proven: false }, { asked: 0, state: 'degraded', proven: false }]);
  });

  // @promise OVD-S222
  it.fails('a session that is running and not verified is verified by a later fair check that passes', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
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
      const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
      begin('startup');
      await readCard(); pass(); pass();
      const before = now();
      // Read again with nothing fair on it, the card proves nothing, and an hour does not either.
      await readCard(); pass(); pass(); wall += 3_600_000; pass();
      const nothing = { asked: asked().length, ...now() };
      // A fair check answered wrongly leaves the session at work and not verified, and one reading of the card opens one check.
      for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(next);
      must((await readCard()).includes('merge the wave'), 'the card read again shows three notes');
      pass(); pass();
      const verdict = asked().length > 0 ? await answer(() => 'wrong') : 'no check';
      pass(); pass();
      const wrong = { verdict, asked: asked().length, ...now() };
      note('close the round'); await readCard(); pass(); pass();
      const later = asked().length > 0 ? await answer((q) => q.expected) : 'no check';
      pass();
      expect({ before, later, after: now() }).toEqual({ before: { state: 'active', proven: false }, later: 'passed', after: { state: 'active', proven: true } });
      expect(nothing).toEqual({ asked: 0, state: 'active', proven: false });
      expect(wrong).toEqual({ verdict: 'failed', asked: 0, state: 'active', proven: false });
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S224
  it.fails('an Overlord that is not verified has Chat only, with no safeguard to clear, until a fair check passes', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const seen: { rung: string; safeguards: number; raised: number; state: string | undefined; proven: boolean | undefined }[] = [];
    const others: { other: { state: string | undefined; proven: boolean | undefined }; rung: string }[] = [];
    const lane: { off: string; on: string }[] = [];
    for (const [seed, fairFirst] of [[1, true], [2, false]] as const) {
      let chance = seed;
      const id = 'overlord-quiet-otter'; const uuid = '11111111-1111-4111-8111-111111111111';
      const s = new CoordStore(openCoordDb(':memory:')); const app = Fastify(); const headers = { 'x-ccrc-mail-token': 'f'.repeat(64) };
      let wall = 1_786_000_000_000; let ids = 0; let starts = 0; const latches: string[] = [];
      // The Overlord, and in one arm a coordinator beside it.
      const fleet = [{ id, uuid, lane: 'lane-a', child: { kind: 'none' as const } }];
      const entropy = { hex: (n: number) => 'a'.repeat(2 * n), below: (n: number) => { chance = (chance * 48_271) % 2_147_483_647; return chance % n; },
        uuid: () => { ids += 1; return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`; } };
      const retried = new Set<number>(); const emptyTries: EmptyTries = new Map();
      const pass = (): void => {
        wall += 1_000;
        generationsPass({ coord: s, clock: { wall: () => wall, mono: () => wall }, entropy, proc: 'p1', log: () => undefined, retried, emptyTries,
          latch: (cause) => { latches.push(cause); return { ok: true }; } },
        { registry: fleet, readings: new Map(), listedAt: wall + 1 });
      };
      const begin = (source: string, who = { id, uuid }): void => {
        starts += 1; wall += 1_000;
        s.insertStart({ sessionId: who.id, reportId: `report-${starts}`, uuid: who.uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall, receivedAt: wall });
        pass();
      };
      const readCard = async (who = { id, uuid }): Promise<string> => {
        wall += 1_000;
        let text = ''; let hash = '';
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const q = new URLSearchParams({ byId: who.id, byUuid: who.uuid, page: String(page), ...(hash === '' ? {} : { hash }) });
          const b = (await app.inject({ method: 'GET', url: `/api/sessions/${who.id}/card?${q}`, headers })).json() as { pages: number; hash: string; text: string };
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
        const r = s.appendNote({ identity: id, sessionId: id, generationId: null, key: { kind: 'programme', slug: 'prog-a' }, kind: 'thread', waitsOn: 'w', next, revises, closes: revises !== null, at: wall });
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
        // The operator's rung is full, and every cause but the generation's own is lifted.
        s.db.exec("INSERT INTO overlord_ladder (id, operatorRung, actor, updatedAt, recordSequence) VALUES (1, 'full', 'actor', 1, 7)");
        const words = ['overlord-route-v1', 'overlord-answer-v1']; const lifted = () => 'lifted' as const;
        const authority = () => {
          const r = ladderRead(s, { ...ladderConditionInputs({ coord: s, serverCaps: words }), 'off-model': lifted, 'launch-profile-unengaged': lifted,
            'rung-word-missing': lifted, 'shared-user': lifted, 'load-past-95': lifted, 'no-witness-since-boot': lifted }, NO_WITNESS_YET, words);
          return r.kind === 'measured' ? { rung: r.effective.rung, safeguards: r.rows.standing.length } : { rung: 'unmeasured', safeguards: -1 };
        };
        const three = (): void => { for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(next); };
        if (fairFirst) three();
        begin('startup');
        await readCard(); pass(); pass();
        if (fairFirst) {
          must(await answer((q) => q.expected) === 'passed', 'a fair check passes'); pass();
          must(now().proven === true && authority().rung === 'full', 'a verified Overlord has the rung the operator chose');
          // Beside it a coordinator goes back to work not verified: that is not the Overlord's, so its rung stays.
          const other = { id: 'lane-a-project-a', uuid: '22222222-2222-4222-8222-222222222222' };
          for (const wave of [1, 2]) s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', ?, 2, 'project-a', 'working', ?, 1, 'work')").run(wave, other.id);
          fleet.push({ ...other, lane: 'lane-a', child: { kind: 'none' } });
          begin('startup', other);
          must((await readCard(other)).includes('role coordinator'), 'the coordinator reads its own card'); pass(); pass();
          const r = s.liveGenerations(); const g = r.ok ? r.rows.find((x) => x.sessionId === other.id) : undefined;
          must(now().proven === true && authority().rung === 'full', 'the verified Overlord keeps its rung beside another session');
          others.push({ other: { state: g?.state, proven: g?.proven }, rung: authority().rung });
        } else {
          const unverified = { ...authority(), raised: latches.length, ...now() };
          // Chat only is a condition of live renewal: with the lane no longer live the operator's own rung is read, and live again it holds.
          s.setLaneArm(CONTINUITY_LANE, 'shadow', 2); const off = authority().rung;
          s.setLaneArm(CONTINUITY_LANE, 'live', 3); lane.push({ off, on: authority().rung });
          three();
          await readCard(); pass(); pass();
          if (asked().length > 0) await answer((q) => q.expected);
          pass();
          seen.push(unverified, { ...authority(), raised: latches.length, ...now() });
        }
      } finally { await app.close(); s.db.close(); }
    }
    expect(seen).toEqual([{ rung: 'chat', safeguards: 0, raised: 0, state: 'active', proven: false }, { rung: 'full', safeguards: 0, raised: 0, state: 'active', proven: true }]);
    expect(lane).toEqual([{ off: 'full', on: 'chat' }]);
    expect(others).toEqual([{ other: { state: 'active', proven: false }, rung: 'full' }]);
  });
});
