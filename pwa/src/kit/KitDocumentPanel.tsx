// The Kit page's Edit as JSON (Kit W26; ring L4, context C12): the whole kit as one JSON document (`GET /api/kit/document`) with Copy,
// and the same document in a text box, previewed (`POST /api/kit/document/plan`) and applied with one Confirm (`PUT
// /api/kit/document`). It decides nothing: every sentence, the reading of the answers and whether a preview may be confirmed are
// `kitDocumentWords.ts`' (L1).
//
// READ WHEN OPENED, NEVER POLLED. The document is asked for when the operator opens it, on its own Read again, on Load the current kit
// after the store moved, and once after an apply. A server from before the document answers 404: the buttons go away and the panel says
// the server is older, never an empty kit.
//
// THE OPERATOR'S TEXT IS THEIRS. A read fills the text box only while nobody has changed it. Once it is changed, every later read is shown
// beside it, and only the operator replaces it, or an apply that the kit now holds. Close keeps a changed text for the next opening.
//
// A PREVIEW IS OF ONE TEXT. Editing the text takes its preview away, so Confirm always sends the text and the hash that were shown.
//
// THE FOCUS NEVER FALLS TO THE PAGE. Opening gives it to the message, a read that lands hands it on to the document, and Close gives
// it back to Edit as JSON. An answer that lands moves only a focus the panel holds, so a person who has moved on keeps theirs. The
// step-up turns Confirm off under the finger that pressed it, so what was said takes the focus, and Confirm takes it back when the step
// goes and the focus is nowhere. The message and what the preview or the apply said are live regions that stay, so a screen reader hears
// each one land.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { KitDocument } from '../../../shared/kitDocument';
import { api } from '../lib/api';
import type { SectionCtx } from '../screens/settings/overlordCards';
import { DOCUMENT_WORDS as DW, applyRefusalOf, documentReadWords, documentTextOf, readApplyAnswer, tooLargeToEdit, type DocumentOutcome } from './kitDocumentWords';
import type { KitRead } from './kitWords';

type Copy = 'idle' | 'copied' | 'failed';
/** The text box: what it holds, and the document's text it was filled with. */
interface Draft { readonly text: string; readonly from: string }
const edited = (d: Draft | null): d is Draft => d !== null && d.text !== d.from;
/** A preview or an apply that is out, by the sentence said while it is. */
type Busy = 'previewing' | 'applying' | null;

/** The name the page's one step-up knows this panel by. */
const CARD = 'document';

