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
  CCD, makeCcdHarness, plantPoolEpoch, seedAccountsSh, WS_ADD_REAL_SPAWN, type CcdHarness,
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
