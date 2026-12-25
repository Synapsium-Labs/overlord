// Kit wave 23 PR B, slice 2 `twg-sign-out` (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 7.2):
// signing out waits for the calls in flight, leaves no process behind, and removes nothing while one will not end.
//
// Each case presses the real door over the real runner and the real sign-in. The binary is a stand-in, a small shell script in
// the case's own temp directory. The runner's spawn host is a stand-in too, over the server's pty spawner: a real process that
// leads its own group, so every signal is real. No real `twg` runs and nothing reaches a network. A stand-in that waits does so
// only while the file `hold` (or `hold-logout`) stands, so removing the directory ends every process a case started.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { constants as osConstants, tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import type { StdinSpawnHost } from '../../shared/spawn.mjs';
import { TWG_OP_NAMES } from '../../shared/twgManifest.js';
import { ensureTwgSlot, twgBinaryPathOf, twgSlotOf } from '../src/kit/twgBinary.js';
import { registerKitTwgRoutes, type KitTwgRouteDeps } from '../src/kit/twgRoutes.js';
import { makeTwgRunner } from '../src/kit/twgRunner.js';
import { makeTwgSignIn } from '../src/kit/twgSession.js';
import { ptySpawn } from '../src/pty.js';

// @promise OVD-S185
it.fails('a call in flight is let finish: meanwhile new calls refuse twg-busy, and only then does logout run and the files go', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-sign-out-'));
  const slot = twgSlotOf(dir);
  const hold = path.join(dir, 'hold');
  const holdLogout = path.join(dir, 'hold-logout');
  const log = path.join(dir, 'log');
  const app = Fastify({ logger: false });
  const started: Promise<unknown>[] = [];
  try {
    const script = [
      '#!/bin/sh',
      `cd '${dir}' || exit 1`,
      'case "$*" in',
      '  *logout*) if [ -e kit-twg/config/signed-in ]; then echo "logout, files there" >> log; else echo "logout, files gone" >> log; fi; while [ -e hold-logout ]; do sleep 0.05; done ;;',
      '  *refresh*) ;;',
      '  *) echo "call started" >> log; while [ -e hold ]; do sleep 0.05; done; echo "call ended" >> log ;;',
      'esac',
      "echo '{}'",
      '',
    ].join('\n');
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const binary = twgBinaryPathOf(slot, '9.9.9');
    mkdirSync(path.dirname(binary), { mode: 0o700 });
    writeFileSync(binary, script, { mode: 0o700 });
    writeFileSync(path.join(slot, 'config', 'signed-in'), 'x');
    writeFileSync(path.join(slot, 'cache', 'kept'), 'x');
    writeFileSync(hold, '');
    writeFileSync(holdLogout, '');
    writeFileSync(log, '');
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, o) => {
        const pty = ptySpawn(file, args, { name: 'xterm', cols: 200, rows: 30, env: o.env as Record<string, string> });
        return {
          pid: pty.pid,
          stdin: { on: () => undefined, end: () => undefined },
          stdout: { on: (_event, take) => pty.onData((d) => take(Buffer.from(d))) },
          stderr: { on: () => undefined },
          on: (event: string, heard: (...a: any[]) => void) => (event === 'close' ? pty.onExit((e) => heard(e.signal ? null : e.exitCode, null)) : undefined),
          kill: (signal) => pty.kill(signal),
        };
      },
    };
    const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
    const runner = makeTwgRunner({ slot, pin, host });
    const signIn = makeTwgSignIn({ slot, pin });
    registerKitTwgRoutes(app, {
      gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
      signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
      platform: () => ({ platform: 'linux', arch: 'x64' }),
    } as KitTwgRouteDeps);
    const lines = (): string[] => readFileSync(log, 'utf8').split('\n').filter((l) => l !== '');
    const call = { kind: 'op', op: TWG_OP_NAMES[0]!, inputs: {} } as const;

    const inFlight = runner.run(call);
    started.push(inFlight);
    for (const end = Date.now() + 10_000; Date.now() < end && lines().length === 0;) await new Promise((r) => setTimeout(r, 25));
    expect(lines()).toEqual(['call started']);

    const pressed = app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' }).then((r) => r);
    started.push(pressed);
    let check = { status: 0, error: '' };
    for (const end = Date.now() + 5000; Date.now() < end && check.error !== 'twg-busy';) {
      const r = await app.inject({ method: 'POST', url: '/api/kit/twg/check' });
      check = { status: r.statusCode, error: String((r.json() as { error?: string }).error) };
    }
    expect(check).toEqual({ status: REFUSAL_STATUS['twg-busy'], error: 'twg-busy' });
    expect(await runner.run(call)).toEqual({ kind: 'busy' });
    expect(lines()).toEqual(['call started']);
    expect(existsSync(path.join(slot, 'config', 'signed-in'))).toBe(true);

    rmSync(hold);
    expect(await inFlight).toMatchObject({ kind: 'ran', run: { act: 'op', exit: 0, timedOut: false } });
    // New calls go on being refused while `logout` itself runs, not only while the old call does.
    for (const end = Date.now() + 10_000; Date.now() < end && lines().length < 3;) await new Promise((r) => setTimeout(r, 25));
    expect(lines()).toEqual(['call started', 'call ended', 'logout, files there']);
    expect(await runner.run(call)).toEqual({ kind: 'busy' });
    expect(existsSync(path.join(slot, 'config', 'signed-in'))).toBe(true);

    rmSync(holdLogout);
    const answer = await pressed;
    expect({ status: answer.statusCode, body: answer.json() as unknown }).toEqual({ status: 200, body: { ok: true, loggedOut: true } });
    expect(lines()).toEqual(['call started', 'call ended', 'logout, files there']);
    expect(existsSync(path.join(slot, 'config'))).toBe(false);
    expect(existsSync(path.join(slot, 'cache'))).toBe(false);
    expect(existsSync(binary)).toBe(true);
    // The hold is not left behind: the next call is admitted.
    expect((await runner.run({ kind: 'act', act: 'refresh' })).kind).toBe('ran');
  } finally {
    rmSync(hold, { force: true });
    rmSync(holdLogout, { force: true });
    await Promise.allSettled(started);
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}, 60_000);

