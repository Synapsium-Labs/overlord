// Kit wave 23, Task 7 (Decision 9 as amended by ruling A5): the gateway's durable record of a cli service's calls
// (`server/src/kit/gatewayJournal.ts`), alone over a real coord.db and through the call door. Every call that reaches the verdict,
// refused, in shadow or run, writes one row, and no row holds a value, an output, a word of the call or the credential.
// No binary runs and nothing reaches the network. Fixture values only.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH_CREDENTIAL_HEADER } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { KIT_GATEWAY_CLI_LANE } from '../../shared/lane-arm.js';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import { SecretMasker } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { MeasuredRead } from '../src/io.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { GATEWAY_JOURNAL_RETENTION_DAYS, GatewayJournal, type GatewayJournalRow } from '../src/kit/gatewayJournal.js';
import { registerGatewayRoutes } from '../src/kit/gatewayRoutes.js';
import { twgCallFactsOf } from '../src/kit/twgPolicy.js';
import type { TwgRunResult } from '../src/kit/twgRunner.js';
import { PROXY_TOKEN, SESSION as RIG_SESSION, proxyRig } from './linearProxyRig.js';
import { mkTmp } from './tmpHelpers.js';

const NOW = 1_764_633_600_000;
const DAY = 86_400_000;

let db: DatabaseSync;
let apps: FastifyInstance[] = [];
beforeEach(() => { db = openCoordDb(path.join(mkTmp('ccrc-gateway-journal-'), 'coord.db')); });
afterEach(async () => { for (const a of apps) await a.close(); apps = []; try { db.close(); } catch { /* closed by the case */ } vi.restoreAllMocks(); });

const rows = (): Record<string, unknown>[] => db.prepare('SELECT * FROM kit_gateway_calls ORDER BY id').all() as Record<string, unknown>[];
const rowOf = (over: Partial<GatewayJournalRow> = {}): GatewayJournalRow => ({
  at: NOW, service: 'twg', launch: { kind: 'fleet', id: 'lane-a-project-a' }, launchCheck: 'ok', role: 'worker', lane: 'live', op: 'jira.workitem.get',
  outcome: 'pass', exit: 0, ms: 12, inputs: ['key'], ...over,
});

describe('GatewayJournal over a real coord.db', () => {
  it('writes one row with every fact it was handed and the manifest id', () => {
    expect(new GatewayJournal(db).append(rowOf())).toBe(true);
    expect(rows()).toEqual([{
      id: 1, at: NOW, service: 'twg', launchKind: 'fleet', launchId: 'lane-a-project-a', launchCheck: 'ok', role: 'worker', lane: 'live',
      op: 'jira.workitem.get', outcome: 'pass', exit: 0, ms: 12, inputs: '["key"]', manifest: TWG_MANIFEST.id,
    }]);
  });

  it('keeps nothing ran, no role and no operation as null, never as zero or an empty word', () => {
    new GatewayJournal(db).append(rowOf({ launch: { kind: 'hand', id: 'hand-0123456789ab' }, role: null, op: null, exit: null, ms: null, inputs: [], outcome: 'twg-op-refused' }));
    expect(rows()[0]).toMatchObject({ launchKind: 'hand', role: null, op: null, exit: null, ms: null, inputs: '[]' });
  });

  it('holds an operation and input names only when the manifest declares them, whatever it is handed', () => {
    const j = new GatewayJournal(db);
    j.append(rowOf({ op: 'free text of a caller', inputs: ['free text'] }));
    j.append(rowOf({ op: 'jira.workitem.get', inputs: ['free text', 'key', 'fields'] }));
    j.append(rowOf({ op: 'constructor', inputs: ['key'] }));
    expect(rows().map((r) => [r['op'], r['inputs']])).toEqual([[null, '[]'], ['jira.workitem.get', '["fields","key"]'], [null, '[]']]);
  });

  it('deletes rows past the retention as it writes, and keeps the one on its edge', () => {
    const j = new GatewayJournal(db);
    const edge = NOW - GATEWAY_JOURNAL_RETENTION_DAYS * DAY;
    j.append(rowOf({ at: edge - 1, outcome: 'old' }));
    j.append(rowOf({ at: edge, outcome: 'edge' }));
    expect(rows()).toHaveLength(2);
    j.append(rowOf({ outcome: 'new' }));
    expect(rows().map((r) => r['outcome'])).toEqual(['edge', 'new']);
  });

  it('answers false and throws nothing when the write fails, in one line that names no value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    db.exec('DROP TABLE kit_gateway_calls');
    expect(new GatewayJournal(db).append(rowOf({ launch: { kind: 'fleet', id: 'lane-secretish' } }))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('lane-secretish');
  });
});

