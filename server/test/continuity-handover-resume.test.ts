// Coordinator unattended work, Task M1-1 (plan `2026-12-12-coordinator-unattended-work.md`; spec §10.2): the handover note
// carries `resume`, the act the next turn takes first. One reader rebuilds a note (`readHandoverNote` in shared/continuity.ts),
// and the route, the verdict's status-word drop and the store's read-back each go through it, so each path has its own case
// that sends or stores a note WITH `resume` and reads it back through that path. Fixture HOMEs only.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { assembleCheckpoint } from '../src/continuity/checkpoint.js';
import { STATUS_WORD_MARK, handoverVerdict } from '../src/continuity/notes.js';
import { HANDOVER_MAX_BYTES, HANDOVER_TONE_MAX_CHARS, NOTES_CAP, mapHandoverText, readHandoverNote, type HandoverNote } from '../../shared/continuity.js';
import { fakeTime, type FakeTime } from './fakeTime.js';
import { ID_GATE_TOKEN, appFor, recorder, seedRow } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const ID = 'lane-a-project-a';
const UUID = '11111111-2222-3333-4444-555555555555';
const NOW = 1_800_000_000_000;

let home: string;
let app: FastifyInstance | undefined;
let coord: CoordStore | undefined;
let time: FakeTime;

beforeEach(() => {
  home = mkTmp('ccrc-handover-resume-');
  seedRow(home, ID, { uuid: UUID, project: 'project-a' });
  time = fakeTime();
});
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  coord?.db.close();
  coord = undefined;
  removeTmpFixtures();
});

const open = async (): Promise<FastifyInstance> => {
  const r = await appFor(home, recorder().run, { time: time.ports });
  coord = r.coord;
  await r.app.ready();
  return r.app;
};
const c = (): CoordStore => coord!;
const runOf = (): number =>
  (c().openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: ID }) as { id: number }).id;
const handover = (a: FastifyInstance, body: Record<string, unknown>) =>
  a.inject({ method: 'POST', url: `/api/sessions/${ID}/handover`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN }, payload: { byId: ID, byUuid: UUID, ...body } });

