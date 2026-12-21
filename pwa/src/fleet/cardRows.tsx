// The card's row renderer, moved out of `ProjectCard` so a programme row can draw the same rows outside any project
// card (wave 250, left-panel-programme-first). `cardRows(ctx)` returns the five drawers a card closed over its values
// for — `line`, `rowBody`, `nested`, `summaryLine`, `abroadLine` — and `PendingSpawn`, the one component among them
// (it ticks its own clock, so its hook stays in a component, never in `cardRows`). A move: the markup, the keys and the
// per-render rebuild are what `ProjectCard` had; it decides nothing, since the tree's shape is `nestFleet`'s, the
// orphan marker `orphanWords.ts`'s, the run door `runWords.ts`'s and the folded line's counts `rollup.ts`'s.
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { BareRow, useNow } from '@ccrc/ui';
import type { FleetSession, ProjectPoolWire, RosterWire, RunSummary } from '../../../shared/api';
import { orphanNote, type OrphanNote } from './orphanWords';
import { formatElapsed } from './formatReset';
import { fleetRowKey, type FleetRow } from './nestFleet';
import { childRunContext, workingOnCard } from './fleetTree';
import { partWords } from './rollup';
import { CROSSING_GLYPH, DISPATCH_GLYPH, boundOpenRun, dispatchWindow, waveLabel } from './runWords';
import type { ProgHue, SummaryRow } from './programmeBoxes';
import { SessionLine } from './SessionLine';
import { openRunAt } from './openers';

/** The nesting prefix, spelled ONCE (Task 4). Both branches that can draw a
 *  child — a settled session row and a spawn that has none yet — read it from
 *  here, so the tree cannot end up drawn with two different glyphs, and
 *  project-card.test.tsx asserts against the constant rather than a literal it
 *  would have to keep in step by hand. `ProjectCard` re-exports it. */
export const NEST_BRACKET = '└─';

/** The line for a child that does not exist yet: a run whose `ws-add` is in
 *  flight, or one whose dispatch never came back.
 *
 *  The DECISION that this row belongs here at all is `nestFleet`'s, and the
 *  three-way phase is `dispatchWindow`'s (Task 3) — this picks words, the same
 *  division `RunsScreen`'s own row already follows. Two cues on both branches,
 *  a word and a glyph, so neither is read out of colour.
 *
 *  The two sentences are this SURFACE's own, not copies of the board's. On
 *  /runs the row IS the run, so it says "dispatching…"; on the fleet card it is
 *  a phantom child under the coordinator that asked for it, so it says what is
 *  being spawned. And the wedge stops at "spawn never completed" here rather
 *  than adding the board's "a workspace may exist" — this card is the list of
 *  workspaces, so if one exists the operator is already looking at it. */
export function PendingSpawn({ run, nowMs }: { run: RunSummary; nowMs: number | undefined }): ReactNode {
  // The readout's own clock (C9, D-6441), to the second, while it is drawn; a test passes its clock instead. Only this
  // leaf re-renders each second, never its card or the card's rows.
  const tick = useNow(1_000, nowMs === undefined);
  const spawn = dispatchWindow(run, nowMs ?? tick);
  // Unreachable by construction — `nestFleet` emits this row only for a run
  // `dispatchWindow` has already answered non-`none` for, and THAT half of its
  // answer never reads the clock (`isDispatchPending`'s docstring). Handled
  // rather than asserted away with a `!`: a renderer that insists on a shape
  // it was handed is exactly where a NaN clock gets in.
  if (spawn.phase === 'none') return null;
  return (
    <div className="proj-pending" data-phase={spawn.phase}>
      <span className="proj-pending-glyph" aria-hidden="true">{DISPATCH_GLYPH[spawn.phase]}</span>
      <span className="proj-pending-meta">
        <span className="proj-pending-word">
          {spawn.phase === 'stalled' ? 'spawn never completed' : 'spawning a worker'}
        </span>
        <span className="proj-pending-program">{run.program}</span>
        <span className="proj-pending-elapsed">{formatElapsed(spawn.elapsedMs)}</span>
      </span>
    </div>
  );
}

/** What the drawers close over: one card's values, or a programme row's own. */
export interface CardRowsContext {
  /** The project the rows are read on: `workingOnCard`'s and `orphanNote`'s project. */
  project: string;
  /** The ACTIVE runs the rows' door, child context and orphan marker are read from. */
  runs: readonly RunSummary[];
  /** The LIVE rows (`group.sessions`) an orphaned worker's marker asks about — never the archived ones. */
  live: readonly FleetSession[];
  /** The coordinator session by id, looked up FLEET-WIDE; `null` reads as unknown, never as dead. */
  coordOf: (id: string) => FleetSession | null;
  /** `stores/fleet.ts`'s `fleetFrameSeen`; false = unknown. */
  frameSeen: boolean;
  roster: readonly RosterWire[];
  /** A row's OWN project's pool (Task 4 fix round 1). */
  poolOf: (s: FleetSession) => ProjectPoolWire | null;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onActions: (session: FleetSession) => void;
  /** Open or close a coordinator's worker line, by the coordinator's id. */
  onToggleChildren: ((parentId: string) => void) | undefined;
  /** A test's clock for the pending child's readout; absent in the app, where the leaf ticks its own. */
  nowMs: number | undefined;
}

