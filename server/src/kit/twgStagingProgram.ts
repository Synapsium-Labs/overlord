// The Atlassian CLI's staging program (Kit wave 23 PR B, slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section
// 5.3). L4 delivery, context C12 (Kit). An ENTRY POINT of its own, never imported by the server: `twgStagingLauncher.ts`, the first process of the test box's
// unit `ccrc-testbox-twg-staging.service`, starts it under a trace, from the box's own release, as a user that owns nothing else.
//
// WHY IT IS A SERVER FILE (legitimately different, as `twgCaptureProgram.ts` is): it runs the binary through the server's own sign-in,
// argument, environment and command builders, so what staging measures is what the server runs.
//
// It works in the unit's runtime directory alone: `slots/first`, `slots/copy` and `slots/skills`, each a slot as the server keeps one;
// `state.json`, the step and the device prompt, for the box's service; and, last, `report.json`, for the launcher. Its two arguments are the
// directory of checked binaries and the file of entered values. The binary's SHA-256 is held to the pin before EVERY run.
//
// HOWEVER IT ENDS, IT SIGNS OUT. The end of its standard input, or a SIGTERM, stops what runs and leads to `logout` on every slot that may be
// signed in, and so does a step that fails. Only a kill does not. A step's failure is a fact of the report, never the program's own.
//
// Nothing it prints holds a token, the code or an entered value: a line on standard error names a step or an error's code.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, createReadStream, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundedStdinSpawn, type StdinSpawnHost } from '../../../shared/spawn.mjs';
import { TWG_INPUT_TYPES, TWG_MANIFEST, TWG_OPS, type TwgOp, type TwgOpName } from '../../../shared/twgManifest.js';
import {
  readTwgStagingInput, twgReportCode, type TwgRefreshSeen, type TwgStagingAnswered, type TwgStagingPrompt, type TwgStagingRefresh, type TwgStagingShown, type TwgStagingStart,
  type TwgStagingStep, type TwgStagingUnitReport,
} from '../../../shared/twgStaging.js';
import { PASSTHROUGH_ANSWER_BUDGET_MS } from './oauthSession.js';
import { ensureTwgSlot } from './twgBinary.js';
import { twgOutcomeOf, type TwgRun } from './twgOutcome.js';
import { twgArgvOf, twgEnvOf, twgExecOf, twgInputsFit, twgRunDigestOf } from './twgPolicy.js';
import { TWG_DRAIN_MS, TWG_KILL_GRACE_MS, TWG_MAX_STDERR_BYTES, TWG_MAX_STDOUT_BYTES } from './twgRunner.js';
import { makeTwgSignIn } from './twgSession.js';
import { copyTwgSlot, makeTwgDue, twgObjectsIn, twgSignedInFacts, twgSlotFiles, twgSlotListed, twgSlotListing, twgTokenMark } from './twgStagingSlot.js';

/** The program's files in the runtime directory; the launcher reads the second and tells the trace's reader of both. */
export const STAGING_STATE = 'state.json';
export const STAGING_REPORT = 'report.json';
export const STAGING_SLOTS = 'slots';
/** The name a file has until it is whole. */
export const partOf = (name: string): string => `.${name}.part`;

/** What the shared spawner starts a process with, here and in the launcher. */
export const SPAWN_HOST: StdinSpawnHost = { spawn, signals: os.constants.signals };

/** The report less the trace, which only the launcher can read. */
export type TwgStagingMeasured = Omit<TwgStagingUnitReport, 'trace'>;

/** The longest one `logout` may take. Two of them, each with its kill and its drain, stay within the 60 seconds the unit's stop allows. */
const LOGOUT_MS = 20_000;
/** A run stopped at its bound has no exit status of its own: the one `timeout` gives. */
const BOUND_EXIT = 124;
const LOOK_MS = 100;

export interface StagingInput {
  /** The directory of checked binaries, by manifest id. */
  readonly store: string;
  readonly runtime: string;
  readonly manifest: string;
  readonly pin: { readonly version: string; readonly sha256: string };
  readonly start: TwgStagingStart;
}

/** The run was told to stop. */
class Stopped extends Error {}

function sha256Of(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (b) => h.update(b)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

/** Every process of this user's that runs with a slot of this run in its environment. The program's own has none. */
function leftRunning(slots: string): number[] {
  return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).filter((pid) => {
    try { return readFileSync(`/proc/${String(pid)}/environ`, 'utf8').split('\0').some((v) => v.startsWith(`TWG_CONFIG_DIR=${slots}/`)); } catch { return false; }
  });
}

