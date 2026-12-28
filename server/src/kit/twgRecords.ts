// L3 adapter, context C12 (Kit): what the server keeps about its Atlassian CLI between restarts (Kit wave 23 PR B, slice 1; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 3.3). THE ONE WRITER of `kit_twg_records` (coord.db,
// migration 194), held by `kit-store.test.ts`'s census of the kit tables: one JSON value per kind, the newest only. What a value
// means is its reader's (`twgArm.ts`, `twgOutcome.ts`), and each reader takes a value of any other shape as not recorded.
//
// NEVER A CREDENTIAL, a device address or code, or an output of the CLI: a kind's value is ccrc's own record.
//
// Neither call throws. A read keeps its three answers apart (no row, a value, not measured), and a failed write answers false
// after one line that names the error's kind and no value.
import type { DatabaseSync } from 'node:sqlite';

/** `contract`: the recorded `help describe`. `policy`: the last read of the release's update policy. `staging`: the last run's
 *  verdict. The staging run's own three (`staging-job`, `staging-limited`, `network`) are written by the slices that make them. */
export type TwgRecordKind = 'contract' | 'policy' | 'staging-job' | 'staging' | 'staging-limited' | 'network';

export type TwgRecordRead = { kind: 'absent' } | { kind: 'read'; value: unknown } | { kind: 'unmeasured'; detail: string };

export interface TwgRecords {
  read(kind: TwgRecordKind): TwgRecordRead;
  /** False when the value was not kept. */
  write(kind: TwgRecordKind, value: unknown): boolean;
}

const errName = (e: unknown): string => (e instanceof Error ? e.name : 'error');

/** @param db the process's one coord.db handle (`CoordStore.db`), already migrated. */
export function twgRecordsOf(db: DatabaseSync): TwgRecords {
  return {
    read(kind) {
      let row: { value: unknown } | undefined;
      try {
        row = db.prepare('SELECT value FROM kit_twg_records WHERE kind = ?').get(kind) as { value: unknown } | undefined;
      } catch { return { kind: 'unmeasured', detail: 'the record could not be read' }; }
      if (row === undefined) return { kind: 'absent' };
      try { return { kind: 'read', value: JSON.parse(String(row.value)) as unknown }; } catch { return { kind: 'unmeasured', detail: 'the record does not parse' }; }
    },
    write(kind, value) {
      try {
        db.prepare('INSERT INTO kit_twg_records (kind, value) VALUES (?, ?) ON CONFLICT(kind) DO UPDATE SET value = excluded.value')
          .run(kind, JSON.stringify(value));
        return true;
      } catch (e) {
        console.warn(`ccrc-server: twg: the ${kind} record was not kept (${errName(e)})`);
        return false;
      }
    },
  };
}
