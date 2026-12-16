// The side panel's tree of projects (programme console C1; design 2026-12-15 §5.0 calls P-d, P-e, P-f, and §5.1): L1, pure.
// One decider, for the desk's side panel and the phone's Fleet screen alike: which projects, in what order, which programmes
// under each, which session heads each programme, which are folded beneath it, and which are the project's other sessions.
//
// A SESSION'S PROJECT (call P-d) is DERIVED here, never stored: the project of the programme the session is bound to (its
// coordinator by the programme's binding, `boundCoordinatorOf`, else by the runs it claims; a worker or reviewer by its bound
// open run, `boundOpenRun`); else the spawn field (P2, not yet on the wire); else the project of the session's repository when
// that repository is in exactly one project; else unassigned.
//
// WHAT IS LISTED (call P-f): every programme that has not ended, with or without live sessions, under its project; a programme
// in no project (call P-e) under "Unassigned", which leads the tree whenever it holds anything. A session is placed ONCE: a
// coordinator under the programme it is bound to, with the other programmes whose runs it claims named beside it ("also runs").
// A repository never heads a group: it is a session row's "where it works", and a project's source count.
//
// THE ORDER is the one ranking's (`programmeRank.ts`): programmes by `rankProgrammes`, projects by `rankProducts`.
import type { FleetSession, ProgrammeRow, RunSummary } from '../../../shared/api';
import type { ItemView } from '../../../shared/ledgers';
import { isEnded } from '../../../shared/programmeLifecycle';
import type { ProductProgrammeWire, ProductWire } from '../../../shared/products';
import { boundOpenRun, claimedRunsOf, isRunClosed } from '../fleet/runWords';
import { boundCoordinatorOf } from '../screens/programmeLifecycleWords';
import { programmeBlocks } from './ledgerWords';
import { rankProducts, rankProgrammes } from './programmeRank';

/** The Unassigned group's key (a product's is `product:<id>`). */
export const UNASSIGNED_KEY = 'unassigned';

export interface TreeProgramme {
  readonly slug: string;
  readonly title: string;
  /** The programme's stored state (`programs.state`), as the products read lists it. */
  readonly state: string;
  readonly ended: boolean;
  readonly lastMoveAt: number | null;
  /** Whether one of its open items blocks (`programmeBlocks`). */
  readonly blocking: boolean;
  /** Items and questions waiting on the operator (`programmeWaitingCount`), or null before the frames have landed. */
  readonly waiting: number | null;
  /** Its open runs, as the runs frame holds them. */
  readonly openRuns: number;
  /** The session at its head, or null when no session of the fleet coordinates it. */
  readonly coordinator: FleetSession | null;
  /** The other programmes whose open runs the coordinator claims, by slug ("also runs …"). */
  readonly alsoRuns: readonly string[];
  /** Its workers and reviewers: sessions whose bound open run is this programme's, folded beneath the coordinator. */
  readonly workers: readonly FleetSession[];
}

export interface TreeProject {
  /** `product:<id>`, or `UNASSIGNED_KEY`. */
  readonly key: string;
  /** The project, or null for the Unassigned group. */
  readonly product: ProductWire | null;
  readonly name: string;
  readonly programmes: readonly TreeProgramme[];
  /** The project's sessions in no programme (ad-hoc), last under it. */
  readonly others: readonly FleetSession[];
  /** Whether one of its programmes blocks. */
  readonly blocking: boolean;
  /** The sum of its programmes' waiting counts, or null while any of them is unknown. */
  readonly waiting: number | null;
}

export interface TreeFacts {
  readonly products: readonly ProductWire[];
  readonly unassigned: readonly ProductProgrammeWire[];
  /** `GET /api/programmes`' rows (the binding, the last move), or null before that read answers. */
  readonly rows: readonly ProgrammeRow[] | null;
  readonly sessions: readonly FleetSession[];
  readonly runs: readonly RunSummary[];
  /** The waiting frame's items (any programme's), for the blocking rule and the ranking. */
  readonly items: readonly ItemView[];
  /** The portfolio's slugs in the operator's order (`portfolioOrderOf`). */
  readonly portfolioOrder: readonly string[];
  /** One programme's waiting count (`programmeWaitingCount`), or null before the frames have landed. */
  readonly waitingOf: (slug: string) => number | null;
}

const productKey = (id: number): string => `product:${id}`;

/** The tree (the rules above). Projects with nothing to list (no programme that has not ended, and no session) are kept: the
 *  operator's projects are listed whether or not anything runs in them. */
