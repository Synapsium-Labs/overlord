// One project's page, `/projects/<id>` (programme console C1; design 2026-12-15 §5.1): its programmes as cards (the goal line,
// the progress, the waiting count and the coordinator's state), its other sessions, and its sources (repositories, the pool and
// the tracker it keeps, read only), with a link to Settings › Projects, where they are changed. A card opens the programme.
// Ring L4: it reads the console index and the fleet store, and decides nothing: the project's programmes and sessions are
// `projectTree`'s, every word `treeWords.ts`'.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { EmptyState, Icon, PageScaffold, cn } from '@overlord/ui';
import type { FleetSession } from '../../../shared/api';
import { WorksOnChip } from '../fleet/SessionLine';
import { sessionLabel } from '../fleet/sessionLabel';
import { inAppClick } from '../fleet/settingsText';
import { useHeard } from '../fleet/useHeard';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { navigate } from '../lib/router';
import { placePath, programmePath, sessionPath } from '../lib/routes';
import { portfolioOrderOf } from '../overlord/portfolioWords';
import { readValue, useProjectsIndexStarted, useProjectsStore } from '../stores/projects';
import { useFleetStore, type FleetStore } from '../stores/fleet';
import { programmeWaitingCount } from './ledgerWords';
import { projectTree } from './projectTree';
import { TREE_WORDS, coordinatorStateWord, progressLine } from './treeWords';
import './ledgers.css';

export const PROJECT_WORDS = {
  programmes: 'Programmes',
  others: 'Other sessions',
  sources: 'Sources',
  repositories: 'Repositories',
  pool: 'Pool',
  tracker: 'Tracker',
  keptFrom: (repo: string | null) => (repo === null ? 'none chosen' : `${repo}'s`),
  settings: 'Change in Settings › Projects',
  noProgrammes: 'No programme in this project is open.',
  noOthers: 'No other session.',
  noSuch: 'There is no such project.',
  reading: 'Reading the project…',
} as const;

const SETTINGS_PROJECTS = '/settings/projects';
const NO_SESSIONS: readonly FleetSession[] = [];

export function ProjectScreen({ id, store = useFleetStore }: { id: number; store?: FleetStore }): ReactNode {
  useProjectsIndexStarted();
  const productsRead = useProjectsStore((s) => s.products);
  const rows = readValue(useProjectsStore((s) => s.programmes));
  const portfolio = useProjectsStore((s) => s.portfolio);
  const { sessions, runs } = useHeard(store);
  const view = store((s) => s.waiting);
  const products = readValue(productsRead);
  const group = useMemo(() => (products === null ? null : projectTree({
    products: products.products, unassigned: products.unassigned, rows, sessions: sessions ?? NO_SESSIONS, runs: runs ?? [],
    items: view?.items ?? [], portfolioOrder: portfolioOrderOf(portfolio), waitingOf: (slug) => programmeWaitingCount(view, sessions, runs, slug),
  }).find((g) => g.product?.id === id) ?? null), [products, rows, sessions, runs, view, portfolio, id]);
  const back = { label: 'Back to Projects', onClick: () => navigate(placePath('projects')) };
  if (group === null || group.product === null) {
    const word = productsRead.state === 'loading' ? PROJECT_WORDS.reading : products === null ? TREE_WORDS.unread : PROJECT_WORDS.noSuch;
    return <PageScaffold title="Project" back={back}><EmptyState data-state={productsRead.state === 'loading' ? 'loading' : 'error'}>{word}</EmptyState></PageScaffold>;
  }
  const product = group.product;
  const tracked = product.trackedRepositories ?? product.repositories;
  const rowOf = new Map((rows ?? []).map((r) => [r.slug, r] as const));
  return (
    <PageScaffold title={product.name} wide data-project={product.id} back={back}
      actions={<a className={cn(GHOST_ANCHOR, 'gap-2')} aria-label={PROJECT_WORDS.settings} title={PROJECT_WORDS.settings} href={SETTINGS_PROJECTS} onClick={inAppClick(SETTINGS_PROJECTS)}>
        <Icon name="settings" /><span className="hidden sm:inline">{PROJECT_WORDS.settings}</span>
      </a>}>
      <section className="pv-card" aria-label={PROJECT_WORDS.programmes}>
        <h2 className="pv-h">{PROJECT_WORDS.programmes}</h2>
        {group.programmes.length === 0 ? <p className="pv-none">{PROJECT_WORDS.noProgrammes}</p> : (
          <ul className="pp-cards">
            {group.programmes.map((p) => {
              const href = programmePath(p.slug);
              const repos = product.programmes.find(g => g.slug === p.slug)?.repositories ?? [];
              const goal = view?.goals.find((g) => g.program === p.slug)?.inShort ?? null;
              const progress = progressLine(rowOf.get(p.slug)?.waves ?? null);
              return (
                <li key={p.slug} className="pp-card" data-programme={p.slug} data-blocking={p.blocking || undefined}>
                  <a className={cn(GHOST_ANCHOR, 'pp-card-title')} href={href} onClick={inAppClick(href)}>{p.title}</a>
                  {repos.length > 0 && <div className="pp-repos" data-repositories={p.slug}>
                    {repos.map(r => <span key={r}><Icon name="folder-code" />{r}</span>)}
                  </div>}
                  {goal !== null && <p className="pp-card-goal">{goal}</p>}
                  <p className="pp-card-facts">
                    {[progress, p.waiting === null ? null : TREE_WORDS.waiting(p.waiting), coordinatorStateWord(p.coordinator)]
                      .filter((x): x is string => x !== null).join(' · ')}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="pv-card" aria-label={PROJECT_WORDS.others}>
        <h2 className="pv-h">{PROJECT_WORDS.others}</h2>
        {group.others.length === 0 ? <p className="pv-none">{PROJECT_WORDS.noOthers}</p> : (
          <ul className="pp-sessions">
            {group.others.map((s) => {
              const href = sessionPath(s.id);
              return (
                <li key={s.id} data-session={s.id}>
                  <a className={cn(GHOST_ANCHOR, 'pp-session-name')} href={href} onClick={inAppClick(href)}>{sessionLabel(s)}</a> <WorksOnChip project={s.project} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="pv-card" aria-label={PROJECT_WORDS.sources}>
        <h2 className="pv-h">{PROJECT_WORDS.sources}</h2>
        <dl className="pp-sources">
          <dt>{PROJECT_WORDS.repositories}</dt>
          <dd data-sources="repositories">{tracked.length === 0 ? '—' : tracked.join(', ')}</dd>
          <dt>{PROJECT_WORDS.pool}</dt>
          <dd data-sources="pool">{PROJECT_WORDS.keptFrom(product.poolOf)}</dd>
          <dt>{PROJECT_WORDS.tracker}</dt>
          <dd data-sources="tracker">{PROJECT_WORDS.keptFrom(product.trackerOf)}</dd>
        </dl>
      </section>
    </PageScaffold>
  );
}
