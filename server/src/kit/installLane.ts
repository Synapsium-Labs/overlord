// L4 delivery, context C12 (Kit): the install lane (Kit W25, plan Decisions 8, 11, 12). It runs what the deciders and the store's
// writers have already settled: the test box's fetch and check (`FleetIO.testboxKit`), and, after the operator's Confirm, the box's
// release, the delivery into the fleet box's store (`kitPull`), the catalogue write (`recordInstall`) and the box's drop. It
// decides nothing: which act is allowed is `installDecide.ts`'s, which state a row may move to is `kitStore.ts`'s guard.
//
// Every run is off the request and always ends its row: each op has its own deadline, and a throw is caught and recorded as
// `interrupted`, so the start door's `busy` never stands forever inside one process (a restart is the boot settle's).
// A release answered `transport` or `timeout` is UNKNOWN (the box may have written its marker), so nothing is retried: the row is
// `delivery-failed`, and a second Confirm re-runs the release, which is idempotent on the box.
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { KitDeliveryRefusal, KitFetchRefusal, KitInstallSource, KitInstallView, KitStateFrame } from '../../../shared/kitInstall.js';
import type { TestboxKitReply } from '../../../shared/agent-protocol.js';
import type { FleetIO } from '../io.js';
import { decisionOf, type TestboxAdminOps } from '../testboxAdmin.js';
import { kitPull } from './kitPull.js';
import { twgRecordsOf } from './twgRecords.js';
import { checkMatchesSource, placedMatchesCheck, releaseAnswerOf, sourceNameTakenOf } from './installDecide.js';
import { kitStoreView, markInstall, recordCheck, recordInstall, startInstall, type KitWrite } from './kitStore.js';

export interface InstallLaneDeps {
  readonly db: () => DatabaseSync | undefined;
  readonly io: () => Pick<FleetIO, 'testboxKit'> | undefined;
  /** The one `TestboxAdminOps` arm (`deps.testboxAdmin`), or undefined when this server has none. */
  readonly admin: () => Pick<TestboxAdminOps, 'run'> | undefined;
  readonly now: () => number;
  /** A fresh install id: 32 lowercase hex characters. Tests only; production draws 16 random bytes. */
  readonly newId?: () => string;
}

export interface InstallLane {
  /** Starts a fetch: `busy` (one is `fetching` or `placing`), `no-store`, or the new id. The run goes on after this returns. */
  start(actor: string, source: KitInstallSource): { id: string } | 'busy' | 'no-store';
  /** Moves a checked or failed install to `placing` at the revision the operator read, and runs the release, pull, record and drop. */
  confirm(view: KitInstallView, trust: boolean, actor: string): KitWrite;
  /** Moves it to `declined` and drops its tar. It sends no release and runs no pull. */
  decline(view: KitInstallView): KitWrite;
  /** Resolves when every run started so far has ended. */
  drain(): Promise<void>;
}

const sha256Hex = (s: string): string => createHash('sha256').update(s).digest('hex');
const warn = (what: string, e: unknown): void => console.warn(`ccrc-server: kit install: ${what}: ${e instanceof Error ? e.message : String(e)}`);

