// Settings plan 2026-12-13, wave S2, Task 4: `POST /api/settings/plan` and `POST /api/settings/apply`. Check answers dark
// (D-9656); Apply refuses `auth-off` dark, asks the step-up once, writes in `applyOrder`, never undoes a line, reports a
// `do-it-there` line `skipped`, and refuses a paste whole (`revision-missing`, `has-refused`) while a changes body answers
// per line. Neither door logs the pasted text (review 5961's F16). Neutral names only: this repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_CATALOGUE, entryFor } from '../../shared/settingsCatalogue.js';
import { SETTINGS_DOC_MAX_CHARS, checkDocumentText, type SettingsDocument } from '../../shared/settingsDoc.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { openApply, exportDoc, post, type ApplyWorld } from './settingsApplyFixture.js';

const ROLL = 'retiring.automation.rollIdle';
const CHANNEL = 'fleet.update.channel';
const CAP = 'fleet.workersCap';

let world: ApplyWorld | undefined;
afterEach(async () => { await world?.app.close(); world = undefined; vi.restoreAllMocks(); });
const open = (o: Parameters<typeof openApply>[0]): ApplyWorld => (world = openApply(o));

/** A paste of the live export with these keys set, as JSON text. */
async function pasteOf(w: ApplyWorld, set: Record<string, unknown>, revision?: string | null): Promise<string> {
  const doc = await exportDoc(w);
  const paste: Record<string, unknown> = { version: 1, revision: revision === undefined ? doc.revision : revision };
  if (revision === null) delete paste['revision'];
  for (const [path, v] of Object.entries(set)) {
    const keys = path.split('.');
    let node = paste;
    for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
    node[keys.at(-1)!] = v;
  }
  return JSON.stringify(paste, null, 2);
}
const changesText = (...cs: { path: string; from: unknown; to: unknown }[]) => JSON.stringify({ version: 1, changes: cs });

describe('Check: POST /api/settings/plan', () => {
  it('answers while sign-in is dark, and asks no account gate', async () => {
    const w = open({ armed: false, writers: { [ROLL]: {} } });
    const res = await post(w, 'plan', await pasteOf(w, { [ROLL]: 'off' }));
    expect(res.statusCode).toBe(200);
    const body = res.json() as { plan: { lines: { path: string; verdict: string }[] } };
    expect(body.plan.lines.map((l) => [l.path, l.verdict])).toEqual([[ROLL, 'applies']]);
    expect(w.asks).toEqual([]);
    expect(w.writes).toEqual([]);
  });
  it('refuses a text the shared check refuses, bad-document with its problems, never the text', async () => {
    const w = open({ armed: true });
    const res = await post(w, 'plan', '{"version":1,"revision":"c41f9a07","fleet":{"nothing-here":1}}');
    expect(res.statusCode).toBe(400);
    const body = res.json() as { error: string; problems: { word: string }[] };
    expect(body.error).toBe('bad-document');
    expect(body.problems.map((p) => p.word)).toEqual(['unknown-key']);
  });
  it('refuses a body that is not { text }', async () => {
    const w = open({ armed: true });
    const res = await w.app.inject({ method: 'POST', url: '/api/settings/plan', payload: { version: 1 } });
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([400, 'bad-request']);
  });
});

