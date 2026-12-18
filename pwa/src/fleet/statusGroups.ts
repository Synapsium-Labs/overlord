// The status grouping and the needs-you reason, as a pure model (D-5473).
//
// Instrument's status-grouped table (S10) and the reason tags on Needs-you
// rows (W3's U1) both read this file; neither computes a group, a count or a
// reason itself. Nothing here renders.
//
// THE BUCKET IS THE SERVER'S. Every group is a straight read of `s.bucket`,
// which `shared/api.ts`'s `sessionBucket` decides once, server-side. This model
// never re-derives it from `dialogPending`, `hookState` or `status`: a killed
// session can still carry `dialogPending`, and the ladder files it under
// `dead` (FleetScreen's own comment says the same), so a client-side
// derivation would put a corpse in Needs you.
//
// STEP 0, THE FIELD MAP for `needsReason` (D-5497). Each reason, the
// `FleetSession` field that carries it, and the server code that sets it:
//
//   fault    `substrate`, read through `substrateFault` (shared/api.ts).
//            ccd's `cmd_supervise` writes `$REG/<id>.substrate` while tmux
//            answers neither live nor gone; `server/src/fleet.ts`'s
//            `assembleFleet` carries it onto the wire (epoch ms, the reason
//            verbatim; `at: 0` for a marker it could see and not read).
//   ask      `ask` in state `held` (or `answering`, which the server folds onto
//            held), read through `sessionAsk`. `fleet.ts` folds the newest
//            `asks` row (`CoordStore`) for the session; those rows are minted
//            for questions only today (`fleetWithCoordinator` answers
//            `kind: 'question'` for every one), so a held row proves the open
//            dialog is a question. `answered` does not: it explains a ruling
//            already made, not the dialog that is open now.
//   allow    NO FIELD. A permission prompt reaches the wire only as
//            `dialogPending`, `hookState: 'waiting'` and an `askSummary`
//            string; the hook's ask envelope (questions or approval) and the
//            live file's `waitingFor` word stay on the server. Parsing
//            `askSummary` (an approval reads `tool: summary`) would be a
//            guess, since a question's header can carry a colon too.
//            `withCoordinator.kind` does name an approval, but only on a held
//            row, which the ladder files under `working`, never Needs you.
//   sign-in  NO FIELD. Nothing on `FleetSession` says a session is blocked on
//            its account's sign-in.
//
// So `allow` and `sign-in` are in the answer's type, for the tags W3 renders,
// and this model answers neither until the server carries a field for them.
// A session the fields cannot place answers `null`, never a guessed reason.
//
// THE STATUS VIEW (Task G3, D-7333; programme-boxes spec §2.7). `statusView` is the groups Instrument's Status view
// draws, given the fleet's tree: a coordinator's open work is its programme's box (G2's `programmeBoxes`, over each
// card the tree built), and a child never draws as a row of its own. A box's members are its children on its own card
// and its far workers on others (a card's `elsewhere` row whose claimant is a box): hidden, and drawn in the box's tray
// only while they ask the operator (`operatorAsk`) or the operator has one open (G3's Step 0 ruling). A worker whose claimant is a
// box nowhere (the coordinator gone, or in a fold) stays a row of its own, so nothing is lost (the same ruling); so does every
// row the tree does not draw (Released, Archived). So does a worker whose claimant is measured dead, though that claimant's
// box still draws while its runs are open (G3's fix-round 2 ruling): the orphan marker's own presence word
// (`coordinatorPresence`, through the same lookup), so 'hibernated' (mail wakes it) and an unmeasured presence are not gone. The groups: Needs you (the boxes that need the operator, then the
// rows in no programme that do), Programmes (the other boxes, in `boxOrder`), then `groupByStatus` over the rows in no
// programme. Every group counts what it draws: a box counts one, and a hidden child counts nowhere.
import { BUCKET_ORDER, sessionAsk, substrateFault, type FleetSession, type SessionBucket } from '../../../shared/api';
import { isUnseen, type Acks } from '../lib/seen';
import type { FleetTreeGroup } from './fleetTree';
import type { FleetRow } from './nestFleet';
import { programmeOrder, type BoxState, type ProgHue, type ProgrammeBoxView, type Tray } from './programmeBoxes';
import { fleetBoxes, NO_CLOCK, type BoxClock, type PanelProgramme } from './programmePanel';
import { operatorAsk } from './rollup';
import { sortFleet } from './sortFleet';

