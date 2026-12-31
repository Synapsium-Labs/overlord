// The Atlassian CLI's row in the Kit page's Services part (Kit wave 23; ring L1, context C12): every sentence, every "does this
// show", and the readers of the twg doors' answers (`server/src/kit/twgRoutes.ts`). Pure: no React, no api, no clock. The server
// decides every act; these words only say what it answered.
import type { TwgServiceView } from '../../../shared/kit';
import type { TwgRefusal } from '../../../shared/refusal';
import { ApiError } from '../lib/apiError';
import { isOneOf, isRecord } from '../lib/wire';
import { bodyWordOf, readKit, signInRefusalText, type KitRead } from './kitWords';

export const TWG_WORDS = {
  title: 'Atlassian CLI',
  short: 'twg',
  signIn: 'Sign in',
  check: 'Check',
  signOut: 'Sign out',
  place: 'Place binary',
  placed: 'The Atlassian CLI was downloaded, checked and placed on the server.',
  cancel: 'Cancel sign-in',
  open: 'Open the Atlassian sign-in page',
  codeLabel: 'Your code',
  codeHelp: 'Open the Atlassian page, type this code there and approve. This page waits for the answer.',
  elsewhere: 'A sign-in is waiting. The code is shown only on the page that started it.',
  noAddress: 'The server sent no usable address. Cancel the sign-in, then try again.',
  pollFailed: 'The state of the sign-in could not be read. Trying again.',
  signedIn: 'Signed in.',
  timedOut: 'The sign-in ran out of time. Press Sign in to get a new code.',
  ended: 'The sign-in is no longer running. Press Sign in to start again.',
  cancelled: 'Sign-in cancelled.',
  nothingToCancel: 'There was no sign-in to cancel.',
  signedOut: 'Signed out. The sign-in files on the server were removed.',
  signedOutUnconfirmed: 'The sign-in files on the server were removed. Atlassian did not confirm a sign-out.',
  unreadableAnswer: "The server's answer could not be read. Try again.",
} as const;

// ─── The facts ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const BINARY_WORDS: Readonly<Record<TwgServiceView['binary'], string>> = {
  placed: 'placed on the server',
  unplaced: 'not placed on the server yet',
  mismatch: 'the file on the server is not the pinned one',
  unmeasured: 'the file on the server could not be checked',
};

const NOT_HERE = "the agent is not on this server's addresses, which is not proof that it is another machine";
const LINK_WORDS: Readonly<Record<TwgServiceView['link'], string>> = {
  local: 'this server runs its sessions itself',
  same: "the agent is on this server's own host",
  unproven: NOT_HERE,
  forwarded: NOT_HERE,
  unmeasured: 'where the agent runs could not be measured',
  'no-link': 'no agent is connected',
};

export const twgReleaseLine = (v: TwgServiceView): string => `Version ${v.release}, ${BINARY_WORDS[v.binary]}. Server platform: ${v.platform}.`;
export const twgLinkLine = (v: TwgServiceView): string => `Agent link: ${LINK_WORDS[v.link]} (${v.link}).`;

/** The release's update policy: a warned line for `warn` and `refuse`, naming the version it asks for when the server said it, a quiet
 *  note for `unmeasured`, nothing when clear. */
export function twgPolicyLineOf(v: Pick<TwgServiceView, 'policy' | 'minimum'>): { readonly tone: 'warn' | 'quiet'; readonly text: string } | null {
  const asks = v.minimum === undefined ? '' : ` It asks for ${v.minimum} or newer.`;
  switch (v.policy) {
    case 'clear': return null;
    case 'warn': return { tone: 'warn', text: `Atlassian's update policy warns about this version: capture a newer twg.${asks}` };
    case 'refuse': return { tone: 'warn', text: `Atlassian's update policy refuses this version: capture a newer twg.${asks}` };
    case 'unmeasured': return { tone: 'quiet', text: "Atlassian's update policy could not be read." };
  }
}

// ─── The state line and the buttons ────────────────────────────────────────────────────────────────────────────────────

/** What a Check answered. `unmeasured`: the CLI's one answer for an expired sign-in and for none at all (D-10046). */
export type TwgSeen = 'signed-in' | 'unmeasured' | 'signed-out';
const SEEN: readonly TwgSeen[] = ['signed-in', 'unmeasured', 'signed-out'];

/** The state line. The view cannot say whether anyone is signed in, so before a Check it says so. */
export function twgStateLine(seen: TwgSeen | null, waiting: boolean): string {
  if (waiting) return 'Sign-in waiting for your approval.';
  switch (seen) {
    case null: return 'Sign-in not checked in this page view.';
    case 'signed-in': return 'Signed in.';
    case 'unmeasured': return 'Not signed in, or the sign-in expired: the server cannot tell which yet.';
    case 'signed-out': return 'Not signed in.';
  }
}