// @promise OVD-S185
it.fails('a call that does not finish is stopped at the run bound, its whole process group with it, before logout runs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-sign-out-'));
  const slot = twgSlotOf(dir);
  const hold = path.join(dir, 'hold');
  const log = path.join(dir, 'log');
  const app = Fastify({ logger: false });
  const started: Promise<unknown>[] = [];
  try {
    // The call and its child both ignore SIGTERM, and the child holds no pipe of the call's.
    const script = [
      '#!/bin/sh',
      `cd '${dir}' || exit 1`,
      'standing() { kill -0 "$1" 2>/dev/null || return 1; case "$(ps -o stat= -p "$1")" in Z*) return 1 ;; esac; return 0; }',
      'case "$*" in',
      '  *logout*)',
      '    call=gone; child=gone',
      '    if standing "$(cat call.pid)"; then call=standing; fi',
      '    if standing "$(cat child.pid)"; then child=standing; fi',
      '    echo "logout, call $call, child $child" >> log ;;',
      '  *)',
      "    trap '' TERM HUP",
      '    ( while [ -e hold ]; do sleep 0.05; done ) </dev/null >/dev/null 2>&1 &',
      '    echo "$!" > child.pid; echo "$$" > call.pid; echo "call started" >> log',
      '    while [ -e hold ]; do sleep 0.05; done ;;',
      'esac',
      "echo '{}'",
      '',
    ].join('\n');
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const binary = twgBinaryPathOf(slot, '9.9.9');
    mkdirSync(path.dirname(binary), { mode: 0o700 });
    writeFileSync(binary, script, { mode: 0o700 });
    writeFileSync(path.join(slot, 'config', 'signed-in'), 'x');
    writeFileSync(hold, '');
    writeFileSync(log, '');
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, o) => {
        const pty = ptySpawn(file, args, { name: 'xterm', cols: 200, rows: 30, env: o.env as Record<string, string> });
        return {
          pid: pty.pid,
          stdin: { on: () => undefined, end: () => undefined },
          stdout: { on: (_event, take) => pty.onData((d) => take(Buffer.from(d))) },
          stderr: { on: () => undefined },
          on: (event: string, heard: (...a: any[]) => void) => (event === 'close' ? pty.onExit((e) => heard(e.signal ? null : e.exitCode, null)) : undefined),
          kill: (signal) => pty.kill(signal),
        };
      },
    };
    const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
    const runner = makeTwgRunner({ slot, pin, host, boundMs: 4000 });
    const signIn = makeTwgSignIn({ slot, pin });
    registerKitTwgRoutes(app, {
      gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
      signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
      platform: () => ({ platform: 'linux', arch: 'x64' }),
    } as KitTwgRouteDeps);
    const lines = (): string[] => readFileSync(log, 'utf8').split('\n').filter((l) => l !== '');

    const inFlight = runner.run({ kind: 'op', op: TWG_OP_NAMES[0]!, inputs: {} });
    started.push(inFlight);
    for (const end = Date.now() + 3000; Date.now() < end && lines().length === 0;) await new Promise((r) => setTimeout(r, 25));
    expect(lines()).toEqual(['call started']);

    const answer = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
    expect(lines()).toEqual(['call started', 'logout, call gone, child gone']);
    expect(await inFlight).toMatchObject({ kind: 'ran', run: { act: 'op', exit: null, timedOut: true } });
    expect({ status: answer.statusCode, body: answer.json() as unknown }).toEqual({ status: 200, body: { ok: true, loggedOut: true } });
    expect(existsSync(path.join(slot, 'config'))).toBe(false);
    expect(existsSync(path.join(slot, 'cache'))).toBe(false);
  } finally {
    rmSync(hold, { force: true });
    await Promise.allSettled(started);
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}, 60_000);

