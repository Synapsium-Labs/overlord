// Settings plan 2026-12-13, wave S6, Tasks 2 and 3: the box writer, driven through the real Check and Apply doors over an in-memory
// fake box (`settingsFakeBox.ts`) that keeps a `ccrc.env`-like map, answers `show` with the version-2 document and `set` with the
// verb's one line and exit code, and records every call. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { BOX_SETTING_TABLE } from '../../shared/api.js';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import { handRepairSentence, type SettingsWriteAsked } from '../../shared/settings-write.js';
import type { AccountActor } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { authorityFold } from '../src/coord/overlordAuthority.js';
import { refuseRoute } from '../src/refuse.js';
import { registerSettingsApplyRoutes } from '../src/settings/applyRoutes.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';
import { gatherReadings, type BoxSettingsSource } from '../src/settings/readings.js';
import { SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { boxSettingWriters } from '../src/update/boxSettingWriter.js';
import { FreshBoxSettings } from '../src/update/boxSettingsFresh.js';
import { FixtureMutex } from './settingsApplyFixture.js';
import { BUILT_IN, FakeBox, NODE_1, NODE_2, exited } from './settingsFakeBox.js';

const SLICE_KEY = 'CCRC_SESSION_SLICE_MEMORY_MAX';
const SLICE = 'boxes.node-1.sessionSliceMemoryMax';
const GRAPH_KEY = 'CCRC_GRAPH_BUDGET';
const GRAPH = `retiring.node-1.${GRAPH_KEY}`;
const ACTOR = { kind: 'operator', subject: 'device-a 0123abcd' } as unknown as RecordedActor;

let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

interface World {
  readonly box: FakeBox;
  readonly fresh: FreshBoxSettings;
  readonly writers: ReadonlyMap<string, SettingWriter>;
  readonly mutex: FixtureMutex;
  /** Whether the coordination serialiser is held right now. */
  held(): boolean;
  readonly app: FastifyInstance;
  /** Each account-gate ask, in order: whether it asked the step-up. */
  readonly asks: boolean[];
}

/** The two doors over the real writers, the real fresh read, and canned readings for everything but the box arm. */
function open(box: FakeBox = new FakeBox(), o: { steppedUp?: boolean } = {}): World {
  const a = Fastify({ logger: false });
  app = a;
  const fresh = new FreshBoxSettings(box);
  const writers = new Map<string, SettingWriter>();
  registerSettingWriters(writers, boxSettingWriters({ fresh, nodes: box }));
  const mutex = new FixtureMutex();
  let held = false;
  const freshBox = async (): Promise<BoxSettingsSource> => fresh.sourceOf(await fresh.read());
  const read = (b: BoxSettingsSource) => gatherReadings({
    cfg: { roster: { accounts: [] } as never, authEnabled: false, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
    io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
    coord: undefined, decisions: undefined, box: b, capNow: undefined,
  });
  const snapshots = new SettingsSnapshots();
  const asks: boolean[] = [];
  const gate: AccountGate = (_req, reply, ask) => {
    asks.push(ask.stepUp === true);
    if (ask.stepUp === true && o.steppedUp === false) { void refuseRoute(reply, 'step-up-required'); return { pass: false }; }
    return { pass: true, actor: { kind: 'device' } as unknown as AccountActor, sessionIdHash: 'h' };
  };
  registerSettingsRoutes(a, {
    authEnabled: false, sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }) as never,
    mailToken: () => null, snapshots, freshBox, read,
  });
  registerSettingsApplyRoutes(a, {
    freshBox, read, snapshots, writers, gate, operator: () => ACTOR,
    serial: (fn) => mutex.run(async () => { held = true; try { return await fn(); } finally { held = false; } }),
    authority: () => authorityFold([]), decisionRows: () => null, masker: { maskDeep: (v) => v },
  });
  return { box, fresh, writers, mutex, held: () => held, app: a, asks };
}

