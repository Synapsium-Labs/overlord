// The plan view and the work map's gathered facts for one programme (coordinator unattended work, wave U0; plan 2026-12-12,
// Task U0-2). One reader, which the plan route's read and doors call, and which the unattended-step lane calls from U1.
//
// Ring L3: an adapter, which reads the plan store through its port and the coordination store through the port declared here,
// and decides nothing: `planViewOf` shapes the stored plan, `workMapOf` (`workMap.ts`, L1) decides the map from the facts
// gathered here. Its imports are values of inner rings and types, so its facts alone read L1, and this line is what holds it
// in L3 beside the stores it reads. Context: Coordination (C5).
//
// What moved here from `planRoutes.ts` (L4, it imports fastify), unchanged: `planViewOf` with its module-local helpers (`Sync`,
// `syncOf`, `phaseViewsOf`), which `planRoutes.ts` re-exports for its four callers; the body of the route's `viewOf` closure
// (`readPlanView`); and the body of its `workOf` closure up to the decider's input (`workMapFactsOf`), with every read and
// every refusal word it had.
import type { CheckpointView, EpicView, PhaseView, PlanView, TicketView, WorkUnreadable } from '../../../shared/plan.js';
import { WORK_READ_FAILED } from '../../../shared/plan.js';
import type { BindingRow, PhaseRow, PlanStorePort, StoredPlan } from './planStore.js';
import { landedFactOf, phaseNumbers, type TicketDoneFacts } from './planPolicy.js';
import { evidenceLinksOf } from './planRunFacts.js';
import { withLastMoves } from './runWire.js';
import type { CoordStore } from './store.js';
import { doneEvidenceVerdict, type DoneEvidenceFacts, type EvidenceVerdict, type WorkMapInput } from './workMap.js';

/** The consumer's port: exactly the `CoordStore` members the two bodies read, plus the members of the port `withLastMoves`
 *  itself declares, which `workMapFactsOf` passes the store to. */
export type WorkMapFactsCoordPort = Pick<CoordStore, 'goalsFor' | 'linkingFor' | 'programmeWorkRuns' | 'itemsFor' | 'readLanding' | 'runsById'>
  & Parameters<typeof withLastMoves>[0];

// ── The view ───────────────────────────────────────────────────────────────────────────────────────────────────────────

type Sync = { sync: EpicView['sync']; syncWord: string | null };
const syncOf = (rows: readonly BindingRow[] | undefined): Sync => {
  if (rows === undefined || rows.length === 0) return { sync: 'none', syncWord: null };
  const failed = rows.find((r) => r.state === 'failed');
  if (failed !== undefined) return { sync: 'failed', syncWord: failed.failedWord };
  if (rows.some((r) => r.state === 'pending')) return { sync: 'pending', syncWord: null };
  return { sync: 'bound', syncWord: null };
};

/** The phases as the wire says them, in order: each reference by its object's key, a carry by its target phase's key, and the
 *  number `phaseNumbers` derives. A reference whose object is not in the plan any more is left out. */
function phaseViewsOf(stored: StoredPlan, phases: readonly PhaseRow[]): PhaseView[] {
  const numbers = phaseNumbers(phases.map((p) => ({ key: p.key, dropped: p.droppedWhy !== null })));
  const epicKey = new Map(stored.epics.map((e) => [e.id, e.key]));
  const ticketKey = new Map(stored.epics.flatMap((e) => e.tickets.map((t) => [t.id, t.key] as const)));
  const phaseKey = new Map(phases.map((p) => [p.id, p.key]));
  return phases.map((p) => ({
    key: p.key, number: numbers.get(p.key) ?? null, title: p.title, summary: p.summary, dropped: p.droppedWhy !== null,
    refs: p.refs.flatMap((r) => {
      const key = (r.kind === 'epic' ? epicKey : ticketKey).get(r.refId);
      return key === undefined ? [] : [{
        kind: r.kind, key, carriedTo: r.carriedTo === null ? null : (phaseKey.get(r.carriedTo) ?? null), carriedAt: r.carriedAt,
      }];
    }),
  }));
}

/** One programme's plan as the wire says it (`PlanView`): the stored plan, each object's sync word from its bindings, and its
 *  phases when it declares any (absent otherwise, so a plan with no phases reads exactly as before WM0). */
