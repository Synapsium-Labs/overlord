// Settings › Edit as JSON (settings plan 2026-12-13, waves S1 and S2; spec 2026-12-08 §4): the live settings document in an editable
// `<textarea>`, with Copy all, Download, Paste, Format, Check, Apply and Reset. Ring L4: it draws and calls and decides nothing;
// every sentence and every pure reading (a problem's line and column, a verdict's word, a refusal's body) is `editAsJsonWords.ts`'s
// (L1), and the shared check (`checkDocumentText`, L0) is the browser's own, the one the server runs again.
//
// THE BROWSER CHECKS FIRST. Check, Apply and Paste run `checkDocumentText(text, liveDoc)` before any request: a problem shows at its
// line and column and NOTHING is sent, so a pasted secret never leaves the page. A pasted text is never logged and no status line
// carries any part of it.
//
// A READ IS THE DOCUMENT OR A FAILED READ. `api.settingsDocument` rejects on every non-2xx; an answer without a document object is
// the same failure, and a failed read shows the error line and Retry, never an empty box presented as the document.
//
// APPLY IS ONE ACT, NEVER RETRIED BY THIS PAGE. It runs through `useStepUp(...).runAct`, as the Flows and Docs settings pages do: it
// acts first, and a refusal `step-up-required` (the account gate's, asked once when the plan asks it) shows the step; the person
// confirms and taps Apply again. An answer that never arrives may have written, so it is never read as "nothing happened": the
// page says so and reads the live document again.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import { checkDocumentText } from '../../../../shared/settingsDoc';
import type { ApplyLine, DocProblem, SettingsDocument, SettingsPlan } from '../../../../shared/settingsDoc';
import { ConfirmItsYou } from '../../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../../accounts/useStepUp';
import { api } from '../../lib/api';
import type { ReadOpts } from '../../lib/api';
import { ApiError, writeOutcomeUnknown } from '../../lib/apiError';
import { onAuthRegained } from '../../lib/auth';
import {
  APPLIED_HEADING, APPLY_STEP_UP, APPLY_STEP_UP_SUBJECT, APPLY_UNKNOWN, APPLY_UNKNOWN_UNREAD, CHECK_FAILED, EDIT_AS_JSON_APPLY,
  EDIT_AS_JSON_APPLYING, EDIT_AS_JSON_CHECK, EDIT_AS_JSON_CHECKING, EDIT_AS_JSON_COPIED, EDIT_AS_JSON_COPY, EDIT_AS_JSON_COPY_FAILED,
  EDIT_AS_JSON_DOWNLOAD, EDIT_AS_JSON_FILE_NAME, EDIT_AS_JSON_FORMAT, EDIT_AS_JSON_LABEL, EDIT_AS_JSON_LEAD, EDIT_AS_JSON_PASTE,
  EDIT_AS_JSON_PASTE_UNAVAILABLE, EDIT_AS_JSON_READING, EDIT_AS_JSON_READ_FAILED, EDIT_AS_JSON_RESET, EDIT_AS_JSON_RETRY, PLAN_EMPTY,
  PLAN_HAS_REFUSED, PLAN_HEADING, PLAN_STEP_UP, applyRow, doorRefusal, documentText, formatText, moreProblemsLine, planRow, problemLine, problemsHeading,
  readApplied, readPlan, refusalSentence, staleSentence, warningWord,
} from './editAsJsonWords';
import type { ResultRowFacts } from './editAsJsonWords';
import './settings.css';

/** The doors the page calls, which a test replaces. */
export interface EditAsJsonApi {
  settingsDocument(opts?: ReadOpts): Promise<{ readonly ok: true; readonly document: SettingsDocument }>;
  settingsPlan(text: string): Promise<{ readonly ok: true; readonly plan: SettingsPlan }>;
  settingsApply(text: string): Promise<{ readonly ok: true; readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }>;
}

/** `ASSUME_FRESH`: Apply acts first and shows the step on `step-up-required` (`useStepUp`'s rule): the door is the authority. */
const ASSUME_FRESH = Infinity;
const NO_STEP_UP_DEPS: StepUpDeps = {};