type Doc = Record<string, unknown> & { revision: string };
const exportOf = async (w: World): Promise<Doc> => (await w.app.inject({ method: 'GET', url: '/api/settings' })).json().document as Doc;
const post = (w: World, door: 'plan' | 'apply', text: string) => w.app.inject({ method: 'POST', url: `/api/settings/${door}`, payload: { text } });
const paste = (revision: string, boxes: Record<string, unknown>, retiring?: Record<string, unknown>) =>
  JSON.stringify({ version: 1, revision, boxes: { 'node-1': boxes }, ...(retiring === undefined ? {} : { retiring: { 'node-1': retiring } }) });
const valueAt = (doc: Doc, section: 'boxes' | 'retiring', key: string) => ((doc[section] as Record<string, Record<string, unknown>>)['node-1']!)[key];
const lineOf = (res: { json(): unknown }, path: string) =>
  ((res.json() as { plan: { lines: { path: string }[] } }).plan.lines).find((l) => l.path === path) as Record<string, unknown> | undefined;

describe('the writer table', () => {
  const writable = SETTINGS_CATALOGUE.filter((e) => e.box !== undefined && e.write === 'writable');

  it('is exactly the writable box entries of the catalogue, by their own pattern paths', () => {
    const w = open();
    expect([...w.writers.keys()].sort()).toEqual(writable.map((e) => e.path).sort());
    expect(writable.length).toBeGreaterThan(1);
    expect(w.writers.has('boxes.<node>.sessionSliceMemoryMax')).toBe(true);
  });

  it('holds no test box key', () => {
    const w = open();
    for (const path of w.writers.keys()) {
      const entry = SETTINGS_CATALOGUE.find((e) => e.path === path)!;
      expect(BOX_SETTING_TABLE[entry.box!].family, path).not.toBe('testbox');
    }
  });

  it('every writer asks no step-up of its own', () => {
    const w = open();
    for (const writer of w.writers.values()) expect(writer.stepUp({ path: SLICE, from: '1', to: { value: '8G' } })).toBe(false);
  });
});

