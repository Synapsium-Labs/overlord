// Kit wave 23 PR B, slice `twg-staging` (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 5 and 11; plan
// docs/superpowers/plans/2026-12-23-kit-twg-test-box.md, slice 4): the test box's half. This file lands before the slice's own tests,
// with every import they need, the box they run against, and cases of what the box does today, all of which stay true once the slice
// lands. Fixture directories, a stand-in system manager and firewall, and keys made here: nothing runs `nft`, `systemctl` or `strace`,
// reaches a network beyond this process's own loopback, or signs with a real key.
//
// THE NAMES the slice's parts share are declared here and in server/test/twg-staging.test.ts, alike where both use one. The slice's
// implementation takes them as they are: the types into `shared/twgStaging.ts`, the two box paths into `boxFiles.ts#BoxPaths`.
import { createHash, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { TWG_MANIFEST, type TwgOpName } from '../../shared/twgManifest.js';
import { modelsEnv } from '../src/modelsop.js';
import type { RunningAgent } from '../src/server.js';
import { boundedExec } from '../src/testbox/exec.js';
import { BOX_PATHS } from '../src/testbox/boxFiles.js';
import type { TestboxConfig } from '../src/testbox/config.js';
import { drainerOf } from '../src/testbox/drainer.js';
import { serviceFor, startTestboxServer, type RunningTestbox, type ServiceSeams } from '../src/testbox/main.js';
import type { TestboxService } from '../src/testbox/service.js';
import { checkUnit, UNIT_NAME, type SystemManager, type UnitEnd } from '../src/testbox/systemd.js';
import { terminalModuleOf, terminalNoteOf } from '../src/testbox/terminalModule.js';
import { toolSyncOf } from '../src/testbox/toolsync.js';
import { checkedTwgOf } from '../src/testbox/twgCapture.js';
import { boot, makeFixture, TestClient } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

// The pin is this file's own: the box checks the CLI's bytes against it, and no test holds the vendor's.
const PIN = vi.hoisted(() => ({ bytes: '#!/bin/sh\nexit 97\n' }));
vi.mock('../../shared/twgManifest.js', async (original) => {
  const real = await original<typeof import('../../shared/twgManifest.js')>();
  const { createHash: hash } = await import('node:crypto');
  const release = { ...real.TWG_RELEASE, sha256: hash('sha256').update(PIN.bytes).digest('hex') };
  return { ...real, TWG_RELEASE: release, TWG_MANIFEST: { ...real.TWG_MANIFEST, release } };
});

// ── The names ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type TwgStagingRun = 'full' | 'limited';
interface TwgStagingStart { run: TwgStagingRun; site: string; project: string; space: string; hidden: string }
type TwgStagingStep = 'starting' | 'sign-in' | 'reads' | 'writes' | 'refresh' | 'sign-out' | 'ended';
type TwgStagingEnd = 'reported' | 'failed' | 'cancelled' | 'timed-out' | 'box-restarted' | 'report-refused';
type TwgStagingAct = 'start' | 'ask' | 'cancel';
/** What is signed: the sender serialises it once and that text travels, so neither side encodes it again. `key` names the key that signs,
 *  as the SHA-256 of its public half (SPKI, DER) in hex: a box holding another one says so, and a bad signature of its own is refused. */
interface TwgStagingSigned { act: TwgStagingAct; key: string; jobId: string; value: string; expiresAt: number; manifest: string; start: TwgStagingStart | null }
/** The signature covers this tag, one LF, then the text. */
const TWG_STAGING_DOMAIN = 'ccrc/twg-staging-frame/v1';
interface TwgStagingFrame { t: 'twg.staging'; signed: string; signature: string }
interface TwgValue { t: 'twg.value'; value: string; expiresAt: number }
interface TwgStagingPrompt { url: string; code: string; expiresAt: number }
/** `known` false: this box does not know the job. `prompt` is answered to the start alone, once. */
interface TwgStagingState {
  t: 'twg.state'; jobId: string; refusal: string | null; known: boolean; step: TwgStagingStep | null;
  prompt: TwgStagingPrompt | null; end: TwgStagingEnd | null; report: TwgStagingReport | null;
}
type TwgRefreshSeen = { kind: 'changed' } | { kind: 'error'; code: string | null; exit: number } | { kind: 'unmeasured' };
/** What the unit leaves. The service adds the job, the firewall's count and whether the files are gone. */
interface TwgStagingUnitReport {
  v: 1; manifest: string; sha256: string; runDigest: string;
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
}
interface TwgStagingReport extends TwgStagingUnitReport { jobId: string; dropped: number | null; removed: boolean }

/** The box's own paths, with the two the slice adds: the staging unit's runtime directory, and the server's public key. */
const boxPaths = BOX_PATHS as typeof BOX_PATHS & { twgStagingDir?: string; serverKeyFile?: string };
/** The files between the unit and the service. `state` is in the unit's runtime directory, which the system manager removes when the
 *  unit stops. `report` is the unit's standard output and `dropped` the root helper's two counts, both under `<root>/out/twg-staging`,
 *  beside every other unit's. `input` is under `<root>/specs`: the start's five values, one `key<TAB>value` line each. */
const TWG_STAGING_FILES = { state: 'state.json', report: 'stdout', dropped: 'dropped', input: 'twg-staging', out: 'twg-staging' } as const;
const STAGING_UNIT = 'ccrc-testbox-twg-staging.service';
/** The agent's operation, and its two requests on one box connection: the first opens it and answers its handle. */
const TESTBOX_TWG_OP = 'testbox-twg';
type TestboxTwgReq = { act: 'value' } | { act: 'send'; handle: string; signed: string; signature: string };

// ── The box ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const T0 = Date.parse('2026-12-23T12:00:00Z');
const RELEASE = 'v1.2.3';
const BOX_TOKEN = 'fixture-box-token';
const START: TwgStagingStart = { run: 'full', site: 'project-a.atlassian.net', project: 'PROJA', space: '4242424242', hidden: 'PROJB-7' };
const PROMPT: TwgStagingPrompt = { url: 'https://auth.atlassian.com/oauth/activate?user_code=WXYZ-2345', code: 'WXYZ-2345', expiresAt: T0 + 300_000 };
const jobOf = (n: number): string => String(n).padStart(32, '0');
const keyPair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, line: `${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}\n` };
};
const sha256 = (b: string | Buffer): string => createHash('sha256').update(b).digest('hex');
/** The name a frame gives the key that signs it. */
const keyName = (key: KeyObject): string => sha256(createPublicKey(key as unknown as Parameters<typeof createPublicKey>[0]).export({ type: 'spki', format: 'der' }));
/** One write with a mode of its own, whatever the umask. */
const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); chmodSync(file, mode); };

const closing: (() => unknown)[] = [];
afterEach(async () => {
  try {
    for (const c of closing.splice(0).reverse()) await c();
  } finally {
    vi.unstubAllEnvs();
  }
});

/** A promise the case opens, and that the case's end opens in any event. */
const gate = (): { shut: Promise<void>; open: () => void } => {
  let open = (): void => undefined;
  const shut = new Promise<void>((r) => { open = r; });
  closing.push(open);
  return { shut, open };
};

/** What a run that met every requirement leaves on the unit's standard output. */
const unitReport = (over: Partial<TwgStagingUnitReport> = {}): TwgStagingUnitReport => ({
  v: 1, manifest: TWG_MANIFEST.id, sha256: TWG_MANIFEST.release.sha256, runDigest: 'd'.repeat(64),
  signIn: { completed: true, sites: 1, scopes: 4, processLeft: false },
  slot: [{ file: 'auth_<profile>.conf', mode: '600', keys: ['access_token', 'expires_at', 'refresh_token'] }],
  calls: (Object.keys(TWG_MANIFEST.ops) as TwgOpName[]).map((op) => ({ op, fits: true, exit: 0, code: null, bytes: 40 })),
  cursors: (Object.keys(TWG_MANIFEST.ops) as TwgOpName[]).filter((op) => TWG_MANIFEST.ops[op].inputs.some((i) => i.name === 'cursor')).map((op) => ({ op, seen: 1, fitting: 1 })),
  errors: { missing: { exit: 1, code: 'NOT_FOUND' }, hidden: { exit: 1, code: 'FORBIDDEN' } },
  refresh: {
    signedOut: { kind: 'error', code: 'AUTH_INVALID', exit: 77 }, byCommand: { kind: 'changed' }, copy: { kind: 'changed' }, first: { kind: 'error', code: 'AUTH_INVALID', exit: 77 },
    copyAfterLogout: { kind: 'error', code: 'AUTH_REQUIRED', exit: 77 }, firstAfterLogout: { kind: 'error', code: 'AUTH_INVALID', exit: 77 },
  },
  skills: { files: 3 }, logout: [{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }],
  trace: { state: 'complete', hosts: ['<site>', 'api.atlassian.com', 'auth.atlassian.com', 'teamwork-graph.atlassian.com'], unnamed: 0, outside: 0 },
  ...over,
});

interface BoxOptions {
  /** The text of the server's public key file; null: the file is not there. */
  key?: string | null;
  /** The system manager's word on whether it has a unit. */
  loaded?: (unit: string) => boolean | null | Promise<boolean | null>;
  /** The staging unit runs already when the service starts. */
  found?: boolean;
  lines?: Record<string, string>;
  seams?: Omit<ServiceSeams, 'sys' | 'box'>;
}

