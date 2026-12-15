// A coordinator reports a flow outcome (Flows wave 3b, plan `2026-11-20-flows-w3b.md`; spec §5's outcome door; Kit wave 15,
// plan `2026-12-03-kit-flows-engine-live.md` B3, the engine's entry). L4 delivery, context Coordination (C5): it parses,
// reads, asks, writes and answers; the verdicts are `outcome.ts`'s and `entry.ts`'s (L1), the SQL `flowsStore.ts`'s,
// ownership `claimsProgramme`'s. A lane source of its own for `box-token-census.test.ts`, registered from
// `registerCoordRoutes`, which hands in its `requireMailToken`, `requireAttribution` and each role's kickoff prefix.
//
// THE ORDER (the call record's, `coord/coordCallsRoute.ts`): not configured; the box token, before any await; the slug;
// `byId`/`byUuid`; attribution; ownership (a throw is 503 `run-unreadable`, else 403 `not-your-programme`); the pin and
// its version (a store that cannot be read is 503 `unavailable`, apart from a version that is absent or unparseable, a 409
// from the verdict); for a PR-state gate, the report screened as the verdict would (`refusedBeforePrRead`: a refused report
// reads no PR), then the one PR read; the verdict; the `flows-engine` row and, only when it is Live and the next block is one the engine
// enters, the programme's run facts (unreadable: 503 `unavailable`); the entry (a live send with no `key`: 400, nothing
// written); the ONE write, the row and any mail in one transaction (a throw is 503 `unavailable`; a key naming another
// report is 409 `conflict`); the answer. A refusal at any step writes nothing.
//
// SHADOW OR LIVE, BY THE ROW (Decision 1): in Shadow the answer names the block the flow leads to and what the engine would
// do there, and nothing is sent. Live, an instruction or skill block is entered: its prompt is mailed, once, to the session
// its role names, and the answer's `entered` says so (`sent <role> <session> mail <id>`), or why it was held. A protocol step
// or a gate stays an observation either way, and no run is written, with two gates the door itself acts on (Kit wave 16): a
// report into a PR-state gate is accepted only when the server's own PR read (`prOf`, one call, Shadow or Live) matches it,
// and Live, a report into an approval gate raises the operator's item with the row in one transaction. A repeat of a keyed report answers the first row
// (`repeat: true`) and sends nothing (Decision 3).
//
// Only the programme's bound coordinator reports, this incarnation by its uuid (one per programme, D-8985; a worker's outcome
// reaches its coordinator as today, by mail). An `attested` gate's outcome carries its evidence (wave 4a, plan
// `2026-11-20-flows-w4a.md`): recorded with the row, never echoed in the answer or a refusal's detail.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { LEDGER_ROUTE_REFUSALS } from '../../../shared/refusal.js';
import { shapeProgramSlug } from '../../../shared/api.js';
import type { FlowDoc, FlowParse, PrGateRead } from '../../../shared/flows.js';
import type { RaiseItemInput } from '../coord/ledgersStore.js';
import type { BoundOf } from '../coord/pushOutboxStore.js';
import { currentWorkRun } from './position.js';
import type { CoordStore } from '../coord/store.js';
import { decideEntry, entryWriteOf } from './entry.js';
import { readEngine } from './engineRead.js';
import { decideOutcome, refusedBeforePrRead } from './outcome.js';

/** The store as this door sees it (review 4899 F3): the reads it makes and its one write, and nothing else, so no run writer
 *  of `CoordStore` (`advance`, `closeRun`, …) is reachable from here, by the compiler. Declared by its consumer, this door;
 *  `CoordStore` satisfies it. */
export type FlowOutcomeStore = Pick<CoordStore, 'claimsProgramme' | 'readProgrammeFlowPin' | 'readFlowVersion' | 'laneArmSetting'
  | 'flowEntryFacts' | 'recordFlowEntry'>;