describe('Apply of a box key through the real doors', () => {
  it('sends set with the value the box showed as expect (a derived "auto" value: the row\'s actual value), answers applied, and the live document shows the new value', async () => {
    const w = open();
    w.box.sized.set(SLICE_KEY, '12G');
    const doc = await exportOf(w);
    expect(valueAt(doc, 'boxes', 'sessionSliceMemoryMax')).toBe('auto');
    const res = await post(w, 'apply', paste(doc.revision, { sessionSliceMemoryMax: '8G' }));
    expect(res.statusCode).toBe(200);
    const answer = res.json() as { lines: { path: string; outcome: string }[]; live: Doc };
    expect(answer.lines).toEqual([{ path: SLICE, outcome: 'applied', detail: null }]);
    expect(w.box.sets()).toEqual([{ sub: 'set', key: SLICE_KEY, value: '8G', expect: '12G' }]);
    expect(w.box.env.get(SLICE_KEY)).toBe('8G');
    expect(valueAt(answer.live, 'boxes', 'sessionSliceMemoryMax')).toBe('8G');
    // The answer's revision is the one a paste of it carries: it is not refused stale.
    const again = await post(w, 'apply', JSON.stringify({ version: 1, ...answer.live }));
    expect(again.statusCode, again.body).toBe(200);
    expect((again.json() as { lines: unknown[] }).lines).toEqual([]);
  });

  it('a literal from is the expect as it stands: String(from)', async () => {
    const w = open();
    w.box.env.set(SLICE_KEY, '2G');
    const doc = await exportOf(w);
    expect(valueAt(doc, 'boxes', 'sessionSliceMemoryMax')).toBe('2G');
    await post(w, 'apply', paste(doc.revision, { sessionSliceMemoryMax: '8G' }));
    expect(w.box.sets()).toEqual([{ sub: 'set', key: SLICE_KEY, value: '8G', expect: '2G' }]);
  });

  it('a retiring key is written by its own name, derived auto: expect is the row value', async () => {
    const w = open();
    const doc = await exportOf(w);
    const res = await post(w, 'apply', paste(doc.revision, {}, { [GRAPH_KEY]: '5G' }));
    expect(res.statusCode, res.body).toBe(200);
    expect(w.box.sets()).toEqual([{ sub: 'set', key: GRAPH_KEY, value: '5G', expect: BUILT_IN }]);
    expect(w.box.env.get(GRAPH_KEY)).toBe('5G');
  });

  it('an export taken right after a box write, pasted back unchanged, plans no line and refuses nothing', async () => {
    const w = open();
    const before = await exportOf(w);
    await post(w, 'apply', paste(before.revision, { sessionSliceMemoryMax: '8G' }));
    const after = await exportOf(w);
    expect(valueAt(after, 'boxes', 'sessionSliceMemoryMax')).toBe('8G');
    const res = await post(w, 'plan', JSON.stringify({ version: 1, ...after }));
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { plan: { lines: unknown[] } }).plan.lines).toEqual([]);
  });

  it('{clear:true} (a paste of null over an override) sends unset, with the override as expect', async () => {
    const w = open();
    w.box.env.set(SLICE_KEY, '12G');
    const doc = await exportOf(w);
    const res = await post(w, 'apply', paste(doc.revision, { sessionSliceMemoryMax: null }));
    expect(res.statusCode, res.body).toBe(200);
    expect(w.box.sets()).toEqual([{ sub: 'set', key: SLICE_KEY, unset: true, expect: '12G' }]);
    expect(w.box.env.has(SLICE_KEY)).toBe(false);
    expect((res.json() as { lines: { outcome: string }[] }).lines[0]!.outcome).toBe('applied');
  });

  it('"auto" clears the same way', async () => {
    const w = open();
    w.box.env.set(SLICE_KEY, '12G');
    const doc = await exportOf(w);
    await post(w, 'apply', paste(doc.revision, { sessionSliceMemoryMax: 'auto' }));
    expect(w.box.sets()).toEqual([{ sub: 'set', key: SLICE_KEY, unset: true, expect: '12G' }]);
  });

  it('the box moving between the plan and the write answers moved with the verb\'s sentence, and the file is untouched by the write', async () => {
    const w = open();
    w.box.env.set(SLICE_KEY, '2G');
    const doc = await exportOf(w);
    const text = paste(doc.revision, { sessionSliceMemoryMax: '8G' });
    expect((await post(w, 'plan', text)).statusCode).toBe(200);
    w.box.beforeSet = () => { w.box.env.set(SLICE_KEY, '4G'); w.box.beforeSet = null; };
    const res = await post(w, 'apply', text);
    expect(res.statusCode, res.body).toBe(200);
    const [line] = (res.json() as { lines: { path: string; outcome: string; detail: string }[] }).lines;
    expect(line).toMatchObject({ path: SLICE, outcome: 'moved' });
    expect(line!.detail).toContain('no longer give the value --expect names');
    expect(w.box.env.get(SLICE_KEY)).toBe('4G');
  });

  it('a key whose row reads refused is Check\'s hand-repair line, and Apply sends it nothing', async () => {
    const w = open();
    w.box.refused.add(SLICE_KEY);
    const doc = await exportOf(w);
    expect(valueAt(doc, 'boxes', 'sessionSliceMemoryMax')).toEqual({ unreadable: true });
    const text = paste(doc.revision, { sessionSliceMemoryMax: '8G' });
    const plan = await post(w, 'plan', text);
    expect(plan.statusCode, plan.body).toBe(200);
    expect(lineOf(plan, SLICE)).toMatchObject({ verdict: 'refused', why: `hand-repair: ${handRepairSentence(SLICE_KEY)}` });
    const res = await post(w, 'apply', text);
    expect(res.statusCode).toBe(409);
    expect(w.box.sets()).toEqual([]);
  });

  it('a node whose show answers unsupported plans do-it-there at the box\'s own terminal, and Apply reports it skipped', async () => {
    const w = open();
    w.box.script = (_l, call) => (call.sub === 'show' ? { kind: 'unsupported' } : undefined);
    const doc = await exportOf(w);
    const text = paste(doc.revision, { sessionSliceMemoryMax: '8G' });
    const plan = await post(w, 'plan', text);
    const line = lineOf(plan, SLICE)!;
    expect(line['verdict']).toBe('do-it-there');
    expect(String(line['place'])).toContain('the box\'s own terminal');
    expect(String(line['place'])).toContain('ccrc settings set CCRC_SESSION_SLICE_MEMORY_MAX <VALUE>');
    expect(String(line['place'])).toContain('predates the settings-write op');
    const res = await post(w, 'apply', text);
    expect((res.json() as { lines: { outcome: string }[] }).lines[0]!.outcome).toBe('skipped');
    expect(w.box.sets()).toEqual([]);
  });

  it('a second node is read and written by its own id and label', async () => {
    const w = open();
    w.box.nodes = [NODE_1, NODE_2];
    const doc = await exportOf(w);
    const text = JSON.stringify({ version: 1, revision: doc.revision, boxes: { 'node-2': { sessionSliceMemoryMax: '8G' } } });
    const res = await post(w, 'apply', text);
    expect(res.statusCode, res.body).toBe(200);
    expect(w.box.calls.filter((c) => c.call.sub === 'set').map((c) => c.label)).toEqual(['server']);
  });

  it('the serialiser: no ask runs while the hold is held (the hold wraps only the re-plan)', async () => {
    const w = open();
    const doc = await exportOf(w);
    const askedHeld: string[] = [];
    w.box.onAsk = (call) => { if (w.held()) askedHeld.push(call.sub); };
    const res = await post(w, 'apply', paste(doc.revision, { sessionSliceMemoryMax: '8G' }));
    expect(res.statusCode, res.body).toBe(200);
    expect(askedHeld).toEqual([]);
    // The hold was taken (the re-plan), and the box was asked: show (before), show (answer) and set between.
    expect(w.mutex.holds).toBe(1);
    expect(w.box.calls.map((c) => c.call.sub)).toEqual(['show', 'show', 'set', 'show', 'show']);
  });

  it('Check takes a fresh read of its own and no hold', async () => {
    const w = open();
    const doc = await exportOf(w);
    const before = w.box.calls.length;
    await post(w, 'plan', paste(doc.revision, { sessionSliceMemoryMax: '8G' }));
    expect(w.box.calls.length).toBe(before + 1);
    expect(w.mutex.holds).toBe(0);
  });
});

