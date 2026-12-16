// FleetProgrammes — the fleet list's one read of the board's programmes (L4; it reads the store and decides nothing). A
// programme box draws its progress from `GET /api/programmes` (a row's waves done of declared, its ending), and the Runs
// board already reads it through `usePrograms`, again whenever the live runs frame changes what is open or where a run
// stands. This provider calls that same hook ONCE for the whole fleet list, with the store's runs frame as `live` and
// "has the runs frame been heard" (`useHeardRuns`, the one rule) as `seen`, so the list makes one read per run-state
// change and never one per programme. Nothing is copied: the read, its failure rules (a failed read after a good one keeps
// the good rows) and its re-read key are `usePrograms`'s own.
//
// The answer rides a context of its own, not `FleetChrome`'s memoised value: a progress change then re-renders only the
// leaves that read a programme (`useFleetProgramme(slug)`), never the chrome's other readers or the cards around them.
// The value is the answer object itself, which `usePrograms` keeps until the next read lands, so a re-render of the
// provider with the same answer hands its readers the same value. Outside a provider a reader answers `undefined`, which a
// caller draws as it did before the read existed (wave 250, left-panel-programme-first).
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ProgrammeRow, ProgrammesAnswer } from '../../../shared/api';
import type { FleetStore } from '../stores/fleet';
import { useHeardRuns } from './useHeard';
import { usePrograms, type ProgrammesReader } from '../screens/usePrograms';

const ProgrammesContext = createContext<ProgrammesAnswer | null>(null);

export function FleetProgrammesProvider({ store, read, children }: {
  store: FleetStore;
  /** The programmes read; the board's own by default. A test hands a stub. */
  read?: ProgrammesReader;
  children?: ReactNode;
}): ReactNode {
  const live = store((s) => s.runs);
  const seen = useHeardRuns(store) !== null;
  const { answer } = usePrograms({ ...(read === undefined ? {} : { read }), live, seen });
  return <ProgrammesContext.Provider value={answer}>{children}</ProgrammesContext.Provider>;
}

/** The board's row for one programme, or undefined outside a provider, before the first answer, or with no row for the slug. */
export function useFleetProgramme(slug: string): ProgrammeRow | undefined {
  return useContext(ProgrammesContext)?.programmes.find((p) => p.slug === slug);
}