const SIGN_IN_OFF: Readonly<Record<NonNullable<TwgServiceView['signIn']>, string>> = {
  'twg-sessions-here': "Sign in is off: sessions run on this server's own host, so they could read the signed-in files.",
  'twg-staging-unpassed': 'Sign in is off: the staging test has not passed for this version.',
  'twg-platform-unsupported': 'Sign in is off: this version of the CLI runs on Linux x64 only.',
};

export interface TwgButtons {
  readonly signInOff: boolean;
  /** Why Sign in is off, or null. */
  readonly reason: string | null;
  /** Check, Sign out and Place binary are held while a sign-in waits. */
  readonly othersOff: boolean;
  readonly cancel: boolean;
  /** Place binary shows unless the server measured the pinned file standing there. */
  readonly place: boolean;
}

export function twgButtonsOf(view: TwgServiceView, waiting: boolean): TwgButtons {
  return {
    signInOff: waiting || view.signIn !== null,
    reason: view.signIn === null ? null : SIGN_IN_OFF[view.signIn],
    othersOff: waiting,
    cancel: waiting,
    place: view.binary !== 'placed',
  };
}

export const TWG_POLL_MS = 3000;
/** The poll's cadence: only while a sign-in waits. */
export const twgPollMsOf = (waiting: boolean): number | null => (waiting ? TWG_POLL_MS : null);

// ─── Refusals ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Which tap places the key: Repair refuses while the box runs another release than the one last installed, and Apply release shows only then. */
const KEY_CURE = 'On the test box card, press Apply release if it is offered, otherwise Repair. If the card could not read the last install, read it again first. A box set up by hand must be connected on that card first.';

/** Keyed by the twg vocabulary, so a word added to `TWG_REFUSALS` without a sentence is a compile error. */
export const TWG_REFUSAL_WORDS: Readonly<Record<TwgRefusal, string>> = {
  'twg-input-refused': 'An input was not in the form the Atlassian CLI takes.',
  'twg-op-refused': 'That operation is not one the Atlassian CLI is allowed to run.',
  'twg-file-refused': 'That file is not one the Atlassian CLI is allowed to use.',
  'twg-role-refused': 'That role is not allowed to use the Atlassian CLI.',
  'twg-upgrade-required': 'Atlassian refuses this version of the CLI. Capture a newer twg.',
  'twg-binary-unplaced': 'The Atlassian CLI is not placed on the server yet.',
  'twg-busy': 'The Atlassian CLI is busy with a sign-in or other calls. Wait, then try again.',
  'twg-sessions-here': "Sessions run on this server's own host, so signing in is off.",
  'twg-platform-unsupported': 'This version of the CLI runs on Linux x64 only.',
  'twg-release-mismatch': 'This is not the version of the CLI that this server pins.',
  'twg-box-not-applied': 'The test box has not applied its release yet. Press Apply release on the test box card, then try again.',
  'twg-staging-unpassed': 'The staging test has not passed for this version.',
  'twg-signing-off': "This server's signing is switched off, so nothing can be sent to the test box.",
  'twg-box-key-missing': `The test box does not hold this server's key. ${KEY_CURE}`,
  'twg-box-key-mismatch': `The test box holds another server's key. ${KEY_CURE}`,
  'twg-pty-missing': 'The test box has not built the terminal module of its release. Its card says why; try again once it has.',
  'twg-box-busy': 'The test box is busy with a test run, a capture or an update. Wait, then try again.',
  'twg-box-unwritable': "The test box could not write the run's files, or clear the last run's. On the test box card, press Apply release if it is offered, otherwise Repair. Then try again.",
  'twg-box-unreadable': "The test box's service could not read what the run shows, so the run was stopped. The service must be restarted since its last release was applied: on the test box card, press Apply release if it is offered, otherwise Repair. Then try again.",
  'twg-staging-stopped': 'The run was stopped before its code was shown.',
  'twg-contract-unmeasured': "The CLI's answers are not recorded for every operation of this version, so there is nothing to test against.",
  'twg-frame-refused': "The test box did not accept this server's request. Try again.",
  'twg-usage': 'The Atlassian CLI did not accept what the server asked it to do.',
  'twg-sign-in-unreadable': "The Atlassian CLI's sign-in prompt could not be read. Try again.",
  'twg-unreadable': 'The Atlassian CLI, or its answer, could not be read. Try again.',
  'twg-binary-mismatch': 'The Atlassian CLI on the server is not the pinned one. Place it again.',
};

/** A word in words: the twg words, else the service and kit doors' own (`service-unreachable`, the account gate's), else the
 *  generic one. The raw word is never drawn. */
export function twgRefusalText(word: string | null): string {
  const own: Readonly<Record<string, string>> = TWG_REFUSAL_WORDS;
  return word !== null && Object.hasOwn(own, word) ? own[word]! : signInRefusalText(word);
}