export interface FlowOutcomeRouteDeps {
  coord: FlowOutcomeStore | undefined;
  requireMailToken: (req: FastifyRequest, reply: FastifyReply, route: string) => boolean;
  requireAttribution: (reply: FastifyReply, whoId: string, whoUuid: string, uuidField: 'byUuid') => Promise<boolean>;
  now: () => number;
  /** Each role's kickoff prefix (`coord/dispatch.ts#kickoffPrefixFor`), handed in: nothing under `flows/` imports a run writer. */
  prefixFor: (kind: 'work' | 'review') => string;
  /** The server's own reading of a session's PR (Decision 1), handed in: async because the registry read is. It makes no exec
   *  and no `gh` call; `routes.ts` builds it from the registry row and the watcher's PR sweep. Asked at most once a report. */
  prOf: (sessionId: string) => Promise<PrGateRead>;
  /** The push outbox's bound write for a raised approval item (R6), as the coordinator's raise reaches the operator; absent in a
   *  composition with no outbox, where the item is raised and no push is armed. */
  itemBound?: (item: RaiseItemInput) => BoundOf;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function registerFlowOutcomeRoute(app: FastifyInstance, deps: FlowOutcomeRouteDeps): void {
  const bad = (reply: FastifyReply, detail: string) => refuseRoute(reply, 'bad-request', { detail });
  app.post('/api/coord/programmes/:slug/flow-outcome', async (req, reply) => {
    const coord = deps.coord;
    if (!deps.requireMailToken(req, reply, 'POST /api/coord/programmes/:slug/flow-outcome')) return;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const slug = (req.params as { slug: string }).slug;
    // The programme grammar (`shapeProgramSlug`, its one owner, which opens runs), not a secret slot's narrower one; untrimmed,
    // because a name with spaces around it is not the name.
    const shaped = shapeProgramSlug(slug);
    if (!shaped.ok) return bad(reply, shaped.detail);
    if (shaped.slug !== slug) return bad(reply, 'program must not have spaces around it');
    const body = req.body;
    const byId = isObject(body) ? body['byId'] : undefined;
    const byUuid = isObject(body) ? body['byUuid'] : undefined;
    if (typeof byId !== 'string' || byId === '' || typeof byUuid !== 'string' || byUuid === '') {
      return bad(reply, 'byId and byUuid are required strings');
    }
    if (!(await deps.requireAttribution(reply, byId, byUuid, 'byUuid'))) return;
    // Ownership is asked twice when the report awaits the PR read (final review I3): once here, once after the await.
    const ownership = (): FastifyReply | null => {
      try {
        if (!coord.claimsProgramme(byId, slug, byUuid)) {
          return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notYourProgramme, { detail: `${byId} is not the coordinator of programme ${slug}` });
        }
      } catch (err) {
        return refuseRoute(reply, 'run-unreadable', { detail: err instanceof Error ? err.message : String(err) });
      }
      return null;
    };
    const notOwner = ownership();
    if (notOwner !== null) return notOwner;
    // A database that cannot be read is `unavailable` (503), never folded into "the pinned version cannot be read" (409): the
    // first is the store's failure, the second the programme's state, and a caller retries one and not the other.
    let pin: ReturnType<FlowOutcomeStore['readProgrammeFlowPin']>;
    try { pin = coord.readProgrammeFlowPin(slug); } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
    }
    const read = pin === null ? null : coord.readFlowVersion(pin.flowId, pin.version);
    if (read !== null && !read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    const doc = read !== null && read.value !== null ? read.value.doc : null;
    // A report into a PR-state gate (Kit wave 16, Decision 1) needs the server's own PR read: the facts for the programme's
    // current work run, then its session's PR once through `prOf` (a run with no session is `no-run`, never asked), Shadow or
    // Live alike. The facts are read before the PR read's await; the live entry below reads them again after it (`readEngine`),
    // so a move during the await is seen.
    let pr: PrGateRead | undefined;
    let prRunId: number | undefined;
    const reported = isObject(body) ? body['block'] : undefined;
    if (doc !== null && doc.ok && typeof reported === 'string'
      && doc.doc.blocks.some((b) => b.id === reported && b.kind === 'gate' && b.gate?.kind === 'pr-state')) {
      // A report the verdict would refuse anyway (a bad key, an unknown outcome, an outcome with no edge) reads no PR (review 6019 A1).
      const early = refusedBeforePrRead(doc, pin !== null, body);
      if (early !== null) return refuseRoute(reply, early.refusal, { detail: early.detail });
      const read = coord.flowEntryFacts(slug);
      if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
      if (read.value === null) return refuseRoute(reply, 'conflict', { detail: `programme ${slug} cannot be found` });
      const facts = read.value;
      const run = currentWorkRun(facts.works);
      const sessionId = run === null ? null : facts.works.find((w) => w.id === run.id)?.sessionId ?? null;
      if (sessionId === null) pr = { kind: 'no-run' };
      else {
        prRunId = run?.id;
        // A throw is the read failing, never a 500: it answers `unavailable` like an unreadable registry.
        try { pr = await deps.prOf(sessionId); } catch (err) {
          pr = { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
        }
      }
      // What was checked before the await may be stale after it (final review I3; in remote mode the read crosses the agent
      // link): ownership and the pin are asked again, and the entry below reads the facts again, with no await between that
      // read and the write.
      const lost = ownership();
      if (lost !== null) return lost;
      let pinNow: ReturnType<FlowOutcomeStore['readProgrammeFlowPin']>;
      try { pinNow = coord.readProgrammeFlowPin(slug); } catch (err) {
        return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
      }
      if (pinNow?.flowId !== pin?.flowId || pinNow?.version !== pin?.version) {
        return refuseRoute(reply, 'conflict', { detail: `the flow pin of programme ${slug} changed while its PR was read: report again` });
      }
    }
    const v = decideOutcome(doc, pin !== null, body, { 'programme.slug': slug }, pr, prRunId);
    if (!v.ok) return refuseRoute(reply, v.refusal, { detail: v.detail });
    // `pin!` and the parsed doc: `decideOutcome` refuses an unpinned programme and an unreadable version before any ok verdict.
    const flow: FlowDoc = (doc as Extract<FlowParse, { ok: true }>).doc;
    // The engine's state, read by the one reader both doors share (`engineRead.ts`), the facts read now and never before the await.
    const eng = readEngine(coord, flow, v.next, slug);
    if (!eng.ok) return refuseRoute(reply, eng.refusal, { detail: eng.detail });
    const decided = decideEntry({ doc: flow, next: v.next, flowId: pin!.flowId, version: pin!.version, engine: eng.engine, reporter: byId,
      slug, hasKey: v.key !== null, prefixes: { worker: deps.prefixFor('work'), reviewer: deps.prefixFor('review') } });
    if ('refuse' in decided) return refuseRoute(reply, 'bad-request', { detail: decided.detail });
    // The raise (Kit wave 16, Decision 2): the item and the row in one transaction; the push outbox's reach rides it when the
    // composition has one (`itemBound`).
    const input = entryWriteOf(decided);
    let w: ReturnType<FlowOutcomeStore['recordFlowEntry']>;
    try {
      w = coord.recordFlowEntry({ program: slug, flowId: pin!.flowId, version: pin!.version, blockId: v.blockId,
        outcome: v.outcome, nextBlock: v.next, wouldSend: v.wouldSend, byId, at: deps.now(), evidence: v.evidence,
        clientKey: v.key }, input, input.kind === 'raise' ? deps.itemBound?.(input.item) : undefined);
    } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
    }
    if (w.kind === 'conflict') return refuseRoute(reply, 'conflict', { detail: w.detail });
    if (w.kind === 'repeat') return { ok: true, id: w.id, next: w.next, wouldSend: w.wouldSend, entered: w.entered, repeat: true };
    return { ok: true, id: w.id, next: v.next, wouldSend: v.wouldSend, entered: w.entered };
  });
}
