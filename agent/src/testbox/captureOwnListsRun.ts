// The own-lists recipe's DRIVE (Overlord own lists W1c; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4.2, "The drive" and "The read"). L4: it acts on what `captureOwnLists.ts` decides, inside one capture the runner
// (`captureRunner.ts`) has set up and will tear down. The build is started, the before checks have read clean; this drive checks
// the build's process, waits for its `SessionStart` (as build trust does), types ONE prompt, waits for the stand-in's first request that carries it, types `/exit`, waits for the build to
// end, audits the config folder and reads the transcript. Shorter than build trust's: no tool call, no subagent, no compaction.
//
// A FAULT OF THE BOX IS NEVER A RESULT (the build-trust cut, carried over): a launcher that cannot tell the build's life, and a
// `type` that fails while the build lives, answer no result and a detail, so the lane tries again. What the build did is a result:
// a process that is not the composed one, a folder that is not clean, a build that never sent its request or never ended, and a
// transcript that cannot be read are each a word of the result (`unclean`, `unmeasured`), never a fault.
//
// THE TRANSCRIPT LAGS THE HOOKS (load-path.md M4), so it is read only after the build's `SessionEnd` is recorded AND its life reads
// `gone`; it is exactly one `*.jsonl` file directly under one directory of `<config>/projects/`.
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { CaptureRecord } from '../../../shared/claudeBuildCapture.js';
import type { DeliveryRoute } from '../../../shared/deliveryResult.js';
import { hookEventIs } from '../../../shared/hook-events.js';
import { ownListsOfTranscript } from '../../../shared/ownListsTranscript.js';
import type { OwnListsEvidence } from '../../../shared/ownListsResult.js';
import { OWN_LISTS_MARK, requestHoldsMark, type TranscriptOutcome } from './captureOwnLists.js';
import { afterExitEvidence, processEvidence, type OwnListsFs, type OwnListsPlaces } from './captureOwnListsChecks.js';
import type { BuildLife, LaunchedBuild } from './captureRunner.js';

/** The largest transcript read, in bytes; a larger file is not read (a start's transcript is a few hundred kilobytes). */
export const OWN_LISTS_TRANSCRIPT_MAX_BYTES = 64 * 1024 * 1024;

/** A transcript file's text: null when it is not a regular file (a link is never followed), cannot be read, or is over the cap. */
export function nodeTranscriptText(file: string): string | null {
  try {
    const s = lstatSync(file);
    if (!s.isFile() || s.size > OWN_LISTS_TRANSCRIPT_MAX_BYTES) return null;
    return readFileSync(file, 'utf8');
  } catch { return null; }
}

/** The transcript, as the recipe reads it: exactly one `*.jsonl` directly under one directory of `<config>/projects/`. Zero,
 *  several, a stray non-directory in `projects/`, an unlistable folder and a file that cannot be read are each `unread` with a
 *  fixed sentence, which a result carries as its `unmeasured` detail. */
export function readOwnListsTranscript(config: string, fs: OwnListsFs, readText: (file: string) => string | null): TranscriptOutcome {
  const projects = path.join(config, 'projects');
  const dirs = fs.entries(projects);
  if (typeof dirs === 'string') return { kind: 'unread', why: dirs === 'absent' ? 'the build wrote no projects folder, so there is no transcript' : 'the projects folder cannot be listed' };
  const files: string[] = [];
  for (const d of dirs) {
    const inside = fs.entries(path.join(projects, d));
    if (typeof inside === 'string') return { kind: 'unread', why: 'a project folder cannot be listed' };
    for (const n of inside) if (n.endsWith('.jsonl')) files.push(path.join(projects, d, n));
  }
  if (files.length !== 1) return { kind: 'unread', why: files.length === 0 ? 'no transcript was written' : 'more than one transcript was written' };
  const text = readText(files[0]!);
  if (text === null) return { kind: 'unread', why: 'the transcript cannot be read' };
  return { kind: 'read', read: ownListsOfTranscript(text) };
}

/** What the drive acts on. */
export interface OwnListsDriveContext {
  readonly launched: LaunchedBuild;
  readonly life: () => Promise<BuildLife>;
  /** Every request the stand-in has received, in arrival order (the stand-in's own list, read live). */
  readonly requests: readonly unknown[];
  /** The route each request came by, at the same index as {@link requests} (`captureStub.ts#StandIn.routes`): only a `messages`
   *  request is a turn, a `count_tokens` body that holds the prompt is not. */
  readonly routes: readonly DeliveryRoute[];
  /** The recording so far, read fresh. */
  readonly records: () => readonly CaptureRecord[];
  readonly places: OwnListsPlaces;
  readonly fs: OwnListsFs;
  readonly readText: (file: string) => string | null;
  /** The build's command line and environment as composed: the build's path then the argv words, and the whole environment. */
  readonly expectedArgv: readonly string[];
  readonly expectedEnv: readonly (readonly [string, string])[];
  /** How long the process check waits for the start program's exec: the timing contract's (`ownListsProcessMs`), always given. */
  readonly processWaitMs: number;
  readonly stepTimeoutMs: number;
  readonly exitTimeoutMs: number;
  readonly pollMs: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
}

/** The drive's answer: the checks it reached and what the transcript gave, or a fault of the box and why. */
export type OwnListsDriveRun =
  | { readonly kind: 'done'; readonly evidence: readonly OwnListsEvidence[]; readonly outcome: TranscriptOutcome }
  | { readonly kind: 'fault'; readonly detail: string };

