// Projects P2 (plan `docs/superpowers/plans/2026-12-16-projects-p2.md`; design `2026-12-15-programme-console-design.md` §5.0,
// calls P-a and P-d): a session's project (`$REG/<id>.product`, written once by `ws-add --product`) and the pool placement
// reads through it, from the products projection the pool sync writes (`$REG/product-pools`, D-9812). A project's pool is its
// source repository's tag (D-9813).
//
// The first describe is the CHARACTERIZATION: a session with no project is placed by its repository's tag, exactly as
// before P2. The rest is the project arm, and every fall-back case is a session the arm must leave on today's rule: placed,
// logged once, never refused (P-a, fail safe).
//
// Fixture names only: repositories `repo-a` and `repo-b`, pools `pool-a` and `pool-b`, project ids 7 and 8.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CCD, ccdSource, makeCcdHarness, plantPoolEpoch, seedAccountsSh, WS_ADD_REAL_SPAWN, type CcdHarness,
} from './ccdWsHelpers.js';
import { DEFAULT_TEST_ROSTER } from './helpers.js';

let h: CcdHarness;
let reg: string;
beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-product-pool-');
  reg = path.join(h.home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
});
afterEach(() => { h.cleanup(); });

/** DEFAULT_TEST_ROSTER with the codex lane placeable and in `pool-b`, every other lane in `pool-a`: a repository tagged
 *  `pool-b` has exactly one candidate (`gpt`), one tagged `pool-a` has the rest. Derived, never retyped. */
const POOLED = {
  version: 1,
  accounts: DEFAULT_TEST_ROSTER.accounts.map((a) => (a.id === 'gpt'
    ? { ...a, homeAble: true, pool: 'pool-b' }
    : { ...a, pool: 'pool-a' })),
};
const TAGS: Record<string, string | undefined> = Object.fromEntries(
  POOLED.accounts.map((a) => [a.id, typeof a.pool === 'string' ? a.pool : undefined]),
);
const now = (): number => Math.floor(Date.now() / 1000);
const install = (w: string): void =>
  fs.writeFileSync(path.join(h.home, '.local', 'bin', w), '#!/bin/sh\n', { mode: 0o755 });
const writeLimits = (w: string, five: number, seven: number): void =>
  fs.writeFileSync(path.join(h.home, '.cc-limits', `${w}.json`),
    JSON.stringify({ five, seven, ts: now(), fiveResetAt: now() + 10_000, sevenResetAt: now() + 400_000 }));
const tag = (repo: string, bytes: string): void => {
  fs.mkdirSync(path.join(reg, 'pools'), { recursive: true });
  fs.writeFileSync(path.join(reg, 'pools', repo), bytes);
};
/** The products projection, in the grammar `ccd-pool-sync` writes (D-9812). `rows` maps a project id to its source. */
const plantProducts = (rows: Record<string, string>, opts: { lease?: number; tail?: string } = {}): void => {
  const lines = ['epoch 1', 'issued 1', `lease ${opts.lease ?? 9_999_999_999}`,
    ...Object.entries(rows).map(([id, src]) => `prod ${id} ${src}`), opts.tail ?? 'end', ''];
  fs.writeFileSync(path.join(reg, 'product-pools'), lines.join('\n'));
};
/** A fleet where `repo-a` is tagged `pool-b` (only `gpt` serves it) and `repo-b` is tagged `pool-a` (every other lane). */
const fleet = (): void => {
  seedAccountsSh(h.home, POOLED);
  plantPoolEpoch(h.home, TAGS);
  install('gpt');
  for (const w of ['claude', 'claude-a', 'claude-d']) writeLimits(w, 5, 50);
  writeLimits('claude-b', 5, 10);
  writeLimits('gpt', 5, 20);
  tag('repo-a', 'pool-b\n');
  tag('repo-b', 'pool-a\n');
};

