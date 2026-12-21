// The Flows doors (spec 2026-11-19 §8). Ring: L4, context Coordination (C5): the operator's doors, session-gated when
// the auth gate is armed, and no box token — a session never edits a flow. They decide nothing: each asks
// `doors.ts` (L1) and acts on the answer through the store's delegates.
//
// THE ACCOUNT GATE (Kit wave 15 PR A, `flows-doors-account-gate`). The four reads carry none: the server's session gate
// covers them while sign-in is armed, and they work dark, like Kit's reads. Every write asks the account gate
// (`accounts/gate.ts`, `cap: null`: no ccd verb) FIRST, before the store or the body is read, so each refuses `auth-off`
// while sign-in is dark and `unauthenticated` without a session. Publish takes the step-up: a published version is what a
// programme pins, and with the `flows-engine` row Live its prompts are sent; and it carries the draft it publishes, so the
// step-up binds the text the operator saw (D-9306). Setting the default flow takes it too
// (D-9305), since it decides the version every new programme pins; it asks the gate once with no step-up, then again with
// the step-up only when `decideDefault` answers that the body widens (it names a flow), as Kit's layer write does. Clearing the default, a new flow, a draft and a
// delete take none: a draft governs nothing, a cleared default only narrows, and a pinned flow cannot be deleted.
// Kit wave 17's Move to vN follows the same rule on one door: its preview asks the gate with no step-up and writes nothing;
// applying it takes the step-up, beside Publish and the default, because it changes which version's prompts a running
// programme is sent once the engine is Live.
// Kit wave 18's hide or show of a template (`PUT /api/flows/templates/hidden`) asks the gate once with no step-up, beside a new
// flow, a draft and a delete: hiding and showing are reversible in one tap and change no flow, version or programme, while
// Publish, a default that names a flow and a move's apply each change what programmes pin or are sent.
import type { FastifyInstance } from 'fastify';
import type {
  FlowAnswer, FlowDoc, FlowMoveAnswer, FlowMovePreview, FlowProgrammeRow, FlowsListAnswer, FlowTemplateHiddenAnswer,
} from '../../../shared/flows.js';
import type { FlowDefaultNeedsView, FlowNeedsView } from '../../../shared/kit.js';
import type { AccountGate } from '../accounts/gate.js';
import { SHAPE_ONLY_MASKER, type SecretMasker } from '../accounts/mask.js';
import { refuseRoute } from '../refuse.js';
import type { CoordStore } from '../coord/store.js';
import {
  decideCreate, decideDefault, decideDraft, decideMoveBody, decidePublish, decideTemplateHidden, flowIdOf, needsRefusalOf, problemsOf,
  type DoorRefusal,
} from './doors.js';
import { currentFlowBlockOf, decideMove, flowMoveNoticeOf, flowMovePreviewOf, ledBlockOf, moveHeldDetail, type MoveRefusal } from './move.js';
import { templateCatalogueReadOf, type CatalogueRead, type PackageTemplateRead } from './templates.js';
import { flowBlockTitleOf, flowPositionOf } from './position.js';

export interface FlowsRouteOpts {
  /** The coordination store; undefined (a test, a script): `unavailable`. */
  coord: CoordStore | undefined;
  /** The account gate every write asks first (`server.ts`'s `accountGate`). */
  gate: AccountGate;
  now?: () => number;
  /** Kit wave 19: a flow document's needs against the kit store (`kit/flowLayerRead.ts#flowNeedsOf` over the store `server.ts` reads).
   *  Absent (a rig, a build with no kit): no needs check and no `needs` field, as before. */
  needsOf?: (doc: FlowDoc) => FlowNeedsView;
  /** Kit wave 19 (D-9839), wired by wave 25 (`kit/templateSource.ts`): the `flows/*.json` files of the packages the kit holds, read at
   *  each request, and only where a template is named or listed. It answers its failure (`unreadable`), which refuses
   *  `template-source-unreadable`, never an empty list. Absent (a rig with no kit): the catalogue is `ccrc@1` alone. */
  packageTemplateFiles?: () => PackageTemplateRead;
  /** The one egress masker (`server.ts`'s `deps.masker`); absent, the shape-only masker the answer hook falls back to. */
  masker?: Pick<SecretMasker, 'maskDeep'>;
}

/** One published version's document, or why it cannot be had, each reason its own answer: a failed read is `unavailable`, a version
 *  row that is not there is `missing`, and a stored document that does not parse is `conflict` with the parse reason. The move door
 *  and the default door both read a version through this, so neither folds an unreadable document into "no needs". */
