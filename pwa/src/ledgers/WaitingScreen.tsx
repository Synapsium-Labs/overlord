// The combined "Waiting on you" list (desktop-polish PL5a, D-7712; spec §2; the prototype's view 1), the ONE Waiting on you
// page since PL11 (D-7986, D29): a programme's chip and Goals page open it filtered to that programme. Pure over what the shell
// holds: the waiting view (`null` until the first frame or read), the fleet's sessions (their questions join the list from
// the `attention` bucket, so nothing new is stored for them; the sessions stopped on a usage limit with no account to take them
// join the same way, from their `limitWait` record, D-8123) and runs, and the page clock. It routes nowhere itself: the
// shell passes what opening an item or a session does, so this file imports no route (ring L4, no decisions: every
// grouping, count and label is `ledgerWords.ts`'s).
import { useState, type MouseEvent, type ReactNode } from 'react';
import { BareRow, Button, TextLink } from '@overlord/ui';
import type { FleetSession, RunSummary } from '../../../shared/api';
import { WAITS_ON_WORDS, type ItemView, type WaitingView } from '../../../shared/ledgers';
import { itemPlainLines, itemPlainText } from '../../../shared/itemText';
import { capWaiting, reviewCapOf } from '../fleet/reviewCapWords';
import { fleetHues } from '../fleet/programmeBoxes';
import { programmeTitle, programWave, waveOfWords } from '../fleet/runWords';
import {
  CLEARED_HEADING, CLEARED_SHOWN, MENTIONS_WORD, SHOW_FEWER_WORD, clearedCountWord, clearedGroups, clearedTrail, itemNumber, mentionWord, showAllWord, EMPTY_WORD, KIND_WORD, NO_FRAME_WORD, NO_PROGRAMME_WORD, QUESTION_PILL_WORD, QUESTION_WORD,
  COMBINED_LIST, NO_PROGRAMME_FILTER, REVIEW_CAP_WORD, ageWords, cameBack, cameBackNote, groupByProgramme, itemPills, limitRows, listGroups,
  openRunsOf, programmeIsLive, questionRows, resolveList, shownSummary, summaryWords, type ClearedEntry, type ItemList, type ProgrammeGroup,
  type QuestionRow, type Row,
} from './ledgerWords';
import { SpecLink } from './GoalsPanel';
import { LimitWaitRow } from './LimitWaitRow';
import { RowMain, RowMeta } from './rowParts';
import { ItemControls, LiftCapControl, carriesControls, useItemActs, type ItemActs } from './ItemActs';
import { homeProjectOf, mentionLinks, programmeSpecHref, type ObjectLinks } from './ledgerLinks';
import type { RepoSlugs } from './useRepoSlug';
import { openExternal } from '../lib/markdown';
import { useTabLink } from '../lib/useTabLink';
import { AnswerMarkBoxes } from './AnswerMarkBox';
import { ASK_HOW_WORD, ASK_NO_TEXT_WORD, askMarksFor, askRowsOf } from './answerMarkWords';
import { classLabel, classMixLine } from './askClassWords';
import type { AskMarkRow } from '../../../shared/answerMarks';
import { ParkedApprovals } from './ParkedApprovals';
import { ReadinessLine } from '../overlord/ReadinessLine';
import { LabelCards } from '../labels/LabelCards';
import './ledgers.css';

