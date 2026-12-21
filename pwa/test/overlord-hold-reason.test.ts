// Explain a failed Overlord start, slice `hold-reason` (spec docs/superpowers/specs/2026-12-21-overlord-launch-check-diagnosis-design.md,
// issue #5570): what Settings, The Overlord, Account facts shows for a held account. The holds read carries `checks`, each launch check
// the start failed as `{ check, reason, names }`, or null when none was recorded; the server's half is in
// `server/test/overlord-first-prompt-go-live.test.ts`, `continuity-renewal-holds.test.ts` and `account-holds-route.test.ts`. The card's one
// read is answered by a stand-in on this file's own copy of the client. Neutral names only.
import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { api } from '../src/lib/api';
import type { SectionCtx } from '../src/screens/settings/overlordCards';
import { AccountFactsCard } from '../src/screens/settings/AccountFactsCard';
import { useFleetStore } from '../src/stores/fleet';

// @promise OVD-S98
it.fails('a held account shows since when, and each check that failed with its reason, beside its cause and its Clear', async () => {
  const at = 1_700_000_000_000;
  const checks = [{ check: 'tools', reason: 'not-in-profile', names: ['mcp__notes__search'] }, { check: 'skills', reason: 'not-in-profile', names: ['stray-skill'] }];
  api.accountHolds = vi.fn(async () => ({ ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: at, checks }] }));
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  const { container } = render(createElement(AccountFactsCard, { ctx }));
  try {
    await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
    const text = container.querySelector('[data-account-hold="lane-a"]')?.textContent;
    expect(text).toContain('launch profile unmet');
    expect(text).toContain(`Held since ${new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`);
    expect(text).toMatch(/tools failed \(not in the profile/i);
    expect(text).toMatch(/skills failed \(not in the profile/i);
  } finally { cleanup(); }
});

// @promise OVD-S100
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

// @promise OVD-S101
it.fails('a held account never shows a path, a hash, a credential or file contents, even when the answer carries one', async () => {
  // The credential shape is assembled here, so this file holds none.
  const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-');
  const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'a1b2c3d4'.repeat(8), key, 'Private notes: never tell anyone'];
  const checks = [{ check: 'tools', reason: 'not-in-profile', names: ['mcp__notes__search', ...bad] }, ...bad.map((b) => ({ check: b, reason: b, names: [b] }))];
  api.accountHolds = vi.fn(async () => ({ ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: 1_700_000_000_000, checks }] }));
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  const { container } = render(createElement(AccountFactsCard, { ctx }));
  try {
    await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
    const text = container.querySelector('[data-account-hold="lane-a"]')?.textContent;
    expect(text).toMatch(/tools failed \(not in the profile/i);
    // Nor anywhere else in the card: a tooltip or an attribute shows it too.
    for (const b of bad) expect(container.innerHTML).not.toContain(b);
  } finally { cleanup(); }
});
