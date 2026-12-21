// L1, context Coordination: the Runs & claims tab's Mail section's words and its one reader (programme console C4; design
// 2026-12-15 §6 call 3). The server answers the programme's newest deliveries, newest first (`GET /api/programmes/:slug/mail`);
// nothing here orders or filters them. A row this build cannot read is left out, never drawn half.
import type { MailSummary } from '../../../shared/api';
import { isRecord } from '../lib/wire';

export const MAIL_TEXT = {
  heading: 'Mail',
  reading: 'Reading the programme\'s mail…',
  empty: 'No mail names a run of this programme.',
  failed: 'The programme\'s mail could not be read.',
  olderServer: 'The programme\'s mail needs a newer server.',
  retry: 'Try again',
  open: 'Open the Inbox',
} as const;

/** What the read came to: the rows, a server too old to answer it (its 404), or an answer this build cannot read. */
export type MailRead =
  | { readonly kind: 'rows'; readonly mail: readonly MailSummary[] }
  | { readonly kind: 'older-server' }
  | { readonly kind: 'unreadable' };

const isRow = (v: unknown): v is MailSummary => isRecord(v) && typeof v['deliveryId'] === 'number' && typeof v['at'] === 'number'
  && typeof v['subject'] === 'string' && typeof v['fromId'] === 'string' && typeof v['toId'] === 'string';

/** The one reader of the mail read's answer, for programme `slug`. */
export function readProgrammeMail(answer: unknown, slug: string): MailRead {
  if (!isRecord(answer) || answer['ok'] !== true || answer['program'] !== slug || !Array.isArray(answer['mail'])) return { kind: 'unreadable' };
  return { kind: 'rows', mail: answer['mail'].filter(isRow) };
}

/** A failed read's meaning: a 404 is a server that has no such read (an older server), anything else a failure. */
export const mailFailure = (status: number | null): MailRead => (status === 404 ? { kind: 'older-server' } : { kind: 'unreadable' });

/** "from → to", the row's second line. */
export const mailWho = (m: Pick<MailSummary, 'fromId' | 'toId'>): string => `${m.fromId} → ${m.toId}`;

/** The fold head: the heading, with the count once read. */
export const mailFoldWords = (count: number | null): string => (count === null ? MAIL_TEXT.heading : `${MAIL_TEXT.heading} · ${count}`);
