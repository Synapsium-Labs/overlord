// Renew now's requests, one per session (Renew now for the Overlord, wave 410): L4. The request outlives the session screen
// (the app keys the screen by session, so a switch unmounts it), so a session drawn again still reads Requested and sends
// nothing more. It decides nothing: every move is `renewRequest.ts`'s (L1), and the ladder it reads is the Overlord store's.
//
//   * `beginRenew` and `settleRenew` are the press and the door's answer (`SessionFlows`' run sends it and says the toast).
//   * `useRenewWatch` feeds each frame the session screen draws to `observeRenew`, and reads the ladder at once when the
//     Overlord's advance is seen. A frame the screen never draws is not seen
//     (`docs/superpowers/programs/overlord/w410-renew-control.md`).
//   * `useRenewRow` is what the row says, for the card; `renewRowNow` is the same answer read at the moment a command runs,
//     for the gate (`sessionMenu`), so two presses in one frame never send two requests.
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { FleetSession } from '../../../shared/api';
import { sessionGenerationOf, sessionNotVerifiedOf } from '../../../shared/sessionGeneration';
import { overlordRole } from '../fleet/sessionFacts';
import {
  RENEW_ROW_NONE, observeRenew, renewPressedOf, renewRowOf, type LadderAnswer, type RenewDoor, type RenewRequest, type RenewRow,
} from './renewRequest';
import { useOverlordStore, type OverlordState } from '../stores/overlord';

interface RenewRequestsState {
  readonly bySession: Readonly<Record<string, RenewRequest>>;
}

export const useRenewRequests = create<RenewRequestsState>()(() => ({ bySession: {} }));

function put(id: string, r: RenewRequest | null): void {
  useRenewRequests.setState((s) => {
    const next = { ...s.bySession };
    if (r === null) delete next[id];
    else next[id] = r;
    return { bySession: next };
  });
}

const requestOf = (id: string): RenewRequest | null => useRenewRequests.getState().bySession[id] ?? null;

/** The Overlord store's ladder as the outcome reads it: the newest answer's value, kept by a failed read after it, and the
 *  number of the call it answered. */
const ladderAnswerOf = (s: Pick<OverlordState, 'ladder' | 'ladderSeq'>): LadderAnswer =>
  ({ seq: s.ladderSeq, value: s.ladder.state === 'answered' || s.ladder.state === 'stale' ? s.ladder.value : null });

let presses = 0;

/** A press of Renew now for `session`, on the generation it reads: the request waits from here (null: no live generation, so
 *  nothing is sent). The caller has asked the gate. */
export function beginRenew(session: FleetSession): number | null {
  const pressed = renewPressedOf(sessionGenerationOf(session));
  if (pressed === null) return null;
  presses += 1;
  put(session.id, { kind: 'waiting', press: presses, pressed, door: 'sent', walked: false, inFlight: false });
  return presses;
}

/** The renew door's answer to press `press` (review 6537 G1: the door is the authority for a press): `live` (recorded while
 *  the continuity row was live) or `pending` (refused `renew-pending`: the server already holds one, and the answer names no
 *  mode), each kept on a request still waiting; or `ended` (answered as shadow, or refused for another reason: nothing waits).
 *  An answer of an earlier press moves nothing. */
export function settleRenew(id: string, press: number, answer: Exclude<RenewDoor, 'sent'> | 'ended'): void {
  const now = requestOf(id);
  if (now === null || now.press !== press) return;
  if (answer === 'ended') put(id, null);
  else if (now.kind === 'waiting' && now.door !== answer) put(id, { ...now, door: answer });
}

/** What the row says for `session` now, read outside React (the command gate, at the moment it runs). */
export function renewRowNow(session: FleetSession | null): RenewRow {
  if (session === null) return RENEW_ROW_NONE;
  return renewRowOf(requestOf(session.id), sessionGenerationOf(session), ladderAnswerOf(useOverlordStore.getState()), sessionNotVerifiedOf(session));
}

/** What the row says for `session`, for the card. */
export function useRenewRow(session: FleetSession | null): RenewRow {
  const request = useRenewRequests((s) => (session === null ? undefined : s.bySession[session.id]));
  const ladder = useOverlordStore((s) => s.ladder);
  const ladderSeq = useOverlordStore((s) => s.ladderSeq);
  return useMemo(
    () => (session === null ? RENEW_ROW_NONE
      : renewRowOf(request ?? null, sessionGenerationOf(session), ladderAnswerOf({ ladder, ladderSeq }), sessionNotVerifiedOf(session))),
    [session, request, ladder, ladderSeq],
  );
}

/** Feed every frame the session screen draws to the request, and read the ladder at once when the Overlord's advance is seen. */
export function useRenewWatch(session: FleetSession | null): void {
  const request = useRenewRequests((s) => (session === null ? undefined : s.bySession[session.id]));
  useEffect(() => {
    if (session === null || request === undefined) return;
    const overlord = useOverlordStore.getState();
    const step = observeRenew(request, sessionGenerationOf(session), overlordRole(session), overlord.ladderIssued(), sessionNotVerifiedOf(session));
    if (step.next !== request) put(session.id, step.next);
    if (step.readLadder) void overlord.refresh();
  }, [session, request]);
}