export interface WaitingScreenProps {
  /** `null` until the first `waiting` frame or `GET /api/waiting` answer: "not heard yet" is not "nothing waits". */
  readonly view: WaitingView | null;
  /** The fleet's sessions, or `null` before the first fleet frame and with no saved rows to draw: a list without its
   *  sessions' questions is not "nothing needs you", so the screen then says it is waiting (review 1359 F3). Before the
   *  fleet frame, the route may pass the rows the fleet snapshot saved on this device, never as a fact: always with
   *  `notCurrent` saying they are the device's (console speed C4, spec D16), and never when nothing was saved (review
   *  1556 R1). */
  readonly sessions: readonly FleetSession[] | null;
  /** The runs, or `null` before the runs frame: a programme is not called ended on runs this page has not heard. */
  readonly runs: readonly RunSummary[] | null;
  /** Why no list will come (this box has no coordination database), in words; shown in place of the waiting line. */
  readonly unavailable?: string | null;
  /** Present when the list or the rows given are the device's saved copy, not live (console speed, Task C4; spec §2.6,
   *  D16): the line saying so, in words. The screen draws what it is given with this line above it, where the waiting line
   *  stands with nothing to draw. Absent, the list is live. */
  readonly notCurrent?: string;
  /** The page clock, epoch ms: every age is read against it, so the screen reads no clock of its own. */
  readonly now: number;
  /** The side rail's filter as the URL names it (plan PL9): a programme's slug, `NO_PROGRAMME_FILTER` for the sessions in no
   *  programme, absent or `null` for every programme. It is the filter, not its first value: the screen keeps no copy, so a door
   *  tap, a reload and Back all draw what the URL says (fix round 1, F5). */
  readonly programme?: string | null;
  /** Told the operator's pick in the side rail, in the same words (`null` for every programme), so the route writes it into the
   *  URL, which hands it back as `programme`. Absent, the rail draws the filter it is given and a pick changes nothing. */
  readonly onFilter?: (programme: string | null) => void;
  /** Opens an item, naming the list it is opened from (plan PL9): the item's previous and next follow that list. */
  readonly onOpenItem: (id: number, list: ItemList) => void;
  readonly onOpenSession: (id: string) => void;
  /** The page of an item a card's text names ("item 12"), or null for a number that is no item (D-8194). Absent, a card links
   *  no item (its other links stay). The route decides; this file names no route. */
  readonly itemHref?: ItemHref;
  /** Where a card's pull request and commit references open: the project list's repositories (`useRepoSlugs`, D-9979). Absent, a
   *  card links no pull request or commit, and a qualified one stays words. The route reads it; this file reads no list. */
  readonly repoSlugs?: RepoSlugs;
  /** The notice for a call's address the route could not forward to its programme's Decisions tab (programme console C3,
   *  `callRedirectOf`), in words, or absent. */
  readonly callNotice?: { readonly at: 'gone' | 'unheard'; readonly words: string };
  /** The programme the list is held to: its Waiting tab (programme console C2, spec 2026-12-15 §5.3), the same list under a fixed
   *  filter (D29). Its filter never settles to the combined list, so a programme with nothing waiting draws `emptyWords`, never
   *  another programme's rows; the side rail (its filter is fixed), the parked approvals and the label cards (filed under no
   *  programme) are not drawn. Absent: the All programmes scope, its filter the URL's (`programme`). */
  readonly scope?: string;
  /** What a held list says when its programme has nothing waiting (the programme's own sentence). Absent: `EMPTY_WORD`. */
  readonly emptyWords?: string;
}

/** An item reference's page, or null (D-8194). */
type ItemHref = (id: number) => string | null;

/** With no repositories (`repoSlugs` absent), a row links no pull request or commit, and a qualified one stays words; a run still links. */
const NO_OBJECTS: ObjectLinks = { repo: null, measured: [] };

/** The links a card's text names, other than a link to the card itself, each once, in the order first named (D-8194, D-9979):
 *  the items, pull requests, runs, commits, documents and addresses its title, why and sent-back note name. The card is one
 *  button and a link cannot sit inside a button, so the links sit on a line of their own under it, in the row's own list item.
 *  Which links, and their words, are `mentionLinks`' and `mentionWord`'s; an outside link opens in a new tab with no opener
 *  and an in-app one moves this tab. Nothing is drawn when the text names no link. */
function Mentions({ item, note, itemHref, runs, repoSlugs }: {
  item: ItemView; note: string | null; itemHref: ItemHref | null; runs: readonly RunSummary[] | null; repoSlugs: RepoSlugs | null;
}): ReactNode {
  const link = useTabLink();
  const home = homeProjectOf(item.program, runs ?? NO_RUNS);
  const objects: ObjectLinks = repoSlugs === null ? NO_OBJECTS : { repo: repoSlugs.repoOf(home), measured: repoSlugs.measured };
  const refs = mentionLinks([item.title, item.why, ...(note === null ? [] : [note])], home, itemHref ?? undefined, objects, item.id);
  if (refs.length === 0) return null;
  return (
    <p className="wl-refs">
      {`${MENTIONS_WORD} `}
      {refs.map((r, i) => (
        <span key={r.href}>
          {i > 0 && ', '}
          {r.external
            ? <TextLink href={r.href} onClick={(e: MouseEvent<HTMLAnchorElement>) => openExternal(e, r.href)}>{mentionWord(r)}</TextLink>
            : <TextLink {...link(r.href)}>{mentionWord(r)}</TextLink>}
        </span>
      ))}
    </p>
  );
}

