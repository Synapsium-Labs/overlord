// Desktop polish wave 242 (plan 2026-11-23 Task 6c; spec 2026-11-29 §2.8, "Docs becomes a section of the programme's
// documents"): the session Overview card's Docs section. The read is the programme screen's own (`useProgrammeKeyDocs`, shared
// since this wave), held once by the card above its three placements; the Docs reader's programme read is stubbed at its client
// (`api.docs.programme`), and the reader's helper shapes it for real. Placeholders only: projects `project-a` and `project-b`,
// programme `prog-a`, lane `lane-a`.
//
// Mutation table (each break alone, measured red; counts in the task note):
//   M1 the preview takes every key, not the first of each group: "the first ranked Specs row, then the first ranked Plans row"
//   M2 the preview in the helper's order, not Specs then Plans: "Specs before Plans whatever their ranks"
//   M3 the first ranked row skipped when it has no address: "the first ranked spec even when it has no address"
//   M4 a row with no address drawn as a link: "a row with no address is text, not a link"
//   M5 a Notes, Design or other group previewed: "no other group, Notes included"
//   M6 the closed pill not the full list's count: "the full list's count on the closed heading"
//   M7 empty keys under a heading drawn as a list or with no See all: "empty keys are the empty state, heading included"
//   M8 unmeasured keys drawn as the empty state: "unavailable keys are not the empty state"
//   M9 a failed read drawn as the empty state, or offering See all: "a failed read is never empty and has no See all"
//   M10 the read inside the fold (or the section): "toggling the fold does not read again"
//   M11 a read per placement: "a crossing between placements does not read again"
//   M12 a read with no programme: "no programme: no section, no read, and the project's Docs door stays"
//   M13 the Docs door kept beside the section: "the Overview section's Docs door gives way to the section"
//   M14 the links bypass the Docs navigation: "a plain click opens through the drawer opener"
//   M15 the project picked from the session id, or the home project ignored: "the home project first, else the session's own"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { FleetSession, RunSummary, UpdatesView } from '../../shared/api';
import {
  DOC_SECTION_SLUGS, DOC_SECTION_WORDS, type DocsFailureBody, type DocsProgrammeEntry, type DocsProgrammeOk, type DocsProgrammeResponse,
} from '../../shared/docs';
import type { DocsProgrammeAnswer } from '../src/docs/failures';
import { OverviewCard } from '../src/inspector/OverviewCard';
import { OVERVIEW_DOCS_TEXT, overviewDocsView, sessionDocsProject } from '../src/inspector/overviewDocsWords';
import type { OverviewPlacement } from '../src/inspector/overviewPlacement';
import { resetSectionFoldsForTests } from '../src/inspector/sectionFold';
import { useOverviewCommandTarget } from '../src/inspector/overviewTarget';
import type { KeyDocsRead } from '../src/ledgers/programmeDocsWords';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { DocsDrawerOpenerContext } from '../src/session/docsDrawerOpener';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { renderFleet } from './fleetHost';

vi.mock('../src/fleet/useLandingLines', () => ({
  LANDING_LINE_POLL_MS: 60_000,
  useLandingLines: () => ({ states: new Map(), reload: (): void => {} }),
}));

