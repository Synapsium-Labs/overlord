// Flows (spec 2026-11-19, flows design §4): the vocabulary of a flow document, the shape check a read
// runs, and the rules a publish runs.
//
// Ring: L0/L1, context Coordination (C5). The server (store, routes) and the PWA (the Flows screen) both read
// this file, so it is pure: its imports are siblings' types and the kit's name grammar (Kit wave 19), never `node:*`.
//
// TWO CHECKS, TWO MOMENTS. `parseFlowDoc` checks SHAPE and runs on every read: a stored document it
// cannot read is `unreadable`, never absent. `validateFlow` checks POLICY and runs at publish only, so a
// later tightening of the rules never turns a version published under the old ones unreadable (§7).

import type { PrPhase } from './api.js';
import type { FleetRole } from './fleetRoles.js';
import { KIT_CCRC_PACKAGE, KIT_ROUTE_NAME_RE, KIT_ROUTE_VERSION_RE, type FlowDefaultNeedsView, type FlowNeedsView } from './kit.js';

/** What a block is. A `protocol` block is ccrc's fleet protocol: placed, never edited (§4 rule 4). */
export type BlockKind = 'instruction' | 'skill' | 'gate' | 'protocol';
const BLOCK_KIND_MAP: Record<BlockKind, true> = { instruction: true, skill: true, gate: true, protocol: true };
export const BLOCK_KINDS = Object.keys(BLOCK_KIND_MAP) as readonly BlockKind[];

/** Whose block it is: one of the fleet's three programme roles (`FleetRole`, the one role vocabulary), or the
 *  operator, who is no fleet session and answers only gates. */
export type FlowRole = Extract<FleetRole, 'coordinator' | 'worker' | 'reviewer'> | 'operator';
const FLOW_ROLE_MAP: Record<FlowRole, true> = { coordinator: true, worker: true, reviewer: true, operator: true };
export const FLOW_ROLES = Object.keys(FLOW_ROLE_MAP) as readonly FlowRole[];

/** The closed gate catalogue (§5). `attested` is a session's word with evidence: the server never runs
 *  a command on the fleet, so "a command passes" can only be attested, never measured. */
export type GateKind = 'approval' | 'pr-state' | 'attested';
const GATE_KIND_MAP: Record<GateKind, true> = { approval: true, 'pr-state': true, attested: true };
export const GATE_KINDS = Object.keys(GATE_KIND_MAP) as readonly GateKind[];

export type GatePrState = 'open' | 'merged';
const GATE_PR_STATE_MAP: Record<GatePrState, true> = { open: true, merged: true };
export const GATE_PR_STATES = Object.keys(GATE_PR_STATE_MAP) as readonly GatePrState[];

/** Whether a measured PR phase satisfies a PR-state gate (Kit wave 16, Decision 1, D-9711): `merged` wants `merged`;
 *  `open` wants `open` or `draft` (GitHub's draft is an open PR). Every other phase, `unchecked` and `unknown` included, fails. */
export function gatePrPasses(want: GatePrState, phase: PrPhase): boolean {
  return want === 'merged' ? phase === 'merged' : phase === 'open' || phase === 'draft';
}

/** What the door read of the programme's PR for a PR-state gate (Decision 1): four answers, never folded. `measured`: the
 *  current work run's session has a phase (and a PR number when the registry holds one); `no-run`: no current work run, or
 *  it has no session; `standing`: the session is read and has no PR to measure (a main checkout, a row the registry does not
 *  hold), a state a retry does not change, so the report is refused 409 with its reason; `unreadable`: the read itself
 *  failed, which a retry may mend (503). */
export type PrGateRead =
  | { kind: 'measured'; phase: PrPhase; number: number | null }
  | { kind: 'no-run' }
  | { kind: 'standing'; detail: string }
  | { kind: 'unreadable'; detail: string };

/** An entered approval gate's stored words once its item exists (Decision 2), made inside the store's transaction. */
export const enteredRaised = (itemId: number): string => `raised approval item ${itemId}`;

/** The wave skeleton (§4's table). `rank` is the step's phase; `outcomes` are exactly the answers the
 *  run machine's fact can give, so wave 3 maps names and never invents them. */
