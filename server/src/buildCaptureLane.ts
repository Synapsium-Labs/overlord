// D-8289 (plan docs/superpowers/plans/2026-11-11-new-build-capture.md; the operator's ruling SH-1 of 2026-11-10). L4: the
// capture queue. Once a minute, on the watcher tick's sessions, it records a `claude_builds` row for every build a session
// runs that has none (`unrecordedBuilds`: a new build, D-8276's newest-build signal, and every build already live take the
// same path), then sends at most one job (`nextCaptureJob`: the newest queued build outside its retry spacing) through the
// test box transport, and lands the verdict the answer's one reader (`readBuildCaptureResult`) accepts. Every choice is
// `shared/claudeBuildTrust.ts`'s; this file only acts on it.
//
// A FAILURE IS RETRIED BEFORE ANYONE IS TOLD (the Overlord's "a new Claude Code release needs no operator",
// `docs/superpowers/programs/overlord/claude-release-unattended.md`, slug capture-retry-ceiling). Each pass first puts every
// failed build whose time has come and that a session still runs back in the queue (`capturesToRetry`: an hour after its
// first failure, two after its second), through the same writer as the operator's Capture again, keeping its count and its
// last output (`keepLadder`). Only the failed verdict that reaches the ceiling on a build a session runs, judged by the
// current runner (`givenUpToTell`), tells the operator, with one push; a build no session runs gives up quietly. Each pass raises the Waiting on you item
// naming the act only the operator can do for any such build that has none (`untrustedBuildItemsToRaise`), and settles
// every other open item (`untrustedBuildItemsToSettle`).
//
// A BUILD GIVEN UP UNDER AN OLDER RUNNER IS JUDGED AGAIN (overlord wave 281). Every verdict's output names the runner revision
// that judged it; each pass also puts back every given-up build a session runs whose verdict names an older revision, once the
// wait has passed (`capturesToRetryForRunner`), with a fresh ladder, so a runner that fell behind a new Claude Code build
// leaves no chore once it is fixed. A give-up an older or unnamed runner judged tells nobody (`givenUpToTell` reads the
// revision): a test box still on an older runner repeats the ladder about every seven hours while it lags, with no push and
// no item. The build stays untrusted meanwhile, so a child's permission prompt on it is refused and reaches the operator in
// the pane, as for any untrusted build, and the Test box card shows why. Only builds a session runs are sent (`nextCaptureJob`): a queued build the fleet no longer
// holds stays queued and untried, the operator's Capture again included, until a session runs it.
//
// THE COPY (capture runner spec 2026-11-22 §2.2, D7). A box that holds no checked copy of the build refuses the capture
// `build-absent`; the pass then copies the fleet's own copy over the admin lane (`BuildCopyTransport`) and sends the capture
// again. WHEN is `shared/claudeBuildTrust.ts#captureNextAct`'s decision, read after each act; this file only carries it out,
// and no adapter sequences two ops. A copy the box refused at the lane's own login (a `BuildLoginRefusal` word, overlord wave
// 197) is the operator's to clear on the Test box card: each pass, and again once its try is recorded, the lane raises ONE
// Waiting on you item for its word while none naming that word is open. It settles an item two ways: as proved, on a pass
// whose copy placed the build and whose capture then went out, which only that pass's own acts show; and as changed, at
// either call, the pass's head included, when the newest try names another refusal, whose own item it then raises
// (`coord/captureLoginItem.ts` decides).
//
// NO VERDICT IS NOT A FAILURE. A box that is not there, a runner that is not built, a throw or an answer off its shape keeps
// the build `queued`, its retry clock stamped, so it is tried again after the spacing. ONLY A JOB THAT WENT OUT IS AN
// ATTEMPT: a throw, an off-shape answer or `unanswered` counts one; a not-sent word (`BuildCaptureNotSent`, a failed copy's
// included) counts no capture attempt, and the row records why (`notSent`). Only a verdict the reader accepted moves the
// row. A `fail` that gives up raises ONE push notice opening Settings, keyed by build and attempt (`hasNotice`, read before
// the write), so a restart never repeats it and an operator's re-capture that fails again raises its own.
//
// THE DELIVERY CAPTURE (Desktop polish wave 178; `shared/deliveryLane.ts` decides, this file acts). After the trust part, and
// ONLY when this pass sent no trust job (`nextCaptureJob` gave none), `nextDeliveryJob` names at most ONE (build, part) of the
// paste delivery recipe, sent through the same transport. So a pass makes at most one capture, trust first, and the pass's
// `inflight` guard keeps at most one delivery capture in flight for the box: a sweep that comes while one is out sends
// nothing. The result is read by its one reader (`readDeliveryCaptureResult`) and judged by `deliveryResultCurrency`; only a
// current one is stored (`recordDelivery`). A DELIVERY RESULT NEVER TOUCHES A TRUST ROW: it never records a verdict, stamps a
// trust attempt, requeues a build, raises an item or pushes.
//
// THE FRAMES CAPTURE (Desktop polish wave 187; `shared/framesLane.ts` decides, this file acts). ONLY when this pass sent no
// trust job and no delivery job, `nextFramesJob` names at most ONE (build, part) of the box frames recipe, sent through the
// same transport. The result is read by its one reader; a result of another recipe version is not stored; a current one is
// CHECKED AGAIN here, on the server (the capture owner's condition 1: `framesReduce.ts#checkReducedFrame`, the reducer's own
// check, with the live masker beside it), and stored with the check's word, its text only when the check is clear, while
// the frame texts of builds past the newest four are set aside in the same write. A refused frame is one log line naming
// the build, the part and the word, never the text. A FRAMES RESULT NEVER TOUCHES A TRUST OR DELIVERY ROW.
//
// THE OWN-LISTS CAPTURE (Overlord own lists W2; spec 2026-12-14 section 4.3; `shared/ownListsLane.ts` decides, this file
// acts). After the trust part and BEFORE delivery and frames (the Overlord waits on it), and only when this pass sent no trust
// job, `nextOwnListsJob` names at most ONE build for the Overlord's row alone, sent through the same transport. It is bounded
// to the builds a session runs (ruling K1): the newest trusted build and the trusted builds in the pass's `versions` (the
// live sessions' builds), never a back-fill of older trusted builds; an empty or unmeasured snapshot leaves the newest
// alone. The result is read by its one reader (`readOwnListsCaptureResult`) and decided by `ownListsToStore`: stored only
// with this server's launch digest and this recipe version, a `listed` one with the profile's own names subtracted and
// any other word with no names, a refusal storing its word; another digest or version stores nothing and says so in one
// log line. Retried every `BUILD_CAPTURE_RETRY_MS`. A build the box gives no answer to is bounded by the decider's retry
// bound (three tries, one hour then two apart; one log line at the third, no item, no push): a fault is a try with no
// result, a deadline, a lost link or an op error (`ownListsTryIsFault`), and only that. An answer whose result this side's
// reader refuses (`unread`, most likely another release's shape) is NO FAULT: the try is stamped sent, nothing is stored, one
// log line says so, no fault is counted and the row's earlier faults stand, so the build is asked again at its retry spacing
// (`captureRetryAfterMs(faults)`), and a later fault can still give it up. It counts one unread instead (`ownListsTryOutcome`,
// the one word the lane passes the store), and at the unread bound the decider passes over the build for an older candidate
// while it waits its spacing, never giving it up (`nextOwnListsJob`). A result stored, or skipped for another version or
// launch row, is no fault either. AN OWN-LISTS RESULT NEVER TOUCHES A TRUST, DELIVERY OR FRAMES ROW.
//
// `watch.ts` owns one of these and calls `sweep()` from its tick beside the roll, never awaited.
import {
  BUILD_CAPTURE_FAIL_CEILING, BUILD_CAPTURE_OUTPUT_MAX, captureNextAct, capturesToRetry, capturesToRetryForRunner, captureTryOf, givenUpToTell, nextCaptureJob,
  readBuildCaptureResult, unrecordedBuilds, type BuildCaptureJob, type BuildCaptureNotSent, type BuildCopyFailure,
  type CapturePassStep, type ClaudeBuildRecord,
} from '../../shared/claudeBuildTrust.js';
import { nextDeliveryJob } from '../../shared/deliveryLane.js';
import { deliveryResultCurrency } from '../../shared/deliveryCapture.js';
import { readDeliveryCaptureResult } from '../../shared/deliveryResult.js';
import { FRAMES_RECIPE_VERSION, framesOurs } from '../../shared/framesCapture.js';
import { framesTextToDrop, nextFramesJob } from '../../shared/framesLane.js';
import { checkReducedFrame } from '../../shared/framesReduce.js';
import { FRAMES_PARTS, readFramesCaptureResult } from '../../shared/framesResult.js';
import { framesShapeToStore } from '../../shared/framesStanding.js';
import { framesScan } from '../../shared/framesScan.mjs';
import type { FleetRole } from '../../shared/fleetRoles.js';
import {
  nextOwnListsJob, OWN_LISTS_LANE_ROLE, ownListsGivenUp, ownListsToStore, ownListsTryOutcome, type OwnListsCurrent, type OwnListsRow,
} from '../../shared/ownListsLane.js';
import { readOwnListsCaptureResult } from '../../shared/ownListsResult.js';
import { childReclaimDetailText } from './childReclaimSweep.js';
import { launchDigestOf } from './continuity/launchProfile.js';
import type { SecretMasker } from './accounts/mask.js';
import { CAPTURE_LOGIN_ITEM_PROGRAMME, captureLoginItemMoves, openCaptureLoginItems } from './coord/captureLoginItem.js';
import type { WatcherCoordPort } from './coord/ports.js';
import {
  openUntrustedBuildItems, UNTRUSTED_BUILD_ITEM_PROGRAMME, untrustedBuildItemsToRaise, untrustedBuildItemsToSettle,
} from './coord/untrustedBuildItem.js';
import { notify, type NoticeDeps } from './notice.js';
import type { PayloadMasker } from './push.js';

