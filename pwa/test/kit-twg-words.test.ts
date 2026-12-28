// The words and readers of the Atlassian CLI's row (Kit wave 23; `kit/kitTwgWords.ts`, ring L1), and the two readers beside it in
// `kit/kitWords.ts`: the services answer's optional `twg` and the store answer's `gatewayCli`.
import { describe, expect, it } from 'vitest';
import type { TwgServiceView } from '../../shared/kit';
import { TWG_REFUSALS, type TwgRefusal } from '../../shared/refusal';
import { ApiError } from '../src/lib/apiError';
import {
  TWG_REFUSAL_WORDS, TWG_WORDS as W, twgButtonsOf, twgCancelSaid, twgCheckSaid, twgEndOf, twgFlowOf, twgLinkLine, twgPlaceSaid, twgPolicyLineOf,
  twgPollMsOf, twgPromptOf, twgRefusalOf, twgRefusalText, twgReleaseLine, twgSeenOf, twgSignedOut, twgSignOutSaid, twgStateLine,
  readKitTwgFlow,
} from '../src/kit/kitTwgWords';
import { gatewayCliLineOf, kitAnswerOf, servicesAnswerOf, signInRefusalText } from '../src/kit/kitWords';

const view = (over: Partial<TwgServiceView> = {}): TwgServiceView =>
  ({ release: '1.0.0', binary: 'placed', link: 'unproven', platform: 'linux-x64', signIn: null, policy: 'clear', ...over });

