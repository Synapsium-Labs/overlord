// Kit wave 23, Task 7: the gateway's cli door for `twg` (`server/src/kit/gatewayRoutes.ts`, the `run` verdict). The doors are
// registered alone over Fastify with a scripted fake runner: no binary runs and nothing reaches the network. The harness shape is
// `gateway-routes.test.ts`'s "doors alone" rig (a map of registry files, the box token, a fixture attribution). Fixture values only.
import { createHash } from 'node:crypto';
import path from 'node:path';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH_CREDENTIAL_HEADER } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { REFUSAL_STATUS, TWG_REFUSALS } from '../../shared/refusal.js';
import type { MeasuredRead } from '../src/io.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { GatewayShadowRing, registerGatewayRoutes, type GatewayDeps } from '../src/kit/gatewayRoutes.js';
import type { LinearProxyAnswer } from '../src/linear/proxyRoutes.js';
import type { TwgCallFacts } from '../src/kit/twgArm.js';
import { twgHelpOf } from '../src/kit/twgPolicy.js';
import { twgOutcomeOf, twgProjectionOf, type TwgRun } from '../src/kit/twgOutcome.js';
import type { TwgRunResult, TwgRunner } from '../src/kit/twgRunner.js';

const TOKEN = 'fixture-box-token-0000';
const CRED = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
const CRED_DIGEST = createHash('sha256').update(CRED, 'utf8').digest('hex');
const SESSION = 'lane-a-project-a';
const UUID = `u-${SESSION}`;
const HAND = 'hand-0123456789ab';
const REG = '/fixture-home/.cc-sessions';
const FLEET_PATH = path.join(REG, `${SESSION}.launchcred`);
const PIN_PATH = path.join(REG, `${SESSION}.kitpin`);
const HAND_PATH = path.join(REG, 'kit', 'run', `${HAND}.launchcred`);
const NOW = 1_764_633_600_000;

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const TWG: KitEntry = { name: 'ccrc-twg@twg-release', version: 'builtin', builtin: false };
const entriesText = (es: readonly KitEntry[]): string => es.map((e) => `${e.name}=${e.version}`).join(',');
const pinLine = (role: string, es: readonly KitEntry[] = [CCRC, TWG]): string =>
  `v=1 mode=live role=${role} digest=${kitDigestOf(es)} entries=${entriesText(es)} ccrc=- at=1764633600 record=ok\n`;
const recordLine = (): string => `v=1 digest=${CRED_DIGEST} at=1764633600\n`;

// Fixture words that must never reach a record: an issue key and a body text.
const KEY = 'ZZQ-4242';
const BODY = 'fixture-body-text-kjh3498';
/** Stands for a value the operator registered: only the masker handed to the door knows it. It is of an issue key's own form. */
const REGISTERED = 'QQW-7';

const json = (res: LightMyRequestResponse): Record<string, any> => res.json() as Record<string, any>;

const OK_RUN: TwgRun = { act: 'op', exit: 0, stdout: '{"ok":true,"data":[{"key":"AAA"}]}', stderr: '', timedOut: false, tooLarge: false };
const OK_RESULT: TwgRunResult = { kind: 'ran', run: OK_RUN, mask: { paths: [] } };
const OK_STDOUT = twgProjectionOf(twgOutcomeOf(OK_RUN).class === 'ok' ? (JSON.parse(OK_RUN.stdout) as unknown) : null, { paths: [] });

interface FakeRunner extends TwgRunner { calls: Array<Parameters<TwgRunner['run']>[0]> }
function fakeRunner(answer: () => Promise<TwgRunResult> | TwgRunResult = () => OK_RESULT): FakeRunner {
  const calls: FakeRunner['calls'] = [];
  return { calls, run: async (x) => { calls.push(x); return answer(); } };
}

let apps: FastifyInstance[] = [];
afterEach(async () => { for (const a of apps) await a.close(); apps = []; vi.restoreAllMocks(); });

