// The programme screen's History tab (programme console C4; design 2026-12-15 §5.3, §6 call 10). Ring L4: it reads one page of
// the programme's history from the server (`api.programmeHistory`, the paged form of `GET /api/programmes/:slug/history`), and
// the next one on Load older, and draws each event as a row that links to its object. It decides nothing: the order and the
// merge of the sources are the server's, the words, the answer's reading and each row's link `programmeHistoryWords.ts`'.
//
// A filter chip asks the server again with that kind (`kinds`), so a filtered page is full; Refresh (`epoch`) reads the first
// page again. An older server's answer (the whole story, no `events`) says the history needs a newer server; a failed first
// read says so with Try again; a failed Load older keeps the rows and says so beside the button.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, cn, useNow } from '@overlord/ui';
import type { ProgrammeHistoryEvent } from '../../../shared/programmeLifecycle';
import { inAppClick } from '../fleet/settingsText';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { ageWords } from './ledgerWords';
import {
  HISTORY_FILTERS, HISTORY_KIND_MARK, HISTORY_PAGE_SIZE, HISTORY_TEXT, historyHref, historyLine, kindsOf, readHistoryPage,
  type HistoryFilter, type HistoryLinks, type HistoryRead,
} from './programmeHistoryWords';
import './programmeHistory.css';

/** One page's read (`api.programmeHistory`); a test passes its own. */
export type ReadHistory = (slug: string, q: { readonly limit: number; readonly before: string | null; readonly kinds: readonly string[] | null }) => Promise<unknown>;
const readHistory: ReadHistory = (slug, q) => api.programmeHistory(slug, q);

type Shown =
  | { readonly kind: 'reading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'older-server' }
  | { readonly kind: 'rows'; readonly events: readonly ProgrammeHistoryEvent[]; readonly next: string | null; readonly more: 'idle' | 'reading' | 'failed' };

const asShown = (r: HistoryRead): Shown =>
  (r.kind === 'page' ? { kind: 'rows', events: r.events, next: r.next, more: 'idle' } : r.kind === 'older-server' ? { kind: 'older-server' } : { kind: 'failed' });

export function ProgrammeHistoryTab({ slug, epoch, links, read = readHistory }: {
  slug: string;
  /** Moves on Refresh: the first page is read again. */
  epoch: number;
  links: HistoryLinks;
  read?: ReadHistory;
}): ReactNode {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [shown, setShown] = useState<Shown>({ kind: 'reading' });
  const [retry, setRetry] = useState(0);
  // The read in flight: an answer for a filter, a page or a Refresh that has since moved on is dropped.
  const live = useRef(0);
  const now = useNow(30_000);
  useEffect(() => {
    const mine = ++live.current;
    setShown({ kind: 'reading' });
    read(slug, { limit: HISTORY_PAGE_SIZE, before: null, kinds: kindsOf(filter) }).then(
      (a) => { if (live.current === mine) setShown(asShown(readHistoryPage(a, slug))); },
      () => { if (live.current === mine) setShown({ kind: 'failed' }); },
    );
  }, [slug, filter, epoch, retry, read]);
  const loadOlder = useCallback(() => {
    if (shown.kind !== 'rows' || shown.next === null || shown.more === 'reading') return;
    const mine = live.current;
    const before = shown.next;
    setShown({ ...shown, more: 'reading' });
    const keep = shown.events;
    read(slug, { limit: HISTORY_PAGE_SIZE, before, kinds: kindsOf(filter) }).then(
      (a) => {
        if (live.current !== mine) return;
        const r = readHistoryPage(a, slug);
        setShown(r.kind === 'page' ? { kind: 'rows', events: [...keep, ...r.events], next: r.next, more: 'idle' }
          : { kind: 'rows', events: keep, next: before, more: 'failed' });
      },
      () => { if (live.current === mine) setShown({ kind: 'rows', events: keep, next: before, more: 'failed' }); },
    );
  }, [shown, read, slug, filter]);
  return (
    <section className="pv-card phist" aria-label={HISTORY_TEXT.heading} data-testid="programme-history">
      <h2 className="pv-h">{HISTORY_TEXT.heading}</h2>
      <div className="phist-filters" role="group" aria-label="Show">
        {HISTORY_FILTERS.map((f) => (
          <Button key={f.key} variant="ghost" size="fit" className="phist-filter" aria-pressed={filter === f.key} data-filter={f.key}
            onClick={() => setFilter(f.key)}>{f.word}</Button>
        ))}
      </div>
      {shown.kind === 'reading' && <p className="wl-note" role="status">{HISTORY_TEXT.reading}</p>}
      {shown.kind === 'older-server' && <p className="wl-note" role="status">{HISTORY_TEXT.olderServer}</p>}
      {shown.kind === 'failed' && (
        <p className="wl-note" role="alert">
          {HISTORY_TEXT.failed}{' '}
          <Button variant="ghost" size="fit" onClick={() => setRetry((n) => n + 1)}>{HISTORY_TEXT.retry}</Button>
        </p>
      )}
      {shown.kind === 'rows' && (shown.events.length === 0
        ? <p className="pv-none">{filter === 'all' ? HISTORY_TEXT.empty : HISTORY_TEXT.emptyFiltered}</p>
        : (
          <ul className="phist-rows">
            {shown.events.map((e) => {
              const line = historyLine(e);
              const href = historyHref(e, links);
              return (
                <li key={e.cursor} className="phist-row" data-kind={e.kind}>
                  <span className="phist-when" title={new Date(e.at).toISOString()}>{ageWords(e.at, now)}</span>
                  <span className="phist-mark">{HISTORY_KIND_MARK[e.kind]}</span>
                  <span className="phist-text">
                    {href === null ? line.text : <a className={cn(GHOST_ANCHOR, 'phist-link')} href={href} onClick={inAppClick(href)}>{line.text}</a>}
                    {line.detail !== null && <span className="phist-detail">{line.detail}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        ))}
      {shown.kind === 'rows' && shown.more === 'failed' && <p className="wl-note" role="alert">{HISTORY_TEXT.moreFailed}</p>}
      {shown.kind === 'rows' && shown.next !== null && (
        <Button variant="ghost" size="fit" className="phist-more" aria-busy={shown.more === 'reading'} onClick={loadOlder}>{HISTORY_TEXT.more}</Button>
      )}
    </section>
  );
}
