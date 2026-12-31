// The staging test of the Atlassian CLI on the Kit page (Kit wave 23 PR B, slice 4; ring L1, context C12): the form's values, every sentence,
// and the readers of the three staging doors' answers (`server/src/kit/twgRoutes.ts`). Pure: no React, no api, no clock. The server decides
// every act and every verdict; these words only say what it answered.
import type { RouteRefusal } from '../../../shared/refusal';
import {
  isTwgStagingReport, TWG_STAGING_END_MAP, TWG_STAGING_REASON_MAP, TWG_STAGING_RUN_MAP, TWG_STAGING_STEP_MAP, type TwgRefreshSeen, type TwgStagingAnswer,
  type TwgStagingEnd, type TwgStagingReason, type TwgStagingReport, type TwgStagingRun, type TwgStagingStart, type TwgStagingStep, type TwgTraceState,
} from '../../../shared/twgStaging';
import { ApiError } from '../lib/apiError';
import { isRecord } from '../lib/wire';
import { TWG_WORDS, twgRefusalText } from './kitTwgWords';
import { bodyWordOf, readKit, type KitRead } from './kitWords';

export const TWG_STAGING_WORDS = {
  title: 'Staging test',
  short: 'on the test box',
  about: 'Runs the pinned Atlassian CLI on the test box, signed in as a test-only account on an Atlassian site with no real data in it. The site needs a Jira project with at least two work items, and a Confluence space with a page that has a child page and a comment. Signing in on this server stays off until a full run passes.',
  runLabel: 'Which run',
  site: 'Site, such as example.atlassian.net',
  project: 'Project key',
  space: 'Space id',
  hidden: 'Key of an item the test account may not see',
  start: 'Start the run',
  starting: 'Starting. The code takes up to a minute.',
  cancel: 'Stop the run',
  open: TWG_WORDS.open,
  codeLabel: 'Your code',
  codeHelp: 'Open the Atlassian page in a browser signed in as the test-only account, type this code there and approve.',
  elsewhere: 'The run waits for its code to be approved. The code is shown only on the page that started it.',
  noAddress: 'The server sent no usable address. Stop the run, then start it again.',
  pollFailed: 'The state of the run could not be read. Trying again.',
  lost: 'This page lost sight of the run, which may still be going on the test box. It keeps asking. Stop the run can still be pressed: it is sent until the test box takes it.',
  stopping: 'The stop was taken. A run that has signed in signs out first.',
  nothingToStop: 'No run is under way.',
  signingOff: "This server's signing is switched off, so the run cannot be asked about, started or stopped. The last step known is shown.",
  grant: "Atlassian may still hold the run's sign-in: open the test account's connected apps and revoke twg if it is listed.",
  stale: 'This run was of another version of the CLI or of its rules, so it no longer counts.',
  unreadableAnswer: TWG_WORDS.unreadableAnswer,
} as const;

const RUN_LABELS: Readonly<Record<TwgStagingRun, string>> = {
  full: 'Full: decides whether this version passes',
  limited: 'Limited: after the organisation is limited to reading. It is kept and never judged',
};
export const TWG_RUN_CHOICES = (Object.keys(TWG_STAGING_RUN_MAP) as TwgStagingRun[]).map((kind) => ({ kind, label: RUN_LABELS[kind] }));

// ─── The form ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const TWG_FORM: TwgStagingStart = { run: 'full', site: '', project: '', space: '', hidden: '' };
/** What is sent: each value without the blanks a paste brings. The server checks their form. */
export const twgStagingBodyOf = (f: TwgStagingStart): TwgStagingStart =>
  ({ run: f.run, site: f.site.trim(), project: f.project.trim(), space: f.space.trim(), hidden: f.hidden.trim() });
export const twgFormFilled = (f: TwgStagingStart): boolean => Object.values(twgStagingBodyOf(f)).every((v) => v !== '');

// ─── The doors' answers ────────────────────────────────────────────────────────────────────────────────────────────────

const wordIn = <K extends string>(map: Readonly<Record<K, true>>, v: unknown): v is K => typeof v === 'string' && Object.hasOwn(map, v);

