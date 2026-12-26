// A renewal check asks only what the session was shown, and a check with nothing fair to ask is not measured (spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 2, plan
// `docs/superpowers/plans/2026-12-26-renewal-checks.md`, slice `shown-questions`): strict expected failures, one per
// scenario, each under its issued id. The implementation PR removes only the `.fails` markers.
//
// Each case is whole in itself, as the review gate reads a new test file. It drives the real store, card door, check door,
// generations lane and authority reader over a synthetic session in an in-memory database, and reads only what they answer
// today: the questions asked, the generation's `state` and `proven`, the acts planned and the authority. `active` with
// `proven` false is what the specification calls running and not verified. No case names a function or a field that the
// implementation has yet to choose, so the stored reason for a check that was not measured is not asserted here.
//
// `must` holds a case's control. A broken one is an unhandled rejection, which fails the run with the marker or without it,
// so a broken fixture never passes for the expected failure.
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { SECRET_MASK } from '../../shared/api.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { ladderConditionInputs, ladderRead, NO_WITNESS_YET } from '../src/coord/overlordLadderRead.js';
import { generationsPass, type EmptyTries } from '../src/continuity/generationsLane.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';

describe('a renewal check asks only what the session was shown (strict expected failures until the implementation PR)', () => {
  // @promise OVD-S214
  it.fails('an Overlord whose card shows no sent message, run, claim or item is asked about none of them', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const questions: string[] = [];
    for (const seed of [1, 2, 3, 4]) {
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
      const send = (count: number, length: number): number[] => Array.from({ length: count }, (_, i) => {
        const m = s.insertMail({ fromId: 'lane-c-project-a', fromUuid: 'u', toId: id, runId: null, kind: 'status', subject: `s${i} ${'x'.repeat(length)}`, body: 'b', artifacts: [] });
        s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(wall - 100_000 + i * 1_000, m.id);
        return s.queueDelivery(m.id, id, '<mail/>').id;
      });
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
        begin('startup');
        const text = await readCard();
        must(text.includes('role overlord') && !/Mail delivery|Runs you|Claims you|Open items/.test(text), 'the card is the Overlord\'s and shows none of the rows');
        pass(); pass();
        must(now().state !== 'carded', 'the card read is taken');
        questions.push(...asked().map((q) => q.question));
      } finally { await app.close(); s.db.close(); }
    }
    expect([...new Set(questions)]).toEqual([]);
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
      for (let i = 0; i < 60; i += 1) {
        s.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-b-project-a', kind: 'do', title: `t${i} ${'y'.repeat(1_000)}`, why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: 'l', secretSlot: null, operatorClass: 'O5' }, wall);
      }
      begin('startup');
      const text = await readCard();
      must(sent.join() === '901,902,903,904' && text.includes('mail:904') && !text.includes('Mail delivery 904 '), 'the card names the newest message as left out');
      pass(); pass();
      must(now().state === 'probing', 'the check is open');
      must(asked().some((q) => q.question.startsWith('Which run of yours')), 'the run the card shows is asked about');
      expect(asked().filter((q) => /90[1-4]/.test([q.question, q.expected, ...(q.choices ?? [])].join(' '))).map((q) => [q.question, q.expected])).toEqual([]);
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S217
  it.fails('a card read with no record of the sections it showed gives a check that is not measured', async () => {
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
      const old = s.db.prepare('SELECT snapshotId, hash, pages, at FROM continuity_card_reads').get() as { snapshotId: string; hash: string; pages: number; at: number };
      s.db.exec('DELETE FROM continuity_card_reads');
      s.db.prepare('INSERT INTO continuity_card_reads (sessionId, uuid, snapshotId, hash, pages, at) VALUES (?, ?, ?, ?, ?, ?)').run(id, uuid, old.snapshotId, old.hash, old.pages, old.at);
      pass(); pass();
      must(now().state !== 'carded', 'the old read is taken as a read of the current card');
      expect({ asked: asked().map((q) => q.question), ...now() }).toEqual({ asked: [], state: 'active', proven: false });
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
      begin('clear');
      const text = await readCard();
      must(starts === 2 && text.includes('No unsettled operator messages, notes or checkpoint'), 'the fresh conversation\'s card holds nothing');
      pass(); pass();
      const after = { asked: asked().length, ...now() };
      // An hour on, past every deadline of the walk.
      wall += 3_600_000; pass();
      expect({ after, later: now(), items: acts.filter((a) => a === 'raise-item'), latches })
        .toEqual({ after: { asked: 0, state: 'active', proven: false }, later: { state: 'active', proven: false }, items: [], latches: [] });
    } finally { await app.close(); s.db.close(); }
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
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S221
  it.fails('a fair question answered wrongly still fails the renewal when the next round has nothing fair to ask', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const ended: { state: string | undefined; proven: boolean | undefined }[] = [];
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
      } finally { await app.close(); s.db.close(); }
    }
    expect(ended).toEqual([{ state: 'degraded', proven: false }]);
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
      for (const next of ['merge the wave', 'ask the operator', 'send the review']) note(next);
      must((await readCard()).includes('merge the wave'), 'the card read again shows three notes');
      pass(); pass();
      const later = asked().length > 0 ? await answer((q) => q.expected) : 'no check';
      pass();
      expect({ before, later, after: now() }).toEqual({ before: { state: 'active', proven: false }, later: 'passed', after: { state: 'active', proven: true } });
    } finally { await app.close(); s.db.close(); }
  });

  // @promise OVD-S224
  it.fails('an Overlord that is not verified has Chat only, with no safeguard to clear, until a fair check passes', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const seen: { rung: string; safeguards: number }[] = [];
    for (const [seed, fairFirst] of [[1, true], [2, false]] as const) {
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
        } else {
          const unverified = authority();
          three();
          await readCard(); pass(); pass();
          if (asked().length > 0) await answer((q) => q.expected);
          pass();
          seen.push(unverified, authority());
        }
      } finally { await app.close(); s.db.close(); }
    }
    expect(seen).toEqual([{ rung: 'chat', safeguards: 0 }, { rung: 'full', safeguards: 0 }]);
  });
});