/** A box: the real service as the entry point composes it, on a loopback port, over a fixture root and a stand-in system manager. The
 *  staging unit is the case's to play: `unit.say` writes its step and prompt, `unit.leave` its report, `unit.end` stops it, and what the
 *  system manager and the root helper do at a stop is done then. Nothing here clears what an earlier run left in `out`: the service does,
 *  before it starts the unit. Every other unit ends at once, unless the case holds it. The service's HOME, which its `git` and its probes
 *  take from this process, is a folder of the box's own until the case ends. */
async function stagingBox(o: BoxOptions = {}) {
  const dir = mkTmp('ccrc-twg-staging-box-');
  const home = path.join(dir, 'home');
  mkdirSync(home);
  vi.stubEnv('HOME', home);
  const root = path.join(dir, 'box');
  const tree = path.join(dir, 'tree');
  const runtime = path.join(dir, 'run', 'twg-staging');
  const keyFile = path.join(dir, 'etc', 'server-key.pub');
  const drainRequest = path.join(dir, 'run', 'drain', 'request');
  const out = path.join(root, 'out', TWG_STAGING_FILES.out);
  const tools = path.join(dir, 'tools');
  for (const d of [out, path.join(root, 'specs'), path.join(dir, 'repos'), path.dirname(drainRequest), path.join(dir, 'run', 'svc'), path.join(tools, 'sets', 's.one')]) mkdirSync(d, { recursive: true });
  put(path.join(tools, 'sets', 's.one', 'versions'), 'node\t22.99.1\nnpm\t10.9.0\ntmux\t3.4\ngit\t2.43.0\npython3\t3.12.3\nchrome\t131.0.6778.85\n');
  symlinkSync(path.join('sets', 's.one'), path.join(tools, 'current'));
  put(path.join(dir, 'repos', 'project-a.json'), `${JSON.stringify({
    name: 'project-a', fetchUrl: 'https://testbox.invalid/project-a.git', mirrorPath: path.join(dir, 'mirrors', 'project-a.git'),
    packages: [{ name: 'server', installInputs: ['server/package.json'], commands: ['./node_modules/.bin/vitest'] }], buildOutputs: [], systemTools: [],
  })}\n`);

  // The release tree the service runs from, with a terminal module that stands, and the checked CLI.
  put(path.join(tree, 'build.json'), `${JSON.stringify({ version: RELEASE })}\n`);
  const placeModule = (over: Partial<{ bytes: string; release: string; node: string; sha256: string }> = {}): void => {
    const bytes = over.bytes ?? 'a compiled module';
    put(terminalModuleOf(tree), bytes);
    // The Node version of the box's own tool set above, which is the one its installs run under.
    put(terminalNoteOf(tree), `${JSON.stringify({ release: over.release ?? RELEASE, node: over.node ?? '22.99.1', sha256: over.sha256 ?? sha256(bytes) })}\n`);
  };
  placeModule();
  put(checkedTwgOf(root, TWG_MANIFEST.id), PIN.bytes, 0o555);

  const keys = keyPair();
  const placeKey = (line: string | null): void => { if (line === null) rmSync(keyFile, { force: true }); else put(keyFile, line); };
  placeKey(o.key === undefined ? keys.line : o.key);

  const clock = { now: T0 };
  const units = { started: [] as string[], stopped: [] as string[], asked: [] as string[] };
  const holds = new Map<string, { promise: Promise<void>; release: () => void }>();
  /** Holds every start of `unit` until the answer is called. */
  const hold = (unit: string): (() => void) => {
    let release = (): void => undefined;
    const promise = new Promise<void>((r) => { release = r; });
    holds.set(unit, { promise, release });
    closing.push(release);
    return () => { holds.delete(unit); release(); };
  };

  let ending: ((e: UnitEnd) => void) | null = null;
  let live = o.found === true;
  const counts: { before: number | null; after: number | null } = { before: 5, after: 5 };
  const unit = {
    running: (): boolean => live,
    runtime, out,
    /** The start's values, as the service left them for the unit. */
    input: (): string => readFileSync(path.join(root, 'specs', TWG_STAGING_FILES.input), 'utf8'),
    say: (step: TwgStagingStep, prompt: TwgStagingPrompt | null = null): void => put(path.join(runtime, TWG_STAGING_FILES.state), `${JSON.stringify({ step, prompt })}\n`, 0o600),
    leave: (report: unknown): void => put(path.join(out, TWG_STAGING_FILES.report), typeof report === 'string' ? report : `${JSON.stringify(report)}\n`),
    counts,
    /** True: the stop leaves the runtime directory behind. */
    keeps: false,
    /** What a stop asked for does; the case may replace it. */
    onStop: (): void => unit.end(0, 'success'),
    end: (exit = 0, result = exit === 0 ? 'success' : 'exit-code'): void => {
      if (!live) return;
      live = false;
      if (!unit.keeps) rmSync(runtime, { recursive: true, force: true });
      put(path.join(out, TWG_STAGING_FILES.dropped), (['before', 'after'] as const).flatMap((k) => (counts[k] === null ? [] : [`${k}\t${String(counts[k])}\n`])).join(''));
      const done = ending;
      ending = null;
      done?.({ exit, result });
    },
  };
  if (live) { mkdirSync(runtime, { recursive: true }); unit.say('reads'); }

  /** The service's process: one that was replaced hears of no unit's end, as a process that is gone does not. */
  let generation = 0;
  const sysOf = (mine: number): SystemManager => {
    const heard = <T,>(v: T): Promise<T> => (mine === generation ? Promise.resolve(v) : new Promise<T>(() => undefined));
    return {
      async run(name) {
        units.started.push(checkUnit(name));
        if (name === STAGING_UNIT) {
          live = true;
          mkdirSync(runtime, { recursive: true });
          return heard(await new Promise<UnitEnd>((r) => { ending = r; }));
        }
        await holds.get(name)?.promise;
        return heard({ exit: 0, result: 'success' });
      },
      async stop(name) { units.stopped.push(checkUnit(name)); if (name === STAGING_UNIT) unit.onStop(); return heard(undefined); },
      async active(name) { return heard(checkUnit(name) === STAGING_UNIT && live); },
      async loaded(name) { units.asked.push(checkUnit(name)); return heard(o.loaded === undefined ? true : await o.loaded(name)); },
    };
  };
  const cfg = {
    runs: 1, sessionRuns: 1, workers: 1, runTmpdir: '/tmp', root, repos: path.join(dir, 'repos'), fetchEveryMs: 60_000, retentionMs: 3_600_000,
    registryKeepMs: 86_400_000, reportMaxBytes: 1024, toolsDir: tools, envForward: [], runUserPrefix: 'ccrc-tb-', logTail: 5, serviceUser: 'ccrc-tb-svc',
    listen: { host: '127.0.0.1', port: 0 }, tokenFile: path.join(dir, 'no-token'), unitMaxMs: 60_000,
    lines: new Map(Object.entries({
      CCRC_TESTBOX_REGISTRY_PROXY: '127.0.0.1:4873', CCRC_TESTBOX_REGISTRY_UPSTREAM: 'https://registry.example.invalid/',
      CCRC_TESTBOX_PRISTINE_RETRY: '2m 10m', CCRC_TESTBOX_OS_MIRROR: '', CCRC_TESTBOX_PRISTINE_KEEP: '7d', ...o.lines,
    }).map(([key, value]) => [key, { key, def: '', value, from: 'file' }])),
  } as unknown as TestboxConfig;

  const exits: number[] = [];
  let service: TestboxService;
  let server: RunningTestbox;
  /** Starts the service, as the box does after every restart. */
  const up = async (): Promise<void> => {
    generation += 1;
    const box = { runtimeDir: path.join(dir, 'run', 'svc'), drainRequest, now: () => clock.now, twgStagingDir: runtime, serverKeyFile: keyFile };
    service = serviceFor(cfg, tree, (c) => { exits.push(c); }, { ...o.seams, sys: sysOf(generation), box } as ServiceSeams);
    drainerOf(service)?.poll();
    await service.start();
    toolSyncOf(service)?.resume();
    server = await startTestboxServer({ host: '127.0.0.1', port: 0, token: BOX_TOKEN, service });
  };
  await up();
  closing.push(async () => { unit.end(143, 'signal'); await server.close(); });
  return {
    dir, root, tree, clock, units, unit, keys, hold, placeKey, placeModule, exits,
    get service() { return service; },
    get port() { return server.port; },
    /** The service stops, and with it the unit bound to it, then starts again. */
    restart: async (): Promise<void> => { generation += 1; await server.close(); unit.end(143, 'signal'); await up(); },
    /** Root asks for a drain until `ms` from now; null withdraws it. The answer is the drain's own word. */
    drain: (ms: number | null): string => {
      if (ms === null) rmSync(drainRequest, { force: true });
      else put(drainRequest, `act\tact-a\ndeadline\t${String(Math.floor((clock.now + ms) / 1000))}\n`);
      drainerOf(service)?.poll();
      const answer = path.join(dir, 'run', 'svc', 'drain');
      return existsSync(answer) ? /^state\t(.*)$/m.exec(readFileSync(answer, 'utf8'))?.[1] ?? '' : '';
    },
  };
}
type Box = Awaited<ReturnType<typeof stagingBox>>;

