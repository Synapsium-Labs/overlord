// Exercise Desktop's host adapter after the pipe installer and terminal finish.
// The release API, HTTPS proxy and sign-in status are simulated. Read health
// directly from the container, independently of the SSH connection.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import setup from '../../desktop/setup-host.cjs';

const { RUNNER_TEMP: temp, E2E_RUNNER_ENVIRONMENT, E2E_CASE, E2E_DISTRO } = process.env;
assert.equal(E2E_RUNNER_ENVIRONMENT, 'github-hosted');
assert.equal(E2E_CASE, 'pipe');
assert.equal(E2E_DISTRO, 'ubuntu-24.04');

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 15000 }).trim();
}
const box = (...args) => docker('exec', 'ccrc-e2e', ...args);
const host = docker('inspect', '-f', '{{.NetworkSettings.Networks.bridge.IPAddress}}', 'ccrc-e2e');
assert.match(host, /^172\.\d+\.\d+\.\d+$/);
const pub = box('cat', '/etc/ssh/ssh_host_ed25519_key.pub');
assert.match(pub, /^ssh-ed25519 [A-Za-z0-9+/=]+( [^\r\n]*)?$/);
const key = join(temp, 'e2e-key');
const assets = readdirSync(join(temp, 'e2e-release/site/releases/latest/download'));
const tag = assets.find(name => /^ccrc-v\d+\.\d+\.\d+-linux-amd64\.tar\.gz$/.test(name))
  ?.slice(5, -'-linux-amd64.tar.gz'.length);
assert.ok(tag);
const address = 'https://console.example.test';
const choice = { transport: 'ssh', host, user: 'e2e-user', address };
const signal = AbortSignal.timeout(300000);
const health = () => JSON.parse(box('curl', '-fsS', 'http://127.0.0.1:7788/health'));
const configStamp = () => box('stat', '-c', '%i:%y', '/home/e2e-user/.ccrc/ccrc.env');
const before = configStamp();
let attempts = 0;
globalThis.fetch = async url => {
  if (url === 'https://api.github.com/repos/Synapsium-Labs/overlord/releases/latest') {
    return Response.json({ tag_name: tag, assets: assets.map(name => ({ name })) });
  }
  if (url === address + '/health') return Response.json(health());
  if (url === address + '/api/auth/status') {
    if (++attempts === 1) throw new Error('Simulated lost response');
    return Response.json({ authed: false, mode: 'passphrase' });
  }
  throw new Error('Unexpected URL');
};

// Pin the key from the disposable container itself. Never replace an existing file.
const dir = join(homedir(), '.ssh');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const primary = join(dir, 'known_hosts');
const pins = existsSync(primary) ? join(dir, 'known_hosts2') : primary;
writeFileSync(pins, host + ' ' + pub + '\n', { flag: 'wx', mode: 0o600 });
try {
  for (const expected of ['incomplete', 'ready']) {
    const plan = await setup.preview(choice, signal, key);
    assert.equal(plan.hosts.length, 1);
    assert.equal(plan.hosts[0].role, 'both');
    assert.equal(plan.hosts[0].current, true);
    // No bootstrap is provided. Any attempt to reinstall fails the test.
    const result = await setup.apply(plan, signal, key);
    assert.equal(attempts, expected === 'ready' ? 2 : 1);
    assert.equal(result.status, expected);
    if (expected === 'incomplete') assert.equal(result.step, 'verify');
    else assert.equal(result.address, address);
    assert.equal(configStamp(), before);
    assert.equal(health().ok, true);
  }
} finally {
  unlinkSync(pins);
}
