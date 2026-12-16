// TWO DIGEST FUNCTIONS, ONE TEXT: the server's `launchDigestOf` (`server/src/continuity/launchProfile.ts`, its own `node:crypto`)
// and the test box's `boxLaunchDigestOf` (`agent/src/testbox/captureOwnLists.ts`, the agent's own sha256) both hash
// `shared/launchRow.ts#launchRowTextOf`. They are legitimately two functions (another host, another process), and this suite holds
// them equal for every role an own-lists capture is for, so a drift reads red here and never as a `listed` result the server
// stores under a digest it does not hold (the server stores a result only when the digest equals its own).
//
// The near-miss texts are built in the file, not in the tracked sources: the row text without its trailing newline, and the row
// text with `longLived` flipped in a test-local copy. The hash of each must differ from both digests, which is what makes the
// equality above worth anything. No digest function is mutated here.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { boxLaunchDigestOf } from '../../agent/src/testbox/captureOwnLists.js';
import { launchRowOf, launchRowTextOf } from '../../shared/launchRow.js';
import { OWN_LISTS_ROLES } from '../../shared/ownListsResult.js';
import { launchDigestOf } from '../src/continuity/launchProfile.js';

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

describe('the box\'s launch digest equals the server\'s, for every role an own-lists capture is for', () => {
  it('names at least the Overlord', () => {
    expect(OWN_LISTS_ROLES).toContain('overlord');
  });

  for (const role of OWN_LISTS_ROLES) {
    it(`${role}: boxLaunchDigestOf equals launchDigestOf, a 64-character hex digest`, () => {
      const box = boxLaunchDigestOf(role);
      expect(box).toMatch(/^[0-9a-f]{64}$/);
      expect(box).toBe(launchDigestOf(role));
    });
  }

  it('the two functions hash the one text: the sha256 of launchRowTextOf, the sorted row\'s JSON and a newline', () => {
    for (const role of OWN_LISTS_ROLES) {
      expect(launchRowTextOf(role)).toBe(`${JSON.stringify(launchRowOf(role))}\n`);
      expect(launchDigestOf(role)).toBe(sha256(launchRowTextOf(role)));
      expect(boxLaunchDigestOf(role)).toBe(sha256(launchRowTextOf(role)));
    }
  });
});

describe('the parity is red when either side\'s input changes (each digest differs from the hash of a near-miss text)', () => {
  it('the hash of the row text without its trailing newline differs from both digests, for every role', () => {
    for (const role of OWN_LISTS_ROLES) {
      const nearMiss = sha256(launchRowTextOf(role).trimEnd());
      expect(nearMiss).not.toBe(launchDigestOf(role));
      expect(nearMiss).not.toBe(boxLaunchDigestOf(role));
    }
  });

  it('the hash of the row text with `longLived` flipped, in a test-local copy, differs from both digests, for every role', () => {
    for (const role of OWN_LISTS_ROLES) {
      const row = launchRowOf(role) as Record<string, unknown>;
      const edited = `${JSON.stringify({ ...row, longLived: !(row['longLived'] as boolean) })}\n`;
      expect(edited).not.toBe(launchRowTextOf(role));
      expect(sha256(edited)).not.toBe(launchDigestOf(role));
      expect(sha256(edited)).not.toBe(boxLaunchDigestOf(role));
    }
  });

  it('every role\'s digest is its own: no two roles share one', () => {
    expect(new Set(OWN_LISTS_ROLES.map(boxLaunchDigestOf)).size).toBe(OWN_LISTS_ROLES.length);
  });
});
