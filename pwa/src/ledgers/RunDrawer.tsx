// The run drawer (programme console C5; spec 2026-12-15 §5.3): a ticket's live chip opens its run here, in a side `Sheet`,
// rather than leaving the page. Ring L4: it reads the run's record and its signals once per opening and draws what
// `liveChipWords.ts` decides; it decides nothing.
//
// WHAT IT SHOWS: the run's state, its worker's state, its last move, the subject of its worker's last report, its tip (the
// hand-off commit, else its branch), its checks (the suite word of its last wave-done) and the stall watch's escalation; links to
// the run page, the Inbox and the run's claims.
//
// THE FALLBACK (the operator's rulings of 2026-12-15). Abandon run, and Reclaim when its claimant reads gone, are offered only on a
// run carrying the stall watch's last alarm (`fallbackActsOf`). Each opens the existing sheet over the existing door:
// `AbandonSheet` (`POST /api/runs/:id/abandon`), naming the run, its ticket and what the abandon does to the ticket
// (`abandonTicketLine`), and `ResumeSheet` at its hand-over step (`POST /api/runs/:id/reclaim`). Each sheet says its door's
// refusals in the door's own words. Opened with `opensAbandon` (a chip's "Abandon run…", D-9877), the drawer starts at the abandon
// sheet when the fallback is still offered, and that sheet's Keep it lands on the drawer; otherwise it opens as a chip's tap does.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Sheet, cn, useNow } from '@overlord/ui';
import type { FleetSession, RunRecordAnswer, RunSummary } from '../../../shared/api';
import type { TicketState } from '../../../shared/plan';
import { AbandonSheet, abandonChildOf } from '../fleet/AbandonSheet';
import { ResumeSheet } from '../fleet/ResumeSheet';
import { coordinatorPresence } from '../fleet/presence';
import { resumeHeirs } from '../fleet/resumeHeirs';
import { coordinatorOf, runStateWord, workerOf } from '../fleet/runWords';
import { inAppClick } from '../fleet/settingsText';
import { api, type RunSignalsAnswer } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { placePath, runPath } from '../lib/routes';
import {
  RUN_DRAWER_WORDS as W, WORKER_STATE_WORD, abandonTicketLine, escalationWords, fallbackActsOf, workerStateOf,
} from './liveChipWords';
import { handoffWords, suiteWords } from './runsClaimsWords';
import { suiteReadOf } from './runsTable';
import { movedWords } from './workMapWords';

/** The ticket the drawer was opened from, when it was opened from one. */
export interface DrawerTicket { readonly key: string; readonly title: string; readonly state: TicketState | null }

/** Where the run's claims are: an in-page act (the programme screen's Runs & claims tab) or an address (the programme). */
export type ClaimsDoor = { readonly onOpen: () => void } | { readonly href: string };

type Read<T> = { readonly kind: 'reading' } | { readonly kind: 'failed' } | { readonly kind: 'ok'; readonly answer: T };

/** One read per opening: a new id starts afresh, and an answer for an id no longer shown is dropped. */
function useRead<T>(id: number | null, read: (id: number) => Promise<T>): Read<T> {
  const [held, setHeld] = useState<{ id: number; read: Read<T> } | null>(null);
  useEffect(() => {
    if (id === null) return undefined;
    let live = true;
    setHeld({ id, read: { kind: 'reading' } });
    read(id).then((answer) => { if (live) setHeld({ id, read: { kind: 'ok', answer } }); }, () => { if (live) setHeld({ id, read: { kind: 'failed' } }); });
    return () => { live = false; };
  }, [id, read]);
  return held !== null && held.id === id ? held.read : { kind: 'reading' };
}

/** The Inbox, the fleet's mail feed (the route table's `inbox` place); the drawer's mail link lands there. */
const INBOX = placePath('inbox');

const readRecordDefault = (id: number): Promise<RunRecordAnswer> => api.runRecord(id);
const readSignalsDefault = (id: number): Promise<RunSignalsAnswer> => api.runSignals(id);