interface Rig {
  app: FastifyInstance;
  rings: ReturnType<typeof registerGatewayRoutes>;
  files: Map<string, MeasuredRead>;
  linear: ReturnType<typeof vi.fn>;
  lane: ReturnType<typeof vi.fn>;
}

/** What stands at a call when nothing refuses it. */
const CLEAR: TwgCallFacts = { host: 'elsewhere', stagingPassed: true, policy: { kind: 'clear' } };

/** The doors alone. `cli: undefined` is a server with no cli wiring; otherwise `lane` is the `kit-gateway-cli` row's word, `runner`
 *  is what the door reaches and `facts` what stands at the call (clear when absent, not handed over when null). A fleet launch with
 *  the given pin role and a hand launch both hold a good record. */
async function rig(o: { cli?: { lane: 'live' | 'shadow'; runner: () => TwgRunner | undefined; facts?: TwgCallFacts | null }; role?: string } = {}): Promise<Rig> {
  const app = Fastify({ logger: false });
  const files = new Map<string, MeasuredRead>([
    [FLEET_PATH, { ok: true, content: recordLine() }],
    [PIN_PATH, { ok: true, content: pinLine(o.role ?? 'worker') }],
    [HAND_PATH, { ok: true, content: `v=1 digest=${CRED_DIGEST} at=1764633600 entries=${entriesText([CCRC, TWG])}\n` }],
  ]);
  const linear = vi.fn(async (): Promise<LinearProxyAnswer> => ({ status: 200, payload: { ok: true }, headers: {} }));
  const lane = vi.fn((): 'live' | 'shadow' => 'live');
  const deps: GatewayDeps = {
    mailToken: () => TOKEN,
    attribute: async (id, uuid) => (uuid === `u-${id}` ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'stale' }),
    io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } },
    registryDir: REG, lane, linear, now: () => NOW,
    ...(o.cli === undefined ? {} : { cli: {
      lane: () => o.cli!.lane, runner: o.cli.runner, mask: (t: string) => t.split(REGISTERED).join('[MASKED]'),
      ...(o.cli.facts === null ? {} : { facts: () => o.cli!.facts ?? CLEAR }),
    } }),
  };
  const rings = registerGatewayRoutes(app, deps);
  await app.ready();
  apps.push(app);
  return { app, rings, files, linear, lane };
}

const liveWith = (runner: TwgRunner | undefined): { lane: 'live'; runner: () => TwgRunner | undefined } => ({ lane: 'live', runner: () => runner });

const send = (r: Pick<Rig, 'app'>, body: Record<string, unknown>): Promise<LightMyRequestResponse> => r.app.inject({
  method: 'POST', url: '/api/gateway/call',
  headers: { 'x-ccrc-mail-token': TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED }, payload: body,
});
const twgBody = (argv: unknown, over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ byId: SESSION, byUuid: UUID, service: 'twg', tool: 'twg', input: { argv }, ...over });
const expectWord = (res: LightMyRequestResponse, word: keyof typeof TWG_REFUSALS | string, status: number): void => {
  expect({ status: res.statusCode, error: json(res)['error'] }, res.body).toEqual({ status, error: word });
};

const READ_ARGV = ['jira', 'project', 'list'];

describe('twg through the call door: the shadow lane', () => {
  it('a server with no cli wiring answers shadow: with no measured pass a granted call would be refused, and nothing runs', async () => {
    const r = await rig();
    const ok = await send(r, twgBody(READ_ARGV));
    expectWord(ok, 'gateway-shadow', REFUSAL_STATUS['gateway-shadow']);
    expect(json(ok)['would']).toBe('twg-staging-unpassed');
    const bad = await send(r, twgBody(['login']));
    expectWord(bad, 'gateway-shadow', REFUSAL_STATUS['gateway-shadow']);
    expect(json(bad)['would']).toBe('twg-op-refused');
    expect(r.rings.cliRing.view().counts).toEqual({ live: {}, shadow: { 'twg-staging-unpassed': 1, 'twg-op-refused': 1 } });
  });

  it('cli.lane answering shadow would pass a granted call that nothing refuses, and the runner is never asked for', async () => {
    const runner = fakeRunner();
    const getRunner = vi.fn(() => runner as TwgRunner | undefined);
    const r = await rig({ cli: { lane: 'shadow', runner: getRunner } });
    const ok = await send(r, twgBody(READ_ARGV));
    expect(json(ok)).toMatchObject({ error: 'gateway-shadow', would: 'pass' });
    const bad = await send(r, twgBody(['login']));
    expect(json(bad)).toMatchObject({ error: 'gateway-shadow', would: 'twg-op-refused' });
    expect(runner.calls).toEqual([]);
    expect(getRunner).not.toHaveBeenCalled();
  });
});

