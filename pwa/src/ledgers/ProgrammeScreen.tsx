// The programme screen (desktop polish wave 234; spec 2026-12-03 §2 and §3; before it, the Goals page of PL5b, D-7713), at
// `/programmes/<slug>`: a header (name, slug, a picker of every programme, four counters, Refresh, Pause or Resume, and today's
// head facts under them) and three tabs. **Work map** (the default) holds the goals panel and the tree of phases, epics,
// checkpoints and tickets (`WorkMapTab`, `ProgrammeGoals`); **Runs & claims** (wave 235, `RunsClaimsTab`) holds the Runs table with
// its Finished fold, the programme's claims with Break, and Stored secrets whole;
// **Waiting on you** draws the one Waiting on you list held to this programme (programme console C2); **Decisions** (programme
// console C3, `DecisionsTab`) holds the coordinators' calls, the end proposal and the asks measure, read from
// `GET /api/programmes/:slug/decisions` while the tab is open, again when the frame's calls of this programme move (a Seen, an
// Overturn…, a new big call) and on Refresh. The title of the programme's box opens it, and so does the Goals icon in the
// chrome of a session in the programme. **History** (programme console C4, `ProgrammeHistoryTab`) holds the programme's
// events, newest first, a page at a time.
//
// IT DRAWS NO LIST OF ITS OWN (PL11, D-7986; spec §2, D29; programme console C2, spec 2026-12-15 §5.3). The Waiting on you tab is
// the one list's body (`WaitingList`, the All programmes scope's too) held to this programme, with every act it carries: the same
// component under a second filter, never a second list.
//
// THE WORK MAP. The page reads the plan on arrival and again when its key moves (`planKey`: this programme's runs and items as the
// frames hold them) or Refresh is tapped, keeps the last view and the plan part beside it and the time of the last good read
// (`useWorkRead`, decided in `workRead.ts`). A failed read, or an unreadable `work`, keeps the last view and says so; an absent
// `work` (an older server) says the work map needs a newer server.
//
// THE KEY DOCUMENTS (wave 239, `ProgrammeDocsPanel`): a folded panel under the goals. The screen holds its read, not the tab, so
// the folded head has its count on arrival: one read on arrival (once the runs are heard, in the home project, else the
// coordinator session's), one more on Refresh, none on a tab switch. Nothing on this screen decides anything from it.
//
// A screen of the ladder, ring L4: it reads the fleet store (the list, the fleet's sessions and runs, each only once its frame
// has landed, `useHeard`), asks the server for the programme's Goals, the plan, the programmes and the fleet's cap, and
// navigates. It decides nothing: the counters are `programmeCounters`', the count is `programmeWaitingCount`'s (the chip's own
// number), what the programme waits on is `programmeWaitsOn`'s, the lifecycle's word and door `programmeLifecycleWords.ts`'.
//
// "NOTHING NEEDS YOU" is said only for what is KNOWN: with nothing waiting the held list says what the programme waits on instead
// (spec section 3), and names it only once the runs frame has landed; a programme is never called ended on runs not heard.
//
// MAIL (programme console C4, `ProgrammeMailSection`): the Runs & claims tab ends with the programme's mail, folded, after Stored
// secrets; it reads only once opened.
//
// STORED SECRETS (the operator's ruling on programme item 9): the Runs & claims tab ends with a "Stored secrets" section, shown
// only when the programme has one, read from `GET /api/programmes/:slug/secrets` on arrival and again whenever one of this
// programme's secret items changes in the frame. Each slot shows its name, when it was saved and the item that asked for it,
// NEVER any part of the value, and a Remove control (`StoredSecretRemove`) that asks for confirmation. A store the box could
// not read says so; it is never drawn as a programme with no secrets.
//
// THE RUN AND BRIEF DRAWERS (programme console C5). A ticket's live chip opens its run in the run drawer (`RunDrawer`), whose
// Claims link switches to the Runs & claims tab; a ticket's name with no Linear issue to open opens its brief (`BriefDrawer`).
// The chips are `liveChipsOf`'s, over the frames the screen already holds.
//
// THE DOCS DRAWER. The screen provides the Docs drawer's opener (`useSessionDocsDrawer`, reused as it stands) and mounts the
// drawer, so a plain click on the pinned spec opens it in the drawer and a modified click stays the browser's.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Button, useNow } from '@overlord/ui';
import type { CoordCapsView, FleetSession, RunSummary } from '../../../shared/api';
import type { DecisionsRead } from '../../../shared/ledgers';
import { itemPlainText } from '../../../shared/itemText';
import {
  WAITS_ON_WORDS, programmeWaitsOn, type ItemView, type StoredSecret, type StoredSecretsAnswer, type WaitingView, type WaitsOn,
} from '../../../shared/ledgers';
import type { StepUpDeps } from '../accounts/useStepUp';
import { DocsDrawer } from '../docs/DocsDrawer';
import { capInForce } from '../fleet/capsWords';
import { markerState } from '../fleet/coordWords';
import { fleetHues } from '../fleet/programmeBoxes';
import { programmeTitle, programWave, waveOfWords } from '../fleet/runWords';
import { api } from '../lib/api';
import { FLEET_PATH, PROGRAMME_TABS, decisionsCallPath, epicPath, programmeTabPath, runPath, type ProgrammeTab } from '../lib/routes';
import { navigate } from '../lib/router';
import { boundCoordinatorOf, coordinatorLineOfRow, lifecycleOf, lifecycleWord } from '../screens/programmeLifecycleWords';
import { isStuckRun } from '../screens/StuckBand';
import { DocsDrawerOpenerContext } from '../session/docsDrawerOpener';
import { useSessionDocsDrawer } from '../session/useSessionDocsDrawer';
import { useFleetStore, type FleetStore } from '../stores/fleet';
import { homeProjectOf } from './ledgerLinks';
import { EMPTY_WORD, ageWords, itemPath, openRunsOf, programmeWaitingCount, type ItemList } from './ledgerWords';
import { STORED_TEXT, StoredSecretRemove, removeStoredSecret, type RemoveSecret } from './ItemView';
import { needsYou, needsYouCount } from './needsYou';
import { ProgrammeDocsPanel } from './ProgrammeDocsPanel';
import { keyDocsCoordinator, keyDocsProject } from './programmeDocsWords';
import { ProgrammeGoals, useGoalsRead } from './ProgrammeGoals';
import { ProgrammeHeader, type ProgrammeStateCall } from './ProgrammeHeader';
import { useProgrammeKeyDocs, type KeyDocsReader } from './useProgrammeKeyDocs';
import { NO_FRAME, programmeCounters, programmePicker, type CounterTab } from './programmeHeadWords';
import { rememberProgramme } from './lastProgramme';
import { PortfolioBar } from './PortfolioBar';
import { useConsoleIndex, useProjectsStore, readValue } from '../stores/projects';
import { HeadResumeSheet, ProgrammeHeadFacts, useProgrammeRuns, type ProgrammeRunsReaders } from './ProgrammeRuns';
import { RunsClaimsTab, type RunsClaimsReaders } from './RunsClaimsTab';
import { ProgrammeHistoryTab, type ReadHistory } from './ProgrammeHistoryTab';
import type { HistoryLinks } from './programmeHistoryWords';
import { ProgrammeMailSection, type ReadProgrammeMail } from './ProgrammeMailSection';
import { useHeard } from '../fleet/useHeard';
import { Back, WaitingList, useUnavailable } from './WaitingRoutes';
import { WorkMapTab } from './WorkMapTab';
import { BriefDrawer, type BriefTarget } from './BriefDrawer';
import { RunDrawer, type DrawerTicket } from './RunDrawer';
import { liveChipsOf } from './liveChipWords';
import { DecisionsTab, type DecisionsReadState } from './DecisionsTab';
import { DECISIONS_WORD } from './decisionsWords';
import { openCallsOf } from './callWords';
import type { OverturnSend } from './OverturnSheet';
import type { CallSeen } from './useCallActs';
import { runFactsOf } from './workTree';
import { planKey } from './workRead';
import { useWorkRead } from './useWorkRead';
import { isGoalsFor } from './waitingView';
import './ledgers.css';
import './programmeWork.css';

