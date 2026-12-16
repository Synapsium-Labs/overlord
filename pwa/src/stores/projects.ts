// The console index (programme console C1; design 2026-12-15 §5.1 and §5.2): the one reader of the three reads the project
// layer's screens share. `GET /api/products` (the projects, their repositories and programmes, and the programmes in none),
// `GET /api/programmes` (every programme's row: its binding, its lifecycle, its last move) and `GET /api/portfolio` (the
// operator's order). The side panel's tree, the project page, the landing, the programme picker and the palette all read this
// store; none fetches these on its own. L4.
//
// WHEN IT READS. While at least one reader is mounted (`useProjectsIndexStarted`, counted, so two readers share one poll): at
// once, every `PROJECTS_POLL_MS` while the page is visible, when the page comes back to the front, and at once after a door that
// changes a project answers (`refreshProjectsIndex`). A hidden page does not poll.
//
// IT DECIDES NOTHING. Each answer becomes its next state through `nextReadState` (L1): an answer is `answered`, an older server's
// 404 is `absent` (the side panel then keeps the repository cards, D-9811), a failure is `stale` beside the last answer or
// `unmeasured` before one. A later call's answer always wins over an earlier one's (`seq`).
import { useEffect, useMemo } from 'react';
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { ProgrammeRow } from '../../../shared/api';
import type { PortfolioView } from '../../../shared/portfolio';
import type { ProductsAnswer } from '../../../shared/products';
import { api, ApiError } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import { nextReadState, type ReadOutcome } from '../overlord/readOutcome';
import { failureWords, readPortfolio } from '../overlord/readPortfolio';
import type { ReadState } from '../overlord/readState';
import { consoleIndex, type ConsoleIndex } from '../ledgers/consoleIndex';
import { portfolioOrderOf } from '../overlord/portfolioWords';
import { productsOf } from '../screens/settings/projectsWords';
import { isProgrammesAnswer, localMidnight } from '../screens/usePrograms';
import { useFleetStore } from './fleet';

/** How often a visible page re-reads the index. */
export const PROJECTS_POLL_MS = 60_000;

/** The three reads, injectable for tests; the default is `lib/api.ts`'s. */
export interface ProjectsReads {
  products(): Promise<ReadOutcome<ProductsAnswer>>;
  programmes(): Promise<ReadOutcome<readonly ProgrammeRow[]>>;
  portfolio(): Promise<ReadOutcome<PortfolioView>>;
}

export interface ProjectsState {
  readonly products: ReadState<ProductsAnswer>;
  readonly programmes: ReadState<readonly ProgrammeRow[]>;
  readonly portfolio: ReadState<PortfolioView>;
  /** Start reading; the answer stops it. Counted. */
  start(): () => void;
  /** Read all three now. */
  refresh(): Promise<void>;
}

export type ProjectsStore = UseBoundStore<StoreApi<ProjectsState>>;

/** A 404 is the read's own absence (an older server); anything else that fails is a failure with its words. */
async function outcomeOf<T>(call: () => Promise<unknown>, shape: (body: unknown) => T | null): Promise<ReadOutcome<T>> {
  try {
    const v = shape(await call());
    return v === null ? { kind: 'failed', error: 'unreadable answer' } : { kind: 'value', value: v };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return { kind: 'absent' };
    return { kind: 'failed', error: failureWords(err) };
  }
}

export const DEFAULT_PROJECTS_READS: ProjectsReads = {
  products: () => outcomeOf(() => api.products(), productsOf),
  programmes: () => outcomeOf(() => api.programmes(localMidnight(Date.now())), (b) => (isProgrammesAnswer(b) ? b.programmes : null)),
  portfolio: readPortfolio,
};

export function createProjectsStore(reads: ProjectsReads = DEFAULT_PROJECTS_READS, now: () => number = Date.now): ProjectsStore {
  const seq = { products: 0, programmes: 0, portfolio: 0 };
  let starters = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopVisible: (() => void) | null = null;
  return create<ProjectsState>()((set, get) => {
    async function read<K extends keyof typeof seq>(key: K): Promise<void> {
      const mine = ++seq[key];
      const outcome = await (reads[key]() as Promise<ReadOutcome<never>>)
        .catch((err: unknown) => ({ kind: 'failed', error: failureWords(err) }) as const);
      if (mine !== seq[key]) return;
      set({ [key]: nextReadState(get()[key] as ReadState<never>, outcome, now()) } as Partial<ProjectsState>);
    }
    const refresh = async (): Promise<void> => { await Promise.all([read('products'), read('programmes'), read('portfolio')]); };
    return {
      products: { state: 'loading' },
      programmes: { state: 'loading' },
      portfolio: { state: 'loading' },
      refresh,
      start: () => {
        starters += 1;
        if (starters === 1) {
          void refresh();
          timer = setInterval(() => { if (document.visibilityState !== 'hidden') void refresh(); }, PROJECTS_POLL_MS);
          stopVisible = onPageVisible(() => { void refresh(); });
        }
        let stopped = false;
        return () => {
          if (stopped) return;
          stopped = true;
          starters -= 1;
          if (starters === 0) {
            if (timer !== null) clearInterval(timer);
            timer = null;
            stopVisible?.();
            stopVisible = null;
          }
        };
      },
    };
  });
}

/** The console's one index. */
export const useProjectsStore: ProjectsStore = createProjectsStore();

/** Keep the index read while the calling component is mounted. */
export function useProjectsIndexStarted(store: ProjectsStore = useProjectsStore): void {
  useEffect(() => store.getState().start(), [store]);
}

/** Read the index again now: after a door that changes a project or a programme's project answered. */
export function refreshProjectsIndex(store: ProjectsStore = useProjectsStore): Promise<void> {
  return store.getState().refresh();
}

/** The value a read holds (its answer, or the last answer beside a failure), or null. */
export function readValue<T>(r: ReadState<T>): T | null {
  return r.state === 'answered' || r.state === 'stale' ? r.value : null;
}

/** The index, ranked (`consoleIndex`), over this store and the fleet store's waiting items (the blocking rule); `ready` once the
 *  products and programmes reads have each answered or failed. */
export function useConsoleIndex(store: ProjectsStore = useProjectsStore): ConsoleIndex & {
  readonly ready: boolean; readonly answered: boolean; readonly absent: boolean;
} {
  useProjectsIndexStarted(store);
  const products = store((s) => s.products);
  const programmes = store((s) => s.programmes);
  const portfolio = store((s) => s.portfolio);
  const items = useFleetStore((s) => s.waiting?.items);
  return useMemo(() => ({
    ...consoleIndex({ products: readValue(products), rows: readValue(programmes), portfolioOrder: portfolioOrderOf(portfolio), items: items ?? [] }),
    ready: products.state !== 'loading' && programmes.state !== 'loading',
    answered: readValue(products) !== null,
    absent: products.state === 'absent',
  }), [products, programmes, portfolio, items]);
}
