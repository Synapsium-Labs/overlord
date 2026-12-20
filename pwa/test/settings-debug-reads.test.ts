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