const NO_RUNS: readonly RunSummary[] = [];
const NO_ITEMS: readonly ItemView[] = [];
const NO_SESSIONS: readonly FleetSession[] = [];

/** Reads one programme's stored secrets (`api.storedSecrets`); a test passes its own. */
export type ReadStoredSecrets = (slug: string) => Promise<StoredSecretsAnswer>;
const readStoredSecrets: ReadStoredSecrets = (slug) => api.storedSecrets(slug);
/** Reads the fleet's caps (`api.coordCaps`); a test passes its own. */
export type ReadCaps = () => Promise<CoordCapsView>;
const readCaps: ReadCaps = () => api.coordCaps();
/** What the read of the stored secrets has come to: not answered yet, refused or unreachable, or the slots. Never `[]` for a
 *  read that failed. */
type SecretsRead = 'reading' | 'failed' | readonly StoredSecret[];

/** The programme's stored secrets, read on arrival and whenever `key` moves (a secret item of this programme changed in the
 *  frame), and again after a Remove. An answer for another programme is a failed read. */
function useStoredSecrets(slug: string, key: string, read: ReadStoredSecrets): { secrets: SecretsRead; reread: () => void } {
  const [secrets, setSecrets] = useState<SecretsRead>('reading');
  const [bump, setBump] = useState(0);
  useEffect(() => {
    let live = true;
    read(slug).then(
      (a) => { if (live) setSecrets(a.ok === true && a.program === slug && Array.isArray(a.slots) ? a.slots : 'failed'); },
      () => { if (live) setSecrets('failed'); },
    );
    return () => { live = false; };
  }, [slug, key, bump, read]);
  const reread = useCallback(() => setBump((n) => n + 1), []);
  return { secrets, reread };
}

