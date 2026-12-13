// Overlord W2, overlaps and goal conflicts (spec 2026-11-09 §5.5 H23, §5.6 H38; Table 11.1c, row "the overlaps arm"; plan
// docs/superpowers/plans/2026-11-16-overlord-w2/w2-overlaps.md, Task 4, questions 4, 5, 8, 15 and 20). Ring: L4 delivery,
// context Coordination (C5). The overlaps arm's one pass: it GATHERS (the standing pairs, the refused claims' collisions,
// the radar's conflicts with each side's programmes, the claims history), ASKS `overlaps.ts`'s deciders and APPLIES their
// answer through `applyPairMoves`. It decides nothing. Since PR B it asks `goals.conflict` after its moves (Task 6), an ask
// whose answer moves nothing, and then mails a bound Overlord once per standing episode not yet mailed (Task 5, from the
// `server` sender, record-only for the operator); it sends no push and no feed row.
//
// UNREAD IS NEVER "NO PAIR". A read the pass cannot make records nothing it would need (`unread` names the first), warns
// once that pass with its detail, and keeps every lapse that needed it from firing: a failed collisions read, a radar side
// whose bindings failed, or a radar project that was not read sets `overlapSourcesRead` false, so no overlap lapses that
// pass; a failed history read sets `goalHistoryRead` false, so no goal conflict lapses. A fact the moves need that throws
// (a programme's plan end, an open run, a goals stamp) answers `unmeasured`, which moves nothing for that pair.
import type { MarkerState, SessionLanding } from '../../../shared/api.js';
import type { DecisionRowId } from '../../../shared/decisionModel.js';
import type { DesignationRead } from '../../../shared/overlord-designation.js';
import {
  CLAIM_HISTORY_ROWS_MAX, GOAL_CONFLICT_WINDOW_DAYS, OVERLAP_LAPSE_HOURS, PAIR_MAILS_PER_PASS,
} from '../../../shared/programmeFacts.js';
import { OVERLORD_IDENTITY } from '../roleOf.js';
import { gatherDecisions, type DecisionAskDeps } from './decisionModelAsk.js';
import {
  GOALS_ASK_TOKEN_HEX, goalConflictSightings, goalsConflictAsks, overlapSightings, pairMoves,
  type AskRowRead, type CollisionFact, type Fact, type PairMoves, type PairSighting, type ProgrammeGoalsFact,
  type RadarConflictFact, type SideProgrammes,
} from './overlaps.js';
import { pairMailVerdict, pairNoticeBody, pairNoticeSubject, type PairMailHold } from './overlaps.js';
import type { WatcherCoordPort } from './ports.js';
import { SERVER_MAIL_SENDER } from './rundefs.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { tx } from './tx.js';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** The store members the pass reaches, declared by this consumer, so a test can hand a small fake. */
export type OverlapsCoord = Pick<WatcherCoordPort, 'collisionsSince' | 'claimHistory' | 'standingPairs'
  | 'newestEpisodes' | 'applyPairMoves' | 'programmeLive' | 'programmeHasOpenRun' | 'goalsStamp' | 'bindingsOf' | 'goalsFor'
  | 'unmailedPairs' | 'markPairMailedInTx' | 'designationRead' | 'db' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>;
export interface OverlapsPassDeps {
  readonly coord: OverlapsCoord;
  readonly now: () => number;
  /** The radar's map, keyed by session id (`FleetWatcher#currentLandings`). */
  readonly landings: () => ReadonlyMap<string, SessionLanding>;
  /** A session's project from the tick's registry listing (measured evidence only), or null. */
  readonly projectOf: (id: string) => string | null;
  /** The projects whose last radar read failed, or 'listing' when the radar could not list at all (the review's F11 b). */
  readonly radarUnread: () => ReadonlySet<string> | 'listing';
  /** The decision model's one caller's deps (`deps.decisions.ask`), for the `goals.conflict` ask (PR B, Task 6). Absent (a
   *  test, a script): nothing is asked. */
  readonly ask?: DecisionAskDeps;
  /** The tick's `mail-disabled` reading, for the mail step (PR B, Task 5). Absent (a test, a script): the mail step does
   *  not run at all, and the pass answers `mailHeld: 'no-gate'`. */
  readonly mailDisabled?: () => MarkerState;
}
export type OverlapsUnread = 'collisions' | 'history' | 'pairs' | 'sides' | 'radar';
export interface OverlapsPassResult {
  readonly opened: number; readonly refreshed: number; readonly closed: number;
  readonly unattributed: number; readonly unread: OverlapsUnread | null;
  readonly historyCut: boolean; readonly signalCut: boolean;
  /** The `goals.conflict` asks made this pass (PR B, Task 6); 0 while the row reads off. */
  readonly asked: number;
  /** The new-episode mails sent this pass (PR B, Task 5), and why the step sent none when it was held (`no-gate`: no
   *  `mailDisabled` dep); null when it ran. */
  readonly mailed: number;
  readonly mailHeld: PairMailHold | 'no-gate' | null;
}

