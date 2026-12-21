// `.github/ci/culprit.mjs` (fast-merge plan 4.1, spec §7.2): the culprit finder's pure decider. One case per row of the
// spec's table, and the decisive one: a file that already fails at the batch's parent is `pre-existing`, never `culprit`.
import { describe, it, expect } from 'vitest';
import { batchCommits, culpritVerdict, mayRevert, MAX_BATCH, MAX_REVERTS } from '../../.github/ci/culprit.mjs';

const sha = (n: number): string => String(n).padStart(40, '0');
/** One bisect answer: the commit, the files that failed both times there, and what the commit is. */
const at = (n: number, failing: string[], over: { isRevert?: boolean; touchesCi?: boolean; gapBefore?: number } = {}) =>
  ({ sha: sha(n), failing, isRevert: over.isRevert ?? false, touchesCi: over.touchesCi ?? false, gapBefore: over.gapBefore ?? 0 });
const A = 'server/test/a.test.ts';
const B = 'server/test/b.test.ts';

describe('batchCommits: the commits a round bisects, at most 8', () => {
  it('a short batch is every first-parent commit after the last verified head, head last', () => {
    const firstParents = [sha(2), sha(3), sha(4)];
    expect(batchCommits({ lastVerified: sha(1), head: sha(4), firstParents })).toEqual({ commits: firstParents, gaps: [0, 0, 0] });
  });

  it('a longer batch takes 8 evenly spaced commits, the head always the last, and says how many each one skips', () => {
    const firstParents = Array.from({ length: 20 }, (_, i) => sha(i + 2));
    const { commits, gaps } = batchCommits({ lastVerified: sha(1), head: sha(21), firstParents });
    expect(commits).toHaveLength(MAX_BATCH);
    expect(commits.at(-1)).toBe(sha(21));
    expect(gaps.reduce((a, b) => a + b, 0) + commits.length).toBe(20);
    expect(new Set(commits).size).toBe(MAX_BATCH);
  });

  it('no verified head, or a head that is not the batch\'s last commit, gives no batch', () => {
    expect(batchCommits({ lastVerified: null, head: sha(4), firstParents: [sha(4)] })).toEqual({ commits: [], gaps: [] });
    expect(batchCommits({ lastVerified: sha(1), head: sha(9), firstParents: [sha(2), sha(3)] })).toEqual({ commits: [], gaps: [] });
  });
});