/** The rail's key for the group of sessions that are in no programme (a programme slug can never be this). */
const NO_RUNS: readonly RunSummary[] = [];
const NO_PROGRAMME_KEY = ' none';
const keyOf = (program: string | null): string => program ?? NO_PROGRAMME_KEY;

/** The class a row reached the operator with (the ask list, collaboration spec §4.3), and an O7 or O8 row's proof under it;
 *  nothing for a row with no class word. `askClassWords.ts` decides the words. */
function ClassLabel({ word, proof }: { word: unknown; proof?: string | undefined }): ReactNode {
  const label = classLabel(word);
  if (label === null) return null;
  return (
    <span className="wl-class" data-class={String(word)}>
      {label}
      {typeof proof === 'string' && <span className="wl-class-proof">{`: ${itemPlainText(proof)}`}</span>}
    </span>
  );
}

/** What the list draws of the controls an item or a cap carries: the sheets' openers, the runs they name, and whether they act. */
interface RowActs { readonly acts: ItemActs; readonly runs: readonly RunSummary[] | null; readonly enabled: boolean }

function ItemRow({ item, now, onOpen, current, rowActs, itemHref, runs, repoSlugs }: {
  item: ItemView; now: number; onOpen: (id: number) => void; current: boolean; rowActs: RowActs | null; itemHref: ItemHref | null;
  runs: readonly RunSummary[] | null; repoSlugs: RepoSlugs | null;
}): ReactNode {
  const note = cameBackNote(item);
  const back = cameBack(item);
  const meta = item.state === 'checking' && item.tickedAt !== null ? `ticked ${ageWords(item.tickedAt, now)}` : `raised ${ageWords(item.raisedAt, now)}`;
  // An item with an action keeps its why's own lines: an end request's holds the asker's words and, on its own line, who it reached
  // the operator through; a refused close's ends in who it reached the operator through too.
  const carries = rowActs !== null && carriesControls(item, rowActs.runs);
  return (
    <li className="wl-li" data-acts={carries ? 'true' : undefined}>
      <BareRow className="wl-item" data-item={item.id} data-state={item.state} data-needed={item.neededBy}
               {...(current ? { 'aria-current': 'page' as const } : {})} onClick={() => onOpen(item.id)}>
        {/* The kind chip and, under it (beside it on a narrow row), the item's number (D-8194). */}
        <span className="wl-tag">
          <span className="wl-kind">{KIND_WORD[item.kind]}</span>
          <span className="wl-num">{itemNumber(item)}</span>
        </span>
        {/* A row summarises the item's Markdown as plain text (`itemPlainText`, desktop-polish wave 186); an item with an action
            keeps its lines, each projected by the line-keeping form (`itemPlainLines`), because an end-run request's and an
            end-programme proposal's why are a session's words (fix round 1, F6). */}
        <RowMain what={itemPlainText(item.title)} why={item.action !== undefined && item.action !== null ? itemPlainLines(item.why) : itemPlainText(item.why)}
                 lines={item.action !== undefined && item.action !== null}>
          {back && note !== null && <span className="wl-bounce">{`The coordinator sent it back: ${itemPlainText(note)}`}</span>}
          <ClassLabel word={item.operatorClass} proof={item.classProof} />
        </RowMain>
        <RowMeta pills={itemPills(item)} when={meta} />
      </BareRow>
      {rowActs !== null && <ItemControls item={item} runs={rowActs.runs} acts={rowActs.acts} enabled={rowActs.enabled} place="row" />}
      {/* The operator's two answer marks (Overlord W1), beside the row's button, never inside it; off on a saved copy. */}
      {/* Fail closed: a row drawn with no acts says nothing about the page being current, so its boxes are off. */}
      <AnswerMarkBoxes item={item} current={rowActs !== null && rowActs.enabled} />
      <Mentions item={item} note={back ? note : null} itemHref={itemHref} runs={runs} repoSlugs={repoSlugs} />
    </li>
  );
}

