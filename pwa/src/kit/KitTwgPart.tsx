// The Atlassian CLI's row in the Kit page's Services part (Kit wave 23; ring L4, context C12). It decides nothing: every sentence,
// every "does this show" and every answer's reading is `kitTwgWords.ts` (L1), and the server's doors judge every act.
//
// THE CODE AND ADDRESS live in this component's state alone: dropped when the flow ends or is cancelled, gone with the component,
// and never logged, stored or put in the page's address.
//
// THE COUNTDOWN runs to the code's own end as the server measured it (300 s from the prompt), not to the server's later bound on the
// whole flow: past the first the code no longer works, whatever the server still waits for.
//
// POLLING. The state door is read once on open (and on a return to the page), and every 3 s only while a sign-in waits.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { TwgServiceView } from '../../../shared/kit';
import { Countdown } from '../accounts/RunFrame';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { DoorLines, useCardDoor, type SectionCtx } from '../screens/settings/overlordCards';
import {
  TWG_WORDS as TW, twgButtonsOf, twgCancelSaid, twgCheckSaid, twgEndOf, twgLinkLine, twgPlaceSaid, twgPolicyLineOf, twgPollMsOf, twgPromptOf,
  twgRefusalOf, twgReleaseLine, twgSeenOf, twgSignedOut, twgSignOutSaid, twgStateLine, type TwgFlowState, type TwgPrompt, type TwgSeen,
} from './kitTwgWords';
import { KitTwgStagingPart } from './KitTwgStagingPart';
import type { KitRead } from './kitWords';

const CARD = 'service:twg';

/** F3: a write's row stays held from the press until the re-read after it has landed (the shared card hook frees `busy` before its
 *  `after` runs, and the Overlord cards keep that), so no second act is sent from the list as it stood before the write. */
export function useSettling(): { readonly settling: boolean; readonly hold: () => void; readonly settle: (read: () => Promise<unknown>) => Promise<void> } {
  const [settling, setSettling] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const settle = async (read: () => Promise<unknown>): Promise<void> => {
    try { await read(); } finally { if (mounted.current) setSettling(false); }
  };
  return { settling, hold: () => setSettling(true), settle };
}

/** A sign-in this page is waiting on: its prompt (null when this page has none to show), why there is none, and when the code stops
 *  working (null until a door said). */
interface Waiting { readonly prompt: TwgPrompt | null; readonly missing: string; readonly expiresAt: number | null }

