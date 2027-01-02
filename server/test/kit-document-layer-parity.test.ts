// Kit W26, slice kit-document-apply (spec §3: "the layer door's rules, asked of each changed layer"): one sweep drives the layer door
// (`PUT /api/kit/layers/:scope/:key`) and the document door with the same change and holds them to one answer: the same word, the same
// packages, the same step-up, the same number of census reads, and the same rows and events. `kit-document-refusals.test.ts` pins a
// table of chosen cases over the real server; this one asks every combination of the packages a rule tells apart.
import { afterEach, describe, expect, it } from 'vitest';
import type { KitLayerScope, PackageStoreState } from '../../shared/kit.js';
import type { KitDocument } from '../../shared/kitDocument.js';
import { kitStoreView, setLayer } from '../src/kit/kitStore.js';
import { HOOK, LOOSE, PLAIN, STAGED, censusOf, docRig, type DocRig } from './kitDocumentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const rigs: DocRig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) await r.app.close(); removeTmpFixtures(); });
const rig = (...a: Parameters<typeof docRig>): DocRig => { const r = docRig(...a); rigs.push(r); return r; };

const NAMES = [HOOK.name, LOOSE.name, PLAIN.name, 'absent-tool@market-a', 'ccrc', 'ccrc-linear'];
const SUBSETS = Array.from({ length: 2 ** NAMES.length }, (_, bits) => NAMES.filter((_n, i) => (bits & (1 << i)) !== 0));
const LAYERS: readonly [KitLayerScope, string, readonly string[] | null][] =
  [['role', 'worker', [PLAIN.name]], ['role', 'overlord', null], ['role', 'reviewer', [HOOK.name]], ['project', 'project-a', [LOOSE.name]], ['project', 'project-b', null]];
const CENSUSES: readonly [string, PackageStoreState | undefined][] = [
  ['staged', STAGED], ['one package staged', { state: 'read', packages: [{ name: PLAIN.name, versions: ['1.0.0'] }] }], ['no store', undefined], ['an unreadable store', { state: 'unreadable', detail: 'denied' } as PackageStoreState],
];
const withLayer = (doc: KitDocument, scope: KitLayerScope, key: string, packages: readonly string[]): KitDocument =>
  ({ ...doc, layers: { ...doc.layers, [scope]: { ...doc.layers[scope], [key]: packages } } });
/** What a write left, less its times. */
const left = (r: DocRig): unknown[] => [r.db.prepare('SELECT scope, key, packages FROM kit_layers ORDER BY scope, key').all(), r.db.prepare('SELECT act, detail FROM kit_events ORDER BY id').all()];

/** One change through both doors. `seen` counts what each word was met. */
async function both(button: DocRig, document: DocRig, scope: KitLayerScope, key: string, packages: readonly string[], what: string, seen: Map<string, number>): Promise<void> {
  const before = left(button);
  button.censuses = 0; document.censuses = 0; button.asks.length = 0; document.asks.length = 0;
  const pressed = await button.app.inject({ method: 'PUT', url: `/api/kit/layers/${scope}/${key}`, payload: { packages } });
  const body = pressed.json() as { ok: boolean; error?: string; packages?: string[]; gaps?: { name: string }[]; widened?: boolean };
  const doc = withLayer(await document.read(), scope, key, packages);
  const { plan } = (await document.plan(doc)).body;
  expect(document.censuses, `${what}: census reads of a preview`).toBe(button.censuses);
  const res = await document.apply(doc, plan.planHash);
  const own = plan.lines.filter((l) => l.path === `layers.${scope}.${key}`);
  expect(own, `${what}: every line is this layer's`).toEqual(plan.lines.filter((l) => l.group !== 'kept'));
  seen.set(body.error ?? 'ok', (seen.get(body.error ?? 'ok') ?? 0) + 1);
  if (!body.ok) {
    expect(own.map((l) => [l.group, l.word]), what).toEqual([['refused', body.error]]);
    const named = body.packages ?? body.gaps?.map((g) => g.name).sort();
    if (named !== undefined) expect(own[0]!.names, what).toEqual(named);
    for (const n of own[0]!.names) expect(own[0]!.text, what).toContain(n);
    expect([res.status, res.body.error], what).toEqual([409, 'has-refused']);
    expect([left(button), left(document)], what).toEqual([before, before]);
    return;
  }
  expect(res.status, `${what}: ${JSON.stringify(res.body)}`).toBe(200);
  expect(plan.stepUp, what).toBe(body.widened);
  expect(document.asks.map((a) => a.stepUp === true), what).toEqual([false, body.widened]);
  expect(left(document), what).toEqual(left(button));
}

describe('the layer door and the document door answer alike', () => {
  it.each(CENSUSES)('every combination of packages in every kind of layer, with the fleet box answering %s', async (_what, store) => {
    const seen = new Map<string, number>();
    for (const arm of ['live', 'shadow'] as const) {
      const [button, document] = [rig(), rig()];
      for (const r of [button, document]) { r.census = censusOf(store); r.arm = { kind: 'row', choice: arm, updatedAt: 1, importedAt: null, imported: null }; }
      for (const [scope, key, before] of LAYERS) {
        for (const packages of SUBSETS) {
          for (const r of [button, document]) {
            r.db.prepare('DELETE FROM kit_layers WHERE scope = ? AND key = ?').run(scope, key);
            if (before !== null) setLayer(r.db, { scope, key, packages: before }, 'actor-a', 2_000);
            r.db.exec('DELETE FROM kit_events');
          }
          // The layer as it is stored is no change to the document, and a write of the same list to the button.
          if ([...packages].sort().join() === [...(before ?? [])].sort().join()) continue;
          await both(button, document, scope, key, packages, JSON.stringify([arm, scope, key, packages]), seen);
        }
      }
    }
    // ANTI-VACUITY: the sweep met every word this census can give, and accepted changes too.
    const words = ['ok', 'overlord-hook', 'unknown-package', 'version-not-concrete'];
    expect([...seen.keys()].sort()).toEqual([...words, ...(store === undefined ? ['store-unmeasured'] : store.state !== 'read' ? ['store-unreadable'] : store === STAGED ? [] : ['kit-store'])].sort());
  }, 120_000);

  it('before the seed a role layer is refused seed-first at both, whatever it holds, and a project layer by its own rules', async () => {
    const [button, document] = [rig(null), rig(null)];
    const seen = new Map<string, number>();
    for (const packages of SUBSETS.filter((s) => s.length > 0)) {
      await both(button, document, 'role', 'worker', packages, JSON.stringify(packages), seen);
      if (packages.join() !== 'ccrc-linear') await both(button, document, 'project', 'project-a', packages, JSON.stringify(packages), seen);
    }
    await both(button, document, 'project', 'project-a', ['ccrc-linear'], 'a built-in name needs no seed', seen);
    expect([...seen.keys()].sort()).toEqual(['ok', 'seed-first', 'unknown-package']);
    const view = kitStoreView(document.db);
    expect(view.kind === 'read' && view.value.layers).toEqual([{ scope: 'project', key: 'project-a', packages: ['ccrc-linear'] }]);
  }, 60_000);
});
