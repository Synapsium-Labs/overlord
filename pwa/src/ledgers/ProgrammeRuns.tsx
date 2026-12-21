// The programme page's run reads and the header's run facts (the runs rebuild, Task 19, D-8075; spec 2026-11-04 §8.5, §9.5,
// A55). L4: it reads the fleet store, `GET /api/programmes` and `GET /api/runs/find`, and navigates; the words are
// `runWords.ts`'s, `stuckWords.ts`'s and `ProgrammeCard.tsx`'s. The Runs section that lived here is the Runs & claims tab's
// Runs panel since desktop polish wave 235 (`RunsPanel.tsx`), which draws `useProgrammeRuns`' open and closed runs.
//
// THE HEADER IS A SUPERSET OF THE CARD (D-5545): every element the board's card draws (lamp and word, the one needs-you
// marker, the context line), plus the coordinator and its word, the four wave counts and the pending-close line per reason.
// Closed runs are read through `find`, a page of 50 at a time; a failed read is the Finished fold's alone (o13).
//
// RESUME SITS ONCE, ON THE HEAD (F25), never on a row, and `resumeShown` decides it: the server's verdict on the coordinator,
// with a programme that has no open run counted (D-1146). It needs a run to act on: the newest open run, else the newest
// closed one the closed read returned, so an all-terminal programme offers it once that read has answered.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { FleetSession, ProgrammeRow, RunHit, RunSummary } from '../../../shared/api';
import { coordinatorPresence } from '../fleet/presence';
import { ResumeSheet } from '../fleet/ResumeSheet';
import { resumeHeirs } from '../fleet/resumeHeirs';
import { coordinatorFactWord } from '../fleet/runDetailWords';
import { coordinatorOf, pendingCloseLine, resumeShown } from '../fleet/runWords';
import { motionState } from '../fleet/programmeBoxes';
import { inAppClick } from '../fleet/settingsText';
import { cardWord } from '../fleet/stuckWords';
import { api } from '../lib/api';
import { sessionPath, waitingPath } from '../lib/routes';
import { openRunsOf } from './ledgerWords';
import { GLYPH, cardLine, everyOpenRunStuck } from '../screens/ProgrammeCard';
import { openCards, usePrograms, type CardProgramme, type ProgrammesReader } from '../screens/usePrograms';
import type { FindReader } from '../screens/useRunList';

const readClosed: FindReader = (q) => api.findRuns(q);

/** One page of `find`'s closed runs (desktop polish wave 235: the Finished fold pages by `find`'s `next` cursor). */
export const CLOSED_PAGE = 50;
type Cursor = { beforeAt: number; beforeId: number };
/** The closed runs read so far: not answered, failed, or the runs held with the cursor of the next page (null at the end) and
 *  whether that next page is being read or failed. A re-read of the first page that leaves out runs that were exposed before,
 *  with a next page still to read, keeps those runs at the END of `runs` (`carried` counts them) so a passive re-read never
 *  pulls drawn rows away (desktop polish task 6e). The carry never reads a page. Every reader of the exposed runs sees the carried
 *  ones as it saw them before the re-read: the Finished rows and the fold heading's count, the Claims panel's projects and run
 *  scope, and the head's Resume target; only the panel's page reads and its press decisions count measured runs alone. A first
 *  page that answers the end drops them at once, since the read measured that they are gone. While the fold is closed no page is
 *  read, so a carry lasts until the fold opens and its pages are read, or a re-read's first page returns its runs or answers the
 *  end. A re-read of the first page that fails, when this programme's held read exposes at least one run, keeps all of it: the
 *  runs held, with the carry, are exposed as they were, marked `reread: 'failed'` until a re-read lands (desktop polish Task 6s). */
export type ClosedRead =
  | { kind: 'loading' }
  | { kind: 'ok'; runs: readonly RunHit[]; next: Cursor | null; more: 'idle' | 'reading' | 'failed';
      /** How many runs at the end of `runs` are carried, not measured; absent when none are. */
      carried?: number;
      /** The latest re-read of the first page failed: the runs are the ones held before it, and no page is read until a re-read lands. */
      readonly reread?: 'failed' }
  | { kind: 'failed' };