function jobOf(v: unknown): NonNullable<TwgStagingAnswer['job']> | null {
  if (!isRecord(v) || typeof v['id'] !== 'string' || typeof v['grantMayRemain'] !== 'boolean') return null;
  const { id, run, step, end, grantMayRemain, trouble } = v;
  if (!wordIn(TWG_STAGING_RUN_MAP, run) || !wordIn(TWG_STAGING_STEP_MAP, step) || !(end === null || wordIn(TWG_STAGING_END_MAP, end))) return null;
  return { id, run, step, end, grantMayRemain, ...(typeof trouble === 'string' ? { trouble } : {}) };
}

/** The state door's answer, or null for one this console cannot read: whole or not at all. */
export function twgStagingOf(body: unknown): TwgStagingAnswer | null {
  if (!isRecord(body) || body['ok'] !== true || typeof body['signingOff'] !== 'boolean') return null;
  const job = body['job'] === null ? null : jobOf(body['job']);
  if (job === null && body['job'] !== null) return null;
  const f = body['full'];
  if (f !== null && !(isRecord(f) && (f['verdict'] === 'passed' || f['verdict'] === 'failed') && typeof f['at'] === 'number' && isTwgStagingReport(f['report'])
    && Array.isArray(f['reasons']) && f['reasons'].every((r) => wordIn(TWG_STAGING_REASON_MAP, r)))) return null;
  const l = body['limited'];
  if (l !== null && !(isRecord(l) && typeof l['at'] === 'number' && isTwgStagingReport(l['report']))) return null;
  return {
    ok: true, job, full: f as TwgStagingAnswer['full'], limited: l as TwgStagingAnswer['limited'], signingOff: body['signingOff'],
    ...(body['stale'] === true ? { stale: true } : {}),
  };
}
export const readKitTwgStaging = (status: number, body: unknown): KitRead<TwgStagingAnswer> => readKit(status, body, twgStagingOf);

export const twgStagingLive = (a: TwgStagingAnswer | null): boolean => a !== null && a.job !== null && a.job.end === null;

export const TWG_STAGING_POLL_MS = 3000;
/** The poll's cadence: only while a run is under way. */
export const twgStagingPollMsOf = (live: boolean): number | null => (live ? TWG_STAGING_POLL_MS : null);

export function twgStopSaid(body: unknown): readonly string[] {
  if (!isRecord(body) || body['ok'] !== true || typeof body['cancelled'] !== 'boolean') return [TWG_STAGING_WORDS.unreadableAnswer];
  return [body['cancelled'] ? TWG_STAGING_WORDS.stopping : TWG_STAGING_WORDS.nothingToStop];
}

// ─── Refusals ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a word means for a staging run where the shared sentence would not say it. */
type StagingWord = Extract<RouteRefusal, 'twg-input-refused' | 'twg-busy' | 'fleet-not-ready' | 'box-unsupported' | 'unreachable' | 'timeout' | 'write-failed'>;
const STAGING_WORDS: Readonly<Record<StagingWord, string>> = {
  'twg-input-refused': 'One of the values is not of its form: a site under atlassian.net, a project key, a space id of digits, and an item key such as ABC-1.',
  'twg-busy': 'A run is under way already. Stop it, or wait for its end.',
  'fleet-not-ready': 'The fleet box is not connected, or its agent is too old for this. Update the fleet box, then try again.',
  'box-unsupported': 'The test box is too old for this. Let it take the current release, then press Apply release on the test box card.',
  unreachable: 'The test box could not be reached. If a run had started, it is being stopped.',
  timeout: 'The test box did not answer in time. If a run had started, it is being stopped.',
  'write-failed': 'The server could not write the run down, so nothing was started.',
};
export function twgStagingRefusalText(word: string | null): string {
  const own: Readonly<Record<string, string>> = STAGING_WORDS;
  return word !== null && Object.hasOwn(own, word) ? own[word]! : twgRefusalText(word);
}
/** Why an ask of a run under way brought nothing back. No stop is sent for that, so none is promised: the first two are said without one. */
const LOST_WORDS: Readonly<Record<'unreachable' | 'timeout', string>> = {
  unreachable: 'The test box could not be reached.',
  timeout: 'The test box did not answer in time.',
};
const lostText = (word: string): string => {
  const own: Readonly<Record<string, string>> = LOST_WORDS;
  return `${TWG_STAGING_WORDS.lost} ${Object.hasOwn(own, word) ? own[word]! : twgStagingRefusalText(word)}`;
};
export const twgStagingRefusalOf = (err: unknown): string => twgStagingRefusalText(err instanceof ApiError ? bodyWordOf(err.body) : null);

