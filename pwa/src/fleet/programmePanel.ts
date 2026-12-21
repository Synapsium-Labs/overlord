// The box-and-members step both skins read (left-panel-programme-first; plan 2026-12-15, Task 1). Lifted unchanged from
// Instrument's Status view (`statusGroups.ts#statusView`, Task G3, D-7333), so the Status view and the left panel read
// one derivation of "which coordinators are boxes, and who works in each". Nothing here renders.
//
// Given the fleet's tree (`fleetTree`), each card's open work is its programmes' boxes (G2's `programmeBoxes`). A box's
// members are its children on its own card, then its far workers: rows of other cards' `elsewhere` whose claimant is the
// box, each in its card's order and read with the hue of the programme it works for. A spawn is no member: this model
// draws sessions only. A box whose coordinator is measured dead (`coordinatorPresence` over `coordOf`, the same lookup
// the orphan marker reads: 'hibernated' and an unmeasured presence are not gone) is GONE: it still draws, but it heads
// none of its workers, which stay rows of their own, so it has no members and only its own coordinator's ask makes it
// need you (G3's fix-round 2 ruling). `drawn` is every id a box draws: each head, gone ones included, and each member.
import type { FleetSession, ProgrammeRow, RunSummary } from '../../../shared/api';
import type { Acks } from '../lib/seen';
import type { FleetTreeGroup } from './fleetTree';
import { groupFleet, type FleetGroup } from './groupFleet';
import { fleetRowKey, type FleetRow } from './nestFleet';
import {
  boxNeeds, boxOrder, boxState, cardAbroad, fleetHues, leadFacts, motionState, programmeBoxes, programmeOrder, reposOf, rowRun,
  type BoxState, type ProgHue, type ProgrammeBoxView,
} from './programmeBoxes';
import { coordinatorPresence } from './presence';
import { coordinatorFactWord } from './runDetailWords';
import { foldRows, operatorAsk, selectionHolder, type RolledRow, type RollupPrefs } from './rollup';
import { runLastMove, workerOf } from './runWords';

/** One card: the programme's facts, and its open runs as the live frame has them. Declared here, in the fleet list's model, and
 *  re-exported by `screens/usePrograms` (the board's hook), so the dependency points from `screens/` into `fleet/`. */
export interface CardProgramme {
  readonly row: ProgrammeRow;
  readonly open: readonly RunSummary[];
  readonly title: string;
}

/** What a box's state reads besides the runs (Task G1c, D-7380; the same three inputs `cardBoxes` takes for a project card):
 *  the instant it is read at, the stall watch's own quiet time (null when the runs frame carries none, so no box stalls,
 *  D-7376) and the operator's pause (D-7373, the coord frame's). */
export interface BoxClock {
  readonly now: number;
  readonly quietMs: number | null;
  readonly paused: boolean;
}

/** No threshold and no pause: a view handed no clock reads every box moving. */
export const NO_CLOCK: BoxClock = { now: 0, quietMs: null, paused: false };

/** One session working in a box, with the hue of the programme it works for (undefined when no hue is known for it). */
export interface BoxMember { readonly session: FleetSession; readonly hue: ProgHue | undefined }

/** A programme box: G2's view and state, the project card it belongs to, and its members. */
export interface FleetBox {
  readonly view: ProgrammeBoxView;
  readonly state: BoxState;
  readonly project: string;
  /** Every member: its children on its own card, then its far workers, each in its card's order. Empty for a gone box. */
  readonly members: readonly BoxMember[];
  /** Its coordinator is measured dead: it heads none of its workers, which are rows of their own with the orphan marker. */
  readonly gone: boolean;
}

/** The fleet's boxes in `boxOrder` (by rank, then the longest quiet first among boxes whose move is known; a box with an
 *  unknown move keeps the tree's card order within its rank), and the ids they draw. A box's move is its runs'
 *  (`runLastMove`) and its state is `boxState`'s over `clock`, as on its project card (Task G1c, D-7380). `coordOf` and
 *  `frameSeen` are what the orphan marker reads: a coordinator they measure dead keeps none of its workers. */
