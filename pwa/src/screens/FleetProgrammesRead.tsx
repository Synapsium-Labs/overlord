// FleetProgrammesRead — the fleet screen's one read of the board's programmes (L4; it reads the store and decides nothing).
// The programme box draws its progress from `GET /api/programmes`, and the Runs board already reads it through
// `usePrograms`, again whenever the live runs frame changes what is open or where a run stands. This component calls that
// same hook ONCE for the whole fleet list, with the store's runs frame as `live` and "has the runs frame been heard"
// (`useHeardRuns`, the one rule) as `seen`, so the list makes one read per run-state change and never one per programme.
// It also builds the open cards once (`openCards` over the active runs, the same `isRunClosed` filter the list uses), and
// hands both to `FleetProgrammesProvider` (`fleet/FleetProgrammes.tsx`), whose contexts the list and the boxes read: the read
// lives here, in `screens/`, because no `fleet/` file imports from `screens/` (ARCH-05, wave 250 left-panel-programme-first).
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { FleetStore } from '../stores/fleet';
import { FleetProgrammesProvider } from '../fleet/FleetProgrammes';
import { useHeardRuns } from '../fleet/useHeard';
import { isRunClosed } from '../fleet/runWords';
import { openCards, usePrograms, type ProgrammesReader } from './usePrograms';

export function FleetProgrammesRead({ store, read, children }: {
  store: FleetStore;
  /** The programmes read; the board's own by default. A test hands a stub. */
  read?: ProgrammesReader;
  children?: ReactNode;
}): ReactNode {
  const live = store((s) => s.runs);
  const seen = useHeardRuns(store) !== null;
  const { answer } = usePrograms({ ...(read === undefined ? {} : { read }), live, seen });
  const activeRuns = useMemo(() => live.filter((r) => !isRunClosed(r)), [live]);
  const cards = useMemo(() => openCards(activeRuns, null), [activeRuns]);
  return <FleetProgrammesProvider answer={answer} cards={cards}>{children}</FleetProgrammesProvider>;
}
