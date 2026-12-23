// The operator's requests read (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-operator-request-doors.md Task 4
// Step 1): `GET /api/requests`, grouped by Table 3 and ordered as plan §5 states. Real stores over a fixture coord.db; neutral names.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import { REQUEST_DONE_SHOWN_MS, REQUEST_GROUPS, type RequestGroup, type RequestListRow } from '../../shared/overlordRequests.js';
import type { RunState } from '../../shared/api.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { hashLine } from '../src/auth/secret.js';
import { openCoordDb } from '../src/coord/db.js';
import { stampRequestNewsInTx } from '../src/coord/overlordRequestStore.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import { buildServer } from '../src/server.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { MASKED, NOW, SECRET, makeOperatorRig, readRequests, useOperatorRigs, type OperatorRig } from './operatorRequestDoorHarness.js';
import { moveRequest, openProgrammes, openRequest, seedInProgress, seedRouted, useRigs } from './requestDoorHarness.js';

useRigs();
useOperatorRigs();

const PRIVATE_SENTENCE = 'a sentence only the operator wrote, kept in the private store';
const PASSPHRASE = 'fixture passphrase for the requests read';
const privateDbs: DatabaseSync[] = [];
const servers: FastifyInstance[] = [];
afterEach(async () => {
  for (const d of privateDbs.splice(0)) if (d.isOpen) d.close();
  for (const s of servers.splice(0)) await s.close();
});

interface ReadAnswer { ok: boolean; error?: string; requests: RequestListRow[]; at: number }
const readOf = async (rig: OperatorRig): Promise<ReadAnswer> => (await readRequests(rig)).json() as ReadAnswer;
const rowFor = (a: ReadAnswer, id: number): RequestListRow | undefined => a.requests.find((r) => r.id === id);

let wave = 100;
/** Opens a run of prog-a naming `requestId` and walks it to `to` through the store's own advance. */
function runAt(rig: OperatorRig, requestId: number, to: RunState): void {
  const r = rig.coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: ++wave, waveOf: null,
    claimedBy: 'lane-a', claimedByUuid: 'u-lane-a', requestId });
  if (!('id' in r)) throw new Error(`openRun refused: ${JSON.stringify(r)}`);
  const path: RunState[] = ['dispatched', 'working', 'awaiting-review', 'merging'];
  for (const step of path) {
    const adv = rig.coord.advance(r.id, step, 'test');
    if (!adv.ok) throw new Error(`advance to ${step} refused: ${JSON.stringify(adv)}`);
    if (step === to) return;
  }
  throw new Error(`no walk to ${to}`);
}
const news = (rig: OperatorRig, id: number, line: string, at: number): void => {
  tx(rig.db, () => { stampRequestNewsInTx(rig.db, id, line, at); });
};

describe('GET /api/requests: the group of each request', () => {
  it('puts a request in each Table 3 group, reading its runs through runsForRequest', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const needsYou = seedInProgress(rig); moveRequest(rig, needsYou, 'needs-you');
    const review = seedInProgress(rig); runAt(rig, review, 'awaiting-review');
    const landing = seedInProgress(rig); runAt(rig, landing, 'merging');
    const working = seedInProgress(rig); runAt(rig, working, 'working');
    const idle = seedRouted(rig);
    const done = seedInProgress(rig); moveRequest(rig, done, 'close');
    const a = await readOf(rig);
    const groups: Record<number, RequestGroup> = { [needsYou]: 'needs-you', [review]: 'review', [landing]: 'landing', [working]: 'working',
      [idle]: 'idle', [done]: 'done' };
    for (const [id, group] of Object.entries(groups)) expect(rowFor(a, Number(id))?.group, `request ${id}`).toBe(group);
    expect(a.ok).toBe(true);
    expect(a.at).toBe(NOW);
  });

  it('leaves out a request closed eight days ago, even with an awaiting-review run, and keeps one closed six days ago', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const old = seedInProgress(rig); runAt(rig, old, 'awaiting-review');
    moveRequest(rig, old, 'close', { at: NOW - 8 * 24 * 3_600_000 });
    const recent = seedInProgress(rig);
    moveRequest(rig, recent, 'close', { at: NOW - 6 * 24 * 3_600_000 });
    const a = await readOf(rig);
    expect(rowFor(a, old)).toBeUndefined();
    expect(rowFor(a, recent)?.group).toBe('done');
    expect(REQUEST_DONE_SHOWN_MS).toBe(7 * 24 * 3_600_000);
  });
});

describe('GET /api/requests: the order', () => {
  it('lists open before ended, by group order, then newest news first (none last), then newest id first', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const done = seedInProgress(rig); moveRequest(rig, done, 'close');
    const idleNoNewsLow = seedRouted(rig);
    const idleNewer = seedRouted(rig); news(rig, idleNewer, 'newer', NOW - 1_000);
    const idleOlder = seedRouted(rig); news(rig, idleOlder, 'older', NOW - 5_000);
    const idleNoNewsHigh = seedRouted(rig);
    const working = seedInProgress(rig); runAt(rig, working, 'working');
    const needsYou = seedInProgress(rig); moveRequest(rig, needsYou, 'needs-you');
    const a = await readOf(rig);
    expect(a.requests.map((r) => r.id)).toEqual([needsYou, working, idleNewer, idleOlder, idleNoNewsHigh, idleNoNewsLow, done]);
    expect(REQUEST_GROUPS.indexOf('needs-you')).toBeLessThan(REQUEST_GROUPS.indexOf('working'));
  });
});

