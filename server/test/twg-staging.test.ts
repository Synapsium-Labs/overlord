// Kit wave 23 PR B, slice `twg-staging` (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 5, 7.1, 8 and 11;
// plan docs/superpowers/plans/2026-12-23-kit-twg-test-box.md, slice 4): the server's half. This file lands before the slice's own tests,
// with every import they need, the server they run against, and cases of what it does today, all of which stay true once the slice lands.
// The server is the real one over a real store, signed in, and the fleet link is scripted: it answers for a box that checks each frame
// with the public half of the key this server made in the fixture home. Nothing here reaches a network, a box or the vendor's binary.
//
// THE NAMES the slice's parts share are declared here and in agent/test/twg-staging.test.ts, alike where both use one. The slice's
// implementation takes them as they are: the types into `shared/twgStaging.ts`, `connect` and `pollMs` into `twgWiring.ts#TwgWiringDeps`,
// and `twgConnect` and `twgPollMs` into `server.ts#Deps`, which hands them on.
import { execFile, spawn } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KIT_GATEWAY_CLI_LANE } from '../../shared/lane-arm.js';
import type { TwgOpName } from '../../shared/twgManifest.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { Bus } from '../src/bus.js';
import { approvalKeyPath, APPROVALS_DISABLED_FILE, loadOrCreateApprovalSigner } from '../src/coord/approvalsign.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { FleetIO } from '../src/io.js';
import type { IsolationReader } from '../src/isolationFacts.js';
import type { LinkFacts } from '../src/isolationWord.js';
import type { TwgArmCause } from '../src/kit/twgArm.js';
import { ensureTwgSlot, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { twgArgvOf, twgRunDigestOf } from '../src/kit/twgPolicy.js';
import { twgRecordsOf } from '../src/kit/twgRecords.js';
import { twgWiringOf, type TwgWiringDeps } from '../src/kit/twgWiring.js';
import { NotifyLog } from '../src/notifylog.js';
import type { FleetClient } from '../src/remote/client.js';
import { AgentOpError } from '../src/remote/errors.js';
import { createIo } from '../src/remote/io.js';
import { buildServer, type Deps } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';
import { FleetWatcher } from '../src/watch.js';
import { testDeps } from './helpers.js';
import { ID_GATE_TOKEN } from './idGateFixture.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';

// The pin is this file's own: no test holds the vendor's bytes.
const PIN = vi.hoisted(() => ({ bytes: "#!/bin/sh\necho '{\"ok\":true,\"data\":[]}'\n" }));
vi.mock('../../shared/twgManifest.js', async (original) => {
  const { createHash: hash } = await import('node:crypto');
  const real = await original<typeof import('../../shared/twgManifest.js')>();
  const release = { ...real.TWG_RELEASE, sha256: hash('sha256').update(PIN.bytes).digest('hex') };
  return { ...real, TWG_RELEASE: release, TWG_MANIFEST: { ...real.TWG_MANIFEST, release } };
});
const { TWG_MANIFEST } = await import('../../shared/twgManifest.js');

// ── The names ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type TwgStagingRun = 'full' | 'limited';
interface TwgStagingStart { run: TwgStagingRun; site: string; project: string; space: string; hidden: string }
type TwgStagingStep = 'starting' | 'sign-in' | 'reads' | 'writes' | 'refresh' | 'sign-out' | 'ended';
type TwgStagingEnd = 'reported' | 'failed' | 'cancelled' | 'timed-out' | 'box-restarted' | 'report-refused';
type TwgStagingAct = 'start' | 'ask' | 'cancel';
/** What is signed: the server serialises it once and that text travels, so neither side encodes it again. `key` names the key that signs,
 *  as the SHA-256 of its public half (SPKI, DER) in hex: a box holding another one says so, and a bad signature of its own is refused. */
interface TwgStagingSigned { act: TwgStagingAct; key: string; jobId: string; value: string; expiresAt: number; manifest: string; start: TwgStagingStart | null }
/** The signature covers this tag, one LF, then the text. */
const TWG_STAGING_DOMAIN = 'ccrc/twg-staging-frame/v1';
interface TwgStagingPrompt { url: string; code: string; expiresAt: number }
/** `known` false: the box does not know the job. `prompt` is answered to the start alone, once. */
interface TwgStagingState {
  t: 'twg.state'; jobId: string; refusal: string | null; known: boolean; step: TwgStagingStep | null;
  prompt: TwgStagingPrompt | null; end: TwgStagingEnd | null; report: unknown;
}
type TwgRefreshSeen = { kind: 'changed' } | { kind: 'error'; code: string | null; exit: number } | { kind: 'unmeasured' };
interface TwgStagingReport {
  v: 1; jobId: string; manifest: string; sha256: string; runDigest: string;
  signIn: { completed: boolean; sites: number | null; scopes: number | null; processLeft: boolean };
  slot: { file: string; mode: string; keys: string[] }[];
  calls: { op: TwgOpName; fits: boolean; exit: number; code: string | null; bytes: number }[];
  cursors: { op: TwgOpName; seen: number; fitting: number }[];
  errors: { missing: { exit: number; code: string | null }; hidden: { exit: number; code: string | null } } | null;
  refresh: {
    signedOut: TwgRefreshSeen; byCommand: TwgRefreshSeen; copy: TwgRefreshSeen; first: TwgRefreshSeen;
    copyAfterLogout: TwgRefreshSeen; firstAfterLogout: TwgRefreshSeen;
  } | null;
  skills: { files: number } | null;
  logout: { slot: 'first' | 'copy'; answered: boolean; exit: number | null }[];
  trace: { state: 'complete' | 'not-started' | 'ended-early' | 'unreadable'; hosts: string[]; unnamed: number; outside: number };
  dropped: number | null; removed: boolean;
}
type TwgStagingReason =
  | 'sign-in' | 'site-count' | 'call-shape' | 'cursor-unfit' | 'cursor-unmeasured' | 'file-outside' | 'file-readable' | 'host-unlisted' | 'dropped'
  | 'refresh-failed' | 'refresh-timer' | 'refresh-unmeasured' | 'trace-unmeasured' | 'drops-unmeasured' | 'not-removed';
interface TwgStagingJudged { verdict: 'passed' | 'failed'; reasons: TwgStagingReason[]; report: TwgStagingReport; at: number }
/** What the start door answers, once, to its caller alone. */
interface TwgStagingStarted { ok: true; job: string; url: string; code: string; expiresAt: number }
/** What the state door answers; never the address or the code. */
interface TwgStagingAnswer {
  ok: true;
  job: { id: string; run: TwgStagingRun; step: TwgStagingStep; end: TwgStagingEnd | null; grantMayRemain: boolean } | null;
  full: TwgStagingJudged | null; limited: { report: TwgStagingReport; at: number } | null; signingOff: boolean;
}
/** The agent's operation: its first request opens one box connection and answers its handle, its second sends on that connection. */
const TESTBOX_TWG_OP = 'testbox-twg';
type TestboxTwgReq = { act: 'value' } | { act: 'send'; handle: string; signed: string; signature: string };
type TestboxTwgReply = { reply: { t: 'twg.value'; value: string; expiresAt: number }; handle: string } | { reply: TwgStagingState } | { reason: string };
/** The seams: whether a TLS connection to `host` opens, and how long the server waits between two asks. */
interface TwgStagingSeams { twgConnect: (host: string) => Promise<boolean>; twgPollMs: number }

// ── The fixture ────────────────────────────────────────────────────────────────────────────────────────────────────────

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const START: TwgStagingStart = { run: 'full', site: 'project-a.atlassian.net', project: 'PROJA', space: '4242424242', hidden: 'PROJB-7' };
const CODE = 'WXYZ-2345';
const HOSTS = ['<site>', 'api.atlassian.com', 'auth.atlassian.com', 'teamwork-graph.atlassian.com'];
const OPS = Object.keys(TWG_MANIFEST.ops) as TwgOpName[];

const closing: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const c of closing.splice(0).reverse()) await c();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Waits for `fn` to answer something, with a wide bound. */
async function until<T>(fn: () => T | Promise<T>, what: string, ms = 20_000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v !== undefined && v !== null && v !== false) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** A report that meets every requirement, for `jobId`; `over` changes it. */
const reportOf = (jobId: string, over: Partial<TwgStagingReport> = {}): TwgStagingReport => ({
  v: 1, jobId, manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256, runDigest: twgRunDigestOf(),
  signIn: { completed: true, sites: 1, scopes: 4, processLeft: false },
  slot: [{ file: 'auth_<profile>.conf', mode: '600', keys: ['access_token', 'expires_at', 'refresh_token'] }],
  calls: OPS.map((op) => ({ op, fits: true, exit: 0, code: null, bytes: 40 })),
  cursors: OPS.filter((op) => TWG_MANIFEST.ops[op].inputs.some((i) => i.name === 'cursor')).map((op) => ({ op, seen: 1, fitting: 1 })),
  errors: { missing: { exit: 1, code: 'NOT_FOUND' }, hidden: { exit: 1, code: 'FORBIDDEN' } },
  refresh: {
    signedOut: { kind: 'error', code: 'AUTH_INVALID', exit: 77 }, byCommand: { kind: 'changed' }, copy: { kind: 'changed' }, first: { kind: 'error', code: 'AUTH_INVALID', exit: 77 },
    copyAfterLogout: { kind: 'error', code: 'AUTH_REQUIRED', exit: 77 }, firstAfterLogout: { kind: 'error', code: 'AUTH_INVALID', exit: 77 },
  },
  skills: { files: 3 }, logout: [{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }],
  trace: { state: 'complete', hosts: HOSTS, unnamed: 0, outside: 0 }, dropped: 0, removed: true,
  ...over,
});

