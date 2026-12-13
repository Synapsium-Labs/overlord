// The operator's requests read (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-operator-request-doors.md Task 4
// Step 1): `GET /api/requests`, grouped by Table 3 and ordered as plan §5 states. Real stores over a fixture coord.db; neutral names.
import { describe, expect, it } from 'vitest';
import { REQUEST_DONE_SHOWN_MS, REQUEST_GROUPS, type RequestGroup, type RequestListRow } from '../../shared/overlordRequests.js';
import type { RunState } from '../../shared/api.js';
import { stampRequestNewsInTx } from '../src/coord/overlordRequestStore.js';
import { tx } from '../src/coord/tx.js';
import { MASKED, NOW, SECRET, makeOperatorRig, readRequests, useOperatorRigs, type OperatorRig } from './operatorRequestDoorHarness.js';
import { moveRequest, openProgrammes, openRequest, seedInProgress, seedRouted, useRigs } from './requestDoorHarness.js';

useRigs();
useOperatorRigs();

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

  it('answers not-configured with no store', async () => {
    const rig = await makeOperatorRig({ coord: false });
    const res = await readRequests(rig);
    expect(res.statusCode).toBe(501);
    expect((res.json() as { error: string }).error).toBe('not-configured');
  });
});
