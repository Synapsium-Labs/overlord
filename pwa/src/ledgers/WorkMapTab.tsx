// The programme screen's Work map tab (desktop polish wave 234; spec 2026-12-03 §3; it grew out of the Work card, programme work
// map WM3, D-8806, whose file this was). Ring L4: it draws what the deciders decided and decides nothing. `workTree.ts` builds the
// tree, says where it opens and what a filter keeps; `workTreeFolds.ts` remembers the operator's folds; `workTreeWords.ts` and
// `workMapWords.ts` hold every word. It keeps three pieces of local state: the folds for this visit (seeded from the memory), the
// filter, and which done folds are open.
//
// WHAT IT DRAWS, top to bottom: the goals panel (the screen's `goals` slot, handed the figures it needs), the documents slot (the
// screen's key documents panel, `ProgrammeDocsPanel`, wave 239; hidden and empty without one), the note over the last view when a read failed, the headline and outstanding
// line, the source line and the plan state's note, then the tree (phases, epics, checkpoints, tickets) under its filter row, or
// for a programme with no plan the work runs so far; then "Before the plan" and the initiative links. Everything the Work card
// drew is here: its epic strip became the tree's epic rows, its phase blocks the phase rows, its segmented bar the goals panel's
// Tickets bar, its folded "Done when" the goals panel's definition of done.
//
// The links are given, as they were to the card: `runHref` and `itemHref` are functions of an id, `epicHref` the epic's page.
//
// PROGRAMME CONSOLE C5 (spec 2026-12-15 §5.3, §5.3a). With `onOpenRun`, a ticket's current run is a live chip (its run state, its
// worker's state and its last move, `chips`) that opens the run drawer; with `onOpenBrief`, a ticket's name opens the ticket (its
// Linear issue, else its brief). A ticket, a checkpoint and an epic each carry a badge per open operator item that blocks it or a
// node under it (`blockingItemsOf`). Every decision is `liveChipWords.ts`'. D-9877: a chip whose run carries the stall watch's
// last alarm (`LiveChip.fallback`) has a secondary "Abandon run…" beside it, opening the run drawer at the abandon confirmation.
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button, TEXT_LINK, TextInput, TextLink, cn, useNow } from '@overlord/ui';
import type { PlanView, WorkItemView, WorkMapView } from '../../../shared/plan';
import { inAppClick } from '../fleet/settingsText';
import {
  CHECKPOINT_KIND_WORD, LAST_RUN_FAILED, NOTES, NOT_IN_PHASE_WORD, OPEN_EPIC, OPEN_IN_LINEAR, beforePlanLine, carriedTargetsOf,
  carriedWords, doneOnWords, evidenceWord, foldLabel, headline, initiativeNote, movedWords, outstandingLine,
  phaseHeading, phaseLine, readFailedNote, runLinkWord, sourceLine, statusWord, unreadableNote, untitledWords, wholeEpicLine, WORK_TITLE,
} from './workMapWords';
import {
  CLEAR_FILTER, EVIDENCE_WORD, FILTER_LABEL, FILTER_TEXT_LABEL, FILTER_WORDS, NOTHING_MATCHES, OTHER_TICKETS, RUNNING_MARK, WORK_MAP_NEEDS_SERVER,
  earlierRunsWords, epicCarriedWords, epicFigures, exactWhen, metAgoWords, phaseEpicsWords, pillWords, syncWords, wavesWords, type StateFilter,
} from './workTreeWords';
import { toneOf } from './stateTone';
import {
  epicCarriedFrom, filterTree, firstStarted, initialOpen, isOpenRow, progressOf, projectCountOf, workTreeOf, type RunFact, type TreeEpic, type TreeFilter,
  type TreeGroup, type TreePhase, type TreeTicket, type WorkTree,
} from './workTree';
import { foldsFor, rememberFold } from './workTreeFolds';
import { doneWhenSourceOf, heldViewOf, type DoneWhenSource, type WorkMapRead } from './workRead';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { openExternal } from '../lib/markdown';
import type { BriefTarget } from './BriefDrawer';
import { KeryxDrawer, type KeryxTarget } from './KeryxDrawer';
import { ticketNameLabel, ticketTargetOf } from './ticketTargetWords';
import type { DrawerTicket } from './RunDrawer';
import {
  RUN_DRAWER_WORDS, blockingBadgeWords, blockingItemsOf, chipLabel, chipParts, fallbackAbandonLabel, WORKER_STATE_TONE, type LiveChip,
} from './liveChipWords';
import './programmeWork.css';

/** What the goals panel needs from the work map: its two figures, the definition of done, the project count and, for the no-plan
 *  fallback, the headline that stands where the Tickets bar would. Null while no view is held. */
export interface GoalsFigures {
  readonly progress: ReturnType<typeof progressOf>;
  readonly doneWhen: WorkMapView['doneWhen'];
  readonly projects: number | null;
  readonly runsHeadline: string | null;
}