/** A run whose review cap waits: a row of its own with Lift cap on it (runs rebuild §8.7). Not a button: the control is the row's
 *  one act, and the run's page is one tap away from the Runs screen. */
function CapRow({ run, rowActs }: { run: RunSummary; rowActs: RowActs | null }): ReactNode {
  const cap = reviewCapOf(run);
  const rounds = cap === null || cap === 'unmeasured' ? null : cap;
  return (
    <li className="wl-li" data-acts={rowActs === null ? undefined : 'true'}>
      <div className="wl-capitem" data-run={run.id} data-state="open" data-needed="soon">
        <span className="wl-kind">{REVIEW_CAP_WORD}</span>
        <RowMain what={`Review cap reached: run ${run.id}`}
                 why={`${run.programTitle ?? run.program} wave ${run.wave}${rounds === null ? '' : `: ${rounds.rounds} of ${rounds.cap} review rounds`}`} />
      </div>
      {rowActs !== null && capWaiting(run) === 'waiting' && <LiftCapControl run={run} acts={rowActs.acts} enabled={rowActs.enabled} />}
    </li>
  );
}

function QuestionButton({ q, now, onOpen, ask, current }: {
  q: QuestionRow; now: number; onOpen: (id: string) => void; ask: AskMarkRow | null; current: boolean;
}): ReactNode {
  return (
    <li className="wl-li">
      <BareRow className="wl-item wl-question" data-session={q.sessionId} data-state="question" data-needed="soon"
               onClick={() => onOpen(q.sessionId)}>
        <span className="wl-kind">{QUESTION_WORD}</span>
        <RowMain what={q.title} why="A session is waiting for your answer. Open it to answer.">
          {ask !== null && <ClassLabel word={ask.askClass} proof={ask.askClassProof} />}
        </RowMain>
        <RowMeta pills={[{ tone: 'ask', word: QUESTION_PILL_WORD }]} when={q.at > 0 ? ageWords(q.at, now) : ''} />
      </BareRow>
      {/* Answer marks B: the boxes of the ask the session's dialog waits on, read live by the server; none for any other. Keyed
          by the ask, so a new ask on this row starts with its own boxes (review 2217 F2). */}
      {ask !== null && <AnswerMarkBoxes key={ask.id} item={ask} kind="ask" current={current} />}
    </li>
  );
}

/** One programme's rows: its items, its sessions' questions and its sessions stopped on a usage limit, as the list draws them, and as the list beside an open item
 *  draws them, with that item marked current (plan PL9). */
export function ItemRows({ rows, now, onOpenItem, onOpenSession, currentId = null, rowActs = null, itemHref = null, asks, runs = null, repoSlugs }: {
  rows: readonly Row[]; now: number; onOpenItem: (id: number) => void; onOpenSession: (id: string) => void; currentId?: number | null;
  rowActs?: RowActs | null; itemHref?: ItemHref | null;
  /** The view's live asks (answer marks B); absent, no question row draws a box. */
  asks?: readonly AskMarkRow[];
  /** The runs a row's programme home is read from (its document links); absent, a document path stays words. */
  runs?: readonly RunSummary[] | null;
  /** Where a row's pull request and commit references open (`useRepoSlugs`); absent, a row links no pull request or commit. */
  repoSlugs?: RepoSlugs;
}): ReactNode {
  return (
    <ul className="wl-items">
      {rows.map((row) => {
        if (row.kind === 'item') return <ItemRow key={`i${row.item.id}`} item={row.item} now={now} onOpen={onOpenItem} current={row.item.id === currentId} rowActs={rowActs} itemHref={itemHref} runs={runs} repoSlugs={repoSlugs ?? null} />;
        // A usage-limit row carries its own two controls (D-8123); tapping the row itself opens nothing.
        if (row.kind === 'limit') return <LimitWaitRow key={`l${row.limit.sessionId}`} limit={row.limit} now={now} />;
        if (row.kind === 'cap') return <CapRow key={`c${row.run.id}`} run={row.run} rowActs={rowActs} />;
        return <QuestionButton key={`q${row.question.sessionId}`} q={row.question} now={now} onOpen={onOpenSession}
                               ask={askMarksFor(row.question.sessionId, asks)} current={rowActs !== null && rowActs.enabled} />;
      })}
    </ul>
  );
}