/** Why a Needs-you session needs you. `null` is "no field says", never a fifth reason. */
export type NeedsReason = 'ask' | 'allow' | 'fault' | 'sign-in';

/** The table's headings and which groups fold. A `Record`, so a new `SessionBucket` member is a compile error here,
 *  never a silently missing group. The order is not here: it is `shared/api.ts#BUCKET_ORDER`, the one order (D-7188). */
export const STATUS_GROUPS: Record<SessionBucket, { readonly label: string; readonly folds: boolean }> = {
  attention: { label: 'Needs you', folds: false },
  done: { label: 'Done', folds: false },
  working: { label: 'Working', folds: false },
  idle: { label: 'Idle', folds: true },
  cleanup: { label: 'Cleanup', folds: true },
  archived: { label: 'Archived', folds: true },
  dead: { label: 'Exited', folds: true },
};

/** The Status view's one group that is not a bucket (Task G3): the programme boxes that do not need the operator, just
 *  after Needs you. Open, like the groups the operator reads first. */
export const PROGRAMMES_GROUP = { label: 'Programmes', folds: false } as const;

export interface StatusGroup {
  bucket: SessionBucket;
  label: string;
  /** In `sortFleet`'s order. */
  sessions: FleetSession[];
  /** Counted with `isUnseen`, the reader `BucketBar` and `groupFleet` use: its
   *  BADGED precondition means an Idle, Working, Archived or Exited row never counts. */
  unseen: number;
  /** Folded by default (Idle, Cleanup, Archived, Exited). */
  folds: boolean;
}

/** Every bucket's group, in the fixed order. An empty group is kept with a
 *  count of 0; the view decides whether to show it. */
export function groupByStatus(sessions: readonly FleetSession[], acks: Acks): StatusGroup[] {
  const sorted = sortFleet([...sessions]);
  return BUCKET_ORDER.map((bucket) => {
    const rows = sorted.filter((s) => s.bucket === bucket);
    return {
      bucket,
      label: STATUS_GROUPS[bucket].label,
      sessions: rows,
      unseen: rows.filter((s) => isUnseen(s, acks)).length,
      folds: STATUS_GROUPS[bucket].folds,
    };
  });
}

/** Why a Needs-you session needs you, from the fields the header's map names
 *  (D-5497). A session outside Needs you answers `null`: the tag is a Needs-you
 *  row's. A fault outranks an ask, since the console cannot re-measure a row
 *  whose substrate is faulted. */
export function needsReason(s: FleetSession): NeedsReason | null {
  if (s.bucket !== 'attention') return null;
  if (substrateFault(s) !== null) return 'fault';
  const ask = sessionAsk(s);
  if (ask !== null && (ask.state === 'held' || ask.state === 'answering')) return 'ask';
  return null;
}

/** A Status view group's key: a bucket, or the programmes. */
export type StatusGroupId = SessionBucket | 'programmes';

/** The groups' order: the buckets' (`BUCKET_ORDER`), with Programmes just after Needs you. */
const VIEW_ORDER: readonly StatusGroupId[] =
  BUCKET_ORDER.flatMap((b): StatusGroupId[] => (b === 'attention' ? [b, 'programmes'] : [b]));

function viewGroup(id: StatusGroupId): { readonly label: string; readonly folds: boolean } {
  return id === 'programmes' ? PROGRAMMES_GROUP : STATUS_GROUPS[id];
}

/** A group's heading: the bucket's, or Programmes. */
export const statusGroupLabel = (id: StatusGroupId): string => viewGroup(id).label;

/** A programme box as the Status view draws it: G2's view and state, the project card it belongs to (its kicker names
 *  it), and its tray, the members that ask the operator. The box does not fold and has no footer. */
export interface StatusBox {
  readonly view: ProgrammeBoxView;
  readonly state: BoxState;
  readonly project: string;
  /** G2's tray shape with no summary row, so the box draws no footer. */
  readonly tray: Tray;
  /** Each tray row's own programme hue, by session id: the lead's, or another of this coordinator's programmes'. */
  readonly hues: ReadonlyMap<string, ProgHue>;
  /** Its coordinator is measured dead: it heads none of its workers, which are rows of their own with the orphan marker. */
  readonly gone: boolean;
}