/** A fact read that throws answers `unmeasured`, never a guessed value. */
const measured = <T>(read: () => T): Fact<T> => { try { return read(); } catch { return 'unmeasured'; } };
/** One claim's side: its run's programme, or `unattributed` with no run (question 5's rule for claims). */
const claimSide = (program: string | null): SideProgrammes =>
  (program === null ? { kind: 'unattributed' } : { kind: 'programmes', slugs: [program] });

/** A radar side's programmes (question 15): its open runs as worker and as coordinator. A failed read is `unread`. */
function sessionSide(coord: OverlapsCoord, id: string): SideProgrammes {
  try {
    const b = coord.bindingsOf(id);
    const w = b.worker();
    const c = b.claimant();
    if (!w.ok || !c.ok) return { kind: 'unread' };
    const slugs = [...new Set([...w.siblings, ...c.siblings].map((r) => r.program))].sort();
    return slugs.length === 0 ? { kind: 'unattributed' } : { kind: 'programmes', slugs };
  } catch {
    return { kind: 'unread' };
  }
}

/**
 * The radar facts (question 15): for each session S and each conflict of its landing, the other side is the ONE session of
 * S's project whose landing names that pull request. None or several leave the conflict out, counted `unattributed`; a
 * session with no measured project too. Each pair of pull requests of one project is taken once.
 */
function radarFacts(deps: OverlapsPassDeps): { facts: RadarConflictFact[]; unattributed: number } {
  const landings = deps.landings();
  const byPr = new Map<string, string[]>(); // `<project>\n<pr>` -> session ids
  for (const [id, l] of landings) {
    const project = deps.projectOf(id);
    if (project === null) continue;
    const k = `${project}\n${l.pr}`;
    byPr.set(k, [...(byPr.get(k) ?? []), id]);
  }
  const sides = new Map<string, SideProgrammes>();
  const sideOf = (id: string): SideProgrammes => {
    const s = sides.get(id) ?? sessionSide(deps.coord, id);
    sides.set(id, s);
    return s;
  };
  const facts: RadarConflictFact[] = [];
  const taken = new Set<string>();
  let unattributed = 0;
  for (const [id, l] of landings) {
    const project = deps.projectOf(id);
    for (const c of l.conflicts) {
      const others = project === null ? [] : byPr.get(`${project}\n${c.pr}`) ?? [];
      if (others.length !== 1) { unattributed += 1; continue; }
      const [prA, prB] = l.pr < c.pr ? [l.pr, c.pr] : [c.pr, l.pr];
      const key = `${project}\n${prA}\n${prB}`;
      if (taken.has(key)) continue;
      taken.add(key);
      const [idA, idB] = l.pr < c.pr ? [id, others[0]!] : [others[0]!, id];
      facts.push({ project: project!, prA, prB, paths: c.paths, pathsCut: c.pathsCut, sideA: sideOf(idA), sideB: sideOf(idB) });
    }
  }
  return { facts, unattributed };
}

/**
 * One pass, in the plan's order: the standing pairs and newest episodes; the collisions of the last `OVERLAP_LAPSE_HOURS`;
 * the radar facts; the claims history of the last `GOAL_CONFLICT_WINDOW_DAYS` days, newest first; the two sighting
 * deciders; the episode moves; and one apply. A thrown apply rejects the pass, and the lane row's warnKey reports it.
 */