// @promise OVD-S185
it.fails('a stopped call whose leader dies at once: its child, which ignores SIGTERM, is gone too before logout runs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-sign-out-'));
  const slot = twgSlotOf(dir);
  const hold = path.join(dir, 'hold');
  const log = path.join(dir, 'log');
  const app = Fastify({ logger: false });
  const started: Promise<unknown>[] = [];
  try {
    // Only the child ignores SIGTERM, and it holds no pipe of the call's: the run is answered at the leader's exit, while the child
    // stands until the SIGKILL. The child logs the start, once it ignores the signal.
    const script = [
      '#!/bin/sh',
      `cd '${dir}' || exit 1`,
      'standing() { kill -0 "$1" 2>/dev/null || return 1; case "$(ps -o stat= -p "$1")" in Z*) return 1 ;; esac; return 0; }',
      'case "$*" in',
      '  *logout*)',
      '    call=gone; child=gone',
      '    if standing "$(cat call.pid)"; then call=standing; fi',
      '    if standing "$(cat child.pid)"; then child=standing; fi',
      '    echo "logout, call $call, child $child" >> log ;;',
      '  *)',
      '    echo "$$" > call.pid',
      "    ( trap '' TERM HUP; echo \"call started\" >> log; while [ -e hold ]; do sleep 0.05; done ) </dev/null >/dev/null 2>&1 &",
      '    echo "$!" > child.pid',
      '    while [ -e hold ]; do sleep 0.05; done ;;',
      'esac',
      "echo '{}'",
      '',
    ].join('\n');
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const binary = twgBinaryPathOf(slot, '9.9.9');
    mkdirSync(path.dirname(binary), { mode: 0o700 });
    writeFileSync(binary, script, { mode: 0o700 });
    writeFileSync(path.join(slot, 'config', 'signed-in'), 'x');
    writeFileSync(hold, '');
    writeFileSync(log, '');
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, o) => {
        const pty = ptySpawn(file, args, { name: 'xterm', cols: 200, rows: 30, env: o.env as Record<string, string> });
        return {
          pid: pty.pid,
          stdin: { on: () => undefined, end: () => undefined },
          stdout: { on: (_event, take) => pty.onData((d) => take(Buffer.from(d))) },
          stderr: { on: () => undefined },
          on: (event: string, heard: (...a: any[]) => void) => (event === 'close' ? pty.onExit((e) => heard(e.signal ? null : e.exitCode, null)) : undefined),
          kill: (signal) => pty.kill(signal),
        };
      },
    };
    const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
    const runner = makeTwgRunner({ slot, pin, host, boundMs: 4000 });
    const signIn = makeTwgSignIn({ slot, pin });
    registerKitTwgRoutes(app, {
      gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
      signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
      platform: () => ({ platform: 'linux', arch: 'x64' }),
    } as KitTwgRouteDeps);
    const lines = (): string[] => readFileSync(log, 'utf8').split('\n').filter((l) => l !== '');

    const inFlight = runner.run({ kind: 'op', op: TWG_OP_NAMES[0]!, inputs: {} });
    started.push(inFlight);
    for (const end = Date.now() + 3000; Date.now() < end && lines().length === 0;) await new Promise((r) => setTimeout(r, 25));
    expect(lines()).toEqual(['call started']);

    const answer = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
    expect(lines()).toEqual(['call started', 'logout, call gone, child gone']);
    expect(await inFlight).toMatchObject({ kind: 'ran', run: { act: 'op', exit: null, timedOut: true } });
    expect({ status: answer.statusCode, body: answer.json() as unknown }).toEqual({ status: 200, body: { ok: true, loggedOut: true } });
    expect(existsSync(path.join(slot, 'config'))).toBe(false);
    expect(existsSync(path.join(slot, 'cache'))).toBe(false);
  } finally {
    rmSync(hold, { force: true });
    await Promise.allSettled(started);
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}, 60_000);

