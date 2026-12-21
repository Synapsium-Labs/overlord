import { createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { PasskeyListResponse } from '../../shared/api';
import { api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { clearScreenCache, peek, settingsKey } from '../src/lib/screenCache';
import { SettingsDataProvider, useSettingsView, type SettingsPageView } from '../src/screens/settings/SettingsDataProvider';

const AUTH = { authed: true, passkeysEnrolled: 1, mode: 'passphrase' };
const PASSKEYS: PasskeyListResponse = {
  credentials: [{ credentialIdB64url: 'AQID', label: 'phone', enrolledAt: 1, lastUsedAt: 2, uvAtEnrollment: true }],
  storeUnreadable: false,
};
let previousPath: string;
let seen: SettingsPageView | null;
beforeEach(() => {
  previousPath = location.pathname + location.search;
  navigate('/settings/debug');
  clearScreenCache();
  seen = null;
  vi.stubGlobal('fetch', (url: string) => url === '/api/auth/status'
    ? Promise.resolve(Response.json(AUTH)) : new Promise<never>(() => {}));
  vi.spyOn(api, 'passkeys').mockResolvedValue(PASSKEYS);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearScreenCache();
  navigate(previousPath);
});

function Probe() {
  seen = useSettingsView();
  return null;
}

function visit() {
  render(createElement(SettingsDataProvider, { active: true }, createElement(Probe)));
}

function view() {
  if (!seen) throw new Error('No Settings view');
  return seen;
}

// Exercise late replies even when the underlying transport ignores cancellation.
function holdFirstList() {
  let signal: AbortSignal | undefined;
  let finish!: (list: PasskeyListResponse) => void;
  const pending = new Promise<PasskeyListResponse>(resolve => { finish = resolve; });
  vi.mocked(api.passkeys).mockImplementationOnce(opts => {
    signal = opts?.signal;
    return pending;
  });
  return {
    signal: () => signal,
    async answer(list: PasskeyListResponse) {
      await act(async () => { finish(list); });
    },
  };
}

it('rejects an earlier list after a Security action refreshes sign-in', async () => {
  const first = holdFirstList();
  navigate('/settings/security');
  visit();
  await waitFor(() => expect(first.signal()?.aborted).toBe(false));
  await act(async () => { view().refreshAuth(); });
  expect(first.signal()?.aborted).toBe(true);
  expect(api.passkeys).toHaveBeenCalledTimes(2);
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
  await first.answer({ credentials: [], storeUnreadable: false });
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
  expect(peek(settingsKey('passkeys'))?.raw).toEqual(PASSKEYS);
});

// @promise OVD-S64
it.fails('keeps the enrolled count on the index and other sections without reading entries', async () => {
  navigate('/settings');
  await act(async () => { visit(); });
  for (const path of ['/settings', '/settings/debug', '/settings/automation']) {
    await act(async () => { navigate(path); });
    expect(view().auth).toEqual({ kind: 'read', status: AUTH });
    expect(api.passkeys).not.toHaveBeenCalled();
    expect(peek(settingsKey('passkeys'))).toBeUndefined();
  }
});

// @promise OVD-S65
it.fails('reads entries once per eligible Security visit after a successful answer', async () => {
  await act(async () => { visit(); });
  expect(view().auth).toEqual({ kind: 'read', status: AUTH });
  await act(async () => { navigate('/settings/security'); });
  expect(api.passkeys).toHaveBeenCalledTimes(1);
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
  await act(async () => { navigate('/settings'); });
  expect(api.passkeys).toHaveBeenCalledTimes(1);
  await act(async () => { navigate('/settings/security'); });
  expect(api.passkeys).toHaveBeenCalledTimes(2);
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
});

// @promise OVD-S66
it.fails('cancels a departing list and keeps the new answer when the earlier one arrives last', async () => {
  const first = holdFirstList();
  navigate('/settings/security');
  await act(async () => { visit(); });
  expect(first.signal()?.aborted).toBe(false);
  await act(async () => { navigate('/settings'); });
  expect(first.signal()?.aborted).toBe(true);
  expect(view().auth).toEqual({ kind: 'read', status: AUTH });
  await act(async () => { navigate('/settings/security'); });
  expect(api.passkeys).toHaveBeenCalledTimes(2);
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
  await first.answer({ credentials: [], storeUnreadable: false });
  expect(view().passkeys).toEqual({ kind: 'read', list: PASSKEYS });
  expect(peek(settingsKey('passkeys'))?.raw).toEqual(PASSKEYS);
});
