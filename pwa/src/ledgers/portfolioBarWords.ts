// The portfolio bar's figures (programme console C1; design 2026-12-15 §5.2): L1, pure. One line across every programme: the
// active programmes, the stalled runs, and what waits on the operator with how much of it blocks. Each figure but the first is a
// link: "stalled" to the Runs board's stalled filter (call 12), "waiting on you" to the All programmes scope. A figure whose
// frame has not landed reads "—", never 0.
import type { RunSummary } from '../../../shared/api';
import type { ItemView } from '../../../shared/ledgers';
import { isRunClosed } from '../fleet/runWords';
import { ALL_PROGRAMMES_PATH, RUNS_STALLED_PATH } from '../lib/routes';
import { isBlockingItem } from './ledgerWords';
import { NO_FRAME } from './programmeHeadWords';

export interface BarFigure {
  readonly key: 'active' | 'stalled' | 'waiting';
  readonly text: string;
  readonly href: string | null;
  readonly tone: 'neutral' | 'warning' | 'danger';
}

export interface BarFacts {
  /** The programmes the index lists, with whether each has ended. */
  readonly programmes: readonly { readonly slug: string; readonly ended: boolean }[];
  /** The runs frame, or null before it lands. */
  readonly runs: readonly RunSummary[] | null;
  /** The stuck band's own predicate (`isStuckRun`), handed in: it lives in a component file. */
  readonly isStuck: (run: RunSummary) => boolean;
  /** Everything waiting on the operator (`waitingItemsCount`, the Waiting badge's count), or null before the frames land. */
  readonly waiting: number | null;
  /** The waiting frame's items, for the blocking count. */
  readonly items: readonly ItemView[];
}

export const BAR_WORDS = {
  label: 'Portfolio',
  /** A figure's link names its scope before its words (label in name holds: the words are the name's tail), so it is never
   *  read as one programme's count. */
  linkName: (text: string) => `All programmes: ${text}`,
} as const;

export function portfolioBar(f: BarFacts): BarFigure[] {
  const open = f.runs === null ? null : f.runs.filter((r) => !isRunClosed(r));
  const active = open === null ? null
    : f.programmes.filter((p) => !p.ended && open.some((r) => r.program === p.slug)).length;
  const stalled = open === null ? null : open.filter(f.isStuck).length;
  const blocking = f.items.filter(isBlockingItem).length;
  const n = (v: number | null): string => (v === null ? NO_FRAME : String(v));
  return [
    { key: 'active', text: `${n(active)} active`, href: null, tone: 'neutral' },
    { key: 'stalled', text: `${n(stalled)} stalled`, href: RUNS_STALLED_PATH, tone: stalled !== null && stalled > 0 ? 'danger' : 'neutral' },
    {
      key: 'waiting', text: `${n(f.waiting)} waiting on you${blocking > 0 ? ` (${blocking} blocking)` : ''}`, href: ALL_PROGRAMMES_PATH,
      tone: blocking > 0 ? 'danger' : f.waiting !== null && f.waiting > 0 ? 'warning' : 'neutral',
    },
  ];
}
