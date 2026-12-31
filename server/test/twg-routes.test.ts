// Kit wave 23, the twg console doors (`server/src/kit/twgRoutes.ts`): every door asks the account gate first (dark: `auth-off`,
// no session: `unauthenticated`), only the binary's and the sign-in take the step-up, and every refusal is an L1 word at its one status. All
// fakes: no real twg runs, nothing reaches a network or signs in to anything.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAccountGate } from '../src/accounts/gate.js';
import { parseCookies, SESSION_COOKIE } from '../src/auth/cookie.js';
import { KIT_TWG_DOOR_KEYS, registerKitTwgRoutes, type KitTwgRouteDeps } from '../src/kit/twgRoutes.js';
import type { TwgHost } from '../src/kit/twgArm.js';
import type { TwgPlaceResult } from '../src/kit/twgBinary.js';
import type { TwgHeldRunner, TwgRunResult } from '../src/kit/twgRunner.js';
import type { TwgSignIn, TwgSignInStart, TwgSignInState } from '../src/kit/twgSession.js';
import { refuseRoute } from '../src/refuse.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import { mkTmp } from './tmpHelpers.js';

const CONSOLE = 'http://127.0.0.1:7788';
const COOKIE = `${SESSION_COOKIE}=session-token-a`;
const TOKEN = 'session-token-a';
const URL_SECRET = 'https://login.example.invalid/device/abc';
const CODE_SECRET = 'ABCD-1234';
const DIGEST = 'd'.repeat(64);
const PASSED = { v: 1, manifest: TWG_MANIFEST.id, runDigest: DIGEST, verdict: 'passed', at: 1 };
const LINUX = { platform: 'linux', arch: 'x64' };

let apps: FastifyInstance[] = [];
afterEach(() => { for (const a of apps) void a.close(); apps = []; vi.restoreAllMocks(); });

const ran = (act: 'refresh' | 'logout', exit: number | null, stdout = ''): TwgRunResult => ({
  kind: 'ran', mask: { paths: [] },
  run: { act, exit, stdout, stderr: '', timedOut: false, tooLarge: false },
});

interface Rig {
  app: FastifyInstance; slot: string; steppedUp: Set<string>;
  asked: boolean[]; started: string[]; ownersSeen: string[]; cancelled: string[]; runs: unknown[]; holds: string[]; placed: string[];
  call(method: 'GET' | 'POST', url: string, o?: { cookie?: string | null }): Promise<{ status: number; json: Record<string, unknown>; body: string }>;
}

