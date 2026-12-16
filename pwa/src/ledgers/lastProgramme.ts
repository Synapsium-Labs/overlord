// The programme the operator last had open on this device (programme console C1; design 2026-12-15 §5.1 and §6 call 1: "Projects
// opens on the programme the operator last had open (kept per device)"). Ring L1 over the one storage port (`lib/storage.ts`,
// D-7190): one key, the slug as it stands. The programme screen writes it on arrival; the landing reads it (`projectsLanding.ts`).
// An absent, unreadable or malformed value reads as nothing stored, so the landing falls back to its ranking; a write the store
// refuses answers false and changes nothing.
import { readKey, writeKey, type StorageSource } from '../lib/storage';
import { isProgrammeSlug } from '../lib/routes';

export const LAST_PROGRAMME_KEY = 'ccrc.programme-last.v1';

/** The slug last stored, or null when none is stored or what is stored is no programme slug. */
export function lastProgramme(from?: StorageSource): string | null {
  const raw = readKey(LAST_PROGRAMME_KEY, from);
  return raw !== null && isProgrammeSlug(raw) ? raw : null;
}

/** Remember `slug` as the programme last opened here; false when the store refused the write. */
export function rememberProgramme(slug: string, from?: StorageSource): boolean {
  return isProgrammeSlug(slug) && writeKey(LAST_PROGRAMME_KEY, slug, from);
}
