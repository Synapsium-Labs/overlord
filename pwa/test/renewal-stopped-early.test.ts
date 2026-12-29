// What a Renew now reads when ccd refuses it before the restart (#5670, spec
// `docs/superpowers/specs/2026-12-26-renewal-checks-design.md` section 3): the renewal did not happen, so the row never says Renewed.
// The frames are the ones the server sends for a refusal with the word `held`, measured in
// `server/test/continuity-renewal-acts.test.ts` ("a Renew now that ccd refuses as `held`"): the request stands on them until the
// usual pause is over. The last frame of each is the same one once the server holds no request. Fixture ids only.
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
  const over = { due: { kind: 'none' } } as const;
  const no = { notVerified: { why: 'no-record' } } as const;
  for (const overlord of [false, true]) it(`${overlord ? 'the Overlord' : 'an ordinary session'}: it waits while the server holds the request, then says nothing, and never Renewed`, () => {
    expect(rows([frame({ phase: 'renewing' }), frame(), frame(over)], overlord, false)).toEqual(['requested', 'requested', 'none']);
    expect(rows([frame({ phase: 'renewing' }), frame(no), frame({ ...no, ...over })], overlord, false)).toEqual(['requested', 'requested', 'none']);
    // A failed session is failed still, which the row says as it did.
    expect(rows([frame({ phase: 'renewing' }), frame({ phase: 'degraded' }), frame({ phase: 'degraded', ...over })], overlord, true))
      .toEqual(['requested', 'not-restored', 'not-restored']);
  });

  it('a renewal that happened does read Renewed, on the next number (the control)', () => {
    expect(rows([frame({ phase: 'renewing' }), frame({ n: 2, ...over })], false, false)).toEqual(['requested', 'renewed']);
  });
});
