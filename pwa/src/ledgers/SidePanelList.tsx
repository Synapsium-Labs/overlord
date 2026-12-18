// The side panel's list (programme console C1, D-9811): the project tree while the console index has answered and the device
// keeps the tree, else the list the panel drew before C1 (`fallback`: the repository cards, or a skin's own list). The switch
// between the two shows only while the tree can be drawn, so a server without `GET /api/products` shows today's list and no
// switch. Ring L4: it reads the index and the device's choice and draws; the choice's words are `panelView.ts`'.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, useDesk } from '@overlord/ui';
import { CoordinatorDirectory } from '../fleet/FleetLanding';
import { useDirectoryAvailable } from '../fleet/coordinatorDirectory';
import { readValue, useProjectsIndexStarted, useProjectsStore } from '../stores/projects';
import { PANEL_VIEWS, PANEL_VIEW_WORDS, rememberPanelView, storedPanelView, type PanelView } from './panelView';
import { ProjectTreePanel } from './ProjectTreePanel';

export function SidePanelList({ selectedId, onOpen, fallback }: {
  selectedId: string | null;
  onOpen: (id: string) => void;
  /** What the panel draws with no tree: today's list. */
  fallback: ReactNode;
}): ReactNode {
  useProjectsIndexStarted();
  const answered = readValue(useProjectsStore((s) => s.products)) !== null;
  const [view, setView] = useState<PanelView>(() => storedPanelView());
  const desk = useDesk();
  const available = useDirectoryAvailable();
  const mobile = !desk && available;
  // A phone has no second pane. Its directory is a temporary view so opening
  // it never overwrites the operator's saved projects/repositories choice.
  const [directory, setDirectory] = useState(false);
  if (!answered && !mobile) return fallback;
  const showingDirectory = mobile && directory;
  const choose = (v: PanelView): void => {
    setDirectory(false);
    setView(v);
    rememberPanelView(v);
  };
  const list = answered && view === 'projects' ? <ProjectTreePanel selectedId={selectedId} onOpen={onOpen} /> : fallback;
  return (
    <>
      <div className="panel-view" role="group" aria-label={answered ? 'Side panel' : 'Fleet view'}>
        {answered ? PANEL_VIEWS.map((v) => (
          <Button key={v} variant="ghost" size="fit" aria-pressed={!showingDirectory && view === v}
            aria-label={PANEL_VIEW_WORDS[v]} data-panel-view={v} onClick={() => choose(v)}>
            {mobile ? (v === 'projects' ? 'Project' : 'Repository') : PANEL_VIEW_WORDS[v]}
          </Button>
        )) : (
          <Button variant="ghost" size="fit" data-panel-view="sessions"
            aria-pressed={!showingDirectory} onClick={() => setDirectory(false)}>Sessions</Button>
        )}
        {mobile && (
          <Button variant="ghost" size="fit" data-panel-view="coordinators"
            aria-pressed={showingDirectory} onClick={() => setDirectory(true)}>Coordinators</Button>
        )}
      </div>
      {showingDirectory ? <CoordinatorDirectory fallback={list} /> : list}
    </>
  );
}