const ID = 'claude-repo-a';
const side = (): string => h.sh(`out=$(_session_pool_side ${ID} repo-a 2>>"$HOME/err"); printf '%s|rc=%s' "$out" "$?"`);
const errLines = (): string[] => {
  const p = path.join(h.home, 'err');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter((l) => l !== '') : [];
};
const wsAdd = (args: string, slug: string): { status: number; out: string } => {
  try {
    const out = h.sh(`${WS_ADD_REAL_SPAWN} CCD_WS_SLUG=${slug} cmd_ws_add ${args} 2>&1`);
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string };
    return { status: err.status ?? -1, out: err.stdout ?? '' };
  }
};

describe('characterization: a session with no project is placed by its repository, as before P2', () => {
  it.each([
    ['untagged', () => fs.rmSync(path.join(reg, 'pools', 'repo-a'), { force: true }), 'untagged'],
    ['named', () => tag('repo-a', 'pool-b\n'), 'named pool-b'],
    ['unreadable (a directory at the tag)', () => {
      fs.rmSync(path.join(reg, 'pools', 'repo-a'), { force: true });
      fs.mkdirSync(path.join(reg, 'pools', 'repo-a'));
    }, 'unreadable'],
    ['malformed', () => tag('repo-a', 'Pool-B\n'), 'malformed'],
  ] as const)('_session_pool_side, repository %s', (_n, plant, want) => {
    fleet();
    plant();
    expect(side()).toBe(`${want}|rc=0`);
    expect(errLines()).toEqual([]);
  });

  it('a projection that names a project changes nothing for a session with no .product', () => {
    fleet();
    plantProducts({ 7: 'repo-b' });
    expect(side()).toBe('named pool-b|rc=0');
    expect(errLines()).toEqual([]);
  });

  it('ws-add with no --product places by the repository\'s tag and writes no .product', () => {
    fleet();
    h.makeRepo('repo-a');
    plantProducts({ 7: 'repo-b' });
    const r = wsAdd('--no-rc repo-a', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'wrapper')).toBe('gpt');
    expect(h.reg('repo-a-quiet-mesa', 'product')).toBeNull();
  });

  it('ws-add refuses a malformed repository tag, as before (fail closed where it failed closed)', () => {
    fleet();
    h.makeRepo('repo-a');
    tag('repo-a', 'Pool-B\n');
    const r = wsAdd('--no-rc repo-a', 'quiet-mesa');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain(`tag:malformed ${reg}/pools/repo-a`);
  });
});

const plantProductField = (bytes: string): void => { fs.writeFileSync(path.join(reg, `${ID}.product`), bytes); };
const NOTE = (why: string): string => `ccd: note: ${ID}: placed by its repository's pool (repo-a) — project 7 ${why}`;

