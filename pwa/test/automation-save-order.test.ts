// Exercise real Automation cards, their shared Settings provider and the normal API readers.
// Each simulated write applies immediately. The test controls when its reply reaches the card.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { navigate } from '../src/lib/router';
import { clearScreenCache, peek, settingsKey } from '../src/lib/screenCache';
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
  vi.unstubAllGlobals();
  clearScreenCache();
  navigate(path);
});

async function openAutomation(initial: boolean) {
  const cards = {
    'scope-sweep': endpoint('scope-sweep', initial),
    'delegation-adopt': endpoint('delegation-adopt', initial),
    'dispatch-abandon': endpoint('dispatch-abandon', initial),
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    for (const [name, card] of Object.entries(cards)) {
      if (url === '/api/coord/' + name) return card.request(init);
    }
    return new Promise<never>(() => {});
  });
  await act(async () => { renderSettings('automation'); });
  return cards;
}

async function revisit() {
  act(() => navigate('/settings'));
  expect(screen.getByRole('navigation', { name: 'Settings sections' })).toBeInTheDocument();
  act(() => navigate('/settings/automation'));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
}

it.each(cases)('reads a saved $control choice on return before the reply arrives (initial $initial)', async ({ control, initial }) => {
  const card = (await openAutomation(initial))[control];
  expect(card.radio(initial)).toBeChecked();
  await card.choose(!initial);
  expect(card.radio(initial)).toBeChecked();
  await revisit();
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