/** One programme of a Status view group (call 5810): a led programme's box, or a programme with no box of its own, a
 *  coordinator's second programme or an orphaned one, which the panel model (`programmePanel`) measured and the caller
 *  passed in. */
export type StatusProgramme =
  | { readonly kind: 'box'; readonly box: StatusBox }
  | { readonly kind: 'programme'; readonly programme: PanelProgramme };

export interface StatusViewGroup {
  readonly id: StatusGroupId;
  readonly label: string;
  /** In `boxOrder`: by rank, then the longest quiet first among boxes whose move is known; a box with an unknown move keeps
   *  the tree's card order within its rank. */
  readonly boxes: readonly StatusBox[];
  /** Every programme the group draws: its boxes in `boxes`' order, then the second and orphan rows the caller passed, the
   *  whole list stable-sorted by `programmeOrder` over each one's state and move (a box's is its view's). */
  readonly programmes: readonly StatusProgramme[];
  /** The rows in no programme, in `sortFleet`'s order. */
  readonly sessions: readonly FleetSession[];
  /** What the group draws: each programme as one, each row as one. */
  readonly count: number;
  /** What Mark all seen acks, and `unseen` counts: what the group draws, each box's coordinator and tray, then the rows
   *  in no programme. A second or orphan programme draws no session, so it adds none. */
  readonly seen: readonly FleetSession[];
  readonly unseen: number;
  readonly folds: boolean;
  /** Held open whatever is stored: Needs you while it draws anything (the fleet rollup's rule 5, D-6088). */
  readonly held: boolean;
}

// `BoxClock` lives with the box-and-members step it feeds (programmePanel.ts); re-exported so no importer changes.
export type { BoxClock } from './programmePanel';

const rowSession = (r: FleetRow): FleetSession | null => (r.kind === 'session' ? r.session : null);

/** What `programmeOrder` ranks a Status entry by: its state and its move (a box's is its view's). */
const rankOf = (e: StatusProgramme): { readonly state: BoxState; readonly lastMoveAt: number | null } =>
  e.kind === 'box' ? { state: e.box.state, lastMoveAt: e.box.view.lastMoveAt }
    : { state: e.programme.state, lastMoveAt: e.programme.lastMoveAt };

/** The Status view's groups, every one in the fixed order, an empty one kept with a count of 0 (the view decides
 *  whether to show it). `tree` is the fleet's cards (`fleetTree`). A box's move is its runs' (`runLastMove`) and its state
 *  is `boxState`'s over `clock`, as on its project card (Task G1c, D-7380), so Programmes runs stalled first, then moving
 *  and paused, and within a rank the longest quiet first among boxes whose move is known (`boxOrder`; a box with an unknown
 *  move keeps the tree's card order within its rank), as Needs you does its boxes; with no `clock` no box stalls or pauses. `selectedId` is the session the operator
 *  has open: a member keeps its place in its box's tray while open, by `foldChildren`'s own rule (G3's Step 0 ruling), and
 *  makes the box need nothing.
 *  `coordOf` and `frameSeen` are what the orphan marker reads (`orphanNote`): a coordinator they measure dead keeps none
 *  of its workers.
 *  `others` are the panel model's second and orphan programmes (the caller runs `programmePanel` once and passes the rows
 *  whose `kind` is not `led`; this view runs no panel and reads no projects or prefs). Each draws no session row, so by the
 *  panel's one needs rule it never needs you: it is placed by `state !== 'needs'` as a box is, which for such a row is
 *  always Programmes, and it is ranked beside the boxes there (`StatusViewGroup.programmes`). A gone box's state stays
 *  `fleetBoxes`' (G3's rule), unchanged by the panel's. */
