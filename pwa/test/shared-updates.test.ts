import { createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { UpdatesView } from '../../shared/api';
import { FleetChromeProvider, useChromeUpdatesIfMounted } from '../src/fleet/FleetChrome';
import type { UpdatesPoll } from '../src/fleet/useUpdatesView';
import { startPollClock } from './settingsPollClock';
import { navigate } from '../src/lib/router';
import { clearScreenCache, peek, settingsKey } from '../src/lib/screenCache';
import { SettingsDataProvider, useSettingsView } from '../src/screens/settings/SettingsDataProvider';
import { useFleetStore } from '../src/stores/fleet';
import { updatesView } from './settingsViewFixture';

const key = settingsKey('updates');
let previousPath: string;

beforeEach(() => {
  previousPath = location.pathname + location.search;
  clearScreenCache();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearScreenCache();
  navigate(previousPath);
});

// Keep the two real providers in app order. A held response can arrive even after cancellation.
function host(start: string, standalone = false) {
  const writes: string[] = [];
  const reads: { signal: AbortSignal | null | undefined; reply: (response: Response) => void }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') writes.push(url);
    return new Promise<Response>(reply => {
      if (url === '/api/updates') reads.push({ signal: init?.signal, reply });
    });
  });
  let shell: UpdatesPoll | undefined;
  let settings: UpdatesPoll | undefined;
  function Probe() {
    shell = useChromeUpdatesIfMounted();
    settings = useSettingsView()?.updates;
    return null;
  }
  function tree(path: string) {
    const page = createElement(SettingsDataProvider, { active: path.startsWith('/settings') }, createElement(Probe));
    return standalone ? page : createElement(FleetChromeProvider, { store: useFleetStore }, page);
  }
  navigate(start);
  const root = render(tree(start));
  return {
    reads, writes,
    shell: () => shell,
    settings: () => settings,
    visit(path: string) {
      act(() => { navigate(path); root.rerender(tree(path)); });
    },
    async answer(index: number, value: UpdatesView | Response) {
      await act(async () => { reads[index]!.reply(value instanceof Response ? value : Response.json(value)); });
    },
  };
}

it('keeps standalone Settings verification ordered and cancels it on departure', async () => {
  const app = host('/settings/updates', true);
  expect(app.shell()).toBeUndefined();
  expect(app.reads).toHaveLength(1);
  const first = updatesView();
  await app.answer(0, first);
  expect(app.settings()).toMatchObject({ view: first, seq: 1, failure: null });
  expect(peek(key)?.raw).toEqual(first);
  expect(app.settings()!.reload()).toBe(2);
  expect(peek(key)).toBeUndefined();
  expect(app.reads[1]?.signal?.aborted).toBe(false);
  app.visit('/');
  expect(app.reads[1]?.signal?.aborted).toBe(true);
  await app.answer(1, first);
  expect(peek(key)).toBeUndefined();
  expect(app.writes).toEqual([]);
});

it('keeps the shell reading across ordinary failures and forgets its cache on not-configured', async () => {
  const app = host('/');
  expect(app.settings()).toBeUndefined();
  const good = updatesView();
  await app.answer(0, good);
  for (const [index, error] of ['unsupported', 'not-configured'].entries()) {
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await app.answer(index + 1, Response.json({ error }, { status: 501 }));
    expect(app.shell()).toMatchObject({ view: good, seq: 1, failure: index ? 'not-configured' : 'failed' });
    expect(peek(key)?.raw).toEqual(index ? undefined : good);
  }
  expect(app.reads).toHaveLength(3);
  expect(app.writes).toEqual([]);
});

it('keeps the shell timer running outside Settings', async () => {
  const advance = startPollClock();
  const app = host('/');
  await app.answer(0, updatesView());
  await advance(59_999);
  expect(app.reads).toHaveLength(1);
  await advance(1);
  expect(app.reads).toHaveLength(2);
  await app.answer(1, updatesView());
  expect(app.shell()?.seq).toBe(2);
  expect(app.writes).toEqual([]);
});
