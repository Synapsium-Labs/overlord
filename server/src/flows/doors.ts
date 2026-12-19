// The Flows doors' decisions (spec 2026-11-19 §8). Ring: L1, context Coordination (C5): pure, no I/O. The routes
// (`routes.ts`, L4) ask these and act on the answer; they compare nothing themselves.
import {
  parseFlowDoc, readFlowFile, skeletonFlowDoc, validateFlow, FLOW_LIMITS, FLOW_MOVE_SOURCES, FLOW_MOVE_MAPPING_KINDS,
  type FlowDoc, type FlowParse, type FlowProblem, type FlowSource, type FlowMoveSource, type FlowMoveMappingKind,
} from '../../../shared/flows.js';
import type { FlowNeed, FlowNeedsView } from '../../../shared/kit.js';
import { findTemplate, type CatalogueRead } from './templates.js';

export type DoorRefusal =
  | { ok: false; refusal: 'bad-request'; detail: string }
  | { ok: false; refusal: 'not-found'; detail: string }
  | { ok: false; refusal: 'conflict'; detail: string; problems?: FlowProblem[] }
  // Kit wave 19: a version whose packages the kit store cannot serve (`needs-packages`, with the needs), or whose needs cannot be
  // measured because the store cannot be read (`store-unreadable`): never folded into "no needs".
  | { ok: false; refusal: 'needs-packages'; detail: string; needs: FlowNeed[] }
  // kit-flow-budget-1: the packages the kit store holds for this version alone overflow the kit route's launch limit.
  | { ok: false; refusal: 'flow-too-large'; detail: string }
  | { ok: false; refusal: 'store-unreadable'; detail: string }
  // Kit W25: a door that names a template met a package template source it could not read; never folded into "no packages".
  | { ok: false; refusal: 'template-source-unreadable'; detail: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A path id: a positive decimal integer, nothing else. */
export function flowIdOf(raw: unknown): number | null {
  return typeof raw === 'string' && /^[1-9][0-9]{0,15}$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
}

/** `POST /api/flows`: an empty flow (the wave skeleton), a copy of a template, or an imported file's document (§14.1), under
 *  the operator's title. An import becomes a draft, never a version, and only one that keeps the rules: the operator has
 *  read its prompts before it is sent, and publishing stays their act. */
export function decideCreate(body: unknown, readCatalogue: () => CatalogueRead):
  { ok: true; doc: FlowDoc; source: FlowSource | null; fromPackage: boolean } | DoorRefusal {
  const b = isObj(body) ? body : {};
  const title = b.title === undefined ? undefined : typeof b.title === 'string' ? b.title.trim() : null;
  if (title === null || (title !== undefined && (title === '' || title.length > FLOW_LIMITS.title))) {
    return { ok: false, refusal: 'bad-request', detail: `title: 1 to ${FLOW_LIMITS.title} characters` };
  }
  if (b.import !== undefined) {
    if (b.template !== undefined) return { ok: false, refusal: 'bad-request', detail: 'a template or an import, not both' };
    const parsed = readFlowFile(JSON.stringify(b.import));
    if (!parsed.ok) return { ok: false, refusal: 'bad-request', detail: parsed.reason };
    const problems = validateFlow(parsed.doc);
    if (problems.length > 0) return { ok: false, refusal: 'conflict', detail: 'the file breaks the flow rules', problems };
    return { ok: true, doc: { ...parsed.doc, title: title ?? parsed.doc.title }, source: null, fromPackage: false };
  }
  if (b.template === undefined) return { ok: true, doc: skeletonFlowDoc(title ?? 'New flow'), source: null, fromPackage: false };
  if (typeof b.template !== 'string') return { ok: false, refusal: 'bad-request', detail: 'template' };
  if (b.version !== undefined && !(typeof b.version === 'number' && Number.isSafeInteger(b.version))) {
    return { ok: false, refusal: 'bad-request', detail: 'version' };
  }
  // Kit W25: the catalogue is read only here, where a template is named; a source that cannot be read is refused, never `not-found`.
  const read = readCatalogue();
  if (read.kind === 'unreadable') return { ok: false, refusal: 'template-source-unreadable', detail: read.detail };
  const t = findTemplate(read.catalogue, b.template, b.version as number | undefined);
  if (!t) return { ok: false, refusal: 'not-found', detail: 'no such template' };
  return { ok: true, doc: { ...structuredClone(t.doc), title: title ?? `${t.title} (my copy)` }, source: { template: t.id, version: t.version },
    // Kit W25 (S5): a package's text is a third party's; the door masks the copy where it enters the operator's flow.
    fromPackage: t.package !== undefined };
}

/** `PUT /api/flows/:id/draft`: any document of the right shape. A draft may break the rules; it answers its problems. */
export function decideDraft(body: unknown): { ok: true; doc: FlowDoc; problems: FlowProblem[] } | DoorRefusal {
  const parsed = parseFlowDoc(isObj(body) ? body.doc : undefined);
  if (!parsed.ok) return { ok: false, refusal: 'bad-request', detail: parsed.reason };
  return { ok: true, doc: parsed.doc, problems: validateFlow(parsed.doc) };
}

/** `POST /api/flows/:id/publish`: only a readable draft with no problem becomes a version, and only the draft the operator
 *  was shown (D-9306). The body carries it, `{ doc }`, and the answer is that doc, never the stored one: the store then
 *  publishes it only when the stored draft is the same document (canonical JSON; `flowsStore.ts#publishFlow`'s `stale`), so a draft swapped
 *  between the editor's read and the operator's step-up is refused, not published under the operator's fresh check. */
export function decidePublish(draft: FlowParse | null, body: unknown): { ok: true; doc: FlowDoc } | DoorRefusal {
  if (draft === null) return { ok: false, refusal: 'not-found', detail: 'no such flow' };
  const shown = parseFlowDoc(isObj(body) ? body.doc : undefined);
  if (!shown.ok) return { ok: false, refusal: 'bad-request', detail: `the body is { doc }, the draft being published: ${shown.reason}` };
  if (!draft.ok) return { ok: false, refusal: 'conflict', detail: `the draft is unreadable: ${draft.reason}` };
  const problems = validateFlow(shown.doc);
  if (problems.length > 0) return { ok: false, refusal: 'conflict', detail: 'the draft breaks the flow rules', problems };
  return { ok: true, doc: shown.doc };
}

/** Kit wave 19: whether a version's needs refuse the door, the ONE rule Publish, the default and a move ask. An unreadable view
 *  refuses `store-unreadable` (a flow that names a package is never read as "no needs" off a store that could not be read); any
 *  need refuses `needs-packages` and carries them; with none, a version whose packages alone overflow the kit route refuses
 *  `flow-too-large` (kit-flow-budget-1; absent `overBudget` is not measured over); else null. */
export function needsRefusalOf(view: FlowNeedsView): DoorRefusal | null {
  if (view.state === 'unreadable') return { ok: false, refusal: 'store-unreadable', detail: view.detail };
  const n = view.needs.length;
  if (n > 0) return { ok: false, refusal: 'needs-packages', detail: `needs ${n} plugin${n === 1 ? '' : 's'}`, needs: [...view.needs] };
  if (view.overBudget !== undefined) {
    return { ok: false, refusal: 'flow-too-large',
      detail: `this version's packages alone make a kit of ${view.overBudget.bytes} bytes, over the launch limit of ${view.overBudget.max}` };
  }
  return null;
}

/** A read's problems: none to report for a draft the read could not parse (its reason says why). */
export const problemsOf = (draft: FlowParse): FlowProblem[] => (draft.ok ? validateFlow(draft.doc) : []);

const MOVE_ID_MAX = 200;
const posInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const isMoveSource = (v: unknown): v is FlowMoveSource => (FLOW_MOVE_SOURCES as readonly unknown[]).includes(v);
const isMoveMapping = (v: unknown): v is FlowMoveMappingKind => (FLOW_MOVE_MAPPING_KINDS as readonly unknown[]).includes(v);
const stepName = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= MOVE_ID_MAX;

/** The move door's body (Kit wave 17): a preview names `from` and `to`; an apply (`apply: true`) also names the step the
 *  operator saw the programme at (`current`, required, null for none) and, when the newer version lacks it, a `block` pick.
 *  An apply also carries the rest of what the preview showed (`flowMoveSeenOf`): `source` (whose word placed `current`,
 *  null exactly when `current` is null), `mapping` (the kind of landing) and `target` (the step it lands on, or null), so
 *  `decideMove` can tell the preview from a fresh one. */
export function decideMoveBody(body: unknown):
  | { ok: true; apply: false; from: number; to: number }
  | { ok: true; apply: true; from: number; to: number; current: string | null; source: FlowMoveSource | null;
      mapping: FlowMoveMappingKind; target: string | null; block: string | null }
  | DoorRefusal {
  const b = isObj(body) ? body : {};
  const bad = (detail: string): DoorRefusal => ({ ok: false, refusal: 'bad-request', detail });
  if (!posInt(b.from)) return bad('from: a version number');
  if (!posInt(b.to)) return bad('to: a version number');
  if (b.apply === undefined) return { ok: true, apply: false, from: b.from, to: b.to };
  if (b.apply !== true) return bad('apply: only true');
  if (b.current !== null && !stepName(b.current)) return bad(`current: a step id of 1 to ${MOVE_ID_MAX} characters, or null`);
  if (b.source !== null && !isMoveSource(b.source)) return bad("source: 'report', 'run' or null");
  if ((b.source === null) !== (b.current === null)) return bad('source: null exactly when current is null');
  if (!isMoveMapping(b.mapping)) return bad("mapping: 'maps', 'run' or 'pick'");
  if (b.target !== null && !stepName(b.target)) return bad(`target: a step id of 1 to ${MOVE_ID_MAX} characters, or null`);
  if (b.block !== undefined && b.block !== null && !stepName(b.block)) return bad(`block: a step id of 1 to ${MOVE_ID_MAX} characters`);
  return { ok: true, apply: true, from: b.from, to: b.to, current: b.current, source: b.source, mapping: b.mapping, target: b.target,
    block: b.block ?? null };
}

const TEMPLATE_ID_MAX = 200;

/** `PUT /api/flows/templates/hidden` (Kit wave 18): `{ template, hidden }`. Hiding a template the catalogue does not hold (ccrc's
 *  and the packages', Kit wave 19) is `not-found`; showing any id is allowed, so a stale row of a template no longer carried can
 *  be cleared. Neither takes the step-up: it is reversible in one tap and changes no flow, version or programme. */
export function decideTemplateHidden(body: unknown, readCatalogue: () => CatalogueRead): { ok: true; template: string; hidden: boolean } | DoorRefusal {
  const b = isObj(body) ? body : {};
  if (typeof b.template !== 'string' || b.template.length < 1 || b.template.length > TEMPLATE_ID_MAX || typeof b.hidden !== 'boolean') {
    return { ok: false, refusal: 'bad-request', detail: 'the body is { template, hidden }' };
  }
  // Kit W25: only a hide consults the catalogue, so a show works while the package source cannot be read.
  if (b.hidden) {
    const read = readCatalogue();
    if (read.kind === 'unreadable') return { ok: false, refusal: 'template-source-unreadable', detail: read.detail };
    if (findTemplate(read.catalogue, b.template) === undefined) return { ok: false, refusal: 'not-found', detail: 'no such template' };
  }
  return { ok: true, template: b.template, hidden: b.hidden };
}

/** `PUT /api/flows/default`: `{ flowId }`, a flow id or null to clear. Whether the flow can be one is the store's.
 *  `widens` is the step-up's rule (D-9305), decided here as Kit's `layerWidens` is: naming a flow widens what new
 *  programmes run, so it takes the step-up; clearing narrows it and takes none. The route only acts on it. */
export function decideDefault(body: unknown): { ok: true; flowId: number | null; widens: boolean } | DoorRefusal {
  const v = isObj(body) ? body.flowId : undefined;
  if (v === null) return { ok: true, flowId: null, widens: false };
  if (typeof v === 'number' && Number.isSafeInteger(v) && v > 0) return { ok: true, flowId: v, widens: true };
  return { ok: false, refusal: 'bad-request', detail: 'flowId must be a flow id or null' };
}
