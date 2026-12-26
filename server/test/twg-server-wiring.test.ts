// Kit wave 23 PR B, slice `twg-binary-policy`: what `buildServer` and the fleet watcher hand the Atlassian CLI's parts. The slice's nine
// scenarios build the composition themselves, so all of them pass with `server.ts` and `watch.ts` untouched; here the real server, a
// real store and a real watcher are asked, and each case is red without its own line of that wiring.
//
// THE PIN IS A FIXTURE'S for this file alone (`vi.mock`): the real pin's bytes are the vendor's, which no test holds, and without
// them nothing is ever placed. The global fetch is a stand-in that answers the fixture's two addresses and fails any other, and the
// "binary" is a two-line shell script. Nothing reaches a network.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH_CREDENTIAL_HEADER } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { KIT_GATEWAY_CLI_LANE } from '../../shared/lane-arm.js';
import { SecretMasker } from '../src/accounts/mask.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { IsolationReader } from '../src/isolationFacts.js';
import type { LinkFacts } from '../src/isolationWord.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { twgRunDigestOf } from '../src/kit/twgPolicy.js';
import { twgRecordsOf } from '../src/kit/twgRecords.js';
import { NotifyLog } from '../src/notifylog.js';
import { buildServer, type Deps } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { testDeps } from './helpers.js';
import { ID_GATE_TOKEN, seedRow } from './idGateFixture.js';
import { drainTick, drainWatcher, lanesInFlight, quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';
import { until } from './twgFixture.js';

const PIN = vi.hoisted(() => ({
  bytes: "#!/bin/sh\necho '{\"ok\":true,\"data\":[]}'\n",
  release: {
    version: '9.9.9', platform: 'linux-x64', sha256: '',
    addresses: {
      binary: 'https://release.example.invalid/cli/twg-linux-x64-v9.9.9',
      checksums: 'https://release.example.invalid/cli/SHA256SUMS-v9.9.9',
      policy: 'https://release.example.invalid/cli/manifest.json',
    },
  },
}));
vi.mock('../../shared/twgManifest.js', async (original) => {
  const { createHash: hash } = await import('node:crypto');
  PIN.release.sha256 = hash('sha256').update(PIN.bytes).digest('hex');
  const real = await original<typeof import('../../shared/twgManifest.js')>();
  return { ...real, TWG_RELEASE: PIN.release, TWG_MANIFEST: { ...real.TWG_MANIFEST, release: PIN.release } };
});
const { TWG_MANIFEST } = await import('../../shared/twgManifest.js');

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const SESSION = 'lane-a-project-a';
const CRED = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
const ENTRIES: readonly KitEntry[] = [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'ccrc-twg@twg-release', version: 'builtin', builtin: false }];