/** A text the box supplied, on a log line: ONE line (the server's one flattener of foreign text, `childReclaimDetailText`: each run
 *  of control, bidi and line-separator characters becomes one space; a run of whitespace is then one space too) and at most
 *  `BOX_DETAIL_LOG_CHARS` characters. */
const BOX_DETAIL_LOG_CHARS = 200;
function boxDetailForLog(detail: string): string {
  const chars = [...childReclaimDetailText(detail).replace(/\s+/g, ' ')];
  return chars.length > BOX_DETAIL_LOG_CHARS ? `${chars.slice(0, BOX_DETAIL_LOG_CHARS).join('')}…` : chars.join('');
}

/** The lane's clock: once a minute. A new build is sent on the first pass after a session runs it. */
export const BUILD_CAPTURE_SWEEP_MS = 60_000;

/** Why the transport brought back nothing it could judge: a not-sent word (nothing was sent), or `unanswered` (the job went
 *  out and no answer came back). `recipe-not-run` is a DELIVERY job's word alone (`deliveryResult.ts#DeliveryNotSent`): the box
 *  was reached and does not run the recipe. The trust loop below never receives it. */
export type BuildCaptureUnavailable = BuildCaptureNotSent | 'recipe-not-run' | 'unanswered';

/** What the transport answers: the runner's answer, unread (the lane reads it through `readBuildCaptureResult`), or why
 *  there is none. */