// ─── The run ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const STEP_WORDS: Readonly<Record<TwgStagingStep, string>> = {
  starting: 'starting',
  'sign-in': 'waiting for the code to be approved',
  reads: 'reading from the site',
  writes: 'writing to the site',
  refresh: 'renewing the sign-in',
  'sign-out': 'signing out',
  ended: 'ended',
};
const END_WORDS: Readonly<Record<TwgStagingEnd, string>> = {
  reported: 'ended with a report',
  failed: 'ended before it had a report',
  cancelled: 'was stopped',
  'timed-out': 'ran out of time',
  'box-restarted': 'was cut off: the test box no longer knows it',
  'report-refused': 'ended with a report that was not accepted, so it does not count',
};
const RUN_NAMES: Readonly<Record<TwgStagingRun, string>> = { full: 'The full run', limited: 'The limited run' };

export interface TwgLine { readonly tone: 'quiet' | 'warn'; readonly text: string }

/** The job in lines: its step or its end, whether a grant may remain, and why the last ask brought nothing back. */
export function twgJobLines(a: TwgStagingAnswer): readonly TwgLine[] {
  const lines: TwgLine[] = [];
  const j = a.job;
  if (j !== null) {
    lines.push(j.end === null ? { tone: 'quiet', text: `${RUN_NAMES[j.run]} is ${STEP_WORDS[j.step]}.` }
      : { tone: j.end === 'reported' ? 'quiet' : 'warn', text: `${RUN_NAMES[j.run]} ${END_WORDS[j.end]}.` });
    if (j.end !== null && j.grantMayRemain) lines.push({ tone: 'warn', text: TWG_STAGING_WORDS.grant });
    // The switch has a line of its own below.
    if (j.trouble !== undefined && !a.signingOff) lines.push({ tone: 'warn', text: lostText(j.trouble) });
  }
  if (a.signingOff) lines.push({ tone: 'warn', text: TWG_STAGING_WORDS.signingOff });
  return lines;
}

// ─── The reports ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const TWG_REASON_WORDS: Readonly<Record<TwgStagingReason, string>> = {
  'sign-in': 'The sign-in did not complete.',
  'site-count': 'The sign-in did not cover exactly one site.',
  'call-shape': 'An operation was not run, or its answer had another form than the one recorded.',
  'cursor-unfit': 'A page token had a form that Overlord does not take.',
  'cursor-unmeasured': 'Jira or Confluence gave no page token, so its form is not known. Add items to the site, then run again.',
  'file-outside': 'The CLI wrote a file outside its own folder.',
  'file-readable': "A file of the sign-in can be read by more than the CLI's own user, or the files could not be listed.",
  'host-unlisted': 'The CLI reached for a host that is not on the list, or for an address with no name.',
  dropped: 'The firewall stopped some of its traffic.',
  'refresh-failed': 'The sign-in could not be renewed.',
  'refresh-timer': 'The sign-in renews only when it is asked to, so a timer has to ask for it.',
  'refresh-unmeasured': 'Whether the sign-in renews was not measured.',
  'trace-unmeasured': 'What the CLI wrote and reached was not recorded to the end.',
  'drops-unmeasured': 'What the firewall stopped was not counted.',
  'not-removed': "The sign-in's files were not removed from the test box.",
};

const TRACE_WORDS: Readonly<Record<TwgTraceState, string>> = {
  complete: 'recorded to the end', 'not-started': 'not recorded', 'ended-early': 'recorded in part', unreadable: 'recorded, and could not be read',
};
const answeredText = (a: { exit: number; code: string | null }): string => (a.code === null ? `exit ${a.exit}` : `${a.code}, exit ${a.exit}`);
const seenText = (s: TwgRefreshSeen): string => (s.kind === 'changed' ? 'renewed' : s.kind === 'unmeasured' ? 'not measured' : answeredText(s));
const countOf = (n: number | null, noun: string): string => `${n ?? 'unknown'} ${noun}${n === 1 ? '' : 's'}`;
const SLOT_NAMES = { first: 'the first sign-in', copy: 'its copy' } as const;

