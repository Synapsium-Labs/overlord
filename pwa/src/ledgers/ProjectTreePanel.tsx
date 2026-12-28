// Project navigation. Each programme and its coordinator share one row.
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BareRow, Button, Icon, QC_ACTIONS, Select, Sheet, StatusDot, TextInput, cn, useNow } from '@overlord/ui';
import type { FleetSession } from '../../../shared/api';
import type { ProductWire } from '../../../shared/products';
import { useFleetChrome } from '../fleet/FleetChrome';
import { useFleetFlows } from '../fleet/FleetFlows';
import { useFolded } from '../fleet/foldState';
import { hibernatedSince } from '../fleet/hibernated';
import { rowStateWord } from '../fleet/sessionFacts';
import { sessionLabel } from '../fleet/sessionLabel';
import { navigate, useLocation } from '../lib/router';
import { nameToSend, projectsRefusal } from '../screens/settings/projectsWords';
import { inAppClick } from '../fleet/settingsText';
import { useHeard } from '../fleet/useHeard';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { programmePath, projectPath } from '../lib/routes';
import { portfolioOrderOf } from '../overlord/portfolioWords';
import { readValue, refreshProjectsIndex, useProjectsIndexStarted, useProjectsStore } from '../stores/projects';
import { ageWords, programmeWaitingCount } from './ledgerWords';
import { projectTree, type TreeProgramme, type TreeProject } from './projectTree';
import { TREE_WORDS as W, flagText, workersLine } from './treeWords';
import './ledgers.css';

const NO_SESSIONS: readonly FleetSession[] = [];
/** A project's name on its head: a link to its page, or the Unassigned group's plain word. */
const PROJECT_NAME = 'pt-name pt-project-name';

/** A waiting flag ("⚑3"), its tone the blocking rule's. */
function Flag({ count, blocking }: { count: number | null; blocking: boolean }): ReactNode {
  const flag = flagText(count);
  return flag === null ? null : <span className="pt-flag" data-tone={blocking ? 'danger' : 'warning'} title={W.waiting(count ?? 0)} aria-label={W.waiting(count ?? 0)}>{count}</span>;
}