export type BuildCaptureAnswer =
  | { readonly kind: 'answered'; readonly result: unknown }
  | { readonly kind: 'unavailable'; readonly why: BuildCaptureUnavailable; readonly detail?: string }
  /** The job went out and the box answered a result this side's reader refuses (release skew in the result's shape); an
   *  own-lists job's only. A sent try with nothing to store and no fault. */
  | { readonly kind: 'unread'; readonly detail?: string };

/** THE PORT: one capture job to the test box through the fleet agent. A rejection reads as `unanswered`. */
export interface BuildCaptureTransport {
  capture(job: BuildCaptureJob): Promise<BuildCaptureAnswer>;
}

/** What the copy came to: the build is placed on the box (`copied`), or why not. */
export type BuildCopyAnswer = 'copied' | BuildCopyFailure;

/** THE COPY PORT (spec §2.2): the fleet's own copy of one build, read-only, to the test box's capture store, hashed at both
 *  ends. Never rejects; a rejection reads as `copy-failed`. */
export interface BuildCopyTransport {
  copy(job: BuildCaptureJob): Promise<BuildCopyAnswer>;
}

export interface BuildCaptureLaneDeps extends NoticeDeps {
  readonly coord?: Pick<WatcherCoordPort, 'claudeBuilds' | 'noteClaudeBuildsSeen' | 'markClaudeBuildAttempt'
    | 'recordClaudeBuildVerdict' | 'requeueClaudeBuild' | 'claudeBuildDeliveries' | 'markDeliveryAttempt' | 'recordDelivery'
    | 'claudeBuildFrames' | 'markFramesAttempt' | 'recordFrames' | 'claudeBuildOwnListRows' | 'markOwnListsAttempt' | 'recordOwnLists'
    | 'hasNotice' | 'recordFeedEvent' | 'itemsFor' | 'moveItem' | 'raiseItem'> | undefined;
  /** The own-lists recipe's current version (`shared/ownListsResult.ts#ownListsRecipeVersion`), bound in `index.ts` only.
   *  Absent (a test, a script): the own-lists pass sends nothing. */
  readonly ownListsRecipeVersion?: string | undefined;
  /** The server's launch digest for a role. Absent: `launchDigestOf`. A test passes its own to model a profile change. */
  readonly ownListsDigest?: ((role: FleetRole) => string) | undefined;
  /** The product's live masker (`SecretMasker`, `index.ts`'s one): the frames receiver's check refuses a text it would
   *  change, beside the reducer's own shapes. Absent: the shapes alone. The notices' `maskDeep` (`NoticeDeps`) rides the same
   *  object, so the member is the two together. */
  readonly masker?: (PayloadMasker & Pick<SecretMasker, 'maskText'>) | undefined;
  /** Absent (a test, a script): rows are recorded and no job is sent. */
  readonly buildCapture?: BuildCaptureTransport | undefined;
  /** Absent: a `build-absent` refusal is answered `no-admin-lane`, and nothing is copied. */
  readonly buildCopy?: BuildCopyTransport | undefined;
}

