import { isRecord } from './wire';

/** The session a row says the programme is bound to, or null when it names none (no binding, or an older server). The
 *  stored binding (`boundSession`, D-9495) first, whatever the line reads: a renewed coordinator's line reads
 *  `no-coordinator`, and that is the programme the Hand over sheet mends; an older server's `coordinator` otherwise. */
export function boundCoordinatorOf(row: unknown): string | null {
  if (!isRecord(row)) return null;
  if (typeof row.boundSession === 'string' && row.boundSession !== '') return row.boundSession;
  return typeof row.coordinator === 'string' && row.coordinator !== '' ? row.coordinator : null;
}
