// Programme console C2 (spec 2026-12-15 §5.1, §5.3, §5.4 item 1, §5.6): the All programmes scope's route and the old path's
// redirect, the item page's "Decide this yourself", and the bar's bell as the Waiting on you counter. Neutral names only
// (`prog-a`, `lane-a`): the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api } from '../src/lib/api';
import { ROUTES, callPath, matchRoute, routedHref, topRouteOf, waitingPath } from '../src/lib/routes';
import { WaitingRedirect } from '../src/ledgers/WaitingRoutes';
import { DECIDE_YOURSELF_WORD, ItemView } from '../src/ledgers/ItemView';
import { BELL_WORD, WaitingBell } from '../src/fleet/WaitingBell';
import { FleetChromeProvider } from '../src/fleet/FleetChrome';
import { placeBadge, useNavBadges } from '../src/fleet/navBadges';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { NOW, itemView, waitingView } from './ledgersFixture';

const makeSocket = (): WebSocket => ({ close() {}, set onopen(_v: unknown) {}, set onmessage(_v: unknown) {}, set onclose(_v: unknown) {}, set onerror(_v: unknown) {} }) as unknown as WebSocket;

beforeEach(() => { history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });

describe('the All programmes scope and the old path (spec §5.6)', () => {
  it('the list is `/programmes/all/waiting`, its filter and a call ride its query, and it is the Waiting place', () => {
    expect(matchRoute('/programmes/all/waiting')?.route.id).toBe('waiting');
    expect(matchRoute('/programmes/all/waiting/')?.route.id).toBe('waiting');
    expect(waitingPath()).toBe('/programmes/all/waiting');
    expect(waitingPath('prog-a')).toBe('/programmes/all/waiting?programme=prog-a');
    expect(callPath(7)).toBe('/programmes/all/waiting?call=7');
    expect(topRouteOf('/programmes/all/waiting')?.id).toBe('waiting');
    expect(ROUTES.find((r) => r.id === 'waiting')?.top).toBe(true);
  });

  it('`/waiting` and an item\'s `/waiting/<id>` still route, both under the Waiting place, so old links stay good', () => {
    expect(matchRoute('/waiting')?.route.id).toBe('waiting-legacy');
    expect(matchRoute('/waiting/12')?.route.id).toBe('item');
    expect(topRouteOf('/waiting')?.id).toBe('waiting');
    expect(topRouteOf('/waiting/12')?.id).toBe('waiting');
    expect(routedHref('/waiting?programme=prog-a')).toBe('/waiting?programme=prog-a');
    // Neither is offered as a place of its own: the palette's "Go to" and the bars read `top` rows.
    expect(ROUTES.find((r) => r.id === 'waiting-legacy')?.top).toBe(false);
  });

  it('`/waiting` replaces itself with the All programmes scope, its query kept, leaving no entry behind', async () => {
    history.replaceState(null, '', '/waiting?programme=prog-a');
    const before = history.length;
    render(<WaitingRedirect />);
    await waitFor(() => expect(location.pathname + location.search).toBe('/programmes/all/waiting?programme=prog-a'));
    expect(history.length).toBe(before);
  });
});

