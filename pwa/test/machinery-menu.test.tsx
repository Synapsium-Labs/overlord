// The Machinery menu and the phone's More sheet (programme console C6; design 2026-12-15 §5.1, §6 calls 6 and 11).
//
// On a desk both skins' bars hold Projects, the Throne Room while its door is drawn, and a Machinery ▾ menu: a real menu button
// (`aria-haspopup="menu"`, a `role="menu"` of `role="menuitem"` rows, the arrow keys, Home, End, Escape and Tab) whose rows are
// the Machinery places' "Go to" doors, each with its count; the trigger carries none (call 6). On a phone the bar holds
// Projects, Waiting, the Throne Room, the Fleet, More and Search, and More opens a sheet of the same places. jsdom applies no
// media query, so the width is the frame's `useMediaQuery` answer (`atWidth`).
//
// MUTATION TABLE (RUN, each mutant on the working tree, this file with phone-bar and refined-shell, then restored; every one red):
//   M1 ArrowDown moves no focus ............................ "the arrow keys move along the rows …" (both skins)
//   M2 the rows lose `role="menuitem"` ..................... every desk case (18 red across the three files)
//   M3 a chosen row does not close its holder .............. "a row goes to its place and closes the menu …"; the More sheet case
//   M4 the button loses `aria-haspopup="menu"` ............. "the bar holds Projects and the menu …"
//   M5 no row is marked the page ........................... "a row goes to its place …"; phone-bar's current-place case
//   M6 the button never says it holds the page (`data-here`)  "a row goes to its place …"; refined-shell's current-tab case
//   M7 More opens nothing .................................. the More sheet cases (9 red)
//   M8 Waiting drawn on a desk again (`desk: false` dropped)  "the bar holds Projects and the menu …" (11 red)
//   M9 ArrowDown on the closed button opens nothing ......... "from the closed button, ArrowDown opens …"
//   M10 Home ignored ....................................... "the arrow keys move along the rows …"
//   M11 Shift+Tab leaves the menu open ..................... "Tab leaves the menu past its button …"
//   The places' own mutants (H6, H40 to H45) are the mutation floors' (`server/test/sim/homeSets.ts`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import { fleetSession } from './fleetFixture';
import { itemView, waitingView } from './ledgersFixture';

vi.mock('../src/lib/push', () => ({
  pushSupported: () => true,
  pushEnabled: async () => false,
  enablePush: async () => ({ status: 'enabled' }),
  disablePush: async () => {},
}));

const { App } = await import('../src/app');
const { navigate } = await import('../src/lib/router');
const { MACHINERY_PLACES } = await import('../src/lib/places');
const { ROUTES } = await import('../src/lib/routes');
const { setSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');

/** Every width query answered against one viewport width. */
function atWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1]))
      && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
  vi.stubGlobal('innerWidth', width);
}

/** Two sessions ask the operator, so the Inbox counts 2; one item waits, so Waiting counts 1. */
const ASKING = [fleetSession({ id: 'lane-a-ask-0', bucket: 'attention' }), fleetSession({ id: 'lane-a-ask-1', bucket: 'attention' })];

function mount(path: string): void {
  act(() => { navigate(path); });
  render(<App />);
  act(() => useFleetStore.setState({ conn: 'open', sessions: ASKING, fleetFrameSeen: true, waiting: waitingView({ items: [itemView({ id: 1 })] }) }));
}

/** The menu's rows as the operator reads them: each row's command and name. */
const MENU = ['go-runs|Runs', 'go-inbox|Inbox, 2 waiting for you', 'go-flows|Flows', 'go-archive|Archive', 'go-accounts|Accounts', 'go-docs|Docs'];
const rowsOf = (menu: HTMLElement): string[] =>
  within(menu).getAllByRole('menuitem').map((r) => `${r.getAttribute('data-command')}|${r.getAttribute('aria-label')}`);

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  act(() => { navigate('/fleet'); });
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], feed: [], runs: [], runsFrameSeen: false, fleetFrameSeen: false, waiting: null }));
  setSkin(REFINED);
});

