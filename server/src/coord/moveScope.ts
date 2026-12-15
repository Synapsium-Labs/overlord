// The set of steps a span starts with, which a reader of moves holds a move against (coordinator unattended work, plan M1-3,
// spec 2026-12-12 §13), and the key that names a span's start (plan M2-3, review round 5's A1). Ring L1, context C5: pure, it
// imports one L0 type and nothing else. A move on a ticket outside the set is not a move of the span: a follow-up filed for a
// parked run leaves a ready step untouched.
import type { GenerationOutcome } from '../../../shared/continuity.js';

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

/** The start kind of a mint, by the outcome stored on the generation the mint REPLACED (call 5273's rule): the start kinds are
 *  enumerated here once, and a new outcome is a compile error. `overlord-readiness.ts#RESTART_OUTCOME_MAP` reads the same
 *  outcomes for another question (is it a restart), so it folds a swap and a wake into `restart`; this map keeps them apart,
 *  because a span that began with a swap is not one that began with a crash. `retired` and `unmeasured` read `unmeasured`, a
 *  word R1 reports apart. */
export const MINT_START_KIND_MAP = {
  renewed: 'renewal', swapped: 'swap', crashed: 'restart', woken: 'wake', 'woken-elsewhere': 'wake', cleared: 'clear',
  unmeasured: 'unmeasured', retired: 'unmeasured',
} as const satisfies Readonly<Record<GenerationOutcome, string>>;
/** Every start kind the start scope record stores: a mint's, a compaction end's and a turn's. */
export type StartKind = (typeof MINT_START_KIND_MAP)[GenerationOutcome] | 'compaction' | 'turn';
export const START_KINDS: readonly StartKind[] = [...new Set<StartKind>([...Object.values(MINT_START_KIND_MAP), 'compaction', 'turn'])];
export function isStartKind(v: unknown): v is StartKind { return typeof v === 'string' && (START_KINDS as readonly string[]).includes(v); }

/** What a writer or a reader of the start scope record has. A mint's `outcome` is the one stored on the generation it replaced,
 *  found by place in the line (`continuityStore.ts#outcomeBefore`), and null for a first mint, which has none; never the live
 *  row's own `outcome`, which is null while it is live. `startReportedAt` is the live row's own column. */
export type StartSource =
  | { readonly by: 'mint'; readonly outcome: GenerationOutcome | null; readonly startReportedAt: number }
  | { readonly by: 'compaction'; readonly lineAt: number }
  | { readonly by: 'turn'; readonly turnAt: number };

/** The one builder of the scope key `{ startKind, at }` (spec §13): every writer and reader of the record calls it, and none
 *  builds the pair itself (`stall-unattended-census.test.ts#START_KEY_USERS`). */
export function startKeyOf(s: StartSource): { startKind: StartKind; at: number } {
  if (s.by === 'compaction') return { startKind: 'compaction', at: s.lineAt };
  if (s.by === 'turn') return { startKind: 'turn', at: s.turnAt };
  return { startKind: s.outcome === null ? 'unmeasured' : MINT_START_KIND_MAP[s.outcome], at: s.startReportedAt };
}
