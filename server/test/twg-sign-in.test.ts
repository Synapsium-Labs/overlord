// Kit wave 23, Task 6 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 4, ruling A1, Review Focus 4): the twg
// sign-in composition, run against the REAL pty spawner (node-pty) and a FIXTURE binary under the test's own temp slot. No real
// `twg` runs and nothing reaches a network. The fixture's codes are fixture codes.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TWG_ENV_NAMES } from '../../shared/twgManifest.js';
import { twgBinaryPathOf } from '../src/kit/twgBinary.js';
import { twgEnvOf } from '../src/kit/twgPolicy.js';
import { TWG_DEVICE_WINDOW_MS, makeTwgSignIn, type TwgSignIn, type TwgSignInDeps } from '../src/kit/twgSession.js';
import {
  FIXTURE_CODE, FIXTURE_URL, FIXTURE_VERSION, childPidOf, placeFixture, pidGone, recordOf, sha256Of, until,
  type FixtureOptions, type FixtureRig,
} from './twgFixture.js';
import { mkTmp } from './tmpHelpers.js';
import { writeFileSync } from 'node:fs';

const flows: TwgSignIn[] = [];
const OWNERS = ['owner-a', 'owner-b'];
let logs: Array<ReturnType<typeof vi.spyOn>> = [];

beforeEach(() => {
  logs = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'log'), vi.spyOn(console, 'error')];
});

afterEach(async () => {
  for (const f of flows.splice(0)) for (const o of OWNERS) f.cancel(o);
  // Item 10: nothing the console received carries the address or the code.
  const seen = JSON.stringify(logs.flatMap((s) => s.mock.calls));
  for (const s of logs) s.mockRestore();
  expect(seen).not.toContain(FIXTURE_CODE);
  expect(seen).not.toContain('oauth/activate');
  vi.unstubAllEnvs();
});

async function rigOf(opts: FixtureOptions): Promise<FixtureRig> {
  return placeFixture(path.join(mkTmp('ccrc-twg-signin-'), 'kit-twg'), opts);
}

function signInOf(rig: FixtureRig, extra: Partial<TwgSignInDeps> = {}): TwgSignIn {
  const s = makeTwgSignIn({ slot: rig.slot, pin: rig.pin, ...extra });
  flows.push(s);
  return s;
}

const tmpEntries = (slot: string): string[] => readdirSync(path.join(slot, 'tmp'));
const callDirGone = (slot: string) => until(() => tmpEntries(slot).length === 0, 8000, 'the call directory to be removed');

