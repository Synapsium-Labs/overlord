// The side panel's project tree (programme console C1; design 2026-12-15 §5.1): the desk's sessions column and the phone's Fleet
// screen draw it in place of the repository cards while the console index answers (D-9811). Each project heads its
// programmes (the coordinator on top, its workers and reviewers folded beneath it) and its other sessions; programmes in no
// project lead the tree under "Unassigned", each with its Assign act (P1's door). A session row is the fleet's own
// `SessionLine`, which says the repository the session works in.
//
// Ring L4: it reads the fleet chrome's store and the console index, folds per device (`useFolded`) and calls the Assign door.
// What it lists and in what order is `projectTree`'s; every word is `treeWords.ts`'.
import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { BareRow, Button, Icon, Select, cn } from '@overlord/ui';
import type { FleetSession } from '../../../shared/api';
import type { ProductWire } from '../../../shared/products';
import { useFleetChrome } from '../fleet/FleetChrome';
import { useFleetFlows } from '../fleet/FleetFlows';
import { useFolded } from '../fleet/foldState';
import { SessionLine } from '../fleet/SessionLine';
import { inAppClick } from '../fleet/settingsText';
import { useHeard } from '../fleet/useHeard';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { programmePath, projectPath } from '../lib/routes';
import { portfolioOrderOf } from '../overlord/portfolioWords';
import { readValue, refreshProjectsIndex, useProjectsIndexStarted, useProjectsStore } from '../stores/projects';
import { programmeWaitingCount } from './ledgerWords';
import { projectTree, type TreeProgramme, type TreeProject } from './projectTree';
import { TREE_WORDS as W, flagText, programmeOpensByDefault, sourcesLine, workersLine } from './treeWords';
import './ledgers.css';

const NO_SESSIONS: readonly FleetSession[] = [];
/** A project's name on its head: a link to its page, or the Unassigned group's plain word. */
const PROJECT_NAME = 'pt-name pt-project-name';

/** A waiting flag ("⚑3"), its tone the blocking rule's. */
function Flag({ count, blocking }: { count: number | null; blocking: boolean }): ReactNode {
  const flag = flagText(count);
  return flag === null ? null : <span className="pt-flag" data-tone={blocking ? 'danger' : 'warning'} title={W.waiting(count ?? 0)}>{flag}</span>;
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
  const store = chrome.store;
  const { sessions, runs } = useHeard(store);
  const view = store((s) => s.waiting);
  const roster = store((s) => s.roster);
  const flows = useFleetFlows();
  const products = readValue(useProjectsStore((s) => s.products));
  const rows = readValue(useProjectsStore((s) => s.programmes));
  const portfolio = useProjectsStore((s) => s.portfolio);
  const [folded, toggle] = useFolded();
  const onActions = useCallback((s: FleetSession): void => flows.openActions(s.id), [flows]);

  const tree = useMemo(() => (products === null ? [] : projectTree({
    products: products.products, unassigned: products.unassigned, rows,
    sessions: sessions ?? NO_SESSIONS, runs: runs ?? [], items: view?.items ?? [], portfolioOrder: portfolioOrderOf(portfolio),
    waitingOf: (slug) => programmeWaitingCount(view, sessions, runs, slug),
  })), [products, rows, sessions, runs, view, portfolio]);

  const line = (s: FleetSession, extra?: ReactNode): ReactNode => (
    <li key={s.id} className="pt-session" data-session={s.id}>
      <SessionLine session={s} onOpen={onOpen} selected={s.id === selectedId} onActions={onActions} roster={roster} workingOn={s.project} />
      {extra}
    </li>
  );

  const programme = (g: TreeProject, p: TreeProgramme): ReactNode => {
    const key = `tree-prog:${p.slug}`;
    const open = programmeOpensByDefault(p) !== folded.has(key);
    const workersKey = `tree-workers:${p.slug}`;
    const workersOpen = folded.has(workersKey);
    const href = programmePath(p.slug);
    return (
      <li key={p.slug} className="pt-programme" data-programme={p.slug} data-blocking={p.blocking || undefined}>
        <div className="tree-row">
          <BareRow className="pt-chevron" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${p.title}`} onClick={() => toggle(key)}>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} />
          </BareRow>
          <a className={cn(GHOST_ANCHOR, 'pt-name')} href={href} onClick={inAppClick(href)}>{p.title}</a>
          <Flag count={p.waiting} blocking={p.blocking} />
          {p.openRuns > 0 && <span className="pt-runs">{W.openRuns(p.openRuns)}</span>}
        </div>
        {g.product === null && products !== null && <AssignControl slug={p.slug} products={products.products} />}
        {open && (
          <ul className="pt-sessions">
            {p.coordinator === null
              ? <li className="pt-none">{W.noCoordinator}</li>
              : line(p.coordinator, p.alsoRuns.length > 0 ? <p className="pt-also">{W.alsoRuns(p.alsoRuns)}</p> : undefined)}
            {p.workers.length > 0 && (
              <li className="pt-fold">
                <BareRow className="pt-fold-toggle" aria-expanded={workersOpen} onClick={() => toggle(workersKey)}>
                  <Icon name={workersOpen ? 'chevron-down' : 'chevron-right'} /> {workersLine(p.workers, runs ?? [])}
                </BareRow>
                {workersOpen && <ul className="pt-sessions">{p.workers.map((s) => line(s))}</ul>}
              </li>
            )}
          </ul>
        )}
      </li>
    );
  };

  const project = (g: TreeProject): ReactNode => {
    const key = `tree:${g.key}`;
    const open = !folded.has(key);
    const othersKey = `tree-others:${g.key}`;
    const othersOpen = folded.has(othersKey);
    const sources = sourcesLine(g);
    const href = g.product === null ? null : projectPath(g.product.id);
    return (
      <section key={g.key} className="pt-project" data-project={g.key} data-blocking={g.blocking || undefined}>
        <div className="tree-row pt-project-head">
          <BareRow className="pt-chevron" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${g.name}`} onClick={() => toggle(key)}>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} />
          </BareRow>
          {href === null
            ? <span className={PROJECT_NAME}>{g.name}</span>
            : <a className={cn(GHOST_ANCHOR, PROJECT_NAME)} href={href} onClick={inAppClick(href)}>
              <Icon name="folder-code" />{g.name}
            </a>}
          <Flag count={g.waiting} blocking={g.blocking} />
        </div>
        {open && (
          <>
            {sources !== null && <p className="pt-sources">{sources}</p>}
            {g.programmes.length > 0 && <ul className="pt-programmes">{g.programmes.map((p) => programme(g, p))}</ul>}
            {g.others.length > 0 && (
              <div className="pt-fold">
                <BareRow className="pt-fold-toggle" aria-expanded={othersOpen} onClick={() => toggle(othersKey)}>
                  <Icon name={othersOpen ? 'chevron-down' : 'chevron-right'} /> {W.others(g.others.length)}
                </BareRow>
                {othersOpen && <ul className="pt-sessions">{g.others.map((s) => line(s))}</ul>}
              </div>
            )}
            {g.programmes.length === 0 && g.others.length === 0 && <p className="pt-none">{W.empty}</p>}
          </>
        )}
      </section>
    );
  };

  return <div className="fleet-list pt-tree" data-panel="projects">{tree.map(project)}</div>;
}