describe('the facts', () => {
  it.each<[TwgServiceView['link'], RegExp]>([
    ['local', /this server runs its sessions itself/],
    ['same', /the agent is on this server's own host/],
    ['unproven', /not on this server's addresses, which is not proof that it is another machine/],
    ['forwarded', /not on this server's addresses, which is not proof that it is another machine/],
    ['unmeasured', /could not be measured/],
    ['no-link', /no agent is connected/],
  ])('the link word %s is said in words, with the raw word', (link, words) => {
    const line = twgLinkLine(view({ link }));
    expect(line).toMatch(words);
    expect(line.endsWith(`(${link}).`)).toBe(true);
  });

  it('the version line names the version, the binary state and the platform', () => {
    expect(twgReleaseLine(view())).toBe('Version 1.0.0, placed on the server. Server platform: linux-x64.');
    for (const binary of ['unplaced', 'mismatch', 'unmeasured'] as const) expect(twgReleaseLine(view({ binary }))).not.toContain(' placed on the server.');
  });

  it('only warn and refuse say to capture a newer twg; unmeasured is a quiet note; clear is nothing', () => {
    expect(twgPolicyLineOf({ policy: 'clear' })).toBeNull();
    expect(twgPolicyLineOf({ policy: 'warn' })).toMatchObject({ tone: 'warn', text: expect.stringMatching(/capture a newer twg\.$/) });
    expect(twgPolicyLineOf({ policy: 'refuse' })).toMatchObject({ tone: 'warn', text: expect.stringMatching(/capture a newer twg\.$/) });
    const quiet = twgPolicyLineOf({ policy: 'unmeasured' })!;
    expect(quiet.tone).toBe('quiet');
    expect(quiet.text).not.toContain('capture');
  });

  it('names the version the policy asks for when the server said it', () => {
    for (const policy of ['warn', 'refuse'] as const) expect(twgPolicyLineOf({ policy, minimum: '1.6.0' })!.text).toMatch(/It asks for 1\.6\.0 or newer\.$/);
  });

  it('Place binary shows unless the pinned file was measured standing, and its answer is read, never assumed', () => {
    expect(twgButtonsOf(view(), false).place).toBe(false);
    for (const binary of ['unplaced', 'mismatch', 'unmeasured'] as const) expect(twgButtonsOf(view({ binary }), false).place, binary).toBe(true);
    expect(twgPlaceSaid({ ok: true, binary: 'placed' })).toEqual([W.placed]);
    for (const bad of [null, 'x', { ok: true }, { ok: false, binary: 'placed' }]) expect(twgPlaceSaid(bad)).toEqual([W.unreadableAnswer]);
  });
});

describe('the state line and the buttons', () => {
  it('claims no sign-in before a Check', () => {
    expect(twgStateLine(null, false)).toBe('Sign-in not checked in this page view.');
    expect(twgStateLine('signed-in', false)).toBe('Signed in.');
    expect(twgStateLine('unmeasured', false)).toBe('Not signed in, or the sign-in expired: the server cannot tell which yet.');
    expect(twgStateLine('signed-out', false)).toBe('Not signed in.');
    expect(twgStateLine('signed-out', true)).toBe('Sign-in waiting for your approval.');
  });

  it('Sign in is on only with no reason and no wait; Cancel only while waiting', () => {
    expect(twgButtonsOf(view(), false)).toEqual({ signInOff: false, reason: null, othersOff: false, cancel: false, place: false });
    expect(twgButtonsOf(view(), true)).toEqual({ signInOff: true, reason: null, othersOff: true, cancel: true, place: false });
    for (const signIn of ['twg-sessions-here', 'twg-staging-unpassed', 'twg-platform-unsupported'] as const) {
      const b = twgButtonsOf(view({ signIn }), false);
      expect(b.signInOff).toBe(true);
      expect(b.reason).toMatch(/^Sign in is off: /);
    }
  });

  it('polls only while waiting', () => {
    expect(twgPollMsOf(true)).toBe(3000);
    expect(twgPollMsOf(false)).toBeNull();
  });
});

describe('refusals', () => {
  it('every twg word has its own sentence, with no raw word and no em dash', () => {
    for (const word of Object.keys(TWG_REFUSALS) as TwgRefusal[]) {
      const text = twgRefusalText(word);
      expect(text, word).toBe(TWG_REFUSAL_WORDS[word]);
      expect(text).not.toContain(word);
      expect(text).not.toContain('—');
    }
  });

  it("reads the gateway's and the account gate's words through the kit reader, and an unknown word generically", () => {
    for (const word of ['service-unreachable', 'auth-off', 'unauthenticated', 'step-up-required', 'internal', 'a-newer-word']) {
      expect(twgRefusalText(word)).toBe(signInRefusalText(word));
      expect(twgRefusalText(word)).not.toContain(word);
    }
    expect(twgRefusalOf(new ApiError(409, { ok: false, error: 'twg-busy' }))).toBe(TWG_REFUSAL_WORDS['twg-busy']);
    expect(twgRefusalOf(new Error('boom'))).toBe(signInRefusalText(null));
  });
});

describe('the doors’ answers', () => {
  const good = { ok: true, url: 'https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH', code: 'ABCD-EFGH', expiresAt: 5 };

  it('takes an address on the activation page only', () => {
    expect(twgPromptOf(good)).toEqual({ url: good.url, code: 'ABCD-EFGH', expiresAt: 5 });
    // No usable time is a code with no countdown, never no code.
    for (const expiresAt of [undefined, null, 'soon', Number.NaN]) {
      expect(twgPromptOf({ ...good, expiresAt })).toEqual({ url: good.url, code: 'ABCD-EFGH', expiresAt: null });
    }
    // Built here, not written out: a written user name in an address reads as an email address to the tree's own scan.
    const named = new URL(good.url);
    named.username = 'x';
    for (const url of [
      'http://auth.atlassian.com/oauth/activate', 'https://auth.atlassian.com.example.org/oauth/activate', 'https://example.org/oauth/activate',
      'https://auth.atlassian.com/oauth/other', named.href, 'https://auth.atlassian.com:8443/oauth/activate',
      'javascript:alert(1)', 'not an address',
    ]) expect(twgPromptOf({ ...good, url }), url).toBeNull();
    for (const bad of [null, 'unreadable', {}, { ...good, ok: false }, { ...good, code: '' }, { ...good, code: 3 }, { ...good, code: 'x'.repeat(65) }]) {
      expect(twgPromptOf(bad)).toBeNull();
    }
  });

  it('reads each flow state, and a refusal or a bad body is not a state', () => {
    for (const state of ['none', 'signed-in', 'timed-out'] as const) expect(twgFlowOf({ ok: true, state })).toEqual({ state });
    expect(twgFlowOf({ ok: true, state: 'waiting', expiresAt: 5 })).toEqual({ state: 'waiting', expiresAt: 5 });
    expect(twgFlowOf({ ok: true, state: 'waiting', expiresAt: null })).toEqual({ state: 'waiting', expiresAt: null });
    expect(twgFlowOf({ ok: true, state: 'waiting' })).toEqual({ state: 'waiting', expiresAt: null });
    expect(twgFlowOf({ ok: true, state: 'failed', word: 'twg-usage' })).toEqual({ state: 'failed', word: 'twg-usage' });
    for (const bad of [null, {}, { ok: true, state: 'other' }, { state: 'none' }]) expect(twgFlowOf(bad)).toBeNull();
    expect(readKitTwgFlow(200, { ok: true, state: 'none' })).toEqual({ kind: 'view', view: { state: 'none' } });
    expect(readKitTwgFlow(200, 'junk')).toEqual({ kind: 'unreadable' });
    expect(readKitTwgFlow(409, { ok: false, error: 'auth-off' })).toEqual({ kind: 'refused', word: 'auth-off' });
  });

  it('says how a waited-for flow ended', () => {
    expect(twgEndOf({ state: 'waiting', expiresAt: 5 })).toBeNull();
    expect(twgEndOf({ state: 'signed-in' })!.text).toBe(W.signedIn);
    expect(twgEndOf({ state: 'timed-out' })!.text).toBe(W.timedOut);
    expect(twgEndOf({ state: 'none' })!.text).toBe(W.ended);
    expect(twgEndOf({ state: 'failed', word: 'twg-usage' })!.text).toBe(TWG_REFUSAL_WORDS['twg-usage']);
  });

  it('reads Check, sign-out and cancel, malformed ones included', () => {
    for (const state of ['signed-in', 'unmeasured', 'signed-out'] as const) {
      expect(twgSeenOf({ ok: true, state })).toBe(state);
      expect(twgCheckSaid({ ok: true, state })).toEqual([]);
    }
    expect(twgSeenOf({ ok: true, state: 'maybe' })).toBeNull();
    expect(twgCheckSaid('unreadable')).toEqual([W.unreadableAnswer]);
    expect(twgSignOutSaid({ ok: true, loggedOut: true })).toEqual([W.signedOut]);
    expect(twgSignOutSaid({ ok: true, loggedOut: false })).toEqual([W.signedOutUnconfirmed]);
    expect(twgSignOutSaid({ ok: true })).toEqual([W.unreadableAnswer]);
    expect(twgSignedOut('unreadable')).toBe(false);
    expect(twgCancelSaid({ ok: true, cancelled: true })).toEqual([W.cancelled]);
    expect(twgCancelSaid({ ok: true, cancelled: false })).toEqual([W.nothingToCancel]);
    expect(twgCancelSaid(null)).toEqual([W.unreadableAnswer]);
  });
});

describe('the services and store readers', () => {
  const services = { v: 1, services: [] };

  it('reads twg whole; absent is no key', () => {
    expect(servicesAnswerOf({ ...services, twg: view() })).toEqual({ v: 1, services: [], twg: view() });
    expect('twg' in servicesAnswerOf(services)!).toBe(false);
    const asked = view({ policy: 'warn', minimum: '1.6.0' });
    expect(servicesAnswerOf({ ...services, twg: asked })!.twg).toEqual(asked);
    expect('minimum' in servicesAnswerOf({ ...services, twg: view() })!.twg!, 'an older server says none').toBe(false);
  });

  it('a malformed twg is left out and the services stay', () => {
    for (const twg of [null, 'x', {}, { ...view(), link: 'nearby' }, { ...view(), binary: 'gone' }, { ...view(), signIn: 'other' }, { ...view(), policy: 3 }, { ...view(), release: 1 }, { ...view(), minimum: 2 }]) {
      expect(servicesAnswerOf({ ...services, twg })).toEqual({ v: 1, services: [] });
    }
  });

  it("reads gatewayCli like the OAuth record, and draws its line", () => {
    const rec = { counts: { live: {}, shadow: { pass: 2 } }, since: 0, last: [{ at: 1, launch: { kind: 'fleet', id: 'launch-a' }, service: 'svc-a', tool: 't', lane: 'shadow', outcome: 'pass' }] };
    const store = { ok: true, seeded: true, seededAt: 1, packages: [], sources: [], layers: [] };
    const read = kitAnswerOf({ ...store, gatewayCli: rec })!;
    expect(gatewayCliLineOf(read.gatewayCli, new Date(0))).toMatch(/^Gateway, the Atlassian CLI \(shadow\): 2 calls since .*, 2 would pass$/);
    expect(gatewayCliLineOf(undefined)).toBeNull();
    expect('gatewayCli' in kitAnswerOf({ ...store, gatewayCli: { counts: 1 } })!).toBe(false);
  });
});