export function projectTree(f: TreeFacts): TreeProject[] {
  const rowOf = new Map((f.rows ?? []).map((r) => [r.slug, r] as const));
  const fleet = new Map(f.sessions.map((s) => [s.id, s] as const));
  // Every listed programme, with the group it sits in.
  const listed = new Map<string, { wire: ProductProgrammeWire; group: string }>();
  for (const p of f.products) for (const g of p.programmes) if (!isEnded(g.state)) listed.set(g.slug, { wire: g, group: productKey(p.id) });
  for (const g of f.unassigned) if (!isEnded(g.state) && !listed.has(g.slug)) listed.set(g.slug, { wire: g, group: UNASSIGNED_KEY });

  // The repositories in exactly one project, each with that project's key (call P-d's third rule).
  const homes = new Map<string, string[]>();
  for (const p of f.products) for (const r of p.repositories) homes.set(r, [...(homes.get(r) ?? []), productKey(p.id)]);

  const placed = new Set<string>();
  // Coordinators first: the programme's binding, else the claimant of its open runs, while that session is in the fleet.
  const coordinatorOf = new Map<string, FleetSession>();
  for (const slug of listed.keys()) {
    const bound = boundCoordinatorOf(rowOf.get(slug));
    const s = bound === null ? undefined : fleet.get(bound);
    if (s !== undefined && !placed.has(s.id)) { coordinatorOf.set(slug, s); placed.add(s.id); }
  }
  for (const slug of listed.keys()) {
    if (coordinatorOf.has(slug)) continue;
    const claimant = f.runs.find((r) => r.program === slug && !isRunClosed(r) && r.claimedBy !== null)?.claimedBy ?? null;
    const s = claimant === null ? undefined : fleet.get(claimant);
    if (s !== undefined && !placed.has(s.id)) { coordinatorOf.set(slug, s); placed.add(s.id); }
  }
  // Workers and reviewers: a session whose bound open run is a listed programme's.
  const workersOf = new Map<string, FleetSession[]>();
  for (const s of f.sessions) {
    if (placed.has(s.id)) continue;
    const run = boundOpenRun(f.runs, s);
    if (run === null || !listed.has(run.program)) continue;
    workersOf.set(run.program, [...(workersOf.get(run.program) ?? []), s]);
    placed.add(s.id);
  }
  // Every other session: its repository's project when there is exactly one, else unassigned.
  const othersOf = new Map<string, FleetSession[]>();
  for (const s of f.sessions) {
    if (placed.has(s.id)) continue;
    const home = homes.get(s.project);
    const group = home !== undefined && home.length === 1 ? home[0]! : UNASSIGNED_KEY;
    othersOf.set(group, [...(othersOf.get(group) ?? []), s]);
  }

  const programme = (slug: string, wire: ProductProgrammeWire): TreeProgramme => {
    const lead = coordinatorOf.get(slug) ?? null;
    const alsoRuns = lead === null ? [] : [...new Set(claimedRunsOf(f.runs, lead.id).map((r) => r.program))].filter((p) => p !== slug);
    return {
      slug, title: wire.title === '' ? slug : wire.title, state: wire.state, ended: isEnded(wire.state),
      lastMoveAt: rowOf.get(slug)?.lastMoveAt ?? null, blocking: programmeBlocks(slug, f.items), waiting: f.waitingOf(slug),
      openRuns: f.runs.filter((r) => r.program === slug && !isRunClosed(r)).length,
      coordinator: lead, alsoRuns, workers: workersOf.get(slug) ?? [],
    };
  };
  const groupOf = (key: string, product: ProductWire | null, name: string): TreeProject => {
    const mine = [...listed].filter(([, v]) => v.group === key).map(([slug, v]) => programme(slug, v.wire));
    const programmes = rankProgrammes({ rows: mine, portfolioOrder: f.portfolioOrder, items: f.items });
    const counts = programmes.map((p) => p.waiting);
    return {
      key, product, name, programmes, others: othersOf.get(key) ?? [],
      blocking: programmes.some((p) => p.blocking),
      waiting: counts.some((c) => c === null) ? null : counts.reduce<number>((a, c) => a + (c ?? 0), 0),
    };
  };

  const ranked = rankProgrammes({
    rows: [...listed].map(([slug, v]) => ({ slug, title: v.wire.title, ended: false, lastMoveAt: rowOf.get(slug)?.lastMoveAt ?? null })),
    portfolioOrder: f.portfolioOrder, items: f.items,
  });
  const projects = rankProducts(f.products, ranked).map((p) => groupOf(productKey(p.id), p, p.name));
  const unassigned = groupOf(UNASSIGNED_KEY, null, 'Unassigned');
  return unassigned.programmes.length > 0 || unassigned.others.length > 0 ? [unassigned, ...projects] : projects;
}

/** Every session the tree draws, in its order: the depth-first walk the palette's `]` and `[` could follow. */
export function treeSessions(tree: readonly TreeProject[]): FleetSession[] {
  return tree.flatMap((g) => [
    ...g.programmes.flatMap((p) => [...(p.coordinator === null ? [] : [p.coordinator]), ...p.workers]),
    ...g.others,
  ]);
}
