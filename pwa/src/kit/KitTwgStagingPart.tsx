// The staging test of the Atlassian CLI, under its row in the Kit page's Services part (Kit wave 23 PR B, slice 4; ring L4, context C12). It
// decides nothing: every sentence and every reading is `kitTwgStagingWords.ts` (L1), and the server's doors judge every act.
//
// THE CODE AND ADDRESS live in this component's state alone, for the one run they were answered for: dropped once that run is past its
// sign-in, gone with the component, and never logged, stored or put in the page's address.
//
// A SERVER WITHOUT THE DOORS answers 404, and this part then draws nothing.
import { useState, type ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { TwgStagingAnswer, TwgStagingStart } from '../../../shared/twgStaging';
import { Countdown } from '../accounts/RunFrame';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { DoorLines, useCardDoor, type SectionCtx } from '../screens/settings/overlordCards';
import { twgPromptOf, type TwgPrompt } from './kitTwgWords';
import {
  TWG_FORM, TWG_RUN_CHOICES, TWG_STAGING_WORDS as TW, twgFormFilled, twgJobLines, twgReportsOf, twgStagingBodyOf, twgStagingLive, twgStagingPollMsOf,
  twgStagingRefusalOf, twgStopSaid, type TwgLine,
} from './kitTwgStagingWords';
import type { KitRead } from './kitWords';

const CARD = 'service:twg-staging';
const FIELDS = ['site', 'project', 'space', 'hidden'] as const;
const classOf = (l: TwgLine): string => (l.tone === 'warn' ? 'kit-warning' : 'kit-note');

export function KitTwgStagingPart({ ctx }: { readonly ctx: SectionCtx }): ReactNode {
  const door = useCardDoor(ctx, CARD, twgStagingRefusalOf);
  const [form, setForm] = useState<TwgStagingStart>(TWG_FORM);
  const [read, setRead] = useState<TwgStagingAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  /** The run this page started, with what it may show of it. */
  const [mine, setMine] = useState<{ readonly job: string; readonly prompt: TwgPrompt | null } | null>(null);
  const live = twgStagingLive(read);

  const poll = usePoll({
    pollMs: twgStagingPollMsOf(live),
    request: (signal) => api.kitTwgStaging(signal),
    onOutcome: (o) => {
      const got = o.ok ? (o.raw as KitRead<TwgStagingAnswer>) : null;
      if (got?.kind === 'absent') return;
      if (got?.kind !== 'view') { setFailed(true); return; }
      setFailed(false);
      setRead(got.view);
      const j = got.view.job;
      if (mine !== null && (j === null || j.id !== mine.job || j.end !== null || (j.step !== 'starting' && j.step !== 'sign-in'))) setMine(null);
    },
  });

  const start = (): void => {
    const got: { answer?: unknown } = {};
    void door.run(
      async () => { got.answer = await api.kitTwgStagingStart(twgStagingBodyOf(form)); },
      () => [],
      (o) => {
        if (o === 'done') {
          const job = (got.answer as { job?: unknown } | null)?.job;
          setMine(typeof job === 'string' ? { job, prompt: twgPromptOf(got.answer) } : null);
        }
        // A refused start may still have left a run to stop, so the state is read whatever was answered. A read already out is older.
        poll.supersede();
        poll.reload();
      },
    );
  };
  const stop = (): void => {
    const got: { answer?: unknown } = {};
    void door.run(async () => { got.answer = await api.kitTwgStagingCancel(); }, () => twgStopSaid(got.answer), () => { poll.supersede(); poll.reload(); });
  };

  // Nothing read yet, or a server without these doors.
  if (read === null) return failed ? <li className="kit-item" data-kit-twg-staging><p className="kit-note" role="status">{TW.pollFailed}</p></li> : null;
  const off = door.busy || ctx.held(CARD);
  const waits = live && (read.job!.step === 'starting' || read.job!.step === 'sign-in');
  const prompt = mine?.prompt ?? null;
  return (
    <li className="kit-item" data-kit-twg-staging>
      <p className="kit-name">{TW.title} <span className="kit-note">{TW.short}</span></p>
      <p className="kit-note">{TW.about}</p>
      {twgJobLines(read).map((l) => <p key={l.text} className={classOf(l)} role="status" data-kit-twg-staging-line>{l.text}</p>)}
      {!live && (
        <fieldset className="kit-install-form" disabled={off || read.signingOff}>
          <legend className="kit-note">{TW.runLabel}</legend>
          <div className="kit-actions" role="radiogroup" aria-label={TW.runLabel}>
            {TWG_RUN_CHOICES.map((c) => (
              <label key={c.run} className="kit-note kit-install-choice">
                <input type="radio" name="kit-twg-staging-run" checked={form.run === c.run} onChange={() => setForm({ ...form, run: c.run })} />
                {` ${c.label}`}
              </label>
            ))}
          </div>
          {FIELDS.map((f) => (
            <div key={f} className="kit-paste">
              <label className="kit-note" htmlFor={`kit-twg-staging-${f}`}>{TW[f]}</label>
              <input
                id={`kit-twg-staging-${f}`} className="kit-paste-field" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false}
                value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })}
              />
            </div>
          ))}
          <div className="kit-actions">
            <Button variant="primary" size="fit" disabled={off || read.signingOff || !twgFormFilled(form)} onClick={start}>{TW.start}</Button>
          </div>
          {door.busy && <p className="kit-note" role="status">{TW.starting}</p>}
        </fieldset>
      )}
      {waits && (prompt === null ? <p className="kit-warning" role="status" data-kit-twg-staging-noprompt>{mine === null ? TW.elsewhere : TW.noAddress}</p> : (
        <div className="kit-paste" data-kit-twg-staging-prompt>
          <p className="kit-note">{TW.codeLabel}</p>
          <p className="kit-code" data-kit-twg-staging-code>{prompt.code}</p>
          <div className="kit-actions">
            {/* Opened on the tap itself (a pop-up opened after an await may be blocked), with no opener. */}
            <Button variant="ghost" size="fit" onClick={() => { window.open(prompt.url, '_blank', 'noopener,noreferrer'); }}>{TW.open}</Button>
          </div>
          <p className="kit-note">{TW.codeHelp}</p>
          {prompt.expiresAt !== null && <div data-kit-twg-staging-countdown><Countdown expiresAt={prompt.expiresAt} waiting /></div>}
        </div>
      ))}
      {live && (
        <div className="kit-actions">
          <Button variant="ghost" size="fit" disabled={off || read.signingOff} onClick={stop}>{TW.cancel}</Button>
        </div>
      )}
      {failed && <p className="kit-note" role="status" data-kit-twg-staging-pollfailed>{TW.pollFailed}</p>}
      {ctx.confirmFor(CARD)}
      <DoorLines said={door.said} refusal={door.refusal} card={CARD} />
      {twgReportsOf(read).map((r) => (
        <div key={r.run} className="kit-paste" data-kit-twg-staging-report={r.run}>
          <p className={classOf(r.head)}>{r.head.text} <time dateTime={new Date(r.at).toISOString()}>{new Date(r.at).toLocaleString()}</time></p>
          {r.reasons.length > 0 && <ul className="kit-note" data-kit-twg-staging-reasons>{r.reasons.map((t) => <li key={t}>{t}</li>)}</ul>}
          <details>
            <summary className="kit-note">What the run measured</summary>
            <ul className="kit-note">{r.lines.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        </div>
      ))}
    </li>
  );
}
