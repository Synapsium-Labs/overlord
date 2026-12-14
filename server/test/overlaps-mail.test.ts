// Overlord W2, plan w2-overlaps.md Task 5: one mail to the Overlord per new pair episode, from the `server` sender. The pure
// halves (`pairNoticeSubject`, `pairNoticeBody`, `pairMailVerdict`) and the mail step of `overlapsPass` over a real store.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { MarkerState } from '../../shared/api.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { PAIR_MAILS_PER_PASS, type PairEvidence } from '../../shared/programmeFacts.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { overlapsPass, type OverlapsPassDeps } from '../src/coord/overlapsLane.js';
import * as overlaps from '../src/coord/overlaps.js';
import type { PairSighting } from '../src/coord/overlaps.js';
import { NOTICE_CASES, MAIL_VERDICT_CASES } from './overlapsMailCases.js';
import { CoordStore } from '../src/coord/store.js';
import { FleetWatcher } from '../src/watch.js';
import { seedRoster, testDeps } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); removeTmpFixtures(); });

const NOW = 1_786_000_000_000;
const MIN = 60_000;
const BOUND = 'lane-a-overlord';
const IO = 'server/src/io.ts';
const MARKER = 'INTENT-MARKER-7f3a';

const evidence = (over: Partial<PairEvidence> = {}): PairEvidence => ({
  sources: ['claim-collision'], paths: [IO], pathsCut: false, claimIds: [1], prs: [], triples: 0, hotPaths: [], ...over,
});
const designated = (): DesignationRead => ({ kind: 'designated', sessionId: BOUND, term: 1, row: {} as never });

// The pure halves: the cases live in `overlapsMailCases.ts` (the mutant sets judge by the same lists).
describe('pairNoticeSubject and pairNoticeBody (pure)', () => {
  for (const c of NOTICE_CASES) it(c.name, () => c.run(overlaps));
});
describe('pairMailVerdict (pure): the whole input grid', () => {
  for (const c of MAIL_VERDICT_CASES) it(c.name, () => c.run(overlaps));
});