// ─── What an answer holds ───────────────────────────────────────────────────────

const exitOf = (r: TwgRun): number => r.exit ?? BOUND_EXIT;
/** The service's own code for a refusal, or null for an answer that gave none. */
function codeOf(r: TwgRun): string | null {
  const o = twgOutcomeOf(r);
  return twgReportCode(o.class === 'signed-out' ? 'AUTH_REQUIRED' : o.class === 'sign-in-expired' ? 'AUTH_INVALID' : o.class === 'service-error' ? o.code : null);
}
const answeredOf = (r: TwgRun): TwgStagingAnswered => ({ exit: exitOf(r), code: codeOf(r) });
const valueOf = (r: TwgRun): unknown => { const o = twgOutcomeOf(r); return o.class === 'ok' ? o.value : null; };

/** The first text an answer keeps under one of these keys, the outer objects first. */
function under(value: unknown, keys: readonly string[], fits: (s: string) => boolean = () => true): string | null {
  for (const o of twgObjectsIn(value)) for (const [k, v] of Object.entries(o)) {
    const s = typeof v === 'number' ? String(v) : v;
    if (typeof s === 'string' && s !== '' && keys.includes(k.replace(/[_-]/g, '').toLowerCase()) && fits(s)) return s;
  }
  return null;
}
/** An answer's page token. Its place in the real answers is not measured: a link to the next page is taken last, and fits no grammar. */
const tokenOf = (value: unknown): string | null =>
  twgObjectsIn(value).some((o) => o['hasNextPage'] === false) ? null : under(value, ['nextcursor', 'nextpagetoken', 'endcursor', 'cursor']) ?? under(value, ['next']);

// ─── The run ────────────────────────────────────────────────────────────────────

