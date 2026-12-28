// "Renew now", one of the session's acts (Overlord W1a hand-offs): offered where the session's generation reads live (wave 410:
// the renew door's own condition, the Overlord included, never a role list), gated on the substrate fault like Move, and its
// door's answer said in a toast; a `renew-pending` answer is the request the server already holds, never an error. The header's ⋯ menu that first drew it is gone (desktop polish wave
// 232): it is a row of the overview card's Overview section and a palette command, both running the same `session-renew`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { sessionMenu } from '../src/session/sessionMenu';
import { renewNowText } from '../src/lib/refusalWords';
import { SessionFlows } from '../src/session/SessionFlows';
import { CommandLayer } from '../src/command/CommandLayer';
import { useRenewRequests } from '../src/session/renewRequestStore';
import { fleetSession } from './fleetFixture';

// A request outlives the screen (wave 410), so each case starts with none waiting.
afterEach(() => { cleanup(); vi.restoreAllMocks(); useRenewRequests.setState({ bySession: {} }); });

const ids = (s: Parameters<typeof sessionMenu>[0]): string[] => sessionMenu(s).map((e) => e.id);
const actions = {
  changeModel: () => {}, changeEffort: () => {}, openHistory: () => {}, moveAccount: () => {},
  archive: () => {}, restore: () => {}, openTerminal: () => {}, reapWorkspace: () => {},
};
const coordinator = fleetSession({ id: 'lane-a-project-a', role: 'coordinator', generation: { kind: 'live', term: 1, n: 2, due: { kind: 'none' } } });

describe('the Renew now menu entry', () => {
  it('is offered for a live generation, between Move and Archive, and not for a row without one, whatever its role', () => {
    const list = ids(coordinator);
    expect(list.indexOf('session-renew')).toBe(list.indexOf('session-swap') + 1);
    expect(list.indexOf('session-renew')).toBeLessThan(list.indexOf('session-archive'));
    expect(sessionMenu(coordinator).find((e) => e.id === 'session-renew')).toEqual(
      { id: 'session-renew', label: 'Renew now', enabled: true, title: undefined });
    for (const role of ['coordinator', 'overlord', 'child', 'plain', null] as const) {
      expect(ids(fleetSession({ role: role as never }))).not.toContain('session-renew');
      expect(ids(fleetSession({ role: role as never, generation: { kind: 'none' } }))).not.toContain('session-renew');
    }
    expect(ids(null)).not.toContain('session-renew');
  });

  it('is disabled under a substrate fault, with the fault title', () => {
    const e = sessionMenu({ ...coordinator, substrate: { at: 1, text: 'tmux socket gone' } }).find((x) => x.id === 'session-renew');
    expect(e).toMatchObject({ enabled: false, title: 'tmux unreachable — tmux socket gone' });
  });
});

describe('the sentences', () => {
  it('a refusal word reads as its sentence; an unknown one falls back to the generic text', () => {
    expect(renewNowText(new ApiError(409, { ok: false, error: 'renew-not-long-lived' }))).toBe('This session has no long-lived conversation to renew.');
    expect(renewNowText(new ApiError(409, { ok: false, error: 'renew-pending' }))).toBe('A Renew now for this session is already waiting.');
    expect(renewNowText(new ApiError(502, { ok: false, error: 'unmeasured' }))).not.toBe('');
  });
});

function mount(): void {
  render(
    <>
      <ToastHost />
      <CommandLayer openNewSession={() => {}} />
      <SessionFlows session={coordinator} actions={actions}>{null}</SessionFlows>
    </>,
  );
}
const choose = async (): Promise<void> => {
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
  fireEvent.click(screen.getByRole('option', { name: /Renew now/ }));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

describe('choosing Renew now', () => {
  it('calls renewNow with the session id and says it was recorded', async () => {
    const spy = vi.spyOn(api, 'renewNow').mockResolvedValue({ ok: true, id: 1, shadow: false });
    mount();
    await choose();
    expect(spy).toHaveBeenCalledWith('lane-a-project-a');
    // Wave 357, fix I: not "once its turn ends", which read as a claim that an idle session was mid-turn. Renew now is a hard
    // renewal, which skips `checkpointed`, so it asks no handover note: it starts once the session is drained.
    expect(await screen.findByText('Renew now recorded: the renewal starts once the session is drained.')).toBeInTheDocument();
  });

  it('says a press while continuity is shadow renews nothing (review 2312 F1)', async () => {
    vi.spyOn(api, 'renewNow').mockResolvedValue({ ok: true, id: 1, shadow: true });
    mount();
    await choose();
    expect(await screen.findByText('Renew now recorded in shadow: no renewal happens while continuity is in shadow.')).toBeInTheDocument();
  });

  it('reads renew-pending as the request the server already holds: no error, and nothing more is sent (wave 410)', async () => {
    const spy = vi.spyOn(api, 'renewNow').mockRejectedValue(new ApiError(409, { ok: false, error: 'renew-pending' }));
    mount();
    await choose();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(screen.queryByText('A Renew now for this session is already waiting.')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    const again = screen.queryByRole('option', { name: /Renew now/ });
    if (again !== null) fireEvent.click(again);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('says the refusal\'s sentence for any other refusal, as an error, and offers Renew now again', async () => {
    const spy = vi.spyOn(api, 'renewNow').mockRejectedValue(new ApiError(409, { ok: false, error: 'renew-not-long-lived' }));
    mount();
    await choose();
    expect(await screen.findByText('This session has no long-lived conversation to renew.')).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await choose();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
