// The Runs & claims tab's Claims panel (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §4). Ring L4: it draws what
// `claimsTable.ts` decided, with its words from `runsClaimsWords.ts`, and owns the Break confirmation.
//
// BREAK. An active claim's Break opens a confirmation that names the claim, its holder, its first path (and how many more) and its
// run. Break there calls the operator's break door once (`api.breakClaim`). On success the sheet closes, the panel's polite status
// says "Claim #N broken" and the panel re-reads; the project read carries live and recently lapsed claims only, so the broken row
// leaves the list. A 2xx the console cannot read says the break may have landed, and the panel re-reads the same way. A refusal
// stays in the sheet as one plain sentence (`breakRefusalOf`), never a bare code, and the panel re-reads after it too, so a claim
// that lapsed while the sheet was open reads lapsed and loses its Break.
//
// ONE BREAK IN FLIGHT, OWNED BY THE PANEL. The panel, not the sheet, holds the request that is out: which claim it is for, guarded
// by a ref so a second submit in the same batch sends nothing. While one is out, Break is disabled in every sheet, for any claim;
// Cancel stays enabled, closes the sheet and cannot recall the request. An answer that finds the sheet no longer open on its claim
// (closed, or open on another claim) says its outcome in the panel's status ("Claim #N broken", the maybe-landed sentence, or
// `breakRefusedWords` for a refusal, since the sheet that would show it is gone) and re-reads, and moves no focus and shows
// nothing in the sheet that is open. An open sheet hides the panel from assistive technology, so an outcome that arrives while a
// sheet is open on another claim is held and said, as a fresh node of the one status, when that sheet closes.
//
// SAID ONLY ONCE THE STATUS IS EXPOSED. Text already in a region when it stops being hidden is not announced, and the panel can
// be hidden (`aria-hidden`) at the moment a sentence is said: a sheet that is open hides it, and the sheet lifts that hide as it
// closes, a step after the close that says the sentence. So every sentence this panel says, a held outcome and a sheet's own answer
// alike, is written into the status only once no ancestor of the status carries `aria-hidden="true"`: at once when none does, else
// when a watcher on the page first sees it exposed. The exposure is measured, never timed.
//
// THE FOCUS (review 5045 F4). A settled break puts the focus on the panel's heading, and so does closing the sheet once its opener
// has left the list (a refusal that took the row away): never the page. The sheet's own give-back, and the dialog library's on the
// next task, go to the opener first, so the panel moves the focus after both. A re-read that removes the opener after the sheet is
// closed (Cancel before the re-read lands) is caught by each Break button's stable ref, which sees the focused button detach, and
// a layout effect hands the focus to the heading when the page holds it.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, MONO_PATH, Sheet, cn } from '@overlord/ui';
import type { ClaimSummary } from '../../../shared/api';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { inAppClick } from '../fleet/settingsText';
import { runPath, sessionPath } from '../lib/routes';
import { breakable, pressRefusalOf, type ProgrammeClaim } from './claimsTable';
import { SheetActions } from './ProgrammeHeader';
import { FailedLine } from './RunsPanel';
import {
  BREAK_WORD, CLAIMS_FAILED, CLAIMS_HEADING, CLAIM_COLUMNS, NO_CLAIMS, breakLabel, breakMaybeLandedWords, breakQuestion,
  breakRefusalOf, breakRefusedWords, breakSentence, claimBrokenWords, openRunLabel, saidTogether,
} from './runsClaimsWords';
import { toneOf } from './stateTone';

/** Breaks one claim (`api.breakClaim`): its answer, `unreadable` for a 2xx with no readable body; a test passes its own. */
export type BreakClaim = (id: number) => Promise<unknown>;
const breakClaim: BreakClaim = (id) => api.breakClaim(id);

/** The claims read as the panel draws it: not answered yet, failed, or this programme's rows. */
export type ClaimsView = 'reading' | 'failed' | readonly ProgrammeClaim[];

/** How a break settled: the door answered, or its 2xx could not be read. */
type Settled = 'broken' | 'maybe';

/** Whether the focus is on the page: nothing holds it, or what held it has left the document. */
const focusOnPage = (): boolean => {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected;
};

/** The confirmation, drawn from what the panel holds: the claim, the sentence of a refusal, and whether a break is in flight (for
 *  any claim). It owns no request. */