export class BuildCaptureLane {
  /** The clock the last pass started on (0: never). A pass skipped while one runs takes no slot. */
  private lastSweep = 0;
  private inflight = false;

  constructor(private readonly deps: () => BuildCaptureLaneDeps, private readonly now: () => number = Date.now) {}

  /** One pass over `versions`, each session's build. Never rejects: `tick()` dispatches it with `void`. */
  async sweep(versions: readonly (string | null)[]): Promise<void> {
    const at = this.now();
    if (this.inflight) return;
    if (this.lastSweep !== 0 && at - this.lastSweep < BUILD_CAPTURE_SWEEP_MS) return;
    this.lastSweep = at;
    this.inflight = true;
    try {
      await this.pass(versions, at);
    } catch (err) {
      console.warn(`ccrc-server: build capture: pass failed (${err instanceof Error ? err.message : String(err)}) — the next pass retries`);
    } finally {
      this.inflight = false;
    }
  }

  private async pass(versions: readonly (string | null)[], at: number): Promise<void> {
    const d = this.deps();
    const coord = d.coord;
    if (coord === undefined) return;
    let records = coord.claudeBuilds();
    if (unrecordedBuilds(records, versions).length > 0) {
      coord.noteClaudeBuildsSeen(unrecordedBuilds(records, versions), at);
      records = coord.claudeBuilds();
    }
    const retry = capturesToRetry(records, at, versions);
    // Overlord wave 281: a build given up under an older runner goes back with a fresh ladder (the operator's Capture again,
    // done by ccrc), so the newer runner gets every try a new build gets.
    const rejudge = capturesToRetryForRunner(records, at, versions);
    if (retry.length > 0 || rejudge.length > 0) {
      for (const b of retry) coord.requeueClaudeBuild(b, { keepLadder: true });
      for (const b of rejudge) coord.requeueClaudeBuild(b);
      records = coord.claudeBuilds();
    }
    this.settleItems(coord, records, at);
    this.raiseItems(coord, records, versions, at);
    this.loginItem(coord, records, versions, null, at);
    const transport = d.buildCapture;
    const build = transport === undefined ? null : nextCaptureJob(records, at, versions);
    if (transport === undefined) return;
    if (build === null) {
      if (await this.ownListsPass(d, coord, transport, records, at, versions)) return;
      if (await this.deliveryPass(coord, transport, records, at)) return;
      await this.framesPass(d, coord, transport, records, at);
      return;
    }
    // One pass at a time (`inflight`), so the try is stamped after the pass's acts: it says whether a job actually went out.
    // Each act is the decider's (`captureNextAct`): the capture, and after a `build-absent` the copy and the capture again.
    const steps: CapturePassStep[] = [];
    let answer: BuildCaptureAnswer | null = null;
    for (let act = captureNextAct(steps); act !== 'stop'; act = captureNextAct(steps)) {
      if (act === 'copy') { steps.push(await this.copy(d.buildCopy, build)); continue; }
      try { answer = await transport.capture({ build }); } catch { answer = { kind: 'unavailable', why: 'unanswered' }; }
      steps.push(answer.kind === 'unavailable' && answer.why !== 'unanswered' && answer.why !== 'recipe-not-run' ? answer.why : 'sent');
    }
    if (!coord.markClaudeBuildAttempt(build, at, captureTryOf(steps))) return;
    // The try just recorded is the queue's newest: the refused-login item moves on it in this pass, not the next, and only this
    // pass's own acts can say that its copy got through (the record keeps the last act alone).
    this.loginItem(coord, coord.claudeBuilds(), versions, steps, at);
    // `unread` is an own-lists job's word: a trust job never receives it, and it would hold nothing to store.
    if (answer === null || answer.kind === 'unavailable' || answer.kind === 'unread') return;
    const result = readBuildCaptureResult(answer.result, build);
    if (result === null) {
      console.warn(`ccrc-server: build capture: the answer for ${build} is not a capture result — it stays queued`);
      return;
    }
    if (!coord.recordClaudeBuildVerdict(result, this.now()) || result.pass) return;
    // A failure ccrc will capture again tells nobody: only the verdict that gives up does.
    const after = coord.claudeBuilds();
    const row = after.find((r) => r.build === build);
    if (row === undefined || !givenUpToTell(row, versions)) return;
    this.raiseItems(coord, after, versions, at);
    this.pushGivenUp(d, coord, row);
  }

