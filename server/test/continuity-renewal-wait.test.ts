// The wait of a renewal ccd refused because its session is busy (#5670, spec 2026-12-26-renewal-checks-design.md section 3, slice
// restart-when-idle): what ccd's refusal says, which refusals wait, how long, and when the restart is asked for again.
// Pure deciders here; the walk on a real store is in `continuity-renewal-wait-walk.test.ts`.
import { describe, it, expect } from 'vitest';
import { ccdSessionHost } from '../src/continuity/ccdSessionHost.js';
import { HIBERNATE_FRESH_CAP } from '../src/ccdargv.js';
import {
  BUSY_CODES, BUSY_WAIT_LIMIT_MS, REFUSAL_WORDS, busyWaitOf, clearingDeadlineOf, refusalOf, refusalText, refusalWaits, renewMayGo, sessionSeen,
} from '../src/continuity/renewalRefusal.js';
import type { RenewResult } from '../src/continuity/sessionHost.js';

const line = (said: string): string => `ccd: session-busy: ${said}; nothing was touched\n`;

/** What the real adapter answers when ccd exits 3 with this stderr. */
const answered = async (stderr: string): Promise<{ answer: RenewResult; logs: string[] }> => {
  const logs: string[] = [];
  const host = ccdSessionHost({
    runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr, killed: false, signal: null, exitCode: 3 }),
    fleetState: { ccdVerbs: ['hibernate', HIBERNATE_FRESH_CAP] }, send: async () => ({ ok: true }), usage: async () => ({ kind: 'absent' }),
    startsOf: () => ({ ok: true, rows: [] }), log: (l) => logs.push(l),
  });
  return { answer: await host.renew('acct-a-demo', 2), logs };
};
const refused = async (stderr: string) => {
  const { answer } = await answered(stderr);
  if (answer.kind !== 'refused') throw new Error(`not refused: ${answer.kind}`);
  return answer;
};

describe('what ccd\'s refusal says', () => {
  it('a marker that reads working waits; one that reads failed, nothing or an unknown word does not', async () => {
    const rows = [
      ['marker — the turn marker reads working, not done', { reason: 'marker', cause: 'working' }, true],
      ['marker — the turn marker reads failed, not done', { reason: 'marker', cause: 'failed' }, false],
      ['marker — the turn marker reads nothing readable, not done', { reason: 'marker', cause: 'nothing-readable' }, false],
      ['marker — the turn marker reads paused, not done', { reason: 'marker', cause: 'unrecognised' }, false],
      ['marker', { reason: 'marker', cause: 'unrecognised' }, false],
    ] as const;
    for (const [said, want, waits] of rows) {
      const r = await refused(line(said));
      expect(r, said).toEqual({ kind: 'refused', ...want });
      expect(refusalWaits(r), said).toBe(waits);
    }
  });

  it('busy waits whatever its detail, and keeps only a code of the list', async () => {
    const rows = [
      ['busy — mid-turn', 'mid-turn'], ['busy — pane-unreadable: tmux capture-pane rc=1', 'pane-unreadable'],
      ['busy — no-box: no input box on screen, a dialog is open', 'no-box'],
      ['busy — status-unreadable: no status in /srv/box/a b/1.json, pane 30 cols', 'status-unreadable'],
      ['busy — /srv/box/secret: x', 'unrecognised'], ['busy — ', 'unrecognised'], ['busy', 'unrecognised'],
    ] as const;
    for (const [said, cause] of rows) {
      const r = await refused(line(said));
      expect(r, said).toEqual({ kind: 'refused', reason: 'busy', cause });
      expect(refusalWaits(r), said).toBe(true);
    }
  });

  it('every other word of ccd\'s list lasts, and an unlisted one reads unrecognised', async () => {
    for (const word of REFUSAL_WORDS.filter((w) => w !== 'busy' && w !== 'marker')) {
      const r = await refused(line(`${word} — /srv/box/x says so`));
      expect(r, word).toEqual({ kind: 'refused', reason: word });
      expect(refusalWaits(r), word).toBe(false);
    }
    for (const stderr of [line('/srv/box/x — y'), 'something odd in /srv/box/x\nmore', '', 'ccd: session-busy: busy-ish — z']) {
      const r = await refused(stderr);
      expect(r, stderr).toEqual({ kind: 'refused', reason: 'unrecognised' });
      expect(refusalWaits(r), stderr).toBe(false);
    }
  });

  it('nothing ccd wrote but a listed code reaches the words a log line carries', async () => {
    for (const said of ['busy — status-unreadable: no status in /srv/box/1.json', 'busy — quiet-unmeasured: no statusUpdatedAt in /srv/box/1.json',
      'recent-swap — /srv/box/a.lastswap does not read as an epoch', 'busy — /srv/box/x', '/srv/box/x']) {
      const { answer, logs } = await answered(line(said));
      if (answer.kind !== 'refused') throw new Error(answer.kind);
      expect(refusalText(answer), said).not.toMatch(/\/|srv/);
      expect(logs, said).toEqual([]);
    }
    expect(refusalText({ reason: 'busy', cause: 'mid-turn' })).toBe('busy: mid-turn');
    expect(refusalText({ reason: 'held' })).toBe('held');
  });

  it('a refusal with no cause at all: busy waits, a marker does not, and an answer read back as its word alone does not', () => {
    expect(refusalWaits({ reason: 'busy' })).toBe(true);
    expect(refusalWaits({ reason: 'marker' })).toBe(false);
    expect(refusalWaits({ reason: 'held before the call: busy' })).toBe(false);
    expect(refusalWaits({} as { reason: string })).toBe(false);
  });

});

