import { useMemo, useState, type ReactNode } from 'react';
import { BareRow, Button, Icon, Select, StatusDot, TextInput } from '@overlord/ui';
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
import { projectTree, treeSessions } from '../ledgers/projectTree';
import { readValue, useProjectsStore } from '../stores/projects';
import { useHeard } from './useHeard';

export function FleetLanding({ fallback }: { fallback: ReactNode }): ReactNode {
  return useMediaQuery(DESK_QUERY) ? <CoordinatorDirectory fallback={fallback} /> : fallback;
}

const TONES: Record<ProgHue, string> = {
  cyan: 'bg-acct-cyan-tint text-acct-cyan',
  violet: 'bg-acct-violet-tint text-acct-violet',
  magenta: 'bg-acct-magenta-tint text-acct-magenta',
  blue: 'bg-acct-blue-tint text-acct-blue',
};

function useCoordinators() {
  const { sessions, runs } = useHeard(useFleetStore);
  const index = readValue(useProjectsStore(s => s.products));
  const rows = readValue(useProjectsStore(s => s.programmes));
  const waiting = useFleetStore((s) => s.waiting);
  return useMemo(() => {
    if (!sessions) return [];
    const owners = new Map<string, string>();
    if (index) {
      const groups = projectTree({ products: index.products, unassigned: index.unassigned, rows, sessions,
        runs: runs ?? [], items: waiting?.items ?? [], portfolioOrder: [], waitingOf: () => null });
      for (const group of groups) for (const s of treeSessions([group])) owners.set(s.id, group.name);
    }
    const hues = fleetHues(runs ?? []);
    const asks = waiting && needsYou(waiting.items, sessions, runs ?? []);
    // Only the fleet's designation qualifies. A worker may also claim runs.
    return sessions.filter(inDirectory).map(session => {
      const name = sessionLabel(session);
      const claims = claimedRunsOf(runs ?? [], session.id);
      const programmes = runsByProgram(claims).map(group => {
        const { slug, title, progress } = leadFacts(group.runs);
        const blockers = waiting?.items.filter(item => item.program === slug && isBlockingItem(item)) ?? [];
        return { slug, title, wave: progressWords(progress), blockers, count: asks && needsYouCount(asks, slug) };
      });
      const lead = claims.length ? hues.get(leadFacts(claims).slug) : undefined;
      const attention = operatorAsk(session) || !!session.limitWait || programmes.some(p => p.count);
      const project = owners.get(session.id) ?? session.project;
      const terms = [project, name, session.id, session.tasks?.active, session.askSummary, ...programmes.flatMap(p => [p.slug, p.title, ...p.blockers.map(b => b.title)])];
      return { session, name, project, programmes, lead, attention, search: terms.join(' ').toLowerCase() };
    }).sort((a, b) => a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
  }, [sessions, runs, waiting, index, rows]);
}

type Coordinator = ReturnType<typeof useCoordinators>[number];

function ProgrammeLine({ programme }: { programme: Coordinator['programmes'][number] }): ReactNode {
  const { slug, title, wave, count } = programme;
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
      {!!count && openable && (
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
      <BareRow className="coord-entry" aria-label={`Open ${name} in ${row.project}, ${state}`}
        onClick={() => navigate(sessionPath(session.id))}>
        <span className={`coord-symbol ${lead ? TONES[lead] : 'bg-raised'}`}><Icon name="network" /></span>
        <span className="coord-identity">
          <strong>{name}</strong>
          {(operatorAsk(session) || session.tasks?.active) && (
            <span className="coord-detail text-ink-secondary">
              {operatorAsk(session) ? session.askSummary || 'Needs your input' : session.tasks?.active}
            </span>
          )}
        </span>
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

function ProjectGroup({ project, group }: { project: string; group: Coordinator[] }): ReactNode {
  const [open, setOpen] = useState(true);
  return (
    <section className="coord-project">
      <h2>
        <BareRow className="coord-project-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} />
          <Icon name="folder-code" />{project} <span className="coord-total text-ink-secondary">{group.length}</span>
        </BareRow>
      </h2>
      {open && <div className="coord-list">
        {group.map(row => <CoordinatorRow key={row.session.id} row={row} />)}
      </div>}
    </section>
  );
}

/** A decision can hold multiple coordinators. Offer it once, with the context needed to open it. */
function Blockers({ projects }: { projects: Map<string, Coordinator[]> }): ReactNode {
  const decisions = new Map<number, { title: string; context: string }>();
  for (const [project, group] of projects) {
    for (const row of group) {
      for (const p of row.programmes) {
        for (const item of p.blockers) {
          if (!decisions.has(item.id)) decisions.set(item.id, { title: item.title, context: `${project} / ${p.title}` });
        }
      }
    }
  }
  if (!decisions.size) return null;
  return (
    <section className="coord-decisions" aria-label="Blocking decisions">
      {[...decisions].map(([id, decision]) => (
        <BareRow key={id} className="coord-decision bg-status-attention-tint" onClick={() => navigate(itemPath(id))}>
          <Icon name="hand" className="text-status-attention-text" />
          <span>
            <strong className="text-status-attention-text">Blocking · {decision.title}</strong>
            <span className="coord-detail text-status-attention-text">{decision.context}</span>
          </span>
          <Icon name="chevron-right" className="text-status-attention-text" />
        </BareRow>
      ))}
    </section>
  );
}

export function CoordinatorDirectory({ fallback }: { fallback: ReactNode }): ReactNode {
  const rows = useCoordinators();
  const [query, setQuery] = useState('');
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const [scope, setScope] = useState('');
  if (!rows.length) return fallback;
  const names = new Set(rows.map(row => row.project));
  const selected = names.has(scope) ? scope : '';
  const term = query.trim().toLowerCase();
  const projects = new Map<string, Coordinator[]>();
  let waiting = 0;
  for (const row of rows) {
    if (selected && row.project !== selected) continue;
    if (!row.search.includes(term)) continue;
    if (row.attention) waiting++;
    else if (onlyWaiting) continue;
    const project = row.project;
    const group = projects.get(project) ?? [];
    group.push(row);
    projects.set(project, group);
  }
  return (
    <section className="coord-directory" aria-label="Coordinator directory">
      <div className="coord-heading">
        <div>
          <h1>Coordinators</h1>
          <p className="coord-description text-ink-secondary">
            {rows.length} {rows.length === 1 ? 'coordinator' : 'coordinators'} across {names.size} {names.size === 1 ? 'project' : 'projects'}
          </p>
        </div>
        <Button variant="ghost" size="fit" aria-pressed={onlyWaiting}
          className="coord-focus aria-pressed:bg-raised" onClick={() => setOnlyWaiting(!onlyWaiting)}>
          <Icon name="hand" />Needs you ({waiting})
        </Button>
      </div>
      <div className="coord-tools">
        <label className="coord-search text-ink-secondary">
          <Icon name="search" />
          <TextInput type="search" className="coord-filter" aria-label="Filter coordinators"
            placeholder="Filter by keyword" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
        {names.size > 1 && (
          <Select aria-label="Project filter" className="coord-scope w-auto"
            value={selected} onChange={event => setScope(event.target.value)}>
            <option value="">All projects</option>
            {[...names].map(name => <option key={name} value={name}>{name}</option>)}
          </Select>
        )}
      </div>
      <Blockers projects={projects} />
      {projects.size === 0 && (
        <p role="status">{onlyWaiting ? 'No matching coordinators need you. Turn off Needs you to see all matches.' :
          'No matches. Try another name or clear the filter.'}</p>
      )}
      {[...projects].map(([project, group]) => (
        <ProjectGroup key={project} project={project} group={group} />
      ))}
    </section>
  );
}
