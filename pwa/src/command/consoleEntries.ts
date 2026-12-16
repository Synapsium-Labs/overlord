// The palette's project and programme entries (programme console C1; design 2026-12-15 §5.1: "⌘K gains 'Go to project …' and
// 'Go to programme …', ranked as in 5.2"). Pure: no React, no store. Each list is handed in already in the one ranking's order
// (`consoleIndex`), and an entry's tier is its place in that order, so the palette keeps it on an equal match.
import { programmePath, projectPath } from '../lib/routes';
import type { Command } from './registry';

/** What the palette knows of the console index: the projects and the programmes, each in the ranking's order. */
export interface PaletteIndex {
  readonly products: readonly { readonly id: number; readonly name: string }[];
  readonly programmes: readonly { readonly slug: string; readonly title: string; readonly ended: boolean; readonly product: { readonly name: string } | null }[];
}

export const CONSOLE_ENTRY_WORDS = { project: 'Project', programme: 'Programme', unassigned: 'Unassigned' } as const;

/** One entry per project, opening its page. */
export function projectEntries(index: PaletteIndex): Command[] {
  return index.products.map((p, i): Command => ({
    id: `open-project-${p.id}`,
    title: p.name,
    group: CONSOLE_ENTRY_WORDS.project,
    terms: [p.name],
    tier: i + 1,
    run: (c) => c.navigate(projectPath(p.id)),
  }));
}

/** One entry per programme that has not ended, opening its console; its group names its project. */
export function programmeEntries(index: PaletteIndex): Command[] {
  return index.programmes.filter((g) => !g.ended).map((g, i): Command => ({
    id: `open-programme-${g.slug}`,
    title: g.title,
    group: g.product?.name ?? CONSOLE_ENTRY_WORDS.unassigned,
    terms: [g.slug, g.title, ...(g.product === null ? [] : [g.product.name])],
    tier: i + 1,
    run: (c) => c.navigate(programmePath(g.slug)),
  }));
}
