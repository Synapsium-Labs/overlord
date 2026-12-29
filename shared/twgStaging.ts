// Context C12 Kit, L0 vocabulary (Kit wave 23 PR B, slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5):
// the staging run of the pinned Atlassian CLI on the test box, as the server, the box's service, the unit's program and the Kit page say it.
// Data and pure readers, no import outside `shared/`: the PWA may bundle this file.
//
// WHAT A REPORT MAY HOLD is this file's one rule: words from a fixed list, counts, exit statuses, file modes, and key and host names inside a
// fixed grammar. `readTwgStagingReport` refuses anything else, and any report that repeats a value the operator entered. The box asks it
// before it answers a report and the server asks it before it stores one, so neither trusts the other's reading.
import { isTwgOpName, TWG_INPUT_TYPES, type TwgOpName } from './twgManifest.js';

// ─── The words ─────────────────────────────────────────────────────────────────

/** `full` is judged; `limited` is the operator's second run, whose report is kept and never judged. */
export type TwgStagingRun = 'full' | 'limited';
export const TWG_STAGING_RUN_MAP: Record<TwgStagingRun, true> = { full: true, limited: true };

export type TwgStagingStep = 'starting' | 'sign-in' | 'reads' | 'writes' | 'refresh' | 'sign-out' | 'ended';
export const TWG_STAGING_STEP_MAP: Record<TwgStagingStep, true> = {
  starting: true, 'sign-in': true, reads: true, writes: true, refresh: true, 'sign-out': true, ended: true,
};

/** How a job ended. `box-restarted` is the server's word for a job the box no longer knows, and `report-refused` either side's for a report
 *  its reader refuses. */
export type TwgStagingEnd = 'reported' | 'failed' | 'cancelled' | 'timed-out' | 'box-restarted' | 'report-refused';
export const TWG_STAGING_END_MAP: Record<TwgStagingEnd, true> = {
  reported: true, failed: true, cancelled: true, 'timed-out': true, 'box-restarted': true, 'report-refused': true,
};

export type TwgStagingAct = 'start' | 'ask' | 'cancel';
export const TWG_STAGING_ACT_MAP: Record<TwgStagingAct, true> = { start: true, ask: true, cancel: true };

/** Why a full report is no pass, one word for each requirement of the spec's section 5.5. */
export type TwgStagingReason =
  | 'sign-in' | 'site-count' | 'call-shape' | 'cursor-unfit' | 'cursor-unmeasured' | 'file-outside' | 'file-readable' | 'host-unlisted' | 'dropped'
  | 'refresh-failed' | 'refresh-timer' | 'refresh-unmeasured' | 'trace-unmeasured' | 'drops-unmeasured' | 'not-removed';
export const TWG_STAGING_REASON_MAP: Record<TwgStagingReason, true> = {
  'sign-in': true, 'site-count': true, 'call-shape': true, 'cursor-unfit': true, 'cursor-unmeasured': true, 'file-outside': true, 'file-readable': true,
  'host-unlisted': true, dropped: true, 'refresh-failed': true, 'refresh-timer': true, 'refresh-unmeasured': true, 'trace-unmeasured': true,
  'drops-unmeasured': true, 'not-removed': true,
};

/** How a trace reads. Only `complete` covers every process of the run to its end. */
export type TwgTraceState = 'complete' | 'not-started' | 'ended-early' | 'unreadable';
export const TWG_TRACE_STATE_MAP: Record<TwgTraceState, true> = { complete: true, 'not-started': true, 'ended-early': true, unreadable: true };

/** How a site is written wherever a run names one, and a profile's name in a file's. */
export const TWG_SITE_WORD = '<site>';
export const TWG_PROFILE_WORD = '<profile>';
/** A key name outside the grammar. The name itself stays in the unit. */
export const TWG_OTHER_WORD = '<other>';

/** The hosts a run may reach beside the operator's own site: the firewall's fixed rows for the unit, and the ones the server's own network is
 *  checked for. */