/** A twg door's refusal in words. */
export function twgRefusalOf(err: unknown): string {
  return twgRefusalText(err instanceof ApiError ? bodyWordOf(err.body) : null);
}

// ─── The doors' answers ────────────────────────────────────────────────────────────────────────────────────────────────

/** The device prompt. It is shown from component state and kept nowhere else. `expiresAt` is when the code stops working. */
export interface TwgPrompt { readonly url: string; readonly code: string; readonly expiresAt: number | null }

/** When the code stops working, as either sign-in door says it, or null: then no countdown is drawn. */
function codeEndOf(body: Readonly<Record<string, unknown>>): number | null {
  const { expiresAt } = body;
  return typeof expiresAt === 'number' && Number.isFinite(expiresAt) ? expiresAt : null;
}

const SIGN_IN_ORIGIN = 'https://auth.atlassian.com';
const SIGN_IN_PATH = '/oauth/activate';

/** The sign-in door's answer, or null: only an https address on Atlassian's own activation page is ever offered to open. */
export function twgPromptOf(body: unknown): TwgPrompt | null {
  if (!isRecord(body) || body['ok'] !== true || typeof body['url'] !== 'string' || typeof body['code'] !== 'string') return null;
  const code = body['code'];
  if (code === '' || code.length > 64) return null;
  try {
    const u = new URL(body['url']);
    if (u.origin !== SIGN_IN_ORIGIN || u.pathname !== SIGN_IN_PATH || u.username !== '' || u.password !== '') return null;
    return { url: u.href, code, expiresAt: codeEndOf(body) };
  } catch { return null; }
}

/** The state door's answer: this console session's flow. */
export type TwgFlowState =
  | { readonly state: 'none' | 'signed-in' | 'timed-out' }
  | { readonly state: 'waiting'; readonly expiresAt: number | null }
  | { readonly state: 'failed'; readonly word: string | null };

export function twgFlowOf(body: unknown): TwgFlowState | null {
  if (!isRecord(body) || body['ok'] !== true) return null;
  const s = body['state'];
  if (s === 'failed') return { state: 'failed', word: typeof body['word'] === 'string' ? body['word'] : null };
  if (s === 'waiting') return { state: 'waiting', expiresAt: codeEndOf(body) };
  return isOneOf(['none', 'signed-in', 'timed-out'] as const, s) ? { state: s } : null;
}

export const readKitTwgFlow = (status: number, body: unknown): KitRead<TwgFlowState> => readKit(status, body, twgFlowOf);

/** How a waited-for flow ended, in words, or null while it waits. */
export function twgEndOf(flow: TwgFlowState): { readonly tone: 'quiet' | 'warn'; readonly text: string } | null {
  switch (flow.state) {
    case 'waiting': return null;
    case 'signed-in': return { tone: 'quiet', text: TWG_WORDS.signedIn };
    case 'timed-out': return { tone: 'warn', text: TWG_WORDS.timedOut };
    case 'failed': return { tone: 'warn', text: twgRefusalText(flow.word) };
    case 'none': return { tone: 'warn', text: TWG_WORDS.ended };
  }
}

/** Check's answer, or null for one this console cannot read. */
export function twgSeenOf(body: unknown): TwgSeen | null {
  return isRecord(body) && body['ok'] === true && isOneOf(SEEN, body['state']) ? body['state'] : null;
}

/** The line under Check's button: nothing for a readable answer (the state line says it). */
export const twgCheckSaid = (body: unknown): readonly string[] => (twgSeenOf(body) === null ? [TWG_WORDS.unreadableAnswer] : []);

/** True when sign-out answered: the files are gone whether or not Atlassian confirmed. */
export const twgSignedOut = (body: unknown): boolean => isRecord(body) && body['ok'] === true && typeof body['loggedOut'] === 'boolean';

export function twgSignOutSaid(body: unknown): readonly string[] {
  if (!twgSignedOut(body)) return [TWG_WORDS.unreadableAnswer];
  return [(body as { loggedOut: boolean }).loggedOut ? TWG_WORDS.signedOut : TWG_WORDS.signedOutUnconfirmed];
}

export const twgPlaceSaid = (body: unknown): readonly string[] =>
  [isRecord(body) && body['ok'] === true && body['binary'] === 'placed' ? TWG_WORDS.placed : TWG_WORDS.unreadableAnswer];

export function twgCancelSaid(body: unknown): readonly string[] {
  if (!isRecord(body) || body['ok'] !== true || typeof body['cancelled'] !== 'boolean') return [TWG_WORDS.unreadableAnswer];
  return [body['cancelled'] ? TWG_WORDS.cancelled : TWG_WORDS.nothingToCancel];
}
