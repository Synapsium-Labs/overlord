// Settings plan S6, Task 1: the `settings-write` op's spawn port (`agent/src/settingsOp.ts`), the SEVENTH wire-triggered
// spawn. These cases run the module's `runSettingsWriteOp` against a recorder and, for the real port, a bash stub at
// `<fixture>/.local/bin/ccrc` with the process's PATH and HOME contained. No case touches the live `$HOME`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  SETTINGS_WRITE_SPAWN_BOUNDS, makeSettingsWriteSpawn, runSettingsWriteOp, type SettingsWriteOpSpawn, type SettingsWriteSpawnOutcome,
} from '../src/settingsOp.js';
import { modelsEnv } from '../src/modelsop.js';
import { updateLauncherPath } from '../../shared/agent-protocol.js';
import {
  SETTINGS_WRITE_KILL_GRACE_MS, SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES, SETTINGS_WRITE_SPAWN_TIMEOUT_MS, buildSettingsWriteArgv,
} from '../../shared/settings-write.js';
import { makeFixture } from './helpers.js';

function recorder(answer: SettingsWriteSpawnOutcome = { kind: 'exited', code: 0, stdout: 'written: x\n' }) {
  const calls: Array<[string, readonly string[], unknown]> = [];
  const spawn: SettingsWriteOpSpawn = async (file, argv, bounds) => { calls.push([file, argv, bounds]); return answer; };
  return { calls, spawn };
}
const KEY = 'CCRC_EXAMPLE_KEY';

describe('runSettingsWriteOp with a recording port', () => {
  it('bounds are the protocol constants', () => {
    expect(SETTINGS_WRITE_SPAWN_BOUNDS).toEqual({
      timeoutMs: SETTINGS_WRITE_SPAWN_TIMEOUT_MS, killGraceMs: SETTINGS_WRITE_KILL_GRACE_MS, maxOutputBytes: SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES,
    });
    expect(Object.isFrozen(SETTINGS_WRITE_SPAWN_BOUNDS)).toBe(true);
  });

  it.each([
    ['show', {}], ['set', { key: KEY, value: '5m', expect: '1m' }], ['set', { key: KEY, unset: true, expect: '1m' }],
  ] as const)('%s %j spawns the absolute launcher with exactly the built argv', async (sub, fields) => {
    const rec = recorder();
    const built = buildSettingsWriteArgv(sub, fields);
    expect(built.ok).toBe(true);
    const out = await runSettingsWriteOp(rec.spawn, '/h', sub, fields);
    expect(out).toEqual({ kind: 'exited', code: 0, stdout: 'written: x\n' });
    expect(rec.calls).toEqual([[updateLauncherPath('/h'), built.ok ? built.argv : [], SETTINGS_WRITE_SPAWN_BOUNDS]]);
  });

  it('a builder refusal answers refused and spawns nothing', async () => {
    const rec = recorder();
    expect(await runSettingsWriteOp(rec.spawn, '/h', 'set', { key: 'nope', value: 'v', expect: '' })).toEqual({ kind: 'refused', why: 'bad-key' });
    expect(await runSettingsWriteOp(rec.spawn, '/h', 'apply', {})).toEqual({ kind: 'refused', why: 'bad-sub' });
    expect(rec.calls).toEqual([]);
  });

  it('a home the launcher path refuses answers not-started and spawns nothing', async () => {
    const rec = recorder();
    expect(await runSettingsWriteOp(rec.spawn, 'relative/home', 'show', {})).toEqual({ kind: 'not-started' });
    expect(rec.calls).toEqual([]);
  });

  it.each([[{ kind: 'timeout' }], [{ kind: 'too-large' }], [{ kind: 'not-started' }], [{ kind: 'exited', code: 1, stdout: '' }]] as const)(
    'the port answer %j passes through unchanged', async (answer) => {
      expect(await runSettingsWriteOp(recorder(answer).spawn, '/h', 'show', {})).toEqual(answer);
    });
});

describe('the real port over a stub launcher', () => {
  const saved: Record<string, string | undefined> = {};
  const KEYS = ['PATH', 'HOME', 'CCRC_AGENT_TOKEN'] as const;
  let home = '';
  beforeEach(() => {
    for (const k of KEYS) saved[k] = process.env[k];
    home = makeFixture().home;
    process.env.PATH = path.dirname(process.execPath) === '/bin' ? '/usr/bin:/bin' : '/bin:/usr/bin';
    process.env.HOME = home;
    process.env.CCRC_AGENT_TOKEN = ['planted', 'agent', 'bearer'].join('-');
  });
  afterEach(() => {
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  function plant(body: string): void {
    const bin = path.join(home, '.local', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, 'ccrc'), `#!/bin/bash\n${body}\n`);
    chmodSync(path.join(bin, 'ccrc'), 0o755);
  }

  it("the child's environ is exactly HOME, LANG, PATH (led by this node's directory), argv is the built one, stdin empty", async () => {
    plant([
      `printf '%s\\n' "$@" > '${home}/argv'`,
      `compgen -e | sort > '${home}/envnames'`,
      `printf '%s' "$PATH" > '${home}/path'`,
      `cat > '${home}/stdin'`,
      `echo 'written: ok'`,
    ].join('\n'));
    const out = await runSettingsWriteOp(makeSettingsWriteSpawn(modelsEnv(home)), home, 'set', { key: KEY, value: '5m', expect: '' });
    expect(out).toEqual({ kind: 'exited', code: 0, stdout: 'written: ok\n' });
    expect(readFileSync(path.join(home, 'argv'), 'utf8')).toBe(`settings\nset\n${KEY}\n5m\n--expect\n\n--from\nconsole\n`);
    const names = readFileSync(path.join(home, 'envnames'), 'utf8').trim().split('\n').filter((n) => !['OLDPWD', 'PWD', 'SHLVL', '_'].includes(n));
    expect(names).toEqual(['HOME', 'LANG', 'PATH']);
    expect(readFileSync(path.join(home, 'path'), 'utf8').split(':')[0]).toBe(path.dirname(process.execPath));
    expect(readFileSync(path.join(home, 'stdin'), 'utf8')).toBe('');
  });

  it('stdout past the cap is too-large', async () => {
    plant(`head -c ${SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES + 1024} /dev/zero | tr '\\0' 'x'`);
    expect(await runSettingsWriteOp(makeSettingsWriteSpawn(modelsEnv(home)), home, 'show', {})).toEqual({ kind: 'too-large' });
  });

  it('a missing launcher is not-started', async () => {
    expect(await runSettingsWriteOp(makeSettingsWriteSpawn(modelsEnv(home)), home, 'show', {})).toEqual({ kind: 'not-started' });
  });

  it('a spawn bound shorter than the child answers timeout', async () => {
    plant('sleep 5');
    const out = await runSettingsWriteOp(makeSettingsWriteSpawn(modelsEnv(home)), home, 'show', {},
      { timeoutMs: 200, killGraceMs: 200, maxOutputBytes: SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES });
    expect(out).toEqual({ kind: 'timeout' });
  });
});