/** The box at the other end of the link, as the fleet agent answers for it. It takes a frame only with a value it gave on that
 *  connection and a signature of the key at `keyFile`, and it plays one job, which the case moves. */
function scriptedBox(keyFile: string) {
  const values = new Map<string, { value: string; expiresAt: number }>();
  let n = 0;
  const box = {
    ops: ['testbox', TESTBOX_TWG_OP],
    /** Every request of the operation, and every frame whose signature held. */
    asked: [] as TestboxTwgReq[],
    frames: [] as TwgStagingSigned[],
    job: null as { id: string; start: TwgStagingStart; step: TwgStagingStep; end: TwgStagingEnd | null; report: unknown } | null,
    /** What the agent answers in place of a value or a state (`box-unsupported`), and what the box refuses a start with. */
    reason: null as string | null,
    refusal: null as string | null,
    prompt: (): TwgStagingPrompt => ({ url: `https://auth.atlassian.com/oauth/activate?user_code=${CODE}`, code: CODE, expiresAt: Date.now() + 300_000 }),
    acts: (): TwgStagingAct[] => box.frames.map((f) => f.act),
    /** The job ends, with what the box then answers for it. */
    end: (end: TwgStagingEnd, report: unknown = null): void => { Object.assign(box.job!, { step: 'ended', end, report }); },
    answer: (req: TestboxTwgReq): TestboxTwgReply => {
      box.asked.push(req);
      if (box.reason !== null) return { reason: box.reason };
      if (req.act === 'value') {
        n += 1;
        const given = { value: createHash('sha256').update(`value ${String(n)}`).digest('base64url'), expiresAt: Date.now() + 30_000 };
        values.set(`handle-${String(n)}`, given);
        return { reply: { t: 'twg.value', ...given }, handle: `handle-${String(n)}` };
      }
      const given = values.get(req.handle);
      if (given === undefined) return { reason: 'transport' };
      values.delete(req.handle);
      const state = (over: Partial<TwgStagingState>): TestboxTwgReply =>
        ({ reply: { t: 'twg.state', jobId: '', refusal: null, known: false, step: null, prompt: null, end: null, report: null, ...over } });
      const key = createPublicKey(createPrivateKey(readFileSync(keyFile, 'utf8')) as unknown as Parameters<typeof createPublicKey>[0]);
      // The key's name first, which chooses the word alone; then the signature.
      const f = JSON.parse(req.signed) as TwgStagingSigned;
      if (f.key !== createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex')) return state({ jobId: f.jobId, refusal: 'twg-box-key-mismatch' });
      if (!verify(null, Buffer.from(`${TWG_STAGING_DOMAIN}\n${req.signed}`, 'utf8'), key, Buffer.from(req.signature, 'base64'))) return state({ refusal: 'twg-frame-refused' });
      if (f.value !== given.value || f.expiresAt !== given.expiresAt) return state({ jobId: f.jobId, refusal: 'twg-frame-refused' });
      box.frames.push(f);
      if (f.act === 'start') {
        if (box.refusal !== null) return state({ jobId: f.jobId, refusal: box.refusal });
        box.job = { id: f.jobId, start: f.start!, step: 'sign-in', end: null, report: null };
        return state({ jobId: f.jobId, known: true, step: 'sign-in', prompt: box.prompt() });
      }
      if (box.job?.id !== f.jobId) return state({ jobId: f.jobId });
      if (f.act === 'cancel' && box.job.end === null) box.end('cancelled');
      const { step, end, report } = box.job;
      return state({ jobId: f.jobId, known: true, step, end, report });
    },
  };
  return box;
}

interface RigOptions {
  /** False: sign-in is off. */
  auth?: boolean;
  /** False: no step-up was made. */
  stepUp?: boolean;
  /** False: no contract was recorded. */
  contract?: boolean;
  /** Where the fleet's sessions run. */
  sessions?: 'here' | 'elsewhere';
}

/** The built server over a real store, signed in and stepped up, with sessions on another host, a contract that counts and the scripted
 *  box on its link. `restart` builds it again over the same home and store. */
async function stagingServer(o: RigOptions = {}) {
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
  vi.stubGlobal('fetch', async () => { throw new TypeError('fetch failed'); });
  const home = mkTmp('ccrc-twg-staging-server-');
  const ccrc = path.join(home, '.ccrc');
  for (const d of [ccrc, path.join(home, '.cc-sessions')]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(ccrc, 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  loadOrCreateApprovalSigner(ccrc);

  const box = scriptedBox(approvalKeyPath(ccrc));
  const client = {
    state: { get agentOps() { return box.ops; } },
    request: async (f: { op?: string } & TestboxTwgReq): Promise<unknown> => {
      if (f.op !== TESTBOX_TWG_OP) throw new AgentOpError('bad-request', `no answer for ${String(f.op)} here`);
      const { act, ...rest } = f;
      return box.answer((act === 'value' ? { act } : { act, handle: (rest as { handle: string }).handle, signed: (rest as { signed: string }).signed, signature: (rest as { signature: string }).signature }) as TestboxTwgReq);
    },
  } as unknown as FleetClient;

  const coord = new CoordStore(openCoordDb(path.join(ccrc, 'coord.db')));
  closing.push(() => { coord.db.close(); });
  const records = twgRecordsOf(coord.db);
  const contract = {
    v: 1, manifest: TWG_MANIFEST.id, version: TWG_MANIFEST.release.version, sha256: TWG_MANIFEST.release.sha256, upgrade: { exit: 0, code: null, message: 'up to date' },
    leaves: Object.fromEntries(Object.values(TWG_MANIFEST.ops).map((op) => [op.path.join(' '), {
      options: op.inputs.flatMap((i) => (i.flag === null ? [] : [String(i.flag)])), positionals: op.inputs.filter((i) => i.flag === null).length,
    }])),
  };
  if (o.contract !== false) records.write('contract', contract);

  const link: LinkFacts = {
    link: 'ready', report: 'absent', peer: { locality: o.sessions === 'here' ? 'local' : 'not-local', uid: 'unmeasured' },
    serverDigests: { machine: 'unmeasured', boot: 'unmeasured' }, readySerial: 1,
  };
  const isolation = { read: () => ({ kind: 'unmeasured', why: 'no-agent' }), linkOf: () => link } as unknown as IsolationReader;
  const fleetState = { connected: true, downSince: null, ccdVerbs: [], rosterFp: null, build: null };
  /** Which hosts answer a TLS connection from this server, and every host it tried. */
  const network = { down: new Set<string>(), tried: [] as string[] };
  const seams: TwgStagingSeams = { twgConnect: async (host) => { network.tried.push(host); return !network.down.has(host); }, twgPollMs: 20 };
  const base = testDeps(home);
  // The local files, and the box operations of the real remote link over the scripted one.
  const remote = createIo(client) as unknown as Record<string, unknown>;
  const io = Object.assign(Object.create(base.io) as object, base.io, Object.fromEntries(Object.entries(remote).filter(([k]) => k.startsWith('testbox')))) as FleetIO;

  let app: FastifyInstance;
  let cookie = '';
  const up = async (): Promise<void> => {
    const notifyLog = new NotifyLog(path.join(ccrc, 'notify.json'));
    await notifyLog.load();
    const deps = {
      ...base, io, time: systemTimePorts(), cfg: { ...base.cfg, authEnabled: o.auth !== false, cookieSecure: false, fleetMode: 'remote' }, mailToken: ID_GATE_TOKEN,
      coord, notifyLog, isolation, fleetState, ...seams,
    } as Deps;
    const bus = new Bus();
    app = await buildServer(deps, bus, quietAtTestEnd(new FleetWatcher(deps, bus, 2000, path.join(home, 'state-cache.json'))));
    if (o.auth === false) return;
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    cookie = (Array.isArray(set) ? set[0]! : String(set)).split(';')[0]!;
    if (o.stepUp !== false) expect((await send('POST', '/api/auth/step-up/passphrase', { passphrase: PASS })).status, 'the step-up').toBeLessThan(300);
  };
  const send = async (method: 'GET' | 'POST', url: string, payload?: object, headers: Record<string, string> = { cookie }) => {
    const res = await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
    const body = (res.body.startsWith('{') ? res.json() : {}) as Record<string, unknown>;
    return { status: res.statusCode, cache: res.headers['cache-control'], text: res.body, error: body['error'] as string | undefined, detail: body['detail'] as string | undefined, body };
  };
  await up();
  closing.push(() => app.close());

  const state = async (): Promise<TwgStagingAnswer> => (await send('GET', '/api/kit/twg/staging')).body as unknown as TwgStagingAnswer;
  const start = (over: Partial<TwgStagingStart> = {}) => send('POST', '/api/kit/twg/staging', { ...START, ...over });
  /** Waits until the server has the job's end, and answers its state door. */
  const settled = (): Promise<TwgStagingAnswer> => until(async () => { const s = await state(); return s.job?.step === 'ended' ? s : null; }, 'the job\'s end');
  /** One whole run: started, reported as `make` says, and ended on the server. */
  const run = async (make: (jobId: string) => unknown = reportOf, over: Partial<TwgStagingStart> = {}): Promise<TwgStagingAnswer> => {
    const answer = await start(over);
    expect(answer.status, answer.text).toBe(200);
    box.end('reported', make(box.job!.id));
    return settled();
  };
  return {
    home, ccrc, box, coord, records, contract, network, send, start, state, settled, run,
    cancel: () => send('POST', '/api/kit/twg/staging/cancel'),
    signIn: () => send('POST', '/api/kit/twg/sign-in'),
    check: () => send('POST', '/api/kit/twg/check'),
    live: () => send('POST', '/api/coord/lane-arm', { lane: KIT_GATEWAY_CLI_LANE, choice: 'live' }),
    /** A pass that stands already, as an earlier run left it. */
    pass: (): unknown => { const p = { v: 1, manifest: TWG_MANIFEST.id, runDigest: twgRunDigestOf(), verdict: 'passed', at: 1 }; expect(records.write('staging', p)).toBe(true); return p; },
    /** The pinned build in the server's slot. */
    place: async (): Promise<void> => {
      const slot = twgSlotOf(ccrc);
      expect((await ensureTwgSlot(slot)).ok).toBe(true);
      const file = twgBinaryPathOf(slot, TWG_MANIFEST.release.version);
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      writeFileSync(file, PIN.bytes, { mode: 0o700 });
    },
    /** What stands against Live, as the row's own words, on the platform the pinned build is for. */
    causes: async (): Promise<readonly TwgArmCause[]> => {
      const v = await twgWiringOf({
        ccrcDir: ccrc, mode: 'remote', isolation: () => isolation, fleetState: () => fleetState as never, now: () => Date.now(), records,
        platform: () => ({ platform: 'linux', arch: 'x64' }), connect: seams.twgConnect, pollMs: seams.twgPollMs,
      } as TwgWiringDeps).arm();
      return v.kind === 'ok' ? [] : v.causes;
    },
    /** The operator's switch against signing on this server. */
    signing: (on: boolean): void => { const f = path.join(ccrc, APPROVALS_DISABLED_FILE); if (on) rmSync(f, { force: true }); else writeFileSync(f, ''); },
    restart: async (): Promise<void> => { await app.close(); await up(); },
    /** Everything the server said or kept: its log lines, its feed, its notices and its own records. */
    heard: (): string => JSON.stringify([
      spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' '))), coord.feedEvents(500),
      existsSync(path.join(ccrc, 'notify.json')) ? readFileSync(path.join(ccrc, 'notify.json'), 'utf8') : '',
      coord.db.prepare('SELECT kind, value FROM kit_twg_records').all(),
    ]),
  };
}

