// Run notice provenance remaining, Task 6: the landing sweep's two notices, `merged:#<n>` and `dequeued:#<n>@<at>`, bound in
// `hold` mode (change 7). Driven through the real watcher over a real store in a fixture HOME, the way `pr-queue-lane.test.ts`
// drives it. Bound at `merging`; mailed with no evidence at `planned` (`no-witness`); a changed claimant HOLDS the notice (no
// mail, no evidence, no feed record, no latch, one warn) and the next sweep, over the unchanged run, sends it once.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Runner } from '../src/exec.js';
import { FleetWatcher } from '../src/watch.js';
import { NotifyLog } from '../src/notifylog.js';
import { dequeuedSubject, mergedSubject } from '../src/coord/rundefs.js';
import { queueSystemMail } from '../src/coord/rundefsTx.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { HIBERNATE_DISABLED_MARKER } from '../src/coord/hibernate.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import {
  COORD, CONTROL_HEAD_SHA, LANDING_HC, LP, countsOf, evidenceOf, evidenceRows, landingMerging, landingNoRunEntry, landingStore, mergingRun, readerSnapshot, inspectNoticeReaders,
  wrapStore, type AnchorRead,
} from './runNoticeFixture.js';

const ID = 'demo-quiet-basin';
const T1 = '2026-09-23T11:30:00Z';
const T2 = '2026-09-23T12:05:00Z';

let warn: { mock: { calls: unknown[][] } };
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });
const heldLines = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('landing notice for') && l.includes('held ('));

const line = (extra: Record<string, unknown>, phase = 'open', state = 'OPEN', number = 42): string => JSON.stringify({
  id: ID, project: 'demo', repo: 'o/r', branch: 'ws/' + ID, base: 'origin/main', baseShort: 'main',
  tip: 'f'.repeat(40), ahead: 1, dirty: 0, commits: [], template: null,
  rows: [{ number, state, headRefName: 'ws/' + ID, headRefOid: 'deadbee', baseRefName: 'main', isCrossRepository: false,
    mergedAt: state === 'MERGED' ? '2026-09-23T12:30:00Z' : null, mergeCommit: state === 'MERGED' ? { oid: '7a68ca0' } : null,
    url: 'u', title: 't', isDraft: false, statusCheckRollup: null, ours: true }],
  phase, number, checkedAt: 1785300000000, reason: null, ...extra,
});
const dequeued = (at = T1): string => line({ queue: 'dequeued', queueAt: at });
const merged = (): string => line({}, 'merged', 'MERGED');

