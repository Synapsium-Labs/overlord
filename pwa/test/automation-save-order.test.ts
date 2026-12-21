// Exercise real Automation cards, their shared Settings provider and the normal API readers.
// Each simulated write applies immediately. The test controls when its reply reaches the card.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { startPollClock } from './settingsPollClock';
import { navigate } from '../src/lib/router';
import { clearScreenCache, peek, settingsKey } from '../src/lib/screenCache';
import { useFleetStore } from '../src/stores/fleet';
import { renderSettings } from './settingsHost';

const controls = {
  'scope-sweep': ['Busy leftovers', 'Record only', 'Stop them'],
  'delegation-adopt': ['Keeping worktrees', 'Do not keep', 'Keep them'],
  'dispatch-abandon': ['Abandon dispatches that never came back', 'Off', 'On'],
} as const;
type Control = keyof typeof controls;
const cases = (Object.keys(controls) as Control[]).flatMap(control =>
  [false, true].map(initial => ({ control, initial })));

function answer(control: Control, on: boolean, revision: number) {
  const state = on ? 'set' : 'clear';
  switch (control) {
    case 'scope-sweep': return { stop: 'set', busy: state };
    case 'delegation-adopt': return {
      state, caps: { verb: 'present', audit: 'present' }, refused: { on: null, off: null }, adoption: null,
    };
    case 'dispatch-abandon': return {
      stored: on ? 'on' : 'off', armed: on, detail: null, boundMs: 900_000, updatedAt: revision,
    };
  }
}

function endpoint(control: Control, initial: boolean) {
  let current = initial;
  const writes: boolean[] = [];
  const reads: (AbortSignal | null | undefined)[] = [];
  const pending: ((reply: Response) => void)[] = [];
  let held: Promise<Response> | undefined;
  const view = () => answer(control, current, writes.length);
  return {
    writes, reads, view,
    request(init?: RequestInit): Promise<Response> {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        current = control === 'dispatch-abandon' ? body.choice === 'on' : body.on;
        writes.push(current);
        return new Promise(resolve => { pending.push(resolve); });
      }
      reads.push(init?.signal);
      const reply = held ?? Promise.resolve(Response.json(view()));
      held = undefined;
      return reply;
    },
    holdNextRead() {
      let finish!: (reply: Response) => void;
      held = new Promise(resolve => { finish = resolve; });
      const revision = writes.length;
      return async (on: boolean) => {
        await act(async () => { finish(Response.json(answer(control, on, revision))); });
      };
    },
    async finish(index: number, error?: number) {
      // A refusal did not apply the change. A gateway error can hide an applied change.
      if (error === 503 && index === writes.length - 1) current = writes[index - 1] ?? initial;
      const reply = error
        ? Response.json(error === 503
          ? { error: 'state-unreadable', detail: 'storage unavailable' }
          : { error: 'gateway' }, { status: error })
        : Response.json(answer(control, writes[index]!, index + 1));
      await act(async () => { pending[index]!(reply); });
    },
    radio(on: boolean) {
      const [legend, offLabel, onLabel] = controls[control];
      return within(screen.getByRole('group', { name: legend })).getByRole('radio', { name: on ? onLabel : offLabel });
    },
    async choose(on: boolean) {
      const radio = this.radio(on);
      radio.focus();
      fireEvent.click(radio);
      if (control === 'delegation-adopt' && on) {
        const sheet = await screen.findByRole('dialog');
        fireEvent.click(within(sheet).getByRole('button', { name: 'Keep worktrees' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      }
    },
  };
}

let path: string;
beforeEach(() => {
  path = location.pathname + location.search;
  clearScreenCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearScreenCache();
  navigate(path);
});

async function openAutomation(initial: boolean, section: 'automation' | null = 'automation', requests: string[] = []) {
  const cards = {
    'scope-sweep': endpoint('scope-sweep', initial),
    'delegation-adopt': endpoint('delegation-adopt', initial),
    'dispatch-abandon': endpoint('dispatch-abandon', initial),
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    requests.push(url);
    for (const [name, card] of Object.entries(cards)) {
      if (url === '/api/coord/' + name) return card.request(init);
    }
    return new Promise<never>(() => {});
  });
  await act(async () => { renderSettings(section); });
  return cards;
}

async function revisit(reads: readonly unknown[]) {
  act(() => navigate('/settings'));
  expect(screen.getByRole('navigation', { name: 'Settings sections' })).toBeInTheDocument();
  const before = reads.length;
  await act(async () => { navigate('/settings/automation'); });
  // Save-order cases need one fresh observation. Foreground a continuously mounted reader
  // only when entering the page did not already refresh it.
  if (reads.length === before) {
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  }
}

it('keeps shared status on the index while the clock runs', async () => {
  const advance = startPollClock();
  const requests: string[] = [];
  const cards = await openAutomation(false, null, requests);
  await advance(60_000);
  expect(requests).toContain('/api/coord/stall-watch');
  expect(requests).toContain('/api/coord/collect-lane');
  for (const card of Object.values(cards)) expect(card.writes).toEqual([]);
});

it('reads each Automation control once on entry, on the minute and when foregrounded', async () => {
  const advance = startPollClock();
  const cards = Object.values(await openAutomation(false));
  const counts = () => cards.map(card => card.reads.length);
  expect(counts()).toEqual([1, 1, 1]);
  await advance(59_999);
  expect(counts()).toEqual([1, 1, 1]);
  await advance(1);
  expect(counts()).toEqual([2, 2, 2]);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(counts()).toEqual([3, 3, 3]);
  for (const card of cards) expect(card.writes).toEqual([]);
});

it.each(cases)('reads a saved $control choice on return before the reply arrives (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  expect(card.radio(initial)).toBeChecked();
  await card.choose(!initial);
  expect(card.radio(initial)).toBeChecked();
  await revisit(card.reads);
  expect(card.radio(!initial)).toBeChecked();
  expect(card.reads).toHaveLength(2);
  if (control === 'dispatch-abandon') expect(peek(settingsKey('dispatch-abandon'))?.raw).toEqual(card.view());
  await card.finish(0);
  expect(card.radio(!initial)).toBeChecked();
  expect(card.writes).toEqual([!initial]);
});