/** One programme's block of a list: its heading in its hue, and its rows. The combined list draws one per group, and so does
 *  the list beside an open item (plan PL9), which passes the open item as `currentId`. `specHref` is the programme's pinned spec
 *  in the Docs reader (`programmeSpecHref`, PL10, D-7952): the combined list passes it, and null or absent draws no Spec link. */
export function ListGroup({ group, runs, hue, now, onOpenItem, onOpenSession, currentId = null, specHref = null, rowActs = null, itemHref = null, asks, repoSlugs }: {
  group: ProgrammeGroup; runs: readonly RunSummary[] | null; hue: string | null; now: number;
  onOpenItem: (id: number) => void; onOpenSession: (id: string) => void; currentId?: number | null; specHref?: string | null;
  rowActs?: RowActs | null; itemHref?: ItemHref | null; asks?: readonly AskMarkRow[];
  /** Where a row's pull request and commit references open (`useRepoSlugs`); absent, a row links no pull request or commit. */
  repoSlugs?: RepoSlugs;
}): ReactNode {
  const heard = runs ?? NO_RUNS;
  const title = group.program === null ? NO_PROGRAMME_WORD : programmeTitle(group.program, heard);
  const open = group.program === null ? [] : openRunsOf(group.program, heard);
  const wave = open.length === 0 ? null : programWave(open);
  // A programme with no open run is shown as ended (spec §3.4); not on runs that have not been heard.
  const ended = group.program !== null && !programmeIsLive(group.program, runs);
  return (
    <section className="wl-group" data-program={group.program ?? ''} data-hue={hue ?? 'none'} aria-label={title}>
      <div className="wl-ghead">
        <span className="wl-swatch" aria-hidden="true" />
        <h2 className="wl-gtitle">{title}</h2>
        {wave !== null && <span className="wl-gwave">{waveOfWords(wave)}</span>}
        {ended && <span className="wl-gwave" data-ended="true">{WAITS_ON_WORDS.ended}</span>}
        <SpecLink href={specHref} programme={title} className="wl-gspec" />
      </div>
      <ItemRows rows={group.rows} now={now} onOpenItem={onOpenItem} onOpenSession={onOpenSession} currentId={currentId} rowActs={rowActs} itemHref={itemHref} runs={runs}
                {...(asks === undefined ? {} : { asks })} {...(repoSlugs === undefined ? {} : { repoSlugs })} />
    </section>
  );
}

/** Where a cleared row's programme is named: beside a row of the list that holds several programmes, and not under a
 *  programme's own heading. `null` is the asks in no programme. */
type Where = (program: string | null) => string;

/** One row of the Recently cleared trail: an item, or (answer marks B) an ask the operator has that is not live. */
function ClearedRow({ entry, where, now, current }: { entry: ClearedEntry; where?: Where | undefined; now: number; current: boolean }): ReactNode {
  return entry.kind === 'item'
    ? <ClearedItemRow item={entry.item} where={where} now={now} current={current} />
    : <ClearedAskRow ask={entry.ask} where={where} now={now} current={current} />;
}

/** A cleared ask: the question (not struck through, for a lapsed or handed-over ask may still wait in its session), how it
 *  reached the operator and when, and its two boxes. */
function ClearedAskRow({ ask, where, now, current }: { ask: AskMarkRow; where?: Where | undefined; now: number; current: boolean }): ReactNode {
  const tail = [QUESTION_WORD, where?.(ask.program), `${ASK_HOW_WORD[ask.how]} ${ageWords(ask.at, now)}`].filter((t) => t !== undefined);
  return (
    <li className="wl-cleared-row" data-ask={ask.id}>
      <span aria-hidden="true">{ask.how === 'answered' ? '✓ ' : '? '}</span>{ask.question === '' ? ASK_NO_TEXT_WORD : ask.question}
      {` · ${tail.join(' · ')}`}
      <ClassLabel word={ask.askClass} proof={ask.askClassProof} />
      <AnswerMarkBoxes item={ask} kind="ask" current={current} />
    </li>
  );
}