export type ProtocolStep = 'open-wave' | 'dispatch' | 'verify' | 'review' | 'close-wave' | 'end';
export const PROTOCOL: Record<ProtocolStep, { rank: number; outcomes: readonly string[]; title: string }> = {
  'open-wave': { rank: 1, outcomes: ['opened'], title: 'Open the wave' },
  dispatch: { rank: 2, outcomes: ['dispatched'], title: 'Dispatch the wave' },
  'verify': { rank: 3, outcomes: ['verified'], title: 'Wave done, re-measured' },
  review: { rank: 4, outcomes: ['clean', 'findings'], title: 'Review run' },
  'close-wave': { rank: 5, outcomes: ['next-wave', 'last'], title: 'Close the wave' },
  end: { rank: 6, outcomes: [], title: 'Programme ends' },
};
export const PROTOCOL_STEPS = Object.keys(PROTOCOL) as readonly ProtocolStep[];
/** Use THIS, never `PROTOCOL_STEPS.includes(x as ProtocolStep)`. */
export function isProtocolStep(v: unknown): v is ProtocolStep {
  return typeof v === 'string' && (PROTOCOL_STEPS as readonly string[]).includes(v);
}

/** The only `{{var}}` names a prompt may use (§4 rule 6). */
export type FlowVar = 'plan.path' | 'wave.tasks' | 'run.id' | 'programme.slug' | 'review.report';
const FLOW_VAR_MAP: Record<FlowVar, true> = {
  'plan.path': true, 'wave.tasks': true, 'run.id': true, 'programme.slug': true, 'review.report': true,
};
export const FLOW_VARS = Object.keys(FLOW_VAR_MAP) as readonly FlowVar[];

export const FLOW_SCHEMA = 1;
/** `fileBytes`: a shared flow file's cap, checked on its UTF-8 bytes before it is parsed (§14.1); 60 prompts at their cap fit,
 *  and it stays under the server's 1 MiB request body. `canvas`: a block's `at.x` and `at.y` each lie in 0 to this (rule 7,
 *  D-9210), so an imported file cannot size the diagram past any screen or draw a block off its edge. `requires` (Kit wave 19,
 *  rule 8): the most packages a flow names. */
export const FLOW_LIMITS = { blocks: 60, prompt: 4000, title: 80, outcome: 40, fileBytes: 786432, canvas: 10000, requires: 20 } as const;
const ID_RE = /^[a-z0-9-]{1,40}$/;
const OUTCOME_RE = /^[a-z0-9-]{1,40}$/;
const VAR_RE = /\{\{\s*([^}]*?)\s*\}\}/g;

export interface FlowBlock {
  id: string;
  kind: BlockKind;
  title: string;
  role: FlowRole;
  prompt?: string;
  skill?: string;
  gate?: { kind: GateKind; prState?: GatePrState };
  step?: ProtocolStep;
  outcomes: string[];
  at: { x: number; y: number };
}
export interface FlowEdge { from: string; outcome: string; to: string }
/** A package the flow needs (Kit wave 19, rule 8): its name, the source the kit takes it from and, when the flow cares, the version. */
export interface FlowRequirement { package: string; source: string; version?: string }
export interface FlowDoc { schema: 1; title: string; start: string; blocks: FlowBlock[]; edges: FlowEdge[]; requires?: FlowRequirement[] }

/** What a flow names: its `requires` entries as written, and the unique, sorted plugin parts of its skill blocks. A bare skill
 *  (no `:`) names no plugin and `ccrc`'s own skills are built in, so neither is listed. The one reader of how a flow names
 *  plugins (Kit wave 19): the server's flow layer and the Flows screen's Plugins section both read it. */
export function flowPackageNamesOf(doc: FlowDoc): { requires: readonly FlowRequirement[]; plugins: readonly string[] } {
  const plugins = new Set<string>();
  for (const b of doc.blocks) {
    if (b.kind !== 'skill' || b.skill === undefined) continue;
    const colon = b.skill.indexOf(':');
    const plugin = colon < 0 ? '' : b.skill.slice(0, colon).trim();
    if (plugin !== '' && plugin !== KIT_CCRC_PACKAGE) plugins.add(plugin);
  }
  return { requires: doc.requires ?? [], plugins: [...plugins].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) };
}

