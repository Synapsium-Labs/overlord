// Whether the server reads a Keryx ticket for the drawer (programme console C7, plan
// `docs/superpowers/plans/2026-12-16-programme-console-c7.md`; design `2026-12-15-programme-console-design.md` §5.3a). Ring L1
// policy, context C5: pure, no I/O. `productsRoutes.ts` (L4) asks it, then asks the Keryx port only on `read`.
import { ticketKeyInProject, trackerTicketHref, type ProductTrackerLink } from '../../../shared/products.js';

export type KeryxReadDecision =
  | { readonly kind: 'read'; readonly base: string; readonly key: string; readonly href: string }
  | { readonly kind: 'unconfigured'; readonly why: string; readonly href: string | null };

/** Read only a whole Keryx link (a base and a project key) and a key in its project. Every other answer is `unconfigured`, with
 *  the link out when the project's link can make one (a Keryx link whose key is in another project still links out). */
export function keryxReadOf(link: ProductTrackerLink, key: string): KeryxReadDecision {
  if (link.kind !== 'keryx') {
    return { kind: 'unconfigured', why: 'This project\'s tracker is not Keryx.', href: null };
  }
  const href = trackerTicketHref(link, key);
  if (link.base === null || link.projectKey === null || href === null) {
    return { kind: 'unconfigured', why: 'This project\'s Keryx link has no base address or project key.', href: null };
  }
  if (!ticketKeyInProject(key, link.projectKey)) {
    return { kind: 'unconfigured', why: `${key} is not in this project's Keryx project ${link.projectKey}.`, href };
  }
  return { kind: 'read', base: link.base, key, href };
}