/** The fixture registry row of `ID`, a store with ONE open run of `COORD` for it, at `merging` or at `planned` bound to `ID`. */
function build(opts: { at?: 'merging' | 'planned'; noRun?: boolean; inject?: 'dedupe' | 'anchor' | 'after-evidence' } = {}) {
  const home = mkTmp('ccrc-notice-landing-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const [f, v] of [['uuid', 'u-' + ID], ['wrapper', 'claude'], ['workdir', '/w/' + ID],
    ['project', 'demo'], ['workspace', 'quiet-basin'], ['branch', 'ws/' + ID], ['base', 'origin/main']]) {
    writeFileSync(path.join(reg, `${ID}.${f}`), v!);
  }
  writeFileSync(path.join(reg, HIBERNATE_DISABLED_MARKER), '');
  const real = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  let runId: number | null = null;
  if (opts.noRun !== true) {
    if (opts.at === 'planned') {
      const o = real.openRun({ program: 'prog-a', title: 't', project: 'demo', wave: 2, waveOf: 5, claimedBy: COORD });
      if (!('id' in o)) throw new Error('fixture openRun refused');
      real.setSession(o.id, ID);   // F-9: a run is bound by setSession, not at open
      runId = o.id;
    } else {
      runId = mergingRun(real).runId;
      real.setSession(runId, ID);
    }
  }
  /** The claimant `runNoticeAnchor` reports, while `drift` is set: the run itself is unchanged. */
  const drift = { on: false, staleTold: false };
  const readers = inspectNoticeReaders(real, () => runId!, /^(merged|dequeued):#/, opts.inject);
  const coord = wrapStore(real, {
    ...(opts.at === 'planned' || opts.noRun === true ? {} : readers.wraps),
    runNoticeAnchor: (call, args) => {
      const r = (opts.at === 'planned' || opts.noRun === true ? call(...args) : readers.wraps.runNoticeAnchor(call, args)) as AnchorRead | null;
      return drift.on && r !== null ? { ...r, claimedBy: 'coord-b' } : r;
    },
    // A mail that lands between the sweep's "already told" read and its send: the read said no, the send finds the mail.
    hasMailWithSubject: (call, args) => (drift.staleTold ? false : call(...args)),
  });
  const log = new NotifyLog(path.join(home, 'notify.json'));
  let out = '';
  const runner: Runner = async (_c, args) => {
    if (args[0] === 'pr-state') return { ran: true, code: 0, stdout: out, stderr: '' };
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const watcher = (): FleetWatcher => quietAtTestEnd(new FleetWatcher({ ...testDeps(home, runner), coord, notifyLog: log,
    push: { notify: async () => {} } as never, viewers: { isVisible: () => false } as never }, new Bus(), 10_000));
  let w = watcher();
  /** A server restart: a new watcher, its in-memory latch empty, over the same store. */
  const restart = (): void => { w.stop(); w = watcher(); };
  const sweep = async (next: string): Promise<void> => {
    out = next;
    w.kick('pr');
    await w.tick();
    await vi.waitFor(() => expect(w.inFlight('pr')).toBeNull());
  };
  const mails = () => real.mailForRecipient(COORD).filter((m) => m.fromId === 'operator');
  const queueFeed = () => real.feedEvents(200).filter((e) => e.kind === 'queue');
  return { real, runId, drift, sweep, restart, mails, queueFeed, readers, stop: () => w.stop() };
}
const moveInto = (s: CoordStore, runId: number, to: string): number => (s.db.prepare(
  'SELECT MAX(id) AS id FROM run_events WHERE runId = ? AND toState = ? AND fromState <> toState').get(runId, to) as { id: number }).id;

describe('landing notices bind in hold mode', () => {
  it('merged:# at merging is bound to the move into merging', async () => {
    const f = build();
    await f.sweep(merged());
    expect(f.readers.checked()).toBe(1);
    expect(f.readers.started()).toBe(1);
    f.readers.finish();
    f.readers.assertUnchanged();
    expect(f.readers.differences()).toEqual([]);
    const m = f.mails();
    expect(m.map((x) => x.subject)).toEqual([mergedSubject(42)]);
    expect(evidenceRows(f.real)).toEqual([{ mailId: m[0]!.id, runId: f.runId, program: 'prog-a', eventId: moveInto(f.real, f.runId!, 'merging'), notice: 'landing-merged' }]);
    f.stop();
  });

  it('dequeued:# at merging is bound to the move into merging', async () => {
    const f = build();
    await f.sweep(dequeued());
    expect(f.readers.checked()).toBe(1);
    expect(f.readers.started()).toBe(1);
    f.readers.finish();
    f.readers.assertUnchanged();
    expect(f.readers.differences()).toEqual([]);
    const m = f.mails();
    expect(m.map((x) => x.subject)).toEqual([dequeuedSubject(42, T1)]);
    expect(evidenceRows(f.real)).toEqual([{ mailId: m[0]!.id, runId: f.runId, program: 'prog-a', eventId: moveInto(f.real, f.runId!, 'merging'), notice: 'landing-dequeued' }]);
    expect(f.queueFeed()).toHaveLength(1);
    f.stop();
  });

  for (const [word, event] of [['merged', merged], ['dequeued', dequeued]] as const) {
    it.each(['dedupe', 'anchor', 'after-evidence'] as const)(`${word}: CONTROL reader probe during %s is detected`, async (point) => {
      const f = build({ inject: point });
      await f.sweep(event());
      expect(f.readers.checked()).toBe(1);
      expect(f.readers.started()).toBe(1);
      f.readers.finish();
      expect(f.readers.differences()).toEqual([point]);
      expect(() => f.readers.assertUnchanged()).toThrow();
      f.stop();
    });
  }

  it('dequeued:# for a survivor at planned, bound to the dequeued session (F-9), is mailed with no evidence: no-witness', async () => {
    const f = build({ at: 'planned' });
    await f.sweep(dequeued());
    expect(f.mails().map((x) => x.subject)).toEqual([dequeuedSubject(42, T1)]);
    expect(evidenceRows(f.real)).toEqual([]);
    expect(f.queueFeed()).toHaveLength(1);
    expect(heldLines()).toEqual([]);
    f.stop();
  });

  for (const [name, first, subject, key] of [
    ['merged:#', merged, mergedSubject(42), `${ID}#42:merged@`],
    ['dequeued:#', dequeued, dequeuedSubject(42, T1), `${ID}#42:dequeued@${T1}`],
  ] as const) {
    it(`${name}: a changed claimant HOLDS it (no mail, no evidence, no feed record, no latch, one warn), and the next sweep sends it once`, async () => {
      const f = build();
      f.drift.on = true;
      await f.sweep(first());
      expect(f.mails()).toEqual([]);
      expect(evidenceRows(f.real)).toEqual([]);
      expect(f.queueFeed()).toEqual([]);
      // Only the dequeue writes a feed record under this key; the merged notice has none, so its check would hold anyway
      // (the empty `queueFeed` above and the empty mail already cover it).
      if (key.includes('dequeued')) expect(f.real.hasNotice('queue', ID, key)).toBe(false);
      expect(heldLines()).toEqual([`ccrc-server: landing notice for ${ID} held (recipient-changed)`]);
      f.drift.on = false;
      await f.sweep(first());
      expect(f.mails().map((x) => x.subject)).toEqual([subject]);
      expect(evidenceRows(f.real)).toHaveLength(1);
      expect(f.queueFeed()).toHaveLength(name === 'merged:#' ? 0 : 1);
      await f.sweep(first());
      expect(f.mails()).toHaveLength(1);
      expect(evidenceRows(f.real)).toHaveLength(1);
      expect(heldLines()).toHaveLength(1);
      f.stop();
    });
  }

  it('nothing binds without a run: a dequeue with no open run, and one with no claimant, give a feed record only', async () => {
    const none = build({ noRun: true });
    await none.sweep(dequeued());
    expect(none.mails()).toEqual([]);
    expect(none.queueFeed()).toHaveLength(1);
    expect(evidenceRows(none.real)).toEqual([]);
    none.stop();
    const bare = build();
    bare.real.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(bare.runId!);
    await bare.sweep(dequeued());
    expect(bare.mails()).toEqual([]);
    expect(bare.queueFeed()).toHaveLength(1);
    expect(evidenceRows(bare.real)).toEqual([]);
    bare.stop();
  });

  for (const [name, first, subject] of [
    ['merged:#', merged, mergedSubject(42)], ['dequeued:#', dequeued, dequeuedSubject(42, T1)],
  ] as const) {
    it(`${name}: an identical outstanding mail is a duplicate: the sweep delivers and latches, with no second mail and no evidence`, async () => {
      const f = build();
      // The identical mail, still outstanding, queued without evidence; the sweep's "already told" read misses it (a race).
      f.drift.staleTold = true;
      expect(queueSystemMail(f.real, null, { fromId: 'operator', toId: COORD, runId: f.runId!, kind: 'status', subject, body: 'earlier' }).queued).toBe(true);
      await f.sweep(first());
      expect(f.mails()).toHaveLength(1);
      expect(evidenceRows(f.real)).toEqual([]);
      expect(f.queueFeed()).toHaveLength(name === 'merged:#' ? 0 : 1);
      expect(heldLines()).toEqual([]);
      // Latched: a second sweep in this process asks nothing and adds nothing.
      await f.sweep(first());
      expect(f.mails()).toHaveLength(1);
      expect(f.queueFeed()).toHaveLength(name === 'merged:#' ? 0 : 1);
      f.stop();
    });
  }

  it('a second removal\'s dequeued:# is its own mail with its own evidence', async () => {
    const f = build();
    await f.sweep(dequeued(T1));
    await f.sweep(dequeued(T2));
    const m = f.mails();
    expect(m.map((x) => x.subject).sort()).toEqual([dequeuedSubject(42, T1), dequeuedSubject(42, T2)].sort());
    expect(evidenceRows(f.real).map((r) => r.mailId).sort()).toEqual(m.map((x) => x.id).sort());
    f.stop();
  });
});

// ---- Task 7: the withdrawal's notices, bound in send-unbound mode (change 7), through the store's authority write ----
describe('the landing door notices bind in send-unbound mode', () => {
  const pinnedAtOf = (s: CoordStore, pr: number): number => {
    const r = s.readLanding(LP);
    if (!r.ok) throw new Error('fixture landing read refused');
    return r.facts.entries.find((e) => e.pr === pr)!.pinnedAt;
  };
  const entryIdOf = (s: CoordStore, pr: number): number => {
    const r = s.readLanding(LP);
    if (!r.ok) throw new Error('fixture landing read refused');
    return r.facts.entries.find((e) => e.pr === pr)!.id;
  };
  const unboundLines = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(' sent unbound ('));
  const runOf = (s: CoordStore, pr: number): number => {
    const r = s.readLanding(LP);
    if (!r.ok) throw new Error('fixture landing read refused');
    return r.facts.entries.find((e) => e.pr === pr)!.runId!;
  };
  const withdrawCmd = (pr: number, pinnedAt: number) => ({ kind: 'withdraw' as const, project: LP, pr, pinnedAt, setBy: 'operator' as const, actor: 'flag-off' });
  const mail = (s: CoordStore) => s.db.prepare("SELECT id, toId, runId, subject FROM mail WHERE subject LIKE 'landing-%' ORDER BY id").all() as
    { id: number; toId: string; runId: number | null; subject: string }[];
  /** A second run at `merging`, its entry (PR 8) after the first run's (PR 7). */
  function dependantRun(s: CoordStore): number {
    const opened = s.openRun({ program: 'prog-b', title: 't', project: LP, wave: 1, waveOf: 2, claimedBy: 'coord-b' });
    if (!('id' in opened)) throw new Error('fixture openRun refused');
    s.setSession(opened.id, 'lane-b-project-a-ws2');
    for (const to of ['dispatched', 'working', 'awaiting-review'] as const) if (!s.advance(opened.id, to, 'test').ok) throw new Error(`fixture advance ${to}`);
    if (!s.advanceLanding({ runId: opened.id, to: 'merging', causedBy: 'coordinator',
      landing: { kind: 'pin', head: CONTROL_HEAD_SHA, pr: 8, mode: 'off', handoffCommit: LANDING_HC } }).ok) throw new Error('fixture pin refused');
    const o = s.writeLandingAuthority({ kind: 'order', project: LP, pr: 8, setBy: 'lane-b', afterIds: [entryIdOf(s, 7)] }, 5000);
    if (!o.ok) throw new Error(`fixture order refused: ${o.error}`);
    return opened.id;
  }

  it('the withdrawn notice and each held notice are bound to their own entry\'s run, and the mail runId stays null', () => {
    const s = landingStore();
    const r1 = landingMerging(s, 'coord-a');
    const r2 = dependantRun(s);
    const before1 = readerSnapshot(s, r1);
    const before2 = readerSnapshot(s, r2, 'prog-b', 'coord-b');
    const done = s.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(s, 7)), 9000);
    expect(readerSnapshot(s, r1)).toStrictEqual(before1);
    expect(readerSnapshot(s, r2, 'prog-b', 'coord-b')).toStrictEqual(before2);
    expect(done).toMatchObject({ ok: true });
    const m = mail(s);
    expect(m.map((x) => [x.toId, x.runId, x.subject.split(':')[0]])).toEqual([['coord-a', null, 'landing-withdrawn'], ['coord-b', null, 'landing-held']]);
    expect(evidenceRows(s)).toEqual([
      { mailId: m[0]!.id, runId: r1, program: 'prog-a', eventId: s.runNoticeAnchor(r1)!.transitionId, notice: 'landing-withdrawn' },
      { mailId: m[1]!.id, runId: r2, program: 'prog-b', eventId: s.runNoticeAnchor(r2)!.transitionId, notice: 'landing-held' }]);
  });

  it('a run-less entry (its creation claimant) and a run-less dependant give mail and no evidence', () => {
    const s = landingStore();
    landingNoRunEntry(s, 'creator-a');
    const done = s.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(s, 7)), 9000);
    expect(done).toMatchObject({ ok: true });
    expect(mail(s).map((x) => [x.toId, x.runId])).toEqual([['creator-a', null]]);
    expect(evidenceRows(s)).toEqual([]);
  });

  it('a changed recipient: each notice still answers queued, the authority write completes, with a mail and no evidence', () => {
    const real = landingStore();
    landingMerging(real, 'coord-a');
    dependantRun(real);
    // The store calls the notices function on itself, so the wrap runs unbound: the anchor read inside the write drifts.
    const drifted = wrapStore(real, { runNoticeAnchor: (call, args) => {
      const r = call(...args) as AnchorRead | null;
      return r === null ? r : { ...r, claimedBy: 'coord-z' };
    } }, 'unbound');
    const done = drifted.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(real, 7)), 9000);
    expect(done).toMatchObject({ ok: true });
    if (!done.ok || !('notices' in done)) throw new Error('withdraw refused');
    expect(done.notices.map((n) => n.kind)).toEqual(['queued', 'queued']);
    expect(mail(real)).toHaveLength(2);
    expect(evidenceRows(real)).toEqual([]);
    expect(evidenceOf(real, mail(real)[0]!.id)).toEqual([]);
    // One warn line per unbound notice, each naming its own entry's run (the entry's, then the dependant's).
    expect(unboundLines()).toEqual([
      `ccrc-server: landing-withdrawn of run #${runOf(real, 7)} sent unbound (recipient-changed)`,
      `ccrc-server: landing-held of run #${runOf(real, 8)} sent unbound (recipient-changed)`]);
  });

  it('a withdrawal with one session notice sent unbound logs one warn line, only after the authority write committed', () => {
    const real = landingStore();
    const r1 = landingMerging(real, 'coord-a');
    const inTxAtWarn: boolean[] = [];
    warn = vi.spyOn(console, 'warn').mockImplementation(() => { inTxAtWarn.push(real.db.isTransaction); });
    const drifted = wrapStore(real, { runNoticeAnchor: (call, args) => {
      const r = call(...args) as AnchorRead | null;
      return r === null ? r : { ...r, claimedBy: 'coord-z' };
    } }, 'unbound');
    const done = drifted.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(real, 7)), 9000);
    expect(done).toMatchObject({ ok: true });
    expect(mail(real)).toHaveLength(1);
    expect(unboundLines()).toEqual([`ccrc-server: landing-withdrawn of run #${r1} sent unbound (recipient-changed)`]);
    expect(inTxAtWarn).toEqual([false]);   // the transaction had committed when the line went out
  });

  it('a warn that throws escapes after the commit: the withdrawal stands and the landing line is not fenced', () => {
    const real = landingStore();
    landingMerging(real, 'coord-a');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => { throw new Error('log sink broke'); });
    const drifted = wrapStore(real, { runNoticeAnchor: (call, args) => {
      const r = call(...args) as AnchorRead | null;
      return r === null ? r : { ...r, claimedBy: 'coord-z' };
    } }, 'unbound');
    // At the tip the log runs after the transaction, so its throw escapes the call (nothing answers `landing-db-commit`).
    expect(() => drifted.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(real, 7)), 9000)).toThrow('log sink broke');
    expect(mail(real)).toHaveLength(1);
    expect((real as unknown as { landingFence: unknown }).landingFence).toBeNull();
    const read = real.readLanding(LP);
    expect(read).toMatchObject({ ok: true });
  });

  it('a replay of the withdrawal queues no mail and writes no evidence', () => {
    const s = landingStore();
    landingMerging(s, 'coord-a');
    dependantRun(s);
    expect(s.writeLandingAuthority(withdrawCmd(7, pinnedAtOf(s, 7)), 9000)).toMatchObject({ ok: true });
    const before = countsOf(s);
    s.db.prepare('UPDATE landing_journal_cursor SET appliedSeq = appliedSeq - 1 WHERE id = 1').run();
    expect(s.replayLandingJournal()).toMatchObject({ ok: true, applied: 1 });
    expect(countsOf(s)).toEqual(before);
    expect(evidenceRows(s)).toHaveLength(2);
  });
});