/** The shape check. Every field is read once here; a caller never re-checks a parsed doc's shape. */
export type FlowParse = { ok: true; doc: FlowDoc } | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Membership by `includes`, never `in`: `'toString' in` any object literal is true. */
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseBlock(v: unknown, i: number): FlowBlock | string {
  if (!isObj(v)) return `block ${i} is not an object`;
  const { id, kind, title, role, prompt, skill, gate, step, outcomes, at } = v;
  if (!isStr(id)) return `block ${i} has no id`;
  if (!oneOf(BLOCK_KINDS, kind)) return `block ${id} has an unknown kind`;
  if (!isStr(title)) return `block ${id} has no title`;
  if (!oneOf(FLOW_ROLES, role)) return `block ${id} has an unknown role`;
  if (prompt !== undefined && !isStr(prompt)) return `block ${id}'s prompt is not text`;
  if (skill !== undefined && !isStr(skill)) return `block ${id}'s skill is not text`;
  if (step !== undefined && !isProtocolStep(step)) return `block ${id} has an unknown protocol step`;
  if (!Array.isArray(outcomes) || !outcomes.every(isStr)) return `block ${id}'s outcomes are not a list of names`;
  if (!isObj(at) || !isNum(at.x) || !isNum(at.y)) return `block ${id} has no position`;
  let g: FlowBlock['gate'];
  if (gate !== undefined) {
    if (!isObj(gate) || !oneOf(GATE_KINDS, gate.kind)) return `block ${id} has an unknown gate`;
    if (gate.prState !== undefined && !oneOf(GATE_PR_STATES, gate.prState)) {
      return `block ${id} has an unknown PR state`;
    }
    g = { kind: gate.kind, ...(gate.prState !== undefined ? { prState: gate.prState } : {}) };
  }
  return {
    id, kind, title, role,
    ...(prompt !== undefined ? { prompt } : {}),
    ...(skill !== undefined ? { skill } : {}),
    ...(g !== undefined ? { gate: g } : {}),
    ...(step !== undefined ? { step } : {}),
    outcomes: [...outcomes], at: { x: at.x, y: at.y },
  };
}

export function parseFlowDoc(v: unknown): FlowParse {
  if (!isObj(v)) return { ok: false, reason: 'not an object' };
  if (v.schema !== FLOW_SCHEMA) return { ok: false, reason: `unknown schema ${String(v.schema)}` };
  if (!isStr(v.title) || !isStr(v.start)) return { ok: false, reason: 'no title or start' };
  if (!Array.isArray(v.blocks) || !Array.isArray(v.edges)) return { ok: false, reason: 'no blocks or edges' };
  const blocks: FlowBlock[] = [];
  for (const [i, raw] of v.blocks.entries()) {
    const b = parseBlock(raw, i);
    if (typeof b === 'string') return { ok: false, reason: b };
    blocks.push(b);
  }
  const edges: FlowEdge[] = [];
  for (const [i, e] of v.edges.entries()) {
    if (!isObj(e) || !isStr(e.from) || !isStr(e.outcome) || !isStr(e.to)) return { ok: false, reason: `edge ${i} is malformed` };
    edges.push({ from: e.from, outcome: e.outcome, to: e.to });
  }
  // `requires` (Kit wave 19) after the edges; absent and empty read alike, and an empty list is not carried, so two
  // documents that differ only in it are equal text (`canonicalFlowJson`).
  const requires: FlowRequirement[] = [];
  if (v.requires !== undefined) {
    if (!Array.isArray(v.requires)) return { ok: false, reason: 'requires is not a list' };
    for (const [i, r] of v.requires.entries()) {
      if (!isObj(r) || !isStr(r.package) || !isStr(r.source) || (r.version !== undefined && !isStr(r.version))) {
        return { ok: false, reason: `requirement ${i} is malformed` };
      }
      requires.push({ package: r.package, source: r.source, ...(r.version !== undefined ? { version: r.version } : {}) });
    }
  }
  return { ok: true, doc: { schema: FLOW_SCHEMA, title: v.title, start: v.start, blocks, edges, ...(requires.length > 0 ? { requires } : {}) } };
}

/** The one serialisation a stored document has: the parser's field order, so two equal documents are equal text
 *  (publish compares the stored draft with the document it validated). A doc the parser refuses keeps its own text. */
export function canonicalFlowJson(doc: FlowDoc): string {
  const p = parseFlowDoc(JSON.parse(JSON.stringify(doc)));
  return JSON.stringify(p.ok ? p.doc : doc);
}

/** A shared flow file (§14.1): one published version, canonical, with where it came from. Only a published version is
 *  exported, so only a document that passed the validator leaves. `exportedFrom` is set aside on import. */
export function flowExportJson(doc: FlowDoc, version: number): string {
  return JSON.stringify({ ...JSON.parse(canonicalFlowJson(doc)), exportedFrom: { title: doc.title, version } }, null, 2);
}

/** A shared flow file's text, read as untrusted input (§14.1): the byte cap first, then JSON, then the shape check every
 *  read runs. Its rules are the caller's to check, with `validateFlow`, as for any draft. */
