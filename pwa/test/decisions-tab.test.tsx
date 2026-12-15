// The programme screen's Decisions tab (programme console C3; spec 2026-12-15 §5.3, §5.4, §6 call 7): the one list of calls, with
// Seen and Overturn… on the big ones, the end proposal, the header and the asks measure. Neutral names (prog-a, lane-a).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CallView } from '../../shared/api';
import { endProgrammeAction, type DecisionsRead } from '../../shared/ledgers';
import { ApiError } from '../src/lib/apiError';
import { CALL_REFUSAL_TEXT } from '../src/ledgers/callWords';
import { DecisionsTab } from '../src/ledgers/DecisionsTab';
import { DECISIONS_HEAD, DECISIONS_TEXT } from '../src/ledgers/decisionsWords';
import { MIN, NOW, itemView, waitingView } from './ledgersFixture';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const call = (over: Partial<CallView> = {}): CallView => ({
  id: 1, program: 'prog-a', runId: null, madeBy: 'lane-a', class: 'big', question: 'Which store?', options: ['sql', 'files'],
  chosen: 'sql', why: 'it is already there', reversible: true, wakeOn: null, at: NOW - 5 * MIN, seenAt: null,
  overturnedAt: null, overturnNote: null, ...over,
});
const ASKS = { since: NOW - 7 * 86_400_000, raised: 4, answered: 2, sentBack: 0, withdrawn: 1 };
const read = (calls: CallView[]): DecisionsRead => ({ program: 'prog-a', calls, asks: ASKS });
const draw = (p: Partial<Parameters<typeof DecisionsTab>[0]> = {}) => render(
  <div className="wl pv">
    <DecisionsTab slug="prog-a" view={waitingView()} read={read([])} now={NOW} itemHref={(id) => `/waiting/${id}`} {...p} />
  </div>,
);

describe('the Decisions tab', () => {
  it('says why deciding alone is safe, and the asks of the last 7 days', () => {
    draw();
    expect(screen.getByText(DECISIONS_HEAD)).toBeTruthy();
    expect(document.querySelector('[data-asks]')!.textContent).toBe(
      'Asks in the last 7 days: 4 raised, 2 answered by you, 0 sent back with "Decide this yourself", 1 withdrawn unanswered.');
    expect(screen.getByText(DECISIONS_TEXT.none)).toBeTruthy();
  });

  it('big calls first with Seen and Overturn…, parked threads listed, routine calls folded', () => {
    draw({ read: read([
      call({ id: 1, class: 'routine', at: NOW }), call({ id: 2 }), call({ id: 3, class: 'block', wakeOn: 'disk', question: null }),
      call({ id: 4, seenAt: NOW - MIN, at: NOW - 9 * MIN }),
    ]), onSeen: vi.fn(), onOverturn: vi.fn() });
    const groups = [...document.querySelectorAll('[data-group]')].map((g) => g.getAttribute('data-group'));
    expect(groups).toEqual(['big', 'block', 'routine']);
    const big = document.querySelector('[data-group="big"]') as HTMLElement;
    const open = big.querySelector('li[data-call="2"]') as HTMLElement;
    expect(within(open).getByRole('button', { name: 'Seen' })).toBeTruthy();
    expect(within(open).getByRole('button', { name: 'Overturn…' })).toBeTruthy();
    // A seen call says so and when, and offers no second Seen; it can still be overturned.
    const seen = big.querySelector('li[data-call="4"]') as HTMLElement;
    expect(seen.textContent).toMatch(/Seen just now/);
    expect(within(seen).queryByRole('button', { name: 'Seen' })).toBeNull();
    expect(within(seen).getByRole('button', { name: 'Overturn…' })).toBeTruthy();
    expect(document.querySelector('[data-group="block"]')!.textContent).toContain('Waits on: disk');
    const routine = document.querySelector('details[data-group="routine"]') as HTMLDetailsElement;
    expect(routine.open).toBe(false);
    expect(routine.querySelector('summary')!.textContent).toBe('Routine calls (1)');
  });

  it('an overturned call says so and offers neither act', () => {
    draw({ read: read([call({ id: 5, overturnedAt: NOW - 3 * MIN })]) });
    const row = document.querySelector('li[data-call="5"]') as HTMLElement;
    expect(row.textContent).toMatch(/Overturned 3m ago/);
    expect(within(row).queryAllByRole('button')).toHaveLength(0);
  });

  it('Seen posts once, and a refusal frees it and is said on the row', async () => {
    const onSeen = vi.fn().mockRejectedValueOnce(new ApiError(409, { error: 'not-big' })).mockResolvedValue({ ok: true });
    draw({ read: read([call({ id: 7 })]), onSeen });
    const button = screen.getByRole('button', { name: 'Seen' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(onSeen).toHaveBeenCalledWith(7);
    expect((await screen.findByRole('alert')).textContent).toBe(CALL_REFUSAL_TEXT['not-big']);
    fireEvent.click(screen.getByRole('button', { name: 'Seen' }));
    expect(onSeen).toHaveBeenCalledTimes(2);
  });

  it('Overturn… opens the sheet and sends the one correction door\'s body', async () => {
    const onOverturn = vi.fn().mockResolvedValue({ ok: true });
    draw({ read: read([call({ id: 7 })]), onOverturn });
    fireEvent.click(screen.getByRole('button', { name: 'Overturn…' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'What should it have decided?' }), { target: { value: 'use files' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onOverturn).toHaveBeenCalledWith({ rowKind: 'call', id: 7, text: 'use files' }));
  });

  it('a call a link names is marked, and a routine one opens its fold; one not read says so', () => {
    const view = draw({ read: read([call({ id: 7 }), call({ id: 8, class: 'routine' })]), call: 8 });
    const row = document.querySelector('li[data-call="8"]')!;
    expect(row.getAttribute('aria-current')).toBe('true');
    expect((document.querySelector('details[data-group="routine"]') as HTMLDetailsElement).open).toBe(true);
    expect(document.querySelector('li[data-call="7"]')!.hasAttribute('aria-current')).toBe(false);
    view.unmount();
    draw({ read: read([call({ id: 7 })]), call: 99 });
    expect(document.querySelector('[data-call-target="absent"]')!.textContent).toBe(DECISIONS_TEXT.absent);
  });

  it('the end proposal links its item; a failed read is said, never drawn as no calls', () => {
    const proposal = itemView({ id: 12, title: 'End: the definition of done is met', action: endProgrammeAction('done') });
    draw({ view: waitingView({ items: [proposal] }), read: 'failed' });
    const line = document.querySelector('[data-end-proposal="12"]')!;
    expect(line.textContent).toContain(DECISIONS_TEXT.endProposal);
    expect(within(line as HTMLElement).getByRole('link').getAttribute('href')).toBe('/waiting/12');
    expect(screen.getByRole('alert').textContent).toBe(DECISIONS_TEXT.unreadable);
    expect(screen.queryByText(DECISIONS_TEXT.none)).toBeNull();
  });
});