function rig(o: {
  enabled?: boolean; host?: TwgHost; staging?: unknown; platform?: { platform: string; arch: string };
  start?: TwgSignInStart; state?: TwgSignInState; runResult?: TwgRunResult; runnerWired?: boolean; signInWired?: boolean;
  throwInStaging?: boolean; slot?: string; runThrows?: boolean; signInStands?: boolean; callStands?: boolean;
  /** What the placement answers; null: not wired. */
  place?: TwgPlaceResult | 'throws' | null; digestWired?: boolean;
} = {}): Rig {
  const slot = o.slot ?? mkTmp('ccrc-twg-routes-');
  const steppedUp = new Set<string>();
  const asked: boolean[] = [];
  const base = createAccountGate({
    enabled: o.enabled ?? true, origin: CONSOLE,
    sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) !== undefined
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    fleetState: () => ({ ccdVerbs: [] }),
    stepUp: {
      requireRecentAssertion: () => (req, reply) => {
        asked.push(true);
        const t = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
        if (t !== undefined && steppedUp.has(t)) return false;
        void refuseRoute(reply, 'step-up-required');
        return true;
      },
    },
  });
  const started: string[] = [];
  const ownersSeen: string[] = [];
  const cancelled: string[] = [];
  const runs: unknown[] = [];
  const holds: string[] = [];
  const configNow = (): string => (existsSync(path.join(slot, 'config')) ? 'there' : 'gone');
  const placed: string[] = [];
  const signIn: TwgSignIn = {
    start: async (owner) => { started.push(owner); return o.start ?? { kind: 'device', url: URL_SECRET, code: CODE_SECRET, expiresAt: 99 }; },
    state: (owner) => { ownersSeen.push(owner); return o.state ?? { state: 'waiting', expiresAt: 99 }; },
    cancel: (owner) => { cancelled.push(owner); return true; },
    withNone: async (act) => {
      if (o.signInStands === true) return { kind: 'busy' };
      holds.push('held');
      try { return { kind: 'done', value: await act() }; } finally { holds.push(`released with config ${configNow()} after ${runs.length} run`); }
    },
  };
  const run: TwgHeldRunner['run'] = async (x) => { runs.push(x); if (o.runThrows === true) throw new Error('boom'); return o.runResult ?? ran('refresh', 0, '{}'); };
  const runner: TwgHeldRunner = {
    run,
    withNone: async (act) => {
      if (o.callStands === true) return { kind: 'busy' };
      holds.push('calls held');
      try { return { kind: 'done', value: await act(run) }; } finally { holds.push(`calls released with config ${configNow()}`); }
    },
  };
  const deps: KitTwgRouteDeps = {
    gate: base, slot,
    signIn: () => (o.signInWired === false ? undefined : signIn),
    runner: () => (o.runnerWired === false ? undefined : runner),
    host: () => o.host ?? 'elsewhere',
    staging: () => { if (o.throwInStaging === true) throw new Error('boom'); return 'staging' in o ? o.staging : PASSED; },
    platform: () => o.platform ?? LINUX,
    ...(o.digestWired === false ? {} : { runDigest: DIGEST }),
    ...(o.place === null ? {} : { place: async () => {
      placed.push('asked');
      if (o.place === 'throws') throw new Error('boom');
      return o.place ?? { kind: 'placed', path: '/srv/fixture/slot/bin/9.9.9/twg' };
    } }),
  };
  const app = Fastify({ logger: false });
  registerKitTwgRoutes(app, deps);
  apps.push(app);
  return {
    app, slot, steppedUp, asked, started, ownersSeen, cancelled, runs, holds, placed,
    async call(method, url, c = {}) {
      const cookie = c.cookie === undefined ? COOKIE : c.cookie;
      const res = await app.inject({ method, url, headers: cookie === null ? {} : { cookie } });
      return { status: res.statusCode, json: res.body === '' ? {} : (res.json() as Record<string, unknown>), body: res.body };
    },
  };
}

const refusedAs = (r: { status: number; json: Record<string, unknown> }, word: keyof typeof REFUSAL_STATUS): void => {
  expect(r.json['error']).toBe(word);
  expect(r.status).toBe(REFUSAL_STATUS[word]);
};

const DOORS: readonly { key: (typeof KIT_TWG_DOOR_KEYS)[number]; method: 'GET' | 'POST'; url: string }[] = KIT_TWG_DOOR_KEYS.map((key) => {
  const [method, url] = key.split(' ') as ['GET' | 'POST', string];
  return { key, method, url };
});

describe('the gate, on every door', () => {
  for (const d of DOORS) {
    it(`${d.key} refuses auth-off while sign-in is dark`, async () => {
      const r = rig({ enabled: false });
      refusedAs(await r.call(d.method, d.url), 'auth-off');
      expect(r.started).toEqual([]);
      expect(r.runs).toEqual([]);
    });
    it(`${d.key} refuses unauthenticated without a session`, async () => {
      const r = rig();
      refusedAs(await r.call(d.method, d.url, { cookie: null }), 'unauthenticated');
      expect(r.started).toEqual([]);
      expect(r.runs).toEqual([]);
    });
  }
  it('names exactly the nine doors', () => { expect(DOORS).toHaveLength(9); });
});