/** The fleet's cap in force, read once on arrival (and on Refresh); null before it answers, when it failed, or when its answer
 *  has no cap this build can read (`capInForce` throws on a malformed view, and that lands on the same null, never a page error). */
function useCap(epoch: number, read: ReadCaps): number | null {
  const [cap, setCap] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    read().then((v) => capInForce(v)).then((c) => { if (live) setCap(Number.isFinite(c) ? c : null); }, () => { if (live) setCap(null); });
    return () => { live = false; };
  }, [epoch, read]);
  return cap;
}

/** The Runs & claims tab's "Stored secrets" section: nothing while reading or when the programme has none; the sentence when the
 *  read failed; otherwise one row per slot, with its Remove. */
function StoredSecretsSection({ slug, secrets, now, onRemoved, removeSecret, stepUpDeps }: {
  slug: string; secrets: SecretsRead; now: number; onRemoved: () => void; removeSecret: RemoveSecret; stepUpDeps?: StepUpDeps;
}): ReactNode {
  if (secrets === 'reading' || (secrets !== 'failed' && secrets.length === 0)) return null;
  return (
    <section className="pv-secrets" aria-label={STORED_TEXT.heading} data-secrets="stored">
      <h3 className="pv-h">{STORED_TEXT.heading}</h3>
      {secrets === 'failed'
        ? <p className="wl-note" role="alert">{STORED_TEXT.unreadable}</p>
        : (
          <ul className="pv-secret-list">
            {secrets.map((s) => (
              <li key={s.slot} className="pv-secret" data-slot={s.slot}>
                <span className="pv-secret-name">{s.slot}</span>
                <span className="pv-secret-when">{STORED_TEXT.savedAt(s.setAt === null ? null : ageWords(s.setAt, now))}</span>
                <span className="pv-secret-asker">{STORED_TEXT.askedBy(s.item === null || s.item === undefined ? null : itemPlainText(s.item.title))}</span>
                <StoredSecretRemove key={`${s.slot}:${s.setAt ?? ''}`} program={slug} slot={s.slot} onRemoved={onRemoved}
                                    removeSecret={removeSecret} {...(stepUpDeps === undefined ? {} : { stepUpDeps })} />
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/** One item's slot state as a key: nothing stored, unreadable, stored with no record, or the time it was saved. Each is its
 *  own key (reviews 1416 F4 and 1418 F2), so a move between any two reloads the Stored secrets list. */
function secretSetKey(set: WaitingView['items'][number]['secretSet']): string {
  if (set === null) return '-';
  if ('unreadable' in set) return 'unreadable';
  return set.at === null ? 'unrecorded' : String(set.at);
}

/** The key that moves when one of this programme's secret items changes in the frame (raised, saved, removed, closed). */
function secretItemsKey(slug: string, view: WaitingView | null): string {
  if (view === null) return '';
  return [...view.items, ...view.cleared]
    .filter((i) => i.program === slug && i.kind === 'secret')
    .map((i) => `${i.id}:${i.state}:${secretSetKey(i.secretSet)}`)
    .sort().join(',');
}

/** The card's one sentence when nothing is waiting on the operator: what the programme waits on, named only once the runs have
 *  been heard, and, for a programme with no open run, said once as a sentence of its own, not as `WAITS_ON_WORDS.ended`'s tail
 *  after "Waiting on:" (that text reads as a fragment and is the words' other readers', `pl5b-ended-card-sentence`). */
function waitsOnSentence(waitsOn: WaitsOn | null): string {
  if (waitsOn === null) return EMPTY_WORD;
  if (waitsOn === 'ended') return `${EMPTY_WORD} The programme has no open run.`;
  return `${EMPTY_WORD} Waiting on: ${WAITS_ON_WORDS[waitsOn]}`;
}

/** The Decisions tab's read and acts (programme console C3); a test passes its own. */
export interface DecisionsReaders {
  readonly read: (slug: string) => Promise<{ readonly ok: true; readonly decisions: DecisionsRead }>;
  readonly seen: CallSeen;
  readonly overturn: OverturnSend;
}
const decisionsReaders: DecisionsReaders = {
  read: (slug) => api.programmeDecisions(slug), seen: (id) => api.markCallSeen(id), overturn: (body) => api.correctDigest(body),
};

/** The programme's decisions, read while `open` (the Decisions tab is drawn) and again whenever `key` moves. An answer for another
 *  programme is a failed read; a failed read is never drawn as a programme with no calls. */
function useDecisionsRead(slug: string, key: string, open: boolean, read: DecisionsReaders['read']): DecisionsReadState {
  const [state, setState] = useState<{ slug: string; read: DecisionsReadState }>({ slug, read: 'reading' });
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    read(slug).then(
      (a) => { if (live) setState({ slug, read: a.ok === true && a.decisions?.program === slug && Array.isArray(a.decisions.calls) ? a.decisions : 'failed' }); },
      () => { if (live) setState({ slug, read: 'failed' }); },
    );
    return () => { live = false; };
  }, [slug, key, open, read]);
  return state.slug === slug ? state.read : 'reading';
}

/** The key that moves when the frame's calls of this programme do: a Seen, an Overturn… or a new big call re-reads the tab. */
function callsKey(slug: string, view: WaitingView | null): string {
  if (view === null) return '';
  return [...(view.calls ?? []), ...(view.callsCleared ?? [])].filter((c) => c.program === slug)
    .map((c) => `${c.id}:${c.seenAt ?? ''}:${c.overturnedAt ?? ''}`).sort().join(',');
}

const TAB_WORD: Readonly<Record<ProgrammeTab, string>> = { work: 'Work map', runs: 'Runs & claims', waiting: 'Waiting on you', decisions: DECISIONS_WORD,
  history: 'History' };

/** The tab list: the tabs, one selected, the arrow keys (and Home, End) moving between them and selecting as they go. */
function Tabs({ tab, onTab, counts, ids }: {
  tab: ProgrammeTab; onTab: (t: ProgrammeTab) => void;
  counts: Readonly<Record<ProgrammeTab, { text: string; tone: 'neutral' | 'danger' } | null>>;
  ids: (t: ProgrammeTab) => { tab: string; panel: string };
}): ReactNode {
  const refs = useRef(new Map<ProgrammeTab, HTMLButtonElement>());
  // Counts and fonts can change the selected tab's position after navigation.
  // Adjust this strip only. Once the operator scrolls it, leave it alone until selection changes.
  useEffect(() => {
    const selected = refs.current.get(tab);
    const list = selected?.parentElement;
    if (!selected || !list) return;
    selected.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    let left = list.scrollLeft;
    let width = list.scrollWidth;
    const reveal = () => {
      const item = selected.getBoundingClientRect();
      const strip = list.getBoundingClientRect();
      list.scrollLeft += Math.min(0, item.left - strip.left) + Math.max(0, item.right - strip.right);
      left = list.scrollLeft;
      width = list.scrollWidth;
    };
    reveal();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    for (const button of list.children) observer.observe(button, { box: 'border-box' });
    // A layout change can dispatch scroll *before* ResizeObserver. Do not mistake
    // that adjustment (or native focus scrolling) for the operator leaving the tab.
    const stop = () => observer.disconnect();
    const manual = () => {
      if (width !== list.scrollWidth || Math.abs(list.scrollLeft - left) <= 1) return;
      const item = selected.getBoundingClientRect();
      const strip = list.getBoundingClientRect();
      if (item.left < strip.left - 1 || item.right > strip.right + 1) stop();
    };
    list.addEventListener('scroll', manual);
    list.addEventListener('touchmove', stop, { passive: true });
    list.addEventListener('wheel', stop, { passive: true });
    return () => {
      stop();
      list.removeEventListener('scroll', manual);
      list.removeEventListener('touchmove', stop);
      list.removeEventListener('wheel', stop);
    };
  }, [tab]);
  const move = (ev: KeyboardEvent<HTMLDivElement>): void => {
    const at = PROGRAMME_TABS.indexOf(tab);
    const to = ev.key === 'ArrowRight' ? (at + 1) % PROGRAMME_TABS.length
      : ev.key === 'ArrowLeft' ? (at + PROGRAMME_TABS.length - 1) % PROGRAMME_TABS.length
        : ev.key === 'Home' ? 0 : ev.key === 'End' ? PROGRAMME_TABS.length - 1 : null;
    if (to === null) return;
    ev.preventDefault();
    const next = PROGRAMME_TABS[to]!;
    onTab(next);
    refs.current.get(next)?.focus();
  };
  return (
    <div className="ph-tabs" role="tablist" aria-label="Programme" onKeyDown={move}>
      {PROGRAMME_TABS.map((t) => {
        const count = counts[t];
        return (
          <Button key={t} ref={(el: HTMLButtonElement | null) => { if (el === null) refs.current.delete(t); else refs.current.set(t, el); }}
            variant="ghost" size="fit" role="tab" id={ids(t).tab} aria-selected={tab === t}
            // Only the selected tab names its panel: the screen draws one panel, so an unselected tab's id would be in no page
            // (wave 1's second review, F1).
            aria-controls={tab === t ? ids(t).panel : undefined}
            tabIndex={tab === t ? 0 : -1} className="ph-tab" data-tab={t} onClick={() => onTab(t)}>
            <span>{TAB_WORD[t]}</span>
            {count !== null && <span className="ph-tab-count" data-tone={count.tone}>{count.text}</span>}
          </Button>
        );
      })}
    </div>
  );
}

/** `/programmes/<slug>`. Keyed by the slug where it is mounted, so one programme's Goals never show under another's name.
 *  `secrets` replaces the stored-secrets read, the Remove call and the step-up's injectables (a test's); `caps` the cap read;
 *  `state` the lifecycle door's call; `keyDocs` the key documents panel's read. */
// @promise OPWS-1
export function ProgrammeScreen({ slug, tab: routeTab = 'work', store = useFleetStore, secrets, readers, tabReaders, caps, state, keyDocs, call = null, decisions = decisionsReaders, history, mail }: {
  slug: string;
  /** The tab the URL names (`programmeTabOf`, programme console C1); `work` on the programme's own path. */
  tab?: ProgrammeTab;
  store?: FleetStore;
  /** The call the Decisions tab's path names (`?call=<id>`, programme console C3), or null. */
  call?: number | null;
  /** The Decisions tab's read, Seen and Overturn…, a test's. */
  decisions?: DecisionsReaders;
  /** The Runs section's two reads (`GET /api/programmes` and `GET /api/runs/find`), a test's. */
  readers?: ProgrammeRunsReaders;
  /** The Runs & claims tab's claims read, suite read and Break, a test's. */
  tabReaders?: RunsClaimsReaders;
  secrets?: { read?: ReadStoredSecrets; remove?: RemoveSecret; stepUpDeps?: StepUpDeps };
  caps?: ReadCaps;
  state?: ProgrammeStateCall;
  /** The Docs reader's programme read for the key documents panel, a test's. */
  keyDocs?: KeyDocsReader;
  /** The History tab's page read and the Mail section's read, a test's. */
  history?: ReadHistory;
  mail?: ReadProgrammeMail;
}): ReactNode {
  const view = store((s) => s.waiting);
  const { sessions, runs } = useHeard(store);
  // With no list yet, ask for it once on arrival (the header's counters read it, whichever tab is open).
  useUnavailable(store, view !== null);
  const { read, reread } = useGoalsRead(slug);
  const heard = runs ?? NO_RUNS;
  const open = openRunsOf(slug, heard);
  const wave = open.length === 0 ? null : programWave(open);
  // The frame's entry, on the fetched answer's terms (`isGoalsFor`): an entry the panel cannot read is no copy.
  const entry = view?.goals.find((g) => g.program === slug);
  const held = isGoalsFor(entry, slug) ? entry : null;
  const heldItems = new Set<number>([...(view?.items ?? NO_ITEMS), ...(view?.cleared ?? NO_ITEMS)].map((i) => i.id));
  const hue = fleetHues(heard).get(slug) ?? 'none';
  // The list an item opened from Goals names: the one list, filtered to this programme, so its steps stay in this programme, and
  // its way back and its Dismiss return here, to this page (plan PL9; PL11, D-7986; review 1537 F2, keeping review 1402's F3).
  const list: ItemList = { at: 'waiting', programme: slug, back: 'goals' };
  const itemHref = (id: number): string | null => (heldItems.has(id) ? itemPath(id, list) : null);
  const stored = useStoredSecrets(slug, secretItemsKey(slug, view), secrets?.read ?? readStoredSecrets);
  const now = Date.now();
  const home = homeProjectOf(slug, heard);
  const title = programmeTitle(slug, heard);
  const runsView = useProgrammeRuns(slug, runs, readers);
  const fleetFrameSeen = store((s) => s.fleetFrameSeen);
  const stallQuietMs = store((s) => s.stallQuietMs);
  const coordPaused = store((s) => markerState(s.coord?.pause) === 'set');
  const [resumeOpen, setResumeOpen] = useState(false);
  const runsNow = useNow(30_000);
  // Refresh re-reads Goals, the plan, the programmes row, the closed waves and the cap, and (through `epoch`) the Runs & claims
  // tab's claims and suites: one handler over the existing re-reads.
  const [epoch, setEpoch] = useState(0);
  const cap = useCap(epoch, caps ?? readCaps);
  const { reload: reloadRuns } = runsView;
  const refresh = useCallback(() => { reread(); reloadRuns(); setEpoch((n) => n + 1); }, [reread, reloadRuns]);
  // One link maker per programme, so the Runs table's memoised rows are not drawn again on every render of the screen.
  const epicHrefOf = useCallback((key: string) => epicPath(slug, key), [slug]);
  // The History tab's links: an item opens its page from this programme's list whatever its age (D-8194's read); a call its place
  // on this programme's Decisions tab (`decisionsCallPath`, programme console C3).
  const historyLinks = useMemo<HistoryLinks>(() => ({ run: (id) => runPath(id), epic: (key) => epicPath(slug, key),
    item: (id) => itemPath(id, { at: 'waiting', programme: slug, back: 'goals' }), call: (id) => decisionsCallPath(slug, id) }), [slug]);
  // The plan is read again when one of this programme's runs or items moves (the frames' own rows, never a second poll), or on Refresh.
  const work = useWorkRead(slug, `${planKey(slug, heard, view)}#${epoch}`);
  const runFacts = useMemo(() => runFactsOf(slug, heard), [slug, heard]);
  const chips = useMemo(() => liveChipsOf(runs, sessions, slug), [runs, sessions, slug]);
  const [runDrawer, setRunDrawer] = useState<{ runId: number; ticket: DrawerTicket | null; abandon: boolean } | null>(null);
  const [brief, setBrief] = useState<BriefTarget | null>(null);
  const fleetSessions = sessions ?? NO_SESSIONS;
  const entries = view === null || sessions === null || runs === null ? [] : needsYou(view.items, sessions, runs);
  const row = runsView.row;
  const subWave = row !== null && row.currentWave !== null ? waveOfWords({ wave: row.currentWave, waveOf: row.waveOf }) : wave !== null ? waveOfWords(wave) : null;
  const lifecycle = lifecycleOf(row);
  // The key documents: asked once the runs are heard (and, with no home project, the sessions and the programmes row whose
  // claimant the project choice falls back on, answered in any way), in the home project or else the coordinator session's;
  // again on Refresh (`epoch`). Until then the panel says it is reading, never that no run names the project.
  const docsProject = keyDocsProject(home, keyDocsCoordinator(slug, heard, row?.claimedBy ?? null), fleetSessions);
  const keyDocsRead = useProgrammeKeyDocs({
    slug, project: docsProject, ready: runs !== null && (home !== null || (sessions !== null && runsView.programmesAnswered)), epoch,
    ...(keyDocs === undefined ? {} : { reader: keyDocs }),
  });
  const waitingCount = programmeWaitingCount(view, sessions, runs, slug);
  const counters = programmeCounters({ slug, runs, cap, waiting: waitingCount, items: view?.items ?? NO_ITEMS, isStuck: isStuckRun });
  // The Waiting tab's tone is the waiting counter's danger and nothing else: the counter owns the blocking rule (review 4952 C5).
  const waitingTone = counters.find((c) => c.key === 'waiting')?.tone === 'danger' ? 'danger' : 'neutral';
  // The tab is the URL's (programme console C1, design §5.6): a tab tapped moves the address, and the address moves the tab, so a
  // reload, a link and Back keep it. The state follows the route, and moves at once on a tap.
  const [tab, setTabState] = useState<ProgrammeTab>(routeTab);
  useEffect(() => { setTabState(routeTab); }, [routeTab]);
  const setTab = useCallback((t: ProgrammeTab): void => {
    setTabState(t);
    const href = programmeTabPath(slug, t);
    if (location.pathname !== href) navigate(href);
  }, [slug]);
  // Projects lands here next time (design §6 call 1): the programme last opened on this device.
  useEffect(() => { rememberProgramme(slug); }, [slug]);
  const index = useConsoleIndex();
  const products = readValue(useProjectsStore((s) => s.products));
  const parent = products?.products.find((p) => p.programmes.some((member) => member.slug === slug))
    ?? (products?.unassigned.some((member) => member.slug === slug) ? null : undefined);
  const picker = programmePicker({
    index: index.programmes, rows: runsView.rows, current: slug,
    waitingOf: (s) => programmeWaitingCount(view, sessions, runs, s),
    stalledOf: (s) => (runs ?? []).some((r) => r.program === s && isStuckRun(r)),
  });
  const decisionsRead = useDecisionsRead(slug, `${callsKey(slug, view)}#${epoch}`, tab === 'decisions', decisions.read);
  const base = useId();
  const ids = (t: ProgrammeTab): { tab: string; panel: string } => ({ tab: `${base}-tab-${t}`, panel: `${base}-panel-${t}` });
  const docs = useSessionDocsDrawer();
  const tabsRef = useRef<HTMLDivElement>(null);
  const openTab = (t: CounterTab): void => setTab(t);
  return (
    <DocsDrawerOpenerContext value={docs.opener}>
      <div className="wl pv ph-workspace" data-program={slug} data-hue={hue}>
        <PortfolioBar store={store} />
        <ProgrammeHeader parent={parent} slug={slug} title={title} hue={hue} counters={counters} picker={picker}
          lifecycle={lifecycle} coordinator={boundCoordinatorOf(row)} coordinatorLine={coordinatorLineOfRow(row)} sessions={fleetSessions} project={home} onOpenTab={openTab} onRefresh={refresh} onChanged={refresh}
          back={<Back to={FLEET_PATH} label="Back to Fleet" />}
          {...(state === undefined ? {} : { call: state })}
          {...(secrets?.stepUpDeps === undefined ? {} : { stepUpDeps: secrets.stepUpDeps })}>
          {subWave !== null && <span className="pv-sub">{subWave}</span>}
          <ProgrammeHeadFacts view={runsView} sessions={fleetSessions} fleetFrameSeen={fleetFrameSeen} runsHeard={runs !== null}
            needs={needsYouCount(entries, slug)} quietMs={stallQuietMs} paused={coordPaused} nowMs={runsNow} onResume={() => setResumeOpen(true)} />
        </ProgrammeHeader>
        <HeadResumeSheet open={resumeOpen} onClose={() => setResumeOpen(false)} view={runsView} sessions={fleetSessions}
          fleetFrameSeen={fleetFrameSeen} title={title} project={home} />
        {/* `ph-tabs-row`: the grid item round the tabs may be narrower than its words, so a phone's row scrolls inside the page. */}
        <div ref={tabsRef} className="ph-tabs-row">
          <Tabs tab={tab} onTab={setTab} ids={ids} counts={{
            work: null,
            runs: { text: runs === null ? NO_FRAME : String(open.length), tone: 'neutral' },
            waiting: { text: waitingCount === null ? NO_FRAME : String(waitingCount), tone: waitingTone },
            // The big calls still to see, as the frame holds them: a call never counts as waiting, so its tone is never danger.
            decisions: { text: view === null ? NO_FRAME : String(openCallsOf(view, slug).length), tone: 'neutral' },
            history: null,
          }} />
        </div>
        <div className="ph-body">
          <div className="ph-panel" role="tabpanel" id={ids(tab).panel} aria-labelledby={ids(tab).tab} data-panel={tab}>
            {tab === 'work' && (
              <WorkMapTab slug={slug} read={work} runs={runFacts} runHref={(id) => runPath(id)} itemHref={itemHref}
                epicHref={(key) => epicPath(slug, key)}
                documents={<ProgrammeDocsPanel slug={slug} read={keyDocsRead} />}
                chips={chips} onOpenRun={(runId, ticket, act) => setRunDrawer({ runId, ticket, abandon: act === 'abandon' })} onOpenBrief={setBrief}
                goals={(figures, source) => (
                  <ProgrammeGoals slug={slug} title={title} read={read} held={held} reread={reread} homeProject={home}
                    stateWord={lifecycle === null ? null : lifecycleWord(lifecycle)} itemHref={itemHref} figures={figures} doneWhenSource={source} />
                )} />
            )}
            {tab === 'runs' && (
              <RunsClaimsTab view={runsView} work={work} sessions={fleetSessions} fleetFrameSeen={fleetFrameSeen} runsHeard={runs !== null}
                quietMs={stallQuietMs} epicHref={epicHrefOf} epoch={epoch} {...(tabReaders === undefined ? {} : { readers: tabReaders })}>
                <StoredSecretsSection slug={slug} secrets={stored.secrets} now={now} onRemoved={stored.reread}
                  removeSecret={secrets?.remove ?? removeStoredSecret}
                  {...(secrets?.stepUpDeps === undefined ? {} : { stepUpDeps: secrets.stepUpDeps })} />
                <ProgrammeMailSection slug={slug} epoch={epoch} {...(mail === undefined ? {} : { read: mail })} />
              </RunsClaimsTab>
            )}
            {tab === 'waiting' && (
              // What the programme waits on, over ALL its runs (`programmeWaitsOn` leaves the finished ones out itself), once heard.
              <WaitingList store={store} scope={slug} emptyWords={waitsOnSentence(runs === null ? null : programmeWaitsOn(runs.filter((r) => r.program === slug)))} />
            )}
            {tab === 'decisions' && (
              <DecisionsTab slug={slug} view={view} read={decisionsRead} now={now} call={call} itemHref={itemHref}
                onSeen={decisions.seen} onOverturn={decisions.overturn} />
            )}
            {tab === 'history' && <ProgrammeHistoryTab slug={slug} epoch={epoch} links={historyLinks} {...(history === undefined ? {} : { read: history })} />}
          </div>
          {tab !== 'runs' && tab !== 'work' && runs !== null && open.length > 0 && (
            <aside className="ph-current" aria-label="Open runs">
              <h2>Open runs <span>{open.length}</span></h2>
              {open.slice(0, 6).map((run) => (
                <Button key={run.id} variant="ghost" size="fit"
                  onClick={() => setRunDrawer({ runId: run.id, ticket: null, abandon: false })}>
                  <strong>#{run.id}</strong>
                  <span>{run.kind}</span>
                  <span>{run.state}</span>
                </Button>
              ))}
              <Button variant="ghost" size="fit" onClick={() => setTab('runs')}>Runs &amp; claims</Button>
            </aside>
          )}
        </div>
      </div>
      <RunDrawer runId={runDrawer?.runId ?? null} ticket={runDrawer?.ticket ?? null} runs={runs} sessions={sessions} fleetFrameSeen={fleetFrameSeen}
        claims={{ onOpen: () => setTab('runs') }} onClose={() => setRunDrawer(null)} opensAbandon={runDrawer?.abandon === true} />
      <BriefDrawer target={brief} onClose={() => setBrief(null)} />
      <DocsDrawer {...docs.drawer} fallbackFocus={() => tabsRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? null} />
    </DocsDrawerOpenerContext>
  );
}
