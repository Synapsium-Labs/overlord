// L1, context C3 (Session Conversation): `compactThresholdFor`, the auto-compact point of a long-lived role, from its
// launch profile and its measured window (Overlord spec §3.3.4, C39; the plan is
// `docs/superpowers/plans/2026-11-10-overlord/w1a-launch-profiles.md`, Task 4). Pure: the profile and the window arrive
// as arguments. It also holds `launchDigestOf` (Overlord W1 sandbox, plan
// `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sandbox.md`, Task 2), the digest of the row ccd reads, and re-exports
// that row's composer `launchRowOf` from `shared/launchRow.ts` (own lists W1a), below.
//
// C39: for the Overlord, compaction is lowered so that renewal fires first. A coordinator compacts first instead (coordinator
// unattended work C1-1, spec 2026-12-12 §9.1, which amends C39 for that role; D-9614): its point sits BELOW its hard cap, and
// the hard cap stays its backstop. The hard cap is `hardCapTokens(windowTokens)` (Table 3.3.11b, the renewal deciders' one
// definition); the compact point sits `aboveHardCapPts` points of the window above it (below it when negative), in percent
// `ceil(100 * hardCap / windowTokens) + aboveHardCapPts`, never above `COMPACT_PCT_MAX`, and no point under `COMPACT_PCT_MIN`
// (ccd's `_route_valid` refuses a `compact` under 10). Claude Code's own
// window (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, measured in W0-14) is that point in tokens PLUS the buffer Claude Code keeps
// below the variable (`AUTO_COMPACT_BUFFER_TOKENS`, review 1945 F2), clamped to the range the variable takes: Claude Code
// fires about 33,000 tokens below the variable, whatever it is set to, so the variable set to the compact point itself
// would fire under the hard cap on a 200k window (120,000 fires near 87,000) and invert C39. For the Overlord (+10), on a 1M
// window that is 25 + 10 = 35%, 350,000 + 34,000 = 384,000 tokens; on 200k, 50 + 10 = 60%, 120,000 + 34,000 = 154,000
// tokens. For a coordinator (-10), on 1M 25 - 10 = 15%, 150,000 + 34,000 = 184,000; on 200k 40%, 80,000 + 34,000 = 114,000.
// A role with no compaction column, an unmeasured window, a percent under the floor, or a window where the clamp to the
// variable's range would fire Claude Code before the compact point answers `null`. The band where a point is written, per
// role (`LONG_LIVED_COMPACTION`): the Overlord's +10, 85,000 to 6,900,000 tokens; a coordinator's -10, 56,667 to 1,315,789
// (the floor ends it), where Claude Code fires at or below the hard cap but for 67,001 to 132,999, which the variable's
// 100,000-token floor lifts above it (there the hard cap renews first). That span is Claude Code's measured buffer's (33,500
// tokens, the oracle's `BUFFER_MEASURED_MAX` in `sim/launchProfileSets.ts`, as the spec and the cases pin it), not this file's
// rounded-up `AUTO_COMPACT_BUFFER_TOKENS` (review 6070 F6). For a role that has a compaction column, the lane
// then writes no compaction field and leaves the route's earlier ones (review 2031 F4).
import { createHash } from 'node:crypto';
import type { FleetRole, LaunchProfile } from '../../../shared/fleetRoles.js';
import { launchRowTextOf } from '../../../shared/launchRow.js';
import { hardCapTokens } from './renewalDue.js';

/** The compact point is never later than this percent of the window. */
export const COMPACT_PCT_MAX = 95;
/** Under this percent no point is written: ccd's `_route_valid` refuses a `compact` under 10 (C1-1, spec §9.1). Only a negative
 *  step (a coordinator's) reaches it, on windows of 1,315,790 tokens or more. */
export const COMPACT_PCT_MIN = 10;
/** The range `CLAUDE_CODE_AUTO_COMPACT_WINDOW` takes, in tokens (W0-14); ccd's `_route_valid` checks the same bounds. */
export const COMPACT_WINDOW_MIN_TOKENS = 100_000;
export const COMPACT_WINDOW_MAX_TOKENS = 1_000_000;
/** How far below `CLAUDE_CODE_AUTO_COMPACT_WINDOW` Claude Code fires its auto-compaction: measured between 33,000 and
 *  33,500 tokens on Claude Code 2.1.325, in the W0 rig against the mock API, with the variable at 120,000 (fired after a
 *  turn at 87,000, not at 86,000) and at 200,000 (fired at 167,000, not at 166,500): absolute, not a share of the window.
 *  Rounded up, so Claude Code fires at or just after the compact point, never before it (review 1945 F2). */
export const AUTO_COMPACT_BUFFER_TOKENS = 34_000;

export interface CompactThreshold {
  /** ccd's own threshold (the route's `compact`), in percent of the window. */
  readonly pct: number;
  /** Claude Code's auto-compact window (the route's `compactwindow`), in tokens: the compact point plus Claude Code's buffer. */
  readonly windowTokens: number;
}

export function compactThresholdFor(profile: LaunchProfile, windowTokens: number | null): CompactThreshold | null {
  if (profile.compaction === null || windowTokens === null || !Number.isFinite(windowTokens) || windowTokens <= 0) return null;
  const pct = Math.min(COMPACT_PCT_MAX,
    Math.ceil((100 * hardCapTokens(windowTokens)) / windowTokens) + profile.compaction.aboveHardCapPts);
  if (pct < COMPACT_PCT_MIN) return null;
  const point = Math.ceil((pct * windowTokens) / 100);
  const tokens = Math.min(COMPACT_WINDOW_MAX_TOKENS, Math.max(COMPACT_WINDOW_MIN_TOKENS, point + AUTO_COMPACT_BUFFER_TOKENS));
  // Claude Code fires the buffer below the variable, or below the window when the variable passes it. Where the clamp makes
  // that earlier than the compact point (for the 10-point profile, windows under 85,000 or over 6,900,000 tokens), no point
  // is written (review 2024 F4).
  if (Math.min(tokens, windowTokens) - AUTO_COMPACT_BUFFER_TOKENS < point) return null;
  return { pct, windowTokens: tokens };
}

// ── The row ccd reads (Overlord W1 sandbox, Task 2; spec §3.6 H1, index question 12) ──────────────────────────────────
//
// `launchRowOf`, the ONE projection of a role's launch profile into the row ccd reads, lives in `shared/launchRow.ts` since
// own lists W1a (spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md` §4.2), so the test box can
// compose the same row; this file re-exports it and its words, so every caller is unchanged. The digest stays here, because
// a sha256 needs `node:crypto`, and it hashes `launchRowTextOf`, the one text every host hashes.
export {
  LAUNCH_HOOK_COMMAND, LAUNCH_HOOK_TIMEOUT_S, LAUNCH_STATUSLINE_COMMAND, launchRowOf, launchRowTextOf,
} from '../../../shared/launchRow.js';

/** The sha256 of the bytes `jq -cS ".[\"$role\"]"` prints for the role's row, its trailing newline included. */
export function launchDigestOf(role: FleetRole): string {
  return createHash('sha256').update(launchRowTextOf(role), 'utf8').digest('hex');
}
