import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

// The pairing step records the fleet box's host key (`_pair_hostkey`, ccd/ccrc) under the route ssh itself resolves
// (review F4). ssh is asked first, always (`ssh -G`, which connects nowhere), for the HostName, the port and any
// HostKeyAlias its configuration resolves the destination to, and the key is looked up under that route alone: the
// destination's raw name is never looked up, so an alias or another port cannot bind a stale key. ssh -G failing, a route
// it cannot name, or no key under the route answers unmeasured (13), with nothing written. The function is cut from
// ccd/ccrc with the answer writer and run alone in a fixture home, against an ssh stand-in that answers `-G` and notes
// each call.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = readFileSync(join(REPO, 'ccd', 'ccrc'), 'utf8');
const BODY = /^_pair_hostkey\(\) \{\n[\s\S]*?\n\}\n/m.exec(SOURCE)?.[0] ?? '';
const SAY = /^_pair_say\(\) \{\n[\s\S]*?\n\}\n/m.exec(SOURCE)?.[0] ?? '';

/** A fixture home whose known_hosts holds one host key under each of `entries` (`other` for a second, stale key), and an
 *  ssh stand-in whose `-G` prints `resolved`, or exits 255 when it is null. */
function run(dest: string, entries: (string | [string, 'other'])[], resolved: string | null) {
  const home = mkTmp('pair-hostkey-');
  const keys = mkTmp('pair-hostkey-keys-');
  mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
  for (const k of ['host', 'other']) expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fleet', '-f', join(keys, k)]).status).toBe(0);
  const pub = (k: string): string => readFileSync(join(keys, k + '.pub'), 'utf8').trim().split(' ').slice(0, 2).join(' ');
  writeFileSync(join(home, '.ssh', 'known_hosts'), entries.map((e) => (typeof e === 'string' ? e + ' ' + pub('host') : e[0] + ' ' + pub('other')) + '\n').join(''), { mode: 0o600 });
  const fp = (k: string): string => spawnSync('ssh-keygen', ['-lf', join(keys, k + '.pub')], { encoding: 'utf8' }).stdout.split(' ')[1] ?? '';
  const bin = mkTmp('pair-hostkey-bin-');
  const log = join(bin, 'ssh.calls');
  writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> ' + JSON.stringify(log) + '\n'
    + (resolved === null ? 'echo "ssh: unreadable configuration" >&2; exit 255\n' : 'printf "%b" ' + JSON.stringify(resolved) + '\n'), { mode: 0o755 });
  const script = join(home, 'run.sh');
  writeFileSync(script, SAY + BODY + 'PAIR_VERB=connect; PAIR_JSON=0; PAIR_DEST=' + JSON.stringify(dest) + '\n_pair_hostkey\nprintf "%s" "$PHK"\n');
  const before = readdirSync(home, { recursive: true }).map(String).sort();
  const knownHosts = readFileSync(join(home, '.ssh', 'known_hosts'), 'utf8');
  const r = spawnSyncGroup('bash', [script], {
    encoding: 'utf8', timeout: 30_000,
    env: { HOME: home, PATH: bin + ':/usr/bin:/bin', LANG: 'C' },
  });
  return { code: r.status, out: r.stdout ?? '', stderr: r.stderr ?? '', phk: r.status === 0 ? r.stdout ?? '' : '',
    calls: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [], fp: fp('host'), stale: fp('other'),
    written: readdirSync(home, { recursive: true }).map(String).sort().join('\n') !== before.join('\n')
      || readFileSync(join(home, '.ssh', 'known_hosts'), 'utf8') !== knownHosts };
}

/** A refusal: 13, `unmeasured`, no key, and nothing written in the home. */
function refused(r: ReturnType<typeof run>, why: string): void {
  expect([r.code, r.out], why + ': ' + r.stderr).toEqual([13, 'unmeasured\n']);
  expect(r.written, why + ': nothing written').toBe(false);
}

