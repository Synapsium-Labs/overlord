// The Runs & claims tab's Mail section (programme console C4; design 2026-12-15 §5.3, §6 call 3): the programme's mail, folded, at
// the tab's foot. Ring L4: it reads the programme's newest deliveries (`api.programmeMail`) the first time it is opened and again
// on Refresh while open, and draws each as its subject, from → to and when, opening the Inbox (the existing mail view). It
// decides nothing: the rows and their order are the server's, the words and the answer's reading `programmeMailWords.ts`'.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button, cn, useNow } from '@overlord/ui';
import { inAppClick } from '../fleet/settingsText';
import { api } from '../lib/api';
import { ApiError } from '../lib/apiError';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { placePath } from '../lib/routes';
import { ageWords } from './ledgerWords';
import { MAIL_TEXT, mailFailure, mailFoldWords, mailWho, readProgrammeMail, type MailRead } from './programmeMailWords';
import './programmeHistory.css';

/** The programme's mail read (`api.programmeMail`); a test passes its own. */
export type ReadProgrammeMail = (slug: string) => Promise<unknown>;
const readMail: ReadProgrammeMail = (slug) => api.programmeMail(slug);

export function ProgrammeMailSection({ slug, epoch, read = readMail }: {
  slug: string;
  /** Moves on Refresh: an open section reads again. */
  epoch: number;
  read?: ReadProgrammeMail;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<MailRead | 'reading' | null>(null);
  const [retry, setRetry] = useState(0);
  const bodyId = useId();
  const now = useNow(30_000);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setShown('reading');
    read(slug).then(
      (a) => { if (live) setShown(readProgrammeMail(a, slug)); },
      (e: unknown) => { if (live) setShown(mailFailure(e instanceof ApiError ? e.status : null)); },
    );
    return () => { live = false; };
  }, [open, slug, epoch, retry, read]);
  const inbox = placePath('inbox');
  const count = shown !== null && shown !== 'reading' && shown.kind === 'rows' ? shown.mail.length : null;
  return (
    <section className="pv-card pmail" aria-label={MAIL_TEXT.heading} data-testid="programme-mail">
      <Button variant="ghost" size="fit" className="pmail-fold" aria-expanded={open} aria-controls={open ? bodyId : undefined}
        onClick={() => setOpen(!open)}>{mailFoldWords(count)}</Button>
      {open && (
        <div id={bodyId} className="pmail-body">
          {shown === 'reading' && <p className="wl-note" role="status">{MAIL_TEXT.reading}</p>}
          {shown !== null && shown !== 'reading' && shown.kind === 'older-server' && <p className="wl-note" role="status">{MAIL_TEXT.olderServer}</p>}
          {shown !== null && shown !== 'reading' && shown.kind === 'unreadable' && (
            <p className="wl-note" role="alert">
              {MAIL_TEXT.failed}{' '}
              <Button variant="ghost" size="fit" onClick={() => setRetry((n) => n + 1)}>{MAIL_TEXT.retry}</Button>
            </p>
          )}
          {shown !== null && shown !== 'reading' && shown.kind === 'rows' && (shown.mail.length === 0
            ? <p className="pv-none">{MAIL_TEXT.empty}</p>
            : (
              <ul className="pmail-rows">
                {shown.mail.map((m) => (
                  <li key={m.deliveryId} className="pmail-row" data-delivery={m.deliveryId}>
                    <span className="pmail-subject">
                      <a className={cn(GHOST_ANCHOR, 'pmail-link')} href={inbox} onClick={inAppClick(inbox)} title={MAIL_TEXT.open}>{m.subject}</a>
                    </span>
                    <span className="pmail-who">{mailWho(m)}</span>
                    <span className="pmail-when" title={new Date(m.at).toISOString()}>{ageWords(m.at, now)}</span>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      )}
    </section>
  );
}