describe('the project arm of _session_pool_side (call P-a)', () => {
  beforeEach(() => { fleet(); plantProductField('7'); });

  it('the projection names the project: its source repository\'s tag decides, and nothing is logged', () => {
    plantProducts({ 7: 'repo-b' });
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([]);
  });

  it('the source\'s tag keeps _project_pool_state\'s four words: an untagged source is untagged', () => {
    plantProducts({ 7: 'repo-c' });
    expect(side()).toBe('untagged|rc=0');
  });

  it('…and a malformed source tag refuses as a malformed repository tag does (fail closed where today fails closed)', () => {
    tag('repo-c', 'Pool-A\n');
    plantProducts({ 7: 'repo-c' });
    expect(side()).toBe('malformed|rc=0');
  });

  it('a pool set still binds before the project', () => {
    plantProducts({ 7: 'repo-b' });
    fs.writeFileSync(path.join(reg, `${ID}.poolset`), 'pool-b');
    expect(side()).toBe('set pool-b|rc=0');
  });

  it.each([
    ['the projection does not name it', () => plantProducts({ 8: 'repo-b' }), 'is not in the products projection'],
    ['no projection at all', () => {}, 'has no products projection (<reg>/product-pools absent)'],
    ['a projection past its lease', () => plantProducts({ 7: 'repo-b' }, { lease: 1 }), 'is in a stale products projection'],
    ['a torn projection (no end line)', () => plantProducts({ 7: 'repo-b' }, { tail: 'prod 9 repo-b' }), 'is in a malformed products projection'],
    ['a row off the grammar', () => plantProducts({ 7: '../repo-b' }), 'is in a malformed products projection'],
    ['a project named twice', () => plantProducts({ 7: 'repo-b' }, { tail: 'prod 7 repo-c\nend' }), 'is in a malformed products projection'],
    ['a project that keeps no repository\'s pool', () => plantProducts({ 7: '-' }), 'keeps no repository\'s pool'],
  ] as const)('%s: falls back to the repository, is never refused, and logs once', (_n, plant, why) => {
    plant();
    expect(side()).toBe('named pool-b|rc=0');
    expect(side(), 'a second read is the same answer').toBe('named pool-b|rc=0');
    expect(errLines(), 'one line for the session, not one per read').toEqual([NOTE(why.replace('<reg>', reg))]);
  });

  it('a different reason later is logged once more', () => {
    plantProducts({ 8: 'repo-b' });
    side();
    plantProducts({ 7: 'repo-b' }, { lease: 1 });
    side(); side();
    expect(errLines()).toEqual([NOTE('is not in the products projection'), NOTE('is in a stale products projection')]);
  });

  it.each([
    ['not a project id', 'seven', 'malformed'],
    ['a leading zero', '07', 'malformed'],
    ['a trailing newline', '7\n', 'malformed'],
    ['empty', '', 'malformed'],
  ] as const)('a .product that is %s falls back to the repository (never refused)', (_n, bytes, word) => {
    plantProducts({ 7: 'repo-b' });
    plantProductField(bytes);
    expect(side()).toBe('named pool-b|rc=0');
    expect(errLines()).toEqual([`ccd: note: ${ID}: placed by its repository's pool (repo-a) — its project field is ${word}`]);
  });

  it('a .product that is a directory or a link is unreadable, and falls back', () => {
    plantProducts({ 7: 'repo-b' });
    fs.rmSync(path.join(reg, `${ID}.product`));
    fs.mkdirSync(path.join(reg, `${ID}.product`));
    expect(side()).toBe('named pool-b|rc=0');
    fs.rmSync(path.join(reg, `${ID}.product`), { recursive: true });
    fs.writeFileSync(path.join(h.home, 'seven'), '7');
    fs.symlinkSync(path.join(h.home, 'seven'), path.join(reg, `${ID}.product`));
    expect(side()).toBe('named pool-b|rc=0');
    expect(errLines()).toEqual([`ccd: note: ${ID}: placed by its repository's pool (repo-a) — its project field is unreadable`]);
  });

  it('with no project argument the row\'s own project field is the repository it falls back to', () => {
    h.sh(`_reg_set ${ID} project repo-a`);
    plantProducts({ 7: 'repo-b' });
    expect(h.sh(`_session_pool_side ${ID} 2>>"$HOME/err"`)).toBe('named pool-a');
    plantProducts({});
    expect(h.sh(`_session_pool_side ${ID} 2>>"$HOME/err"`)).toBe('named pool-b');
  });
});

