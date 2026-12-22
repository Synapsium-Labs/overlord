// Settings plan 2026-12-13, wave S6, Task 2: the fresh box read. `FreshBoxSettings` asks every listed node `show` (through the
// caps gate first), keeps every distinction the answer carried, and fills S1's `BoxSettingsSource` for Export, Check and Apply.
// Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { parseBoxSettings } from '../src/update/boxSettings.js';
import { FreshBoxSettings, askByLabel } from '../src/update/boxSettingsFresh.js';
import { boxKeyOfDoc, boxSourceOf } from '../src/settings/readings.js';
import type { SettingsWriteAsked } from '../../shared/settings-write.js';
import { FakeBox, NODE_1, NODE_2, exited } from './settingsFakeBox.js';

const SLICE = 'CCRC_SESSION_SLICE_MEMORY_MAX';

/** One read through a fake box whose `show` answers `asked` (or throws for 'reject'). */
async function readWith(asked: SettingsWriteAsked | 'reject') {
  const box = new FakeBox();
  box.script = () => asked;
  const fresh = new FreshBoxSettings(box);
  const read = await fresh.read();
  return { box, fresh, read, key: fresh.sourceOf(read).key('node-1', SLICE) };
}

describe('the fake box builds a document parseBoxSettings accepts', () => {
  it('is accepted whole', () => {
    expect(parseBoxSettings(new FakeBox().docJson())).not.toBeNull();
  });
});

describe('FreshBoxSettings.read maps every answer, keeping each distinction', () => {
  it('exited 0 with a document is a doc, and its key answers the row through the shared reader', async () => {
    const box = new FakeBox();
    box.env.set(SLICE, '12G');
    const fresh = new FreshBoxSettings(box);
    const read = await fresh.read();
    expect(read.listing.ok && read.listing.nodes[0]!.read.kind).toBe('doc');
    expect(fresh.sourceOf(read).key('node-1', SLICE)).toEqual({ value: '12G', from: 'file' });
  });

  it('exited 0 with text parseBoxSettings rejects is malformed', async () => {
    const { read, key } = await readWith(exited(0, '{"v":9}'));
    expect(read.listing.ok && read.listing.nodes[0]!.read).toEqual({ kind: 'failed', state: 'malformed', asked: 'malformed' });
    expect(key).toEqual({ unmeasured: 'this box\'s settings could not be read fresh (malformed)' });
  });

  it('a non-zero exit is unreadable, asked naming the code', async () => {
    const { read, key } = await readWith(exited(3, ''));
    expect(read.listing.ok && read.listing.nodes[0]!.read).toEqual({ kind: 'failed', state: 'unreadable', asked: 'exited-3' });
    expect(key).toEqual({ unmeasured: 'this box\'s settings could not be read fresh (exited-3)' });
  });

  it('a non-zero exit that printed a valid document is still unreadable (nothing the verb said under a failure is trusted)', async () => {
    const box = new FakeBox();
    box.script = () => exited(1, box.docJson());
    const read = await new FreshBoxSettings(box).read();
    expect(read.listing.ok && read.listing.nodes[0]!.read).toMatchObject({ kind: 'failed', state: 'unreadable', asked: 'exited-1' });
  });

  it.each([
    [{ kind: 'unsupported' } as SettingsWriteAsked, 'not-supported', 'unsupported'],
    [{ kind: 'too-large' } as SettingsWriteAsked, 'too-large', 'too-large'],
    [{ kind: 'timeout' } as SettingsWriteAsked, 'unreadable', 'timeout'],
    [{ kind: 'lost' } as SettingsWriteAsked, 'unreadable', 'lost'],
    [{ kind: 'not-started' } as SettingsWriteAsked, 'unreadable', 'not-started'],
    [{ kind: 'busy' } as SettingsWriteAsked, 'unreadable', 'busy'],
    [{ kind: 'refused', why: 'bad-shape' } as SettingsWriteAsked, 'unreadable', 'refused'],
  ])('%j is failed %s, asked %s', async (asked, state, word) => {
    const { read, key } = await readWith(asked);
    expect(read.listing.ok && read.listing.nodes[0]!.read).toEqual({ kind: 'failed', state, asked: word });
    expect(key).toEqual({ unmeasured: `this box's settings could not be read fresh (${word})` });
  });

  it('a rejecting ask is read as lost', async () => {
    const { read } = await readWith('reject');
    expect(read.listing.ok && read.listing.nodes[0]!.read).toEqual({ kind: 'failed', state: 'unreadable', asked: 'lost' });
  });

  it('a node that fails does not spoil another', async () => {
    const box = new FakeBox();
    box.nodes = [NODE_1, NODE_2];
    box.script = (label) => (label === 'server' ? { kind: 'timeout' } : undefined);
    const fresh = new FreshBoxSettings(box);
    const src = fresh.sourceOf(await fresh.read());
    expect(src.key('node-1', SLICE)).toMatchObject({ value: '1' });
    expect(src.key('node-2', SLICE)).toEqual({ unmeasured: 'this box\'s settings could not be read fresh (timeout)' });
  });

  it('asks every node in parallel, by its label', async () => {
    const box = new FakeBox();
    box.nodes = [NODE_1, NODE_2];
    // Each ask waits for the other to have been asked: a serial read would never finish.
    let asked = 0;
    let release!: () => void;
    const both = new Promise<void>((r) => { release = r; });
    const orig = box.ask.bind(box);
    box.ask = async (l, c) => { asked += 1; if (asked === 2) release(); await both; return orig(l, c); };
    const done = await Promise.race([
      new FreshBoxSettings(box).read().then(() => 'done'), new Promise((r) => { setTimeout(() => r('serial'), 1500); }),
    ]);
    expect(done).toBe('done');
    expect(box.calls.map((c) => c.label).sort()).toEqual(['fleet', 'server']);
    expect(box.calls.every((c) => c.call.sub === 'show')).toBe(true);
  });
});

