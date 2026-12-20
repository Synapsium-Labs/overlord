// A server without the project index still needs a way to open sessions.
import type { ReactNode } from 'react';
import { readValue, useProjectsIndexStarted, useProjectsStore } from '../stores/projects';
import { ProjectTreePanel } from './ProjectTreePanel';

export function SidePanelList({ selectedId, onOpen, fallback }: {
  selectedId: string | null;
  onOpen: (id: string) => void;
  fallback: ReactNode;
}): ReactNode {
  useProjectsIndexStarted();
  const answered = readValue(useProjectsStore((s) => s.products)) !== null;
  return answered ? <ProjectTreePanel selectedId={selectedId} onOpen={onOpen} /> : fallback;
}