type Ok = Extract<ClosedRead, { kind: 'ok' }>;

const cursorOf = (next: unknown): Cursor | null =>
  typeof next === 'object' && next !== null && Number.isFinite((next as Cursor).beforeAt) && Number.isFinite((next as Cursor).beforeId)
    ? { beforeAt: (next as Cursor).beforeAt, beforeId: (next as Cursor).beforeId } : null;

/** The runs a re-read's first page did not return and no page read since has returned: each is kept until a page returns it (its
 *  own id proves it) or a page read lands with no next page (the end of the pages proves the rest gone). A count proves nothing:
 *  new runs on top can bring the measured runs to the number exposed before while older drawn runs are still unread (review 5896
 *  F1). A failed page keeps it. */
interface Carry { readonly rows: readonly RunHit[] }
/** `epoch` is the read whose first page this chain of pages starts from: a page is read only from a cursor of the current read's
 *  own chain (review 5899 F1). */
interface Held { readonly slug: string; readonly read: ClosedRead; readonly carry: Carry | null; readonly epoch: number }

const LOADING: ClosedRead = { kind: 'loading' };
const FAILED: ClosedRead = { kind: 'failed' };

/** What the hook exposes of a held read: the measured runs, then the carried runs the measured ones do not hold, and how many
 *  carried runs were appended. Nothing is cut. */
function withCarry(measured: readonly RunHit[], carry: Carry): { readonly runs: readonly RunHit[]; readonly carried: number } {
  const have = new Set(measured.map((r) => r.id));
  const extra = carry.rows.filter((r) => !have.has(r.id));
  return { runs: [...measured, ...extra], carried: extra.length };
}

/** What a failed re-read of the first page leaves held (desktop polish Task 6s, review 5978 F8): the held answer of this programme
 *  with the mark `reread: 'failed'`, when it is an `ok` read that exposes at least one run, else null (the read then fails as it
 *  does for a first read: with no run to keep, the failure must still be drawn). The carry and the epoch are kept, so the runs
 *  exposed stay exactly as they were and no page is read from the superseded cursor until a re-read lands (review 5899 F1). `more`
 *  is `'idle'`: a page read in flight when the re-read started can never land, and a failed page's own Try again would read
 *  nothing, so one alert, the re-read's, says it. Both failure arms of the first-page read go through it. It sits here beside
 *  `withCarry`, the carry rule it extends, which bends the rings; the carry rule's move to an L1 module is the follow-up recorded
 *  in Task 6e. */
function keptThroughFailedReread(s: Held, slug: string): Held | null {
  if (s.slug !== slug || s.read.kind !== 'ok') return null;
  const exposed = s.carry === null ? s.read.runs : withCarry(s.read.runs, s.carry).runs;
  if (exposed.length === 0) return null;
  return { ...s, read: { ...s.read, more: 'idle', reread: 'failed' } };
}

/** The programme's closed runs from `find`, a page of 50 at a time: the first page on arrival and when `key` moves (a run left
 *  the live frame), the next one on `more()`. A re-read keeps the last answer on screen until the new one lands, and, when its
 *  first page has a next page and leaves out runs that were exposed before, those runs are carried at the end of the exposed
 *  runs so a passive re-read never pulls drawn rows away (desktop polish task 6e). THE CARRY NEVER READS: the hook makes no
 *  page read of its own, and the only page reads are the panel's auto-load and Try again, through `more()`. The panel compares
 *  its drawn count with the MEASURED rows (`carried` says how many of the exposed runs are not), so it reads the next pages at
 *  exactly the moments it did before the carry. A page is read only from a cursor of the current read's own chain: while a re-read's
 *  first page is out, `more()` reads nothing, and the auto-load reads from the new cursor once it lands (review 5899 F1). A page
 *  read that returns a carried run proves it, and one that answers the end of the pages resolves the whole carry; a page of a
 *  superseded chain changes nothing. A first page that answers the end drops the rows at once. A failed
 *  first read keeps nothing it cannot draw and says so; a failed re-read keeps what was held (the runs and the carry, marked
 *  `reread: 'failed'`, `keptThroughFailedReread`) and no page is read until a re-read lands, and says so after the rows; a failed
 *  next page keeps the pages held and the carry, and says so beside Show more. */
