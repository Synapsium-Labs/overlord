// L1, context Coordination: the History tab's words and its one reader (programme console C4; design 2026-12-15 §5.3, §6 call
// 10). The server merges and orders the programme's events (`GET /api/programmes/:slug/history`'s paged form); nothing here
// merges or sorts. `readHistoryPage` tells a page from an older server's whole story (no `events`) and from an answer this
// build cannot read; an event of a kind this build does not know is left out of the page, never drawn as another kind.
import { itemPlainText } from '../../../shared/itemText';
import { isNum, isRecord } from '../lib/wire';
import {
  PROGRAMME_EVENT_EDGES, PROGRAMME_HISTORY_KINDS, isProgrammeHistoryKind,
  type ProgrammeEventEdge, type ProgrammeHistoryEvent, type ProgrammeHistoryKind,
} from '../../../shared/programmeLifecycle';

/** A page's size the tab asks for. */
export const HISTORY_PAGE_SIZE = 50;

/** The filter chips: All, then one per kind, in the kinds' own order. */
export type HistoryFilter = 'all' | ProgrammeHistoryKind;
const KIND_WORD: Readonly<Record<ProgrammeHistoryKind, string>> = {
  lifecycle: 'Lifecycle', run: 'Runs', checkpoint: 'Checkpoints', item: 'Items', call: 'Calls',
};
export const HISTORY_FILTERS: readonly { readonly key: HistoryFilter; readonly word: string }[] = [
  { key: 'all', word: 'All' }, ...PROGRAMME_HISTORY_KINDS.map((k) => ({ key: k, word: KIND_WORD[k] })),
];
/** The kinds a filter asks the server for: null (every kind) for All. */
export const kindsOf = (f: HistoryFilter): readonly ProgrammeHistoryKind[] | null => (f === 'all' ? null : [f]);

/** The row's small mark, one per kind. */
export const HISTORY_KIND_MARK: Readonly<Record<ProgrammeHistoryKind, string>> = {
  lifecycle: 'Programme', run: 'Run', checkpoint: 'Checkpoint', item: 'Item', call: 'Call',
};

export const HISTORY_TEXT = {
  heading: 'History',
  reading: 'Reading the history…',
  empty: 'Nothing has happened in this programme yet.',
  emptyFiltered: 'Nothing of this kind has happened in this programme yet.',
  failed: 'The history could not be read.',
  olderServer: 'The history needs a newer server.',
  more: 'Load older',
  moreFailed: 'Older events could not be read.',
  retry: 'Try again',
} as const;

/** What one answer of the paged read came to. */
export type HistoryRead =
  | { readonly kind: 'page'; readonly events: readonly ProgrammeHistoryEvent[]; readonly next: string | null }
  | { readonly kind: 'older-server' }
  | { readonly kind: 'unreadable' };


/** One event this build can draw: a known kind, its instant and cursor, and the payload its kind names. */
function isEvent(v: unknown): v is ProgrammeHistoryEvent {
  if (!isRecord(v) || !isProgrammeHistoryKind(v['kind']) || !isNum(v['at']) || typeof v['cursor'] !== 'string') return false;
  switch (v['kind']) {
    case 'lifecycle': case 'run': return isRecord(v['line']);
    case 'checkpoint': return isRecord(v['checkpoint']) && isNum(v['checkpoint']['id']);
    case 'item': return isRecord(v['item']) && isNum(v['item']['id']);
    case 'call': return isRecord(v['call']) && isNum(v['call']['id']);
    default: return false;
  }
}

/** The one reader of the paged read's answer, for programme `slug`. */
export function readHistoryPage(answer: unknown, slug: string): HistoryRead {
  if (!isRecord(answer) || answer['ok'] !== true || answer['slug'] !== slug) return { kind: 'unreadable' };
  if (answer['events'] === undefined) return Array.isArray(answer['history']) ? { kind: 'older-server' } : { kind: 'unreadable' };
  const next = answer['next'];
  if (!Array.isArray(answer['events']) || (next !== null && typeof next !== 'string')) return { kind: 'unreadable' };
  return { kind: 'page', events: answer['events'].filter(isEvent), next };
}

const EDGE_WORD: Readonly<Record<ProgrammeEventEdge, string>> = {
  started: 'Started', coordinator: 'Coordinator set', pause: 'Paused', resume: 'Resumed', ended: 'Ended', reopened: 'Reopened',
  repaired: 'Repaired', migrated: 'Recorded by the migration', filed: 'Filed', withdrawn: 'Withdrawn', 'end-proposed': 'End proposed',
  'end-declined': 'End declined', 'end-withdrawn': 'End proposal withdrawn', 'coordinator-gone': 'Coordinator gone',
  'coordinator-back': 'Coordinator back',
};
const edgeWord = (edge: string): string =>
  ((PROGRAMME_EVENT_EDGES as readonly string[]).includes(edge) ? EDGE_WORD[edge as ProgrammeEventEdge] : edge);

const OUTCOME_WORD: Readonly<Record<string, string>> = { done: 'settled', withdrawn: 'withdrawn', dismissed: 'dismissed' };

/** The row's one line and, where it has one, a second (a lifecycle act's why). */
export function historyLine(e: ProgrammeHistoryEvent): { readonly text: string; readonly detail: string | null } {
  switch (e.kind) {
    case 'lifecycle': {
      const l = e.line;
      const states = l.fromState !== null && l.toState !== null && l.fromState !== l.toState ? ` (${l.fromState} → ${l.toState})` : '';
      const who = l.session !== null ? `: ${l.session}` : '';
      return { text: `${edgeWord(l.edge)}${who}${states}`, detail: l.why === '' ? null : `${l.why} (${l.actor})` };
    }
    case 'run': {
      const l = e.line;
      return { text: `Run ${l.runId} (wave ${l.wave}, ${l.kind}): ${l.fromState ?? 'opened'} → ${l.toState}`, detail: null };
    }
    case 'checkpoint':
      return { text: `Checkpoint ${e.checkpoint.key} met: ${e.checkpoint.title}`, detail: `in epic ${e.checkpoint.epicKey}` };
    case 'item': {
      const i = e.item;
      const verb = i.step === 'raised' ? 'raised' : (OUTCOME_WORD[i.outcome ?? ''] ?? i.outcome ?? 'closed');
      const cls = i.class === null ? i.itemKind : `${i.itemKind}, ${i.class}`;
      return { text: `Item ${verb}: ${itemPlainText(i.title)}`, detail: cls };
    }
    case 'call':
      return { text: `Call recorded (${e.call.class}): ${e.call.chosen}`, detail: e.call.runId === null ? null : `run ${e.call.runId}` };
    default: { const _exhaustive: never = e; return _exhaustive; }
  }
}

/** Where a row leads: its run, its checkpoint's epic, its item or its call; a lifecycle edge has no page of its own. */
export interface HistoryLinks {
  readonly run: (id: number) => string;
  readonly epic: (key: string) => string;
  readonly item: (id: number) => string;
  readonly call: (id: number) => string;
}
export function historyHref(e: ProgrammeHistoryEvent, links: HistoryLinks): string | null {
  switch (e.kind) {
    case 'lifecycle': return null;
    case 'run': return links.run(e.line.runId);
    case 'checkpoint': return links.epic(e.checkpoint.epicKey);
    case 'item': return links.item(e.item.id);
    case 'call': return links.call(e.call.id);
    default: { const _exhaustive: never = e; return _exhaustive; }
  }
}