export function planViewOf(
  stored: StoredPlan, doneWhen: readonly string[], bindings: readonly BindingRow[], teamKeyOf?: (project: string) => string | null,
  phases: readonly PhaseRow[] = [],
): PlanView {
  /** A record whose project has no team key reads `unsynced`: the sync sends nothing for it, its bindings stay untouched. */
  const syncFor = (project: string, rows: readonly BindingRow[] | undefined): Sync =>
    teamKeyOf !== undefined && teamKeyOf(project) === null ? { sync: 'unsynced', syncWord: null } : syncOf(rows);
  const by = new Map<string, BindingRow[]>();
  for (const b of bindings) by.set(`${b.localKind}:${b.localId}`, [...(by.get(`${b.localKind}:${b.localId}`) ?? []), b]);
  const epics: EpicView[] = stored.epics.map((e) => {
    const checkpoints: CheckpointView[] = e.checkpoints.map((c) => ({
      key: c.key, title: c.title, kind: c.kind, state: c.state, proves: c.proves, metAt: c.metAt, evidence: c.evidence, url: null,
      ...syncFor(e.project, by.get(`checkpoint:${c.id}`)),
    }));
    const tickets: TicketView[] = e.tickets.map((t) => ({
      key: t.key, kind: t.kind, title: t.title, project: t.project,
      checkpoint: e.checkpoints.find((c) => c.id === t.checkpointId)?.key ?? null, source: t.source, state: t.state,
      runId: t.runId, identifier: by.get(`ticket:${t.id}`)?.[0]?.identifier ?? null, url: null, ...syncFor(t.project, by.get(`ticket:${t.id}`)),
      ...(typeof t.trackerKey === 'string' ? { trackerKey: t.trackerKey } : {}),
    }));
    return {
      key: e.key, title: e.title, summary: e.summary, project: e.project, waves: e.waves, state: e.state, url: null,
      ...syncFor(e.project, by.get(`epic:${e.id}`)), checkpoints, tickets,
    };
  });
  const live = stored.epics.filter((e) => e.state !== 'dropped');
  return {
    program: stored.program, planned: stored.epics.length > 0, initiatives: [], epics,
    doneWhen: doneWhen.map((text, i) => {
      const proving = live.flatMap((e) => e.checkpoints).filter((c) => c.state !== 'dropped' && c.proves.includes(i));
      return { text, proved: proving.length > 0 && proving.every((c) => c.state === 'met') };
    }),
    ...(phases.length === 0 ? {} : { phases: phaseViewsOf(stored, phases) }),
  };
}

/** One programme's `PlanView`, read from the stores: the body of the plan route's `viewOf`. */
export function readPlanView(plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string): PlanView {
  // Projects P2 (D-9814): each ticket's team as the programme's project keeps it.
  return planViewOf(plan.planOf(slug), coord.goalsFor(slug).doneWhen ?? [], plan.bindingsOf(slug), (p) => coord.linkingFor(p, slug).teamKey,
    plan.phasesOf(slug));
}

/** `coord` with `readLanding` answered once per project for as long as the wrapper lives (D-9758). Each `readLanding` reads
 *  and scores a project's whole landing line in one read transaction; the work map read it once per done ticket, and twice for
 *  a `{ pr }` one (`landedFactOf` and `evidenceLinksOf`), so a programme with many done tickets read the same line dozens of
 *  times, and the unattended lane did that for every programme each stall pass (measured: 46 s of a 132 s CPU profile).
 *  Callers wrap for one synchronous read (a plan read, one stall pass), in which the line cannot move, so one answer per project
 *  is the answer every call would have given. A failed read is kept too: the pass answers it the same way each time. Every
 *  other member is the target's own, bound to it, so a store's private state is untouched. */
