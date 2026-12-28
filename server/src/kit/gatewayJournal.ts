// L3 adapter, context C12 (Kit): the gateway's durable record of a cli service's calls (Kit wave 23, Task 7; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Decision 9 as amended by ruling A5). THE ONE WRITER of
// `kit_gateway_calls` (coord.db, migration 193), held by `kit-store.test.ts`'s census of the kit tables.
//
// WHY A TABLE OF ITS OWN beside `linear_events`: that table is the Linear context's journal of Linear WRITES, whose closed
// vocabulary (workspace, team, issue identifier, Linear's op list) cannot hold an Atlassian operation or a refusal without bringing
// another service's words into it, and it journals no read and no refusal. The gateway's in-memory record (`GatewayShadowRing`)
// names the same calls but is emptied by a restart.
//
// WHAT A ROW HOLDS: who the call said it was and whether that was proven (`launchCheck`: the box token alone reaches the door, so an
// id without `ok` beside it is a claim, and the row holds no role for one), the lane, the manifest's operation, the outcome word, and the input KEY names. Never a value, an
// output, an argv or a credential: `op` and `inputs` are checked here against the manifest, so a caller's free text cannot land in
// either, whatever the door hands over.
//
// A WRITE THAT FAILS never changes a call's answer: the verdict was made and the binary may have run. It is said in one line that
// names the error's kind and no value, and `append` answers false.
import type { DatabaseSync } from 'node:sqlite';
import { TWG_MANIFEST, TWG_OPS, isTwgOpName } from '../../../shared/twgManifest.js';
import { tx } from '../coord/tx.js';

/** How long a row is kept. CHOSEN, not measured: shorter than the Linear write journal's year, because this table keeps reads,
 *  refusals and shadow verdicts too. */
export const GATEWAY_JOURNAL_RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export interface GatewayJournalRow {
  at: number;
  service: string;
  launch: { kind: 'fleet' | 'hand'; id: string };
  /** `ok` when the attribution, the credential and its record all held; else the first check that did not (`gatewayVerdict.ts#launchCheckOf`). */
  launchCheck: string;
  /** The fleet launch's pin role when the pin was read; null for a hand launch and for a pin that was not. Written only beside `ok`. */
  role: string | null;
  lane: 'live' | 'shadow';
  /** The manifest's operation the call parsed to (help on one included), or null when it parsed to none. */
  op: string | null;
  outcome: string;
  /** The run's exit status and duration; null when nothing ran. */
  exit: number | null;
  ms: number | null;
  /** The names of the operation's inputs the call gave, never their values. */
  inputs: readonly string[];
}

/** The operation and its input names as the row may hold them: only what the pinned manifest declares. */
function declaredOf(op: string | null, inputs: readonly string[]): { op: string | null; inputs: string[] } {
  if (!isTwgOpName(op)) return { op: null, inputs: [] };
  const names = new Set<string>(TWG_OPS[op].inputs.map((i) => i.name));
  return { op, inputs: inputs.filter((n) => names.has(n)).sort() };
}

export class GatewayJournal {
  /** @param db the process's one coord.db handle (`CoordStore.db`), already migrated. */
  constructor(private readonly db: DatabaseSync) {}

  /** Writes one call's row and deletes every row past the retention, in one transaction. False when the write failed. Never throws. */
  append(r: GatewayJournalRow): boolean {
    const { op, inputs } = declaredOf(r.op, r.inputs);
    try {
      tx(this.db, () => {
        this.db.prepare(
          'INSERT INTO kit_gateway_calls (at, service, launchKind, launchId, launchCheck, role, lane, op, outcome, exit, ms, inputs, manifest) '
          + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(r.at, r.service, r.launch.kind, r.launch.id, r.launchCheck, r.launchCheck === 'ok' ? r.role : null, r.lane, op, r.outcome,
          r.exit, r.ms, JSON.stringify(inputs), TWG_MANIFEST.id);
        this.db.prepare('DELETE FROM kit_gateway_calls WHERE at < ?').run(r.at - GATEWAY_JOURNAL_RETENTION_DAYS * DAY_MS);
      });
      return true;
    } catch (err) {
      console.warn(`ccrc-server: gateway journal write failed (${err instanceof Error ? err.name : 'error'})`);
      return false;
    }
  }
}
