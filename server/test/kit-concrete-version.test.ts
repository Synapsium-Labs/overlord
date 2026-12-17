// Kit W24, Task 1: the concrete version grammar. A concrete version is a number, a pre-release or build suffix, or a short
// to full lowercase commit sha, and it also fits the route grammar (so a 65-character dotted number is refused).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { KIT_CONCRETE_VERSION_RE, KIT_ROUTE_VERSION_RE, isConcreteKitVersion } from '../../shared/kit.js';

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
