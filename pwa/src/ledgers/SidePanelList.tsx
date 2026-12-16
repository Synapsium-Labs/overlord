// The side panel's list (programme console C1, D-9811): the project tree while the console index has answered and the device
// keeps the tree, else the list the panel drew before C1 (`fallback`: the repository cards, or a skin's own list). The switch
// between the two shows only while the tree can be drawn, so a server without `GET /api/products` shows today's list and no
// switch. Ring L4: it reads the index and the device's choice and draws; the choice's words are `panelView.ts`'.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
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
  if (!answered) return fallback;
  const choose = (v: PanelView): void => { setView(v); rememberPanelView(v); };
  return (
    <>
      <div className="panel-view" role="group" aria-label="Side panel">
        {PANEL_VIEWS.map((v) => (
          <Button key={v} variant="ghost" size="fit" aria-pressed={view === v} data-panel-view={v} onClick={() => choose(v)}>
            {PANEL_VIEW_WORDS[v]}
          </Button>
        ))}
      </div>
      {view === 'projects' ? <ProjectTreePanel selectedId={selectedId} onOpen={onOpen} /> : fallback}
    </>
  );
}
