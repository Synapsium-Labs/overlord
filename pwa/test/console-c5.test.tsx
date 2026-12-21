// Programme console C5 (spec 2026-12-15 §5.3, §5.3a; the operator's rulings of 2026-12-15 on stuck runs): the work map's live
// chip opens the run drawer, a ticket's name opens its Linear issue or its brief, a checkpoint and an epic carry the badges of
// the items that block them, and the run drawer offers Abandon run (and Reclaim) only on a run the stall watch escalated to the
// operator. Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WORK_GROUPS, type PlanView, type TicketView, type WorkEpicView, type WorkGroup, type WorkItemView, type WorkMapView } from '../../shared/plan';
import type { FleetSession, RunRecordAnswer, RunSummary } from '../../shared/api';
import { WorkMapTab } from '../src/ledgers/WorkMapTab';
import { RunDrawer } from '../src/ledgers/RunDrawer';
import { BriefDrawer } from '../src/ledgers/BriefDrawer';
import { liveChipsOf } from '../src/ledgers/liveChipWords';
import type { RunSignalsAnswer } from '../src/lib/api';
import { runRow } from './ledgersFixture';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const zero = (): Record<WorkGroup, number> => Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
const EPIC = { key: 'epic-a', title: 'Epic A' };
const item = (key: string, over: Partial<WorkItemView> = {}): WorkItemView => ({
  key, title: `Ticket ${key}`, status: 'working', group: 'in-progress', reason: null, epic: EPIC, phases: [], runId: null, wave: null,
  doneAt: null, itemIds: [], lastFailedRunId: null, ...over,
});
const tk = (key: string, over: Partial<TicketView> = {}): TicketView => ({
  key, kind: 'work', title: `Ticket ${key}`, project: 'project-a', checkpoint: null, source: 'plan', state: 'started', runId: null,
  identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const workEpic = (over: Partial<WorkEpicView>): WorkEpicView => ({
  ...EPIC, done: 0, total: 2, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const view = (items: WorkItemView[], epic: WorkEpicView): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items, phases: [], notInPhase: [], epics: [epic], initiatives: [],
  doneWhen: [], beforePlan: null, runs: null,
});
const plan = (tickets: TicketView[]): PlanView => ({
  program: 'prog-a', planned: true, initiatives: [], doneWhen: [],
  epics: [{ key: 'epic-a', title: 'Epic A', summary: '', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none', syncWord: null, checkpoints: [], tickets }],
});
const session = (over: Partial<FleetSession>): FleetSession => ({ id: 'lane-a-project-a', status: 'busy', hibernatedAt: null, run: { id: 12 }, openRun: { id: 12 }, ...over } as FleetSession);
const linearUrl = (...p: string[]): string => ['https:', '', 'linear.app', ...p].join('/');

function drawMap(o: { items: WorkItemView[]; epic: WorkEpicView; tickets: TicketView[]; runs?: RunSummary[]; sessions?: FleetSession[] }) {
  const onOpenRun = vi.fn();
  const onOpenBrief = vi.fn();
  const r = render(
    <WorkMapTab slug="prog-a" read={{ state: 'card', answer: view(o.items, o.epic), readAt: NOW - MIN, plan: plan(o.tickets) }} runs={new Map()}
      runHref={(id) => `/runs/${id}`} itemHref={(id) => `/waiting/${id}`} epicHref={() => null} goals={() => null}
      chips={liveChipsOf(o.runs ?? [], o.sessions ?? [], 'prog-a')} onOpenRun={onOpenRun} onOpenBrief={onOpenBrief} />,
  );
  return { ...r, onOpenRun, onOpenBrief };
}

describe('the live chip (spec §5.3)', () => {
  it('says the run state, the worker and the last move, and opens the run drawer rather than leaving the page', () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', wave: 3, lastMoveAt: NOW - 5 * MIN });
    const { container, onOpenRun } = drawMap({
      items: [item('t1', { runId: 12, wave: 3 })], epic: workEpic({ items: ['t1'] }), tickets: [tk('t1', { runId: 12 })],
      runs: [run], sessions: [session({ status: 'busy' })],
    });
    const chip = container.querySelector<HTMLElement>('[data-chip="12"]')!;
    expect(chip.tagName).toBe('BUTTON');
    expect(chip.textContent).toContain('W3 #12 working');
    expect(chip.textContent).toContain('moved 5m ago');
    expect(chip.querySelector('[data-worker]')?.getAttribute('data-worker')).toBe('working');
    fireEvent.click(chip);
    expect(onOpenRun).toHaveBeenCalledWith(12, { key: 't1', title: 'Ticket t1', state: 'started' });
    expect(location.pathname).toBe('/');
  });

  it('a run the stall watch escalated reads stalled', () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', stallEscalation: { arm: 'quiet', rung: 3, at: NOW - MIN } });
    const { container } = drawMap({
      items: [item('t1', { runId: 12 })], epic: workEpic({ items: ['t1'] }), tickets: [tk('t1', { runId: 12 })], runs: [run], sessions: [session({})],
    });
    expect(container.querySelector('[data-chip="12"] [data-worker]')?.getAttribute('data-worker')).toBe('stalled');
  });
});

describe('a ticket\'s name opens the ticket (spec §5.3a)', () => {
  it('its Linear issue when the binding has an address', () => {
    const url = linearUrl('ws-a', 'issue', 'KEY-1');
    drawMap({ items: [item('t1')], epic: workEpic({ items: ['t1'] }), tickets: [tk('t1', { sync: 'bound', identifier: 'KEY-1', url })] });
    expect(screen.getByRole('link', { name: 'Open ticket t1 in Linear' }).getAttribute('href')).toBe(url);
  });
  it('else its brief, saying why a binding stands that cannot be opened', () => {
    const { onOpenBrief } = drawMap({
      items: [item('t1', { runId: 12 })], epic: workEpic({ items: ['t1'] }), tickets: [tk('t1', { runId: 12, sync: 'failed', syncWord: 'team gone' })],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open the brief of ticket t1' }));
    expect(onOpenBrief).toHaveBeenCalledWith({
      key: 't1', title: 'Ticket t1', epic: 'Epic A', checkpoint: null, runId: 12, note: 'Its Linear issue could not be read: team gone.',
    });
  });
});

describe('blocking badges (spec §5.3)', () => {
  it('a checkpoint carries its own item and its tickets\', and the epic all of them, each linking the item', () => {
    const cp = { key: 'c1', title: 'Sign-off', kind: 'operator-act' as const, state: 'open' as const, metAt: null, evidence: null, url: null, itemId: 41 };
    const { container } = drawMap({
      items: [item('t1', { itemIds: [42] }), item('t2')], epic: workEpic({ items: ['t1', 't2'], checkpoints: [cp], checkpointsTotal: 1 }),
      tickets: [tk('t1', { checkpoint: 'c1' }), tk('t2')],
    });
    const cpRow = container.querySelector<HTMLElement>('[data-checkpoint="c1"]')!;
    expect(cpRow.querySelector('.pw-head [data-blocking]')?.getAttribute('data-blocking')).toBe('41 42');
    expect(within(cpRow.querySelector<HTMLElement>('.pw-head')!).getByRole('link', { name: 'Waiting on you · #41' }).getAttribute('href')).toBe('/waiting/41');
    const epicHead = container.querySelector<HTMLElement>('[data-epic="epic-a"] > .pw-head')!;
    expect(epicHead.querySelector('[data-blocking]')?.getAttribute('data-blocking')).toBe('41 42');
    expect(container.querySelector('[data-ticket="t1"] [data-blocking]')?.getAttribute('data-blocking')).toBe('42');
    expect(container.querySelector('[data-ticket="t2"] [data-blocking]')).toBeNull();
  });
});

const record = (run: RunSummary, over: Partial<RunRecordAnswer> = {}): RunRecordAnswer =>
  ({ ok: true, run, events: [], reviewedBy: [], olderEvents: 0, brief: null, lastReport: null, ...over });
const signalsOf = async (): Promise<RunSignalsAnswer> => ({ ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } } as never);

describe('the run drawer and its fallback (the operator\'s rulings of 2026-12-15)', () => {
  const ticket = { key: 't1', title: 'Ticket t1', state: 'started' as const };
  const drawer = (run: RunSummary, over: Partial<RunRecordAnswer> = {}) => render(
    <RunDrawer runId={run.id} ticket={ticket} runs={[run]} sessions={[session({ status: 'idle' })]} fleetFrameSeen claims={{ href: '/programmes/prog-a' }}
      onClose={() => {}} readRecord={async () => record(run, over)} readSignals={signalsOf} />,
  );
  it('shows the run\'s state, worker, last report, tip and checks, and links the run page, its mail and its claims', async () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', handoffCommit: 'abcdef1234', branch: 'ws/x', unreadMail: 2 });
    drawer(run, { lastReport: { at: NOW - MIN, subject: 'wave-done: tests green' } });
    const box = await screen.findByRole('dialog');
    await waitFor(() => expect(box.textContent).toContain('wave-done: tests green'));
    expect(box.textContent).toContain('abcdef1');
    await waitFor(() => expect(box.textContent).toContain('suite green'));
    expect(box.textContent).toContain('The stall watch has raised no last alarm on this run.');
    expect(within(box).getByRole('link', { name: 'Open the run page' }).getAttribute('href')).toBe('/runs/12');
    expect(within(box).getByRole('link', { name: 'Its mail (2 unread)' }).getAttribute('href')).toBe('/mail');
    expect(within(box).getByRole('link', { name: 'Its claims' }).getAttribute('href')).toBe('/programmes/prog-a');
    expect(within(box).queryByRole('button', { name: 'Abandon run' })).toBeNull();
  });

  it('a stuck run the stall watch has not escalated offers no Abandon: the coordinator acts', async () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', stuck: { reason: 'overtaken', cause: null, since: NOW, closes: null } });
    drawer(run);
    const box = await screen.findByRole('dialog');
    expect(within(box).queryByRole('button', { name: 'Abandon run' })).toBeNull();
  });

  it('an escalated run offers Abandon; its sheet names the run, the ticket and what the abandon does to the ticket', async () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', claimedBy: 'lane-a-coord', stallEscalation: { arm: 'quiet', rung: 3, at: NOW - MIN } });
    drawer(run);
    const box = await screen.findByRole('dialog');
    expect(within(box).queryByRole('button', { name: 'Reclaim' })).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Abandon run' }));
    const sheet = await screen.findByRole('dialog', { name: 'Abandon run 12?' });
    expect(sheet.textContent).toContain('Ticket t1: Ticket t1');
    expect(sheet.textContent).toContain('Its ticket t1 goes back to open with no run');
  });

  it('Reclaim joins Abandon when the escalated run\'s claimant reads gone', async () => {
    const run = runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', claimedBy: 'lane-a-coord', coordinatorGone: true,
      stallEscalation: { arm: 'quiet', rung: 3, at: NOW - MIN } });
    drawer(run);
    const box = await screen.findByRole('dialog');
    expect(within(box).getByRole('button', { name: 'Reclaim' })).toBeTruthy();
  });
});

describe('the brief drawer (D-9809)', () => {
  const target = { key: 't1', title: 'Ticket t1', epic: 'Epic A', checkpoint: null, note: null };
  it('shows the brief the run was dispatched with, as plain text', async () => {
    const run = runRow({ id: 12, program: 'prog-a' });
    render(<BriefDrawer target={{ ...target, runId: 12 }} onClose={() => {}} readRecord={async () => record(run, { brief: { at: NOW, body: '**Wave 3** <b>do it</b>' } })} />);
    const box = await screen.findByRole('dialog');
    await waitFor(() => expect(box.querySelector('pre')?.textContent).toBe('**Wave 3** <b>do it</b>'));
    expect(box.querySelector('b')).toBeNull();
  });
  it('a ticket no run has carried shows the plan\'s text; a binding note is said above it', async () => {
    render(<BriefDrawer target={{ ...target, runId: null, note: 'Its Linear issue is not made yet.' }} onClose={() => {}} readRecord={async () => { throw new Error('no read'); }} />);
    const box = await screen.findByRole('dialog');
    expect(box.textContent).toContain('No run has carried this ticket yet');
    expect(box.textContent).toContain('Epic A');
    expect(box.textContent).toContain('Its Linear issue is not made yet.');
  });
});
