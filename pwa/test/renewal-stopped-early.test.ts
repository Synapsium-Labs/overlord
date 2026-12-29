// What a Renew now reads when ccd refuses it before the restart (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 3): the renewal did not happen, so the row never says Renewed.
// The frames are the ones the server sends for a refusal with the word `held`, measured in
// `server/test/continuity-renewal-acts.test.ts` ("a Renew now that ccd refuses as `held`"): the request stands on both. The
// server keeps it for as long as renewal is live and the generation lasts, and asks ccd again after each usual pause, so no frame
// without it follows a refusal here. How long a refused request should live is the next slice's, `restart-when-idle`. Fixture ids only.
import { describe, expect, it } from 'vitest';
import { sessionGenerationOf, type SessionGeneration } from '../../shared/sessionGeneration';
import { observeRenew, renewRowOf, type RenewRequest } from '../src/session/renewRequest';

type Live = Extract<SessionGeneration, { kind: 'live' }>;
const OPERATOR = { kind: 'due', why: 'operator', cls: 'hard' } as const;
const frame = (over: Partial<Live> = {}): Live => ({ kind: 'live', term: 1, n: 1, due: OPERATOR, lane: 'live', ...over } as Live);
const NO_LADDER = { seq: 0, value: null };

/** What the row reads on each frame after a press on the first. */
function rows(frames: readonly Live[], overlord: boolean, degraded: boolean): string[] {
  let request: RenewRequest | null = { kind: 'waiting', press: 1, pressed: { term: 1, n: 1, degraded, stoppedAt: null, renewing: false }, door: 'live', walked: false, inFlight: false };
  return frames.map((f) => {
    const g = sessionGenerationOf({ generation: f });
    const mark = f.notVerified ?? null;
    if (request !== null) request = observeRenew(request, g, overlord, 0, mark).next;
    return renewRowOf(request, g, NO_LADDER, mark).kind;
  });
}

describe('a Renew now that ccd refused before the restart', () => {
  const no = { notVerified: { why: 'no-record' } } as const;
  for (const overlord of [false, true]) it(`${overlord ? 'the Overlord' : 'an ordinary session'}: it waits while the server holds the request, and never reads Renewed`, () => {
    expect(rows([frame({ phase: 'renewing' }), frame()], overlord, false)).toEqual(['requested', 'requested']);
    expect(rows([frame({ phase: 'renewing' }), frame(no)], overlord, false)).toEqual(['requested', 'requested']);
    // A failed session is failed still, which the row says as it did.
    expect(rows([frame({ phase: 'renewing' }), frame({ phase: 'degraded' })], overlord, true)).toEqual(['requested', 'not-restored']);
  });

  it('a renewal that happened does read Renewed, on the next number (the control)', () => {
    expect(rows([frame({ phase: 'renewing' }), frame({ n: 2, due: { kind: 'none' } })], false, false)).toEqual(['requested', 'renewed']);
  });
});