it('keeps saves on different controls independent and restores focus after confirmation', async () => {
  const cards = await openAutomation(false);
  const scope = cards['scope-sweep'];
  const keep = cards['delegation-adopt'];
  await scope.choose(true);
  await keep.choose(true);
  await keep.finish(0);
  await waitFor(() => expect(keep.radio(true)).toHaveFocus());
  await scope.finish(0);
  expect(scope.radio(true)).toBeChecked();
  expect(keep.radio(true)).toBeChecked();
});

it('cancelling the worktree prompt sends no write', async () => {
  const keep = (await openAutomation(false))['delegation-adopt'];
  fireEvent.click(keep.radio(true));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(keep.writes).toEqual([]);
  expect(keep.radio(false)).toBeChecked();
});

it.each(cases)('a current $control save supersedes an older read (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  const finish = card.holdNextRead();
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(card.reads).toHaveLength(2);
  expect(card.reads[1]?.aborted).toBe(false);
  await card.choose(!initial);
  await card.finish(0);
  expect(card.reads[1]?.aborted).toBe(true);
  await finish(initial);
  expect(card.radio(!initial)).toBeChecked();
});

it('reports a refused dispatch change and re-reads the server choice', async () => {
  const card = (await openAutomation(true))['dispatch-abandon'];
  await card.choose(false);
  await card.finish(0, 503);
  expect(screen.getByText(/The server refused the change.*storage unavailable/)).toBeInTheDocument();
  expect(card.reads).toHaveLength(2);
  expect(card.radio(true)).toBeChecked();
});

it.each(cases)('reconciles a lost $control reply without writing twice (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  await card.choose(!initial);
  const finish = card.holdNextRead();
  await card.finish(0, 502);
  expect(card.radio(initial)).toBeChecked();
  expect(card.reads).toHaveLength(2);
  await finish(!initial);
  expect(card.radio(!initial)).toBeChecked();
  expect(card.writes).toEqual([!initial]);
});

// @promise OVD-S30
it.each(cases)('a late $control reply leaves the newer choice intact (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  await card.choose(!initial);
  await revisit(card.reads);
  await card.choose(initial);
  await card.finish(1);
  expect(card.radio(initial)).toBeChecked();
  await card.finish(0);
  expect(card.writes).toEqual([!initial, initial]);
  expect(card.reads).toHaveLength(2);
  expect(card.radio(initial)).toBeChecked();
});

// @promise OVD-S30
it.each([false, true])('a departed provider cannot evict the new dispatch reading (initial %s)', async (initial) => {
  const old = (await openAutomation(initial))['dispatch-abandon'];
  await old.choose(!initial);
  cleanup();
  const current = (await openAutomation(!initial))['dispatch-abandon'];
  await current.choose(initial);
  await current.finish(0);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  const key = settingsKey('dispatch-abandon');
  expect(peek(key)?.raw).toEqual(current.view());
  await old.finish(0);
  expect(current.radio(initial)).toBeChecked();
  expect(current.reads).toHaveLength(2);
  expect(peek(key)?.raw).toEqual(current.view());
});

