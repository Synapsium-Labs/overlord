// The one read of the programmes that pin a flow (Kit wave 18, plan decision 6). Ring L4: a hook. The editor owns it and hands
// the rows to "Programmes on this flow" and, through `livePositionsOf`, to the diagram, so the page reads them once. It polls
// only while the flow is pinned (an unpinned flow has no programmes to ask for); `usePoll` re-polls on a return to the page,
// this hook subscribes to no page event itself.
import { useState } from 'react';
import type { FlowProgrammeRow } from '../../../shared/flows';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { failWord } from './flowWords';

/** The cadence: 30 s. */
export const FLOW_PROGRAMMES_POLL_MS = 30_000;

export type FlowProgrammesRows = FlowProgrammeRow[] | 'loading' | { failed: string };

export function useFlowProgrammes(id: number, pinned: boolean): { rows: FlowProgrammesRows; reload: () => void } {
  const [rows, setRows] = useState<FlowProgrammesRows>('loading');
  const { reload } = usePoll({
    pollMs: pinned ? FLOW_PROGRAMMES_POLL_MS : 0,
    request: () => api.flowProgrammes(id),
    onOutcome: (outcome) => {
      if (outcome.ok) setRows((outcome.raw as { programmes: FlowProgrammeRow[] }).programmes);
      // A failed poll keeps the last good rows on screen; a first read that fails says so.
      else setRows((prev) => (Array.isArray(prev) ? prev : { failed: failWord(outcome.err) }));
    },
  });
  return { rows, reload: () => { reload(); } };
}
