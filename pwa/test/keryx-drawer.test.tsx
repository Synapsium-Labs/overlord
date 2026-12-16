// Programme console C7 (plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`, Task 5): the Keryx drawer's answers,
// and the epic page's ticket row opening a ticket where the one reader says. Neutral fixtures: `prog-a`, `ABC-12`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WORK_GROUPS, type EpicView, type PlanView, type TicketView, type WorkGroup, type WorkItemView, type WorkMapView } from '../../shared/plan';
import type { KeryxTicketAnswer } from '../../shared/products';
import { KeryxDrawer, type KeryxTarget } from '../src/ledgers/KeryxDrawer';
import { EpicScreen } from '../src/ledgers/EpicScreen';
import { WorkMapTab } from '../src/ledgers/WorkMapTab';
import { KERYX_DRAWER_WORDS as W } from '../src/ledgers/ticketTargetWords';
import { api } from '../src/lib/api';
import { useFleetStore } from '../src/stores/fleet';

afterEach(() => { cleanup(); vi.restoreAllMocks(); useFleetStore.setState({ runs: [] }); });

const HREF = 'https://keryx.example.test/team-a/tickets/ABC-12';
const TARGET: KeryxTarget = { product: 7, key: 'ABC-12', title: 'The plan title', href: HREF };
const out = (): HTMLAnchorElement => document.querySelector('[data-keryx-out]') as HTMLAnchorElement;

describe('the Keryx drawer (C7)', () => {
  it('renders the ticket as plain text, with its comments and the link out', async () => {
    const read = vi.fn(async (): Promise<KeryxTicketAnswer> => ({ ok: true, kind: 'ticket', href: HREF, ticket: {
      key: 'ABC-12', title: 'The Keryx title', description: 'Line one\n<b>not bold</b>', status: 'In progress', url: null,
      comments: [{ author: 'someone-a', body: 'A comment', at: '2026-12-16' }, { author: '', body: 'Anonymous', at: null }],
    } }));
    render(<KeryxDrawer target={TARGET} onClose={() => {}} readTicket={read} />);
    expect(await screen.findByText('The Keryx title')).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith(7, 'ABC-12');
    expect(screen.getByText(`${W.status}: In progress`)).toBeInTheDocument();
    expect(document.querySelector('[data-keryx-description]')!.textContent).toBe('Line one\n<b>not bold</b>');
    expect(document.querySelector('b')).toBeNull();
    expect(screen.getByText('A comment')).toBeInTheDocument();
    expect(screen.getByText('someone-a · 2026-12-16')).toBeInTheDocument();
    expect(screen.getByText(W.someone)).toBeInTheDocument();
    expect(out()).toHaveAttribute('href', HREF);
    expect(out().textContent).toBe(W.openInKeryx);
  });

  it('unreachable and unconfigured say why and still link out', async () => {
    render(<KeryxDrawer target={TARGET} onClose={() => {}}
      readTicket={async () => ({ ok: true, kind: 'unreachable', why: 'Keryx did not answer in time.', href: HREF })} />);
    expect(await screen.findByText('Keryx did not answer in time. Open it in Keryx instead.')).toBeInTheDocument();
    expect(out()).toHaveAttribute('href', HREF);
    cleanup();
    render(<KeryxDrawer target={TARGET} onClose={() => {}}
      readTicket={async () => ({ ok: true, kind: 'unconfigured', why: "This project's tracker is not Keryx.", href: null })} />);
    expect(await screen.findByText("This project's tracker is not Keryx.")).toBeInTheDocument();
    expect(out()).toHaveAttribute('href', HREF);
  });

  it('a failed request says so and links out', async () => {
    render(<KeryxDrawer target={TARGET} onClose={() => {}} readTicket={async () => { throw new Error('offline'); }} />);
    expect(await screen.findByText(W.failed)).toBeInTheDocument();
    expect(out()).toHaveAttribute('href', HREF);
  });

  it('draws nothing with no target', () => {
    render(<KeryxDrawer target={null} onClose={() => {}} readTicket={async () => { throw new Error('never'); }} />);
    expect(document.querySelector('.keryx-drawer')).toBeNull();
  });
});

