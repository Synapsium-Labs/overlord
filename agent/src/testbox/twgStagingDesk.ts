// Context C12 Kit, L4 (Kit wave 23, slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5): the test box's
// staging desk, the entry point of the `twg.value-ask` and `twg.staging` frames, beside the kit and capture desks. `twgStagingFrame.ts` says
// whether a frame is the server's; `shared/twgStaging.ts` reads what the unit left. This file keeps the job.
//
// ONE JOB, AND THE BOX TO ITSELF. The unit holds a live sign-in in memory and on its user's disk, so nothing else of the box runs beside it:
// a start is refused while anything does, and from its first check to the job's end `held()` keeps every other desk from starting.
//
// WHERE A JOB LIVES. In this process while it runs: a restart of the service stops the unit bound to it, and the job is then unknown, which
// the server reads as cut off. Once it has ended, its answer is `<root>/out/twg-staging/finished`, so it is answered after a restart too,
// until another run starts.
//
// THE FILES of `<root>/out/twg-staging`, each with one writer: `stdout`, the system manager (the unit's report); `dropped`, root's step
// `twg-staging-net`; `finished`, this desk. A start removes the first two and then the third, and starts nothing when one of them stays, so no
// run is ever answered with another's report (the coordinator's ruling A).
//
// THE RUNTIME DIRECTORY is the vendor's program's, so what stands there is taken as hostile: this desk opens `state.json` alone, never through
// a link and never waiting on it, and reads it only as a regular file of the directory's own owner, to a bound. Where that cannot be done for
// a second on end the run is stopped, with `twg-box-unreadable`. A service that does not hold the unit's group yet, which a restart gives it,
// is told so there, and does not wait the run out.
import { randomBytes } from 'node:crypto';
import { lstatSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import type { TwgRefusal } from '../../../shared/refusal.js';
import {
  isTwgStagingReport, readTwgStagingShown, readTwgStagingStart, readTwgStagingState, readTwgStagingUnitReport, TWG_REPORT_MAX, TWG_START_WAIT_MS, TWG_VALUE_MS, twgStagingInputText,
  type TwgStagingEnd, type TwgStagingFrame, type TwgStagingPrompt, type TwgStagingReport, type TwgStagingStart, type TwgStagingStateFrame, type TwgStagingStep,
  type TwgValueFrame,
} from '../../../shared/twgStaging.js';
import { tabFields, type SmallRead } from './boxFiles.js';
import { readSmall, removeSmall, writeSmall } from './boxFs.js';
import { units, type SystemManager, type UnitEnd } from './systemd.js';
import { readServerFrame, type GivenValue } from './twgStagingFrame.js';

/** The unit's files, under `<root>/out/twg-staging` and `<root>/specs`, and the program's in the runtime directory. */
export const STAGING_OUT = 'twg-staging';
export const STAGING_INPUT = 'twg-staging';
const REPORT = 'stdout';
const DROPPED = 'dropped';
const FINISHED = 'finished';
const SHOWN = 'state.json';

/** How often the desk looks for the prompt while a start waits for it. */
const LOOK_MS = 100;
/** How long the runtime directory may outlast the unit's end: the system manager removes it as the unit goes down. */
const REMOVED_WAIT_MS = 2_000;
/** How long the shown file may be there and not readable: the system manager makes the directory before it gives it to the unit's user. */
const UNREADABLE_MS = 1_000;
/** How often the desk asks again for the stop of a unit it found at its start. */
const LEFT_OVER_MS = 1_000;

export interface TwgStagingDeskDeps {
  readonly sys: SystemManager;
  /** `CCRC_TESTBOX_ROOT`. */
  readonly root: string;
  /** The unit's runtime directory, and the server's public key. */
  readonly runtimeDir: string;
  readonly serverKeyFile: string;
  readonly now: () => number;
  /** The manifest this release pins, and what its run needs on the box. */
  readonly manifest: string;
  readonly holdsCli: () => boolean;
  readonly terminalStands: () => boolean;
  /** Any other act of the box is under way, or a drain stands. */
  readonly busy: () => boolean;
  /** The box is free again: whatever waited may start. */
  readonly freed: () => void;
  readonly log?: (line: string) => void;
  /** The user a directory belongs to, or null where there is none. The system manager gives the runtime directory to the unit's user. */
  readonly ownerOf?: (dir: string) => number | null;
}

interface Job {
  readonly id: string;
  readonly start: TwgStagingStart;
  step: TwgStagingStep;
  cancelled: boolean;
  /** The unit was stopped because it never showed a prompt in time. */
  silent: boolean;
  /** Since when the shown file could not be read, and whether the unit was stopped for it. */
  unreadSince: number | null;
  unreadable: boolean;
  /** Settles once the job's end stands. */
  readonly over: Promise<void>;
  end(): void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms).unref(); });