// @promise OVD-S186
it.fails('while a process of an ended sign-in will not end, sign-out answers twg-busy and removes no file, and can be pressed again', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-sign-out-'));
  const slot = twgSlotOf(dir);
  const hold = path.join(dir, 'hold');
  const log = path.join(dir, 'log');
  const app = Fastify({ logger: false });
  try {
    // The sign-in ends by itself once `finish` stands, and leaves its child in its process group.
    const script = [
      '#!/bin/sh',
      `cd '${dir}' || exit 1`,
      'case "$*" in',
      '  *logout*) echo "logout" >> log ;;',
      '  *login*)',
      "    trap '' TERM HUP",
      '    ( while [ -e hold ]; do sleep 0.05; done ) </dev/null >/dev/null 2>&1 &',
      "    printf 'Visit: https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH\\nCode: ABCD-EFGH\\nOpen in browser? [Y/n] '",
      '    while [ -e hold ] && [ ! -e finish ]; do sleep 0.05; done ;;',
      'esac',
      '',
    ].join('\n');
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const binary = twgBinaryPathOf(slot, '9.9.9');
    mkdirSync(path.dirname(binary), { mode: 0o700 });
    writeFileSync(binary, script, { mode: 0o700 });
    writeFileSync(path.join(slot, 'config', 'signed-in'), 'x');
    writeFileSync(path.join(slot, 'cache', 'kept'), 'x');
    writeFileSync(hold, '');
    writeFileSync(log, '');
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, o) => {
        const pty = ptySpawn(file, args, { name: 'xterm', cols: 200, rows: 30, env: o.env as Record<string, string> });
        return {
          pid: pty.pid,
          stdin: { on: () => undefined, end: () => undefined },
          stdout: { on: (_event, take) => pty.onData((d) => take(Buffer.from(d))) },
          stderr: { on: () => undefined },
          on: (event: string, heard: (...a: any[]) => void) => (event === 'close' ? pty.onExit((e) => heard(e.signal ? null : e.exitCode, null)) : undefined),
          kill: (signal) => pty.kill(signal),
        };
      },
    };
    const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
    const runner = makeTwgRunner({ slot, pin, host });
    // No signal reaches the group, so what is left in it will not end.
    const signIn = makeTwgSignIn({ slot, pin, killGroup: () => undefined });
    registerKitTwgRoutes(app, {
      gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
      signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
      platform: () => ({ platform: 'linux', arch: 'x64' }),
    } as KitTwgRouteDeps);

    expect((await signIn.start('owner-a')).kind).toBe('device');
    writeFileSync(path.join(dir, 'finish'), '');
    for (const end = Date.now() + 10_000; Date.now() < end && signIn.state('owner-a').state !== 'signed-in';) await new Promise((r) => setTimeout(r, 25));
    expect(signIn.state('owner-a')).toEqual({ state: 'signed-in' });

    const answer = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
    expect({ status: answer.statusCode, body: answer.json() as unknown }).toMatchObject({ status: REFUSAL_STATUS['twg-busy'], body: { error: 'twg-busy' } });
    expect(readFileSync(log, 'utf8')).toBe('');
    expect(existsSync(path.join(slot, 'config', 'signed-in'))).toBe(true);
    expect(existsSync(path.join(slot, 'cache', 'kept'))).toBe(true);

    // Pressed again while it still stands: the same answer, and nothing removed.
    const second = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
    expect({ status: second.statusCode, body: second.json() as unknown }).toMatchObject({ status: REFUSAL_STATUS['twg-busy'], body: { error: 'twg-busy' } });
    expect(readFileSync(log, 'utf8')).toBe('');
    expect(existsSync(path.join(slot, 'config', 'signed-in'))).toBe(true);
    expect(existsSync(path.join(slot, 'cache', 'kept'))).toBe(true);

    // The process ends, and a later press signs out.
    rmSync(hold);
    let again = 0;
    for (const end = Date.now() + 20_000; Date.now() < end && again !== 200;) {
      again = (await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' })).statusCode;
    }
    expect(again).toBe(200);
    expect(readFileSync(log, 'utf8')).toBe('logout\n');
    expect(existsSync(path.join(slot, 'config'))).toBe(false);
    expect(existsSync(path.join(slot, 'cache'))).toBe(false);
  } finally {
    rmSync(hold, { force: true });
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}, 60_000);

