// The quiet group stored open, for the browser suites that measure the rows in no programme (desktop polish wave 250).
// Since the fleet list leads with programmes, a fleet with an open programme draws its sessions in no programme under
// "Not in a programme", a group closed by default (spec 2026-11-29 §2.6, "a quiet group, closed by default"). A suite that
// waits for or measures those rows (a project card, a named session row) stores the group open before the first paint,
// as an operator who opened it once would have it. The fold set's storage key is the fleet's own (`foldState.ts`), and the
// group's key is imported from there.
import type { BrowserContext } from 'playwright-core';
import { NO_PROGRAMME_FOLD_KEY } from '../src/fleet/foldState';

/** The fold set's key in the page's storage (`foldState.ts`'s `KEY`, which that module does not export). */
const FOLDED_STORE_KEY = 'ccrc.fleet-folded.v1';

/** Store "Not in a programme" open before the page's first paint. */
export async function openQuietGroup(ctx: BrowserContext): Promise<void> {
  await ctx.addInitScript(([key, open]) => {
    try { localStorage.setItem(key, JSON.stringify([open])); } catch { /* no storage: the group stays closed */ }
  }, [FOLDED_STORE_KEY, NO_PROGRAMME_FOLD_KEY] as const);
}
