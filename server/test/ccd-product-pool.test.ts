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
  CCD, ccdSource, makeCcdHarness, plantPoolEpoch, seedAccountsSh, WIDE_PANE, WS_ADD_REAL_SPAWN, type CcdHarness,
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
const plantProducts = (rows: Record<string, string>, opts: { lease?: number; tail?: string; members?: boolean } = {}): void => {
  const lines = ['epoch 1', 'issued 1', `lease ${opts.lease ?? 9_999_999_999}`,
    ...Object.entries(rows).map(([id, src]) => `prod ${id} ${src}`), opts.tail ?? 'end', ''];
  fs.writeFileSync(path.join(reg, 'product-pools'), lines.join('\n'));
  // The membership file beside it, in the grammar `ccd-pool-sync` writes: every project named, each holding `repo-a`.
  if (opts.members !== false) {
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', ...Object.keys(rows).flatMap((id) => [`product ${id}`, `repo ${id} repo-a`]), 'end']);
  }
};
/** The membership file's bytes, one line each (a trailing newline is added). */
const plantRepos = (lines: string[]): void => {
  fs.writeFileSync(path.join(reg, 'product-repos'), `${lines.join('\n')}\n`);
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

// Project membership (Ruling 4; `$REG/product-repos`, the sibling of the products file). A project places a session by its
// source repository's pool only when the project holds the session's repository. A project the membership file names and
// does not list the repository under is NOT a member: the session falls back to its own repository's tag. Anything the file
// cannot say (absent, unreadable, malformed, stale, another epoch, a project it does not name) is UNMEASURED: today's answer
// stands, with one note. Each case names the condition of the ruling it pins.
const MEMBER_NOTE = (why: string): string => `ccd: note: ${ID}: placed by its project's pool (repo-b) — membership unmeasured: ${why}`;
const FILE = (): string => path.join(reg, 'product-repos');
describe('project membership (the sibling file)', () => {
  beforeEach(() => { fleet(); plantProductField('7'); });

  it('a member: the source\'s tag decides and nothing is logged', () => {
    plantProducts({ 7: 'repo-b' });
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([]);
  });

  it.each([
    ['a named tag', () => {}, 'named pool-b'],
    ['an untagged repository', () => { fs.rmSync(path.join(reg, 'pools', 'repo-a')); }, 'untagged'],
    ['a malformed tag', () => tag('repo-a', 'Pool-A\n'), 'malformed'],
  ] as const)('(2) a project the file names without the repository: the repository\'s own tag decides, with %s', (_n, arrange, word) => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 7', 'repo 7 repo-c', 'end']);
    arrange();
    expect(side()).toBe(`${word}|rc=0`);
    expect(side(), 'a second read is the same answer').toBe(`${word}|rc=0`);
    expect(errLines()).toEqual([NOTE('does not hold repository repo-a')]);
  });

  it('(2) a project the file names with no repo line at all is not a member either', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 7', 'end']);
    expect(side()).toBe('named pool-b|rc=0');
    expect(errLines()).toEqual([NOTE('does not hold repository repo-a')]);
  });

  it('(2) an unreadable repository tag stays undecidable for the not-member project', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 7', 'end']);
    fs.rmSync(path.join(reg, 'pools', 'repo-a'));
    fs.mkdirSync(path.join(reg, 'pools', 'repo-a'));
    expect(side()).toBe('unreadable|rc=0');
  });

  it('(2) a file that does not name the project is unmeasured: the source\'s tag, one note', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 8', 'repo 8 repo-a', 'end']);
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE('is not in the project membership file')]);
  });

  it('(3) a file of another epoch than the products file is unmeasured', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 2', 'issued 1', 'lease 9999999999', 'product 7', 'end']);
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE('is in a project membership file of another epoch')]);
  });

  it('an absent file is unmeasured', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE(`has no project membership file (${FILE()} absent)`)]);
  });

  it('an unreadable file (a directory, then a link) is unmeasured', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    fs.mkdirSync(FILE());
    expect(side()).toBe('named pool-a|rc=0');
    fs.rmdirSync(FILE());
    fs.writeFileSync(path.join(h.home, 'elsewhere'), 'epoch 1\n');
    fs.symlinkSync(path.join(h.home, 'elsewhere'), FILE());
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE('is in an unreadable project membership file')]);
  });

  it('a file past its lease is unmeasured', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 1', 'product 7', 'repo 7 repo-a', 'end']);
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE('is in a stale project membership file')]);
  });

  const HEAD = ['epoch 1', 'issued 1', 'lease 9999999999'];
  it.each([
    ['no end line', [...HEAD, 'product 7', 'repo 7 repo-a']],
    ['a repo line whose project has no product line', [...HEAD, 'product 7', 'repo 8 repo-a', 'end']],
    ['a project named twice', [...HEAD, 'product 7', 'product 7', 'end']],
    ['a repo pair twice', [...HEAD, 'product 7', 'repo 7 repo-a', 'repo 7 repo-a', 'end']],
    ['a header field twice', [...HEAD, 'lease 9999999999', 'product 7', 'end']],
    ['a missing header field', ['epoch 1', 'issued 1', 'product 7', 'end']],
    ['an unknown key', [...HEAD, 'product 7', 'extra 7', 'end']],
    ['a project id off the grammar', [...HEAD, 'product 07', 'end']],
    ['a repository off the grammar', [...HEAD, 'product 7', 'repo 7 ../repo-a', 'end']],
    ['a repository of `-`', [...HEAD, 'product 7', 'repo 7 -', 'end']],
    // Every line of this one is on the grammar and `end` is there once: only the check that `end` is the last line refuses it,
    // and read whole it would name project 7 without `repo-a`, which the reader answers as not-member.
    ['an end line that is not the last line', [...HEAD, 'product 7', 'end', 'repo 7 repo-c']],
  ] as const)('a malformed file (%s) is unmeasured', (_n, lines) => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos([...lines]);
    expect(side()).toBe('named pool-a|rc=0');
    expect(errLines()).toEqual([MEMBER_NOTE('is in a malformed project membership file')]);
  });

  // The reader's bound: it reads at most 65536 bytes and takes a file that fills them for malformed, the line the writer
  // draws too (`ccd-pool-sync` refuses a document of 65536 bytes or more). A whole, well-formed file of exactly 65535 bytes is
  // read and answered, and one of exactly 65536 is unmeasured. Project 7 never holds `repo-a` in either, so a file read whole
  // answers not-member, which places by the repository's own tag, and one refused answers by the project's pool, with a note.
  /** A well-formed membership file of exactly `size` bytes, as the lines `plantRepos` writes: the header, project 7, repo
   *  lines for it at the grammar's longest name (the last one shorter, to land on the size), then `end`. */
  const reposOfSize = (size: number): string[] => {
    const prefix = 'repo 7 ';
    const head = [...HEAD, 'product 7'];
    const room = size - Buffer.byteLength(`${[...head, 'end'].join('\n')}\n`, 'utf8');
    const perLine = prefix.length + 128 + 1;
    const full = Math.floor(room / perLine);
    const last = room - full * perLine;
    const name = (n: number, len: number): string => `n${String(n).padStart(4, '0')}`.padEnd(len, 'x');
    const lines = Array.from({ length: full }, (_v, n) => `${prefix}${name(n, 128)}`);
    if (last > 0) lines.push(`${prefix}${name(full, last - prefix.length - 1)}`);
    return [...head, ...lines, 'end'];
  };
  it.each([
    ['of 65535 bytes is read whole: project 7 does not hold the repository', 65535, 'named pool-b', [NOTE('does not hold repository repo-a')]],
    ['of 65536 bytes fills the read: unmeasured', 65536, 'named pool-a', [MEMBER_NOTE('is in a malformed project membership file')]],
  ] as const)('(bound) a well-formed membership file %s', (_n, size, word, notes) => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(reposOfSize(size));
    expect(fs.statSync(FILE()).size, 'the premise: the file is exactly this long').toBe(size);
    expect(side()).toBe(`${word}|rc=0`);
    expect(errLines()).toEqual(notes);
  });

  it('(6) two reads of an unmeasured session write one note; a different reason is logged once more', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    side(); side();
    plantRepos(['epoch 2', 'issued 1', 'lease 9999999999', 'product 7', 'end']);
    side(); side();
    expect(errLines()).toHaveLength(2);
  });

  // The supervisor's tick, `_auto_swap_check` and `_swap_target` real, `tmux` and `_dispatch_swap` stubbed, as
  // `ccd-auto-swap-pool.test.ts` drives them. The session's account (`claude`) serves `pool-a`, its project's pool; its
  // repository (`repo-a`) is tagged `pool-b`, which only `gpt` serves, and `gpt` is installed with a score that would win.
  const PANE_PID = '4242';
  const AFFINITY = `
    tmux() { ${WIDE_PANE} case "\${1:-}" in
               capture-pane) printf '%s\\n' "────────────────────────" "❯ " "────────────────────────" ;;
               list-panes)   echo ${PANE_PID} ;;
             esac; return 0; };
    _dispatch_swap() { echo "dispatch $1 -> $2" >> "$HOME/ccd-calls"; };
  `;
  const tick = (): string => h.sh(`${AFFINITY} _auto_swap_check ${ID}`);
  const swapLog = (): string => (fs.existsSync(path.join(reg, 'swap.log')) ? fs.readFileSync(path.join(reg, 'swap.log'), 'utf8') : '');
  const seedSession = (): void => {
    fs.mkdirSync(path.join(h.home, 'projects', 'repo-a'), { recursive: true });
    h.sh(`_reg_set ${ID} uuid 11111111-1111-4111-8111-111111111111
      _reg_set ${ID} project repo-a
      _reg_set ${ID} workdir "$HOME/projects/repo-a"
      _reg_set ${ID} wrapper claude
      _reg_set ${ID} started 1`);
    // The affinity arm's idle gate: the current account's status file for the pane's pid.
    const dir = path.join(h.home, '.claude', 'sessions');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${PANE_PID}.json`), JSON.stringify({ status: 'idle', statusUpdatedAt: 1 }));
  };

  it('(unmeasured) a tick leaves the session on its account while the membership file cannot say: the project\'s pool still decides', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    seedSession();
    expect(fs.existsSync(FILE()), 'the membership file is absent').toBe(false);
    tick();
    expect(h.calls().join('\n'), 'no move is dispatched').not.toContain('dispatch');
    expect(h.reg(ID, 'wrapper'), 'the account is unchanged').toBe('claude');
    expect(h.reg(ID, 'home'), 'no home is re-seeded into the repository\'s pool').toBeNull();
    expect(swapLog()).toBe('');

    // The same fixture does move once the file says the project does not hold the repository: the repository's pool then decides.
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 7', 'repo 7 repo-c', 'end']);
    tick();
    expect(h.calls().join('\n')).toContain(`dispatch ${ID} -> gpt`);
  });
});

describe('ws-add --product and project membership', () => {
  beforeEach(() => { fleet(); h.makeRepo('repo-a'); });

  it('a project that does not hold the repository places by the repository\'s tag and still writes .product', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    plantRepos(['epoch 1', 'issued 1', 'lease 9999999999', 'product 7', 'repo 7 repo-c', 'end']);
    const r = wsAdd('--no-rc --product 7 repo-a', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'wrapper')).toBe('gpt');
    expect(h.reg('repo-a-quiet-mesa', 'product')).toBe('7');
    expect(r.out.split('\n').filter((l) => l.startsWith('ccd: note:'))).toEqual(
      ["ccd: note: repo-a-quiet-mesa: placed by its repository's pool (repo-a) — project 7 does not hold repository repo-a"]);
  });

  it('a file that cannot say places by the project\'s pool and says so once', () => {
    plantProducts({ 7: 'repo-b' }, { members: false });
    const r = wsAdd('--no-rc --product 7 repo-a', 'quiet-mesa');
    expect(r.status, r.out).toBe(0);
    expect(h.reg('repo-a-quiet-mesa', 'wrapper')).toBe('claude-b');
    expect(r.out.split('\n').filter((l) => l.startsWith('ccd: note:'))).toEqual(
      [`ccd: note: repo-a-quiet-mesa: placed by its project's pool (repo-b) — membership unmeasured: has no project membership file (${FILE()} absent)`]);
  });
});