export function fleetBoxes(
  tree: readonly FleetTreeGroup[], coordOf: (id: string) => FleetSession | null, frameSeen: boolean, clock: BoxClock,
): { readonly boxes: readonly FleetBox[]; readonly drawn: ReadonlySet<string> } {
  const cards = tree.map((g) => ({
    project: g.project, runs: [...g.runs, ...g.claimed], prog: programmeBoxes(g.rows, g.runs, g.claimed, runLastMove, g.hues),
  }));
  // Each box's members: its children on its own card, and its far workers, rows of other cards' `elsewhere`. Each is
  // read on the card that draws it, with the hue of the programme it works for. A spawn is no member: the Status view
  // draws sessions only.
  const heads = new Set(cards.flatMap(({ prog }) => prog.boxes.map((b) => b.coordinatorId)));
  const gone = new Set([...heads].filter((id) => {
    const presence = coordinatorPresence(id, coordOf(id), frameSeen);
    return presence === 'dead';
  }));
  const members = new Map<string, BoxMember[]>();
  // A box's own children first, then its far workers, each in its card's order.
  const placed = [
    ...cards.flatMap((c) => c.prog.boxes.flatMap((b) => b.children.map((row) => [c, b.coordinatorId, row] as const))),
    ...cards.flatMap((c) => c.prog.elsewhere.map((row) => [c, rowRun(row, c.runs)?.claimedBy ?? null, row] as const)),
  ];
  for (const [{ runs, prog }, by, row] of placed) {
    if (by === null || !heads.has(by) || gone.has(by) || row.kind !== 'session') continue;
    const member = { session: row.session, hue: prog.hues.get(rowRun(row, runs)?.program ?? '') };
    members.set(by, [...(members.get(by) ?? []), member]);
  }
  // Drawn by a box: its coordinator, as its head, and every member, in its tray or nowhere.
  const drawn = new Set([...heads, ...[...members.values()].flat().map((m) => m.session.id)]);
  const boxes = cards.flatMap(({ project, prog }) => prog.boxes.map((view): FleetBox => {
    const mine = members.get(view.coordinatorId) ?? [];
    return {
      view, project, members: mine,
      // A gone box's children are rows of their own, so only its coordinator's own ask makes it need you.
      state: boxState(view, gone.has(view.coordinatorId) ? operatorAsk(view.coordinator)
        : boxNeeds(view) || mine.some((m) => operatorAsk(m.session)), clock.now, clock.quietMs, clock.paused),
      gone: gone.has(view.coordinatorId),
    };
  })).sort(boxOrder);
  return { boxes, drawn };
}

// THE PANEL MODEL (left-panel-programme-first; plan 2026-12-15, Task 4). One row per open programme over the ONE fleet tree.
// The tree is never re-run over part of the fleet: the panel takes it whole, LIFTS rows out of it (a led programme's head,
// its subtree and, for a live box, its far members; an asking row that is in no programme) and leaves every other row where
// the tree put it, on its card, at its depth, under its parent. Each rest card's group facts are then rebuilt from the
// sessions left in it by the one grouping step (`groupFleet`), so a card that lost its asking row no longer wears it.
//
// KINDS. `led`: a box's lead slug is the programme (a gone box too; a slug two boxes lead draws one row per box). `second`:
// a box claims an open run of it and leads another. `orphan`: no box (its coordinator is archived, released, missing, or a
// row nested under another coordinator's run). Second and orphan rows draw no session row, only the kicker's facts.
//
// THE ONE NEEDS RULE. A programme needs you when a row it DRAWS asks (`operatorAsk`): no bound-session arm, so no ask is
// counted twice. A led live box draws its head, subtree and far members; a led gone box draws its head and its own-card
// subtree (its far workers stay in the rest, and an asking one is a lone Needs-you row); a second or orphan programme draws no
// row and never needs you by itself. `fleetBoxes`' own state (G3's gone-box rule) is the Status view's and is not touched.

export type PanelProgrammeKind = 'led' | 'second' | 'orphan';

/** What a programme with no box view draws in its kicker (Task 6's `BoxKicker`). */
export interface ProgrammeKickerFacts {
  readonly slug: string;
  readonly title: string;
  readonly hue: ProgHue | undefined;
  /** `leadFacts(card.open).progress`. */
  readonly frame: ProgrammeBoxView['progress'];
  /** `leadFacts(card.open).waiting`. */
  readonly waiting: ProgrammeBoxView['waiting'];
  readonly repos: readonly string[];
  /** The programme's own `lastMoveAt` (so the kicker never words a different span from the state): a led row's is the
   *  box's move, the one its state stalls by; a second or orphan row's is `card.row.lastMoveAt`. Worded by
   *  `movementWords({ lastMoveAt, waiting }, state, now)`, drawn by `BoxKicker` on its second line, right-aligned after
   *  the coordinator words, where a led box's coordinator row shows its move. */
  readonly lastMoveAt: number | null;
  /** second: `coordinated by <id>, under <lead title>`. orphan: `coordinator <word>` when the server's verdict or the
   *  measured presence answers (`coordinatorFactWord`), else `coordinated by <claimedBy>`; null for led. */
  readonly coordinatorWords: string | null;
}