describe('Apply: POST /api/settings/apply', () => {
  it('refuses auth-off while sign-in is dark, and writes nothing', async () => {
    const w = open({ armed: false, writers: { [ROLL]: {} } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off' }));
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([501, 'auth-off']);
    expect(w.writes).toEqual([]);
  });

  it('armed, writes an ordinary line with no step-up and answers the live document read again', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off' }));
    expect(res.statusCode).toBe(200);
    const body = res.json() as { lines: unknown[]; live: { revision: string; retiring: { automation: { rollIdle: unknown } } } };
    expect(body.lines).toEqual([{ path: ROLL, outcome: 'applied', detail: null }]);
    expect(body.live.retiring.automation.rollIdle).toBe('off');
    expect(w.asks).toEqual([{ stepUp: false }]);
    expect(w.mutex.holds).toBe(1);
  });

  it('asks the step-up once for a plan with two lines that ask it, and writes nothing without it', async () => {
    const writers = { [CHANNEL]: {}, [CAP]: {} };
    const refused = open({ armed: true, writers, steppedUp: false });
    const text = await pasteOf(refused, { [CHANNEL]: 'dev', [CAP]: 8 });
    const r1 = await post(refused, 'apply', text);
    expect([r1.statusCode, (r1.json() as { error: string }).error]).toEqual([403, 'step-up-required']);
    expect(refused.writes).toEqual([]);
    await refused.app.close();

    const w = open({ armed: true, writers });
    const r2 = await post(w, 'apply', await pasteOf(w, { [CHANNEL]: 'dev', [CAP]: 8 }));
    expect(r2.statusCode).toBe(200);
    expect(w.asks).toEqual([{ stepUp: false }, { stepUp: true }]);
    expect(w.writes.sort()).toEqual([CAP, CHANNEL].sort());
  });

  it('a line refused mid-run does not undo the line before it, and the line after still runs', async () => {
    const w = open({ armed: true, writers: {
      [ROLL]: {}, [CAP]: { write: () => ({ kind: 'refused', word: 'cap-over', detail: 'above the box' }) }, [CHANNEL]: {},
    } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off', [CAP]: 8, [CHANNEL]: 'dev' }));
    expect(res.statusCode).toBe(200);
    const lines = (res.json() as { lines: { path: string; outcome: string; detail: string | null }[] }).lines;
    expect(Object.fromEntries(lines.map((l) => [l.path, l.outcome]))).toEqual({ [ROLL]: 'applied', [CAP]: 'refused', [CHANNEL]: 'applied' });
    expect(lines.find((l) => l.path === CAP)!.detail).toBe('cap-over: above the box');
    expect(w.state.get(ROLL)).toBe('off');
    expect(w.state.get(CHANNEL)).toBe('dev');
  });

  it('a confirm line with no writer is reported skipped with its place, never dropped', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off', [CHANNEL]: 'dev' }));
    expect(res.statusCode).toBe(200);
    const lines = (res.json() as { lines: { path: string; outcome: string; detail: string | null }[] }).lines;
    expect(lines.find((l) => l.path === CHANNEL)).toEqual({ path: CHANNEL, outcome: 'skipped', detail: `set it on ${entryFor(CHANNEL)!.place}` });
    expect(w.writes).toEqual([ROLL]);
    // A skipped line asks no step-up: nothing it would write is written here.
    expect(w.asks).toEqual([{ stepUp: false }]);
  });

  it('a paste with one refused line is refused has-refused, with the plan, and writes nothing', async () => {
    const w = open({ armed: true, writers: {
      [ROLL]: { check: () => ({ refusal: { word: 'bad-targets', detail: 'not now' }, warning: null }) }, [CHANNEL]: {},
    } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off', [CHANNEL]: 'dev' }));
    expect(res.statusCode).toBe(409);
    const body = res.json() as { error: string; plan: { lines: { path: string; verdict: string }[] } };
    expect(body.error).toBe('has-refused');
    expect(body.plan.lines.find((l) => l.path === ROLL)!.verdict).toBe('refused');
    expect(w.writes).toEqual([]);
  });

  it('a paste with no revision is refused revision-missing', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const res = await post(w, 'apply', await pasteOf(w, { [ROLL]: 'off' }, null));
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([400, 'revision-missing']);
    expect(w.writes).toEqual([]);
  });

  it('a changes body applies its other lines and reports the moved one moved and the refused one refused', async () => {
    const w = open({ armed: true, writers: {
      [ROLL]: {}, [CAP]: { check: () => ({ refusal: { word: 'cap-over', detail: 'above the box' }, warning: null }) }, [CHANNEL]: {},
    } });
    const res = await post(w, 'apply', changesText(
      { path: ROLL, from: null, to: 'off' },
      { path: CHANNEL, from: 'dev', to: 'stable' },
      { path: CAP, from: 'auto', to: 8 },
    ));
    expect(res.statusCode).toBe(200);
    const lines = (res.json() as { lines: { path: string; outcome: string }[] }).lines;
    expect(Object.fromEntries(lines.map((l) => [l.path, l.outcome]))).toEqual({ [ROLL]: 'applied', [CHANNEL]: 'moved', [CAP]: 'refused' });
    expect(w.writes).toEqual([ROLL]);
  });

  it('neither door logs or echoes the pasted text (review 5961 F16)', async () => {
    const said: string[] = [];
    for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation((...a) => { said.push(a.map(String).join(' ')); });
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const marker = 'pasted-marker-7f3a';
    const text = await pasteOf(w, { [ROLL]: 'off', 'integrations.testBox': { note: marker } });
    for (const door of ['plan', 'apply'] as const) {
      const res = await post(w, door, text);
      expect(res.body).not.toContain(marker);
    }
    expect(said.join('\n')).not.toContain(marker);
  });
});

describe('nothing pasted comes back in a refusal (review 5989 F2, A3)', () => {
  it('a passphrase in a refused line of a paste is nowhere in the 409 has-refused body', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const doc = await exportDoc(w);
    const node = Object.keys(doc.boxes as Record<string, unknown>)[0]!;
    // One key spelled twice, nested and dotted: the planner refuses both lines (D-9691), and before F2 each echoed its `to`.
    const paste = { version: 1, revision: doc.revision, boxes: {
      [node]: { publicName: 'correct horse battery staple ridge' }, [`${node}.publicName`]: 'correct horse battery staple two',
    } };
    const checked = checkDocumentText(JSON.stringify(paste), doc as unknown as SettingsDocument);
    expect(checked.ok).toBe(true);
    const res = await post(w, 'apply', JSON.stringify(paste));
    expect(res.statusCode).toBe(409);
    const body = res.json() as { error: string; plan: { lines: { path: string; verdict: string }[] } };
    expect(body.error).toBe('has-refused');
    expect(body.plan.lines.map((l) => l.verdict)).toEqual(['refused', 'refused']);
    expect(res.body).not.toContain('horse');
    expect(w.writes).toEqual([]);
  });

  it('a text up to the check\'s character cap reaches the check whatever its bytes, one just over it gets too-large, and one far past the derived body limit gets Fastify\'s 413 (review 6005 F6)', async () => {
    const w = open({ armed: true });
    const word = async (text: string): Promise<[number, string, string[]]> => {
      const res = await post(w, 'plan', text);
      const body = res.json() as { error?: string; problems?: { word: string }[] };
      return [res.statusCode, body.error ?? '', (body.problems ?? []).map((p) => p.word)];
    };
    // Three bytes a unit in UTF-8, and six where JSON writes a `\u` escape: each at the cap is the check's own not-json.
    expect(await word('€'.repeat(SETTINGS_DOC_MAX_CHARS))).toEqual([400, 'bad-document', ['not-json']]);
    expect(await word('\u0001'.repeat(SETTINGS_DOC_MAX_CHARS))).toEqual([400, 'bad-document', ['not-json']]);
    expect(await word('€'.repeat(SETTINGS_DOC_MAX_CHARS + 1))).toEqual([400, 'bad-document', ['too-large']]);
    expect(await word('\u0001'.repeat(SETTINGS_DOC_MAX_CHARS + 1))).toEqual([400, 'bad-document', ['too-large']]);
    // The body limit is the cap times six bytes plus 4 KiB: past it Fastify answers before the door reads anything.
    expect((await post(w, 'plan', '\u0001'.repeat(SETTINGS_DOC_MAX_CHARS * 2))).statusCode).toBe(413);
  });
});

describe('review 6005: the answer hook\'s masker, and a deep dropped copy at the door', () => {
  // F5 (vi): the doors with the server's own masker. The export the console shows has passed the answer hook, so a live
  // value holding a token shape reaches the person as the mask notice; that export pasted back with one change plans that
  // change alone, and Apply writes it alone.
  it('an export holding a masked value round-trips through Check and Apply with the real masker', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} }, masker: SHAPE_ONLY_MASKER });
    const raw = await exportDoc(w);
    const node = Object.keys(raw.boxes as Record<string, unknown>)[0]!;
    const token = `${'sk-'}${'A'.repeat(12)}`;   // a shape the masker counts, never a real one
    w.state.set(`boxes.${node}.publicName`, `box-${token}`);
    const shown = SHAPE_ONLY_MASKER.maskDeep(await exportDoc(w));
    const shownName = (shown.boxes as Record<string, Record<string, unknown>>)[node]!['publicName'];
    expect(shownName).not.toBe(`box-${token}`);
    expect(JSON.stringify(shown)).not.toContain(token);
    const text = JSON.stringify({ ...shown, retiring: { automation: { rollIdle: 'off' } } });
    const plan = await post(w, 'plan', text);
    expect(plan.statusCode).toBe(200);
    expect((plan.json() as { plan: { lines: { path: string; verdict: string }[] } }).plan.lines.map((l) => [l.path, l.verdict]))
      .toEqual([[ROLL, 'applies']]);
    const res = await post(w, 'apply', text);
    expect(res.statusCode).toBe(200);
    expect((res.json() as { lines: unknown[] }).lines).toEqual([{ path: ROLL, outcome: 'applied', detail: null }]);
    expect(w.writes).toEqual([ROLL]);
    expect(w.state.get(`boxes.${node}.publicName`)).toBe(`box-${token}`);
  });

  // F4: a copy of a repeated key that JSON.parse dropped, nested 20 000 deep, is a normal refusal at the door, never a 500.
  it('a deep dropped copy of a repeated key is refused bad-document too-large by Check and Apply, never a 500', async () => {
    const w = open({ armed: true, writers: { [ROLL]: {} } });
    const text = `{"version":1,"revision":"abcdef01","zz":${'['.repeat(20_000)}${']'.repeat(20_000)},"zz":1}`;
    for (const door of ['plan', 'apply'] as const) {
      const res = await post(w, door, text);
      const body = res.json() as { error: string; problems: { word: string }[] };
      expect([res.statusCode, body.error, body.problems.map((p) => p.word)], door).toEqual([400, 'bad-document', ['too-large']]);
    }
    expect(w.writes).toEqual([]);
  });
});

describe('the fixture covers the catalogue it writes', () => {
  it('every key the tests write is a writable catalogue entry', () => {
    for (const p of [ROLL, CHANNEL, CAP]) expect(SETTINGS_CATALOGUE.find((e) => e.path === p)?.write).toBe('writable');
  });
});
