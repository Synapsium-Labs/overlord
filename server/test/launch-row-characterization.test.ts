// Characterization pins for the launch row (Overlord programme wave 384, own lists W1a; spec
// `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md` §4.2 and §8). Written and green on `main`
// against `server/src/continuity/launchProfile.ts` BEFORE `launchRowOf` moved to `shared/launchRow.ts`, so the move is
// shown behaviour-neutral by a suite that predates it.
//
// The existing pins (`launch-profiles-file.test.ts`, `launchProfileSets.ts`'s `launchRowCases`) compare the code with the
// committed `ccd/lib/launch-profiles.json`, an oracle that a change regenerating both in one commit would move with it.
// These pins write each role's digest out as a literal, measured on `main` at 7d726719ad with `jq -cS` and `sha256sum`
// over the committed file, so a move that changed any row's bytes, or the hashed text's shape, is red here whatever the
// committed file then says. They also pin the exported hook and status line words and the compaction text's source.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FLEET_ROLES, FLEET_ROLE_NAMES, type FleetRole } from '../../shared/fleetRoles.js';
import { launchRowOf as sharedRow, launchRowTextOf as sharedRowText } from '../../shared/launchRow.js';
import {
  LAUNCH_HOOK_COMMAND, LAUNCH_HOOK_TIMEOUT_S, LAUNCH_STATUSLINE_COMMAND, launchDigestOf, launchRowOf,
} from '../src/continuity/launchProfile.js';
import { committedDigest } from './sim/launchProfileSets.js';

/** Every role's row digest on `main` at 7d726719ad: `jq -cS '.["<role>"]' ccd/lib/launch-profiles.json | sha256sum`. The
 *  `overlord` and `researcher` rows were re-measured the same way when D-9807 denied `EndConversation` on both surfaces, an
 *  intended row change in its own commit; they were re-pinned again in wave 393 (D-9864), when both surfaced rows turned
 *  `cc-plugin-easel@builtin` off, denied its tool server and set the plugin tool-server skip switch. Every other role's digest
 *  is still the one measured at 7d726719ad. */
const DIGESTS_AT_MAIN: Readonly<Record<FleetRole, string>> = {
  auditor: '3c11261883dc174de8e0c846a55fef83d5884d9d482a1495c50649d95506faa9',
  coordinator: '5033ea88b928040236725c4db90c450c87fadabf0970480e346df2648ab6955b',
  overlord: '7366656d682feccd19f60e7be1d240313a5d9eb39cabfa9aca6ab1407d87537a',
  plain: '1c045d0795a86a6402e572c2fc93e6063227ec32c9455ebf83a13c4d1cd53248',
  replay: '3c11261883dc174de8e0c846a55fef83d5884d9d482a1495c50649d95506faa9',
  researcher: '798b8a8997d53d3f16eef2f9aa61608e741f88809abd5e8790c810b2d51e990c',
  reviewer: 'a025c47d83c8adac5b5b2e5ab7c3d4e9fc7b71a7ab41ff673796a563e046cc7e',
  worker: 'a27f2f57617de5c6b5e6f941c4fcea4355acd3948b39130a0a31813cc6da307b',
};
const sha256 = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

describe('the launch row, characterized on main before the move (own lists W1a)', () => {
  it('CONTROL: the table of digests names every role and no other', () => {
    expect(Object.keys(DIGESTS_AT_MAIN).sort()).toStrictEqual([...FLEET_ROLE_NAMES].sort());
  });

  it('launchDigestOf answers the digest measured on main, for every role', () => {
    for (const role of FLEET_ROLE_NAMES) expect(launchDigestOf(role), role).toBe(DIGESTS_AT_MAIN[role]);
  });

  it('the hashed text is the row\'s JSON and one newline, and it hashes to the digest measured on main', () => {
    for (const role of FLEET_ROLE_NAMES) expect(sha256(`${JSON.stringify(launchRowOf(role))}\n`), role).toBe(DIGESTS_AT_MAIN[role]);
  });

  it('after the move: shared/launchRow.ts\'s launchRowTextOf hashes to the same digests, and launchDigestOf is its sha256 (m11)', () => {
    for (const role of FLEET_ROLE_NAMES) {
      expect(sha256(sharedRowText(role)), role).toBe(DIGESTS_AT_MAIN[role]);
      expect(launchDigestOf(role), role).toBe(sha256(sharedRowText(role)));
      // The hashed text is the row's own JSON and a newline, so the digest and the row cannot describe different bytes.
      expect(sharedRowText(role), role).toBe(`${JSON.stringify(sharedRow(role))}\n`);
    }
  });

  it('the server file re-exports the shared composer, never a copy of it (review 6046 F3)', () => {
    // Comparing the two rows' values would compare one binding with itself while the re-export stands, and would pass
    // for a forked copy that still agrees today. Identity is what the move promised: one composer, two import paths.
    expect(launchRowOf).toBe(sharedRow);
  });

  it('the committed file\'s rows still hash to the digests measured on main (ccd reads them; the move edits no row)', () => {
    for (const role of FLEET_ROLE_NAMES) expect(committedDigest(role), role).toBe(DIGESTS_AT_MAIN[role]);
  });

  it('the row is total and pure: two calls answer equal rows, and every key is sorted at every depth', () => {
    const sortedAtEveryDepth = (v: unknown): boolean => {
      if (Array.isArray(v)) return v.every(sortedAtEveryDepth);
      if (v === null || typeof v !== 'object') return true;
      const keys = Object.keys(v);
      return keys.join('\n') === [...keys].sort().join('\n') && Object.values(v).every(sortedAtEveryDepth);
    };
    for (const role of FLEET_ROLE_NAMES) {
      expect(launchRowOf(role), role).toStrictEqual(launchRowOf(role));
      expect(sortedAtEveryDepth(launchRowOf(role)), role).toBe(true);
    }
  });

  it('compactText is the role\'s compactInstructions column, read straight from FLEET_ROLES', () => {
    for (const role of FLEET_ROLE_NAMES) expect(launchRowOf(role)['compactText'], role).toBe(FLEET_ROLES[role].compactInstructions);
  });

  it('the hook command, its timeout and the status line command keep their words', () => {
    expect(LAUNCH_HOOK_COMMAND).toBe('bash "$HOME/.cc-sessions/session-hook.sh"');
    expect(LAUNCH_HOOK_TIMEOUT_S).toBe(600);
    expect(LAUNCH_STATUSLINE_COMMAND).toBe('bash "$HOME/.claude/statusline-command.sh"');
  });
});