/** Each slot's sign-out answer, or that none was made. */
export function twgSignOutLine(r: Pick<TwgStagingReport, 'logout'>): string {
  if (r.logout.length === 0) return 'Sign-out: none was made.';
  return `Sign-out: ${r.logout.map((l) => `${SLOT_NAMES[l.slot]} ${l.answered ? 'confirmed' : l.exit === null ? 'did not answer' : `not confirmed, exit ${l.exit}`}`).join('; ')}.`;
}

/** What a report measured, one line for each part. */
export function twgReportLines(r: TwgStagingReport): readonly string[] {
  const fit = r.calls.filter((c) => c.fits).length;
  const others = r.calls.filter((c) => !c.fits).map((c) => `${c.op} (${answeredText(c)})`);
  const { signIn: s, refresh: f, readAfterLogout: after } = r;
  return [
    `Sign-in: ${s.completed ? 'completed' : 'not completed'}, ${countOf(s.sites, 'site')}, ${countOf(s.scopes, 'scope')}${s.processLeft ? '; a process was left behind' : ''}.`,
    `Calls: ${fit} of ${r.calls.length} answered in the recorded form${others.length === 0 ? '' : `. Not: ${others.join(', ')}`}.`,
    ...(r.cursors.length === 0 ? [] : [`Page tokens taken: ${r.cursors.map((c) => `${c.op} ${c.fitting} of ${c.seen}`).join(', ')}.`]),
    ...(r.errors === null ? [] : [`An item that does not exist: ${answeredText(r.errors.missing)}. The item the account may not see: ${answeredText(r.errors.hidden)}.`]),
    ...(f === null ? [] : [`Renewal: signed out ${seenText(f.signedOut)}; an ordinary call ${seenText(f.byCommand)}; asked on the copy ${seenText(f.copy)}; asked on the first ${seenText(f.first)}.`,
      `Renewal after the copy signed out: the copy ${seenText(f.copyAfterLogout)}; the first ${seenText(f.firstAfterLogout)}.`]),
    ...(after === undefined ? [] : [`A read after the copy signed out: the copy ${answeredText(after.copy)}; the first ${answeredText(after.first)}.`]),
    // The report has one empty list for both.
    `Files of the sign-in: ${r.slot.length === 0 ? 'none were listed, or the listing failed' :r.slot.map((x) => `${x.file} (${x.mode})`).join(', ')}.`,
    `Hosts contacted or tried: ${r.trace.hosts.length === 0 ? 'none' : r.trace.hosts.join(', ')}; ${r.trace.unnamed} without a name. Files written elsewhere: ${r.trace.outside}. What it did was ${TRACE_WORDS[r.trace.state]}.`,
    `Stopped by the firewall: ${r.dropped ?? 'not counted'}.`,
    ...(r.skills === null ? [] : [`Skill files: ${r.skills.files}.`]),
    twgSignOutLine(r),
    r.removed ? "The sign-in's files were removed." : "The sign-in's files were not removed.",
  ];
}

export interface TwgReportView { readonly run: TwgStagingRun; readonly at: number; readonly head: TwgLine; readonly reasons: readonly string[]; readonly lines: readonly string[] }
/** The last report of each run, the judged one first. */
export function twgReportsOf(a: TwgStagingAnswer): readonly TwgReportView[] {
  const { full, limited } = a;
  return [
    ...(full === null ? [] : [{
      run: 'full' as const, at: full.at, lines: twgReportLines(full.report),
      head: a.stale === true ? { tone: 'warn' as const, text: `Last full run: ${full.verdict}. ${TWG_STAGING_WORDS.stale}` }
        : full.verdict === 'passed' ? { tone: 'quiet' as const, text: 'Last full run: passed.' } : { tone: 'warn' as const, text: 'Last full run: did not pass.' },
      reasons: full.reasons.map((r) => TWG_REASON_WORDS[r]),
    }]),
    ...(limited === null ? [] : [{
      run: 'limited' as const, at: limited.at, head: { tone: 'quiet' as const, text: 'Last limited run: kept, not judged.' }, reasons: [], lines: twgReportLines(limited.report),
    }]),
  ];
}
