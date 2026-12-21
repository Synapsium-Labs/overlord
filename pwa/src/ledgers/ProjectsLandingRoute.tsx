// `/projects` and `/programmes` (programme console C1; design 2026-12-15 §5.1, §5.6 and §6 call 1): the landing choice. It asks
// `projectsLanding` (L1) where to go, from the programme last opened on this device and the ranked index, and replaces the
// address with that place once the reads have answered, so the landing never stays in history. With nothing to open it lists
// the projects, each a link to its page. Ring L4.
import type { ReactNode } from 'react';
import { EmptyState, PageScaffold, cn } from '@overlord/ui';
import { inAppClick } from '../fleet/settingsText';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { projectPath } from '../lib/routes';
import { useReplaceWhen } from '../overlord/HomeRoute';
import { useConsoleIndex } from '../stores/projects';
import { lastProgramme } from './lastProgramme';
import { projectsLanding } from './projectsLanding';
import './ledgers.css';
import { TREE_WORDS } from './treeWords';

export const LANDING_WORDS = {
  title: 'Projects',
  none: 'No project yet. Settings › Projects makes one from a repository.',

} as const;

export function ProjectsLanding(): ReactNode {
  const index = useConsoleIndex();
  const choice = projectsLanding({
    last: lastProgramme(),
    programmes: index.ready && index.answered ? index.programmes : index.ready ? [] : null,
    rankedProducts: index.ready ? index.products : null,
    absent: index.absent,
  });
  useReplaceWhen(choice.kind === 'go' ? choice.href : null);
  return (
    <PageScaffold title={LANDING_WORDS.title} data-landing={choice.kind}>
      {choice.kind === 'wait' || choice.kind === 'go' ? <EmptyState data-state="loading">{TREE_WORDS.reading}</EmptyState>
        : !index.answered ? <EmptyState data-state="error">{TREE_WORDS.unread}</EmptyState>
          : index.products.length === 0 ? <EmptyState data-state="ok">{LANDING_WORDS.none}</EmptyState>
            : (
              <ul className="pp-list">
                {index.products.map((p) => {
                  const href = projectPath(p.id);
                  return <li key={p.id}><a className={cn(GHOST_ANCHOR)} href={href} onClick={inAppClick(href)}>{p.name}</a></li>;
                })}
              </ul>
            )}
    </PageScaffold>
  );
}

/** A route that only moves on (design §5.6): `/programmes/all/runs` to the Runs board (call 12), `/programmes/all/waiting` to
 *  today's Waiting on you list until C2 puts the All programmes scope there. Replaces, so the redirect never stays in history. */
export function ReplaceRoute({ to }: { to: string }): ReactNode {
  useReplaceWhen(to);
  return <p className="shell-placeholder-copy" role="status">Loading…</p>;
}