export function readFlowFile(text: string): FlowParse {
  if (new TextEncoder().encode(text).length > FLOW_LIMITS.fileBytes) return { ok: false, reason: `the file is over ${FLOW_LIMITS.fileBytes} bytes` };
  let v: unknown;
  try { v = JSON.parse(text); } catch { return { ok: false, reason: 'the file is not JSON' }; }
  return parseFlowDoc(v);
}

/** One broken rule, with what it names so the editor can point at it. */
export interface FlowProblem { rule: number; message: string; block?: string; edge?: FlowEdge }

/** The phase of every block (§4): a protocol block's is its rank; any other's is the lowest phase among
 *  the blocks with an edge into it, 0 for `start`. A block nothing reaches has none. */
export function flowPhases(doc: FlowDoc): Map<string, number> {
  const byId = new Map(doc.blocks.map((b) => [b.id, b]));
  const phase = new Map<string, number>();
  for (const b of doc.blocks) if (b.kind === 'protocol' && b.step) phase.set(b.id, PROTOCOL[b.step].rank);
  const startBlock = byId.get(doc.start);
  if (startBlock && !phase.has(startBlock.id)) phase.set(startBlock.id, 0);
  // A fixpoint over at most `blocks` rounds: phases only fall, and there are seven of them.
  for (let round = 0, changed = true; changed && round <= doc.blocks.length; round++) {
    changed = false;
    for (const e of doc.edges) {
      const from = phase.get(e.from);
      const to = byId.get(e.to);
      if (from === undefined || !to || to.kind === 'protocol') continue;
      const cur = phase.get(to.id);
      if (cur === undefined || from < cur) { phase.set(to.id, from); changed = true; }
    }
  }
  return phase;
}

/** The block a dispatch's brief comes from (wave 2): for a work run, the block the `dispatch` step's `dispatched`
 *  edge leads to, when it carries a prompt (an instruction or a skill). A review is the protocol's own step, so it
 *  composes nothing. */
export function briefBlockFor(doc: FlowDoc, kind: 'work' | 'review'): FlowBlock | null {
  if (kind !== 'work') return null;
  const dispatch = doc.blocks.find((b) => b.kind === 'protocol' && b.step === 'dispatch');
  const edge = dispatch && doc.edges.find((e) => e.from === dispatch.id && e.outcome === 'dispatched');
  const to = edge && doc.blocks.find((b) => b.id === edge.to);
  return to && (to.kind === 'instruction' || to.kind === 'skill') ? to : null;
}

/** A block's prompt with its variables filled. A variable with no value stays as written and is listed in
 *  `missing`, never blanked, so a shadow comparison shows what the server could not fill. */
export function renderFlowPrompt(block: FlowBlock, vars: Partial<Record<FlowVar, string>>): { text: string; missing: FlowVar[] } {
  const missing = new Set<FlowVar>();
  const body = (block.prompt ?? '').replace(VAR_RE, (whole, name: string) => {
    if (!oneOf(FLOW_VARS, name)) return whole;
    const v = vars[name];
    if (v === undefined) { missing.add(name); return whole; }
    return v;
  });
  const text = block.kind === 'skill' ? `Run the ${block.skill ?? ''} skill.${body ? `\n\n${body}` : ''}` : body;
  return { text, missing: [...missing] };
}

function reachable(doc: FlowDoc): Set<string> {
  const seen = new Set<string>();
  const stack = [doc.start];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of doc.edges) if (e.from === id) stack.push(e.to);
  }
  return seen;
}