/** One struck-through cleared item: its title, its number, where, and when. */
function ClearedItemRow({ item, where, now, current }: {
  item: ItemView; where?: Where | undefined; now: number; current: boolean;
}): ReactNode {
  const tail = [itemNumber(item), where?.(item.program), item.closedAt === null ? undefined : `confirmed ${ageWords(item.closedAt, now)}`]
    .filter((t) => t !== undefined);
  return (
    <li className="wl-cleared-row">
      <span aria-hidden="true">✓ </span><s>{itemPlainText(item.title)}</s>
      {` · ${tail.join(' · ')}`}
      <ClassLabel word={item.operatorClass} proof={item.classProof} />
      {/* An answer is often best judged once given (Overlord W1): the marks stay inside the Recently cleared window. */}
      <AnswerMarkBoxes item={item} current={current} />
    </li>
  );
}

/** A cleared row's React key: an item and an ask may share an id. */
const entryKey = (e: ClearedEntry): string => (e.kind === 'item' ? `i${e.item.id}` : `a${e.ask.id}`);

/** How the whole trail is grouped by programme (D-8194): each programme's name and hue, as the list's groups draw them. */
interface ClearedGrouping { readonly title: (program: string | null) => string; readonly hue: (program: string | null) => string | null }

/** "Recently cleared": what the coordinator confirmed in the last 48 hours (`CLEARED_WINDOW_MS`, D-8194), newest first, each struck
 *  through with its number and when. The newest `CLEARED_SHOWN` show; Show all reveals the whole window and Show fewer folds it
 *  back. `where` names the programme beside a row where the list holds several; the list filtered to one programme leaves it out.
 *  Nothing is drawn for none.
 *
 *  THE WHOLE WINDOW IS GROUPED BY PROGRAMME where the list holds several (`grouping`, D-8194): a heading per programme in the
 *  order of its newest clear, its name beside its hue's swatch and its count, each COLLAPSED until its heading is pressed. Which
 *  groups are open lives in this component's state alone: Show fewer forgets it, and so does leaving the page (nothing is kept
 *  in storage). The list filtered to one programme has one group, so it draws its share as one plain list. */
export function ClearedTrail({ items, asks = [], where, now, grouping, current = false }: {
  items: readonly ItemView[]; where?: Where; now: number; grouping?: ClearedGrouping;
  /** The asks the operator has that are not live (answer marks B), joined to the trail by their time. */
  asks?: readonly AskMarkRow[];
  /** True only on a current page; false on the device's saved copy, and unset fails closed: the rows' answer marks are off, as
   *  every act on a saved copy is. */
  current?: boolean;
}): ReactNode {
  const trail = clearedTrail(items, now, asks);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string | null>>(() => new Set());
  if (trail.length === 0) return null;
  const more = trail.length > CLEARED_SHOWN;
  const whole = all || !more;
  const grouped = all && more && grouping !== undefined;
  const flip = (program: string | null): void => setOpen((was) => {
    const next = new Set(was);
    if (!next.delete(program)) next.add(program);
    return next;
  });
  return (
    <section className="wl-cleared" aria-label={CLEARED_HEADING}>
      <h3 className="wl-cleared-title">{CLEARED_HEADING}</h3>
      {grouped
        ? (
          <div className="wl-cgroups">
            {clearedGroups(trail).map((g) => {
              const shown = open.has(g.program);
              const listId = `wl-cg-${g.program ?? 'none'}`;
              return (
                <div key={g.program ?? ''} className="wl-cgroup" data-hue={grouping.hue(g.program) ?? 'none'}>
                  <BareRow className="wl-cg-head" data-program={g.program ?? ''} aria-expanded={shown} aria-controls={listId}
                           onClick={() => flip(g.program)}>
                    <span className="wl-swatch" aria-hidden="true" />
                    <span className="wl-cg-name">{grouping.title(g.program)}</span>{' '}
                    <span className="wl-cg-n">{clearedCountWord(g.entries.length)}</span>
                    <span className="wl-cg-chev" aria-hidden="true" />
                  </BareRow>
                  {shown && <ul id={listId}>{g.entries.map((c) => <ClearedRow key={entryKey(c)} entry={c} now={now} current={current} />)}</ul>}
                </div>
              );
            })}
          </div>
        )
        : <ul>{(whole ? trail : trail.slice(0, CLEARED_SHOWN)).map((c) => <ClearedRow key={entryKey(c)} entry={c} where={where} now={now} current={current} />)}</ul>}
      {more && (
        <Button variant="ghost" size="fit" className="wl-cleared-more" aria-expanded={all}
                onClick={() => { setAll((v) => !v); setOpen(new Set()); }}>
          {all ? SHOW_FEWER_WORD : showAllWord(trail.length)}
        </Button>
      )}
    </section>
  );
}