/** One connection to a box after its hello: the frames it sent, and the code it closed with. */
async function dial(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  closing.push(() => ws.terminate());
  const frames: Record<string, unknown>[] = [];
  let closed: number | null = null;
  ws.on('message', (raw) => { frames.push(JSON.parse(String(raw)) as Record<string, unknown>); });
  ws.on('close', (code) => { closed = code; });
  ws.on('error', () => { /* the close says it */ });
  await new Promise<void>((r) => { ws.once('open', () => r()); ws.once('close', () => r()); });
  const conn = {
    frames,
    closed: (): number | null => closed,
    send: (f: unknown): void => { ws.send(JSON.stringify(f)); },
    close: (): void => ws.close(),
    /** The first frame of `t` not taken yet, or `closed` once the box has closed without one. */
    next: async <T,>(t: string, ms = 20_000): Promise<T | 'closed'> => {
      const until = Date.now() + ms;
      for (;;) {
        const i = frames.findIndex((f) => f['t'] === t);
        if (i >= 0) return frames.splice(i, 1)[0] as T;
        if (closed !== null) return 'closed';
        if (Date.now() > until) throw new Error(`no ${t} frame in ${String(ms)} ms`);
        await new Promise((r) => setTimeout(r, 10));
      }
    },
  };
  conn.send({ t: 'hello', token: BOX_TOKEN });
  expect(await conn.next('status'), 'the box takes the hello').not.toBe('closed');
  return conn;
}

/** A staging frame as the server makes one. */
function signedFrame(key: KeyObject, s: TwgStagingSigned, domain = TWG_STAGING_DOMAIN): TwgStagingFrame {
  const signed = JSON.stringify(s);
  return { t: 'twg.staging', signed, signature: sign(null, Buffer.from(`${domain}\n${signed}`, 'utf8'), key).toString('base64') };
}

interface AskOptions { start?: TwgStagingStart; manifest?: string; key?: KeyObject; change?: (f: TwgStagingFrame, value: TwgValue) => unknown; wait?: () => void }
/** One signed act on a connection of its own: the box's value, the frame, and what the box answers it with. */
async function act(box: Box, what: TwgStagingAct, jobId: string, o: AskOptions = {}): Promise<TwgStagingState | 'closed'> {
  const conn = await dial(box.port);
  conn.send({ t: 'twg.value-ask' });
  const value = await conn.next<TwgValue>('twg.value');
  if (value === 'closed') return value;
  o.wait?.();
  const key = o.key ?? box.keys.privateKey;
  const frame = signedFrame(key, {
    act: what, key: keyName(key), jobId, value: value.value, expiresAt: value.expiresAt, manifest: o.manifest ?? TWG_MANIFEST.id, start: what === 'start' ? o.start ?? START : null,
  });
  conn.send(o.change === undefined ? frame : o.change(frame, value));
  const state = await conn.next<TwgStagingState>('twg.state');
  conn.close();
  return state;
}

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

/** A run that has started: the unit runs, it has shown its prompt, and the start is answered. */
async function started(box: Box, jobId = jobOf(1), start: TwgStagingStart = START): Promise<TwgStagingState | 'closed'> {
  const answer = act(box, 'start', jobId, { start });
  const shown = until(() => box.unit.running(), 'the staging unit').then(() => box.unit.say('sign-in', PROMPT));
  const first = await Promise.race([answer, shown.then(() => null)]);
  return first ?? answer;
}

/** A box whose release has no staging: `box` behind a relay that closes on its frames, as a service closes on one it does not know. */
async function olderBox(box: Pick<Box, 'port'>): Promise<{ port: number }> {
  const relay = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  relay.on('connection', (ws) => {
    const up = new WebSocket(`ws://127.0.0.1:${String(box.port)}`);
    const early: string[] = [];
    closing.push(() => { up.terminate(); ws.terminate(); });
    up.on('open', () => { for (const m of early.splice(0)) up.send(m); });
    up.on('message', (m) => { ws.send(String(m)); });
    for (const [a, b] of [[up, ws], [ws, up]] as const) { a.on('close', () => { b.close(); }); a.on('error', () => { /* the close says it */ }); }
    ws.on('message', (m) => {
      const text = String(m);
      if ((JSON.parse(text) as { t: string }).t.startsWith('twg.')) ws.close(1008, 'not a frame this service takes');
      else if (up.readyState === WebSocket.OPEN) up.send(text);
      else early.push(text);
    });
  });
  await new Promise<void>((r) => { relay.once('listening', () => { r(); }); });
  closing.push(() => new Promise<void>((r) => { relay.close(() => { r(); }); }));
  return { port: (relay.address() as { port: number }).port };
}

/** The real fleet agent over a fixture home whose settings name `box`, and one request of its staging operation. The one command it finds on
 *  its own PATH is `systemctl`, here a stand-in that fails, and it is given no user bus: it measures no tool of this host. */
async function agentOf(box: Pick<Box, 'port'>, extra: Record<string, unknown> = {}) {
  const fixture = makeFixture();
  put(path.join(fixture.home, '.local', 'bin', 'ccrc'), '#!/bin/sh\nwhile IFS= read -r l; do printf \'%s\\n\' "$l"; done < "$HOME/knobs.out"\n', 0o755);
  put(path.join(fixture.home, '.ccrc', 'testbox.token'), `${BOX_TOKEN}\n`, 0o600);
  put(path.join(fixture.home, 'knobs.out'), [
    ['CCRC_TESTBOX_URL', '', `ws://127.0.0.1:${String(box.port)}`, 'file'], ['CCRC_TESTBOX_TOKEN_FILE', '', '~/.ccrc/testbox.token', 'file'],
    ['CCRC_TESTBOX_STATUS_DEADLINE', '3s', '20s', 'file'], ['CCRC_TESTBOX_POLL', '30s', '45s', 'file'],
  ].map((f) => `${f.join('\x1f')}\n`).join(''));
  const bin = path.join(fixture.home, 'agent-bin');
  put(path.join(bin, 'systemctl'), '#!/bin/sh\nexit 1\n', 0o755);
  const agent: RunningAgent = await boot(fixture, { testboxSeams: { agentPath: bin, userBus: {}, ...extra } });
  closing.push(() => agent.close());
  const client = new TestClient(agent.port);
  closing.push(() => client.ws.close());
  const ready = await client.hello() as { ops?: string[] };
  let id = 0;
  const request = async (op: string, body: object = {}): Promise<Record<string, unknown>> => {
    id += 1;
    const mine = id;
    client.send({ t: 'req', id: mine, op, ...body });
    return client.waitFor<Record<string, unknown>>((m) => (m as { t?: unknown }).t === 'res' && (m as { id?: unknown }).id === mine, 30_000);
  };
  return { ops: ready.ops ?? [], request, ask: (req: TestboxTwgReq) => request(TESTBOX_TWG_OP, req) };
}

// ── The installer, the firewall and the root helper ────────────────────────────────────────────────────────────────────

/** The stand-in for every system command the installer, the firewall's scripts and the root helper reach through `TB_SYS`: a resolver over
 *  `hosts`, a system manager that logs, and a firewall that holds sets and prints its table. A batch that names a set or a chain the
 *  table does not hold is refused whole. Commands that only move files are run. */