export async function overlapsPass(deps: OverlapsPassDeps): Promise<OverlapsPassResult> {
  const { coord } = deps;
  const now = deps.now();
  const standing = coord.standingPairs();
  const newest = coord.newestEpisodes();
  if (!standing.ok || !newest.ok) {
    console.warn(`ccrc-server: overlaps: pairs read failed: ${!standing.ok ? standing.detail : !newest.ok ? newest.detail : ''}`);
    return { opened: 0, refreshed: 0, closed: 0, unattributed: 0, unread: 'pairs', historyCut: false, signalCut: false, asked: 0,
      mailed: 0, mailHeld: deps.mailDisabled === undefined ? 'no-gate' : null };
  }
  const warnings: string[] = [];
  let unread: OverlapsUnread | null = null;
  const unreadAs = (w: OverlapsUnread, detail: string): void => { unread ??= w; warnings.push(`${w} read failed: ${detail}`); };

  const collisions: CollisionFact[] = [];
  const col = coord.collisionsSince(now - OVERLAP_LAPSE_HOURS * HOUR_MS);
  if (!col.ok) unreadAs('collisions', col.detail);
  else {
    for (const r of col.rows) {
      collisions.push({ project: r.project, path: r.path, claimedPath: r.claimedPath, holderClaimId: r.holderClaimId,
        requester: claimSide(r.requesterProgram), holder: claimSide(r.holderProgram), at: r.at });
    }
  }
  const radar = radarFacts(deps);
  const overlaps = overlapSightings(collisions, radar.facts, now);
  if (overlaps.counts.unread > 0) unreadAs('sides', `${overlaps.counts.unread} radar side(s) whose bindings could not be read`);
  const radarUnread = deps.radarUnread();
  if (radarUnread === 'listing' || radarUnread.size > 0) {
    unreadAs('radar', radarUnread === 'listing' ? 'the radar could not list' : `not read: ${[...radarUnread].sort().join(', ')}`);
  }
  const overlapSourcesRead = col.ok && overlaps.counts.unread === 0 && radarUnread !== 'listing' && radarUnread.size === 0;

  let goals: PairSighting[] = [];
  let historyCut = false;
  let signalCut = false;
  let goalUnattributed = 0;
  const history = coord.claimHistory(now - GOAL_CONFLICT_WINDOW_DAYS * DAY_MS, CLAIM_HISTORY_ROWS_MAX);
  if (!history.ok) unreadAs('history', history.detail);
  else {
    historyCut = history.cut;
    if (historyCut) warnings.push(`the claims history is cut at ${CLAIM_HISTORY_ROWS_MAX} rows; the oldest are left out`);
    const g = goalConflictSightings(history.rows, now);
    goals = [...g.sightings];
    goalUnattributed = g.counts.unattributed;
    signalCut = g.cut;
    if (signalCut) warnings.push('the goal-conflict signal stopped at its step bound; some pairs may be missed');
  }

  const moves = pairMoves(standing.rows, [...overlaps.sightings, ...goals], newest.episodes, {
    now,
    live: (slug) => measured(() => coord.programmeLive(slug)),
    hasOpenRun: (slug) => measured(() => coord.programmeHasOpenRun(slug)),
    goalsStamp: (slug) => measured(() => coord.goalsStamp(slug)),
    overlapSourcesRead,
    goalHistoryRead: history.ok,
  });
  for (const w of warnings) console.warn(`ccrc-server: overlaps: ${w}`);
  coord.applyPairMoves(moves, now);
  const asked = deps.ask === undefined ? 0 : await askGoalsConflict(coord, deps.ask, moves.open);
  const mail = sendPairMails(coord, deps.mailDisabled, now);
  return {
    opened: moves.open.length, refreshed: moves.refresh.length, closed: moves.close.length,
    unattributed: overlaps.counts.unattributed + radar.unattributed + goalUnattributed,
    unread, historyCut, signalCut, asked, mailed: mail.mailed, mailHeld: mail.held,
  };
}

/**
 * PR B, Task 5: the mail step, after the moves and the ask. It GATHERS the designation and the unmailed episodes and ASKS
 * `overlaps.ts#pairMailVerdict`; it sends nothing while the verdict holds (counted in the result, not warned each pass). Each
 * mail is its own transaction with the stamp of its row (a throw rolls that mail back alone and the loop goes on). Never
 * `POST /api/mail`, which refuses `toId: 'overlord'`.
 */
