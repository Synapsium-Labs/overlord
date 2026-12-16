// Settings › Projects' words and decisions (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`; design
// `2026-12-15-programme-console-design.md` §5.0, §5.1). Ring L1: pure. `ProjectsSection.tsx` (L4) draws what this decides:
// which repositories a project can add, which are in no project, where a project can merge, what a door's answer or refusal
// says. The console says "project" for the server's `product`, and "repository" for its `project`.
import {
  isKeyedTracker, isTrackerProjectKey, trackerLinkOf,
  type ProductProgrammeWire, type ProductsAnswer, type ProductTracker, type ProductTrackerLinkBody, type ProductWire,
} from '../../../../shared/products';

export const PROJECTS_TEXT = {
  reading: 'Reading the projects…',
  readFailed: 'The projects could not be read.',
  retry: 'Read again',
  empty: 'No projects yet.',
  newName: 'New project',
  create: 'Create',
  rename: 'Rename',
  renameLabel: 'Name',
  save: 'Save',
  cancel: 'Cancel',
  repositories: 'Repositories',
  noRepositories: 'No repositories yet.',
  remove: 'Remove',
  addRepository: 'Add a repository',
  chooseRepository: 'Choose a repository…',
  add: 'Add',
  programmes: 'Programmes',
  merge: 'Merge into…',
  mergeTitle: (name: string): string => `Merge ${name} into another project`,
  mergeInto: 'Into',
  chooseTarget: 'Choose a project…',
  keepPool: "Keep this project's pool",
  keepTracker: "Keep this project's Linear team",
  mergeConfirm: 'Merge',
  mergeWhy: (source: string): string =>
    `${source}'s repositories and programmes move to the project you choose, and ${source} is removed.`,
  inNoProject: 'Repositories in no project',
  makeProject: 'Make a project',
  unassigned: 'Programmes in no project',
  assignTo: 'Assign to',
  chooseProject: 'Choose a project…',
  assign: 'Assign',
  created: (name: string): string => `${name} created.`,
  saved: 'Saved.',
  merged: (target: string): string => `Merged into ${target}.`,
  assigned: (slug: string, name: string): string => `${slug} is now in ${name}.`,
  poolFrom: 'Pool from',
  trackerFrom: 'Linear team from',
  noSource: "None (each repository's own)",
  sourcesWhy: "The project's sessions are placed by this repository's pool, and its programmes use this repository's Linear team.",
  tracker: 'Tracker',
  trackerWhy: "What a ticket's name opens: its Linear issue, its Jira or Keryx ticket by the key its coordinator recorded, or its brief.",
  trackerBase: 'Base address',
  trackerProjectKey: 'Project key',
  trackerSave: 'Save tracker',
  trackerKeyedNeeds: 'Jira and Keryx need an https base address and an upper-case project key, such as ABC.',
} as const;

/** The tracker choices (programme console C7), in the order the select offers them. */
export const TRACKER_CHOICES: readonly { readonly kind: ProductTracker; readonly label: string }[] = [
  { kind: 'linear', label: 'Linear (the team above)' },
  { kind: 'jira', label: 'Jira (opens in a new tab)' },
  { kind: 'keryx', label: 'Keryx (shown inside Overlord)' },
  { kind: 'none', label: 'None (the brief)' },
];

/** The tracker card's editable state, seeded from the project's stored link. */
export interface TrackerDraft { readonly kind: ProductTracker; readonly base: string; readonly projectKey: string }
export function trackerDraftOf(p: ProductWire): TrackerDraft {
  const link = trackerLinkOf(p);
  return { kind: link.kind, base: link.base ?? '', projectKey: link.projectKey ?? '' };
}

/** The body the sources door takes for a draft, or null while a keyed tracker lacks its base address or a well-formed project
 *  key (Save stays off). The door checks the address itself. */
export function trackerLinkToSend(d: TrackerDraft): ProductTrackerLinkBody | null {
  if (!isKeyedTracker(d.kind)) return { kind: d.kind };
  const base = d.base.trim();
  const projectKey = d.projectKey.trim();
  return base === '' || !isTrackerProjectKey(projectKey) ? null : { kind: d.kind, base, projectKey };
}