/** The publish rules (§4). An empty list is a publishable flow. */
export function validateFlow(doc: FlowDoc): FlowProblem[] {
  const out: FlowProblem[] = [];
  const add = (rule: number, message: string, at: { block?: string; edge?: FlowEdge } = {}): void => {
    out.push({ rule, message, ...at });
  };
  const byId = new Map<string, FlowBlock>();
  for (const b of doc.blocks) {
    if (!ID_RE.test(b.id)) add(1, `"${b.id}" is not a block id (a-z, 0-9 and -, up to 40)`, { block: b.id });
    if (byId.has(b.id)) add(1, `two blocks share the id "${b.id}"`, { block: b.id });
    byId.set(b.id, b);
  }

  // Rule 7: sizes.
  if (doc.blocks.length > FLOW_LIMITS.blocks) add(7, `a flow holds at most ${FLOW_LIMITS.blocks} blocks`);
  if (doc.title.trim() === '' || doc.title.length > FLOW_LIMITS.title) add(7, `the flow's title needs 1 to ${FLOW_LIMITS.title} characters`);
  for (const b of doc.blocks) {
    if (b.title.trim() === '' || b.title.length > FLOW_LIMITS.title) add(7, `a block's title needs 1 to ${FLOW_LIMITS.title} characters`, { block: b.id });
    if ((b.prompt ?? '').length > FLOW_LIMITS.prompt) add(7, `a prompt holds at most ${FLOW_LIMITS.prompt} characters`, { block: b.id });
    const onCanvas = (n: number): boolean => n >= 0 && n <= FLOW_LIMITS.canvas;
    if (!onCanvas(b.at.x) || !onCanvas(b.at.y)) add(7, `"${b.title}" sits off the canvas (0 to ${FLOW_LIMITS.canvas} each way)`, { block: b.id });
  }

  // Rule 8 (Kit wave 19): the packages the flow requires. Each entry's names are the kit's own grammar, and one package from one
  // source is named once; the same package from two sources is two entries, since the store may hold it from both.
  // `@` is in neither name: the store's name is composed `<package>@<source>`, so one inside either would make that name ambiguous.
  const requireNameOk = (name: string): boolean => KIT_ROUTE_NAME_RE.test(name) && !name.includes('@');
  const requires = doc.requires ?? [];
  if (requires.length > FLOW_LIMITS.requires) add(8, `a flow requires at most ${FLOW_LIMITS.requires} packages`);
  const named = new Set<string>();
  for (const r of requires) {
    const who = `\`${r.package}\` from \`${r.source}\``;
    if (r.package === KIT_CCRC_PACKAGE) add(8, `${who}: the built-in package is in every kit already`);
    else if (!requireNameOk(r.package)) add(8, `${who}: not a package name (a-z, 0-9, . _ -, up to 96)`);
    if (r.source === '') add(8, `${who}: names no source`);
    else if (!requireNameOk(r.source)) add(8, `${who}: not a source name (a-z, 0-9, . _ -, up to 96)`);
    if (r.version !== undefined && !KIT_ROUTE_VERSION_RE.test(r.version)) add(8, `${who}: not a version (A-Z, a-z, 0-9, . _ + -, up to 64)`);
    const key = `${r.package}\u0000${r.source}`;
    if (named.has(key)) add(8, `${who}: named twice`);
    named.add(key);
  }

  // Rule 1: a start, and every block reachable from it.
  const startBlock = byId.get(doc.start);
  if (!startBlock) add(1, `the start "${doc.start}" is not a block`);
  else {
    if (startBlock.kind === 'protocol' && startBlock.step !== 'open-wave') {
      add(1, `a flow starts before its first wave or at "${PROTOCOL['open-wave'].title}"`, { block: startBlock.id });
    }
    const seen = reachable(doc);
    for (const b of doc.blocks) if (!seen.has(b.id)) add(1, `nothing leads to "${b.title}"`, { block: b.id });
  }

  // Rules 4, 5 and 6: what each kind may carry.
  for (const b of doc.blocks) {
    // `FlowRole`: the operator is no fleet session and answers only gates, and only the approval gate (§4).
    if (b.role === 'operator' && !(b.kind === 'gate' && b.gate?.kind === 'approval')) {
      add(5, `"${b.title}" is the operator's, but only an approval gate is`, { block: b.id });
    }
    const names = new Set<string>();
    for (const o of b.outcomes) {
      if (!OUTCOME_RE.test(o)) add(2, `"${o}" is not an outcome name`, { block: b.id });
      if (names.has(o)) add(2, `"${b.title}" names the outcome "${o}" twice`, { block: b.id });
      names.add(o);
    }
    if (b.kind === 'protocol') {
      if (!b.step) { add(4, `"${b.title}" is a protocol block with no step`, { block: b.id }); continue; }
      if (b.prompt !== undefined || b.skill !== undefined || b.gate !== undefined) {
        add(4, `the protocol block "${b.title}" carries a prompt, skill or gate`, { block: b.id });
      }
      const want = PROTOCOL[b.step].outcomes;
      if (b.outcomes.length !== want.length || want.some((o) => !names.has(o))) {
        add(4, `"${b.title}" must answer exactly: ${want.join(', ') || 'nothing'}`, { block: b.id });
      }
      continue;
    }
    if (b.step !== undefined) add(4, `only a protocol block names a protocol step`, { block: b.id });
    if (b.outcomes.length === 0) add(2, `"${b.title}" has no outcome, so the flow stops there`, { block: b.id });
    if (b.kind === 'gate') {
      if (!b.gate) add(5, `the gate "${b.title}" names no check`, { block: b.id });
      else {
        if (b.gate.kind === 'pr-state' && !b.gate.prState) add(5, `the PR gate "${b.title}" names no PR state`, { block: b.id });
        if (b.gate.kind === 'approval' && b.role !== 'operator') add(5, `an approval gate is the operator's`, { block: b.id });
      }
      // A prompt is an instruction's or a skill's (§4); the inspector shows none for a gate, so one there could be neither
      // seen nor edited.
      if (b.prompt !== undefined) add(5, `the gate "${b.title}" carries a prompt; only an instruction or a skill does`, { block: b.id });
    } else if (b.gate !== undefined) add(5, `only a gate block names a check`, { block: b.id });
    if (b.kind === 'skill' && !(b.skill ?? '').trim()) add(5, `the skill block "${b.title}" names no skill`, { block: b.id });
    for (const m of (b.prompt ?? '').matchAll(VAR_RE)) {
      if (!oneOf(FLOW_VARS, m[1])) add(6, `{{${m[1]}}} is not a flow variable (${FLOW_VARS.join(', ')})`, { block: b.id });
    }
  }

  // Rule 2: edges join real blocks on real outcomes, one edge per outcome, every outcome led somewhere.
  const taken = new Set<string>();
  for (const e of doc.edges) {
    const from = byId.get(e.from);
    if (!from || !byId.has(e.to)) { add(2, `an arrow joins a block that does not exist`, { edge: e }); continue; }
    if (!from.outcomes.includes(e.outcome)) { add(2, `"${from.title}" has no outcome "${e.outcome}"`, { edge: e }); continue; }
    const key = `${e.from}\u0000${e.outcome}`;
    if (taken.has(key)) add(2, `"${from.title}" leads "${e.outcome}" to two places`, { edge: e });
    taken.add(key);
  }
  for (const b of doc.blocks) {
    for (const o of b.outcomes) {
      if (!taken.has(`${b.id}\u0000${o}`)) add(2, `"${b.title}"'s outcome "${o}" leads nowhere`, { block: b.id });
    }
  }

  // Rule 3: the wave skeleton, present once each, and every edge forward, a step or rework.
  for (const step of PROTOCOL_STEPS) {
    const n = doc.blocks.filter((b) => b.kind === 'protocol' && b.step === step).length;
    if (n !== 1) add(3, n === 0 ? `the flow has no "${PROTOCOL[step].title}" block` : `the flow has ${n} "${PROTOCOL[step].title}" blocks`);
  }
  const phase = flowPhases(doc);
  for (const e of doc.edges) {
    const to = byId.get(e.to);
    const pf = phase.get(e.from);
    const pt = phase.get(e.to);
    if (!to || pf === undefined || pt === undefined) continue;
    if (to.kind === 'protocol' && to.step) {
      const rank = PROTOCOL[to.step].rank;
      const ok = to.step === 'open-wave' ? pf === 0 || pf === 5 : to.step === 'end' ? pf === 5 : pf === rank - 1;
      if (!ok) add(3, `"${PROTOCOL[to.step].title}" can't be reached from there: the wave's steps run in order`, { edge: e });
      continue;
    }
    if (pf === pt) continue;
    if (pt === 2 && (pf === 3 || pf === 4)) continue; // rework: the fix round, which must pass verify again
    add(3, `this arrow jumps between parts of the wave; only a fix round may go back, to the build`, { edge: e });
  }
  return out;
}