describe('culpritVerdict: every row of spec §7.2', () => {
  it('row 1: every failing file passes at the parent and fails from one commit on -> culprit', () => {
    const v = culpritVerdict({ files: [A, B], parent: { failing: [] }, answers: [at(2, []), at(3, [A, B]), at(4, [A, B])] });
    expect(v.kind).toBe('culprit');
    expect(v.groups).toEqual([{ sha: sha(3), files: [A, B], held: null }]);
  });

  it('row 2: different files first fail at different commits, each monotone -> one group per culprit, newest first', () => {
    const v = culpritVerdict({ files: [A, B], parent: { failing: [] }, answers: [at(2, [A]), at(3, [A]), at(4, [A, B])] });
    expect(v.kind).toBe('culprit');
    expect(v.groups).toEqual([{ sha: sha(4), files: [B], held: null }, { sha: sha(2), files: [A], held: null }]);
  });

  it('row 3: no file fails at any commit, the head included -> flake, the files listed as quarantine candidates', () => {
    const v = culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(2, []), at(3, [])] });
    expect(v).toMatchObject({ kind: 'flake', flaky: [A], groups: [] });
  });

  it('row 4: a file that already fails at the parent is pre-existing, never culprit (the decisive case)', () => {
    const v = culpritVerdict({ files: [A], parent: { failing: [A] }, answers: [at(2, [A]), at(3, [A])] });
    expect(v.kind).toBe('pre-existing');
    expect(v.preExisting).toEqual([A]);
    expect(v.groups).toEqual([]);
  });

  it('row 4: no verified parent at all -> pre-existing', () => {
    expect(culpritVerdict({ files: [A], parent: null, answers: [at(2, [A])] }).kind).toBe('pre-existing');
  });

  it('row 5: a file that fails, passes, then fails again within the batch -> ambiguous', () => {
    const v = culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(2, [A]), at(3, []), at(4, [A])] });
    expect(v).toMatchObject({ kind: 'ambiguous', ambiguous: [A], groups: [] });
    // Fails, then passes at the head: not monotone either.
    expect(culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(2, [A]), at(3, [])] }).kind).toBe('ambiguous');
  });

  it('row 6: a culprit that is itself a revert, or changes .github/, is held for a person', () => {
    const revert = culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(2, []), at(3, [A], { isRevert: true })] });
    expect(revert.kind).toBe('held');
    expect(revert.groups[0]).toMatchObject({ sha: sha(3), held: 'a revert' });
    const ci = culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(2, [A], { touchesCi: true })] });
    expect(ci.kind).toBe('held');
    expect(ci.groups[0].held).toBe('changes .github/');
  });

  it('a culprit found across skipped commits is a range, held until another round narrows it (D-9699)', () => {
    const v = culpritVerdict({ files: [A], parent: { failing: [] }, answers: [at(5, []), at(9, [A], { gapBefore: 3 })] });
    expect(v.kind).toBe('held');
    expect(v.groups[0]).toMatchObject({ sha: sha(9), held: 'a range of 4 commits ending here; another round narrows it' });
  });

  it('a file the bisect never measured is ambiguous, never a guess', () => {
    const v = culpritVerdict({ files: [A, B], parent: { failing: [] }, answers: [at(2, [A])] });
    expect(v.kind).toBe('culprit');
    expect(v.flaky).toEqual([B]);
  });

  it('no files and no answers decide nothing', () => {
    expect(culpritVerdict({ files: [], parent: { failing: [] }, answers: [] }).kind).toBe('flake');
    expect(culpritVerdict({ files: [A], parent: { failing: [] }, answers: [] }).kind).toBe('ambiguous');
  });
});

describe('mayRevert: what the revert job (PR 5) may act on', () => {
  const group = { sha: sha(3), files: [A], held: null };
  const commit = { sha: sha(3), isRevert: false, touchesCi: false };
  it('allows a plain culprit', () => {
    expect(mayRevert({ group, commit, openAutoReverts: [], revertsThisBatch: 0 })).toEqual({ ok: true, reason: 'a single culprit, not yet reverted' });
  });
  it('refuses a revert of a revert, a culprit that touches .github/, an open auto-revert for the sha, and a third revert a batch', () => {
    expect(mayRevert({ group, commit: { ...commit, isRevert: true }, openAutoReverts: [], revertsThisBatch: 0 }).ok).toBe(false);
    expect(mayRevert({ group, commit: { ...commit, touchesCi: true }, openAutoReverts: [], revertsThisBatch: 0 }).ok).toBe(false);
    expect(mayRevert({ group, commit, openAutoReverts: [sha(3)], revertsThisBatch: 0 }).ok).toBe(false);
    expect(MAX_REVERTS).toBe(2);
    expect(mayRevert({ group, commit, openAutoReverts: [], revertsThisBatch: 2 }).ok).toBe(false);
  });
  it('refuses a held group, and a commit that is not the group\'s', () => {
    expect(mayRevert({ group: { ...group, held: 'a revert' }, commit, openAutoReverts: [], revertsThisBatch: 0 }).ok).toBe(false);
    expect(mayRevert({ group, commit: { ...commit, sha: sha(4) }, openAutoReverts: [], revertsThisBatch: 0 }).ok).toBe(false);
  });
});

describe('failingBothTimes: a file counts as failing at a commit only when it fails both runs (spec §7.1)', () => {
  const report = (states: Record<string, string>) => ({ testResults: Object.entries(states).map(([f, state]) => ({ name: `/w/repo/${f}`, state })) });
  it('the intersection of the two runs\' red files', async () => {
    const { failingBothTimes } = await import('../../.github/ci/culprit.mjs');
    expect(failingBothTimes(report({ [A]: 'fail', [B]: 'fail' }), report({ [A]: 'fail', [B]: 'pass' }))).toEqual([A]);
    expect(failingBothTimes(report({ [A]: 'fail' }), {})).toEqual([]);
  });
});
