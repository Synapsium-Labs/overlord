// The overview card's Docs section (desktop polish wave 242; spec 2026-11-29 §2.8, "Docs becomes a section of the programme's
// documents"; plan 2026-11-23 Task 6c). L4: it draws what `overviewDocsWords.ts` decides, from the read the card holds.
//
// THE READ is not this file's. The card holds one programme key documents read (`useProgrammeKeyDocs`, the programme screen's
// own, shared since this wave) above its column, float and sheet, and hands each the same answer, so the folded heading has
// its count on arrival and neither a fold, a closed float or sheet nor a crossing between them reads again. With no programme
// the card hands nothing and the section is not drawn; the Overview section keeps the project's Docs door then.
//
// THE SECTION folds from its heading like the others (`InspectorSection`, fold id `docs`, folded by default), its pill the full
// list's count. Open: under the labels Specs and Plans, one row each, an icon and the title cut with an ellipsis (the Overview
// rows' own form, `insp-doors`), the full title and the row's one fact on hover and to a screen reader. A row with an address is
// an in-app link (`useTabLink`: under the session screen a plain click opens the Docs drawer there); a row without one is text.
// Then See all, an in-app link to the programme's full list, named with its count. A state with no rows says its sentence.
import type { ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import type { KeyDocsRead } from '../ledgers/programmeDocsWords';
import { useTabLink } from '../lib/useTabLink';
import { InspectorSection } from './InspectorSection';
import { OVERVIEW_DOCS_ICONS, OVERVIEW_DOCS_TITLE, overviewDocsView, type OverviewDocRow } from './overviewDocsWords';
import { SEE_ALL_LABEL } from './overviewWords';

/** One previewed row: a link at the document's address, or text when it has none. */
function DocRow({ row }: { row: OverviewDocRow }): ReactNode {
  const tabLink = useTabLink();
  const { doc, fact } = row;
  const hover = fact === null ? doc.title : `${doc.title}\n${fact}`;
  const face = (
    <>
      <Icon name={OVERVIEW_DOCS_ICONS[row.section]} />
      <span className="insp-row-label">{doc.title}</span>
      {fact !== null && <span className="sr-only">{`, ${fact}`}</span>}
    </>
  );
  const link = doc.href === null ? null : tabLink(doc.href);
  return (
    <li data-doc={`${doc.section}/${doc.path}`}>
      {link === null
        ? <span className="insp-doc-text" title={hover}>{face}</span>
        : <a className="insp-link" title={hover} href={link.href} onClick={link.onClick}>{face}</a>}
    </li>
  );
}

export function OverviewDocsSection({ read }: { read: KeyDocsRead }): ReactNode {
  const tabLink = useTabLink();
  const view = overviewDocsView(read);
  const all = view.seeAll === null ? null : { name: view.seeAll.name, ...tabLink(view.seeAll.href) };
  const body = view.body;
  return (
    <InspectorSection id="docs" title={OVERVIEW_DOCS_TITLE} count={view.count} fold="docs">
      {body.kind === 'rows' ? body.rows.map((row) => (
        <div key={row.section} className="insp-docs-group" data-doc-group={row.label}>
          <h3 className="insp-docs-label">{row.label}</h3>
          <ul className="insp-doors">
            <DocRow row={row} />
          </ul>
        </div>
      )) : (
        <p className="insp-docs-note" data-docs={body.state} {...(body.state === 'failed' ? { 'data-word': body.word } : {})}>
          {body.sentence}
        </p>
      )}
      {all !== null && (
        <a className="insp-link insp-docs-all" aria-label={all.name} href={all.href} onClick={all.onClick}>
          {SEE_ALL_LABEL}
        </a>
      )}
    </InspectorSection>
  );
}
