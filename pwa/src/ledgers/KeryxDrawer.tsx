// The Keryx drawer (programme console C7; design 2026-12-15 §5.3a). A ticket of a project that tracks in Keryx opens here,
// rendered inside Overlord: its title, status, description and comments, read through the server's Keryx port
// (`GET /api/products/:id/keryx/tickets/:key`), with "Open in Keryx ↗" for the full page. When the server cannot read it
// (`unconfigured`, `unreachable`, or the request failed), the drawer says why and shows the link out, so it is never a dead end.
// Keryx's text is drawn as plain text nodes, never Markdown or HTML.
//
// Ring L4: one read per opening; the words are `ticketTargetWords.ts`'.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Sheet, TextLink } from '@overlord/ui';
import type { KeryxTicketAnswer } from '../../../shared/products';
import { api } from '../lib/api';
import { openExternal } from '../lib/markdown';
import { KERYX_DRAWER_WORDS as W, keryxAnswerLine } from './ticketTargetWords';
import './ledgers.css';

/** What the drawer opens on: the project, the ticket's key, its plan title, and the link out the reader made. */
export interface KeryxTarget {
  readonly product: number;
  readonly key: string;
  readonly title: string;
  readonly href: string;
}

type KeryxSlot = { readonly kind: 'reading' } | { readonly kind: 'failed' } | { readonly kind: 'answer'; readonly answer: KeryxTicketAnswer };

const readDefault = (product: number, key: string): Promise<KeryxTicketAnswer> => api.keryxTicket(product, key);

export function KeryxDrawer({ target, onClose, readTicket = readDefault }: {
  target: KeryxTarget | null; onClose: () => void; readTicket?: (product: number, key: string) => Promise<KeryxTicketAnswer>;
}): ReactNode {
  const product = target?.product ?? null;
  const key = target?.key ?? null;
  const at = product === null || key === null ? null : `${product}:${key}`;
  const [held, setHeld] = useState<{ at: string; slot: KeryxSlot } | null>(null);
  useEffect(() => {
    if (product === null || key === null) return undefined;
    const reading = `${product}:${key}`;
    let live = true;
    setHeld({ at: reading, slot: { kind: 'reading' } });
    readTicket(product, key).then(
      (answer) => { if (live) setHeld({ at: reading, slot: { kind: 'answer', answer } }); },
      () => { if (live) setHeld({ at: reading, slot: { kind: 'failed' } }); },
    );
    return () => { live = false; };
  }, [product, key, readTicket]);
  if (target === null) return null;
  const slot: KeryxSlot = held !== null && held.at === at ? held.slot : { kind: 'reading' };
  const href = slot.kind === 'answer' ? (slot.answer.href ?? target.href) : target.href;
  return (
    <Sheet open onClose={onClose} title={W.title(target.key)} size="md">
      <div className="keryx-drawer" data-keryx={target.key} data-keryx-state={slot.kind === 'answer' ? slot.answer.kind : slot.kind}>
        {slot.kind === 'answer' && slot.answer.kind === 'ticket'
          ? <KeryxTicketBody answer={slot.answer} />
          : (
            <>
              <p className="keryx-title">{target.title}</p>
              <p className="wl-note" role={slot.kind === 'reading' ? 'status' : 'alert'}>
                {slot.kind === 'reading' ? W.reading : slot.kind === 'failed' ? W.failed : keryxAnswerLine(slot.answer)}
              </p>
            </>
          )}
        <p className="wl-note">
          {W.fullPage}{' '}
          <TextLink href={href} onClick={(e: MouseEvent<HTMLAnchorElement>) => openExternal(e, href)} data-keryx-out>{W.openInKeryx}</TextLink>
        </p>
      </div>
    </Sheet>
  );
}

function KeryxTicketBody({ answer }: { answer: Extract<KeryxTicketAnswer, { kind: 'ticket' }> }): ReactNode {
  const t = answer.ticket;
  return (
    <>
      <p className="keryx-title" data-keryx-title>{t.title}</p>
      {t.status !== '' && <p className="wl-note" data-keryx-status>{`${W.status}: ${t.status}`}</p>}
      {t.description === ''
        ? <p className="wl-note">{W.noDescription}</p>
        : <p className="keryx-text" data-keryx-description>{t.description}</p>}
      <h3 className="ep-h">{W.comments}</h3>
      {t.comments.length === 0
        ? <p className="wl-note">{W.noComments}</p>
        : (
          <ul className="ep-list" data-keryx-comments>
            {/* comments carry no id on the port's contract; their order is Keryx's and is fixed within one read */}
            {t.comments.map((c, i) => (
              <li key={i} className="ep-row">
                <span className="ep-meta">{c.author === '' ? W.someone : c.author}{c.at === null ? '' : ` · ${c.at}`}</span>
                <span className="keryx-text">{c.body}</span>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