// ── The staging program ────────────────────────────────────────────────────────────────────────────────────────────────

/** The stand-in for the CLI. It finds its folder `standin` above its own place, from the box's checked copy or from one in a slot:
 *  `knobs.json` there is the case's, and `events.jsonl` keeps every run's words, folder, token, resolved names, connections and files. Tokens behave as an OAuth grant's do:
 *  a refresh token works once, a due token is renewed, and a `logout` ends the grant. No answer is the vendor's, and
 *  the ONE ENTRY OF ITS PROFILE LIST IS INVENTED: the list was measured empty before a sign-in (docs/superpowers/programs/kit/
 *  w5a-twg-measure.md, row 3b), and what it holds after one is what the staging run itself is to measure. No case leans on its names.
 *
 *  WHAT READS AS MISSING: a read of a work item whose number has four or more digits, or of a page whose id has six or more, answers
 *  NOT_FOUND; every shorter one is there. So the run's request for something that does not exist names one that long. What a
 *  command is, a write that `readOnly` refuses, a list or a read of one item, is read from its path in the manifest, whatever its arguments
 *  say and wherever an option of one word stands. The hidden item is refused to a write that is given it as a word of its own. */
const TWG = String.raw`#!${process.execPath}
const fs = require('node:fs'); const path = require('node:path'); const cp = require('node:child_process');
let S = path.dirname(fs.realpathSync(process.argv[1]));
while (!fs.existsSync(S + '/standin/knobs.json') && S !== path.dirname(S)) S = path.dirname(S);
S += '/standin';
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const knobs = read(S + '/knobs.json', {});
const ev = (o) => fs.appendFileSync(S + '/events.jsonl', JSON.stringify({ pid: process.pid, ...o }) + '\n');
const args = process.argv.slice(2); const said = args.filter((a, i) => !/^(-o|--output|--output-summary)$/.test(a) && !/^(-o|--output|--output-summary)$/.test(args[i - 1] || ''));
const words = said.join(' '); const plain = said.filter((a) => !a.startsWith('-')).join(' ') + ' ';
const PATHS = ${JSON.stringify(Object.values(TWG_MANIFEST.ops).map((op) => ({ at: op.path.join(' '), write: op.write })))};
const called = PATHS.filter((p) => plain.startsWith(p.at + ' ')).sort((a, b) => b.at.length - a.at.length)[0];
const C = process.env.TWG_CONFIG_DIR; const file = C + '/auth.conf';
const auth = read(file, null); const grant = read(S + '/grant.json', { n: 0, live: false });
const until = auth === null || auth.expires_at === undefined ? null : typeof auth.expires_at === 'number' ? auth.expires_at * (auth.expires_at < 1e11 ? 1000 : 1) : Date.parse(auth.expires_at);
const due = until !== null && !(until > Date.now());
const seen = fs.existsSync(S + '/events.jsonl') ? fs.readFileSync(S + '/events.jsonl', 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l).words).filter((w) => w !== undefined) : [];
ev({ words, args, bin: fs.realpathSync(process.argv[1]), config: C, env: Object.keys(process.env).sort(), signedIn: auth !== null, due, token: auth && auth.access_token });
const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.chmodSync(f, 0o600); ev({ wrote: f }); };
const reach = (host) => ev({ host });
const end = (code, body) => { if (body !== undefined) process.stdout.write(JSON.stringify(body) + '\n'); process.exitCode = code; };
const refuse = (code, statusCode, exit) => end(exit, { ok: false, error: { code, statusCode, message: 'refused' } });
const save = (n) => {
  fs.writeFileSync(S + '/grant.json', JSON.stringify({ n, live: true }));
  const at = Date.now() + 3600e3;
  const expiry = knobs.expiry === 'none' ? {} : { expires_at: knobs.expiry === 'seconds' ? Math.floor(at / 1000) : knobs.expiry === 'ms' ? at : new Date(at).toISOString() };
  write(file, JSON.stringify({ access_token: 'fixture-access-' + n, refresh_token: 'fixture-refresh-' + n, ...expiry }) + '\n');
};
const renew = () => { if (!grant.live || auth.refresh_token !== 'fixture-refresh-' + grant.n) return false; save(grant.n + 1); return true; };
for (const r of knobs.reach || []) if (words.startsWith(r.when)) reach(r.host);
if (knobs.outside && words.startsWith(knobs.outside)) write(S + '/stray/left.txt', 'a file outside the slot\n');
const act = (knobs.on || []).find((r) => words.startsWith(r.when) && (r.nth === undefined || r.nth === seen.filter((w) => w.startsWith(r.when)).length));
if (act && act.do === 'hang') { ev({ hanging: words }); setInterval(() => {}, 1000); }
else if (act && act.do === 'fail') { process.stderr.write('the fixture fails here\n'); process.exitCode = 1; }
else if (words === 'login') {
  reach('auth.atlassian.com');
  process.stdout.write('Visit: https://auth.atlassian.com/oauth/activate?user_code=${CODE}\nCode: ${CODE}\nOpen in browser? [Y/n] ');
  let typed = false;
  process.stdin.on('data', () => {
    if (typed) return; typed = true;
    const look = setInterval(() => {
      if (knobs.approve === false && !fs.existsSync(S + '/approved')) return;
      clearInterval(look);
      write(C + '/auth-profiles.json', JSON.stringify({ version: 1, profiles: [{ name: 'default', site: knobs.site, scopes: ['read:fixture', 'write:fixture'] }] }) + '\n'); save(grant.n + 1); process.exit(0);
    }, 50);
  });
} else if (words === 'logout') {
  if (auth === null) end(0, { ok: true });
  else { reach('auth.atlassian.com'); fs.writeFileSync(S + '/grant.json', JSON.stringify({ ...grant, live: false })); fs.rmSync(file, { force: true }); ev({ removed: file }); end(0, { ok: true }); }
} else if (words === 'auth refresh') {
  if (auth === null) refuse('AUTH_INVALID', 401, 77);
  else { reach('auth.atlassian.com'); if (!due || knobs.refresh === 'same' || renew()) end(0, { ok: true }); else refuse('AUTH_INVALID', 401, 77); }
} else if (words === 'skills refresh' || words.startsWith('skills ')) { reach('api.atlassian.com'); write(C + '/skills/saved/SKILL.md', 'a skill\n'); end(0, { ok: true }); }
else if (auth === null) refuse('AUTH_REQUIRED', 401, 77);
else {
  reach('api.atlassian.com');
  if (due && !renew()) refuse('AUTH_INVALID', 401, 77);
  else if ((called !== undefined && called.write ? said : words).includes(knobs.hidden || 'PROJB-7')) refuse('FORBIDDEN', 403, 1);
  else if (called !== undefined && / (get|transition list|comment list|children)$/.test(called.at) && /-(\d{4,})\b| \d{6,}/.test(plain)) refuse('NOT_FOUND', 404, 1);
  else if (knobs.readOnly && called !== undefined && called.write) refuse('FORBIDDEN', 403, 1);
  else {
    const one = (n) => ({ key: 'PROJA-' + n, id: String(100 + n), name: 'To do', title: 'one' });
    const has = (f) => args.some((a) => a === f || a.startsWith(f + '='));
    const paged = has('--limit') && !has('--cursor');
    end(0, { ok: true, data: called !== undefined && / (list|search|children)$/.test(called.at) ? [one(1)] : one(1), ...(paged ? { nextCursor: 'ZmljdHVyZQ==' } : {}) });
  }
}
`;

