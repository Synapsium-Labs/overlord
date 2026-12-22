import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

// The pairing step records the fleet box's host key (`_pair_hostkey`, ccd/ccrc) under the name ssh itself looks it up
// by. The destination's own host name is looked up first, and only when known_hosts holds no key under it is ssh asked
// (`ssh -G`, which connects nowhere) for the HostName, the port and any HostKeyAlias its configuration resolves the
// destination to: a Host alias, or a fleet box on another port, otherwise found no key and answered 13. The function is
// cut from ccd/ccrc and run alone in a fixture home, against an ssh stand-in that answers `-G` and notes each call.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = readFileSync(join(REPO, 'ccd', 'ccrc'), 'utf8');
const BODY = /^_pair_hostkey\(\) \{\n[\s\S]*?\n\}\n/m.exec(SOURCE)?.[0] ?? '';

/** A fixture home with one host key in known_hosts under `entry`, and an ssh stand-in whose `-G` prints `resolved`. */
function run(dest: string, entry: string | null, resolved: string): { phk: string; calls: string[]; fp: string } {
  const home = mkTmp('pair-hostkey-');
  const keys = mkTmp('pair-hostkey-keys-');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fleet', '-f', join(keys, 'host')]).status).toBe(0);
  const pub = readFileSync(join(keys, 'host.pub'), 'utf8').trim().split(' ').slice(0, 2).join(' ');
  writeFileSync(join(home, '.ssh', 'known_hosts'), entry === null ? '' : entry + ' ' + pub + '\n', { mode: 0o600 });
  const fp = spawnSync('ssh-keygen', ['-lf', join(keys, 'host.pub')], { encoding: 'utf8' }).stdout.split(' ')[1] ?? '';
  const bin = mkTmp('pair-hostkey-bin-');
  const log = join(home, 'ssh.calls');
  writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> ' + JSON.stringify(log) + '\nprintf "%b" '
    + JSON.stringify(resolved) + '\n', { mode: 0o755 });
  const script = join(home, 'run.sh');
  writeFileSync(script, BODY + 'PAIR_DEST=' + JSON.stringify(dest) + '\n_pair_hostkey\nprintf "%s" "$PHK"\n');
  const r = spawnSyncGroup('bash', [script], {
    encoding: 'utf8', timeout: 30_000,
    env: { HOME: home, PATH: bin + ':/usr/bin:/bin', LANG: 'C' },
  });
  expect(r.status, r.stderr ?? '').toBe(0);
  return { phk: r.stdout ?? '', calls: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [], fp };
}

describe('the pairing step records the host key under the name ssh looks it up by', () => {
  it('the cut is the function', () => {
    expect(BODY).toMatch(/^_pair_hostkey\(\) \{/);
    expect(BODY).toContain('ssh-keygen -F');
  });

  it('a key under the destination\'s own name is found, and ssh is not asked', () => {
    const r = run('fleet-a', 'fleet-a', 'hostname other.example.invalid\nport 22\n');
    expect(r.phk).toBe(r.fp);
    expect(r.calls).toEqual([]);
  });

  it('a Host alias on another port: the key under [HostName]:port is found, ssh asked once with the route\'s protections', () => {
    const r = run('op@fleet-a', '[192.0.2.10]:42022', 'user op\nhostname 192.0.2.10\nport 42022\n');
    expect(r.phk).toBe(r.fp);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]).toMatch(/^-G /);
    for (const o of ['StrictHostKeyChecking=yes', 'BatchMode=yes', 'ForwardAgent=no', 'IdentityAgent=none']) expect(r.calls[0]).toContain(o);
    expect(r.calls[0]).toMatch(/-- op@fleet-a$/);
  });

  it('a Host alias on port 22: the key under its HostName alone is found', () => {
    const r = run('fleet-a', 'fleet-a.example.invalid', 'hostname fleet-a.example.invalid\nport 22\n');
    expect(r.phk).toBe(r.fp);
  });

  it('a HostKeyAlias: the key under the alias is found, whatever the port', () => {
    const r = run('fleet-a', 'fleet-key', 'hostname 192.0.2.10\nport 42022\nhostkeyalias fleet-key\n');
    expect(r.phk).toBe(r.fp);
  });

  it('no key under any of the names, or a port that is not a number: no key (the step answers 13)', () => {
    expect(run('fleet-a', null, 'hostname 192.0.2.10\nport 42022\n').phk).toBe('');
    expect(run('fleet-a', '[192.0.2.10]:22', 'hostname 192.0.2.10\nport x22\n').phk).toBe('');
    expect(run('fleet-a', 'elsewhere', 'hostname 192.0.2.10\nport 22\n').phk).toBe('');
  });
});
