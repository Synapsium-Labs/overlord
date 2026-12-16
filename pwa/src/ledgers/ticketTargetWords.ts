// What a ticket's name opens (programme console C7, plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`; design
// `2026-12-15-programme-console-design.md` §5.3a). Ring L1: pure, no store, no component. The epic page's ticket row and the
// Keryx drawer draw what this decides.
//
// THE ONE READER (D-9818). Wave C5 (pull request #5107) brought a reader with the Linear and brief answers to
// `liveChipWords.ts`; this one took those two answers and their notes word for word and adds Jira and Keryx, and C5's copy is
// gone. The work map's and the epic page's ticket names ask it.
//
// THE ORDER. Keryx: the ticket's project tracks in Keryx, its link is whole, and the ticket's key is in its project, so the
// ticket renders inside Overlord (the Keryx drawer, with the link out). Else Linear: the ticket's binding has an address. Else
// Jira: the project tracks in Jira, whole, and the key is in its project (`<base>/browse/<KEY>`, a new tab). Else the brief,
// with a note when a key or a binding stands that cannot be opened, so the name is never a dead link. The tracker kind decides
// Jira and Keryx only: a Linear binding opens wherever it stands, below a Keryx ticket.
import type { PlanView, TicketView } from '../../../shared/plan';
import {
  DEFAULT_TRACKER_LINK, ticketKeyInProject, trackerTicketHref, type KeryxTicketAnswer, type ProductTrackerLink,
} from '../../../shared/products';
import { linearHref } from './epicWords';

export type TicketTarget =
  | { readonly kind: 'keryx'; readonly product: number; readonly key: string; readonly href: string }
  | { readonly kind: 'linear'; readonly url: string; readonly identifier: string | null }
  | { readonly kind: 'jira'; readonly url: string; readonly key: string }
  | { readonly kind: 'brief'; readonly note: string | null };

const TRACKER_NAME = { jira: 'Jira', keryx: 'Keryx' } as const;

/** Why a keyed ticket cannot open in its tracker, or null when it can (or there is no key to open). */
function keyNote(key: string | null, link: ProductTrackerLink): string | null {
  if (key === null) return null;
  if (link.kind !== 'jira' && link.kind !== 'keryx') return `Its ticket key ${key} names no tracker this project links to.`;
  const name = TRACKER_NAME[link.kind];
  if (link.base === null || link.projectKey === null || trackerTicketHref(link, key) === null) {
    return `Its ${name} ticket ${key} cannot be opened: this project's ${name} link has no base address or project key.`;
  }
  if (!ticketKeyInProject(key, link.projectKey)) return `Its ${name} ticket ${key} is not in this project's ${name} project ${link.projectKey}.`;
  return null;
}

/** C5's notes for a Linear binding that cannot be opened (`liveChipWords.ts#ticketTargetOf`), word for word. */
function linearNote(ticket: Pick<TicketView, 'identifier' | 'sync' | 'syncWord'>): string | null {
  switch (ticket.sync) {
    case 'failed': return `Its Linear issue could not be read: ${ticket.syncWord ?? 'the sync failed'}.`;
    case 'pending': return 'Its Linear issue is not made yet.';
    case 'retired': return 'Its Linear issue was set aside.';
    case 'bound': return `Its Linear issue${ticket.identifier === null ? '' : ` ${ticket.identifier}`} has no address to open.`;
    default: return ticket.identifier === null ? null : `Its Linear issue ${ticket.identifier} has no address to open.`;
  }
}

/** What the ticket's name opens, by the order above. `tracker` is the plan read's (`PlanView.tracker`): null or absent reads as a
 *  project with no tracker set, Linear. */
export function ticketTargetOf(
  ticket: Pick<TicketView, 'url' | 'identifier' | 'sync' | 'syncWord' | 'trackerKey'> | null,
  tracker: PlanView['tracker'] | null = null,
): TicketTarget {
  if (ticket === null) return { kind: 'brief', note: null };
  const link = tracker?.link ?? DEFAULT_TRACKER_LINK;
  const key = ticket.trackerKey ?? null;
  const blocked = keyNote(key, link);
  if (key !== null && blocked === null && link.kind === 'keryx' && tracker != null) {
    return { kind: 'keryx', product: tracker.product, key, href: trackerTicketHref(link, key)! };
  }
  const url = ticket.sync === 'retired' ? null : linearHref(ticket.url);
  if (url !== null) return { kind: 'linear', url, identifier: ticket.identifier };
  if (key !== null && blocked === null && link.kind === 'jira') return { kind: 'jira', url: trackerTicketHref(link, key)!, key };
  return { kind: 'brief', note: blocked ?? linearNote(ticket) };
}

/** The name's accessible name: what tapping it does. */
export function ticketNameLabel(key: string, target: TicketTarget): string {
  switch (target.kind) {
    case 'keryx': return `Open ticket ${key} from Keryx`;
    case 'linear': return `Open ticket ${key} in Linear`;
    case 'jira': return `Open ticket ${key} in Jira`;
    default: return `Open the brief of ticket ${key}`;
  }
}

/** The Keryx drawer's words (`KeryxDrawer.tsx`). */
export const KERYX_DRAWER_WORDS = {
  title: (key: string): string => `Ticket ${key}`,
  reading: 'Reading the ticket from Keryx…',
  failed: 'The ticket could not be read from this server.',
  status: 'Status',
  noDescription: 'No description.',
  comments: 'Comments',
  noComments: 'No comments.',
  fullPage: 'The full page:',
  openInKeryx: 'Open in Keryx ↗',
  someone: 'someone',
} as const;

/** What the drawer says when it cannot show the ticket (pointing at the link out when there is one), or null when it shows it. */
export function keryxAnswerLine(a: KeryxTicketAnswer): string | null {
  if (a.kind === 'ticket') return null;
  return a.href === null ? a.why : `${a.why} Open it in Keryx instead.`;
}
