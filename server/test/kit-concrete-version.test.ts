// Kit W24, Task 1: the concrete version grammar. A concrete version is a number, a pre-release or build suffix, or a short
// to full lowercase commit sha, and it also fits the route grammar (so a 65-character dotted number is refused).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  KIT_CONCRETE_VERSION_RE, KIT_ROUTE_NAME_RE, KIT_ROUTE_VERSION_RE, KIT_STORE_NAME_RE, isConcreteKitVersion, isKitStoreHoldable,
} from '../../shared/kit.js';

describe('isConcreteKitVersion', () => {
  it.each([
    ['1.0.0'],
    ['2'],
    ['1.2.3-beta.1'],
    ['1.0.0+build'],
    ['0123abc'],
    ['0123456789abcdef0123456789abcdef01234567'],
  ])('accepts %s', (v) => {
    expect(isConcreteKitVersion(v), v).toBe(true);
  });

  it.each([
    ['unknown'],
    [''],
    ['main'],
    ['latest'],
    ['v1.0.0'],
    ['1.0.0 '],
    ['ABCDEF1'],
    ['0123456789abcdef0123456789abcdef012345678'],
  ])('refuses %j', (v) => {
    expect(isConcreteKitVersion(v), v).toBe(false);
  });

  it('refuses a 65-character dotted number: it matches the concrete grammar but not the route grammar', () => {
    const long = '1.'.repeat(32) + '1';
    expect(long).toHaveLength(65);
    expect(KIT_CONCRETE_VERSION_RE.test(long)).toBe(true);
    expect(KIT_ROUTE_VERSION_RE.test(long)).toBe(false);
    expect(isConcreteKitVersion(long)).toBe(false);
  });

  it('accepts a 64-character dotted number (the route grammar bound)', () => {
    const edge = '1.'.repeat(31) + '11';
    expect(edge).toHaveLength(64);
    expect(isConcreteKitVersion(edge)).toBe(true);
  });
});

// The bash twin (Kit W24, Task 3). ccd/lib/ccrc-kit-store.sh holds the same grammar as an ERE, since install stages in bash.
// Equality is checked two ways: the TEXT (the ERE is the regex's source with each non-capturing `(?:` written `(`, and nothing
// else changed), and the BEHAVIOUR (bash's `[[ =~ ]]` and `isConcreteKitVersion` agree on every sample, the 64-byte bound
// that the route grammar adds included, which the library applies as a length test).
describe('KIT_CONCRETE_VERSION_ERE (the bash twin)', () => {
  const LIB = path.resolve(__dirname, '../../ccd/lib/ccrc-kit-store.sh');
  const text = (): string => fs.readFileSync(LIB, 'utf8');
  const ere = (): string => {
    const m = /^KIT_CONCRETE_VERSION_ERE='([^']*)'$/m.exec(text());
    if (!m) throw new Error('ccd/lib/ccrc-kit-store.sh defines no KIT_CONCRETE_VERSION_ERE');
    return m[1]!;
  };

  it("equals KIT_CONCRETE_VERSION_RE's source with every (?: written (", () => {
    expect(ere()).toBe(KIT_CONCRETE_VERSION_RE.source.split('(?:').join('('));
  });

  it('agrees with isConcreteKitVersion on every sample', () => {
    const samples = [
      '1.0.0', '2', '1.2.3-beta.1', '1.0.0+build', '0123abc', '0123456789abcdef0123456789abcdef01234567',
      'unknown', '', 'main', 'latest', 'v1.0.0', '1.0.0 ', 'ABCDEF1', '0123456789abcdef0123456789abcdef012345678',
      '1.', '.1', '1..2', '1.0.0-', '1.0.0_x', '..', '.', '-1', '1.0.0\n', 'abcdef', 'abcdefg',
      '1.'.repeat(32) + '1', '1.'.repeat(31) + '11',
    ];
    const script = [
      `. ${JSON.stringify(LIB)}`,
      'for v in "$@"; do _kit_store_version_ok "$v" && echo yes || echo no; done',
    ].join('\n');
    const p = spawnSync('bash', ['-c', script, 'bash', ...samples.filter((s) => !s.includes('\n'))], { encoding: 'utf8' });
    expect(p.status, p.stderr).toBe(0);
    const want = samples.filter((s) => !s.includes('\n')).map((s) => (isConcreteKitVersion(s) ? 'yes' : 'no'));
    expect(p.stdout.trim().split('\n')).toEqual(want);
  });
});