  /** The own-lists recipe's one job of a pass, when no trust job went out: the decider's build, sent through the same transport,
   *  the attempt stamped after the send, then what came back, decided and stored. True when a job was named (sent or not), so
   *  the pass stops. Nothing here reads or writes a trust, delivery or frames row. */
  private async ownListsPass(
    d: BuildCaptureLaneDeps, coord: NonNullable<BuildCaptureLaneDeps['coord']>, transport: BuildCaptureTransport,
    records: readonly ClaudeBuildRecord[], at: number, versions: readonly (string | null)[],
  ): Promise<boolean> {
    const version = d.ownListsRecipeVersion;
    if (version === undefined) return false;
    const current: OwnListsCurrent = { digests: { [OWN_LISTS_LANE_ROLE]: (d.ownListsDigest ?? launchDigestOf)(OWN_LISTS_LANE_ROLE) }, version };
    const rows = coord.claudeBuildOwnListRows();
    const job = nextOwnListsJob(records, rows, at, current, versions);
    if (job === null) return false;
    const { build, role, digest } = job;
    const rowOf = (all: readonly OwnListsRow[]): OwnListsRow | undefined => all.find((r) => r.build === build && r.digest === digest && r.role === role);
    let answer: BuildCaptureAnswer;
    try { answer = await transport.capture({ build, recipe: 'own-lists', role }); } catch { answer = { kind: 'unavailable', why: 'unanswered' }; }
    if (!coord.markOwnListsAttempt(build, digest, role, at, answer.kind === 'unavailable' && answer.why !== 'unanswered' ? answer.why : 'sent', version, ownListsTryOutcome(answer))) return true;
    if (answer.kind === 'unavailable') {
      // The retry bound (`shared/ownListsLane.ts#ownListsGivenUp`): the decider then skips this build on every pass, so the one
      // line is written at the try that moves the row to given up. No item, no push.
      if (answer.why === 'unanswered') {
        if (!ownListsGivenUp(rowOf(rows), version) && ownListsGivenUp(rowOf(coord.claudeBuildOwnListRows()), version)) {
          console.warn(`ccrc-server: own-lists capture: ${build}: the test box gave no answer to ${BUILD_CAPTURE_FAIL_CEILING} tries (no result, a deadline, a lost link or an op error) (the ceiling); not asked again under recipe version ${version}`);
        }
      }
      if (answer.why === 'recipe-not-run') {
        console.warn(`ccrc-server: own-lists capture: ${build}: not sent: ${answer.detail ?? 'the test box closed the connection on the own-lists frame'}; no attempt counted, asked again after the spacing`);
      }
      return true;
    }
    if (answer.kind === 'unread') {
      // The box answered, in a shape this side's reader refuses (most likely another release's): a sent try of outcome `unread`
      // (`ownListsTryOutcome`), which counts one unread and leaves the row's earlier faults as they were; nothing is stored, and
      // it is asked again at its retry spacing (`captureRetryAfterMs(faults)`), so a later fault can still give the build up. At
      // the unread bound the decider passes over it for an older candidate while it waits (`nextOwnListsJob`).
      console.warn(`ccrc-server: own-lists capture: ${build}: the test box answered a result this side's reader refuses (most likely another release's shape)${answer.detail === undefined ? '' : `: ${boxDetailForLog(answer.detail)}`}; no row is stored and no fault is counted; it is asked again at its retry spacing`);
      return true;
    }
    const result = readOwnListsCaptureResult(answer.result, build, role);
    if (result === null) {
      console.warn(`ccrc-server: own-lists capture: the answer for ${build} is not an own-lists result — no row is stored`);
      return true;
    }
    const decision = ownListsToStore(result, current);
    if (decision.kind === 'skip') {
      console.warn(decision.why === 'another-version'
        ? `ccrc-server: own-lists capture: ${build}: the test box ran own-lists recipe version ${result.version}, this server's is ${version}; no row is stored, asked again after the spacing`
        : `ccrc-server: own-lists capture: ${build}: the test box ran another launch row than this server's, so the two are on different releases; no row is stored, asked again after the spacing`);
      return true;
    }
    if (!coord.recordOwnLists(decision.row, this.now())) {
      console.warn(`ccrc-server: own-lists capture: ${build}: the result could not be stored — asked again after the spacing`);
    }
    return true;
  }