function versionDocOf(coord: CoordStore, id: number, version: number):
  { doc: FlowDoc } | { refusal: 'unavailable' | 'conflict'; detail: string } | { missing: true } {
  const read = coord.readFlowVersion(id, version);
  if (!read.ok) return { refusal: 'unavailable', detail: read.detail };
  if (read.value === null) return { missing: true };
  if (!read.value.doc.ok) {
    return { refusal: 'conflict', detail: `flow ${id} version ${version} cannot be read: ${read.value.doc.reason}` };
  }
  return { doc: read.value.doc.doc };
}

/** The newest published version number of a flow's version rows; 0 for none. The default door and the flow read both ask it. */
const newestVersionOf = (versions: readonly { version: number }[]): number => Math.max(0, ...versions.map((v) => v.version));

export function registerFlowsRoutes(app: FastifyInstance, opts: FlowsRouteOpts): void {
  const now = opts.now ?? Date.now;
  /** The templates the doors consult, ccrc's then the packages', read per request so an install shows without a restart. It is
   *  called only where a template is named or listed; a source that cannot be read stays `unreadable`. */
  const catalogue = (): CatalogueRead => templateCatalogueReadOf(opts.packageTemplateFiles?.() ?? { kind: 'read', files: [] });
  const refuse = (reply: Parameters<typeof refuseRoute>[0], r: DoorRefusal | MoveRefusal) =>
    refuseRoute(reply, r.refusal, { detail: r.detail, ...(r.refusal === 'conflict' && r.problems ? { problems: r.problems } : {}),
      ...(r.refusal === 'needs-packages' ? { needs: r.needs } : {}) });

  app.get('/api/flows', async (_req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const list = opts.coord.listFlows();
    if (!list.ok) return refuseRoute(reply, 'unavailable', { detail: list.detail });
    // Kit wave 18: a failed read of the hidden list refuses the answer, rather than reading as none hidden.
    const hidden = opts.coord.readHiddenTemplates();
    if (!hidden.ok) return refuseRoute(reply, 'unavailable', { detail: hidden.detail });
    const read = catalogue();
    if (read.kind === 'unreadable') return refuseRoute(reply, 'template-source-unreadable', { detail: read.detail });
    const templates = read.catalogue;
    const answer: FlowsListAnswer = { flows: list.value, templates: [...templates.templates], defaultFlowId: opts.coord.readDefaultFlow(),
      hiddenTemplates: hidden.value, skippedTemplates: [...templates.skipped] };
    return answer;
  });

  // Kit wave 18: hide or show a template in the Flows list. Registered before the `:id` routes. One hidden list per installation;
  // it changes no flow, version or programme, and a copy of a hidden template keeps its source.
  app.put('/api/flows/templates/hidden', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const d = decideTemplateHidden(req.body, catalogue);
    if (!d.ok) return refuse(reply, d);
    const done = opts.coord.setTemplateHidden(d.template, d.hidden, now());
    if (!done.ok) return refuseRoute(reply, 'unavailable', { detail: done.detail });
    const answer: FlowTemplateHiddenAnswer = { ok: true, hiddenTemplates: done.value };
    return answer;
  });

  // Wave 2: the flow new programmes pin. Registered before the `:id` routes.
  app.put('/api/flows/default', async (req, reply) => {
    // First ask: who is calling, before a body or the store is read. The step-up waits for the body that names a flow.
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const d = decideDefault(req.body);
    if (!d.ok) return refuse(reply, d);
    if (d.widens && !opts.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    // Kit wave 19: naming a flow reads its NEWEST version's needs (the version a new programme pins), after the step-up and before
    // the write. A flow that is absent or has no version reads nothing here: the store's own answers (`not-found`, `unpublished`)
    // stand. A newest version the read cannot give is refused, never checked as if it had no needs: a failed read or a version row
    // the list named but the read does not find is `unavailable`, and a stored document that does not parse is `conflict` with the
    // parse reason (`versionDocOf`, the move door's own). Clearing never reads the store.
    if (d.flowId !== null && opts.needsOf !== undefined) {
      const flow = opts.coord.readFlow(d.flowId);
      if (!flow.ok) return refuseRoute(reply, 'unavailable', { detail: flow.detail });
      const newest = flow.value === null ? undefined : newestVersionOf(flow.value.versions);
      if (newest !== undefined && newest > 0) {
        const version = versionDocOf(opts.coord, d.flowId, newest);
        if ('refusal' in version) return refuseRoute(reply, version.refusal, { detail: version.detail });
        if ('missing' in version) return refuseRoute(reply, 'unavailable', { detail: `flow ${d.flowId} has no version ${newest}` });
        const needs = needsRefusalOf(opts.needsOf(version.doc));
        if (needs !== null) return refuse(reply, needs);
      }
    }
    const done = opts.coord.setDefaultFlow(d.flowId);
    if (!done.ok) {
      return done.refused === 'not-found' ? refuseRoute(reply, 'not-found')
        : refuseRoute(reply, 'conflict', { detail: 'the flow has no published version' });
    }
    return { ok: true, defaultFlowId: d.flowId };
  });

  app.get('/api/flows/:id', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const read = opts.coord.readFlow(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    if (read.value === null) return refuseRoute(reply, 'not-found');
    const { draft, versions, ...flow } = read.value;
    const isDefault = opts.coord.readDefaultFlow() === id;
    // Kit wave 19: the newest version's needs for the default only (plan D-9837: a default the store later fails is shown on the
    // Flows page), read as the default door reads it (`versionDocOf`, `newestVersionOf`): a version that cannot be had is
    // `version-unreadable` with why, never no needs, and never the kit store's `unreadable` (review 6213 F2).
    let defaultNeeds: FlowDefaultNeedsView | undefined;
    const newest = newestVersionOf(versions);
    if (isDefault && opts.needsOf !== undefined && newest > 0) {
      const version = versionDocOf(opts.coord, id, newest);
      if ('doc' in version) defaultNeeds = opts.needsOf(version.doc);
      else defaultNeeds = { state: 'version-unreadable', detail: 'detail' in version ? version.detail : `flow ${id} has no version ${newest}` };
    }
    const answer: FlowAnswer = { flow, draft, problems: problemsOf(draft), versions, isDefault,
      // Kit wave 19: the needs of a draft that reads; none for one that does not, and none without the port.
      ...(draft.ok && opts.needsOf !== undefined ? { needs: opts.needsOf(draft.doc) } : {}),
      ...(defaultNeeds !== undefined ? { defaultNeeds } : {}) };
    return answer;
  });

  // Wave 3a: the programmes that pin this flow, each with where it is, derived on this read (`position.ts`).
  app.get('/api/flows/:id/programmes', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const flow = opts.coord.readFlow(id);
    if (!flow.ok) return refuseRoute(reply, 'unavailable', { detail: flow.detail });
    if (flow.value === null) return refuseRoute(reply, 'not-found');
    const read = opts.coord.flowProgrammes(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    const docs = new Map<number, ReturnType<typeof opts.coord.readFlowVersion>>();
    const docOf = (version: number) => {
      if (!docs.has(version)) docs.set(version, opts.coord!.readFlowVersion(id, version));
      const v = docs.get(version)!;
      return v.ok && v.value !== null ? v.value.doc : null;
    };
    const programmes: FlowProgrammeRow[] = [];
    for (const p of read.value) {
      // Wave 3b: the newest outcome reported against THIS flow. A read that fails refuses the answer rather than reading as
      // "none reported". Kit wave 15 (B6): the entry the engine decided for it, and the step the outcome before it led to
      // (omitted when there is none).
      const last = opts.coord.lastFlowOutcome(p.slug, id);
      if (!last.ok) return refuseRoute(reply, 'unavailable', { detail: last.detail });
      const o = last.value;
      // Kit wave 17: the operator's moves of the pin, oldest first, only for a programme that moved (absence permits).
      programmes.push({ slug: p.slug, title: p.title, version: p.version, position: flowPositionOf(docOf(p.version), p.facts),
        ...(p.moves.length === 0 ? {} : { moves: p.moves.map((m) => ({ from: m.fromVersion, to: m.toVersion, fromBlock: m.fromBlock,
          toBlock: m.toBlock, picked: m.picked, at: m.at })) }),
        ...(o === null ? {} : { lastOutcome: { blockId: o.blockId, blockTitle: flowBlockTitleOf(docOf(o.version), o.blockId),
          outcome: o.outcome, nextBlock: o.nextBlock, wouldSend: o.wouldSend, at: o.at, entered: o.entry,
          by: o.byId === 'operator' ? 'operator' as const : 'coordinator' as const,
          ...(o.prior === null ? {} : { prior: { nextBlock: o.prior.nextBlock, at: o.prior.at } }) } }) });
    }
    return { programmes };
  });

  // Kit wave 17: the operator's Move to vN. One door, two shapes: a body of `{from, to}` is the preview and writes nothing;
  // `{from, to, apply: true, current, source, mapping, target, block?}` moves the programme. Every read comes first, in the
  // order the plan names, then `move.ts#decideMove` decides once and the write is the store's one (`recordFlowMove`, whose own
  // re-checks answer `superseded` and `held`). Nothing awaits between the reads and the write, so the facts the decision read
  // are the facts the write re-checks in one turn of the loop. So when `decideMove` finds the fresh preview equal to the one
  // the operator saw (`flowMoveSeenOf`), it is still equal when the row is written.
  app.post('/api/flows/:id/programmes/:slug/move', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const coord = opts.coord;
    const p = req.params as { id?: unknown; slug?: unknown };
    const id = flowIdOf(p.id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const slug = p.slug;
    if (typeof slug !== 'string' || slug === '' || slug.length > 200) return refuseRoute(reply, 'bad-request', { detail: 'slug' });
    const body = decideMoveBody(req.body);
    if (!body.ok) return refuse(reply, body);
    const unavailable = (detail: string) => refuseRoute(reply, 'unavailable', { detail });
    try {
      const flow = coord.readFlow(id);
      if (!flow.ok) return unavailable(flow.detail);
      if (flow.value === null) return refuseRoute(reply, 'not-found', { detail: `no flow ${id}` });
      const lifecycle = coord.programmeLifecycleRow(slug);
      if (lifecycle === null) return refuseRoute(reply, 'not-found', { detail: `no programme ${slug}` });
      const pin = coord.readProgrammeFlowPin(slug);
      if (pin !== null && pin.flowId !== id) {
        return refuseRoute(reply, 'not-found', { detail: `programme ${slug} pins flow ${pin.flowId}, not flow ${id}` });
      }
      const programmes = coord.flowProgrammes(id);
      if (!programmes.ok) return unavailable(programmes.detail);
      const row = programmes.value.find((q) => q.slug === slug);
      const published = flow.value.versions.map((v) => v.version);
      // Both documents are read before `decideMove`, so a corrupt or unreadable document answers before an ended programme
      // (they are cheap). A document is read only where one exists to read: with no pin, or a `to` that is not published,
      // `decideMove` refuses before it reads the preview.
      const docOf = (version: number) => versionDocOf(coord, id, version);
      const from = pin === null ? { missing: true as const } : docOf(pin.version);
      const to = published.includes(body.to) ? docOf(body.to) : { missing: true as const };
      for (const d of [from, to]) if ('refusal' in d) return refuseRoute(reply, d.refusal, { detail: d.detail });
      let preview: FlowMovePreview | null = null;
      // A programme that follows a flow is a row of its flow; a programme with no pin has no row and no document here.
      if (row !== undefined && 'doc' in from && 'doc' in to) {
        const moves = row.moves;
        const last = coord.lastFlowOutcome(slug, id);
        if (!last.ok) return unavailable(last.detail);
        const led = ledBlockOf(last.value === null ? null : { nextBlock: last.value.nextBlock, at: last.value.at },
          moves.length === 0 ? null : { toBlock: moves[moves.length - 1].toBlock, at: moves[moves.length - 1].at });
        const current = currentFlowBlockOf(from.doc, flowPositionOf({ ok: true, doc: from.doc }, row.facts), led);
        preview = flowMovePreviewOf({ from: from.doc, to: to.doc, fromVersion: body.from, toVersion: body.to, current,
          positionOnTo: flowPositionOf({ ok: true, doc: to.doc }, row.facts) });
      }
      const entry = coord.flowEntryFacts(slug);
      if (!entry.ok) return unavailable(entry.detail);
      const gateItem = entry.value?.openGateItems[0];
      let openGateItem: { itemId: number; blockId: string; version: number } | null = null;
      if (gateItem !== undefined) {
        const gate = coord.flowGateOfItem(gateItem.itemId);
        if (!gate.ok) return unavailable(gate.detail);
        if (gate.value === null) return unavailable(`the approval gate of item ${gateItem.itemId} cannot be read`);
        openGateItem = { itemId: gateItem.itemId, blockId: gateItem.blockId, version: gate.value.version };
      }
      // Kit wave 19: the target's needs, read only where `to` was read; `decideMove` refuses on them through `needsRefusalOf`.
      const toNeeds = opts.needsOf !== undefined && 'doc' in to ? opts.needsOf(to.doc) : null;
      const decided = decideMove({ pinVersion: pin === null ? null : pin.version, programmeState: lifecycle.state, published, body, preview, openGateItem,
        toNeeds });
      if (!decided.ok) return refuse(reply, decided);
      // `decideMove` never answers ok without a preview; this narrows the type for the answer and the write below.
      if (preview === null) return unavailable(`the move to version ${body.to} has no preview`);
      if (!body.apply) return { ok: true, preview };
      if (!opts.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
      const notice = lifecycle.coordinator === null ? null : {
        toId: lifecycle.coordinator,
        body: flowMoveNoticeOf({ slug, flowId: id, from: body.from, to: body.to, preview, toBlock: decided.toBlock, picked: decided.picked }),
      };
      const done = coord.recordFlowMove({ program: slug, flowId: id, fromVersion: body.from, toVersion: body.to,
        fromBlock: preview.current === null ? null : preview.current.blockId, toBlock: decided.toBlock, picked: decided.picked, byId: 'operator', at: now() }, notice);
      if (done.kind === 'superseded') return refuseRoute(reply, 'superseded', { detail: done.detail });
      if (done.kind === 'held') return refuseRoute(reply, 'conflict', { detail: moveHeldDetail(done) });
      const answer: FlowMoveAnswer = { ok: true, id: done.id, version: body.to, mapping: preview.mapping, toBlock: decided.toBlock,
        picked: decided.picked, notice: done.noticeMailId === null ? null : { mailId: done.noticeMailId } };
      return answer;
    } catch (err) {
      return unavailable(err instanceof Error ? err.message : String(err));
    }
  });

  app.get('/api/flows/:id/versions/:version', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const p = req.params as { id?: unknown; version?: unknown };
    const id = flowIdOf(p.id);
    const version = flowIdOf(p.version);
    if (id === null || version === null) return refuseRoute(reply, 'bad-request', { detail: 'id or version' });
    const read = opts.coord.readFlowVersion(id, version);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    if (read.value === null) return refuseRoute(reply, 'not-found');
    return read.value;
  });

  app.post('/api/flows', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const d = decideCreate(req.body, catalogue);
    if (!d.ok) return refuse(reply, d);
    // Kit W25 (S5): a copy of a package's template carries third-party text, and the flow's own reads answer byte for byte for the
    // editor, so the copy is masked HERE, once, by the one masker the answer hook uses, before it is stored.
    const doc = d.fromPackage ? (opts.masker ?? SHAPE_ONLY_MASKER).maskDeep(d.doc) : d.doc;
    return { ok: true, id: opts.coord.createFlow(doc, d.source, now()) };
  });

  app.put('/api/flows/:id/draft', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const d = decideDraft(req.body);
    if (!d.ok) return refuse(reply, d);
    if (!opts.coord.saveFlowDraft(id, d.doc, now()).changed) return refuseRoute(reply, 'not-found');
    return { ok: true, problems: d.problems, ...(opts.needsOf !== undefined ? { needs: opts.needsOf(d.doc) } : {}) };
  });

  app.post('/api/flows/:id/publish', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const read = opts.coord.readFlow(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    const d = decidePublish(read.value?.draft ?? null, req.body);
    if (!d.ok) return refuse(reply, d);
    // Kit wave 19: the shown draft's needs, after the reads and the rules and before the write; a refusal writes nothing.
    const needs = opts.needsOf === undefined ? null : needsRefusalOf(opts.needsOf(d.doc));
    if (needs !== null) return refuse(reply, needs);
    // D-9306: the shown draft, published only while the stored draft is the same; otherwise `superseded`.
    const done = opts.coord.publishFlow(id, d.doc, now());
    if (!done.ok) {
      return done.reason === 'absent' ? refuseRoute(reply, 'not-found')
        : refuseRoute(reply, 'superseded', { detail: 'the draft changed since it was shown' });
    }
    return { ok: true, version: done.version };
  });

  app.delete('/api/flows/:id', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const done = opts.coord.deleteFlow(id);
    if ('refused' in done) return refuseRoute(reply, 'flow-pinned', { detail: `pinned by ${done.by} programme${done.by === 1 ? '' : 's'}` });
    if (!done.changed) return refuseRoute(reply, 'not-found');
    return { ok: true };
  });
}
