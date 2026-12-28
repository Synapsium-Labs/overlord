// L4 delivery, context Coordination: `POST /api/programmes/:slug/coordinator/start {why}`, the console's Resume and Start
// coordinator. One act: a live coordinator is kept, else a workspace is started in the programme's home project; that session
// is bound, a paused programme becomes active, and the session is briefed. The binding, the state and the mail are ONE
// transaction (`reclaimProgrammeTo`'s `onMoved`), so a start that fails leaves the programme as it was.
//
// `coordinatorStartPolicy.ts` (L1) decides; the binding moves through the reclaim ladder, the state through `decideInTx`, the
// workspace through the console's own create (`mint`). It is the operator's part of the lifecycle's W4 pick (spec 2026-11-24
// §5): the reservation is in memory, because the start is awaited here and a restart ends it with its request.
import type { FastifyReply } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { PROGRAM_KICKOFF_SUBJECT } from '../../../shared/api.js';
import { coordinatorLineOf, type CoordinatorStartAnswer } from '../../../shared/programmeLifecycle.js';
import { edgeDecision } from './programmeEdgePolicy.js';
import type { ProgrammeActor } from './programmeLifecycleStore.js';
import { measureClaimant, reclaimProgrammeTo, type ReclaimOutcome, type ReclaimRunDeps } from './reclaim.js';
import { insertSystemMailTx } from './rundefsTx.js';
import type { ProgrammeDoorPorts } from './programmeLifecycleRoutes.js';
import type { CoordStore } from './store.js';
import {
  coordinatorStartBrief, coordinatorStartDecision, coordinatorWorkspaceNames, type CoordinatorStartDecision, type Holder,
} from './coordinatorStartPolicy.js';

/** The console's named workspace create, as the start asks it. `taken` is a name already in use, which the start answers by
 *  trying the next; `failed` carries the box's own words. */
export type MintCoordinatorWorkspace = (ask: {
  readonly project: string; readonly name: string; readonly title: string; readonly product: number | null; readonly actor: string;
}) => Promise<{ readonly kind: 'started'; readonly id: string } | { readonly kind: 'taken' } | { readonly kind: 'failed'; readonly detail: string }>;

export interface CoordinatorStartDeps {
  readonly coord: CoordStore;
  readonly ports: ProgrammeDoorPorts;
  readonly mint: MintCoordinatorWorkspace;
  readonly now: () => number;
  readonly changed: () => void;
  readonly sendReclaimRefusal: (reply: FastifyReply, r: Extract<ReclaimOutcome, { ok: false }> | { ok: false; kind: 'unknown-programme' }) => FastifyReply;
}

/** The programmes a start is in flight for: a second press is refused, never a second session. */
export type StartsInFlight = Set<string>;

async function holderOf(deps: CoordinatorStartDeps, session: string): Promise<{ holder: Holder; reading: Awaited<ReturnType<ProgrammeDoorPorts['readingOf']>> }> {
  const reclaim: ReclaimRunDeps = { ...deps.ports.reclaim, coord: deps.coord };
  const [reading, verdict] = await Promise.all([deps.ports.readingOf(session), measureClaimant(reclaim, session, Date.now())]);
  const archived = reading.kind === 'present' && reading.archived;
  const state = archived || verdict.state === 'dead' ? 'gone' : verdict.state === 'alive' ? 'alive' : 'unmeasured';
  return { holder: { session, state }, reading };
}

/** The programme's row and who coordinates it, measured now. */
async function decide(deps: CoordinatorStartDeps, slug: string): Promise<{ decision: CoordinatorStartDecision; bound: string | null } | null> {
  const row = deps.coord.programmeLifecycleRow(slug);
  if (row === null) return null;
  const bound = row.coordinator === null ? null : await holderOf(deps, row.coordinator);
  const others = deps.coord.programmeOpenClaimants(slug).filter((s) => s !== row.coordinator);
  const claimants = (await Promise.all(others.map((s) => holderOf(deps, s)))).map((h) => h.holder);
  return {
    bound: row.coordinator,
    decision: coordinatorStartDecision({
      stored: row.state, placeholder: row.placeholder, claimants,
      bound: bound === null ? null : { ...bound.holder,
        current: coordinatorLineOf({ session: row.coordinator, uuid: row.coordinatorUuid }, bound.reading) !== 'no-coordinator' },
    }),
  };
}