export function KitTwgPart({ ctx, view, reading, reread }: {
  readonly ctx: SectionCtx; readonly view: TwgServiceView; readonly reading: boolean; readonly reread: () => Promise<void>;
}): ReactNode {
  const door = useCardDoor(ctx, CARD, twgRefusalOf);
  const hold = useSettling();
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [seen, setSeen] = useState<TwgSeen | null>(null);
  const [end, setEnd] = useState<ReturnType<typeof twgEndOf>>(null);
  const [pollFailed, setPollFailed] = useState(false);

  const poll = usePoll({
    pollMs: twgPollMsOf(waiting !== null),
    request: (signal) => api.kitTwgSignInState(signal),
    onOutcome: (o) => {
      const read = o.ok ? (o.raw as KitRead<TwgFlowState>) : null;
      if (read === null || read.kind !== 'view') { setPollFailed(true); return; }
      setPollFailed(false);
      const flow = read.view;
      if (waiting === null) {
        // Only a waiting flow is adopted: a page that did not wait for one says nothing about how an earlier one ended.
        if (flow.state === 'waiting') { setEnd(null); setWaiting({ prompt: null, missing: TW.elsewhere, expiresAt: flow.expiresAt }); }
        return;
      }
      if (flow.state === 'waiting' && flow.expiresAt !== null && flow.expiresAt !== waiting.expiresAt) {
        setWaiting({ ...waiting, expiresAt: flow.expiresAt });
      }
      const ended = twgEndOf(flow);
      if (ended === null) return;
      setWaiting(null);
      setEnd(ended);
      if (flow.state === 'signed-in') setSeen('signed-in');
    },
  });

  const buttons = twgButtonsOf(view, waiting !== null);
  const off = door.busy || hold.settling || reading || ctx.held(CARD);
  const policy = twgPolicyLineOf(view);

  const signIn = (): void => {
    hold.hold();
    setEnd(null);
    const got: { answer?: unknown } = {};
    void door.run(
      async () => { got.answer = await api.kitTwgSignIn(); },
      () => [],
      // No re-read of the services: a sign-in moves nothing in them, and a failed one would take this row and its code away.
      async (o) => {
        if (o === 'done') {
          const shown = twgPromptOf(got.answer);
          setSeen(null);
          setWaiting({ prompt: shown, missing: TW.noAddress, expiresAt: shown?.expiresAt ?? null });
        }
        await hold.settle(async () => {});
      },
    );
  };
  const act = (call: () => Promise<unknown>, words: (answer: unknown) => readonly string[], done: (answer: unknown) => void): void => {
    hold.hold();
    setEnd(null);
    const got: { answer?: unknown } = {};
    void door.run(
      async () => { got.answer = await call(); return got.answer; },
      () => words(got.answer),
      async (o) => { if (o === 'done') done(got.answer); await hold.settle(reread); },
    );
  };
  const check = (): void => act(() => api.kitTwgCheck(), twgCheckSaid, (a) => setSeen(twgSeenOf(a)));
  const signOut = (): void => act(() => api.kitTwgSignOut(), twgSignOutSaid, (a) => setSeen(twgSignedOut(a) ? 'signed-out' : null));
  const place = (): void => act(() => api.kitTwgPlace(), twgPlaceSaid, () => {});
  const cancel = (): void => {
    // A read already out would answer `none` and be read as the flow ending by itself.
    poll.supersede();
    act(() => api.kitTwgCancel(), twgCancelSaid, () => { setWaiting(null); setPollFailed(false); });
  };

  const prompt = waiting?.prompt ?? null;
  return (
    <><li className="kit-item" data-kit-twg>
      <p className="kit-name">{TW.title} <span className="kit-note">{TW.short}</span></p>
      <p className="kit-summary" data-kit-twg-state>{twgStateLine(seen, waiting !== null)}</p>
      <p className="kit-note" data-kit-twg-release>{twgReleaseLine(view)}</p>
      <p className="kit-note" data-kit-twg-link={view.link}>{twgLinkLine(view)}</p>
      {policy !== null && <p className={policy.tone === 'warn' ? 'kit-warning' : 'kit-note'} data-kit-twg-policy={view.policy}>{policy.text}</p>}
      {buttons.reason !== null && <p className="kit-warning" data-kit-twg-off={view.signIn ?? ''}>{buttons.reason}</p>}
      <div className="kit-actions">
        <Button variant="primary" size="fit" disabled={off || buttons.signInOff} onClick={signIn}>{TW.signIn}</Button>
        <Button variant="ghost" size="fit" disabled={off || buttons.othersOff} onClick={check}>{TW.check}</Button>
        <Button variant="ghost" size="fit" disabled={off || buttons.othersOff} onClick={signOut}>{TW.signOut}</Button>
        {buttons.place && <Button variant="ghost" size="fit" disabled={off || buttons.othersOff} onClick={place}>{TW.place}</Button>}
      </div>
      {waiting !== null && (prompt === null ? <p className="kit-warning" role="status" data-kit-twg-noprompt>{waiting.missing}</p> : (
        <div className="kit-paste" data-kit-twg-prompt>
          <p className="kit-note">{TW.codeLabel}</p>
          <p className="kit-code" data-kit-twg-code>{prompt.code}</p>
          <div className="kit-actions">
            {/* Opened on the tap itself (a pop-up opened after an await may be blocked), with no opener. */}
            <Button variant="ghost" size="fit" onClick={() => { window.open(prompt.url, '_blank', 'noopener,noreferrer'); }}>{TW.open}</Button>
          </div>
          <p className="kit-note">{TW.codeHelp}</p>
        </div>
      ))}
      {waiting !== null && waiting.expiresAt !== null && <div data-kit-twg-countdown><Countdown expiresAt={waiting.expiresAt} waiting /></div>}
      {buttons.cancel && (
        <div className="kit-actions">
          <Button variant="ghost" size="fit" disabled={door.busy || ctx.held(CARD)} onClick={cancel}>{TW.cancel}</Button>
        </div>
      )}
      {waiting !== null && pollFailed && <p className="kit-note" role="status" data-kit-twg-pollfailed>{TW.pollFailed}</p>}
      {end !== null && <p className={end.tone === 'warn' ? 'kit-warning' : 'kit-note'} role="status" data-kit-twg-end>{end.text}</p>}
      {ctx.confirmFor(CARD)}
      <DoorLines said={door.said} refusal={door.refusal} card={CARD} />
    </li>
    <KitTwgStagingPart ctx={ctx} /></>
  );
}