// Final review M8: the library's name rule (`KIT_STORE_NAME_ERE`) is a hand copy of the route name class with stricter rules, so
// every name it accepts must also pass the route grammar (a staged name that no route could carry would be dead weight in the
// store), and it must refuse the names that would be unsafe as a directory (a leading `-` or `.`) though the route accepts them.
const STORE_LIB = path.resolve(__dirname, '../../ccd/lib/ccrc-kit-store.sh');
/** The store names the parity cases below run, the existing table of the subset test plus the Kit W25 additions. */
const STORE_NAME_SAMPLES = [
  'pkg-a@src-a', 'a', '@', '_', '0', 'a.b', 'a_b', 'a-b', 'a@b@c', 'pkg.a@src.a-1_x', 'z'.repeat(96), 'z'.repeat(97), 'a'.repeat(95) + '-',
  '-a', '--', '-', '.', '..', '.a', '..a', 'a..b', 'a.', 'A', 'pkg-A@src-a', 'a b', 'a/b', 'a\\b', 'a:b', '', 'é', 'a\tb', 'a$b', 'a;b', 'a`b',
  '-x', '.x',
];
/** Runs one of the library's predicates over each sample in bash, as `yes` or `no`: the one rig the bash parity cases share. */
const bashYesNo = (fn: '_kit_store_name_ok' | '_kit_store_version_ok', samples: readonly string[]): string[] => {
  const script = [`. ${JSON.stringify(STORE_LIB)}`, `for n in "$@"; do ${fn} "$n" && echo yes || echo no; done`].join('\n');
  const p = spawnSync('bash', ['-c', script, 'bash', ...samples], { encoding: 'utf8' });
  expect(p.status, p.stderr).toBe(0);
  return p.stdout.trim().split('\n');
};

describe('the store name rule is a subset of the route name grammar', () => {
  const samples = STORE_NAME_SAMPLES;
  const run = (): string[] => bashYesNo('_kit_store_name_ok', samples);

  it('every sample the library accepts also passes KIT_ROUTE_NAME_RE', () => {
    const got = run();
    expect(got).toHaveLength(samples.length);
    const accepted = samples.filter((_, i) => got[i] === 'yes');
    expect(accepted.length).toBeGreaterThan(10);
    for (const n of accepted) expect(KIT_ROUTE_NAME_RE.test(n), JSON.stringify(n)).toBe(true);
  });

  it('is stricter than the route where a name would be unsafe as a directory: a leading - or . is refused', () => {
    const got = run();
    for (const n of ['-a', '-', '.a', '..a']) {
      expect(got[samples.indexOf(n)], n).toBe('no');
      expect(KIT_ROUTE_NAME_RE.test(n), n).toBe(n !== '.' && n !== '..');
    }
  });
});

// Kit W25, Task 2: the holdability twin. `KIT_STORE_NAME_RE` and `isKitStoreHoldable` (shared/kit.ts) are the TypeScript twins of
// `_kit_store_name_ok` and `_kit_store_version_ok`; the server checks a package against them before it is delivered, and the
// fleet box's bash checks it again at placement, so a disagreement is a package one side accepts and the other refuses.
describe('KIT_STORE_NAME_RE and isKitStoreHoldable agree with the bash store rules', () => {
  const versions = [
    '1.0.0', '2', '1.2.3-beta.1', '1.0.0+build', '0123abc', '0123456789abcdef0123456789abcdef01234567',
    'unknown', '', 'main', 'v1.0.0', 'ABCDEF1', '1.0-..', '1..2', '1.0.0-..x', '-x', '.x', '1.', '.1',
    '1.'.repeat(32) + '1', '1.'.repeat(31) + '11', `1.0.0-${'a'.repeat(59)}`, `1.0.0-${'a'.repeat(58)}`,
  ];

  it('the name rule is the bash rule, sample by sample, and its source is the bash ERE', () => {
    const got = bashYesNo('_kit_store_name_ok', STORE_NAME_SAMPLES);
    expect(got).toHaveLength(STORE_NAME_SAMPLES.length);
    STORE_NAME_SAMPLES.forEach((n, i) => expect(KIT_STORE_NAME_RE.test(n) ? 'yes' : 'no', JSON.stringify(n)).toBe(got[i]));
    const ere = /^KIT_STORE_NAME_ERE='([^']*)'$/m.exec(fs.readFileSync(STORE_LIB, 'utf8'));
    expect(ere?.[1]).toBe(KIT_STORE_NAME_RE.source);
  });

  it('the version side is the bash rule, sample by sample, including a leading dash or dot, a .. and 65 bytes', () => {
    expect(versions.some((v) => v.length === 65)).toBe(true);
    const got = bashYesNo('_kit_store_version_ok', versions);
    expect(got).toHaveLength(versions.length);
    versions.forEach((v, i) => expect(isKitStoreHoldable('a', v) ? 'yes' : 'no', JSON.stringify(v)).toBe(got[i]));
    for (const v of ['-x', '.x', '1.0-..']) expect(isKitStoreHoldable('a', v), v).toBe(false);
  });

  it('isKitStoreHoldable is the conjunction of the two bash rules over every name and version pair', () => {
    const names = ['pkg-a@market-a', '-a', '.a', 'A', 'a'];
    const nameGot = bashYesNo('_kit_store_name_ok', names);
    const verGot = bashYesNo('_kit_store_version_ok', versions);
    names.forEach((n, i) => versions.forEach((v, j) => {
      expect(isKitStoreHoldable(n, v), `${n} ${v}`).toBe(nameGot[i] === 'yes' && verGot[j] === 'yes');
    }));
  });
});
