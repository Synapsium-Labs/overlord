// The overview card's Docs section, its words (desktop polish wave 242; spec 2026-11-29 §2.8, "Docs becomes a section of the
// programme's documents"; plan 2026-11-23 Task 6c). L1: pure, no React, no DOM, no store, no read.
//
// The section shows a programme's critical documents: under two small labels, Specs then Plans, the first key document of each
// in the helper's rank order (`programmeKeyDocs`, `shared/docs.ts`), whether or not that document has an address; a row with
// none is text, never a link. No other group is previewed, Notes included (the helper never makes a note key). The full list's
// count is the heading's pill, and See all opens that list at the helper's own address.
//
// It reads the programme screen's key documents read as that read holds it (`KeyDocsRead`, `ledgers/programmeDocsWords.ts`), and
// asks that file's `docsPanelView` for the count, the failure sentences and See all's name, so the two never disagree. What it
// decides itself, as the hand-over leaves it to a card: how many rows (one per label), the empty state, and its own sentences.
// An ok answer with no keys is empty whatever `keyFrom` says, the heading's included; unmeasured keys and a failed read each say
// their own sentence, never the empty one, and a failed read offers no See all.
//
// The project the card asks in (`sessionDocsProject`): the programme screen's own choice (`keyDocsProject`), with the session
// itself as the session whose project stands in: the programme's home project when a run names one, else the project on the
// session's own fleet row, never one parsed out of the session's id.
import type { IconName } from '@ccrc/ui';
import { DOC_SECTION_WORDS, type DocSectionSlug, type ProgrammeKeyDoc } from '../../../shared/docs';
import type { RunSummary } from '../../../shared/api';
import { homeProjectOf } from '../ledgers/ledgerLinks';
import { DOCS_PANEL_TEXT, docRowFact, docsPanelView, keyDocsProject, type KeyDocsRead } from '../ledgers/programmeDocsWords';

/** The section's title, on its heading. */
export const OVERVIEW_DOCS_TITLE = 'Docs';

/** The groups the section previews, in its order: Specs, then Plans. */
export const OVERVIEW_DOCS_SECTIONS = ['specs', 'plans'] as const satisfies readonly DocSectionSlug[];
export type OverviewDocsSection = (typeof OVERVIEW_DOCS_SECTIONS)[number];

/** Each previewed group's icon, drawn before a row's title (spec §2.8: "an icon and the title"). */
export const OVERVIEW_DOCS_ICONS: Readonly<Record<OverviewDocsSection, IconName>> = { specs: 'file-text', plans: 'list-checks' };

/** The section's own sentences (the hand-over leaves a card's words to the card); a failure's sentence is the panel's. */
export const OVERVIEW_DOCS_TEXT = {
  reading: DOCS_PANEL_TEXT.reading,
  noProject: 'This session names no project, so its programme\'s documents cannot be listed.',
  empty: DOCS_PANEL_TEXT.none,
  unmeasured: 'The key documents could not be read just now. See all lists every document.',
  noSpecOrPlan: 'No spec or plan is marked as key for this programme.',
} as const;

/** One previewed row: its label (`Specs` or `Plans`), the key document, and the one fact the panel would say beside it (only on
 *  a branch, or on none), which the row gives a screen reader and its hover. */
export interface OverviewDocRow {
  readonly section: OverviewDocsSection;
  readonly label: string;
  readonly doc: ProgrammeKeyDoc;
  readonly fact: string | null;
}

export type OverviewDocsBody =
  | { readonly kind: 'rows'; readonly rows: readonly OverviewDocRow[] }
  | {
    readonly kind: 'note';
    readonly state: 'reading' | 'no-project' | 'empty' | 'unmeasured' | 'no-spec-or-plan';
    readonly sentence: string;
  }
  | { readonly kind: 'note'; readonly state: 'failed'; readonly sentence: string; readonly word: string };

export interface OverviewDocsView {
  /** The heading's pill: the full list's count on an ok answer, "not read" on a failed one, none while reading. */
  readonly count: number | string | undefined;
  readonly body: OverviewDocsBody;
  /** On an ok answer only: the full list's address, exactly as the helper gave it, and the link's accessible name. */
  readonly seeAll: { readonly href: string; readonly name: string } | null;
}

/** The first key document of each previewed group, in the section's order. */
function previewRows(keys: readonly ProgrammeKeyDoc[]): OverviewDocRow[] {
  return OVERVIEW_DOCS_SECTIONS.flatMap((section) => {
    const doc = keys.find((d) => d.section === section);
    return doc === undefined ? [] : [{ section, label: DOC_SECTION_WORDS[section].listGroup, doc, fact: docRowFact(doc.where) }];
  });
}

/** What the section draws for a read. */
export function overviewDocsView(read: KeyDocsRead): OverviewDocsView {
  const panel = docsPanelView(read);
  switch (read.s) {
    case 'reading':
      return { count: undefined, body: { kind: 'note', state: 'reading', sentence: OVERVIEW_DOCS_TEXT.reading }, seeAll: null };
    case 'no-project':
      return { count: undefined, body: { kind: 'note', state: 'no-project', sentence: OVERVIEW_DOCS_TEXT.noProject }, seeAll: null };
    case 'failed':
      return {
        count: DOCS_PANEL_TEXT.notRead, seeAll: null,
        // The panel's failed view is always a note: its sentence for this failure word.
        body: { kind: 'note', state: 'failed', sentence: panel.body.kind === 'note' ? panel.body.sentence : '', word: read.word },
      };
    case 'shown': {
      const v = read.view;
      const seeAll = panel.seeAll === null ? null : { href: panel.seeAll.href, name: panel.seeAll.label };
      const rows = previewRows(v.keys);
      const body: OverviewDocsBody = rows.length > 0 ? { kind: 'rows', rows }
        : v.keys.length > 0 ? { kind: 'note', state: 'no-spec-or-plan', sentence: OVERVIEW_DOCS_TEXT.noSpecOrPlan }
          : v.keyFrom === 'unmeasured' ? { kind: 'note', state: 'unmeasured', sentence: OVERVIEW_DOCS_TEXT.unmeasured }
            : { kind: 'note', state: 'empty', sentence: OVERVIEW_DOCS_TEXT.empty };
      return { count: v.count, body, seeAll };
    }
  }
}

/** The project the card asks the programme's documents in: the programme screen's choice (`keyDocsProject`) with this session
 *  as the session whose project stands in, so the programme's home project when a run of it names one, else the project on the
 *  session's own row; null when neither names one. */
export function sessionDocsProject(
  slug: string, runs: readonly RunSummary[], session: { readonly id: string; readonly project: string },
): string | null {
  return keyDocsProject(homeProjectOf(slug, runs), session.id, [session]);
}
