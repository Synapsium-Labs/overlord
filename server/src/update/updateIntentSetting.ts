// The update intent at fleet scope, its act and settings writers (settings plan 2026-12-13, wave S3, Task 2 and the writer half of
// Task 3; design 2026-09-20 §12). L4, context C7 (`update/**`): the act is what `POST /api/updates/intent` did after parsing its
// body, moved here unchanged so the door and the writers run one act: the auto gate over the measured nodes, `setIntent` with its
// refusals, the re-projection and the dispatch trigger. It decides nothing the resolver does not: the decider is
// `parseIntentBody` (`intentBody.ts`), the auto gate's predicate `autoGateBlockers`, and what is refused is `setIntent`'s.
// `ensureInventory` and `reproject`, which other update doors share, live here as functions of explicit deps.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`): one per fleet field (`channel`, `auto`, `notify`, `pinnedTag`).
// `check` runs `parseIntentBody` over `{ scope: '*', <field>: value }`, and for `auto` other than `off` the auto gate over the
// STORED nodes (no inventory sweep; the act runs the gate again, after a sweep, as the door does). `write` re-reads the fleet row:
// a live field that is not the change's `from` is `moved` (a missing row is the entry's default, read by `documentValue`), the
// live value again `unchanged`, else the act, which runs the moved check once more, synchronously, right before `setIntent` (the
// act may await an inventory sweep first). The door asks no step-up and takes no hold, so neither does a writer. The act's
// refusals keep the door's own words, except the two journal arms, which are I/O failures and answer `unmeasured` with the
// door's fixed sentence; a store throw is `unmeasured`; `check` never rejects (a node list it cannot read is the refusal
// `nodes-unreadable`).
import type { Deps } from '../server.js';
import type { FleetWatcher } from '../watch.js';
import type { CoordStore, UpdateIntentPatch, UpdateIntentRow, SetIntentResult } from '../coord/store.js';
import type { UpdateIntentLog } from '../coord/updateintentlog.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import type { UpdateRouteRefusal } from '../../../shared/api.js';
import type { SettingWriter } from '../settings/ports.js';
import { parseIntentBody } from './intentBody.js';
import { resolveAndProject } from './project.js';
import { SERVER_LABEL } from './inventory.js';
import { autoGateBlockers } from './resolve.js';

/** What `ensureInventory` and `reproject` read: the store, the config's role and directory, and the watcher (none in a test). */
export interface UpdateInventoryDeps {
  readonly coord: CoordStore | undefined;
  readonly cfg: Pick<Deps['cfg'], 'role' | 'ccrcDir'>;
  readonly watcher: Pick<FleetWatcher, 'inventoryNow' | 'triggerDispatch'> | undefined;
}

/**
 * BEFORE THE FIRST SWEEP THERE IS NO ROW FOR THIS BOX, and an empty node list
 * reads as "no box" — spec §12's pin is "never an empty list". So a read that
 * finds no live `server` row joins the watcher's single-flight inventory run
 * once (`inventoryNow()`, which also resolves and projects). With no watcher —
 * `index.ts` always passes one; a test may not — it answers what is stored. A
 * failed sweep is logged and the stored rows answered: the read must not 500
 * on a measurement that has its own error columns.
 */