describe('twg sign-in (real pty, fixture binary)', () => {
  it('1 (A1): the binary sees exactly the seven names with twgEnvOf values, no PWD and no TERM', async () => {
    vi.stubEnv('TERM', 'xterm-256color');
    vi.stubEnv('CCRC_CANARY', 'canary-value');
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig);
    const r = await s.start('owner-a');
    expect(r.kind).toBe('device');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    expect(Object.keys(rec.env).sort()).toEqual([...TWG_ENV_NAMES].sort());
    expect(rec.env).toEqual(twgEnvOf(rig.slot, rec.env['TMPDIR']!));
    expect(rec.cwd).toBe(rec.env['TMPDIR']);
    expect(path.dirname(rec.cwd)).toBe(path.join(rig.slot, 'tmp'));
    expect(rec.env).not.toHaveProperty('PWD');
    expect(rec.env).not.toHaveProperty('TERM');
    expect(rec.env).not.toHaveProperty('CCRC_CANARY');
  });

  it('2: start answers the url, code and expiry; the binary read exactly one n', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const t0 = Date.now();
    const s = signInOf(rig, { flowMs: 60_000 });
    const r = await s.start('owner-a');
    expect(r).toMatchObject({ kind: 'device', url: FIXTURE_URL, code: FIXTURE_CODE });
    if (r.kind !== 'device') throw new Error('unreachable');
    expect(r.expiresAt).toBeGreaterThanOrEqual(t0 + 59_000);
    expect(r.expiresAt).toBeLessThanOrEqual(Date.now() + 60_000);
    const rec = await until(() => { const x = recordOf(rig); return x !== null && x.stdin.includes('n') ? x : null; }, 8000, 'the n answer');
    await new Promise((res) => setTimeout(res, 300));
    const again = recordOf(rig)!;
    expect(again.stdin.match(/n/g)).toHaveLength(1);
    expect(again.stdin).toMatch(/^n\r?\n$/);
    // state never carries the url or the code
    const st = s.state('owner-a');
    expect(st.state).toBe('waiting');
    expect(JSON.stringify(st)).not.toContain(FIXTURE_CODE);
  });

  it('3a: a trigger exit 0 reads signed-in, and the call directory is removed', async () => {
    const rig = await rigOf({ scenario: 'trigger' });
    const s = signInOf(rig);
    await s.start('owner-a');
    expect(s.state('owner-a').state).toBe('waiting');
    writeFileSync(rig.trigger, '');
    await until(() => s.state('owner-a').state === 'signed-in', 8000, 'signed-in');
    await callDirGone(rig.slot);
    // a later start by anyone is not busy
    expect(s.state('owner-b')).toEqual({ state: 'none' });
  });

  it('3b: [login_timeout] reads timed-out, call directory removed', async () => {
    const rig = await rigOf({ scenario: 'timeout' });
    const s = signInOf(rig);
    await s.start('owner-a');
    await until(() => s.state('owner-a').state === 'timed-out', 8000, 'timed-out');
    await callDirGone(rig.slot);
  });

  it('3c: the flow bound kills the group and reads timed-out', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig, { flowMs: 700 });
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    await until(() => s.state('owner-a').state === 'timed-out', 8000, 'timed-out');
    await until(() => pidGone(rec.pid), 5000, 'the process to be gone');
    await callDirGone(rig.slot);
  });

  it('4: cancel kills the group and the owner reads none', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig);
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    expect(s.cancel('owner-b')).toBe(false);
    expect(s.state('owner-a').state).toBe('waiting');
    expect(s.cancel('owner-a')).toBe(true);
    expect(s.state('owner-a')).toEqual({ state: 'none' });
    await until(() => pidGone(rec.pid), 5000, 'the process to be gone');
    await callDirGone(rig.slot);
    expect(s.cancel('owner-a')).toBe(false);
  });

  it('5: a second start is twg-busy; another owner reads none while the first is waiting', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig);
    await s.start('owner-a');
    expect(await s.start('owner-b')).toEqual({ kind: 'refused', word: 'twg-busy' });
    expect(await s.start('owner-a')).toEqual({ kind: 'refused', word: 'twg-busy' });
    expect(s.state('owner-b')).toEqual({ state: 'none' });
    expect(s.state('owner-a').state).toBe('waiting');
  });

  it('5b: two starts at once, one runs and one is busy', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig);
    const [x, y] = await Promise.all([s.start('owner-a'), s.start('owner-b')]);
    expect([x.kind, y.kind].sort()).toEqual(['device', 'refused']);
  });

  it('6: another host, or a code that differs, is twg-sign-in-unreadable and the process is gone', async () => {
    for (const bad of [
      { visit: `https://evil.example/oauth/activate?user_code=${FIXTURE_CODE}` },
      { code: 'WXYZ-2345' },
    ]) {
      const rig = await rigOf({ scenario: 'sleep', ...bad });
      const s = signInOf(rig);
      expect(await s.start('owner-a')).toEqual({ kind: 'refused', word: 'twg-sign-in-unreadable' });
      const rec = await until(() => recordOf(rig), 8000, 'the record');
      await until(() => pidGone(rec.pid), 5000, 'the process to be gone');
      expect(s.state('owner-a').state === 'none' || s.state('owner-a').state === 'failed').toBe(true);
      await callDirGone(rig.slot);
      // the slot is free again
      expect(await s.start('owner-b')).toMatchObject({ kind: 'refused', word: 'twg-sign-in-unreadable' });
    }
  });

  it('7: no prompt within promptMs is twg-sign-in-unreadable and the process is gone', async () => {
    const rig = await rigOf({ scenario: 'silent' });
    const s = signInOf(rig, { promptMs: 300 });
    expect(await s.start('owner-a')).toEqual({ kind: 'refused', word: 'twg-sign-in-unreadable' });
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    await until(() => pidGone(rec.pid), 5000, 'the process to be gone');
    await callDirGone(rig.slot);
  });

  it('7b: plain error text and exit 1 with no prompt is twg-unreadable, to the start and to the state', async () => {
    const rig = await rigOf({ scenario: 'refused' });
    const s = signInOf(rig);
    expect(await s.start('owner-a')).toEqual({ kind: 'refused', word: 'twg-unreadable' });
    expect(s.state('owner-a')).toEqual({ state: 'failed', word: 'twg-unreadable' });
    await callDirGone(rig.slot);
  });

  it('8: an unplaced binary and changed bytes are refused with their own words', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const wrongPin = { version: rig.pin.version, sha256: sha256Of('other bytes') };
    expect(await signInOf({ ...rig, pin: wrongPin }).start('owner-a')).toEqual({ kind: 'refused', word: 'twg-binary-mismatch' });
    const other = { ...rig, pin: { version: '1.0.0-absent', sha256: rig.pin.sha256 } };
    expect(await signInOf(other).start('owner-a')).toEqual({ kind: 'refused', word: 'twg-binary-unplaced' });
    expect(twgBinaryPathOf(rig.slot, FIXTURE_VERSION)).toContain(FIXTURE_VERSION);
    expect(tmpEntries(rig.slot)).toEqual([]);
  });

  // Review 6539 F6: a stop is the whole group's, and its SIGKILL is not called off when the leader has gone (D-5621).
  it('9: a group member that ignores SIGTERM is gone too, after the leader', async () => {
    const rig = await rigOf({ scenario: 'stubborn' });
    const s = signInOf(rig);
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    const child = await until(() => childPidOf(rig), 8000, 'the child to be ready');
    expect(s.cancel('owner-a')).toBe(true);
    await until(() => pidGone(rec.pid), 5000, 'the leader to be gone');
    // The premise: it outlived the SIGTERM that ended the leader.
    expect(pidGone(child)).toBe(false);
    await until(() => pidGone(child), 6000, 'the stubborn child to be gone');
  }, 30_000);
});