// @promise OVD-S31
it.each(cases)('an older $control save leaves a newer read live (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  await card.choose(!initial);
  await revisit(card.reads);
  await card.choose(initial);
  await card.finish(1);
  const finish = card.holdNextRead();
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(card.reads).toHaveLength(3);
  await card.finish(0);
  expect(card.reads[2]?.aborted).toBe(false);
  expect(card.radio(initial)).toBeChecked();
  await finish(!initial);
  expect(card.radio(!initial)).toBeChecked();
  expect(card.writes).toEqual([!initial, initial]);
  if (control === 'dispatch-abandon') expect(peek(settingsKey('dispatch-abandon'))?.raw).toMatchObject({ armed: !initial });
});

// @promise OVD-S32
it.each(cases.flatMap(item => [502, 503].map(status => ({ ...item, status }))))(
  'a stale $control failure ($status) cannot start a refresh (initial $initial)', async ({ control, initial, status }) => {
    const card = (await openAutomation(initial))[control];
    await card.choose(!initial);
    await revisit(card.reads);
    await card.choose(initial);
    await card.finish(1);
    await card.finish(0, status);
    expect(card.radio(initial)).toBeChecked();
    expect(card.writes).toEqual([!initial, initial]);
    expect(card.reads).toHaveLength(2);
  });

// @promise OVD-S33
it.each(cases)('an old $control success leaves reconciliation live (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  await card.choose(!initial);
  await revisit(card.reads);
  await card.choose(initial);
  const finish = card.holdNextRead();
  await card.finish(1, 502);
  expect(card.reads).toHaveLength(3);
  await card.finish(0);
  expect(card.reads[2]?.aborted).toBe(false);
  await finish(initial);
  expect(card.radio(initial)).toBeChecked();
  expect(card.writes).toEqual([!initial, initial]);
});

// A single POST can race a later journal observation at the same row generation.
async function collectorVisit() {
  const off = {
    stored: { read: 'row', choice: 'off', fleetNodeId: null, markerRetiredAt: 1500, generation: 3, updatedAt: 3000 },
    journal: { read: 'ok', max: 3 },
    control: { state: 'coherent', bootstrap: false },
    effective: { state: 'shadowed', armedBy: 'neither' },
    marker: { listing: 'absent', latch: 'set' },
    node: { state: 'known', nodeId: 'node-a', measuredAt: 1000, stored: 'none' },
    caps: { collect: true, reclaimPause: true },
    attention: { wouldCollect: 0, held: 0, boxLines: 0 },
    remedy: null, notice: null,
  } as const;
  const live = {
    ...off,
    stored: { ...off.stored, choice: 'live', fleetNodeId: 'node-a', generation: 2, updatedAt: 2000 },
    journal: { read: 'ok', max: 2 },
    effective: { state: 'live', armedBy: 'settings' },
    node: { ...off.node, stored: 'this' },
  } as const;
  const mismatch = {
    ...off,
    journal: { read: 'ok', max: 4 },
    control: { state: 'mismatch', journal: 'ahead' },
    effective: { state: 'safety-stopped', armedBy: 'neither' },
    remedy: 'Confirm Live again, or choose Off, to repair the control state.',
  } as const;
  const reads: (AbortSignal | null | undefined)[] = [];
  const writes: unknown[] = [];
  let reply!: (value: Response) => void;
  let recover!: (value: Response) => void;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url === '/api/coord/stall-watch') return Promise.resolve(Response.json({}, { status: 404 }));
    if (url !== '/api/coord/collect-lane') return new Promise<never>(() => {});
    if (init?.method === 'POST') {
      writes.push(JSON.parse(String(init.body)));
      return new Promise<Response>(resolve => { reply = resolve; });
    }
    reads.push(init?.signal);
    if (reads.length > 2) return new Promise<Response>(resolve => { recover = resolve; });
    return Promise.resolve(Response.json(reads.length === 1 ? live : mismatch));
  });
  const group = () => within(screen.getByRole('group', { name: 'Collector' }));
  const radio = (name: string) => group().getByRole('radio', { name });
  await act(async () => { renderSettings('automation'); });
  expect(radio('Live')).toBeChecked();
  fireEvent.click(radio('Off'));
  await revisit(reads);
  expect(writes).toEqual([{ choice: 'off' }]);
  expect(reads).toHaveLength(2);
  expect(screen.getByText(/database and monotonic journal disagree/)).toBeInTheDocument();
  expect(radio('Off')).not.toBeChecked();
  expect(radio('Live')).not.toBeChecked();
  return {
    reads, writes, mismatch, radio,
    finish: () => act(async () => { reply(Response.json(off)); }),
    recover: () => act(async () => {
      recover(Response.json({ ...live, stored: { ...live.stored, generation: 5, updatedAt: 5000 },
        journal: { read: 'ok', max: 5 } }));
    }),
  };
}

