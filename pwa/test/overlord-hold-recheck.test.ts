// Explain a failed Overlord start, slice `hold-recheck` (spec docs/superpowers/specs/2026-12-21-overlord-launch-check-diagnosis-design.md,
// issue #5570): the read-only re-check of the standing holds in Settings, The Overlord, Account facts. The card's own client is built
// over a stand-in fetch, so what is pinned is the path it asks and the words it shows, not a method's name. The server's half is in
// `server/test/account-holds-recheck.test.ts` and `account-holds-route.test.ts`. Neutral names only.
import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { api, createApi } from '../src/lib/api';
import type { SectionCtx } from '../src/screens/settings/overlordCards';
import { AccountFactsCard } from '../src/screens/settings/AccountFactsCard';
import { useFleetStore } from '../src/stores/fleet';

// @promise OVD-S161
it.fails('one tap re-checks every standing hold, and each hold says still fails, passes now or cannot tell in the agreed words', async () => {
  const lanes = ['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-e', 'lane-f', 'lane-g', 'lane-h', 'lane-i'];
  const holds = lanes.map((lane, i) => ({ lane, cause: 'launch-profile-unmet', startId: 10 + i, heldAt: 1_700_000_000_000 + i, checks: null }));
  const lists = [{ check: 'skills', word: 'unmeasured' }, { check: 'agents', word: 'unmeasured' }];
  const answers = [
    { answer: 'still-fails', why: null, build: '2.1.340', checks: [{ check: 'tools', word: 'not-in-profile' }, { check: 'skills', word: 'unmeasured' }] },
    { answer: 'passes-now', why: null, build: '2.1.340', checks: [] },
    { answer: 'cannot-tell', why: 'no-report', build: null, checks: [] },
    { answer: 'cannot-tell', why: 'report-unreadable', build: null, checks: [] },
    { answer: 'cannot-tell', why: 'other-launch-profile', build: '2.1.340', checks: [] },
    { answer: 'cannot-tell', why: 'not-measured', build: '2.1.340', checks: lists },
    { answer: 'cannot-tell', why: 'not-measured', build: null, checks: lists },
    // Held for what the account loaded, and now failing only on the launch's own settings.
    { answer: 'still-fails', why: null, build: '2.1.340', checks: [{ check: 'remote-control', word: 'differs-from-profile' }, { check: 'permission-mode', word: 'differs-from-profile' }] },
    // One this console cannot read whole.
    { answer: 'still-fails', why: null, build: '2.1.340', checks: [{ check: 'later-check', word: 'later-word' }] },
  ];
  const said = [
    'Re-check: still fails. tools failed (not in the profile); skills unmeasured.',
    "Re-check: passes now. Today's check allows what that start loaded. The hold stays until you clear it.",
    'Re-check: cannot tell. Its start left no report.',
    "Re-check: cannot tell. Its start's report cannot be used.",
    'Re-check: cannot tell. Its start ran another launch profile.',
    'Re-check: cannot tell. skills unmeasured; agents unmeasured, on Claude Code 2.1.340.',
    'Re-check: cannot tell. skills unmeasured; agents unmeasured.',
    'Re-check: still fails. remote-control failed (differs from the profile); permission-mode failed (differs from the profile).',
    'Re-check: this answer could not be read.',
  ];
  const note = 'This reads what each held start loaded at the time. It does not look at the accounts now, and it changes nothing.';
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const asked: string[] = [];
  let land = (): void => undefined;
  const landed = new Promise<void>((done) => { land = done; });
  const doors = vi.fn(async (path: unknown, init?: RequestInit): Promise<Response> => {
    asked.push(`${init?.method ?? 'GET'} ${String(path)}`);
    if (!String(path).endsWith('/recheck')) return json({ ok: true, holds });
    await landed;
    return json({ ok: true, holds: holds.map((h, i) => ({ lane: h.lane, startId: h.startId, heldAt: h.heldAt, ...answers[i] })) });
  });
  Object.assign(api, createApi(doors as unknown as typeof fetch));
  useFleetStore.setState({ accountsHeard: true, roster: [...lanes, 'lane-j'].map((id) => ({ id, label: id, hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' })) as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  const { container } = render(createElement(AccountFactsCard, { ctx }));
  const button = (words: string): HTMLButtonElement | undefined => [...container.querySelectorAll('button')].find((b) => b.textContent === words);
  const hold = (lane: string): string => container.querySelector(`[data-account-hold="${lane}"]`)?.textContent ?? '';
  // Every piece of text the card draws, one inside a marked-up sentence too; and what a screen reader or a tooltip says.
  const texts = (): string[] => [...container.querySelectorAll('*')].flatMap((el) => [...el.childNodes]).filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? '').filter((t) => t.trim() !== '');
  const labels = (): string[] => [...container.querySelectorAll('[title], [aria-label]')].flatMap((el) => [el.getAttribute('title') ?? '', el.getAttribute('aria-label') ?? '']);
  // `all` less each of `known` once, the longest first, and less the one sentence on clearing that is agreed.
  const beyond = (all: string, known: readonly string[]): string => [...known].sort((x, y) => y.length - x.length)
    .reduce((rest, k) => rest.replace(k, '\n'), all).replaceAll('The hold stays until you clear it.', '\n');
  try {
    await waitFor(() => expect(container.querySelector('[data-hold-clear="lane-a"]')).not.toBeNull());
    // Nothing is asked and nothing is said before the tap.
    expect(button('Re-check the holds')).toBeDefined();
    expect(container.textContent).toContain(note);
    expect(container.textContent).not.toContain('Re-check:');
    expect(asked).toEqual(['GET /api/continuity/account-holds']);
    const [before, labelled] = [texts(), labels()];
    fireEvent.click(button('Re-check the holds')!);
    await waitFor(() => expect(button('Re-checking…')).toBeDefined());
    // A second tap while it runs asks nothing more.
    fireEvent.click(button('Re-checking…')!);
    land();
    await waitFor(() => expect(button('Re-check the holds')).toBeDefined());
    lanes.forEach((lane, i) => expect(hold(lane)).toContain(said[i]));
    // Each line once, and an account with no hold gets none.
    expect(container.textContent?.split('Re-check: ')).toHaveLength(said.length + 1);
    expect(container.querySelector('[data-account-facts="lane-j"]')?.textContent).not.toContain('Re-check:');
    // Nothing else the answer brings speaks of the account, of blame or of clearing, in the text as a whole, in a part of a sentence or
    // in a label: the hold and its own Clear stay as they were.
    for (const t of [beyond(container.textContent ?? '', [...said, ...before]), beyond(labels().join('\n'), [...said, ...labelled])]) {
      expect(t).not.toMatch(/account|clear|safe|ready|fault|blame/i);
    }
    for (const lane of lanes) expect(container.querySelector<HTMLButtonElement>(`[data-hold-clear="${lane}"]`)?.disabled).toBe(false);
    // It asked its one read, once, and never cleared, saved or changed anything.
    expect(asked.filter((x) => x.endsWith('/recheck'))).toEqual(['GET /api/continuity/account-holds/recheck']);
    expect(asked.filter((x) => !x.startsWith('GET '))).toEqual([]);
  } finally { cleanup(); }
  // With no standing hold there is nothing to re-check.
  Object.assign(api, createApi(vi.fn(async () => json({ ok: true, holds: [] })) as unknown as typeof fetch));
  const none = render(createElement(AccountFactsCard, { ctx }));
  try {
    await waitFor(() => expect(none.container.querySelector('[data-account-facts="lane-a"]')).not.toBeNull());
    await Promise.resolve();
    expect(none.container.textContent).not.toMatch(/re-check/i);
  } finally { cleanup(); }
});

// @promise OVD-S161
it.fails('an answer is shown only beside its own standing hold, and one the console cannot read whole is said as that', async () => {
  const heldAt = 1_700_000_000_000;
  const holds = ['lane-a', 'lane-b'].map((lane) => ({ lane, cause: 'launch-profile-unmet', startId: 4, heldAt, checks: null }));
  const pass = { lane: 'lane-a', startId: 4, heldAt, answer: 'passes-now', why: null, build: '2.1.340', checks: [] as unknown };
  const passes = "Re-check: passes now. Today's check allows what that start loaded. The hold stays until you clear it.";
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  useFleetStore.setState({ accountsHeard: true, roster: ['lane-a', 'lane-b'].map((id) => ({ id, label: id, hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' })) as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  // What stands beside each of the two holds once the re-check has answered `body`.
  const drawn = async (body: unknown): Promise<string[]> => {
    Object.assign(api, createApi(vi.fn(async (path: unknown) => json(String(path).endsWith('/recheck') ? body : { ok: true, holds })) as unknown as typeof fetch));
    const { container } = render(createElement(AccountFactsCard, { ctx }));
    const button = (): HTMLButtonElement | undefined => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Re-check the holds');
    try {
      await waitFor(() => expect(button()).toBeDefined());
      fireEvent.click(button()!);
      await waitFor(() => expect(button()).toBeUndefined());
      await waitFor(() => expect(button()).toBeDefined());
      return ['lane-a', 'lane-b'].map((lane) => container.querySelector(`[data-account-hold="${lane}"]`)?.textContent ?? '');
    } finally { cleanup(); }
  };
  const [own, other] = await drawn({ ok: true, holds: [pass] });
  expect(own).toContain(passes);
  expect(other).not.toContain('Re-check:');
  // An account that has since been held by a later start, and one that is not held here: neither answer is this hold's.
  for (const h of await drawn({ ok: true, holds: [{ ...pass, startId: 5 }, { ...pass, lane: 'lane-c' }] })) expect(h).not.toContain('Re-check:');
  // A check beside a pass, a failure with no failed check, a word this console does not know (alone or beside one it does), or a part
  // missing: not read whole. The console says that it could not read it, and nothing of what it may have said.
  const { checks: _checks, ...noChecks } = pass;
  const { why: _why, ...noWhy } = pass;
  const [known, later] = [{ check: 'tools', word: 'not-in-profile' }, { check: 'later-check', word: 'later-word' }];
  const fails = { ...pass, answer: 'still-fails', checks: [known] };
  const cannot = { ...pass, answer: 'cannot-tell', why: 'not-measured', checks: [{ check: 'skills', word: 'unmeasured' }] };
  for (const row of [{ ...pass, checks: [known] }, { ...pass, checks: [later] }, { ...pass, checks: 'none' }, { ...pass, checks: null }, { ...pass, why: 'not-measured' },
    { ...pass, why: 'a-later-word' }, { ...pass, answer: 'passes' }, noChecks, noWhy, { ...fails, checks: [later] }, { ...fails, checks: [known, later] },
    { ...fails, checks: [{ check: 'tools', word: 'later-word' }] }, { ...fails, checks: [{ check: 'later-check', word: 'not-in-profile' }] }, { ...fails, checks: [] },
    { ...fails, checks: cannot.checks }, { ...fails, checks: null }, { ...cannot, why: 'a-later-word' }, { ...cannot, checks: [...cannot.checks, later] }]) {
    const [unread, beside] = await drawn({ ok: true, holds: [row] });
    expect([row, unread]).toEqual([row, expect.stringContaining('Re-check: this answer could not be read.')]);
    expect([row, unread]).toEqual([row, expect.not.stringMatching(/passes now|still fails/i)]);
    expect(beside).not.toContain('Re-check:');
  }
  // Once a Clear has answered that the hold is cleared, or that none stands any more (404), there is nothing left to re-check, so its
  // row drops the line, whether or not the holds can be read again. The hold stands until the Clear is sent, however often it is read.
  const refused = (status: number, error: string): Response => new Response(JSON.stringify({ ok: false, error }), { status, headers: { 'content-type': 'application/json' } });
  for (const [clear, again] of [[200, 200], [200, 502], [404, 502]] as const) {
    let sent = false;
    let readsSince = 0;
    Object.assign(api, createApi(vi.fn(async (path: unknown) => {
      if (String(path).endsWith('/clear')) {
        sent = true;
        return clear === 200 ? json({ ok: true, lane: 'lane-a' }) : refused(clear, 'not-found');
      }
      if (String(path).endsWith('/recheck')) return json({ ok: true, holds: [pass] });
      if (!sent) return json({ ok: true, holds });
      readsSince += 1;
      return again === 200 ? json({ ok: true, holds: holds.slice(1) }) : refused(again, 'unmeasured');
    }) as unknown as typeof fetch));
    const { container } = render(createElement(AccountFactsCard, { ctx }));
    const row = (): string => container.querySelector('[data-account-hold="lane-a"]')?.textContent ?? '';
    try {
      await waitFor(() => expect(container.textContent).toContain('Re-check the holds'));
      fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Re-check the holds')!);
      await waitFor(() => expect(row()).toContain(passes));
      fireEvent.click(container.querySelector('[data-hold-clear="lane-a"]')!);
      await waitFor(() => expect(readsSince).toBeGreaterThan(0));
      await waitFor(() => expect([clear, again, row()]).toEqual([clear, again, expect.not.stringContaining('Re-check:')]));
      // Gone for good, not only while the Clear or the read after it was on its way.
      await new Promise((done) => { setTimeout(done, 50); });
      expect([clear, again, row()]).toEqual([clear, again, expect.not.stringContaining('Re-check:')]);
      if (clear === 200) expect(row()).toContain('The hold was cleared.');
    } finally { cleanup(); }
  }
});

// @promise OVD-S161
it.fails('a re-check that fails says so and that nothing changed, and an older server is said as that', async () => {
  const holds = [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt: 1_700_000_000_000, checks: null }];
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  // What the card says once the re-check has been answered `body` with `status`.
  const drawn = async (status: number, body: unknown): Promise<string> => {
    const json = (b: unknown, s: number): Response => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    Object.assign(api, createApi(vi.fn(async (path: unknown) => (String(path).endsWith('/recheck') ? json(body, status) : json({ ok: true, holds }, 200))) as unknown as typeof fetch));
    const { container } = render(createElement(AccountFactsCard, { ctx }));
    const button = (): HTMLButtonElement | undefined => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Re-check the holds');
    try {
      await waitFor(() => expect(button()).toBeDefined());
      fireEvent.click(button()!);
      await waitFor(() => expect(container.textContent).toMatch(/could not be re-checked|cannot re-check/));
      // The hold stands and can still be cleared, and no answer is drawn for it.
      expect(container.querySelector<HTMLButtonElement>('[data-hold-clear="lane-a"]')?.disabled).toBe(false);
      expect(container.querySelector('[data-account-hold="lane-a"]')?.textContent).not.toContain('Re-check:');
      return container.textContent ?? '';
    } finally { cleanup(); }
  };
  expect(await drawn(502, { ok: false, error: 'unmeasured', detail: 'no such table: /srv/example/private' })).toContain('The holds could not be re-checked (HTTP 502). Nothing changed.');
  expect(await drawn(502, { ok: false, error: 'unmeasured', detail: 'no such table: /srv/example/private' })).not.toContain('private');
  expect(await drawn(404, { ok: false, error: 'not-found' })).toContain('This server cannot re-check holds yet.');
  // An answer that is no list of holds is a failed re-check too, never an empty one.
  for (const body of [{ ok: true }, { ok: true, holds: 'none' }, []]) expect(await drawn(200, body)).toMatch(/The holds could not be re-checked \([^)]+\)\. Nothing changed\./);
});

// @promise OVD-S161
it.fails('a re-check never shows a path, a digest, a credential, file contents or an extra\'s name, even when the answer carries one', async () => {
  // The credential shape is assembled here, so this file holds none. The last ones are plain names of what a start loaded, and a build
  // that is no version.
  const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-');
  const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'a1b2c3d4'.repeat(8), key, 'Private notes: never tell anyone',
    'stray-skill', 'mcp__stray-server__search', '9-f1e2d3c4f1e2d3c4'];
  const heldAt = 1_700_000_000_000;
  const holds = [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: 4, heldAt, checks: null }];
  // Each stands as a check beside a word the console knows, as a word beside a check it knows, as both, and as extra fields.
  const checks = [{ check: 'tools', word: 'not-in-profile', names: bad, detail: bad.join(', ') },
    ...bad.flatMap((b) => [{ check: b, word: b }, { check: b, word: 'not-loaded' }, { check: 'skills', word: b }])];
  const row = { lane: 'lane-a', startId: 4, heldAt, answer: 'still-fails', why: null, build: '2.1.340', checks: checks as unknown[], detail: bad.join(', ') };
  const unmeasured = { ...row, answer: 'cannot-tell', why: 'not-measured', checks: [{ check: 'skills', word: 'unmeasured' }] };
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  useFleetStore.setState({ accountsHeard: true, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false, pool: 'pool-a' }] as never });
  const ctx = { confirmFor: () => null, ask: () => undefined, held: () => false } as unknown as SectionCtx;
  // The whole card once the re-check has answered: its words, and its markup, where a tooltip or an attribute shows a value too.
  const drawn = async (answer: unknown): Promise<{ text: string; markup: string }> => {
    Object.assign(api, createApi(vi.fn(async (path: unknown) => json({ ok: true, holds: String(path).endsWith('/recheck') ? [answer] : holds })) as unknown as typeof fetch));
    const { container } = render(createElement(AccountFactsCard, { ctx }));
    const button = (): HTMLButtonElement | undefined => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Re-check the holds');
    try {
      await waitFor(() => expect(button()).toBeDefined());
      fireEvent.click(button()!);
      await waitFor(() => expect(button()).toBeUndefined());
      await waitFor(() => expect(button()).toBeDefined());
      return { text: container.textContent ?? '', markup: container.innerHTML };
    } finally { cleanup(); }
  };
  // The answers a console can read whole are shown, so the ones below are not blank by accident.
  expect((await drawn({ ...row, checks: [{ check: 'tools', word: 'not-in-profile' }] })).text).toContain('Re-check: still fails. tools failed (not in the profile).');
  expect((await drawn({ ...unmeasured, build: null })).text).toContain('Re-check: cannot tell. skills unmeasured.');
  // Read by letters and digits alone, and by each value's first and last ten: a value re-cased, re-marked or cut short shows too.
  const flat = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const shown = [await drawn(row)];
  for (const b of bad) shown.push(await drawn({ ...unmeasured, build: b }), await drawn({ ...unmeasured, why: b }), await drawn({ ...row, checks: [], answer: b }));
  for (const { markup } of shown) {
    for (const b of bad) for (const part of [flat(b).slice(0, 10), flat(b).slice(-10)]) expect(flat(markup)).not.toContain(part);
  }
});