export const TWG_STAGING_HOSTS = ['api.atlassian.com', 'auth.atlassian.com', 'teamwork-graph.atlassian.com'] as const;

// ─── The shapes ─────────────────────────────────────────────────────────────────

/** What the operator enters. `hidden` is the key of a work item the scratch account may not see. */
export interface TwgStagingStart { run: TwgStagingRun; site: string; project: string; space: string; hidden: string }

/** What is signed: the server serialises it once and that text travels, so neither side encodes it again. `key` names the key that signs, as
 *  the SHA-256 of its public half (SPKI, DER) in hex: a box holding another one says so, and a bad signature of its own is refused. */
export interface TwgStagingSigned {
  act: TwgStagingAct; key: string; jobId: string; value: string; expiresAt: number; manifest: string; start: TwgStagingStart | null;
}
/** The signature covers this tag, one LF, then the text. */
export const TWG_STAGING_DOMAIN = 'ccrc/twg-staging-frame/v1';
/** How long a one-time value works, by the box's own clock. */
export const TWG_VALUE_MS = 30_000;
/** How long the box holds a start's answer back for the device prompt: the sign-in's own 15 seconds, and the unit's first steps before it
 *  (the site's host is looked up and opened, the CLI is checked and run once). CHOSEN, not measured. */
export const TWG_START_WAIT_MS = 60_000;

export interface TwgStagingPrompt { url: string; code: string; expiresAt: number }

/** The step and the prompt as the unit's program shows them to the box's service, in its runtime directory. */
export interface TwgStagingShown { step: TwgStagingStep; prompt: TwgStagingPrompt | null }

export type TwgRefreshSeen = { kind: 'changed' } | { kind: 'error'; code: string | null; exit: number } | { kind: 'unmeasured' };
export interface TwgStagingRefresh {
  signedOut: TwgRefreshSeen; byCommand: TwgRefreshSeen; copy: TwgRefreshSeen; first: TwgRefreshSeen;
  copyAfterLogout: TwgRefreshSeen; firstAfterLogout: TwgRefreshSeen;
}
export interface TwgStagingAnswered { exit: number; code: string | null }
export interface TwgStagingTrace { state: TwgTraceState; hosts: string[]; unnamed: number; outside: number }

/** What the unit leaves on its standard output. */
export interface TwgStagingUnitReport {
  v: 1; manifest: string; sha256: string; runDigest: string;
  signIn: { completed: boolean; sites: number | null; scopes: number | null; processLeft: boolean };
  slot: { file: string; mode: string; keys: string[] }[];
  calls: { op: TwgOpName; fits: boolean; exit: number; code: string | null; bytes: number }[];
  cursors: { op: TwgOpName; seen: number; fitting: number }[];
  errors: { missing: TwgStagingAnswered; hidden: TwgStagingAnswered } | null;
  refresh: TwgStagingRefresh | null;
  skills: { files: number } | null;
  logout: { slot: 'first' | 'copy'; answered: boolean; exit: number | null }[];
  trace: TwgStagingTrace;
  /** What a read answered on each slot once the copy had signed out: how an ended sign-in reads to a session. Absent when none was made. */
  readAfterLogout?: { copy: TwgStagingAnswered; first: TwgStagingAnswered };
}
/** The unit's report with what only the box's service knows: the job, the firewall's count and whether the sign-in's files are gone. */
export interface TwgStagingReport extends TwgStagingUnitReport { jobId: string; dropped: number | null; removed: boolean }

/** A report the server judged. */
export interface TwgStagingJudged { verdict: 'passed' | 'failed'; reasons: TwgStagingReason[]; report: TwgStagingReport; at: number }

/** What the start door answers, once, to its caller alone. */
export interface TwgStagingStarted { ok: true; job: string; url: string; code: string; expiresAt: number }
/** What the state door answers; never the address or the code. `grantMayRemain`: no report says that every slot signed out. `trouble`: why the
 *  last ask of a run under way brought nothing back, as a refusal word. `stale`: the last full report is of another version or of other run
 *  rules, so it no longer counts. */