export interface WorkMapTabProps {
  slug: string;
  read: WorkMapRead;
  /** What the screen knows of each run (the runs frame and the closed waves), for the pills. */
  runs: ReadonlyMap<number, RunFact>;
  runHref: (runId: number) => string;
  itemHref: (itemId: number) => string | null;
  epicHref: (epicKey: string) => string | null;
  /** The goals panel, drawn by the screen with the figures this tab reads off the view and where its definition of done comes from. */
  goals: (figures: GoalsFigures | null, source: DoneWhenSource) => ReactNode;
  /** The key documents panel (`ProgrammeDocsPanel`, wave 239), drawn by the screen, which holds its read; the slot stays hidden
   *  and empty without it. */
  documents?: ReactNode;
  /** Programme console C5: the live chip of each run the runs frame holds (`liveChipOf`), by run id. */
  chips?: ReadonlyMap<number, LiveChip>;
  /** Opens the run drawer from a ticket's chip (with `'abandon'` from the chip's fallback act, at the abandon confirmation);
   *  absent, the run pill links the run page as before. */
  onOpenRun?: (runId: number, ticket: DrawerTicket | null, act?: 'abandon') => void;
  /** Opens a ticket's brief from its name when no Linear issue can be opened; absent, the name is text. */
  onOpenBrief?: (target: BriefTarget) => void;
}

const NO_FILTER: TreeFilter = { state: 'all', text: '' };
const FILTERS = Object.keys(FILTER_WORDS) as StateFilter[];

function Link({ href, children, className }: { href: string; children: ReactNode; className?: string }): ReactNode {
  return <TextLink href={href} onClick={inAppClick(href)} className={className}>{children}</TextLink>;
}
const Fact = ({ children }: { children: ReactNode }): ReactNode => <span className="wk-fact">{children}</span>;

/** A state word as a pill in its tone (`STATE_TONE`, the one table). */
const StatePill = ({ word, label }: { word: string; label: string }): ReactNode =>
  <span className="pw-pill" data-tone={toneOf(word)}>{label}</span>;

interface Ctx {
  readonly now: number;
  readonly filtering: boolean;
  readonly running: string | null;
  readonly open: (rowKey: string) => boolean;
  readonly toggle: (rowKey: string) => void;
  readonly runHref: WorkMapTabProps['runHref'];
  readonly itemHref: WorkMapTabProps['itemHref'];
  readonly epicHref: WorkMapTabProps['epicHref'];
  readonly carriedTo: (phaseKey: string) => readonly number[];
  readonly chips: ReadonlyMap<number, LiveChip>;
  readonly onOpenRun: WorkMapTabProps['onOpenRun'];
  readonly onOpenBrief: WorkMapTabProps['onOpenBrief'];
  /** C7: the programme's project's tracker (the plan read's), and the Keryx drawer's opener, which this tab hosts. */
  readonly tracker: PlanView['tracker'] | null;
  readonly onOpenKeryx: (t: KeryxTarget) => void;
}

const NO_CHIPS: ReadonlyMap<number, LiveChip> = new Map();

/** One badge per open operator item, each linking to its item where the page can open it (C5). */
function Badges({ ids, ctx }: { ids: readonly number[]; ctx: Ctx }): ReactNode {
  if (ids.length === 0) return null;
  return (
    <span className="pw-pills pw-badges" data-blocking={ids.join(' ')}>
      {ids.map((id) => {
        const href = ctx.itemHref(id);
        const label = <span className="pw-run-label" data-tone="warning">{blockingBadgeWords(id)}</span>;
        return href === null
          ? <span key={id} className="pw-badge">{label}</span>
          : <a key={id} href={href} onClick={inAppClick(href)} className={cn(GHOST_ANCHOR, 'pw-run pw-badge')}>{label}</a>;
      })}
    </span>
  );
}
/** The items under a group: each ticket's own. */
const itemsOfTickets = (tickets: readonly TreeTicket[]): number[][] => tickets.map((t) => t.item.itemIds);

/** A ticket's name (C5): the Linear issue in a new tab, or a control that opens its brief; text when the screen gave no opener. */
function TicketName({ t, ctx }: { t: TreeTicket; ctx: Ctx }): ReactNode {
  const it = t.item;
  const title = it.title ?? untitledWords(it);
  if (ctx.onOpenBrief === undefined) return <span className="wk-ticket-title">{title}</span>;
  const open = ctx.onOpenBrief;
  // C7 (D-9818): the one reader, with the programme's project's tracker.
  const target = ticketTargetOf(t.ticket, ctx.tracker);
  if (target.kind === 'linear' || target.kind === 'jira') {
    const url = target.url;
    return <TextLink href={url} onClick={(e) => openExternal(e, url)} className="wk-ticket-link" aria-label={ticketNameLabel(it.key, target)}>{title}</TextLink>;
  }
  return (
    <button type="button" className={cn(TEXT_LINK, 'wk-ticket-name')} aria-label={ticketNameLabel(it.key, target)}
      onClick={() => (target.kind === 'keryx'
        ? ctx.onOpenKeryx({ product: target.product, key: target.key, title, href: target.href })
        : open({
          key: it.key, title, epic: it.epic?.title ?? null, checkpoint: t.ticket?.checkpoint ?? null, runId: it.runId, note: target.note,
        }))}>{title}</button>
  );
}

