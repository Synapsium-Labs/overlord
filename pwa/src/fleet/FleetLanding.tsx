import { useState, type ReactNode } from 'react';
import { BareRow, Icon, StatusDot, TextInput } from '@overlord/ui';
import { isArchivedRow, type FleetSession } from '../../../shared/api';
import { navigate } from '../lib/router';
import { sessionPath } from '../lib/routes';
import { DESK_QUERY, useMediaQuery } from '../lib/useMediaQuery';
import { useFleetStore } from '../stores/fleet';
import { claimedRunsOf, programmeTitle } from './runWords';
import { coordinatorRole, rowStateWord } from './sessionFacts';
import { sessionLabel } from './sessionLabel';
import { hibernatedSince } from './hibernated';

export function FleetLanding({ fallback }: { fallback: ReactNode }): ReactNode {
  return useMediaQuery(DESK_QUERY) ? <Directory fallback={fallback} /> : fallback;
}

// Only the fleet's own coordinator designation qualifies. A worker may also claim runs.
function Directory({ fallback }: { fallback: ReactNode }): ReactNode {
  const sessions = useFleetStore((s) => s.sessions);
  const runs = useFleetStore((s) => s.runs);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const projects = new Map<string, { session: FleetSession; name: string; programmes: string }[]>();
  let count = 0;
  for (const session of sessions) {
    if (!coordinatorRole(session) || isArchivedRow(session)) continue;
    count++;
    const name = sessionLabel(session);
    const claims = claimedRunsOf(runs, session.id);
    const programmes = [...new Set(claims.map(r => r.program))]
      .map(slug => programmeTitle(slug, claims)).join(', ');
    if (![session.project, name, programmes, session.id].some(value => value.toLowerCase().includes(term))) continue;
    const rows = projects.get(session.project) ?? [];
    rows.push({ session, name, programmes });
    projects.set(session.project, rows);
  }
  if (!count) return fallback;
  return (
    <section className="coord-directory" aria-label="Coordinator directory">
      <div className="coord-heading">
        <h1>Coordinators</h1>
        <TextInput type="search" className="coord-filter" aria-label="Filter coordinators"
          placeholder="Filter by project, coordinator or programme" value={query}
          onChange={event => setQuery(event.target.value)} />
      </div>
      {projects.size === 0 && <p role="status">No matches. Try another name or clear the filter.</p>}
      {[...projects].sort(([a], [b]) => a.localeCompare(b)).map(([project, rows]) => (
        <section key={project} className="coord-project">
          <h2><Icon name="folder-code" />{project} <span className="coord-total text-ink-secondary">{rows.length}</span></h2>
          {rows.sort((a, b) => a.name.localeCompare(b.name)).map(({ session, name, programmes }) => (
            <BareRow key={session.id} className="coord-entry"
              aria-label={`Open ${name} in ${project}${programmes ? `, ${programmes}` : ''}, ${rowStateWord(session)}`}
              onClick={() => navigate(sessionPath(session.id))}>
              <Icon name="network" />
              <span className="coord-identity">
                <strong>{name}</strong>
                {programmes && <span className="text-ink-secondary">{programmes}</span>}
              </span>
              <span className="coord-state text-ink-secondary">
                <StatusDot status={session.bucket} asleep={hibernatedSince(session) !== null} />
                {rowStateWord(session)}
              </span>
              <Icon name="chevron-right" />
            </BareRow>
          ))}
        </section>
      ))}
    </section>
  );
}