const SYSTEM = `
const fs = require('node:fs'); const cp = require('node:child_process'); const path = require('node:path');
const dir = process.env.FX; const [cmd, ...args] = process.argv.slice(2);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return d; } };
fs.appendFileSync(path.join(dir, 'calls'), [cmd, ...args].join(' ') + '\\n');
const fail = (why) => { process.stderr.write('stand-in: ' + why + '\\n'); process.exit(1); };
if (cmd === 'getent') {
  if (args[0] === 'passwd' || args[0] === 'group') process.exit(2);
  const host = args[args.length - 1]; const h = read('hosts.json', {})[host];
  if (!h) process.exit(2);
  const got = args[0] === 'ahostsv4' ? h.v4 : args[0] === 'ahostsv6' ? h.v6 : [...h.v4, ...h.v6];
  for (const a of got) process.stdout.write(args[0] === 'hosts' ? a + ' ' + host + '\\n' : a + '  STREAM ' + host + '\\n');
  process.exit(got.length ? 0 : 2);
}
if (cmd === 'systemctl') {
  if (args.includes('show')) process.stdout.write((read('cgroups.json', {})[args[args.length - 1]] || '') + '\\n');
  process.exit(0);
}
if (['mkdir', 'install', 'rm', 'mv', 'cat', 'ln', 'mktemp', 'chmod', 'touch', 'cp', 'stat', 'readlink'].includes(cmd)) {
  const words = cmd === 'install' ? args.filter((a, i) => !/^(-o|-g|--owner|--group)/.test(a) && !/^(-o|-g|--owner|--group)$/.test(args[i - 1] || '')) : args;
  process.exit(cp.spawnSync(cmd, words, { stdio: 'inherit' }).status ?? 1);
}
if (cmd !== 'nft') process.exit(0);
const file = path.join(dir, 'nft.json');
const table = read('nft.json', { sets: {}, text: '' });
const count = read('count.json', { packets: 0 }).packets;
const options = args.filter((a) => /^-/.test(a) && a !== '-');
const from = args.findIndex((a) => a === '-f' || a === '--file');
const glued = args.find((a) => /^(--file=|-f.)/.test(a));
let words = args.filter((a) => !/^-/.test(a)).join(' ');
if (from >= 0 || glued) {
  const at = glued ? glued.replace(/^(--file=|-f)/, '') : args[from + 1];
  words = fs.readFileSync(at === '-' || at === '/dev/stdin' ? 0 : at, 'utf8');
}
if (/^\\s*(-[a-z]+ )*list /.test(words)) {
  if (fs.existsSync(path.join(dir, 'unreadable'))) fail('the table cannot be listed');
  if (options.some((o) => o === '--json' || /^-[a-z]*j/.test(o))) {
    const nftables = [];
    for (const [name, elem] of Object.entries(table.sets)) nftables.push({ set: { family: 'inet', table: 'ccrc_testbox', name, elem } });
    for (const m of table.text.matchAll(/^\\s*counter ([a-z0-9_]+) \\{/gm)) nftables.push({ counter: { family: 'inet', table: 'ccrc_testbox', name: m[1], packets: count, bytes: count * 60 } });
    let chain = '';
    for (const l of table.text.split('\\n')) {
      const c = /^\\s*chain (\\w+)/.exec(l); if (c) chain = c[1];
      if (/\\bcounter\\b/.test(l) && /cgroupv2/.test(l)) nftables.push({ rule: { family: 'inet', table: 'ccrc_testbox', chain, expr: [{ match: { right: (/@\\w+_cg/.exec(l) || [''])[0] } }, { counter: { packets: count, bytes: count * 60 } }] } });
    }
    process.stdout.write(JSON.stringify({ nftables }) + '\\n'); process.exit(0);
  }
  const shown = table.text.split('\\n').map((l) => {
    const s = /^(\\s*)set (\\w+) \\{(.*)\\}\\s*$/.exec(l);
    if (s) return s[1] + 'set ' + s[2] + ' {\\n' + s[1] + '\\t' + s[3].trim() + (table.sets[s[2]].length ? '\\n' + s[1] + '\\telements = { ' + table.sets[s[2]].join(', ') + ' }' : '') + '\\n' + s[1] + '}';
    const named = /^(\\s*)counter (\\w+) \\{/.exec(l);
    if (named) return named[1] + 'counter ' + named[2] + ' {\\n' + named[1] + '\\tpackets ' + count + ' bytes ' + count * 60 + '\\n' + named[1] + '}';
    return /cgroupv2/.test(l) ? l.replace(/\\bcounter\\b(?! name)( packets \\d+ bytes \\d+)?/, 'counter packets ' + count + ' bytes ' + count * 60) : l;
  });
  process.stdout.write(shown.filter((l) => !/^\\s*(#|$)/.test(l)).join('\\n') + '\\n'); process.exit(0);
}
const plain = words.replace(/#.*$/gm, '');
if (/^\\s*table inet ccrc_testbox \\{/m.test(plain) && from >= 0) {
  for (const m of plain.matchAll(/^\\s*set (\\w+) \\{/gm)) table.sets[m[1]] = table.sets[m[1]] || [];
  table.text = plain; fs.writeFileSync(file, JSON.stringify(table)); process.exit(0);
}
for (const line of plain.split(/[\\n;]+/).map((l) => l.trim().replace(/\\s+/g, ' ')).filter(Boolean)) {
  const m = /^(add|create|delete|destroy|flush) (element|set) (?:inet )?ccrc_testbox (\\w+)(?: \\{(.*)\\})?$/.exec(line);
  if (!m) fail('not a command it knows: ' + line);
  const [, verb, kind, set, inside] = m;
  if (kind === 'set' && verb !== 'flush') fail('a set is the installer\\'s to make or remove: ' + line);
  if (!table.sets[set]) fail('no such set: ' + set);
  const items = (inside || '').split(',').map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
  if (verb === 'flush') table.sets[set] = [];
  else if (verb === 'delete' || verb === 'destroy') {
    for (const i of items) { if (verb === 'delete' && !table.sets[set].includes(i)) fail('no such element: ' + i); table.sets[set] = table.sets[set].filter((x) => x !== i); }
  } else table.sets[set] = [...new Set([...table.sets[set], ...items])];
}
fs.writeFileSync(file, JSON.stringify(table)); process.exit(0);
`;

/** What the system manager would read of one unit: the unit file, then its drop-in. For a setting with one value the last line wins, and an
 *  empty value drops every one before it. The system manager does not reset a dependency (`BindsTo=` and the like) so, and this reader does:
 *  no case may ask it for one that a unit also gives empty. An empty value alone reads as no line at all, for every setting. */
interface Directives { all: (key: string) => string[]; last: (key: string) => string | undefined }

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

/** The installer's own steps over a fixture system: users, units, the polkit rule, the firewall's file and the names, then the firewall's
 *  load. `sh` runs one of a unit's own commands as root would, its placeholders already written by the installer. */
async function installedBox() {
  const dir = mkTmp('ccrc-twg-staging-install-');
  const root = path.join(dir, 'box');
  const tools = path.join(dir, 'tools');
  const etc = path.join(dir, 'etc');
  const tree = path.join(tools, 'release', 'installed');
  for (const d of [path.dirname(tree), path.join(dir, 'work'), etc, root]) mkdirSync(d, { recursive: true });
  symlinkSync(path.resolve('..'), tree);
  put(path.join(dir, 'system.cjs'), SYSTEM);
  put(path.join(dir, 'box.env'), '', 0o640);
  const sys = path.join(dir, 'sys');
  put(sys, `#!/bin/sh\nexec '${process.execPath}' '${path.join(dir, 'system.cjs')}' "$@"\n`, 0o755);
  const env = {
    PATH: modelsEnv(dir).PATH, LANG: 'C', FX: dir, TB_SYS: sys, TREE: tree, TOOLS: tools, ROOT: root, ETC: etc,
    SYSROOT: path.join(dir, 'system'), WORK: path.join(dir, 'work'), BOXFILE: path.join(dir, 'box.env'),
  };
  const bash = (script: string, more: Record<string, string> = {}) => boundedExec({ ...env, ...more }, 60_000)('bash', ['-c', script]);
  const made = await bash(`set -euo pipefail
refuse() { echo "refused: $*" >&2; exit 3; }; fail() { echo "failed: $*" >&2; exit 4; }; say() { :; }
dir() { mkdir -p -- "$4"; }; put() { cp -- "$2" "$3"; chmod "$1" "$3"; }
declare -A TBK=([CCRC_TESTBOX_UNIT_MAX]=2h [CCRC_TESTBOX_RUN_MEMORY_MAX]=8G [CCRC_TESTBOX_RUN_SWAP_MAX]=0 [CCRC_TESTBOX_RUN_CPU_QUOTA]=400%
  [CCRC_TESTBOX_EGRESS_ALLOW]="github.com nodejs.org storage.googleapis.com" [CCRC_TESTBOX_REGISTRY_UPSTREAM]=https://registry.example.invalid/
  [CCRC_TESTBOX_OS_MIRROR]=http://mirror.example.invalid/)
. "$TREE/deploy/testbox/box-steps"
_tb_release_base() { KNOB=https://release.example.invalid/a; }
SVC=box-svc PUSH=box-push PREFIX=box- RUNS=2 LISTEN_IP=192.0.2.1 LISTEN_FAM=4 LISTEN_PORT=7790 PROXY_IP=127.0.0.1 PROXY_FAM=4
tbs_egress_names
tbs_users
tbs_run_root_dirs
tbs_units
tbs_rule_firewall
"$TREE/deploy/testbox/bin/firewall" "$ETC/ccrc-testbox.nft"`);
  expect(made.status, made.stderr).toBe(0);
  const placed = path.join(dir, 'system', 'etc', 'systemd', 'system');
  const held = (): Record<string, string[]> => (JSON.parse(readFileSync(path.join(dir, 'nft.json'), 'utf8')) as { sets: Record<string, string[]> }).sets;
  const unit = (name: string): Directives => {
    const lines = [path.join(placed, name), path.join(placed, `${name}.d`, '50-ccrc-testbox.conf')].filter((f) => existsSync(f))
      .flatMap((f) => unitLines(readFileSync(f, 'utf8'))).filter((l) => /^[A-Za-z]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()] as const);
    const all = (key: string): string[] => {
      const values = lines.filter(([k]) => k === key).map(([, v]) => v);
      return values.slice(values.lastIndexOf('') + 1);
    };
    return { all, last: (key) => all(key).at(-1) };
  };
  return {
    dir, root, tree, etc, bash, held,
    calls: (): string[] => readFileSync(path.join(dir, 'calls'), 'utf8').split('\n').filter((l) => l !== ''),
    units: (): string[] => readdirSync(placed).filter((f) => f.endsWith('.service')),
    unit,
    /** The firewall's rules of one chain, in order, as the box loads them. */
    rules: (chain: 'output' | 'input'): string[] => {
      const text = readFileSync(path.join(etc, 'ccrc-testbox.nft'), 'utf8');
      const body = new RegExp(`\\n  chain ${chain} \\{\\n((?:    .*\\n)*?)  \\}`, 'g');
      return [...text.matchAll(body)].at(-1)![1]!.split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
    },
    names: (): string[][] => readFileSync(path.join(etc, 'egress'), 'utf8').trim().split('\n').map((l) => l.split('\t')),
    polkit: (): string => readFileSync(path.join(dir, 'system', 'etc', 'polkit-1', 'rules.d', '50-ccrc-testbox.rules'), 'utf8'),
    hosts: (h: Record<string, { v4: string[]; v6: string[] }>): void => put(path.join(dir, 'hosts.json'), JSON.stringify(h)),
    cgroups: (c: Record<string, string>): void => put(path.join(dir, 'cgroups.json'), JSON.stringify(c)),
    /** How many packets the firewall has dropped and counted so far. */
    counted: (packets: number): void => put(path.join(dir, 'count.json'), JSON.stringify({ packets })),
    /** A table that cannot be listed, until told otherwise. */
    unreadable: (yes: boolean): void => { if (yes) put(path.join(dir, 'unreadable'), ''); else rmSync(path.join(dir, 'unreadable'), { force: true }); },
    /** The unit's input, as the service writes it. */
    input: (s: TwgStagingStart): void => put(path.join(root, 'specs', TWG_STAGING_FILES.input), Object.entries(s).map(([k, v]) => `${k}\t${v}\n`).join('')),
    sh: (command: string, runtime: string) => {
      const own = unit(STAGING_UNIT).last('RuntimeDirectory');
      return bash((own === undefined ? command : command.replaceAll(`%t/${own}`, runtime)).replace(/^[-+!:@]*/, ''), { RUNTIME_DIRECTORY: runtime });
    },
  };
}