export function landingReadOnce<T extends Pick<CoordStore, 'readLanding'>>(coord: T): T {
  const seen = new Map<string, ReturnType<CoordStore['readLanding']>>();
  const readLanding = (project: string): ReturnType<CoordStore['readLanding']> => {
    let r = seen.get(project);
    if (r === undefined) { r = coord.readLanding(project); seen.set(project, r); }
    return r;
  };
  return new Proxy(coord, {
    get(target, key) {
      if (key === 'readLanding') return readLanding;
      const v: unknown = Reflect.get(target, key, target);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

// ── The work map's facts ───────────────────────────────────────────────────────────────────────────────────────────────

export type WorkMapFacts = { ok: true; input: WorkMapInput } | { ok: false; unreadable: WorkUnreadable };

/** The one warning line of a work map that could not be read because something threw: the gathering's own `catch` below and
 *  the plan read's `catch` around the decider (U0's review F1) both print it, so the two say it in one way. */
export const workMapThrewLine = (slug: string, e: unknown): string =>
  `ccrc-server: the work map of ${slug} could not be read (${e instanceof Error ? e.message : String(e)})`;

/** The facts behind the plan read's `work` (programme work map WM2, D-8779; spec §7, D2 and D19): every read behind the map,
 *  gathered here for `workMapOf`, which decides. The plan itself is `view`, read already; `verdicts` is what
 *  `verdictsReadOf(runVerdicts.all())` answers. A read that fails answers its word, and the caller still serves the plan (F15). */
export function workMapFactsOf(
  plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string, view: PlanView, now: number, verdicts: WorkMapInput['verdicts'],
  warn: (line: string) => void,
  /** The programme's work runs, when the caller has read them for this same pass (the unattended lane's one read per programme,
   *  D-9885); absent, read here. A read that throws throws here, as the store's own would. */
  workRuns: () => ReturnType<WorkMapFactsCoordPort['programmeWorkRuns']> = () => coord.programmeWorkRuns(slug),
): WorkMapFacts {
  coord = landingReadOnce(coord);   // D-9758: one landing read per project for this whole read
  try {
    const stored = plan.planOf(slug);
    const read = workRuns();
    if (!read.ok) {
      warn(`ccrc-server: the work map of ${slug} could not read its runs (${read.kind}: ${read.detail})`);
      return { ok: false, unreadable: read.kind };
    }
    const runs = withLastMoves(coord, read.runs, (d) => warn(`ccrc-server: the work map of ${slug} could not read the runs' last moves (${d})`));
    const open = coord.itemsFor(slug, now).open;
    const openIds = new Set(open.map((i) => i.id));
    const checkpointItems = new Map<string, number>();
    for (const e of stored.epics) {
      for (const c of e.checkpoints) if (c.itemId !== null && openIds.has(c.itemId)) checkpointItems.set(`${e.key}/${c.key}`, c.itemId);
    }
    const facts = plan.doneFactsOf(slug);
    const storedEvidence = facts.flatMap((d) => (d.evidence === null ? [] : [{ project: d.project, evidence: d.evidence }]));
    const evidence = new Map<string, EvidenceVerdict>();
    const prLinks = new Map<string, TicketDoneFacts['links']>();
    // Every evidence run in ONE read (D-9884), each answer the one `run(id)` gives: the unattended
    // lane reads every programme's map each pass, and a `run(id)` per done ticket cost about nine statements a ticket.
    const evidenceRuns = coord.runsById(facts.flatMap((d) => (d.evidence !== null && d.evidence !== 'malformed' && 'runId' in d.evidence ? [d.evidence.runId] : [])));
    for (const d of facts) {
      if (d.evidence === null) continue;
      let run: DoneEvidenceFacts['run'] = null;
      let landed: DoneEvidenceFacts['landed'] = null;
      if (d.evidence !== 'malformed' && 'runId' in d.evidence) {
        const r = evidenceRuns.get(d.evidence.runId)!;
        if (!r.ok) {
          warn(`ccrc-server: the work map of ${slug} could not read evidence run ${d.evidence.runId} (${r.kind}: ${r.detail})`);
          return { ok: false, unreadable: r.kind };
        }
        run = r.run === null ? null
          : { program: r.run.program, kind: r.run.kind, state: r.run.state, ticketKey: plan.ticketOfRun(r.run.id)?.key ?? null };
      } else if (d.evidence !== 'malformed') {
        const l = coord.readLanding(d.project);
        landed = l.ok ? landedFactOf(l.facts.entries, d.evidence.pr) : { kind: 'unreadable', detail: l.error };
        // The runs that carried this pull request, each with the ticket it holds, for the fold (review 2795 F2).
        prLinks.set(d.key, evidenceLinksOf(coord, plan, d.evidence, d.project, storedEvidence));
      }
      evidence.set(d.key, doneEvidenceVerdict({ program: slug, ticketKey: d.key, evidence: d.evidence, run, landed }));
    }
    return {
      ok: true,
      input: {
        plan: {
          ...view, declared: stored.planBy !== null, end: plan.planEndOf(slug),
          done: new Map(facts.map((d) => [d.key, { at: d.doneAt, evidence: d.evidence }])),
        },
        runs, verdicts, openItems: open.map((i) => ({ id: i.id, runId: i.runId })), checkpointItems, evidence, prLinks,
        // The hierarchy's close with a reason (its Task 4.3, F10) stores no programme ticket apart from a drop yet
        // (`plan take`'s close drops an Upkeep ticket), so no ticket reads closed until it does (D-8779).
        closed: new Map(),
      },
    };
  } catch (e) {
    warn(workMapThrewLine(slug, e));
    return { ok: false, unreadable: WORK_READ_FAILED };
  }
}