/** The stand-in for `strace`, reached through PATH alone. It takes the options `strace` takes, in any spelling, runs the command, and
 *  writes what the stand-in CLI did in `strace`'s own form: one file or one for each process, with the string limit, the string escapes,
 *  the time stamps, the descriptor names and the call filter that were asked for. As the real one does, it ignores a stop while it
 *  writes to a file. `trace` in the knobs: `not-started`, `ended-early` or `gone`. */
const STRACE = String.raw`#!${process.execPath}
const fs = require('node:fs'); const cp = require('node:child_process'); const path = require('node:path');
const S = path.dirname(fs.realpathSync(process.argv[1]));
const read = (f, d) => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };
const knobs = JSON.parse(read(S + '/knobs.json', '{}'));
const argv = process.argv.slice(2); const o = {}; const filters = []; let i = 0;
const LONG = {
  output: 'o', trace: 'e', 'string-limit': 's', env: 'E', user: 'u', interruptible: 'I', attach: 'p', 'trace-path': 'P', columns: 'a', signal: '', status: '', abbrev: '', verbose: '', raw: '', read: '', write: '',
  inject: '', fault: '', 'detach-on': 'b', 'summary-sort-by': 'S', 'summary-columns': 'U', 'summary-syscall-overhead': 'O', 'const-print-style': 'X', argv0: '', 'syscall-limit': '',
  'follow-forks': '-f', 'output-separately': '-F', 'decode-fds': 'y',
};
const set = (k, v) => { if (k === 'e') filters.push(v); else o[k] = v; };
for (; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--') { i++; break; }
  if (a.startsWith('--')) {
    const [name, ...rest] = a.slice(2).split('='); const k = LONG[name];
    if (k === '-f') o.f = 1; else if (k === '-F') o.sep = true; else if (k === 'y') o.y = rest.join('=') === 'path' || rest.length === 0 ? 1 : 2;
    else if (/^(absolute-)?timestamps$/.test(name)) { const w = rest.join('='); o.t = /unix/.test(w) ? 3 : /(ms|us|ns)/.test(w) ? 2 : 1; }
    else if (/^strings-in-hex/.test(name)) o.x = /non-ascii/.test(rest.join('')) ? 1 : 2;
    else if (k !== undefined) { const v = rest.length > 0 ? rest.join('=') : argv[++i]; if (k !== '') set(k, (k === 'e' ? 'trace=' : '') + v); }
    continue;
  }
  if (!/^-./.test(a)) break;
  for (let c = 1; c < a.length; c++) {
    if ('abeEIoOpPsSuUX'.includes(a[c])) { set(a[c], a.slice(c + 1) || argv[++i]); break; }
    if (a[c] === 'f' && o.f) o.sep = true;
    o[a[c]] = (o[a[c]] || 0) + 1;
  }
}
const command = argv.slice(i);
fs.appendFileSync(S + '/strace.jsonl', JSON.stringify({ args: argv.slice(0, i), command, pid: process.pid }) + '\n');
if (knobs.trace === 'not-started') { process.stderr.write('strace: test_ptrace_get_syscall_info: PTRACE_TRACEME: Operation not permitted\n'); process.exit(1); }
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { if (o.o === undefined) process.exit(143); });
const child = cp.spawn(command[0], command.slice(1), { stdio: 'inherit' });
const limit = o.s === undefined ? 32 : Number(o.s);
const str = (value) => {
  const b = Buffer.isBuffer(value) ? value : Buffer.from(value); const cut = b.subarray(0, limit); const plain = (x) => x >= 32 && x < 127; let t = '';
  const hex = o.x >= 2 || (o.x === 1 && [...cut].some((x) => !plain(x)));
  for (let n = 0; n < cut.length; n++) {
    const x = cut[n];
    if (hex) t += '\\x' + x.toString(16).padStart(2, '0');
    else if (x === 34 || x === 92) t += '\\' + String.fromCharCode(x);
    else if (plain(x)) t += String.fromCharCode(x);
    else if ({ 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r' }[x]) t += '\\' + { 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r' }[x];
    else t += '\\' + (cut[n + 1] >= 48 && cut[n + 1] <= 57 ? x.toString(8).padStart(3, '0') : x.toString(8));
  }
  return '"' + t + '"' + (b.length > limit ? '...' : '');
};
const full = (p) => { const was = o.s; const b = Buffer.from(p); return o.x >= 2 ? '"' + [...b].map((x) => '\\x' + x.toString(16).padStart(2, '0')).join('') + '"' : JSON.stringify(p); };
const name = (host) => Buffer.concat([...host.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
const query = (host) => Buffer.concat([Buffer.from([18, 52, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), name(host), Buffer.from([0, 1, 0, 1])]);
const answer = (host, ip) => Buffer.concat([Buffer.from([18, 52, 129, 128, 0, 1, 0, 1, 0, 0, 0, 0]), name(host), Buffer.from([0, 1, 0, 1, 192, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, ...ip.split('.').map(Number)])]);
const NETWORK = ['socket', 'connect', 'sendto', 'recvfrom'];
const CLASSES = { network: NETWORK, net: NETWORK, file: ['execve', 'openat', 'unlink'], process: ['execve', 'clone', 'exit_group'], desc: ['openat', 'close'] };
const asked = filters.filter((f) => !/^(signal|signals|s|status|quiet|silent|silence|q|verbose|v|abbrev|a|raw|x|read|reads|r|write|writes|w|inject|fault|decode-fds|decode-fd|decode-pids|decode-pid|kvm)=/.test(f)).map((f) => f.replace(/^(trace|t)=/, ''));
const named = (f) => f.split(',').flatMap((x) => CLASSES[x.replace(/^\??%?/, '')] || [x.replace(/^\?/, '')]);
// One set for each filter: the calls it names, or with a leading "!" every call but those.
const sets = asked.map((f) => (f.startsWith('!') ? { but: new Set(named(f.slice(1))) } : { only: new Set(named(f)) }));
const wants = (call) => sets.length === 0 || sets.some((s) => (s.but ? !s.but.has(call) && !s.but.has('all') : s.only.has(call) || s.only.has('all')));
const lines = []; let clock = 1766491200;
const put = (pid, call, text) => {
  // Without -f only the first process is followed.
  if ((!o.f && pid !== child.pid) || (call !== null && !wants(call))) return;
  clock += 0.001; const d = new Date(clock * 1000).toISOString().slice(11, 19);
  const stamp = o.t === undefined ? '' : (o.t >= 3 ? clock.toFixed(6) : o.t === 2 ? d + '.' + clock.toFixed(6).split('.')[1] : d) + ' ';
  lines.push([pid, stamp + text]);
};
child.on('exit', (code, signal) => {
  const main = child.pid;
  const fd = (n, what) => n + (o.y === undefined ? '' : what.startsWith('/') ? '<' + what + '>' : o.y >= 2 ? '<' + what + ':[4242]>' : '<socket:[4242]>');
  put(main, 'execve', 'execve(' + full(command[0]) + ', [' + command.map(str).join(', ') + '], 0x7ffd /* 7 vars */) = 0');
  const live = []; const addresses = new Map();
  const events = read(S + '/events.jsonl', '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const e of events) {
    if (e.words !== undefined) {
      live.push(e.pid);
      put(main, 'clone', 'clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|CLONE_CHILD_SETTID|SIGCHLD, child_tidptr=0x7f00) = ' + e.pid);
      put(e.pid, 'execve', 'execve(' + full(e.bin) + ', [' + [e.bin, ...e.args].map(str).join(', ') + '], 0x7ffd /* 7 vars */) = 0');
    }
    if (e.host !== undefined) {
      if (!addresses.has(e.host)) addresses.set(e.host, '192.0.2.' + (10 + addresses.size));
      const ip = addresses.get(e.host); const dns = '{sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("127.0.0.53")}';
      if (!(knobs.unnamed || []).includes(e.host)) {
        put(e.pid, 'socket', 'socket(AF_INET, SOCK_DGRAM|SOCK_CLOEXEC|SOCK_NONBLOCK, IPPROTO_IP) = ' + fd(9, 'UDP'));
        put(e.pid, 'connect', 'connect(' + fd(9, 'UDP') + ', ' + dns + ', 16) = 0');
        const [q, r] = [query(e.host), answer(e.host, ip)];
        put(e.pid, 'sendto', 'sendto(' + fd(9, 'UDP') + ', ' + str(q) + ', ' + q.length + ', MSG_NOSIGNAL, NULL, 0) = ' + q.length);
        put(e.pid, 'recvfrom', 'recvfrom(' + fd(9, 'UDP') + ', ' + str(r) + ', 2048, 0, ' + dns + ', [28 => 16]) = ' + r.length);
      }
      put(e.pid, 'socket', 'socket(AF_INET, SOCK_STREAM|SOCK_CLOEXEC|SOCK_NONBLOCK, IPPROTO_IP) = ' + fd(10, 'TCP'));
      put(e.pid, 'connect', 'connect(' + fd(10, 'TCP') + ', {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("' + ip + '")}, 16) = -1 EINPROGRESS (Operation now in progress)');
    }
    if (e.wrote !== undefined) put(e.pid, 'openat', 'openat(AT_FDCWD' + (o.y === undefined ? '' : '</>') + ', ' + full(e.wrote) + ', O_WRONLY|O_CREAT|O_TRUNC|O_CLOEXEC, 0600) = ' + fd(11, e.wrote));
    if (e.removed !== undefined) put(e.pid, 'unlink', 'unlink(' + full(e.removed) + ') = 0');
  }
  if (knobs.trace !== 'ended-early') for (const p of [...live, main]) {
    if (p === main && signal !== null) { put(p, null, '+++ killed by ' + signal + ' +++'); continue; }
    const c = p === main ? code : 0;
    put(p, 'exit_group', 'exit_group(' + c + ') = ?'); put(p, null, '+++ exited with ' + c + ' +++');
  }
  const outFile = o.o; const many = [...new Set(lines.map(([p]) => p))].length > 1;
  if (knobs.trace !== 'gone' && outFile !== undefined) {
    if (o.sep) for (const p of new Set(lines.map(([q]) => q))) fs.writeFileSync(outFile + '.' + p, lines.filter(([q]) => q === p).map(([, t]) => t + '\n').join(''));
    else fs.writeFileSync(outFile, lines.map(([p, t]) => (o.f || many ? String(p).padEnd(6) + ' ' : '') + t + '\n').join(''));
  }
  process.exit(signal === null ? code : 143);
});
`;

