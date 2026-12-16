// The one read of the programmes that pin a flow (Kit wave 18, plan decision 6). Ring L4: a hook. The editor owns it and hands
// the rows to "Programmes on this flow" and, through `livePositionsOf`, to the diagram, so the page reads them once. It polls
// only while the flow is pinned (an unpinned flow has no programmes to ask for); `usePoll` re-polls on a return to the page,
// this hook subscribes to no page event itself.
import { useState } from 'react';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { readProgrammes, type FlowProgrammesView } from './flowCanvas';

export type { FlowProgrammesRows, FlowProgrammesView } from './flowCanvas';

/** The cadence: 30 s. */
export const FLOW_PROGRAMMES_POLL_MS = 30_000;

export function useFlowProgrammes(id: number, pinned: boolean): FlowProgrammesView & { reload: () => void } {
  const [view, setView] = useState<FlowProgrammesView>({ rows: 'loading', stale: null });
  const { reload } = usePoll({
    pollMs: pinned ? FLOW_PROGRAMMES_POLL_MS : 0,
    request: () => api.flowProgrammes(id),
    // What an answer means (no list, a bad row, a failure after a good read) is `readProgrammes`'s; this only lands it.
    onOutcome: (outcome) => setView((prev) => readProgrammes(prev, outcome)),
  });
  return { ...view, reload: () => { reload(); } };
}