function useClosedWaves(slug: string, key: string, read: FindReader): { read: ClosedRead; retry: () => void; more: () => void } {
  const [state, setState] = useState<Held>({ slug, read: LOADING, carry: null, epoch: 0 });
  const [attempt, setAttempt] = useState(0);
  const current = useRef(state);
  current.current = state;
  const epoch = useRef(0);
  useEffect(() => {
    let live = true;
    const mine = ++epoch.current;
    read({ program: slug, scope: 'closed', limit: CLOSED_PAGE }).then(
      (a) => {
        if (!live || mine !== epoch.current) return;
        setState((s) => {
          if (!Array.isArray(a.runs)) return keptThroughFailedReread(s, slug) ?? { slug, read: FAILED, carry: null, epoch: mine };
          const answered = a.runs;
          const next = cursorOf(a.next);
          const prev = s.slug === slug && s.read.kind === 'ok' ? (s.carry === null ? s.read.runs : withCarry(s.read.runs, s.carry).runs) : null;
          const ids = new Set(answered.map((r) => r.id));
          // Runs exposed before that this page leaves out, with a next page still to read: carried, not yet proven gone.
          const rows = prev === null ? [] : prev.filter((r) => !ids.has(r.id));
          const carry = prev !== null && next !== null && rows.length > 0 ? { rows } : null;
          return { slug, read: { kind: 'ok', runs: answered, next, more: 'idle' }, carry, epoch: mine };
        });
      },
      () => {
        if (live && mine === epoch.current) setState((s) => keptThroughFailedReread(s, slug) ?? { slug, read: FAILED, carry: null, epoch: mine });
      },
    );
    return () => { live = false; };
  }, [slug, key, attempt, read]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const more = useCallback(() => {
    const held = current.current;
    if (held.slug !== slug || held.read.kind !== 'ok' || held.read.next === null || held.read.more === 'reading') return;
    // While a re-read's first page is out, the cursor held is the superseded chain's: no page is read from it. The first page
    // brings this read's own cursor, and the panel's auto-load reads from it then (review 5899 F1).
    if (held.epoch !== epoch.current) return;
    const { next } = held.read;
    const mine = held.epoch;
    // A page lands only on the chain it was read from. The state's slug changes only by a first read, which is a newer chain, so
    // the epoch check also keeps a page of another programme off it (review 5900 F2: a slug test here could never be the one deciding).
    const land = (r: (prev: Ok, carry: Carry | null) => { read: ClosedRead; carry: Carry | null }): void => {
      if (mine !== epoch.current) return;
      setState((s) => (s.read.kind === 'ok' ? { ...s, ...r(s.read, s.carry) } : s));
    };
    land((p, carry) => ({ read: { ...p, more: 'reading' }, carry }));
    read({ program: slug, scope: 'closed', limit: CLOSED_PAGE, beforeAt: next.beforeAt, beforeId: next.beforeId }).then(
      (a) => land((p, carry) => {
        if (!Array.isArray(a.runs)) return { read: { ...p, more: 'failed' }, carry };
        const have = new Set(p.runs.map((r) => r.id));
        const runs = [...p.runs, ...a.runs.filter((r) => !have.has(r.id))];
        const after = cursorOf(a.next);
        // The carry keeps the runs no page has returned yet, until the end of the pages is measured.
        const measured = new Set(runs.map((r) => r.id));
        const unproven = carry === null ? [] : carry.rows.filter((r) => !measured.has(r.id));
        return { read: { kind: 'ok', runs, next: after, more: 'idle' }, carry: after !== null && unproven.length > 0 ? { rows: unproven } : null };
      }),
      () => land((p, carry) => ({ read: { ...p, more: 'failed' }, carry })),
    );
  }, [slug, read]);
  // The exposed read is the state's own object when nothing is carried (identity-stable), else the measured runs and the carried.
  const exposed = useMemo<ClosedRead>(() => {
    if (state.slug !== slug) return LOADING;
    if (state.read.kind !== 'ok' || state.carry === null) return state.read;
    const { runs, carried } = withCarry(state.read.runs, state.carry);
    return carried === 0 ? state.read : { ...state.read, runs, carried };
  }, [state, slug]);
  return { read: exposed, retry, more };
}

/** The injectable readers of the page's two run reads (a test's). */
export interface ProgrammeRunsReaders { programmes?: ProgrammesReader; find?: FindReader }

export interface ProgrammeRunsView {
  /** The programme's open runs, as the live frame has them. */
  readonly open: readonly RunSummary[];
  /** The card the header repeats, or null for a programme with no open run. */
  readonly card: CardProgramme | null;
  /** The programme's row from `GET /api/programmes`, or the one counted from the open runs; null when there is neither. */
  readonly row: ProgrammeRow | null;
  /** Every row `GET /api/programmes` answered (the header's picker), or null before it answers or when it failed. */
  readonly rows: readonly ProgrammeRow[] | null;
  /** Whether `GET /api/programmes` has answered in any way (a list, an older server or a failure), so a null `rows` or `row`
   *  can be told from one not heard yet. It turns true in the render that delivers the rows, and a Refresh does not reset it
   *  (the key documents panel, desktop polish wave 239 fix round 1). */
  readonly programmesAnswered: boolean;
  readonly closed: ClosedRead;
  readonly retryClosed: () => void;
  /** Reads the next page of closed runs, when there is one and none is being read. */
  readonly moreClosed: () => void;
  /** Re-reads what a close or a hand-over changed. */
  readonly reload: () => void;
}

const NONE: readonly RunSummary[] = [];

export function useProgrammeRuns(
  slug: string, live: readonly RunSummary[] | null, readers: ProgrammeRunsReaders = {},
): ProgrammeRunsView {
  const open = useMemo(() => openRunsOf(slug, live ?? NONE), [live, slug]);
  const programmes = usePrograms({
    ...(readers.programmes === undefined ? {} : { read: readers.programmes }), live: live ?? NONE, seen: live !== null,
  });
  const closedKey = open.map((r) => r.id).join(',');
  const closed = useClosedWaves(slug, closedKey, readers.find ?? readClosed);
  const card = open.length === 0 ? null : openCards(open, programmes.answer)[0] ?? null;
  const row = card?.row ?? (programmes.answer?.programmes ?? []).find((p) => p.slug === slug) ?? null;
  const { reload: reloadProgrammes } = programmes;
  const { retry: retryClosed, more: moreClosed } = closed;
  const reload = useCallback(() => { void reloadProgrammes(); retryClosed(); }, [reloadProgrammes, retryClosed]);
  return {
    open, card, row, rows: programmes.answer?.programmes ?? null, programmesAnswered: programmes.state !== 'loading', closed: closed.read,
    retryClosed, moreClosed, reload,
  };
}

/** The newest run the page can act on for the head's Resume: the newest open run, else the newest closed one read. */
function newestRun(view: ProgrammeRunsView): Pick<RunSummary, 'id' | 'program' | 'programTitle' | 'wave' | 'claimedBy' | 'project'> | null {
  const open = [...view.open].sort((a, b) => b.id - a.id)[0];
  if (open !== undefined) return open;
  if (view.closed.kind !== 'ok') return null;
  const closed = [...view.closed.runs].sort((a, b) => b.id - a.id)[0];
  return closed ?? null;
}

/** The head's run facts: the card's elements, the coordinator, the wave counts, a pending-close line per reason, and Resume. */
export function ProgrammeHeadFacts({ view, sessions, fleetFrameSeen, runsHeard, needs, quietMs, paused, nowMs, onResume }: {
  view: ProgrammeRunsView; sessions: readonly FleetSession[]; fleetFrameSeen: boolean; runsHeard: boolean;
  /** The one needs-you source's count for this programme, 0 for none. */
  needs: number; quietMs: number | null; paused: boolean; nowMs: number; onResume: () => void;
}): ReactNode {
  const { row, card, open } = view;
  if (row === null) return null;
  const byId = new Map(sessions.map((s) => [s.id, s] as const));
  const claimant = coordinatorOf({ claimedBy: row.claimedBy }, byId);
  const presence = coordinatorPresence(row.claimedBy, claimant, fleetFrameSeen);
  const word = card === null ? null : cardWord(motionState(row.lastMoveAt, nowMs, quietMs, paused), everyOpenRunStuck(card.open));
  const line = card === null ? '' : cardLine(card, nowMs);
  const coordinatorWord = row.claimedBy === null ? null : coordinatorFactWord(row.coordinatorGone, presence);
  const pending = (row.pendingClose ?? []).map((p) => ({ reason: p.reason, text: pendingCloseLine(p, nowMs) }));
  // Only omit the aggregate deadline when the reason rows account for every stalled run.
  const detailed = row.pendingClose?.reduce((n, p) => n + p.count, 0) ?? 0;
  const stuck = card?.open.filter((r) => r.stuck != null).length ?? 0;
  const target = newestRun(view);
  const resume = target !== null && row.claimedBy !== null
    && resumeShown({ state: open.length > 0 ? 'working' : 'done', ...(row.coordinatorGone === undefined ? {} : { coordinatorGone: row.coordinatorGone }) },
      presence, runsHeard ? open.length > 0 : null);
  const w = row.waves;
  const counts = [`${w.working} working`, `${w.waiting} waiting`, `${w.queued} queued`, `${w.done} done`, ...(w.failed > 0 ? [`${w.failed} failed`] : [])];
  return (
    <div className="pv-facts" data-testid="programme-facts">
      {word !== null && (
        <p className="pv-lamp"><span aria-hidden="true">{GLYPH[word]}</span> <span className="pv-word" data-word={word}>{word}</span></p>
      )}
      {needs > 0 && (
        <a className="pv-marker" href={waitingPath(row.slug)} onClick={inAppClick(waitingPath(row.slug))}>needs you · {needs}</a>
      )}
      {line !== '' && (stuck === 0 || detailed !== stuck) && <p className="pv-line">{line}</p>}
      <p className="pv-counts">{counts.join(' · ')}</p>
      {row.claimedBy !== null && (
        <p className="pv-coordinator">
          {'Coordinator: '}
          {claimant === null
            ? <span>{row.claimedBy}</span>
            : <a className="pv-coordinator-link" href={sessionPath(row.claimedBy)} onClick={inAppClick(sessionPath(row.claimedBy))}>{row.claimedBy}</a>}
          {coordinatorWord !== null && <span className="pv-coordinator-word">{` · ${coordinatorWord}`}</span>}
        </p>
      )}
      {pending.map((p) => <p key={p.reason} className="pv-pending" data-reason={p.reason}>{p.text}</p>)}
      {/* "Resume coordinator" since desktop polish wave 234: the header's lifecycle door has a Resume of its own (the programme's). */}
      {resume && <Button variant="ghost" className="pv-resume" aria-label={`Resume the coordinator of programme ${row.slug}`} onClick={onResume}>Resume coordinator</Button>}
    </div>
  );
}

/** The Resume sheet the head opens, for the newest run the page can act on. */
export function HeadResumeSheet({ open, onClose, view, sessions, fleetFrameSeen, title, project }: {
  open: boolean; onClose: () => void; view: ProgrammeRunsView; sessions: readonly FleetSession[]; fleetFrameSeen: boolean;
  title: string; project: string | null;
}): ReactNode {
  const target = open ? newestRun(view) : null;
  const claimedBy = view.row?.claimedBy ?? target?.claimedBy ?? null;
  const run = target === null ? null : { ...target, programTitle: title, claimedBy };
  // The programme's home project when a run names one, else the project of the run the sheet acts on.
  const heirsProject = project ?? target?.project ?? null;
  return (
    <ResumeSheet run={run} heirs={heirsProject === null ? [] : resumeHeirs(sessions, heirsProject, claimedBy, fleetFrameSeen)}
      onClose={onClose} onDone={view.reload} />
  );
}

// The Runs section moved to the Runs & claims tab's Runs panel (`RunsPanel.tsx`, desktop polish wave 235): a table with the
// reviews nested, the Finished fold paged through `useClosedWaves`' `more`, and Abandon still on a stuck row.