/** One labelled fact of a drawer; the brief drawer draws its plan text with it too. */
export function Fact({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return <div className="rdw-fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

export function RunDrawer({ runId, ticket, runs, sessions, fleetFrameSeen, claims, onClose, opensAbandon = false, readRecord = readRecordDefault, readSignals = readSignalsDefault }: {
  runId: number | null;
  ticket: DrawerTicket | null;
  /** The runs frame (open runs), or null before it landed. */
  runs: readonly RunSummary[] | null;
  /** The fleet's sessions, or null before the fleet frame landed. */
  sessions: readonly FleetSession[] | null;
  fleetFrameSeen: boolean;
  claims: ClaimsDoor | null;
  onClose: () => void;
  /** Start at the abandon sheet (a chip's "Abandon run…"), when `fallbackActsOf` still offers it. */
  opensAbandon?: boolean;
  readRecord?: (id: number) => Promise<RunRecordAnswer>;
  readSignals?: (id: number) => Promise<RunSignalsAnswer>;
}): ReactNode {
  const now = useNow(30_000);
  const record = useRead(runId, readRecord);
  const signals = useRead(runId, readSignals);
  // The sheet the operator chose for THIS opening; before any choice, the opening's own (`opensAbandon`). A new run id starts afresh.
  const [chosen, setChosen] = useState<{ readonly runId: number; readonly sheet: 'abandon' | 'reclaim' | null } | null>(null);
  useEffect(() => { setChosen(null); }, [runId]);
  const byId = useMemo(() => new Map((sessions ?? []).map((s) => [s.id, s])), [sessions]);
  if (runId === null) return null;
  const live = runs?.find((r) => r.id === runId) ?? null;
  const run: RunSummary | null = live ?? (record.kind === 'ok' ? record.answer.run : null);
  const answer = record.kind === 'ok' ? record.answer : null;
  const session = run === null ? null : workerOf(run, byId);
  const worker = run === null ? null : workerStateOf(run, session, sessions !== null);
  const acts = fallbackActsOf(run);
  const sheet = chosen !== null && chosen.runId === runId ? chosen.sheet : opensAbandon && acts.abandon ? 'abandon' : null;
  const setSheet = (next: 'abandon' | 'reclaim' | null): void => setChosen({ runId, sheet: next });
  const suite = signals.kind === 'reading' ? null : suiteReadOf(signals.kind === 'ok' ? signals.answer : null);
  const presence = run === null ? 'unknown' : coordinatorPresence(run.claimedBy, coordinatorOf(run, byId), fleetFrameSeen);
  const href = runPath(runId);
  const claimsLink = claims === null ? null : 'href' in claims
    ? <a className={cn(GHOST_ANCHOR, 'rdw-link')} href={claims.href} onClick={(e) => { inAppClick(claims.href)(e); onClose(); }}>{W.claims}</a>
    : <Button variant="ghost" size="fit" className="rdw-claims" onClick={() => { claims.onOpen(); onClose(); }}>{W.claims}</Button>;
  return (
    <>
      <Sheet open={sheet === null} onClose={onClose} title={W.title(runId)} size="md">
        <div className="run-drawer" data-run-drawer={runId}>
          {run === null
            ? <p className="wl-note" role={record.kind === 'failed' ? 'alert' : 'status'}>{record.kind === 'failed' ? W.failed : W.reading}</p>
            : (
              <dl className="rdw-facts">
                <Fact label={W.state}>{runStateWord(run)}</Fact>
                <Fact label={W.worker}>{worker === null ? W.notRead : WORKER_STATE_WORD[worker]}</Fact>
                <Fact label={W.lastMove}>{run.lastMoveAt === undefined ? W.notRead : run.lastMoveAt === null ? W.noMove : movedWords(run.lastMoveAt, now)}</Fact>
                <Fact label={W.lastReport}>{answer === null || answer.lastReport === undefined ? W.notRead : answer.lastReport === null ? W.none : answer.lastReport.subject}</Fact>
                <Fact label={W.tip}>{typeof run.handoffCommit === 'string' ? handoffWords(run.handoffCommit) : run.branch ?? W.none}</Fact>
                <Fact label={W.checks}>{suite === null || suite === 'reading' ? W.reading : suite === 'failed' ? W.notRead : suite === 'none' ? W.none : suiteWords(suite)}</Fact>
                <Fact label={W.stall}>{run.stallEscalation === undefined ? W.noEscalation : escalationWords(run.stallEscalation, now)}</Fact>
              </dl>
            )}
          <p className="rdw-links">
            <a className={cn(GHOST_ANCHOR, 'rdw-link')} href={href} onClick={(e) => { inAppClick(href)(e); onClose(); }}>{W.openRun}</a>
            <a className={cn(GHOST_ANCHOR, 'rdw-link')} href={INBOX} onClick={(e) => { inAppClick(INBOX)(e); onClose(); }}>{W.mail(run?.unreadMail ?? 0)}</a>
            {claimsLink}
          </p>
          {acts.abandon && (
            <div className="rdw-fallback" data-fallback="escalated">
              <p className="wl-note">{W.fallbackLead}</p>
              <Button variant="danger-ghost" size="fit" className="rdw-abandon" onClick={() => setSheet('abandon')}>{W.abandon}</Button>
              {acts.reclaim && <Button variant="ghost" size="fit" className="rdw-reclaim" onClick={() => setSheet('reclaim')}>{W.reclaim}</Button>}
            </div>
          )}
        </div>
      </Sheet>
      <AbandonSheet run={sheet === 'abandon' ? run : null} workspaceChild={abandonChildOf(session ?? undefined)} coordinatorPresence={presence}
        ticket={ticket === null ? undefined : { key: ticket.key, title: ticket.title, line: abandonTicketLine(ticket.state === null ? null : { key: ticket.key, state: ticket.state }) }}
        onClose={() => setSheet(null)} onDone={onClose} />
      <ResumeSheet run={sheet === 'reclaim' ? run : null} atReclaim onClose={() => setSheet(null)} onDone={onClose}
        heirs={run === null || sessions === null ? [] : resumeHeirs(sessions, run.homeProject ?? run.project, run.claimedBy, fleetFrameSeen)} />
    </>
  );
}