/** The smallest publishable flow: the wave skeleton alone, laid out in one row. */
export function skeletonFlowDoc(title: string): FlowDoc {
  const ids: Record<ProtocolStep, string> = {
    'open-wave': 'open-wave', dispatch: 'dispatch', 'verify': 'verify', review: 'review', 'close-wave': 'close-wave', end: 'end',
  };
  const blocks: FlowBlock[] = PROTOCOL_STEPS.map((step, i) => ({
    id: ids[step], kind: 'protocol', title: PROTOCOL[step].title, role: step === 'review' ? 'reviewer' : 'coordinator',
    step, outcomes: [...PROTOCOL[step].outcomes], at: { x: 24 + i * 220, y: 96 },
  }));
  const edges: FlowEdge[] = [
    { from: 'open-wave', outcome: 'opened', to: 'dispatch' },
    { from: 'dispatch', outcome: 'dispatched', to: 'verify' },
    { from: 'verify', outcome: 'verified', to: 'review' },
    { from: 'review', outcome: 'clean', to: 'close-wave' },
    { from: 'review', outcome: 'findings', to: 'close-wave' },
    { from: 'close-wave', outcome: 'next-wave', to: 'open-wave' },
    { from: 'close-wave', outcome: 'last', to: 'end' },
  ];
  return { schema: FLOW_SCHEMA, title, start: 'open-wave', blocks, edges };
}