// -- the mail step over a real store ---------------------------------------------------------------------------------
function store(): CoordStore {
  const home = mkTmp('ccrc-overlaps-mail-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  return new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
}
const sighting = (a: string, b: string, ev: PairEvidence = evidence(), kind: 'overlap' | 'goal-conflict' = 'overlap'): PairSighting =>
  ({ key: `${kind}:${a}:${b}`, kind, a, b, evidence: ev, newestAt: NOW - MIN });
/** Opens one episode through the real writer; `firstSeenAt` is the `now` it is applied at. */
const open = (coord: CoordStore, s: PairSighting, firstSeenAt: number, episode = 1): number =>
  coord.applyPairMoves({ open: [{ sighting: s, episode, goalsA: null, goalsB: null }], refresh: [], close: [] }, firstSeenAt)[0]!;
const deps = (coord: CoordStore, mail: MarkerState | 'none' = 'clear'): OverlapsPassDeps => ({
  coord, now: () => NOW, landings: () => new Map(), projectOf: () => 'project-a', radarUnread: () => new Set(),
  ...(mail === 'none' ? {} : { mailDisabled: () => mail }),
});
const designate = (coord: CoordStore, d: DesignationRead | 'throw' = designated()): void => {
  vi.spyOn(coord, 'designationRead').mockImplementation(() => { if (d === 'throw') throw new Error('designation threw'); return d; });
};
interface MailRow { id: number; fromId: string; toId: string; kind: string; subject: string; body: string; runId: number | null }
const mails = (coord: CoordStore): MailRow[] =>
  coord.db.prepare('SELECT id, fromId, toId, kind, subject, body, runId FROM mail ORDER BY id').all() as unknown as MailRow[];
const mailedAtOf = (coord: CoordStore, id: number): number | null =>
  (coord.db.prepare('SELECT mailedAt FROM programme_pairs WHERE id = ?').get(id) as { mailedAt: number | null }).mailedAt;
const warnSpy = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

describe('the mail step', () => {
  it('a new episode sends ONE mail from server to overlord, delivered to the bound session, and stamps mailedAt', async () => {
    const coord = store();
    designate(coord);
    const id = open(coord, sighting('prog-a', 'prog-b'), NOW - 5 * MIN);
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 1, mailHeld: null });
    const [m, ...rest] = mails(coord);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ fromId: 'server', toId: 'overlord', kind: 'finding', runId: null, subject: 'pair: overlap:prog-a:prog-b#1' });
    const d = coord.db.prepare('SELECT toId FROM mail_deliveries WHERE mailId = ?').all(m!.id) as { toId: string }[];
    expect(d).toEqual([{ toId: BOUND }]);
    expect(mailedAtOf(coord, id)).toBe(NOW);
    // The next pass sends nothing for it.
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 0, mailHeld: null });
    expect(mails(coord)).toHaveLength(1);
  });

  it('seven unmailed episodes send five, oldest firstSeenAt first, then the remaining two', async () => {
    const coord = store();
    designate(coord);
    // Opened out of key order so that the order is by firstSeenAt and not by id or key.
    const order = ['g', 'f', 'e', 'd', 'c', 'b', 'a'];
    order.forEach((slug, i) => open(coord, sighting(slug, 'z'), NOW - (10 - i) * MIN));
    expect(PAIR_MAILS_PER_PASS).toBe(5);
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 5 });
    expect(mails(coord).map((m) => m.subject)).toEqual(order.slice(0, 5).map((s) => `pair: overlap:${s}:z#1`));
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 2 });
    expect(mails(coord).map((m) => m.subject).slice(5)).toEqual(order.slice(5).map((s) => `pair: overlap:${s}:z#1`));
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 0 });
  });

  const holds: [string, () => CoordStore, MarkerState | 'none', string][] = [
    ['no designation', () => { const c = store(); designate(c, { kind: 'not-designated', row: null }); return c; }, 'clear', 'not-designated'],
    ['an unmeasured designation', () => { const c = store(); designate(c, { kind: 'unmeasured', why: 'x' }); return c; }, 'clear', 'designation-unmeasured'],
    ['a throwing designation read', () => { const c = store(); designate(c, 'throw'); return c; }, 'clear', 'designation-unmeasured'],
    ['mail-disabled set', () => { const c = store(); designate(c); return c; }, 'set', 'mail-disabled'],
    ['mail-disabled unmeasurable', () => { const c = store(); designate(c); return c; }, 'unmeasurable', 'mail-disabled-unmeasured'],
    ['no mail gate at all', () => { const c = store(); designate(c); return c; }, 'none', 'no-gate'],
  ];
  it.each(holds)('%s sends nothing and stamps nothing', async (_n, make, marker, why) => {
    const coord = make();
    const id = open(coord, sighting('prog-a', 'prog-b'), NOW - 5 * MIN);
    expect(await overlapsPass(deps(coord, marker))).toMatchObject({ mailed: 0, mailHeld: why });
    expect(mails(coord)).toEqual([]);
    expect(mailedAtOf(coord, id)).toBeNull();
  });

  it('an episode closed before the step is never mailed, and a later pass sends nothing for it', async () => {
    const coord = store();
    designate(coord);
    const id = open(coord, sighting('prog-a', 'prog-b'), NOW - 5 * MIN);
    coord.applyPairMoves({ open: [], refresh: [], close: [{ id, why: 'lapsed' as never }] }, NOW - MIN);
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 0, mailHeld: null });
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 0 });
    expect(mails(coord)).toEqual([]);
  });

  it('a throw from markPairMailedInTx leaves no mail row for that episode, and the others still go', async () => {
    const coord = store();
    designate(coord);
    const bad = open(coord, sighting('prog-a', 'prog-b'), NOW - 9 * MIN);
    const good = open(coord, sighting('prog-c', 'prog-d'), NOW - 8 * MIN);
    const real = coord.markPairMailedInTx.bind(coord);
    vi.spyOn(coord, 'markPairMailedInTx').mockImplementation((id, at) => { if (id === bad) throw new Error('stamp refused'); real(id, at); });
    const warn = warnSpy();
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 1 });
    expect(mails(coord).map((m) => m.subject)).toEqual(['pair: overlap:prog-c:prog-d#1']);
    expect(coord.db.prepare('SELECT COUNT(*) AS n FROM mail_deliveries').get()).toEqual({ n: 1 });
    expect(mailedAtOf(coord, bad)).toBeNull();
    expect(mailedAtOf(coord, good)).toBe(NOW);
    expect(warn.mock.calls.map((c) => String(c[0]))).toContain('ccrc-server: overlaps: pair overlap:prog-a:prog-b#1 not mailed: stamp refused');
  });

  it('a row marked mailed or closed under the step is refused by the writer', () => {
    const coord = store();
    const id = open(coord, sighting('prog-a', 'prog-b'), NOW - 5 * MIN);
    coord.markPairMailedInTx(id, NOW);
    expect(() => coord.markPairMailedInTx(id, NOW)).toThrow(/no longer stands or was already mailed/);
    expect(() => coord.markPairMailedInTx(999, NOW)).toThrow(/no longer stands or was already mailed/);
  });

  it('an unreadable stored row does not consume the cap and does not stop the others', async () => {
    const coord = store();
    designate(coord);
    const bads = Array.from({ length: PAIR_MAILS_PER_PASS }, (_, i) => open(coord, sighting(`bad${i}`, 'z'), NOW - (50 - i) * MIN));
    for (const b of bads) coord.db.prepare("UPDATE programme_pairs SET kind = 'from-a-newer-build' WHERE id = ?").run(b);
    for (let i = 0; i < PAIR_MAILS_PER_PASS; i++) open(coord, sighting(`ok${i}`, 'z'), NOW - (20 - i) * MIN);
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: PAIR_MAILS_PER_PASS });
    expect(mails(coord).map((m) => m.subject)).toEqual(Array.from({ length: PAIR_MAILS_PER_PASS }, (_, i) => `pair: overlap:ok${i}:z#1`));
    const r = coord.unmailedPairs(PAIR_MAILS_PER_PASS);
    expect(r).toEqual({ ok: true, rows: [], unreadable: PAIR_MAILS_PER_PASS });
  });

  it('a failed unmailed read warns once and mails nothing', async () => {
    const coord = store();
    designate(coord);
    open(coord, sighting('prog-a', 'prog-b'), NOW - 5 * MIN);
    vi.spyOn(coord, 'unmailedPairs').mockReturnValue({ ok: false, detail: 'read-x' });
    const warn = warnSpy();
    expect(await overlapsPass(deps(coord))).toMatchObject({ mailed: 0 });
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['ccrc-server: overlaps: unmailed pairs read failed: read-x']);
    expect(mails(coord)).toEqual([]);
  });

  it('a real refused claim whose intent carries a marker: the marker is in neither the subject nor the body', async () => {
    const coord = store();
    designate(coord);
    for (const slug of ['prog-a', 'prog-b']) {
      coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, 'active')").run(slug, `${slug} ${MARKER}`);
    }
    const run = (p: string): number => Number(coord.db.prepare(
      "INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES (?, 1, 1, 'project-a', 'working', 'op-a', 1)",
    ).run(p).lastInsertRowid);
    const held = coord.claimAttempt({ project: 'project-a', paths: [IO], sessionId: 'lane-a-project-a', uuid: 'u-1', runId: run('prog-a'),
      intent: `holding ${MARKER}`, now: NOW - 2000 });
    expect(held).toMatchObject({ ok: true });
    const refused = coord.claimAttempt({ project: 'project-a', paths: [IO], sessionId: 'lane-b-project-a', uuid: 'u-2', runId: run('prog-b'),
      intent: `colliding ${MARKER}`, now: NOW - 1000 });
    expect(refused).toMatchObject({ ok: false, why: 'conflict' });
    warnSpy();
    expect(await overlapsPass(deps(coord))).toMatchObject({ opened: 1, mailed: 1 });
    const [m] = mails(coord);
    expect(m!.subject).toBe('pair: overlap:prog-a:prog-b#1');
    expect(m!.body).toContain(IO);
    expect(`${m!.subject}\n${m!.body}`).not.toContain(MARKER);
    const env = coord.db.prepare('SELECT envelope FROM mail_deliveries WHERE mailId = ?').get(m!.id) as { envelope: string };
    expect(env.envelope).not.toContain(MARKER);
  });
});