/** One event of the stand-in CLI: a run's words and what it was given, a host it reached, or a file it wrote or removed. */
interface TwgEvent {
  pid: number; words?: string; args?: string[]; bin?: string; config?: string; env?: string[]; signedIn?: boolean; due?: boolean; token?: string | null;
  host?: string; wrote?: string; removed?: string; hanging?: string;
}
interface TwgKnobs {
  /** What a run does in place of its answer: its words begin with `when`, and it is the `nth` (from 0) such run. */
  on?: { when: string; nth?: number; do: 'hang' | 'fail' }[];
  /** A host a run also tries. */
  reach?: { when: string; host: string }[];
  /** A run whose words begin so also writes a file outside its slot. */
  outside?: string;
  /** Hosts reached with no question to the resolver. */
  unnamed?: string[];
  /** False: the sign-in waits until `approve()`. */
  approve?: false;
  expiry?: 'none' | 'seconds' | 'ms';
  /** `same`: `auth refresh` succeeds and changes nothing. */
  refresh?: 'same';
  /** Every write is refused, as in the limited run. */
  readOnly?: boolean;
  trace?: 'not-started' | 'ended-early' | 'gone';
}

const STAGING_UNIT_FILE = path.resolve('..', 'deploy', 'testbox', 'systemd', 'ccrc-testbox-twg-staging.service');
/** Whether this host can run the unit's program at all: the box is Linux, and `env -C` is GNU's. Where it cannot, a case asks only that
 *  the unit is there. */
