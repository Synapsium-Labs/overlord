// The project tree's words (programme console C1; design 2026-12-15 §5.1): L1, pure. Every sentence the side panel's tree and
// the project page say about a project, a programme and its sessions, decided once.
import type { FleetSession, RunSummary } from '../../../shared/api';
import { presenceOf } from '../fleet/presence';
import { boundOpenRun } from '../fleet/runWords';
import { PROJECTS_TEXT } from '../screens/settings/projectsWords';
import type { TreeProgramme, TreeProject } from './projectTree';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const TREE_WORDS = {
  unassigned: 'Unassigned',
  assign: 'Assign',
  assignTo: 'Assign to a project',
  assigned: (slug: string, name: string) => `${slug} is now in ${name}.`,
  assignFailed: 'The programme could not be assigned.',
  noCoordinator: 'no coordinator',
  others: (n: number) => `other sessions (${n})`,
  alsoRuns: (slugs: readonly string[]) => `also runs ${slugs.join(', ')}`,
  repositories: (n: number) => plural(n, 'repository', 'repositories'),
  openRuns: (n: number) => plural(n, 'run', 'runs'),
  waiting: (n: number) => `${n} waiting on you`,
  empty: 'No programme and no session yet.',
  /** Settings › Projects' own sentence, so the two never drift. */
  unread: PROJECTS_TEXT.readFailed,
  reading: 'Reading the projects…',
} as const;

/** The fold line under a coordinator: "2 workers · 1 reviewer", from each session's bound open run's kind. */
export function workersLine(workers: readonly FleetSession[], runs: readonly RunSummary[]): string {
  const reviewers = workers.filter((s) => boundOpenRun(runs, s)?.kind === 'review').length;
  const rest = workers.length - reviewers;
  return [rest > 0 ? plural(rest, 'worker', 'workers') : null, reviewers > 0 ? plural(reviewers, 'reviewer', 'reviewers') : null]
    .filter((x): x is string => x !== null).join(' · ');
}

/** A programme row's open by default: when a session works in it. A programme with none starts folded. */
export const programmeOpensByDefault = (p: TreeProgramme): boolean => p.coordinator !== null || p.workers.length > 0;

/** A project's source count, said on its head: its repositories; nothing for the Unassigned group. */
export const sourcesLine = (g: TreeProject): string | null => (g.product === null ? null : TREE_WORDS.repositories(g.product.repositories.length));

/** A count's flag text ("⚑10"), or null for none or unknown. */
export const flagText = (n: number | null): string | null => (n === null || n === 0 ? null : `⚑${n}`);

/** The coordinator line of a programme card (design §5.2): whether it has a live coordinator, a sleeping one, a stopped one,
 *  or none. The server's word for the row (`presenceOf`), so a sleeper reads asleep, never stopped; one the server could not
 *  measure says so. */
const PRESENCE_WORD: Readonly<Record<ReturnType<typeof presenceOf>, string>> = {
  alive: 'coordinator: alive', asleep: 'coordinator: asleep', dead: 'coordinator: stopped', unknown: 'coordinator: not measured',
};
/** Use the same reading for the card label and its live conversation shortcut. */
export function coordinatorState(lead: FleetSession | null, uncertain = false) {
  if (uncertain) return { alive: false, label: PRESENCE_WORD.unknown };
  if (lead === null) return { alive: false, label: 'coordinator: none' };
  const state = presenceOf(lead);
  return { alive: state === 'alive', label: PRESENCE_WORD[state] };
}

export function coordinatorStateWord(lead: FleetSession | null): string {
  return coordinatorState(lead).label;
}

/** A programme card's progress line, from its row's wave counts: "3 of 7 waves done", or null with no wave yet. */
export function waveProgress(waves: { readonly done: number; readonly working: number; readonly waiting: number; readonly queued: number; readonly failed: number } | null) {
  if (waves === null) return null;
  const total = waves.done + waves.working + waves.waiting + waves.queued + waves.failed;
  return total === 0 ? null : { done: waves.done, total, label: `${waves.done} of ${plural(total, 'wave', 'waves')} done` };
}

export function progressLine(waves: Parameters<typeof waveProgress>[0]): string | null {
  return waveProgress(waves)?.label ?? null;
}