describe('POST binary (PR B, slice 1)', () => {
  const BINARY = '/api/kit/twg/binary';
  it('asks the step-up and places nothing without it', async () => {
    const r = rig();
    refusedAs(await r.call('POST', BINARY), 'step-up-required');
    expect(r.placed).toEqual([]);
  });
  it('answers placed and no path of the server; sessions on this host do not refuse it', async () => {
    const r = rig({ host: 'here' }); r.steppedUp.add(TOKEN);
    const res = await r.call('POST', BINARY);
    expect(res).toMatchObject({ status: 200, json: { ok: true, binary: 'placed' } });
    expect(Object.keys(res.json).sort()).toEqual(['binary', 'ok']);
    expect(r.placed).toHaveLength(1);
  });
  it('a refused placement answers its word and why', async () => {
    for (const [word, why] of [['twg-platform-unsupported', 'platform'], ['twg-release-mismatch', 'sha256'], ['twg-unreadable', 'deadline']] as const) {
      const r = rig({ place: { kind: 'refused', word, why } }); r.steppedUp.add(TOKEN);
      const res = await r.call('POST', BINARY);
      refusedAs(res, word);
      expect(res.json['detail']).toBe(why);
    }
  });
  it('a server that wires no placement answers twg-unreadable, and a throw answers internal', async () => {
    const none = rig({ place: null }); none.steppedUp.add(TOKEN);
    refusedAs(await none.call('POST', BINARY), 'twg-unreadable');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = rig({ place: 'throws' }); bad.steppedUp.add(TOKEN);
    refusedAs(await bad.call('POST', BINARY), 'internal');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('boom');
  });
});

describe('POST sign-in', () => {
  it('asks the step-up and refuses without it', async () => {
    const r = rig();
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'step-up-required');
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.started).toEqual([]);
  });
  it('no door but this one, the binary\'s and the staging run\'s start asks the step-up', async () => {
    const r = rig();
    const stepped = ['POST /api/kit/twg/sign-in', 'POST /api/kit/twg/binary', 'POST /api/kit/twg/staging'];
    for (const d of DOORS.filter((x) => stepped.includes(x.key))) refusedAs(await r.call(d.method, d.url), 'step-up-required');
    r.asked.length = 0;
    for (const d of DOORS.filter((x) => !stepped.includes(x.key))) await r.call(d.method, d.url);
    expect(r.asked).toEqual([]);
  });
  it('refuses twg-staging-unpassed for a pass made under other run rules, and on a server that has none of its own to compare', async () => {
    for (const o of [{ staging: { ...PASSED, runDigest: 'e'.repeat(64) } }, { digestWired: false }]) {
      const r = rig(o); r.steppedUp.add(TOKEN);
      refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-staging-unpassed');
      expect(r.started).toEqual([]);
    }
  });
  it('refuses twg-staging-unpassed with no staging record (A2)', async () => {
    const r = rig({ staging: undefined }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-staging-unpassed');
    expect(r.started).toEqual([]);
  });
  it('refuses twg-staging-unpassed for a failed record and for another manifest id (A2)', async () => {
    for (const staging of [{ ...PASSED, verdict: 'failed' }, { ...PASSED, manifest: 'twg-manifest-0' }]) {
      const r = rig({ staging }); r.steppedUp.add(TOKEN);
      refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-staging-unpassed');
      expect(r.started).toEqual([]);
    }
  });
  it('refuses twg-sessions-here when the host is here', async () => {
    const r = rig({ host: 'here' }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-sessions-here');
    expect(r.started).toEqual([]);
  });
  it('refuses twg-platform-unsupported on another platform', async () => {
    const r = rig({ platform: { platform: 'darwin', arch: 'arm64' } }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-platform-unsupported');
  });
  it('an unmeasured host does not refuse', async () => {
    const r = rig({ host: 'unmeasured' }); r.steppedUp.add(TOKEN);
    const res = await r.call('POST', '/api/kit/twg/sign-in');
    expect(res.status).toBe(200);
    expect(r.started).toHaveLength(1);
  });
  it('a passed staging record reaches start with the console session key and answers url, code, expiresAt, no-store', async () => {
    const r = rig(); r.steppedUp.add(TOKEN);
    const res = await r.app.inject({ method: 'POST', url: '/api/kit/twg/sign-in', headers: { cookie: COOKIE } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, url: URL_SECRET, code: CODE_SECRET, expiresAt: 99 });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(r.started).toHaveLength(1);
    expect(r.started[0]).not.toBe('');
    expect(r.started[0]).not.toContain(TOKEN);
  });
  it('a refused start answers its word', async () => {
    const r = rig({ start: { kind: 'refused', word: 'twg-busy' } }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-busy');
  });
  it('an unwired composition answers twg-unreadable', async () => {
    const r = rig({ signInWired: false }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'twg-unreadable');
  });
  it('a throw answers internal with one detail-free warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = rig({ throwInStaging: true }); r.steppedUp.add(TOKEN);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-in'), 'internal');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toBe('ccrc-server: twg: sign-in failed with a throw');
    expect(warn.mock.calls[0]).toHaveLength(1);
  });
});

