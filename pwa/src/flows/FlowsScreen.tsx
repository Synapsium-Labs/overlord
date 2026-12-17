// The Flows screen (flows design 2026-11-19 §9, wave 1): `/flows` lists the operator's flows and the templates;
// `/flows/:id` edits one. Ring L4: a screen. It keeps the draft, runs `validateFlow` on every edit so its problems are
// always on screen, and saves and publishes through the doors (`lib/api.ts`). Nothing here runs a flow.
//
// THE ACCOUNT GATE (Kit wave 15 PR A). Every write is the signed-in operator's, and the server's gate is the authority: the
// screen acts first and shows the step on `step-up-required` (`useStepUp`, as the Kit page does), which Publish and "Use
// for new programmes" can answer. The editor holds the one `ConfirmItsYou`; the operator presses the act again after it.
// The gate's other refusals read through `refusalText` with `FLOW_GATE_TEXT`.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Chip, EmptyState, ListRow, PageScaffold, QuickConfirm, SECTION_PURPOSE, Section, Select, TextInput } from '@ccrc/ui';
import {
  FLOW_LIMITS, FLOW_VARS, GATE_KINDS, GATE_PR_STATES, canonicalFlowJson, flowExportJson, flowMoveSeenOf, flowPackageNamesOf, readFlowFile, validateFlow,
  type BlockKind, type FlowAnswer, type FlowBlock, type FlowDoc, type FlowMovePreview, type FlowPosition, type FlowProblem, type FlowProgrammeRow, type FlowRole, type FlowTemplateView, type FlowsListAnswer,
  type GateKind, type GatePrState,
} from '../../../shared/flows';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUp, type StepUpDeps } from '../accounts/useStepUp';
import { saveBytes } from '../docs/objectUrls';
import { api } from '../lib/api';
import { refusalText } from '../lib/refusalWords';
import { ApiError } from '../lib/apiError';
import { navigate } from '../lib/router';
import { inAppClick } from '../fleet/settingsText';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import type { FlowNeedsView } from '../../../shared/kit';
import { FlowDiagram } from './FlowDiagram';
import { livePositionsOf } from './flowCanvas';
import { useFlowProgrammes, type FlowProgrammesRows } from './useFlowProgrammes';
import {
  failWord, flowProgrammesStale, FLOW_HIDDEN_NO_LIST, FLOW_MOVE_GATE_TEXT, FLOW_MOVE_STEP_ECHO, FLOW_STEP_SUBJECT_FLOW, FLOW_STEP_SUBJECT_MOVE, flowMovedSince, FLOW_MOVE_AFTER, FLOW_MOVE_BEFORE, FLOW_MOVE_CANCEL, FLOW_MOVE_CLOSE, FLOW_MOVE_LOADING, flowMoveCancelName,
  flowMoveCloseName, flowMoveConfirmName, flowMoveNotMoved, flowMoveNotPreviewed, flowMoveOfferName, FLOW_MOVE_CONFIRM, FLOW_MOVE_NO_CHANGED, FLOW_MOVE_NO_REMOVED, FLOW_MOVE_PICK_LABEL, FLOW_MOVE_PICK_NONE,
  FLOW_PUBLISH_REREAD_TEXT, FLOW_SUPERSEDED_KEPT_NOTE, flowMoveCurrentWords, flowMoveHistoryWords, flowMoveMappingWords, flowMoveOfferWord, flowEntryWords, flowPriorWords, flowStepNote, flowLastOutcomeWords, flowSupersededUnreadNote,
  FLOW_TEMPLATE_HIDE, FLOW_TEMPLATE_UNHIDE, FLOW_TEMPLATES_ALL_HIDDEN, flowShowHiddenWord, flowTemplateHideName, flowTemplateNotHidden,
  flowTemplateNotUnhidden, flowTemplateUnhideName, flowTemplateHiddenWords, flowTemplateUnhiddenWords,
  FLOW_OPEN_KIT, FLOW_PLUGINS_FROM_STEPS, FLOW_PLUGINS_LISTED, FLOW_PLUGINS_NONE_LISTED, FLOW_PLUGINS_NONE_STEPS, FLOW_PLUGINS_PURPOSE,
  FLOW_PLUGIN_ALREADY_LISTED, flowDefaultNeedsLine, flowDefaultNeedsOpensKit, flowNeedWords, flowNeedsRefusedWhy, flowNeedsViewLine, flowPublishGated, flowRefusalNeeds, flowSkippedTemplatesLine, flowStaleHiddenWords,
  flowRequirementWords, flowTemplatePackageWords,
} from './flowWords';
import './flows.css';
import {
  EDITABLE_KINDS, KIND_WORD, addOutcome, addRequirement, addStepAfter, flowFileName, hiddenTemplatesOf, moveBlock, outlineOrder, protocolNote,
  removeOutcome, removeRequirement, removeStep, roleOptionsFor, setBlock, setTarget, staleHiddenIds, targetOf,
} from './flowEdits';

const flowPath = (id: number): string => `/flows/${id}`;
/** The machine's voice for a step's facts. */
const MONO_META = 'font-mono text-meta text-ink-tertiary';
/** A field: its label word above its control. */
const FIELD = 'grid gap-1 text-meta text-ink-secondary';
const STACK = 'grid gap-2';
/** A row of buttons. */
const ACTIONS = 'flex flex-wrap gap-2';
/** A title over its note, in a LINE. */
const TITLED = 'grid min-w-0 gap-1';
/** A line of text with its button at the end. */
const LINE = 'flex flex-wrap items-center justify-between gap-3';
/** A short list of sentences: the problems, and what a flow needs. */
const BULLETS = 'm-0 grid gap-1 p-0 pl-4';
/** The one line a needs read opens with: a count, a version's count or why the kit store could not be read. */
const NEEDS_HEADLINE = 'm-0 text-ink-primary';
/** The machine's voice for a fact, with its act at the end of the line: a version, a listed plugin, a hidden id. */
const metaLine = (key: string | number, text: string, act: ReactNode): ReactNode => (
  <div key={key} className={LINE}><span className={MONO_META}>{text}</span>{act}</div>
);
const SHOW_HIDDEN_FOCUS = '\u0000show-hidden';
/** Wave 2: how many programmes pin a flow. */
const pinnedWord = (n: number): string => `pinned by ${n} programme${n === 1 ? '' : 's'}`;

const NO_STEP_UP_DEPS: StepUpDeps = {};
/** The screen acts first and shows the step on `step-up-required` (`useStepUp`'s rule): the server's gate is the authority. */
const ASSUME_FRESH = Infinity;

export function FlowsScreen(p: { readonly openId?: number; readonly stepUpDeps?: StepUpDeps }): ReactNode {
  return p.openId === undefined ? <FlowsList />
    : <FlowEditor key={p.openId} id={p.openId} stepUpDeps={p.stepUpDeps ?? NO_STEP_UP_DEPS} />;
}

