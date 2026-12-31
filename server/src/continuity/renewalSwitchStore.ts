// L3 adapter, context C3 (Session Conversation): the scope-change marker (#5670, #6002), the rows of `renewal_scope_changes`
// (migration 198). What renewal has planned is for the scope it was planned under: who renewal was on for. A switch that went off
// and on again reads `live` both times, so its word cannot say that the scope changed between two reads of it. The marker can: it
// counts the changes, and two reads that give the same count had no change between them.
//
// This file is the rows' ONE writer. `moveScopeMarkInTx` runs inside the transaction that writes the switch
// (`CoordStore.setLaneArm`), so a switch and its marker are stored together or not at all, and only for a word that changed. The
// count only rises. A row is keyed by the scope it counts for: `everyone` is the one switch there is today, and a switch for one
// session takes a row of its own, whose count the read then adds: the sum of counts that only rise only rises too.
//
// THE READ NEVER GUESSES. A lost row, a value that is no whole count and a read that fails all answer `ok: false`, which its
// callers take as "it may have changed".
import type { DatabaseSync } from 'node:sqlite';

/** Whose switch a count is for. */
export type RenewalScope = 'everyone';

export type ScopeMarkRead = { readonly ok: true; readonly mark: number } | { readonly ok: false; readonly detail: string };

/** The scope of `scope`'s switch changed: its count goes up by one. A lost row begins again above nothing, at 1. */
export function moveScopeMarkInTx(db: DatabaseSync, scope: RenewalScope): void {
  db.prepare('INSERT INTO renewal_scope_changes (scope, changes) VALUES (?, 1) ON CONFLICT(scope) DO UPDATE SET changes = changes + 1').run(scope);
}

/** The marker as it stands now. */
export function scopeMarkOf(db: DatabaseSync): ScopeMarkRead {
  try {
    const row = db.prepare("SELECT changes FROM renewal_scope_changes WHERE scope = 'everyone'").get() as { changes: unknown } | undefined;
    if (row === undefined) return { ok: false, detail: 'the scope-change marker has no row' };
    if (typeof row.changes !== 'number' || !Number.isSafeInteger(row.changes) || row.changes < 0) return { ok: false, detail: 'the scope-change marker is no count' };
    return { ok: true, mark: row.changes };
  } catch (e) {
    return { ok: false, detail: `the scope-change marker could not be read: ${e instanceof Error ? e.message : String(e)}` };
  }
}
