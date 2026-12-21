// A coordinator's programme, drawn as one box inside its project card (Task G2): a kicker, the coordinator's own row,
// a tray of its workers and the children toggle as its footer. Every row is the card's own (`ProjectCard`'s
// `rowBody`, handed in as `drawRow`), so the box adds no row renderer and no door: it decides nothing either, since
// its members, state, hue, tray and words are `programmeBoxes.ts`'s.
//
// In Instrument's Status view (Task G3, D-7333) the box is drawn with `mode`'s `folded: 'needs-only'`: its tray is the
// members that ask the operator, handed in (`statusGroups.ts`'s `statusView`), so it does not fold, has no footer and
// no far-worker line, and its kicker names the project, which no card is there to say.
//
// The waiting chip (desktop-polish PL5b, D-7713) sits after the title: "N waiting on you", only above zero, a `Door` to the
// one Waiting on you list filtered to the programme (PL11, D-7986; spec §2, D29: one Waiting on you page). It reads its programme's count off the fleet store's one `waiting` list, on a leaf of its own as the
// movement readout does (the selector returns the NUMBER, so a frame that changes no count renders nothing), and it takes
// no prop: the card's memo holds, and neither skin's list passes it anything.
//
// EVERY BOX IS A DOOR INTO ITS PROGRAMME'S GOALS PAGE (desktop-polish PL10, D26 amended, D-7952; the operator's steer of
// 2026-11-04): its title opens the page whatever the count, and a box whose programme has a pinned spec links it ("Spec", the Docs reader
// address `programmeSpecHref` builds from the waiting frame's Goals and the heard runs, the programme view's own source), on a
// leaf of its own that selects the address string, so the card's memo holds. A slug the view refuses keeps a plain title.
//
// The movement readout ticks on its own leaf (`Movement`), as the folded header's `LastActive` does, so the card's
// memo (C9, D-6441) holds: the card never re-renders for the time.
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { BareRow, Door, RoleBadge, TextLink, useNow } from '@overlord/ui';
import { boardHome, type RunSummary } from '../../../shared/api';
import { SpecLink } from '../ledgers/GoalsPanel';
import { programmeSpecHref } from '../ledgers/ledgerLinks';
import { programmeWaitingCount } from '../ledgers/ledgerWords';
import { navigate } from '../lib/router';
import { programmeIsOpenable, programmePath, waitingPath } from '../lib/routes';
import { useFleetStore } from '../stores/fleet';
import { heardRuns, heardSessions } from './useHeard';
import { WAITING_BADGE_UNIT, badgePrint } from './navBadges';
import { inAppClick } from './settingsText';
import { fleetRowKey, type FleetRow } from './nestFleet';
import {
  footerWords, movementWords, programmeProgress, reposWords, type BoxState, type ProgHue, type ProgrammeBoxView, type Tray,
} from './programmeBoxes';
import { useFleetProgramme } from './FleetProgrammes';
import type { PanelProgramme, ProgrammeKickerFacts } from './programmePanel';
import './programmeBox.css';

/** No runs heard: the Spec link's home project is looked for in none. */
const NO_RUNS: readonly RunSummary[] = [];

/** Keyed on the box's state where it is drawn, so when the state turns (a box crossing its stall boundary, Task G1b) its
 *  clock starts again at that instant: the readout agrees with the state from the boundary on (spec §2.5), never "no
 *  move 1h 59m" on a stalled box for up to 30 s. */
function Movement({ view, state, nowMs }: {
  view: Pick<ProgrammeBoxView, 'lastMoveAt' | 'waiting'>; state: BoxState; nowMs: number | undefined;
}): ReactNode {
  const tick = useNow(30_000, nowMs === undefined && view.lastMoveAt !== null);
  const words = movementWords(view, state, nowMs ?? tick);
  return words === '' ? null : <span className="pg-moved" data-state={state}>{words}</span>;
}

/** The chip's words, "<figure> waiting on you", the navigation badge's unit (`WAITING_BADGE_UNIT`). The figure drawn is the
 *  badges' own print (`badgePrint`, one cap, "99+"), so the widest chip is a known width and the layout is measured with it;
 *  the figure spoken is the real count, as every navigation badge's accessible name carries it (`navBadges.ts`). One
 *  spelling for both (carry C, D-7951; review 1388's advisories). */
const waitingChipWords = (figure: string): string => `${figure} ${WAITING_BADGE_UNIT}`;

