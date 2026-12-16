// The console index, ranked (programme console C1; design 2026-12-15 §5.2 and §6 call 9): L1, pure. Every programme the
// console knows, each with its project, and the projects, both in the one ranking's order (`programmeRank.ts`). The landing,
// the programme picker and the palette's "Go to project…" and "Go to programme…" read it, so they never disagree on the order.
//
// THE LIST is every programme (design §5.2: "its list is every programme"): the projects' programmes and the unassigned ones from
// `GET /api/products`, and any other row `GET /api/programmes` holds (an older programme no project lists), with no project.
import type { ProgrammeRow } from '../../../shared/api';
import type { ItemView } from '../../../shared/ledgers';
import { isEnded } from '../../../shared/programmeLifecycle';
import type { ProductsAnswer, ProductWire } from '../../../shared/products';
import { rankProducts, rankProgrammes } from './programmeRank';

export interface IndexProgramme {
  readonly slug: string;
  readonly title: string;
  readonly ended: boolean;
  readonly lastMoveAt: number | null;
  /** Its project, or null for a programme in none. */
  readonly product: { readonly id: number; readonly name: string } | null;
}

export interface ConsoleIndex {
  /** Every programme, ranked: those that have not ended first. */
  readonly programmes: readonly IndexProgramme[];
  /** Every project, ranked. */
  readonly products: readonly ProductWire[];
}

export function consoleIndex(f: {
  readonly products: ProductsAnswer | null;
  readonly rows: readonly ProgrammeRow[] | null;
  readonly portfolioOrder: readonly string[];
  readonly items: readonly ItemView[];
}): ConsoleIndex {
  const rowOf = new Map((f.rows ?? []).map((r) => [r.slug, r] as const));
  const out = new Map<string, IndexProgramme>();
  const add = (slug: string, title: string, state: string | null, product: IndexProgramme['product']): void => {
    if (out.has(slug)) return;
    const row = rowOf.get(slug);
    const ended = state !== null ? isEnded(state) : row?.lifecycle === 'done' || row?.lifecycle === 'abandoned';
    out.set(slug, { slug, title: title === '' ? slug : title, ended, lastMoveAt: row?.lastMoveAt ?? null, product });
  };
  for (const p of f.products?.products ?? []) for (const g of p.programmes) add(g.slug, g.title, g.state, { id: p.id, name: p.name });
  for (const g of f.products?.unassigned ?? []) add(g.slug, g.title, g.state, null);
  for (const r of f.rows ?? []) add(r.slug, r.title, null, null);
  const programmes = rankProgrammes({ rows: [...out.values()], portfolioOrder: f.portfolioOrder, items: f.items });
  return { programmes, products: rankProducts(f.products?.products ?? [], programmes.filter((p) => !p.ended)) };
}