describe('a box key that opens a protection asks the step-up (settings-3b)', () => {
  const MERGE_KEY = 'CCRC_ADMIN_MERGE';
  const MERGE = `retiring.node-1.${MERGE_KEY}`;
  /** A box whose file has the admin-merge door off. */
  const mergeOff = (): FakeBox => { const b = new FakeBox(); b.env.set(MERGE_KEY, 'off'); return b; };

  it('turning the admin-merge door on (off to auto) is a widening line that asks the step-up', async () => {
    const w = open(mergeOff());
    const doc = await exportOf(w);
    const res = await post(w, 'plan', paste(doc.revision, {}, { [MERGE_KEY]: 'auto' }));
    expect(lineOf(res, MERGE)).toMatchObject({ verdict: 'confirm', cls: 'widening', stepUp: true });
  });

  it('clearing the door back to its default (auto) asks the step-up too', async () => {
    const w = open(mergeOff());
    const doc = await exportOf(w);
    const res = await post(w, 'plan', paste(doc.revision, {}, { [MERGE_KEY]: null }));
    expect(lineOf(res, MERGE)).toMatchObject({ cls: 'widening', stepUp: true });
  });

  it('turning it off narrows and asks none', async () => {
    const b = new FakeBox();
    b.env.set(MERGE_KEY, 'auto');
    const w = open(b);
    const doc = await exportOf(w);
    const res = await post(w, 'plan', paste(doc.revision, {}, { [MERGE_KEY]: 'off' }));
    expect(lineOf(res, MERGE)).toMatchObject({ cls: 'narrowing', stepUp: false });
  });

  it('Apply without a fresh step-up is refused before the box is asked to write, and the file keeps off', async () => {
    const w = open(mergeOff(), { steppedUp: false });
    const doc = await exportOf(w);
    const res = await post(w, 'apply', paste(doc.revision, {}, { [MERGE_KEY]: 'auto' }));
    expect(res.json()).toMatchObject({ error: 'step-up-required' });
    expect(w.asks).toContain(true);
    expect(w.box.sets()).toEqual([]);
    expect(w.box.env.get(MERGE_KEY)).toBe('off');
  });
});