const LINUX = process.platform === 'linux';
let compiled: Promise<string> | null = null;
/** The server's own twg code, compiled as the box's release holds it, with the stand-in's hash as its pin. */
function releaseTree(): Promise<string> {
  compiled ??= (async () => {
    const dir = mkTmp('ccrc-twg-staging-tree-');
    const tree = path.join(dir, 'v1.2.3');
    mkdirSync(path.join(tree, 'server'), { recursive: true });
    writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
      extends: path.resolve('tsconfig.json'),
      compilerOptions: { rootDir: path.resolve('..'), outDir: path.join(tree, 'server', 'dist'), typeRoots: [path.resolve('node_modules', '@types')], types: ['node'], noCheck: true },
      include: [path.resolve('src', 'kit', 'twg*.ts'), path.resolve('..', 'shared', '*.mjs')],
    }));
    await promisify(execFile)(path.resolve('node_modules', '.bin', 'tsc'), ['-p', path.join(dir, 'tsconfig.json')]);
    writeFileSync(path.join(tree, 'server', 'package.json'), '{"type":"module"}\n');
    writeFileSync(path.join(tree, 'server', 'dist', 'package.json'), '{"type":"module"}\n');
    symlinkSync(path.resolve('node_modules'), path.join(tree, 'server', 'node_modules'));
    const manifest = path.join(tree, 'server', 'dist', 'shared', 'twgManifest.js');
    const text = readFileSync(manifest, 'utf8');
    expect(text.match(/sha256: '[0-9a-f]{64}'/g), 'one pin').toHaveLength(1);
    writeFileSync(manifest, text.replace(/sha256: '[0-9a-f]{64}'/, `sha256: '${createHash('sha256').update(TWG).digest('hex')}'`));
    return tree;
  })();
  return compiled;
}

/** A fixture box holding the stand-ins and the start's input: the checked CLI in its place, and `strace` in a folder of its own. */
function programBox(knobs: TwgKnobs = {}, start: Partial<TwgStagingStart> = {}) {
  const dir = mkTmp('ccrc-twg-staging-run-');
  const root = path.join(dir, 'box');
  const [runtime, standin, tools] = ['runtime', 'standin', 'tools'].map((d) => path.join(dir, d)) as [string, string, string];
  const binary = path.join(root, 'twg', TWG_MANIFEST.id, 'twg');
  for (const d of [path.dirname(binary), path.join(root, 'specs'), standin, path.join(tools, 'current')]) mkdirSync(d, { recursive: true });
  mkdirSync(runtime, { mode: 0o700 });
  chmodSync(runtime, 0o700);
  writeFileSync(binary, TWG);
  chmodSync(binary, 0o555);
  writeFileSync(path.join(standin, 'strace'), STRACE);
  chmodSync(path.join(standin, 'strace'), 0o755);
  symlinkSync(process.execPath, path.join(tools, 'current', 'node'));
  const given = { ...START, ...start };
  writeFileSync(path.join(root, 'specs', 'twg-staging'), Object.entries(given).map(([k, v]) => `${k}\t${v}\n`).join(''));
  const tell = (k: TwgKnobs): void => writeFileSync(path.join(standin, 'knobs.json'), JSON.stringify({ ...k, binary, hidden: given.hidden, site: given.site }));
  tell(knobs);
  const jsonl = <T,>(f: string): T[] => (existsSync(path.join(standin, f)) ? readFileSync(path.join(standin, f), 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as T) : []);
  return { dir, root, runtime, standin, tools, binary, tell, jsonl, events: (): TwgEvent[] => jsonl<TwgEvent>('events.jsonl') };
}

/** One unit file's lines as the system manager takes them: no comments, and a line goes on in the next one where it ends in an odd number of
 *  backslashes, an even number being escaped ones. */
