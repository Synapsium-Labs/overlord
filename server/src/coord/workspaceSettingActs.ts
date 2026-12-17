// The workspace doors' acts and their settings writers (settings plan 2026-12-13, wave S3, Tasks 2 and 3): the temp-root
// collector's switch (`POST /api/coord/collect-lane`) and the scope sweep's busy arm (`POST /api/coord/scope-sweep`). L4, context
// C4, beside the deciders it calls (`collectLane.ts`'s `decideCollectLaneBody`, `collectLaneSignInRefusal`,
// `decideCollectLanePost`, `collectLaneSettingDecide.ts`'s `decideCollectLaneSettingWrite`, and `scopeSweepDecide.ts`): each act is lifted out of its route in
// `routes.ts`, store write, feed row, proof and log lines as they were (title, body and degraded text unchanged), so the door and
// Apply write with one sequence. This file decides nothing a decider can: a route sends an act's answer as a reply, a writer
// maps it to a `WriteResult`.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`), one per catalogue entry. Each `check` is its door's decider
// over the resolved value (the door's refusal word and detail, unchanged; it may read live state and never takes a hold); each
// asks no step-up, as neither door asks one; each `write` re-reads the live row, asks the decider's `decide<Door>Write`, then
// runs the act, and answers `applied`, `unchanged`, `refused`, `moved` or `unmeasured`, and never throws. The actor in the feed
// row is `actor.subject`. Two rules the brief rules apart:
// - The collect lane: `off` goes through `decideCollectLanePost`'s off arm (its marker and unmeasurable refusals in the door's
//   words); `live` is refused `sign-in-unarmed` while sign-in is dark (`collectLaneSignInRefusal`, with `deps.signedIn()`), then
//   with the door's own `state-unmeasurable` or `marker-still-controls`, and otherwise `confirm-required` from the check, its
//   detail naming the Settings card: a writer never computes or supplies the confirm key, so that gate stays the door's. A write
//   whose proof re-read does not show the requested state is `unmeasured`, never `applied`.
// - The scope sweep is verb-backed: the writer runs the door's verb (the same `ccdCan` skew gate, the same not-ran and failed
//   arms, as refusals in the door's words), then RE-MEASURES the marker from the registry listing, and answers `applied` only
//   when it reads the requested state, `unmeasured` otherwise.
import type { CollectLaneChoice, CollectLaneRequest, MarkerState } from '../../../shared/api.js';
import type { CollectLaneRouteRefusal } from '../../../shared/refusal.js';
import { scopeSweepViewOf, type ScopeSweepView } from '../../../shared/scope-sweep.js';
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import {
  COLLECT_SETTING_FEED_TITLE, collectLaneSettingChange, collectLaneSignInRefusal, collectLaneWriteProved,
  decideCollectLaneBody, decideCollectLanePost,
  type CollectCurrentNode, type CollectEpochPair, type CollectLaneCaps, type CollectLaneCounts, type CollectLaneJournalRead,
  type CollectLaneRowRead, type CollectLaneSwitches, type CollectLaneWriteRequest, type CollectPostDecision,
} from '../collectLane.js';
import { COLLECT_LANE_ENTRY, decideCollectLaneSettingWrite } from '../collectLaneSettingDecide.js';
import { clearCollectNewClassBoxLatch } from '../collectNewClassStopLane.js';
import type { CollectLaneDeps } from '../deps.js';
import type { FleetIdentityCell } from '../fleetidentity.js';
import type { FleetIO } from '../io.js';
import type { SettingWriter } from '../settings/ports.js';
import { notRanSentence } from '../unmeasured.js';
import { collectControlNow, collectLaneCaps, collectSwitches } from './collectTempRoot.js';
import { confirmRequiredDetail } from './coordSettingWriteDecide.js';
import { refusedOf, safeCheck, safeWrite, valueOf, type ActRefusal, type CoordSettingActDeps } from './coordSettingActs.js';
import {
  SCOPE_SWEEP_ENTRY, decideScopeSweep, decideScopeSweepWrite, scopeSweepFeedLine, type ScopeSweepWriteDecision,
} from './scopeSweepDecide.js';
import type { CoordStore } from './store.js';