describe('"Decide this yourself" on the item page (spec §5.4 item 1)', () => {
  const show = (item = itemView(), onDecideYourself: () => Promise<void> = vi.fn(async () => {})) => {
    render(<ItemView item={item} onTick={vi.fn(async () => {})} onDismiss={vi.fn(async () => {})} programmeLive={true} now={NOW} onDecideYourself={onDecideYourself} />);
    return onDecideYourself;
  };
  const decide = (over: Parameters<typeof itemView>[0] = {}) => itemView({ kind: 'decide', options: ['rows', 'columns'], operatorClass: 'O3', ...over });

  it('is offered beside Mark done on an O3 item, and a tap sends it', async () => {
    const send = show(decide());
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: DECIDE_YOURSELF_WORD }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  });

  it('is offered on a do and a value item, and on one raised with no class', () => {
    for (const item of [itemView({ operatorClass: 'O5' }), itemView({ kind: 'value', operatorClass: 'none' }), decide({ operatorClass: undefined })]) {
      show(item);
      expect(screen.getByRole('button', { name: DECIDE_YOURSELF_WORD }), item.kind).toBeTruthy();
      cleanup();
    }
  });

  it('is never offered on an O1, O2 or O4 item, a class this build cannot read, or a secret', () => {
    for (const item of [decide({ operatorClass: 'O1' }), decide({ operatorClass: 'O2' }), decide({ operatorClass: 'O4' }), decide({ operatorClass: 'unknown' }),
      itemView({ kind: 'secret', secretSlot: 'api-key', operatorClass: 'O4' })]) {
      show(item);
      expect(screen.queryByRole('button', { name: DECIDE_YOURSELF_WORD }), `${item.kind} ${String(item.operatorClass)}`).toBeNull();
      cleanup();
    }
  });

  it('is not offered on an item being checked, a programme with no open run, or with no door to call', () => {
    show(decide({ state: 'checking', tickedAt: NOW }));
    expect(screen.queryByRole('button', { name: DECIDE_YOURSELF_WORD })).toBeNull();
    cleanup();
    render(<ItemView item={decide()} onTick={vi.fn(async () => {})} onDismiss={vi.fn(async () => {})} onDecideYourself={vi.fn(async () => {})} programmeLive={false} now={NOW} />);
    expect(screen.queryByRole('button', { name: DECIDE_YOURSELF_WORD })).toBeNull();
    cleanup();
    render(<ItemView item={decide()} onTick={vi.fn(async () => {})} onDismiss={vi.fn(async () => {})} programmeLive={true} now={NOW} />);
    expect(screen.queryByRole('button', { name: DECIDE_YOURSELF_WORD })).toBeNull();
  });

  it('a refusal is said on the item, in the console\'s words', async () => {
    const { ApiError } = await import('../src/lib/apiError');
    show(decide(), vi.fn(async () => { throw new ApiError(409, { ok: false, error: 'yours-to-decide' }); }));
    fireEvent.click(screen.getByRole('button', { name: DECIDE_YOURSELF_WORD }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/yours to decide/);
  });

  it('the api posts to the door with no body', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, item: decide({ state: 'withdrawn' }), callId: 3 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await api.decideYourself(12);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/items/12/decide-yourself');
    expect(init.method).toBe('POST');
    vi.unstubAllGlobals();
  });
});

describe('the bar\'s bell: the Waiting on you counter (spec §5.1, call 6)', () => {
  function mount(extra: ReactNode = null) {
    const store = createFleetStore({ makeSocket });
    let badge: number | null = null;
    function Door(): ReactNode { badge = placeBadge('waiting', useNavBadges()).count; return null; }
    render(<FleetChromeProvider store={store}><WaitingBell /><Door />{extra}</FleetChromeProvider>);
    return { store, badge: () => badge };
  }

  it('prints the Waiting door\'s own number, open items and questions alike, and names it', () => {
    const { store, badge } = mount();
    act(() => store.setState({
      waiting: waitingView({ items: [itemView({ id: 1 }), itemView({ id: 2 }), itemView({ id: 3, state: 'checking', tickedAt: NOW })] }),
      sessions: [fleetSession({ id: 'lane-a-1', bucket: 'attention' })], fleetFrameSeen: true, runs: [], runsFrameSeen: true,
    }));
    const bell = screen.getByRole('button', { name: `${BELL_WORD}, 3 waiting on you` });
    expect(bell.textContent).toContain('3');
    expect(badge()).toBe(3);
  });

  it('says only its word before the list is heard and with nothing waiting, and prints no count', () => {
    const { store } = mount();
    expect(screen.getByRole('button', { name: BELL_WORD }).querySelector('.bell-count')).toBeNull();
    act(() => store.setState({ waiting: waitingView(), sessions: [], fleetFrameSeen: true, runs: [], runsFrameSeen: true }));
    expect(screen.getByRole('button', { name: BELL_WORD }).querySelector('.bell-count')).toBeNull();
  });

  it('opens the All programmes scope of the one list', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: BELL_WORD }));
    expect(location.pathname).toBe('/programmes/all/waiting');
  });
});
