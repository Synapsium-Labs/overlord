// The programme screen's Decisions tab (programme console C3; spec 2026-12-15 §5.3, §5.4 items 2 and 3, §6 calls 7 and 8). Ring
// L4: it draws what it is handed and decides nothing (the groups, the words and the target are `decisionsWords.ts`'s).
//
// THE ONE LIST OF CALLS (call 7). A coordinator's calls live here alone: the big ones first, each with Seen and Overturn… (the
// existing doors and `OverturnSheet`, through `useCallActs`); the threads parked on a condition; the routine calls folded. The
// end proposal, when the programme has one, links its item. Over them, the header that says why deciding alone is safe, and the
// asks measure of the last 7 days. A call a link names (`?call=<id>`) is marked and scrolled to, its fold opened.
import { useEffect, useRef, type ReactNode } from 'react';
import { BareRow, TextLink } from '@overlord/ui';
import type { CallView } from '../../../shared/api';
import { itemPlainText } from '../../../shared/itemText';
import type { DecisionsRead, WaitingView } from '../../../shared/ledgers';
import { inAppClick } from '../fleet/settingsText';
import { OVERTURN_WORD, SEEN_WORD, callLine } from './callWords';
import {
  DECISIONS_HEAD, DECISIONS_TEXT, DECISIONS_WORD, asksLine, blockLine, callStateLine, callStateOf, decisionGroups, decisionTargetOf,
  endProposalOf,
} from './decisionsWords';
import type { OverturnSend } from './OverturnSheet';
import { useCallActs, type CallActs, type CallSeen } from './useCallActs';
import './ledgers.css';

/** The Decisions read as the tab holds it: not answered yet, refused or unreachable, or the read. Never an empty read for one
 *  that failed. */
export type DecisionsReadState = 'reading' | 'failed' | DecisionsRead;

/** The marks of the row a link names. */
const targetMarks = (on: boolean) => (on ? { 'aria-current': 'true', 'data-target': 'true' } as const : {});

/** One big call: its line, then Seen and Overturn… while it is still the operator's to see, or how and when it was settled. */
function BigCallRow({ call, now, acts, targeted }: { call: CallView; now: number; acts: CallActs; targeted: boolean }): ReactNode {
  const { seen, overturn, asked, refused } = acts;
  const state = callStateOf(call);
  const settled = callStateLine(call, now);
  return (
    <li className="wl-call" data-call={call.id} data-state={state} {...targetMarks(targeted)}>
      <span className="wl-call-line">{callLine(call, now)}{settled === null ? '' : ` · ${settled}`}</span>
      {seen !== null && state === 'open' && (
        <BareRow className="wl-call-act" disabled={asked.has(call.id)} onClick={() => seen(call.id)}>{SEEN_WORD}</BareRow>
      )}
      {overturn !== null && state !== 'overturned' && (
        <BareRow className="wl-call-act" onClick={() => overturn(call)}>{OVERTURN_WORD}</BareRow>
      )}
      {refused.has(call.id) && <span className="wl-call-error" role="alert">{refused.get(call.id)}</span>}
    </li>
  );
}

/** A list of calls that carry no act (the parked threads and the routine calls), each by its own line. */
function PlainCallRows({ calls, line, targetId }: { calls: readonly CallView[]; line: (c: CallView) => string; targetId: number | null }): ReactNode {
  return (
    <ul className="wl-calls-list">
      {calls.map((c) => (
        <li key={c.id} className="wl-call" data-call={c.id} {...targetMarks(c.id === targetId)}>
          <span className="wl-call-line">{line(c)}</span>
        </li>
      ))}
    </ul>
  );
}

export function DecisionsTab({ slug, view, read, now, call = null, itemHref, onSeen, onOverturn }: {
  slug: string; view: WaitingView | null; read: DecisionsReadState; now: number;
  /** The call a link names (`?call=<id>`), or null. */
  call?: number | null;
  /** The end proposal's item page, or null where there is none to open. */
  itemHref: (id: number) => string | null;
  onSeen?: CallSeen; onOverturn?: OverturnSend;
}): ReactNode {
  const { acts, sheet } = useCallActs(onSeen, onOverturn, true);
  const routine = useRef<HTMLDetailsElement>(null);
  const placed = useRef<number | null>(null);
  const calls = read === 'reading' || read === 'failed' ? null : read.calls;
  const target = call === null || calls === null ? null : decisionTargetOf(calls, call);
  // Once per address: open the target's fold and scroll its row into view (a later re-read never scrolls the operator away).
  useEffect(() => {
    if (target === null || target.at === 'absent' || placed.current === target.call.id) return;
    placed.current = target.call.id;
    if (target.at === 'routine' && routine.current !== null) routine.current.open = true;
    document.querySelector(`.pv-decisions li[data-call="${target.call.id}"]`)?.scrollIntoView?.({ block: 'center' });
  }, [target]);
  const proposal = endProposalOf(view, slug);
  const proposalHref = proposal === null ? null : itemHref(proposal.id);
  const groups = calls === null ? null : decisionGroups(calls);
  const targetId = target !== null && target.at !== 'absent' ? target.call.id : null;
  return (
    <section className="pv-card pv-decisions" aria-label={DECISIONS_WORD}>
      <h2 className="pv-h">{DECISIONS_WORD}</h2>
      <p className="pv-none" data-decisions-head="">{DECISIONS_HEAD}</p>
      {proposal !== null && (
        <p className="pv-none" data-end-proposal={proposal.id}>
          {`${DECISIONS_TEXT.endProposal} `}
          {proposalHref === null
            ? itemPlainText(proposal.title)
            : <TextLink href={proposalHref} onClick={inAppClick(proposalHref)}>{itemPlainText(proposal.title)}</TextLink>}
        </p>
      )}
      {read === 'reading' && <p className="wl-note" role="status">{DECISIONS_TEXT.reading}</p>}
      {read === 'failed' && <p className="wl-note" role="alert">{DECISIONS_TEXT.unreadable}</p>}
      {read !== 'reading' && read !== 'failed' && groups !== null && (
        <>
          <p className="wl-note" data-asks="">{asksLine(read.asks)}</p>
          {target?.at === 'absent' && <p className="wl-note" role="status" data-call-absent="">{DECISIONS_TEXT.absent}</p>}
          {read.calls.length === 0 && <p className="wl-note">{DECISIONS_TEXT.none}</p>}
          {groups.big.length > 0 && (
            <section className="wl-calls" data-group="big" aria-label={DECISIONS_TEXT.big}>
              <h3 className="pv-h">{DECISIONS_TEXT.big}</h3>
              <ul className="wl-calls-list">
                {groups.big.map((c) => <BigCallRow key={c.id} call={c} now={now} acts={acts} targeted={c.id === targetId} />)}
              </ul>
            </section>
          )}
          {groups.block.length > 0 && (
            <section className="wl-calls" data-group="block" aria-label={DECISIONS_TEXT.block(groups.block.length)}>
              <h3 className="pv-h">{DECISIONS_TEXT.block(groups.block.length)}</h3>
              <PlainCallRows calls={groups.block} line={(c) => blockLine(c, now)} targetId={targetId} />
            </section>
          )}
          {groups.routine.length > 0 && (
            <details ref={routine} className="wl-calls" data-group="routine">
              <summary className="wl-calls-sum">{DECISIONS_TEXT.routine(groups.routine.length)}</summary>
              <PlainCallRows calls={groups.routine} line={(c) => callLine(c, now)} targetId={targetId} />
            </details>
          )}
        </>
      )}
      {sheet}
    </section>
  );
}