/** The five drawers, each a closure over one `CardRowsContext`. */
export interface CardRows {
  line: (s: FleetSession, note?: OrphanNote | null) => ReactNode;
  rowBody: (row: FleetRow) => ReactNode;
  nested: (row: FleetRow, hue?: ProgHue) => ReactNode;
  summaryLine: (row: SummaryRow) => ReactNode;
  abroadLine: (r: RunSummary) => ReactNode;
}

export function cardRows(ctx: CardRowsContext): CardRows {
  const { project, runs, live, coordOf, frameSeen, roster, poolOf, selectedId, onOpen, onActions, onToggleChildren, nowMs } = ctx;
  const rowKey = fleetRowKey;

  // Task 5: the hold reason's door, decided HERE because this is the level that
  // holds the runs. `boundOpenRun` answers off the wire's binding and the run
  // rows — never by reading the id out of the hold string, which stays
  // display-only (its docstring carries the measurement). `null` when the board
  // has no row for this session's open bound run, and `SessionLine` renders
  // exactly the inert cell it always did for
  // that, so a hand hold and a hold outliving its run both read as text.
  //
  // The door opens the run's page, `/runs/<id>` (the runs rebuild, D-8072). `openRunAt` keeps one function per run, so a
  // memo'd line is handed the same door on every render.
  const openRunFor = (session: FleetSession): (() => void) | null => {
    const bound = boundOpenRun(runs, session);
    return bound === null ? null : openRunAt(bound.id);
  };

  // The orphaned worker's marker and every ruling about when it stays silent:
  // `orphanWords.ts`. Bound here to this card's own runs, project and LIVE
  // rows — never `group.archived`, which is this card's rows too but not its
  // live ones.
  const noteFor = (row: FleetRow): OrphanNote | null =>
    orphanNote(row, runs, project, live, coordOf, frameSeen);

  /** ONE spelling of this card's eight-prop `SessionLine` call. It was
   *  written out three times — here, in the released fold and in the archived
   *  fold — which is three places that have to agree about what a row on THIS
   *  card knows: its pool, its run door and whether its repo needs saying. */
  const line = (
    s: FleetSession, note: OrphanNote | null = null,
  ): ReactNode => (
    <SessionLine
      key={s.id}
      session={s}
      onOpen={onOpen}
      selected={s.id === selectedId}
      onActions={onActions}
      roster={roster}
      projectPool={poolOf(s)}
      onOpenRun={openRunFor(s)}
      workingOn={workingOnCard(s, project)}
      childRun={childRunContext(s, runs, coordOf)}
      coordinator={note?.presence ?? null}
      {...(note === null ? {} : { coordinatorTitle: note.title })}
    />
  );

  // Task G2: a coordinator's folded workers are its programme box's footer now (`ProgrammeBox`), so a body row is a
  // session or a spawn (a delegation row is none: D-8782); the rollup's summary row is read only as that footer's state
  // (`trayOf`), or, for a head outside a box, as its own line (`summaryLine`).
  const rowBody = (row: FleetRow): ReactNode => (
    row.kind === 'session' ? line(row.session, noteFor(row)) : <PendingSpawn run={row.run} nowMs={nowMs} />
  );

  /** D-6088 rule 6 outside a box (delegation broker wave 4): a head's folded children as one line, the Released
   *  fold's disclosure in the row's place. A box's own fold is its footer (`ProgrammeBox`). */
  const summaryLine = (row: SummaryRow): ReactNode => (
    <div key={`workers:${row.parentId}`} className="proj-nest" data-depth={row.depth}>
      <span className="proj-nest-bracket" aria-hidden="true">{NEST_BRACKET}</span>
      <BareRow
        className="proj-children-toggle"
        aria-expanded={row.expanded}
        onClick={() => onToggleChildren?.(row.parentId)}
      >
        <span className="proj-card-chevron" aria-hidden="true">{row.expanded ? '▾' : '▸'}</span>
        {/* D-6088: each count unbreakable, so a narrow column wraps only between counts; `needs you` in its ink. */}
        <span className="proj-children-parts">
          {row.parts.map((p, i) => (
            <Fragment key={p.word}>
              {i > 0 && ' · '}
              <span className={`proj-children-part${p.word === 'needs you' ? ' proj-children-part--needs-you' : ''}`}>
                {partWords(p)}
              </span>
            </Fragment>
          ))}
        </span>
      </BareRow>
    </div>
  );

  // ONE spelling of a body row: a depth-0 row exactly as it shipped before the tree existed (a Fragment, no wrapper),
  // a depth-1 row under its bracket, in its programme's hue when it sits in a box's tray.
  const nested = (row: FleetRow, hue?: ProgHue): ReactNode => (
    row.depth === 0 ? (
      // A Fragment, never a wrapper element: the top-level row's DOM stays byte-identical to the one that
      // shipped before the tree existed, and `.proj-card-body`'s column flex lays out its children directly.
      <Fragment key={rowKey(row)}>{rowBody(row)}</Fragment>
    ) : (
      <div key={rowKey(row)} className="proj-nest" data-depth={row.depth} data-hue={hue}>
        <span className="proj-nest-bracket" aria-hidden="true">{NEST_BRACKET}</span>
        {rowBody(row)}
      </div>
    )
  );

  const abroadLine = (r: RunSummary): ReactNode => (
    <span key={r.id} className="proj-abroad-line">
      <span className="proj-abroad-glyph" aria-hidden="true">{CROSSING_GLYPH}</span>
      {`${r.program} ${waveLabel(r)} in ${r.project}`}
    </span>
  );

  return { line, rowBody, nested, summaryLine, abroadLine };
}