export interface PanelProgramme {
  readonly card: CardProgramme;
  readonly kind: PanelProgrammeKind;
  /** led: the box whose lead programme this is (live or dead head). second: the box that leads another of its
   *  coordinator's programmes. orphan: null. */
  readonly box: FleetBox | null;
  readonly state: BoxState;
  /** The move it sorts and stalls by: led `box.view.lastMoveAt` (every run its coordinator claims, the move `boxState`
   *  reads); otherwise `card.row.lastMoveAt`. */
  readonly lastMoveAt: number | null;
  readonly kicker: ProgrammeKickerFacts;
  /** led: the head's card in the full tree, the row renderer's context. Else null. */
  readonly treeCard: FleetTreeGroup | null;
  /** led: the head's row and its whole subtree on its card (sessions and spawns, depth 1), then, for a live box, its far
   *  members at depth 1, folded together by `foldRows` (so the footer's count includes them). Else []. */
  readonly rows: readonly RolledRow[];
  /** led: `box.view.abroad` less every run whose worker is drawn in `rows`. Else []. */
  readonly abroad: readonly RunSummary[];
}

export interface ProgrammePanel {
  /** 'projects' when no open programme: the list is today's, unchanged. */
  readonly lead: 'programmes' | 'projects';
  readonly needs: readonly PanelProgramme[];
  /** Rows in no programme that ask the operator, each lifted alone, in the tree's order (decision 6, call 5803). */
  readonly needsLone: readonly { readonly project: string; readonly row: FleetRow }[];
  readonly programmes: readonly PanelProgramme[];
  /** What a closed Programmes fold still draws: every stalled programme and any programme drawing the open session. */
  readonly programmesKept: readonly PanelProgramme[];
  /** The full tree less every lifted row, each card's group facts rebuilt from the sessions left in it. */
  readonly rest: readonly FleetTreeGroup[];
  /** The rest's live rows at depth 0. */
  readonly restCount: number;
  /** The open session is anywhere in the rest, its Released and Archived folds included (`selectionHolder`). */
  readonly restHeld: boolean;
}

/** The one needs rule: a programme needs the operator when a row it draws asks. */
export const programmeNeeds = (drawn: readonly FleetRow[]): boolean =>
  drawn.some((r) => r.kind === 'session' && operatorAsk(r.session));

/** The same row as a child of a head: a far member drawn in the tray of the box it works for. */
const asChild = (row: FleetRow): FleetRow => ({ ...row, depth: 1 });

const sessionIdsOf = (rows: readonly { readonly kind: string }[]): string[] =>
  rows.flatMap((r) => (r.kind === 'session' ? [(r as Extract<FleetRow, { kind: 'session' }>).session.id] : []));

const sameIds = (a: readonly { readonly id: string }[], b: readonly { readonly id: string }[]): boolean =>
  a.length === b.length && a.every((x, i) => x.id === b[i]!.id);
const sameRuns = (a: readonly RunSummary[], b: readonly RunSummary[]): boolean =>
  a.length === b.length && a.every((x, i) => x.id === b[i]!.id);

/** Whether a rebuilt group's facts are the tree card's own: its scalar facts and pin, and its session lists by ids. */
function sameFacts(a: FleetGroup, b: FleetGroup): boolean {
  // The two Archived lists are read by destructuring: `archive-partial.test.ts` allows one reader of an archive answer's
  // `archived` flag, and these are the fold's lists (`FleetGroup.archived`), not that flag.
  const { archived: aArchived } = a;
  const { archived: bArchived } = b;
  return a.attention === b.attention && a.busy === b.busy && a.unseen === b.unseen && a.stranded === b.stranded
    && a.pin.state === b.pin.state && (a.pin.state !== 'shared' || (b.pin.state === 'shared' && a.pin.home === b.pin.home))
    && sameIds(a.sessions, b.sessions) && sameIds(aArchived, bArchived) && sameIds(a.released, b.released)
    && a.elsewhere.length === b.elsewhere.length
    && a.elsewhere.every((e, i) => e.project === b.elsewhere[i]!.project && e.count === b.elsewhere[i]!.count);
}