for (const skin of [REFINED, INSTRUMENT] as const) {
  describe(`${skin}: the Machinery menu at a desk`, () => {
    beforeEach(() => { setSkin(skin); atWidth(1280); });

    const primary = (): HTMLElement => screen.getByRole('navigation', { name: 'Primary' });
    const trigger = (): HTMLElement => within(primary()).getByRole('button', { name: 'Machinery' });
    const menu = (): HTMLElement => screen.getByRole('menu', { name: 'Machinery' });

    it('the bar holds Projects and the menu; Waiting on you, Inbox and Runs are no longer its doors', () => {
      mount('/projects');
      const commands = [...primary().querySelectorAll('[data-command]')].map((d) => d.getAttribute('data-command'));
      expect(commands.filter((c) => c !== 'go-home')).toEqual(['go-projects']);
      // The lanes row under the line keeps its own door to Accounts (All accounts); the bar's line holds none of these.
      const line = [...document.querySelectorAll('header [data-command]')].filter((d) => d.closest('.accounts-strip') === null);
      for (const id of ['go-waiting', 'go-inbox', 'go-runs', 'go-flows', 'go-accounts', 'go-docs', 'go-archive']) {
        expect(line.filter((d) => d.getAttribute('data-command') === id), id).toEqual([]);
      }
      // The menu button follows the places, inside the Primary nav, a real menu button: closed, it names no count (call 6).
      expect(trigger()).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger()).toHaveAttribute('aria-expanded', 'false');
      expect(trigger().getAttribute('aria-label')).toBe('Machinery');
      expect(screen.queryByRole('menu')).toBeNull();
    });

    it('a click opens a menu of the Machinery places, in order, each its Go to door with its count, and focuses the first', async () => {
      mount('/projects');
      fireEvent.click(trigger());
      expect(trigger()).toHaveAttribute('aria-expanded', 'true');
      expect(rowsOf(menu())).toEqual(MENU);
      expect(MACHINERY_PLACES.map((p) => `go-${p.id}`)).toEqual(MENU.map((r) => r.split('|')[0]));
      for (const row of within(menu()).getAllByRole('menuitem')) expect(row).toHaveAttribute('tabindex', '-1');
      await waitFor(() => { expect(document.activeElement).toBe(within(menu()).getAllByRole('menuitem')[0]); });
    });

    it('the arrow keys move along the rows and wrap; Home and End go to the ends; Escape closes onto the button', async () => {
      mount('/projects');
      fireEvent.click(trigger());
      const rows = (): HTMLElement[] => within(menu()).getAllByRole('menuitem');
      await waitFor(() => { expect(document.activeElement).toBe(rows()[0]); });
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(rows()[1]);
      fireEvent.keyDown(document.activeElement!, { key: 'End' });
      expect(document.activeElement).toBe(rows()[5]);
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(document.activeElement, 'ArrowDown wraps to the first').toBe(rows()[0]);
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
      expect(document.activeElement, 'ArrowUp wraps to the last').toBe(rows()[5]);
      fireEvent.keyDown(document.activeElement!, { key: 'Home' });
      expect(document.activeElement).toBe(rows()[0]);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull(); });
      expect(document.activeElement).toBe(trigger());
    });

    it('Tab leaves the menu past its button, and Shift+Tab closes it onto the button', async () => {
      mount('/projects');
      fireEvent.click(trigger());
      await waitFor(() => { expect(document.activeElement).toBe(within(menu()).getAllByRole('menuitem')[0]); });
      // Tab: focus goes to the button, and the browser's own Tab moves on from it (the panel is portalled to the page's end).
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
      expect(document.activeElement).toBe(trigger());
      fireEvent.keyDown(trigger(), { key: 'Escape' });
      await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull(); });
      fireEvent.click(trigger());
      await waitFor(() => { expect(document.activeElement).toBe(within(menu()).getAllByRole('menuitem')[0]); });
      fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
      await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull(); });
      expect(document.activeElement).toBe(trigger());
    });

    it('from the closed button, ArrowDown opens on the first row and ArrowUp on the last', async () => {
      mount('/projects');
      trigger().focus();
      fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
      await waitFor(() => { expect(document.activeElement).toBe(within(menu()).getAllByRole('menuitem')[0]); });
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull(); });
      fireEvent.keyDown(trigger(), { key: 'ArrowUp' });
      await waitFor(() => { expect(document.activeElement).toBe(within(menu()).getAllByRole('menuitem')[5]); });
    });

    it('a row goes to its place and closes the menu; there its row is the current page and the button says it holds it', async () => {
      mount('/projects');
      expect(trigger()).not.toHaveAttribute('data-here');
      fireEvent.click(trigger());
      fireEvent.click(within(menu()).getByRole('menuitem', { name: 'Runs' }));
      expect(location.pathname).toBe('/runs');
      await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull(); });
      expect(trigger()).toHaveAttribute('data-here', '');
      // The button is no page: no door of the Primary nav says it is the page (the row inside does).
      expect(primary().querySelectorAll('[aria-current="page"]')).toHaveLength(0);
      fireEvent.click(trigger());
      const current = within(menu()).getAllByRole('menuitem').filter((r) => r.getAttribute('aria-current') === 'page');
      expect(current.map((r) => r.getAttribute('data-command'))).toEqual(['go-runs']);
      // Opened on a Machinery page, focus starts on that page's row.
      await waitFor(() => { expect(document.activeElement).toBe(current[0]); });
    });

    it('every old route still opens its page: /runs, /runs/<id>, /mail, /waiting, /flows, /archive, /accounts', () => {
      // `/waiting` is the list's old path since programme console C2: its row (`waiting-legacy`) replaces itself with the list's.
      for (const [path, id] of [['/runs', 'runs'], ['/runs/7', 'run'], ['/mail', 'inbox'], ['/waiting', 'waiting-legacy'], ['/flows', 'flows'], ['/archive', 'archive'], ['/accounts', 'accounts']] as const) {
        expect(ROUTES.find((r) => r.id === id)!.pattern.test(path), path).toBe(true);
      }
    });
  });
}

describe('the phone bar: Projects, Waiting, the Throne Room, the Fleet, More and Search', () => {
  const bar = (): HTMLElement => document.querySelector<HTMLElement>('nav.shell-phone-nav')!;
  for (const skin of [REFINED, INSTRUMENT] as const) {
    it(`${skin}: More opens a sheet of the Machinery places; a tap goes there and closes it`, async () => {
      setSkin(skin);
      atWidth(390);
      mount('/fleet');
      const more = within(bar()).getByRole('button', { name: 'More' });
      expect(more).toHaveAttribute('aria-haspopup', 'dialog');
      expect(more).toHaveAttribute('aria-expanded', 'false');
      expect(more.querySelector('.phone-bar-count'), 'More carries no count (call 6)').toBeNull();
      fireEvent.click(more);
      const sheet = await screen.findByRole('dialog', { name: 'Machinery' });
      const rows = [...sheet.querySelectorAll('[data-command]')].map((r) => `${r.getAttribute('data-command')}|${r.getAttribute('aria-label')}`);
      expect(rows).toEqual(MENU);
      fireEvent.click(within(sheet).getByRole('button', { name: 'Inbox, 2 waiting for you' }));
      expect(location.pathname).toBe('/mail');
      await waitFor(() => { expect(screen.queryByRole('dialog', { name: 'Machinery' })).toBeNull(); });
    });
  }
});