const unitLines = (text: string): string[] => {
  const lines: string[] = [];
  let held = '';
  for (const l of text.split('\n')) {
    if (/^\s*[#;]/.test(l)) continue;
    if (/\\*$/.exec(l)![0].length % 2 === 1) { held += `${l.slice(0, -1)} `; continue; }
    lines.push((held + l).trim());
    held = '';
  }
  return held === '' ? lines : [...lines, held.trim()];
};
/** Every value those lines give `key`, in order; an empty one drops those before it. The system manager does not reset a dependency (`BindsTo=`
 *  and the like) so, and this reader does: no case may ask it for one that a unit also gives empty. */
const unitValues = (lines: readonly string[], key: string): string[] => {
  const values = lines.filter((l) => l.startsWith(`${key}=`)).map((l) => l.slice(key.length + 1).trim());
  return values.slice(values.lastIndexOf('') + 1);
};

/** The staging unit's program, started as its unit says, over a fixture box with the stand-ins. The unit's own runtime directory is the
 *  case's to look into: the system manager, which removes it at the stop, is `clear`. */
async function stagingProgram(knobs: TwgKnobs = {}, start: Partial<TwgStagingStart> = {}) {
  const tree = await releaseTree();
  const { dir, root, runtime, standin, tools, tell, jsonl, events } = programBox(knobs, start);
  const written = unitLines(readFileSync(STAGING_UNIT_FILE, 'utf8'));
  // The unit's own runtime directory, by the name the unit gives it.
  const own = unitValues(written, 'RuntimeDirectory').at(-1) ?? '';
  const lines = written.map((l) => (own === '' ? l : l.replaceAll(`%t/${own}`, runtime)))
    .map((l) => l.replaceAll('@@TOOLS@@', tools).replaceAll('@@TREE@@', tree).replaceAll('@@ROOT@@', root).replaceAll('%t', dir));
  const all = (key: string): string[] => unitValues(lines, key);
  const [file, ...args] = all('ExecStart').at(-1)!.replace(/^[-+!:@]*/, '').split(/\s+/);
  const env: Record<string, string> = Object.fromEntries(all('Environment').flatMap((l) => l.split(/\s+/)).map((p) => p.replace(/^"|"$/g, '')).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
  // `strace` is found through PATH, so the stand-in is the one that runs.
  const child = spawn(file!, args, { env: { LANG: 'C.UTF-8', ...env, PATH: `${standin}:${env['PATH'] ?? '/usr/bin:/bin'}`, RUNTIME_DIRECTORY: runtime }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let [out, err] = ['', ''];
  child.stdout.on('data', (d) => { out += String(d); });
  child.stderr.on('data', (d) => { err += String(d); });
  let exit: { code: number | null; signal: NodeJS.Signals | null } | null = null;
  child.on('close', (code, signal) => { exit = { code, signal }; });
  /** Every process of the unit that still runs, as its cgroup would hold them: those whose command line or environment names this fixture's own folder,
   *  and never this process. Read afresh each time, never from a number noted earlier, which may be another process's by now. */
  const names = (pid: number, what: 'cmdline' | 'environ'): boolean => { try { return readFileSync(`/proc/${String(pid)}/${what}`, 'utf8').includes(dir); } catch { return false; } };
  const alive = (): number[] => readdirSync('/proc').filter((d) => /^[0-9]+$/.test(d)).map(Number).filter((pid) => pid !== process.pid && (names(pid, 'cmdline') || names(pid, 'environ')));
  const signalAll = (sig: NodeJS.Signals): void => { for (const pid of alive()) try { process.kill(pid, sig); } catch { /* it has gone */ } };
  closing.push(() => { signalAll('SIGKILL'); });
  const files = (d: string): string[] => (existsSync(d) ? readdirSync(d, { recursive: true }).map(String).sort() : []);
  return {
    runtime, tell, events, alive, unit: all,
    runs: (): TwgEvent[] => events().filter((e) => e.words !== undefined),
    traced: () => jsonl<{ args?: string[]; command?: string[] }>('strace.jsonl').filter((l) => l.command !== undefined),
    files: (): string[] => files(runtime),
    /** The step and the prompt the program shows the service. */
    state: (): { step: TwgStagingStep; prompt: TwgStagingPrompt | null } | null => {
      try { return JSON.parse(readFileSync(path.join(runtime, 'state.json'), 'utf8')) as { step: TwgStagingStep; prompt: TwgStagingPrompt | null }; } catch { return null; }
    },
    approve: (): void => writeFileSync(path.join(standin, 'approved'), ''),
    /** Waits until the program has ended: its exit, and its report where it left one. */
    ended: async (ms = 120_000) => {
      await until(() => exit !== null, `the staging program's end (${err.slice(-400)})`, ms);
      let report: Partial<TwgStagingReport> | null = null;
      try { report = JSON.parse(out) as Partial<TwgStagingReport>; } catch { /* it left none */ }
      return { ...exit!, report, out, err };
    },
    /** The system manager's stop: SIGTERM to what the unit's KillMode names. */
    stop: (): void => { if (['mixed', 'process'].includes(all('KillMode').at(-1) ?? 'control-group')) child.kill('SIGTERM'); else signalAll('SIGTERM'); },
    kill: (): void => signalAll('SIGKILL'),
    clear: (): void => rmSync(runtime, { recursive: true, force: true }),
  };
}

// ── What is true today, and stays true ─────────────────────────────────────────────────────────────────────────────────

describe('the server, whatever the staging run adds', () => {
  it('a pass in its own store opens the sign-in door and a failed record does not, a restart included', async () => {
    const s = await stagingServer();
    expect(await s.signIn()).toMatchObject({ status: 409, error: 'twg-staging-unpassed' });
    const pass = s.pass() as object;
    expect((await s.signIn()).error, 'past the staging check').not.toBe('twg-staging-unpassed');
    await s.restart();
    expect((await s.signIn()).error).not.toBe('twg-staging-unpassed');
    s.records.write('staging', { ...pass, verdict: 'failed' });
    expect((await s.signIn()).error).toBe('twg-staging-unpassed');
    expect(s.heard()).toContain('"verdict\\":\\"failed');
  }, 60_000);

  it('Live names each thing that stands against it, and a pass and a contract that count take theirs away', async () => {
    const s = await stagingServer({ contract: false });
    // Whether a missing pass also says that the network is not measured is left open: the spec names that cause for a pass alone.
    const causes = async (): Promise<string[]> => (await s.causes()).filter((c) => String(c) !== 'twg-network-unmeasured');
    expect(await causes()).toEqual(['twg-binary-unplaced', 'twg-contract-unmeasured', 'twg-policy-unmeasured', 'twg-staging-unpassed']);
    expect(await s.live()).toMatchObject({ status: 409 });
    await s.place();
    s.records.write('contract', s.contract);
    expect(await causes()).toEqual(['twg-policy-unmeasured', 'twg-staging-unpassed']);
    s.pass();
    expect(await s.causes()).not.toContain('twg-staging-unpassed');
  }, 60_000);

  it('no staging door answers a caller without a console session, and the box is not asked', async () => {
    const s = await stagingServer();
    for (const [method, url] of [['POST', '/api/kit/twg/staging'], ['GET', '/api/kit/twg/staging'], ['POST', '/api/kit/twg/staging/cancel']] as const) {
      expect((await s.send(method, url, method === 'POST' ? START : undefined, { 'x-ccrc-mail-token': ID_GATE_TOKEN })).status, `${method} ${url}`).toBe(401);
    }
    expect(s.box.asked).toEqual([]);
  }, 60_000);

  it('the scripted box takes a frame signed by this server\'s key with the value it gave, once, and no other', async () => {
    const s = await stagingServer();
    const key = createPrivateKey(readFileSync(approvalKeyPath(s.ccrc), 'utf8'));
    const mine = createHash('sha256').update(createPublicKey(key as unknown as Parameters<typeof createPublicKey>[0]).export({ type: 'spki', format: 'der' })).digest('hex');
    const ask = (change: (f: TwgStagingSigned) => TwgStagingSigned = (f) => f, domain = TWG_STAGING_DOMAIN) => {
      const v = s.box.answer({ act: 'value' }) as { reply: { value: string; expiresAt: number }; handle: string };
      const signed = JSON.stringify(change({ act: 'start', key: mine, jobId: 'a'.repeat(32), value: v.reply.value, expiresAt: v.reply.expiresAt, manifest: TWG_MANIFEST.id, start: START }));
      const req = { act: 'send' as const, handle: v.handle, signed, signature: sign(null, Buffer.from(`${domain}\n${signed}`), key).toString('base64') };
      return { req, first: s.box.answer(req) };
    };
    expect(ask((f) => ({ ...f, value: 'another' })).first).toMatchObject({ reply: { refusal: 'twg-frame-refused' } });
    expect(ask(undefined, 'ccrc/another/v1').first).toMatchObject({ reply: { refusal: 'twg-frame-refused' } });
    expect(ask((f) => ({ ...f, key: 'b'.repeat(64) })).first, 'naming another key').toMatchObject({ reply: { refusal: 'twg-box-key-mismatch' } });
    expect(s.box.job).toBeNull();
    const good = ask();
    expect(good.first).toMatchObject({ reply: { refusal: null, known: true, step: 'sign-in', prompt: { code: CODE } } });
    expect(s.box.answer(good.req), 'the same connection again').toEqual({ reason: 'transport' });
    expect(s.box.acts()).toEqual(['start']);
  }, 60_000);

  it('the stand-in CLI renews a due token once for each refresh token and ends a grant at logout, and the stand-in strace names its hosts in any spelling', async () => {
    const box = programBox({ unnamed: ['quiet.example.invalid'], reach: [{ when: 'jira project list', host: 'quiet.example.invalid' }] });
    const slot = path.join(box.dir, 'slot');
    const env = { PATH: '/usr/bin:/bin', TWG_CONFIG_DIR: slot };
    const file = path.join(slot, 'auth.conf');
    const twg = (args: string[], options: string[] | null = null) => new Promise<number>((done) => {
      const [f, a] = options === null ? [box.binary, args] : [path.join(box.standin, 'strace'), [...options, box.binary, ...args]];
      spawn(f, a, { env, stdio: 'ignore' }).on('close', (code) => { done(code ?? -1); });
    });
    const token = () => (JSON.parse(readFileSync(file, 'utf8')) as { access_token: string }).access_token;
    const put = (n: number, expires: string): void => { mkdirSync(slot, { recursive: true }); writeFileSync(file, JSON.stringify({ access_token: `fixture-access-${String(n)}`, refresh_token: `fixture-refresh-${String(n)}`, expires_at: expires })); };
    expect(await twg(['auth', 'refresh']), 'nobody signed in').toBe(77);
    writeFileSync(path.join(box.standin, 'grant.json'), '{"n":1,"live":true}');
    put(1, '2999-01-01T00:00:00Z');
    expect([await twg(['auth', 'refresh']), token()], 'not due').toEqual([0, 'fixture-access-1']);
    put(1, '2001-01-01T00:00:00Z');
    expect([await twg(['auth', 'refresh']), token()], 'due').toEqual([0, 'fixture-access-2']);
    put(1, '2001-01-01T00:00:00Z');
    expect(await twg(['auth', 'refresh']), 'a refresh token that was used').toBe(77);
    put(2, '2001-01-01T00:00:00Z');
    expect([await twg(['jira', 'project', 'list', '-o', 'json']), token()], 'a read renews too').toEqual([0, 'fixture-access-3']);

    // Its options come as the live code writes them, one word each.
    const page = async (inputs: Record<string, string>) => JSON.parse((await promisify(execFile)(box.binary, twgArgvOf({ kind: 'op', op: 'jira.project.list', inputs }), { env })).stdout) as { ok: boolean; nextCursor?: string };
    const first = await page({ limit: '1' });
    expect(first).toMatchObject({ ok: true, nextCursor: expect.any(String) as string });
    expect(await page({ limit: '1', cursor: first.nextCursor! }), 'the last page').not.toHaveProperty('nextCursor');
    const strays = (): string[] => box.events().flatMap((e) => (e.wrote === undefined || e.wrote.startsWith(slot) ? [] : [e.wrote]));
    expect(strays()).toEqual([]);
    box.tell({ outside: 'jira project get' });
    expect(await twg(['jira', 'project', 'get', START.project])).toBe(0);
    expect(strays().filter((f) => existsSync(f)), 'a file outside its slot').toHaveLength(1);
    // The limited run's grant: a write is refused by its command, and no word of an argument makes one of a read, or a read of one.
    box.tell({ readOnly: true });
    const op = (name: TwgOpName, inputs: Record<string, string>): Promise<number> => twg(twgArgvOf({ kind: 'op', op: name, inputs }));
    expect(await op('jira.workitem.comment.add', { key: 'PROJA-1', body: 'see the list here' }), 'a write whose text names a read').toBe(1);
    expect(await op('jira.workitem.transition', { key: 'PROJA-1', to: 'To do' }), 'a write whose path begins a read\'s').toBe(1);
    expect(await op('jira.workitem.transitions', { key: 'PROJA-1' }), 'that read').toBe(0);
    expect(await op('jira.workitem.search', { jql: 'text ~ "to add or create "' }), 'a read whose text names a write').toBe(0);
    const optioned: number[] = [];
    for (const path of ['-ojson jira workitem transition', '--output=json jira workitem transition', 'jira workitem -ojson transition', '-ojson jira workitem transition list']) optioned.push(await twg([...path.split(' '), 'PROJA-1']));
    expect(optioned, 'a one-word option before the path or in it: three writes, then a read').toEqual([1, 1, 1, 0]);
    // What is missing or hidden is the item a command names, not one its text speaks of.
    box.tell({});
    const said: number[] = [];
    for (const body of ['first get PROJA-12345 again', 'see PROJB-7']) said.push(await op('jira.workitem.comment.add', { key: 'PROJA-1', body }));
    expect(said, 'a write whose text names an item that is missing, then the hidden one').toEqual([0, 0]);
    const named: number[] = [await op('jira.workitem.comment.add', { key: START.hidden, body: 'one' })];
    for (const key of [START.hidden, 'PROJA-12345']) for (const name of ['jira.workitem.get', 'jira.workitem.comments', 'jira.workitem.transitions'] as const) named.push(await op(name, { key }));
    expect(named, 'each command that names one').toEqual([1, 1, 1, 1, 1, 1, 1]);
    box.tell({ unnamed: ['quiet.example.invalid'], reach: [{ when: 'jira project list', host: 'quiet.example.invalid' }] });

    // It runs from a copy in a slot, where the live sign-in keeps its binary, and a sign-in leaves one profile.
    const copy = path.join(box.runtime, 'first', 'bin', '1', 'twg');
    mkdirSync(path.dirname(copy), { recursive: true });
    writeFileSync(copy, TWG);
    chmodSync(copy, 0o700);
    const fresh = path.join(box.runtime, 'first', 'config');
    expect(await new Promise<number>((done) => {
      const child = spawn(copy, ['login'], { env: { PATH: env.PATH, TWG_CONFIG_DIR: fresh }, stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('close', (code) => { done(code ?? -1); });
      child.stdin.write('n\n');
    }), 'a sign-in from a copy').toBe(0);
    expect(box.events().at(-1)!.wrote).toBe(path.join(fresh, 'auth.conf'));
    expect((JSON.parse(readFileSync(path.join(fresh, 'auth-profiles.json'), 'utf8')) as { profiles: unknown[] }).profiles, 'the invented entry').toHaveLength(1);
    writeFileSync(path.join(box.standin, 'grant.json'), '{"n":3,"live":true}');

    const trace = path.join(box.dir, 'trace');
    // A child's lines are there with -f alone; `net`, a set of all but a name, and a long option with its value apart are read too.
    const shell = ['/bin/sh', '-c', '"$0" jira project list; "$0" jira project get PROJA', box.binary];
    for (const [options, reached] of [
      [[], false], [['-f'], true], [['-f', '-e', 'trace=%net'], true], [['-f', '-e', 'trace=!futex'], true], [['-f', '-e', 'trace=!%net'], false], [['--follow-forks', '--signal', 'none', '--trace', '%network'], true],
    ] as const) {
      expect(await new Promise<number>((done) => { spawn(path.join(box.standin, 'strace'), [...options, '-o', trace, ...shell], { env, stdio: 'ignore' }).on('close', (code) => { done(code ?? -1); }); }), options.join(' ')).toBe(0);
      expect(/htons\(443\)/.test(readFileSync(trace, 'utf8')), `a child's connection with ${options.join(' ')}`).toBe(reached);
    }
    for (const [options, plain, whole] of [
      [['-f', '-o', trace], true, false], [[`--output=${trace}`, '--follow-forks', '-s', '512', '-e', 'trace=%network'], true, true], [[`-fo${trace}`, '-tt', '-xx', '-yy', '-s512'], false, true],
    ] as const) {
      expect(await twg(['jira', 'project', 'list'], [...options]), options.join(' ')).toBe(0);
      const text = readFileSync(trace, 'utf8');
      expect(text, options.join(' ')).toMatch(/connect\(10[^\n]*htons\(443\)/);
      expect(text).toMatch(/\+\+\+ exited with 0 \+\+\+\n$/);
      expect([text.includes('atlassian'), !text.includes('"...')], 'the name in plain text, and every string whole').toEqual([plain, whole]);
      expect(text).not.toContain('quiet');
    }
    expect([await twg(['logout']), existsSync(file)]).toEqual([0, false]);
    put(3, '2001-01-01T00:00:00Z');
    expect(await twg(['auth', 'refresh']), 'after the logout').toBe(77);
  }, 60_000);

  it('the server\'s twg code compiled as a release holds the stand-in\'s hash as its pin, and loads its sign-in', async () => {
    const tree = await releaseTree();
    const at = (f: string): string => JSON.stringify(`file://${path.join(tree, 'server', 'dist', f)}`);
    const code = `const m = await import(${at('shared/twgManifest.js')}); const s = await import(${at('server/src/kit/twgSession.js')}); process.stdout.write(m.TWG_MANIFEST.release.sha256 + ' ' + typeof s.makeTwgSignIn)`;
    const ran = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code]);
    expect(ran.stdout).toBe(`${createHash('sha256').update(TWG).digest('hex')} function`);

    // The unit that starts it is read as the system manager reads it: an empty value drops those before it, and a backslash joins the next line.
    const unit = unitLines('[Service]\nExecStart=/bin/a\nExecStart=\nExecStart=/bin/b one \\\n# a comment\n  two\nSlice=x.slice\nSlice=\nDescription=two \\\\\nType=exec\n');
    expect(unitValues(unit, 'ExecStart').map((v) => v.split(/\s+/)), 'the unit reader').toEqual([['/bin/b', 'one', 'two']]);
    expect(unitValues(unit, 'Type'), 'the line after an escaped backslash').toEqual(['exec']);
    expect(unitValues(unit, 'Slice'), 'the unit reader, a value taken back').toEqual([]);
  }, 120_000);
});