describe('GET sign-in', () => {
  it('answers the state under the same owner key start used, never the url or code', async () => {
    const r = rig(); r.steppedUp.add(TOKEN);
    await r.call('POST', '/api/kit/twg/sign-in');
    const res = await r.app.inject({ method: 'GET', url: '/api/kit/twg/sign-in', headers: { cookie: COOKIE } });
    expect(res.json()).toEqual({ ok: true, state: 'waiting', expiresAt: 99 });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain(URL_SECRET);
    expect(res.body).not.toContain(CODE_SECRET);
    expect(r.ownersSeen).toEqual(r.started);
  });
  it('unwired answers none', async () => {
    const r = rig({ signInWired: false });
    expect((await r.call('GET', '/api/kit/twg/sign-in')).json).toEqual({ ok: true, state: 'none' });
  });
});

describe('POST cancel', () => {
  it('cancels the console session own flow', async () => {
    const r = rig();
    const res = await r.call('POST', '/api/kit/twg/sign-in/cancel');
    expect(res.json).toEqual({ ok: true, cancelled: true });
    expect(r.cancelled).toHaveLength(1);
  });
  it('unwired answers cancelled false', async () => {
    const r = rig({ signInWired: false });
    expect((await r.call('POST', '/api/kit/twg/sign-in/cancel')).json).toEqual({ ok: true, cancelled: false });
  });
});

describe('POST check', () => {
  it('answers signed in, signed out, and unmeasured for AUTH_INVALID, which an unsigned refresh answers too (D-10046)', async () => {
    const ok = rig({ runResult: ran('refresh', 0, '{}') });
    expect((await ok.call('POST', '/api/kit/twg/check')).json).toEqual({ ok: true, state: 'signed-in' });
    expect(ok.runs).toEqual([{ kind: 'act', act: 'refresh' }]);
    const out = rig({ runResult: ran('refresh', 77, '{"error":{"code":"AUTH_REQUIRED","statusCode":401}}') });
    expect((await out.call('POST', '/api/kit/twg/check')).json).toEqual({ ok: true, state: 'signed-out' });
    const either = rig({ runResult: ran('refresh', 77, '{"error":{"code":"AUTH_INVALID","statusCode":401}}') });
    expect((await either.call('POST', '/api/kit/twg/check')).json).toEqual({ ok: true, state: 'unmeasured' });
  });
  it('answers a refusal word', async () => {
    refusedAs(await rig({ runResult: { kind: 'busy' } }).call('POST', '/api/kit/twg/check'), 'twg-busy');
  });
  it('is not refused for sessions here, and an unwired runner answers twg-unreadable', async () => {
    const here = rig({ host: 'here' });
    expect((await here.call('POST', '/api/kit/twg/check')).status).toBe(200);
    refusedAs(await rig({ runnerWired: false }).call('POST', '/api/kit/twg/check'), 'twg-unreadable');
  });
  it('a throw answers internal', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    refusedAs(await rig({ runThrows: true }).call('POST', '/api/kit/twg/check'), 'internal');
  });
});

