// Settings plan 2026-12-13, wave S6, Task 3 (spec 2026-12-08 §4): the settings writer for a box's own keys, `boxes.<node>.*` and
// `retiring.<node>.*`, one per writable catalogue entry that names a box key (the catalogue keeps the test box's keys out, which
// arm (f) of the writers census holds). L4, context C7: it ACTS through the `BoxSettingsNodes` port (`set`, then `show` again), and
// decides nothing of its own. The decisions are the box verb's (`ccrc settings set`, which refuses a moved value, a bad value, a
// key it does not set, and compares `--expect` with the file layer, D-9962) and the planner's: the step-up is the class's and the
// direction's, and `restart` ("takes effect at the next update") comes from the catalogue's `restartOf` in the planner, never here.
// What this file does is read the verb's answer through the one reader (`readSettingsSetLine`) and put each distinction it
// received into the port's words: an outcome the box did not confirm is `unmeasured`, never `refused` and never `applied`.
//
// `check` reads the newest FRESH read (`FreshBoxSettings.latest()`), never the five-minute file and never a round trip of its own:
// Apply runs it inside its re-plan, under the coordination serialiser, and no box round trip runs inside a hold (plan section 3;
// settings S6, D-9993).
// `write` runs outside the hold, so it takes its round trips freely: `set`, then `show` again for the answer.
import { AUTO_WORD, type ResolvedChange } from '../../../shared/settingsDoc.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { handRepairSentence, readSettingsSetLine, type SettingsWriteAsked } from '../../../shared/settings-write.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import type { OwnerCheck } from '../settings/planner.js';
import type { SettingWriter, WriteResult } from '../settings/ports.js';
import { boxRowOfDoc } from '../settings/readings.js';
import type { BoxSettingsNodes, FreshBoxRead, FreshBoxSettings, FreshNode } from './boxSettingsFresh.js';

export interface BoxSettingWriterDeps {
  /** The fresh read: `latest()` for the check, `read()` for the answer after a write. */
  readonly fresh: Pick<FreshBoxSettings, 'latest' | 'read'>;
  readonly nodes: BoxSettingsNodes;
}

/** The node a path names: its `<node>` segment (`boxes.node-1.x`, `retiring.node-1.CCRC_X`). */
const nodeIdOf = (path: string): string => path.split('.')[1] ?? '';

/** One node of a read, or undefined. */
const nodeOf = (read: FreshBoxRead | null, nodeId: string): FreshNode | undefined =>
  read !== null && read.listing.ok ? read.listing.nodes.find((n) => n.nodeId === nodeId) : undefined;

const unmeasured = (why: string): WriteResult => ({ kind: 'unmeasured', why });
const refused = (word: string, detail: string): WriteResult => ({ kind: 'refused', word, detail });

/** Why a write cannot tell: the outcome is unknown, so the console says so and never reads it as applied or refused. */
const UNKNOWN = ' The box may or may not have written it; read its settings again before trying.';

/** The place a person sets the key instead, for a box whose build has no settings-write op to reach. */
const placeFor = (key: string): string =>
  `the box's own terminal (ccrc settings set ${key} <VALUE>): its box or agent predates the settings-write op`;

/** The `set` call's answer read into the port's words, or `confirm` when the verb says the line is written or removed and the
 *  console must ask `show` again for the answer. */
function readSet(asked: SettingsWriteAsked): WriteResult | 'confirm' {
  switch (asked.kind) {
    case 'unsupported': case 'not-started': case 'busy':
      return refused(asked.kind, 'the box was not asked: nothing was written');
    case 'refused':
      return refused('refused', `the console's own call was refused before it left (${asked.why}); nothing was written`);
    case 'timeout': return unmeasured(`the box did not answer in time.${UNKNOWN}`);
    case 'too-large': return unmeasured(`the box's answer was too long to read.${UNKNOWN}`);
    case 'lost': return unmeasured(`the link to the box dropped before an answer came.${UNKNOWN}`);
    case 'exited': break;
  }
  const line = readSettingsSetLine(asked.stdout);
  if (line.kind === 'silent') {
    // A guard's or a usage refusal, printed on stderr alone, which the op drops. Exit 0 with nothing printed is no answer.
    return asked.code === 0
      ? unmeasured(`the box ran the write and printed nothing.${UNKNOWN}`)
      : refused('refused', 'the box refused the write before it read the value (a guard or a usage refusal), so nothing was written');
  }
  if (line.kind === 'unreadable') return unmeasured(`the box's answer could not be read.${UNKNOWN}`);
  const outcome = line.word === 'written' || line.word === 'removed' || line.word === 'unchanged';
  // The verb exits 0 for an outcome and non-zero for a refusal; a word whose code disagrees is no answer to trust.
  if (outcome !== (asked.code === 0)) return unmeasured(`the box's answer and its exit code disagree.${UNKNOWN}`);
  switch (line.word) {
    case 'written': case 'removed': return 'confirm';
    case 'unchanged': return { kind: 'unchanged' };
    case 'moved': return { kind: 'moved', detail: line.sentence };
    case 'unmeasured': return unmeasured(line.sentence);
    case 'not-settable': case 'bad-value': case 'busy': return refused(line.word, line.sentence);
  }
}