  /** The delivery recipe's one job of a pass, when no trust job went out (the caller's `build === null`): the decider's
   *  (build, part), sent through the same transport, the attempt stamped after the send, then what came back. Nothing here
   *  reads or writes a trust row. */
  private async deliveryPass(
    coord: NonNullable<BuildCaptureLaneDeps['coord']>, transport: BuildCaptureTransport, records: readonly ClaudeBuildRecord[], at: number,
  ): Promise<boolean> {
    const job = nextDeliveryJob(records, coord.claudeBuildDeliveries(), at);
    if (job === null) return false;
    await this.deliverySend(coord, transport, job, at);
    return true;
  }

  /** The delivery job the decider named: sent, stamped, read and stored (the body of the pass before wave 187, unchanged). A
   *  pass that named one sends no frames job. */
  private async deliverySend(
    coord: NonNullable<BuildCaptureLaneDeps['coord']>, transport: BuildCaptureTransport, job: { readonly build: string; readonly part: number }, at: number,
  ): Promise<void> {
    const { build, part } = job;
    let answer: BuildCaptureAnswer;
    try { answer = await transport.capture({ build, recipe: 'delivery', part }); } catch { answer = { kind: 'unavailable', why: 'unanswered' }; }
    // A not-sent word stamps the try only; an answer, or `unanswered`, is one counted attempt, spaced by the hour. A refused
    // stamp ends the pass before anything is recorded, as the trust loop's does (call 1253, condition 1).
    if (!coord.markDeliveryAttempt(build, part, at, answer.kind === 'unavailable' && answer.why !== 'unanswered' ? answer.why : 'sent')) return;
    if (answer.kind === 'unavailable') {
      // THE ONE LINE of a delivery job that was not taken (review 3898 F6, the coordinator's ruling): the transport and the
      // remote arm log nothing for it and hand over what was measured, the fleet agent's refusal or the box's closed frame.
      if (answer.why === 'recipe-not-run') {
        console.warn(`ccrc-server: delivery capture: ${build} part ${part}: not sent: ${answer.detail ?? 'the test box closed the connection on the delivery frame'}; no attempt counted, asked again after the spacing`);
      }
      return;
    }
    if (answer.kind === 'unread') return; // an own-lists job's word: never received here, and nothing to store
    const result = readDeliveryCaptureResult(answer.result, build, part);
    if (result === null) {
      console.warn(`ccrc-server: delivery capture: the answer for ${build} part ${part} is not a delivery result — no row is stored`);
      return;
    }
    switch (deliveryResultCurrency(result)) {
      case 'current':
        if (!coord.recordDelivery(result, this.now())) console.warn(`ccrc-server: delivery capture: the result for ${build} part ${part} could not be stored — asked again after the spacing`);
        return;
      case 'another-recipe': return;
      case 'contradiction':
        console.warn(`ccrc-server: delivery capture: ${build} part ${part} carries this recipe's version with cases the part does not hold — no row is stored`);
        return;
    }
  }