describe('twg through the call door: what stands at the call (PR B, slice 1)', () => {
  it('a live call with no facts handed over is refused as unpassed, and asks for no runner', async () => {
    const getRunner = vi.fn((): TwgRunner | undefined => fakeRunner());
    const r = await rig({ cli: { lane: 'live', runner: getRunner, facts: null } });
    expectWord(await send(r, twgBody(READ_ARGV)), 'twg-staging-unpassed', 409);
    expect(getRunner).not.toHaveBeenCalled();
  });

  it('help is answered whatever stands: it runs nothing', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: { lane: 'live', runner: () => runner, facts: { host: 'here', stagingPassed: false, policy: { kind: 'refuse' } } } });
    expect((await send(r, twgBody(['--help']))).statusCode).toBe(200);
    expectWord(await send(r, twgBody(READ_ARGV)), 'twg-sessions-here', 409);
    expect(runner.calls).toEqual([]);
  });
});

describe('twg through the call door: the live lane', () => {
  it('a granted read runs once with the parsed operation, and answers the projection of the run', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    const res = await send(r, twgBody(READ_ARGV));
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, twg: { exit: 0, stdout: OK_STDOUT } });
    expect(runner.calls).toEqual([{ kind: 'op', op: 'jira.project.list', inputs: {} }]);
    expect(r.linear).not.toHaveBeenCalled();
  });

  it('what a run sends is masked before the runner is asked: by the masker handed in, then the egress profile (D-9989)', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    const res = await send(r, twgBody(['jira', 'workitem', 'comment', 'add', 'ZZQ-1', `--body=${BODY} ${REGISTERED} Authorization: Bearer fixtureHdrTok7`]));
    expect(res.statusCode, res.body).toBe(200);
    expect(runner.calls).toHaveLength(1);
    const sent = runner.calls[0] as { inputs: Record<string, string> };
    expect(sent.inputs['key']).toBe('ZZQ-1');
    expect(sent.inputs['body']).toContain(`${BODY} [MASKED]`);
    expect(sent.inputs['body']).not.toContain('fixtureHdrTok7');
  });

  it('a value whose masked form no longer fits its type is twg-input-refused, with no run (D-9989)', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    expectWord(await send(r, twgBody(['jira', 'workitem', 'get', REGISTERED])), 'twg-input-refused', REFUSAL_STATUS['twg-input-refused']);
    expect(runner.calls).toEqual([]);
    expect(r.rings.cliRing.view().counts.live).toEqual({ 'twg-input-refused': 1 });
  });

  it('a hand launch reads through it too', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    const res = await send(r, { byId: HAND, service: 'twg', tool: 'twg', input: { argv: READ_ARGV } });
    expect(res.statusCode, res.body).toBe(200);
    expect(runner.calls).toHaveLength(1);
  });

  it('a run that exits non-zero with a service error answers exit 1 and is recorded as the tool-error outcome', async () => {
    const runner = fakeRunner(() => ({
      kind: 'ran', mask: { paths: [] },
      run: { act: 'op', exit: 1, stdout: JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', statusCode: 404, message: 'x' } }), stderr: '', timedOut: false, tooLarge: false },
    }));
    const r = await rig({ cli: liveWith(runner) });
    const res = await send(r, twgBody(READ_ARGV));
    expect(res.statusCode).toBe(200);
    expect(json(res)['twg']['exit']).toBe(1);
    expect(JSON.parse(json(res)['twg']['stdout'])).toEqual({ ok: false, error: { code: 'NOT_FOUND', statusCode: 404 } });
    expect(r.rings.cliRing.view().last[0]!.outcome).not.toBe('pass');
  });

  it('help answers the manifest text and never runs the binary', async () => {
    const runner = fakeRunner();
    const getRunner = vi.fn(() => runner as TwgRunner | undefined);
    const r = await rig({ cli: { lane: 'live', runner: getRunner } });
    const res = await send(r, twgBody(['--help']));
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toEqual({ ok: true, twg: { exit: 0, stdout: twgHelpOf(null) } });
    const op = await send(r, twgBody([...READ_ARGV, '--help']));
    expect(json(op)).toEqual({ ok: true, twg: { exit: 0, stdout: twgHelpOf('jira.project.list') } });
    expect(runner.calls).toEqual([]);
    expect(getRunner).not.toHaveBeenCalled();
  });
});

