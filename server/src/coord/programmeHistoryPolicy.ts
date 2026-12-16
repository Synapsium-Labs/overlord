// L1 policy, context Coordination: the paged history read's decisions (programme console C4; design 2026-12-15 §5.3, §6 call
// 10). The query's grammar, the cursor, the window each source is read through, and the merge of the sources' newest rows
// into one page. The reads are `programmeLifecycleActs.ts#historyPageOf`'s; this file makes no I/O.
//
// THE ORDER is newest first by (at, rank, id): `rank` orders the sources at one instant as the whole story orders them
// (`historyOf`: a programme event before a run's), then checkpoints, items raised, items settled and calls. A row is in the
// page after `before` iff its key is strictly below the cursor's, so a page never repeats a row and never skips one.
import {
  PROGRAMME_HISTORY_KINDS, PROGRAMME_HISTORY_PAGE_DEFAULT, PROGRAMME_HISTORY_PAGE_MAX, isProgrammeHistoryKind,
  type ProgrammeHistoryEvent, type ProgrammeHistoryKind,
} from '../../../shared/programmeLifecycle.js';

/** Each source's place among the events of one instant. An item has two: its raise and its settling. */
export const HISTORY_RANK = { lifecycle: 0, run: 1, checkpoint: 2, itemRaised: 3, itemSettled: 4, call: 5 } as const;
export type HistoryRank = (typeof HISTORY_RANK)[keyof typeof HISTORY_RANK];

export interface HistoryCursor { readonly at: number; readonly rank: number; readonly id: number }

export interface HistoryPageQuery {
  readonly limit: number;
  readonly before: HistoryCursor | null;
  readonly kinds: ReadonlySet<ProgrammeHistoryKind>;
}

/** The cursor's text: `<at>.<rank>.<id>`, each a non-negative integer. */
export const cursorText = (c: HistoryCursor): string => `${c.at}.${c.rank}.${c.id}`;

const NON_NEGATIVE = /^(0|[1-9][0-9]{0,15})$/;
const int = (s: string): number | null => (NON_NEGATIVE.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null);

/** The cursor a `before` names, or null for text that is not one. */
export function parseCursor(text: string): HistoryCursor | null {
  const parts = text.split('.');
  if (parts.length !== 3) return null;
  const [at, rank, id] = parts.map(int);
  if (at === null || rank === null || id === null || at === undefined || rank === undefined || id === undefined) return null;
  return { at, rank, id };
}

/** The query's verdict: the whole story (none of `limit`, `before`, `kinds` named, the read's answer before C4), one page, or
 *  refused with why. A value named twice is refused, never one of the two picked. */
export function parseHistoryQuery(q: Readonly<Record<string, unknown>>):
  { paged: false } | { paged: true; ok: true; query: HistoryPageQuery } | { paged: true; ok: false; detail: string } {
  const { limit, before, kinds } = q;
  if (limit === undefined && before === undefined && kinds === undefined) return { paged: false };
  const refuse = (detail: string) => ({ paged: true as const, ok: false as const, detail });
  let n = PROGRAMME_HISTORY_PAGE_DEFAULT;
  if (limit !== undefined) {
    const v = typeof limit === 'string' ? int(limit) : null;
    if (v === null || v < 1 || v > PROGRAMME_HISTORY_PAGE_MAX) return refuse(`limit is a whole number from 1 to ${PROGRAMME_HISTORY_PAGE_MAX}`);
    n = v;
  }
  let cursor: HistoryCursor | null = null;
  if (before !== undefined) {
    cursor = typeof before === 'string' ? parseCursor(before) : null;
    if (cursor === null) return refuse('before is a cursor a page of this read answered as next');
  }
  let set: ReadonlySet<ProgrammeHistoryKind> = new Set(PROGRAMME_HISTORY_KINDS);
  if (kinds !== undefined) {
    const words = typeof kinds === 'string' ? kinds.split(',') : null;
    if (words === null || words.length === 0 || !words.every(isProgrammeHistoryKind)) {
      return refuse(`kinds is a comma-separated list of ${PROGRAMME_HISTORY_KINDS.join(', ')}`);
    }
    set = new Set(words);
  }
  return { paged: true, ok: true, query: { limit: n, before: cursor, kinds: set } };
}

/** The window one source is read through, for a page after `before`: every row (`all`); rows at or before `at` (`atMost`,
 *  a source ranked below the cursor's); rows strictly before `at` (`below`, ranked above it); or, for the cursor's own
 *  source, rows before `at`, or at `at` with an id below `id` (`tie`). */
export type HistoryWindow =
  | { readonly kind: 'all' }
  | { readonly kind: 'atMost'; readonly at: number }
  | { readonly kind: 'below'; readonly at: number }
  | { readonly kind: 'tie'; readonly at: number; readonly id: number };

export function windowOf(rank: HistoryRank, before: HistoryCursor | null): HistoryWindow {
  if (before === null) return { kind: 'all' };
  if (rank < before.rank) return { kind: 'atMost', at: before.at };
  if (rank > before.rank) return { kind: 'below', at: before.at };
  return { kind: 'tie', at: before.at, id: before.id };
}

/** One source's row before it has its cursor. */
export type RankedEvent = { readonly at: number; readonly rank: HistoryRank; readonly id: number }
  & { readonly event: DistributiveOmit<ProgrammeHistoryEvent, 'cursor'> };
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The page: every source's newest rows (each read with `limit` at most, through its window) merged newest first and cut
 *  to `limit`. `next` is the last row's cursor when more may remain: rows were cut, or a source filled its own limit. */
export function mergePage(sources: readonly (readonly RankedEvent[])[], limit: number): { events: ProgrammeHistoryEvent[]; next: string | null } {
  const all = sources.flat();
  all.sort((a, b) => b.at - a.at || b.rank - a.rank || b.id - a.id);
  const page = all.slice(0, limit);
  const more = all.length > limit || sources.some((s) => s.length >= limit);
  const last = page[page.length - 1];
  return {
    events: page.map((r) => ({ ...r.event, cursor: cursorText(r) }) as ProgrammeHistoryEvent),
    next: more && last !== undefined ? cursorText(last) : null,
  };
}
