import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Drive a real poll interval without waiting for wall time. Start before mounting the reader. */
export function startPollClock() {
  vi.useFakeTimers();
  return async (ms: number) => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  };
}