// ── the collect lane ───────────────────────────────────────────────────────────────────────────────────────────────

/** Everything the collector door's act and writer read and write: one set, handed by `registerCoordRoutes` from the same deps its
 *  route uses. */
export interface CollectLaneActDeps extends Pick<CoordSettingActDeps, 'notice' | 'now' | 'registryDir' | 'runCcd' | 'fleetState' | 'signedIn'> {
  readonly coord: CoordStore;
  /** The registry listing (measured), and the file read the box latch's clear hashes. */
  readonly io: Pick<FleetIO, 'readdirMeasured' | 'readFileB64Measured'>;
  /** The journal and the boot nonce the confirm key binds. */
  readonly lane: CollectLaneDeps;
  /** The fleet link's epoch and current node (`NO_FLEET_IDENTITY` on a server built with no cell). */
  readonly link: Pick<FleetIdentityCell, 'epochNow' | 'current'>;
  /** The watcher's counts, or `null` before its first pass. */
  readonly counts: () => CollectLaneCounts | null;
}

/** The collector door's log line: prefixed, bounded, and never a failure of the reply. */
export const collectWarn = (line: string): void => {
  try {
    console.warn(`ccrc-server: collect-lane: ${line.slice(0, 300)}`);
  } catch { /* a log line must not fail the reply */ }
};

/** What one POST measures, all of it AFTER its one registry listing (`switches`), so a write that landed during the listing is
 *  in the facts and an earlier confirm key is stale: Off wins over a concurrent Live. */
export interface CollectFacts {
  readonly switches: CollectLaneSwitches; readonly epoch: CollectEpochPair; readonly node: CollectCurrentNode;
  readonly read: ReturnType<typeof collectControlNow>; readonly caps: CollectLaneCaps; readonly counts: CollectLaneCounts | null;
}

/** The POST's reads, in the door's order: the connection epoch, the one listing (its ONE `await`), then, with no `await`, the
 *  epoch again, the node, the row and the journal, both capabilities and the counts. */
export async function measureCollectFacts(deps: CollectLaneActDeps): Promise<CollectFacts> {
  const before = deps.link.epochNow();
  const switches = await collectSwitches(deps.io, deps.registryDir);
  // From the listing's return to the end there is no `await`: every fact below is read after the listing.
  const epoch = { before, after: deps.link.epochNow() };
  const node = deps.link.current();
  const read = collectControlNow({ coord: deps.coord, journal: deps.lane.journal });
  return { switches, epoch, node, read, caps: collectLaneCaps(deps.fleetState()), counts: deps.counts() };
}

/** The POST's decision over the facts measured (`decideCollectLanePost`): the door's order of answers. */
export const collectPostOf = (deps: CollectLaneActDeps, f: CollectFacts, request: CollectLaneRequest): CollectPostDecision =>
  decideCollectLanePost({
    request, row: f.read.row, journal: f.read.journal, switches: f.switches, epoch: f.epoch, node: f.node, caps: f.caps,
    boot: deps.lane.bootNonce, counts: f.counts,
  });

export type CollectApply =
  | { readonly kind: 'refused'; readonly error: CollectLaneRouteRefusal; readonly detail?: string }
  | { readonly kind: 'written'; readonly row: Exclude<CollectLaneRowRead, { kind: 'absent' }>;
      readonly journal: Exclude<CollectLaneJournalRead, { kind: 'not-configured' }> };

/** `POST /api/coord/collect-lane`'s write, over a request the decision let through: the store's one writer
 *  (`CoordStore.setCollectLane`), with every refusal arm of its answer; the record-only feed row on a change, naming the actor;
 *  the proof, a synchronous re-read that must show the requested state (an unproved write answers `write-failed`, the feed row
 *  standing); and, for a confirmed Live, the temp-root cleanup's server stop cleared and the fleet box's stop asked to clear
 *  (never awaited: the reply keeps this listing's facts, and the stop's next pass re-measures both). A throw from the store
 *  before its append is caught around the one store call and answers `write-failed`, the driver's message staying in the log
 *  line, off the wire. */
