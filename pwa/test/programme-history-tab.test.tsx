// Programme console C4 (plan 2026-12-16-programme-console-c4.md): the History tab and its words. The page read is a test's; the
// tab draws what the server answered, in its order, each row linking to its object, and asks the server again for a filter, an
// older page or a Refresh.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProgrammeHistoryEvent } from '../../shared/programmeLifecycle';
import { ProgrammeHistoryTab, type ReadHistory } from '../src/ledgers/ProgrammeHistoryTab';
import { HISTORY_FILTERS, HISTORY_TEXT, historyHref, historyLine, kindsOf, readHistoryPage, type HistoryLinks } from '../src/ledgers/programmeHistoryWords';

afterEach(cleanup);

const T = Date.now() - 3_600_000;
const LINKS: HistoryLinks = { run: (id) => `/runs/${id}`, epic: (key) => `/programmes/prog-a/epics/${key}`,
  item: (id) => `/waiting/${id}`, call: (id) => `/waiting?call=${id}` };
const life: ProgrammeHistoryEvent = { kind: 'lifecycle', at: T + 6, cursor: `${T + 6}.0.1`, line: { source: 'programme', at: T + 6, program: 'prog-a',
  edge: 'pause', fromState: 'active', toState: 'paused', actorKind: 'operator', actor: 'device:a', why: 'hold on', session: null, detail: null } };
const run: ProgrammeHistoryEvent = { kind: 'run', at: T + 5, cursor: `${T + 5}.1.2`, line: { source: 'run', at: T + 5, runId: 7, wave: 2, kind: 'work',
  fromState: 'dispatched', toState: 'working', actor: 'coordinator' } };
const cp: ProgrammeHistoryEvent = { kind: 'checkpoint', at: T + 4, cursor: `${T + 4}.2.3`, checkpoint: { id: 3, key: 'C1', title: 'First proof', epicKey: 'E1' } };
const item: ProgrammeHistoryEvent = { kind: 'item', at: T + 3, cursor: `${T + 3}.4.9`,
  item: { id: 9, title: 'Pick a name', step: 'settled', itemKind: 'decide', class: 'O2', outcome: 'withdrawn' } };
const call: ProgrammeHistoryEvent = { kind: 'call', at: T + 2, cursor: `${T + 2}.5.4`, call: { id: 4, class: 'big', chosen: 'option two', runId: 7 } };
const page = (events: ProgrammeHistoryEvent[], next: string | null) => ({ ok: true, slug: 'prog-a', events, next });

describe('programmeHistoryWords', () => {
  it('reads a page, tells an older server\'s whole story from it, and refuses another programme\'s or a malformed answer', () => {
    expect(readHistoryPage(page([life, run], 'c'), 'prog-a')).toEqual({ kind: 'page', events: [life, run], next: 'c' });
    expect(readHistoryPage({ ok: true, slug: 'prog-a', history: [] }, 'prog-a')).toEqual({ kind: 'older-server' });
    expect(readHistoryPage(page([life], null), 'prog-b')).toEqual({ kind: 'unreadable' });
    expect(readHistoryPage({ ok: true, slug: 'prog-a', events: 'x', next: null }, 'prog-a')).toEqual({ kind: 'unreadable' });
    expect(readHistoryPage({ ok: true, slug: 'prog-a', events: [], next: 5 }, 'prog-a')).toEqual({ kind: 'unreadable' });
    // A kind this build does not know (a newer server's) is left out, never drawn as another kind.
    expect(readHistoryPage(page([{ kind: 'mail', at: 1, cursor: 'x' } as never, call], null), 'prog-a')).toEqual({ kind: 'page', events: [call], next: null });
  });

  it('each kind has its line and its link: run page, epic page, item page, the call\'s address; a lifecycle edge none', () => {
    expect(historyLine(life)).toEqual({ text: 'Paused (active → paused)', detail: 'hold on (device:a)' });
    expect(historyLine(run).text).toBe('Run 7 (wave 2, work): dispatched → working');
    expect(historyLine(cp)).toEqual({ text: 'Checkpoint C1 met: First proof', detail: 'in epic E1' });
    expect(historyLine(item)).toEqual({ text: 'Item withdrawn: Pick a name', detail: 'decide, O2' });
    expect(historyLine(call)).toEqual({ text: 'Call recorded (big): option two', detail: 'run 7' });
    expect([life, run, cp, item, call].map((e) => historyHref(e, LINKS)))
      .toEqual([null, '/runs/7', '/programmes/prog-a/epics/E1', '/waiting/9', '/waiting?call=4']);
  });

  it('All asks every kind; one filter asks its own', () => {
    expect(HISTORY_FILTERS.map((f) => f.key)).toEqual(['all', 'lifecycle', 'run', 'checkpoint', 'item', 'call']);
    expect(kindsOf('all')).toBeNull();
    expect(kindsOf('item')).toEqual(['item']);
  });
});

