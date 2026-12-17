// The Runs panel's suite reads (desktop polish wave 235; plan 2026-12-05 §3, the coordinator's ruling 2): one signals read per
// drawn work run, at most four in flight, each answer kept for the visit and read again only when its key moves.
import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RunSignals } from '../../shared/api';
import { api, type RunSignalsAnswer } from '../src/lib/api';
import { SUITE_READS_IN_FLIGHT, useRunSuites, type SuiteWant } from '../src/ledgers/useRunSuites';

const green = (id: number): RunSignalsAnswer =>
  ({ ok: true, signals: { runId: id, signals: { suite: { ok: true, value: 'green' }, failure: { ok: false, why: 'absent' } } } as RunSignals });

function harness() {
  const pending = new Map<number, { resolve: (a: RunSignalsAnswer) => void; reject: (e: unknown) => void }>();
  const calls: number[] = [];
  let flying = 0;
  let most = 0;
  const read = (id: number): Promise<RunSignalsAnswer> => {
    calls.push(id);
    flying += 1;
    most = Math.max(most, flying);
    return new Promise<RunSignalsAnswer>((resolve, reject) => {
      pending.set(id, { resolve: (a) => { flying -= 1; resolve(a); }, reject: (e) => { flying -= 1; reject(e); } });
    });
  };
  return { read, pending, calls, most: () => most };
}
const want = (ids: number[], key = 'working'): SuiteWant[] => ids.map((id) => ({ id, key }));

describe('useRunSuites', () => {
  it('never has more than four reads in flight, and starts the next as each settles', async () => {
    expect(SUITE_READS_IN_FLIGHT).toBe(4);
    const h = harness();
    const { result } = renderHook(() => useRunSuites(want([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), h.read));
    expect(h.calls).toEqual([1, 2, 3, 4]);
    expect(result.current.get(1)).toBe('reading');
    await act(async () => { h.pending.get(2)!.resolve(green(2)); });
    expect(h.calls).toEqual([1, 2, 3, 4, 5]);
    expect(result.current.get(2)).toBe('green');
    await act(async () => { for (const id of [1, 3, 4, 5]) h.pending.get(id)!.resolve(green(id)); });
    await act(async () => { for (const id of [6, 7, 8, 9]) h.pending.get(id)!.reject(new Error('down')); });
    await act(async () => { h.pending.get(10)!.resolve(green(10)); });
    expect(h.calls).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(h.most()).toBe(4);
    expect(result.current.get(6)).toBe('failed');
    expect(result.current.get(10)).toBe('green');
  });

  it('keeps an answer for the visit and reads again only when its key moves, keeping the last answer meanwhile', async () => {
    const h = harness();
    const { result, rerender } = renderHook(({ w }) => useRunSuites(w, h.read), { initialProps: { w: want([1]) } });
    await act(async () => { h.pending.get(1)!.resolve(green(1)); });
    rerender({ w: want([1]) });
    expect(h.calls).toEqual([1]);
    rerender({ w: want([1], 'awaiting-review') });
    expect(h.calls).toEqual([1, 1]);
    expect(result.current.get(1)).toBe('green');
  });

  it('reads a run only once it is wanted (a Finished row once drawn)', async () => {
    const h = harness();
    const { rerender } = renderHook(({ w }) => useRunSuites(w, h.read), { initialProps: { w: want([1]) } });
    expect(h.calls).toEqual([1]);
    rerender({ w: want([1, 7], 'done') });
    expect(h.calls).toEqual([1, 7]);
  });

  // Leaving the tab aborts what is still in flight (desktop polish wave 259, item 2): a reader that rejects with an AbortError
  // when its signal aborts, or at once when the signal arrives aborted, and otherwise settles only when the test says so.
  const abortError = (): Error => new DOMException('aborted', 'AbortError');
  function abortable() {
    const pending = new Map<number, (a: RunSignalsAnswer) => void>();
    const calls: number[] = [];
    const signals: AbortSignal[] = [];
    let live = 0;
    let most = 0;
    const read = (id: number, signal: AbortSignal): Promise<RunSignalsAnswer> => {
      calls.push(id);
      signals.push(signal);
      if (signal.aborted) return Promise.reject(abortError());
      live += 1;
      most = Math.max(most, live);
      return new Promise<RunSignalsAnswer>((resolve, reject) => {
        let settled = false;
        const settle = (): void => { if (!settled) { settled = true; live -= 1; } };
        signal.addEventListener('abort', () => { settle(); reject(abortError()); });
        pending.set(id, (a) => { settle(); resolve(a); });
      });
    };
    return { read, pending, calls, signals, most: () => most };
  }

  it('leaving aborts every read still in flight and starts none', async () => {
    const h = abortable();
    const { unmount } = renderHook(() => useRunSuites(want([1, 2, 3, 4, 5, 6]), h.read));
    expect(h.calls).toEqual([1, 2, 3, 4]);
    unmount();
    await act(async () => { await Promise.resolve(); });
    expect(h.signals).toHaveLength(4);
    expect(h.signals.every((s) => s.aborted)).toBe(true);
    expect(h.calls).toEqual([1, 2, 3, 4]);
  });

  it('the production reader hands api.runSignals the signal, and leaving aborts it', async () => {
    const spy = vi.spyOn(api, 'runSignals').mockImplementation(() => new Promise<RunSignalsAnswer>(() => {}));
    try {
      const { unmount } = renderHook(() => useRunSuites(want([1, 2, 3, 4, 5, 6])));
      expect(spy).toHaveBeenCalledTimes(4);
      const handed = spy.mock.calls.map((c) => c[1]?.signal);
      for (const s of handed) expect(s).toBeInstanceOf(AbortSignal);
      expect(handed.every((s) => s?.aborted === false)).toBe(true);
      unmount();
      expect(handed.every((s) => s?.aborted === true)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('under StrictMode every run is read again after the first mount\'s reads are aborted, and none shows failed', async () => {
    const h = abortable();
    const { result } = renderHook(() => useRunSuites(want([1, 2, 3, 4, 5, 6]), h.read), { wrapper: StrictMode });
    await act(async () => { await Promise.resolve(); });
    expect(h.calls).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(h.signals.slice(0, 4).every((s) => s.aborted)).toBe(true);
    expect(h.signals.slice(4).every((s) => !s.aborted)).toBe(true);
    await act(async () => { for (const id of [1, 2, 3, 4]) h.pending.get(id)!(green(id)); });
    await act(async () => { for (const id of [5, 6]) h.pending.get(id)!(green(id)); });
    expect(h.calls).toEqual([1, 2, 3, 4, 1, 2, 3, 4, 5, 6]);
    expect(h.most()).toBeLessThanOrEqual(4);
    for (const id of [1, 2, 3, 4, 5, 6]) expect(result.current.get(id)).toBe('green');
  });
});