export function KitDocumentPanel({ ctx, onApplied }: {
  /** The page's one step-up. Without it, an apply that needs it is refused in words. */
  readonly ctx?: SectionCtx;
  /** Called after an apply, so the page reads its other parts again. */
  readonly onApplied?: () => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  /** `null` is the read in flight. */
  const [read, setRead] = useState<KitRead<KitDocument> | null>(null);
  const [copy, setCopy] = useState<Copy>('idle');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [outcome, setOutcome] = useState<DocumentOutcome | null>(null);
  /** Whether the read shown, or out, is the one an apply asked for. */
  const [applied, setApplied] = useState(false);
  /** The newest read wins. Opening always reads again, so a closed panel keeps no document. */
  const seq = useRef(0);
  /** The newest ask wins: an edit, a Close or a later Preview drops the answer of one that is out. */
  const asked = useRef(0);
  /** One apply at a time, whatever is pressed. */
  const applying = useRef(false);
  /** Whether the panel is open as an answer lands. */
  const isOpen = useRef(false);

  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const shown = useRef<HTMLPreElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const confirmer = useRef<HTMLButtonElement>(null);
  /** Whether the focus is the panel's to place after the change being drawn: it held it before, or its opening or closing asked. */
  const ours = useRef(false);
  const holdsFocus = (): boolean => root.current?.contains(document.activeElement) ?? false;
  /** A browser takes the focus from a control that is turned off, after this change is drawn. */
  const losesFocus = (): boolean => !holdsFocus() || document.activeElement?.matches(':disabled') === true;
  useLayoutEffect(() => {
    if (!ours.current) return;
    ours.current = false;
    if (!open) opener.current?.focus();
    else if (shown.current !== null && document.activeElement === message.current) shown.current.focus();
    else if (losesFocus()) (outcome !== null && answer.current !== null ? answer.current : message.current)?.focus();
  }, [open, read, outcome, draft]);
  /** The page's step is showing for this panel. */
  const stepping = ctx?.held(CARD) === true;
  const stepped = useRef(false);
  useLayoutEffect(() => {
    const over = stepped.current && !stepping;
    stepped.current = stepping;
    if (over && (document.activeElement === null || document.activeElement === document.body)) confirmer.current?.focus();
  }, [stepping]);

  /** What the last preview or apply said goes, and with it the step it asked for. */
  const forget = (): void => {
    asked.current += 1;
    setBusy(applying.current ? 'applying' : null);
    setOutcome(null);
    setApplied(false);
    if (ctx?.held(CARD) === true) ctx.ask(null);
  };
  const load = async (afterApply = false): Promise<void> => {
    const mine = ++seq.current;
    ours.current = !open || holdsFocus();
    forget();
    setApplied(afterApply);
    isOpen.current = true;
    setOpen(true);
    setRead(null);
    setCopy('idle');
    setDraft((d) => (!afterApply && edited(d) ? d : null));
    const r = await api.kitDocument();
    if (mine !== seq.current) return;
    ours.current = holdsFocus();
    setRead(r);
    if (r.kind === 'view') {
      const text = documentTextOf(r.view);
      setDraft((d) => d ?? { text, from: text });
    }
  };
  const close = (): void => { ours.current = true; isOpen.current = false; seq.current += 1; forget(); setOpen(false); };
  const copyText = async (text: string): Promise<void> => {
    const mine = seq.current;
    let done: Copy = 'copied';
    try { await navigator.clipboard.writeText(text); } catch { done = 'failed'; }
    if (mine === seq.current) setCopy(done);
  };
  const edit = (next: Draft): void => { if (!applying.current) { ours.current = holdsFocus(); forget(); setDraft(next); } };

  const preview = async (text: string): Promise<void> => {
    if (applying.current) return;
    ours.current = holdsFocus();
    forget();
    const mine = asked.current;
    setBusy('previewing');
    const said = await api.planKitDocument(text);
    if (mine !== asked.current) return;
    ours.current = holdsFocus();
    setBusy(null);
    setOutcome(said);
  };
  const confirm = async (text: string, of: DocumentOutcome): Promise<void> => {
    if (applying.current || of.preview === null) return;
    applying.current = true;
    setBusy('applying');
    let next: DocumentOutcome | 'applied';
    try {
      let body: unknown;
      const send = async (): Promise<void> => { body = await api.applyKitDocument(text, of.preview!.planHash); };
      const step = ctx === undefined ? (await send(), 'done') : await ctx.stepUp.runAct(send);
      if (step === 'step-up') { ctx?.ask(isOpen.current ? CARD : null); next = { ...of, said: DW.stepAsked }; } else { ctx?.ask(null); next = readApplyAnswer(body); }
    } catch (err) {
      next = applyRefusalOf(err, of.preview);
    }
    applying.current = false;
    if (next === 'applied') {
      onApplied?.();
      // The kit holds this text now, so a panel closed meanwhile does not keep it for the next opening.
      if (isOpen.current) await load(true); else setDraft(null);
      return;
    }
    setBusy(null);
    // The text cannot change while an apply is out, so a panel closed and opened again meanwhile still says how it ended.
    if (!isOpen.current) return;
    ours.current = holdsFocus();
    setOutcome(next);
  };

  if (!open) {
    return <div ref={root} className="kit-actions"><Button ref={opener} variant="ghost" size="fit" onClick={() => { void load(); }}>{DW.open}</Button></div>;
  }
  const said = read === null ? DW.reading : documentReadWords(read);
  const text = read?.kind === 'view' ? documentTextOf(read.view) : null;
  const tooLarge = draft !== null && tooLargeToEdit(draft.text);
  return (
    <div ref={root} className="kit-part">
      <p ref={message} className={said === null && !applied ? 'sr-only' : 'kit-note'} role="status" tabIndex={-1} data-kit-document-said={read?.kind ?? 'reading'}>
        {[...(applied ? [DW.applied] : []), said ?? DW.shown].join(' ')}
      </p>
      {text !== null && <pre ref={shown} className="kit-document" role="region" aria-label={DW.label} tabIndex={0}>{text}</pre>}
      {read?.kind !== 'absent' && (
        <div className="kit-actions">
          {text !== null && <Button variant="primary" size="fit" onClick={() => { void copyText(text); }}>{DW.copy}</Button>}
          <Button variant="ghost" size="fit" disabled={busy === 'applying'} onClick={() => { void load(); }}>{DW.readAgain}</Button>
          <Button variant="ghost" size="fit" onClick={close}>{DW.close}</Button>
        </div>
      )}
      {copy !== 'idle' && <p className="kit-note" role="status" data-kit-document-copy={copy}>{copy === 'copied' ? DW.copied : DW.copyFailed}</p>}
      {draft !== null && (
        <>
          <p className="kit-note">{DW.editHint}</p>
          <textarea
            className="kit-document-text" aria-label={DW.label} spellCheck={false} rows={16} readOnly={busy === 'applying'}
            value={draft.text} onChange={(e) => edit({ ...draft, text: e.target.value })}
          />
          {tooLarge && <p className="kit-note" data-kit-document-too-large>{DW.tooLarge}</p>}
          {read?.kind !== 'absent' && (
            <div className="kit-actions">
              <Button variant="primary" size="fit" disabled={tooLarge || busy === 'applying'} onClick={() => { void preview(draft.text); }}>{DW.preview}</Button>
              {text !== null && edited(draft) && draft.text !== text && (
                <Button variant="ghost" size="fit" disabled={busy === 'applying'} onClick={() => edit({ text, from: text })}>{DW.useShown}</Button>
              )}
            </div>
          )}
          <p ref={answer} className="kit-note" role="status" tabIndex={-1} data-kit-document-answer>{busy !== null ? DW[busy] : outcome?.said ?? ''}</p>
          {outcome !== null && (
            <>
              {outcome.problems.length > 0 && <ul className="kit-list">{outcome.problems.map((p, i) => <li key={i} className="kit-note">{p}</li>)}</ul>}
              {outcome.preview?.groups.map((g) => (
                <div key={g.title} className="kit-item" data-kit-document-group={g.title}>
                  <h3 className="kit-name">{g.title}</h3>
                  <ul className="kit-list">{g.lines.map((l, i) => <li key={i} className="kit-summary">{l}</li>)}</ul>
                </div>
              ))}
              {(outcome.confirm || outcome.load) && (
                <div className="kit-actions">
                  {outcome.confirm && (
                    <Button ref={confirmer} variant="primary" size="fit" disabled={stepping} onClick={() => { void confirm(draft.text, outcome); }}>{DW.confirm}</Button>
                  )}
                  {outcome.load && <Button variant="primary" size="fit" onClick={() => { void load(); }}>{DW.loadCurrent}</Button>}
                </div>
              )}
              {ctx?.confirmFor(CARD)}
            </>
          )}
        </>
      )}
    </div>
  );
}