const closing: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const c of closing.splice(0).reverse()) await c();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The built server over a real store and a real watcher, signed in and stepped up, with sessions on another host. */
async function rig(over: Partial<Deps> = {}) {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const home = mkTmp('ccrc-twg-server-');
  const reg = path.join(home, '.cc-sessions');
  seedRow(home, SESSION, { project: 'project-a' });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  writeFileSync(path.join(reg, `${SESSION}.launchcred`), `v=1 digest=${createHash('sha256').update(CRED).digest('hex')} at=1764633600\n`);
  writeFileSync(path.join(reg, `${SESSION}.kitpin`),
    `v=1 mode=live role=worker digest=${kitDigestOf(ENTRIES)} entries=${ENTRIES.map((e) => `${e.name}=${e.version}`).join(',')} ccrc=- at=1764633600 record=ok\n`);

  const asked: string[] = [];
  const served = { binary: PIN.bytes, policy: '', holdPolicy: null as Promise<void> | null };
  vi.stubGlobal('fetch', async (at: unknown) => {
    asked.push(String(at));
    if (String(at) === PIN.release.addresses.binary) return new Response(served.binary);
    if (String(at) === PIN.release.addresses.policy) { await served.holdPolicy; return new Response(served.policy); }
    throw new TypeError('fetch failed');
  });

  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  closing.push(() => { coord.db.close(); });
  coord.setLaneArm(KIT_GATEWAY_CLI_LANE, 'live', 1);
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const link: LinkFacts = {
    link: 'ready', report: 'absent', peer: { locality: 'not-local', uid: 'unmeasured' }, serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
  };
  const isolation = { read: () => ({ kind: 'unmeasured', why: 'no-agent' }), linkOf: () => link } as unknown as IsolationReader;
  const base = testDeps(home);
  // The lanes' clock, moved by the case: a lane looks again only once its row's cadence has passed on it.
  const clock = { mono: 1_000_000 };
  const deps: Deps = {
    ...base, monotonicMs: () => clock.mono, cfg: { ...base.cfg, authEnabled: true, cookieSecure: false, fleetMode: 'remote' }, mailToken: ID_GATE_TOKEN, coord, notifyLog, isolation,
    fleetState: { connected: true, downSince: null, ccdVerbs: [], rosterFp: null, build: null }, ...over,
  };
  const bus = new Bus();
  const watcher = quietAtTestEnd(new FleetWatcher(deps, bus, 2000, path.join(home, 'state-cache.json')));
  const app: FastifyInstance = await buildServer(deps, bus, watcher);
  closing.push(() => app.close());

  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
  expect(login.statusCode, login.body).toBe(204);
  const set = login.headers['set-cookie'];
  const line = Array.isArray(set) ? set[0]! : String(set);
  const cookie = line.slice(0, line.indexOf(';'));
  const post = async (url: string, payload?: object) => {
    const res = await app.inject({ method: 'POST', url, headers: { cookie }, ...(payload === undefined ? {} : { payload }) });
    return { status: res.statusCode, ...(res.body === '' ? {} : (res.json() as { ok?: boolean; error?: string; detail?: string; binary?: string })) };
  };
  expect((await post('/api/auth/step-up/passphrase', { passphrase: PASS })).status, 'the step-up').toBeLessThan(300);

  const call = async (argv: readonly string[] = ['jira', 'project', 'list']) => {
    const res = await app.inject({
      method: 'POST', url: '/api/gateway/call', headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED },
      payload: { byId: SESSION, byUuid: `u-${SESSION}`, service: 'twg', tool: 'twg', input: { argv } },
    });
    return { status: res.statusCode, error: (res.json() as { error?: string }).error };
  };
  const records = twgRecordsOf(coord.db);
  const pass = () => records.write('staging', { v: 1, manifest: TWG_MANIFEST.id, runDigest: twgRunDigestOf(), verdict: 'passed', at: 1 });
  const row = async () => {
    const res = await app.inject({ method: 'GET', url: '/api/kit/services', headers: { cookie } });
    return (res.json() as { twg: Record<string, unknown> }).twg;
  };
  /** A tick a minute after the last, when the policy's lane is due again. */
  const nextLook = async () => { clock.mono += 60_000; await watcher.tick(); };
  return { asked, served, coord, watcher, nextLook, post, call, pass, records, row };
}

