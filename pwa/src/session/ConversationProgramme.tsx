import { heardRuns, heardSessions } from '../fleet/useHeard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { inAppClick } from '../fleet/settingsText';
import { boundOpenRun, programmeTitle } from '../fleet/runWords';
import { programmeWaitingCount } from '../ledgers/ledgerWords';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { programmeIsOpenable, programmePath, programmeTabPath, projectPath } from '../lib/routes';
import { boundCoordinatorOf } from '../lib/boundCoordinator';
import type { FleetStore } from '../stores/fleet';
import { useProjectsStore } from '../stores/projects';
import type { FleetSession, RunSummary } from '../../../shared/api';

const TRAIL_LABEL = 'block min-w-0 truncate';

export interface ConversationProgramme {
  slug: string;
  title: string;
  owner?: boolean;
  project?: { id: number; name: string } | null;
  waiting?: number | null;
}

export function useConversationProgramme(fleet: FleetStore, session: FleetSession | null, runs: readonly RunSummary[]) {
  const index = useProjectsStore(s => s.programmes);
  const products = useProjectsStore(s => s.products);
  const online = fleet(s => s.conn === 'open' && heardSessions(s) !== null);
  const worker = session && boundOpenRun(runs, session);
  const rows = online && index.state === 'answered' ? index.value : [];
  const matches = session && !worker ? rows.filter(r => boundCoordinatorOf(r) === session.id) : [];
  const candidate = matches.length === 1 ? matches[0] : undefined;
  const owner = candidate && !candidate.claimConflict && !candidate.coordinatorGone &&
    programmeIsOpenable(candidate.slug) && rows.filter(r => r.slug === candidate.slug).length === 1 ? candidate : null;
  const parents = owner && products.state === 'answered'
    ? products.value.products.filter(p => p.programmes.some(m => m.slug === owner.slug)) : [];
  const project = parents.length === 1 && products.state === 'answered' &&
    !products.value.unassigned.some(m => m.slug === owner?.slug) ? parents[0] : null;
  const waiting = fleet(s => owner && heardRuns(s) !== null ? programmeWaitingCount(s.waiting, heardSessions(s), heardRuns(s), owner.slug) : null);

  // Remember only a verified binding. A gap in the index is never evidence of a handover.
  const previous = useRef<{ id: string; slug: string; title: string } | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!session || !online || index.state !== 'answered') return;
    if (owner) {
      previous.current = { id: session.id, slug: owner.slug, title: owner.title };
      setNotice('');
      return;
    }
    const old = previous.current;
    if (!old || old.id !== session.id || matches.length > 0) return;
    const found = index.value.filter(r => r.slug === old.slug);
    const replacement = found.length === 1 ? found[0] : undefined;
    const next = boundCoordinatorOf(replacement);
    if (replacement && !replacement.claimConflict && !replacement.coordinatorGone && next && next !== old.id) {
      setNotice(old.title + ' was handed over. Your draft stays in this conversation.');
      previous.current = null;
    }
  }, [session, online, index, owner, matches.length]);
  const programme: ConversationProgramme | null = worker
    ? { slug: worker.program, owner: false, title: programmeTitle(worker.program, runs) }
    : owner ? { slug: owner.slug, title: owner.title, owner: true, project: project ?? null, waiting } : null;
  return { programme, notice };
}

export function ProgrammeTrail({ programme, overview = false }: {
  programme: ConversationProgramme; overview?: boolean;
}): ReactNode {
  const { slug, title, project, waiting } = programme;
  const href = programmePath(slug);
  const pending = programmeTabPath(slug, 'waiting');
  return (
    <nav className="conversation-trail" aria-label={overview ? 'Programme overview links' : 'Conversation programme'}>
      {project && <>
        <a className={GHOST_ANCHOR + ' conversation-project'} href={projectPath(project.id)}
          onClick={inAppClick(projectPath(project.id))} title={project.name}><span className={TRAIL_LABEL}>{project.name}</span></a>
        <span aria-hidden="true">›</span>
      </>}
      <a className={GHOST_ANCHOR + ' conversation-programme'} href={href} onClick={inAppClick(href)} title={title}><span className={TRAIL_LABEL}>{title}</span></a>
      {waiting != null && waiting > 0 && (
        <a className={GHOST_ANCHOR + ' conversation-waiting'} href={pending} onClick={inAppClick(pending)}
          aria-label={waiting + ' waiting on you in ' + title} title="Waiting on you"><span>{waiting}</span></a>
      )}
    </nav>
  );
}
