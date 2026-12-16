// The fleet list's one read of the board's programmes (left-panel-programme-first, wave 250, Task 5). `FleetProgrammesRead`
// (the screen's, in `screens/`; no `fleet/` file imports from there, ARCH-05) calls `usePrograms` once, with the store's runs
// frame as `live` and "has the runs frame been heard" as `seen`, and gives the answer to whoever reads one slug through
// `useFleetProgramme` and the open cards through `useFleetProgrammeCards`. The reader is a stub, so each case counts reads.
// Placeholders only: programmes `billing` and `search-index`, project `project-a`, session `lane-a`.
import { createElement, memo, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { ProgrammeRow, ProgrammesAnswer, RunSummary } from '../../shared/api';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { useFleetProgramme, useFleetProgrammeCards } from '../src/fleet/FleetProgrammes';
import { FleetProgrammesRead } from '../src/screens/FleetProgrammesRead';
import type { ProgrammesReader } from '../src/screens/usePrograms';
import { run } from './rollupFixture';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const row = (slug: string, done: number, over: Partial<ProgrammeRow> = {}): ProgrammeRow => ({
  slug, title: slug, currentWave: null, waveOf: 8, claimedBy: 'lane-a-coord',
  waves: { working: 0, waiting: 0, queued: 0, done, failed: 0 }, lastMoveAt: null, ending: null, ...over,
});
const answerOf = (...programmes: ProgrammeRow[]): ProgrammesAnswer =>
  ({ ok: true, programmes, closedToday: { operator: 0, sweep: 0, coordinator: 0 } });

const newStore = (): FleetStore => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
});

/** A runs frame as the socket delivers it: fresh objects every time. */
const frame = (store: FleetStore, runs: RunSummary[]): void => {
  act(() => { store.setState({ runsFrameSeen: true, runs }); });
};
const settle = async (): Promise<void> => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

/** A reader answering each call from the queue, the last one repeating. */
const reader = (...answers: (ProgrammesAnswer | Error)[]) => {
  let n = 0;
  const read = vi.fn<ProgrammesReader>(async () => {
    const a = answers[Math.min(n, answers.length - 1)]!;
    n += 1;
    if (a instanceof Error) throw a;
    return a;
  });
  return read;
};

const wrap = (store: FleetStore, read: ProgrammesReader) =>
  ({ children }: { children?: ReactNode }): ReactNode =>
    createElement(FleetProgrammesRead, { store, read }, children);

describe('the fleet list reads the board\'s programmes once', () => {
  it('one read on mount, however many readers sit under the provider', async () => {
    const store = newStore();
    const read = reader(answerOf(row('billing', 3)));
    const { result } = renderHook(() => [useFleetProgramme('billing'), useFleetProgramme('search-index')] as const, { wrapper: wrap(store, read) });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current[0]?.waves.done).toBe(3);
    expect(result.current[1]).toBeUndefined();
  });

  it('a frame that moves no run\'s state reads nothing more', async () => {
    const store = newStore();
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing' })]);
    const read = reader(answerOf(row('billing', 3)));
    renderHook(() => useFleetProgramme('billing'), { wrapper: wrap(store, read) });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    // The same run, a fresh object, a field that is not its state.
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', unreadMail: 2 })]);
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('a run\'s state change reads once', async () => {
    const store = newStore();
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'dispatched' })]);
    const read = reader(answerOf(row('billing', 3)), answerOf(row('billing', 4)));
    const { result } = renderHook(() => useFleetProgramme('billing'), { wrapper: wrap(store, read) });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'working' })]);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current?.waves.done).toBe(4);
  });

  it('a read made before the runs frame was heard waits on it: the frame\'s runs do not read until it lands', async () => {
    const store = newStore();
    store.setState({ runsFrameSeen: false, runs: [run(10, 'lane-a-coord', 'lane-a', { program: 'billing' })] });
    const read = reader(answerOf(row('billing', 3)));
    renderHook(() => useFleetProgramme('billing'), { wrapper: wrap(store, read) });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing' })]);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('a failed read after a good one keeps the good rows', async () => {
    const store = newStore();
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'dispatched' })]);
    const read = reader(answerOf(row('billing', 3)), new Error('network down'));
    const { result } = renderHook(() => useFleetProgramme('billing'), { wrapper: wrap(store, read) });
    await settle();
    expect(result.current?.waves.done).toBe(3);
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'working' })]);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current?.waves.done).toBe(3);
  });

  it('outside a provider the hook answers undefined', () => {
    const { result } = renderHook(() => useFleetProgramme('billing'));
    expect(result.current).toBeUndefined();
  });

  it('outside a provider the cards hook answers undefined, which the list reads as no cards', () => {
    const { result } = renderHook(() => useFleetProgrammeCards());
    expect(result.current).toBeUndefined();
  });

  it('before any answer the hook answers undefined', () => {
    const store = newStore();
    const read = vi.fn<ProgrammesReader>(() => new Promise<ProgrammesAnswer>(() => {}));
    const { result } = renderHook(() => useFleetProgramme('billing'), { wrapper: wrap(store, read) });
    expect(result.current).toBeUndefined();
  });

  it('a leaf reading one slug draws again on a new answer; a sibling that reads nothing does not; a frame with the same answer moves neither', async () => {
    const store = newStore();
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'dispatched' })]);
    const read = reader(answerOf(row('billing', 3)), answerOf(row('billing', 4)));
    const renders = { leaf: 0, sibling: 0 };
    const Leaf = memo(function Leaf(): ReactNode {
      renders.leaf += 1;
      return createElement('span', { 'data-testid': 'leaf' }, String(useFleetProgramme('billing')?.waves.done ?? '-'));
    });
    const Sibling = memo(function Sibling(): ReactNode {
      renders.sibling += 1;
      return createElement('span', null, 'sibling');
    });
    // Both elements are made once, outside the provider's render, so only a context change can draw them again.
    const tree = createElement(FleetProgrammesRead, { store, read }, createElement(Leaf), createElement(Sibling));
    const { getByTestId } = render(tree);
    await settle();
    expect(getByTestId('leaf').textContent).toBe('3');
    const afterFirst = { ...renders };

    // A frame that moves no state: the provider is drawn again (it reads the runs), the answer is the same object.
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'dispatched', unreadMail: 1 })]);
    await settle();
    expect(renders).toEqual(afterFirst);

    // A state change: a new answer reaches the leaf and no one else.
    frame(store, [run(10, 'lane-a-coord', 'lane-a', { program: 'billing', state: 'working' })]);
    await settle();
    expect(getByTestId('leaf').textContent).toBe('4');
    expect(renders.leaf).toBeGreaterThan(afterFirst.leaf);
    expect(renders.sibling).toBe(afterFirst.sibling);
  });
});
