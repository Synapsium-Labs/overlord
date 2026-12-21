// D-8808 (Linear hierarchy wave 8, Task 8.3): the attached-issues reader and its counting. Linear is faked at
// `callLinear`'s FetchLike, twice over: with the CONSTRUCTED fixture `read-attachments-for-url-constructed` and hand-built
// answers (neutral data: teams `AAA`/`BBB`, workspaces `ws-a`/`ws-b`, `owner/repo`), which keep every failure case, and with
// the LIVE fixture (`attachedLiveFixture.ts`), built from the one live capture of Linear's answer (#3123), in which every call
// succeeded. Nothing reaches a network.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { ATTACHED_URLS_MAX, readAttachedIssues } from '../src/linking/attachedIssues.js';
import { LINEAR_HIERARCHY_DOCUMENTS } from '../src/linear/ops.js';
import { LIVE, LIVE_TEAM, liveAnswer } from './attachedLiveFixture.js';
import type { CcrcCallDeps } from '../src/linear/ccrcCall.js';
import type { FetchLike } from '../src/linear/client.js';
import type { LinearRouteSlot } from '../src/linear/route.js';
import { linearServicesFake } from './linearServicesFake.js';
import { linearAnswer, RATELIMITED_ERRORS } from './linearFetchFake.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { linearRecord } from './linearRecorded.js';
import { mkTmp } from './tmpHelpers.js';

const FIXTURE = 'read-attachments-for-url-constructed';
const url = (n: number): string => `https://github.com/owner/repo/pull/${n}`;
const slotOf = (w: 'a' | 'b'): LinearRouteSlot =>
  ({ ref: { source: 'file', id: WS[w].id }, workspaceId: WS[w].id, urlKey: WS[w].urlKey, teamKeys: WS[w].teams.map((t) => t.key) });
const node = (n: number, team: string) => ({
  issue: { id: `00000000-0006-4000-8000-${String(n).padStart(12, '0')}`, identifier: `${team}-${n}`, team: { key: team } },
});
const answerOf = (nodes: unknown[]) => ({ data: { attachmentsForURL: { nodes } } });

interface Rig { deps: CcrcCallDeps; asked: { key: string; url: string }[] }
async function rig(answer: (key: string, url: string) => unknown | 'fail'): Promise<Rig> {
  const ccrcDir = path.join(mkTmp('ccrc-attached-'), '.ccrc');
  await seedSlot(ccrcDir, 'a');
  await seedSlot(ccrcDir, 'b');
  const fx = linearServicesFake({ clock: () => 1_800_000_000_000 });
  const asked: Rig['asked'] = [];
  const fetch: FetchLike = (_u, init) => {
    const vars = (JSON.parse(init.body) as { variables: { url: string } }).variables;
    const key = init.headers['authorization'] ?? '';
    asked.push({ key, url: vars.url });
    const a = answer(key, vars.url);
    return Promise.resolve(a === 'fail'
      ? linearAnswer({ ok: true, status: 200, json: async () => RATELIMITED_ERRORS })
      : linearAnswer({ ok: true, status: 200, json: async () => a }));
  };
  return { deps: { ccrcDir, rate: fx.rate, journal: fx.journal, policy: fx.policy, fetch, now: () => 1_800_000_000_000 }, asked };
}

