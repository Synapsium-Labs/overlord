// FleetProgrammes — the fleet list's contexts for the board's programmes (L4; it holds two values and decides nothing). A
// programme box draws its progress from `GET /api/programmes` (a row's waves done of declared, its ending), and the Runs
// board already reads it through `usePrograms`. That hook is called ONCE for the whole fleet list, by `FleetProgrammesRead`
// (`screens/FleetProgrammesRead.tsx`, mounted by `FleetScreen`): no `fleet/` file imports from `screens/` (ARCH-05), so the
// read lives there and this file only holds what it hands down. Nothing is copied: the read, its failure rules (a failed
// read after a good one keeps the good rows) and its re-read key are `usePrograms`'s own.
//
// The answer rides a context of its own, not `FleetChrome`'s memoised value, and the open cards ride another: a progress
// change then re-renders only the leaves that read a programme (`useFleetProgramme(slug)`), never the list, which reads the
// cards (`useFleetProgrammeCards`) and so draws again only when the open runs change. The answer is the object `usePrograms`
// keeps until the next read lands, so a re-render of the provider with the same answer hands its readers the same value.
// Outside a provider a reader answers `undefined`, which a caller draws as it did before the read existed (wave 250,
// left-panel-programme-first).
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { ProgrammeRow, ProgrammesAnswer } from '../../../shared/api';
import type { CardProgramme } from './programmePanel';

const ProgrammesContext = createContext<ProgrammesAnswer | null>(null);
const CardsContext = createContext<readonly CardProgramme[] | undefined>(undefined);

/** Gives the programmes answer (null before the first read lands) and the open cards to the fleet list's readers. Pure: it
 *  reads nothing and calls no hook of the board's. */
export function FleetProgrammesProvider({ answer, cards, children }: {
  answer: ProgrammesAnswer | null;
  cards: readonly CardProgramme[];
  children?: ReactNode;
}): ReactNode {
  return (
    <ProgrammesContext.Provider value={answer}>
      <CardsContext.Provider value={cards}>{children}</CardsContext.Provider>
    </ProgrammesContext.Provider>
  );
}

/** The board's row for one programme, or undefined outside a provider, before the first answer, or with no row for the slug. */
export function useFleetProgramme(slug: string): ProgrammeRow | undefined {
  return useContext(ProgrammesContext)?.programmes.find((p) => p.slug === slug);
}

/** The open programmes' cards (`openCards`, the board's own list of them), or undefined outside a provider, which the list
 *  reads as no cards. */
export function useFleetProgrammeCards(): readonly CardProgramme[] | undefined {
  return useContext(CardsContext);
}