/** The wire (spec §8). A flow's list row, its versions, and the two answers the Flows screen reads. */
export interface FlowSource { template: string; version: number }
/** `pinnedBy` (wave 2): how many programmes pin this flow; absent from an older server reads as 0. */
export interface FlowSummary { id: number; title: string; source: FlowSource | null; updatedAt: number; latestVersion: number | null; pinnedBy?: number }
export interface FlowVersionRow { version: number; publishedAt: number }
/** `package` (Kit wave 19): the package that contributes the template, by name and version; absent for a built-in template. */
export interface FlowTemplateView { id: string; version: number; title: string; note: string; doc: FlowDoc; package?: { name: string; version: string } }
/** `defaultFlowId` (wave 2): the flow new programmes pin; absent from an older server reads as null. `hiddenTemplates` (Kit
 *  wave 18, spec §13 Q2): the template ids hidden from the list, sorted; absent from an older server reads as none. */
export interface FlowsListAnswer {
  flows: FlowSummary[]; templates: FlowTemplateView[]; defaultFlowId?: number | null; hiddenTemplates?: string[];
  /** Kit wave 19: the package templates the server could not take, each with why; absent from an older server, which reads as none. */
  skippedTemplates?: { id: string; reason: string }[];
}
/** `PUT /api/flows/templates/hidden` (Kit wave 18): the list of hidden template ids after the write, sorted. */
export interface FlowTemplateHiddenAnswer { ok: true; hiddenTemplates: string[] }
/** One flow. `draft` keeps the read's distinction: an unreadable draft carries its reason and no problems. */
export interface FlowAnswer {
  flow: FlowSummary;
  draft: FlowParse;
  problems: FlowProblem[];
  versions: FlowVersionRow[];
  /** Wave 2: whether new programmes pin this flow; absent from an older server reads as false. */
  isDefault?: boolean;
  /** Kit wave 19: the packages the stored draft needs that the kit cannot take as they stand; absent from an older server. */
  needs?: FlowNeedsView;
  /** Kit wave 19: the NEWEST published version's needs against the kit store, present only for the flow new programmes pin (the
   *  default) when the server has the needs port. A default the store later stops serving shows here; `unreadable` carries why
   *  the store could not be read, and `version-unreadable` why the newest version's document could not be had (review 6213 F2).
   *  Absent from an older server, and for any flow that is not the default. */
  defaultNeeds?: FlowDefaultNeedsView;
}

/** Wave 3a: where a programme is on its flow. `blockId` null is "on no block the run machine can name", and `why` says
 *  which fact was read (or why none places it). `blockTitle` is that block's title in the pinned version the programme was
 *  placed on (review 4528 F6); absent from an older server, which a reader answers with `blockId`. */
export interface FlowPosition { blockId: string | null; blockTitle?: string | null; why: string }
/** Wave 3a: one programme that pins a flow, and where it is. */
export interface FlowProgrammeRow {
  slug: string; title: string; version: number; position: FlowPosition;
  /** Wave 3b: the newest outcome recorded against this flow: a coordinator's report, or the operator's tick on a gate; absent
   *  for none (or an older server). `blockTitle` is the block's title in the version it was reported against, null when unreadable. */
  lastOutcome?: {
    blockId: string; blockTitle?: string | null; outcome: string; nextBlock: string; wouldSend: string; at: number;
    /** Kit wave 17: who wrote it: `operator` for the operator's tick on an approval gate, `coordinator` for a coordinator's
     *  report; absent from an older server, which a reader reads as a coordinator's report. */
    by?: 'operator' | 'coordinator';
    /** Kit wave 15: the entry the engine decided at report time (`shadow`, `observe <step>`, `measure <gate>`, `held <why>` or
     *  `sent <role> <session> mail <id>`); absent from an older server, which a reader answers as recorded, not sent. */
    entered?: string;
    /** Kit wave 15: the outcome reported before this one, when there is one: the step the flow led to then, so the page
     *  shows whether the coordinator's next report (this one) named it. Absent for none (or an older server). Kit wave 17:
     *  `at` is when that prior report was recorded, so the page can tell whether a move lies after it; additive, an older
     *  server omits it. */
    prior?: { nextBlock: string; at?: number };
  };
  /** Kit wave 17: the pin's history, oldest first. The first pin is `moves[0].from`, or `version` when it never moved; absent
   *  from an older server, read as never moved. */
  moves?: FlowMoveView[];
}

