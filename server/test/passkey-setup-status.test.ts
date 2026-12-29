import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { hashLine } from '../src/auth/secret.js';
import { MAX_FAILURES } from '../src/auth/ratelimit.js';
import { ChallengeStore } from '../src/auth/webauthn.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
const phrase = 'temporary fixture passphrase';
const option = '?passkeySetup=1';
const invalidConfigs = [
  ['127.0.0.1', 'http://127.0.0.1'],
  ['localhost', 'https://other.example'],
] as const;

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(apps.splice(0).map(app => app.close()));
});

async function open(rpId = 'localhost', origin = 'http://localhost:7788', authEnabled = true) {
  const home = mkTmp('ccrc-setup-status-');
  const deps = testDeps(home);
  if (authEnabled) {
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const line = await hashLine(phrase, { n: 1024, r: 8, p: 1, keylen: 32 }, 1);
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), line + '\n', { mode: 0o600 });
  }
  const app = await buildServer({
    ...deps, cfg: { ...deps.cfg, authEnabled, cookieSecure: false, rpId, origin },
  });
  apps.push(app);
  return app;
}

const login = (app: FastifyInstance, passphrase: string) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase } });

async function signIn(app: FastifyInstance) {
  const reply = await login(app, phrase);
  expect(reply.statusCode).toBe(204);
  const [cookie] = reply.cookies;
  if (!cookie) throw new Error('Missing fixture session');
  return cookie.name + '=' + cookie.value;
}

async function status(app: FastifyInstance, cookie = '', query = option) {
  const reply = await app.inject({ method: 'GET', url: '/api/auth/status' + query, headers: { cookie } });
  expect(reply.statusCode).toBe(200);
  return reply.json();
}

// These existing protections must hold even when a client requests setup status.
it('keeps setup discovery private and never starts a ceremony or consumes login attempts', async () => {
  const app = await open();
  const cookie = await signIn(app);
  const plain = { authed: true, mode: 'passphrase', passkeysEnrolled: 0 };
  const issue = vi.spyOn(ChallengeStore.prototype, 'issue');
  for (let i = 0; i <= MAX_FAILURES; i++) await status(app, cookie);
  expect(await status(app, cookie, '')).toEqual(plain);
  for (const query of ['?passkeySetup=true', '?passkeySetup=0', '?passkeySetup=1&passkeySetup=1']) {
    expect(await status(app, cookie, query)).toEqual(plain);
  }
  expect(await status(app)).toEqual({ ...plain, authed: false });
  const off = await open(undefined, undefined, false);
  expect(await status(off, cookie)).toEqual({ ...plain, mode: 'off' });
  for (let i = 0; i < MAX_FAILURES; i++) {
    expect((await login(app, 'wrong')).statusCode).toBe(401);
    await status(app, cookie);
  }
  expect(await status(app, cookie, '')).toEqual({ ...plain, mode: 'locked-out' });
  expect((await login(app, 'wrong')).statusCode).toBe(429);
  const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
  expect(logout.statusCode).toBe(204);
  expect(await status(app, cookie)).toEqual({ ...plain, mode: 'locked-out', authed: false });
  expect(issue).not.toHaveBeenCalled();
});

it('keeps registration unavailable for invalid configurations after discovery', async () => {
  for (const [rpId, origin] of invalidConfigs) {
    const app = await open(rpId, origin);
    const cookie = await signIn(app);
    await status(app, cookie);
    const start = await app.inject({ method: 'POST', url: '/api/auth/passkey/register/start', headers: { cookie } });
    expect(start.statusCode).toBe(501);
  }
});

// @promise OVD-S236
it.fails('reports setup readiness before and during passphrase lockout', async () => {
  const app = await open();
  const cookie = await signIn(app);
  const before = await status(app, cookie);
  for (let i = 0; i < MAX_FAILURES; i++) await login(app, 'wrong');
  const during = await status(app, cookie);
  expect([before, during]).toEqual(['passphrase', 'locked-out'].map(mode => ({
    authed: true, mode, passkeysEnrolled: 0, passkeySetupReady: true,
  })));
});

// @promise OVD-S237
it.fails('reports only false for an invalid relying party or mismatched configured origin', async () => {
  const readings = [];
  for (const [rpId, origin] of invalidConfigs) {
    const app = await open(rpId, origin);
    const cookie = await signIn(app);
    readings.push(await status(app, cookie));
  }
  const unavailable = { authed: true, mode: 'passphrase', passkeysEnrolled: 0, passkeySetupReady: false };
  expect(readings).toEqual([unavailable, unavailable]);
});

// @promise OVD-S238
it.fails('adds readiness only on a verified enabled session with the exact option', async () => {
  const app = await open('console.example.com', 'https://console.example.com');
  const cookie = await signIn(app);
  const plain = await status(app, cookie, '');
  expect(await status(app, cookie)).toEqual({ ...plain, passkeySetupReady: true });
});
