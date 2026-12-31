// The Kit page's install part (Kit W25 Task 8; ring L4, context C12): the operator names a source, watches the check, sees what the
// package brings, and installs it or declines. It decides nothing: every sentence and every "does this show" is `kitInstallWords.ts`
// (L1), the server decides the step-up, and nothing here edits a layer.
//
// THE STEP-UP IS THE SERVER'S. Install is sent through the card door like every Kit write: when the Confirm door asks for the step-up
// (a trusted source, a layer that names the package, a programme's flow that does, which this screen cannot see) the door answers
// `step-up-required`, the section's one `ConfirmItsYou` shows in this part, and the operator presses Install again.
//
// POLLING. The list is read on open and on a return to the page, and every 2 s while the newest install is being fetched or placed;
// at a final state the cadence is none. A write re-reads the list at once, whatever it answered.
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { KitCheckedPackage, KitInstallView } from '../../../shared/kitInstall';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { DoorLines, useCardDoor, type SectionCtx } from '../screens/settings/overlordCards';
import {
  EMPTY_FORM, INSTALL_WORDS as IW, SOURCE_CHOICES, TWG_CAPTURE_SOURCE, awaitsOperator, commitOf, detailLineOf, hookLineOf, installReadWords, installRefusalText, manifestNameLineOf, newestInstallOf,
  partRowsOf, startsLineOf, pollMsOf, refusalSentenceOf, showsTrustBox, sizeOf, sourceLineOf, sourceOfForm, trustLabelOf, unreadLineOf, updateLineOf,
  wrappedLineOf, type InstallForm, type SourceChoice,
} from './kitInstallWords';
import { KIT_WORDS as W, type KitRead } from './kitWords';

const CARD = 'install';
/** A label that wraps a radio or a checkbox: the whole line is the tap target (`.kit-install-choice` carries the floor). */
const CHOICE_LABEL = 'kit-note kit-install-choice';

/** One choice of a few, a radio each: this form's source, and the staging test's run. */
export function KitChoices<K extends string>({ label, name, choices, picked, onPick }: {
  readonly label: string; readonly name: string; readonly choices: readonly { readonly kind: K; readonly label: string }[]; readonly picked: K; readonly onPick: (k: K) => void;
}): ReactNode {
  return (
    <div className="kit-actions" role="radiogroup" aria-label={label}>
      {choices.map((c) => (
        <label key={c.kind} className={CHOICE_LABEL}>
          <input type="radio" name={name} checked={picked === c.kind} onChange={() => onPick(c.kind)} />
          {` ${c.label}`}
        </label>
      ))}
    </div>
  );
}

function PackageItem({ pkg, commit }: { readonly pkg: KitCheckedPackage; readonly commit: string }): ReactNode {
  const hook = hookLineOf(pkg);
  const starts = startsLineOf(pkg);
  const renamed = manifestNameLineOf(pkg);
  const unread = unreadLineOf(pkg);
  const wrapped = wrappedLineOf(pkg);
  return (
    <li className="kit-item" data-kit-install-package={pkg.name}>
      <div className="kit-item-head">
        <span className="kit-name">{pkg.name}</span>
        <span className="kit-note" data-kit-install-commit>{commitOf(commit)}</span>
        <span className="kit-note">{sizeOf(pkg.bytes)}</span>
      </div>
      {partRowsOf(pkg).map((r) => (
        <p key={r.key} className="kit-note" data-kit-install-list={r.key}>{`${r.label}: ${r.names.length === 0 ? IW.none : r.names.join(', ')}`}</p>
      ))}
      {hook !== null && <p className="kit-warning" data-kit-install-hook>{hook}</p>}
      {starts !== null && <p className="kit-warning" data-kit-install-starts>{starts}</p>}
      {renamed !== null && <p className="kit-note" data-kit-install-renamed>{renamed}</p>}
      {unread !== null && <p className="kit-warning" data-kit-install-unread>{unread}</p>}
      {wrapped !== null && <p className="kit-note" data-kit-install-wrapped>{wrapped}</p>}
    </li>
  );
}

