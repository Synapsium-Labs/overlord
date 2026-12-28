// The operator's project (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`; design
// `2026-12-15-programme-console-design.md` §5.0): its wire, its doors' refusal words and its two name grammars. Code name
// `product`, so it never collides with `project`, which stays a repository on the wire and in ccd; the console calls it
// "Project". Ring L0: imports nothing.

/** A programme as a project lists it. `homeProject` is the programme's home repository, or null when none was stored. */
export interface ProductProgrammeWire {
  readonly slug: string;
  readonly title: string;
  readonly state: string;
  readonly homeProject: string | null;
  /** Home and dispatched repositories. Older servers omit this. */
  readonly repositories?: readonly string[];
}

/** One project: its repositories, its programmes and their counts. `poolOf` and `trackerOf` name the repository whose pool
 *  and Linear team the project keeps, always one of its own or null for none (Projects P2: its sessions are placed by the
 *  `poolOf` repository's tag, and its programmes' tracker reads take the `trackerOf` repository's team). */
export interface ProductWire {
  readonly id: number;
  readonly name: string;
  readonly createdAt: number;
  /** Observed usage only, independent of operator-configured placement. */
  readonly trackedRepositories?: readonly string[];
  /** Effective placement includes configured repositories. */
  readonly repositories: readonly string[];
  readonly programmes: readonly ProductProgrammeWire[];
  readonly poolOf: string | null;
  readonly trackerOf: string | null;
  /** Which tracker the project's tickets live in, and for Jira and Keryx where (programme console C7). Absent from an older
   *  server: read it through `trackerLinkOf`. */
  readonly trackerLink?: ProductTrackerLink;
  readonly counts: {
    readonly repositories: number;
    readonly programmes: number;
    /** Programmes that have not ended. */
    readonly liveProgrammes: number;
    /** Runs of the project's programmes that are not done or failed. */
    readonly openRuns: number;
  };
}

/** `GET /api/products`: every project by name, and the programmes in none (not ended, no placeholder; call P-e). */
export interface ProductsAnswer {
  readonly ok: true;
  readonly products: readonly ProductWire[];
  readonly unassigned: readonly ProductProgrammeWire[];
}

/** Every write door but the programme's answers the project it left. */
export interface ProductAnswer {
  readonly ok: true;
  readonly product: ProductWire;
}

/** `POST /api/products/:id/sources`' body (Projects P2): whose pool (`pool`) and whose Linear team (`tracker`) the project
 *  keeps, each one of its repositories or null for none; an absent side is unchanged. */
export interface ProductSourcesBody {
  readonly pool?: string | null;
  readonly tracker?: string | null;
  /** Programme console C7: which tracker the project's tickets live in. Jira and Keryx need `base` and `projectKey`; the other
   *  two store neither. */
  readonly trackerLink?: ProductTrackerLinkBody;
}

// ── Tracker links (programme console C7; design §5.3a) ──────────────────────────────────────────────────────────────────

/** Which tracker a project's tickets live in. `linear` opens a ticket's Linear binding (the team is `trackerOf`'s), `jira`
 *  links out to the ticket's Jira issue, `keryx` renders its Keryx ticket inside Overlord, `none` opens the brief. */
export const PRODUCT_TRACKERS = ['linear', 'jira', 'keryx', 'none'] as const;
export type ProductTracker = (typeof PRODUCT_TRACKERS)[number];
/** The trackers that need a base address and a project key. */
export const KEYED_TRACKERS = ['jira', 'keryx'] as const;
export const isKeyedTracker = (k: ProductTracker): k is (typeof KEYED_TRACKERS)[number] =>
  (KEYED_TRACKERS as readonly string[]).includes(k);

/** A project's tracker link. `base` and `projectKey` are null for `linear` and `none`, and for a keyed tracker the store holds
 *  them as the door took them (the base normalised, no trailing `/`). */
export interface ProductTrackerLink {
  readonly kind: ProductTracker;
  readonly base: string | null;
  readonly projectKey: string | null;
}
export interface ProductTrackerLinkBody {
  readonly kind: ProductTracker;
  readonly base?: string | null;
  readonly projectKey?: string | null;
}
/** A project that never set its tracker: today's, Linear. */
export const DEFAULT_TRACKER_LINK: ProductTrackerLink = { kind: 'linear', base: null, projectKey: null };
/** The one reader of a project's tracker link off the wire: an older server's project has none, which is the default. */
export const trackerLinkOf = (p: Pick<ProductWire, 'trackerLink'>): ProductTrackerLink => p.trackerLink ?? DEFAULT_TRACKER_LINK;