  /** The box frames recipe's one job of a pass, when no trust job and no delivery job went out: the decider's (build, part),
   *  sent through the same transport, the attempt stamped after the send, then what came back, checked again and stored. */
  private async framesPass(
    d: BuildCaptureLaneDeps, coord: NonNullable<BuildCaptureLaneDeps['coord']>, transport: BuildCaptureTransport, records: readonly ClaudeBuildRecord[], at: number,
  ): Promise<void> {
    const rows = coord.claudeBuildFrames();
    const job = nextFramesJob(records, rows, at);
    if (job === null) return;
    const { build, part } = job;
    let answer: BuildCaptureAnswer;
    try { answer = await transport.capture({ build, recipe: 'frames', part }); } catch { answer = { kind: 'unavailable', why: 'unanswered' }; }
    if (!coord.markFramesAttempt(build, part, at, answer.kind === 'unavailable' && answer.why !== 'unanswered' ? answer.why : 'sent')) return;
    if (answer.kind === 'unavailable') {
      if (answer.why === 'recipe-not-run') {
        console.warn(`ccrc-server: frames capture: ${build} part ${part}: not sent: ${answer.detail ?? 'the test box closed the connection on the frames frame'}; no attempt counted, asked again after the spacing`);
      }
      return;
    }
    if (answer.kind === 'unread') return; // an own-lists job's word: never received here, and nothing to store
    const result = readFramesCaptureResult(answer.result, build, part);
    if (result === null) {
      console.warn(`ccrc-server: frames capture: the answer for ${build} part ${part} is not a frames result — no row is stored`);
      return;
    }
    // Wave 198 (carried from #3487's reviews): another recipe version is not stored, and now says so. The two sides stand at
    // different releases for hours during a rollout (the capture owner's measurement), so this is one line per attempt and
    // no louder. Both versions are 16 hex by the one reader's own check.
    if (result.version !== FRAMES_RECIPE_VERSION) {
      console.warn(`ccrc-server: frames capture: ${build} part ${part}: the test box ran frames recipe version ${result.version}, this server's is ${FRAMES_RECIPE_VERSION}; no row is stored, asked again after the spacing`);
      return;
    }
    // The receiver checks again (the capture owner's condition 1): the reducer's own check, and the live masker beside it.
    const p = FRAMES_PARTS[part]!;
    const text = result.frame.text;
    const mk = d.masker;
    const check = text === null ? { ok: true as const }
      : checkReducedFrame(text, p.pane, framesOurs(p.case, p.pane), framesScan, mk === undefined ? undefined : (t) => mk.maskText(t, { rows: true }) !== t);
    const checked = check.ok ? 'clear' as const : check.refusal;
    if (!check.ok) console.warn(`ccrc-server: frames capture: ${build} frame ${part} refused by the server's check (${check.refusal}); its text is not stored`);
    // Wave 198: the shape, decided by the standing's one rule (a drawn frame the check cleared), stored with the row.
    if (!coord.recordFrames(result, checked, this.now(), framesTextToDrop(rows, build), framesShapeToStore(result, checked))) {
      console.warn(`ccrc-server: frames capture: the result for ${build} part ${part} could not be stored — asked again after the spacing`);
    }
  }

  /** The copy, once: the port's answer, `no-admin-lane` with no port, `copy-failed` for a rejection. */
  private async copy(port: BuildCopyTransport | undefined, build: string): Promise<BuildCopyAnswer> {
    if (port === undefined) return 'no-admin-lane';
    try { return await port.copy({ build }); } catch { return 'copy-failed'; }
  }