export function applyCollectLane(deps: CollectLaneActDeps, request: CollectLaneWriteRequest, actor: string): CollectApply {
  let w: ReturnType<CoordStore['setCollectLane']>;
  try {
    w = deps.coord.setCollectLane(request, deps.now(), deps.lane.journal);
  } catch (err) {
    collectWarn(`the ${request.kind} write could not begin (${err instanceof Error ? err.message : String(err)})`);
    return { kind: 'refused', error: 'write-failed', detail: 'the write could not begin' };
  }
  if (w.kind === 'refused') {
    if (w.code === 'conflict') return { kind: 'refused', error: 'conflict', detail: w.detail };
    if (w.code === 'marker-still-controls') return { kind: 'refused', error: 'marker-still-controls', detail: w.detail };
    // `not-coherent` is the answer to the latch's retire, which this door never sends. It is logged, and refused
    // as unmeasurable.
    if (w.code === 'not-coherent') {
      collectWarn(`the store refused a ${request.kind} write as not coherent: ${w.detail}`);
    }
    return { kind: 'refused', error: 'state-unmeasurable', detail: w.detail };
  }
  if (w.kind === 'failed') {
    collectWarn(`the ${request.kind} write failed at its ${w.phase} step (${w.code}); nothing is proved written`);
    return { kind: 'refused', error: 'write-failed', detail: `the write failed at its ${w.phase} step` };
  }
  const change = w.kind === 'written' ? collectLaneSettingChange(w.before, w.after, w.journalBefore) : null;
  // Through the notice sink (D-5858), `'record-only'`, as the stall-watch door's row.
  if (change !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: COLLECT_SETTING_FEED_TITLE, body: `${change}; by ${actor}`, runId: null },
      'record-only', { degraded: 'collector setting written, feed archive degraded' });
  }
  const proof = collectControlNow({ coord: deps.coord, journal: deps.lane.journal });
  const proofRow = proof.row;
  const proofJournal = proof.journal;
  // `not-configured` cannot be reached here (the door answers 501 first); the view admits no such read, so it is narrowed, never folded.
  if (!collectLaneWriteProved(request, w.kind === 'written' ? w.generation : null, proofRow, proofJournal)
    || proofRow.kind === 'absent' || proofJournal.kind === 'not-configured') {
    collectWarn(`a ${request.kind} write answered ${w.kind}, and the re-read after it does not show the requested state`);
    return { kind: 'refused', error: 'write-failed', detail: 'the re-read after the write does not show the requested state' };
  }
  // Temp-root cleanup spec 2026-12-02 §7: a Live the operator confirmed clears the cleanup's server stop, Live already
  // standing included (that write answers `unchanged`), and the fleet box's stop through ccd (the ruling of 2026-12-10),
  // never awaited: the reply keeps this listing's facts, and the stop's next pass re-measures both.
  if (request.kind === 'live') {
    try { deps.coord.writeCollectNewClassStop({ kind: 'clear' }, deps.now()); } catch (err) {
      collectWarn(`the temp-root cleanup stop could not be cleared (${err instanceof Error ? err.message : String(err)})`);
    }
    void clearCollectNewClassBoxLatch({ io: deps.io, registryDir: deps.registryDir, runCcd: deps.runCcd, fleetState: deps.fleetState() });
  }
  return { kind: 'written', row: proofRow, journal: proofJournal };
}

type CollectVerdict = { readonly refusal: { readonly word: string; readonly detail: string } } | { readonly write: CollectLaneWriteRequest };

/** The door's own refusals over facts ONE listing measured (the control state and the marker, then the confirm), or the request
 *  to write: synchronous, so the caller that decided on the same facts' row can write with no `await` between. A
 *  `confirm-required` is the writer's own: it never supplies a key, so a Live is always refused at the confirm, naming the card. */