let reports = 0;
function mint(): GenRow {
  reports += 1;
  const held = c().liveGenerations();
  if (!held.ok) throw new Error(held.detail);
  const prev = held.rows.find((g) => g.identity === ID) ?? null;
  const start = c().insertStart({ sessionId: ID, reportId: `report-${reports}`, uuid: UUID, source: 'clear', model: null, rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
  if (!start.ok) throw new Error('start');
  const input: MintInput = { identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId: start.id, startReportedAt: NOW,
    resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p', now: NOW };
  const m = c().mintGeneration(input, prev === null ? null : genExpectOf(prev), true);
  if (!m.ok) throw new Error(m.kind);
  return genOf();
}
function genOf(): GenRow {
  const r = c().liveGenerations();
  if (!r.ok) throw new Error(r.detail);
  return r.rows.find((g) => g.identity === ID)!;
}
function toCheckpointed(): void {
  const g = genOf();
  const r = c().stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'checkpointed' }, true, time.ports.clock.wall());
  if (!r.changed) throw new Error('step');
}
const body = (run: number, over: Record<string, unknown> = {}) => ({
  threads: [{ ref: { kind: 'run', id: run }, waitsOn: 'the review', next: 'close the run' }],
  cautions: ['the radar is slow'], tone: 'calm', ...over,
});
const note = (over: Partial<HandoverNote> = {}): HandoverNote => ({
  threads: [{ ref: { kind: 'run', id: 1 }, waitsOn: 'w', next: 'n' }], cautions: ['c'], tone: 't', ...over,
});
const storedRow = (genId: number): { note: string; dropped: number } =>
  c().db.prepare('SELECT note, dropped FROM continuity_handovers WHERE generationId = ?').get(genId) as { note: string; dropped: number };

describe('the shared reader and mapper (L0)', () => {
  const keyOf = (r: unknown) => (typeof r === 'object' && r !== null && (r as { kind?: unknown }).kind === 'run' ? { kind: 'run' as const, id: 1 } : null);
  it('a note without resume has no resume key at all; with it, the string; a non-string resume is refused', () => {
    const base = { threads: [], cautions: [], tone: 't' };
    const without = readHandoverNote(base, keyOf);
    expect(without.ok && Object.keys(without.note)).toEqual(['threads', 'cautions', 'tone']);
    expect(readHandoverNote({ ...base, resume: 'go' }, keyOf)).toEqual({ ok: true, note: { ...base, resume: 'go' } });
    expect(readHandoverNote({ ...base, resume: 3 }, keyOf)).toEqual({ ok: false, why: 'resume' });
  });
  it('the mapper reaches resume only when the note has one', () => {
    expect(mapHandoverText(note({ resume: 'r' }), (s) => `<${s}>`)).toEqual({
      threads: [{ ref: { kind: 'run', id: 1 }, waitsOn: '<w>', next: '<n>' }], cautions: ['<c>'], tone: '<t>', resume: '<r>' });
    expect('resume' in mapHandoverText(note(), (s) => s)).toBe(false);
  });
});

describe('the verdict (handoverVerdict)', () => {
  it('resume over NOTES_CAP.chars is note-too-long; at the cap it is stored', () => {
    expect(handoverVerdict(note({ resume: 'x'.repeat(NOTES_CAP.chars + 1) }), ['live'])).toEqual({ ok: false, refusal: 'note-too-long' });
    expect(handoverVerdict(note({ resume: 'x'.repeat(NOTES_CAP.chars) }), ['live']).ok).toBe(true);
  });
  it('a resume that fits as sent but is over as stored (a status word grows to its mark) is note-too-long', () => {
    // 'done ' repeated: each word is shorter than STATUS_WORD_MARK, so the stored text is longer than the sent text.
    const sent = 'done '.repeat(NOTES_CAP.chars / 5);
    expect(sent.length).toBe(NOTES_CAP.chars);
    expect(handoverVerdict(note({ resume: sent }), ['live'])).toEqual({ ok: false, refusal: 'note-too-long' });
  });
  it('status words in resume are dropped with the visible mark and counted', () => {
    const v = handoverVerdict(note({ resume: 'the run is merged and approved' }), ['live']);
    expect(v).toEqual({ ok: true, cleaned: note({ resume: `the run is ${STATUS_WORD_MARK} and ${STATUS_WORD_MARK}` }), dropped: 2 });
  });
  it('a note without resume is accepted unchanged, with no resume key', () => {
    const v = handoverVerdict(note(), ['live']);
    expect(v).toEqual({ ok: true, cleaned: note(), dropped: 0 });
    expect(v.ok && 'resume' in v.cleaned).toBe(false);
  });
});

describe('the handover route', () => {
  it('resume survives the route and is stored; its status words are dropped and counted', async () => {
    app = await open();
    const run = runOf();
    const gen = mint();
    toCheckpointed();
    const res = await handover(app, body(run, { resume: 'the run is merged and approved' }));
    expect([res.statusCode, res.json()]).toEqual([202, { ok: true, generationId: gen.id, dropped: 2, fresh: true }]);
    const row = storedRow(gen.id);
    expect(JSON.parse(row.note).resume).toBe(`the run is ${STATUS_WORD_MARK} and ${STATUS_WORD_MARK}`);
  });
  it('resume over NOTES_CAP.chars is 400 note-too-long and nothing is stored', async () => {
    app = await open();
    const run = runOf();
    mint();
    toCheckpointed();
    const res = await handover(app, body(run, { resume: 'x'.repeat(NOTES_CAP.chars + 1) }));
    expect([res.statusCode, res.json().error]).toEqual([400, 'note-too-long']);
    expect(c().db.prepare('SELECT count(*) AS n FROM continuity_handovers').get()).toEqual({ n: 0 });
  });
  it('a resume that is not a string is a 400 bad-request', async () => {
    app = await open();
    const run = runOf();
    mint();
    toCheckpointed();
    const res = await handover(app, body(run, { resume: 7 }));
    expect([res.statusCode, res.json().error]).toEqual([400, 'bad-request']);
  });
  it('a note without resume is accepted unchanged and stored without the field (absence permits)', async () => {
    app = await open();
    const run = runOf();
    const gen = mint();
    toCheckpointed();
    const res = await handover(app, body(run));
    expect(res.statusCode).toBe(202);
    expect(JSON.parse(storedRow(gen.id).note)).toEqual({
      threads: [{ ref: { kind: 'run', id: run }, waitsOn: 'the review', next: 'close the run' }], cautions: ['the radar is slow'], tone: 'calm' });
  });
});

describe('the store\'s read-back', () => {
  it('resume survives handoverOf and handoverBefore (the stored row, read through the store\'s reader)', async () => {
    app = await open();
    const run = runOf();
    const gen = mint();
    toCheckpointed();
    expect((await handover(app, body(run, { resume: 'open the review' }))).statusCode).toBe(202);
    const own = c().handoverOf(gen.id);
    expect(own).toMatchObject({ ok: true, handover: { note: { resume: 'open the review' } } });
    const next = mint();
    expect(c().handoverBefore(ID, next.id)).toMatchObject({ ok: true, handover: { generationId: gen.id, note: { resume: 'open the review' } } });
  });
  it('a stored note without resume reads back without the key', async () => {
    app = await open();
    const run = runOf();
    const gen = mint();
    toCheckpointed();
    await handover(app, body(run));
    const own = c().handoverOf(gen.id);
    expect(own.ok && own.handover !== null && 'resume' in own.handover.note).toBe(false);
  });
});

describe('the checkpoint', () => {
  const facts = (trigger: 'hard' | 'soft', h: HandoverNote | null) => ({
    role: 'coordinator' as const, trigger, notes: [], rulings: [], handover: h === null ? null : { n: 1, dropped: 0, note: h },
  });
  it('assembleCheckpoint carries resume for a soft trigger; a hard trigger still holds no note', () => {
    expect(assembleCheckpoint(facts('soft', note({ resume: 'go on' }))).handover?.note.resume).toBe('go on');
    expect(assembleCheckpoint(facts('hard', note({ resume: 'go on' }))).handover).toBeNull();
  });
  it('a stored checkpoint keeps resume through the round trip (and a note without it, without the key)', async () => {
    app = await open();
    mint();
    const g1 = genOf().id;
    const cp = assembleCheckpoint(facts('soft', note({ resume: 'go on' })));
    expect(c().putCheckpoint({ generationId: g1, ...cp, at: NOW })).toEqual({ ok: true });
    const m = mint();
    const r = c().checkpointBefore(ID, m.id);
    expect(r).toMatchObject({ ok: true, checkpoint: { handover: { note: { resume: 'go on' } } } });
    const plain = assembleCheckpoint(facts('soft', note()));
    expect(c().putCheckpoint({ generationId: g1, ...plain, at: NOW })).toEqual({ ok: true });
    const r2 = c().checkpointBefore(ID, m.id);
    expect(r2.ok && r2.checkpoint?.handover !== null && r2.checkpoint?.handover !== undefined && 'resume' in r2.checkpoint.handover.note).toBe(false);
  });
});

describe('the byte cap', () => {
  const wide = (n: number) => 'x'.repeat(n);
  const bytes = (h: HandoverNote) => Buffer.byteLength(JSON.stringify(h));
  it('a note at every field cap is far over HANDOVER_MAX_BYTES with or without resume, so the byte cap is what refuses it', () => {
    const full: HandoverNote = {
      threads: Array.from({ length: NOTES_CAP.count }, () => ({ ref: { kind: 'run', id: 1 }, waitsOn: wide(NOTES_CAP.chars), next: wide(NOTES_CAP.chars) })),
      cautions: Array.from({ length: NOTES_CAP.count }, () => wide(NOTES_CAP.chars)), tone: wide(HANDOVER_TONE_MAX_CHARS),
    };
    const withResume = { ...full, resume: wide(NOTES_CAP.chars) };
    expect(bytes(full)).toBeGreaterThan(HANDOVER_MAX_BYTES);
    expect(bytes(withResume) - bytes(full)).toBe(NOTES_CAP.chars + ',"resume":""'.length);
    expect(handoverVerdict(withResume, full.threads.map(() => 'live'))).toEqual({ ok: false, refusal: 'note-too-long' });
  });
  it('a full resume beside a note that leaves room stays inside HANDOVER_MAX_BYTES, and one byte past it is refused', () => {
    const resume = wide(NOTES_CAP.chars);
    /** Cautions of 400 characters each, the last one sized so the whole note is exactly `target` bytes. */
    const toBytes = (target: number): HandoverNote => {
      let cautions: string[] = [];
      for (;;) {
        const have = bytes(note({ resume, tone: '', cautions }));
        const gap = target - have;
        if (gap >= 400 + 3) { cautions = [...cautions, wide(400)]; continue; }
        if (cautions.length === 0 || gap < 0) throw new Error('sizing');
        cautions = [...cautions.slice(0, -1), wide(cautions[cautions.length - 1]!.length + gap)];
        return note({ resume, tone: '', cautions });
      }
    };
    const fits = toBytes(HANDOVER_MAX_BYTES);
    expect(bytes(fits)).toBe(HANDOVER_MAX_BYTES);
    expect(handoverVerdict(fits, ['live']).ok).toBe(true);
    const over = toBytes(HANDOVER_MAX_BYTES + 1);
    expect(bytes(over)).toBe(HANDOVER_MAX_BYTES + 1);
    expect(handoverVerdict(over, ['live'])).toEqual({ ok: false, refusal: 'note-too-long' });
  });
});