const fault = (detail: string): OwnListsDriveRun => ({ kind: 'fault', detail });
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const UNKNOWN_LIFE = 'the launcher cannot tell whether the build lives: a fault of the box, not a result';

/** A life read that never throws: a launcher that throws cannot tell, so `unknown`, never `gone`. */
async function lifeOf(c: OwnListsDriveContext): Promise<BuildLife> {
  try { return await c.life(); } catch { return 'unknown'; }
}

/** The whole drive. Never throws for the build's sake; a throw is the runner's to answer. */
export async function runOwnListsDrive(c: OwnListsDriveContext): Promise<OwnListsDriveRun> {
  // Check 4: the build's process is the composed one. Not clean: nothing is typed into a build that is not what was composed.
  const proc = await processEvidence(c.launched.pid, c.expectedArgv, c.expectedEnv, c.fs, { now: c.now, sleep: c.sleep, boundMs: c.processWaitMs });
  if (proc.some((e) => !e.clean)) {
    // A build that is no longer there ended before it became itself (the start program's exec failed, or it crashed): the box's
    // fault, never an `unclean` result, whatever the process checks could read of nothing. One that lives and is not the composed
    // one is the result.
    const life = await lifeOf(c);
    if (life === 'gone') return fault('the build ended before it became the composed process: a fault of the box, not a result');
    if (life === 'unknown') return fault(UNKNOWN_LIFE);
    return { kind: 'done', evidence: proc, outcome: { kind: 'unread', why: 'nothing was typed: the build\'s process was not the composed one' } };
  }

  // The build's own start. Build trust types nothing until the `SessionStart` hook is recorded (`capture.ts#CAPTURE_STEPS`), and
  // so does this: a prompt typed before Claude Code reads input is lost, and every capture would read `unmeasured`. A build that
  // records none within the step bound is a RESULT (`unmeasured`, the prompt never typed), as a build that never sends its
  // request is; one that is gone with nothing recorded at all is a fault of the box, as build trust reads it; one the launcher
  // cannot read is no result either.
  let note: string | null = null;
  const startedUntil = c.now() + c.stepTimeoutMs;
  for (;;) {
    if (c.records().some((r) => r.kind === 'hook' && hookEventIs(r.event, 'SessionStart'))) break;
    const life = await lifeOf(c);
    if (life === 'unknown') return fault(UNKNOWN_LIFE);
    if (life === 'gone') {
      if (c.records().length === 0) return fault('the build exited before it recorded anything: a fault of the box, not a result');
      note = 'the build ended before it started its session';
      break;
    }
    if (c.now() >= startedUntil) { note = 'the build recorded no SessionStart in time, so no prompt was typed'; break; }
    await c.sleep(c.pollMs);
  }

  // One prompt, and the wait for the stand-in's first turn (a `messages` request) that carries it. A build that never sends it is
  // not a box fault: the transcript then has no main-thread request and reads `unmeasured`.
  let typed = note === null;
  if (typed) {
    try {
      await c.launched.type(OWN_LISTS_MARK);
    } catch (e) {
      const life = await lifeOf(c);
      if (life === 'alive') return fault(`the launcher could not type into the build: ${why(e)}`);
      if (life === 'unknown') return fault(`${UNKNOWN_LIFE} (the launcher could not type: ${why(e)})`);
      typed = false;
      note = 'the build was gone before its prompt was typed';
    }
  }
  if (typed) {
    const until = c.now() + c.stepTimeoutMs;
    for (;;) {
      if (c.requests.some((b, i) => c.routes[i] === 'messages' && requestHoldsMark(b))) break;
      const life = await lifeOf(c);
      if (life === 'unknown') return fault(UNKNOWN_LIFE);
      if (life === 'gone') { note = 'the build ended before its first request reached the stand-in'; break; }
      if (c.now() >= until) { note = 'no request carrying the prompt reached the stand-in in time'; break; }
      await c.sleep(c.pollMs);
    }
  }

  // `/exit`, then the end: the build's SessionEnd recorded and its life `gone`.
  const alive = await lifeOf(c);
  if (alive === 'unknown') return fault(UNKNOWN_LIFE);
  if (alive === 'alive') {
    try {
      await c.launched.type('/exit');
    } catch (e) {
      const life = await lifeOf(c);
      if (life === 'alive') return fault(`the launcher could not type into the build: ${why(e)}`);
      if (life === 'unknown') return fault(`${UNKNOWN_LIFE} (the launcher could not type: ${why(e)})`);
    }
  }
  const deadline = c.now() + c.exitTimeoutMs;
  for (;;) {
    const ended = c.records().some((r) => r.kind === 'hook' && hookEventIs(r.event, 'SessionEnd'));
    const life = await lifeOf(c);
    if (life === 'unknown') return fault(UNKNOWN_LIFE);
    if (ended && life === 'gone') break;
    if (c.now() >= deadline) {
      return { kind: 'done', evidence: proc, outcome: { kind: 'unread', why: ended ? 'the build did not end in time' : 'the build recorded no SessionEnd in time' } };
    }
    await c.sleep(c.pollMs);
  }

  // Check 5, then the transcript. The checks reached are all of them; the transcript says why it was not read when it was not.
  const audit = afterExitEvidence(c.places, c.fs);
  const outcome = readOwnListsTranscript(c.places.config, c.fs, c.readText);
  return { kind: 'done', evidence: [...proc, audit], outcome: outcome.kind === 'unread' && note !== null ? { kind: 'unread', why: note } : outcome };
}