function collectVerdictOver(deps: CollectLaneActDeps, facts: CollectFacts, choice: CollectLaneChoice): CollectVerdict {
  const d = collectPostOf(deps, facts, { choice });
  switch (d.kind) {
    case 'unmeasurable': return { refusal: { word: 'state-unmeasurable', detail: d.detail } };
    case 'marker': return { refusal: { word: 'marker-still-controls', detail: 'marker-still-controls' } };
    case 'confirm': return { refusal: { word: 'confirm-required', detail: confirmRequiredDetail(COLLECT_LANE_ENTRY) } };
    case 'write': return { write: d.request };
  }
}

/** The writer's sentence for the door's `sign-in-unarmed` (the door's own reply carries the bare word): said once, by the check
 *  and the write alike, in the delegation adopt writer's style. */
const COLLECT_SIGN_IN_DETAIL = 'turning the temp root collector live needs a signed-in operator; arm sign-in first';

/** The check's verdict for one choice: sign-in first (before any I/O, as the door asks it), then the facts of one listing. */
async function collectVerdict(deps: CollectLaneActDeps, choice: CollectLaneChoice): Promise<CollectVerdict> {
  const unsigned = collectLaneSignInRefusal(choice, deps.signedIn());
  if (unsigned !== null) return { refusal: { word: unsigned, detail: COLLECT_SIGN_IN_DETAIL } };
  return collectVerdictOver(deps, await measureCollectFacts(deps), choice);
}

/** The collect lane writer. */
function collectLaneWriter(deps: CollectLaneActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const b = decideCollectLaneBody({ choice: valueOf(c.to) });
      if (!b.ok) return { word: 'bad-request', detail: b.detail };
      const v = await collectVerdict(deps, b.request.choice);
      return 'refusal' in v ? v.refusal : null;
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      // One listing (the write's only `await`) and, after it, ONE read of the row: the moved, unchanged and unmeasured verdict, the
      // door's own verdict and the store write all stand on the facts it measured, with no `await` between them, so a row that
      // changed during the listing is `moved`, never written over.
      const facts = await measureCollectFacts(deps);
      const d = decideCollectLaneSettingWrite(c.from, valueOf(c.to), facts.read.row);
      if (d.kind !== 'write') return d;
      const unsigned = collectLaneSignInRefusal(d.choice, deps.signedIn());
      if (unsigned !== null) return { kind: 'refused', word: unsigned, detail: COLLECT_SIGN_IN_DETAIL };
      const v = collectVerdictOver(deps, facts, d.choice);
      if ('refusal' in v) return { kind: 'refused', ...v.refusal };
      const r = applyCollectLane(deps, v.write, actor.subject);
      if (r.kind === 'refused') {
        // A write the re-read does not prove is not an applied one, and not a refusal either: the owner could not tell.
        return r.error === 'write-failed' ? { kind: 'unmeasured', why: r.detail ?? r.error }
          : { kind: 'refused', word: r.error, detail: r.detail ?? r.error };
      }
      return { kind: 'applied' };
    }),
  };
}

// ── the scope sweep ────────────────────────────────────────────────────────────────────────────────────────────────

/** What the scope sweep's act reads and runs: the registry listing, the one path to `ccd`, the fleet box's caps and the sink. */
export type ScopeSweepActDeps = Pick<CoordSettingActDeps, 'notice' | 'registryDir' | 'runCcd' | 'fleetState'>
  & { readonly io: Pick<FleetIO, 'readdirMeasured'> };

/** The door's view: what the registry reads NOW of the sweep's two switches (`unmeasurable` for a registry that did not list). */
export async function scopeSweepNow(deps: Pick<ScopeSweepActDeps, 'io' | 'registryDir'>): Promise<ScopeSweepView> {
  const read = await deps.io.readdirMeasured(deps.registryDir);
  return scopeSweepViewOf(read.ok ? read.entries : null);
}

export type ScopeSweepApply =
  | ActRefusal
  | { readonly kind: 'applied'; readonly before: ScopeSweepView; readonly after: ScopeSweepView };

/** What the writer's guard found on the view the verb was about to be run over: `unmeasured`, `moved`, `unchanged` or a refusal. */
export type ScopeSweepStop = Exclude<ScopeSweepWriteDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked on the act's own `before` view immediately before the verb runs, with no `await` between: a stop, or
 *  `null` to run it. The act lists once for it; a change between two listings is never one the guard decided on. */