describe('buildServer hands the Atlassian CLI its facts, its doors and its records', () => {
  it('the console door places the pinned build from the pinned address', async () => {
    const r = await rig();
    r.served.binary = 'not the pinned build';
    expect(await r.post('/api/kit/twg/binary'), 'other bytes').toMatchObject({ status: 409, error: 'twg-release-mismatch', detail: 'sha256' });
    r.served.binary = PIN.bytes;
    expect(await r.post('/api/kit/twg/binary')).toMatchObject({ status: 200, ok: true, binary: 'placed' });
    expect(r.asked).toEqual([PIN.release.addresses.binary, PIN.release.addresses.binary]);
    expect(await r.row()).toMatchObject({ binary: 'placed', release: '9.9.9' });
  });

  it('a live call is refused until a pass stands in the server\'s own store, and runs under it', async () => {
    const r = await rig();
    expect((await r.post('/api/kit/twg/binary')).status).toBe(200);
    expect(await r.call(), 'no staging record').toEqual({ status: 409, error: 'twg-staging-unpassed' });
    expect(r.pass()).toBe(true);
    expect(await r.call(), 'a pass for these run rules').toEqual({ status: 200, error: undefined });
    r.records.write('policy', { v: 1, at: 1, updatePolicy: { mode: 'block', minimumVersion: '9.9.10' }, notified: null });
    expect(await r.call(), 'a policy that refuses the pin').toEqual({ status: 409, error: 'twg-upgrade-required' });
  });

  // Review 6539 F5: the server's half of D-9989. The value fits its input type as sent and not once the server's masker has covered it,
  // so the refusal is the proof that the masker the server holds is the one the cli door asks.
  it('the cli door asks the server\'s own masker: a value it covers never reaches the runner', async () => {
    const masker = new SecretMasker();
    const own = masker.maskText.bind(masker);
    vi.spyOn(masker, 'maskText').mockImplementation((text, opts) => own(text, opts).split('ZZQ-4242').join('[masked]'));
    const r = await rig({ masker });
    r.pass();
    expect(await r.call(['jira', 'workitem', 'get', 'ZZQ-4242'])).toMatchObject({ error: 'twg-input-refused' });
    // The control: a value the masker leaves alone reaches the runner, which finds no binary placed.
    expect(await r.call(['jira', 'workitem', 'get', 'ZZQ-1'])).toMatchObject({ error: 'twg-binary-unplaced' });
  });

  it('the sign-in door reads the same pass, under the same run rules', async () => {
    const r = await rig();
    expect(await r.post('/api/kit/twg/sign-in'), 'no staging record').toMatchObject({ status: 409, error: 'twg-staging-unpassed' });
    r.pass();
    // Past the staging check, the sign-in finds no binary: nothing was placed here.
    expect(await r.post('/api/kit/twg/sign-in')).toMatchObject({ error: 'twg-binary-unplaced' });
  });
});

describe('the fleet watcher reads the update policy', () => {
  it('its tick reads it once while the pinned build stands, keeps it in the store and tells the operator once', async () => {
    const r = await rig();
    r.served.policy = JSON.stringify({ updatePolicy: { mode: 'warn', minimumVersion: '9.9.10' } });
    await drainTick(r.watcher);
    expect(r.asked, 'with nothing placed nothing is read').toEqual([]);
    expect((await r.post('/api/kit/twg/binary')).status).toBe(200);
    r.asked.length = 0;

    await r.nextLook();
    await until(() => r.records.read('policy').kind === 'read', 8000, 'the policy read');
    expect(r.asked).toEqual([PIN.release.addresses.policy]);
    expect(r.records.read('policy')).toMatchObject({ value: { updatePolicy: { mode: 'warn', minimumVersion: '9.9.10' }, notified: '9.9.10' } });
    expect(await r.row()).toMatchObject({ policy: 'warn', minimum: '9.9.10' });
    const told = () => r.coord.feedEvents(200).filter((e) => e.title.includes('9.9.10')).length;
    expect(told(), 'one notice').toBe(1);

    await r.nextLook();
    await drainWatcher(r.watcher);
    expect(r.asked, 'not read again within the day').toHaveLength(1);
    expect(told()).toBe(1);
  });

  // The read logs when it fails, and a log after a test file has ended is the teardown flake `laneQuiet.ts` names, so whatever waits for
  // the watcher waits for it. The later look is the other half: it is due, finds the read running and must not start a second.
  it('settled() waits for a read that is still running, through a later look, until it has logged', async () => {
    const r = await rig();
    await drainTick(r.watcher);
    expect((await r.post('/api/kit/twg/binary')).status).toBe(200);
    r.asked.length = 0;
    let release = (): void => {};
    r.served.holdPolicy = new Promise<void>((done) => { release = done; });
    closing.push(() => release());
    r.served.policy = 'no manifest';

    await r.nextLook();
    await until(() => r.asked.length === 1, 8000, 'the policy read');
    await r.nextLook();
    await until(() => lanesInFlight(r.watcher).join() === 'twgPolicy', 8000, 'every other row to settle');
    const logged = () => vi.mocked(console.warn).mock.calls.filter((c) => String(c[0]).includes('twg: the update policy was not read')).length;
    let settled = false;
    const waiting = r.watcher.settled().then(() => { settled = true; });
    await new Promise((done) => setTimeout(done, 100));
    expect({ settled, logged: logged() }, 'while the read is held').toEqual({ settled: false, logged: 0 });
    release();
    await waiting;
    expect(logged(), 'logged before settled() answered').toBe(1);
    expect(r.asked, 'one read').toEqual([PIN.release.addresses.policy]);
  });
});