describe('twg through the call door: live refusals', () => {
  const COMMENT = ['jira', 'workitem', 'comment', 'add', KEY, `--body=${BODY}`];

  it('a role the grant omits is twg-role-refused (403) with no run; a worker the grant lists runs', async () => {
    const runner = fakeRunner();
    const reviewer = await rig({ cli: liveWith(runner), role: 'reviewer' });
    expectWord(await send(reviewer, twgBody(COMMENT)), 'twg-role-refused', 403);
    expect(runner.calls).toEqual([]);
    const worker = await rig({ cli: liveWith(runner), role: 'worker' });
    expect((await send(worker, twgBody(COMMENT))).statusCode).toBe(200);
    expect(runner.calls).toEqual([{ kind: 'op', op: 'jira.workitem.comment.add', inputs: { key: KEY, body: BODY } }]);
  });

  it('a hand launch asking a write is hand-write-refused with no run', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    const res = await send(r, { byId: HAND, service: 'twg', tool: 'twg', input: { argv: COMMENT } });
    expectWord(res, 'hand-write-refused', REFUSAL_STATUS['hand-write-refused']);
    expect(runner.calls).toEqual([]);
  });

  it('each runner answer has its own word and status', async () => {
    const cases: Array<[string, TwgRunResult, string, number]> = [
      ['busy', { kind: 'busy' }, 'twg-busy', 409],
      ['unplaced', { kind: 'binary', state: { kind: 'unplaced' } }, 'twg-binary-unplaced', 409],
      ['mismatch', { kind: 'binary', state: { kind: 'mismatch' } }, 'twg-binary-mismatch', 503],
      ['unmeasured', { kind: 'binary', state: { kind: 'unmeasured', why: 'symlink' } }, 'twg-unreadable', 502],
      ['not-started', { kind: 'not-started' }, 'twg-unreadable', 502],
    ];
    for (const [name, answer, word, status] of cases) {
      const r = await rig({ cli: liveWith(fakeRunner(() => answer)) });
      expectWord(await send(r, twgBody(READ_ARGV)), word, status);
      expect(r.rings.cliRing.view().last[0]!.outcome, name).toBe(word);
    }
  });

  it('a runner that throws answers internal and logs no word of the call', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await rig({ cli: liveWith(fakeRunner(() => { throw new Error(`boom ${KEY} ${BODY}`); })) });
    const res = await send(r, twgBody(['jira', 'workitem', 'get', KEY]));
    expect(json(res)['error']).toBe('internal');
    expect(res.statusCode).toBe(REFUSAL_STATUS['internal']);
    expect(r.rings.cliRing.view().last[0]!.outcome).toBe('internal');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(BODY);
  });

  it('no runner placed answers twg-unreadable', async () => {
    const r = await rig({ cli: liveWith(undefined) });
    expectWord(await send(r, twgBody(READ_ARGV)), 'twg-unreadable', 502);
    expect(r.rings.cliRing.view().last[0]!.outcome).toBe('twg-unreadable');
  });

  it('a kit that does not name ccrc-twg is kit-lacks-service, with no run', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    r.files.set(PIN_PATH, { ok: true, content: pinLine('worker', [CCRC]) });
    expectWord(await send(r, twgBody(READ_ARGV)), 'kit-lacks-service', REFUSAL_STATUS['kit-lacks-service']);
    expect(runner.calls).toEqual([]);
  });
});