  /** Each pass, the open untrusted-build items whose build ccrc has not given up on settle, each with its note (L1's
   *  `untrustedBuildItemsToSettle` decides; this acts). A move that is refused (the item moved meanwhile) is left. */
  private settleItems(coord: NonNullable<BuildCaptureLaneDeps['coord']>, records: readonly ClaudeBuildRecord[], at: number): void {
    const open = openUntrustedBuildItems(coord.itemsFor(UNTRUSTED_BUILD_ITEM_PROGRAMME, at).open);
    for (const item of untrustedBuildItemsToSettle(open, records)) {
      coord.moveItem(item.id, 'settle', 'ccrc', { note: item.note }, at, { programmeHasOpenRun: false });
    }
  }

  /** The Waiting on you items L1 says are missing (`untrustedBuildItemsToRaise`: a build given up with a session on it, judged
   *  by the current runner (`givenUpToTell`), and no open item; the read and the raise run with no await between). A raise that throws is logged, and a later pass raises it. */
  private raiseItems(coord: NonNullable<BuildCaptureLaneDeps['coord']>, records: readonly ClaudeBuildRecord[], versions: readonly (string | null)[], at: number): void {
    try {
      const open = openUntrustedBuildItems(coord.itemsFor(UNTRUSTED_BUILD_ITEM_PROGRAMME, at).open);
      for (const input of untrustedBuildItemsToRaise(open, records, versions)) coord.raiseItem(input, at, 'ccrc');
    } catch (err) {
      console.warn(`ccrc-server: build capture: an untrusted-build item was not raised (${err instanceof Error ? err.message : String(err)}) — the next pass retries`);
    }
  }

  /** The refused test box login's item (overlord wave 197): L1's `captureLoginItemMoves` decides from the newest try at a build a
   *  session runs and, once a try is recorded, from the pass's own acts (`steps`; null at the pass's head), and this settles and
   *  raises what it names, with no await between the read and the raise. A move that is refused (the item moved meanwhile) is
   *  left. A throw is logged: a raise or a changed-refusal settle is decided again from the record by a later pass, but a proof
   *  lives only in this pass's acts, so an item it would have settled stays open until another pass proves the login (the
   *  note's known limit). */
  private loginItem(
    coord: NonNullable<BuildCaptureLaneDeps['coord']>, records: readonly ClaudeBuildRecord[], versions: readonly (string | null)[],
    steps: readonly CapturePassStep[] | null, at: number,
  ): void {
    try {
      const open = openCaptureLoginItems(coord.itemsFor(CAPTURE_LOGIN_ITEM_PROGRAMME, at).open);
      const moves = captureLoginItemMoves(open, records, versions, steps);
      for (const s of moves.settle) coord.moveItem(s.id, 'settle', 'ccrc', { note: s.note }, at, { programmeHasOpenRun: false });
      if (moves.raise !== null) coord.raiseItem(moves.raise, at, 'ccrc');
    } catch (err) {
      console.warn(`ccrc-server: build capture: the refused-login item was not moved (${err instanceof Error ? err.message : String(err)}) — a later pass decides again from the record`);
    }
  }

  /** ccrc has given up on `row`, a build a session runs: one push opening Settings, keyed by build and attempt. A store that
   *  cannot answer the dedupe read costs the dedupe only: a repeat beats silence (the disk alarm's rule). */
  private pushGivenUp(d: BuildCaptureLaneDeps, coord: NonNullable<BuildCaptureLaneDeps['coord']>, row: ClaudeBuildRecord): void {
    const { build } = row;
    const dedupeKey = `claude-build-capture-failed:${build}:${row.attempts}`;
    try { if (coord.hasNotice('coord', '', dedupeKey)) return; } catch { /* send it */ }
    notify(d, {
      kind: 'coord', sessionId: '', runId: null, title: `Claude Code ${build} failed its capture ${row.fails} times`,
      body: `The replay tests failed on the test box each time, so ccrc has stopped capturing ${build} by itself, and nothing is `
        + 'allowed through ccrc for a child on it. Settings › Debug › Test box shows the output (its last '
        + `${BUILD_CAPTURE_OUTPUT_MAX} characters) and Capture again.`,
    }, 'push', { tag: 'claude-build-capture', dedupeKey, url: '/settings', lane: 'build capture', degraded: 'capture verdict recorded, feed archive degraded' });
  }
}