/** The fold control of a row: the whole head is one button (44 px tall), with the state the row's region is in. `aria-controls`
 *  names the region only while it is drawn (review 4952 C7). While a filter is on (`disabled`) every row is open to show its
 *  matches, so the head is disabled for that time: a tap neither folds it nor writes the fold memory, and once the filter clears
 *  each row is as the operator left it (review 4952 F4). `aria-disabled`, not `disabled`, so the head stays in the tab order.
 *  Exported for the key documents panel (`ProgrammeDocsPanel.tsx`, wave 239), the one other fold drawn on this tab. */
export function FoldHead({ rowKey, open, onToggle, children, regionId, disabled = false }: {
  rowKey: string; open: boolean; onToggle: (rowKey: string) => void; children: ReactNode;
  /** The region's id, or null for a row whose open region draws nothing (an epic with no groups). */
  regionId: string | null; disabled?: boolean;
}): ReactNode {
  return (
    <Button variant="ghost" size="fit" className="pw-fold" aria-expanded={open} aria-controls={open && regionId !== null ? regionId : undefined} data-fold={rowKey}
      aria-disabled={disabled ? 'true' : undefined} onClick={() => { if (!disabled) onToggle(rowKey); }}>
      <span className="pw-caret" aria-hidden="true">{open ? '▾' : '▸'}</span>
      {children}
    </Button>
  );
}

/** The facts the Work card drew on a row, less its run link and last-failed link, which the run pills now carry. */
function TicketFacts({ t, ctx }: { t: TreeTicket; ctx: Ctx }): ReactNode {
  const it = t.item;
  const here = t.phaseKey === null ? undefined : it.phases.find((p) => p.key === t.phaseKey);
  return (
    <span className="wk-facts">
      {t.carriedOut && here?.carriedTo != null && <Fact>{carriedWords.to(here.carriedTo.number)}</Fact>}
      {t.carriedOut && <Fact>{carriedWords.now(it.status)}</Fact>}
      {it.reason !== null && it.reason !== '' && <Fact>{it.reason}</Fact>}
      {here?.carriedFrom.map((f) => <Fact key={f.key}>{carriedWords.from(f)}</Fact>)}
      {/* C5: the live chip says the last move when it holds one, so the fact is not said twice. */}
      {typeof it.lastMoveAt === 'number' && it.runId !== null && !(ctx.onOpenRun !== undefined && typeof ctx.chips.get(it.runId)?.lastMoveAt === 'number')
        && <Fact>{movedWords(it.lastMoveAt, ctx.now)}</Fact>}
      {it.status === 'done' && it.doneAt !== null && <Fact>{doneOnWords(it.doneAt)}</Fact>}
    </span>
  );
}

