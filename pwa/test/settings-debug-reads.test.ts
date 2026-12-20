// Settings diagnostics (#5366). Exercise the real Settings frame across route changes.
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { clearScreenCache, peek, settingsKey } from '../src/lib/screenCache';
import { useFleetStore } from '../src/stores/fleet';
import { SettingsDataProvider, useSettingsView } from '../src/screens/settings/SettingsDataProvider';
import { SettingsScreen } from '../src/screens/settings/SettingsFrame';
import { renderSettings } from './settingsHost';

const fresh = { ok: true, testbox: {
  state: 'off', switch: 'off', reasons: [], summary: 'Current visit', at: 2000,
  host: null, box: null, counts: null,
} } as const;
const testboxRead = () => vi.mocked(api.testbox);
const settle = async () => { await act(async () => {}); };

beforeEach(() => {
  clearScreenCache();
  const never = (): Promise<never> => new Promise(() => {});
  vi.stubGlobal('fetch', vi.fn(never));
  vi.spyOn(api, 'updates').mockImplementation(never);
  vi.spyOn(api, 'stallWatch').mockImplementation(never);
  vi.spyOn(api, 'collectLane').mockImplementation(never);
  vi.spyOn(api, 'dispatchAbandon').mockImplementation(never);
  vi.spyOn(api, 'testbox').mockImplementation(never);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearScreenCache();
  navigate('/');
});

function timedViewport(desk: boolean) {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: desk && q.includes('min-width: 900px'), media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  return (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

function stoppedCollector() {
  const { coord, coordFrameSeen } = useFleetStore.getState();
  const row = () => document.querySelector<HTMLElement>('a[data-section="automation"]')!;
  vi.mocked(api.stallWatch).mockRejectedValue(new Error('stall unavailable'));
  vi.mocked(api.collectLane).mockResolvedValue({
    stored: { read: 'row', choice: 'live', fleetNodeId: 'node-a', markerRetiredAt: 1500, generation: 5, updatedAt: 2000 },
    journal: { read: 'ok', max: 4 },
    control: { state: 'mismatch', journal: 'behind' },
    effective: { state: 'safety-stopped', armedBy: 'neither' },
    marker: { listing: 'absent', latch: 'set' },
    node: { state: 'known', nodeId: 'node-a', measuredAt: 1000, stored: 'this' },
    caps: { collect: true, reclaimPause: true },
    attention: { wouldCollect: 0, held: 0, boxLines: 0 },
    remedy: 'Confirm Live again, or choose Off, to repair the control state.',
    notice: null,
  });
  const marker = (reclaim: 'clear' | 'set') => useFleetStore.setState({
    coord: { pause: 'clear', mail: 'clear', reclaim, childReclaimAttention: [] }, coordFrameSeen: true,
  });
  marker('clear');
  return {
    row,
    pause: () => act(() => marker('set')),
    restore: () => act(() => useFleetStore.setState({ coord, coordFrameSeen })),
  };
}

// Capture the same refresh callback a write keeps while its page unmounts.
function visitDebug() {
  let reload!: () => void;
  function Probe() {
    const view = useSettingsView();
    if (view) reload = view.testbox.reload;
    return null;
  }
  navigate('/settings/debug');
  render(createElement(SettingsDataProvider, { active: true }, createElement(Probe), createElement(SettingsScreen)));
  return { get reload() { return reload; } };
}

describe('Settings test box controls', () => {
  it('keeps cleanup pause above a collector safety stop', async () => {
    const collector = stoppedCollector();
    try {
      renderSettings(null);
      const status = await within(collector.row()).findByText(/Collector: Safety-stopped/);
      expect(status).toHaveAttribute('data-tone', 'amber');
      collector.pause();
      expect(collector.row()).toHaveTextContent('Cleanup paused');
    } finally {
      collector.restore();
    }
  });

  it('reads once on entry and once at thirty seconds, including after a same-route render', async () => {
    const advance = timedViewport(false);
    const testbox = testboxRead().mockResolvedValue(fresh);
    renderSettings('debug');
    await advance(0);
    expect(testbox).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Current visit/)).toBeInTheDocument();
    expect(peek(settingsKey('testbox'))?.raw).toEqual(fresh);
    act(() => navigate('/settings/debug'));
    await advance(29_999);
    expect(testbox).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(testbox).toHaveBeenCalledTimes(2);
  });

  it('refreshes once on visibility after navigating into Debug', async () => {
    const testbox = testboxRead().mockResolvedValue(fresh);
    renderSettings(null);
    act(() => navigate('/settings/debug'));
    await settle();
    expect(testbox).toHaveBeenCalledTimes(1);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await settle();
    expect(testbox).toHaveBeenCalledTimes(2);
  });

  it('keeps the last answer on an ordinary return and refreshes on demand', async () => {
    const testbox = testboxRead().mockResolvedValueOnce(fresh);
    const debug = visitDebug();
    await screen.findByText(/Current visit/);
    act(() => navigate('/settings/appearance'));
    act(() => navigate('/settings/debug'));
    expect(screen.getByText(/Current visit/)).toBeInTheDocument();
    const before = testbox.mock.calls.length;
    act(() => debug.reload());
    expect(testbox).toHaveBeenCalledTimes(before + 1);
  });
});