describe('check', () => {
  const change: ResolvedChange = { path: SLICE, from: 'auto', to: { value: '8G' } };
  const writerOf = async (w: World) => w.writers.get('boxes.<node>.sessionSliceMemoryMax')!;

  it('reads the newest fresh read, and takes no round trip of its own', async () => {
    const w = open();
    const writer = await writerOf(w);
    expect(await writer.check(change)).toEqual({ refusal: null, warning: null });
    expect(w.box.calls).toEqual([]);
    await w.fresh.read();
    w.box.refused.add(SLICE_KEY);
    expect(await writer.check(change), 'a refusal that has not been read is not seen').toEqual({ refusal: null, warning: null });
    await w.fresh.read();
    expect(await writer.check(change)).toEqual({ refusal: { word: 'hand-repair', detail: handRepairSentence(SLICE_KEY) }, warning: null });
    expect(w.box.calls.length).toBe(2);
  });

  it('a node that is unreadable for another reason is neither refused nor placed', async () => {
    const w = open();
    w.box.script = () => ({ kind: 'timeout' });
    await w.fresh.read();
    expect(await (await writerOf(w)).check(change)).toEqual({ refusal: null, warning: null });
  });

  it('a gated node whose caps lack the settings word is placed at the terminal too', async () => {
    const w = open();
    w.box.nodes = [{ ...NODE_1, caps: [] }];
    await w.fresh.read();
    expect(await (await writerOf(w)).check(change)).toMatchObject({ refusal: null, place: expect.stringContaining('the box\'s own terminal') });
  });
});