/** One ticket: key, title, status, project, its Linear identifier, its sync, and one pill per run the read names. */
function TicketRow({ t, ctx }: { t: TreeTicket; ctx: Ctx }): ReactNode {
  const it = t.item;
  const word = t.carriedOut ? carriedWords.status : it.status;
  const sync = t.ticket === null ? null : syncWords(t.ticket.sync, t.ticket.syncWord);
  const running = ctx.running === t.rowKey;
  return (
    <li className="wk-row pw-ticket" data-ticket={it.key} data-row={t.rowKey} data-status={word} data-running={running ? 'true' : undefined}>
      <span className="wk-status"><StatePill word={word} label={t.carriedOut ? carriedWords.status : statusWord(it.status)} /></span>
      <span className="wk-what">
        <span className="pw-key">{it.key}</span>
        <TicketName t={t} ctx={ctx} />
        {running && <span className="pw-running">{RUNNING_MARK}</span>}
        {t.ticket !== null && t.ticket.project !== '' && <span className="pw-project">{t.ticket.project}</span>}
        {t.ticket?.identifier != null && (t.ticket.url !== null
          ? <TextLink href={t.ticket.url} className="pw-identifier-link">{t.ticket.identifier}</TextLink>
          : <span className="pw-identifier">{t.ticket.identifier}</span>)}
        {sync !== null && <span className="pw-sync">{sync}</span>}
      </span>
      <TicketFacts t={t} ctx={ctx} />
      <Badges ids={blockingItemsOf(it.itemIds, [])} ctx={ctx} />
      {t.pills.length > 0 && (
        <span className="pw-pills">
          {/* The pills run oldest first, so the count of the runs older than the first one drawn leads them. */}
          {t.earlierRuns > 0 && <span className="pw-earlier">{earlierRunsWords(t.earlierRuns)}</span>}
          {t.pills.map((p) => {
            // C5: the ticket's current run is its live chip, opening the run drawer, when the screen gave a drawer.
            const chip = ctx.chips.get(p.runId);
            const openRun = ctx.onOpenRun;
            if (openRun !== undefined && p.runId === it.runId) {
              const parts = chip === undefined ? [pillWords(p)] : chipParts(chip, ctx.now);
              const drawerTicket: DrawerTicket = { key: it.key, title: it.title ?? untitledWords(it), state: t.ticket?.state ?? null };
              return (
                <Fragment key={p.runId}>
                  <Button variant="ghost" size="fit" className="pw-chip" data-chip={p.runId}
                    aria-label={chipLabel(p.runId, parts)}
                    onClick={() => openRun(p.runId, drawerTicket)}>
                    <span data-tone={toneOf(chip?.state ?? p.state ?? 'unknown')} className="pw-run-label">{parts[0]}</span>
                    {chip !== undefined && <span data-tone={toneOf(WORKER_STATE_TONE[chip.worker])} className="pw-run-label" data-worker={chip.worker}>{parts[1]}</span>}
                    {chip !== undefined && parts[2] !== undefined && <span className="pw-run-label">{parts[2]}</span>}
                  </Button>
                  {chip?.fallback === true && (
                    <Button variant="danger-ghost" size="fit" className="pw-chip-abandon" data-fallback={p.runId}
                      aria-label={fallbackAbandonLabel(p.runId)} onClick={() => openRun(p.runId, drawerTicket, 'abandon')}>
                      {RUN_DRAWER_WORDS.abandonFallback}
                    </Button>
                  )}
                </Fragment>
              );
            }
            // A run pill is a stand-alone control, so it is built as the Waiting card's ghost anchors are (`GHOST_ANCHOR`): the
            // ghost button's tap floor, focus ring and hover, never an inline text link (review 4952 F5).
            const href = ctx.runHref(p.runId);
            return (
              <a key={p.runId} href={href} onClick={inAppClick(href)} className={cn(GHOST_ANCHOR, 'pw-run')}>
                <span data-tone={p.state === null ? 'neutral' : toneOf(p.state)} className="pw-run-label">{pillWords(p)}</span>
              </a>
            );
          })}
        </span>
      )}
    </li>
  );
}

/** A group's tickets: outstanding first, carried ones next, then the done ones folded into one counted line ("5 done") that
 *  renders nothing until opened. While a filter is on, every match is drawn, done ones included. */
function Tickets({ tickets, ctx, foldKey }: { tickets: readonly TreeTicket[]; ctx: Ctx; foldKey: string }): ReactNode {
  const [doneOpen, setDoneOpen] = useState(false);
  const regionId = useId();
  if (ctx.filtering) return <ul className="wk-rows">{tickets.map((t) => <TicketRow key={t.rowKey} t={t} ctx={ctx} />)}</ul>;
  const open = tickets.filter((t) => !t.carriedOut && t.item.group !== 'done');
  const carried = tickets.filter((t) => t.carriedOut);
  const done = tickets.filter((t) => !t.carriedOut && t.item.group === 'done');
  return (
    <>
      {(open.length > 0 || carried.length > 0) && (
        <ul className="wk-rows">{[...open, ...carried].map((t) => <TicketRow key={t.rowKey} t={t} ctx={ctx} />)}</ul>
      )}
      {done.length > 0 && (
        <div className="wk-done" data-fold-done={foldKey}>
          <FoldHead rowKey={foldKey} open={doneOpen} onToggle={() => setDoneOpen((o) => !o)} regionId={regionId}>
            <span>{foldLabel(done.length)}</span>
          </FoldHead>
          {doneOpen && <ul id={regionId} className="wk-rows">{done.map((t) => <TicketRow key={t.rowKey} t={t} ctx={ctx} />)}</ul>}
        </div>
      )}
    </>
  );
}

/** A checkpoint's evidence, opened on click: its pull request, item or path, in the Work card's words. */
function Evidence({ g, ctx }: { g: TreeGroup; ctx: Ctx }): ReactNode {
  const cp = g.checkpoint!;
  if (cp.state !== 'met' || cp.evidence === null) return null;
  const ev = cp.evidence;
  const href = 'itemId' in ev ? ctx.itemHref(ev.itemId) : null;
  // The exact time it was met rides here too, as a <time>: the row's "met 2d ago" carries it as a title, which no touch shows
  // (review 4952 C7).
  return (
    <details className="pw-evidence">
      <summary>{EVIDENCE_WORD}</summary>
      {href !== null ? <Link href={href}>{evidenceWord(ev)}</Link> : <span className="wk-cp-facts">{evidenceWord(ev)}</span>}
      {cp.metAt !== null && <time className="pw-met-at" dateTime={new Date(cp.metAt).toISOString()}>{exactWhen(cp.metAt)}</time>}
    </details>
  );
}