/** Whose pool or Linear team a merge keeps, as the sheet offers it: the target's first (the default, call P-b). */
export const MERGE_KEEP_CHOICES = [
  { keep: 'target', label: 'The project merged into' },
  { keep: 'source', label: 'This project' },
] as const;

/** The list read's answer, or null when the body is not one this console can read. */
export function productsOf(body: unknown): ProductsAnswer | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Partial<ProductsAnswer>;
  if (b.ok !== true || !Array.isArray(b.products) || !Array.isArray(b.unassigned)) return null;
  const okProduct = (p: unknown): boolean => typeof p === 'object' && p !== null && typeof (p as ProductWire).id === 'number'
    && typeof (p as ProductWire).name === 'string' && Array.isArray((p as ProductWire).repositories)
    && Array.isArray((p as ProductWire).programmes) && typeof (p as ProductWire).counts === 'object';
  const okProgramme = (g: unknown): boolean => typeof g === 'object' && g !== null && typeof (g as ProductProgrammeWire).slug === 'string';
  return b.products.every(okProduct) && b.unassigned.every(okProgramme) ? b as ProductsAnswer : null;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A project's one line under its name: its repositories, its live programmes and its open runs. */
export function productLine(p: ProductWire): string {
  const parts = [plural(p.counts.repositories, 'repository', 'repositories'), plural(p.counts.liveProgrammes, 'programme', 'programmes')];
  if (p.counts.openRuns > 0) parts.push(plural(p.counts.openRuns, 'open run', 'open runs'));
  return parts.join(' · ');
}

/** The box's repositories this project does not hold yet, sorted: what its Add offers. */
export function repositoriesToAdd(boxRepositories: readonly string[], product: ProductWire): string[] {
  const held = new Set(product.repositories);
  return [...new Set(boxRepositories)].filter((r) => !held.has(r)).sort();
}

/** The box's repositories no project holds, sorted: each is offered "Make a project" (D-9808). */
export function repositoriesInNoProject(boxRepositories: readonly string[], products: readonly ProductWire[]): string[] {
  const held = new Set(products.flatMap((p) => p.repositories));
  return [...new Set(boxRepositories)].filter((r) => !held.has(r)).sort();
}

/** Where a project can merge: every other project. */
export function mergeTargets(products: readonly ProductWire[], source: number): ProductWire[] {
  return products.filter((p) => p.id !== source);
}

/** What a project's Pool from and Linear team from offer (Projects P2): none first (each session's own repository, as before
 *  projects), then each of its repositories. The value of none is the empty string. */
export function sourceOptions(p: ProductWire): { value: string; label: string }[] {
  return [{ value: '', label: PROJECTS_TEXT.noSource }, ...p.repositories.map((r) => ({ value: r, label: r }))];
}

/** A Pool from or Linear team from choice as the door takes it: the empty string is null (none). */
export const sourceToSend = (value: string): string | null => (value === '' ? null : value);

/** A name the create and rename doors will take (trimmed, non-blank), or null: the button stays off for null. */
export function nameToSend(raw: string): string | null {
  const name = raw.trim();
  return name.length === 0 ? null : name;
}

const REFUSALS: Readonly<Record<string, string>> = {
  'product-name-taken': 'Another project already has that name.',
  'unknown-product': 'That project is gone. Read the list again.',
  'unknown-programme': 'That programme is gone. Read the list again.',
  'merge-into-self': 'A project cannot merge into itself.',
  'repository-not-in-product': 'That repository is not in this project any more. Read the list again.',
  'bad-request': 'The server refused the request.',
  unavailable: 'This server has no coordination database, so it holds no projects.',
};

/** What a failed door says: the server's word when it sent one this console knows, else a plain failure. */
export function projectsRefusal(err: unknown): string {
  const body = typeof err === 'object' && err !== null ? (err as { body?: unknown }).body : undefined;
  const word = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  if (typeof word === 'string' && REFUSALS[word] !== undefined) {
    const detail = (body as { detail?: unknown }).detail;
    return word === 'bad-request' && typeof detail === 'string' ? `${REFUSALS[word]} ${detail}` : REFUSALS[word]!;
  }
  return 'The request failed. Try again.';
}