export function createInstallLane(deps: InstallLaneDeps): InstallLane {
  const newId = deps.newId ?? ((): string => randomBytes(16).toString('hex'));
  const running = new Set<Promise<void>>();
  const track = (p: Promise<void>): void => {
    const q = p.finally(() => { running.delete(q); });
    running.add(q);
  };

  /** One box act, never throwing: a throw is a transport fault. */
  const ask = async (req: Parameters<FleetIO['testboxKit']>[0]): Promise<TestboxKitReply> => {
    const io = deps.io();
    if (io === undefined) return { ok: false, reason: 'no-op' };
    try { return await io.testboxKit(req); } catch (e) { warn('the box act threw', e); return { ok: false, reason: 'transport' }; }
  };

  const drop = async (installId: string): Promise<void> => {
    const r = await ask({ act: 'drop', installId });
    // A failed drop is logged, never retried in a loop: the box's reaper removes the install at its own age.
    if (!r.ok || r.reply.t !== 'kit.acted') warn(`the drop of ${installId} got no answer`, r.ok ? 'unexpected frame' : r.reason);
  };

  // ── the fetch ──────────────────────────────────────────────────────────────────────────────────────────────────────

  /** The fetch's outcome, and whether this side sends the drop (`kept`): after a check came back, after an older box answered a check
   *  this side's reader refused, and after EVERY `box-unsupported`, including a 1008 close on `kit.submit` where the box kept nothing
   *  (the drop is then harmless: that box does not know `kit.act` either, so it refuses the drop's frame with 1008 too, which the
   *  agent reads as `box-unsupported`; the drop is sent once, its failure logged, never retried). A refusal on this side after a check sends the drop, as
   *  Decline does (M8). A box's own refusal, a transport fault and a timeout send none: the box's reaper removes what remains at
   *  its own age. */
  const settleFetch = (r: TestboxKitReply): { outcome: Parameters<typeof recordCheck>[3]; kept: boolean } => {
    const refused = (refusal: KitFetchRefusal, detail: string | null = null, kept = false) => ({ outcome: { kind: 'refused' as const, refusal, detail }, kept });
    if (!r.ok) {
      if (r.reason === 'no-op') return refused('fleet-not-ready');
      // `box-unsupported` has two causes. An older box's check the strict reader refuses: the box has packed and kept the tar. And a 1008
      // close on `kit.submit` (a box that does not know the frame, Mixed versions row 3): the box kept NOTHING, so the drop that follows
      // is sent to a box with nothing to drop, which refuses its frame with 1008 as well (read as `box-unsupported`, logged, harmless).
      // The lane cannot tell the two apart here, and the drop is safe for both.
      if (r.reason === 'box-unsupported') return refused('box-unsupported', null, true);
      return refused('fetch-failed', r.reason === 'timeout' ? 'the test box did not answer in time' : 'the test box could not be reached');
    }
    const f = r.reply as KitStateFrame;
    if (f.t !== 'kit.state') return refused('fetch-failed', 'the test box answered another frame');
    if (f.state === 'ended' && f.check !== null) {
      // The listing's hash is taken on the box; this side re-takes it, where `node:crypto` may be imported.
      if (sha256Hex(f.check.listing) !== f.check.listingSha256) return refused('fetch-failed', 'the check\'s listing does not match its hash', true);
      return { outcome: { kind: 'checked', check: f.check, detail: f.detail }, kept: true };
    }
    return refused(f.refusal ?? 'fetch-failed', f.detail);
  };

  const runFetch = async (db: DatabaseSync, id: string, source: KitInstallSource): Promise<void> => {
    let kept = false;
    try {
      const settled = settleFetch(await ask({ act: 'fetch', installId: id, source }));
      kept = settled.kept;
      let outcome = settled.outcome;
      if (outcome.kind === 'checked') {
        // The source's name must not already stand as another repository (Decision 3): `sourceNameTakenOf`, the one predicate.
        const store = kitStoreView(db);
        const bound = checkMatchesSource(outcome.check, source);
        if (!bound.ok) outcome = { kind: 'refused', refusal: bound.refusal, detail: bound.detail };
        else if (store.kind === 'unreadable') outcome = { kind: 'refused', refusal: 'store-unreadable', detail: 'the kit store could not be read to check the source name' };
        else if (sourceNameTakenOf(outcome.check.source, store.value.sources.get(outcome.check.source.name))) {
          outcome = { kind: 'refused', refusal: 'source-name-taken', detail: null };
        }
      }
      // The contract describes the release and not the package, so it is kept as soon as the check is bound to this server's pins, and
      // neither a Confirm nor a Decline touches it (spec 2026-12-23-kit-twg-test-box §3.3).
      if (outcome.kind === 'checked' && outcome.check.twg !== undefined && !twgRecordsOf(db).write('contract', outcome.check.twg)) {
        outcome = { ...outcome, detail: 'What the release accepts could not be recorded on the server, so the Atlassian CLI stays off. Capture it again.' };
      }
      recordCheck(db, id, deps.now(), outcome);
      if (outcome.kind === 'refused' && settled.kept) await drop(id);
    } catch (e) {
      warn(`the fetch ${id} failed`, e);
      try { recordCheck(db, id, deps.now(), { kind: 'refused', refusal: 'interrupted', detail: null }); } catch (e2) { warn('the fetch\'s end could not be written', e2); }
      // A check that came back means the box has packed and kept its tar, whatever then failed on this side (the drop never throws).
      if (kept) await drop(id);
    }
  };

  // ── the confirmed delivery ─────────────────────────────────────────────────────────────────────────────────────────

  const failPlacing = (db: DatabaseSync, id: string, refusal: KitDeliveryRefusal | 'source-name-taken', detail: string | null): void => {
    try { markInstall(db, id, ['placing'], 'delivery-failed', { refusal, detail }); } catch (e) { warn(`the delivery ${id} could not be marked failed`, e); }
  };

  const runPlacing = async (db: DatabaseSync, view: KitInstallView, trust: boolean, actor: string): Promise<void> => {
    const check = view.check;
    try {
      if (check === null) return failPlacing(db, view.id, 'interrupted', 'the install holds no check');
      const rel = await ask({ act: 'release', installId: view.id, tarSha256: check.tarSha256 });
      if (!rel.ok) {
        if (rel.reason === 'no-op') return failPlacing(db, view.id, 'fleet-not-ready', null);
        if (rel.reason === 'box-unsupported') return failPlacing(db, view.id, 'box-unsupported', 'the test box is too old to release a package');
        // UNKNOWN: the box may have written its marker. No retry here; a second Confirm re-runs the idempotent release.
        return failPlacing(db, view.id, 'box-unreachable', `the test box gave no answer to the release (${rel.reason}); confirm again to re-run it`);
      }
      const acted = releaseAnswerOf(rel.reply, view.id);
      if (acted === 'wrong-frame') return failPlacing(db, view.id, 'pull-failed', 'the test box answered a release with another frame');
      if (acted === 'wrong-install' || acted === 'wrong-act') return failPlacing(db, view.id, 'pull-failed', 'the test box answered another install\'s or another act\'s release');
      if (acted === 'mismatch') return failPlacing(db, view.id, 'kit-hash-mismatch', null);
      if (acted === 'absent') return failPlacing(db, view.id, 'kit-tar-absent', null);
      const admin = deps.admin();
      if (admin === undefined) return failPlacing(db, view.id, 'fleet-not-ready', 'this server has no delivery lane to the fleet box');
      const pulled = await kitPull(admin, decisionOf, view.id, check);
      if (!pulled.ok) return failPlacing(db, view.id, pulled.refusal, pulled.detail);
      if (!placedMatchesCheck(pulled.placed, check)) return failPlacing(db, view.id, 'pull-failed', 'the fleet box placed other packages than were checked');
      const wrote = recordInstall(db, view, pulled.placed, trust, actor, deps.now());
      if (!wrote.ok) {
        // A source of this name stands as another repository: nothing was written, and no Confirm can change that (Decision 3).
        if (wrote.reason === 'source-name-taken') {
          failPlacing(db, view.id, 'source-name-taken', 'that source name already stands for a different repository');
          // The box's kept tar serves no further Confirm, so it is dropped; the bytes already placed in the fleet box's store stay there.
          return await drop(view.id);
        }
        if (wrote.reason === 'seed-first') return failPlacing(db, view.id, 'seed-first', null);
        return failPlacing(db, view.id, 'pull-failed', 'the delivered package could not be recorded; confirm again');
      }
      await drop(view.id);
    } catch (e) {
      warn(`the delivery ${view.id} failed`, e);
      failPlacing(db, view.id, 'interrupted', null);
    }
  };

  return {
    start(actor, source) {
      const db = deps.db();
      if (db === undefined) return 'no-store';
      const id = newId();
      if (startInstall(db, { id, at: deps.now(), actor, source }) === 'busy') return 'busy';
      track(runFetch(db, id, source));
      return { id };
    },
    confirm(view, trust, actor) {
      const db = deps.db();
      if (db === undefined) return { ok: false, reason: 'absent' };
      const moved = markInstall(db, view.id, ['checked', 'delivery-failed'], 'placing', { revision: view.revision });
      if (moved.ok) track(runPlacing(db, view, trust, actor));
      return moved;
    },
    decline(view) {
      const db = deps.db();
      if (db === undefined) return { ok: false, reason: 'absent' };
      const moved = markInstall(db, view.id, ['checked', 'delivery-failed'], 'declined', { revision: view.revision });
      if (moved.ok) track(drop(view.id));
      return moved;
    },
    async drain() { while (running.size > 0) await Promise.all([...running]); },
  };
}