export async function ensureInventory(deps: UpdateInventoryDeps): Promise<void> {
  if (!deps.coord || !deps.watcher || deps.coord.nodeByLabel(SERVER_LABEL) !== null) return;
  try {
    await deps.watcher.inventoryNow();
  } catch (err) {
    // `Fastify({ logger: false })` (server.ts) makes `req.log.*` a NOOP
    // (fix round 2, finding 1, verified under fastify 5.10.0) — `console.warn`
    // is the house pattern (`server.ts`'s `/api/notify` refusal, ~1487).
    console.warn(`ccrc-server: update: the on-demand inventory sweep failed; answering the stored ` +
      `rows: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * RESOLVE EVERY LIVE NODE AND WRITE THIS BOX'S OWN PROJECTION, in the request
 * that changed an input — spec §9: the server-role writer runs "at every
 * resolution AND on every inventory sweep". Its outcome is logged, never the
 * request's answer: the write it follows has already happened, and a
 * projection that could not be written is re-attempted by the next sweep.
 * It does NOT go through the watcher's single-flight: a write route must not
 * wait out a whole sweep's agent reads. What keeps this run and a sweep's run
 * from interleaving two writers of the file is `resolveAndProject`'s own
 * per-directory queue (Task 12). It snapshots only after the run ahead of it
 * has renamed, so a sweep that read epoch E0 before this request's write can
 * never land its document after this one's E1.
 */
export async function reproject(deps: UpdateInventoryDeps): Promise<void> {
  if (!deps.coord) return;
  try {
    const run = await resolveAndProject({ store: deps.coord, role: deps.cfg.role, ccrcDir: deps.cfg.ccrcDir }, Date.now());
    // `Fastify({ logger: false })` makes `req.log.*` a NOOP (fix round 2,
    // finding 1) — `console.warn` in the house form is the only place any
    // of the three outcomes below reaches an operator.
    if (!run.projection.ok && run.projection.why === 'unwritable') {
      console.warn(`ccrc-server: update: the server-role projection could not be written: ${run.projection.detail}`);
    }
    for (const r of run.refused) {
      console.warn(`ccrc-server: update: a node resolution was refused: ${r.nodeId} (${r.why})`);
    }
  } catch (err) {
    console.warn(`ccrc-server: update: resolution after a write failed; the next inventory sweep retries it: ` +
      `${err instanceof Error ? err.message : String(err)}`);
  }
}

/** `setIntent`'s refusals as HTTP. `bad-field` cannot arrive past `parseIntentBody`
 *  and is mapped anyway, so a store that learns a new field refusal answers 400
 *  rather than 500.
 *
 *  THE TWO JOURNAL ARMS NEVER PASS `r.detail` TO THE CLIENT (fix round 1,
 *  finding 1): it is `err.message` off a thrown `fs` error, which on an
 *  EACCES/EROFS/ENOSPC carries the server's own absolute `~/.ccrc` path — a
 *  publicly reachable server must not hand that to whoever is asking it to
 *  set an intent. The body carries a fixed sentence instead; the raw
 *  `r.detail` is logged SERVER-SIDE ONLY, by `applyUpdateIntent`, which is the
 *  caller. */
function intentRefusal(r: Exclude<SetIntentResult, { ok: true }>): Omit<UpdateRouteRefusal, 'ok'> {
  switch (r.why) {
    case 'empty-patch': return { error: 'bad-request', field: 'body', detail: 'empty-patch' };
    case 'bad-field': return { error: r.field === 'pinnedTag' ? 'bad-tag' : 'bad-request', field: r.field };
    case 'unknown-scope': return { error: 'unknown-scope', detail: r.scope };
    // The merge base's stored channel reads null (a token this build cannot
    // name) and the patch names none: a state of the stored row, not of the
    // request — so 409, naming the scope whose row holds it.
    case 'no-channel': return { error: 'no-channel', detail: r.base };
    case 'journal-unreadable': return { error: 'journal-unreadable', detail: JOURNAL_SENTENCE['journal-unreadable'] };
    case 'journal-unwritable': return { error: 'journal-unwritable', detail: JOURNAL_SENTENCE['journal-unwritable'] };
  }
}

/** The fixed sentences of the two journal arms, spelled once: the door's body and the writer's `unmeasured` both carry them,
 *  never `setIntent`'s own `detail`. */
const JOURNAL_SENTENCE = {
  'journal-unreadable': 'the intent journal could not be read — see the server log',
  'journal-unwritable': 'the intent journal could not be written — see the server log',
} as const;

export interface UpdateIntentActDeps extends UpdateInventoryDeps {
  readonly coord: CoordStore;
  readonly updateIntentLog: UpdateIntentLog;
}

export type UpdateIntentAct =
  | { readonly ok: true; readonly row: UpdateIntentRow; readonly epoch: number }
  | { readonly ok: false; readonly refusal: Omit<UpdateRouteRefusal, 'ok'> };

/**
 * The operator's desired state, from a parsed body. The auto gate is ADVISORY (spec §9 — the
 * dispatcher is the enforcement, at dispatch time, programme wave 5):
 * `auto ≠ off` is refused while any node in scope, reachable or not, lacks
 * `update-gate` in its measured caps — which in W2 is every node, since no
 * W2 spine writes the word. This is a 409 on the WRITE, nothing more: an
 * EMPTY inventory (`ensureInventory` returned with no watcher, or a sweep's
 * server-row throw) passes `autoGateBlockers` vacuously — `nodes()` can be
 * `[]`, and `autoGateBlockers('*', [])` is `[]` — so `auto` can still be set
 * before any node has ever been measured (fix round 1, F7). Nothing here
 * enforces the gate again later; that is the dispatcher's job.
 *
 * THE OPTIONAL PRECONDITION is the settings writer's moved check, run SYNCHRONOUSLY right before `setIntent`, after the
 * `ensureInventory` await, so nothing can land between the check and the write: it answers `null` when the write may go on,
 * else a detail, and the act then writes nothing and answers `{ ok: false, moved }`. The door passes none and keeps its
 * answer type.
 */
export type UpdateIntentPrecondition = () => string | null;
export type UpdateIntentMoved = { readonly ok: false; readonly moved: string };

export async function applyUpdateIntent(
  deps: UpdateIntentActDeps, parsed: { scope: string; patch: UpdateIntentPatch }, now: number,
): Promise<UpdateIntentAct>;
export async function applyUpdateIntent(
  deps: UpdateIntentActDeps, parsed: { scope: string; patch: UpdateIntentPatch }, now: number, precondition: UpdateIntentPrecondition,
): Promise<UpdateIntentAct | UpdateIntentMoved>;
export async function applyUpdateIntent(
  deps: UpdateIntentActDeps, parsed: { scope: string; patch: UpdateIntentPatch }, now: number, precondition?: UpdateIntentPrecondition,
): Promise<UpdateIntentAct | UpdateIntentMoved> {
  if (parsed.patch.auto !== undefined && parsed.patch.auto !== 'off') {
    // EXCEPTION to `reproject`'s "a write route must not wait out a whole
    // sweep's agent reads": the auto gate must be measured, not
    // stale, before it lets `auto` through, so this ONE write path — unlike
    // every other write in the update doors — awaits `ensureInventory`'s full
    // single-flight sweep on a box with no `server` row yet (fix round 1,
    // finding 7). It still costs nothing when the row exists, which it does
    // after the first tick.
    await ensureInventory(deps);
    const blockers = autoGateBlockers(parsed.scope, deps.coord.nodes().map((n) => ({ nodeId: n.nodeId, caps: n.caps })));
    if (blockers.length > 0) return { ok: false, refusal: { error: 'auto-needs-rollback-gate', nodes: blockers } };
  }
  // No await from here to the write: the precondition and `setIntent` run in one synchronous stretch.
  const stale = precondition?.() ?? null;
  if (stale !== null) return { ok: false, moved: stale };
  const written = deps.coord.setIntent(parsed.scope, parsed.patch, deps.updateIntentLog, now);
  if (!written.ok) {
    // The raw fs error (which may embed the server's own ~/.ccrc path) is
    // logged here, server-side only — `intentRefusal` never sees it (fix
    // round 1, finding 1). `console.warn`, not `req.log.warn`: this server
    // runs `Fastify({ logger: false })`, so `req.log.*` is a silent noop
    // (fix round 2, finding 1) — `console.warn` in the house form
    // (`server.ts`'s `/api/notify` refusal) is the only line that reaches
    // an operator.
    if (written.why === 'journal-unreadable' || written.why === 'journal-unwritable') {
      console.warn(`ccrc-server: update: the intent journal failed (${written.why}): ${written.detail}`);
    }
    return { ok: false, refusal: intentRefusal(written) };
  }
  await reproject(deps);
  // A request is not the only write that makes a node dispatchable: an `auto` write does
  // too, once the resolution above has stored its `desiredTag` (spec §10's triggers).
  deps.watcher?.triggerDispatch();
  // The epoch RE-MEASURED after the write, the `POST /api/pools/accounts/:id`
  // idiom: the answer reports the store, not the write's own return value.
  return { ok: true, row: written.row, epoch: deps.coord.updateEpoch().epoch };
}

// ── the writers ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The four fleet-scope fields: each catalogue path, spelled once, with the body field and row column it names. */
const FIELDS = [
  { path: 'fleet.update.channel', field: 'channel' },
  { path: 'fleet.update.auto', field: 'auto' },
  { path: 'fleet.update.notify', field: 'notify' },
  { path: 'fleet.update.pinnedTag', field: 'pinnedTag' },
] as const;

const valueOf = (to: { value: unknown } | { clear: true }): unknown => ('value' in to ? to.value : undefined);
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface UpdateIntentWriterDeps extends UpdateInventoryDeps {
  readonly coord: CoordStore;
  readonly updateIntentLog: UpdateIntentLog;
}

/** The four fleet-scope writers, by their catalogue paths. */
export function updateIntentWriters(deps: UpdateIntentWriterDeps): ReadonlyMap<string, SettingWriter> {
  const writers = new Map<string, SettingWriter>();
  for (const { path, field } of FIELDS) {
    const entry: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === path)!;
    const bodyOf = (value: unknown): unknown => ({ scope: '*', [field]: value });
    const gateOf = (patch: UpdateIntentPatch): readonly string[] =>
      patch.auto !== undefined && patch.auto !== 'off'
        ? autoGateBlockers('*', deps.coord.nodes().map((n) => ({ nodeId: n.nodeId, caps: n.caps })))
        : [];
    const fleetRow = (): UpdateIntentRow | undefined => deps.coord.intents().find((i) => i.scope === '*');
    const liveOf = (row: UpdateIntentRow | undefined): unknown => documentValue(entry, row === undefined ? null : row[field]);
    const movedFrom = (from: unknown, live: unknown): boolean => documentValue(entry, from) !== live;
    writers.set(path, {
      check: async (c) => {
        const p = parseIntentBody(bodyOf(valueOf(c.to)));
        if (!p.ok) return { refusal: { word: p.error, detail: `field ${p.field}` }, warning: null };
        // `check` never rejects (the port's contract): a node list the store cannot read is a refusal with a fixed detail, never
        // the error's text, which may hold a path; the raw message is logged server-side only.
        let blockers: readonly string[];
        try { blockers = gateOf(p.patch); } catch (e) {
          console.warn(`ccrc-server: update: the node list could not be read for the auto gate: ${messageOf(e)}`);
          return { refusal: { word: 'nodes-unreadable', detail: 'the node list could not be read' }, warning: null };
        }
        return { refusal: blockers.length === 0 ? null : { word: 'auto-needs-rollback-gate', detail: `nodes without update-gate: ${blockers.join(', ')}` }, warning: null };
      },
      stepUp: () => false,
      write: async (c) => {
        try {
          const to = valueOf(c.to);
          const p = parseIntentBody(bodyOf(to));
          if (!p.ok) return { kind: 'refused', word: p.error, detail: `field ${p.field}` };
          const row = fleetRow();
          if (field === 'channel' && row !== undefined && row.channel === null) {
            return { kind: 'unmeasured', why: 'the stored channel is not one this build can name' };
          }
          const live = liveOf(row);
          if (movedFrom(c.from, live)) return { kind: 'moved', detail: `the setting is ${String(live)} now` };
          if (to === live) return { kind: 'unchanged' };
          // The moved check runs again, synchronously, right before `setIntent`: the act may `await` an inventory sweep first,
          // and a door's write landing in that await must not be overwritten.
          const r = await applyUpdateIntent(deps, p, Date.now(), () => {
            const now = liveOf(fleetRow());
            return movedFrom(c.from, now) ? `the setting is ${String(now)} now` : null;
          });
          if ('moved' in r) return { kind: 'moved', detail: r.moved };
          if (r.ok) return { kind: 'applied' };
          const refusal = r.refusal;
          // The journal arms are I/O failures, not the operator's refusal: `unmeasured`, with the fixed sentence of the door's body.
          if (refusal.error === 'journal-unreadable' || refusal.error === 'journal-unwritable') {
            return { kind: 'unmeasured', why: JOURNAL_SENTENCE[refusal.error] };
          }
          const detail = 'nodes' in refusal && refusal.nodes !== undefined ? `nodes without update-gate: ${refusal.nodes.join(', ')}`
            : refusal.detail ?? ('field' in refusal && refusal.field !== undefined ? `field ${refusal.field}` : refusal.error);
          return { kind: 'refused', word: refusal.error, detail };
        } catch (e) { return { kind: 'unmeasured', why: messageOf(e) }; }
      },
    });
  }
  return writers;
}