/** `seeded` is the Kit page's own reading (`GET /api/kit`'s `seeded`); `false` says to apply the seed first and holds the Check
 *  button (the start door refuses `seed-first` too). Absent or null: not known yet, nothing is held here (D-9971). */
export function KitInstallPart({ ctx, seeded }: { readonly ctx: SectionCtx; readonly seeded?: boolean | null }): ReactNode {
  const [read, setRead] = useState<KitRead<KitInstallView[]> | null>(null);
  const [form, setForm] = useState<InstallForm>(EMPTY_FORM);
  const [noSource, setNoSource] = useState(false);
  // The trust box is kept for one install (and one revision of it): a new install never inherits a tick.
  const [trust, setTrust] = useState<{ readonly key: string; readonly on: boolean }>({ key: '', on: false });
  const door = useCardDoor(ctx, CARD, installRefusalText);
  // The last list that read, kept across a failed read: the install row stays and the cadence goes on; the failure is a note beside it.
  const [kept, setKept] = useState<readonly KitInstallView[] | null>(null);
  const newest = kept === null ? null : newestInstallOf(kept);
  const poll = usePoll({
    pollMs: pollMsOf(newest),
    request: (signal) => api.kitInstalls(signal),
    onOutcome: (o) => {
      const r: KitRead<KitInstallView[]> = o.ok ? (o.raw as KitRead<KitInstallView[]>) : { kind: 'no-answer' };
      setRead(r);
      if (r.kind === 'view') setKept(r.view);
    },
  });
  const reload = useRef(poll.reload);
  reload.current = poll.reload;
  const reread = async (): Promise<void> => { reload.current(); };

  const off = door.busy || ctx.held(CARD);
  const set = (patch: Partial<InstallForm>): void => { setForm((f) => ({ ...f, ...patch })); setNoSource(false); };
  const start = (): void => {
    const source = sourceOfForm(form);
    if (source === null) { setNoSource(true); return; }
    setNoSource(false);
    void door.run(() => api.startKitInstall(source), () => [], reread);
  };
  const capture = (): void => {
    setNoSource(false);
    void door.run(() => api.startKitInstall(TWG_CAPTURE_SOURCE), () => [], reread);
  };
  const trustKey = newest === null ? '' : `${newest.id}:${newest.revision}`;
  const trusting = newest !== null && showsTrustBox(newest) && trust.key === trustKey && trust.on;
  const confirm = (v: KitInstallView): void => {
    void door.run(() => api.confirmKitInstall(v.id, v.revision, trusting), () => [], reread);
  };
  const decline = (v: KitInstallView): void => {
    void door.run(() => api.declineKitInstall(v.id, v.revision), () => [], reread);
  };

  const readNote = read === null ? null : installReadWords(read);
  const refusal = newest === null ? null : refusalSentenceOf(newest);
  const detail = newest === null ? null : detailLineOf(newest);
  const sourceName = newest?.check?.source.name ?? '';
  const choice = (k: SourceChoice): void => set({ kind: k });
  return (
    <div className="kit-part" data-kit-install>
      <fieldset className="kit-install-form" disabled={off}>
        <legend className="kit-note">{IW.choiceLabel}</legend>
        <KitChoices label={IW.choiceLabel} name="kit-install-kind" choices={SOURCE_CHOICES} picked={form.kind} onPick={choice} />
        <label className="kit-note" htmlFor="kit-install-repo">{IW.repoField}</label>
        <input id="kit-install-repo" className="kit-paste-field" type="text" value={form.repo} onChange={(e) => set({ repo: e.target.value })} />
        {form.kind === 'repo' && (
          <>
            <label className="kit-note" htmlFor="kit-install-path">{IW.pathField}</label>
            <input id="kit-install-path" className="kit-paste-field" type="text" value={form.path} onChange={(e) => set({ path: e.target.value })} />
          </>
        )}
        {form.kind === 'marketplace-plugin' && (
          <>
            <label className="kit-note" htmlFor="kit-install-plugin">{IW.pluginField}</label>
            <input id="kit-install-plugin" className="kit-paste-field" type="text" value={form.plugin} onChange={(e) => set({ plugin: e.target.value })} />
          </>
        )}
        <label className="kit-note" htmlFor="kit-install-ref">{IW.refField}</label>
        <input id="kit-install-ref" className="kit-paste-field" type="text" value={form.ref} onChange={(e) => set({ ref: e.target.value })} />
        <div className="kit-actions">
          <Button variant="primary" size="fit" disabled={off || seeded === false} onClick={start}>{door.busy ? IW.checking : IW.check}</Button>
        </div>
      </fieldset>
      <div data-kit-install-capture>
        <p className="kit-note">{IW.twgCaptureNote}</p>
        <div className="kit-actions">
          <Button variant="ghost" size="fit" disabled={off || seeded === false} onClick={capture}>{door.busy ? IW.twgCapturing : IW.twgCapture}</Button>
        </div>
      </div>
      {seeded === false && <p className="kit-warning" role="status" data-kit-install-seedfirst>{IW.seedFirst}</p>}
      {noSource && <p className="kit-warning" role="status" data-kit-install-nosource>{IW.noSource}</p>}
      {read === null && kept === null ? <p className="kit-note" role="status">{W.loading}</p> : readNote !== null && <p className="kit-note" role="status" data-kit-unread="install">{readNote}</p>}
      {newest !== null && (
        <div className="kit-item" data-kit-install-row={newest.id} data-kit-install-state={newest.state}>
          <p className="kit-name">{sourceLineOf(newest.source)}</p>
          {newest.state === 'fetching' && <p className="kit-note" role="status" data-kit-install-fetching>{IW.fetching}</p>}
          {newest.state === 'placing' && <p className="kit-note" role="status" data-kit-install-placing>{IW.placing}</p>}
          {refusal !== null && <p className="kit-warning" role="alert" data-kit-install-refusal={newest.refusal ?? ''}>{refusal}</p>}
          {detail !== null && <p className="kit-note" data-kit-install-detail>{detail}</p>}
          {newest.state === 'stored' && <p className="kit-note" role="status" data-kit-install-stored>{IW.stored}</p>}
          {newest.state === 'declined' && <p className="kit-note" role="status" data-kit-install-declined>{IW.declined}</p>}
          {newest.check !== null && awaitsOperator(newest) && (
            <>
              <ul className="kit-list">{newest.check.packages.map((p) => <PackageItem key={p.name} pkg={p} commit={newest.check!.commit} />)}</ul>
              {newest.layered.map((n) => <p key={n} className="kit-warning" data-kit-install-update>{updateLineOf(n)}</p>)}
              {showsTrustBox(newest) && (
                <div data-kit-install-trust>
                  <p className="kit-warning">{IW.trustNotice}</p>
                  <label className={CHOICE_LABEL}>
                    <input
                      type="checkbox" checked={trusting} disabled={off}
                      onChange={(e) => setTrust({ key: trustKey, on: e.target.checked })}
                    />
                    {` ${trustLabelOf(sourceName)}`}
                  </label>
                </div>
              )}
            </>
          )}
          {awaitsOperator(newest) && (
            <div className="kit-actions">
              <Button variant="primary" size="fit" disabled={off} onClick={() => confirm(newest)}>{door.busy ? IW.installing : IW.install}</Button>
              <Button variant="ghost" size="fit" disabled={off} onClick={() => decline(newest)}>{IW.notNow}</Button>
            </div>
          )}
        </div>
      )}
      {ctx.confirmFor(CARD)}
      <DoorLines said={door.said} refusal={door.refusal} card={CARD} />
    </div>
  );
}