export interface TwgStagingAnswer {
  ok: true;
  job: { id: string; run: TwgStagingRun; step: TwgStagingStep; end: TwgStagingEnd | null; grantMayRemain: boolean; trouble?: string } | null;
  full: TwgStagingJudged | null; limited: { report: TwgStagingReport; at: number } | null; signingOff: boolean; stale?: true;
}

// ─── The box's frames ───────────────────────────────────────────────────────────

/** A connection asks for the value its one signed frame must name. */
export interface TwgValueAskFrame { t: 'twg.value-ask' }
export interface TwgValueFrame { t: 'twg.value'; value: string; expiresAt: number }
/** The signed text and its signature, neither read before the signature is checked. */
export interface TwgStagingFrame { t: 'twg.staging'; signed: string; signature: string }
/** `known` false: the box does not know the job. `prompt` is answered to the start alone, once. `report` is carried unread: whoever takes it
 *  reads it with `readTwgStagingReport`, so a report that reader refuses is told apart from a frame that is none. */
export interface TwgStagingStateFrame {
  t: 'twg.state'; jobId: string; refusal: string | null; known: boolean; step: TwgStagingStep | null;
  prompt: TwgStagingPrompt | null; end: TwgStagingEnd | null; report: unknown;
}

/** The most characters of a signed text, and of a report as JSON. CHOSEN, not measured: a full report is about 4 KiB. */
export const TWG_SIGNED_MAX = 4096;
export const TWG_REPORT_MAX = 128 * 1024;

// ─── The readers ────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** An object with exactly these keys. */
const only = (v: unknown, keys: readonly string[]): v is Obj =>
  isObj(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
/** The fields of the three shapes that carry a moment, each held to its type: one more or one less there does not compile. */
const SIGNED_FIELDS: Readonly<Record<keyof TwgStagingSigned, true>> = { act: true, key: true, jobId: true, value: true, expiresAt: true, manifest: true, start: true };
const PROMPT_FIELDS: Readonly<Record<keyof TwgStagingPrompt, true>> = { url: true, code: true, expiresAt: true };
const VALUE_FIELDS: Readonly<Record<keyof TwgValueFrame, true>> = { t: true, value: true, expiresAt: true };
const word = <K extends string>(map: Record<K, true>, v: unknown): v is K => typeof v === 'string' && Object.prototype.hasOwnProperty.call(map, v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const exitOf = (v: unknown): v is number => count(v) && v <= 255;
const jobId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const hash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const manifestId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);

/** A scratch site: one name under `atlassian.net`, in lower case, with nothing round it. The one spelling of that form in TypeScript; the
 *  root helper that opens its host checks it again (`deploy/testbox/bin/twg-staging-net`). */
export const isTwgSite = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net$/.test(v);

/** The operator's five values, or null when one of them is not of its form. */
export function readTwgStagingStart(v: unknown): TwgStagingStart | null {
  if (!only(v, ['run', 'site', 'project', 'space', 'hidden'])) return null;
  const { run, site, project, space, hidden } = v;
  if (!word(TWG_STAGING_RUN_MAP, run) || !isTwgSite(site)) return null;
  if (typeof project !== 'string' || !TWG_INPUT_TYPES['project-key'].re.test(project)) return null;
  if (typeof space !== 'string' || !TWG_INPUT_TYPES['space-id'].re.test(space)) return null;
  if (typeof hidden !== 'string' || !TWG_INPUT_TYPES['issue-key'].re.test(hidden)) return null;
  return { run, site, project, space, hidden };
}

/** The five values as the box's service hands them to the unit, one `name<TAB>value` line each. No form above holds a tab or a line end, and
 *  a name given twice is refused, so no line ever takes another's place. */
export const twgStagingInputText = ({ run, site, project, space, hidden }: TwgStagingStart): string =>
  Object.entries({ run, site, project, space, hidden }).map(([k, v]) => `${k}\t${v}\n`).join('');
export function readTwgStagingInput(text: string): TwgStagingStart | null {
  const lines = text.split('\n').filter((l) => l !== '').map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)] as const);
  const values = Object.fromEntries(lines);
  return Object.keys(values).length === lines.length ? readTwgStagingStart(values) : null;
}