export function statusView(
  sessions: readonly FleetSession[], tree: readonly FleetTreeGroup[], acks: Acks, selectedId: string | null,
  coordOf: (id: string) => FleetSession | null, frameSeen: boolean, clock: BoxClock = NO_CLOCK,
  others: readonly PanelProgramme[] = [],
): StatusViewGroup[] {
  // The box-and-members step is `fleetBoxes`' (programmePanel.ts): which coordinators are boxes, their members, their
  // state and what they draw. This view keeps each box's tray (the members that ask the operator, or are open) and its groups.
  const { boxes: fleet, drawn: inBox } = fleetBoxes(tree, coordOf, frameSeen, clock);
  const boxes = fleet.map(({ view, state, project, members, gone }): StatusBox => {
    const drawn = members.filter((m) => operatorAsk(m.session) || m.session.id === selectedId);
    return {
      view, project, state, gone,
      tray: { rows: drawn.map((m): FleetRow => ({ kind: 'session', depth: 1, session: m.session })), summary: null },
      hues: new Map(drawn.flatMap((m) => (m.hue === undefined ? [] : [[m.session.id, m.hue] as const]))),
    };
  });
  const lone = sessions.filter((s) => !inBox.has(s.id));
  const byBucket = new Map(groupByStatus(lone, acks).map((g) => [g.bucket, g] as const));

  return VIEW_ORDER.map((id) => {
    const { label, folds } = viewGroup(id);
    const inBoxes = id === 'programmes' ? boxes.filter((b) => b.state !== 'needs')
      : id === 'attention' ? boxes.filter((b) => b.state === 'needs') : [];
    const rows = id === 'programmes' ? [] : byBucket.get(id)?.sessions ?? [];
    const seen = [...inBoxes.flatMap(boxDraws), ...rows];
    // The group's programmes: its boxes in today's order, then the passed rows placed as a box is, the whole list
    // stable-sorted by the one comparison (`Array#sort` is stable, and equal answers keep this order).
    const inOthers = id === 'programmes' ? others.filter((p) => p.state !== 'needs')
      : id === 'attention' ? others.filter((p) => p.state === 'needs') : [];
    const programmes = [
      ...inBoxes.map((box): StatusProgramme => ({ kind: 'box', box })),
      ...inOthers.map((programme): StatusProgramme => ({ kind: 'programme', programme })),
    ].sort((a, b) => programmeOrder(rankOf(a), rankOf(b)));
    const count = programmes.length + rows.length;
    return {
      id, label, boxes: inBoxes, programmes, sessions: rows, count, seen,
      unseen: seen.filter((s) => isUnseen(s, acks)).length,
      folds, held: id === 'attention' && count > 0,
    };
  });
}

/** What a box draws: its coordinator, then each tray row's session in tray order. The one derivation of it, read by
 *  `statusView`'s `seen` (what Mark all seen acks) and by `statusKept` (the box that draws the open session). */
export function boxDraws(box: StatusBox): FleetSession[] {
  return [box.view.coordinator, ...box.tray.rows.map(rowSession).filter((s): s is FleetSession => s !== null)];
}

/** What a closed Programmes group still draws (fix round 1, F2, call 5885; the fleet rollup's rule 5 and D-9831): a stalled
 *  box, any entry the panel's kept list holds, and any box that draws the open session. `kept` is the panel model's own
 *  answer for the same fleet (`programmesKept`, decided once there), so that arm only matches the group's entries to it: a
 *  box entry is kept when a led programme in `kept` is that box's (the same coordinator), a second or orphan entry when it
 *  is one of `kept` (a slug is never both led and not, so the slug names it). The entries keep the group's order.
 *  A box the box model reads stalled is kept whatever the panel says (last fix round, F3, call 6218): a gone box ranks by
 *  its coordinator's own ask only, so it can stall here while the panel puts its programme in Needs you, for a worker's
 *  ask on its card, and so out of `kept`. The panel's ranking is not changed.
 *  A box that draws the open session is kept whatever the panel says too (wave 270, K1, review 6283 F1), read from the box
 *  itself (`boxDraws`): a gone box's panel programme can rank Needs you for a worker's ask while the box sits in
 *  Programmes, so `kept` would not hold it. A second or orphan entry draws no session, so this arm never keeps one. */
export function statusKept(
  entries: readonly StatusProgramme[], kept: readonly PanelProgramme[], selectedId: string | null,
): StatusProgramme[] {
  return entries.filter((e) => (e.kind === 'box'
    ? e.box.state === 'stalled'
      || kept.some((k) => k.kind === 'led' && k.box?.view.coordinatorId === e.box.view.coordinatorId)
      || (selectedId !== null && boxDraws(e.box).some((s) => s.id === selectedId))
    : kept.some((k) => k.kind !== 'led' && k.card.row.slug === e.programme.card.row.slug)));
}

/** Everything the Status view draws, the All tab's count: the sum of its groups' counts. */
export const statusViewTotal = (groups: readonly StatusViewGroup[]): number =>
  groups.reduce((n, g) => n + g.count, 0);