const COMMIT = 'a'.repeat(40);
const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: '2026-12-01-prog-a-design.md', title: null, titleFrom: 'file', key: true, keyRank: 1,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
function okAnswer(entries: readonly DocsProgrammeEntry[], over: Partial<DocsProgrammeOk> = {}): DocsProgrammeAnswer {
  const groups = [...DOC_SECTION_SLUGS]
    .sort((a, b) => DOC_SECTION_WORDS[a].groupRank - DOC_SECTION_WORDS[b].groupRank)
    .map((s) => ({ group: DOC_SECTION_WORDS[s].listGroup, entries: entries.filter((e) => e.section === s) }))
    .filter((g) => g.entries.length > 0);
  const programme: DocsProgrammeOk = {
    project: 'project-a', slug: 'prog-a', facts: 'not-asked',
    ledger: { path: 'prog-a.md', served: 'refs/remotes/origin/main', commit: COMMIT, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'not-needed', groups, count: 9, listed: 9,
    bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  };
  const value: DocsProgrammeResponse = { ok: true, programme, cacheAgeMs: null };
  return { s: 'ok', value };
}
const failedAnswer = (body: Omit<DocsFailureBody, 'ok'>): DocsProgrammeAnswer =>
  ({ s: 'failed', body: { ok: false, ...body } as DocsFailureBody });

// The ranks: a plan above every spec, two specs, a design and a note (a task note is never key; the helper drops it).
const PLAN_1 = pe({ section: 'plans', path: '2026-12-02-prog-a.md', keyRank: 1 });
const SPEC_2 = pe({ path: '2026-12-01-prog-a-design.md', keyRank: 2 });
const SPEC_3 = pe({ path: '2026-11-20-prog-a-older-design.md', keyRank: 3 });
const PLAN_4 = pe({ section: 'plans', path: '2026-11-21-prog-a-older.md', keyRank: 4 });
const DESIGN_5 = pe({ section: 'product-design', path: 'prog-a-mock.md', keyRank: 5 });
const NOTE_6 = pe({ section: 'programs', path: 'prog-a/w1-note.md', keyRank: 6 });
const GONE_SPEC = pe({ path: '2026-11-01-gone-design.md', keyRank: 1, where: { word: 'nowhere' } });

/** The read a card holds for `answer`, through the real helper: what `useProgrammeKeyDocs` hands the section. */
async function readOf(answer: DocsProgrammeAnswer): Promise<KeyDocsRead> {
  const { useProgrammeKeyDocs } = await import('../src/ledgers/useProgrammeKeyDocs');
  const { renderHook, waitFor } = await import('@testing-library/react');
  const { result, unmount } = renderHook(() => useProgrammeKeyDocs({ slug: 'prog-a', project: 'project-a', ready: true, epoch: 0, reader: async () => answer }));
  await waitFor(() => expect(result.current.s).not.toBe('reading'));
  const read = result.current;
  unmount();
  return read;
}

describe('the section\'s words (overviewDocsWords.ts, L1)', () => {
  it('the first ranked Specs row, then the first ranked Plans row; Specs before Plans whatever their ranks; no other group, Notes included', async () => {
    const v = overviewDocsView(await readOf(okAnswer([PLAN_1, SPEC_2, SPEC_3, PLAN_4, DESIGN_5, NOTE_6])));
    expect(v.body.kind).toBe('rows');
    if (v.body.kind !== 'rows') return;
    expect(v.body.rows.map((r) => [r.label, r.doc.path])).toEqual([
      ['Specs', SPEC_2.path],
      ['Plans', PLAN_1.path],
    ]);
  });

  it('the first ranked spec even when it has no address: its row carries a null address, never the next spec', async () => {
    const v = overviewDocsView(await readOf(okAnswer([GONE_SPEC, SPEC_2])));
    if (v.body.kind !== 'rows') throw new Error(`expected rows, got ${v.body.kind}`);
    expect(v.body.rows.map((r) => [r.label, r.doc.path, r.doc.href])).toEqual([['Specs', GONE_SPEC.path, null]]);
  });

  it('the full list\'s count on the closed heading, and See all at the helper\'s address, named with the count', async () => {
    const v = overviewDocsView(await readOf(okAnswer([SPEC_2], { count: 12 })));
    expect(v.count).toBe(12);
    expect(v.seeAll).toEqual({ href: '/docs/project-a/programs/prog-a/', name: 'See all 12 documents' });
  });

  it('empty keys are the empty state, heading included, with See all', async () => {
    for (const keyFrom of ['heading', 'fallback', 'none'] as const) {
      const v = overviewDocsView(await readOf(okAnswer([pe({ key: false, keyRank: null })], { keyFrom })));
      expect(v.body, keyFrom).toEqual({ kind: 'note', state: 'empty', sentence: OVERVIEW_DOCS_TEXT.empty });
      expect(v.seeAll?.href, keyFrom).toBe('/docs/project-a/programs/prog-a/');
      expect(v.count, keyFrom).toBe(9);
    }
  });

  it('unavailable keys are not the empty state: their own sentence, with See all', async () => {
    const v = overviewDocsView(await readOf(okAnswer([pe({ key: false, keyRank: null })], { keyFrom: 'unmeasured' })));
    expect(v.body).toEqual({ kind: 'note', state: 'unmeasured', sentence: OVERVIEW_DOCS_TEXT.unmeasured });
    expect(OVERVIEW_DOCS_TEXT.unmeasured).not.toBe(OVERVIEW_DOCS_TEXT.empty);
    expect(v.seeAll).not.toBeNull();
  });

  it('keys with no spec or plan among them say so, with See all, never the empty state', async () => {
    const v = overviewDocsView(await readOf(okAnswer([DESIGN_5])));
    expect(v.body).toEqual({ kind: 'note', state: 'no-spec-or-plan', sentence: OVERVIEW_DOCS_TEXT.noSpecOrPlan });
    expect(v.seeAll).not.toBeNull();
  });

  it('a failed read is never empty and has no See all: its own sentence, and "not read" on the closed heading', async () => {
    for (const answer of [failedAnswer({ failure: 'no-ledger' }), { s: 'unreachable' } as DocsProgrammeAnswer]) {
      const v = overviewDocsView(await readOf(answer));
      expect(v.body.kind).toBe('note');
      if (v.body.kind !== 'note') return;
      expect(v.body.state).toBe('failed');
      expect(v.body.sentence).not.toBe(OVERVIEW_DOCS_TEXT.empty);
      expect(v.seeAll).toBeNull();
      expect(v.count).toBe('not read');
    }
  });

  it('reading: a sentence, no pill and no See all', () => {
    const v = overviewDocsView({ s: 'reading' });
    expect(v.body).toEqual({ kind: 'note', state: 'reading', sentence: OVERVIEW_DOCS_TEXT.reading });
    expect(v.count).toBeUndefined();
    expect(v.seeAll).toBeNull();
  });

  it('the home project first, else the session\'s own, never one read off the session id', () => {
    const run = (over: Partial<RunSummary>): RunSummary => ({ id: 7, program: 'prog-a', claimedBy: 'lane-a-project-b', ...over } as RunSummary);
    const session = { id: 'lane-a-project-z-ws-a', project: 'project-a' };
    // No run names a home project: the session's own row's project, not "project-z" from its id.
    expect(sessionDocsProject('prog-a', [], session)).toBe('project-a');
    expect(sessionDocsProject('prog-a', [run({})], session)).toBe('project-a');
    expect(sessionDocsProject('prog-a', [run({ homeProject: 'project-b' })], session)).toBe('project-b');
    expect(sessionDocsProject('prog-a', [run({ program: 'prog-b', homeProject: 'project-b' })], session), 'another programme\'s home').toBe('project-a');
    expect(sessionDocsProject('prog-a', [], { ...session, project: '' })).toBeNull();
  });
});

// The card: the section at each placement, the one read the card holds above them, and the Docs door it replaces.
const reads: string[][] = [];
beforeEach(() => {
  resetSectionFoldsForTests();
  window.localStorage.clear();
  resetAcks();
  reads.length = 0;
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const fleetStore = (): ReturnType<typeof createFleetStore> => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
});
const answerWith = (answer: DocsProgrammeAnswer): void => {
  vi.spyOn(api.docs, 'programme').mockImplementation(async (project, slug, ref) => {
    reads.push([project, slug, String(ref)]);
    return answer;
  });
};

function Door(): ReactNode {
  const target = useOverviewCommandTarget();
  return <button type="button" data-testid="door" onClick={() => target?.toggle()}>door</button>;
}
const ROW: FleetSession = fleetSession({
  id: 'lane-a-project-a-ws-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'ws-a', name: 'ws-a', role: 'child',
  status: 'idle', bucket: 'idle', branch: 'ws/ws-a',
});
function Card({ placement, programme = { slug: 'prog-a', title: 'Prog A' }, docsProject = 'project-a' }: {
  placement: OverviewPlacement; programme?: { slug: string; title: string } | null; docsProject?: string | null;
}): ReactNode {
  const chatRef = useRef<HTMLElement>(null);
  return (
    <>
      <Door />
      <main ref={chatRef} className="chat"><button type="button" className="overview-handle">handle</button></main>
      <OverviewCard
        inputs={{ session: ROW, status: null, statusUpdatedAt: null, onInterrupt: () => {}, onBack: () => {}, programme }}
        placement={placement}
        chatRef={chatRef}
        docsProject={docsProject}
      />
    </>
  );
}
const docsSection = (): HTMLElement | null => document.querySelector<HTMLElement>('#overview [data-section="docs"]');
const foldButton = (): HTMLElement => docsSection()!.querySelector<HTMLElement>('.insp-fold')!;
const docsDoor = (): Element | null => document.querySelector('#overview [data-command="session-docs"]');
async function mount(placement: OverviewPlacement, el: ReactElement = <Card placement={placement} />): Promise<ReturnType<typeof renderFleet>> {
  // The element itself, never wrapped in a fragment: a rerender with `<Card>` must meet the same type, or React remounts it.
  const view = renderFleet(el, fleetStore());
  if (placement !== 'column') fireEvent.click(screen.getByTestId('door'));
  await flush();
  return view;
}

describe('the card\'s Docs section (wave 242)', () => {
  it.each(['column', 'float', 'sheet'] as const)('%s: folded on arrival, the full list\'s count on its heading; open, Specs then Plans, then See all', async (placement) => {
    answerWith(okAnswer([PLAN_1, SPEC_2, SPEC_3, DESIGN_5], { count: 9 }));
    await mount(placement);
    const s = docsSection();
    expect(s, 'the section is drawn').not.toBeNull();
    expect(foldButton().getAttribute('aria-expanded'), 'folded by default').toBe('false');
    expect(foldButton().textContent).toContain('Docs');
    expect(s!.querySelector('.insp-count')?.textContent, 'the full list\'s count').toBe('9');
    expect(within(s!).queryByRole('link'), 'folded: no rows').toBeNull();
    fireEvent.click(foldButton());
    const labels = [...s!.querySelectorAll('[data-doc-group]')].map((g) => g.getAttribute('data-doc-group'));
    expect(labels).toEqual(['Specs', 'Plans']);
    expect(within(s!).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['prog a design', '/docs/project-a/specs/2026-12-01-prog-a-design.md'],
      ['prog a', '/docs/project-a/plans/2026-12-02-prog-a.md'],
      ['See all', '/docs/project-a/programs/prog-a/'],
    ]);
    expect(within(s!).getByRole('link', { name: 'See all 9 documents' })).toBeTruthy();
    expect(reads).toEqual([['project-a', 'prog-a', 'null']]);
  });

  it('a row with no address is text, not a link, and says why to a screen reader', async () => {
    answerWith(okAnswer([GONE_SPEC, SPEC_2]));
    await mount('column');
    fireEvent.click(foldButton());
    const row = docsSection()!.querySelector<HTMLElement>('[data-doc="specs/2026-11-01-gone-design.md"]')!;
    expect(row).not.toBeNull();
    expect(within(row).queryByRole('link')).toBeNull();
    expect(row.textContent).toContain('gone design');
    expect(row.textContent).toContain('Not on any branch');
  });

  it('empty keys under a heading: the empty sentence and See all to the full list', async () => {
    answerWith(okAnswer([pe({ key: false, keyRank: null })], { keyFrom: 'heading' }));
    await mount('column');
    fireEvent.click(foldButton());
    expect(within(docsSection()!).getByText(OVERVIEW_DOCS_TEXT.empty)).toBeTruthy();
    expect(within(docsSection()!).getByRole('link', { name: 'See all 9 documents' }).getAttribute('href')).toBe('/docs/project-a/programs/prog-a/');
  });

  it('a failed read is never the empty state: its sentence, "not read" on the heading, no link', async () => {
    answerWith(failedAnswer({ failure: 'no-ledger' }));
    await mount('column');
    expect(docsSection()!.querySelector('.insp-count')?.textContent).toBe('not read');
    fireEvent.click(foldButton());
    expect(within(docsSection()!).queryByText(OVERVIEW_DOCS_TEXT.empty)).toBeNull();
    expect(within(docsSection()!).queryByRole('link')).toBeNull();
    expect(docsSection()!.querySelector('[data-word]')?.getAttribute('data-word')).toBe('no-ledger');
  });

  it('toggling the fold does not read again', async () => {
    answerWith(okAnswer([SPEC_2]));
    await mount('column');
    for (let i = 0; i < 4; i++) { fireEvent.click(foldButton()); await flush(); }
    expect(reads).toHaveLength(1);
  });

  it('a crossing between placements, or closing and opening the card, does not read again', async () => {
    answerWith(okAnswer([SPEC_2]));
    const view = await mount('column');
    for (const p of ['float', 'sheet', 'column'] as const) {
      view.rerender(<Card placement={p} />);
      await flush();
      expect(reads, `after the crossing to ${p}`).toHaveLength(1);
    }
    fireEvent.click(screen.getByTestId('door'));
    await flush();
    fireEvent.click(screen.getByTestId('door'));
    await flush();
    expect(reads).toHaveLength(1);
    expect(docsSection()).not.toBeNull();
  });

  it('the Overview section\'s Docs door gives way to the section', async () => {
    answerWith(okAnswer([SPEC_2]));
    await mount('column');
    expect(docsSection()).not.toBeNull();
    expect(docsDoor()).toBeNull();
  });

  it('no programme: no section, no read, and the project\'s Docs door stays', async () => {
    answerWith(okAnswer([SPEC_2]));
    await mount('column', <Card placement="column" programme={null} />);
    expect(docsSection()).toBeNull();
    expect(docsDoor(), 'the project\'s Docs door').not.toBeNull();
    expect(reads).toEqual([]);
  });

  it('a plain click opens through the drawer opener at the canonical address; a modified click is the browser\'s', async () => {
    answerWith(okAnswer([SPEC_2]));
    const opener = vi.fn();
    await mount('column', <DocsDrawerOpenerContext value={opener}><Card placement="column" /></DocsDrawerOpenerContext>);
    fireEvent.click(foldButton());
    const link = within(docsSection()!).getByRole('link', { name: 'prog a design' });
    fireEvent.click(link);
    expect(opener).toHaveBeenCalledWith('/docs/project-a/specs/2026-12-01-prog-a-design.md', link);
    fireEvent.click(link, { ctrlKey: true });
    expect(opener).toHaveBeenCalledTimes(1);
    fireEvent.click(within(docsSection()!).getByRole('link', { name: 'See all 9 documents' }));
    expect(opener).toHaveBeenLastCalledWith('/docs/project-a/programs/prog-a/', expect.anything());
  });

  it('reads in the project the screen hands the card', async () => {
    answerWith(okAnswer([SPEC_2], { project: 'project-b' }));
    await mount('column', <Card placement="column" docsProject="project-b" />);
    expect(reads).toEqual([['project-b', 'prog-a', 'null']]);
  });
});