export async function startCoordinator(
  deps: CoordinatorStartDeps, inFlight: StartsInFlight, reply: FastifyReply, ask: { slug: string; why: string; actor: ProgrammeActor; device: string },
): Promise<FastifyReply> {
  const { coord, ports } = deps;
  const { slug, why, actor } = ask;
  if (inFlight.has(slug)) return refuseRoute(reply, 'coordinator-starting', { detail: `a coordinator for ${slug} is already being started` });
  inFlight.add(slug);
  try {
    const first = await ports.serial(() => decide(deps, slug));
    if (first === null) return refuseRoute(reply, 'unknown-programme', { detail: `no programme ${slug}` });
    if (!first.decision.ok) return refuseStart(reply, first.decision);
    let heir: string;
    const { kind } = first.decision;
    const started = kind === 'start';
    if (first.decision.kind === 'keep') heir = first.decision.session;
    else {
      const facts = coord.programmeStartFacts(slug);
      if (facts.homeProject === null) return refuseRoute(reply, 'no-home-project', { detail: `programme ${slug} names no project to start a session in` });
      // Outside the serialiser: a workspace takes seconds to make, and no other coordination act waits for it.
      const minted = await mintFirstFree(deps.mint, coordinatorWorkspaceNames(slug),
        { project: facts.homeProject, title: facts.title, product: coord.productOfProgramme(slug), actor: ask.device });
      if (minted.kind !== 'started') return refuseRoute(reply, 'workspace-not-started', { detail: minted.detail });
      heir = minted.id;
    }
    return await ports.serial(async () => {
      // The box may have taken a minute: whoever coordinates it now is measured again. The minted session is named in a refusal,
      // because it is running and the operator can hand the programme to it.
      const again = await decide(deps, slug);
      const left = started ? { session: heir } : {};
      if (again === null) return refuseRoute(reply, 'unknown-programme', { ...left, detail: `no programme ${slug}` });
      if (!again.decision.ok) return refuseStart(reply, again.decision, left);
      if (again.decision.kind !== kind || (again.decision.kind === 'keep' && again.decision.session !== heir)) {
        return refuseRoute(reply, 'programme-has-coordinator', { ...left, detail: `the coordinator of ${slug} changed while this ran` });
      }
      let resumed = false;
      const from = again.bound;
      const r = await reclaimProgrammeTo({ ...ports.reclaim, coord }, slug, from, heir, {
        // `decide` measured the bound session gone (or it is the heir), an archived one included, which the ladder would call alive.
        ...(from === null ? {} : { displacing: from }), rebindIncarnation: true, actor, why,
        onMoved: () => {
          const row = coord.programmeLifecycleRow(slug);
          if (row === null || row.coordinator !== heir) throw new Error(`coordinator start: ${slug} was not bound to ${heir}`);
          if (row.state === 'paused') {
            const d = edgeDecision({ stored: row.state, placeholder: row.placeholder, openRuns: 0 }, { edge: 'resume' });
            if (!d.ok || d.kind !== 'decide') throw new Error(`coordinator start: ${slug} cannot be resumed`);
            const res = coord.decideProgrammeInTx({ slug, to: d.to, edge: d.event, actor, why }, deps.now());
            if (!res.ok) throw new Error(`coordinator start: ${slug} cannot be resumed (${res.kind})`);
            resumed = true;
          }
          const facts = coord.programmeStartFacts(slug);
          insertSystemMailTx(coord, null, { fromId: 'operator', toId: heir, runId: null, kind: 'status', subject: PROGRAM_KICKOFF_SUBJECT,
            body: coordinatorStartBrief({ slug, title: facts.title, why, openRuns: coord.programmeOpenRunIds(slug), lastWave: facts.lastWave, plan: facts.plan }) });
        },
      });
      if (!r.ok) return started ? refuseRoute(reply, 'workspace-not-started', { ...left, detail: `${heir} started, but it was not made the coordinator (${r.kind})` })
        : deps.sendReclaimRefusal(reply, r);
      deps.changed();
      const answer: CoordinatorStartAnswer = { ok: true, slug, session: heir, started, resumed };
      return reply.code(200).send(answer);
    });
  } finally {
    inFlight.delete(slug);
  }
}

const refuseStart = (reply: FastifyReply, d: Extract<CoordinatorStartDecision, { ok: false }>, extra: { session?: string } = {}): FastifyReply =>
  refuseRoute(reply, d.why, { ...extra, detail: d.detail, ...(d.by === undefined ? {} : { by: d.by }) });

async function mintFirstFree(mint: MintCoordinatorWorkspace, names: readonly string[], ask: Omit<Parameters<MintCoordinatorWorkspace>[0], 'name'>):
  Promise<{ kind: 'started'; id: string } | { kind: 'failed'; detail: string }> {
  for (const name of names) {
    const r = await mint({ ...ask, name });
    if (r.kind !== 'taken') return r;
  }
  return { kind: 'failed', detail: `every name from ${names[0]} to ${names.at(-1)} is in use` };
}
