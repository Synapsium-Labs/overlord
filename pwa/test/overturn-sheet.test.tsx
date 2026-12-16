// The Overturn… confirm sheet (D-8126): options with the chosen one marked, a required note, the exact body, refusals in words.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CallView } from '../../shared/api';
import { ApiError } from '../src/lib/api';
import { OverturnSheet } from '../src/ledgers/OverturnSheet';
import { CALL_REFUSAL_TEXT } from '../src/ledgers/callWords';
import { WaitingScreen } from '../src/ledgers/WaitingScreen';
import { DecisionsTab } from '../src/ledgers/DecisionsTab';
import type { DecisionsRead } from '../../shared/ledgers';
import { NOW, itemView, waitingView } from './ledgersFixture';

afterEach(cleanup);

const call = (over: Partial<CallView> = {}): CallView => ({
  id: 9, program: 'prog-a', runId: null, madeBy: 'coord', class: 'big', question: 'Which store?', options: ['sql', 'files'],
  chosen: 'files', why: 'simpler', reversible: true, wakeOn: null, at: NOW, seenAt: null, overturnedAt: null, overturnNote: null, ...over,
});

describe('the Overturn sheet', () => {
  it('lists the options weighed with the chosen one marked', () => {
    render(<OverturnSheet call={call()} send={vi.fn()} onClose={vi.fn()} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((i) => i.getAttribute('data-chosen'))).toEqual(['false', 'true']);
    expect(items[1]!.textContent).toMatch(/files.*chosen/);
  });

  it('two options with the same text are both drawn, each with its own key (review 2792 F8)', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<OverturnSheet call={call({ options: ['files', 'files', 'sql'], chosen: 'sql' })} send={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getAllByRole('listitem').map((i) => i.textContent)).toEqual(['files', 'files', 'sql (chosen)']);
    expect(err.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
    err.mockRestore();
  });

  it('Confirm is disabled on an empty note', () => {
    render(<OverturnSheet call={call()} send={vi.fn()} onClose={vi.fn()} />);
    const confirm = screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '   ' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'use sql' } });
    expect(confirm.disabled).toBe(false);
  });

  it('Confirm posts the body exactly and closes on success', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const onClose = vi.fn();
    render(<OverturnSheet call={call()} send={send} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'use sql' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith({ rowKind: 'call', id: 9, text: 'use sql' });
  });

  it('a duplicate shows its words and keeps the sheet open', async () => {
    const send = vi.fn().mockRejectedValue(new ApiError(409, { error: 'duplicate' }));
    const onClose = vi.fn();
    render(<OverturnSheet call={call()} send={send} onClose={onClose} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'use sql' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert')).textContent).toBe(CALL_REFUSAL_TEXT.duplicate);
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

// Programme console C3 (spec 2026-12-15 §6 call 7): the calls, and Overturn… with them, live on the programme's Decisions tab alone.
describe('Overturn… on the Decisions tab', () => {
  const read = (calls: CallView[]): DecisionsRead => ({ program: 'prog-a', calls, asks: { since: 0, raised: 0, answered: 0, sentBack: 0, withdrawn: 0 } });
  const props = { slug: 'prog-a', view: waitingView(), now: NOW, itemHref: () => null };

  it('one tap on Overturn… opens the sheet for that call', () => {
    render(<DecisionsTab {...props} read={read([call()])} onOverturn={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Overturn…' }));
    expect(screen.getByRole('form', { name: 'Overturn call 9' })).toBeTruthy();
  });

  it('no Overturn… control without the door', () => {
    render(<DecisionsTab {...props} read={read([call()])} />);
    expect(screen.queryByRole('button', { name: 'Overturn…' })).toBeNull();
  });

  it('an overturned call offers no second Overturn…', () => {
    render(<DecisionsTab {...props} read={read([call({ overturnedAt: NOW, overturnNote: 'x' })])} onOverturn={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Overturn…' })).toBeNull();
  });

  it('Waiting on you draws no call and no act on one, whatever the frame holds', () => {
    render(<WaitingScreen view={waitingView({ items: [itemView({ id: 1, program: 'prog-a', neededBy: 'blocking' })], calls: [call()], callsCleared: [call({ id: 10, seenAt: NOW })] })}
      sessions={[]} runs={[]} now={NOW} onOpenItem={vi.fn()} onOpenSession={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Overturn…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Seen' })).toBeNull();
    expect(document.querySelector('[data-call]')).toBeNull();
    expect(screen.queryByText(/Calls made for you/)).toBeNull();
  });
});

// Fix round 1 (review 2792 F1, F2), kept on the tab: the acts' state lives above the lists that draw the calls, so a re-read that
// takes the call away keeps the sheet, its typed note and Seen's pending state.
describe('the acts on a call survive a re-read', () => {
  const read = (calls: CallView[]): DecisionsRead => ({ program: 'prog-a', calls, asks: { since: 0, raised: 0, answered: 0, sentBack: 0, withdrawn: 0 } });
  const props = { slug: 'prog-a', view: waitingView(), now: NOW, itemHref: () => null };
  const typeNote = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: 'What should it have decided?' }), { target: { value: text } });
  const note = () => (screen.queryByRole('textbox', { name: 'What should it have decided?' }) as HTMLTextAreaElement | null)?.value ?? null;

  it('an open sheet survives its call leaving the read, and still sends', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    const view = render(<DecisionsTab {...props} read={read([call()])} onOverturn={send} />);
    fireEvent.click(screen.getByRole('button', { name: 'Overturn…' }));
    typeNote('use files');
    view.rerender(<DecisionsTab {...props} read="reading" onOverturn={send} />);
    expect(note()).toBe('use files');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ rowKind: 'call', id: 9, text: 'use files' }));
  });

  it('a Seen in flight stays asked across a re-read', () => {
    const onSeen = vi.fn(() => new Promise<unknown>(() => undefined));
    const view = render(<DecisionsTab {...props} read={read([call()])} onSeen={onSeen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Seen' }));
    view.rerender(<DecisionsTab {...props} read="reading" onSeen={onSeen} />);
    view.rerender(<DecisionsTab {...props} read={read([call()])} onSeen={onSeen} />);
    expect((screen.getByRole('button', { name: 'Seen' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