export type ScopeSweepGuard = (before: ScopeSweepView) => ScopeSweepStop | null;

export type ScopeSweepApplyGuarded = ScopeSweepApply | { readonly kind: 'guard-stopped'; readonly stop: ScopeSweepStop };

/** `POST /api/coord/scope-sweep`'s act: the skew gate (`unsupported` for a box whose `ccd caps` lacks the verb), the view before,
 *  `ccd scope-sweep-busy --state on|off` through the agent's whitelist (a verb that never ran answers its own reason, one that
 *  failed its stderr: D-6840, the not-ran arm FIRST), the view read after it, and a record-only feed row on a change. The settings
 *  writer passes a `guard` (its moved check), asked on that `before` view right before the verb. */
export function applyScopeSweep(deps: ScopeSweepActDeps, on: boolean, actor: string): Promise<ScopeSweepApply>;
export function applyScopeSweep(deps: ScopeSweepActDeps, on: boolean, actor: string, guard: ScopeSweepGuard): Promise<ScopeSweepApplyGuarded>;
export async function applyScopeSweep(deps: ScopeSweepActDeps, on: boolean, actor: string, guard?: ScopeSweepGuard): Promise<ScopeSweepApplyGuarded> {
  if (!ccdCan(deps.fleetState(), 'scopeSweepBusy')) return { kind: 'refused', word: 'unsupported' };
  const before = await scopeSweepNow(deps);
  const stop = guard === undefined ? null : guard(before);
  if (stop !== null) return { kind: 'guard-stopped', stop };
  const res = await deps.runCcd(CCD_ARGV.scopeSweepBusy(on ? 'on' : 'off'));
  if (res.ran === false) return { kind: 'refused', word: 'fleetFailed', detail: notRanSentence('ccd scope-sweep-busy', res) };
  if (!res.ok) return { kind: 'refused', word: 'fleetFailed', stderr: res.stderr };
  const after = await scopeSweepNow(deps);
  const line = scopeSweepFeedLine(before.busy, after.busy, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'scope sweep busy arm changed', runId: null, body: line },
      'record-only', { degraded: 'scope sweep busy switch written, feed archive degraded' });
  }
  return { kind: 'applied', before, after };
}

/** The scope sweep writer: verb-backed, so `applied` only for a state it re-measured. */
function scopeSweepWriter(deps: ScopeSweepActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideScopeSweep({ on: valueOf(c.to) });
      if (!d.ok) return { word: d.word, detail: d.detail };
      return ccdCan(deps.fleetState(), 'scopeSweepBusy') ? null : { word: 'unsupported', detail: 'unsupported' };
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const to = valueOf(c.to);
      // The body's shape is refused before any I/O; the act lists once and asks the guard on that listing, right before the verb.
      const body = decideScopeSweep({ on: to });
      if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
      const r = await applyScopeSweep(deps, body.on, actor.subject, (before) => {
        const d = decideScopeSweepWrite(c.from, to, before.busy);
        return d.kind === 'write' ? null : d;
      });
      if (r.kind === 'guard-stopped') return r.stop;
      if (r.kind === 'refused') return refusedOf(r);
      const requested: MarkerState = body.on ? 'set' : 'clear';
      return r.after.busy === requested ? { kind: 'applied' }
        : { kind: 'unmeasured', why: `the busy arm reads ${r.after.busy} after the verb ran, not ${requested}` };
    }),
  };
}

/** Every writer of the two doors, by its catalogue entry's own path. The collect lane's is there only on a server built with the
 *  collector's journal and a coordination store (`collect`); the scope sweep's needs neither. */
export function workspaceSettingWriters(deps: { readonly scope: ScopeSweepActDeps; readonly collect?: CollectLaneActDeps }): ReadonlyMap<string, SettingWriter> {
  const writers: [string, SettingWriter][] = [[SCOPE_SWEEP_ENTRY.path, scopeSweepWriter(deps.scope)]];
  if (deps.collect !== undefined) writers.push([COLLECT_LANE_ENTRY.path, collectLaneWriter(deps.collect)]);
  return new Map(writers);
}