/** A checkpoint (key, title, state, kind, when it was met, its evidence) or "Other tickets", and its tickets. */
function GroupRow({ g, ctx, showOther }: { g: TreeGroup; ctx: Ctx; showOther: boolean }): ReactNode {
  const regionId = useId();
  const open = ctx.filtering || ctx.open(g.rowKey);
  if (g.kind === 'other' && !showOther) return <Tickets tickets={g.tickets} ctx={ctx} foldKey={`done:${g.rowKey}`} />;
  const cp = g.checkpoint;
  return (
    <li className={cn('pw-group', cp !== null && 'wk-cp')} data-row={g.rowKey} data-checkpoint={cp?.key}>
      <div className="pw-head">
        <FoldHead rowKey={g.rowKey} open={open} onToggle={ctx.toggle} regionId={regionId} disabled={ctx.filtering}>
          {cp === null
            ? <span className="pw-title">{OTHER_TICKETS}</span>
            : (
              <>
                <span className="pw-key">{cp.key}</span>
                <span className="wk-cp-title pw-title">{cp.title}</span>
                <StatePill word={cp.state} label={cp.state} />
                <span className="pw-kind">{Object.hasOwn(CHECKPOINT_KIND_WORD, cp.kind) ? CHECKPOINT_KIND_WORD[cp.kind] : cp.kind}</span>
              </>
            )}
        </FoldHead>
        {cp !== null && cp.state === 'met' && cp.metAt !== null && (
          <span className="pw-right" title={exactWhen(cp.metAt)}>{metAgoWords(cp.metAt, ctx.now)}</span>
        )}
        {cp !== null && cp.url !== null && <TextLink href={cp.url} className="pw-aside">{OPEN_IN_LINEAR}</TextLink>}
        {cp !== null && <Badges ids={blockingItemsOf(cp.itemId === undefined ? [] : [cp.itemId], itemsOfTickets(g.tickets))} ctx={ctx} />}
      </div>
      {cp !== null && <Evidence g={g} ctx={ctx} />}
      {open && <div id={regionId}><Tickets tickets={g.tickets} ctx={ctx} foldKey={`done:${g.rowKey}`} /></div>}
    </li>
  );
}

/** An epic row: key, title, state, project, waves, sync, and on the right a small bar and "d/n done". */
function EpicRow({ e, ctx }: { e: TreeEpic; ctx: Ctx }): ReactNode {
  const regionId = useId();
  const open = ctx.filtering || ctx.open(e.rowKey);
  const done = e.work?.done ?? 0;
  const total = e.work?.total ?? 0;
  const waves = e.plan === null ? null : wavesWords(e.plan.waves);
  const sync = e.plan === null ? null : syncWords(e.plan.sync, e.plan.syncWord);
  const epicLink = e.key === null ? null : ctx.epicHref(e.key);
  const showOther = e.groups.some((g) => g.kind === 'checkpoint');
  const carriedFrom = epicCarriedWords(epicCarriedFrom(e));
  return (
    <li className="pw-epic" data-row={e.rowKey} data-epic={e.key ?? undefined}>
      <div className="pw-head">
        <FoldHead rowKey={e.rowKey} open={open} onToggle={ctx.toggle} regionId={e.groups.length > 0 ? regionId : null} disabled={ctx.filtering}>
          {e.key !== null && <span className="pw-key">{e.key}</span>}
          <span className="pw-title">{e.title}</span>
          {e.plan !== null && <StatePill word={e.plan.state} label={e.plan.state} />}
          {e.work?.dropped === true && e.plan === null && <StatePill word="dropped" label="dropped" />}
        </FoldHead>
        <span className="pw-right">
          <span className="pw-minibar" aria-hidden="true"><span className="pw-minifill" style={{ inlineSize: `${total === 0 ? 0 : (100 * done) / total}%` }} /></span>
          <span className="pw-figures">{epicFigures(done, total)}</span>
        </span>
        <Badges ids={blockingItemsOf([], e.groups.flatMap((g) => [...(g.checkpoint?.itemId === undefined ? [] : [[g.checkpoint.itemId]]), ...itemsOfTickets(g.tickets)]))} ctx={ctx} />
      </div>
      <p className="pw-sub">
        {e.plan !== null && e.plan.project !== '' && <span className="pw-project">{e.plan.project}</span>}
        {waves !== null && <span className="pw-waves">{waves}</span>}
        {sync !== null && <span className="pw-sync">{sync}</span>}
        {carriedFrom !== null && <span className="pw-carried">{carriedFrom}</span>}
        {epicLink !== null && <Link href={epicLink}>{OPEN_EPIC}</Link>}
        {e.work?.url != null && <TextLink href={e.work.url}>{OPEN_IN_LINEAR}</TextLink>}
      </p>
      {open && e.groups.length > 0 && (
        <ul id={regionId} className="pw-groups">{e.groups.map((g) => <GroupRow key={g.rowKey} g={g} ctx={ctx} showOther={showOther} />)}</ul>
      )}
    </li>
  );
}