type Slot = { readonly s: 'loading' } | { readonly s: 'ok'; readonly live: SettingsDocument } | { readonly s: 'failed' };
type Copy = 'idle' | 'copied' | 'failed';
type Busy = 'check' | 'apply' | null;
/** What the page shows under the box: nothing, problems (the browser's or the server's), a plan, what Apply did, or a sentence. */
type Feedback =
  | { readonly k: 'none' }
  | { readonly k: 'problems'; readonly problems: readonly DocProblem[]; readonly more: number; readonly source: 'browser' | 'server' }
  | { readonly k: 'plan'; readonly plan: SettingsPlan; readonly lead: string | null }
  | { readonly k: 'applied'; readonly lines: readonly ApplyLine[] }
  | { readonly k: 'sentence'; readonly text: string; readonly step: boolean };
const NONE: Feedback = { k: 'none' };

/** Saves `text` as `name` through a Blob and an object URL on an `<a download>`, revoked after the click. */
function saveAs(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** The page's one status line, written once (the markup census): a failed read's, Copy all's or Paste's outcome, or a result's. */
function StatusLine({ which, children }: { which: 'failed' | 'copy' | 'note' | 'result'; children: string }): ReactNode {
  return <p className="settings-note" role="status" data-edit-as-json={which}>{children}</p>;
}

/** One line of a plan or of what Apply did: its path, the word, its why, and its warning beside the why. Written once. */
function ResultRow({ row }: { row: ResultRowFacts }): ReactNode {
  return (
    <li className="settings-note" data-verdict={row.kind}>
      <code>{row.path}</code>{' '}<strong>{row.word}</strong>
      {row.why !== null && <span>{`. ${row.why}`}</span>}
      {row.warning !== null && <em>{` ${warningWord(row.warning)}`}</em>}
    </li>
  );
}

/** What the page shows under the box. It draws what it was handed and decides nothing. */
function FeedbackView({ feedback }: { feedback: Feedback }): ReactNode {
  switch (feedback.k) {
    case 'none': return null;
    case 'sentence': return <StatusLine which="result">{feedback.text}</StatusLine>;
    case 'problems':
      return (
        <>
          <StatusLine which="result">{problemsHeading(feedback.problems.length + feedback.more, feedback.source)}</StatusLine>
          <ul data-edit-as-json="problems">
            {feedback.problems.map((p, n) => <li key={n} className="settings-note">{problemLine(p)}</li>)}
            {feedback.more > 0 && <li className="settings-note">{moreProblemsLine(feedback.more)}</li>}
          </ul>
        </>
      );
    case 'applied':
      return (
        <>
          <StatusLine which="result">{APPLIED_HEADING}</StatusLine>
          <ul data-edit-as-json="applied">{feedback.lines.map((l, n) => <ResultRow key={n} row={applyRow(l)} />)}</ul>
        </>
      );
    case 'plan': {
      const { plan, lead } = feedback;
      return (
        <>
          {lead !== null && <StatusLine which="result">{lead}</StatusLine>}
          {plan.stale !== null && <StatusLine which="result">{staleSentence(plan.stale.moved)}</StatusLine>}
          {plan.lines.length === 0 ? <StatusLine which="result">{PLAN_EMPTY}</StatusLine> : (
            <>
              <p className="settings-note">{PLAN_HEADING}</p>
              <ul data-edit-as-json="plan">{/* A key set twice plans two refused lines (D-9691), so a line's index is its key, never its path. */}
              {plan.lines.map((l, n) => <ResultRow key={n} row={planRow(l)} />)}</ul>
            </>
          )}
          {plan.lines.some((l) => l.verdict === 'refused') && <StatusLine which="result">{PLAN_HAS_REFUSED}</StatusLine>}
          {plan.stepUp && <StatusLine which="result">{PLAN_STEP_UP}</StatusLine>}
        </>
      );
    }
  }
}

export function EditAsJsonSection({ settingsApi = api, stepUpDeps = NO_STEP_UP_DEPS }: {
  settingsApi?: EditAsJsonApi;
  stepUpDeps?: StepUpDeps;
}): ReactNode {
  const [slot, setSlot] = useState<Slot>({ s: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [copy, setCopy] = useState<Copy>('idle');
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(NONE);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  /** Bumped by every edit, Reset and new request: a Check's answer that left before the latest of these is dropped. */
  const seq = useRef(0);
  /** Whether the next read replaces the box's text (`reread`), or keeps it (a sign-in again); and whether any read has
   *  filled it yet, which the first successful read always does. */
  const fillBox = useRef(true);
  const filled = useRef(false);

  useEffect(() => {
    let live = true;
    settingsApi.settingsDocument().then((answer) => {
      if (!live) return;
      const doc = (answer as { document?: unknown } | null)?.document;
      if (typeof doc !== 'object' || doc === null) { setSlot({ s: 'failed' }); return; }
      setSlot({ s: 'ok', live: doc as SettingsDocument });
      // The box takes the document on the first read, on Retry and on the re-read after an Apply whose answer never
      // arrived. A read after a sign-in again keeps what the person has typed (review 5989's A1).
      if (fillBox.current || !filled.current) setText(documentText(doc as SettingsDocument));
      filled.current = true;
      // A read after an Apply whose answer never arrived keeps that sentence; any other read starts clean.
      setFeedback((f) => (f.k === 'sentence' && f.text === APPLY_UNKNOWN ? f : NONE));
    }, () => {
      if (!live) return;
      // A re-read after an Apply that never answered keeps the box and says the document could not be read again.
      setSlot((s) => (s.s === 'ok' ? s : { s: 'failed' }));
      setFeedback((f) => (f.k === 'sentence' && f.text === APPLY_UNKNOWN ? { k: 'sentence', text: APPLY_UNKNOWN_UNREAD, step: false } : f));
    });
    return () => { live = false; };
  }, [settingsApi, nonce]);
  /** A read that replaces the box's text: Retry, and the re-read after an Apply whose answer never arrived. */
  const reread = useCallback(() => { fillBox.current = true; setNonce((n) => n + 1); }, []);
  // A sign-in again reads the document again: it was refused (or never read) while this device had no session. It
  // refreshes the live document the check reads against, and leaves the box's text as the person left it.
  const rereadKeepingText = useCallback(() => { fillBox.current = false; setNonce((n) => n + 1); }, []);
  useEffect(() => onAuthRegained(rereadKeepingText), [rereadKeepingText]);
  // The step is confirmed: the sentence that asked for it goes with it.
  useEffect(() => {
    if (!stepUp.needed) setFeedback((f) => (f.k === 'sentence' && f.step ? NONE : f));
  }, [stepUp.needed]);

  if (slot.s === 'loading') return <p className="settings-note" data-edit-as-json="loading">{EDIT_AS_JSON_READING}</p>;
  if (slot.s === 'failed') {
    return (
      <>
        <StatusLine which="failed">{EDIT_AS_JSON_READ_FAILED}</StatusLine>
        <Button variant="ghost" size="fit" onClick={() => { setSlot({ s: 'loading' }); setCopy('idle'); reread(); }}>{EDIT_AS_JSON_RETRY}</Button>
      </>
    );
  }
  const { live } = slot;

  const edit = (next: string): void => { seq.current += 1; setText(next); setFeedback(NONE); setNote(null); };
  /** The browser's check: the problems, or null when the text may go. A problem is shown and nothing is sent. */
  const refusedHere = (t: string): boolean => {
    const checked = checkDocumentText(t, live);
    if (checked.ok) return false;
    setFeedback({ k: 'problems', problems: checked.problems, more: checked.more ?? 0, source: 'browser' });
    return true;
  };
  const sentence = (t: string, step = false): void => setFeedback({ k: 'sentence', text: t, step });

  const onCopy = (): void => {
    // `navigator.clipboard` is absent outside a secure context, whatever the DOM types say.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined) { setCopy('failed'); return; }
    let written: Promise<void>;
    try { written = clipboard.writeText(text); } catch { setCopy('failed'); return; }
    written.then(() => setCopy('copied'), () => setCopy('failed'));
  };

  const onCheck = (t: string): void => {
    setNote(null);
    if (refusedHere(t)) return;
    seq.current += 1;
    const mine = seq.current;
    setFeedback(NONE);
    setBusy('check');
    settingsApi.settingsPlan(t).then((answer) => {
      setBusy(null);
      if (seq.current !== mine) return;
      const plan = readPlan((answer as { plan?: unknown } | null)?.plan);
      if (plan === null) sentence(CHECK_FAILED);
      else setFeedback({ k: 'plan', plan, lead: null });
    }, (err: unknown) => {
      setBusy(null);
      if (seq.current !== mine) return;
      const refusal = err instanceof ApiError ? doorRefusal(err.body) : null;
      if (refusal?.word === 'bad-document') setFeedback({ k: 'problems', problems: refusal.problems, more: refusal.more, source: 'server' });
      else sentence(CHECK_FAILED);
    });
  };

  const onPaste = (): void => {
    // `navigator.clipboard` is absent outside a secure context, whatever the DOM types say.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined || typeof clipboard.readText !== 'function') { setNote(EDIT_AS_JSON_PASTE_UNAVAILABLE); return; }
    let read: Promise<string>;
    try { read = clipboard.readText(); } catch { setNote(EDIT_AS_JSON_PASTE_UNAVAILABLE); return; }
    read.then((pasted) => { edit(pasted); onCheck(pasted); }, () => setNote(EDIT_AS_JSON_PASTE_UNAVAILABLE));
  };

  const onFormat = (): void => {
    setNote(null);
    const formatted = formatText(text, live);
    if (formatted.ok) { edit(formatted.text); return; }
    setFeedback({ k: 'problems', problems: formatted.problems, more: 0, source: 'browser' });
  };

  const onReset = (): void => { edit(documentText(live)); };

  const onApply = async (): Promise<void> => {
    setNote(null);
    if (refusedHere(text)) return;
    seq.current += 1;
    setFeedback(NONE);
    setBusy('apply');
    let answer: unknown;
    try {
      const outcome = await stepUp.runAct(async () => { answer = await settingsApi.settingsApply(text); });
      if (outcome === 'step-up') { sentence(APPLY_STEP_UP, true); setBusy(null); return; }
    } catch (err) {
      setBusy(null);
      const refusal = err instanceof ApiError ? doorRefusal(err.body) : null;
      // An answer that never arrived, or a 5xx the door did not word, may follow a write: say so and read the live document again.
      // A word the door answered (the gate's 501 `auth-off` among them) is its own refusal, before any write.
      if (refusal === null || (refusal.word === 'other' && writeOutcomeUnknown(err))) { sentence(APPLY_UNKNOWN); reread(); return; }
      if (refusal.word === 'bad-document') setFeedback({ k: 'problems', problems: refusal.problems, more: refusal.more, source: 'server' });
      else if (refusal.word === 'has-refused' && refusal.plan !== null) setFeedback({ k: 'plan', plan: refusal.plan, lead: refusalSentence(refusal) });
      else sentence(refusalSentence(refusal));
      return;
    }
    setBusy(null);
    const applied = readApplied(answer);
    if (applied === null) { sentence(APPLY_UNKNOWN); reread(); return; }
    setSlot({ s: 'ok', live: applied.live });
    setText(documentText(applied.live));
    setFeedback({ k: 'applied', lines: applied.lines });
  };

  return (
    <>
      <p className="settings-note">{EDIT_AS_JSON_LEAD}</p>
      <textarea
        className="edit-as-json-text"
        aria-label={EDIT_AS_JSON_LABEL}
        readOnly={busy !== null}
        spellCheck={false}
        rows={24}
        value={text}
        onChange={(e) => edit(e.target.value)}
        data-edit-as-json="document"
      />
      <div className="edit-as-json-actions">
        <Button variant="ghost" size="fit" onClick={onCopy}>{EDIT_AS_JSON_COPY}</Button>
        <Button variant="ghost" size="fit" onClick={() => saveAs(EDIT_AS_JSON_FILE_NAME, text)}>{EDIT_AS_JSON_DOWNLOAD}</Button>
        <Button variant="ghost" size="fit" disabled={busy !== null} onClick={onPaste}>{EDIT_AS_JSON_PASTE}</Button>
        <Button variant="ghost" size="fit" disabled={busy !== null} onClick={onFormat}>{EDIT_AS_JSON_FORMAT}</Button>
        <Button variant="ghost" size="fit" disabled={busy !== null} onClick={() => onCheck(text)}>{EDIT_AS_JSON_CHECK}</Button>
        <Button variant="ghost" size="fit" disabled={busy !== null} onClick={() => { void onApply(); }}>{EDIT_AS_JSON_APPLY}</Button>
        <Button variant="ghost" size="fit" disabled={busy !== null} onClick={onReset}>{EDIT_AS_JSON_RESET}</Button>
      </div>
      {copy !== 'idle' && (
        <StatusLine which="copy">{copy === 'copied' ? EDIT_AS_JSON_COPIED : EDIT_AS_JSON_COPY_FAILED}</StatusLine>
      )}
      {note !== null && <StatusLine which="note">{note}</StatusLine>}
      {busy !== null && <StatusLine which="note">{busy === 'check' ? EDIT_AS_JSON_CHECKING : EDIT_AS_JSON_APPLYING}</StatusLine>}
      <FeedbackView feedback={feedback} />
      {/* The one step of the editor: drawn only while an Apply was refused `step-up-required` (it draws nothing otherwise). */}
      <ConfirmItsYou stepUp={stepUp} subject={APPLY_STEP_UP_SUBJECT} />
    </>
  );
}