describe('twgCallFactsOf', () => {
  it('names the operation and the inputs given, for a call and for help, and neither for a refused parse', () => {
    expect(twgCallFactsOf(['jira', 'workitem', 'get', 'ZZQ-1'])).toEqual({ op: 'jira.workitem.get', inputs: ['key'] });
    expect(twgCallFactsOf(['jira', 'project', 'list', '--help'])).toEqual({ op: 'jira.project.list', inputs: [] });
    expect(twgCallFactsOf(['--help'])).toEqual({ op: null, inputs: [] });
    for (const bad of [['login'], ['jira', 'workitem', 'get', 'ZZQ-1', '--bogus'], 'text', undefined]) expect(twgCallFactsOf(bad)).toEqual({ op: null, inputs: [] });
  });
});

// ── through the call door ─────────────────────────────────────────────────────────────────────────────────────────────

const TOKEN = 'fixture-box-token-0000';
const CRED = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
const DIGEST = createHash('sha256').update(CRED, 'utf8').digest('hex');
const SESSION = 'lane-a-project-a';
const HAND = 'hand-0123456789ab';
const REG = '/fixture-home/.cc-sessions';
const KEY = 'ZZQ-4242';
const BODY = 'fixture-body-text-kjh3498';
const OUT = 'fixture-output-text-pqr7731';
const ENTRIES: readonly KitEntry[] = [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'ccrc-twg', version: 'builtin', builtin: false }];
const TEXT = ENTRIES.map((e) => `${e.name}=${e.version}`).join(',');

async function door(o: { lane: 'live' | 'shadow'; answer?: TwgRunResult; role?: string; pin?: MeasuredRead; journal?: (r: GatewayJournalRow) => void }) {
  const files = new Map<string, MeasuredRead>([
    [path.join(REG, `${SESSION}.launchcred`), { ok: true, content: `v=1 digest=${DIGEST} at=1764633600\n` }],
    [path.join(REG, `${SESSION}.kitpin`), o.pin ?? { ok: true, content: `v=1 mode=live role=${o.role ?? 'worker'} digest=${kitDigestOf(ENTRIES)} entries=${TEXT} ccrc=- at=1764633600 record=ok\n` }],
    [path.join(REG, 'kit', 'run', `${HAND}.launchcred`), { ok: true, content: `v=1 digest=${DIGEST} at=1764633600 entries=${TEXT}\n` }],
  ]);
  const journal = new GatewayJournal(db);
  let clock = NOW;
  const run = vi.fn(async (): Promise<TwgRunResult> => {
    clock += 40;
    return o.answer ?? { kind: 'ran', mask: { paths: [] }, run: { act: 'op', exit: 0, stdout: JSON.stringify({ ok: true, data: OUT }), stderr: OUT, timedOut: false, tooLarge: false } };
  });
  const app = Fastify({ logger: false });
  registerGatewayRoutes(app, {
    mailToken: () => TOKEN,
    attribute: async (id, uuid) => (uuid === `u-${id}` ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'stale' }),
    io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } }, registryDir: REG,
    lane: () => 'live', linear: async () => ({ status: 200, payload: { ok: true }, headers: {} }), now: () => clock,
    cli: { lane: () => o.lane, runner: () => ({ run }), mask: (t) => t, journal: o.journal ?? ((r) => { journal.append(r); }) },
  });
  await app.ready();
  apps.push(app);
  const call = (argv: unknown, over: Record<string, unknown> = {}, cred = CRED) => app.inject({
    method: 'POST', url: '/api/gateway/call', headers: { 'x-ccrc-mail-token': TOKEN, [LAUNCH_CREDENTIAL_HEADER]: cred },
    payload: { byId: SESSION, byUuid: `u-${SESSION}`, service: 'twg', tool: 'twg', input: { argv }, ...over },
  });
  return { call, run };
}