/** The box's Spec link: the pinned spec in the Docs reader, or nothing without a pin or a home project. */
function BoxSpec({ slug, title }: { slug: string; title: string }): ReactNode {
  // The home project comes from the runs heard; before a runs frame, no run names one (`heardRuns`). One selector, answering
  // the href, so a frame that leaves the link as it was does not draw it again.
  const href = useFleetStore((s) => (s.waiting === null ? null : programmeSpecHref(slug, s.waiting.goals, heardRuns(s) ?? NO_RUNS)));
  return <SpecLink href={href} programme={title} className="pg-spec" />;
}

/** The box's title, a door into the programme view when the view takes the slug; otherwise the title as words. */
function Title({ slug, title }: { slug: string; title: string }): ReactNode {
  if (!programmeIsOpenable(slug)) return <span className="pg-title">{title}</span>;
  const href = programmePath(slug);
  return <TextLink className="pg-title-door" href={href} onClick={inAppClick(href)}><span className="pg-title">{title}</span></TextLink>;
}

/** The chip: nothing at zero (and while no list has been heard), else the count in words, and a way into the one list, filtered
 *  to the programme. */
function WaitingChip({ slug, title }: { slug: string; title: string }): ReactNode {
  // The same number the Goals page's link reads (`waitingTotal`): open items plus its sessions' questions. The
  // fleet's rows and runs count only once their frames have landed, as the navigation badge reads them.
  // One selector, answering the count, so a frame that leaves it as it was does not draw the chip again.
  const count = useFleetStore((s) => programmeWaitingCount(s.waiting, heardSessions(s), heardRuns(s), slug));
  if (count === null || count === 0) return null;
  const drawn = waitingChipWords(badgePrint(count));
  const spoken = waitingChipWords(String(count));
  // A slug the programme view would refuse (a name the route cannot carry) is told as a plain count, as before PL11: an item
  // opened from a list filtered to it could not carry that filter in its link (`listOfFromWord` reads slugs only). A screen
  // reader hears the real count there too: the capped figure is hidden from it, and the real one is said in its place.
  if (!programmeIsOpenable(slug)) {
    return (
      <span className="pg-waiting-plain">
        <span aria-hidden="true">{drawn}</span>
        <span className="sr-only">{spoken}</span>
      </span>
    );
  }
  return (
    <Door
      className="pg-waiting" glyph="›" aria-label={`${spoken} in ${title}`}
      onClick={() => navigate(waitingPath(slug))}
    >
      {drawn}
    </Door>
  );
}

/** The box's progress, on a leaf of its own: the board's row for the slug (`useFleetProgramme`, the one provider's answer)
 *  through `programmeProgress`, else the frame's own waves, which is all a render outside a provider reads. It is the kicker's
 *  ONLY reader of that context, so a new answer from the board re-renders this leaf and not the card around it. */
function BoxProgress({ slug, frame }: { slug: string; frame: ProgrammeKickerFacts['frame'] }): ReactNode {
  const progress = programmeProgress(useFleetProgramme(slug), frame);
  if (progress === null) return null;
  return (
    <span className="pg-prog">
      {progress.share !== null && (
        <span className="pg-bar" aria-hidden="true">
          <i style={{ width: `${Math.round(progress.share * 100)}%` }} />
        </span>
      )}
      <span className="pg-count">{progress.text}</span>
    </span>
  );
}

/** A programme's kicker: the title door, the waiting chip and the Spec link, then its progress, the repositories its runs
 *  work in (less `except`, the project the surface already names) and, for a programme with no coordinator row of its own
 *  (a second or an orphaned one), the coordinator's words with the programme's move after them. A led box draws the same
 *  kicker with `coordinatorWords` null: its coordinator row says both. `more` and `project` are the box's own extras (the
 *  "+ N more" word; the Status view's project name). */
export function BoxKicker({ facts, state, except, now, more = 0, project }: {
  facts: ProgrammeKickerFacts;
  state: BoxState;
  /** The project to leave out of the repositories line: the card's own, which the card already names. */
  except: string | null;
  /** A test's clock for the move; absent, it ticks its own. */
  now?: number;
  more?: number;
  project?: string;
}): ReactNode {
  const repos = reposWords(facts.repos, except);
  return (
    <div className="pg-kicker" data-hue={facts.hue}>
      {/* D-8817: the icon, the hue and the waves bar say programme, so the word is not drawn; the icon keeps its name and a
          hover title (the badge primitive the coordinator's mark uses, so a mouse user still gets the word on hover). */}
      <RoleBadge icon="workflow" label="Programme" title="Programme" className="pg-ico" />
      <Title slug={facts.slug} title={facts.title} />
      <WaitingChip slug={facts.slug} title={facts.title} />
      <BoxSpec slug={facts.slug} title={facts.title} />
      {more > 0 && <span className="pg-also">{`+ ${more} more`}</span>}
      {project !== undefined && (
        <>
          <span className="pg-sep" aria-hidden="true">·</span>
          <span className="pg-project">{project}</span>
        </>
      )}
      <BoxProgress slug={facts.slug} frame={facts.frame} />
      {repos !== null && <div className="pg-repos">{repos}</div>}
      {facts.coordinatorWords !== null && (
        <div className="pg-coordline">
          <span className="pg-coordwords">{facts.coordinatorWords}</span>
          <Movement key={state} view={facts} state={state} nowMs={now} />
        </div>
      )}
    </div>
  );
}