describe('ProgrammeHistoryTab', () => {
  it('draws the server\'s page in its order, each row linking to its object', async () => {
    const read = vi.fn<ReadHistory>(async () => page([life, run, cp, item, call], null));
    render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={read} />);
    await screen.findByText('Paused (active → paused)');
    const rows = [...document.querySelectorAll('.phist-row')];
    expect(rows.map((r) => r.getAttribute('data-kind'))).toEqual(['lifecycle', 'run', 'checkpoint', 'item', 'call']);
    expect(rows.map((r) => r.querySelector('a')?.getAttribute('href') ?? null))
      .toEqual([null, '/runs/7', '/programmes/prog-a/epics/E1', '/waiting/9', '/waiting?call=4']);
    expect(read).toHaveBeenCalledWith('prog-a', { limit: 50, before: null, kinds: null });
    expect(screen.queryByRole('button', { name: HISTORY_TEXT.more })).toBeNull();
  });

  it('a filter asks the server again with its kind, and says when nothing of that kind happened', async () => {
    const read = vi.fn<ReadHistory>(async (_s, q) => page(q.kinds === null ? [life, call] : [], null));
    render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={read} />);
    await screen.findByText('Paused (active → paused)');
    fireEvent.click(screen.getByRole('button', { name: 'Calls' }));
    await screen.findByText(HISTORY_TEXT.emptyFiltered);
    expect(read).toHaveBeenLastCalledWith('prog-a', { limit: 50, before: null, kinds: ['call'] });
    expect(screen.getByRole('button', { name: 'Calls' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('Load older asks for the page before the last one and adds it under; a failed one keeps the rows and says so', async () => {
    let fail = false;
    const read = vi.fn<ReadHistory>(async (_s, q) => {
      if (q.before === null) return page([life, run], 'cursor-1');
      if (fail) throw new Error('down');
      return page([cp], null);
    });
    render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={read} />);
    fireEvent.click(await screen.findByRole('button', { name: HISTORY_TEXT.more }));
    await screen.findByText('Checkpoint C1 met: First proof');
    expect(read).toHaveBeenLastCalledWith('prog-a', { limit: 50, before: 'cursor-1', kinds: null });
    expect(document.querySelectorAll('.phist-row')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: HISTORY_TEXT.more })).toBeNull();
    cleanup();
    fail = true;
    render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={read} />);
    fireEvent.click(await screen.findByRole('button', { name: HISTORY_TEXT.more }));
    await screen.findByText(HISTORY_TEXT.moreFailed);
    expect(document.querySelectorAll('.phist-row')).toHaveLength(2);
    expect(screen.getByRole('button', { name: HISTORY_TEXT.more })).toBeTruthy();
  });

  it('an older server says the history needs a newer one; a failed read says so with Try again; Refresh reads again', async () => {
    const older = render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={async () => ({ ok: true, slug: 'prog-a', history: [] })} />);
    await screen.findByText(HISTORY_TEXT.olderServer);
    older.unmount();
    let n = 0;
    const read = vi.fn<ReadHistory>(async () => { n += 1; if (n === 1) throw new Error('down'); return page([life], null); });
    const view = render(<ProgrammeHistoryTab slug="prog-a" epoch={0} links={LINKS} read={read} />);
    await screen.findByText(HISTORY_TEXT.failed, { exact: false });
    fireEvent.click(screen.getByRole('button', { name: HISTORY_TEXT.retry }));
    await screen.findByText('Paused (active → paused)');
    view.rerender(<ProgrammeHistoryTab slug="prog-a" epoch={1} links={LINKS} read={read} />);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
  });
});