function expectCollectorWarningOnIndex() {
  act(() => navigate('/settings'));
  const { coord, coordFrameSeen } = useFleetStore.getState();
  try {
    act(() => useFleetStore.setState({
      coord: { pause: 'clear', mail: 'clear', reclaim: 'clear', childReclaimAttention: [] }, coordFrameSeen: true,
    }));
    expect(screen.getByText(/Collector: Safety-stopped/)).toBeInTheDocument();
  } finally {
    act(() => useFleetStore.setState({ coord, coordFrameSeen }));
  }
}

it('shows the collector safety stop on the index while Off is pending', async () => {
  await collectorVisit();
  expectCollectorWarningOnIndex();
});

it('reconciles the collector mismatch while the Off response is withheld', async () => {
  const card = await collectorVisit();
  expect(peek(settingsKey('collect-lane'))?.raw).toEqual(card.mismatch);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(card.reads).toHaveLength(3);
  expect(card.reads[2]?.aborted).toBe(false);
  await card.recover();
  expect(card.radio('Live')).toBeChecked();
  expect(screen.queryByText(/database and monotonic journal disagree/)).toBeNull();
  expect(card.writes).toHaveLength(1);
});

// @promise OVD-S56
it('retains the collector warning and cached mismatch after the delayed Off reply', async () => {
  const card = await collectorVisit();
  await card.finish();
  expect(card.radio('Off')).not.toBeChecked();
  expect(card.radio('Live')).not.toBeChecked();
  expect(screen.getByText(/database and monotonic journal disagree/)).toBeInTheDocument();
  expect(peek(settingsKey('collect-lane'))?.raw).toEqual(card.mismatch);
  expectCollectorWarningOnIndex();
  expect(card.reads).toHaveLength(2);
  expect(card.writes).toHaveLength(1);
});

// @promise OVD-S57
it('lets a pending collector read resolve the warning after a delayed Off reply', async () => {
  const card = await collectorVisit();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(card.reads).toHaveLength(3);
  expect(card.reads[2]?.aborted).toBe(false);
  await card.finish();
  expect(card.reads[2]?.aborted).toBe(false);
  await card.recover();
  expect(card.radio('Live')).toBeChecked();
  expect(screen.queryByText(/database and monotonic journal disagree/)).toBeNull();
  expect(card.reads).toHaveLength(3);
  expect(card.writes).toHaveLength(1);
});

// @promise OVD-S61
it.fails('keeps shared status active without routine Automation reads on the index', async () => {
  const advance = startPollClock();
  const requests: string[] = [];
  await openAutomation(false, null, requests);
  await advance(120_000);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(requests).toContain('/api/coord/stall-watch');
  expect(requests).toContain('/api/coord/collect-lane');
  for (const name of Object.keys(controls)) expect(requests).not.toContain('/api/coord/' + name);
});

// @promise OVD-S62
it.fails('aborts pending Automation reads and stops routine refreshes on departure', async () => {
  const advance = startPollClock();
  const cards = Object.values(await openAutomation(false));
  for (const card of cards) card.holdNextRead();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(cards.map(card => card.reads[1]?.aborted)).toEqual([false, false, false]);
  act(() => navigate('/settings'));
  expect(cards.map(card => card.reads[1]?.aborted)).toEqual([true, true, true]);
  await advance(120_000);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  for (const card of cards) {
    expect(card.reads).toHaveLength(2);
    expect(card.writes).toEqual([]);
  }
});

// @promise OVD-S63
it.fails('refreshes each control once on return and rejects replies from the previous visit', async () => {
  const cards = await openAutomation(false);
  const late = Object.values(cards).map(card => card.holdNextRead());
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  for (const card of Object.values(cards)) expect(card.reads).toHaveLength(2);
  act(() => navigate('/settings'));
  await act(async () => { navigate('/settings/automation'); });
  for (const card of Object.values(cards)) expect(card.reads).toHaveLength(3);
  for (const finish of late) await finish(true);
  for (const card of Object.values(cards)) {
    expect(card.radio(false)).toBeChecked();
    expect(card.writes).toEqual([]);
  }
  expect(peek(settingsKey('dispatch-abandon'))?.raw).toEqual(cards['dispatch-abandon'].view());
});
