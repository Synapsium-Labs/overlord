import {
  LANE_NOT_READY_REASONS, REGISTRY_ID_MAX_CHARS, isSessionIdShape, AUTH_UNSUPPORTED_REASONS, type AccountOutcome,
} from '../../../shared/api.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import type { AccountOpResult } from './ops.js';

/**
 * THE READING OF ONE ACCOUNT OP (spec §10, §13.1; D-5511, D-5518, D-7739): what one run of an `AccountOps` verb means,
 * as a refusal word or a good end, pure.
 *
 * A REFUSAL IS A WORD, NEVER THE VERB'S SENTENCE. The verb's envelope names a code and a sentence that can carry paths
 * and commands; only the code crosses, mapped to a route word, or `lane-act-refused` with the code as `verbCode` when it
 * is a plain word. An unknown outcome (a timeout, a lost answer, an output past its cap) is said so.
 *
 * L1 (context C1): imports types and the shared vocabulary only. The lane routes (`routes.ts`, L4) and the settings
 * writers (`settingWriters.ts`) both read a run through it, so neither imports the other for it.
 */

/** What one run means for the route: the act ran to a good end, or the refusal word to answer, its extra fields, and
 *  the audit row's outcome. */
export type RouteOutcome =
  | { kind: 'ok' }
  | { kind: 'refuse'; word: RouteRefusal; extra: Readonly<Record<string, RefusalExtra>>; audit: Exclude<AccountOutcome, 'ok'> };
/** A refusal's extra field: a word, a fact the box measured, or the session ids it named. */
export type RefusalExtra = string | boolean | readonly string[];

/** A verb's code as a word: the verbs' own codes are kebab words (`_acct_refuse`'s second argument). */
const VERB_CODE_RE = /^[a-z][a-z0-9-]{0,47}$/;

/** The verb's one JSON document, read whole: the verbs answer one; a line of output before it is tolerated by reading
 *  the last line too. Null when neither is a JSON object. */
export function answerOf(stdout: string): Record<string, unknown> | null {
  const text = stdout.trim();
  for (const candidate of [text, text.slice(text.lastIndexOf('\n') + 1)]) {
    try {
      const j: unknown = JSON.parse(candidate);
      if (typeof j === 'object' && j !== null && !Array.isArray(j)) return j as Record<string, unknown>;
    } catch { /* not this candidate */ }
  }
  return null;
}

/** The verb's refusal envelope (`{ok: false, error, reason?, detail, …}`), or null. Only the code and the named facts
 *  are read by the callers; the sentence never is. */
function envelopeOf(stdout: string): (Record<string, unknown> & { error: string }) | null {
  const j = answerOf(stdout);
  return j !== null && j['ok'] === false && typeof j['error'] === 'string' ? j as Record<string, unknown> & { error: string } : null;
}

/** The most session ids a refusal names. */
export const SESSIONS_MAX = 64;
/** The session ids a verb's refusal named, held to the session-id shape (and the registry's length cap) for the screen
 *  to list; anything else is dropped. Display only: no id here is ever composed into an argv. */
export const sessionIdsOf = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && x.length <= REGISTRY_ID_MAX_CHARS && isSessionIdShape(x)).slice(0, SESSIONS_MAX)
    : [];

/** The verb codes that cross as a route word of the same spelling (D-7739), with nothing but the word. */
const SAME_WORD = new Set<string>([
  'lane-busy', 'last-enabled-home', 'key-charset', 'key-rejected', 'token-unverified', 'upstream', 'last-home-able',
  'auth-in-progress', 'not-discardable', 'not-a-token-lane', 'bad-stated', 'duplicate-id', 'org-looks-like-an-id',
  // The sign-in verbs' (A21, D-7793).
  'bad-code', 'code-already-sent', 'no-auth-attempt', 'not-a-sign-in-lane',
] satisfies RouteRefusal[]);

/** The route's reading of one run (pure). */
export function routeOutcomeOf(r: AccountOpResult): RouteOutcome {
  switch (r.kind) {
    case 'exited': {
      if (r.code === 0) return { kind: 'ok' };
      const env = envelopeOf(r.stdout);
      if (env === null) return { kind: 'refuse', word: 'lane-act-refused', extra: {}, audit: 'failed' };
      switch (env.error) {
        case 'not-ready': {
          const reason: Record<string, string> =
            typeof env.reason === 'string' && (LANE_NOT_READY_REASONS as readonly string[]).includes(env.reason)
              ? { reason: env.reason } : {};
          return { kind: 'refuse', word: 'not-ready', extra: reason, audit: 'refused' };
        }
        case 'unknown-id': return { kind: 'refuse', word: 'not-found', extra: {}, audit: 'refused' };
        // The removal's census (spec §11.2, N3): the ids, never the sentence that lists them.
        case 'live-sessions':
          return { kind: 'refuse', word: 'live-sessions', extra: { sessions: sessionIdsOf(env['live']) }, audit: 'refused' };
        case 'sleeping-sessions':
          return { kind: 'refuse', word: 'sleeping-sessions', extra: { sessions: sessionIdsOf(env['sleeping']) }, audit: 'refused' };
        // G20: whether the config dir the box found is signed in, when it could tell; never the identity it named.
        case 'config-dir-exists': {
          const found = env['found'] as { signedIn?: unknown } | null | undefined;
          const signedIn: Record<string, RefusalExtra> =
            found !== null && typeof found === 'object' && typeof found.signedIn === 'boolean' ? { signedIn: found.signedIn } : {};
          return { kind: 'refuse', word: 'config-dir-exists', extra: signedIn, audit: 'refused' };
        }
        // A node that cannot run a sign-in (D-7750 (6)): the reason when it is one of the verb's words.
        case 'auth-unsupported-here': {
          const reason: Record<string, string> =
            typeof env.reason === 'string' && (AUTH_UNSUPPORTED_REASONS as readonly string[]).includes(env.reason)
              ? { reason: env.reason } : {};
          return { kind: 'refuse', word: 'auth-unsupported-here', extra: reason, audit: 'refused' };
        }
        default:
          if (SAME_WORD.has(env.error)) return { kind: 'refuse', word: env.error as RouteRefusal, extra: {}, audit: 'refused' };
          return {
            kind: 'refuse', word: 'lane-act-refused', audit: 'refused',
            extra: VERB_CODE_RE.test(env.error) ? { verbCode: env.error } : {},
          };
      }
    }
    // The box may have acted: the wrapper reconciled, and the screen re-reads.
    case 'timeout': case 'lost': case 'too-large':
      return { kind: 'refuse', word: 'outcome-unknown', extra: {}, audit: 'unknown' };
    // Nothing ran.
    case 'not-started': return { kind: 'refuse', word: 'unavailable', extra: {}, audit: 'failed' };
    case 'unsupported': return { kind: 'refuse', word: 'unsupported', extra: {}, audit: 'refused' };
    // The port's own bytes rule refused the secret (a caller that skipped the route's check): its word, not the shape's.
    case 'refused':
      return { kind: 'refuse', word: r.why === 'key-charset' ? 'key-charset' : 'bad-request', extra: {}, audit: 'refused' };
    default: return r satisfies never;
  }
}
