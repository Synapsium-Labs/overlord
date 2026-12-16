// The one ranking of programmes, and of the projects that hold them (programme console C1; design 2026-12-15 §5.2 and §6 call
// 9): L1, pure. The picker, the landing choice, the palette's "Go to programme…" and the side panel's order of projects all
// read it, so no screen orders programmes of its own.
//
// THE RULE (call 9: "one ranking, extended, not a second one"): the operator's portfolio order (`portfolioOrderOf`, the Throne
// Room's, which the operator ranks), with one rule placed before it, a programme with a blocking item comes first. In full:
//   1. a programme that has not ended before an ended one;
//   2. a programme with a blocking item (`programmeBlocks`) first;
//   3. then the portfolio's order;
//   4. then a programme the portfolio does not list, by its newest move (`lastMoveAt`), then by title.
// A project ranks where its best programme ranks; a project with no programme follows every one that has one, by name.
import type { ItemView } from '../../../shared/ledgers';
import { programmeBlocks } from './ledgerWords';

/** What the ranking reads of a programme: its slug, its title, whether it has ended, and its newest move. */
export interface RankedProgramme {
  readonly slug: string;
  readonly title: string;
  readonly ended: boolean;
  readonly lastMoveAt: number | null;
}

export interface RankFacts<P extends RankedProgramme> {
  readonly rows: readonly P[];
  /** The portfolio's slugs in the operator's order (`portfolioOrderOf`); `[]` when the portfolio has not been read. */
  readonly portfolioOrder: readonly string[];
  /** The waiting frame's items (any programme's), for the blocking rule. */
  readonly items: readonly ItemView[];
}

/** The programmes in the ranking's order (the rule above). Stable: two programmes equal on every rule keep their order. */
export function rankProgrammes<P extends RankedProgramme>(f: RankFacts<P>): P[] {
  const at = new Map(f.portfolioOrder.map((slug, i) => [slug, i] as const));
  const key = (p: P) => ({
    ended: p.ended ? 1 : 0,
    blocks: programmeBlocks(p.slug, f.items) ? 0 : 1,
    pos: at.get(p.slug) ?? Number.POSITIVE_INFINITY,
    move: p.lastMoveAt ?? Number.NEGATIVE_INFINITY,
  });
  return [...f.rows]
    .map((p) => ({ p, k: key(p) }))
    .sort((a, b) => a.k.ended - b.k.ended || a.k.blocks - b.k.blocks
      || (a.k.pos === b.k.pos ? 0 : a.k.pos < b.k.pos ? -1 : 1)
      || (a.k.move === b.k.move ? 0 : a.k.move > b.k.move ? -1 : 1)
      || a.p.title.localeCompare(b.p.title))
    .map((x) => x.p);
}

/** What the ranking reads of a project: its name and its programmes' slugs. */
export interface RankedProduct {
  readonly name: string;
  readonly programmes: readonly { readonly slug: string }[];
}

/** The projects in the ranking's order, lifted from the programmes' (`ranked`, `rankProgrammes`' answer): each project where
 *  its best programme stands; a project with none of the ranked programmes after the rest, by name. */
export function rankProducts<R extends RankedProduct>(products: readonly R[], ranked: readonly { readonly slug: string }[]): R[] {
  const at = new Map(ranked.map((p, i) => [p.slug, i] as const));
  const best = (r: R): number => Math.min(Number.POSITIVE_INFINITY, ...r.programmes.map((p) => at.get(p.slug) ?? Number.POSITIVE_INFINITY));
  return [...products]
    .map((r) => ({ r, b: best(r) }))
    .sort((a, b) => (a.b === b.b ? a.r.name.localeCompare(b.r.name) : a.b < b.b ? -1 : 1))
    .map((x) => x.r);
}