/** The Assign act on an unassigned programme (call P-e): a project, then Assign. */
function AssignControl({ slug, products }: { slug: string; products: readonly ProductWire[] }): ReactNode {
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const product = products.find((p) => String(p.id) === chosen) ?? null;
  const assign = (): void => {
    if (product === null || busy) return;
    setBusy(true);
    api.assignProgrammeProduct(slug, product.id).then(
      () => { setSaid(W.assigned(slug, product.name)); void refreshProjectsIndex(); },
      () => setSaid(W.assignFailed),
    ).finally(() => setBusy(false));
  };
  return (
    <div className="pt-assign" data-assign={slug}>
      <Select value={chosen} disabled={busy} aria-label={`${W.assignTo}: ${slug}`} onChange={(e) => setChosen(e.currentTarget.value)}>
        <option value="" disabled>{W.assignTo}</option>
        {products.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
      </Select>
      <Button variant="ghost" size="fit" disabled={busy || product === null} onClick={assign}>{W.assign}</Button>
      {said !== null && <span className="pt-said" role="status">{said}</span>}
    </div>
  );
}

export function ProjectTreePanel({ selectedId, onOpen }: { selectedId: string | null; onOpen: (id: string) => void }): ReactNode {
  useProjectsIndexStarted();
  const chrome = useFleetChrome();
  const { path } = useLocation();
  const store = chrome.store;
  const { sessions, runs } = useHeard(store);
  const connected = store(s => s.conn === 'open');
  const working = (s: FleetSession): boolean => connected && s.status === 'busy' && s.bucket === 'working' &&
    !s.dialogPending && !s.withCoordinator && !s.askSummary && hibernatedSince(s) === null;
  const view = store((s) => s.waiting);
  const flows = useFleetFlows();
  const now = useNow(60_000);
  const products = readValue(useProjectsStore((s) => s.products));
  const rows = readValue(useProjectsStore((s) => s.programmes));
  const portfolio = useProjectsStore((s) => s.portfolio);
  const [folded, toggle] = useFolded();

  const tree = useMemo(() => (products === null ? [] : projectTree({
    products: products.products, unassigned: products.unassigned, rows,
    sessions: sessions ?? NO_SESSIONS, runs: runs ?? [], items: view?.items ?? [], portfolioOrder: portfolioOrderOf(portfolio),
    waitingOf: (slug) => programmeWaitingCount(view, sessions, runs, slug),
  })), [products, rows, sessions, runs, view, portfolio]);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const validName = nameToSend(name);
  const create = async (): Promise<void> => {
    if (!validName || saving) return;
    setSaving(true);
    setError('');
    try {
      const answer = await api.createProduct(validName);
      await refreshProjectsIndex();
      setCreating(false);
      setName('');
      navigate(projectPath(answer.product.id));
    } catch (err) {
      setError(projectsRefusal(err));
    } finally { setSaving(false); }
  };

  const actions = (s: FleetSession, lastActive?: string): ReactNode => (
    <Button variant="ghost" size="fit" className="pt-actions" title={lastActive} aria-label={`Actions for ${sessionLabel(s)}`}
      onClick={() => flows.openActions(s.id)}><Icon name="ellipsis" /></Button>
  );

  const line = (s: FleetSession): ReactNode => (
    <li key={s.id} className="pt-session" data-session={s.id} data-selected={s.id === selectedId || undefined}>
      <BareRow className="pt-open" onClick={() => onOpen(s.id)} title={sessionLabel(s) + " · " + rowStateWord(s)} aria-label={sessionLabel(s) + ", " + rowStateWord(s)}>
        {working(s) ? <span className="work-pulse" aria-hidden="true" /> : <StatusDot status={s.bucket} asleep={hibernatedSince(s) !== null} />}
        <span className="truncate">{sessionLabel(s)}</span>

      </BareRow>
      {actions(s)}
    </li>
  );

  const programme = (g: TreeProject, p: TreeProgramme): ReactNode => {
    const key = `tree-workers:${p.slug}`;
    const open = folded.has(key);
    const href = programmePath(p.slug);
    const current = path === href || path.startsWith(href + '/');
    const lead = p.coordinator;
    const active = (lead && working(lead)) || p.workers.some(working);
    const moved = p.lastMoveAt === null ? null : new Date(p.lastMoveAt);
    const age = moved && Number.isFinite(moved.getTime()) ? ageWords(moved.getTime(), now) : null;
    const pulse = active ? <span className="work-pulse" aria-hidden="true" /> : null;
    const menuOpen = lead && chrome.actions.open && chrome.actions.session?.id === lead.id;
    const workers = workersLine(p.workers, runs ?? []);
    const summary = [lead ? rowStateWord(lead) : W.noCoordinator, workers || (p.openRuns ? W.openRuns(p.openRuns) : '')].filter(Boolean).join(' · ');
    return (
      <li key={p.slug} className="pt-programme" data-programme={p.slug} data-blocking={p.blocking || undefined}
        data-selected={current || lead?.id === selectedId || undefined}>
        <div className="tree-row" data-session={lead?.id} data-menu={menuOpen || undefined}>
          {p.workers.length > 0 ? (
            <BareRow className="pt-chevron" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${workers} for ${p.title}`} onClick={() => toggle(key)}>
              <Icon name={open ? 'chevron-down' : 'chevron-right'} />
            </BareRow>
          ) : <span className="pt-spacer" />}
          {lead ? (
            <BareRow className="pt-coordinator" title={`${p.title} · ${sessionLabel(lead)} · ${summary}`}
              aria-label={`Open ${p.title} coordinator, ${sessionLabel(lead)}, ${summary}`} onClick={() => onOpen(lead.id)}>
              <span className="truncate">{p.title}</span>
            </BareRow>
          ) : (
            <a className={cn(GHOST_ANCHOR, 'pt-name pt-lead')} aria-current={current ? 'page' : undefined} href={href} title={p.title + " · " + summary} onClick={inAppClick(href)}>
              <span className="truncate">{p.title}</span>
            </a>
          )}
          {!lead && <span className="pt-status"><Flag count={p.waiting} blocking={p.blocking} /></span>}
          {lead && <a className={cn(GHOST_ANCHOR, 'pt-overview')} aria-current={current ? 'page' : undefined} aria-label={`${p.title} overview`} title={['Programme overview', summary, p.waiting ? W.waiting(p.waiting) : ''].filter(Boolean).join(' · ')}
            href={href} onClick={inAppClick(href)}>
              <Icon name="panel-right-open" />
              {p.waiting ? <Flag count={p.waiting} blocking={p.blocking} /> : active ? null : <StatusDot status={lead.bucket} asleep={hibernatedSince(lead) !== null} />}
            </a>}
          <span className="pt-tail">
            {age && moved ? (
              <time title={age} dateTime={moved.toISOString()} aria-label={active ? 'Working · ' + age : undefined}>
                {pulse ?? age.replace('just now', 'now').replace(' ago', '')}
              </time>
            ) : pulse}
            {lead && actions(lead, age ? `Last activity · ${age}` : undefined)}
          </span>
        </div>
        {g.product === null && products !== null && <AssignControl slug={p.slug} products={products.products} />}
        {open && p.workers.length > 0 && <ul className="pt-sessions">{p.workers.map(line)}</ul>}
      </li>
    );
  };

  const project = (g: TreeProject): ReactNode => {
    const key = `tree:${g.key}`;
    const open = !folded.has(key);
    const othersKey = `tree-others:${g.key}`;
    const othersOpen = folded.has(othersKey);
    const href = g.product === null ? null : projectPath(g.product.id);
    return (
      <section key={g.key} className="pt-project" data-project={g.key} data-blocking={g.blocking || undefined}>
        <div className="tree-row pt-project-head">
          <BareRow className="pt-chevron" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${g.name}`} onClick={() => toggle(key)}>
            <Icon name="folder-code" />
          </BareRow>
          {href === null
            ? <span className={PROJECT_NAME}>{g.name}</span>
            : <a className={cn(GHOST_ANCHOR, PROJECT_NAME)} href={href} onClick={inAppClick(href)}>
              <span className="truncate">{g.name}</span>
            </a>}
          {(!open || !g.programmes.some(p => p.waiting)) && <Flag count={g.waiting} blocking={g.blocking} />}
        </div>
        {open && (
          <>
            {g.programmes.length > 0 && <ul className="pt-programmes">{g.programmes.map((p) => programme(g, p))}</ul>}
            {g.others.length > 0 && (
              <div className="pt-fold">
                <BareRow className="pt-fold-toggle" aria-expanded={othersOpen} onClick={() => toggle(othersKey)}>
                  <Icon name={othersOpen ? 'chevron-down' : 'chevron-right'} /> {W.others(g.others.length)}
                </BareRow>
                {othersOpen && <ul className="pt-sessions">{g.others.map(line)}</ul>}
              </div>
            )}
            {g.programmes.length === 0 && g.others.length === 0 && <p className="pt-none">{W.empty}</p>}
          </>
        )}
      </section>
    );
  };

  return (
    <>
      <div className="pt-toolbar">
        <strong>Projects</strong>
        <Button variant="ghost" size="fit" title="New project" aria-label="New project" onClick={() => { setError(''); setCreating(true); }}>
          <Icon name="plus" />
        </Button>
        <a className={GHOST_ANCHOR} href="/settings/projects" title="Manage projects" aria-label="Manage projects"
          onClick={inAppClick('/settings/projects')}><Icon name="settings" /></a>
      </div>
      <div className="fleet-list pt-tree" data-panel="projects">
        {tree.map(project)}
        {tree.length === 0 && <p className="pt-none">Create your first project to organise programmes.</p>}
      </div>
      {creating && <Sheet open title="New project" onClose={() => { if (!saving) setCreating(false); }}
        footer={<div className={QC_ACTIONS}>
          <Button variant="ghost" disabled={saving} onClick={() => setCreating(false)}>Cancel</Button>
          <Button variant="primary" disabled={saving || !validName} onClick={() => void create()}>Create project</Button>
        </div>}>
        <div className="pt-create">
          <label>Project name
            <TextInput value={name} disabled={saving} onChange={e => setName(e.currentTarget.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void create(); }} />
          </label>
          <p className="settings-note">Repositories are tracked automatically when coordinators dispatch work.</p>
          {error && <p role="alert">{error}</p>}
        </div>
      </Sheet>}
    </>
  );
}
