// Settings plan 2026-12-13, wave S6, Task 2 (spec 2026-12-08 §4, the revision rule: "Check reads box values fresh from the box ...
// and reads them again after each write"; the coordinator's call 6623, D-9962: `show` runs `ccrc settings --json` with {HOME,
// PATH, LANG} only, so it reads the file layer, the layer the verb's `--expect` compares). L3, context C7: it fills S1's
// `BoxSettingsSource` port (`settings/readings.ts`) from a FRESH `show` per box, so Export, Check and Apply read the box's file
// layer as it is now, never the five-minute `box-settings.json` (which stays for the Box settings card alone).
//
// THE PORT IS DECLARED HERE, by its consumer: `BoxSettingsNodes` lists the live nodes and asks one settings-write op of the node a
// label names. `server.ts` fills it later from the node rows and the fleet and local io arms; tests inject a fake box.
//
// NOTHING IS NARROWED (an adapter never narrows a distinction it received): a node's read is a document, or a failure that keeps
// both the closed `BoxSettingsFailure` word the console reads and `asked`, the word for what the op answered (`timeout`, `lost`,
// `exited-3`, `malformed`, `not-asked` for a node the caps gate stopped), so a reason names exactly what happened.
//
// `latest()` IS THE WRITER'S READ. Apply takes its fresh read BEFORE the coordination serialiser and re-plans inside the hold
// from it, so no box round trip ever runs inside a hold (plan section 3's serialiser contract). The box writer's `check` runs
// inside that re-plan and so reads `latest()`: the newest read taken, which is that Apply's own read or a newer one. It never
// asks the box itself (settings-3b, D-9993: the plan's Task 3 says the check asks `show` fresh, which would put a round trip
// inside the hold). State lives on the instance, never at module scope.
import type { BoxSettingsDoc, BoxSettingsFailure } from '../../../shared/api.js';
import type { SettingsWriteAsked, SettingsWriteCall } from '../../../shared/settings-write.js';
import { boxKeyOfDoc, type BoxSettingsSource } from '../settings/readings.js';
import type { NodeRow } from '../coord/store.js';
import { boxSettingsGate, parseBoxSettings } from './boxSettings.js';

/** One settings-write op, as the console asks it: defined once, in `shared/settings-write.ts`. */
export type { SettingsWriteCall };

/** What the fresh read needs of the fleet, declared by this consumer. */
export interface BoxSettingsNodes {
  /** The live node rows: id, role, label (`SERVER_LABEL` is this box, `FLEET_LABEL` the agent's), and the os and caps the gate reads;
   *  or why they could not be listed. */
  list(): { ok: true; nodes: readonly Pick<NodeRow, 'nodeId' | 'role' | 'label' | 'os' | 'caps'>[] } | { ok: false; why: string };
  /** One settings-write op on the node a label names. May reject; a rejection is read as `lost`. */
  ask(label: string, call: SettingsWriteCall): Promise<SettingsWriteAsked>;
}

/** `BoxSettingsNodes.ask` from a table of arms by label (settings-3b): the composition root names which arm reaches which
 *  box. A label the table does not name is no box this server can reach: nothing is run, and it answers `not-started`, so its
 *  read is unreadable and a write to it is not sent, never another box's settings under its name. */
export function askByLabel(arms: Readonly<Record<string, (call: SettingsWriteCall) => Promise<SettingsWriteAsked>>>): BoxSettingsNodes['ask'] {
  return async (label, call) => (Object.hasOwn(arms, label) ? arms[label]!(call) : { kind: 'not-started' });
}

/** One node's read: its document, or why there is none. `asked` is what the op answered, in a word of its own. */
export type FreshNodeRead =
  | { readonly kind: 'doc'; readonly doc: BoxSettingsDoc }
  | { readonly kind: 'failed'; readonly state: BoxSettingsFailure; readonly asked: string };

export interface FreshNode {
  readonly nodeId: string;
  readonly role: NodeRow['role'];
  /** The label the op is addressed by. */
  readonly label: string;
  readonly read: FreshNodeRead;
}

