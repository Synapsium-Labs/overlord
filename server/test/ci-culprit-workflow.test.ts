// `.github/workflows/culprit.yml` (fast-merge plan 4.2, spec §7.1): the culprit finder runs main's own definition on a
// completed ci run, reads only, holds no secret, and triages only a push on main of this repository. Report only: no
// job may write (PR 5's revert job is the one that will, behind AUTO_REVERT and its own pins).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WF = readFileSync(path.join(REPO, '.github', 'workflows', 'culprit.yml'), 'utf8');

/** Each top-level job's block, by id. */
function jobBlocks(yml: string): Map<string, string> {
  const body = yml.slice(yml.indexOf('\njobs:\n') + 7);
  const out = new Map<string, string>();
  for (const part of body.split(/\n(?= {2}[a-z][\w-]*:\n)/)) {
    const m = /^ {2}([a-z][\w-]*):\n/.exec(part.startsWith('  ') ? part : `  ${part}`);
    if (m) out.set(m[1], part);
  }
  return out;
}
const jobs = jobBlocks(WF);

describe('culprit.yml (fast-merge plan 4.2)', () => {
  it('triggers only on a completed ci run', () => {
    const on = /^on:\n((?: {2}.*\n|\n)*)/m.exec(WF)?.[1] ?? '';
    expect(on).toBe('  workflow_run:\n    workflows: [ci]\n    types: [completed]\n\n');
  });

  it('reads only: contents: read at the top, no job asks for any write, and nothing names a secret', () => {
    expect(WF).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(WF).not.toMatch(/:\s*write\b/);
    expect(WF).not.toMatch(/secrets\./);
    expect([...jobs.keys()]).toEqual(['triage', 'bisect', 'decide']);
  });

  it('every job has a timeout of at most 60 minutes', () => {
    for (const [id, block] of jobs) {
      const m = /^ {4}timeout-minutes: (\d+)$/m.exec(block);
      expect(m, id).not.toBeNull();
      expect(Number(m![1]), id).toBeLessThanOrEqual(60);
    }
  });

  it("triage's guard: a push, on main, of this repository (base and head), that ended red", () => {
    const cond = /^ {4}if: (.*)$/m.exec(jobs.get('triage') ?? '')?.[1] ?? '';
    for (const part of [
      "github.event.workflow_run.event == 'push'",
      "github.event.workflow_run.head_branch == 'main'",
      'github.event.workflow_run.repository.id == github.repository_id',
      'github.event.workflow_run.head_repository.id == github.repository_id',
      "github.event.workflow_run.conclusion == 'failure'",
    ]) expect(cond, part).toContain(part);
    expect(cond).not.toContain('||');
  });

  it("triage reads the verify job's conclusion and the verified head before it batches", () => {
    const t = jobs.get('triage') ?? '';
    expect(t).toContain('node .github/ci/culprit.mjs verify-failed');
    expect(t).toContain('main-artifact.mjs verified --repo "$REPO" --repo-id "$REPO_ID" --sha "$HEAD_SHA"');
    expect(t).toContain('main-artifact.mjs last-verified --repo "$REPO" --repo-id "$REPO_ID" --head "$HEAD_SHA"');
    expect(t.indexOf('verify-failed')).toBeLessThan(t.indexOf('culprit.mjs batch'));
  });

  it("bisect runs the commit's tests but main's deciders, and only contents: read", () => {
    const b = jobs.get('bisect') ?? '';
    expect(b).toMatch(/ref: \$\{\{ matrix\.sha \}\}\n {10}path: tree/);
    expect(b).toMatch(/ref: \$\{\{ github\.sha \}\}\n {10}sparse-checkout: \.github\/ci/);
    // Main's deciders are checked out first, at the root; the tree under test only ever in `tree`.
    expect(b.indexOf('sparse-checkout: .github/ci')).toBeLessThan(b.indexOf('path: tree'));
    expect(b).toContain('working-directory: tree/server');
    expect(b).toContain('node .github/ci/culprit.mjs answer');
    expect(b).toMatch(/^ {4}permissions:\n {6}contents: read\n {4}strategy:/m);
  });
});
