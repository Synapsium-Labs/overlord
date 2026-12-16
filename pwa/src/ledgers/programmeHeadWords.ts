// The programme header's counters and picker rows (desktop polish wave 234; spec 2026-12-03 §2). Ring L1: pure, no store, no
// component. Nothing here derives a fact a second time: each counter reads the owner that already decides it.
//   Active  — this programme's runs `isActiveRun` counts (the rule `runsLineLabel` and the dispatch cap use),
//             over the fleet's cap in force (`capInForce`, read by the screen). The cap is fleet-wide; the hover says so.
//   Open    — `openRunsOf`, the one open-run measurement.
//   Stalled — the open runs the stuck band's own predicate calls stuck (`isStuckRun`, handed in by the screen: it lives in a
//             component file, which an L1 module does not import).
//   Waiting — the chip's own number (`programmeWaitingCount`, handed in); danger when an item of this programme blocks
//             (`isBlockingItem`, the Waiting on you groups' own rule). The Waiting tab's tone reads this counter's.
// A counter whose frame has not landed reads "—", never 0 (`NO_FRAME`): "not heard yet" is not zero.
import type { ProgrammeRow, RunSummary } from '../../../shared/api';
import type { ItemView } from '../../../shared/ledgers';
import { isActiveRun } from '../fleet/runWords';
import { lifecycleOf, lifecycleWord } from '../screens/programmeLifecycleWords';
import { openRunsOf, programmeBlocks } from './ledgerWords';

export const NO_FRAME = '—';

export type CounterKey = 'active' | 'open' | 'stalled' | 'waiting';
export type CounterTone = 'neutral' | 'warning' | 'danger';
/** The tab a counter opens: the runs (Runs & claims) or the operator's list (Waiting on you). */
export type CounterTab = 'runs' | 'waiting';

export interface Counter {
  readonly key: CounterKey;
  readonly label: string;
  readonly value: string;
  readonly tone: CounterTone;
  readonly tab: CounterTab;
  /** The hover's sentence, for the pills that need one (Active's cap); null otherwise. */
  readonly title: string | null;
}

export interface CounterFacts {
  readonly slug: string;
  /** Every run the runs frame holds, or null before it lands. */
  readonly runs: readonly RunSummary[] | null;
  /** The fleet's cap in force, or null before the caps read answers (or when it failed). */
  readonly cap: number | null;
  /** `programmeWaitingCount` for this programme, or null before the waiting and fleet frames. */
  readonly waiting: number | null;
  /** The waiting frame's open items (any programme's), for the blocking tone. */
  readonly items: readonly ItemView[];
  readonly isStuck: (run: RunSummary) => boolean;
}

function activeTitle(mine: number, cap: number | null, fleet: number): string {
  const head = `${mine} of this programme's runs ${mine === 1 ? 'is' : 'are'} active`;
  return cap === null ? `${head}; the fleet's cap is not known yet` : `${head}; the fleet's cap is ${cap}, with ${fleet} active across the fleet`;
}

/** The four counters, in the header's order. */
export function programmeCounters(f: CounterFacts): Counter[] {
  const waitingTone: CounterTone = f.waiting === null || f.waiting === 0 ? 'neutral' : programmeBlocks(f.slug, f.items) ? 'danger' : 'warning';
  const waiting: Counter = { key: 'waiting', label: 'Waiting', value: f.waiting === null ? NO_FRAME : String(f.waiting), tone: waitingTone, tab: 'waiting', title: null };
  if (f.runs === null) {
    const dash = (key: CounterKey, label: string, title: string | null): Counter => ({ key, label, value: NO_FRAME, tone: 'neutral', tab: 'runs', title });
    return [dash('active', 'Active', 'The runs have not been heard yet'), dash('open', 'Open', null), dash('stalled', 'Stalled', null), waiting];
  }
  const open = openRunsOf(f.slug, f.runs);
  const active = open.filter(isActiveRun).length;
  const stalled = open.filter(f.isStuck).length;
  return [
    { key: 'active', label: 'Active', value: f.cap === null ? String(active) : `${active} / ${f.cap}`, tone: 'neutral', tab: 'runs',
      title: activeTitle(active, f.cap, f.runs.filter(isActiveRun).length) },
    { key: 'open', label: 'Open', value: String(open.length), tone: 'neutral', tab: 'runs', title: null },
    { key: 'stalled', label: 'Stalled', value: String(stalled), tone: stalled > 0 ? 'danger' : 'neutral', tab: 'runs', title: null },
    waiting,
  ];
}

