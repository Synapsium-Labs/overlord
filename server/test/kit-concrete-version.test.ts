// Kit W24, Task 1: the concrete version grammar. A concrete version is a number, a pre-release or build suffix, or a short
// to full lowercase commit sha, and it also fits the route grammar (so a 65-character dotted number is refused).
import { describe, it, expect } from 'vitest';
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
