/** What may be said of an Overlord start's launch check (spec `docs/superpowers/specs/2026-12-21-overlord-launch-check-diagnosis-design.md`,
 *  ruling 1429). Ring L0, context K: pure vocabulary and one reader; the PWA bundles this file.
 *
 *  THE ONE REDACTING READER is {@link safeCheckOf}. The hold's record, the console, the start lane's stop item and the server log say
 *  a check through it and through nothing else, so each carries the check's name and one fixed word: never a path, a digest, file
 *  contents, an extra's name or the check's own detail. Both words are looked up in a closed list, so a value that is not one of
 *  them has nowhere to go. A build is said through {@link safeBuildOf} for the same reason: a report may name one in up to 32
 *  letters and digits, which is room for part of a digest. */
import { isClaudeVersion } from './claudeVersion.js';
import { RESEARCHER_SANDBOX_PROPERTIES, type SandboxProperty } from './overlord-sandbox.js';

/** Why a check failed: something beyond the profile, something of the profile missing, something present but not as the profile
 *  sets it, or the workspace check's one word. */
export type LaunchCheckReason = 'not-in-profile' | 'not-loaded' | 'differs-from-profile' | 'outside-workspace';
/** Each reason as the console and the stop item say it. */
const REASON_SAID: Readonly<Record<LaunchCheckReason, string>> = {
  'not-in-profile': 'not in the profile', 'not-loaded': 'not loaded', 'differs-from-profile': 'differs from the profile',
  'outside-workspace': 'outside the workspace',
};

/** A failed check, the shape a hold records and the holds read serves. */
export interface FailedCheck { readonly check: SandboxProperty; readonly reason: LaunchCheckReason }
/** A check that did not hold, with its one word: the reason it failed, or `unmeasured`, which is never a failure. */
export interface SafeCheck { readonly check: SandboxProperty; readonly word: LaunchCheckReason | 'unmeasured' }

const isCheck = (v: unknown): v is SandboxProperty => (RESEARCHER_SANDBOX_PROPERTIES as readonly unknown[]).includes(v);
const isReason = (v: unknown): v is LaunchCheckReason => typeof v === 'string' && Object.hasOwn(REASON_SAID, v);

/** The one redacting reader: a check's name and its word when both are of the closed lists, else null. */
export function safeCheckOf(check: unknown, word: unknown): SafeCheck | null {
  return isCheck(check) && (word === 'unmeasured' || isReason(word)) ? { check, word } : null;
}

/** The checks of a verdict that did not hold, each through the one reader. */
export function unheldChecksOf(properties: readonly { readonly property: string; readonly state: 'held' | 'failed' | 'unmeasured'; readonly reason?: string }[]): readonly SafeCheck[] {
  return properties.flatMap((p) => {
    const c = p.state === 'held' ? null : safeCheckOf(p.property, p.state === 'failed' ? p.reason : p.state);
    return c === null ? [] : [c];
  });
}

/** The failed ones, as a hold records them. An unmeasured check is left out: it never holds an account. */
export function failedChecksOf(checks: readonly SafeCheck[]): readonly FailedCheck[] {
  return checks.flatMap((c) => (c.word === 'unmeasured' ? [] : [{ check: c.check, reason: c.word }]));
}

/** Recorded checks read back, from the hold's column or the holds read: the ones this build knows, and whether any entry (or the
 *  whole value) was not one, so a reader never passes a part for the whole. */
export function recordedChecksOf(raw: unknown): { readonly checks: readonly FailedCheck[]; readonly unread: boolean } {
  if (!Array.isArray(raw)) return { checks: [], unread: true };
  const known = (raw as readonly unknown[]).flatMap((e) => {
    const r = typeof e === 'object' && e !== null ? (e as { check?: unknown; reason?: unknown }) : {};
    const c = safeCheckOf(r.check, r.reason);
    return c === null ? [] : failedChecksOf([c]);
  });
  return { checks: known, unread: known.length !== raw.length };
}

/** What the settle found of a start it stopped: the build its report names, and every check that did not hold. The stop item says
 *  these and never judges the stored report again, so a later release or list cannot change what the start was stopped for. */
export interface StopFindings { readonly build: string | null; readonly checks: readonly [SafeCheck, ...SafeCheck[]] }
/** Findings through the one reader, both as they are recorded and as they are read back: null when there is no check, or any entry
 *  is not one this build knows, so a part is never taken for the whole. */
export function stopFindingsOf(raw: unknown): StopFindings | null {
  const r = typeof raw === 'object' && raw !== null ? (raw as { build?: unknown; checks?: unknown }) : {};
  if (!Array.isArray(r.checks)) return null;
  const [first, ...rest] = (r.checks as readonly unknown[]).map((e) => {
    const c = typeof e === 'object' && e !== null ? (e as { check?: unknown; word?: unknown }) : {};
    return safeCheckOf(c.check, c.word);
  });
  if (first === undefined || first === null || rest.includes(null)) return null;
  return { build: safeBuildOf(r.build), checks: [first, ...(rest as SafeCheck[])] };
}

/** A check as a person reads it: `tools failed (not in the profile)`, or `skills unmeasured`. */
export const checkSaid = (c: SafeCheck): string =>
  (c.word === 'unmeasured' ? `${c.check} unmeasured` : `${c.check} failed (${REASON_SAID[c.word]})`);
/** A check as the server log carries it, in the record's own words: `tools failed: not-in-profile`, or `skills unmeasured`. */
export const checkLogged = (c: SafeCheck): string => (c.word === 'unmeasured' ? checkSaid(c) : `${c.check} failed: ${c.word}`);

/** The server log's words for a stopped start: what its launch check came to on its build, then each check that did not hold. With
 *  no failed check it says the check was not measured in full, so an unmeasured check is never called failed. */
export const stopLogged = (sessionId: string, build: string | null, checks: readonly SafeCheck[]): string =>
  `the sandbox check ${failedChecksOf(checks).length > 0 ? 'failed' : 'was not measured in full'} for ${sessionId} on ${buildSaid(build)} (${checks.map(checkLogged).join('; ')})`;

/** A reported Claude Code build when it is a build's version, else null: nothing else a report names there is ever said. */
export const safeBuildOf = (v: unknown): string | null => (isClaudeVersion(v) ? v : null);
/** The build as a sentence names it. */
export const buildSaid = (build: string | null): string => (build === null ? 'an unread Claude Code build' : `Claude Code ${build}`);