describe('the pairing step records the host key under the route ssh resolves, and only there', () => {
  it('the cut is the function', () => {
    expect(BODY).toMatch(/^_pair_hostkey\(\) \{/);
    expect(BODY).toContain('ssh-keygen -F');
    expect(SAY).toContain('exit "$1"');
  });

  it('a destination that resolves to its own name: its key is found, with exactly one ssh -G call', () => {
    const r = run('fleet-a', ['fleet-a'], 'hostname fleet-a\nport 22\n');
    expect([r.code, r.phk], r.stderr).toEqual([0, r.fp]);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]).toMatch(/^-G .*-- fleet-a$/);
  });

  it('a stale key under the destination\'s own name and another under the route it resolves to: the route\'s key is bound', () => {
    const r = run('fleet-a', [['fleet-a', 'other'], '[192.0.2.10]:42022'], 'hostname 192.0.2.10\nport 42022\n');
    expect([r.code, r.phk], r.stderr).toEqual([0, r.fp]);
    expect(r.phk, 'never the stale key').not.toBe(r.stale);
    expect(r.calls).toHaveLength(1);
  });

  it('a Host alias on another port: the key under [HostName]:port is found, ssh asked once with the route\'s protections', () => {
    const r = run('op@fleet-a', ['[192.0.2.10]:42022'], 'user op\nhostname 192.0.2.10\nport 42022\n');
    expect(r.phk).toBe(r.fp);
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]).toMatch(/^-G /);
    for (const o of ['StrictHostKeyChecking=yes', 'BatchMode=yes', 'ForwardAgent=no', 'IdentityAgent=none']) expect(r.calls[0]).toContain(o);
    expect(r.calls[0]).toMatch(/-- op@fleet-a$/);
  });

  it('a Host alias on port 22: the key under its HostName alone is found', () => {
    const r = run('fleet-a', ['fleet-a.example.invalid'], 'hostname fleet-a.example.invalid\nport 22\n');
    expect(r.phk).toBe(r.fp);
  });

  it('a HostKeyAlias: the key under the alias is found, whatever the port', () => {
    const r = run('fleet-a', ['fleet-key'], 'hostname 192.0.2.10\nport 42022\nhostkeyalias fleet-key\n');
    expect(r.phk).toBe(r.fp);
  });

  // `HostKeyAlias none` names an alias called none: ssh -G prints it, and ssh then verifies against that entry alone (the
  // reviewer's measurement on OpenSSH 10.2). Only an absent field falls back to the HostName rule (the case above with
  // another port and no alias keeps that).
  it('a HostKeyAlias spelled none with a key under [HostName]:port only: unmeasured (13), nothing written', () => {
    refused(run('fleet-a', ['[192.0.2.10]:42022'], 'hostname 192.0.2.10\nport 42022\nhostkeyalias none\n'), 'the alias none has no entry');
  });

  it('a HostKeyAlias spelled none with a key under the entry none: that key is found', () => {
    const r = run('fleet-a', ['none'], 'hostname 192.0.2.10\nport 42022\nhostkeyalias none\n');
    expect([r.code, r.phk], r.stderr).toEqual([0, r.fp]);
  });

  it('ssh -G failing: unmeasured (13), nothing written, and no lookup under the raw name instead', () => {
    refused(run('fleet-a', ['fleet-a'], null), 'ssh -G exits 255');
  });

  it('a route with no host name, or a port that is not a number: unmeasured (13), nothing written', () => {
    refused(run('fleet-a', ['fleet-a'], 'port 22\n'), 'no host name');
    refused(run('fleet-a', ['fleet-a', '[192.0.2.10]:22'], 'hostname 192.0.2.10\nport x22\n'), 'port x22');
  });

  it('no key under the route: unmeasured (13), nothing written, even when the raw name or another name holds one', () => {
    refused(run('fleet-a', [], 'hostname 192.0.2.10\nport 42022\n'), 'no key anywhere');
    refused(run('fleet-a', ['fleet-a'], 'hostname 192.0.2.10\nport 42022\n'), 'a key under the raw name only');
    refused(run('fleet-a', ['elsewhere'], 'hostname 192.0.2.10\nport 22\n'), 'a key under another name only');
  });
});