export async function stagingProgram(i: StagingInput, stop: AbortSignal, note: (line: string) => void): Promise<TwgStagingMeasured> {
  const { start } = i;
  const binary = path.join(i.store, i.manifest, 'twg');
  const slots = path.join(i.runtime, STAGING_SLOTS);
  const [first, copy, scratch] = ['first', 'copy', 'skills'].map((n) => path.join(slots, n)) as [string, string, string];
  const report: TwgStagingMeasured = {
    v: 1, manifest: i.manifest, sha256: i.pin.sha256, runDigest: twgRunDigestOf(),
    signIn: { completed: false, sites: null, scopes: null, processLeft: false },
    slot: [], calls: [], cursors: [], errors: null, refresh: null, skills: null, logout: [],
  };
  /** The slots a `logout` is owed on. */
  const open = new Map<'first' | 'copy', string>();

  const show = (step: TwgStagingStep, prompt: TwgStagingPrompt | null = null): void => {
    const shown: TwgStagingShown = { step, prompt };
    leaveFile(i.runtime, STAGING_STATE, JSON.stringify(shown), 0o640);
  };
  const go = (): void => { if (stop.aborted) throw new Stopped(); };

  /** One run of the CLI, as the server's runner makes it. A stop kills it, but for a `logout`. */
  const run = async (slot: string, argv: readonly string[], act: TwgRun['act'] = 'op', boundMs = PASSTHROUGH_ANSWER_BUDGET_MS): Promise<TwgRun> => {
    const leaving = act === 'logout';
    if (await sha256Of(binary) !== i.pin.sha256) throw new Error('the binary is not the pinned one');
    if (!leaving) go();
    const call = mkdtempSync(path.join(slot, 'tmp', 'call-'));
    const x = twgExecOf(binary, twgEnvOf(slot, call), call, argv);
    let pid: number | undefined;
    const kill = (): void => { if (pid !== undefined) try { process.kill(-pid, 'SIGKILL'); } catch { /* it has ended */ } };
    const watched: StdinSpawnHost = { signals: SPAWN_HOST.signals, spawn: (f, a, o) => { const child = SPAWN_HOST.spawn(f, a, o); pid = child.pid; return child; } };
    if (!leaving) stop.addEventListener('abort', kill);
    try {
      const out = await boundedStdinSpawn(watched, x.file, x.argv, null, {
        env: {}, timeoutMs: boundMs, killGraceMs: TWG_KILL_GRACE_MS, maxOutputBytes: TWG_MAX_STDOUT_BYTES, drainMs: TWG_DRAIN_MS, maxStderrBytes: TWG_MAX_STDERR_BYTES,
      });
      if (out.kind === 'not-started') throw new Error('the CLI did not start');
      return out.kind === 'exited'
        ? { act, exit: out.code, stdout: out.stdout, stderr: out.stderr, timedOut: false, tooLarge: false }
        : { act, exit: null, stdout: '', stderr: '', timedOut: out.kind === 'timeout', tooLarge: out.kind === 'too-large' };
    } finally {
      stop.removeEventListener('abort', kill);
      rmSync(call, { recursive: true, force: true });
      if (!leaving) go();
    }
  };
  const ask = (slot: string, op: TwgOpName, inputs: Readonly<Record<string, string>>): Promise<TwgRun> => run(slot, twgArgvOf({ kind: 'op', op, inputs }));

  /** One operation on the first slot, in the report. Its value, or null when it gave none or its inputs could not be made. */
  const call = async (op: TwgOpName, inputs: Readonly<Record<string, string>>): Promise<unknown> => {
    if (!twgInputsFit(op, inputs)) return null;
    const r = await ask(first, op, inputs);
    const fits = twgOutcomeOf(r).class === 'ok';
    report.calls.push({ op, fits, ...answeredOf(r), bytes: Buffer.byteLength(r.stdout) });
    return valueOf(r);
  };
  /** A paged read: one result, then the page its token leads to. */
  const paged = async (op: TwgOpName, inputs: Readonly<Record<string, string>> = {}): Promise<unknown> => {
    const value = await call(op, { ...inputs, limit: '1' });
    const token = tokenOf(value);
    const fits = token !== null && TWG_INPUT_TYPES.cursor.re.test(token);
    report.cursors.push({ op, seen: token === null ? 0 : 1, fitting: fits ? 1 : 0 });
    if (fits) await call(op, { ...inputs, limit: '1', cursor: token });
    return value;
  };

  /** A listing that was empty or could not be made. */
  let unlisted = false;
  /** A slot's files as they stand now join the report's list (D-10088). Once one listing brought nothing the list is empty for good, which the
   *  judge takes as a failed check: what the others held would read as all there was. Only a slot that has signed out before may be empty:
   *  that is what a sign-out may leave. It never throws, so it can stand before a sign-out. */
  const list = (slot: string, signedOut = false): void => {
    let found: TwgStagingMeasured['slot'] | null = null;
    try { found = twgSlotListing(slot, start); } catch (e) { note(`the files of a slot: ${wordOf(e)}`); }
    unlisted ||= found === null || (found.length === 0 && !signedOut);
    report.slot = unlisted ? [] : twgSlotListed([...report.slot, ...(found ?? [])]);
  };

  /** A slot's answer to `logout`, the last one it gave, once its files are listed as its last use left them. */
  const signOut = async (name: 'first' | 'copy'): Promise<void> => {
    list(open.get(name)!, report.logout.some((l) => l.slot === name && l.answered));
    let answer: (typeof report.logout)[number] = { slot: name, answered: false, exit: null };
    try {
      const r = await run(open.get(name)!, twgArgvOf({ kind: 'act', act: 'logout' }), 'logout', LOGOUT_MS);
      answer = { slot: name, answered: r.exit === 0, exit: r.exit };
    } catch (e) { note(`logout: ${wordOf(e)}`); }
    report.logout = [...report.logout.filter((l) => l.slot !== name), answer];
    if (answer.answered) open.delete(name);
  };

  /** What a run did to a slot's token. */
  const seenOf = (r: TwgRun, changed: boolean): TwgRefreshSeen =>
    r.exit === 0 ? { kind: changed ? 'changed' : 'unmeasured' } : r.exit === null ? { kind: 'unmeasured' } : { kind: 'error', ...answeredOf(r) };
  const refresh = (slot: string): Promise<TwgRun> => run(slot, twgArgvOf({ kind: 'act', act: 'refresh' }), 'refresh');
  /** The slot is made due, and then `act` runs. A slot with a token and no expiry this program knows says nothing, so nothing runs. */
  const whenDue = async (slot: string, act: () => Promise<TwgRun>): Promise<TwgRefreshSeen> => {
    if (!makeTwgDue(slot, Date.now())) return { kind: 'unmeasured' };
    const before = twgTokenMark(slot);
    const r = await act();
    return seenOf(r, twgTokenMark(slot) !== before);
  };
  const refreshAsItStands = async (slot: string): Promise<TwgRefreshSeen> => {
    if (twgTokenMark(slot) !== null) return whenDue(slot, () => refresh(slot));
    const r = await refresh(slot);
    return seenOf(r, twgTokenMark(slot) !== null);
  };

  const slotAt = async (slot: string): Promise<void> => { const made = await ensureTwgSlot(slot); if (!made.ok) throw new Error(`a slot could not be made (${made.why})`); };

  async function signIn(): Promise<boolean> {
    let stoppedAny = false;
    const flow = makeTwgSignIn({
      slot: first, pin: i.pin, killGroup: (pid, sig) => { stoppedAny = true; process.kill(-pid, sig); },
      // Never a copy in the slot: the runtime directory is under /run, which may let nothing run from it.
      readBinary: async () => (await sha256Of(binary) === i.pin.sha256 ? { kind: 'placed', path: binary } : { kind: 'mismatch' }),
    });
    const owner = 'staging';
    const begun = await flow.start(owner);
    if (begun.kind === 'refused') { note(`the sign-in was refused: ${begun.word}`); return false; }
    // From here the CLI may hold a sign-in, whatever comes next.
    open.set('first', first);
    show('sign-in', { url: begun.url, code: begun.code, expiresAt: begun.expiresAt });
    while (flow.state(owner).state === 'waiting' && !stop.aborted) await new Promise((r) => { setTimeout(r, LOOK_MS); });
    if (stop.aborted) { await flow.withNone(async () => undefined); throw new Stopped(); }
    const { state } = flow.state(owner);
    if (state !== 'signed-in') { note(`the sign-in ended: ${state}`); return false; }
    report.signIn = { completed: true, ...twgSignedInFacts(first), processLeft: stoppedAny || leftRunning(slots).length > 0 };
    list(first);
    return true;
  }

  const jql = `project = "${start.project}" ORDER BY created DESC`;
  /** A work item of the project's, from an answer; the first one a project has when the answer names none. */
  const itemIn = (value: unknown): string => under(value, ['key'], (k) => k.startsWith(`${start.project}-`) && k !== start.hidden && TWG_INPUT_TYPES['issue-key'].re.test(k)) ?? `${start.project}-1`;

  async function limited(): Promise<void> {
    show('reads');
    const item = itemIn(await call('jira.workitem.search', { jql, limit: '1' }));
    show('writes');
    await call('jira.workitem.comment.add', { key: item, body: 'A comment of the staging run.' });
  }

  async function full(signedOut: TwgRefreshSeen): Promise<void> {
    show('reads');
    await paged('jira.project.list');
    await call('jira.project.get', { project: start.project });
    const key = itemIn(await paged('jira.workitem.search', { jql }));
    await call('jira.workitem.get', { key });
    await paged('jira.workitem.comments', { key });
    const transitions = await call('jira.workitem.transitions', { key });
    // The entered space is an id and a search takes a key, so the key is looked for among the spaces. Where they do not name it, every page
    // of the site is searched: it holds no real data.
    const spaces = await paged('confluence.space.list');
    const space = twgObjectsIn(spaces).find((o) => String(o['id']) === start.space)?.['key'];
    const pages = await paged('confluence.page.search', { cql: typeof space === 'string' && TWG_INPUT_TYPES['space-key'].re.test(space) ? `type = page AND space = "${space}"` : 'type = page' });
    const page = under(pages, ['id'], (id) => TWG_INPUT_TYPES['page-id'].re.test(id));
    if (page !== null) {
      await call('confluence.page.get', { page });
      await paged('confluence.page.children', { page });
      await paged('confluence.page.comments', { page });
    }

    show('writes');
    await call('jira.workitem.comment.add', { key, body: 'A comment of the staging run.' });
    await call('jira.workitem.create', { project: start.project, type: 'Task', summary: 'A work item of the staging run', description: 'Made by the staging run.' });
    const to = twgObjectsIn(transitions).map((o) => under(o['to'], ['name'])).find((n) => n !== null) ?? under(transitions, ['name']) ?? 'Done';
    await call('jira.workitem.transition', { key, to });
    // No project of a scratch site has a hundred million work items.
    const missing = await ask(first, 'jira.workitem.get', { key: `${start.project}-99999999` });
    const hidden = await ask(first, 'jira.workitem.get', { key: start.hidden });
    if (missing.exit !== null && hidden.exit !== null) report.errors = { missing: answeredOf(missing), hidden: answeredOf(hidden) };

    show('refresh');
    await slotAt(copy);
    open.set('copy', copy);
    copyTwgSlot(first, copy);
    const read = (slot: string): Promise<TwgRun> => ask(slot, 'jira.project.list', { limit: '1' });
    const seen: Omit<TwgStagingRefresh, 'copyAfterLogout' | 'firstAfterLogout'> = {
      signedOut, byCommand: await whenDue(copy, () => read(copy)), copy: await whenDue(copy, () => refresh(copy)), first: await whenDue(first, () => refresh(first)),
    };
    // The copy holds the token that still works. This third slot is never signed out by itself: the copy's `logout` ends the same grant.
    await slotAt(scratch);
    copyTwgSlot(copy, scratch);
    const had = new Set(twgSlotFiles(scratch));
    const skills = await run(scratch, ['skills', 'refresh']);
    if (skills.exit === 0) report.skills = { files: twgSlotFiles(scratch).filter((f) => !had.has(f)).length };
    list(scratch);
    rmSync(scratch, { recursive: true, force: true });

    await signOut('copy');
    go();
    // Either of the next two runs of the copy may bring it a new token, which signs it in again. So its sign-out is owed once more while they
    // run, and stays owed unless both left the copy as the sign-out did. The mark is of before the first: a token the read brought is new too.
    const [owed, was] = [open.has('copy'), twgTokenMark(copy)];
    open.set('copy', copy);
    const copyRead = await read(copy);
    report.readAfterLogout = { copy: answeredOf(copyRead), first: answeredOf(await read(first)) };
    const copyAfterLogout = await refreshAsItStands(copy);
    const now = twgTokenMark(copy);
    // Where no token can be read, a run that was not refused may have kept one in a form this program does not know.
    const unread = now === null && [seenOf(copyRead, false), copyAfterLogout].some((s) => s.kind !== 'error');
    if (!owed && now === was && !unread) open.delete('copy');
    report.refresh = { ...seen, copyAfterLogout, firstAfterLogout: await refreshAsItStands(first) };
  }

  try {
    show('starting');
    await slotAt(first);
    if (start.run === 'limited') { if (await signIn()) await limited(); }
    else {
      const signedOut = seenOf(await refresh(first), false);
      if (await signIn()) await full(signedOut);
    }
  } catch (e) { note(e instanceof Stopped ? 'told to stop' : `a step failed: ${wordOf(e)}`); }

  // The step is only shown: a file that could not be written keeps no slot signed in.
  try { show('sign-out'); } catch (e) { note(`the step could not be shown: ${wordOf(e)}`); }
  for (const name of [...open.keys()].reverse()) await signOut(name);
  for (const pid of leftRunning(slots)) try { process.kill(pid, 'SIGKILL'); } catch { /* it has ended */ }
  return report;
}

