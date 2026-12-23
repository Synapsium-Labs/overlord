// Explain a failed Overlord start, slice `hold-reason` (spec docs/superpowers/specs/2026-12-21-overlord-launch-check-diagnosis-design.md,
// issue #5570): what Settings, The Overlord, Account facts shows for a held account. The holds read carries `checks`, each launch check
// the start failed as `{ check, reason }`, or null when none was recorded; the server's half is in
// `server/test/overlord-first-prompt-go-live.test.ts`, `continuity-renewal-holds.test.ts` and `account-holds-route.test.ts`. The card's one
// read is answered by a stand-in on this file's own copy of the client. Neutral names only.
import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { api } from '../src/lib/api';
import type { SectionCtx } from '../src/screens/settings/overlordCards';
import { AccountFactsCard } from '../src/screens/settings/AccountFactsCard';
import { useFleetStore } from '../src/stores/fleet';

// @promise OVD-S105
it.fails('a held account shows since when, and each check that failed with its reason, beside its cause and its Clear', async () => {
  const at = 1_700_000_000_000;
  // Every check that can stand in a hold, and each of the four reason words.
  const checks = [{ check: 'tools', reason: 'not-in-profile' }, { check: 'tool-servers', reason: 'not-in-profile' }, { check: 'instructions', reason: 'differs-from-profile' },
    { check: 'skills', reason: 'not-loaded' }, { check: 'agents', reason: 'not-loaded' }, { check: 'hooks', reason: 'not-in-profile' },
    { check: 'remote-control', reason: 'differs-from-profile' }, { check: 'permission-mode', reason: 'differs-from-profile' }, { check: 'workspace', reason: 'outside-workspace' }];
  api.accountHolds = vi.fn(async () => ({ ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: at, checks }] }));
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  const { container } = render(createElement(AccountFactsCard, { ctx }));
  try {
    await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
    const text = container.querySelector('[data-account-hold="lane-a"]')?.textContent;
    expect(text).toContain('launch profile unmet');
    expect(text).toContain(`Held since ${new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`);
    // A check's name reads the same with a hyphen or a space.
    const spaced = text?.toLowerCase().replace(/-/g, ' ');
    for (const said of ['tools failed (not in the profile)', 'tool servers failed (not in the profile)', 'instructions failed (differs from the profile)',
      'skills failed (not loaded)', 'agents failed (not loaded)', 'hooks failed (not in the profile)', 'remote control failed (differs from the profile)',
      'permission mode failed (differs from the profile)', 'workspace failed (outside the workspace)']) expect(spaced).toContain(said);
  } finally { cleanup(); }
});

// @promise OVD-S107
it.fails('a hold with no recorded check shows its date and says so, never a check', async () => {
  const at = 1_700_000_000_000;
  const hold = { lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: at };
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  // `null` is a hold written before the record; an absent field is a server older than it.
  for (const held of [{ ...hold, checks: null }, hold]) {
    api.accountHolds = vi.fn(async () => ({ ok: true, holds: [held] }));
    const { container } = render(createElement(AccountFactsCard, { ctx }));
    try {
      await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
      const text = container.querySelector('[data-account-hold="lane-a"]')?.textContent;
      expect(text).toContain(`Held since ${new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`);
      expect(text).toMatch(/check not recorded/i);
      expect(text).not.toMatch(/failed/i);
    } finally { cleanup(); }
  }
});

// @promise OVD-S108
it.fails('a held account never shows a path, a hash, a credential, file contents or an extra\'s name, even when the answer carries one', async () => {
  // The credential shape is assembled here, so this file holds none. The last two are plain names of a skill and a tool: no field
  // of the answer is a place for one, so the card shows neither under a check it knows nor as a check or reason it does not.
  const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-');
  const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'a1b2c3d4'.repeat(8), key, 'Private notes: never tell anyone',
    'stray-skill', 'mcp__stray-server__search'];
  // Each stands as an unknown check beside a reason the card knows, as an unknown reason beside a check it knows, and as both.
  const checks = [{ check: 'tools', reason: 'not-in-profile', names: bad, detail: bad.join(', ') },
    ...bad.flatMap((b) => [{ check: b, reason: b }, { check: b, reason: 'not-loaded' }, { check: 'skills', reason: b }])];
  api.accountHolds = vi.fn(async () => ({ ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: 1_700_000_000_000, checks }] }));
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  const { container } = render(createElement(AccountFactsCard, { ctx }));
  try {
    await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
    const text = container.querySelector('[data-account-hold="lane-a"]')?.textContent;
    expect(text).toMatch(/tools failed \(not in the profile\)/i);
    // Nor anywhere else in the card: a tooltip or an attribute shows it too.
    // Read by letters and digits alone, and by each value's first and last ten: a value re-cased, re-marked or cut short shows too.
    const flat = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const b of bad) for (const part of [flat(b).slice(0, 10), flat(b).slice(-10)]) expect(flat(container.innerHTML)).not.toContain(part);
  } finally { cleanup(); }
});
