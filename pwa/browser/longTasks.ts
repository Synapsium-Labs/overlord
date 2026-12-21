// The long tasks a browser case measures, and only those (the Runs & claims tab's flake on a CI runner, 229 ms against 200 ms).
// The observer is installed before the app boots and asks for buffered entries, so it also hears the app's own boot and first
// paint. Its callbacks arrive later than the tasks they report, so emptying its list before an act does not drop the boot's: an
// entry can land after the emptying. So each entry keeps its start, the case marks the page's clock just before its own work
// begins (`performance.now()`, then a yield, so the act runs in a task that starts after the mark), and only a task that starts
// at or after the mark is measured.

/** One long task the page saw: when it started and how long it ran, on the page's clock. */
export interface LongTask { readonly start: number; readonly duration: number }

/** The page's long tasks, on `window.__longTasks`. Passed to `addInitScript`, so it runs in the page and is self-contained. */
export const observeLongTasks = (): void => {
  const w = window as unknown as { __longTasks: { start: number; duration: number }[] };
  w.__longTasks = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__longTasks.push({ start: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: true });
  } catch { /* no long-task timing in this build: the list stays empty */ }
};

/** The durations of the tasks that started at or after `mark`: the case's own work, never the boot's. */
export const longTasksFrom = (tasks: readonly LongTask[], mark: number): number[] =>
  tasks.filter((t) => t.start >= mark).map((t) => t.duration);