describe('the cli ring', () => {
  it('records the service, the tool twg, the lane and the outcome, never the argv, and leaves the other rings empty', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner), role: 'worker' });
    await send(r, twgBody(['jira', 'workitem', 'get', KEY]));
    await send(r, twgBody(['jira', 'workitem', 'comment', 'add', KEY, `--body=${BODY}`]));
    await send(r, twgBody(['jira', 'workitem', 'get', KEY, '--bogus']));
    await send(r, twgBody(['--help']));
    const rows = r.rings.cliRing.view().last;
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({ service: 'twg', tool: 'twg', lane: 'live', launch: { kind: 'fleet', id: SESSION } });
      expect(JSON.stringify(row)).not.toContain(KEY);
      expect(JSON.stringify(row)).not.toContain(BODY);
    }
    expect(rows.map((x) => x.outcome)).toEqual(['pass', 'twg-input-refused', 'pass', 'pass']);
    expect(JSON.stringify(r.rings.cliRing.view())).not.toContain(KEY);
    expect(r.rings.ring.view().last).toEqual([]);
    expect(r.rings.oauthRing.view().last).toEqual([]);
    expect(r.lane).not.toHaveBeenCalled();
  });

  it('a Linear call keeps its own ring and the cli ring stays empty', async () => {
    const r = await rig({ cli: liveWith(fakeRunner()) });
    await send(r, { byId: SESSION, byUuid: UUID, service: 'linear', tool: 'linear_issue', input: { id: 'AAA-12' } });
    expect(r.rings.cliRing.view().last).toEqual([]);
  });

  it('is a GatewayShadowRing of its own', async () => {
    const r = await rig();
    expect(r.rings.cliRing).toBeInstanceOf(GatewayShadowRing);
    expect(r.rings.cliRing).not.toBe(r.rings.ring);
    expect(r.rings.cliRing).not.toBe(r.rings.oauthRing);
  });
});

describe('a cli call whose tool is not twg', () => {
  it('is recorded with an empty tool and answers unknown-tool, in either lane', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    expectWord(await send(r, twgBody(READ_ARGV, { tool: 'free-text-tool' })), 'unknown-tool', REFUSAL_STATUS['unknown-tool']);
    expect(r.rings.cliRing.view().last.map((x) => [x.service, x.tool, x.outcome])).toEqual([['twg', '', 'unknown-tool']]);
    const s = await rig();
    expect(json(await send(s, twgBody(READ_ARGV, { tool: 'free-text-tool' })))).toMatchObject({ error: 'gateway-shadow', would: 'unknown-tool' });
    expect(s.rings.cliRing.view().last.map((x) => [x.tool, x.outcome])).toEqual([['', 'unknown-tool']]);
    expect(runner.calls).toEqual([]);
  });
});

describe('the budget', () => {
  it('a live run spends it: the 61st run of one launch in a minute is gateway-budget, with no run; a refused parse spends none', async () => {
    const runner = fakeRunner();
    const r = await rig({ cli: liveWith(runner) });
    for (let i = 0; i < 70; i += 1) expectWord(await send(r, twgBody(['login'])), 'twg-op-refused', 403);
    for (let i = 0; i < 60; i += 1) expect((await send(r, twgBody(READ_ARGV))).statusCode).toBe(200);
    const over = await send(r, twgBody(READ_ARGV));
    expectWord(over, 'gateway-budget', REFUSAL_STATUS['gateway-budget']);
    expect(Number(over.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(runner.calls).toHaveLength(60);
  });
});