/** A phase row's heading and its title: one spelling each, shared by a phase and the "not in a phase" group. */
const PHASE_HEAD = 'wk-phase-head pw-head';
const PHASE_TITLE = 'wk-phase-title pw-title';

/** A phase row: "Phase 2 · title", its line (finished date, counts, carried), "n epics"; its summary and whole epics inside. */
function PhaseRow({ p, ctx, view }: { p: TreePhase; ctx: Ctx; view: WorkMapView }): ReactNode {
  const regionId = useId();
  const open = ctx.filtering || ctx.open(p.rowKey);
  const whole = wholeEpicLine(view.epics.filter((e) => p.phase.wholeEpics.includes(e.key)));
  return (
    <section className="wk-phase pw-phase" data-phase={p.phase.key} data-row={p.rowKey}>
      <h3 className={PHASE_HEAD}>
        <FoldHead rowKey={p.rowKey} open={open} onToggle={ctx.toggle} regionId={regionId} disabled={ctx.filtering}>
          <span className={PHASE_TITLE}>{phaseHeading(p.phase)}</span>
          <span className="wk-phase-line">{phaseLine(p.phase, ctx.carriedTo(p.phase.key))}</span>
        </FoldHead>
        <span className="pw-right">{phaseEpicsWords(p.epics.length)}</span>
      </h3>
      {open && (
        <div id={regionId}>
          {p.phase.summary !== '' && <p className="wk-summary">{p.phase.summary}</p>}
          {whole !== null && <p className="wk-whole">{whole}</p>}
          <ul className="pw-epics">{p.epics.map((e) => <EpicRow key={e.rowKey} e={e} ctx={ctx} />)}</ul>
        </div>
      )}
    </section>
  );
}

const NOT_IN_KEY = 'group:not-in-phase';

function TreeView({ tree, ctx, view }: { tree: WorkTree; ctx: Ctx; view: WorkMapView }): ReactNode {
  const regionId = useId();
  const notInOpen = ctx.filtering || ctx.open(NOT_IN_KEY);
  return (
    <div className="pw-tree">
      {tree.phases.map((p) => <PhaseRow key={p.rowKey} p={p} ctx={ctx} view={view} />)}
      {tree.topEpics.length > 0 && <ul className="pw-epics">{tree.topEpics.map((e) => <EpicRow key={e.rowKey} e={e} ctx={ctx} />)}</ul>}
      {tree.notInPhase.length > 0 && (
        <section className="wk-nophase pw-phase" data-row={NOT_IN_KEY}>
          <h3 className={PHASE_HEAD}>
            <FoldHead rowKey={NOT_IN_KEY} open={notInOpen} onToggle={ctx.toggle} regionId={regionId} disabled={ctx.filtering}>
              <span className={PHASE_TITLE}>{NOT_IN_PHASE_WORD}</span>
            </FoldHead>
            <span className="pw-right">{phaseEpicsWords(tree.notInPhase.length)}</span>
          </h3>
          {notInOpen && <ul id={regionId} className="pw-epics">{tree.notInPhase.map((e) => <EpicRow key={e.rowKey} e={e} ctx={ctx} />)}</ul>}
        </section>
      )}
    </div>
  );
}

/** The filter row: All, Open, Started, Waiting on you, Failed, and a text box over keys and titles. */
function FilterRow({ filter, onFilter, textRef }: {
  filter: TreeFilter; onFilter: (f: TreeFilter) => void; textRef: RefObject<HTMLInputElement | null>;
}): ReactNode {
  return (
    <div className="pw-filter" role="group" aria-label={FILTER_LABEL}>
      <div className="pw-segments">
        {FILTERS.map((s) => (
          <Button key={s} variant="ghost" size="fit" className="pw-segment" aria-pressed={filter.state === s}
            onClick={() => onFilter({ ...filter, state: s })}>{FILTER_WORDS[s]}</Button>
        ))}
      </div>
      <TextInput ref={textRef} className="pw-filter-text" type="search" aria-label={FILTER_TEXT_LABEL} placeholder={FILTER_TEXT_LABEL}
        value={filter.text} onChange={(ev) => onFilter({ ...filter, text: ev.target.value })} />
    </div>
  );
}