describe('readAttachedIssues', () => {
  it('asks each slot once per URL with the constructed fixture\'s document and reads its answer', async () => {
    const r = await rig(() => linearRecord(FIXTURE).body);
    const out = await readAttachedIssues(r.deps, [slotOf('a')], [url(1)]);
    expect(out).toEqual({ total: 2, pairs: [{ workspaceId: WS.a.id, key: 'AAA', ids: 1 }, { workspaceId: WS.a.id, key: 'BBB', ids: 1 }] });
    expect(r.asked).toHaveLength(1);
  });

  it('counts the same issue on two URLs once, and keeps two workspaces\' pairs apart', async () => {
    const r = await rig((key, u) => answerOf(key === WS.a.key
      ? [node(1, 'AAA'), u === url(1) ? node(2, 'AAA') : node(3, 'AAA')]   // issue 1 is on both URLs
      : [node(9, 'AAA')]));
    const out = await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], [url(1), url(2)]);
    if (out === 'unmeasured') throw new Error('measured expected');
    expect(out.total).toBe(4);   // a: 1, 2, 3; b: 9
    expect(out.pairs).toContainEqual({ workspaceId: WS.a.id, key: 'AAA', ids: 3 });
    expect(out.pairs).toContainEqual({ workspaceId: WS.b.id, key: 'AAA', ids: 1 });
  });

  it('asks at most ATTACHED_URLS_MAX URLs', async () => {
    expect(ATTACHED_URLS_MAX).toBe(10);
    const r = await rig(() => answerOf([]));
    await readAttachedIssues(r.deps, [slotOf('a')], Array.from({ length: 15 }, (_, i) => url(i + 1)));
    expect(r.asked).toHaveLength(10);
  });

  it('an answer out of shape is unmeasured, never zero', async () => {
    const r = await rig(() => ({ data: { attachmentsForURL: { nodes: [{ issue: { id: 'not-a-uuid' } }] } } }));
    expect(await readAttachedIssues(r.deps, [slotOf('a')], [url(1)])).toBe('unmeasured');
  });

  it('a failing slot stops at its first failure, another is still asked, and the overall answer is unmeasured', async () => {
    const r = await rig((key) => (key === WS.a.key ? 'fail' : answerOf([node(5, 'BBB')])));
    expect(await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], [url(1), url(2)])).toBe('unmeasured');
    expect(r.asked.filter((x) => x.key === WS.a.key)).toHaveLength(1);
    expect(r.asked.filter((x) => x.key === WS.b.key)).toHaveLength(2);
  });

  it('one malformed slot and one good slot are unmeasured: a partial tally is never a measurement', async () => {
    const r = await rig((key) => (key === WS.a.key ? { data: { attachmentsForURL: { nodes: [{ issue: { id: 'x' } }] } } } : answerOf([node(5, 'BBB')])));
    expect(await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], [url(1)])).toBe('unmeasured');
  });

  it('a slot that answered with no attachment counts as answered, beside one with attachments', async () => {
    const r = await rig((key) => answerOf(key === WS.a.key ? [] : [node(5, 'BBB')]));
    expect(await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], [url(1)])).toEqual({ total: 1, pairs: [{ workspaceId: WS.b.id, key: 'BBB', ids: 1 }] });
  });

  it('no slot answered, or no URL, is unmeasured', async () => {
    const r = await rig(() => 'fail');
    expect(await readAttachedIssues(r.deps, [slotOf('a')], [url(1)])).toBe('unmeasured');
    expect(await readAttachedIssues(r.deps, [slotOf('a')], [])).toBe('unmeasured');
    expect(await readAttachedIssues(r.deps, [], [url(1)])).toBe('unmeasured');
  });
});

// The live answer: two slots, ten URLs, twenty calls, every call a success. The capture's first slot (`workspace-1`) is the rig's
// slot a and its second (`workspace-2`) slot b, each answering as it answered the capture. No failure is in it, so the failure
// cases above stay on the constructed fixture and the hand-built answers.
describe('readAttachedIssues on the live fixture (the one capture, #3123)', () => {
  const liveRig = (): Promise<Rig> => rig((key, u) => {
    const a = liveAnswer(key === WS.a.key ? 0 : 1, u);
    expect(a.status).toBe(200);
    return a.body;
  });

  it('was asked with the document the reader sends, of the ten URLs the reader may ask', () => {
    expect(LIVE.document).toBe(LINEAR_HIERARCHY_DOCUMENTS.attachmentsForUrl);
    expect(LIVE.urls).toHaveLength(ATTACHED_URLS_MAX);
    expect(LIVE.slots.map((s) => s.answers.map((a) => a.url))).toEqual([LIVE.urls, LIVE.urls]);
  });

  it('counts the ten issues one workspace attached, all of one team, and asks each slot once per URL in order', async () => {
    const r = await liveRig();
    const out = await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], LIVE.urls);
    expect(out).toEqual({ total: 10, pairs: [{ workspaceId: WS.b.id, key: LIVE_TEAM, ids: 10 }] });
    expect(r.asked).toEqual([...LIVE.urls.map((u) => ({ key: WS.a.key, url: u })), ...LIVE.urls.map((u) => ({ key: WS.b.key, url: u }))]);
  });

  it('a workspace that answered an empty list for every URL is a measured zero, never unmeasured', async () => {
    const r = await liveRig();
    expect(await readAttachedIssues(r.deps, [slotOf('a')], LIVE.urls)).toEqual({ total: 0, pairs: [] });
    expect(r.asked).toHaveLength(ATTACHED_URLS_MAX);
  });

  it('the capture\'s own stand-ins are not Linear-shaped, which is why the fixture maps them: answered as stored, the read is unmeasured', async () => {
    const r = await rig(() => answerOf([{ issue: { id: 'issue-1', identifier: 'TEAM-M-1', team: { key: 'TEAM-M' } } }]));
    expect(await readAttachedIssues(r.deps, [slotOf('b')], [LIVE.urls[0]!])).toBe('unmeasured');
  });

  it('one issue a URL is one distinct issue each: the first three URLs are three issues of the team', async () => {
    const r = await liveRig();
    expect(await readAttachedIssues(r.deps, [slotOf('a'), slotOf('b')], LIVE.urls.slice(0, 3)))
      .toEqual({ total: 3, pairs: [{ workspaceId: WS.b.id, key: LIVE_TEAM, ids: 3 }] });
  });
});
