// The operator's two acts on a big call (D-8126), Seen and Overturn…, and the state they keep (ring L4). Moved whole from the
// Waiting on you list when the calls moved to the programme's Decisions tab (programme console C3; spec 2026-12-15 §6 call 7).
import { useState, type ReactNode } from 'react';
import type { CallView } from '../../../shared/api';
import { apiErrorText } from '../lib/refusalWords';
import { callRefusalText } from './callWords';
import { OverturnSheet, type OverturnSend } from './OverturnSheet';

/** The Seen door, as the screen is handed it (D-8126, `POST /api/calls/:id/seen`). */
export type CallSeen = (id: number) => Promise<unknown>;

/** The acts on the calls and the state they keep: Seen and Overturn…, each `null` where it is not offered, the calls whose Seen
 *  is in flight, and the refusals said on their rows. ONE copy, held above the lists that draw the calls, so a read that moves a
 *  call, or takes one away, loses none of it (review 2792 F1, F2). */
export interface CallActs {
  readonly seen: ((id: number) => void) | null;
  readonly overturn: ((call: CallView) => void) | null;
  readonly asked: ReadonlySet<number>;
  readonly refused: ReadonlyMap<number, string>;
}

/** The call acts and the Overturn sheet they open. Seen is asked once while in flight; a rejection (offline, `not-big`,
 *  `unknown-call`) frees it and is said on the call's row, because the server sends no frame on a refusal. The sheet holds the
 *  call it was opened on, so it stays, with its typed note, when that call leaves the list; the caller draws it where no
 *  re-read can unmount it. Neither act is offered where `current` is false. */
export function useCallActs(onSeen: CallSeen | undefined, onOverturn: OverturnSend | undefined, current: boolean): { acts: CallActs; sheet: ReactNode } {
  const [asked, setAsked] = useState<ReadonlySet<number>>(() => new Set());
  const [refused, setRefused] = useState<ReadonlyMap<number, string>>(() => new Map());
  const [overturning, setOverturning] = useState<CallView | null>(null);
  const seen = !current || onSeen === undefined ? null : (id: number): void => {
    setAsked((was) => new Set(was).add(id));
    setRefused((was) => { if (!was.has(id)) return was; const next = new Map(was); next.delete(id); return next; });
    onSeen(id).catch((err: unknown) => {
      setAsked((was) => { const next = new Set(was); next.delete(id); return next; });
      setRefused((was) => new Map(was).set(id, callRefusalText(err) ?? apiErrorText(err)));
    });
  };
  const overturn = !current || onOverturn === undefined ? null : setOverturning;
  const sheet = overturning !== null && onOverturn !== undefined
    ? <OverturnSheet key={overturning.id} call={overturning} send={onOverturn} onClose={() => setOverturning(null)} />
    : null;
  return { acts: { seen, overturn, asked, refused }, sheet };
}