/** One row of the no-plan fallback (a work run): its status, title and the Work card's facts, its run link included. */
function RunRow({ it, ctx }: { it: WorkItemView; ctx: Ctx }): ReactNode {
  return (
    <li className="wk-row" data-ticket={it.key} data-status={it.status}>
      <span className="wk-status"><StatePill word={it.status} label={statusWord(it.status)} /></span>
      <span className="wk-what"><span className="wk-ticket-title">{it.title ?? untitledWords(it)}</span></span>
      <span className="wk-facts">
        {it.reason !== null && it.reason !== '' && <Fact>{it.reason}</Fact>}
        {it.runId !== null && <Fact><Link href={ctx.runHref(it.runId)}>{runLinkWord(it.runId)}</Link></Fact>}
        {typeof it.lastMoveAt === 'number' && it.runId !== null && <Fact>{movedWords(it.lastMoveAt, ctx.now)}</Fact>}
        {it.status === 'not-started' && it.lastFailedRunId !== null && <Fact><Link href={ctx.runHref(it.lastFailedRunId)}>{LAST_RUN_FAILED}</Link></Fact>}
        {it.status === 'done' && it.doneAt !== null && <Fact>{doneOnWords(it.doneAt)}</Fact>}
      </span>
    </li>
  );
}

function RunFold({ rows, group, ctx }: { rows: readonly WorkItemView[]; group: 'done' | 'failed'; ctx: Ctx }): ReactNode {
  return rows.length === 0 ? null : (
    <details className="wk-done">
      <summary>{foldLabel(rows.length, group)}</summary>
      <ul className="wk-rows">{rows.map((it) => <RunRow key={it.key} it={it} ctx={ctx} />)}</ul>
    </details>
  );
}

/** The no-plan fallback: the work runs so far, outstanding first, done and failed folded (spec 2026-11-16 §5.1). */
function RunsList({ runs, ctx }: { runs: readonly WorkItemView[]; ctx: Ctx }): ReactNode {
  return (
    <div className="wk-runs">
      <ul className="wk-rows">{runs.filter((r) => r.group !== 'done' && r.group !== 'failed').map((r) => <RunRow key={r.key} it={r} ctx={ctx} />)}</ul>
      <RunFold rows={runs.filter((r) => r.group === 'done')} group="done" ctx={ctx} />
      <RunFold rows={runs.filter((r) => r.group === 'failed')} group="failed" ctx={ctx} />
    </div>
  );
}

/** One line per workspace: a link to its initiative where the plan is bound, the note where initiatives are off. */
function Initiatives({ view }: { view: WorkMapView }): ReactNode {
  if (view.initiatives.length === 0) return null;
  const several = view.initiatives.length > 1;
  return (
    <ul className="wk-initiatives">
      {view.initiatives.map((i) => {
        const note = initiativeNote(i.state);
        const label = several ? `${i.workspaceId}: ` : '';
        if (i.url === null && note === null) return null;
        return (
          <li key={i.workspaceId} className="wk-initiative">
            {i.url !== null ? <>{label}<TextLink href={i.url}>{OPEN_IN_LINEAR}</TextLink></> : `${label}${note}`}
          </li>
        );
      })}
    </ul>
  );
}

/** The operator's folds for this programme: read once per programme on arrival, written on each toggle; a toggle the store
 *  refuses still folds for the visit. */
function useFolds(slug: string): { stored: ReadonlyMap<string, boolean>; toggle: (rowKey: string, now: boolean) => void } {
  const [held, setHeld] = useState<{ slug: string; stored: ReadonlyMap<string, boolean> }>(() => ({ slug, stored: foldsFor(slug) }));
  const stored = held.slug === slug ? held.stored : foldsFor(slug);
  const toggle = useCallback((rowKey: string, now: boolean) => {
    rememberFold(slug, rowKey, !now);
    setHeld((h) => {
      const base = h.slug === slug ? h.stored : foldsFor(slug);
      return { slug, stored: new Map(base).set(rowKey, !now) };
    });
  }, [slug]);
  return { stored, toggle };
}