describe('ws-add --product: the session\'s project, written once at spawn (call P-d)', () => {
  beforeEach(() => { fleet(); h.makeRepo('repo-a'); });

  it('writes .product and places by the project\'s pool', () => {
    plantProducts({ 7: 'repo-b' });
    const r = wsAdd('--no-rc --product 7 repo-a', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'product')).toBe('7');
    expect(h.reg('repo-a-quiet-mesa', 'wrapper')).toBe('claude-b');
    expect(r.out).not.toContain('ccd: note:');
  });

  it('the flag may trail the project too, as every ws-add flag may', () => {
    plantProducts({ 7: 'repo-b' });
    const r = wsAdd('--no-rc repo-a --product=7', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'product')).toBe('7');
  });

  it('a project the projection does not name: placed by the repository, the field still written, one note', () => {
    plantProducts({ 8: 'repo-b' });
    const r = wsAdd('--no-rc --product 7 repo-a', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'wrapper')).toBe('gpt');
    expect(h.reg('repo-a-quiet-mesa', 'product')).toBe('7');
    expect(r.out.split('\n').filter((l) => l.startsWith('ccd: note:'))).toEqual(
      ["ccd: note: repo-a-quiet-mesa: placed by its repository's pool (repo-a) — project 7 is not in the products projection"]);
    // The session's later reads do not log the same reason again.
    expect(h.sh('_session_pool_side repo-a-quiet-mesa repo-a 2>&1')).toBe('named pool-b');
  });

  it('the refusal names the source repository\'s tag when the project\'s pool is undecidable', () => {
    tag('repo-c', 'Pool-A\n');
    plantProducts({ 7: 'repo-c' });
    const r = wsAdd('--no-rc --product 7 repo-a', 'quiet-mesa');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain(`tag:malformed ${reg}/pools/repo-c`);
    expect(fs.existsSync(path.join(reg, 'repo-a-quiet-mesa.uuid')), 'nothing was created').toBe(false);
  });

  it.each(['0', '07', 'seven', '-7', '1234567890123456789', ''])('refuses --product %j before anything is created', (bad) => {
    const r = wsAdd(`--no-rc --product '${bad}' repo-a`, 'quiet-mesa');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('--product needs a project id');
    expect(fs.existsSync(path.join(reg, 'repo-a-quiet-mesa.uuid'))).toBe(false);
  });

  it('refuses a second --product', () => {
    const r = wsAdd('--no-rc --product 7 --product 8 repo-a', 'quiet-mesa');
    expect(r.status).not.toBe(0);
    expect(fs.existsSync(path.join(reg, 'repo-a-quiet-mesa.uuid'))).toBe(false);
  });

  it('an older ccd (the flag arm removed) refuses the LEADING flag loudly, never places the workspace silently', () => {
    // The copy: ccd/ccd less its `--product` arm, beside regular-file copies of its libraries (the loader refuses a linked
    // one), as `ccd-ws-add-base.test.ts`'s W5-B8 builds its older ccd. What it lost is checked against the arm the PROGRAM
    // scan finds (`ccdSource()`), so the arm is nowhere else in ccd or its libraries.
    const src = fs.readFileSync(CCD, 'utf8');
    const ARM = /^\s+--product(=\*)?\)/;
    const arm = src.split('\n').filter((l) => ARM.test(l));
    expect(arm, 'the flag arm is two lines, `--product)` and `--product=*)`').toHaveLength(2);
    expect(ccdSource().split('\n').filter((l) => ARM.test(l)), 'and nowhere else in ccd or its libraries').toEqual(arm);
    const dir = path.join(h.home, 'older-ccd');
    fs.mkdirSync(dir, { recursive: true });
    fs.cpSync(path.join(path.dirname(CCD), 'lib'), path.join(dir, 'lib'), { recursive: true, dereference: true });
    const older = path.join(dir, 'ccd');
    fs.writeFileSync(older, src.split('\n').filter((l) => !ARM.test(l)).join('\n'), { mode: 0o755 });
    plantProducts({ 7: 'repo-b' });
    let status = 0; let out = '';
    try {
      out = h.sh(`source "${older}"; ${WS_ADD_REAL_SPAWN} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --product 7 repo-a 2>&1`);
    } catch (e) { const err = e as { status?: number; stdout?: string }; status = err.status ?? -1; out = err.stdout ?? ''; }
    expect(status, out).not.toBe(0);
    expect(out).toContain("invalid project '--product'");
  });

  it('ccd caps advertises product-argv-v1', () => {
    expect(h.sh('cmd_caps').split('\n')).toContain('product-argv-v1');
  });
});