describe('POST sign-out', () => {
  const plant = (slot: string): void => {
    for (const d of ['config', 'cache', 'bin']) { mkdirSync(path.join(slot, d), { recursive: true }); writeFileSync(path.join(slot, d, 'f'), 'x'); }
  };
  it('runs logout, removes config/ and cache/ and leaves the other directories', async () => {
    const r = rig({ runResult: ran('logout', 0) }); plant(r.slot);
    const res = await r.call('POST', '/api/kit/twg/sign-out');
    expect(res.json).toEqual({ ok: true, loggedOut: true });
    expect(r.runs).toEqual([{ kind: 'act', act: 'logout' }]);
    expect(existsSync(path.join(r.slot, 'config'))).toBe(false);
    expect(existsSync(path.join(r.slot, 'cache'))).toBe(false);
    expect(existsSync(path.join(r.slot, 'bin', 'f'))).toBe(true);
  });
  it('logs out and removes the files inside both holds: the one that ends every sign-in (review 6539 F2) and the calls\' own', async () => {
    const r = rig({ runResult: ran('logout', 0) }); plant(r.slot);
    await r.call('POST', '/api/kit/twg/sign-out');
    expect(r.holds).toEqual(['held', 'calls held', 'calls released with config gone', 'released with config gone after 1 run']);
  });
  it('while a sign-in process still stands it answers twg-busy, runs nothing and removes nothing', async () => {
    const r = rig({ signInStands: true }); plant(r.slot);
    refusedAs(await r.call('POST', '/api/kit/twg/sign-out'), 'twg-busy');
    expect(r.runs).toEqual([]);
    expect(existsSync(path.join(r.slot, 'config'))).toBe(true);
  });
  it('while a call\'s process still stands, or the logout\'s own, it answers twg-busy and removes nothing (PR B, slice 2)', async () => {
    for (const [o, ranLogout] of [[{ callStands: true }, 0], [{ runResult: { kind: 'busy' } }, 1]] as const) {
      const r = rig(o); plant(r.slot);
      refusedAs(await r.call('POST', '/api/kit/twg/sign-out'), 'twg-busy');
      expect(r.runs).toHaveLength(ranLogout);
      for (const d of ['config', 'cache']) expect(existsSync(path.join(r.slot, d, 'f')), d).toBe(true);
    }
  });
  it('a logout that throws still removes the files and says loggedOut false', async () => {
    const r = rig({ runThrows: true }); plant(r.slot);
    expect((await r.call('POST', '/api/kit/twg/sign-out')).json).toEqual({ ok: true, loggedOut: false });
    expect(existsSync(path.join(r.slot, 'config'))).toBe(false);
  });
  it('answers with no sign-in composition wired', async () => {
    const r = rig({ signInWired: false, runResult: ran('logout', 0) }); plant(r.slot);
    expect((await r.call('POST', '/api/kit/twg/sign-out')).json).toEqual({ ok: true, loggedOut: true });
    expect(existsSync(path.join(r.slot, 'config'))).toBe(false);
  });
  it('a failed logout still removes the files and says loggedOut false', async () => {
    const r = rig({ runResult: ran('logout', 1) }); plant(r.slot);
    expect((await r.call('POST', '/api/kit/twg/sign-out')).json).toEqual({ ok: true, loggedOut: false });
    expect(existsSync(path.join(r.slot, 'config'))).toBe(false);
  });
  it('answers even when the runner is unwired', async () => {
    const r = rig({ runnerWired: false }); plant(r.slot);
    expect((await r.call('POST', '/api/kit/twg/sign-out')).json).toEqual({ ok: true, loggedOut: false });
    expect(existsSync(path.join(r.slot, 'cache'))).toBe(false);
  });
  it('a removal that throws answers twg-unreadable', async () => {
    // A slot whose parent is a file cannot be removed from: rm with force still throws ENOTDIR.
    const dir = mkTmp('ccrc-twg-routes-');
    const file = path.join(dir, 'afile');
    writeFileSync(file, 'x');
    const r = rig({ slot: file, runnerWired: false });
    refusedAs(await r.call('POST', '/api/kit/twg/sign-out'), 'twg-unreadable');
  });
});
