import { vi } from 'vitest';
import { act } from '@testing-library/react';
import { api } from '../src/lib/api';
import { useProjectsStore } from '../src/stores/projects';
import { useFleetStore } from '../src/stores/fleet';

/** Supply the same verified binding on the initial read and any shared index refresh. */
export function programmeFixture(slug: string, coordinator: string | null): () => void {
  const programmes = coordinator === null ? [] : [{
    slug, title: 'Programme A', boundSession: coordinator, currentWave: null, waveOf: null, claimedBy: coordinator,
    waves: { working: 1, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null,
  }];
  vi.spyOn(api, 'programmes').mockResolvedValue({ ok: true, programmes, closedToday: { operator: 0, sweep: 0, coordinator: 0 } });
  return () => act(() => {
    useFleetStore.setState({ conn: 'open', fleetFrameSeen: true });
    useProjectsStore.setState({ programmes: { state: 'answered', at: Date.now(), value: programmes } });
  });
}

export function clearProgrammeFixture(): void {
  useProjectsStore.setState({ programmes: { state: 'loading' } });
}
