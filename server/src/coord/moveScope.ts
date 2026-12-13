// The set of steps a span starts with, which a reader of moves holds a move against (coordinator unattended work, plan M1-3,
// spec 2026-12-12 §13). Ring L1, context C5: pure, it imports nothing. A move on a ticket outside the set is not a move of
// the span: a follow-up filed for a parked run leaves a ready step untouched.

/** The tickets a span's steps name, and whether the programme had no current phase at the span's start (then a phase declared
 *  is a move). Tickets are ascending and unique. */
export interface MoveScope { readonly tickets: readonly number[]; readonly noCurrentPhase: boolean }

/** The union of the ready list's tickets and the tickets of the episodes open at the span's start, deduplicated and ascending. */
export function moveScopeOf(readyTickets: readonly number[], openEpisodeTickets: readonly number[], hasCurrentPhase: boolean): MoveScope {
  return { tickets: [...new Set([...readyTickets, ...openEpisodeTickets])].sort((a, b) => a - b), noCurrentPhase: !hasCurrentPhase };
}

/** "No stored scope": every move of the session in the programme counts. ONLY M1-2's lead rule passes it, until a later wave
 *  stores a start scope; R1 reads the stored scope instead and removes this. */
export const UNSCOPED = Object.freeze({ kind: 'unscoped' as const });
