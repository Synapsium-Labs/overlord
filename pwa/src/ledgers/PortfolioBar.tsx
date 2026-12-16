// The portfolio bar above the programme header (programme console C1; design 2026-12-15 §5.2): one line across every programme,
// each figure but the first a link. Ring L4: it reads the console index and the fleet store; the figures are `portfolioBar`'s.
import type { ReactNode } from 'react';
import { cn } from '@overlord/ui';
import { waitingItemsCount } from '../fleet/navBadges';
import { inAppClick } from '../fleet/settingsText';
import { useHeard } from '../fleet/useHeard';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { isStuckRun } from '../screens/StuckBand';
import { useFleetStore, type FleetStore } from '../stores/fleet';
import { useConsoleIndex } from '../stores/projects';
import { BAR_WORDS, portfolioBar } from './portfolioBarWords';

export function PortfolioBar({ store = useFleetStore }: { store?: FleetStore }): ReactNode {
  const index = useConsoleIndex();
  const { sessions, runs } = useHeard(store);
  const view = store((s) => s.waiting);
  const figures = portfolioBar({
    programmes: index.programmes, runs, isStuck: isStuckRun, waiting: waitingItemsCount(view, sessions, runs), items: view?.items ?? [],
  });
  return (
    <nav className="pb-bar" aria-label={BAR_WORDS.label}>
      <span className="pb-label">{BAR_WORDS.label}:</span>
      {figures.map((f, i) => (
        <span key={f.key} className="pb-figure" data-figure={f.key} data-tone={f.tone}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {f.href === null ? f.text : <a className={cn(GHOST_ANCHOR, 'pb-link')} href={f.href} aria-label={BAR_WORDS.linkName(f.text)} onClick={inAppClick(f.href)}>{f.text}</a>}
        </span>
      ))}
    </nav>
  );
}
