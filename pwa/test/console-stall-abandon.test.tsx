// The stall watch's last alarm puts the fallback Abandon where the alarm is shown (D-9877; the operator's rulings of 2026-12-15 on
// stuck runs: Abandon is a fallback, the coordinator decides, nothing abandons on its own). A ticket's live chip on the work map and
// on the epic page carries a secondary "Abandon run…" once its run carries `stallEscalation`; it opens the run drawer straight at
// the existing abandon confirmation (`AbandonSheet`, `POST /api/runs/:id/abandon`), and its Keep it lands on the drawer. Which
// alarms count is the server's one table (`stallEscalation.ts#STALL_FALLBACK_RUNG`, pinned by `stall-escalation.test.ts`); the PWA
// reads the field through `fallbackActsOf` alone. Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WORK_GROUPS, type EpicView, type PlanView, type TicketView, type WorkEpicView, type WorkGroup, type WorkItemView, type WorkMapView } from '../../shared/plan';
import type { FleetSession, RunRecordAnswer, RunSummary } from '../../shared/api';
import type { StallArm } from '../../shared/stall-watch';
import { WorkMapTab } from '../src/ledgers/WorkMapTab';
import { RunDrawer } from '../src/ledgers/RunDrawer';
import { EpicScreen } from '../src/ledgers/EpicScreen';
import { RUN_DRAWER_WORDS, escalationWords, fallbackAbandonLabel, liveChipOf, liveChipsOf } from '../src/ledgers/liveChipWords';
import { api, type RunSignalsAnswer } from '../src/lib/api';
import { useFleetStore } from '../src/stores/fleet';
import { runRow } from './ledgersFixture';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); useFleetStore.setState({ runs: [], sessions: [] }); });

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
  ...EPIC, done: 0, total: 1, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const view = (items: WorkItemView[], epic: WorkEpicView): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items, phases: [], notInPhase: [], epics: [epic], initiatives: [],
  doneWhen: [], beforePlan: null, runs: null,
});
const plan = (tickets: TicketView[]): PlanView => ({
  program: 'prog-a', planned: true, initiatives: [], doneWhen: [],
  epics: [{ key: 'epic-a', title: 'Epic A', summary: '', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none', syncWord: null, checkpoints: [], tickets }],
});
const session = (over: Partial<FleetSession> = {}): FleetSession =>
  ({ id: 'lane-a-project-a', status: 'idle', hibernatedAt: null, run: { id: 12 }, openRun: { id: 12 }, ...over } as FleetSession);
const alarm = (arm: StallArm, rung: 1 | 2 | 3) => ({ arm, rung, at: NOW - MIN });
const stuck = (arm: StallArm, rung: 1 | 2 | 3): RunSummary =>
  runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', claimedBy: 'lane-a-coord', wave: 3, stallEscalation: alarm(arm, rung) });
const quietRun = (): RunSummary => runRow({ id: 12, program: 'prog-a', sessionId: 'lane-a-project-a', claimedBy: 'lane-a-coord', wave: 3 });

function drawMap(run: RunSummary) {
  const onOpenRun = vi.fn();
  render(
    <WorkMapTab slug="prog-a" read={{ state: 'card', answer: view([item('t1', { runId: 12, wave: 3 })], workEpic({ items: ['t1'] })), readAt: NOW - MIN, plan: plan([tk('t1', { runId: 12 })]) }}
      runs={new Map()} runHref={(id) => `/runs/${id}`} itemHref={(id) => `/waiting/${id}`} epicHref={() => null} goals={() => null}
      chips={liveChipsOf([run], [session()], 'prog-a')} onOpenRun={onOpenRun} onOpenBrief={vi.fn()} />,
  );
  return { onOpenRun };
}

describe('the live chip carries the fallback once the stall watch raised its last alarm', () => {
  it('the chip decides it through the one rule (`fallbackActsOf`): an alarm on an open run, never on a closed one', () => {
    expect(liveChipOf(stuck('frozen', 1), session(), true).fallback).toBe(true);
    expect(liveChipOf(quietRun(), session(), true).fallback).toBe(false);
    expect(liveChipOf({ ...stuck('dead', 1), state: 'failed' }, session(), true).fallback).toBe(false);
  });

  for (const [arm, rung] of [['frozen', 1], ['dead', 1], ['failed', 2], ['quiet', 3]] as const) {
    it(`a ${arm} alarm: "Abandon run…" beside the chip opens the drawer at the abandon confirmation`, () => {
      const { onOpenRun } = drawMap(stuck(arm, rung));
      const row = document.querySelector<HTMLElement>('[data-ticket="t1"]')!;
      const button = within(row).getByRole('button', { name: fallbackAbandonLabel(12) });
      expect(button.textContent).toBe(RUN_DRAWER_WORDS.abandonFallback);
      fireEvent.click(button);
      expect(onOpenRun).toHaveBeenCalledWith(12, { key: 't1', title: 'Ticket t1', state: 'started' }, 'abandon');
    });
  }

  it('no alarm, no affordance: the chip alone opens the drawer', () => {
    const { onOpenRun } = drawMap(quietRun());
    expect(screen.queryByRole('button', { name: fallbackAbandonLabel(12) })).toBeNull();
    fireEvent.click(document.querySelector<HTMLElement>('[data-chip="12"]')!);
    expect(onOpenRun).toHaveBeenCalledWith(12, { key: 't1', title: 'Ticket t1', state: 'started' });
  });
});

const record = (run: RunSummary): RunRecordAnswer => ({ ok: true, run, events: [], reviewedBy: [], olderEvents: 0, brief: null, lastReport: null });
const signalsOf = async (): Promise<RunSignalsAnswer> => ({ ok: true, signals: { signals: {} } } as never);

describe('the run drawer opened at the abandon confirmation', () => {
  const ticket = { key: 't1', title: 'Ticket t1', state: 'started' as const };
  const drawer = (run: RunSummary) => render(
    <RunDrawer runId={12} ticket={ticket} runs={[run]} sessions={[session()]} fleetFrameSeen claims={null} onClose={() => {}}
      opensAbandon readRecord={async () => record(run)} readSignals={signalsOf} />,
  );

  it('opens the existing abandon sheet straight away, naming the run and its ticket; Keep it lands on the drawer', async () => {
    drawer(stuck('dead', 1));
    const sheet = await screen.findByRole('dialog', { name: 'Abandon run 12?' });
    expect(sheet.textContent).toContain('Ticket t1: Ticket t1');
    expect(screen.queryByRole('dialog', { name: 'Run 12' })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep it' }));
    const box = await screen.findByRole('dialog', { name: 'Run 12' });
    expect(box.textContent).toContain(escalationWords(alarm('dead', 1), NOW));
    expect(within(box).getByRole('button', { name: RUN_DRAWER_WORDS.abandon })).toBeTruthy();
  });

  it('a run whose alarm lifted before the tap opens on the drawer, never on the confirmation', async () => {
    drawer(quietRun());
    const box = await screen.findByRole('dialog', { name: 'Run 12' });
    expect(within(box).queryByRole('button', { name: RUN_DRAWER_WORDS.abandon })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Abandon run 12?' })).toBeNull();
  });
});

describe('the words never say who the watch told (frozen, dead and failed reach the coordinator or the operator)', () => {
  it('the alarm line names the arm and rung, and no recipient', () => {
    const words = escalationWords(alarm('frozen', 1), NOW);
    expect(words).toContain('frozen, rung 1');
    expect(words).not.toMatch(/\byou\b/);
    expect(RUN_DRAWER_WORDS.fallbackLead).not.toMatch(/to you/);
  });
});

describe('the epic page\'s chip carries the same affordance', () => {
  const epicView = (t: TicketView): EpicView => ({
    key: 'e1', title: 'Epic one', summary: '', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none', syncWord: null,
    checkpoints: [], tickets: [t],
  });
  const mount = async (run: RunSummary) => {
    vi.spyOn(api, 'projects').mockResolvedValue({ roots: [], projects: [] } as never);
    vi.spyOn(api, 'plan').mockResolvedValue({ ok: true, plan: { program: 'prog-a', planned: true, initiatives: [], doneWhen: [], epics: [epicView(tk('t1', { runId: 12 }))] } } as never);
    vi.spyOn(api, 'runRecord').mockResolvedValue(record(run));
    vi.spyOn(api, 'runSignals').mockResolvedValue({ ok: true, signals: { signals: {} } } as never);
    useFleetStore.setState({ runs: [run], sessions: [session()], fleetFrameSeen: true });
    render(<EpicScreen slug="prog-a" epicKey="e1" />);
    await screen.findByRole('heading', { level: 1, name: 'Epic one' });
  };

  it('a failed alarm: "Abandon run…" on the ticket row opens the abandon confirmation', async () => {
    await mount(stuck('failed', 2));
    const row = document.querySelector<HTMLElement>('[data-ticket="t1"]')!;
    fireEvent.click(within(row).getByRole('button', { name: fallbackAbandonLabel(12) }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Abandon run 12?' })).toBeTruthy());
  });

  it('no alarm, no affordance', async () => {
    await mount(quietRun());
    const row = document.querySelector<HTMLElement>('[data-ticket="t1"]')!;
    expect(within(row).queryByRole('button', { name: fallbackAbandonLabel(12) })).toBeNull();
  });
});
