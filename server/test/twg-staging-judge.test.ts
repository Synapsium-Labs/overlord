// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.5): the verdict over each fact on its
// own, where the pinned cases hold one example of each, and what is and is not a report.
import { describe, expect, it } from 'vitest';
import { isTwgStagingReport, readTwgStagingReport, type TwgStagingReport } from '../../shared/twgStaging.js';
import { twgNetworkOf } from '../src/kit/twgNetwork.js';
import { readTwgJudged, readTwgLimited, twgReportIsOurs, twgStagingJudged, twgStagingReasonsOf } from '../src/kit/twgStagingJudge.js';
import { passingReport, STAGING_PINS, STAGING_START } from './twgStagingFixture.js';

const JOB = '1'.repeat(32);
const why = (over: Partial<TwgStagingReport>) => twgStagingReasonsOf(passingReport(JOB, over));

describe('the verdict', () => {
  it('passes the report that meets everything, and not one with any single operation left out, unfit, or answered once and then unfit', () => {
    expect(why({})).toEqual([]);
    const { calls } = passingReport(JOB);
    for (const c of calls) {
      expect(why({ calls: calls.filter((x) => x !== c) }), `${c.op} left out`).toEqual(['call-shape']);
      expect(why({ calls: calls.map((x) => (x === c ? { ...x, fits: false } : x)) }), `${c.op} unfit`).toEqual(['call-shape']);
      expect(why({ calls: [...calls, { ...c, fits: false }] }), `${c.op} unfit the second time`).toEqual(['call-shape']);
    }
  });
  it('needs a page token from one read of each product, whichever read gives it: every other one may be empty', () => {
    const { cursors } = passingReport(JOB);
    const empty = cursors.map((c) => ({ ...c, seen: 0, fitting: 0 }));
    expect(why({ cursors: empty })).toEqual(['cursor-unmeasured']);
    const only = (...ops: string[]) => why({ cursors: empty.map((c) => (ops.includes(c.op) ? { ...c, seen: 1, fitting: 1 } : c)) });
    for (const jira of cursors.filter((c) => c.op.startsWith('jira.'))) {
      expect(only(jira.op), jira.op).toEqual(['cursor-unmeasured']);
      for (const wiki of cursors.filter((c) => c.op.startsWith('confluence.'))) expect(only(jira.op, wiki.op), `${jira.op} and ${wiki.op}`).toEqual([]);
    }
    for (const c of cursors) expect(why({ cursors: cursors.map((x) => (x === c ? { ...x, fitting: 0 } : x)) }), c.op).toEqual(['cursor-unfit']);
  });
  it('fails a file any other user may touch, by any bit, and a host outside the list or one no answer named', () => {
    for (const mode of ['640', '604', '610', '601', '4604', '620']) expect(why({ slot: [{ file: 'config/a', mode, keys: [] }] }), mode).toEqual(['file-readable']);
    for (const mode of ['600', '400', '700']) expect(why({ slot: [{ file: 'config/a', mode, keys: [] }] }), mode).toEqual([]);
    const { trace } = passingReport(JOB);
    for (const h of ['as.atlassian.com', 'atlassian.com', 'api.atlassian.com.example']) expect(why({ trace: { ...trace, hosts: [...trace.hosts, h] } }), h).toEqual(['host-unlisted']);
    expect(why({ trace: { ...trace, unnamed: 1 } })).toEqual(['host-unlisted']);
  });
  it('says what was not measured by a word of its own, and never passes it', () => {
    const { trace, refresh, signIn } = passingReport(JOB);
    for (const state of ['not-started', 'ended-early', 'unreadable'] as const) expect(why({ trace: { ...trace, state } }), state).toEqual(['trace-unmeasured']);
    expect(why({ dropped: null })).toEqual(['drops-unmeasured']);
    expect(why({ dropped: 1 })).toEqual(['dropped']);
    expect(why({ refresh: null })).toEqual(['refresh-unmeasured']);
    expect(why({ refresh: { ...refresh!, copy: { kind: 'unmeasured' } } })).toEqual(['refresh-unmeasured']);
    expect(why({ refresh: { ...refresh!, copy: { kind: 'error', code: null, exit: 1 } } })).toEqual(['refresh-failed']);
    for (const byCommand of [{ kind: 'unmeasured' }, { kind: 'error', code: null, exit: 1 }] as const) expect(why({ refresh: { ...refresh!, byCommand } })).toEqual(['refresh-timer']);
    for (const sites of [0, 2, null]) expect(why({ signIn: { ...signIn, sites } }), String(sites)).toEqual(['site-count']);
  });
});

