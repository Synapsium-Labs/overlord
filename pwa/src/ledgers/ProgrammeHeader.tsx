// The programme screen's header (desktop polish wave 234; spec 2026-12-03 §2; plan section 3). Ring L4: it draws the name, the
// slug, a picker of every programme, four counter pills, Refresh, Pause, Resume or Reopen and End for its lifecycle, and it
// decides nothing: the counters are `programmeCounters`', the picker's rows `programmePickerRows`', the lifecycle's word and
// which door it offers `programmeLifecycleWords.ts`' (the one reader in the console). Today's head facts (the lamp word, the
// needs-you marker, the wave counts, the coordinator and its Resume) are the screen's `children`, drawn under the counters.
//
// PAUSE goes through the programme lifecycle's state door (`api.programmeState`), with the why it requires, asked on a small
// sheet; it works while sign-in is dark. REOPEN, on an ended programme, is the same door and sheet behind the account gate's
// step-up (`useStepUp`, as Ratify and Remove do), so a `step-up-required` refusal shows the step and the act is tapped again.
// Nothing is drawn for a row with no lifecycle (an older server). A refusal is said in the sheet in the state door's own
// sentences (`PROGRAMME_STATE_REFUSAL_TEXT`, review 4952 F3), never in the item doors' words and never as success.
//
// RESUME, on a paused programme, and START COORDINATOR, on a live one with none, are one act (`api.programmeStartCoordinator`):
// the server keeps or starts the coordinator, makes the programme active and briefs it, and the header opens that session.
//
// END goes through the same state door, behind the step-up, on a sheet of its own that asks the outcome (`END_CHOICES`: Done,
// Abandoned, or Abandoned over its open runs, which the server abandons first) and the why, and says plainly what the server
// does with open runs; it is offered where `endOffered` says, and a refusal (`programme-runs-open` among them) is said in the
// state door's own sentences, never as success.
//
// HAND OVER goes through the lifecycle's hand-over door (`api.programmeHandOver`), always behind the step-up, on a sheet that
// lists the live sessions and starts on the bound coordinator (`handOverChoices`); its refusals are `HAND_OVER_REFUSAL_TEXT`'s.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Icon, Popover, PopoverContent, PopoverTrigger, RadioFieldset, RoleBadge, Select, Sheet, TextInput, cn } from '@overlord/ui';
import type { FleetSession } from '../../../shared/api';
import type { CoordinatorLine, ProgrammeLifecycle } from '../../../shared/programmeLifecycle';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../accounts/useStepUp';
import { inAppClick } from '../fleet/settingsText';
import { ApiError, api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { apiErrorText, refusalText } from '../lib/refusalWords';
import { navigate } from '../lib/router';
import { ALL_PROGRAMMES_PATH, programmePath, projectPath, sessionPath } from '../lib/routes';
import {
  COORDINATOR_START_TEXT, coordinatorStartOffer, coordinatorStartRefusalText, END_CHOICES, END_TEXT, HAND_OVER_TEXT, PROGRAMME_STATE_REFUSAL_TEXT, edgeStepsUp, endBody, endOffered, handOverChoices, handOverOffered,
  handOverRefusalText, lifecycleOffer, lifecycleWord, type EndChoice, type LifecycleOfferEdge, type ProgrammeStateBody,
} from '../screens/programmeLifecycleWords';
import type { Counter, CounterTab, PickerModel, PickerRow } from './programmeHeadWords';

export const HEADER_TEXT = {
  picker: 'Switch programme',
  allProgrammes: 'All programmes',
  unassigned: 'Unassigned',
  ended: (n: number) => `Ended (${n})`,
  stalled: 'stalled',
  refresh: 'Refresh',
  pause: 'Pause',
  reopen: 'Reopen',
  pauseTitle: (title: string) => `Pause ${title}?`,
  reopenTitle: (title: string) => `Reopen ${title}?`,
  pauseConsequence: 'No new wave is dispatched while it is paused. Runs already going keep going.',
  reopenConsequence: 'It runs again, with no coordinator until you start one or hand it over. Runs its end abandoned stay abandoned.',
  why: 'Why',
  whyHint: 'One line, kept with the change.',
  cancel: 'Cancel',
  reopenStepUpSubject: 'reopening a programme',
} as const;

/** The one-edge door's words, per edge it can offer. */
const EDGE_WORDS: Readonly<Record<LifecycleOfferEdge, {
  label: string; title: (t: string) => string; consequence: string; stepUpSubject: string | null; variant: 'primary' | 'danger';
}>> = {
  pause: { label: HEADER_TEXT.pause, title: HEADER_TEXT.pauseTitle, consequence: HEADER_TEXT.pauseConsequence, stepUpSubject: null, variant: 'danger' },
  reopen: { label: HEADER_TEXT.reopen, title: HEADER_TEXT.reopenTitle, consequence: HEADER_TEXT.reopenConsequence,
    stepUpSubject: HEADER_TEXT.reopenStepUpSubject, variant: 'primary' },
};

/** A confirmation sheet's two buttons, Cancel then the act: the header's Pause and Resume and the Runs & claims tab's Break share
 *  them (wave 235), so the screen's confirmations look and order alike. */
export function SheetActions({ onCancel, act, variant, disabled }: {
  onCancel: () => void; act: string; variant: 'primary' | 'danger'; disabled: boolean;
}): ReactNode {
  return (
    <div className="ph-actions">
      <Button variant="ghost" size="fit" onClick={onCancel}>{HEADER_TEXT.cancel}</Button>
      <Button type="submit" size="fit" variant={variant} disabled={disabled}>{act}</Button>
    </div>
  );
}

/** A programme's state edge through the lifecycle door; a test passes its own. */
export type ProgrammeStateCall = (slug: string, body: ProgrammeStateBody) => Promise<unknown>;
const callState: ProgrammeStateCall = (slug, body) => api.programmeState(slug, body);
const NO_STEP_UP_DEPS: StepUpDeps = {};
const NO_SESSIONS: readonly never[] = [];
const ASSUME_FRESH = Infinity;

/** One programme's row in the picker: its title, slug, state word, waiting count and stalled mark. */
function PickerLink({ r, onPick }: { r: PickerRow; onPick: () => void }): ReactNode {
  const href = programmePath(r.slug);
  return (
    <li className="ph-picker-row" data-current={r.current ? 'true' : undefined}>
      {/* A link that stands alone is a control: `buttonVariants` on an anchor (`GHOST_ANCHOR`), never a bare TextLink. */}
      <a href={href} aria-current={r.current ? 'page' : undefined} className={cn(GHOST_ANCHOR, 'ph-picker-link')}
        onClick={(ev) => { onPick(); inAppClick(href)(ev); }}>
        <span className="ph-picker-title">{r.title}</span>
        <span className="ph-picker-slug">{r.slug}</span>
        {r.state !== null && <span className="ph-picker-state">{r.state}</span>}
        {r.waiting !== undefined && r.waiting !== null && r.waiting > 0 && <span className="ph-picker-waiting">{`⚑${r.waiting}`}</span>}
        {r.stalled === true && <span className="ph-picker-stalled">{HEADER_TEXT.stalled}</span>}
      </a>
    </li>
  );
}

/** The picker (programme console C1; design §5.2): the current programme's title as the trigger; inside, "All programmes" first,
 *  then every programme that has not ended grouped by project, then the ended ones folded. Its model is `programmePicker`'s. */
function Picker({ model }: { model: PickerModel }): ReactNode {
  const [open, setOpen] = useState(false);
  const close = (): void => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="fit" className="ph-picker" aria-label={HEADER_TEXT.picker}>
          <span aria-hidden="true">▾</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="ph-picker-list" aria-label={HEADER_TEXT.picker}>
        <a href={ALL_PROGRAMMES_PATH} className={cn(GHOST_ANCHOR, 'ph-picker-link ph-picker-all')}
          onClick={(ev) => { close(); inAppClick(ALL_PROGRAMMES_PATH)(ev); }}>{HEADER_TEXT.allProgrammes}</a>
        {model.groups.map((g) => (
          <section key={g.key} className="ph-picker-group" data-group={g.key}>
            {model.groups.length > 1 || g.label !== null ? <h3 className="ph-picker-group-head">{g.label ?? HEADER_TEXT.unassigned}</h3> : null}
            <ul className="ph-picker-rows">{g.rows.map((r) => <PickerLink key={r.slug} r={r} onPick={close} />)}</ul>
          </section>
        ))}
        {model.ended.length > 0 && (
          <details className="ph-picker-ended">
            <summary>{HEADER_TEXT.ended(model.ended.length)}</summary>
            <ul className="ph-picker-rows">{model.ended.map((r) => <PickerLink key={r.slug} r={r} onPick={close} />)}</ul>
          </details>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The header's button that opens one door's sheet: Pause, Resume or Hand over, named for the programme it acts on. */
function DoorButton({ edge, label, title, onOpen }: { edge: string; label: string; title: string; onOpen: () => void }): ReactNode {
  return (
    <Button variant="ghost" size="fit" className="ph-door" data-edge={edge} aria-label={`${label} programme ${title}`}
      onClick={onOpen}>{label}</Button>
  );
}

/** A door that asks only a why: its button, its sheet, and the step-up when the act takes one. `act` rejects with the door's
 *  `ApiError`; `refused` words it. A `step-up-required` refusal shows the step, and the act is tapped again. */
function WhyDoor({ edge, label, name, heading, consequence, stepUpSubject, variant, busyText, act, refused, onDone, stepUpDeps }: {
  edge: string; label: string; name: string; heading: string; consequence: string; stepUpSubject: string | null; variant: 'primary' | 'danger';
  busyText?: string; act: (why: string) => Promise<void>; refused: (err: unknown) => string | null; onDone: () => void; stepUpDeps: StepUpDeps;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const mounted = useRef(true);
  const whyId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const submit = async (): Promise<void> => {
    const text = why.trim();
    if (text === '') return;
    setBusy(true);
    setRefusal(null);
    try {
      // Every refusal but `step-up-required` throws (runAct rethrows it), so reaching the lines below means the door took it.
      if (stepUpSubject !== null) {
        const outcome = await stepUp.runAct(() => act(text));
        if (outcome === 'step-up') return;
      } else {
        await act(text);
      }
      if (!mounted.current) return;
      setAsking(false);
      setWhy('');
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal(refused(err) ?? apiErrorText(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
      <DoorButton edge={edge} label={label} title={name} onOpen={() => { setRefusal(null); setAsking(true); }} />
      <Sheet open={asking} onClose={() => setAsking(false)} title={heading}>
        <form className="ph-sheet" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <p className="ph-consequence">{consequence}</p>
          <label htmlFor={whyId} className="ph-why-label">{HEADER_TEXT.why}</label>
          <TextInput id={whyId} value={why} onChange={(ev) => setWhy(ev.target.value)} placeholder={HEADER_TEXT.whyHint} required />
          {stepUpSubject !== null && <ConfirmItsYou stepUp={stepUp} subject={stepUpSubject} />}
          {busy && busyText !== undefined && <p className="ph-consequence" role="status">{busyText}</p>}
          {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
          <SheetActions onCancel={() => setAsking(false)} act={label} variant={variant} disabled={busy || why.trim() === ''} />
        </form>
      </Sheet>
    </>
  );
}

/** The lifecycle door: Pause or Reopen as the row offers, through the state door. */
function LifecycleDoor({ slug, title, lifecycle, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; onChanged: () => void; call: ProgrammeStateCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const edge = lifecycleOffer(lifecycle);
  if (edge === null) return null;
  const words = EDGE_WORDS[edge];
  return (
    <WhyDoor key={edge} edge={edge} label={words.label} name={title} heading={words.title(title)} consequence={words.consequence}
      stepUpSubject={edgeStepsUp(edge) ? words.stepUpSubject : null} variant={words.variant} act={async (why) => { await call(slug, { edge, why }); }}
      refused={(err) => refusalText(err, PROGRAMME_STATE_REFUSAL_TEXT)} onDone={onChanged} stepUpDeps={stepUpDeps} />
  );
}

/** Resume and Start coordinator: one act, two names (`coordinatorStartOffer`). The session it answers is opened, unless the
 *  operator has left this page meanwhile. */
export type CoordinatorStartCall = (slug: string, why: string) => Promise<{ readonly session: string }>;
const callCoordinatorStart: CoordinatorStartCall = (slug, why) => api.programmeStartCoordinator(slug, why);
function CoordinatorStartDoor({ slug, title, lifecycle, line, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; line: CoordinatorLine | null; onChanged: () => void;
  call: CoordinatorStartCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const session = useRef<string | null>(null);
  const offer = coordinatorStartOffer(lifecycle, line);
  if (offer === null) return null;
  const words = COORDINATOR_START_TEXT[offer];
  return (
    <WhyDoor edge={offer === 'resume' ? 'resume' : 'start-coordinator'} label={words.label} name={title} heading={words.title(title)}
      consequence={COORDINATOR_START_TEXT.consequence} stepUpSubject={words.stepUpSubject} variant="primary" busyText={COORDINATOR_START_TEXT.busy}
      act={async (why) => { session.current = (await call(slug, why)).session; }}
      refused={(err) => (err instanceof ApiError ? coordinatorStartRefusalText(err.body) : null)}
      onDone={() => { onChanged(); if (session.current !== null) navigate(sessionPath(session.current)); }} stepUpDeps={stepUpDeps} />
  );
}

/** The End door: a sheet asking the outcome (`END_CHOICES`, starting on none) and the why, always through the step-up; the body
 *  is `endBody`'s, and a refusal is said in the state door's own sentences. */
function EndDoor({ slug, title, lifecycle, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; onChanged: () => void; call: ProgrammeStateCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const [choice, setChoice] = useState<EndChoice | null>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const mounted = useRef(true);
  const nameId = useId();
  const whyId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!endOffered(lifecycle)) return null;
  const submit = async (): Promise<void> => {
    const text = why.trim();
    if (text === '' || choice === null) return;
    setBusy(true);
    setRefusal(null);
    try {
      // The door always asks the step; a `step-up-required` refusal shows it, and every other refusal throws.
      const outcome = await stepUp.runAct(async () => { await call(slug, endBody(choice, text)); });
      if (outcome === 'step-up') return;
      if (!mounted.current) return;
      setAsking(false);
      setWhy('');
      setChoice(null);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal(refusalText(err, PROGRAMME_STATE_REFUSAL_TEXT) ?? apiErrorText(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
      <DoorButton edge="end" label={END_TEXT.button} title={title} onOpen={() => { setRefusal(null); setChoice(null); setAsking(true); }} />
      <Sheet open={asking} onClose={() => setAsking(false)} title={END_TEXT.title(title)}>
        <form className="ph-sheet" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <p className="ph-consequence">{END_TEXT.consequence}</p>
          <RadioFieldset legend={END_TEXT.outcome} name={nameId} value={choice} onPick={setChoice}
            options={END_CHOICES.map((c) => ({ value: c, label: END_TEXT.choices[c] }))} />
          <label htmlFor={whyId} className="ph-why-label">{HEADER_TEXT.why}</label>
          <TextInput id={whyId} value={why} onChange={(ev) => setWhy(ev.target.value)} placeholder={HEADER_TEXT.whyHint} required />
          <ConfirmItsYou stepUp={stepUp} subject={END_TEXT.stepUpSubject} />
          {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
          <SheetActions onCancel={() => setAsking(false)} act={END_TEXT.button} variant="danger"
            disabled={busy || choice === null || why.trim() === ''} />
        </form>
      </Sheet>
    </>
  );
}

/** A programme's hand-over through the lifecycle door; a test passes its own. */
export type ProgrammeHandOverCall = (slug: string, body: { session: string; why: string }) => Promise<unknown>;
const callHandOver: ProgrammeHandOverCall = (slug, body) => api.programmeHandOver(slug, body);
type HandOverSession = Pick<FleetSession, 'id' | 'bucket'> & Partial<Pick<FleetSession, 'presence' | 'project'>>;

/** The hand-over door (D-9495): a sheet listing the sessions `handOverChoices` gives, starting on
 *  the bound coordinator, with the why the door requires, always through the account gate's step-up. */
function HandOverDoor({ slug, title, lifecycle, coordinator, sessions, project, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; coordinator: string | null; sessions: readonly HandOverSession[];
  project: string | null;
  onChanged: () => void; call: ProgrammeHandOverCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const [heir, setHeir] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const mounted = useRef(true);
  const toId = useId();
  const whyId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!handOverOffered(lifecycle)) return null;
  const choices = handOverChoices(sessions, coordinator, project);
  const open = (): void => { setRefusal(null); setHeir(choices.initial ?? ''); setAsking(true); };
  const submit = async (): Promise<void> => {
    const text = why.trim();
    if (text === '' || heir === '') return;
    setBusy(true);
    setRefusal(null);
    try {
      // The door always asks the step; a `step-up-required` refusal shows it, and every other refusal throws.
      const outcome = await stepUp.runAct(async () => { await call(slug, { session: heir, why: text }); });
      if (outcome === 'step-up') return;
      if (!mounted.current) return;
      setAsking(false);
      setWhy('');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal((err instanceof ApiError ? handOverRefusalText(err.body) : null) ?? apiErrorText(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
      <DoorButton edge="hand-over" label={HAND_OVER_TEXT.button} title={title} onOpen={open} />
      <Sheet open={asking} onClose={() => setAsking(false)} title={HAND_OVER_TEXT.title(title)}>
        <form className="ph-sheet" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <p className="ph-consequence">{HAND_OVER_TEXT.consequence}</p>
          <label htmlFor={toId} className="ph-why-label">{HAND_OVER_TEXT.to}</label>
          <Select id={toId} value={heir} onChange={(ev) => setHeir(ev.target.value)} required>
            <option value="" disabled>{HAND_OVER_TEXT.none}</option>
            {choices.ids.map((id) => <option key={id} value={id}>{id}</option>)}
          </Select>
          <label htmlFor={whyId} className="ph-why-label">{HEADER_TEXT.why}</label>
          <TextInput id={whyId} value={why} onChange={(ev) => setWhy(ev.target.value)} placeholder={HEADER_TEXT.whyHint} required />
          <ConfirmItsYou stepUp={stepUp} subject={HAND_OVER_TEXT.stepUpSubject} />
          {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
          <SheetActions onCancel={() => setAsking(false)} act={HAND_OVER_TEXT.button} variant="primary"
            disabled={busy || heir === '' || why.trim() === ''} />
        </form>
      </Sheet>
    </>
  );
}

export function ProgrammeHeader({ parent, slug, title, hue, counters, picker, lifecycle, onOpenTab, onRefresh, onChanged, back, children,
  coordinator = null, coordinatorLine = null, sessions = NO_SESSIONS, project = null, call = callState, handOver = callHandOver,
  startCoordinator = callCoordinatorStart, stepUpDeps = NO_STEP_UP_DEPS }: {
  parent?: { id: number; name: string } | null | undefined;
  slug: string; title: string; hue: string;
  counters: readonly Counter[];
  picker: PickerModel;
  /** The programme row's lifecycle, or null when the row carries none (no door is drawn). */
  lifecycle: ProgrammeLifecycle | null;
  onOpenTab: (tab: CounterTab) => void;
  onRefresh: () => void;
  /** After a lifecycle change went through: the screen re-reads what it changed. */
  onChanged: () => void;
  /** The way back, drawn first. */
  back: ReactNode;
  /** Today's head facts, under the counters. */
  children?: ReactNode;
  /** The session the programme is bound to (`boundCoordinatorOf`), which the Hand over sheet starts on; null names none. */
  coordinator?: string | null;
  /** The row's coordinator line, which offers Start coordinator when it reads `no-coordinator`; null when the row carries none. */
  coordinatorLine?: CoordinatorLine | null;
  /** The fleet's sessions, which the Hand over sheet lists (`handOverChoices` keeps the ones not dead and not archived). */
  sessions?: readonly HandOverSession[];
  /** The programme's project, when its runs name one: the Hand over sheet lists only that project's sessions. */
  project?: string | null;
  call?: ProgrammeStateCall;
  handOver?: ProgrammeHandOverCall;
  startCoordinator?: CoordinatorStartCall;
  stepUpDeps?: StepUpDeps;
}): ReactNode {
  return (
    <header className="pv-head ph-head" data-hue={hue}>
      <div className="ph-context">
        {back}
        {parent && <a className={GHOST_ANCHOR} href={projectPath(parent.id)} onClick={inAppClick(projectPath(parent.id))}>{parent.name}</a>}
        {parent === null && <span>{HEADER_TEXT.unassigned}</span>}
        <span className="ph-slug">{slug}</span>
        {lifecycle !== null && <span className="ph-state" data-lifecycle={lifecycle}>{lifecycleWord(lifecycle)}</span>}
      </div>
      <div className="pv-name ph-name">
        <RoleBadge icon="workflow" label="Programme" title="Programme" className="pv-ico" />
        <h1 className="pv-title">{title}</h1>
        <Picker model={picker} />
      </div>
      <div className="ph-bar">
        <ul className="ph-counters" aria-label="Counts">
          {counters.map((c) => (
            <li key={c.key}>
              <Button variant="ghost" size="fit" className="ph-counter" data-counter={c.key} data-tone={c.tone}
                title={c.title ?? undefined} onClick={() => onOpenTab(c.tab)}>
                <span className="ph-counter-label">{c.label}</span>
                <span className="ph-counter-value">{c.value}</span>
              </Button>
            </li>
          ))}
        </ul>
        <div className="ph-acts">
          <Button variant="ghost" size="fit" className="ph-refresh" onClick={onRefresh} aria-label={HEADER_TEXT.refresh} title={HEADER_TEXT.refresh}>
            <Icon name="refresh-cw" />
          </Button>
          <LifecycleDoor slug={slug} title={title} lifecycle={lifecycle} onChanged={onChanged} call={call} stepUpDeps={stepUpDeps} />
          <CoordinatorStartDoor slug={slug} title={title} lifecycle={lifecycle} line={coordinatorLine} onChanged={onChanged}
            call={startCoordinator} stepUpDeps={stepUpDeps} />
          <EndDoor slug={slug} title={title} lifecycle={lifecycle} onChanged={onChanged} call={call} stepUpDeps={stepUpDeps} />
          <HandOverDoor slug={slug} title={title} lifecycle={lifecycle} coordinator={coordinator} sessions={sessions} project={project}
            onChanged={onChanged} call={handOver} stepUpDeps={stepUpDeps} />
        </div>
      </div>
      {children}
    </header>
  );
}
