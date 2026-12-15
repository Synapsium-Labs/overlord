// server/test/overlord-start-instruction-excludes.test.ts
//
// The Overlord's start loads ONE instruction file, the workspace's own CLAUDE.md (the constitution), and no file of a
// directory above the workspace (#4932). The profile keeps its own `--setting-sources project`, which drops the user source but
// not Claude Code's walk up the workspace's ancestors, so the account-level file in `<home>/.claude/` arrived as an ancestor
// project file with the file it imports, and every start failed the sandbox check's `instructions` and `workspace`.
//
// The fix is Claude Code's `claudeMdExcludes` setting in the surfaced row's `surfaceSettings`, which ccd merges into the one
// `--settings` of every surfaced start (`_profile_spawn_compose`'s row program). This suite pins the property, not the mechanism:
// over a fixture tree, the ancestor walk as measured in Claude Code's source (the task note names the build and what it showed)
// loads the constitution and nothing else. Two halves of the property have two owners:
// - an ancestor's `.claude/CLAUDE.md`, the files it imports and an ancestor's `.claude/rules/` files: these patterns;
// - an ancestor's plain `CLAUDE.md` or `CLAUDE.local.md`: ccd refuses the surfaced spawn when one stands above the workspace
//   (`ccd-launch-surface.test.ts`, "a CLAUDE.md in a directory above the workspace"). No workspace-independent pattern can take
//   a plain `CLAUDE.md` without the workspace's own, and this suite holds that no pattern tries.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { launchRowOf } from '../src/continuity/launchProfile.js';
import * as sandbox from '../src/continuity/sandboxCheck.js';
import { FIXTURE_OWN_LISTS, heldReport } from './sim/sandboxSets.js';

/** The list the composed row carries, as ccd merges it into the start's `--settings`. */
const excludesOfRow = (): readonly string[] => {
  const s = (launchRowOf('overlord') as { surfaceSettings: Record<string, unknown> }).surfaceSettings;
  const v = s['claudeMdExcludes'];
  return Array.isArray(v) ? v as string[] : [];
};

/** The one pattern shape this model reads, as picomatch reads it with `{ dot: true }` against an absolute path: `**\/` then
 *  segments, each a literal that may end in `*` (any characters but `/`), then optionally `/**` (one or more segments below).
 *  So `**\/a*\/b` matches a path whose last two segments are a segment starting `a` and `b`. Any other shape throws, so the
 *  model never guesses what a glob means. */
const SHAPE = /^\*\*\/((?:[A-Za-z0-9._-]+\*?)(?:\/[A-Za-z0-9._-]+\*?)*)(\/\*\*)?$/;
function matches(pattern: string, abs: string): boolean {
  const m = SHAPE.exec(pattern);
  if (m === null) throw new Error(`the model does not read the pattern ${pattern}`);
  const segs = m[1]!.split('/').map((s) => s.endsWith('*') ? `${s.slice(0, -1).replace(/[.\\]/g, '\\$&')}[^/]*` : s.replace(/[.\\]/g, '\\$&'));
  return new RegExp(`/${segs.join('/')}${m[2] === undefined ? '$' : '/.+$'}`).test(abs);
}

/** A fixture tree: each instruction file and the files it imports with `@`. The stand-ins name no real home or root. */
const HOME = '/<home>';
const ROOT = `${HOME}/<projects-root>`;
const WS = `${ROOT}/project-a/overlord-a1b2c3d4`;
const CONSTITUTION = `${WS}/CLAUDE.md`;
type Tree = Readonly<Record<string, readonly string[]>>;
/** An account's own config directory, `<home>/.claude<suffix>`: the user source reads its `CLAUDE.md` and `rules/`. The
 *  profile's `--setting-sources project` drops that source today; the list keeps them out if it ever stops. */
const LANE = `${HOME}/.claude-lane-a`;
const TREE: Tree = {
  [`${LANE}/CLAUDE.md`]: [`${LANE}/house-rules.md`],
  [`${LANE}/house-rules.md`]: [],
  [`${LANE}/rules/style.md`]: [],
  [`${HOME}/.claude/CLAUDE.md`]: [`${HOME}/.claude/policy.md`],
  [`${HOME}/.claude/policy.md`]: [],
  [`${HOME}/.claude/rules/house.md`]: [],
  [`${ROOT}/.claude/CLAUDE.md`]: [`${ROOT}/notes/shared.md`],
  [`${ROOT}/notes/shared.md`]: [],
  [`${ROOT}/project-a/.claude/rules/nested/deep.md`]: [],
  [CONSTITUTION]: [],
};

/** Every directory from the root down to the workspace, the workspace included. */
const dirsDownTo = (ws: string): string[] => {
  const out: string[] = [];
  for (let d = ws; d !== '/' && d !== ''; d = path.posix.dirname(d)) out.unshift(d);
  return out;
};

