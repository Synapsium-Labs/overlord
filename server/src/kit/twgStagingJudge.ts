// L1 policy, context C12 (Kit): what a staging report comes to (Kit wave 23 PR B, slice 4; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.5). Pure: the box says what it measured and never a verdict.
//
// WHAT WAS NOT MEASURED NEVER PASSES: each such fact has a reason of its own, apart from the one it would have had if it had failed.
import { TWG_OPS, type TwgOpName } from '../../../shared/twgManifest.js';
import {
  isTwgStagingReport, TWG_SITE_WORD, TWG_STAGING_HOSTS, TWG_STAGING_REASON_MAP, type TwgStagingJudged, type TwgStagingReason, type TwgStagingRefresh, type TwgStagingReport,
} from '../../../shared/twgStaging.js';

/** The pins a report is held to: a report of any other is not of this server's run. */
export interface TwgStagingPins { readonly manifest: string; readonly sha256: string; readonly runDigest: string }
export const twgReportIsOurs = (r: TwgStagingReport, jobId: string, pins: TwgStagingPins): boolean =>
  r.jobId === jobId && r.manifest === pins.manifest && r.sha256 === pins.sha256 && r.runDigest === pins.runDigest;

/** What the refresh steps say, at most one word. `auth refresh` on the copy comes first: only once it is seen to renew a token does an
 *  ordinary command that left its token as it was mean that a timer is needed. */
function refreshReason(r: TwgStagingRefresh | null): TwgStagingReason | null {
  if (r === null || r.copy.kind === 'unmeasured') return 'refresh-unmeasured';
  if (r.copy.kind === 'error') return 'refresh-failed';
  return r.byCommand.kind === 'changed' ? null : 'refresh-timer';
}

/** Every reason a full report is no pass, in the vocabulary's order. None: it passes. */
export function twgStagingReasonsOf(r: TwgStagingReport): TwgStagingReason[] {
  const answered = (op: TwgOpName): boolean => { const calls = r.calls.filter((c) => c.op === op); return calls.length > 0 && calls.every((c) => c.fits); };
  const tokenFrom = (product: string): boolean => r.cursors.some((c) => c.op.startsWith(product) && c.seen > 0);
  const refresh = refreshReason(r.refresh);
  const stands: Readonly<Record<TwgStagingReason, boolean>> = {
    'sign-in': !r.signIn.completed,
    'site-count': r.signIn.sites !== 1,
    'call-shape': !(Object.keys(TWG_OPS) as TwgOpName[]).every(answered),
    'cursor-unfit': r.cursors.some((c) => c.seen !== c.fitting),
    'cursor-unmeasured': !tokenFrom('jira.') || !tokenFrom('confluence.'),
    'file-outside': r.trace.outside > 0,
    // A list with nothing in it is of a listing that failed or was empty: no file was seen to be the CLI's own.
    'file-readable': r.slot.length === 0 || r.slot.some((f) => (parseInt(f.mode, 8) & 0o077) !== 0),
    'host-unlisted': r.trace.unnamed > 0 || r.trace.hosts.some((h) => h !== TWG_SITE_WORD && !(TWG_STAGING_HOSTS as readonly string[]).includes(h)),
    dropped: r.dropped !== null && r.dropped > 0,
    'refresh-failed': refresh === 'refresh-failed', 'refresh-timer': refresh === 'refresh-timer', 'refresh-unmeasured': refresh === 'refresh-unmeasured',
    'trace-unmeasured': r.trace.state !== 'complete',
    'drops-unmeasured': r.dropped === null,
    'not-removed': !r.removed,
  };
  return (Object.keys(TWG_STAGING_REASON_MAP) as TwgStagingReason[]).filter((k) => stands[k]);
}

/** The `staging` record of a full run: what `twgArm.ts#twgStagingPassed` reads, with the reasons and the report whole. */
export interface TwgStagingVerdictRecord extends TwgStagingJudged { v: 1; manifest: string; runDigest: string }
export function twgStagingJudged(report: TwgStagingReport, at: number): TwgStagingVerdictRecord {
  const reasons = twgStagingReasonsOf(report);
  return { v: 1, manifest: report.manifest, runDigest: report.runDigest, verdict: reasons.length === 0 ? 'passed' : 'failed', reasons, report, at };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A `staging` record's judged report, or null for none, and for an older pass that kept no report. */
export function readTwgJudged(v: unknown): TwgStagingJudged | null {
  if (!isObj(v) || (v['verdict'] !== 'passed' && v['verdict'] !== 'failed') || typeof v['at'] !== 'number' || !isTwgStagingReport(v['report'])) return null;
  const reasons = v['reasons'];
  if (!Array.isArray(reasons) || !reasons.every((x): x is TwgStagingReason => typeof x === 'string' && Object.hasOwn(TWG_STAGING_REASON_MAP, x))) return null;
  return { verdict: v['verdict'], reasons, report: v['report'], at: v['at'] };
}
/** A `staging-limited` record's report, or null. */
export const readTwgLimited = (v: unknown): { report: TwgStagingReport; at: number } | null =>
  isObj(v) && typeof v['at'] === 'number' && isTwgStagingReport(v['report']) ? { report: v['report'], at: v['at'] } : null;