/** One fresh pass over the fleet: each listed node's read, or why the nodes could not be listed. */
export interface FreshBoxRead {
  readonly listing: { readonly ok: true; readonly nodes: readonly FreshNode[] } | { readonly ok: false; readonly why: string };
}

/** The `asked` word of a node the caps gate stopped before any op. */
export const NOT_ASKED = 'not-asked';

/** The word for what a `show` answered, and the failure state it reads as (a document is `null`: it is judged by the parse). */
function failureOf(asked: SettingsWriteAsked): { state: BoxSettingsFailure; asked: string } | null {
  switch (asked.kind) {
    case 'exited': return asked.code === 0 ? null : { state: 'unreadable', asked: `exited-${asked.code}` };
    case 'unsupported': return { state: 'not-supported', asked: 'unsupported' };
    case 'too-large': return { state: 'too-large', asked: 'too-large' };
    case 'timeout': case 'lost': case 'not-started': case 'busy': case 'refused': return { state: 'unreadable', asked: asked.kind };
  }
}

export class FreshBoxSettings {
  private newest: FreshBoxRead | null = null;

  constructor(private readonly nodes: BoxSettingsNodes) {}

  /** The newest read taken, or null before the first. */
  latest(): FreshBoxRead | null {
    return this.newest;
  }

  /** Asks every listed node `show` in parallel, each through the caps gate first (a gated node issues no op and keeps the gate's
   *  word), records the result as the newest read and returns it. Never rejects. */
  async read(): Promise<FreshBoxRead> {
    let read: FreshBoxRead;
    try {
      const listed = this.nodes.list();
      if (!listed.ok) read = { listing: { ok: false, why: listed.why } };
      else read = { listing: { ok: true, nodes: await Promise.all(listed.nodes.map((n) => this.readNode(n))) } };
    } catch (e) {
      read = { listing: { ok: false, why: e instanceof Error ? e.message : String(e) } };
    }
    this.newest = read;
    return read;
  }

  private async readNode(n: Pick<NodeRow, 'nodeId' | 'role' | 'label' | 'os' | 'caps'>): Promise<FreshNode> {
    const head = { nodeId: n.nodeId, role: n.role, label: n.label };
    const gated = boxSettingsGate(n);
    if (gated !== null) return { ...head, read: { kind: 'failed', state: gated, asked: NOT_ASKED } };
    let asked: SettingsWriteAsked;
    try {
      asked = await this.nodes.ask(n.label, { sub: 'show' });
    } catch {
      asked = { kind: 'lost' };
    }
    const failed = failureOf(asked);
    if (failed !== null) return { ...head, read: { kind: 'failed', ...failed } };
    // `failureOf` answers null only for an exit 0, whose stdout the one validator judges whole.
    const doc = parseBoxSettings((asked as Extract<SettingsWriteAsked, { kind: 'exited' }>).stdout);
    return { ...head, read: doc === null ? { kind: 'failed', state: 'malformed', asked: 'malformed' } : { kind: 'doc', doc } };
  }

  /** The port's filling from one read: the listing, and each key answered by the shared row reader (`boxKeyOfDoc`), or as
   *  unmeasured with the asked word when the node's read failed. */
  sourceOf(read: FreshBoxRead): BoxSettingsSource {
    return {
      nodes: () => (read.listing.ok
        ? { ok: true, nodes: read.listing.nodes.map((n) => ({ nodeId: n.nodeId, role: n.role })) }
        : { ok: false, why: read.listing.why }),
      key: (nodeId, key) => {
        const n = read.listing.ok ? read.listing.nodes.find((x) => x.nodeId === nodeId) : undefined;
        if (n === undefined) return { unmeasured: 'this box is not in the node list' };
        if (n.read.kind === 'failed') return { unmeasured: `this box's settings could not be read fresh (${n.read.asked})` };
        return boxKeyOfDoc(n.read.doc, key);
      },
    };
  }
}