// ── What is true today, and stays true ─────────────────────────────────────────────────────────────────────────────────

const RUN_SUBMIT = {
  t: 'run.submit', runId: 'a'.repeat(32), repository: 'project-a', package: 'server', branch: 'main', refs: ['head'], outputs: [],
  argv: ['./node_modules/.bin/vitest', 'run'], forward: {}, ci: false, workers: 1, session: 'session-a',
};

describe('the test box, whatever the staging run adds', () => {
  it('a run in progress is counted, holds a drain back from idle, and is not waited for once it has ended', async () => {
    const box = await stagingBox();
    const conn = await dial(box.port);
    expect(box.drain(600_000), 'nothing runs').toBe('idle');
    box.drain(null);
    const release = box.hold('ccrc-testbox-run@1.service');
    conn.send(RUN_SUBMIT);
    await until(() => box.units.started.includes('ccrc-testbox-run@1.service'), 'the run');
    expect(box.service.status().runs.inProgress).toBe(1);
    expect(box.drain(600_000)).toBe('draining');
    release();
    expect(await conn.next('run.summary')).toMatchObject({ exit: 0 });
    await box.service.idle();
    expect(box.drain(600_000)).toBe('idle');
    expect(box.service.status().runs.inProgress).toBe(0);
  }, 60_000);

  it('a restarted service answers on its new address, starts no unit by itself, and closes a frame it does not know', async () => {
    const box = await stagingBox();
    await box.restart();
    expect(box.units.started).toEqual([]);
    const conn = await dial(box.port);
    conn.send({ t: 'no.such-frame' });
    expect(await conn.next('no.such-frame')).toBe('closed');
    expect(conn.closed()).toBe(1008);
    expect(box.units.started, 'and none since').toEqual([]);
  }, 60_000);

  it('the fleet agent reaches it over the address and token its own settings name, and says so when it does not', async () => {
    const box = await stagingBox();
    const agent = await agentOf(box);
    const answer = await agent.request('testbox');
    expect(answer).toMatchObject({ ok: true, box: { ok: true, status: { release: RELEASE } } });
    expect(Object.values((answer['host'] as { tools: Record<string, string | null> }).tools).filter((v) => v !== null), 'no tool of this host is measured').toEqual([]);
    const older = await olderBox(box);
    const relayed = await agentOf(older);
    expect(await relayed.request('testbox'), 'through the relay').toMatchObject({ box: { ok: true, status: { release: RELEASE } } });
    const conn = await dial(older.port);
    conn.send({ t: 'twg.value-ask' });
    expect(await conn.next('twg.value')).toBe('closed');
    expect(conn.closed()).toBe(1008);
    const nobody = await agentOf({ port: 1 });
    expect(await nobody.request('testbox')).toMatchObject({ ok: true, box: { ok: false, failure: 'unreachable' } });
  }, 60_000);
});

describe('the installed box, whatever the staging unit adds', () => {
  it('names each unit of its own that the service starts in the polkit rule, and gives every named row both of its sets', async () => {
    const box = await installedBox();
    expect(box.polkit()).toContain(`if (/${UNIT_NAME.source}/.test(unit) && `);
    expect(box.units()).toContain('ccrc-testbox-twg-capture.service');
    expect(box.unit('ccrc-testbox-twg-capture.service').last('User')).toBe('box-twg');
    expect(boxPaths.runtimeDir).toBe(`/run/${box.unit('ccrc-testbox.service').last('RuntimeDirectory')!.split(/\s+/)[0]!}`);
    expect(box.names().map(([row]) => row)).toContain('twg');
    for (const [row] of box.names()) for (const v of ['v4', 'v6']) expect(Object.keys(box.held()), `${String(row)}_${v}`).toContain(`${String(row)}_${v}`);

    // A unit is read as the system manager reads it: an empty value drops those before it, and a backslash joins the next line.
    put(path.join(box.dir, 'system', 'etc', 'systemd', 'system', 'example.service'), '[Service]\nExecStart=/bin/a\nExecStart=\nExecStart=/bin/b one \\\n# a comment\n  two\nSlice=x.slice\nSlice=\nDescription=two \\\\\nType=exec\n');
    const example = box.unit('example.service');
    expect(example.all('ExecStart').map((v) => v.split(/\s+/)), 'the unit reader').toEqual([['/bin/b', 'one', 'two']]);
    expect(example.all('Type'), 'the line after an escaped backslash').toEqual(['exec']);
    expect(example.last('Slice'), 'the unit reader, a value taken back').toBeUndefined();
  }, 60_000);

  it('the firewall\'s load puts a running unit\'s cgroup back in its set, and leaves out one that does not run', async () => {
    const box = await installedBox();
    expect(box.held()['service_cg']).toEqual([]);
    box.cgroups({ 'ccrc-testbox.service': '/system.slice/ccrc-testbox.service' });
    expect((await box.bash('"$TREE/deploy/testbox/bin/firewall" "$ETC/ccrc-testbox.nft"')).status).toBe(0);
    expect(box.held()['service_cg']).toEqual(['system.slice/ccrc-testbox.service']);
    expect(box.held()['tools_cg']).toEqual([]);
    expect(box.rules('output').at(0)).toBe('oifname "lo" accept');
  }, 60_000);

  it('the refresh fills both sets of a row from its names, and changes nothing while the table cannot be listed', async () => {
    const box = await installedBox();
    const refresh = async (net: number): Promise<number | null> => {
      box.hosts(Object.fromEntries(box.names().map(([, host], i) => [host!, { v4: [`192.0.2.${String(net + i)}`], v6: [`2001:db8::${String(net + i)}`] }])));
      return (await box.bash('"$TREE/deploy/testbox/bin/egress" "$ETC/egress"')).status;
    };
    const twg = () => [box.held()['twg_v4'], box.held()['twg_v6']];
    const n = box.names().findIndex(([row]) => row === 'twg');
    expect(await refresh(1)).toBe(0);
    const first = [[`192.0.2.${String(1 + n)}`], [`2001:db8::${String(1 + n)}`]];
    expect(twg()).toEqual(first);
    box.unreadable(true);
    expect(await refresh(101)).toBe(2);
    expect(twg(), 'nothing was changed').toEqual(first);
    box.unreadable(false);
    expect(await refresh(101)).toBe(0);
    expect(twg()).toEqual([[`192.0.2.${String(101 + n)}`], [`2001:db8::${String(101 + n)}`]]);
  }, 60_000);
});

