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
