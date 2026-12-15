// The own-lists capture's TRANSCRIPT READER (Overlord own lists W1b; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// §4). Ring L0, context C3 (Session Conversation): pure, imports only `./` siblings and nothing from `node:*`.
//
// It is the TypeScript twin of `ccd/lib/transcript.jq#start_loads` for the skills and agents kinds, LEGITIMATELY DIFFERENT
// because it runs on the test box, in another process where the fleet hook's jq does not (the consolidation wave's
// "legitimately different" catalogue: another host and process). The rules for a capture's start are the jq's with the whole
// transcript as the window, no history, no carry and the source `startup`; `server/test/own-lists-transcript-parity.test.ts`
// runs both over the committed fixtures and edited transcripts and holds the two lists equal, so a drift in either is red.
//
// An unknown shape reads `unmeasured`, never an empty list, as the jq's `sl_names` does: a `names` that is not an array of
// strings, an `addedTypes` that is not an array.
import { isPluginShapedName } from './ownListsResult.js';
import { UNMEASURED } from './overlord-sandbox.js';

type Unmeasured = typeof UNMEASURED;

/** What a capture's transcript start listed. `skills` and `agents` follow `start_loads` exactly (what the parity suite
 *  compares); the other three are the capture's own checks over the same attachments. */
export type OwnListsRead = {
  readonly skills: readonly string[] | Unmeasured;
  readonly agents: readonly string[] | Unmeasured;
  readonly builtInTypes: readonly string[] | Unmeasured;
  /** The skills for which `ownListsResult.ts#isPluginShapedName` is true, sorted; `[]` when `skills` is unmeasured. */
  readonly pluginSkills: readonly string[];
  readonly pluginAgentTypes: readonly string[] | Unmeasured;
};

type Row = Record<string, unknown>;
const isObject = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `sl_rows`: each non-empty line parsed alone; a line that does not parse, or parses to a non-object, is skipped; a
 *  sidechain row is dropped. */
function rowsOf(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split('\n')) {
    if (line.length === 0) continue;
    let v: unknown;
    try { v = JSON.parse(line); } catch { continue; }
    if (isObject(v) && v.isSidechain !== true) rows.push(v);
  }
  return rows;
}

/** `sl_marker`: the first main-thread request. */
const isMarker = (r: Row): boolean => r.type === 'api-request' && r.querySource === 'repl_main_thread';

/** `sl_att`: the attachment of an attachment row whose own `type` is `kind`. */
function attachmentsOf(rows: readonly Row[], kind: string): Row[] {
  const out: Row[] = [];
  for (const r of rows) if (r.type === 'attachment' && isObject(r.attachment) && r.attachment.type === kind) out.push(r.attachment);
  return out;
}

/** jq orders strings by code point; JavaScript's default sort is by UTF-16 unit, which differs above the BMP. */
function byCodePoint(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i]!.codePointAt(0)! - y[i]!.codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/** `sl_names`: an array whose every element is a string, sorted ascending with duplicates removed; anything else is unmeasured. */
function namesOf(v: unknown): readonly string[] | Unmeasured {
  if (!Array.isArray(v) || !v.every((e) => typeof e === 'string')) return UNMEASURED;
  return [...new Set(v as string[])].sort(byCodePoint);
}

/** jq's `==` over parsed JSON: structural, object keys unordered. */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((e, i) => jsonEqual(e, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && jsonEqual(a[k], b[k]));
  }
  return false;
}

/** The union of a string-array field over deltas, through `namesOf`; unmeasured when any delta's field is not an array of strings. */
function unionOf(deltas: readonly Row[], field: string): readonly string[] | Unmeasured {
  const all: string[] = [];
  for (const d of deltas) {
    const v = d[field];
    if (!Array.isArray(v) || !v.every((e) => typeof e === 'string')) return UNMEASURED;
    all.push(...(v as string[]));
  }
  return namesOf(all);
}

/** Read a capture's transcript start. The whole transcript is the window: the rows before the first main-thread request. */
export function ownListsOfTranscript(text: string): OwnListsRead {
  const rows = rowsOf(text);
  const m = rows.findIndex(isMarker);
  if (m < 0) return { skills: UNMEASURED, agents: UNMEASURED, builtInTypes: UNMEASURED, pluginSkills: [], pluginAgentTypes: UNMEASURED };
  const pre = rows.slice(0, m);

  const listings = attachmentsOf(pre, 'skill_listing');
  const skills = listings.length === 0 ? UNMEASURED : namesOf(listings[listings.length - 1]!.names);

  const deltas = attachmentsOf(pre, 'agent_listing_delta');
  let ai = -1;
  deltas.forEach((d, i) => { if (d.isInitial === true) ai = i; });
  const folded = ai < 0 ? [] : deltas.slice(ai);
  let agents: readonly string[] | Unmeasured = UNMEASURED;
  let builtInTypes: readonly string[] | Unmeasured = UNMEASURED;
  if (ai >= 0) {
    let acc: unknown[] | Unmeasured = [];
    for (const d of folded) {
      if (!Array.isArray(d.addedTypes)) acc = UNMEASURED;
      else if (acc !== UNMEASURED) {
        const removed = Array.isArray(d.removedTypes) ? d.removedTypes : [];
        acc = [...acc, ...d.addedTypes].filter((e) => !removed.some((x) => jsonEqual(e, x)));
      }
    }
    agents = acc === UNMEASURED ? UNMEASURED : namesOf(acc);
    builtInTypes = unionOf(folded, 'builtInTypes');
  }

  const pluginAgentTypes = deltas.length === 0 ? UNMEASURED : unionOf(deltas, 'builtInPluginTypes');
  const pluginSkills = skills === UNMEASURED ? [] : skills.filter(isPluginShapedName);
  return { skills, agents, builtInTypes, pluginSkills, pluginAgentTypes };
}