describe('a report of ours', () => {
  it('names this job and each of the three pins', () => {
    expect(twgReportIsOurs(passingReport(JOB), JOB, STAGING_PINS)).toBe(true);
    for (const over of [{ jobId: '2'.repeat(32) }, { manifest: 'twg-manifest-0' }, { sha256: 'e'.repeat(64) }, { runDigest: 'e'.repeat(64) }]) expect(twgReportIsOurs(passingReport(JOB, over), JOB, STAGING_PINS), JSON.stringify(over)).toBe(false);
  });
  it('is refused for a field too many or too few, a word outside its list, and an entered value anywhere, a key of it among them', () => {
    const r = passingReport(JOB);
    expect(readTwgStagingReport(r, STAGING_START)).toEqual(r);
    const { skills: _gone, ...short } = r;
    for (const bad of [{ ...r, note: 'x' }, short, { ...r, calls: [{ op: 'jira.other', fits: true, exit: 0, code: null, bytes: 1 }] }, { ...r, errors: { missing: { exit: 1, code: 'not found' }, hidden: { exit: 1, code: null } } },
      { ...r, trace: { ...r.trace, state: 'fine' } }, { ...r, slot: [{ file: '../a', mode: '600', keys: [] }] }, { ...r, slot: [{ file: 'a', mode: '600', keys: ['two words'] }] }]) {
      expect(isTwgStagingReport(bad), JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
    for (const said of [`home/${STAGING_START.site}`, 'home/PROJECT-A.Atlassian.net', `home/${STAGING_START.project}`, `home/${STAGING_START.space}.txt`, `home/${STAGING_START.hidden}`]) {
      const echoed = { ...r, slot: [{ file: said, mode: '600', keys: [] }] };
      expect(isTwgStagingReport(echoed), `${said} is of a report's shape`).toBe(true);
      expect(readTwgStagingReport(echoed, STAGING_START), said).toBeNull();
    }
    // a job's id is the server's own, and may hold a short number by chance
    expect(readTwgStagingReport({ ...r, jobId: `${'0'.repeat(22)}4242424242` }, STAGING_START)).not.toBeNull();
  });
  it('is read back from its record, and a record of another shape is none', () => {
    const judged = twgStagingJudged(passingReport(JOB, { dropped: 2 }), 5);
    expect(readTwgJudged(judged)).toEqual({ verdict: 'failed', reasons: ['dropped'], report: judged.report, at: 5 });
    for (const bad of [null, {}, { ...judged, reasons: ['odd'] }, { ...judged, report: {} }, { v: 1, verdict: 'passed', at: 5 }]) expect(readTwgJudged(bad)).toBeNull();
    expect(readTwgLimited({ v: 1, report: judged.report, at: 5 })).toEqual({ report: judged.report, at: 5 });
    expect(readTwgLimited({ v: 1, report: { ...judged.report, x: 1 }, at: 5 })).toBeNull();
  });
});

describe('the network record', () => {
  const pass = { v: 1, manifest: STAGING_PINS.manifest, runDigest: STAGING_PINS.runDigest, verdict: 'passed', at: 5 };
  const record = (over: object = {}) => ({ v: 1, pass: 5, at: 6, hosts: [{ host: 'a.example', answered: true }, { host: 'b.example', answered: true }], ...over });
  it('counts for the pass it was made for alone: one of an older pass, one of no pass and one of another shape are not measured', () => {
    expect(twgNetworkOf(record(), pass)).toEqual({ kind: 'answered' });
    for (const [r, s] of [[record({ pass: 4 }), pass], [record(), { ...pass, verdict: 'failed' }], [record(), undefined], [undefined, pass], [record({ v: 2 }), pass], [record({ hosts: [{ host: 'a' }] }), pass]]) {
      expect(twgNetworkOf(r, s)).toEqual({ kind: 'unmeasured' });
    }
  });
  it('names each host that did not answer', () => {
    expect(twgNetworkOf(record({ hosts: [{ host: 'a.example', answered: true }, { host: 'b.example', answered: false }] }), pass)).toEqual({ kind: 'unreachable', hosts: ['b.example'] });
  });
});