describe('the staging run on the box', () => {
  // @promise OVD-S239
  it.fails('refuses an unsigned, altered, replayed or expired start, ask or cancel, and does nothing for it', async () => {
    const box = await stagingBox();
    // A service may ask for the unit's stop at its own start, whether or not it runs.
    const early = box.units.stopped.length;
    expect(await started(box)).toMatchObject({ refusal: null, known: true, step: 'sign-in' });
    const input = box.unit.input();
    expect(input).toBe(Object.entries(START).map(([k, v]) => `${k}\t${String(v)}\n`).join(''));
    const runs = () => box.units.started.filter((u) => u === STAGING_UNIT).length;
    const text = (f: TwgStagingFrame) => JSON.parse(f.signed) as TwgStagingSigned;
    const same = box.keys.privateKey;
    for (const what of ['start', 'ask', 'cancel'] as const) {
      const job = jobOf(what === 'start' ? 2 : 1);
      // A value the box gave on another connection, which is still open and has not used it.
      const other = await dial(box.port);
      other.send({ t: 'twg.value-ask' });
      const theirs = await other.next<TwgValue>('twg.value');
      if (theirs === 'closed') throw new Error('the box gave no value');
      const bad: Record<string, AskOptions> = {
        'no signature': { change: (f) => ({ ...f, signature: '' }) },
        'another job in the text': { change: (f) => ({ ...f, signed: JSON.stringify({ ...text(f), jobId: jobOf(3) }) }) },
        'another act in the text': { change: (f) => ({ ...f, signed: JSON.stringify({ ...text(f), act: what === 'ask' ? 'cancel' : 'ask' }) }) },
        'a signature with another tag': { change: (f) => signedFrame(same, text(f), 'ccrc/act-journal-head/v1') },
        'a value the box did not give': { change: (f) => signedFrame(same, { ...text(f), value: 'A'.repeat(43) }) },
        'a later expiry than the box gave': { change: (f) => signedFrame(same, { ...text(f), expiresAt: text(f).expiresAt + 60_000 }) },
        'the value of another connection': { change: (f) => signedFrame(same, { ...text(f), value: theirs.value, expiresAt: theirs.expiresAt }) },
        'an expired value': { wait: () => { box.clock.now += 31_000; } },
      };
      for (const [name, o] of Object.entries(bad)) {
        expect(await act(box, what, job, o), `${what}: ${name}`).toMatchObject({ refusal: 'twg-frame-refused', step: null, prompt: null, end: null, report: null });
      }
      // The one good frame of this act, sent again: on its own connection, then on another that was given a value of its own.
      const conn = await dial(box.port);
      conn.send({ t: 'twg.value-ask' });
      const value = await conn.next<TwgValue>('twg.value');
      if (value === 'closed') throw new Error('the box gave no value');
      expect(value.expiresAt - box.clock.now, 'thirty seconds by the box\'s own clock').toBe(30_000);
      const good = signedFrame(same, { act: what, key: keyName(same), jobId: job, value: value.value, expiresAt: value.expiresAt, manifest: TWG_MANIFEST.id, start: what === 'start' ? START : null });
      expect([runs(), box.units.stopped.slice(early), box.unit.running(), box.unit.input()],`before the good ${what}`).toEqual([1, [], true, input]);
      conn.send(good);
      const answer = await conn.next<TwgStagingState>('twg.state') as TwgStagingState;
      if (what === 'start') expect(answer.refusal, 'taken, and refused beside the run').toEqual(expect.any(String)); else expect(answer).toMatchObject({ refusal: null, prompt: null });
      expect(answer.refusal).not.toBe('twg-frame-refused');
      conn.send(good);
      const again = await conn.next<TwgStagingState>('twg.state');
      if (again !== 'closed') expect(again, `${what} twice on one connection`).toMatchObject({ refusal: 'twg-frame-refused', step: null, report: null });
      expect(await act(box, what, job, { change: () => good }), `${what} on another connection`).toMatchObject({ refusal: 'twg-frame-refused', step: null, report: null });
    }
    expect(runs(), 'one start in all').toBe(1);
    expect(box.unit.running(), 'the good cancel, and it alone, stopped the run').toBe(false);
    await until(async () => (await act(box, 'ask', jobOf(1)) as TwgStagingState).step === 'ended', 'the end');
    expect(await act(box, 'start', jobOf(4), { manifest: 'twg-manifest-0' }), 'another manifest').toMatchObject({ refusal: 'twg-release-mismatch', prompt: null });
    expect(runs()).toBe(1);
  }, 120_000);

  // @promise OVD-S240
  it.fails('names a key that is not the server\'s, and a missing one, on every act, and starts once the key is placed', async () => {
    const box = await stagingBox({ key: keyPair().line });
    for (const what of ['start', 'ask', 'cancel'] as const) expect(await act(box, what, jobOf(1)), what).toMatchObject({ refusal: 'twg-box-key-mismatch', prompt: null });
    box.placeKey(null);
    for (const what of ['start', 'ask', 'cancel'] as const) expect(await act(box, what, jobOf(1)), what).toMatchObject({ refusal: 'twg-box-key-missing', prompt: null });
    expect(box.units.started).not.toContain(STAGING_UNIT);
    // No restart: the service reads the file for each frame.
    box.placeKey(box.keys.line);
    expect(await started(box)).toMatchObject({ refusal: null, known: true, step: 'sign-in', prompt: PROMPT });
  }, 60_000);

  // @promise OVD-S244
  it.fails('refuses to start while the terminal module is missing, altered or built for another release or Node', async () => {
    const box = await stagingBox();
    const spoilt: Record<string, () => void> = {
      missing: () => { rmSync(terminalModuleOf(box.tree)); },
      'without its note': () => { rmSync(terminalNoteOf(box.tree)); },
      altered: () => { put(terminalModuleOf(box.tree), 'other bytes'); },
      'built for another release': () => { box.placeModule({ release: 'v1.2.2' }); },
      'built for another Node': () => { box.placeModule({ node: '22.98.0' }); },
    };
    for (const [name, spoil] of Object.entries(spoilt)) {
      spoil();
      expect(await act(box, 'start', jobOf(1)), name).toMatchObject({ refusal: 'twg-pty-missing', known: false, prompt: null });
      box.placeModule();
    }
    rmSync(checkedTwgOf(box.root, TWG_MANIFEST.id));
    expect(await act(box, 'start', jobOf(1)), 'without the checked CLI').toMatchObject({ refusal: expect.any(String) as string, prompt: null });
    put(checkedTwgOf(box.root, TWG_MANIFEST.id), PIN.bytes, 0o555);
    expect(box.units.started).not.toContain(STAGING_UNIT);
    expect(await started(box)).toMatchObject({ refusal: null, known: true });
    expect(box.units.started.filter((u) => u === STAGING_UNIT)).toHaveLength(1);
  }, 60_000);

  // @promise OVD-S246
  it.fails('is refused beside each other act of the box, and holds the box while it runs', async () => {
    const own = mkTmp('ccrc-twg-staging-own-');
    const [probe, capture, check] = [gate(), gate(), gate()];
    const ran: string[] = [];
    const box = await stagingBox({
      loaded: (u) => (u === 'ccrc-testbox-twg-capture.service' ? check.shut.then(() => false) : true),
      lines: { CCRC_TESTBOX_PROBE_CONFIG_DIR: path.join(own, 'scratch'), CCRC_TESTBOX_PROBE_SOCKET: 'probe', CCRC_TESTBOX_PROBES_PER_DAY: '9' },
      seams: {
        probeRunner: { run: async () => { ran.push('probe'); await probe.shut; return { exit: 0 }; } },
        capture: { home: own, tmuxBase: '/tmp', seams: { standIn: async () => { ran.push('capture'); await capture.shut; throw new Error('the fixture ends the capture here'); } } },
      },
    });
    const build = '2.1.9';
    put(path.join(box.root, 'captures', 'builds', build), 'a build', 0o755);
    const conn = await dial(box.port);
    const versions = { node: '22.99.1', npm: '10.9.0', tmux: '3.4', git: '2.43.0', python3: '3.12.3', chrome: '131.0.6778.85' };
    const sync = { t: 'tools.sync', release: 'v1.2.4', versions, measuredAt: '2026-12-23T12:00:00Z' };
    const kit = (n: number) => ({ t: 'kit.submit', installId: jobOf(n), source: { kind: 'twg-release', manifest: TWG_MANIFEST.id } });
    const count = (what: string) => ran.filter((r) => r === what).length;
    const busy = async (beside: string): Promise<void> => {
      expect(await act(box, 'start', jobOf(1)), `beside ${beside}`).toMatchObject({ refusal: expect.any(String) as string, prompt: null });
      expect(box.units.started, beside).not.toContain(STAGING_UNIT);
    };

    const endRun = box.hold('ccrc-testbox-run@1.service');
    conn.send(RUN_SUBMIT);
    await until(() => box.units.started.includes('ccrc-testbox-run@1.service'), 'the test run');
    await busy('a test run');
    endRun();
    expect(await conn.next('run.summary')).toMatchObject({ exit: 0 });

    conn.send({ t: 'capture.submit', captureId: jobOf(11), build });
    await until(() => count('capture') === 1, 'the build capture');
    await busy('a build capture');
    capture.open();
    await until(() => conn.frames.some((f) => f['t'] === 'capture.state' && f['state'] === 'ended'), 'the capture\'s end');

    conn.send(kit(12));
    await until(() => box.units.asked.includes('ccrc-testbox-twg-capture.service'), 'the package check');
    await busy('a package check');
    check.open();
    await until(() => conn.frames.some((f) => f['t'] === 'kit.state' && f['state'] === 'ended'), 'the check\'s end');

    conn.send({ t: 'probe.submit', probeId: jobOf(13), name: 'probe-a', session: 'session-a' });
    await until(() => count('probe') === 1, 'the probe');
    await busy('a probe');
    probe.open();
    await until(() => conn.frames.some((f) => f['t'] === 'probe.state' && f['state'] === 'ended'), 'the probe\'s end');

    const endSync = box.hold('ccrc-testbox-tools.service');
    conn.send(sync);
    await until(() => box.units.started.includes('ccrc-testbox-tools.service'), 'the tool sync');
    await busy('a tool sync');
    endSync();
    await until(() => toolSyncOf(box.service)?.sync().state !== 'syncing', 'the sync\'s end');

    expect(box.drain(600_000)).toBe('idle');
    await busy('a standing drain');
    box.drain(null);

    // An idle box: it starts, and nothing else does until it ends.
    conn.frames.splice(0);
    const runs = box.units.started.filter((u) => u === 'ccrc-testbox-run@1.service').length;
    expect(await started(box, jobOf(2))).toMatchObject({ refusal: null, known: true });
    conn.send({ ...RUN_SUBMIT, runId: 'b'.repeat(32) });
    conn.send({ t: 'capture.submit', captureId: jobOf(21), build });
    conn.send(kit(22));
    conn.send({ t: 'probe.submit', probeId: jobOf(23), name: 'probe-b', session: 'session-a' });
    const refused = await conn.next<{ state: string; refusal: string }>('kit.state');
    expect(refused).toMatchObject({ state: 'refused', refusal: 'box-busy' });
    expect(await conn.next('probe.state')).toMatchObject({ state: 'queued' });
    expect(box.drain(600_000), 'a drain waits for it').not.toBe('idle');
    box.drain(null);
    expect(box.service.status().runs.inProgress, 'what a settings edit reads').toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 300));
    expect([box.units.started.filter((u) => u === 'ccrc-testbox-run@1.service').length, count('capture'), count('probe')], 'none has started').toEqual([runs, 1, 1]);
    box.unit.leave(unitReport());
    box.unit.end();
    expect(await conn.next('run.summary'), 'the run that waited').toMatchObject({ exit: 0 });
    await until(() => count('probe') === 2, 'the probe that waited');

    // A tool sync may start beside it, and the restart it ends in waits.
    await until(async () => (await started(box, jobOf(3)) as TwgStagingState).refusal === null, 'the box to be idle again');
    const syncs = box.units.started.filter((u) => u === 'ccrc-testbox-tools.service').length;
    put(path.join(box.dir, 'tools', 'sync-report'), 'result\tok\nrelease\tv1.2.5\ntakeover\t1\n');
    conn.send({ ...sync, release: 'v1.2.5' });
    await until(() => box.units.started.filter((u) => u === 'ccrc-testbox-tools.service').length > syncs, 'the sync beside the run');
    await until(() => toolSyncOf(box.service)?.stateNow().takeover, 'the takeover');
    await new Promise((r) => setTimeout(r, 300));
    expect([box.exits, box.unit.running()], 'the restart waits').toEqual([[], true]);
    box.unit.leave(unitReport());
    box.unit.end();
    await until(() => box.exits.length > 0, 'the restart');
    expect(box.exits).toEqual([0]);
  }, 180_000);

  // @promise OVD-S247
  it.fails('forgets a run a restart cut off, and still answers the report of one that had finished', async () => {
    const box = await stagingBox();
    expect(await started(box, jobOf(1))).toMatchObject({ refusal: null, known: true });
    await box.restart();
    expect(await act(box, 'ask', jobOf(1))).toMatchObject({ refusal: null, known: false, end: null, report: null });
    expect(await started(box, jobOf(2))).toMatchObject({ refusal: null, known: true });
    box.unit.leave(unitReport());
    box.unit.end();
    const ended = await until(async () => { const s = await act(box, 'ask', jobOf(2)); return s !== 'closed' && s.step === 'ended' ? s : null; }, 'the end');
    expect(ended).toMatchObject({ refusal: null, known: true, end: 'reported', prompt: null, report: { ...unitReport(), jobId: jobOf(2), dropped: 0, removed: true } });
    await box.restart();
    expect(await act(box, 'ask', jobOf(2)), 'after the restart').toEqual(ended);
    expect(await act(box, 'ask', jobOf(2)), 'and as often as it is asked').toEqual(ended);
    expect(await started(box, jobOf(3))).toMatchObject({ refusal: null, known: true });
    expect(await act(box, 'ask', jobOf(2)), 'another run has started').toMatchObject({ known: false, report: null });
  }, 60_000);

  // @promise OVD-S248
  it.fails('stops a unit it finds at its start, says how each run ended, and says whether the files are gone', async () => {
    const found = await stagingBox({ found: true });
    expect(found.units.stopped).toContain(STAGING_UNIT);
    expect(found.unit.running()).toBe(false);
    expect(await started(found, jobOf(1)), 'the box is free again').toMatchObject({ refusal: null, known: true });

    const box = await stagingBox();
    const early = box.units.stopped.length;
    const ways: Record<TwgStagingEnd | string, () => Promise<unknown> | void> = {
      reported: () => { box.unit.leave(unitReport()); box.unit.end(); },
      'timed-out': () => { box.unit.end(143, 'timeout'); },
      failed: () => { box.unit.end(137, 'signal'); },
      cancelled: () => { expect(box.units.stopped.slice(early), 'nothing was stopped before the cancel').toEqual([]); return act(box, 'cancel', job); },
    };
    let job = '';
    for (const [i, [end, leave]] of Object.entries(ways).entries()) {
      job = jobOf(2 + i);
      expect(await started(box, job), end).toMatchObject({ refusal: null, known: true });
      await leave();
      const state = await until(async () => { const s = await act(box, 'ask', job); return s !== 'closed' && s.step === 'ended' ? s : null; }, `the end of a ${end} run`);
      expect(state.end).toBe(end);
      if (end === 'reported') expect(state.report).toMatchObject({ removed: true }); else expect(state.report, end).toBeNull();
      expect([box.unit.running(), existsSync(box.unit.runtime)], end).toEqual([false, false]);
    }
    expect(box.units.stopped.slice(early), 'the cancel stopped the unit').toContain(STAGING_UNIT);
    // A run that is told to stop signs out and leaves its report: it is answered with the end it had, never as a run that reported.
    for (const [i, end] of (['timed-out', 'cancelled'] as const).entries()) {
      job = jobOf(6 + i);
      expect(await started(box, job), end).toMatchObject({ refusal: null, known: true });
      box.unit.leave(unitReport());
      if (end === 'timed-out') box.unit.end(143, 'timeout'); else await act(box, 'cancel', job);
      const state = await until(async () => { const s = await act(box, 'ask', job); return s !== 'closed' && s.step === 'ended' ? s : null; }, `the end of a ${end} run with a report`);
      expect(state, `${end}, with a report`).toMatchObject({ end, report: { jobId: job, logout: unitReport().logout } });
    }
    box.unit.keeps = true;
    expect(await started(box, jobOf(9))).toMatchObject({ refusal: null, known: true });
    box.unit.leave(unitReport());
    box.unit.end();
    const left = await until(async () => { const s = await act(box, 'ask', jobOf(9)); return s !== 'closed' && s.step === 'ended' ? s : null; }, 'the end');
    expect(left, 'files that stayed').toMatchObject({ end: 'reported', report: { removed: false } });
  }, 90_000);

  // @promise OVD-S248
  it.fails('starts nothing while the last run\'s report cannot be cleared, and never answers it as a later run\'s', async () => {
    const box = await stagingBox();
    const over = (job: string) => until(async () => { const s = await act(box, 'ask', job); return s !== 'closed' && s.step === 'ended' ? s : null; }, 'the end');
    expect(await started(box, jobOf(1))).toMatchObject({ refusal: null, known: true });
    box.unit.leave(unitReport());
    box.unit.end();
    expect(await over(jobOf(1))).toMatchObject({ end: 'reported', report: { jobId: jobOf(1) } });
    const ran = box.units.started.length;
    // The folder is the service's own, so a mode is what a fixture has to make a clearing fail; root is held by none.
    if (statSync(box.unit.out).uid !== 0) {
      const files = readdirSync(box.unit.out).map((f) => path.join(box.unit.out, f));
      for (const f of files) chmodSync(f, 0o444);
      chmodSync(box.unit.out, 0o555);
      try {
        expect(await act(box, 'start', jobOf(2)), 'the old report stands').toMatchObject({ refusal: expect.any(String) });
        expect([box.units.started.length, box.unit.running()], 'no unit was started').toEqual([ran, false]);
      } finally {
        chmodSync(box.unit.out, 0o755);
        for (const f of files) chmodSync(f, 0o644);
      }
    }
    expect(await started(box, jobOf(3)), 'the box is free again').toMatchObject({ refusal: null, known: true });
    expect(box.units.started).toHaveLength(ran + 1);
    box.unit.end(143, 'timeout');
    expect(await over(jobOf(3)), 'a run that left no report').toMatchObject({ end: 'timed-out', report: null });
  }, 60_000);

  // @promise OVD-S256
  it.fails('reports the count of dropped packets of its own run, and none when either reading is missing', async () => {
    const box = await stagingBox();
    for (const [i, [before, after, dropped]] of ([[5, 5, 0], [5, 12, 7], [null, 12, null], [5, null, null]] as const).entries()) {
      const job = jobOf(1 + i);
      Object.assign(box.unit.counts, { before, after });
      expect(await started(box, job)).toMatchObject({ refusal: null, known: true });
      const kept = path.join(box.unit.out, TWG_STAGING_FILES.dropped);
      expect(existsSync(kept) ? readFileSync(kept, 'utf8') : '', 'the last run\'s counts are gone while this one is under way').toBe('');
      box.unit.leave(unitReport());
      box.unit.end();
      const s = await until(async () => { const a = await act(box, 'ask', job); return a !== 'closed' && a.step === 'ended' ? a : null; }, 'the end');
      expect(s.report?.dropped, `${String(before)} then ${String(after)}`).toBe(dropped);
    }
  }, 60_000);

  // @promise OVD-S245
  it.fails('a box without the unit, or without staging, starts nothing, and the fleet agent says which', async () => {
    const box = await stagingBox({ loaded: (u) => u !== STAGING_UNIT });
    expect(await act(box, 'start', jobOf(1))).toMatchObject({ refusal: 'twg-box-not-applied', known: false, prompt: null });
    const agent = await agentOf(box);
    expect(agent.ops).toContain(TESTBOX_TWG_OP);
    const value = await agent.ask({ act: 'value' }) as { reply: TwgValue; handle: string };
    expect(value).toMatchObject({ ok: true, reply: { t: 'twg.value' } });
    const key = box.keys.privateKey;
    const { signed, signature } = signedFrame(key, { act: 'start', key: keyName(key), jobId: jobOf(1), value: value.reply.value, expiresAt: value.reply.expiresAt, manifest: TWG_MANIFEST.id, start: START });
    expect(await agent.ask({ act: 'send', handle: value.handle, signed, signature })).toMatchObject({ reply: { t: 'twg.state', refusal: 'twg-box-not-applied' } });
    expect(await agent.ask({ act: 'send', handle: value.handle, signed, signature }), 'its connection is spent').toMatchObject({ reason: 'transport' });
    const behind = await agentOf(await olderBox(box));
    expect(await behind.ask({ act: 'value' })).toMatchObject({ reason: 'box-unsupported' });
    expect(box.units.started).not.toContain(STAGING_UNIT);
  }, 60_000);
});