function FlowsList(): ReactNode {
  const [list, setList] = useState<FlowsListAnswer | 'loading' | { failed: string }>('loading');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ doc: FlowDoc; name: string } | null>(null);
  const [importNote, setImportNote] = useState('');
  const file = useRef<HTMLInputElement>(null);
  /** The template ids hidden from the list: the list answer's, then each newest act's. An older server omits them: none. */
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  /** The refusal of the newest act (an alert), and the result of the newest act that was applied (a polite status). */
  const [hideNote, setHideNote] = useState('');
  const [hideStatus, setHideStatus] = useState('');
  /** Hide and Unhide acts sent, and the highest act number whose answer has been applied. */
  const acts = useRef(0);
  const applied = useRef(0);
  /** Where focus goes once the list has re-rendered after a successful act: `SHOW_HIDDEN_FOCUS` or a template's id. */
  const focusNext = useRef<string | null>(null);
  const showHiddenBtn = useRef<HTMLButtonElement | null>(null);
  /** The first shown template's Use button: where focus lands when Show hidden has unmounted with the last hidden id. */
  const firstUseBtn = useRef<HTMLButtonElement | null>(null);
  const hideBtns = useRef(new Map<string, HTMLButtonElement | null>());
  const hiddenPanelId = useId();
  useEffect(() => {
    let live = true;
    api.listFlows().then((l) => { if (live) { setHidden(l.hiddenTemplates ?? []); setList(l); } }, (e: unknown) => { if (live) setList({ failed: failWord(e) }); });
    return () => { live = false; };
  }, []);
  const create = (body: { template?: string; import?: FlowDoc }): void => {
    setBusy(true);
    // A refused create keeps the list on screen and says why (a dark console refuses it `auth-off`): it is not a failed read.
    api.createFlow(body).then((r) => navigate(flowPath(r.id)), (e: unknown) => { setBusy(false); setImportNote(`Not created: ${failWord(e)}`); });
  };
  // A shared file is untrusted (§14.1): the byte cap, the shape and the rules are checked here, and the operator reads every
  // prompt before the draft is made; the door checks all three again.
  const pick = (f: File | undefined): void => {
    if (f === undefined) return;
    setReview(null);
    if (f.size > FLOW_LIMITS.fileBytes) { setImportNote(`${f.name} can't be imported: it is over ${FLOW_LIMITS.fileBytes} bytes.`); return; }
    f.text().then((text) => {
      const r = readFlowFile(text);
      if (!r.ok) { setImportNote(`${f.name} can't be imported: ${r.reason}.`); return; }
      const problems = validateFlow(r.doc);
      if (problems.length > 0) { setImportNote(`${f.name} breaks the flow rules: ${problems.map((x) => x.message).join(' ')}`); return; }
      setImportNote('');
      setReview({ doc: r.doc, name: f.name });
    }, (e: unknown) => setImportNote(`${f.name} could not be read: ${failWord(e)}`));
  };
  // Kit wave 18, §13 Q2: hiding changes the list only. A hidden template is still usable from Show hidden.
  const templates = typeof list === 'object' && 'templates' in list ? list.templates : [];
  // A hidden id no template carries any more (review 6117 F7) is acted on by its id alone: `title` is the id then.
  const act = (t: { readonly id: string; readonly title: string }, hide: boolean): void => {
    const mine = ++acts.current;
    // The line of the last act is cleared at the start, so a repeated identical refusal is announced again.
    setHideNote('');
    setHideStatus('');
    api.setFlowTemplateHidden(t.id, hide).then((r) => {
      // An answer is the server's whole hidden list, so the newest one applied wins: an answer is dropped only when a later
      // act's answer has already been applied, never because a later act was merely sent (that act may yet be refused).
      if (mine <= applied.current) return;
      // An answer with no list of ids is a failed act, not a throw: nothing is applied, and the newest act says so.
      const ids = hiddenTemplatesOf(r);
      if (ids === null) {
        if (mine === acts.current) setHideNote((hide ? flowTemplateNotHidden : flowTemplateNotUnhidden)(failWord(new Error(FLOW_HIDDEN_NO_LIST))));
        return;
      }
      applied.current = mine;
      setHidden(ids);
      // Only the newest act speaks and takes focus; an older answer that lands late just corrects the list.
      if (mine !== acts.current) return;
      setHideStatus((hide ? flowTemplateHiddenWords : flowTemplateUnhiddenWords)(t.title));
      // The row that was pressed unmounts: focus goes to the Show hidden button after a hide, and to the template's own Hide
      // button after an unhide, once the list has re-rendered (the effect on `hidden`).
      focusNext.current = hide ? SHOW_HIDDEN_FOCUS : t.id;
      if (!templates.some((x) => ids.includes(x.id)) && staleHiddenIds(ids, templates).length === 0) setShowHidden(false);
    }, (e: unknown) => {
      // A refusal is shown only when it belongs to the newest act sent.
      if (mine !== acts.current) return;
      setHideNote((hide ? flowTemplateNotHidden : flowTemplateNotUnhidden)(failWord(e)));
    });
  };
  useEffect(() => {
    const want = focusNext.current;
    focusNext.current = null;
    if (want === null) return;
    // A stale id's unhide has no Hide button to land on: focus goes to Show hidden while it is still there (any hidden id, a
    // hidden template included), and once the last hidden id is gone (Show hidden unmounts with it) to the first template's Use
    // button. The body is reached only by a catalogue with no template at all, which never ships: ccrc@1 is always in it.
    const target = want === SHOW_HIDDEN_FOCUS ? showHiddenBtn.current : hideBtns.current.get(want) ?? showHiddenBtn.current;
    (target ?? firstUseBtn.current)?.focus();
  }, [hidden]);
  const templateRow = (t: FlowTemplateView, isHidden: boolean, first = false): ReactNode => (
    <div key={`${t.id}@${t.version}`} className={LINE}>
      <span className={TITLED}>
        <span className="text-ink-primary">{t.title} <span className={MONO_META}>v{t.version}</span>{t.package !== undefined && <> <Chip>{flowTemplatePackageWords(t.package)}</Chip></>}{isHidden && <> <Chip>hidden</Chip></>}</span>
        <span className={SECTION_PURPOSE}>{t.note}</span>
      </span>
      <span className={ACTIONS}>
        <Button variant="ghost" size="fit" disabled={busy} ref={first ? firstUseBtn : undefined} onClick={() => create({ template: t.id })}>Use template</Button>
        <Button variant="ghost" size="fit" disabled={busy} aria-label={(isHidden ? flowTemplateUnhideName : flowTemplateHideName)(t.title)}
                ref={isHidden ? undefined : (el) => { hideBtns.current.set(t.id, el); }}
                onClick={() => act(t, !isHidden)}>{isHidden ? FLOW_TEMPLATE_UNHIDE : FLOW_TEMPLATE_HIDE}</Button>
      </span>
    </div>
  );
  const shown = templates.filter((t) => !hidden.includes(t.id));
  const hiddenRows = templates.filter((t) => hidden.includes(t.id));
  const staleHidden = staleHiddenIds(hidden, templates);
  const hiddenCount = hiddenRows.length + staleHidden.length;
  const skipped = typeof list === 'object' && 'templates' in list ? list.skippedTemplates?.length ?? 0 : 0;
  return (
    <PageScaffold title="Flows" actions={(
      <>
        <Button variant="ghost" size="fit" disabled={busy} onClick={() => file.current?.click()}>Import a file</Button>
        <Button variant="ghost" size="fit" disabled={busy} onClick={() => create({})}>New flow</Button>
      </>
    )}>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Flow file"
             onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      <p className={SECTION_PURPOSE}>
        A flow is the method a programme follows: steps, the gates between them, and the prompt each step gives a session.
        ccrc&apos;s own steps are locked. Flows are definitions for now; programmes start following them in a later release.
      </p>
      {importNote !== '' && <p role="alert">{importNote}</p>}
      {review !== null ? (
        <Section title="Read before you import" scope={review.name}
                 purpose="A shared prompt becomes what a session is told. The import makes a draft; publishing it stays yours.">
          <ol className="m-0 grid gap-3 p-0">
            {outlineOrder(review.doc).map((b) => (
              <li key={b.id} className="grid list-none gap-1 border-t border-edge-subtle pt-2 first:border-t-0 first:pt-0">
                <span className="text-ink-primary">{b.title}</span>
                <span className={MONO_META}>{`${KIND_WORD[b.kind].toLowerCase()} · ${b.role}`}</span>
                {b.kind === 'protocol' ? <span className={SECTION_PURPOSE}>ccrc&apos;s own step, locked.</span>
                  : <p className="m-0 whitespace-pre-wrap text-ink-secondary">{b.prompt === undefined || b.prompt === '' ? '(no prompt)' : b.prompt}</p>}
              </li>
            ))}
          </ol>
          <div className={ACTIONS}>
            <Button size="fit" disabled={busy} onClick={() => create({ import: review.doc })}>Import as a draft</Button>
            <Button variant="ghost" size="fit" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
          </div>
        </Section>
      )
        : list === 'loading' ? <p role="status">Loading…</p>
        : 'failed' in list ? <p role="alert">The flows could not be read: {list.failed}</p>
        : (
          <>
            <Section title="Your flows" scope={`${list.flows.length}`}>
              {list.flows.length === 0
                ? <EmptyState>No flow yet. Start from a template below, or from an empty flow.</EmptyState>
                : list.flows.map((f) => (
                  <ListRow key={f.id} onClick={() => navigate(flowPath(f.id))}>
                    {/* Wave 2's two marks make a phone row too wide for one line: the chips wrap below a title that keeps
                        at least 8rem, rather than push the row sideways. */}
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="min-w-0 grow basis-32 truncate text-left">{f.title}</span>
                      {f.source !== null && <Chip>{`from ${f.source.template} v${f.source.version}`}</Chip>}
                      <Chip>{f.latestVersion === null ? 'draft' : `v${f.latestVersion}`}</Chip>
                      {f.id === list.defaultFlowId && <Chip>new programmes</Chip>}
                      {(f.pinnedBy ?? 0) > 0 && <Chip>{pinnedWord(f.pinnedBy ?? 0)}</Chip>}
                    </span>
                  </ListRow>
                ))}
            </Section>
            <Section title="Templates" purpose="Shipped with ccrc. Use one to make your own copy; a template itself never changes here.">
              {hideNote !== '' && <p role="alert">{hideNote}</p>}
              {/* Always in the tree, so a screen reader announces its text when it changes. */}
              <p role="status" className={hideStatus === '' ? 'sr-only' : undefined}>{hideStatus}</p>
              {shown.map((t, i) => templateRow(t, false, i === 0))}
              {shown.length === 0 && hiddenRows.length > 0 && <EmptyState>{FLOW_TEMPLATES_ALL_HIDDEN}</EmptyState>}
              {skipped > 0 && <p className={SECTION_PURPOSE}>{flowSkippedTemplatesLine(skipped)}</p>}
              {hiddenCount > 0 && (
                <>
                  <div className={ACTIONS}>
                    <Button variant="ghost" size="fit" ref={showHiddenBtn} aria-expanded={showHidden} aria-controls={hiddenPanelId}
                            onClick={() => setShowHidden(!showHidden)}>{flowShowHiddenWord(hiddenCount)}</Button>
                  </div>
                  {/* The panel is always in the tree while the button is, so `aria-controls` never dangles; its rows are drawn only open. */}
                  <div id={hiddenPanelId} hidden={!showHidden}>
                    {showHidden && (
                      <div className={STACK}>
                        {hiddenRows.map((t) => templateRow(t, true))}
                        {staleHidden.map((id) => metaLine(id, flowStaleHiddenWords(id), (
                          <Button variant="ghost" size="fit" disabled={busy} aria-label={flowTemplateUnhideName(id)}
                                  onClick={() => act({ id, title: id }, false)}>{FLOW_TEMPLATE_UNHIDE}</Button>
                        )))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </Section>
          </>
        )}
    </PageScaffold>
  );
}

type Loaded = { answer: FlowAnswer; doc: FlowDoc | null; saved: string };

/** What the kit store said when an act was refused for it (Kit wave 19), the version the act was about and the control it belongs
 *  to (`at`), so it is drawn beside that control and headed with that version: a version's needs never pose as the draft's. */
interface NeedsRefusal { readonly view: FlowNeedsView; readonly version: number; readonly at: string }
const AT_PUBLISH = 'publish';
const AT_DEFAULT = 'default';

function FlowEditor(p: { readonly id: number; readonly stepUpDeps: StepUpDeps }): ReactNode {
  const stepUp = useStepUp(ASSUME_FRESH, p.stepUpDeps);
  const [state, setState] = useState<Loaded | 'loading' | { failed: string }>('loading');
  const [selected, setSelected] = useState<string | null>(null);
  /** The page note and who holds it (Kit wave 18, review 6069 F1 with A-1). The editor's own acts set it with no owner; a
   *  programme row's move claims it under `move:<slug>` and can release it only while it still holds it, so another act's
   *  note, set in between, is never wiped by a Cancel or a finished move. */
  const [noteState, setNoteState] = useState<{ readonly text: string; readonly owner: string | null }>({ text: '', owner: null });
  const note = noteState.text;
  const setNote = (text: string): void => setNoteState({ text, owner: null });
  const claimNote = (owner: string, text: string): void => setNoteState({ text, owner });
  const releaseNote = (owner: string): void => setNoteState((s) => (s.owner === owner ? { text: '', owner: null } : s));
  /** What the one step says it is for: the act last refused `step-up-required` (a move names its own, not "this flow"). */
  const [stepSubject, setStepSubject] = useState<string>(FLOW_STEP_SUBJECT_FLOW);
  const [serverProblems, setServerProblems] = useState<FlowProblem[] | null>(null);
  /** What the kit store said when a Publish, "Use for new programmes" or move was refused for it (Kit wave 19): shown beside the
   *  control that was refused, until the next act, edit or save, or a later success. Never outlives one. */
  const [refusedNeeds, setRefusedNeeds] = useState<NeedsRefusal | null>(null);
  /** Clears the refusal only while `owner` holds it, so a row clearing its own never wipes another act's (review 6213 F4, F5). */
  const clearNeedsOf = (owner: string): void => setRefusedNeeds((cur) => (cur !== null && cur.at === owner ? null : cur));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The document on screen at the last render, for an answer that lands later (a superseded publish's re-read). */
  const docNow = useRef<FlowDoc | null>(null);

  const load = (): void => {
    api.getFlow(p.id).then((answer) => {
      const doc = answer.draft.ok ? answer.draft.doc : null;
      setState({ answer, doc, saved: doc === null ? '' : canonicalFlowJson(doc) });
    }, (e: unknown) => setState({ failed: e instanceof ApiError && e.status === 404 ? 'There is no such flow.' : failWord(e) }));
  };
  useEffect(load, [p.id]);

  const doc = typeof state === 'object' && 'answer' in state ? state.doc : null;
  docNow.current = doc;
  const problems = useMemo(() => (doc === null ? [] : validateFlow(doc)), [doc]);
  // The one read of the programmes that pin this flow (Kit wave 18): "Programmes on this flow" lists the rows, and the diagram
  // draws a dot on the draft's step each one stands on. Called before the early returns, and asked only while the flow is pinned.
  const pinned = typeof state === 'object' && 'answer' in state && (state.answer.flow.pinnedBy ?? 0) > 0;
  const programmes = useFlowProgrammes(p.id, pinned);
  const here = useMemo(
    // Only while the flow is pinned: the read stops when it is not, and its last rows must not keep drawing dots.
    () => (!pinned || doc === null || !Array.isArray(programmes.rows) ? undefined : livePositionsOf(programmes.rows, doc)),
    [pinned, doc, programmes.rows],
  );
  if (state === 'loading') return <PageScaffold title="Flow"><p role="status">Loading…</p></PageScaffold>;
  const back = { label: 'Flows', onClick: () => navigate('/flows') };
  if ('failed' in state) return <PageScaffold title="Flow" back={back}><p role="alert">{state.failed}</p></PageScaffold>;
  const { answer } = state;
  /** The version a Publish would make, and the newest one published (the version new programmes pin). */
  const newestVersion = answer.versions.at(-1)?.version ?? 0;
  const next = newestVersion + 1;
  const dirty = doc !== null && canonicalFlowJson(doc) !== state.saved;
  const edit = (next: FlowDoc): void => { setState({ ...state, doc: next }); setServerProblems(null); setRefusedNeeds(null); setNote(''); };

  // A request's answer lands after more typing may have happened (review 4445 F4): it sets only what it measured, through a
  // functional update, and never puts back the document as it was when the request left. `saved` is what the server now
  // holds, so text typed since stays and stays marked unsaved.
  // The save's answer carries what the saved draft needs from the kit store (Kit wave 19; an older server sends none), which is
  // the stored draft's reading from now on and is returned for Publish, which does not go on past a draft the store cannot serve.
  const save = async (): Promise<{ readonly ok: boolean; readonly needs?: FlowNeedsView }> => {
    if (doc === null) return { ok: false };
    const sent = canonicalFlowJson(doc);
    try {
      const r = await api.saveFlowDraft(p.id, doc);
      setState((s) => (typeof s === 'object' && 'answer' in s
        ? { ...s, saved: sent, answer: r.needs === undefined ? s.answer : { ...s.answer, needs: r.needs } } : s));
      setRefusedNeeds(null);
      setNote('Draft saved.');
      return { ok: true, ...(r.needs !== undefined ? { needs: r.needs } : {}) };
    } catch (e) { setNote(`Not saved: ${failWord(e)}`); return { ok: false }; }
  };
  /** After a publish or a default change: the new versions, the default and the server's draft as `saved`, keeping the
   *  document being edited (review 4492 F1: a toggle of the default never drops unsaved text). `done` names the act. */
  const refresh = (done: string): void => {
    api.getFlow(p.id).then((answer) => {
      setState((s) => {
        if (!(typeof s === 'object' && 'answer' in s)) return s;
        const savedDoc = answer.draft.ok ? answer.draft.doc : null;
        return { answer, doc: s.doc ?? savedDoc, saved: savedDoc === null ? '' : canonicalFlowJson(savedDoc) };
      });
      // The act succeeded, and what the page says now is the server's: a refusal of an earlier act is no longer true of it.
      setRefusedNeeds(null);
    }, (e: unknown) => setNote(`${done}, but the flow could not be read again: ${failWord(e)}`));
  };
  const publish = async (): Promise<void> => {
    setBusy(true);
    setRefusedNeeds(null);
    if (doc === null) { setBusy(false); return; }
    if (dirty) {
      const saved = await save();
      if (!saved.ok) { setBusy(false); return; }
      if (saved.needs !== undefined && flowPublishGated(saved.needs, false)) {
        // The status line is the page's live region: it says the draft was saved and that Publish did not happen.
        setNote(`Draft saved. Not published: ${flowNeedsRefusedWhy(saved.needs)}`);
        setBusy(false);
        return;
      }
    }
    const sent = canonicalFlowJson(doc);
    try {
      let version = 0;
      // D-9306: the publish carries the draft on screen (just saved when it had changes), so the door publishes this text or
      // nothing.
      const outcome = await stepUp.runAct(async () => { version = (await api.publishFlow(p.id, doc)).version; });
      if (outcome === 'step-up') { setStepSubject(FLOW_STEP_SUBJECT_FLOW); setNote(flowStepNote('Publish')); }
      else { setNote(`Published as version ${version}.`); refresh('Published'); }
    } catch (e) {
      const reread = refusalText(e, FLOW_PUBLISH_REREAD_TEXT);
      if (reread !== null) {
        // The stored draft is not the one on screen: read it again, so what is published next is what is shown. The file's
        // rule above holds here too (review 4863 F4): text typed since the publish left is never put under the re-read; it
        // stays, unsaved, over the stored draft. A failed re-read keeps what is on screen and says the draft changed.
        // Busy holds until the re-read settles (review 4868 F-D): Publish pressed again while it is out would send the old
        // text, and its refusal would then read the first re-read as typing.
        api.getFlow(p.id).then((fresh) => {
          const storedDoc = fresh.draft.ok ? fresh.draft.doc : null;
          const onScreen = docNow.current;
          const kept = onScreen !== null && canonicalFlowJson(onScreen) !== sent;
          setState((s) => (typeof s === 'object' && 'answer' in s
            ? { answer: fresh, doc: kept ? s.doc : storedDoc, saved: storedDoc === null ? '' : canonicalFlowJson(storedDoc) }
            : s));
          setServerProblems(null);
          setNote(kept ? FLOW_SUPERSEDED_KEPT_NOTE : reread);
        }, (re: unknown) => setNote(flowSupersededUnreadNote(failWord(re)))).then(() => setBusy(false));
        return;
      }
      const refused = flowRefusalNeeds(e);
      if (refused !== null) { setRefusedNeeds({ view: refused, version: next, at: AT_PUBLISH }); setNote(`Not published: ${flowNeedsRefusedWhy(refused)}`); setBusy(false); return; }
      const body = e instanceof ApiError ? (e.body as { problems?: FlowProblem[] } | null) : null;
      if (body?.problems) setServerProblems(body.problems);
      setNote(`Not published: ${failWord(e)}`);
    }
    setBusy(false);
  };
  const exportVersion = (v: number): void => {
    api.getFlowVersion(p.id, v).then((r) => {
      if (!r.doc.ok) { setNote(`v${v} can't be read: ${r.doc.reason}`); return; }
      saveBytes(flowFileName(r.doc.doc.title, v), new TextEncoder().encode(flowExportJson(r.doc.doc, v)));
    }, (e: unknown) => setNote(`Not saved: ${failWord(e)}`));
  };
  const setDefault = (on: boolean): void => {
    setBusy(true);
    setRefusedNeeds(null);
    // Naming this flow the default takes the step-up (D-9305); stopping never does, so only "Use" can show the step.
    stepUp.runAct(() => api.setDefaultFlow(on ? p.id : null)).then((outcome) => {
      setBusy(false);
      if (outcome === 'step-up') { setStepSubject(FLOW_STEP_SUBJECT_FLOW); setNote(flowStepNote('Use for new programmes')); }
      else refresh('Changed');
    }, (e: unknown) => {
      setBusy(false);
      const refused = flowRefusalNeeds(e);
      if (refused !== null) { setRefusedNeeds({ view: refused, version: newestVersion, at: AT_DEFAULT }); setNote(`Not changed: ${flowNeedsRefusedWhy(refused)}`); return; }
      setNote(`Not changed: ${failWord(e)}`);
    });
  };
  const remove = (): void => {
    api.deleteFlow(p.id).then(() => navigate('/flows'), (e: unknown) => setNote(`Not deleted: ${failWord(e)}`));
  };

  const shown = serverProblems ?? problems;
  const publishRefusal = refusedNeeds?.at === AT_PUBLISH ? refusedNeeds : null;
  const defaultRefusal = refusedNeeds?.at === AT_DEFAULT ? refusedNeeds : null;
  const defaultNeedsLine = flowDefaultNeedsLine(answer.defaultNeeds, newestVersion);
  const block = doc?.blocks.find((b) => b.id === selected) ?? null;
  return (
    <PageScaffold
      title={doc?.title ?? answer.flow.title} back={back} wide
      actions={(
        <>
          <Button variant="ghost" size="fit" disabled={!dirty || busy} onClick={() => { void save(); }}>Save draft</Button>
          <Button size="fit" disabled={doc === null || problems.length > 0 || busy || flowPublishGated(answer.needs, dirty)} onClick={() => { void publish(); }}>{`Publish v${next}`}</Button>
        </>
      )}>
      <div className="flex flex-wrap items-center gap-2">
        {answer.flow.source !== null && <Chip>{`copy of ${answer.flow.source.template} v${answer.flow.source.version}`}</Chip>}
        <Chip>{dirty ? 'unsaved changes' : answer.versions.length === 0 ? 'draft, never published' : `published v${answer.versions.at(-1)!.version}`}</Chip>
        {(answer.flow.pinnedBy ?? 0) > 0 && <Chip>{pinnedWord(answer.flow.pinnedBy ?? 0)}</Chip>}
        <p className={SECTION_PURPOSE} role="status">{note}</p>
      </div>
      {/* The one step of the editor: drawn only while an act was refused `step-up-required` (it draws nothing otherwise). */}
      <ConfirmItsYou stepUp={stepUp} subject={stepSubject} />
      {doc === null ? (
        <Section title="This draft can't be read">
          <p className={SECTION_PURPOSE}>{answer.draft.ok ? '' : answer.draft.reason}. Its published versions are kept.</p>
        </Section>
      ) : (
        <>
          {/* The draft's own needs; a refused Publish is the draft being published, so it is headed with the version it would have been. */}
          <NeedsBlock view={publishRefusal?.view ?? answer.needs} version={publishRefusal?.version} />
          {shown.length > 0 && (
            <Section title="Problems" scope={`${shown.length}`} purpose="A flow with problems can be saved as a draft, but not published.">
              <ul className={BULLETS}>
                {shown.map((pr, i) => (
                  <li key={i} className={SECTION_PURPOSE}>
                    {pr.message}
                    {pr.block !== undefined && <Button variant="ghost" size="fit" className="ml-2" onClick={() => setSelected(pr.block!)}>Show step</Button>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Flow">
            <label className={FIELD}>Title
              <TextInput value={doc.title} onChange={(ev) => edit({ ...doc, title: ev.target.value })} />
            </label>
          </Section>
          <Plugins doc={doc} onEdit={edit} onNote={setNote} />
          <div className="grid gap-4 @min-[900px]:grid-cols-[minmax(0,1fr)_360px] @min-[900px]:items-start">
            <div className="grid min-w-0 gap-4">
              <Section title="Diagram" purpose="Dashed steps are ccrc's own and locked; an amber arrow is a fix round. Drag a step, or focus it and use the arrow keys, to move it. Drag from the dot under a step to another step to connect an outcome, or focus the dot, press Enter, then press the step.">
                <FlowDiagram doc={doc} selected={selected} onSelect={setSelected} onMove={(id, at) => edit(moveBlock(doc, id, at))}
                             onConnect={(f, o, t) => { edit(setTarget(doc, f, o, t)); setSelected(f); }} here={here} />
              </Section>
              <Section title="Steps" scope="outline">
                <ol className="m-0 grid gap-0 p-0">
                  {outlineOrder(doc).map((b) => (
                    <li key={b.id} className="list-none border-t border-edge-subtle first:border-t-0">
                      <ListRow aria-pressed={b.id === selected} onClick={() => setSelected(b.id)} className="flow-step">
                        <span className="text-ink-primary">{b.title}{b.kind === 'protocol' && <span className="text-ink-tertiary"> · locked</span>}</span>
                        <span className={MONO_META}>
                          {`${KIND_WORD[b.kind].toLowerCase()} · ${b.role}`}
                          {b.outcomes.map((o) => ` · ${o} → ${doc.blocks.find((x) => x.id === targetOf(doc, b.id, o))?.title ?? 'nowhere'}`).join('')}
                        </span>
                      </ListRow>
                    </li>
                  ))}
                </ol>
              </Section>
            </div>
            {block === null
              ? <Section title="Step"><p className={SECTION_PURPOSE}>Select a step in the outline or on the diagram.</p></Section>
              : <Inspector doc={doc} block={block} onEdit={edit} onSelect={setSelected} />}
          </div>
          {(answer.flow.pinnedBy ?? 0) > 0 && <ProgrammesOnFlow id={p.id} rows={programmes.rows} stale={programmes.stale} reload={programmes.reload} newest={answer.versions.at(-1)?.version ?? null} stepUp={stepUp} claimNote={claimNote} releaseNote={releaseNote} onStepSubject={setStepSubject} refusal={refusedNeeds} onNeeds={setRefusedNeeds} onClearNeeds={clearNeedsOf} onMoved={() => setRefusedNeeds(null)} />}
          <Section title="Versions" scope={`${answer.versions.length}`} purpose="A published version never changes. A programme pins one when it starts, and a flow a programme pins cannot be deleted; deleting any other flow deletes its versions with it, and if new programmes use it, they stop. Save one as a file to share it.">
            {answer.versions.length === 0
              ? <p className={SECTION_PURPOSE}>Nothing published yet.</p>
              : answer.versions.map((v) => metaLine(v.version, `v${v.version} · ${new Date(v.publishedAt).toLocaleString()}`, (
                <Button variant="ghost" size="fit" aria-label={`Save v${v.version} as a file`} onClick={() => exportVersion(v.version)}>Save as file</Button>
              )))}
            {answer.isDefault === true ? (
              <div className={LINE}>
                <span className={SECTION_PURPOSE}>New programmes pin this flow's newest version.</span>
                <Button variant="ghost" size="fit" disabled={busy} onClick={() => setDefault(false)}>Stop using for new programmes</Button>
              </div>
            ) : answer.versions.length > 0 && (
              <Button variant="ghost" size="fit" disabled={busy} onClick={() => setDefault(true)}>Use for new programmes</Button>
            )}
            {/* Plan D-9837: a default the kit store no longer serves is said here, though new programmes are pinned to it anyway. */}
            {answer.isDefault === true && defaultNeedsLine !== '' && (
              <div className={STACK}>
                <p className={NEEDS_HEADLINE}>{defaultNeedsLine}</p>
                {answer.defaultNeeds !== undefined && flowDefaultNeedsOpensKit(answer.defaultNeeds) && <OpenKit />}
              </div>
            )}
            {defaultRefusal !== null && <NeedsBlock view={defaultRefusal.view} version={defaultRefusal.version} />}
            <Button variant="danger-ghost" size="fit" onClick={() => setConfirmDelete(true)}>Delete this flow</Button>
          </Section>
        </>
      )}
      <QuickConfirm open={confirmDelete} onClose={() => setConfirmDelete(false)} tone="danger" title="Delete this flow?"
                    consequence={['Its draft and every published version are removed.',
                      ...(answer.isDefault === true ? ['New programmes stop using it, and pin no flow until you choose another.'] : []),
                      'Templates are not touched.']}
                    confirmLabel="Delete" onConfirm={remove} />
    </PageScaffold>
  );
}

function Inspector(p: { readonly doc: FlowDoc; readonly block: FlowBlock; readonly onEdit: (d: FlowDoc) => void; readonly onSelect: (id: string) => void }): ReactNode {
  const { doc, block: b } = p;
  const [outcome, setOutcome] = useState('');
  const locked = b.kind === 'protocol';
  const patch = (x: Parameters<typeof setBlock>[2]): void => p.onEdit(setBlock(doc, b.id, x));
  return (
    <Section title={b.title} scope={`step · ${KIND_WORD[b.kind].toLowerCase()}`}>
      {locked ? <p className={SECTION_PURPOSE}>{protocolNote(b)}</p> : (
        <>
          <label className={FIELD}>Title<TextInput value={b.title} onChange={(ev) => patch({ title: ev.target.value })} /></label>
          <SelectField label="Kind" value={b.kind} options={EDITABLE_KINDS.map((k) => [k, KIND_WORD[k]])} onChange={(v) => patch({ kind: v as BlockKind })} />
          <SelectField label="Role" value={b.role} disabled={b.kind === 'gate' && b.gate?.kind === 'approval'}
                       options={roleOptionsFor(b).map((r) => [r, r])} onChange={(v) => patch({ role: v as FlowRole })} />
          {b.kind === 'skill' && (
            <label className={FIELD}>Skill to invoke
              <TextInput value={b.skill ?? ''} placeholder="plugin:skill" className="font-mono" onChange={(ev) => patch({ skill: ev.target.value })} />
            </label>
          )}
          {b.kind === 'gate' && (
            <SelectField label="Check" value={b.gate?.kind ?? 'approval'} options={GATE_KINDS.map((g) => [g, GATE_WORD[g]])}
                         onChange={(v) => patch({ gate: { kind: v as GateKind, ...(v === 'pr-state' ? { prState: 'merged' as const } : {}) } })} />
          )}
          {b.kind === 'gate' && b.gate?.kind === 'pr-state' && (
            <SelectField label="PR state" value={b.gate.prState ?? 'merged'} options={GATE_PR_STATES.map((x) => [x, x])}
                         onChange={(v) => patch({ gate: { kind: 'pr-state', prState: v as GatePrState } })} />
          )}
          {b.kind !== 'gate' && (
            <label className={FIELD}>Prompt, sent when a programme reaches this step
              <textarea value={b.prompt ?? ''} rows={8} onChange={(ev) => patch({ prompt: ev.target.value })} className="flow-prompt" />
              <span className="text-ink-tertiary">{`Variables: ${FLOW_VARS.map((v) => `{{${v}}}`).join(' ')}. ccrc's protocol for the role is always sent with it.`}</span>
            </label>
          )}
        </>
      )}
      <div className={STACK}>
        <span className={FIELD}>Outcomes</span>
        {b.outcomes.length === 0 && <span className={MONO_META}>None: the programme ends here.</span>}
        {b.outcomes.map((o) => (
          <div key={o} className="flex items-center gap-2">
            <Chip>{o}</Chip>
            <span aria-hidden="true" className="text-ink-tertiary">→</span>
            <Select aria-label={`Where ${o} leads`} value={targetOf(doc, b.id, o) ?? ''} onChange={(ev) => p.onEdit(setTarget(doc, b.id, o, ev.target.value))}>
              <option value="" disabled>nowhere yet</option>
              {doc.blocks.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </Select>
            {!locked && <Button variant="ghost" size="fit" aria-label={`Remove the outcome ${o}`} onClick={() => p.onEdit(removeOutcome(doc, b.id, o))}>Remove</Button>}
          </div>
        ))}
        {!locked && (
          <form className="flex gap-2" onSubmit={(ev) => { ev.preventDefault(); if (outcome.trim() !== '') { p.onEdit(addOutcome(doc, b.id, outcome.trim())); setOutcome(''); } }}>
            <TextInput aria-label="New outcome" placeholder="new outcome, e.g. blocked" value={outcome} onChange={(ev) => setOutcome(ev.target.value)} />
            <Button type="submit" variant="ghost" size="fit">Add</Button>
          </form>
        )}
      </div>
      <div className={ACTIONS}>
        {b.outcomes.length > 0 && (
          <Button variant="ghost" size="fit" onClick={() => { const r = addStepAfter(doc, b.id); if (r !== null) { p.onEdit(r.doc); p.onSelect(r.id); } }}>Add a step after</Button>
        )}
        {!locked && doc.start !== b.id && (
          <Button variant="danger-ghost" size="fit" onClick={() => { p.onEdit(removeStep(doc, b.id)); p.onSelect(doc.start); }}>Remove this step</Button>
        )}
      </div>
    </Section>
  );
}

/** Kit wave 19: what the flow needs from the kit store, under the action row: the count, one sentence per need and the door to the
 *  Kit page, where a source is trusted. Draws nothing for a flow that needs nothing, or from an older server that said nothing. */
function NeedsBlock({ view, version }: { readonly view: FlowNeedsView | undefined; readonly version?: number | undefined }): ReactNode {
  if (view === undefined || (view.state === 'read' && view.needs.length === 0)) return null;
  return (
    <div className={STACK}>
      {/* With a `version` the count is that version's ("v3 needs 2 plugins."): a refusal of a version is never read as the draft's. */}
      <p className={NEEDS_HEADLINE}>{flowNeedsViewLine(view, version)}</p>
      {view.state === 'read' && (
        <ul className={BULLETS}>{view.needs.map((n, i) => <li key={i} className={SECTION_PURPOSE}>{flowNeedWords(n)}</li>)}</ul>
      )}
      <OpenKit />
    </div>
  );
}

/** The door to the Kit page, where a source is trusted. */
function OpenKit(): ReactNode {
  return (
    <div className={ACTIONS}>
      <a href="/kit" className={GHOST_ANCHOR} onClick={inAppClick('/kit')}>{FLOW_OPEN_KIT}</a>
    </div>
  );
}

/** Kit wave 19: the plugins the flow uses. "From steps" is read from the skill blocks by the one reader of how a flow names
 *  plugins (`flowPackageNamesOf`) and cannot be edited here; "Listed" is the flow's own `requires`, where a plugin gets its
 *  source and, when it matters, its version. Rule 8 judges the names with the other rules. */
function Plugins(p: { readonly doc: FlowDoc; readonly onEdit: (d: FlowDoc) => void; readonly onNote: (text: string) => void }): ReactNode {
  const { requires, plugins } = flowPackageNamesOf(p.doc);
  const [pkg, setPkg] = useState('');
  const [source, setSource] = useState('');
  const [version, setVersion] = useState('');
  const add = (): void => {
    const next = addRequirement(p.doc, { package: pkg, source, version });
    if (next === p.doc) {
      // Blank names change nothing and say nothing (the button is off); a pair the list holds says so, and the fields stay as typed.
      if (pkg.trim() !== '' && source.trim() !== '') p.onNote(FLOW_PLUGIN_ALREADY_LISTED);
      return;
    }
    p.onEdit(next);
    setPkg(''); setSource(''); setVersion('');
  };
  return (
    <Section title="Plugins" purpose={FLOW_PLUGINS_PURPOSE}>
      <div className={STACK}>
        <span className={FIELD}>{FLOW_PLUGINS_FROM_STEPS}</span>
        {plugins.length === 0 ? <span className={MONO_META}>{FLOW_PLUGINS_NONE_STEPS}</span>
          : plugins.map((n) => <span key={n} className={MONO_META}>{n}</span>)}
      </div>
      <div className={STACK}>
        <span className={FIELD}>{FLOW_PLUGINS_LISTED}</span>
        {requires.length === 0 ? <span className={MONO_META}>{FLOW_PLUGINS_NONE_LISTED}</span>
          : requires.map((r, i) => metaLine(`${r.package}@${r.source}#${i}`, flowRequirementWords(r), (
            <Button variant="ghost" size="fit" aria-label={`Remove ${r.package}@${r.source}`} onClick={() => p.onEdit(removeRequirement(p.doc, i))}>Remove</Button>
          )))}
        <form className="flex flex-wrap gap-2" onSubmit={(ev) => { ev.preventDefault(); add(); }}>
          <TextInput aria-label="Plugin package" placeholder="package (the name before @)" value={pkg} onChange={(ev) => setPkg(ev.target.value)} />
          <TextInput aria-label="Plugin source" placeholder="source" value={source} onChange={(ev) => setSource(ev.target.value)} />
          <TextInput aria-label="Plugin version (optional)" placeholder="version, if it matters" value={version} onChange={(ev) => setVersion(ev.target.value)} />
          <Button type="submit" variant="ghost" size="fit" aria-label="Add plugin" disabled={pkg.trim() === '' || source.trim() === ''}>Add</Button>
        </form>
      </div>
    </Section>
  );
}

const GATE_WORD: Readonly<Record<GateKind, string>> = {
  approval: 'Operator approves', 'pr-state': 'PR reaches a state', attested: 'Session attests, with evidence',
};

/** One labelled choice: the inspector's every select. */
function SelectField(p: {
  readonly label: string; readonly value: string; readonly options: readonly (readonly [string, string])[];
  readonly onChange: (v: string) => void; readonly disabled?: boolean;
}): ReactNode {
  return (
    <label className={FIELD}>{p.label}
      <Select value={p.value} disabled={p.disabled} onChange={(ev) => p.onChange(ev.target.value)}>
        {p.options.map(([v, w]) => <option key={v} value={v}>{w}</option>)}
      </Select>
    </label>
  );
}

/** Wave 3a: the programmes that pin this flow, each on the step the run machine places it, with the fact it read. A step
 *  is named as the pinned version names it (the server's `blockTitle`, review 4528 F6), never from the draft being edited;
 *  an older server's answer, with no title, shows the step's id. A row whose position did not arrive says so (F2). */
function ProgrammesOnFlow({ id, rows, stale, reload, newest, stepUp, claimNote, releaseNote, onStepSubject, refusal, onNeeds, onClearNeeds, onMoved }: {
  readonly id: number; readonly rows: FlowProgrammesRows; readonly stale: string | null; readonly reload: () => void; readonly newest: number | null; readonly stepUp: StepUp;
  readonly claimNote: (owner: string, text: string) => void; readonly releaseNote: (owner: string) => void;
  readonly onStepSubject: (subject: string) => void;
  /** The editor's one refusal, drawn under the row it belongs to (`move:<slug>`), headed with the version the move was to. A row
   *  sets it, and clears it only while it holds it (`onClearNeeds`). */
  readonly refusal: NeedsRefusal | null; readonly onNeeds: (r: NeedsRefusal) => void; readonly onClearNeeds: (owner: string) => void;
  readonly onMoved: () => void;
}): ReactNode {
  return (
    <Section title="Programmes on this flow" scope={Array.isArray(rows) ? `${rows.length}` : undefined}
             purpose="Where each programme is, read from its runs. Steps before a wave opens are not tracked yet.">
      {/* A failed re-read keeps the last good rows (no flicker) and says so above them. */}
      {stale !== null && <p role="alert">{flowProgrammesStale(stale)}</p>}
      {rows === 'loading' ? <p role="status">Loading…</p>
        : 'failed' in rows ? <p role="alert">The programmes could not be read: {rows.failed}</p>
        : rows.map((r) => {
          // `== null`, not `=== undefined`: a JSON null position (or outcome) reads as not arrived, never a throw.
          const pos: FlowPosition | null | undefined = r.position;
          const last = r.lastOutcome;
          return (
            <div key={r.slug} className={LINE}>
              <span className={TITLED}>
                <span className="text-ink-primary">{r.title}</span>
                <span className={SECTION_PURPOSE}>{pos?.why ?? 'Where it is could not be read.'}</span>
                {last != null && (
                  <span className={SECTION_PURPOSE}>{flowLastOutcomeWords(last)}</span>
                )}
                {/* Kit wave 15 B6: what the engine did with it, and whether the coordinator went where the flow led before. The
                    line above no longer says "(not acted on yet)": this one says what was done (D-9308). */}
                {last != null && <span className={SECTION_PURPOSE}>{flowEntryWords(last.entered)}</span>}
                {/* Review 6069 A-6: the operator's own tick was not a coordinator's report, so it is not judged against the flow. */}
                {last != null && last.prior != null && last.by !== 'operator' && (
                  <span className={SECTION_PURPOSE}>{flowPriorWords(last.prior.nextBlock, last.blockId, last.blockTitle ?? last.blockId, flowMovedSince(last.prior.at ?? last.at, r.moves))}</span>
                )}
              </span>
              <span className={MONO_META}>{`v${r.version} · ${pos == null || pos.blockId === null ? 'not on a step'
                : pos.blockTitle ?? pos.blockId}`}</span>
              {(r.moves ?? []).map((m, i) => <span key={i} className={`${SECTION_PURPOSE} basis-full`}>{flowMoveHistoryWords(m)}</span>)}
              {newest !== null && r.version < newest && (
                <ProgrammeMove flowId={id} row={r} newest={newest} stepUp={stepUp} claimNote={claimNote} releaseNote={releaseNote} onStepSubject={onStepSubject} onNeeds={onNeeds} onClearNeeds={onClearNeeds} onMoved={() => { onMoved(); reload(); }} />
              )}
              {refusal !== null && refusal.at === `move:${r.slug}` && <div className="basis-full"><NeedsBlock view={refusal.view} version={refusal.version} /></div>}
            </div>
          );
        })}
    </Section>
  );
}

type MoveView = 'idle' | 'loading' | { preview: FlowMovePreview } | { refused: string };

/** Kit wave 17: one older row's move. The offer reads the preview and shows it under the row; Confirm applies it behind the
 *  step-up the editor holds (Publish's path: the act first, `flowStepNote` on `step-up-required`). It decides nothing: the
 *  preview and the door say where the programme lands, and the apply sends what the preview showed (`flowMoveSeenOf`) and
 *  the picked step. */
function ProgrammeMove(p: {
  readonly flowId: number; readonly row: FlowProgrammeRow; readonly newest: number; readonly stepUp: StepUp;
  readonly claimNote: (owner: string, text: string) => void; readonly releaseNote: (owner: string) => void;
  readonly onStepSubject: (subject: string) => void; readonly onNeeds: (r: NeedsRefusal) => void;
  readonly onClearNeeds: (owner: string) => void; readonly onMoved: () => void;
}): ReactNode {
  /** This row's hold on the editor's page note and on its needs block. `needStep` below is only the row's own echo line. */
  const owner = `move:${p.row.slug}`;
  const [view, setView] = useState<MoveView>('idle');
  const [needStep, setNeedStep] = useState(false);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  /** A move the kit store cannot serve is refused at the PREVIEW (`decideMove` checks the needs before the preview and apply
   *  split), so the preview's refusal is read for needs here exactly as `confirm` reads the apply's (review 6206 F1). The block is
   *  headed with the version the act asked for: the preview's `to`, never the newest at reply time (review 6213 F3). */
  const refusedText = (e: unknown, version: number): string => {
    const refused = flowRefusalNeeds(e);
    if (refused !== null) p.onNeeds({ view: refused, version, at: owner });
    return refused !== null ? flowNeedsRefusedWhy(refused) : failWord(e, FLOW_MOVE_GATE_TEXT);
  };
  /** Back to the offer: Close and Cancel take this row's needs block with them, and no other act's (review 6213 F4). */
  const closeRow = (): void => { p.onClearNeeds(owner); setView('idle'); };
  // `open` clears no needs block: every way from this row's own refusal back to the offer is Close or Cancel, which clear it, and
  // another act's block is not this row's to clear (review 6213 F5).
  const open = (): void => {
    setView('loading'); setPicked(''); setFailed(''); setNeedStep(false);
    const to = p.newest;
    api.previewFlowMove(p.flowId, p.row.slug, { from: p.row.version, to }).then(
      (r) => setView({ preview: r.preview }), (e: unknown) => setView({ refused: flowMoveNotPreviewed(refusedText(e, to)) }));
  };
  const confirm = async (preview: FlowMovePreview): Promise<void> => {
    setBusy(true); setFailed(''); setNeedStep(false);
    p.onClearNeeds(owner);
    try {
      const body = { from: preview.from, to: preview.to, ...flowMoveSeenOf(preview), block: preview.mapping.kind === 'pick' ? picked : null };
      const outcome = await p.stepUp.runAct(() => api.moveFlow(p.flowId, p.row.slug, body));
      if (outcome === 'step-up') { p.onStepSubject(FLOW_STEP_SUBJECT_MOVE); p.claimNote(owner, flowStepNote(FLOW_MOVE_CONFIRM)); setNeedStep(true); }
      else { p.releaseNote(owner); setView('idle'); p.onMoved(); }
    } catch (e) {
      p.releaseNote(owner);
      // A move the kit store stops serving between the preview and the apply (Kit wave 19): the row's needs block says what,
      // and this row says it was not moved.
      setFailed(flowMoveNotMoved(refusedText(e, preview.to)));
    }
    setBusy(false);
  };
  if (view === 'idle') return <Button variant="ghost" size="fit" aria-label={flowMoveOfferName(p.newest, p.row.title)} onClick={open}>{flowMoveOfferWord(p.newest)}</Button>;
  if (view === 'loading') return <p className={`${SECTION_PURPOSE} basis-full`} role="status">{FLOW_MOVE_LOADING}</p>;
  if ('refused' in view) {
    return (
      <div className={`${STACK} basis-full`}>
        <p role="alert">{view.refused}</p>
        <Button variant="ghost" size="fit" aria-label={flowMoveCloseName(p.row.title)} onClick={closeRow}>{FLOW_MOVE_CLOSE}</Button>
      </div>
    );
  }
  const { preview } = view;
  return (
    <div className={`${STACK} basis-full`}>
      <p className={SECTION_PURPOSE}>{flowMoveCurrentWords(preview.current)}</p>
      <p className={SECTION_PURPOSE}>{flowMoveMappingWords(preview.mapping, preview.to)}</p>
      {preview.mapping.kind === 'pick' && (
        <label className={FIELD}>{FLOW_MOVE_PICK_LABEL}
          <Select value={picked} onChange={(ev) => setPicked(ev.target.value)}>
            <option value="" disabled>{FLOW_MOVE_PICK_NONE}</option>
            {preview.mapping.options.map((o) => <option key={o.blockId} value={o.blockId}>{o.title}</option>)}
          </Select>
        </label>
      )}
      {preview.changedPrompts.length === 0 ? <p className={SECTION_PURPOSE}>{FLOW_MOVE_NO_CHANGED}</p>
        : preview.changedPrompts.map((c) => (
          <div key={c.blockId} className={TITLED}>
            <span className="text-ink-primary">{c.title}</span>
            <span className={MONO_META}>{FLOW_MOVE_BEFORE}</span>
            <pre className="flow-prompt" aria-label={`${FLOW_MOVE_BEFORE}: ${c.title}`}>{c.before}</pre>
            <span className={MONO_META}>{FLOW_MOVE_AFTER}</span>
            <pre className="flow-prompt" aria-label={`${FLOW_MOVE_AFTER}: ${c.title}`}>{c.after}</pre>
          </div>
        ))}
      {preview.removedBlocks.length === 0 ? <p className={SECTION_PURPOSE}>{FLOW_MOVE_NO_REMOVED}</p>
        : <ul className={`${TITLED} m-0 p-0`}>{preview.removedBlocks.map((b) => <li key={b.blockId} className="list-none text-ink-primary">{b.title}</li>)}</ul>}
      {failed !== '' && <p role="alert">{failed}</p>}
      {needStep && <p className={SECTION_PURPOSE} role="status">{FLOW_MOVE_STEP_ECHO}</p>}
      {/* Review 6069 A-2, F1, A-1: Cancel, a finished move and a refused one release the page note only while this row still
          holds it (`releaseNote`); a note another act set in between is left alone. */}
      <div className={ACTIONS}>
        <Button size="fit" disabled={busy || (preview.mapping.kind === 'pick' && picked === '')} aria-label={flowMoveConfirmName(p.row.title)} onClick={() => { void confirm(preview); }}>{FLOW_MOVE_CONFIRM}</Button>
        <Button variant="ghost" size="fit" disabled={busy} aria-label={flowMoveCancelName(p.row.title)} onClick={() => { p.releaseNote(owner); closeRow(); }}>{FLOW_MOVE_CANCEL}</Button>
      </div>
    </div>
  );
}