const gone = (file: string): boolean => { try { lstatSync(file); return false; } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT'; } };
const ownerOf = (dir: string): number | null => { try { const s = lstatSync(dir); return s.isDirectory() ? s.uid : null; } catch { return null; } };
/** Removes a file, and throws when it stays. */
const clear = (file: string): void => { try { unlinkSync(file); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; } };

const count = (v: string | undefined): number | null => (v !== undefined && /^[0-9]{1,15}$/.test(v) ? Number(v) : null);
/** The packets the firewall refused this run, or null when either count is missing or the second is the smaller: a firewall reload in between
 *  begins the count again. A count that has reached the first one again by then looks like an ordinary one, so root's step writes no second
 *  count where it can tell of the reload. Where it cannot (`deploy/testbox/bin/twg-staging-net` says when), this difference is too small, and
 *  0 for two equal counts. */
export function droppedOf(text: string): number | null {
  const f = tabFields(text);
  const before = count(f.get('before'));
  const after = count(f.get('after'));
  return before === null || after === null || after < before ? null : after - before;
}

/** How a job ended. A stop that was asked for comes first: such a run signs out and leaves a report, and is never one that reported. */
export function stagingEndOf(f: { end: UnitEnd; cancelled: boolean; silent: boolean; report: 'read' | 'none' | 'refused' }): TwgStagingEnd {
  if (f.cancelled) return 'cancelled';
  if (f.end.result === 'timeout') return 'timed-out';
  if (f.silent) return 'failed';
  if (f.report === 'refused') return 'report-refused';
  return f.end.exit === 0 && f.report === 'read' ? 'reported' : 'failed';
}

export class TwgStagingDesk {
  private job: Job | null = null;
  /** A unit that is no job of this desk's still runs, or may: one found at the service's start, or one that outlasted its job's end. */
  private leftOver = false;
  private readonly given = new WeakMap<object, GivenValue>();

  constructor(private readonly d: TwgStagingDeskDeps) {}

  private get out(): string { return path.join(this.d.root, 'out', STAGING_OUT); }
  private log(line: string): void { (this.d.log ?? console.error)(`ccrc-testbox: twg staging: ${line}`); }

  /** A run is under way, or one a former service left: nothing else of the box starts. */
  held(): boolean { return this.job !== null || this.leftOver; }

  /** The run under way has ended (a takeover waits on it). */
  async settled(): Promise<void> { while (this.job !== null) await this.job.over; }

  /** At the service's start: a unit that runs is no job of this process, so it is stopped, and the box is held until the system manager says
   *  that it has ended. Where none runs, a values' file still standing is of a run that a power cut ended, and goes. */
  async start(): Promise<void> {
    if (await this.found()) {
      this.leftOver = true;
      this.log('a run of a former service was found, or the system manager did not say, so it is stopped');
      await this.stop();
      if (await this.found()) { void this.waitForLeftOver(); return; }
      this.leftOver = false;
    }
    this.clearValues();
  }

  private async waitForLeftOver(): Promise<void> {
    do {
      await sleep(LEFT_OVER_MS);
      await this.stop();
    } while (await this.found());
    // While the box is still held: a start that is let in writes values of its own under the same name.
    this.clearValues();
    this.leftOver = false;
    this.d.freed();
  }

  /** The values of a run that has ended serve no other one (D-10087). A file that stays is said, and holds nothing up. */
  private clearValues(): void {
    try { clear(path.join(this.d.root, 'specs', STAGING_INPUT)); } catch (e) { this.log(`the values of a former run were not removed: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** Whether the unit runs; a system manager that does not say is taken as yes. */
  private async found(): Promise<boolean> { try { return await this.d.sys.active(units.twgStaging()); } catch { return true; } }
  private async stop(): Promise<void> {
    try { await this.d.sys.stop(units.twgStaging()); } catch (e) { this.log(`the unit's stop failed: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** The one-time value of a connection, by this box's clock; another ask on it replaces the first. */
  value(conn: object): TwgValueFrame {
    const v = { value: randomBytes(32).toString('base64url'), expiresAt: this.d.now() + TWG_VALUE_MS };
    this.given.set(conn, v);
    return { t: 'twg.value', ...v };
  }

  async take(f: TwgStagingFrame, conn: object): Promise<TwgStagingStateFrame> {
    const given = this.given.get(conn) ?? null;
    this.given.delete(conn);
    const read = readServerFrame(f, readSmall(this.d.serverKeyFile), given, this.d.now());
    if (!read.ok) return this.state('', { refusal: read.refusal });
    const { act, jobId, manifest, start } = read.signed;
    if (act === 'start') return this.begin(jobId, manifest, start);
    if (act === 'cancel' && this.job?.id === jobId) {
      this.job.cancelled = true;
      await this.stop();
    }
    return this.asked(jobId);
  }

  private state(jobId: string, over: Partial<TwgStagingStateFrame>): TwgStagingStateFrame {
    return { t: 'twg.state', jobId, refusal: null, known: false, step: null, prompt: null, end: null, report: null, ...over };
  }

  private asked(jobId: string): TwgStagingStateFrame {
    if (this.job?.id === jobId) return this.state(jobId, { known: true, step: this.look(this.job).step });
    const last = this.finished();
    return last?.jobId === jobId ? last : this.state(jobId, {});
  }

  /** What the program shows now. The end is this desk's to say, so its last step is not taken from the program. */
  private look(job: Job): { step: TwgStagingStep; prompt: TwgStagingPrompt | null } {
    const owner = (this.d.ownerOf ?? ownerOf)(this.d.runtimeDir);
    const read: SmallRead = owner === null ? { t: 'absent' } : readSmall(path.join(this.d.runtimeDir, SHOWN), undefined, owner);
    if (read.t !== 'unreadable') job.unreadSince = null;
    else {
      job.unreadSince ??= performance.now();
      if (!job.unreadable && performance.now() - job.unreadSince >= UNREADABLE_MS) {
        job.unreadable = true;
        this.log(`what the unit shows could not be read, so it is stopped: ${read.why}`);
        void this.stop();
      }
    }
    let shown = null;
    if (read.t === 'text') try { shown = readTwgStagingShown(JSON.parse(read.text)); } catch { /* not the program's */ }
    if (shown !== null) job.step = shown.step === 'ended' ? 'sign-out' : shown.step;
    return { step: job.step, prompt: shown?.prompt ?? null };
  }

  /** The last job's answer, from its file. */
  private finished(): TwgStagingStateFrame | null {
    const read = readSmall(path.join(this.out, FINISHED), TWG_REPORT_MAX);
    if (read.t !== 'text') return null;
    try {
      const s = readTwgStagingState(JSON.parse(read.text));
      return s !== null && s.end !== null && (s.report === null || isTwgStagingReport(s.report)) ? s : null;
    } catch { return null; }
  }

  private async begin(jobId: string, manifest: string, values: unknown): Promise<TwgStagingStateFrame> {
    const no = (refusal: TwgRefusal): TwgStagingStateFrame => this.state(jobId, { refusal });
    if (manifest !== this.d.manifest) return no('twg-release-mismatch');
    const start = readTwgStagingStart(values);
    if (start === null) return no('twg-input-refused');
    if (this.job !== null) return no('twg-busy');
    if (this.leftOver || this.d.busy()) return no('twg-box-busy');
    // The box is this job's from here, in the same turn as the look above.
    let end = (): void => undefined;
    const over = new Promise<void>((r) => { end = r; });
    const job: Job = { id: jobId, start, step: 'starting', cancelled: false, silent: false, unreadSince: null, unreadable: false, over, end };
    this.job = job;
    let refusal: TwgRefusal | null;
    try { refusal = await this.prepare(job); } catch (e) {
      this.log(`a start was given up: ${e instanceof Error ? e.message : String(e)}`);
      refusal = 'twg-box-unwritable';
    }
    if (refusal !== null) { this.free(job); return no(refusal); }

    void this.drive(job).catch((e: unknown) => this.log(`the run's end was not kept: ${e instanceof Error ? e.message : String(e)}`)).finally(() => { this.free(job); });

    for (let waited = 0; waited < TWG_START_WAIT_MS && this.job === job; waited += LOOK_MS) {
      const { step, prompt } = this.look(job);
      // A cancel's stop may have reached the system manager before the start did, so it is asked again, and its prompt goes to nobody.
      if (job.cancelled) await this.stop();
      else if (prompt !== null) return this.state(jobId, { known: true, step, prompt });
      await Promise.race([sleep(LOOK_MS), over]);
      // No prompt will ever be read here, and none was shown to anybody: the start is refused once the unit is down.
      if (job.unreadable && !job.cancelled) { await over; return no('twg-box-unreadable'); }
    }
    // No prompt in time. The run is no use to the operator, so it is stopped and ends as failed.
    if (this.job === job) { job.silent = true; await this.stop(); }
    return this.asked(jobId);
  }

  /** What a start needs, then the last run's files gone and this one's values written. Anything thrown is the box's own fault. */
  private async prepare(job: Job): Promise<TwgRefusal | null> {
    if (await this.d.sys.loaded(units.twgStaging()) === false) return 'twg-box-not-applied';
    if (!this.d.holdsCli()) return 'twg-binary-unplaced';
    if (!this.d.terminalStands()) return 'twg-pty-missing';
    for (const f of [REPORT, DROPPED, FINISHED]) clear(path.join(this.out, f));
    writeSmall(path.join(this.d.root, 'specs'), STAGING_INPUT, twgStagingInputText(job.start));
    return null;
  }

  /** The unit from its start to its end. One that was cancelled before it started never does. */
  private async drive(job: Job): Promise<void> {
    if (job.cancelled) { this.keep(job, 'cancelled', null); return; }
    let end: UnitEnd;
    try { end = await this.d.sys.run(units.twgStaging()); } catch { end = { exit: 255, result: 'unknown' }; }
    try { await this.ended(job, end); } finally {
      // The box is given back only once the unit is seen to be gone: the system manager's answer to the start may have been lost.
      if (await this.found()) {
        this.leftOver = true;
        this.log('the unit still runs after its end was told, or the system manager did not say, so it is stopped');
        void this.waitForLeftOver();
      }
    }
  }

  private free(job: Job): void {
    if (this.job === job) this.job = null;
    job.end();
    this.d.freed();
  }

  /** The unit has ended: what it left, read once and kept. */
  private async ended(job: Job, end: UnitEnd): Promise<void> {
    for (let waited = 0; waited < REMOVED_WAIT_MS && !gone(this.d.runtimeDir); waited += LOOK_MS) await sleep(LOOK_MS);
    const { report, read } = this.report(job);
    this.keep(job, stagingEndOf({ end, cancelled: job.cancelled, silent: job.silent || job.unreadable, report: read }), report);
  }

  private keep(job: Job, end: TwgStagingEnd, report: TwgStagingReport | null): void {
    removeSmall(path.join(this.d.root, 'specs', STAGING_INPUT));
    writeSmall(this.out, FINISHED, `${JSON.stringify(this.state(job.id, { known: true, step: 'ended', end, report }))}\n`);
    this.log(`run ${job.id} ended: ${end}`);
  }

  private report(job: Job): { report: TwgStagingReport | null; read: 'read' | 'none' | 'refused' } {
    const text = readSmall(path.join(this.out, REPORT), TWG_REPORT_MAX);
    if (text.t === 'absent' || (text.t === 'text' && text.text === '')) return { report: null, read: 'none' };
    if (text.t === 'unreadable') { this.log(`the report could not be read: ${text.why}`); return { report: null, read: 'refused' }; }
    let v: unknown;
    try { v = JSON.parse(text.text); } catch { return { report: null, read: 'refused' }; }
    const unit = readTwgStagingUnitReport(v, job.start);
    if (unit === null) return { report: null, read: 'refused' };
    const counts = readSmall(path.join(this.out, DROPPED));
    return { report: { ...unit, jobId: job.id, dropped: counts.t === 'text' ? droppedOf(counts.text) : null, removed: gone(this.d.runtimeDir) }, read: 'read' };
  }
}