function sendPairMails(coord: OverlapsCoord, mailDisabled: (() => MarkerState) | undefined, now: number):
  { mailed: number; held: PairMailHold | 'no-gate' | null } {
  if (mailDisabled === undefined) return { mailed: 0, held: 'no-gate' };
  let designation: DesignationRead;
  try { designation = coord.designationRead(); } catch (e) {
    designation = { kind: 'unmeasured', why: e instanceof Error ? e.message : String(e) };
  }
  let marker: MarkerState;
  try { marker = mailDisabled(); } catch { marker = 'unmeasurable'; }
  const verdict = pairMailVerdict(designation, marker);
  if (!verdict.send) return { mailed: 0, held: verdict.why };
  const read = coord.unmailedPairs(PAIR_MAILS_PER_PASS);
  if (!read.ok) {
    console.warn(`ccrc-server: overlaps: unmailed pairs read failed: ${read.detail}`);
    return { mailed: 0, held: null };
  }
  let mailed = 0;
  for (const row of read.rows) {
    try {
      tx(coord.db, () => {
        insertSystemMailTx(coord, null, { fromId: SERVER_MAIL_SENDER, toId: OVERLORD_IDENTITY, deliverTo: verdict.to, runId: null,
          kind: 'finding', subject: pairNoticeSubject(row), body: pairNoticeBody(row) });
        coord.markPairMailedInTx(row.id, now);
      });
      mailed += 1;
    } catch (e) {
      console.warn(`ccrc-server: overlaps: pair ${row.key}#${row.episode} not mailed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { mailed, held: null };
}

const ASK_ROW: DecisionRowId = 'goals.conflict';

/**
 * PR B, Task 6: `goals.conflict` in shadow, after the moves are applied (so nothing here can hold them back). For each
 * goal-conflict episode this pass opened, while the row reads `shadow` or armed (`overlaps.ts#goalsConflictAsks` decides),
 * one call through the decision model's one caller, which owns the deadline, the records and the hosted rule. Its answer is
 * never read: a pair stands on its code signal whatever the model says (fail open). A rejected call, and an ask that did not
 * come back answered, are warned once a pass, by count. Answers the asks made.
 */
async function askGoalsConflict(coord: OverlapsCoord, ask: DecisionAskDeps, opened: PairMoves['open']): Promise<number> {
  let row: AskRowRead;
  try { row = ask.arming(ASK_ROW).mode; } catch { row = 'unreadable'; }
  const goalsOf = (slug: string): Fact<ProgrammeGoalsFact> =>
    measured(() => { const g = coord.goalsFor(slug); return { inShort: g.inShort, doneWhen: g.doneWhen ?? null }; });
  // The signal's token is the caller's own hash port over the plan's key, cut to a fixed length (review 4287 F1).
  const tokenOf = (key: string, episode: number): string => ask.stateHash(`pair:${key}#${episode}`).slice(0, GOALS_ASK_TOKEN_HEX);
  let plan: ReturnType<typeof goalsConflictAsks>;
  try { plan = goalsConflictAsks(opened, row, goalsOf, tokenOf); } catch {
    // The ask never fails the pass, whose moves are already applied (fail open): a plan that throws asks nothing.
    console.warn(`ccrc-server: overlaps: ${ASK_ROW}: the ask could not be planned; nothing asked, no pair moved`);
    return 0;
  }
  const missed: string[] = [];
  for (const a of plan.asks) {
    try {
      const [check] = await gatherDecisions(ask, {
        rows: [ASK_ROW], fields: new Map([[ASK_ROW, a.fields]]), refs: new Map([[ASK_ROW, a.refs]]),
      });
      if (check !== undefined && check.outcome !== 'answered') missed.push(check.outcome);
    } catch {
      missed.push('rejected');
    }
  }
  if (plan.unmeasured > 0) missed.push(...Array.from({ length: plan.unmeasured }, () => 'unmeasured'));
  if (missed.length > 0) {
    const counts = [...new Set(missed)].sort().map((w) => `${w} ${missed.filter((m) => m === w).length}`).join(', ');
    console.warn(`ccrc-server: overlaps: ${ASK_ROW}: ${missed.length} of ${plan.asks.length + plan.unmeasured} ask(s) not answered (${counts}); no pair moved`);
  }
  return plan.asks.length;
}
