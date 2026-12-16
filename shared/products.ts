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
}

/** One project: its repositories, its programmes and their counts. `poolOf` and `trackerOf` name the repository whose pool
 *  and Linear team the project keeps, always one of its own or null for none (Projects P2: its sessions are placed by the
 *  `poolOf` repository's tag, and its programmes' tracker reads take the `trackerOf` repository's team). */
export interface ProductWire {
  readonly id: number;
  readonly name: string;
  readonly createdAt: number;
  readonly repositories: readonly string[];
  readonly programmes: readonly ProductProgrammeWire[];
  readonly poolOf: string | null;
  readonly trackerOf: string | null;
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
}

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