function Body({ slug, view, plan, readAt, runs, runHref, itemHref, epicHref, chips, onOpenRun, onOpenBrief }: {
  slug: string; view: WorkMapView; plan: Parameters<typeof workTreeOf>[1]; readAt: number;
} & Pick<WorkMapTabProps, 'runs' | 'runHref' | 'itemHref' | 'epicHref' | 'chips' | 'onOpenRun' | 'onOpenBrief'>): ReactNode {
  const now = useNow(30_000);
  const [filter, setFilter] = useState<TreeFilter>(NO_FILTER);
  const tree = useMemo(() => workTreeOf(view, plan, runs), [view, plan, runs]);
  const [keryx, setKeryx] = useState<KeryxTarget | null>(null);
  const initial = useMemo(() => initialOpen(tree), [tree]);
  const running = useMemo(() => firstStarted(tree), [tree]);
  const shown = useMemo(() => filterTree(tree, filter), [tree, filter]);
  const { stored, toggle } = useFolds(slug);
  const carried = useMemo(() => new Map(view.phases.map((p) => [p.key, carriedTargetsOf(p, view.items)])), [view]);
  const ctx: Ctx = {
    now, filtering: shown.active, running,
    open: (k) => isOpenRow(k, initial, stored),
    toggle: (k) => toggle(k, isOpenRow(k, initial, stored)),
    runHref, itemHref, epicHref,
    carriedTo: (k) => carried.get(k) ?? [],
    chips: chips ?? NO_CHIPS, onOpenRun, onOpenBrief, tracker: plan?.tracker ?? null, onOpenKeryx: setKeryx,
  };
  // The first started ticket is scrolled into view once on arrival (per programme), never again on a re-read.
  const scrolled = useRef<string | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (running === null || scrolled.current === slug) return;
    scrolled.current = slug;
    const row = treeRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(running)}"]`);
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [running, slug]);
  const head = headline(view);
  const outstanding = outstandingLine(view);
  const note = view.source === 'runs' ? NOTES.noPlan
    : view.source === 'declared-empty' ? NOTES.declaredEmpty
      : view.phases.length === 0 && view.items.some((i) => i.group !== 'dropped') ? NOTES.noPhases : null;
  const hasTree = view.source !== 'runs' && (tree.phases.length > 0 || tree.notInPhase.length > 0 || tree.topEpics.length > 0);
  return (
    <>
      {head !== null && <p className="wk-headline">{head}</p>}
      {outstanding !== null && <p className="wk-outstanding">{outstanding}</p>}
      <p className="wk-source">{sourceLine(view, readAt, now)}</p>
      {note !== null && <p className="wk-note">{note}</p>}
      {view.source === 'runs' && view.runs !== null && <RunsList runs={view.runs.items} ctx={ctx} />}
      {hasTree && (
        <div ref={treeRef}>
          <FilterRow filter={filter} onFilter={setFilter} textRef={textRef} />
          {/* The status region is mounted empty, so its words are announced when a filter matches nothing; Clear takes its
              button away, so focus goes to the text box (review 4952 C7). */}
          <p className="pw-nomatch" role="status">
            {shown.empty && (
              <>
                {NOTHING_MATCHES}{' '}
                <Button variant="ghost" size="fit" onClick={() => { setFilter(NO_FILTER); textRef.current?.focus(); }}>{CLEAR_FILTER}</Button>
              </>
            )}
          </p>
          {!shown.empty && <TreeView tree={shown.tree} ctx={ctx} view={view} />}
        </div>
      )}
      {view.beforePlan !== null && <p className="wk-before">{beforePlanLine(view.beforePlan.runs)}</p>}
      <Initiatives view={view} />
      <KeryxDrawer target={keryx} onClose={() => setKeryx(null)} />
    </>
  );
}

/** The figures the goals panel reads off a view. */
export function goalsFiguresOf(view: WorkMapView, plan: Parameters<typeof projectCountOf>[0]): GoalsFigures {
  return { progress: progressOf(view), doneWhen: view.doneWhen, projects: projectCountOf(plan), runsHeadline: view.source === 'runs' ? headline(view) : null };
}

export function WorkMapTab({ slug, read, runs, runHref, itemHref, epicHref, goals, documents, chips, onOpenRun, onOpenBrief }: WorkMapTabProps): ReactNode {
  const card = read.state === 'card' ? read : null;
  // `{ unreadable }` is the server's word, `{ readFailed }` the page's: each draws the note over the last view the page holds.
  const work = card?.answer ?? null;
  const note = work === null ? null : 'unreadable' in work ? unreadableNote(work.unreadable) : 'readFailed' in work ? readFailedNote(work.readFailed) : null;
  const view = work === null ? null : heldViewOf(work);
  const plan = card?.plan ?? null;
  const figures = useMemo(() => (view === null ? null : goalsFiguresOf(view, plan)), [view, plan]);
  return (
    <div className="wk-card pw-map" data-work={read.state}>
      {goals(figures, doneWhenSourceOf(read))}
      {/* The documents slot: the key documents panel (the programme's key specs and plans, folded), when the screen hands one. */}
      <div className="pw-docs-slot" data-slot="programme-documents" hidden={documents === undefined}>{documents}</div>
      {/* The tree's own heading, after the goals panel's, so a screen reader can jump to the work (review 4952 C7). */}
      <h2 className="pw-work-head">{WORK_TITLE}</h2>
      {read.state === 'absent' && <p className="wk-note">{WORK_MAP_NEEDS_SERVER}</p>}
      {note !== null && <p className="wk-note wk-unreadable" role="alert">{note}</p>}
      {view !== null && card !== null && (
        <Body slug={slug} view={view} plan={plan} readAt={card.readAt} runs={runs} runHref={runHref} itemHref={itemHref} epicHref={epicHref}
          chips={chips} onOpenRun={onOpenRun} onOpenBrief={onOpenBrief} />
      )}
    </div>
  );
}