/** An orphan's coordinator, in words: what the server's verdict on its newest open run and the measured presence say
 *  (`coordinatorFactWord`), else its name. A coordinator that is only missing from the list is never "gone". */
function orphanWords(
  card: CardProgramme, coordOf: (id: string) => FleetSession | null, frameSeen: boolean,
): string | null {
  const newest = [...card.open].sort((a, b) => b.id - a.id)[0];
  if (newest === undefined) return null;
  const by = newest.claimedBy;
  const word = coordinatorFactWord(newest.coordinatorGone, coordinatorPresence(by, by === null ? null : coordOf(by), frameSeen));
  if (word !== null) return `coordinator ${word}`;
  return by === null ? 'no coordinator' : `coordinated by ${by}`;
}

/** The panel: `cards` is the board's open programmes in its order (`openCards`), `tree` the fleet's whole tree and `boxes` its
 *  boxes (`fleetBoxes` over that tree), `sessions` and `projects` and `acks` what the tree was built from. */
export function programmePanel(
  cards: readonly CardProgramme[], sessions: FleetSession[], projects: readonly string[], acks: Acks,
  tree: readonly FleetTreeGroup[], boxes: ReturnType<typeof fleetBoxes>,
  coordOf: (id: string) => FleetSession | null, frameSeen: boolean,
  clock: BoxClock, prefs: RollupPrefs, selectedId: string | null,
): ProgrammePanel {
  const depth0 = (groups: readonly FleetTreeGroup[]): number =>
    groups.reduce((n, g) => n + g.rows.filter((r) => r.depth === 0).length, 0);
  if (cards.length === 0) {
    return {
      lead: 'projects', needs: [], needsLone: [], programmes: [], programmesKept: [], rest: tree, restCount: depth0(tree),
      restHeld: selectionHolder(tree, selectedId) !== null,
    };
  }

  const open = new Set(prefs.openChildren);
  const byId = new Map(sessions.map((s) => [s.id, s] as const));
  const rowAt = new Map<string, FleetRow>();
  const place = new Map<string, number>();
  let at = 0;
  for (const g of tree) {
    for (const r of g.rows) {
      rowAt.set(fleetRowKey(r), r);
      if (r.kind === 'session' && r.depth === 0) place.set(r.session.id, at);
      at += 1;
    }
  }
  // The boxes in the tree's card order, so a hand-over in flight (two coordinators leading one slug) draws its heads in it.
  const ordered = [...boxes.boxes].sort((a, b) => (place.get(a.view.coordinatorId) ?? Infinity) - (place.get(b.view.coordinatorId) ?? Infinity));
  const leading = new Map<string, FleetBox[]>();
  for (const b of ordered) leading.set(b.view.lead.slug, [...(leading.get(b.view.lead.slug) ?? []), b]);
  // The fleet's one hue map, the call `fleetTree` makes over the runs frame: the board's open runs are that frame (the cards
  // group it), and the map reads only the set of open slugs, so a programme no tree card carries a run of has its hue too.
  const hues = fleetHues(cards.flatMap((c) => c.open));
  const hueOf = (slug: string): ProgHue | undefined => hues.get(slug);

  const lifted = new Set<string>();
  const ledViews: ProgrammeBoxView[] = [];

  const ledRow = (card: CardProgramme, box: FleetBox): PanelProgramme => {
    const treeCard = tree.find((g) => g.project === box.project) ?? null;
    const head = treeCard?.rows.find((r) => r.kind === 'session' && r.depth === 0 && r.session.id === box.view.coordinatorId);
    const own = new Set(box.view.children.flatMap((r) => (r.kind === 'session' ? [r.session.id] : [])));
    // A live box draws its far members too, each from the card it renders on; a gone box heads none of its workers.
    const far = box.gone ? [] : box.members.flatMap((m) => {
      const row = own.has(m.session.id) ? undefined : rowAt.get(m.session.id);
      return row === undefined ? [] : [asChild(row)];
    });
    const drawn: FleetRow[] = [...(head === undefined ? [] : [head]), ...box.view.children, ...far];
    for (const r of drawn) lifted.add(fleetRowKey(r));
    ledViews.push(box.view);
    const inRows = new Set(sessionIdsOf(drawn));
    const facts = leadFacts(card.open);
    const lastMoveAt = box.view.lastMoveAt;
    return {
      card, kind: 'led', box, treeCard, lastMoveAt,
      state: programmeNeeds(drawn) ? 'needs' : motionState(lastMoveAt, clock.now, clock.quietMs, clock.paused),
      kicker: {
        slug: card.row.slug, title: card.title, hue: box.view.lead.hue, frame: facts.progress, waiting: facts.waiting,
        repos: reposOf(card.open, box.project), lastMoveAt, coordinatorWords: null,
      },
      rows: foldRows(drawn, open, selectedId),
      abroad: box.view.abroad.filter((r) => {
        const worker = workerOf(r, byId);
        return worker === null || !inRows.has(worker.id);
      }),
    };
  };

  const bare = (card: CardProgramme, kind: 'second' | 'orphan', box: FleetBox | null): PanelProgramme => {
    const facts = leadFacts(card.open);
    return {
      card, kind, box, treeCard: null, rows: [], abroad: [], lastMoveAt: card.row.lastMoveAt,
      // It draws no row, so by the one needs rule nothing it draws asks.
      state: motionState(card.row.lastMoveAt, clock.now, clock.quietMs, clock.paused),
      kicker: {
        slug: card.row.slug, title: card.title, hue: hueOf(card.row.slug), frame: facts.progress, waiting: facts.waiting,
        repos: reposOf(card.open, null), lastMoveAt: card.row.lastMoveAt,
        coordinatorWords: box !== null ? `coordinated by ${box.view.coordinatorId}, under ${box.view.lead.title}`
          : orphanWords(card, coordOf, frameSeen),
      },
    };
  };

  const entries = cards.flatMap((card): PanelProgramme[] => {
    const heads = leading.get(card.row.slug);
    if (heads !== undefined) return heads.map((b) => ledRow(card, b));
    const claimer = ordered.find((b) => card.open.some((r) => r.claimedBy === b.view.coordinatorId && r.claimedBy !== r.sessionId));
    return [claimer === undefined ? bare(card, 'orphan', null) : bare(card, 'second', claimer)];
  });
  const needs = entries.filter((p) => p.state === 'needs').sort(programmeOrder);
  const programmes = entries.filter((p) => p.state !== 'needs').sort(programmeOrder);
  const programmesKept = programmes.filter((p) => p.state === 'stalled'
    || (selectedId !== null && sessionIdsOf(p.rows).includes(selectedId)));

  // A row in no programme that asks the operator is lifted alone: it has no child (a row with children is a box's head, and
  // every head is drawn by a programme).
  const needsLone: { project: string; row: FleetRow }[] = [];
  for (const g of tree) {
    for (const row of g.rows) {
      if (lifted.has(fleetRowKey(row)) || row.kind !== 'session' || !operatorAsk(row.session)) continue;
      lifted.add(fleetRowKey(row));
      needsLone.push({ project: g.project, row });
    }
  }

  // The rest: each card's rows less every lifted row, its facts from the sessions left, the tree's order and its other fields.
  const rebuilt = new Map(groupFleet(sessions.filter((s) => !lifted.has(s.id)), projects, acks).map((g) => [g.project, g] as const));
  const rest = tree.map((g): FleetTreeGroup => {
    const facts = rebuilt.get(g.project) ?? groupFleet([], [g.project], acks)[0]!;
    const { archived } = facts;
    const rows = g.rows.filter((r) => !lifted.has(fleetRowKey(r)));
    const abroad = cardAbroad(g.abroad, ledViews);
    // A card nothing was lifted from, whose abroad and facts are its own, is the tree's own object (one identity per card).
    if (rows.length === g.rows.length && sameRuns(abroad, g.abroad) && sameFacts(facts, g)) return g;
    return {
      ...g,
      sessions: facts.sessions, attention: facts.attention, busy: facts.busy, unseen: facts.unseen, pin: facts.pin,
      stranded: facts.stranded, archived, released: facts.released, elsewhere: facts.elsewhere,
      rows, abroad,
    };
  });
  return {
    lead: 'programmes', needs, needsLone, programmes, programmesKept, rest, restCount: depth0(rest),
    restHeld: selectionHolder(rest, selectedId) !== null,
  };
}