/** The text a signature covers, read only once it held. A start carries its values and no other act does; whether they are of their form is
 *  the desk's to say, with a word of its own. */
export function readTwgStagingSigned(text: string): (Omit<TwgStagingSigned, 'start'> & { start: unknown }) | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!only(v, Object.keys(SIGNED_FIELDS))) return null;
  const { act, key, jobId: id, value, expiresAt, manifest, start } = v;
  if (!word(TWG_STAGING_ACT_MAP, act) || !hash(key) || !jobId(id) || typeof value !== 'string' || !count(expiresAt) || !manifestId(manifest)) return null;
  if ((act === 'start') !== (start !== null)) return null;
  return { act, key, jobId: id, value, expiresAt, manifest, start };
}

const PROMPT_CODE = /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/;
/** The device prompt: Atlassian's own activation page with that code and nothing else, so no other address reaches the operator. */
export function readTwgStagingPrompt(v: unknown): TwgStagingPrompt | null {
  if (!only(v, Object.keys(PROMPT_FIELDS))) return null;
  const { url, code, expiresAt } = v;
  if (typeof code !== 'string' || !PROMPT_CODE.test(code) || !count(expiresAt) || typeof url !== 'string') return null;
  const at = /^https:\/\/auth\.atlassian\.com\/oauth\/activate\?user_code=([A-Z0-9-]{8,9})$/.exec(url)?.[1];
  return at !== undefined && at.replace('-', '') === code.replace('-', '') ? { url, code, expiresAt } : null;
}

/** The program's own file, or null for any other content (it is written whole, so a half one is a fault). */
export function readTwgStagingShown(v: unknown): TwgStagingShown | null {
  if (!only(v, ['step', 'prompt']) || !word(TWG_STAGING_STEP_MAP, v['step'])) return null;
  const prompt = v['prompt'] === null ? null : readTwgStagingPrompt(v['prompt']);
  return prompt === null && v['prompt'] !== null ? null : { step: v['step'], prompt };
}

const VALUE = /^[A-Za-z0-9_-]{43}$/;
export function readTwgValueFrame(v: unknown): TwgValueFrame | null {
  if (!only(v, Object.keys(VALUE_FIELDS)) || v['t'] !== 'twg.value') return null;
  const { value, expiresAt } = v;
  return typeof value === 'string' && VALUE.test(value) && count(expiresAt) ? { t: 'twg.value', value, expiresAt } : null;
}

/** Whether both texts may travel: a signature may be empty, since what is wrong with one is the desk's to answer. */
export const isTwgSignedPair = (signed: unknown, signature: unknown): boolean =>
  typeof signed === 'string' && signed.length > 0 && signed.length <= TWG_SIGNED_MAX && typeof signature === 'string' && /^[A-Za-z0-9+/=]{0,128}$/.test(signature);
export function readTwgStagingFrame(v: unknown): TwgStagingFrame | null {
  if (!only(v, ['t', 'signed', 'signature']) || v['t'] !== 'twg.staging' || !isTwgSignedPair(v['signed'], v['signature'])) return null;
  return { t: 'twg.staging', signed: v['signed'] as string, signature: v['signature'] as string };
}

