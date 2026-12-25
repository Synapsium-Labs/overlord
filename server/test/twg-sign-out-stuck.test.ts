// Kit wave 23 PR B, slice 2 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 7.2; call 7477): sign-out while
// a process of the gateway's own runs will not end. It answers `twg-busy`, runs no `logout` over a standing call, removes no file, and
// can be pressed again. The real door over the real runner and the real sign-in; the binary is a shell script in the case's own temp
// slot, and each case ends its processes by removing the file they wait on.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { constants as osConstants } from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, expect, it, vi } from 'vitest';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { TWG_OP_NAMES } from '../../shared/twgManifest.js';
import { ensureTwgSlot, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { registerKitTwgRoutes, type KitTwgRouteDeps } from '../src/kit/twgRoutes.js';
import { makeTwgRunner, type TwgRunnerDeps } from '../src/kit/twgRunner.js';
import { makeTwgSignIn } from '../src/kit/twgSession.js';
import { mkTmp } from './tmpHelpers.js';
import { until } from './twgFixture.js';

interface Rig {
  dir: string; app: FastifyInstance; runner: ReturnType<typeof makeTwgRunner>;
  log(): string[]; kept(): boolean; signOut(): Promise<{ status: number; body: unknown }>;
}

const rigs: Rig[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const r of rigs.splice(0)) { rmSync(path.join(r.dir, 'hold'), { force: true }); await r.app.close(); }
});

/** A slot with a signed-in marker, a binary whose `call` and `logout` are the case's own shell lines, and the real doors. */
async function rigOf(call: string, logout: string, over: Partial<TwgRunnerDeps>): Promise<Rig> {
  const dir = mkTmp('ccrc-twg-stuck-');
  const slot = twgSlotOf(dir);
  const script = [
    '#!/bin/sh',
    `cd '${dir}' || exit 1`,
    `case "$*" in *logout*) echo logout >> log; ${logout} ;; *) echo call >> log; ${call} ;; esac`,
    "echo '{}'",
    '',
  ].join('\n');
  expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
  const binary = twgBinaryPathOf(slot, '9.9.9');
  mkdirSync(path.dirname(binary), { mode: 0o700 });
  writeFileSync(binary, script, { mode: 0o700 });
  for (const f of ['log', 'hold', 'kit-twg/config/signed-in', 'kit-twg/cache/kept']) writeFileSync(path.join(dir, f), '');
  const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
  const runner = makeTwgRunner({ slot, pin, host: { spawn, signals: osConstants.signals }, ...over });
  const signIn = makeTwgSignIn({ slot, pin });
  const app = Fastify({ logger: false });
  registerKitTwgRoutes(app, {
    gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
    signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
    platform: () => ({ platform: 'linux', arch: 'x64' }),
  } as KitTwgRouteDeps);
  const r: Rig = {
    dir, app, runner,
    log: () => readFileSync(path.join(dir, 'log'), 'utf8').split('\n').filter((l) => l !== ''),
    kept: () => existsSync(path.join(slot, 'config', 'signed-in')) && existsSync(path.join(slot, 'cache', 'kept')),
    signOut: async () => {
      const a = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
      return { status: a.statusCode, body: a.json() as unknown };
    },
  };
  rigs.push(r);
  return r;
}

const CALL = { kind: 'op', op: TWG_OP_NAMES[0]!, inputs: {} } as const;
const BUSY = { status: REFUSAL_STATUS['twg-busy'], body: { error: 'twg-busy' } };
const DONE = { status: 200, body: { ok: true, loggedOut: true } };
const WAIT = 'while [ -e hold ]; do sleep 0.05; done';
const LEAVE_A_CHILD = `( ${WAIT} ) </dev/null >/dev/null 2>&1 &`;

it('an answered call left a process that will not end: twg-busy at each press, no logout, no file removed; then it ends and sign-out does its work', async () => {
  // No signal of the runner's reaches the group, so what the call left in it stands until the file goes.
  const r = await rigOf(LEAVE_A_CHILD, ':', { killGroup: () => undefined });
  expect(await r.runner.run(CALL)).toMatchObject({ kind: 'ran', run: { exit: 0 } });
  for (const press of ['first', 'second']) {
    expect(await r.signOut(), press).toMatchObject(BUSY);
    expect(r.log(), press).toEqual(['call']);
    expect(r.kept(), press).toBe(true);
  }
  rmSync(path.join(r.dir, 'hold'));
  expect(await r.signOut()).toEqual(DONE);
  expect(r.log()).toEqual(['call', 'logout']);
  expect(existsSync(path.join(r.dir, 'kit-twg', 'config'))).toBe(false);
}, 30_000);

it('a call in flight that outlives its bound and every signal: twg-busy, no logout, no file removed', async () => {
  const r = await rigOf(WAIT, ':', { boundMs: 400 });
  const real = process.kill.bind(process);
  // The spawner signals through the process itself, so a group no signal ends is made here: every signal to a group is dropped, and
  // the question whether it stands is not.
  vi.spyOn(process, 'kill').mockImplementation((pid, sig) => (pid < 0 && sig !== 0 ? true : real(pid, sig)));
  const inFlight = r.runner.run(CALL);
  await until(() => r.log().length === 1, 8000, 'the call to start');
  expect(await r.signOut()).toMatchObject(BUSY);
  expect(await inFlight).toMatchObject({ kind: 'ran', run: { exit: null, timedOut: true } });
  expect(r.log()).toEqual(['call']);
  expect(r.kept()).toBe(true);
}, 30_000);

it('the logout left a process that will not end: twg-busy, and no file is removed under it', async () => {
  const r = await rigOf(':', LEAVE_A_CHILD, { killGroup: () => undefined });
  expect(await r.signOut()).toMatchObject(BUSY);
  expect(r.log()).toEqual(['logout']);
  expect(r.kept()).toBe(true);
}, 30_000);