// @promise OVD-S14
it.fails.each([false, true])('keeps the index and Appearance quiet across two intervals and visibility (desktop %s)', async (desk) => {
  const advance = timedViewport(desk);
  const testbox = testboxRead();
  renderSettings(null);
  const atIndex = testbox.mock.calls.length;
  act(() => navigate('/settings/appearance'));
  await advance(60_000);
  const afterTwoIntervals = testbox.mock.calls.length;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect([atIndex, afterTwoIntervals, testbox.mock.calls.length]).toEqual([0, 0, 0]);
});

// @promise OVD-S15
it.fails('starts the thirty-second interval when Debug opens after time on the index', async () => {
  const advance = timedViewport(false);
  const testbox = testboxRead().mockResolvedValue(fresh);
  renderSettings(null);
  await advance(5000);
  act(() => navigate('/settings/debug'));
  await advance(0);
  const entry = testbox.mock.calls.length;
  await advance(29_999);
  const before = testbox.mock.calls.length;
  await advance(1);
  expect([entry, before, testbox.mock.calls.length]).toEqual([1, 1, 2]);
});

// @promise OVD-S16
it.fails('aborts on Back and stays idle for sixty seconds', async () => {
  const advance = timedViewport(false);
  renderSettings('debug');
  const calls = testboxRead().mock.calls;
  const signal = calls[0]?.[0]?.signal;
  act(() => screen.getByRole('button', { name: 'Back to Settings' }).click());
  const aborted = signal?.aborted;
  await advance(60_000);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect([aborted, calls.length]).toEqual([true, 1]);
});

// @promise OVD-S17
it.fails('keeps the new visit on screen and in cache when a cancelled read resolves late', async () => {
  let finish!: (value: Awaited<ReturnType<typeof api.testbox>>) => void;
  const testbox = testboxRead().mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValue(fresh);
  renderSettings('debug');
  act(() => navigate('/settings'));
  act(() => navigate('/settings/debug'));
  await settle();
  expect(testbox).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/Current visit/)).toBeInTheDocument();
  await act(async () => { finish({ ok: true, testbox: null }); });
  expect(screen.getByText(/Current visit/)).toBeInTheDocument();
  expect(peek(settingsKey('testbox'))?.raw).toEqual(fresh);
});

// @promise OVD-S18
it.fails('shows the amber safety stop without fetching test box data', async () => {
  const collector = stoppedCollector();
  try {
    renderSettings(null);
    const status = await within(collector.row()).findByText(/Collector: Safety-stopped/);
    expect(status).toHaveAttribute('data-tone', 'amber');
    expect(testboxRead()).not.toHaveBeenCalled();
  } finally {
    collector.restore();
  }
});

// @promise OVD-S19
it.fails('invalidates a write settled on Appearance through a pending and failed return read', async () => {
  const key = settingsKey('testbox');
  let fail!: (error: Error) => void;
  const testbox = testboxRead().mockResolvedValueOnce(fresh)
    .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }))
    .mockResolvedValue({ ok: true, testbox: null });
  const debug = visitDebug();
  await screen.findByText(/Current visit/);
  expect(peek(key)?.raw).toEqual(fresh);
  const reload = debug.reload;
  act(() => navigate('/settings/appearance'));
  act(() => reload());
  expect(peek(key)).toBeUndefined();
  const away = testbox.mock.calls.length;
  act(() => navigate('/settings/debug'));
  const pending = screen.queryByText(/Current visit/) !== null;
  expect(testbox).toHaveBeenCalledTimes(2);
  await act(async () => { fail(new Error('unavailable')); });
  const stale = screen.queryByText(/Current visit/) !== null;
  const unread = screen.queryByText('The test box status could not be read.') !== null;
  expect(peek(key)).toBeUndefined();
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await screen.findByText('The server has not checked the test box yet.');
  expect(peek(key)?.raw).toEqual({ ok: true, testbox: null });
  expect({ away, pending, stale, unread }).toEqual({ away: 1, pending: false, stale: false, unread: true });
});