// @promise OVD-S187
it.fails('a sign-in that ended by itself and left a child: the child is stopped before logout runs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-twg-sign-out-'));
  const slot = twgSlotOf(dir);
  const hold = path.join(dir, 'hold');
  const log = path.join(dir, 'log');
  const app = Fastify({ logger: false });
  try {
    // The child ignores SIGTERM and SIGHUP, so it outlives its leader and only a SIGKILL ends it.
    const script = [
      '#!/bin/sh',
      `cd '${dir}' || exit 1`,
      'standing() { kill -0 "$1" 2>/dev/null || return 1; case "$(ps -o stat= -p "$1")" in Z*) return 1 ;; esac; return 0; }',
      'case "$*" in',
      '  *logout*) if standing "$(cat child.pid)"; then echo "logout, child standing" >> log; else echo "logout, child gone" >> log; fi ;;',
      '  *login*)',
      "    trap '' TERM HUP",
      '    ( while [ -e hold ]; do sleep 0.05; done ) </dev/null >/dev/null 2>&1 &',
      '    echo "$!" > child.pid',
      "    printf 'Visit: https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH\\nCode: ABCD-EFGH\\nOpen in browser? [Y/n] '",
      '    while [ -e hold ] && [ ! -e finish ]; do sleep 0.05; done ;;',
      'esac',
      '',
    ].join('\n');
    expect(await ensureTwgSlot(slot)).toEqual({ ok: true });
    const binary = twgBinaryPathOf(slot, '9.9.9');
    mkdirSync(path.dirname(binary), { mode: 0o700 });
    writeFileSync(binary, script, { mode: 0o700 });
    writeFileSync(path.join(slot, 'config', 'signed-in'), 'x');
    writeFileSync(hold, '');
    writeFileSync(log, '');
    const host: StdinSpawnHost = {
      signals: osConstants.signals,
      spawn: (file, args, o) => {
        const pty = ptySpawn(file, args, { name: 'xterm', cols: 200, rows: 30, env: o.env as Record<string, string> });
        return {
          pid: pty.pid,
          stdin: { on: () => undefined, end: () => undefined },
          stdout: { on: (_event, take) => pty.onData((d) => take(Buffer.from(d))) },
          stderr: { on: () => undefined },
          on: (event: string, heard: (...a: any[]) => void) => (event === 'close' ? pty.onExit((e) => heard(e.signal ? null : e.exitCode, null)) : undefined),
          kill: (signal) => pty.kill(signal),
        };
      },
    };
    const pin = { version: '9.9.9', sha256: createHash('sha256').update(script).digest('hex') };
    const runner = makeTwgRunner({ slot, pin, host });
    const signIn = makeTwgSignIn({ slot, pin });
    registerKitTwgRoutes(app, {
      gate: () => ({ pass: true, actor: { label: 'device-a', idHash8: 'aaaaaaaa' }, sessionIdHash: 'owner-a' }),
      signIn: () => signIn, runner: () => runner, slot, host: () => 'elsewhere', staging: () => undefined,
      platform: () => ({ platform: 'linux', arch: 'x64' }),
    } as KitTwgRouteDeps);

    expect((await signIn.start('owner-a')).kind).toBe('device');
    writeFileSync(path.join(dir, 'finish'), '');
    for (const end = Date.now() + 10_000; Date.now() < end && signIn.state('owner-a').state !== 'signed-in';) await new Promise((r) => setTimeout(r, 25));
    expect(signIn.state('owner-a')).toEqual({ state: 'signed-in' });

    const answer = await app.inject({ method: 'POST', url: '/api/kit/twg/sign-out' });
    expect(readFileSync(log, 'utf8')).toBe('logout, child gone\n');
    expect({ status: answer.statusCode, body: answer.json() as unknown }).toEqual({ status: 200, body: { ok: true, loggedOut: true } });
    expect(existsSync(path.join(slot, 'config'))).toBe(false);
    expect(existsSync(path.join(slot, 'cache'))).toBe(false);
  } finally {
    rmSync(hold, { force: true });
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}, 60_000);