const tk = (over: Partial<TicketView>): TicketView => ({
  key: 't1', kind: 'task', title: 'Ticket one', project: 'project-a', checkpoint: null, source: 'plan', state: 'open', runId: null,
  identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const epic = (tickets: TicketView[]): EpicView => ({
  key: 'e1', title: 'Epic one', summary: '', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none',
  syncWord: null, checkpoints: [], tickets,
});
const mount = async (e: EpicView, tracker: PlanView['tracker']): Promise<void> => {
  vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] });
  vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], epics: [e], doneWhen: [], ...(tracker === undefined ? {} : { tracker }) } } as never);
  render(<EpicScreen slug="prog-a" epicKey={e.key} />);
  await screen.findByRole('heading', { level: 1, name: e.title });
};

describe('the epic page\'s ticket name opens the ticket by the one reader (C7)', () => {
  it('a Keryx ticket opens the drawer, which reads it through the project\'s Keryx read', async () => {
    const read = vi.spyOn(api, 'keryxTicket').mockResolvedValue({ ok: true, kind: 'unreachable', why: 'Keryx answered 503.', href: HREF });
    await mount(epic([tk({ trackerKey: 'ABC-12' })]), { product: 7, link: { kind: 'keryx', base: 'https://keryx.example.test/team-a', projectKey: 'ABC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open ticket t1 from Keryx' }));
    await waitFor(() => expect(read).toHaveBeenCalledWith(7, 'ABC-12'));
    expect(await screen.findByText('Keryx answered 503. Open it in Keryx instead.')).toBeInTheDocument();
  });

  it('a Jira ticket\'s name links out to its issue', async () => {
    await mount(epic([tk({ trackerKey: 'ABC-12' })]), { product: 7, link: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
    expect(screen.getByRole('link', { name: 'Ticket one' })).toHaveAttribute('href', 'https://jira.example.test/browse/ABC-12');
  });

  it('a key the project cannot open opens the brief, which says so; a plan read with no tracker opens the brief as C5 did', async () => {
    await mount(epic([tk({ trackerKey: 'XYZ-1' })]), { product: 7, link: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the brief of ticket t1' }));
    expect(await screen.findByText("Its Jira ticket XYZ-1 is not in this project's Jira project ABC.")).toBeInTheDocument();
    cleanup();
    await mount(epic([tk({})]), undefined);
    expect(screen.getByRole('button', { name: 'Open the brief of ticket t1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Keryx/ })).toBeNull();
  });
});

describe('the work map\'s ticket name opens the ticket by the one reader (C7)', () => {
  const zero = (): Record<WorkGroup, number> => Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
  const EPIC_REF = { key: 'e1', title: 'Epic one' };
  const item: WorkItemView = {
    key: 't1', title: 'Ticket one', status: 'working', group: 'in-progress', reason: null, epic: EPIC_REF, phases: [], runId: null, wave: null,
    doneAt: null, itemIds: [], lastFailedRunId: null,
  };
  const view: WorkMapView = {
    source: 'plan', end: null, verdicts: 'read', counts: zero(), items: [item], phases: [], notInPhase: [], initiatives: [], doneWhen: [],
    beforePlan: null, runs: null,
    epics: [{ ...EPIC_REF, done: 0, total: 1, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: ['t1'] }],
  };
  const draw = (tracker: PlanView['tracker']) => {
    const onOpenBrief = vi.fn();
    const plan: PlanView = { program: 'prog-a', planned: true, initiatives: [], doneWhen: [], epics: [epic([tk({ trackerKey: 'ABC-12' })])], tracker };
    render(
      <WorkMapTab slug="prog-a" read={{ state: 'card', answer: view, readAt: 0, plan }} runs={new Map()} runHref={(id) => `/runs/${id}`}
        itemHref={(id) => `/waiting/${id}`} epicHref={() => null} goals={() => null} onOpenRun={() => {}} onOpenBrief={onOpenBrief} />,
    );
    return onOpenBrief;
  };

  it('a Keryx ticket opens the Keryx drawer the tab hosts', async () => {
    const read = vi.spyOn(api, 'keryxTicket').mockResolvedValue({ ok: true, kind: 'unconfigured', why: 'Not here.', href: HREF });
    const brief = draw({ product: 7, link: { kind: 'keryx', base: 'https://keryx.example.test/team-a', projectKey: 'ABC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open ticket t1 from Keryx' }));
    await waitFor(() => expect(read).toHaveBeenCalledWith(7, 'ABC-12'));
    expect(await screen.findByText('Not here. Open it in Keryx instead.')).toBeInTheDocument();
    expect(brief).not.toHaveBeenCalled();
  });

  it('a Jira ticket links out to its issue', () => {
    draw({ product: 7, link: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
    expect(screen.getByRole('link', { name: 'Open ticket t1 in Jira' })).toHaveAttribute('href', 'https://jira.example.test/browse/ABC-12');
  });
});