describe('the caps gate comes before the op', () => {
  it.each([
    [{ os: 'unknown' as const, caps: [] as string[] }, 'caps-unmeasured'],
    [{ os: 'linux' as const, caps: ['tmux'] }, 'not-supported'],
  ])('%j issues no op and keeps the gate\'s word', async (over, state) => {
    const box = new FakeBox();
    box.nodes = [{ ...NODE_1, ...over }];
    const fresh = new FreshBoxSettings(box);
    const read = await fresh.read();
    expect(box.calls).toEqual([]);
    expect(read.listing.ok && read.listing.nodes[0]!.read).toMatchObject({ kind: 'failed', state, asked: 'not-asked' });
  });
});

describe('askByLabel: each label reaches its own arm, and no other box answers for a label the table does not name', () => {
  const show = { sub: 'show' } as const;
  function arms() {
    const calls: string[] = [];
    const arm = (name: string) => async (): Promise<SettingsWriteAsked> => { calls.push(name); return exited(0, name); };
    return { calls, ask: askByLabel({ fleet: arm('fleet'), server: arm('server') }) };
  }

  it('fleet and server each reach their own arm', async () => {
    const a = arms();
    expect(await a.ask('fleet', show)).toEqual(exited(0, 'fleet'));
    expect(await a.ask('server', show)).toEqual(exited(0, 'server'));
    expect(a.calls).toEqual(['fleet', 'server']);
  });

  it.each(['node-3', 'constructor', ''])('a label the table does not name (%j) answers not-started and runs no arm', async (label) => {
    const a = arms();
    expect(await a.ask(label, show)).toEqual({ kind: 'not-started' });
    expect(a.calls).toEqual([]);
  });
});

describe('the listing', () => {
  it('a listing failure exports unmeasured nodes and asks nothing', async () => {
    const box = new FakeBox();
    box.listFailure = 'the store is locked';
    const fresh = new FreshBoxSettings(box);
    const read = await fresh.read();
    expect(read.listing).toEqual({ ok: false, why: 'the store is locked' });
    expect(fresh.sourceOf(read).nodes()).toEqual({ ok: false, why: 'the store is locked' });
    expect(box.calls).toEqual([]);
  });

  it('a throwing list is a listing failure, never a rejection', async () => {
    const box = new FakeBox();
    box.list = () => { throw new Error('boom'); };
    const read = await new FreshBoxSettings(box).read();
    expect(read.listing).toEqual({ ok: false, why: 'boom' });
  });

  it('nodes() carries each node id and role', async () => {
    const box = new FakeBox();
    box.nodes = [NODE_1, NODE_2];
    const fresh = new FreshBoxSettings(box);
    expect(fresh.sourceOf(await fresh.read()).nodes()).toEqual({
      ok: true, nodes: [{ nodeId: 'node-1', role: 'fleet' }, { nodeId: 'node-2', role: 'server' }],
    });
  });

  it('a node the read does not list is unmeasured', async () => {
    const fresh = new FreshBoxSettings(new FakeBox());
    expect(fresh.sourceOf(await fresh.read()).key('node-9', SLICE)).toEqual({ unmeasured: 'this box is not in the node list' });
  });
});

describe('latest', () => {
  it('is null before a read, then the newest read taken', async () => {
    const box = new FakeBox();
    const fresh = new FreshBoxSettings(box);
    expect(fresh.latest()).toBeNull();
    const first = await fresh.read();
    expect(fresh.latest()).toBe(first);
    box.env.set(SLICE, '9G');
    const second = await fresh.read();
    expect(fresh.latest()).toBe(second);
    expect(fresh.sourceOf(fresh.latest()!).key('node-1', SLICE)).toEqual({ value: '9G', from: 'file' });
  });

  it('two instances share nothing', async () => {
    const a = new FreshBoxSettings(new FakeBox());
    const b = new FreshBoxSettings(new FakeBox());
    await a.read();
    expect(b.latest()).toBeNull();
  });
});

describe('boxSourceOf still answers as before, through the shared row reader', () => {
  const held = (rows: readonly object[]) => new Map([['node-1', { read: { state: 'ok' as const, doc: { v: 2, settings: rows } as never } }]]);
  const store = { nodes: () => [{ nodeId: 'node-1', role: 'fleet' }] } as never;
  const key = (rows: readonly object[], k = SLICE) => boxSourceOf(store, () => held(rows)).key('node-1', k);

  it('an ok row is its value and from; a missing row, a refused row and an unmeasured row each keep their words', () => {
    expect(key([{ key: SLICE, state: 'ok', value: '8G', from: 'sized' }])).toEqual({ value: '8G', from: 'sized' });
    expect(key([])).toEqual({ unmeasured: 'this box\'s build does not report it' });
    expect(key([{ key: SLICE, state: 'refused', from: 'file', why: 'x' }])).toEqual({ unmeasured: 'refused by its check' });
    expect(key([{ key: SLICE, state: 'unmeasured', why: 'x' }])).toEqual({ unmeasured: 'unmeasured on the box' });
  });

  it('boxKeyOfDoc is the one reader both call', () => {
    const doc = { v: 2, settings: [{ key: SLICE, state: 'ok', value: '8G', from: 'sized' }] } as never;
    expect(boxKeyOfDoc(doc, SLICE)).toEqual({ value: '8G', from: 'sized' });
  });
});
