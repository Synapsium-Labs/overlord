// L3 adapter, context C12 (Kit): the reads that put a pinned flow beside the kit (Kit wave 19). A programme's pinned flow version is
// read through the Flows store's own readers (`CoordStore`'s delegates to `flows/flowsStore.ts`), never its SQL, and the layer it adds
// is `flowLayerOf`'s, asked against the kit store the caller already read: what is decided about a flow's packages is not said here.
//
// EVERY READ KEEPS ITS FAILURE (no overloaded null): no pin is `none`; a read that throws, a version row that is gone and a stored
// document that does not parse are `unreadable` with why, so the mint refuses (`flow-unreadable`) and the drift row says so, never a
// kit that quietly lacks its flow. The pin read is the one reader of a programme's CURRENT pin (`readProgrammeFlowPin`, which
// answers the operator's newest move), so a moved programme reads its new version.
import type { CoordStore } from '../coord/store.js';
import { flowPackageNamesOf, type FlowDoc } from '../../../shared/flows.js';
import type { DriftFlowView, FlowNeedsView, KitFlowLayerRow } from '../../../shared/kit.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import { seededOf, type KitStoreSeedView, type KitStoreView } from './decideKit.js';
import { flowLayerOf, flowLayerSeededOf } from './flowLayer.js';
import { flowLayerBudgetOf, type FlowLayerRead } from './kitRoute.js';

export type { FlowLayerRead };

/** The flow readers these reads use, named by the consumer: the store's own delegates, and a session's bindings asked once through
 *  `bindingsOf` (ARCH-42), never a binding reader of its own. */
export type FlowLayerReads = Pick<CoordStore, 'readProgrammeFlowPin' | 'readFlowVersion' | 'listFlows' | 'flowProgrammes' | 'bindingsOf'>;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const whyOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** One flow version's stored document: the doc, or why it cannot be read (a failed read, a version no longer there, a doc that does
 *  not parse). */
function docOf(reads: FlowLayerReads, flowId: number, version: number): { ok: true; doc: FlowDoc } | { ok: false; detail: string } {
  let v;
  try { v = reads.readFlowVersion(flowId, version); } catch (err) { return { ok: false, detail: whyOf(err) }; }
  if (!v.ok) return { ok: false, detail: v.detail };
  if (v.value === null) return { ok: false, detail: `flow ${flowId} has no version ${version}` };
  if (!v.value.doc.ok) return { ok: false, detail: `flow ${flowId} version ${version}: ${v.value.doc.reason}` };
  return { ok: true, doc: v.value.doc.doc };
}

function rowOf(flowId: number, version: number, programmes: readonly string[], doc: FlowDoc, store: KitStoreView): KitFlowLayerRow {
  const layer = flowLayerOf(doc, store);
  return { flowId, title: doc.title, version, programmes: [...programmes].sort(compare), packages: layer.packages, needs: layer.needs };
}

/** What the flow `slug` pins now adds to a kit: `none` for a programme with no pin; the layer row; or `unreadable` with why. */
export function flowLayerOfProgramme(reads: FlowLayerReads, slug: string, store: KitStoreView): FlowLayerRead {
  let pin;
  try { pin = reads.readProgrammeFlowPin(slug); } catch (err) { return { kind: 'unreadable', detail: whyOf(err) }; }
  if (pin === null) return { kind: 'none' };
  const d = docOf(reads, pin.flowId, pin.version);
  if (!d.ok) return { kind: 'unreadable', detail: d.detail };
  return { kind: 'layer', row: rowOf(pin.flowId, pin.version, [slug], d.doc, store) };
}

/** The needs of a flow's document against the kit store (the Flows screen's read of a stored draft). The store is read only when
 *  the flow names a package at all: a flow naming none has no needs and asks nothing of it. A store that cannot be read arrives as
 *  `{ unreadable: <why> }` and keeps its reason (the same shape `pinnedFlowLayersOf` answers). A store never seeded is not a store
 *  that lacks the package: `flowLayerSeededOf` says `not-seeded` there, asked with `seededOf` (review 6213 F1). */