/** The project files Claude Code's walk reads in one directory (measured: `CLAUDE.md`, `.claude/CLAUDE.md` and the files under
 *  `.claude/rules/`; `CLAUDE.local.md` only with the local source on, which this profile does not pass). */
const projectFilesIn = (tree: Tree, dir: string): string[] => Object.keys(tree).filter((f) =>
  f === `${dir}/CLAUDE.md` || f === `${dir}/.claude/CLAUDE.md` || f.startsWith(`${dir}/.claude/rules/`));

/** The files the user source reads from an account's config directory (measured: its `CLAUDE.md` and the files under `rules/`). */
const userFilesIn = (tree: Tree, configDir: string): string[] => Object.keys(tree).filter((f) =>
  f === `${configDir}/CLAUDE.md` || f.startsWith(`${configDir}/rules/`));

/** What the start loads: the account's user files as if the user source were on (the strict case), then the walk's files, and
 *  from each the files it imports; a file is skipped when it, or any file in the chain that imported it, matches a pattern
 *  (measured: an excluded file's imports go with it). */
function loads(tree: Tree, ws: string, patterns: readonly string[]): string[] {
  const excluded = (f: string): boolean => patterns.some((p) => matches(p, f));
  const out: string[] = [];
  const visit = (f: string): void => {
    if (excluded(f) || out.includes(f)) return;
    out.push(f);
    for (const child of tree[f] ?? []) visit(child);
  };
  for (const f of userFilesIn(tree, LANE)) visit(f);
  for (const d of dirsDownTo(ws)) for (const f of projectFilesIn(tree, d)) visit(f);
  return out;
}

describe('the Overlord\'s start loads the constitution alone (#4932)', () => {
  it('the walk over the fixture tree loads the workspace\'s CLAUDE.md and no ancestor file, nor anything one imports', () => {
    expect(loads(TREE, WS, excludesOfRow())).toStrictEqual([CONSTITUTION]);
  });

  it('without the list, the same walk loads the ancestors\' files and their imports: the fixture is one the list must work on', () => {
    expect(loads(TREE, WS, [])).toStrictEqual([
      `${LANE}/CLAUDE.md`, `${LANE}/house-rules.md`, `${LANE}/rules/style.md`,
      `${HOME}/.claude/CLAUDE.md`, `${HOME}/.claude/policy.md`, `${HOME}/.claude/rules/house.md`,
      `${ROOT}/.claude/CLAUDE.md`, `${ROOT}/notes/shared.md`, `${ROOT}/project-a/.claude/rules/nested/deep.md`, CONSTITUTION,
    ]);
  });

  it('each pattern is needed: dropping any one of them loads a file above the workspace', () => {
    const list = excludesOfRow();
    expect(list.length).toBeGreaterThan(0);
    for (const p of list) {
      const extra = loads(TREE, WS, list.filter((x) => x !== p)).filter((f) => f !== CONSTITUTION);
      expect(extra.length, `without ${p}`).toBeGreaterThan(0);
    }
  });

  it('no pattern can match a plain CLAUDE.md in any directory, so the workspace\'s own file is never excluded', () => {
    for (const p of excludesOfRow()) {
      for (const d of [...dirsDownTo(WS), `${WS}/sub`]) expect(matches(p, `${d}/CLAUDE.md`), `${p} on ${d}`).toBe(false);
    }
  });

  it('the list is the overlord surface\'s own, rendered whole into the row\'s surfaceSettings and into ccd\'s copy of the row', () => {
    const own = FLEET_ROLES.overlord.launchProfile.surface!.instructionExcludes;
    expect(excludesOfRow()).toStrictEqual([...own]);
    const file = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/launch-profiles.json'), 'utf8')) as
      { overlord: { surfaceSettings: { claudeMdExcludes?: unknown } } };
    expect(file.overlord.surfaceSettings.claudeMdExcludes).toStrictEqual([...own]);
  });
});

describe('the sandbox check reads the report #4932 measured, and the one the fix should produce', () => {
  const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
  const ws = { kind: 'measured', project: 'overlord' } as const;
  const con = { type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 };
  const ancestor = { type: 'Project', name: 'CLAUDE.md', inWorkspace: false, sha256: 'a'.repeat(64) };
  const imported = { type: 'Project', name: 'policy.md', inWorkspace: false, sha256: 'b'.repeat(64) };
  const of = (instructions: readonly object[], p: string) =>
    sandbox.sandboxVerdict(e, heldReport(e, {}, { instructions: instructions as never }), ws).properties.find((x) => x.property === p);

  it('an ancestor file, its import and the constitution: instructions fails "3 instruction files", workspace fails', () => {
    expect(of([ancestor, con, imported], 'instructions')).toMatchObject({ state: 'failed', detail: '3 instruction files' });
    expect(of([ancestor, con, imported], 'workspace')).toMatchObject({ state: 'failed', detail: 'an instruction file lies outside the workspace' });
  });
});