describe('GET /api/requests: what a row carries', () => {
  it('masks the news line', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig);
    news(rig, id, `the token is ${SECRET}`, NOW - 1_000);
    const res = await readRequests(rig);
    expect(res.body).not.toContain(SECRET);
    expect(rowFor(res.json() as ReadAnswer, id)?.news).toBe(`the token is ${MASKED}`);
  });

  it('carries ids, words, times and the revision only: no summary, close note, counters or message text', async () => {
    const rig = await makeOperatorRig();
    const kept = seedRouted(rig, { summary: 'SUMMARY-WORDS-xyz', cites: [7, 9] });
    const failed = seedInProgress(rig);
    moveRequest(rig, failed, 'fail', { set: { closeNote: 'CLOSE-NOTE-xyz' } });
    const res = await readRequests(rig);
    expect(res.body).not.toContain('SUMMARY-WORDS-xyz');
    expect(res.body).not.toContain('CLOSE-NOTE-xyz');
    const a = res.json() as ReadAnswer;
    const row = rowFor(a, kept)!;
    expect(Object.keys(row).sort()).toEqual(['citedMessageIds', 'closedAt', 'group', 'id', 'lastNewsAt', 'news', 'openedAt', 'owner', 'parentRequestId',
      'revision', 'state', 'takenFrom'].sort());
    expect(row).toMatchObject({ id: kept, state: 'routed', group: 'idle', owner: 'prog-a', news: null, lastNewsAt: null, closedAt: null,
      takenFrom: null, parentRequestId: null, citedMessageIds: [7, 9] });
    expect(rowFor(a, failed)).toMatchObject({ state: 'failed', group: 'done' });
  });

  it('carries no text from the private store: a cited message\'s sentence appears nowhere, only its id (Task 4 Step 1)', async () => {
    const mdb = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-requests-read-private-')));
    privateDbs.push(mdb);
    let last = 0;
    const issuer: PrivacyIssuer = { kind: 'ready', issue(hi) { last = Math.max(hi ?? 0, last) + 1; return { ok: true, id: last }; } };
    const actor = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
      .operator(gateActorOf('Fixture browser', 'abcdef0123456789'));
    const recorded = new OperatorModelStore(mdb, issuer).recordMessage({ at: NOW - 60_000, sessionId: 'lane-a-project-a', term: 1, actor,
      text: PRIVATE_SENTENCE, mark: false, composedKey: null, offRecord: false });
    if (!recorded.ok) throw new Error(`${recorded.error}: ${recorded.detail}`);
    const rig = await makeOperatorRig();
    const id = seedRouted(rig, { cites: [recorded.value.id] });
    const res = await readRequests(rig);
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(PRIVATE_SENTENCE);
    expect(rowFor(res.json() as ReadAnswer, id)?.citedMessageIds).toEqual([recorded.value.id]);
  });

  it('answers an empty list for no requests', async () => {
    const rig = await makeOperatorRig();
    expect(await readOf(rig)).toEqual({ ok: true, requests: [], at: NOW });
    openRequest(rig);
    expect((await readOf(rig)).requests).toHaveLength(1);
  });
});

describe('GET /api/requests: the gate', () => {
  it('asks no account gate, and answers while sign-in is dark', async () => {
    const rig = await makeOperatorRig({ mode: 'dark' });
    seedRouted(rig);
    const res = await readRequests(rig);
    expect(res.statusCode).toBe(200);
    expect(rig.asks).toEqual([]);
  });

  it('is session-gated when armed: the real server answers 401 with no session and the list with one', async () => {
    const home = mkTmp('ccrc-requests-read-armed-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASSPHRASE, { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const base = testDeps(home);
    const app = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: true, cookieSecure: false }, coord });
    servers.push(app);
    await app.ready();
    const bare = await app.inject({ method: 'GET', url: '/api/requests' });
    expect(bare.statusCode).toBe(401);
    expect(bare.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const cookie = (Array.isArray(set) ? set[0]! : String(set)).split(';')[0]!;
    const signedIn = await app.inject({ method: 'GET', url: '/api/requests', headers: { cookie } });
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.json()).toMatchObject({ ok: true, requests: [] });
  });

  it('answers not-configured with no store', async () => {
    const rig = await makeOperatorRig({ coord: false });
    const res = await readRequests(rig);
    expect(res.statusCode).toBe(501);
    expect((res.json() as { error: string }).error).toBe('not-configured');
  });
});

// @promise OVD-S157
it.fails('exposes only current Overlord escalation evidence without private request text', async () => {
  const rig = await makeOperatorRig();
  openProgrammes(rig);
  const id = openRequest(rig, { summary: PRIVATE_SENTENCE });
  const { move } = moveRequest(rig, id, 'escalate');
  const other = seedInProgress(rig);
  moveRequest(rig, other, 'needs-you');
  const list = await readOf(rig);
  expect(rowFor(list, id)).toMatchObject({ escalation: { at: move.at, reason: 'needs-start', actId: null } });
  expect(rowFor(list, other)).not.toHaveProperty('escalation');
  expect(JSON.stringify(list)).not.toContain(PRIVATE_SENTENCE);
  moveRequest(rig, id, 'withdraw', { actor: 'operator', set: { closeNote: 'Withdrawn' } });
  expect(rowFor(await readOf(rig), id)).not.toHaveProperty('escalation');
});