export function flowNeedsOf(doc: FlowDoc, readStore: () => KitStoreSeedView | { unreadable: string }): FlowNeedsView {
  const names = flowPackageNamesOf(doc);
  if (names.requires.length === 0 && names.plugins.length === 0) return { state: 'read', needs: [] };
  let store: KitStoreSeedView | { unreadable: string };
  try { store = readStore(); } catch (err) { return { state: 'unreadable', detail: whyOf(err) }; }
  if ('unreadable' in store) return { state: 'unreadable', detail: store.unreadable };
  const layer = flowLayerOf(doc, store);
  const needs = flowLayerSeededOf(layer, seededOf(store)).needs;
  // kit-flow-budget-1: only what the store holds is measured (an unmet package is a need, which the doors refuse first).
  const budget = flowLayerBudgetOf(layer.packages, store);
  return budget.fits ? { state: 'read', needs } : { state: 'read', needs, overBudget: { bytes: budget.bytes, max: budget.max } };
}

/** One row per (flow, version) that a programme which has not ended pins now, its programmes sorted, rows in flow then version order.
 *  All or nothing: one list, one flow's programmes or one pinned version that cannot be read makes the whole answer `unreadable`.
 *  A row's needs are read as `flowLayerSeededOf` says, so a store never seeded says `not-seeded` (review 6213 F1). */
export function pinnedFlowLayersOf(reads: FlowLayerReads, store: KitStoreSeedView): readonly KitFlowLayerRow[] | { unreadable: string } {
  const seeded = seededOf(store);
  let flows;
  try { flows = reads.listFlows(); } catch (err) { return { unreadable: whyOf(err) }; }
  if (!flows.ok) return { unreadable: flows.detail };
  const rows: KitFlowLayerRow[] = [];
  for (const flow of [...flows.value].sort((a, b) => a.id - b.id)) {
    let progs;
    try { progs = reads.flowProgrammes(flow.id); } catch (err) { return { unreadable: whyOf(err) }; }
    if (!progs.ok) return { unreadable: progs.detail };
    const byVersion = new Map<number, string[]>();
    for (const p of progs.value) {
      // An ended programme dispatches no run, so its pin adds to no kit: the Kit page lists only the pins a mint can still read.
      // `sessionFlowView` needs no such rule, because it reads open runs only.
      if (isEnded(p.facts.programmeState)) continue;
      byVersion.set(p.version, [...(byVersion.get(p.version) ?? []), p.slug]);
    }
    for (const [version, slugs] of [...byVersion].sort((a, b) => a[0] - b[0])) {
      const d = docOf(reads, flow.id, version);
      if (!d.ok) return { unreadable: d.detail };
      rows.push(flowLayerSeededOf(rowOf(flow.id, version, slugs, d.doc, store), seeded));
    }
  }
  return rows;
}

/** A session's flow reading: the layers of the programmes its open runs belong to (`bindingsOf(id).worker()`, the session-id binding
 *  of a worker or a reviewer), a programme's pin once and two programmes on one version in one row. `none` when no open run has a
 *  pinned flow; `unreadable` when the runs or a pinned flow cannot be read. A layer's needs are read as `flowLayerSeededOf`
 *  says, so a store never seeded says `not-seeded` (review 6213 F1). */
export function sessionFlowView(reads: FlowLayerReads, sessionId: string, store: KitStoreSeedView): DriftFlowView {
  const seeded = seededOf(store);
  let open;
  try { open = reads.bindingsOf(sessionId).worker(); } catch (err) { return { state: 'unreadable', detail: whyOf(err) }; }
  if (!open.ok) return { state: 'unreadable', detail: open.detail };
  const slugs = [...new Set(open.siblings.map((s) => s.program).filter((p) => p !== ''))].sort(compare);
  const byKey = new Map<string, KitFlowLayerRow>();
  for (const slug of slugs) {
    const r = flowLayerOfProgramme(reads, slug, store);
    if (r.kind === 'unreadable') return { state: 'unreadable', detail: r.detail };
    if (r.kind === 'none') continue;
    const key = `${r.row.flowId}:${r.row.version}`;
    const held = byKey.get(key);
    const row = flowLayerSeededOf(r.row, seeded);
    byKey.set(key, held === undefined ? row : { ...held, programmes: [...held.programmes, ...row.programmes].sort(compare) });
  }
  return byKey.size === 0 ? { state: 'none' } : { state: 'pinned', layers: [...byKey.values()].sort((a, b) => a.flowId - b.flowId || a.version - b.version) };
}
