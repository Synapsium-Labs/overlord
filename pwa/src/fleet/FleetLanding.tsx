import { useMemo, useState, type ReactNode } from 'react';
import { BareRow, Button, Icon, StatusDot, TextInput } from '@overlord/ui';
import { inDirectory } from './coordinatorDirectory';
import { isBlockingItem, itemPath } from '../ledgers/ledgerWords';
import { needsYou, needsYouCount } from '../ledgers/needsYou';
import { navigate } from '../lib/router';
import { programmeIsOpenable, programmePath, sessionPath, waitingPath } from '../lib/routes';
import { DESK_QUERY, useMediaQuery } from '../lib/useMediaQuery';
import { useFleetStore } from '../stores/fleet';
import { hibernatedSince } from './hibernated';
import { fleetHues, leadFacts, progressWords, type ProgHue } from './programmeBoxes';
import { operatorAsk } from './rollup';
import { claimedRunsOf, runsByProgram } from './runWords';
import { rowStateWord } from './sessionFacts';
import { sessionLabel } from './sessionLabel';
import { useHeard } from './useHeard';

export function FleetLanding({ fallback }: { fallback: ReactNode }): ReactNode {
  return useMediaQuery(DESK_QUERY) ? <Directory fallback={fallback} /> : fallback;
}

const TONES: Record<ProgHue, string> = {
  cyan: 'bg-acct-cyan-tint text-acct-cyan',
  violet: 'bg-acct-violet-tint text-acct-violet',
  magenta: 'bg-acct-magenta-tint text-acct-magenta',
  blue: 'bg-acct-blue-tint text-acct-blue',
};

function useCoordinators() {
  const { sessions, runs } = useHeard(useFleetStore);
  const waiting = useFleetStore((s) => s.waiting);
  return useMemo(() => {
    if (!sessions) return [];
    const hues = fleetHues(runs ?? []);
    const asks = waiting && needsYou(waiting.items, sessions, runs ?? []);
    // Only the fleet's designation qualifies. A worker may also claim runs.
    return sessions.filter(inDirectory).map(session => {
      const name = sessionLabel(session);
      const claims = claimedRunsOf(runs ?? [], session.id);
      const programmes = runsByProgram(claims).map(group => {
        const { slug, title, progress } = leadFacts(group.runs);
        const blocker = waiting?.items.find(item => item.program === slug && isBlockingItem(item));
        return { slug, title, wave: progressWords(progress), blocker, count: asks && needsYouCount(asks, slug) };
      });
      const lead = claims.length ? hues.get(leadFacts(claims).slug) : undefined;
      const attention = operatorAsk(session) || !!session.limitWait || programmes.some(p => p.count);
      const terms = [session.project, name, session.id, ...programmes.flatMap(p => [p.slug, p.title, p.blocker?.title])];
      return { session, name, programmes, lead, attention, search: terms.join(' ').toLowerCase() };
    }).sort((a, b) => a.session.project.localeCompare(b.session.project) || a.name.localeCompare(b.name));
  }, [sessions, runs, waiting]);
}

type Coordinator = ReturnType<typeof useCoordinators>[number];

function ProgrammeLine({ programme }: { programme: Coordinator['programmes'][number] }): ReactNode {
  const { slug, title, wave, count, blocker } = programme;
  const openable = programmeIsOpenable(slug);
  return (
    <div className="coord-programme">
      {openable ? (
        <BareRow className="coord-programme-link" onClick={() => navigate(programmePath(slug))}>
          <Icon name="workflow" />{title}
        </BareRow>
      ) : <span>{title}</span>}
      {wave && <span className="coord-wave text-ink-secondary">
        {wave.share !== null && <span className="coord-track bg-raised" aria-hidden="true">
          <span className="bg-phosphor" style={{ width: `${wave.share * 100}%` }} />
        </span>}
        {wave.text}
      </span>}
      {blocker ? (
        <BareRow className="coord-request text-status-attention-text"
          onClick={() => navigate(itemPath(blocker.id))}>
          <Icon name="hand" /><span>Blocking · {blocker.title}</span><Icon name="chevron-right" />
        </BareRow>
      ) : !!count && openable && (
        <BareRow className="coord-request text-status-attention-text"
          onClick={() => navigate(waitingPath(slug))}>
          <Icon name="hand" />{count} waiting on you<Icon name="chevron-right" />
        </BareRow>
      )}
    </div>
  );
}

function CoordinatorRow({ row }: { row: Coordinator }): ReactNode {
  const { session, name, programmes, lead } = row;
  const state = rowStateWord(session);
  return (
    <div className="coord-row">
      <BareRow className="coord-entry" aria-label={`Open ${name} in ${session.project}, ${state}`}
        onClick={() => navigate(sessionPath(session.id))}>
        <span className={`coord-symbol ${lead ? TONES[lead] : 'bg-raised'}`}><Icon name="network" /></span>
        <strong>{name}</strong>
        <span className="coord-state text-ink-secondary">
          <StatusDot status={session.bucket} asleep={hibernatedSince(session) !== null} />
          {state}
        </span>
        <Icon name="chevron-right" />
      </BareRow>
      {programmes.map(programme => <ProgrammeLine key={programme.slug} programme={programme} />)}
    </div>
  );
}

function Directory({ fallback }: { fallback: ReactNode }): ReactNode {
  const rows = useCoordinators();
  const [query, setQuery] = useState('');
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  if (!rows.length) return fallback;
  const term = query.trim().toLowerCase();
  const projects = new Map<string, Coordinator[]>();
  let waiting = 0;
  for (const row of rows) {
    if (!row.search.includes(term)) continue;
    if (row.attention) waiting++;
    else if (onlyWaiting) continue;
    const project = row.session.project;
    const group = projects.get(project) ?? [];
    group.push(row);
    projects.set(project, group);
  }
  return (
    <section className="coord-directory" aria-label="Coordinator directory">
      <div className="coord-heading">
        <h1>Coordinators</h1>
        <Button variant="ghost" size="fit" aria-pressed={onlyWaiting}
          className="coord-focus aria-pressed:bg-raised" onClick={() => setOnlyWaiting(!onlyWaiting)}>
          <Icon name="hand" />Needs you ({waiting})
        </Button>
      </div>
      <label className="coord-search text-ink-secondary">
        <Icon name="search" />
        <TextInput type="search" className="coord-filter" aria-label="Filter coordinators"
          placeholder="Filter by project, coordinator, programme or blocker" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      {projects.size === 0 && (
        <p role="status">{onlyWaiting ? 'No matching coordinators need you. Turn off Needs you to see all matches.' :
          'No matches. Try another name or clear the filter.'}</p>
      )}
      {[...projects].map(([project, group]) => (
        <section key={project} className="coord-project">
          <h2><Icon name="folder-code" />{project} <span className="coord-total text-ink-secondary">{group.length}</span></h2>
          <div className="coord-list bg-surface">
            {group.map(row => <CoordinatorRow key={row.session.id} row={row} />)}
          </div>
        </section>
      ))}
    </section>
  );
}
