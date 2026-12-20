// Project overview. Membership and ordering come from projectTree, decisions from the existing Waiting feed.
import { Fragment, useMemo, type ReactNode } from 'react';
import { EmptyState, Icon, PageScaffold, cn } from '@overlord/ui';
import { isArchivedRow, type FleetSession } from '../../../shared/api';
import { presenceOf } from '../fleet/presence';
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
import { isBlockingItem, itemPath, programmeWaitingCount } from './ledgerWords';
import { projectTree } from './projectTree';
import { TREE_WORDS, coordinatorStateWord, waveProgress } from './treeWords';
import './ledgers.css';

export const PROJECT_WORDS = {
  programmes: 'Programmes',
  others: 'Other sessions',
  sources: 'Project details',
  repositories: 'Repositories',
  pool: 'Pool',
  tracker: 'Tracker',
  keptFrom: (repo: string | null) => (repo === null ? 'none chosen' : `${repo}'s`),
  settings: 'Change in Settings › Projects',
  noProgrammes: 'No programme in this project is open.',
  noSuch: 'There is no such project.',
  reading: 'Reading the project…',
} as const;

const SETTINGS_PROJECTS = '/settings/projects';
const NO_SESSIONS: readonly FleetSession[] = [];

// @promise PJD-1
export function ProjectScreen({ id, store = useFleetStore }: { id: number; store?: FleetStore }): ReactNode {
  useProjectsIndexStarted();
  const productsRead = useProjectsStore((s) => s.products);
  const programmeRead = useProjectsStore((s) => s.programmes);
  const rows = readValue(programmeRead);
  const portfolio = useProjectsStore((s) => s.portfolio);
  const { sessions, runs } = useHeard(store);
  const connected = store((s) => s.conn === 'open');
  const linkLost = store((s) => s.linkLost || s.conn === 'down');
  const waiting = store((s) => s.waiting);
  // A replay of the same decision must not increase the count or change its position.
  const view = useMemo(() => waiting && ({
    ...waiting, items: [...new Map(waiting.items.map(item => [item.id, item])).values()],
  }), [waiting]);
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
  const stale = linkLost || productsRead.state === 'stale' || programmeRead.state === 'stale';
  const measured = connected && !stale && runs !== null && sessions !== null && group.waiting !== null;
  const count = group.programmes.length;
  const open = group.programmes.reduce((n, p) => n + p.openRuns, 0);
  const priority = group.programmes.find(p => p.blocking);
  const blocker = priority && view?.items.find(item => item.program === priority.slug && isBlockingItem(item));
  const review = blocker && itemPath(blocker.id);
  const tracked = product.trackedRepositories ?? product.repositories;
  const rowOf = new Map((rows ?? []).map((r) => [r.slug, r] as const));
  return (
    <PageScaffold title={product.name} wide data-project={product.id} back={back}
      actions={<a className={cn(GHOST_ANCHOR, 'gap-2')} aria-label={PROJECT_WORDS.settings} title={PROJECT_WORDS.settings} href={SETTINGS_PROJECTS} onClick={inAppClick(SETTINGS_PROJECTS)}>
        <Icon name="settings" /><span className="hidden sm:inline">{PROJECT_WORDS.settings}</span>
      </a>}>
      <section className="pv-card pp-overview" aria-label="Project activity">
        <div className="pp-metrics">
          <span><Icon name="workflow" />{count} {count === 1 ? 'programme' : 'programmes'}</span>{' '}
          {measured ? <>
            <span><Icon name="network" />{open} open {open === 1 ? 'run' : 'runs'}</span>{' '}
            <span data-pending={group.waiting || undefined}><Icon name="hand" />{group.waiting} waiting on you</span>
          </> : <span>{stale ? 'Last known activity' : 'Checking activity…'}</span>}
        </div>
        {priority && blocker && review && (
          <a className={cn(GHOST_ANCHOR, 'pp-decision')} href={review} onClick={inAppClick(review)}>
            <span><span className="pp-priority">Needs you · {priority.title}</span><strong>{blocker.title}</strong></span>
            <Icon name="chevron-right" />
          </a>
        )}
      </section>
      <section className="pv-card" aria-label={PROJECT_WORDS.programmes}>
        <h2 className="pv-h">{PROJECT_WORDS.programmes}</h2>
        {group.programmes.length === 0 ? <p className="pv-none">{PROJECT_WORDS.noProgrammes}</p> : (
          <ul className="pp-cards">
            {group.programmes.map((p) => {
              const href = programmePath(p.slug);
              const row = rowOf.get(p.slug);
              const lead = p.coordinator;
              // The tree also places historic claimants. Only a current, unambiguous lead gets a shortcut.
              const confirmed = connected && !stale && programmeRead.state === 'answered' && !p.ended
                && row?.coordinatorLine === 'led' && !row.coordinatorGone && lead !== null
                && row.coordinator === lead.id && (!row.boundSession || row.boundSession === lead.id)
                && presenceOf(lead) === 'alive' && !isArchivedRow(lead)
                && !rows?.some(other => other.slug !== p.slug && other.coordinator === lead.id);
              const conversation = confirmed ? sessionPath(lead.id) : null;
              const goal = (confirmed && lead.tasks?.active) || view?.goals.find(g => g.program === p.slug)?.inShort;
              const progress = waveProgress(row?.waves ?? null);
              const presence = row?.coordinatorLine === 'no-coordinator' ? coordinatorStateWord(null)
                : row?.coordinatorLine === 'unmeasured' || stale || sessions === null
                  || (row?.coordinatorLine === 'led' && (!lead || lead.id !== row.coordinator)) ? 'coordinator: not measured' : coordinatorStateWord(lead);
              return (
                <li key={p.slug} className="pp-card" data-programme={p.slug} data-blocking={p.blocking || undefined}>
                  <div className="pp-work">
                    <a className={cn(GHOST_ANCHOR, 'pp-card-title')} href={href} onClick={inAppClick(href)}>
                      <span>{p.title}</span><Icon name="chevron-right" />
                    </a>
                    {goal && <p className="pp-card-goal">{goal}</p>}
                  </div>
                  <div className="pp-status">
                    {progress && <div className="pp-progress">
                      <progress aria-label={`${p.title} waves`} max={progress.total} value={progress.done} />
                      {progress.label}
                    </div>}
                    <p className="pp-card-facts">
                      {[p.waiting === null || !measured ? null : TREE_WORDS.waiting(p.waiting), conversation ? null : presence]
                        .filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {conversation && (
                    <a className={cn(GHOST_ANCHOR, 'pp-lead')} href={conversation} onClick={inAppClick(conversation)}
                      aria-label={`Open coordinator for ${p.title}`}>
                      <Icon name="network" />Coordinator
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <details className="pv-card pp-details">
        <summary><Icon name="folder-code" />{PROJECT_WORDS.sources}<Icon name="chevron-down" /></summary>
        <dl className="pp-sources">
          <dt>{PROJECT_WORDS.repositories}</dt>
          <dd data-sources="repositories">{tracked.length === 0 ? '—' : tracked.join(', ')}</dd>
          {product.programmes.map(p => p.repositories?.length ? (
            <Fragment key={p.slug}>
              <dt>{p.title || p.slug}</dt>
              <dd className="pp-repos" data-repositories={p.slug}>
                {p.repositories.map(r => <span key={r}><Icon name="folder-code" />{r}</span>)}
              </dd>
            </Fragment>
          ) : null)}
          <dt>{PROJECT_WORDS.pool}</dt>
          <dd data-sources="pool">{PROJECT_WORDS.keptFrom(product.poolOf)}</dd>
          <dt>{PROJECT_WORDS.tracker}</dt>
          <dd data-sources="tracker">{PROJECT_WORDS.keptFrom(product.trackerOf)}</dd>
        </dl>
      </details>
      {group.others.length > 0 && <section className="pv-card" aria-label={PROJECT_WORDS.others}>
        <h2 className="pv-h">{PROJECT_WORDS.others}</h2>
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
      </section>}
    </PageScaffold>
  );
}
