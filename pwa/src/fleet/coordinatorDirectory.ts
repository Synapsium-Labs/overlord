import { isArchivedRow, type FleetSession } from '../../../shared/api';
import { useFleetStore } from '../stores/fleet';
import { coordinatorRole } from './sessionFacts';
import { heardSessions } from './useHeard';

export function inDirectory(session: FleetSession): boolean {
  return coordinatorRole(session) && !isArchivedRow(session);
}

// The bars subscribe only to availability, so a worker update leaves them alone.
export function useDirectoryAvailable(): boolean {
  return useFleetStore(s => heardSessions(s)?.some(inDirectory) ?? false);
}