/** Kit wave 17: one operator move of a programme's pin, as the page shows it: the versions, the step it was at and landed on
 *  (`picked`: the operator named the landing step), and when. */
export interface FlowMoveView { from: number; to: number; fromBlock: string | null; toBlock: string | null; picked: boolean; at: number }

/** Kit wave 17: where a programme lands when the operator moves it to a newer version. `maps`: the step the coordinator last
 *  reported exists in the newer version under the same id. `run`: no report is current, so the position is read from the
 *  runs on the newer version. `pick`: the reported step is gone, so the operator names one of the newer version's steps. */
export type FlowMoveMapping =
  | { kind: 'maps'; blockId: string; title: string }
  | { kind: 'run'; position: FlowPosition }
  | { kind: 'pick'; options: { blockId: string; title: string }[] };

/** Kit wave 17: what a move from version `from` to version `to` would do, shown before it is applied. `current` is the
 *  step the programme is at now and whether a coordinator's report or its runs say so. */
export interface FlowMovePreview {
  from: number; to: number;
  current: { blockId: string; title: string | null; source: FlowMoveSource } | null;
  mapping: FlowMoveMapping;
  /** Steps in both versions whose rendered prompt differs. */
  changedPrompts: { blockId: string; title: string; before: string; after: string }[];
  /** Steps of the older version the newer one lacks. */
  removedBlocks: { blockId: string; title: string }[];
}

/** Kit wave 17 (review 6058 F1): what an apply carries back so the door can tell the preview the operator saw from a fresh
 *  one: the step, whose word placed it, the kind of landing and the step it lands on. */
export interface FlowMoveSeen { current: string | null; source: FlowMoveSource | null; mapping: FlowMoveMappingKind; target: string | null }

/** Whose word places a programme at a step: a coordinator's report or the runs. */
export const FLOW_MOVE_SOURCES = ['report', 'run'] as const;
export type FlowMoveSource = (typeof FLOW_MOVE_SOURCES)[number];

/** The kinds of landing a move can have, tied at compile time to `FlowMoveMapping['kind']`. */
export const FLOW_MOVE_MAPPING_KINDS = ['maps', 'run', 'pick'] as const;
export type FlowMoveMappingKind = (typeof FLOW_MOVE_MAPPING_KINDS)[number];
export type FlowMoveMappingKindsAgree<T extends true = [FlowMoveMappingKind] extends [FlowMoveMapping['kind']]
  ? [FlowMoveMapping['kind']] extends [FlowMoveMappingKind] ? true : false : false> = T;

/** The four facts of a preview an apply is bound to. ONE definition: the console builds its apply body from it and the
 *  door's `decideMove` compares a fresh preview with it. `target` is the step a `maps` lands on, the step the runs place a
 *  `run` mapping at (null for none), and null for a `pick`. */
export function flowMoveSeenOf(preview: FlowMovePreview): FlowMoveSeen {
  const m = preview.mapping;
  return {
    current: preview.current?.blockId ?? null,
    source: preview.current?.source ?? null,
    mapping: m.kind,
    target: m.kind === 'maps' ? m.blockId : m.kind === 'run' ? m.position.blockId : null,
  };
}

/** Kit wave 17: the move door's answer to an apply, declared once for the door and the console. `toBlock` is the mapped
 *  block for `maps`, null for a `run` mapping (which records no block, so the runs decide on the next move), and the
 *  operator's picked block for an applied pick (`picked: true`); `notice` is null when the programme has no bound
 *  coordinator to tell. */
export interface FlowMoveAnswer {
  ok: true; id: number; version: number; mapping: FlowMoveMapping; toBlock: string | null; picked: boolean; notice: { mailId: number } | null;
}

/** The subject of the mail the flows engine sends when it enters an instruction or skill step (Kit wave 15, Decision 1),
 *  spelled once beside the model. */
export const FLOW_STEP_SUBJECT = 'flow-step';

/** The subject of the notice the operator's move of a programme's pin queues to its bound coordinator (Kit wave 17): words
 *  only, no step prompt. */
export const FLOW_MOVE_SUBJECT = 'flow-move';