describe('how long a refused renewal waits, from its stored calls', () => {
  const T = 5_000_000;
  const call = (n: number, at: number, answer: string | null, wait?: { cause: string; at: number }) => ({ try: n, at, answer, ...(wait === undefined ? {} : { wait }) });
  const busy = (n: number, at: number, cause = 'busy: mid-turn') => call(n, at - 40, 'refused', { cause, at });

  it('begins at the first refusal that waits, when it was answered, whatever ccd says later', () => {
    expect(busyWaitOf([])).toBeNull();
    expect(busyWaitOf([call(1, T, 'refused')])).toBeNull();
    expect(busyWaitOf([call(1, T, 'unreachable'), call(2, T + 1, null)])).toBeNull();
    expect(busyWaitOf([busy(1, T)])).toEqual({ since: T, cause: 'busy: mid-turn', until: T + BUSY_WAIT_LIMIT_MS });
    expect(busyWaitOf([busy(1, T, 'marker: working'), busy(2, T + 90_000, 'busy: no-box')]))
      .toEqual({ since: T, cause: 'busy: no-box', until: T + BUSY_WAIT_LIMIT_MS });
    expect(busyWaitOf([busy(1, T, 'busy: no-box'), busy(2, T + 90_000, 'marker: working')]))
      .toEqual({ since: T, cause: 'marker: working', until: T + BUSY_WAIT_LIMIT_MS });
  });

  it('the clearing deadline: untouched with no wait, the limit in one, and 90 s for a call whose answer is out, lost or started', () => {
    expect(clearingDeadlineOf([])).toBeNull();
    expect(clearingDeadlineOf([call(1, T, null)])).toBeNull();
    expect(clearingDeadlineOf([call(1, T, 'unreachable')])).toBeNull();
    expect(clearingDeadlineOf([busy(1, T)])).toBe(T + 600_000);
    expect(clearingDeadlineOf([busy(1, T), busy(2, T + 60_000)])).toBe(T + 600_000);
    expect(clearingDeadlineOf([call(1, T - 30_000, 'unreachable'), busy(2, T)])).toBe(T + 600_000);
    for (const answer of [null, 'unreachable', 'started']) {
      expect(clearingDeadlineOf([busy(1, T), call(2, T + 590_000, answer)]), String(answer)).toBe(T + 680_000);
      // A second lost answer does not begin the 90 s again.
      expect(clearingDeadlineOf([busy(1, T), call(2, T + 60_000, answer), call(3, T + 90_000, 'unreachable')]), String(answer)).toBe(T + 150_000);
    }
    expect(clearingDeadlineOf([busy(1, T), call(2, T + 60_000, 'refused')])).toBe(T + 600_000);
  });

  it('the restart is asked for again only where the server reads the session idle, and never at the limit or after it', () => {
    const waited = [busy(1, T)];
    for (const [seen, may] of [['idle', true], ['busy', false], ['unread', false]] as const) expect(renewMayGo(waited, seen, T + 30_000), seen).toBe(may);
    expect(renewMayGo(waited, 'idle', T + 599_999)).toBe(true);
    expect(renewMayGo(waited, 'idle', T + 600_000)).toBe(false);
    expect(renewMayGo(waited, 'idle', T + 600_001)).toBe(false);
  });

  it('no refusal that waits holds nothing back: a first call into a reply, and the retry of a lost answer', () => {
    for (const seen of ['idle', 'busy', 'unread'] as const) {
      expect(renewMayGo([], seen, T)).toBe(true);
      expect(renewMayGo([call(1, T, 'unreachable')], seen, T + 30_000)).toBe(true);
    }
  });

  it('a lost answer after a refusal is retried unless the server sees the reply', () => {
    const lost = [busy(1, T), call(2, T + 30_000, 'unreachable')];
    for (const [seen, may] of [['idle', true], ['busy', false], ['unread', true]] as const) expect(renewMayGo(lost, seen, T + 60_000), seen).toBe(may);
    expect(renewMayGo(lost, 'unread', T + 600_000)).toBe(false);
  });

  it('what the server sees: an unread drain is unread, never busy; a marker holds only while it reads working', () => {
    const mark = (state: string) => ({ ok: true, state }) as never;
    const none = { ok: false, reason: 'absent' } as const;
    expect(sessionSeen(undefined, none)).toBe('unread');
    expect(sessionSeen({ held: true, reason: 'unmeasured' }, mark('working'))).toBe('unread');
    expect(sessionSeen({ held: false }, mark('done'))).toBe('idle');
    expect(sessionSeen({ held: true, reason: 'live-word' }, mark('done'))).toBe('busy');
    expect(sessionSeen({ held: true, reason: 'menu' }, mark('done'))).toBe('busy');
    expect(sessionSeen({ held: true, reason: 'marker' }, mark('working'))).toBe('busy');
    for (const m of [mark('failed'), none, { ok: false, reason: 'unmeasured' } as const, { ok: false, reason: 'malformed' } as const, undefined]) {
      expect(sessionSeen({ held: true, reason: 'marker' }, m)).toBe('idle');
    }
  });

  it('the wait is 10 minutes, and every code is a plain word', () => {
    expect(BUSY_WAIT_LIMIT_MS).toBe(600_000);
    for (const c of BUSY_CODES) expect(c).toMatch(/^[a-z-]+$/);
    expect(refusalOf(line('busy — mid-turn'))).toEqual({ reason: 'busy', cause: 'mid-turn' });
  });
});