/** This program's own sentence, or an error's code: never what the CLI printed, or a path. */
function wordOf(e: unknown): string {
  const code = (e as NodeJS.ErrnoException).code;
  return code === undefined && e instanceof Error ? e.message : `a file could not be read or written (${String(code)})`;
}
/** Writes a file whole or not at all. */
function leaveFile(dir: string, name: string, text: string, mode: number): void {
  const part = path.join(dir, partOf(name));
  writeFileSync(part, `${text}\n`, { mode });
  chmodSync(part, mode);
  renameSync(part, path.join(dir, name));
}

/** The entry: `<store> <input>`, and the runtime directory from the launcher. */
export async function main(argv: readonly string[], runtime: string | undefined): Promise<number> {
  const note = (line: string): void => { process.stderr.write(`ccrc-twg-staging: ${line}\n`); };
  const [store, input, ...rest] = argv;
  if (runtime === undefined || !path.isAbsolute(runtime) || store === undefined || !path.isAbsolute(store) || input === undefined || rest.length > 0) {
    note('usage: twgStagingProgram <store> <input>, with a runtime directory');
    return 2;
  }
  // What the CLI writes is this user's alone unless the CLI itself says otherwise.
  process.umask(0o077);
  const stop = new AbortController();
  for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => stop.abort());
  process.stdin.on('end', () => stop.abort()).on('error', () => stop.abort()).resume();
  try {
    const start = readTwgStagingInput(readFileSync(input, 'utf8'));
    if (start === null) throw new Error('the entered values are not of their form');
    const { version, sha256 } = TWG_MANIFEST.release;
    leaveFile(runtime, STAGING_REPORT, JSON.stringify(await stagingProgram({ store, runtime, manifest: TWG_MANIFEST.id, pin: { version, sha256 }, start }, stop.signal, note)), 0o600);
    return 0;
  } catch (e) { note(wordOf(e)); return 1; }
}

/** Whether node was started on this file. The unit names it through the box's `installed` link, so the link is followed. */
export function startedOn(url: string, program: string | undefined): boolean {
  try { return program !== undefined && realpathSync(program) === realpathSync(fileURLToPath(url)); } catch { return false; }
}

if (startedOn(import.meta.url, process.argv[1])) void main(process.argv.slice(2), process.env['RUNTIME_DIRECTORY']).then((code) => { process.exit(code); });
