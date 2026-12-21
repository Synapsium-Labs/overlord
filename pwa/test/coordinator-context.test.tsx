import { createElement } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SessionScreen } from '../src/screens/SessionScreen';
import { createFleetStore } from '../src/stores/fleet';
import { useProjectsStore } from '../src/stores/projects';
import { createSessionStore } from '../src/stores/session';
import { served } from './wirePairing';
import { run, sess } from './rollupFixture';
import { withRunBinding } from './runBindingFixture';
import { itemView, waitingView } from './ledgersFixture';

// @promise OVD-S67
it.fails('resolve ownership by binding and project membership despite an older claim', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'Delivery', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'coord';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] },
      products: { state: 'answered', at: 1, value: { ok: true, unassigned: [], products: [{
        id: 4, name: 'Operations', createdAt: 0, repositories: [], poolOf: null, trackerOf: null,
        programmes: [{ slug: row.slug, title: row.title, state: 'active', homeProject: null }],
        counts: { repositories: 0, programmes: 1, liveProgrammes: 1, openRuns: 0 },
      }] } }  });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    expect(header.querySelector('a[href="/projects/4"]')?.textContent).toContain('Operations');
    expect(header.querySelector('a[href="/programmes/current"]')?.textContent).toContain(row.title);
    fireEvent.click(document.querySelector('.overview-handle')!);
    expect(document.querySelectorAll('a[href="/programmes/current"]').length).toBeGreaterThan(1);
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});

// @promise OVD-S68
it.fails('scope waiting requests to the bound programme', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'Delivery', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'coord';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] }, });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true,
      waiting: waitingView({ items: [itemView({ id: 1, program: 'current', neededBy: 'blocking' }), itemView({ id: 2, program: 'other', neededBy: 'blocking' })] }) });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    const link = header.querySelector('a[href="/programmes/current/waiting"]');
    expect(link?.textContent?.trim()).toBe('1');
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});

// @promise OVD-S69
it.fails('withhold navigation on conflicting bindings and stale reads', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'Delivery', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'coord';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] }, });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    expect(header.querySelector('a[href="/programmes/current"]')).toBeTruthy();
    act(() => useProjectsStore.setState({ programmes: { state: 'answered', at: 2, value: [row, { ...row, slug: 'other' }] } }));
    expect(header.querySelector('a[href^="/programmes/"]')).toBeNull();
    act(() => useProjectsStore.setState({ programmes: { state: 'loading' } }));
    expect(header.querySelector('a[href^="/programmes/"]')).toBeNull();
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});

// @promise OVD-S70
it.fails('explain handover without transferring the draft or focus', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'Delivery', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'coord';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] }, });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    const draft = document.querySelector('textarea')!;
    fireEvent.change(draft, { target: { value: 'still composing' } });
    draft.focus();
    act(() => useProjectsStore.setState({ programmes: { state: 'answered', at: 2, value: [{ ...row, boundSession: 'replacement' }] } }));
    expect(document.body.textContent).toMatch(/handed over|now coordinates|now coordinated/i);
    expect(document.activeElement).toBe(draft);
    expect(draft.value).toBe('still composing');
    expect(header.querySelector('a[href="/programmes/current"]')).toBeNull();
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});

// @promise OVD-S71
it.fails('retain a worker’s bound programme', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'Delivery', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'worker';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] }, });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    fireEvent.click(document.querySelector('.overview-handle')!);
    expect(document.querySelector('a[href="/programmes/port-api"]')).toBeTruthy();
    expect(header.querySelector('a[href="/programmes/current"]')).toBeNull();
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});

// @promise OVD-S72
it.fails('retain a long programme name on a focusable return link', () => {
  const previous = useProjectsStore.getState();
  const row = { slug: 'current', title: 'A very long programme name for a narrow conversation header with a meaningful ending', boundSession: 'coord', currentWave: null, waveOf: null,
    claimedBy: null, waves: { working: 0, waiting: 0, queued: 0, done: 0, failed: 0 }, lastMoveAt: null, ending: null };
  const makeSocket = (): WebSocket => ({ close() {} }) as WebSocket;
  const id = 'coord';
  const store = served(createSessionStore(id, { makeSocket }));
  const fleet = createFleetStore({ makeSocket });
  const runs = [run(10, 'coord', 'worker', { state: 'working', programTitle: row.title })];
  const sessions = withRunBinding([sess('coord', 'repo', { role: 'coordinator' }), sess('worker', 'repo', { role: 'child' })], runs);
  try {
    useProjectsStore.setState({ programmes: { state: 'answered', at: 1, value: [row] }, });
    fleet.setState({ sessions, runs, conn: 'open', fleetFrameSeen: true, runsFrameSeen: true });
    store.setState({ uuid: 'u', status: 'idle' });
    render(createElement(SessionScreen, { id, store, fleet }));
    const header = document.querySelector('.chat-head')!;
    const link = header.querySelector<HTMLAnchorElement>('a[href="/programmes/current"]')!;
    expect(link).toBeTruthy();
    link.focus();
    expect(document.activeElement).toBe(link);
    expect(link.textContent).toContain(row.title);
    expect(link.tabIndex).toBe(0);
  } finally {
    cleanup();
    useProjectsStore.setState(previous);
  }
});