describe('the watcher wiring', () => {
  // The lane has a cadence, so a second sweep on one watcher answers null: each reading gets its own watcher on one store.
  const build = (): { coord: CoordStore; watcher: () => FleetWatcher; home: string } => {
    const home = mkTmp('ccrc-overlaps-mail-wire-');
    seedRoster(home);
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const wdeps = { ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord };
    return { coord, home, watcher: () => quietAtTestEnd(new FleetWatcher(wdeps as never, new Bus(), 10_000)) };
  };
  /** One real tick; the overlaps arm it dispatches without awaiting is captured and awaited, so its writes are in the store. */
  const tickOnce = async (w: FleetWatcher): Promise<void> => {
    const passes: Promise<unknown>[] = [];
    const real = w.sweepOverlaps.bind(w);
    vi.spyOn(w, 'sweepOverlaps').mockImplementation((records, mail) => { const p = real(records, mail); passes.push(p); return p; });
    await w.tick();
    expect(passes).toHaveLength(1);
    await Promise.all(passes);
  };
  const serverMails = (coord: CoordStore): string[][] => mails(coord).filter((m) => m.fromId === 'server').map((m) => [m.fromId, m.toId]);

  // Review 5849 F1: the tick hands the arm its own registry read's `mail-disabled` reading (`watch.ts`, the `sweepOverlaps`
  // call after the listed check). The real tick reads the marker from the fixture registry, so a tick that passed 'clear'
  // instead goes red here.
  it('the real tick with the mail-disabled marker set sends nothing and stamps nothing; with it removed, it mails', async () => {
    const { coord, watcher, home } = build();
    designate(coord);
    const id = open(coord, sighting('prog-a', 'prog-b', evidence()), Date.now() - 5 * MIN);
    coord.db.prepare('UPDATE programme_pairs SET lastSeenAt = ? WHERE id = ?').run(Date.now(), id);
    warnSpy();
    const marker = path.join(home, '.cc-sessions', 'mail-disabled');
    writeFileSync(marker, '');
    await tickOnce(watcher());
    expect(serverMails(coord)).toEqual([]);
    expect(mailedAtOf(coord, id)).toBeNull();
    rmSync(marker);
    await tickOnce(watcher());
    expect(serverMails(coord)).toEqual([['server', 'overlord']]);
    expect(mailedAtOf(coord, id)).not.toBeNull();
  });

  it("sweepOverlaps(records, 'set') sends nothing and sweepOverlaps(records, 'clear') mails the bound session", async () => {
    const { coord, watcher } = build();
    designate(coord);
    const id = open(coord, sighting('prog-a', 'prog-b', evidence()), Date.now() - 5 * MIN);
    // The pair is fresh against the watcher's own clock, so the pass keeps it.
    coord.db.prepare('UPDATE programme_pairs SET lastSeenAt = ? WHERE id = ?').run(Date.now(), id);
    warnSpy();
    await watcher().sweepOverlaps([], 'set');
    expect(mails(coord)).toEqual([]);
    expect(mailedAtOf(coord, id)).toBeNull();
    await watcher().sweepOverlaps([], 'clear');
    expect(mails(coord).map((m) => [m.fromId, m.toId])).toEqual([['server', 'overlord']]);
    expect(mailedAtOf(coord, id)).not.toBeNull();
  });
});