/** A tracker project key: an upper-case letter, then up to 19 upper-case letters, digits or `_` (Jira's grammar, D-9817). */
export const isTrackerProjectKey = (raw: unknown): raw is string => typeof raw === 'string' && /^[A-Z][A-Z0-9_]{0,19}$/.test(raw);
/** A tracker ticket key, `<PROJECT>-<n>` (`ABC-12`). */
export const isTrackerTicketKey = (raw: unknown): raw is string =>
  typeof raw === 'string' && /^[A-Z][A-Z0-9_]{0,19}-[1-9][0-9]{0,8}$/.test(raw);
/** Whether a ticket key is in the project's tracker project (`ABC-12` in `ABC`). */
export const ticketKeyInProject = (key: string, projectKey: string): boolean => key.startsWith(`${projectKey}-`);

/** Where a tracker ticket opens in the tracker's own page, or null when the link is not whole: Jira's `<base>/browse/<KEY>`,
 *  and Keryx's `<base>/tickets/<KEY>` (D-9817: assumed until Keryx's API is known). */
export function trackerTicketHref(link: ProductTrackerLink, key: string): string | null {
  if (link.base === null || !isTrackerTicketKey(key)) return null;
  if (link.kind === 'jira') return `${link.base}/browse/${key}`;
  if (link.kind === 'keryx') return `${link.base}/tickets/${key}`;
  return null;
}

/** A Keryx ticket as the Keryx port answers it (D-9817): its text is Keryx's, drawn as plain text. */
export interface KeryxTicketWire {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly status: string;
  /** The ticket's own page when Keryx names one. */
  readonly url: string | null;
  readonly comments: readonly { readonly author: string; readonly body: string; readonly at: string | null }[];
}
/** `GET /api/products/:id/keryx/tickets/:key`'s answer: the ticket, or why it cannot be read here, each with the link out
 *  (`href`) when the project's link can make one. `unconfigured`: the project's tracker is not Keryx, its link is not whole, or
 *  the key is not in its project. `unreachable`: the read failed, timed out, was refused or answered a body this server cannot
 *  read. */
export type KeryxTicketAnswer =
  | { readonly ok: true; readonly kind: 'ticket'; readonly ticket: KeryxTicketWire; readonly href: string }
  | { readonly ok: true; readonly kind: 'unconfigured'; readonly why: string; readonly href: string | null }
  | { readonly ok: true; readonly kind: 'unreachable'; readonly why: string; readonly href: string };

/** `POST /api/programmes/:slug/product`'s answer. */
export interface ProgrammeProductAnswer {
  readonly ok: true;
  readonly slug: string;
  readonly product: number;
}

/** Whose pool or Linear team a merge keeps: the target's (the default, call P-b) or the source's. */
export const PRODUCT_MERGE_KEEPS = ['target', 'source'] as const;
export type ProductMergeKeep = (typeof PRODUCT_MERGE_KEEPS)[number];

/** The merge door's body. */
export interface ProductMergeBody {
  readonly into: number;
  readonly pool?: ProductMergeKeep;
  readonly tracker?: ProductMergeKeep;
}

/** The doors' own refusal words, each with its ONE status, spread into `shared/refusal.ts`'s `REFUSAL_STATUS`
 *  (`PROGRAMME_DOOR_REFUSALS`' idiom). CHOSEN, not measured. The doors also answer `bad-request` (400) and
 *  `unknown-programme` (404), which older tables hold. */
export const PRODUCT_DOOR_REFUSALS = {
  'unknown-product': 404, 'product-name-taken': 409, 'merge-into-self': 409, 'repository-not-in-product': 409,
} as const;
export type ProductDoorRefusal = keyof typeof PRODUCT_DOOR_REFUSALS;

/** The doors' kebab words, for the code-word census (`mail-routes.test.ts`): their refusals. Each rides a door's answer,
 *  never a mail rejection. */
const PRODUCT_WORDS: ReadonlySet<string> = new Set<string>(Object.keys(PRODUCT_DOOR_REFUSALS));
export const isProductDoorWord = (w: string): boolean => PRODUCT_WORDS.has(w);

/** A project's name: at most this many characters after trimming. */
export const PRODUCT_NAME_MAX = 80;

/** A project name as the doors store it (trimmed), or null when it is blank, too long or holds a control character. */
export function shapeProductName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (name.length === 0 || name.length > PRODUCT_NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

/** A repository name a project may hold: one path segment, no whitespace or control character, not `.` or `..`. Looser than
 *  the ledger walk's grammar on purpose: ccd accepts a leading `-` or `_`, and a project must be able to hold any repository
 *  the box lists. Nothing joins it into a path. */
export function isRepositoryName(raw: unknown): raw is string {
  // eslint-disable-next-line no-control-regex
  return typeof raw === 'string' && /^[^\s/\\\u0000-\u001f\u007f]{1,200}$/.test(raw) && raw !== '.' && raw !== '..';
}