describe('what is left of an ended sign-in (PR B, slice 2)', () => {
  it('a group that is empty at the leader\'s end is never signalled', async () => {
    const rig = await rigOf({ scenario: 'trigger' });
    const sent: string[] = [];
    const s = signInOf(rig, { killGroup: (_pid, sig) => { sent.push(sig); } });
    await s.start('owner-a');
    writeFileSync(rig.trigger, '');
    await until(() => s.state('owner-a').state === 'signed-in', 8000, 'signed-in');
    expect(await s.withNone(async () => 'acted')).toEqual({ kind: 'done', value: 'acted' });
    expect(sent).toEqual([]);
  });

  it('the SIGKILL owed to a stopped group is called off once nothing of it is left, since its number may be another program\'s by then', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const sent: string[] = [];
    const s = signInOf(rig, { killGroup: (pid, sig) => { sent.push(sig); process.kill(-pid, sig); } });
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    s.cancel('owner-a');
    await until(() => pidGone(rec.pid), 1500, 'the leader to be gone');
    await new Promise((res) => setTimeout(res, 2300));
    expect(sent).toEqual(['SIGTERM']);
  });

  it('a child left behind by a sign-in that ended by itself is stopped with no sign-out asked', async () => {
    const rig = await rigOf({ scenario: 'stubborn' });
    const s = signInOf(rig);
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    const child = await until(() => childPidOf(rig), 8000, 'the child to be ready');
    process.kill(rec.pid, 'SIGKILL');
    await until(() => s.state('owner-a').state === 'failed', 5000, 'the sign-in to end');
    expect(pidGone(child), 'the premise: the child outlived its leader').toBe(false);
    await until(() => pidGone(child), 6000, 'the child to be gone');
  }, 30_000);
});

// Review 6539 F4: the console counts the code down, so what it is told is the code's own window, not the server's flow bound.
describe('the device code\'s window', () => {
  it('is 300 s from the prompt (wave 22, 4d), inside the flow bound', async () => {
    expect(TWG_DEVICE_WINDOW_MS).toBe(300_000);
    const rig = await rigOf({ scenario: 'sleep' });
    const t0 = Date.now();
    const s = signInOf(rig);
    const r = await s.start('owner-a');
    if (r.kind !== 'device') throw new Error('no device prompt');
    expect(r.expiresAt).toBeGreaterThanOrEqual(t0 + 300_000);
    expect(r.expiresAt).toBeLessThanOrEqual(Date.now() + 300_000);
    expect(s.state('owner-a')).toEqual({ state: 'waiting', expiresAt: r.expiresAt });
  });

  it('is not known before the prompt is read', async () => {
    const rig = await rigOf({ scenario: 'silent' });
    const s = signInOf(rig, { promptMs: 5000 });
    const started = s.start('owner-a');
    await until(() => recordOf(rig), 4000, 'the record');
    expect(s.state('owner-a')).toEqual({ state: 'waiting', expiresAt: null });
    s.cancel('owner-a');
    await started;
  });
});