describe('the staging unit as installed', () => {
  // @promise OVD-S248
  it.fails('lives in a directory the stop removes, bound to the service and to half an hour, and closes the site it opened', async () => {
    const box = await installedBox();
    expect(box.units()).toContain(STAGING_UNIT);
    expect(UNIT_NAME.test(STAGING_UNIT), 'a unit the service may start').toBe(true);
    const u = box.unit(STAGING_UNIT);
    expect(u.last('User')).toBe('box-twg');
    expect(u.last('RuntimeDirectory')).toMatch(/^[a-z-]+$/);
    expect(boxPaths.twgStagingDir, 'where the service looks').toBe(`/run/${u.last('RuntimeDirectory')!}`);
    expect(boxPaths.serverKeyFile).toMatch(/^\/etc\/.+\/server-key\.pub$/);
    expect(u.last('RuntimeDirectoryMode'), 'no other user').toMatch(/^0?7[0-7]0$/);
    // `truncate:` empties the file again for each of the unit's commands (systemd.exec), so its stop step would wipe the report.
    expect(u.last('StandardOutput')).toBe(`file:${path.join(box.root, 'out', TWG_STAGING_FILES.out, TWG_STAGING_FILES.report)}`);
    expect(u.last('RuntimeDirectoryPreserve') ?? 'no').toBe('no');
    expect(u.all('BindsTo').join(' ').split(/\s+/)).toContain('ccrc-testbox.service');
    expect(u.last('RuntimeMaxSec')).toMatch(/^(30\s?min|30m|1800s?)$/);
    expect(u.last('Type'), 'which the system manager gives no longest run').not.toBe('oneshot');
    expect(u.last('TimeoutStopSec')).toMatch(/^(60s?|60\s?sec|1\s?min|1m)$/);
    expect(u.last('Slice'), 'the firewall matches at this depth').toBeUndefined();
    const refusedCalls = u.all('SystemCallFilter').filter((f) => f.startsWith('~')).join(' ');
    expect(refusedCalls, 'io_uring is refused, by name or with its group').toMatch(/\bio_uring_setup\b|@aio\b/);
    expect(refusedCalls, 'which Node itself needs').not.toContain('@io-event');
    for (const command of u.all('ExecStartPre')) expect(command, 'a step that fails stops the start').not.toMatch(/^[+!:@]*-/);

    const named = new Set(box.names().flatMap(([row]) => [`${String(row)}_v4`, `${String(row)}_v6`]));
    const addresses = Object.fromEntries(box.names().map(([, host], i) => [host!, { v4: [`192.0.2.${String(1 + i)}`], v6: [`2001:db8::${String(1 + i)}`] }]));
    const site = { v4: ['198.51.100.7'], v6: ['2001:db8:7::7'] };
    box.hosts({ ...addresses, [START.site]: site, 'example.invalid': site, 'a.b.atlassian.net': site, 'project-a.atlassian.net.example.invalid': site });
    const opened = () => Object.entries(box.held()).filter(([, has]) => has.some((a) => a === site.v4[0] || a === site.v6[0])).map(([set]) => set).sort();
    const runtime = path.join(box.dir, 'unit-runtime');
    mkdirSync(runtime);
    const all = async (key: string): Promise<(number | null)[]> => {
      const ended: (number | null)[] = [];
      for (const command of u.all(key)) ended.push((await box.sh(command, runtime)).status);
      return ended;
    };
    box.input(START);
    expect(new Set(await all('ExecStartPre'))).toEqual(new Set([0]));
    expect(opened(), 'one set for each family').toHaveLength(2);
    for (const set of opened()) expect(named.has(set), `${set} is not one the refresh rewrites`).toBe(false);
    expect(box.held()['twg_v4'], 'every row was looked up afresh').toEqual(addresses['teamwork-graph.atlassian.com']!.v4);
    expect((await box.bash('"$TREE/deploy/testbox/bin/egress" "$ETC/egress"')).status).toBe(0);
    expect(opened(), 'a refresh during the run leaves the site open').toHaveLength(2);
    expect(new Set(await all('ExecStopPost'))).toEqual(new Set([0]));
    expect(opened(), 'closed').toEqual([]);

    for (const bad of ['example.invalid', 'a.b.atlassian.net', 'project-a.atlassian.net.example.invalid']) {
      box.input({ ...START, site: bad });
      expect((await all('ExecStartPre')).some((s) => s !== 0), bad).toBe(true);
      expect(opened(), bad).toEqual([]);
      await all('ExecStopPost');
    }
  }, 120_000);

  // @promise OVD-S255
  it.fails('may reach the release origin, sign-in, API and site hosts alone, and what it is refused is counted', async () => {
    const box = await installedBox();
    // A row may hold several hosts, one line of the names file for each.
    const hostsOf = (row: string): string[] => box.names().filter(([r]) => r === row).map(([, host]) => host!);
    const listed = box.names().map(([, host]) => host!);
    for (const host of ['teamwork-graph.atlassian.com', 'auth.atlassian.com', 'api.atlassian.com']) expect(listed, host).toContain(host);
    expect(listed).not.toContain('as.atlassian.com');

    box.cgroups({ [STAGING_UNIT]: `/system.slice/${STAGING_UNIT}` });
    expect((await box.bash('"$TREE/deploy/testbox/bin/firewall" "$ETC/ccrc-testbox.nft"')).status).toBe(0);
    const own = Object.entries(box.held()).filter(([, has]) => has.includes(`system.slice/${STAGING_UNIT}`)).map(([set]) => set);
    expect(own, 'a set of its own, filled again by a reload').toHaveLength(1);
    expect(box.unit(STAGING_UNIT).all('NFTSet'), 'and joined when the unit starts').toContain(`cgroup:inet:ccrc_testbox:${own[0]!}`);
    const rules = box.rules('output').filter((r) => r.includes(`@${own[0]!} `));
    const open = rules.filter((r) => /\baccept\b/.test(r));
    for (const r of open) expect(r, 'one address set, on 443').toMatch(/ ip6? daddr @\w+_v[46] tcp dport 443 accept$/);
    const reached = open.map((r) => / daddr @(\w+)/.exec(r)![1]!);
    const rows = [...new Set(reached.map((s) => s.replace(/_v[46]$/, '')))];
    for (const row of rows) for (const v of ['v4', 'v6']) expect(reached, `${row}_${v}`).toContain(`${row}_${v}`);
    expect(new Set(rows.flatMap(hostsOf))).toEqual(new Set(['api.atlassian.com', 'auth.atlassian.com', 'teamwork-graph.atlassian.com']));
    expect(rows.filter((row) => hostsOf(row).length === 0), 'and one row with no name, the site\'s').toHaveLength(1);
    const site = rows.find((row) => hostsOf(row).length === 0)!;
    for (const r of box.rules('output').filter((x) => x.includes(`@${site}_v`))) expect(r, 'the site is open to this unit alone').toContain(`@${own[0]!} `);
    expect(box.rules('output').at(-1), 'the last rule counts what no rule let out').toContain(`@${own[0]!} `);
    expect(box.rules('output').at(-1)).toMatch(/\bcounter\b/);

    const runtime = path.join(box.dir, 'unit-runtime');
    mkdirSync(runtime);
    box.hosts(Object.fromEntries([...listed, START.site].map((h, i) => [h, { v4: [`192.0.2.${String(1 + i)}`], v6: [`2001:db8::${String(1 + i)}`] }])));
    box.input(START);
    const u = box.unit(STAGING_UNIT);
    box.counted(40);
    for (const command of u.all('ExecStartPre')) expect((await box.sh(command, runtime)).status, command).toBe(0);
    box.counted(43);
    for (const command of u.all('ExecStopPost')) expect((await box.sh(command, runtime)).status, command).toBe(0);
    expect(readFileSync(path.join(box.root, 'out', TWG_STAGING_FILES.out, TWG_STAGING_FILES.dropped), 'utf8')).toBe('before\t40\nafter\t43\n');
  }, 120_000);
});