/** The line over a list or an item drawn from the device's saved copy, saying it is not current (console speed, Task C4;
 *  spec §2.6, D16): ONE leaf, drawn by this screen and by the item's route, in the place the waiting line stands. */
export function NotCurrentLine({ words }: { words: string }): ReactNode {
  return <p className="wl-note" role="status" data-current="false">{words}</p>;
}

/** The list's head, in both of its drawings: the title, and the Overlord's readiness line (drawn only under `overlord-v1`). */
function WaitingHead(): ReactNode {
  return <header className="wl-head"><h1 className="wl-title">Waiting on you</h1><ReadinessLine /></header>;
}

export function WaitingScreen(props: WaitingScreenProps): ReactNode {
  const { view, sessions, runs, now } = props;
  const { acts, sheets } = useItemActs(sessions);
  const pick = (programme: string | null): void => props.onFilter?.(programme);
  if (view === null || sessions === null) {
    return (
      <div className="wl">
        {props.scope === undefined && <WaitingHead />}
        {typeof props.unavailable === 'string'
          ? <p className="wl-note" role="alert">{props.unavailable}</p>
          : <p className="wl-note" role="status">{NO_FRAME_WORD}</p>}
      </div>
    );
  }
  const heardRuns = runs ?? NO_RUNS;
  const questions = questionRows(sessions, heardRuns);
  // The asks the operator has (answer marks B): the live ones carry boxes on their child's question row, the rest are cleared rows.
  const liveAsks = askRowsOf(view.asks);
  const clearedAsks = askRowsOf(view.asksCleared);
  const titleOf = (p: string | null): string => (p === null ? NO_PROGRAMME_WORD : programmeTitle(p, heardRuns));
  // The runs whose review cap waits join the list with their Lift cap control (runs rebuild §8.7, F21).
  const groups = groupByProgramme(view.items, questions, limitRows(sessions, heardRuns), heardRuns.filter((r) => capWaiting(r) === 'waiting'));
  // A list drawn from the device's saved copy acts on nothing, like every other act on a saved copy.
  const rowActs: RowActs = { acts, runs, enabled: props.notCurrent === undefined };
  const hues = fleetHues(heardRuns);
  const scope = props.scope;
  const filter = scope ?? props.programme ?? null;
  // The sessions in no programme: the one filter no item list names (it holds questions only). Stale when no such group is drawn.
  const noProgramme = filter === NO_PROGRAMME_FILTER && groups.some((g) => g.program === null);
  // The list an item opens from: the filter's programme, settled by the one stale-list rule (`resolveList`), or the combined list.
  // A held list is its programme's whatever it holds (programme console C2): it never settles to the combined list.
  const list: ItemList = scope !== undefined ? { at: 'waiting', programme: scope }
    : filter === null || filter === NO_PROGRAMME_FILTER ? COMBINED_LIST : resolveList({ at: 'waiting', programme: filter }, groups);
  const filtered = noProgramme || list.programme !== null;
  // What is drawn is that list's groups (`listGroups`, the one reader the item's steps use too); a held list, its programme's alone.
  const shown = scope !== undefined ? groups.filter((g) => g.program === scope) : noProgramme ? groups.filter((g) => g.program === null) : listGroups(list, groups);
  const pressed = (program: string | null): boolean => (program === null ? noProgramme : list.programme === program);
  // The pills count what is drawn (`shownSummary`, review 1537 F4): under a filter, that filter's share alone.
  const words = summaryWords(shownSummary(shown));
  // A parked approval waits on the operator too (approvals PR 3, review 2889 F7): a screen holding only those is not empty.
  const empty = scope !== undefined ? shown.length === 0 : groups.length === 0 && (view.approvals?.length ?? 0) === 0;
  // The ask list's counts by class (D-9322): no line when the server sent none, so absence never reads as zero.
  const mixLine = classMixLine(view.classMix);
  return (
    <div className="wl">
      {/* A held list is a tab, which names it: no second heading (programme console C2). */}
      {props.scope === undefined && <WaitingHead />}
      {props.callNotice !== undefined && <p className="wl-note" role="status" data-call-target={props.callNotice.at}>{props.callNotice.words}</p>}
      {props.notCurrent !== undefined && <NotCurrentLine words={props.notCurrent} />}
      {scope === undefined && <ParkedApprovals approvals={view.approvals} />}
      {/* A saved source never says "Nothing needs you." (review 1561 F4): an empty list from the device's copy, or a
          list drawn with the device's rows, is not a fact, so it says it is waiting, under the not-current line. */}
      {empty
        ? (
          <>
            <p className="wl-note">{props.notCurrent === undefined ? props.emptyWords ?? EMPTY_WORD : NO_FRAME_WORD}</p>
          </>
        )
        : (
          <>
            {words.length > 0 && (
              <ul className="wl-summary" aria-label="Summary">
                {/* Two pills can share a tone (the limit pill is `blocking` like "N blocking now"), so the text is in the key. */}
                {words.map((w) => <li key={`${w.tone}:${w.text}`} className="wl-pill" data-tone={w.tone}>{w.text}</li>)}
              </ul>
            )}
            {/* The class counts are every programme's: a held list does not draw them. */}
            {scope === undefined && mixLine !== null && <p className="wl-classmix" data-classmix="">{mixLine}</p>}
            <div className="wl-grid" {...(scope === undefined ? {} : { 'data-held': 'true' })}>
              {scope === undefined && <nav className="wl-rail" aria-label="Programmes">
                <BareRow className="wl-rail-btn" aria-pressed={!filtered} onClick={() => pick(null)}>
                  <span className="wl-rail-name">All programmes</span>
                  <span className="wl-rail-n">{groups.reduce((n, g) => n + g.waiting, 0)}</span>
                </BareRow>
                {groups.map((g) => (
                  <BareRow key={keyOf(g.program)} className="wl-rail-btn" aria-pressed={pressed(g.program)}
                           data-hue={g.program === null ? 'none' : hues.get(g.program) ?? 'none'} onClick={() => pick(g.program ?? NO_PROGRAMME_FILTER)}>
                    <span className="wl-swatch" aria-hidden="true" />
                    <span className="wl-rail-name">{g.program === null ? NO_PROGRAMME_WORD : programmeTitle(g.program, heardRuns)}</span>
                    <span className="wl-rail-n">{g.waiting}</span>
                  </BareRow>
                ))}
              </nav>}
              <div className="wl-groups">
                {shown.map((g) => (
                  <ListGroup key={keyOf(g.program)} group={g} runs={runs} now={now}
                             onOpenItem={(id) => props.onOpenItem(id, list)} onOpenSession={props.onOpenSession}
                             hue={g.program === null ? null : hues.get(g.program) ?? null} rowActs={rowActs} itemHref={props.itemHref ?? null} asks={liveAsks}
                             {...(props.repoSlugs === undefined ? {} : { repoSlugs: props.repoSlugs })}
                             specHref={g.program === null ? null : programmeSpecHref(g.program, view.goals, heardRuns)} />
                ))}
              </div>
            </div>
          </>
        )}
      {/* The operator's label cards (Overlord W2, the label queue): after the operator's own items, never above them, and
          collapsed while any of them is open. */}
      {scope === undefined && <LabelCards collapsed={!empty} />}
      {/* The trail follows the filter (PL11, D-7986): the programme's page lost its own trail, so the list filtered to one
          programme holds that programme's, without naming it on every row, and the sessions in no programme hold only their
          cleared asks (answer marks B). */}
      {list.programme !== null
        ? <ClearedTrail items={view.cleared.filter((c) => c.program === list.programme)} asks={clearedAsks.filter((a) => a.program === list.programme)}
                        now={now} current={rowActs.enabled} />
        : <ClearedTrail items={noProgramme ? [] : view.cleared} asks={noProgramme ? clearedAsks.filter((a) => a.program === null) : clearedAsks}
                        now={now} where={titleOf} current={rowActs.enabled}
                        grouping={{ title: titleOf, hue: (p) => (p === null ? null : hues.get(p) ?? null) }} />}
      {sheets}
    </div>
  );
}