// Review 6539 F2: sign-out's hold. Every sign-in still running is ended before the files go, whoever began it, and none starts
// meanwhile.
describe('withNone', () => {
  it('ends another session\'s sign-in, and acts only once its whole group is gone', async () => {
    const rig = await rigOf({ scenario: 'stubborn' });
    const s = signInOf(rig);
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    const child = await until(() => childPidOf(rig), 8000, 'the child to be ready');
    const out = await s.withNone(async () => {
      // A killed child nobody has reaped yet still has a pid, so it is asked for with a short wait.
      await until(() => pidGone(rec.pid) && pidGone(child), 1500, 'the whole group to be gone');
      return { again: await s.start('owner-b') };
    });
    expect(out).toEqual({ kind: 'done', value: { again: { kind: 'refused', word: 'twg-busy' } } });
    expect(s.state('owner-a')).toEqual({ state: 'none' });
    expect((await s.start('owner-b')).kind).toBe('device');
  }, 30_000);

  it('a cancelled sign-in whose leader is gone still counts while its SIGKILL is owed to the group', async () => {
    const rig = await rigOf({ scenario: 'stubborn' });
    const s = signInOf(rig);
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    const child = await until(() => childPidOf(rig), 8000, 'the child to be ready');
    s.cancel('owner-a');
    await until(() => pidGone(rec.pid), 1500, 'the leader to be gone');
    expect(pidGone(child)).toBe(false);
    expect(await s.withNone(async () => { await until(() => pidGone(child), 800, 'the child to be gone'); return 'acted'; }))
      .toEqual({ kind: 'done', value: 'acted' });
  }, 30_000);

  it('a sign-in still being prepared starts nothing', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const spawned: string[] = [];
    const s = signInOf(rig, { spawnPty: (file) => { spawned.push(file); throw new Error('unreached'); } });
    const starting = s.start('owner-a');
    expect(await s.withNone(async () => 'acted')).toEqual({ kind: 'done', value: 'acted' });
    expect(await starting).toEqual({ kind: 'refused', word: 'twg-busy' });
    expect(spawned).toEqual([]);
    expect(tmpEntries(rig.slot)).toEqual([]);
  });

  it('answers busy and does not act while a process that was ended before still stands', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const sent: string[] = [];
    let dropped = true;
    const s = signInOf(rig, { killGroup: (pid, sig) => { sent.push(sig); if (!dropped) process.kill(-pid, sig); } });
    await s.start('owner-a');
    const rec = await until(() => recordOf(rig), 8000, 'the record');
    s.cancel('owner-a');
    let acted = false;
    expect(await s.withNone(async () => { acted = true; })).toEqual({ kind: 'busy' });
    expect(acted).toBe(false);
    expect(sent).toContain('SIGKILL');
    process.kill(-rec.pid, 'SIGKILL');
    await until(() => pidGone(rec.pid), 5000, 'the process to be gone');
    // The hold is not left behind: another acts, and a fresh sign-in starts, which a hold still counted would refuse.
    expect(await s.withNone(async () => 'acted')).toEqual({ kind: 'done', value: 'acted' });
    dropped = false;
    expect((await s.start('owner-b')).kind).toBe('device');
  }, 30_000);

  it('a sign-in that finished before is no longer read as signed in', async () => {
    const rig = await rigOf({ scenario: 'trigger' });
    const s = signInOf(rig);
    await s.start('owner-a');
    writeFileSync(rig.trigger, '');
    await until(() => s.state('owner-a').state === 'signed-in', 8000, 'the sign-in');
    await s.withNone(async () => undefined);
    expect(s.state('owner-a')).toEqual({ state: 'none' });
  });

  it('a start whose flow was stopped does not free the start that took its place', async () => {
    const rig = await rigOf({ scenario: 'silent' });
    const s = signInOf(rig, { promptMs: 5000 });
    const first = s.start('owner-a');
    await until(() => recordOf(rig), 4000, 'the record');
    s.cancel('owner-a');
    const second = s.start('owner-b');
    await first;
    expect(await s.start('owner-c')).toEqual({ kind: 'refused', word: 'twg-busy' });
    await until(() => s.cancel('owner-b'), 4000, 'the second flow to run');
    await second;
  });

  it('a throw in the act is thrown on, and the hold is not left behind', async () => {
    const rig = await rigOf({ scenario: 'sleep' });
    const s = signInOf(rig);
    await expect(s.withNone(async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect((await s.start('owner-a')).kind).toBe('device');
  });
});