function BreakSheet({ claim, refusal, busy, onClose, onSubmit }: {
  claim: ClaimSummary | null; refusal: string | null; busy: boolean; onClose: () => void; onSubmit: (claim: ClaimSummary) => void;
}): ReactNode {
  if (claim === null) return null;
  return (
    <Sheet open onClose={onClose} title={breakQuestion(claim.id)}>
      {/* The header's sheet rules (`.ph-sheet`, programmeWork.css): one look for the screen's confirmations. */}
      <form className="ph-sheet" data-sheet="break" onSubmit={(ev) => { ev.preventDefault(); onSubmit(claim); }}>
        <p className="ph-consequence">{breakSentence(claim)}</p>
        {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
        <SheetActions onCancel={onClose} act={BREAK_WORD} variant="danger" disabled={busy} />
      </form>
    </Sheet>
  );
}

export function ClaimsPanel({ claims, sessionIds, onReload, call = breakClaim }: {
  claims: ClaimsView;
  /** The fleet's session ids, so a holder in the fleet frame links its session. */
  sessionIds: ReadonlySet<string>;
  onReload: () => void;
  call?: BreakClaim;
}): ReactNode {
  const [target, setTarget] = useState<ClaimSummary | null>(null);
  /** The latest rows the panel was handed, as a press reads them (the sheet holds the claim as it was when it opened). */
  const rows = useRef(claims);
  rows.current = claims;
  /** The claim the sheet is open on, as an answer that arrives later reads it (the committed `target` is not visible to it). */
  const openOn = useRef<number | null>(null);
  // The panel's polite status: one region that never moves; each thing it says is a fresh node keyed by its own number, so a
  // sentence said again is a change a screen reader hears, and the region holds no child while quiet (`.prc-said:empty`).
  const [said, setSaid] = useState<{ readonly n: number; readonly text: string } | null>(null);
  const saidCount = useRef(0);
  /** An outcome that arrived while a sheet was open on another claim: the open sheet hides the panel from assistive technology,
   *  so it is said when that sheet closes. */
  const held = useRef<string | null>(null);
  const region = useRef<HTMLParagraphElement>(null);
  /** The sentence said but not yet written: words already in a region when it is exposed again are not announced, so while an
   *  ancestor of the region carries `aria-hidden="true"` (the dialog library's hide, which outlasts a sheet's close) it waits here
   *  and a watcher on the page writes it the first time the region is exposed. */
  const pending = useRef<string | null>(null);
  const watcher = useRef<MutationObserver | null>(null);
  const stopWatching = (): void => { watcher.current?.disconnect(); watcher.current = null; };
  const flush = (): void => {
    const text = pending.current;
    const el = region.current;
    if (text === null || el === null || el.closest('[aria-hidden="true"]') !== null) return;
    pending.current = null;
    stopWatching();
    setSaid({ n: ++saidCount.current, text });
  };
  /** A held outcome goes first, so a sheet's own answer never drops it. */
  const say = (text: string): void => {
    const all = held.current === null ? text : saidTogether(held.current, text);
    held.current = null;
    pending.current = pending.current === null ? all : saidTogether(pending.current, all);
    flush();
    if (pending.current !== null && watcher.current === null) {
      watcher.current = new MutationObserver(flush);
      watcher.current.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-hidden'] });
    }
  };
  const [refusal, setRefusal] = useState<string | null>(null);
  /** The claim whose break request is out, or null: a ref so a second submit in the same batch sees it, and state to draw Break disabled. */
  const inFlight = useRef<number | null>(null);
  const [breaking, setBreaking] = useState<number | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pending.current = null; stopWatching(); };
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Set when the sheet closes: `true` puts the focus on the heading whatever holds it, `false` only when the page holds it. */
  const refocus = useRef<boolean | null>(null);
  const show = (next: ClaimSummary | null): void => { openOn.current = next === null ? null : next.id; setTarget(next); };
  const close = (): void => {
    refocus.current ??= false;
    const owed = held.current;
    held.current = null;
    if (owed !== null) say(owed);
    show(null);
  };
  /** Says an outcome now, or holds it while a sheet is open on another claim (the claim's own sheet is closing as it says it). */
  const sayOrHold = (id: number, text: string): void => {
    if (openOn.current !== null && openOn.current !== id) held.current = held.current === null ? text : saidTogether(held.current, text);
    else say(text);
  };
  const submit = async (c: ClaimSummary): Promise<void> => {
    if (inFlight.current !== null) return;
    // The freshest row decides when the latest read carries it (a newer read may have renewed the lease the sheet's snapshot
    // carries): a claim that is not breakable reaches no door, and the refusal says that row's own state. A row absent from a read
    // lets the door answer, as on main (a released or broken claim drops out of the read), so the snapshot is not judged then. With
    // no list held (the latest read failed) the sheet's snapshot is judged. The window between this clock and the box's closes
    // only at the door, which today still breaks a live claim past its lease that no sweep has reached (the residual the task
    // note names).
    const latest = rows.current;
    const judged = typeof latest === 'string' ? c : latest.find((r) => r.claim.id === c.id)?.claim;
    if (judged !== undefined && !breakable(judged, Date.now())) {
      setRefusal(pressRefusalOf(judged));
      onReload();
      return;
    }
    inFlight.current = c.id;
    setBreaking(c.id);
    setRefusal(null);
    let how: Settled | null = null;
    let sentence = '';
    try {
      how = (await call(c.id)) === 'unreadable' ? 'maybe' : 'broken';
    } catch (err) {
      sentence = breakRefusalOf(err);
    }
    inFlight.current = null;
    if (!mounted.current) return;
    setBreaking(null);
    const stillHere = openOn.current === c.id;
    if (how === null) {
      // A refusal stays in the sheet while it is open on this claim; else the panel says it, with the claim's number.
      if (stillHere) setRefusal(sentence); else sayOrHold(c.id, breakRefusedWords(c.id, sentence));
      onReload();
      return;
    }
    sayOrHold(c.id, how === 'broken' ? claimBrokenWords(c.id) : breakMaybeLandedWords(c.id));
    onReload();
    // Only a sheet still open on this claim is closed and the focus moved: an operator who moved on is left where they are.
    if (stillHere) { refocus.current = true; show(null); }
  };
  useEffect(() => {
    if (target !== null || refocus.current === null) return undefined;
    const always = refocus.current;
    refocus.current = null;
    // After the sheet's give-back and the dialog library's (a task later), so this placement is the last.
    const t = setTimeout(() => {
      if (always || focusOnPage()) heading.current?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [target]);
  // A Break button that leaves while it holds the focus (a re-read that took its row away after the sheet was closed): each
  // button's ref is stable per claim, so React detaches it only on a real removal, while it is still the active element.
  const openers = useRef(new Map<number, HTMLButtonElement>());
  const openerRefs = useRef(new Map<number, (node: HTMLButtonElement | null) => void>());
  const openerLeft = useRef<number | null>(null);
  const openerRef = (id: number): ((node: HTMLButtonElement | null) => void) => {
    let ref = openerRefs.current.get(id);
    if (ref === undefined) {
      ref = (node) => {
        if (node === null) {
          const was = openers.current.get(id);
          if (was !== undefined && document.activeElement === was) openerLeft.current = id;
          openers.current.delete(id);
        } else {
          openers.current.set(id, node);
          if (openerLeft.current === id) openerLeft.current = null;
        }
      };
      openerRefs.current.set(id, ref);
    }
    return ref;
  };
  useLayoutEffect(() => {
    if (openerLeft.current === null) return;
    openerLeft.current = null;
    if (focusOnPage()) heading.current?.focus({ preventScroll: true });
  });
  return (
    <section className="pv-card prc-claims" aria-label={CLAIMS_HEADING} data-testid="programme-claims">
      <h2 className="pv-h" ref={heading} tabIndex={-1}>{CLAIMS_HEADING}</h2>
      <p className="prc-said" role="status" ref={region}>{said !== null && <span key={said.n}>{said.text}</span>}</p>
      {claims === 'reading' ? null
        : claims === 'failed'
          ? <FailedLine text={CLAIMS_FAILED} onRetry={onReload} />
          : claims.length === 0
            ? <p className="pv-none">{NO_CLAIMS}</p>
            : (
              <ul className="prc-claim-list">
                {claims.map(({ claim, word, expiry, breakable }) => (
                  <li key={claim.id} className="prc-claim" data-claim={claim.id} data-word={word}>
                    <span className="prc-claim-head">
                      <span className="prc-claim-id">{`#${claim.id}`}</span>
                      <span className="pw-pill" data-tone={toneOf(word)}>{word}</span>
                      <span className="prc-expiry"><span className="sr-only">{`${CLAIM_COLUMNS.expiry}: `}</span>{expiry}</span>
                    </span>
                    <span className="prc-claim-paths">
                      <span className="sr-only">{`${CLAIM_COLUMNS.paths}: `}</span>
                      {claim.paths.map((p) => <span key={p} className={cn('prc-path', MONO_PATH)}>{p}</span>)}
                      <span className="prc-project">{claim.project}</span>
                    </span>
                    <span className="prc-claim-who">
                      {claim.runId !== null && (
                        <a className={cn(GHOST_ANCHOR, 'prc-link')} href={runPath(claim.runId)} onClick={inAppClick(runPath(claim.runId))}
                          aria-label={openRunLabel(claim.runId)}>{`#${claim.runId}`}</a>
                      )}
                      {sessionIds.has(claim.heldBy)
                        ? <a className={cn(GHOST_ANCHOR, 'prc-link prc-holder')} href={sessionPath(claim.heldBy)} onClick={inAppClick(sessionPath(claim.heldBy))}>{claim.heldBy}</a>
                        : <span className="prc-holder">{claim.heldBy}</span>}
                      {claim.intent !== '' && <span className="prc-intent">{claim.intent}</span>}
                    </span>
                    {breakable && (
                      <Button ref={openerRef(claim.id)} variant="danger-ghost" size="fit" className="prc-break" aria-label={breakLabel(claim.id)}
                        onClick={() => { setRefusal(null); show(claim); }}>{BREAK_WORD}</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
      <BreakSheet claim={target} refusal={refusal} busy={breaking !== null} onClose={close} onSubmit={(c) => { void submit(c); }} />
    </section>
  );
}
