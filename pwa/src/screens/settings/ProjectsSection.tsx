// Settings › Projects (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`; design
// `2026-12-15-programme-console-design.md` §5.1): the operator's projects, each with its repositories and programmes. Create,
// rename, merge (with whose pool and Linear team the result keeps), add or remove a repository from the box's repositories,
// make a project of a repository in none, and assign a programme in none. Projects P2: each project's Pool from and Linear team
// from, one of its repositories or none, which placement and its programmes' tracker reads follow.
// Programme console C7: each project's tracker (Linear, Jira, Keryx or none, with Jira's and Keryx's base address and project key),
// what a ticket's name opens.
//
// Ring L4: it draws and calls. What it offers and every sentence are `projectsWords.ts`'s; the box's repositories are the
// section's one `GET /api/projects` read (`useProjectList`). Every write re-reads the list on its answer, so the screen shows
// what the server holds, never what the tap hoped.
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BareRow, Button, Icon, QC_ACTIONS, Section, Select, Sheet, TextInput } from '@overlord/ui';
import { isKeyedTracker, type ProductMergeKeep, type ProductsAnswer, type ProductTracker, type ProductWire } from '../../../../shared/products';
import { ResultLine, SETTINGS_CARDS, useResultLine } from '../../fleet/settingsText';
import { api } from '../../lib/api';
import { onAuthRegained } from '../../lib/auth';
import { CardField } from './overlordCards';
import {
  MERGE_KEEP_CHOICES, PROJECTS_TEXT as W, TRACKER_CHOICES, mergeTargets, nameToSend, productLine, productsOf, projectsRefusal,
  repositoriesInNoProject, repositoriesToAdd, sourceOptions, sourceToSend, trackerDraftOf, trackerLinkToSend, type TrackerDraft,
} from './projectsWords';
import { refreshProjectsIndex } from '../../stores/projects';
import { useProjectList } from './useProjectList';

/** The doors the section calls, which a test replaces. */
export type ProjectsApi = Pick<typeof api,
  'products' | 'createProduct' | 'renameProduct' | 'setProductRepository' | 'mergeProduct' | 'deleteProduct' | 'assignProgrammeProduct' | 'setProductSources'>;

type Slot = { readonly s: 'loading' } | { readonly s: 'ok'; readonly answer: ProductsAnswer } | { readonly s: 'failed' };

const CARD = SETTINGS_CARDS.projects.list;