describe('write: each outcome', () => {
  const change: ResolvedChange = { path: SLICE, from: 'auto', to: { value: '8G' } };

  /** One write with `set` answered as scripted; the box's own `show` answers otherwise. */
  async function writeWith(set: SettingsWriteAsked | 'reject', c: ResolvedChange = change) {
    const w = open();
    await w.fresh.read();
    w.box.script = (_l, call) => (call.sub === 'set' ? set : undefined);
    const result = await w.writers.get('boxes.<node>.sessionSliceMemoryMax')!.write(c, ACTOR);
    return { w, result, subs: w.box.calls.map((x) => x.call.sub) };
  }

  it.each([
    ['written', 'written: CCRC_SESSION_SLICE_MEMORY_MAX: 8G\n'],
    ['removed', 'removed: the line is removed\n'],
  ])('exit 0 %s asks show again and answers applied', async (_w, stdout) => {
    const { result, subs } = await writeWith(exited(0, stdout));
    expect(result).toEqual({ kind: 'applied' });
    expect(subs).toEqual(['show', 'set', 'show']);
  });

  it('exit 0 unchanged answers unchanged, and asks nothing more', async () => {
    const { result, subs } = await writeWith(exited(0, 'unchanged: ccrc.env already says so\n'));
    expect(result).toEqual({ kind: 'unchanged' });
    expect(subs).toEqual(['show', 'set']);
  });

  it('exit 1 moved answers moved with the verb\'s sentence', async () => {
    const { result } = await writeWith(exited(1, 'moved: the box has a different value now; nothing was written\n'));
    expect(result).toEqual({ kind: 'moved', detail: 'the box has a different value now; nothing was written' });
  });

  it.each(['not-settable', 'bad-value', 'busy'])('exit 1 %s answers refused with that word and the verb\'s sentence', async (word) => {
    const { result, subs } = await writeWith(exited(1, `${word}: the verb's sentence; nothing was written\n`));
    expect(result).toEqual({ kind: 'refused', word, detail: 'the verb\'s sentence; nothing was written' });
    expect(subs).toEqual(['show', 'set']);
  });

  it('exit 1 unmeasured answers unmeasured with the sentence', async () => {
    const { result } = await writeWith(exited(1, 'unmeasured: the update lock could not be taken; nothing was written\n'));
    expect(result).toEqual({ kind: 'unmeasured', why: 'the update lock could not be taken; nothing was written' });
  });

  it('a silent non-zero exit is refused as `refused`: the box refused before it read the write, and nothing was written', async () => {
    const { result } = await writeWith(exited(2, ''));
    expect(result).toMatchObject({ kind: 'refused', word: 'refused' });
    expect((result as { detail: string }).detail).toContain('nothing was written');
  });

  it.each([
    ['unreadable stdout', exited(1, 'what is this\n')],
    ['a silent exit 0', exited(0, '')],
    ['an outcome word under a non-zero exit', exited(1, 'written: x\n')],
    ['an unchanged word under a non-zero exit', exited(3, 'unchanged: x\n')],
    ['a refusal word under exit 0', exited(0, 'moved: x\n')],
    ['a busy word under exit 0', exited(0, 'busy: x\n')],
    ['timeout', { kind: 'timeout' } as SettingsWriteAsked],
    ['too-large', { kind: 'too-large' } as SettingsWriteAsked],
    ['lost', { kind: 'lost' } as SettingsWriteAsked],
    ['a rejecting ask', 'reject' as const],
  ])('%s is unmeasured, never refused or applied', async (_name, set) => {
    const { result, subs } = await writeWith(set);
    expect(result.kind).toBe('unmeasured');
    expect(subs.filter((s) => s === 'show')).toEqual(['show']);
  });

  it.each([
    [{ kind: 'unsupported' } as SettingsWriteAsked, 'unsupported'],
    [{ kind: 'not-started' } as SettingsWriteAsked, 'not-started'],
    [{ kind: 'busy' } as SettingsWriteAsked, 'busy'],
    [{ kind: 'refused', why: 'bad-value' } as SettingsWriteAsked, 'refused'],
  ])('%j (nothing ran) is refused with the word %s', async (set, word) => {
    const { result } = await writeWith(set);
    expect(result).toMatchObject({ kind: 'refused', word });
  });

  it('the actor is not sent to the box', async () => {
    const { w } = await writeWith(exited(0, 'written: x\n'));
    expect(JSON.stringify(w.box.calls)).not.toContain('device-a');
  });

  it('a derived "auto" from whose row does not read ok is unmeasured and sends nothing', async () => {
    const w = open();
    await w.fresh.read();
    w.box.refused.add(SLICE_KEY);
    await w.fresh.read();
    const result = await w.writers.get('boxes.<node>.sessionSliceMemoryMax')!.write(change, ACTOR);
    expect(result.kind).toBe('unmeasured');
    expect(w.box.sets()).toEqual([]);
  });

  it('a derived "auto" from, when a newer read shows the key set in the file since the plan, is moved and sends nothing (compare-and-set)', async () => {
    const w = open();
    await w.fresh.read();
    // Between the plan's read and the write, the box's file sets the key, and another fresh read (a second Apply's or an
    // Export's) becomes the newest. The plan's `auto` no longer holds, so its value must never become the write's expect.
    w.box.env.set(SLICE_KEY, '9G');
    await w.fresh.read();
    const result = await w.writers.get('boxes.<node>.sessionSliceMemoryMax')!.write(change, ACTOR);
    expect(result.kind).toBe('moved');
    expect(w.box.sets()).toEqual([]);
    expect(w.box.env.get(SLICE_KEY)).toBe('9G');
  });

  it('with no fresh read taken, or a node the read does not list, it is unmeasured and sends nothing', async () => {
    const w = open();
    const writer = w.writers.get('boxes.<node>.sessionSliceMemoryMax')!;
    expect((await writer.write(change, ACTOR)).kind).toBe('unmeasured');
    await w.fresh.read();
    expect((await writer.write({ ...change, path: 'boxes.node-9.sessionSliceMemoryMax' }, ACTOR)).kind).toBe('unmeasured');
    expect(w.box.sets()).toEqual([]);
  });

  it('a node whose fresh read failed is unmeasured, and sends nothing', async () => {
    const w = open();
    w.box.script = (_l, call) => (call.sub === 'show' ? { kind: 'timeout' } : undefined);
    await w.fresh.read();
    const result = await w.writers.get('boxes.<node>.sessionSliceMemoryMax')!.write({ ...change, from: '2G' }, ACTOR);
    expect(result.kind).toBe('unmeasured');
    expect(w.box.sets()).toEqual([]);
  });
});