/** A programme with no box of its own, a coordinator's second programme or an orphaned one (`PanelProgramme.kind`): its kicker
 *  alone, in the box's frame, its repositories' line naming every project (`except` null). Both skins draw it, so the one
 *  component says how (the caller keys it). */
export function ProgrammeRowKicker({ programme }: { programme: PanelProgramme }): ReactNode {
  return (
    <section className="pg-box" data-hue={programme.kicker.hue} data-state={programme.state} data-kind={programme.kind}>
      <BoxKicker facts={programme.kicker} state={programme.state} except={null} />
    </section>
  );
}

export function ProgrammeBox({ view, state, tray, drawRow, drawAbroad, hueOf, onToggleChildren, nowMs, mode, except, repos }: {
  view: ProgrammeBoxView;
  state: BoxState;
  /** The rollup's fold of this box's children (`trayOf`). */
  tray: Tray;
  /** The card's own row: the coordinator at depth 0, a worker at depth 1 in the programme hue `hue`. */
  drawRow: (row: FleetRow, hue?: ProgHue) => ReactNode;
  /** The card's own abroad line, for a far worker. */
  drawAbroad: (run: RunSummary) => ReactNode;
  /** A worker's own programme hue: the lead's, or another of this coordinator's programmes'. */
  hueOf: (row: FleetRow) => ProgHue | undefined;
  onToggleChildren?: (parentId: string) => void;
  /** A test's clock for the movement readout; absent, the readout ticks its own. */
  nowMs?: number;
  /** The Status view's box (Task G3): the tray only as handed in, no footer, no far workers, the project named. */
  mode?: { readonly folded: 'needs-only'; readonly project: string };
  /** The project the repositories line leaves out. Absent: the project the box is drawn under, which its surface already
   *  names: the Status view's project name, else the coordinator's own (the card's). The panel passes `null`, so its
   *  box's own project is named too. */
  except?: string | null;
  /** The repositories to name, when the surface draws another list than the view's (the panel's `reposOf(card.open, box.project)`). */
  repos?: readonly string[];
}): ReactNode {
  const facts: ProgrammeKickerFacts = {
    slug: view.lead.slug, title: view.lead.title, hue: view.lead.hue, frame: view.progress, waiting: view.waiting,
    repos: repos ?? view.repos, lastMoveAt: view.lastMoveAt, coordinatorWords: null,
  };
  const foot = mode === undefined ? footerWords(tray) : null;
  const abroad = mode === undefined ? view.abroad : [];
  return (
    <section className="pg-box" data-hue={view.lead.hue} data-state={state}>
      <BoxKicker
        facts={facts} state={state} except={except === undefined ? (mode?.project ?? boardHome(view.coordinator)) : except}
        more={view.more} project={mode?.project}
      />
      <div className="pg-coord">
        {drawRow({ kind: 'session', depth: 0, session: view.coordinator })}
        <Movement key={state} view={view} state={state} nowMs={nowMs} />
      </div>
      {(tray.rows.length > 0 || abroad.length > 0) && (
        <div className="pg-tray">
          {tray.rows.map((row) => (
            <Fragment key={fleetRowKey(row)}>{drawRow(row, hueOf(row))}</Fragment>
          ))}
          {abroad.length > 0 && <div className="proj-abroad">{abroad.map(drawAbroad)}</div>}
        </div>
      )}
      {foot !== null && tray.summary !== null && (
        <div className="pg-foot">
          <BareRow
            className="proj-children-toggle"
            aria-expanded={tray.summary.expanded}
            onClick={() => onToggleChildren?.(view.coordinatorId)}
          >
            <span className="proj-card-chevron" aria-hidden="true">{tray.summary.expanded ? '▾' : '▸'}</span>
            <span className="proj-children-parts">
              {foot.map((w, i) => (
                <Fragment key={w}>
                  {i > 0 && ' · '}
                  <span className="proj-children-part">{w}</span>
                </Fragment>
              ))}
            </span>
          </BareRow>
        </div>
      )}
    </section>
  );
}