export function readTwgStagingState(v: unknown): TwgStagingStateFrame | null {
  if (!only(v, ['t', 'jobId', 'refusal', 'known', 'step', 'prompt', 'end', 'report']) || v['t'] !== 'twg.state') return null;
  const { jobId: id, refusal, known, step, end, report } = v;
  // A refused frame may name no job: its text was not read.
  if (!(jobId(id) || (id === '' && refusal !== null)) || typeof known !== 'boolean') return null;
  if (refusal !== null && (typeof refusal !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(refusal))) return null;
  if (step !== null && !word(TWG_STAGING_STEP_MAP, step)) return null;
  if (end !== null && !word(TWG_STAGING_END_MAP, end)) return null;
  const prompt = v['prompt'] === null ? null : readTwgStagingPrompt(v['prompt']);
  if (prompt === null && v['prompt'] !== null) return null;
  return { t: 'twg.state', jobId: id as string, refusal, known, step, prompt, end, report };
}

// ─── The report ─────────────────────────────────────────────────────────────────

const LIST_MAX = 256;
const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const codeOf = (v: unknown): v is string | null => v === null || (typeof v === 'string' && CODE.test(v));
/** A service's error code as a report may carry it, or null for one outside the grammar. */
export const twgReportCode = (v: unknown): string | null => (typeof v === 'string' && CODE.test(v) ? v : null);
/** A file's name inside a slot, with `<site>` and `<profile>` in it. No `..` and no absolute path. */
const FILE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._@+<>/-]{1,255}$/;
export const isTwgReportFile = (v: unknown): v is string => typeof v === 'string' && FILE.test(v);
const KEY = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
export const isTwgReportKey = (v: unknown): v is string => typeof v === 'string' && (KEY.test(v) || v === TWG_OTHER_WORD || v === TWG_SITE_WORD || v === TWG_PROFILE_WORD);
/** A host's name, or `<site>`. */
export const isTwgReportHost = (v: unknown): v is string =>
  v === TWG_SITE_WORD || (typeof v === 'string' && v.length <= 253 && /^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/.test(v));

