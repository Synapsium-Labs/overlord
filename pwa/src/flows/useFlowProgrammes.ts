// The one read of the programmes that pin a flow (Kit wave 18, plan decision 6). Ring L4: a hook. The editor owns it and hands
// the rows to "Programmes on this flow" and, through `livePositionsOf`, to the diagram, so the page reads them once. It polls
// only while the flow is pinned (an unpinned flow has no programmes to ask for); `usePoll` re-polls on a return to the page,
// this hook subscribes to no page event itself.
import { useState } from 'react';
import type { FlowProgrammeRow } from '../../../shared/flows';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { FLOW_PROGRAMMES_NO_LIST, failWord } from './flowWords';

/** The cadence: 30 s. */
export const FLOW_PROGRAMMES_POLL_MS = 30_000;

export type FlowProgrammesRows = FlowProgrammeRow[] | 'loading' | { failed: string };

/** `rows` are the last good answer (or `loading`, or the first read's failure). `stale` is the newest failure's word while the
 *  rows shown come from an earlier read, null after a good one: a failure never clears good rows, and never hides itself. */
export interface FlowProgrammesView { rows: FlowProgrammesRows; stale: string | null }

export function useFlowProgrammes(id: number, pinned: boolean): FlowProgrammesView & { reload: () => void } {
  const [view, setView] = useState<FlowProgrammesView>({ rows: 'loading', stale: null });
  const { reload } = usePoll({
    pollMs: pinned ? FLOW_PROGRAMMES_POLL_MS : 0,
    request: () => api.flowProgrammes(id),
    onOutcome: (outcome) => {
      // The wire guard: an answer without a list is a failed read, never an empty list and never a throw.
      const list = outcome.ok ? (outcome.raw as { programmes?: unknown } | null)?.programmes : undefined;
      if (outcome.ok && Array.isArray(list)) { setView({ rows: list as FlowProgrammeRow[], stale: null }); return; }
      const why = failWord(outcome.ok ? new Error(FLOW_PROGRAMMES_NO_LIST) : outcome.err);
      setView((prev) => (Array.isArray(prev.rows) ? { rows: prev.rows, stale: why } : { rows: { failed: why }, stale: null }));
    },
  });
  return { ...view, reload: () => { reload(); } };
}