export interface PickerRow {
  readonly slug: string;
  readonly title: string;
  /** The lifecycle's word, or null for a row that carries none (an older server). */
  readonly state: string | null;
  readonly current: boolean;
  /** Items and questions waiting on the operator, or null when unknown (programme console C1, design §5.2). */
  readonly waiting?: number | null;
  /** Whether one of its open runs is stalled (the stuck band's own predicate). */
  readonly stalled?: boolean;
}

/** One group of the picker: a project's programmes (its name), or the programmes in none (`label` null: "Unassigned"). */
export interface PickerGroup {
  readonly key: string;
  readonly label: string | null;
  readonly rows: readonly PickerRow[];
}

/** The picker (programme console C1; design 2026-12-15 §5.2): every programme that has not ended, grouped by project, the groups
 *  and their rows in the one ranking's order; then, folded below, the ended ones. "All programmes" leads it (the screen draws it). */
export interface PickerModel {
  readonly groups: readonly PickerGroup[];
  readonly ended: readonly PickerRow[];
}

/** The picker's model from the ranked index (`consoleIndex`'s programmes, already ranked). With no index yet (the products read
 *  has not answered, or an older server), one group of `programmePickerRows`' rows, so the picker always lists what it did. The
 *  open programme is always listed. */
export function programmePicker(f: {
  readonly index: readonly { readonly slug: string; readonly title: string; readonly ended: boolean; readonly product: { readonly id: number; readonly name: string } | null }[];
  readonly rows: readonly ProgrammeRow[] | null;
  readonly current: string;
  readonly waitingOf: (slug: string) => number | null;
  readonly stalledOf: (slug: string) => boolean;
}): PickerModel {
  const rowOf = new Map((f.rows ?? []).map((r) => [r.slug, r] as const));
  const word = (slug: string): string | null => { const l = lifecycleOf(rowOf.get(slug)); return l === null ? null : lifecycleWord(l); };
  const pick = (slug: string, title: string): PickerRow => ({
    slug, title, state: word(slug), current: slug === f.current, waiting: f.waitingOf(slug), stalled: f.stalledOf(slug),
  });
  if (f.index.length === 0) {
    return { groups: [{ key: 'all', label: null, rows: programmePickerRows(f.rows, f.current).map((r) => pick(r.slug, r.title)) }], ended: [] };
  }
  const groups = new Map<string, { label: string | null; rows: PickerRow[] }>();
  const ended: PickerRow[] = [];
  for (const p of f.index) {
    if (p.ended && p.slug !== f.current) { ended.push(pick(p.slug, p.title)); continue; }
    const key = p.product === null ? 'unassigned' : `product:${p.product.id}`;
    const g = groups.get(key) ?? { label: p.product?.name ?? null, rows: [] };
    g.rows.push(pick(p.slug, p.title));
    groups.set(key, g);
  }
  if (!f.index.some((p) => p.slug === f.current)) {
    const g = groups.get('unassigned') ?? { label: null, rows: [] };
    g.rows.unshift(pick(f.current, f.current));
    groups.set('unassigned', g);
  }
  return { groups: [...groups].map(([key, g]) => ({ key, label: g.label, rows: g.rows })), ended };
}

/** The picker's rows: every programme the programmes read lists, by title, the open one first; the open one is listed even
 *  before that read answers, so the picker always names where the operator is. */
export function programmePickerRows(rows: readonly ProgrammeRow[] | null, current: string): PickerRow[] {
  const out = (rows ?? []).map((r): PickerRow => {
    const l = lifecycleOf(r);
    return { slug: r.slug, title: r.title === '' ? r.slug : r.title, state: l === null ? null : lifecycleWord(l), current: r.slug === current };
  });
  if (!out.some((r) => r.current)) out.push({ slug: current, title: current, state: null, current: true });
  return out.sort((a, b) => (a.current === b.current ? a.title.localeCompare(b.title) : a.current ? -1 : 1));
}