describe('the call door hands every cli call that reached the verdict to the journal', () => {
  it('a live run writes one row: the operation, the input names, the exit and the duration', async () => {
    const d = await door({ lane: 'live' });
    expect((await d.call(['jira', 'workitem', 'comment', 'add', KEY, `--body=${BODY}`])).statusCode).toBe(200);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({
      at: NOW, service: 'twg', launchKind: 'fleet', launchId: SESSION, role: 'worker', lane: 'live', op: 'jira.workitem.comment.add',
      outcome: 'pass', exit: 0, ms: 40, inputs: '["body","key"]', manifest: TWG_MANIFEST.id,
    });
  });

  it('a shadow verdict, a refused parse, a refused role, a wrong credential, help and a busy runner each write one row, with nothing run', async () => {
    const shadow = await door({ lane: 'shadow' });
    await shadow.call(['jira', 'workitem', 'get', KEY]);
    const live = await door({ lane: 'live', role: 'reviewer' });
    await live.call(['login', KEY]);
    await live.call(['jira', 'workitem', 'comment', 'add', KEY, `--body=${BODY}`]);
    await live.call(['jira', 'workitem', 'get', KEY], {}, 'another-credential');
    await live.call(['jira', 'project', 'list', '--help']);
    const busy = await door({ lane: 'live', answer: { kind: 'busy' } });
    await busy.call(['jira', 'project', 'list']);
    expect(rows().map((r) => [r['lane'], r['op'], r['outcome'], r['exit'], r['ms']])).toEqual([
      ['shadow', 'jira.workitem.get', 'pass', null, null],
      ['live', null, 'twg-op-refused', null, null],
      ['live', 'jira.workitem.comment.add', 'twg-role-refused', null, null],
      ['live', 'jira.workitem.get', 'launch-credential-mismatch', null, null],
      ['live', 'jira.project.list', 'pass', null, null],
      ['live', 'jira.project.list', 'twg-busy', null, null],
    ]);
    expect(shadow.run).not.toHaveBeenCalled();
    expect(live.run).not.toHaveBeenCalled();
  });

  // Review 6539 F8: the box token alone reaches this door, so an id in the body is a claim until the launch's own checks hold.
  it('a call that did not prove its launch says which check failed and holds no role, a refused parse included', async () => {
    const d = await door({ lane: 'live' });
    const get = ['jira', 'workitem', 'get', KEY];
    await d.call(['login'], {}, '');
    await d.call(['login'], {}, 'another-credential');
    await d.call(['login'], { byUuid: 'u-another-session' });
    await d.call(get, { byId: 'lane-b-project-a', byUuid: 'u-lane-b-project-a' });
    await d.call(get, { byId: HAND, byUuid: undefined }, 'another-credential');
    // The same two calls from the launch itself.
    await d.call(['login']);
    await d.call(get);
    expect(rows().map((r) => [r['launchId'], r['launchCheck'], r['role'], r['outcome']])).toEqual([
      [SESSION, 'launch-credential-missing', null, 'twg-op-refused'],
      [SESSION, 'launch-credential-mismatch', null, 'twg-op-refused'],
      [SESSION, 'stale-uuid', null, 'twg-op-refused'],
      ['lane-b-project-a', 'launch-credential-absent', null, 'launch-credential-absent'],
      [HAND, 'launch-credential-mismatch', null, 'launch-credential-mismatch'],
      [SESSION, 'ok', 'worker', 'twg-op-refused'],
      [SESSION, 'ok', 'worker', 'pass'],
    ]);
  });

  it('a hand launch and a pin that could not be read write no role', async () => {
    const d = await door({ lane: 'live', pin: { ok: false, reason: 'unreadable' } });
    await d.call(['jira', 'project', 'list'], { byId: HAND, byUuid: undefined });
    await d.call(['jira', 'project', 'list']);
    expect(rows().map((r) => [r['launchKind'], r['launchId'], r['role'], r['outcome']]))
      .toEqual([['hand', HAND, null, 'pass'], ['fleet', SESSION, null, 'kit-unmeasured']]);
  });

  it('a run the binary failed keeps its own exit status beside the outcome word', async () => {
    const d = await door({ lane: 'live', answer: { kind: 'ran', mask: { paths: [] },
      run: { act: 'op', exit: 77, stdout: JSON.stringify({ ok: false, error: { code: 'AUTH_REQUIRED', statusCode: 401 } }), stderr: '', timedOut: false, tooLarge: false } } });
    await d.call(['jira', 'project', 'list']);
    expect(rows()[0]).toMatchObject({ outcome: 'service-signed-out', exit: 77 });
  });

  it('no row holds a value, an output, a word of the call or the credential, across every case', async () => {
    const d = await door({ lane: 'live' });
    await d.call(['jira', 'workitem', 'get', KEY]);
    await d.call(['jira', 'workitem', 'comment', 'add', KEY, `--body=${BODY}`]);
    await d.call(['jira', 'workitem', 'get', KEY, `--${BODY}`]);
    await d.call([BODY], { tool: BODY });
    const text = JSON.stringify(rows());
    expect(rows()).toHaveLength(4);
    for (const secret of [KEY, BODY, OUT, CRED, DIGEST]) expect(text, secret).not.toContain(secret);
  });

  it('a Linear call writes none', async () => {
    const d = await door({ lane: 'live' });
    await d.call([], { service: 'linear', tool: 'linear_issue', input: { id: 'AAA-12' } });
    expect(rows()).toEqual([]);
  });

  it('buildServer wires it: a call through the server writes its row in the server\'s own coord.db and shows on the Kit page', async () => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-gateway-journal-server-'), 'coord.db')));
    const r = await proxyRig({ over: { coord } });
    try {
      const reg = path.join(r.home, '.cc-sessions');
      writeFileSync(path.join(reg, `${RIG_SESSION}.launchcred`), `v=1 digest=${DIGEST} at=1764633600\n`);
      writeFileSync(path.join(reg, `${RIG_SESSION}.kitpin`), `v=1 mode=live role=worker digest=${kitDigestOf(ENTRIES)} entries=${TEXT} ccrc=- at=1764633600 record=ok\n`);
      const call = () => r.app.inject({
        method: 'POST', url: '/api/gateway/call', headers: { 'x-ccrc-mail-token': PROXY_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED },
        payload: { byId: RIG_SESSION, byUuid: `u-${RIG_SESSION}`, service: 'twg', tool: 'twg', input: { argv: ['jira', 'workitem', 'get', KEY] } },
      });
      expect((await call()).json()).toMatchObject({ error: 'gateway-shadow', would: 'pass' });
      // The lane is the row's own, read at each call: live reaches the real runner, which finds no binary placed and starts nothing.
      coord.setLaneArm(KIT_GATEWAY_CLI_LANE, 'live', 1);
      expect((await call()).json()).toMatchObject({ error: 'twg-binary-unplaced' });
      const row = { launchId: RIG_SESSION, op: 'jira.workitem.get', exit: null, inputs: '["key"]' };
      expect(coord.db.prepare('SELECT launchId, lane, op, outcome, exit, inputs FROM kit_gateway_calls ORDER BY id').all().map((x) => ({ ...x })))
        .toEqual([{ ...row, lane: 'shadow', outcome: 'pass' }, { ...row, lane: 'live', outcome: 'twg-binary-unplaced' }]);
      const kit = (await r.app.inject({ method: 'GET', url: '/api/kit' })).json() as { gatewayCli: { counts: unknown } };
      expect(kit.gatewayCli.counts).toEqual({ live: { 'twg-binary-unplaced': 1 }, shadow: { pass: 1 } });
    } finally { await r.close(); coord.db.close(); }
  });

  // Review 6539 F5: the server's half of D-9989. The value fits its input type as sent and not once the server's masker has covered
  // it, so the refusal is the proof that the masker the server holds is the one this door asks.
  it('buildServer hands the cli door the server\'s own masker: a value it covers never reaches the runner', async () => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-gateway-journal-mask-'), 'coord.db')));
    const masker = new SecretMasker();
    const own = masker.maskText.bind(masker);
    vi.spyOn(masker, 'maskText').mockImplementation((text, opts) => own(text, opts).split(KEY).join('[masked]'));
    const r = await proxyRig({ over: { coord, masker } });
    try {
      const reg = path.join(r.home, '.cc-sessions');
      writeFileSync(path.join(reg, `${RIG_SESSION}.launchcred`), `v=1 digest=${DIGEST} at=1764633600\n`);
      writeFileSync(path.join(reg, `${RIG_SESSION}.kitpin`), `v=1 mode=live role=worker digest=${kitDigestOf(ENTRIES)} entries=${TEXT} ccrc=- at=1764633600 record=ok\n`);
      coord.setLaneArm(KIT_GATEWAY_CLI_LANE, 'live', 1);
      const call = (key: string) => r.app.inject({
        method: 'POST', url: '/api/gateway/call', headers: { 'x-ccrc-mail-token': PROXY_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED },
        payload: { byId: RIG_SESSION, byUuid: `u-${RIG_SESSION}`, service: 'twg', tool: 'twg', input: { argv: ['jira', 'workitem', 'get', key] } },
      });
      expect((await call(KEY)).json()).toMatchObject({ error: 'twg-input-refused' });
      // The control: a value the masker leaves alone reaches the runner, which finds no binary placed.
      expect((await call('ZZQ-1')).json()).toMatchObject({ error: 'twg-binary-unplaced' });
    } finally { await r.close(); coord.db.close(); }
  });

  it('a journal that cannot write changes no answer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const d = await door({ lane: 'live' });
    db.exec('DROP TABLE kit_gateway_calls');
    expect((await d.call(['jira', 'project', 'list'])).statusCode).toBe(200);
  });
});