export function ProjectsSection({ productsApi = api, boxRepositories }: {
  productsApi?: ProjectsApi;
  /** The box's repositories, for a test; absent, the section reads them (`useProjectList`). */
  boxRepositories?: readonly string[];
}): ReactNode {
  const list = useProjectList();
  const box = boxRepositories ?? (list.read.kind === 'read' ? list.read.rows.map((r) => r.name) : []);
  const [slot, setSlot] = useState<Slot>({ s: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const result = useResultLine();

  useEffect(() => {
    let live = true;
    productsApi.products().then(
      (body) => { if (live) { const answer = productsOf(body); setSlot(answer === null ? { s: 'failed' } : { s: 'ok', answer }); } },
      () => { if (live) setSlot({ s: 'failed' }); },
    );
    return () => { live = false; };
  }, [productsApi, nonce]);
  const reread = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => onAuthRegained(reread), [reread]);

  /** One write: busy while it runs, its answer's sentence or its refusal on the line, and the list read again either way. */
  const act = (call: () => Promise<unknown>, said: (answer: unknown) => string): void => {
    if (busy) return;
    setBusy(true);
    result.clear();
    call().then((a) => result.say(said(a)), (err) => result.say(projectsRefusal(err), 'refusal'))
      .finally(() => { setBusy(false); reread(); void refreshProjectsIndex(); });
  };

  let body: ReactNode;
  if (slot.s === 'loading') body = <p className="settings-note" data-projects="loading">{W.reading}</p>;
  else if (slot.s === 'failed') {
    body = (
      <>
        <p className="settings-note" data-projects="failed">{W.readFailed}</p>
        <Button variant="ghost" size="fit" onClick={() => { setSlot({ s: 'loading' }); reread(); }}>{W.retry}</Button>
      </>
    );
  } else {
    const { products, unassigned } = slot.answer;
    const loose = repositoriesInNoProject(box, products);
    const name = nameToSend(newName);
    body = (
      <>
        <p className="settings-note">Programmes track their home repository and dispatched work automatically. Add extra repositories here for placement.</p>
        <div className="ovs-fields">
          <CardField label={W.newName}>
            <TextInput value={newName} disabled={busy} data-settings-input="project-new-name" onChange={(e) => setNewName(e.currentTarget.value)} />
          </CardField>
        </div>
        <Button
          variant="primary" size="fit" data-settings-control="project-create" disabled={busy || name === null}
          onClick={() => act(() => productsApi.createProduct(name!), () => { setNewName(''); return W.created(name!); })}
        >
          {W.create}
        </Button>
        {products.length === 0
          ? <p className="settings-note" data-projects="empty">{W.empty}</p>
          : (
            <ul className="linear-list" data-projects="list">
              {products.map((p) => (
                <ProductRow key={p.id} product={p} products={products} box={box} busy={busy} act={act} productsApi={productsApi} />
              ))}
            </ul>
          )}
        {loose.length > 0 && (
          <>
            <h4 data-projects="loose-head">{W.inNoProject}</h4>
            <ul className="linear-list" data-projects="loose">
              {loose.map((r) => (
                <li key={r} data-repository={r}>
                  <strong>{r}</strong>{' '}
                  <Button variant="ghost" size="fit" disabled={busy} data-settings-control="project-make"
                    onClick={() => act(() => productsApi.createProduct(r, [r]), () => W.created(r))}>
                    {W.makeProject}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {unassigned.length > 0 && (
          <>
            <h4 data-projects="unassigned-head">{W.unassigned}</h4>
            <ul className="linear-list" data-projects="unassigned">
              {unassigned.map((g) => (
                <AssignRow key={g.slug} slug={g.slug} title={g.title} products={products} busy={busy} act={act} productsApi={productsApi} />
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <Section level={3} scope={CARD.scope} title={CARD.title} purpose={CARD.purpose} data-settings-card="projects">
      {body}
      <ResultLine line={result.line} />
    </Section>
  );
}

type Act = (call: () => Promise<unknown>, said: (answer: unknown) => string) => void;

function ProductRow({ product: p, products, box, busy, act, productsApi }: {
  product: ProductWire; products: readonly ProductWire[]; box: readonly string[]; busy: boolean; act: Act; productsApi: ProjectsApi;
}): ReactNode {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [merging, setMerging] = useState(false);
  const [into, setInto] = useState('');
  const [pool, setPool] = useState<ProductMergeKeep>('target');
  const [tracker, setTracker] = useState<ProductMergeKeep>('target');
  const addable = repositoriesToAdd(box, p);
  const targets = mergeTargets(products, p.id);
  const renameTo = renaming === null ? null : nameToSend(renaming);
  const target = targets.find((t) => String(t.id) === into) ?? null;
  return (
    <li data-product={p.id}>
      <BareRow className="project-settings-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
        <span>
          <strong data-product-name>{p.name}</strong>
          <span className="settings-note block" data-product-line>{productLine(p)}</span>
        </span>
      </BareRow>
      <div hidden={!expanded}>
        <div className="project-settings-body">
          {renaming === null
            ? <Button variant="ghost" size="fit" disabled={busy} data-settings-control="project-rename" onClick={() => setRenaming(p.name)}>{W.rename}</Button>
            : (
              <div className="ovs-fields">
                <CardField label={W.renameLabel}>
                  <TextInput value={renaming} disabled={busy} data-settings-input="project-rename" onChange={(e) => setRenaming(e.currentTarget.value)} />
                </CardField>
                <Button variant="primary" size="fit" disabled={busy || renameTo === null} data-settings-control="project-rename-save"
                  onClick={() => act(() => productsApi.renameProduct(p.id, renameTo!), () => { setRenaming(null); return W.saved; })}>
                  {W.save}
                </Button>
                <Button variant="ghost" size="fit" disabled={busy} onClick={() => setRenaming(null)}>{W.cancel}</Button>
              </div>
            )}
          <p className="settings-note">{W.repositories}</p>
          {p.repositories.length === 0
            ? <p className="settings-note" data-product-repositories="none">{W.noRepositories}</p>
            : (
              <ul data-product-repositories>
                {p.repositories.map((r) => (
                  <li key={r} data-repository={r}>
                    {r}{' '}
                    {p.trackedRepositories?.includes(r) ? <span className="settings-note">In use by programme</span> : <Button variant="ghost" size="fit" disabled={busy} data-settings-control="project-repository-remove"
                      onClick={() => act(() => productsApi.setProductRepository(p.id, r, false), () => W.saved)}>
                      {W.remove}
                    </Button>}
                  </li>
                ))}
              </ul>
            )}
          {addable.length > 0 && (
            <PickAndAct
              label={W.addRepository} placeholder={W.chooseRepository} options={addable.map((r) => ({ value: r, label: r }))}
              value={adding} onPick={setAdding} busy={busy} input="project-repository-add" control="project-repository-add" act={W.add}
              onAct={() => act(() => productsApi.setProductRepository(p.id, adding, true), () => { setAdding(''); return W.saved; })}
            />
          )}
          {p.repositories.length > 0 && (
            <div className="ovs-fields" data-product-sources>
              <p className="settings-note">{W.sourcesWhy}</p>
              <CardField label={W.poolFrom}>
                <Select value={p.poolOf ?? ''} disabled={busy} data-settings-input="project-pool-from"
                  onChange={(e) => { const v = sourceToSend(e.currentTarget.value); act(() => productsApi.setProductSources(p.id, { pool: v }), () => W.saved); }}>
                  {sourceOptions(p).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </CardField>
              <CardField label={W.trackerFrom}>
                <Select value={p.trackerOf ?? ''} disabled={busy} data-settings-input="project-tracker-from"
                  onChange={(e) => { const v = sourceToSend(e.currentTarget.value); act(() => productsApi.setProductSources(p.id, { tracker: v }), () => W.saved); }}>
                  {sourceOptions(p).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </CardField>
            </div>
          )}
          <TrackerCard product={p} busy={busy} act={act} productsApi={productsApi} />
          {p.programmes.length > 0 && (
            <p className="settings-note" data-product-programmes>{`${W.programmes}: ${p.programmes.map((g) => g.slug).join(', ')}`}</p>
          )}
          <div className="project-settings-actions">
            {targets.length > 0 && (
              <Button variant="ghost" size="fit" disabled={busy} data-settings-control="project-merge" onClick={() => setMerging(true)}>{W.merge}</Button>
            )}
            <Button variant="ghost" size="fit" className="text-status-dead-text" disabled={busy}
              data-settings-control="project-delete" onClick={() => setDeleting(true)}>Delete project</Button>
          </div>
        </div>
      </div>
      {deleting && (
        <Sheet open title={`Delete ${p.name}?`} onClose={() => { if (!busy) setDeleting(false); }}
          footer={<div className={QC_ACTIONS}>
            <Button variant="ghost" disabled={busy} onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="danger" disabled={busy || p.counts.openRuns > 0} data-settings-control="project-delete-confirm"
              onClick={() => {
                setDeleting(false);
                act(() => productsApi.deleteProduct(p.id, p.name), () => `${p.name} deleted.`);
              }}>Delete project</Button>
          </div>}>
          <p>This permanently removes the project and its settings. Programmes become unassigned. Repositories, files, sessions and run history are kept.</p>
          <p className="settings-note">{productLine(p)}</p>
          {p.counts.openRuns > 0 && <p role="alert">Close open runs before deleting this project.</p>}
        </Sheet>
      )}
      {merging && (
        <Sheet
          open
          onClose={busy ? () => {} : () => setMerging(false)}
          title={W.mergeTitle(p.name)}
          footer={(
            <div className={QC_ACTIONS}>
              <Button variant="danger" disabled={busy || target === null} data-settings-control="project-merge-confirm"
                onClick={() => act(() => productsApi.mergeProduct(p.id, { into: target!.id, pool, tracker }),
                  () => { setMerging(false); return W.merged(target!.name); })}>
                {W.mergeConfirm}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setMerging(false)}>{W.cancel}</Button>
            </div>
          )}
        >
          <p className="settings-note">{W.mergeWhy(p.name)}</p>
          <div className="ovs-fields">
            <CardField label={W.mergeInto}>
              <Select value={into} disabled={busy} data-settings-input="project-merge-into" onChange={(e) => setInto(e.currentTarget.value)}>
                <option value="" disabled>{W.chooseTarget}</option>
                {targets.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
              </Select>
            </CardField>
            <CardField label={W.keepPool}>
              <Select value={pool} disabled={busy} data-settings-input="project-merge-pool" onChange={(e) => setPool(e.currentTarget.value as ProductMergeKeep)}>
                {MERGE_KEEP_CHOICES.map((c) => <option key={c.keep} value={c.keep}>{c.label}</option>)}
              </Select>
            </CardField>
            <CardField label={W.keepTracker}>
              <Select value={tracker} disabled={busy} data-settings-input="project-merge-tracker" onChange={(e) => setTracker(e.currentTarget.value as ProductMergeKeep)}>
                {MERGE_KEEP_CHOICES.map((c) => <option key={c.keep} value={c.keep}>{c.label}</option>)}
              </Select>
            </CardField>
          </div>
        </Sheet>
      )}
    </li>
  );
}

/** A project's tracker (programme console C7): Linear, Jira, Keryx or none, and for Jira and Keryx the base address and the project
 *  key. Saved as one write through the sources door; the list read again shows what the server kept. */
function TrackerCard({ product: p, busy, act, productsApi }: {
  product: ProductWire; busy: boolean; act: Act; productsApi: ProjectsApi;
}): ReactNode {
  const [draft, setDraft] = useState<TrackerDraft>(() => trackerDraftOf(p));
  const body = trackerLinkToSend(draft);
  const keyed = isKeyedTracker(draft.kind);
  return (
    <div className="ovs-fields" data-product-tracker>
      <p className="settings-note">{W.trackerWhy}</p>
      <CardField label={W.tracker}>
        <Select value={draft.kind} disabled={busy} data-settings-input="project-tracker-kind"
          onChange={(e) => { const kind = e.currentTarget.value as ProductTracker; setDraft((d) => ({ ...d, kind })); }}>
          {TRACKER_CHOICES.map((c) => <option key={c.kind} value={c.kind}>{c.label}</option>)}
        </Select>
      </CardField>
      {keyed && (
        <>
          <CardField label={W.trackerBase}>
            <TextInput value={draft.base} disabled={busy} data-settings-input="project-tracker-base"
              onChange={(e) => { const base = e.currentTarget.value; setDraft((d) => ({ ...d, base })); }} />
          </CardField>
          <CardField label={W.trackerProjectKey}>
            <TextInput value={draft.projectKey} disabled={busy} data-settings-input="project-tracker-key"
              onChange={(e) => { const projectKey = e.currentTarget.value; setDraft((d) => ({ ...d, projectKey })); }} />
          </CardField>
          {body === null && <p className="settings-note" data-product-tracker-needs>{W.trackerKeyedNeeds}</p>}
        </>
      )}
      <Button variant="ghost" size="fit" disabled={busy || body === null} data-settings-control="project-tracker-save"
        onClick={() => act(() => productsApi.setProductSources(p.id, { trackerLink: body! }), () => W.saved)}>
        {W.trackerSave}
      </Button>
    </div>
  );
}

function AssignRow({ slug, title, products, busy, act, productsApi }: {
  slug: string; title: string; products: readonly ProductWire[]; busy: boolean; act: Act; productsApi: ProjectsApi;
}): ReactNode {
  const [to, setTo] = useState('');
  const chosen = products.find((p) => String(p.id) === to) ?? null;
  return (
    <li data-programme={slug}>
      <strong>{slug}</strong> <span className="settings-note">{title}</span>
      <PickAndAct
        label={W.assignTo} placeholder={W.chooseProject} options={products.map((p) => ({ value: String(p.id), label: p.name }))}
        value={to} onPick={setTo} busy={busy} input="programme-assign" control="programme-assign" act={W.assign} disabled={chosen === null}
        onAct={() => act(() => productsApi.assignProgrammeProduct(slug, chosen!.id), () => W.assigned(slug, chosen!.name))}
      />
    </li>
  );
}

/** A choice and its act: a labelled select with a disabled placeholder, and the button that acts on the choice (Add a repository,
 *  Assign a programme). The button is off while busy, before a choice, or when `disabled`. */
function PickAndAct({ label, placeholder, options, value, onPick, busy, input, control, act, onAct, disabled = false }: {
  label: string; placeholder: string; options: readonly { value: string; label: string }[]; value: string;
  onPick: (v: string) => void; busy: boolean; input: string; control: string; act: string; onAct: () => void; disabled?: boolean;
}): ReactNode {
  return (
    <div className="ovs-fields">
      <CardField label={label}>
        <Select value={value} disabled={busy} data-settings-input={input} onChange={(e) => onPick(e.currentTarget.value)}>
          <option value="" disabled>{placeholder}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </CardField>
      <Button variant="ghost" size="fit" disabled={busy || value === '' || disabled} data-settings-control={control} onClick={onAct}>
        {act}
      </Button>
    </div>
  );
}