/** One writer per writable catalogue entry that names a box key, keyed by the entry's own pattern path. */
export function boxSettingWriters(deps: BoxSettingWriterDeps): ReadonlyMap<string, SettingWriter> {
  const entries = SETTINGS_CATALOGUE.filter((e): e is SettingEntry & { box: string } => e.box !== undefined && e.write === 'writable');
  return new Map(entries.map((e): [string, SettingWriter] => [e.path, writerFor(deps, e.box)]));
}

function writerFor(deps: BoxSettingWriterDeps, key: string): SettingWriter {
  return {
    async check(change: ResolvedChange): Promise<OwnerCheck> {
      const node = nodeOf(deps.fresh.latest(), nodeIdOf(change.path));
      if (node?.read.kind === 'failed' && node.read.state === 'not-supported') {
        return { refusal: null, warning: null, place: placeFor(key) };
      }
      if (node?.read.kind === 'doc' && boxRowOfDoc(node.read.doc, key)?.state === 'refused') {
        // `--expect` cannot compare a refused value (D-9962, call 6658), so nothing is sent for it.
        return { refusal: { word: 'hand-repair', detail: handRepairSentence(key) }, warning: null };
      }
      return { refusal: null, warning: null };
    },

    // The class and the direction decide the confirmation; the box's own check is the verb's.
    stepUp: () => false,

    async write(change: ResolvedChange, _actor: RecordedActor): Promise<WriteResult> {
      try {
        const node = nodeOf(deps.fresh.latest(), nodeIdOf(change.path));
        if (node === undefined) return unmeasured('this box was not in the fresh read taken for this plan');
        if (node.read.kind === 'failed') return unmeasured(`this box's settings could not be read fresh (${node.read.asked})`);
        const expect = expectOf(node, key, change);
        if (typeof expect !== 'string') return expect;
        const call = 'clear' in change.to
          ? { sub: 'set' as const, key, unset: true as const, expect }
          : { sub: 'set' as const, key, value: String(change.to.value), expect };
        let asked: SettingsWriteAsked;
        try { asked = await deps.nodes.ask(node.label, call); } catch { asked = { kind: 'lost' }; }
        const read = readSet(asked);
        if (read !== 'confirm') return read;
        // The plan's "then asks show again for the answer": the box's file layer as it is now, which the answer's document and
        // its revision read. Outside any hold.
        await deps.fresh.read();
        return { kind: 'applied' };
      } catch (e) {
        return unmeasured(`the write could not be made: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}

/** The value the box's view gave the key when the plan was made (D-9962: the op passes the document's value, so a key the file
 *  does not name is compared with its sized or built-in value). A literal `from` is its own string; a derived `"auto"` is the
 *  fresh read's row value, which must read `ok`. */
function expectOf(node: FreshNode, key: string, change: ResolvedChange): string | WriteResult {
  if (change.from !== AUTO_WORD) return String(change.from);
  if (node.read.kind !== 'doc') return unmeasured('this box\'s settings could not be read');
  const row = boxRowOfDoc(node.read.doc, key);
  if (row === undefined || row.state !== 'ok' || row.value === undefined) {
    return unmeasured(`this box's own view does not give ${key} a value now, so the write cannot be compared with it; nothing was written`);
  }
  // `auto` was planned from a derived value. The newest read may be newer than the plan's: a value that now comes from the
  // file or the environment was set since, so the change's `from` no longer holds and nothing is written (compare-and-set).
  if (row.from === 'file' || row.from === 'environment') {
    return { kind: 'moved', detail: `${key} is set on this box now (${row.from}), not automatic as the plan read it; nothing was written` };
  }
  return row.value;
}