const listOf = (v: unknown, each: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length <= LIST_MAX && v.every(each);
const answered = (v: unknown): boolean => only(v, ['exit', 'code']) && exitOf(v['exit']) && codeOf(v['code']);
const seen = (v: unknown): boolean =>
  (only(v, ['kind']) && (v['kind'] === 'changed' || v['kind'] === 'unmeasured'))
  || (only(v, ['kind', 'code', 'exit']) && v['kind'] === 'error' && codeOf(v['code']) && exitOf(v['exit']));

const REFRESH_STEPS: Record<keyof TwgStagingRefresh, true> = { signedOut: true, byCommand: true, copy: true, first: true, copyAfterLogout: true, firstAfterLogout: true };

/** One check for each field, so a field added to the report without one is a compile error. */
const UNIT_FIELDS: { readonly [K in keyof TwgStagingUnitReport]-?: (v: unknown) => boolean } = {
  v: (v) => v === 1,
  manifest: manifestId,
  sha256: hash,
  runDigest: hash,
  signIn: (v) => only(v, ['completed', 'sites', 'scopes', 'processLeft']) && typeof v['completed'] === 'boolean' && typeof v['processLeft'] === 'boolean'
    && (v['sites'] === null || count(v['sites'])) && (v['scopes'] === null || count(v['scopes'])),
  slot: (v) => listOf(v, (f) => only(f, ['file', 'mode', 'keys']) && isTwgReportFile(f['file']) && typeof f['mode'] === 'string' && /^[0-7]{3,4}$/.test(f['mode'])
    && listOf(f['keys'], isTwgReportKey)),
  calls: (v) => listOf(v, (c) => only(c, ['op', 'fits', 'exit', 'code', 'bytes']) && isTwgOpName(c['op']) && typeof c['fits'] === 'boolean' && exitOf(c['exit'])
    && codeOf(c['code']) && count(c['bytes'])),
  cursors: (v) => listOf(v, (c) => only(c, ['op', 'seen', 'fitting']) && isTwgOpName(c['op']) && count(c['seen']) && count(c['fitting'])),
  errors: (v) => v === null || (only(v, ['missing', 'hidden']) && answered(v['missing']) && answered(v['hidden'])),
  refresh: (v) => v === null || (only(v, Object.keys(REFRESH_STEPS)) && Object.values(v).every(seen)),
  skills: (v) => v === null || (only(v, ['files']) && count(v['files'])),
  logout: (v) => listOf(v, (l) => only(l, ['slot', 'answered', 'exit']) && (l['slot'] === 'first' || l['slot'] === 'copy') && typeof l['answered'] === 'boolean'
    && (l['exit'] === null || exitOf(l['exit']))),
  trace: (v) => only(v, ['state', 'hosts', 'unnamed', 'outside']) && word(TWG_TRACE_STATE_MAP, v['state']) && listOf(v['hosts'], isTwgReportHost)
    && count(v['unnamed']) && count(v['outside']),
  readAfterLogout: (v) => only(v, ['copy', 'first']) && answered(v['copy']) && answered(v['first']),
};
/** The one field a report may leave out. */
const OPTIONAL: keyof TwgStagingUnitReport = 'readAfterLogout';
const BOX_FIELDS: { readonly [K in Exclude<keyof TwgStagingReport, keyof TwgStagingUnitReport>]: (v: unknown) => boolean } = {
  jobId, dropped: (v) => v === null || count(v), removed: (v) => typeof v === 'boolean',
};

/** The four entered values, without the run's own word. */
export type TwgStagingEntered = Pick<TwgStagingStart, 'site' | 'project' | 'space' | 'hidden'>;

/** Whether a report repeats one of the four values anywhere but in the job's id, which the server made and which could hold a short number by
 *  chance. A site counts in any letter case and inside a longer word. The other three count as whole words, as they were entered: a short key
 *  is part of many words this vocabulary itself uses. A number is a count of this file's own, never an echo. */
export function twgHoldsEntered(report: unknown, entered: TwgStagingEntered): boolean {
  const site = entered.site.toLowerCase();
  const words = [entered.project, entered.space, entered.hidden].map((w) => new RegExp(`(?<![A-Za-z0-9])${w.replace(/[^A-Za-z0-9]/g, '\\$&')}(?![A-Za-z0-9])`));
  const holds = (s: string): boolean => s.toLowerCase().includes(site) || words.some((w) => w.test(s));
  const look = (v: unknown): boolean => {
    if (typeof v === 'string') return holds(v);
    if (Array.isArray(v)) return v.some(look);
    return isObj(v) && Object.entries(v).some(([k, x]) => holds(k) || look(x));
  };
  if (!isObj(report)) return look(report);
  const { jobId: _made, ...rest } = report;
  return look(rest);
}

const fieldsHold = (v: unknown, fields: Readonly<Record<string, (x: unknown) => boolean>>): boolean =>
  isObj(v) && only(v, Object.keys(fields).filter((k) => k !== OPTIONAL || Object.hasOwn(v, k))) && Object.entries(v).every(([k, x]) => fields[k]!(x));

/** The unit's report as the box's service takes it, or null. */
export function readTwgStagingUnitReport(v: unknown, entered: TwgStagingEntered): TwgStagingUnitReport | null {
  return fieldsHold(v, UNIT_FIELDS) && !twgHoldsEntered(v, entered) ? (v as TwgStagingUnitReport) : null;
}
/** Whether a value has a report's shape: what a kept record is held to, whose entered values are no longer at hand. */
export const isTwgStagingReport = (v: unknown): v is TwgStagingReport => fieldsHold(v, { ...UNIT_FIELDS, ...BOX_FIELDS });
/** The box's report as the server takes it, or null. */
export function readTwgStagingReport(v: unknown, entered: TwgStagingEntered): TwgStagingReport | null {
  return isTwgStagingReport(v) && !twgHoldsEntered(v, entered) ? v : null;
}

/** Whether the grant may still stand at Atlassian: no report, or one in which a slot that signed in did not sign out. */
export function twgGrantMayRemain(report: Pick<TwgStagingReport, 'signIn' | 'logout'> | null): boolean {
  if (report === null) return true;
  if (report.logout.length === 0) return report.signIn.completed;
  return report.logout.some((l) => !l.answered);
}
