// Kit wave 23 PR B, slice 4: one staging report that meets every requirement, for the tests of its judge and of the job that keeps it.
import { TWG_MANIFEST, type TwgOpName } from '../../shared/twgManifest.js';
import type { TwgStagingReport, TwgStagingStart } from '../../shared/twgStaging.js';
import type { TwgStagingPins } from '../src/kit/twgStagingJudge.js';

export const STAGING_START: TwgStagingStart = { run: 'full', site: 'project-a.atlassian.net', project: 'PROJA', space: '4242424242', hidden: 'PROJB-7' };
export const STAGING_PINS: TwgStagingPins = { manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256, runDigest: 'd'.repeat(64) };
const OPS = Object.keys(TWG_MANIFEST.ops) as TwgOpName[];

export function passingReport(jobId: string, over: Partial<TwgStagingReport> = {}): TwgStagingReport {
  const refused = { kind: 'error', code: 'AUTH_INVALID', exit: 77 } as const;
  return {
    v: 1, ...STAGING_PINS, signIn: { completed: true, sites: 1, scopes: 4, processLeft: false },
    slot: [{ file: 'config/auth.conf', mode: '600', keys: ['access_token'] }], calls: OPS.map((op) => ({ op, fits: true, exit: 0, code: null, bytes: 40 })),
    cursors: OPS.filter((op) => TWG_MANIFEST.ops[op].inputs.some((i) => i.name === 'cursor')).map((op) => ({ op, seen: 1, fitting: 1 })),
    errors: { missing: { exit: 1, code: 'NOT_FOUND' }, hidden: { exit: 1, code: 'FORBIDDEN' } },
    refresh: { signedOut: refused, byCommand: { kind: 'changed' }, copy: { kind: 'changed' }, first: refused, copyAfterLogout: refused, firstAfterLogout: refused },
    skills: { files: 3 }, logout: [{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }],
    trace: { state: 'complete', hosts: ['<site>', 'api.atlassian.com', 'auth.atlassian.com', 'teamwork-graph.atlassian.com'], unnamed: 0, outside: 0 },
    jobId, dropped: 0, removed: true, ...over,
  };
}
