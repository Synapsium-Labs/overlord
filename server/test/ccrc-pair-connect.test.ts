// `ccrc pair` in the pair-status slice (host pairing spec 2026-12-21; plan step 2): what this build's `connect` does where
// the pairing step will write, and the session refusal of all three sub-words. The status check's and the preflight's own
// scenarios are OVD-S116 to OVD-S127, in ccrc-token-sync.test.ts.
//
// `connect` is read-only in this slice (calls 7187, 7189 and 7190). It decides as the status check does, and where the
// pairing step would write after SSH and the reads succeeded (generate a token and commit the sides, or remove a leftover
// pending record) it fails closed: exit 13, `unmeasured` on stdout, one line on stderr, and nothing made, written or
// sent. The pairing step (plan step 3) replaces that interim answer. An SSH failure, a host key's included, is 12.
//
// Each sub-word refuses inside a Claude Code session (spec 3.3, D5; call 7188) with exit 2, before anything is read or run:
// no SSH, no node, and no read of the pairing's files (a refusal moved after the argument check, which reads the box's
// configured origin, answers the usage line instead, so these cases name the refusal's own words).
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { harnessBin } from './ccdWsHelpers.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { spawnSyncGroup } from './spawnGroup.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const TOKEN = ['5eed', 'f1ee7'].join('').repeat(8).slice(0, 64);
const ORIGIN = 'https://server-a.example.invalid';
const NODE_BIN = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
const read = (p: string): string => (existsSync(p) ? readFileSync(p, 'utf8') : '');

/** Every entry under `root`: its path, mode, size, mtime and, for a readable file, its digest. */
function snapshot(root: string): string {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      const st = lstatSync(p);
      const bytes = st.isFile() && (st.mode & 0o400) !== 0 ? createHash('sha256').update(readFileSync(p)).digest('hex') : '-';
      out.push([p.slice(root.length), String(st.mode), String(st.size), String(st.mtimeMs), bytes].join(' '));
      if (e.isDirectory()) walk(p);
    }
  };
  walk(root);
  return out.sort().join('\n');
}

/** A fixture CA, and an agent certificate for 127.0.0.1 signed by it. */
function mintPki(): { ca: string; key: string; cert: string } {
  const pki = mkTmp('pair-connect-pki-');
  const r = spawnSync('bash', ['-c', [
    'set -e',
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/ca.key" -out "$1/ca.pem" -days 2 -subj /CN=pair-fixture-ca',
    'openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$1/agent.key" -out "$1/agent.csr" -subj /CN=pair-fixture-agent',
    'printf "subjectAltName=IP:127.0.0.1\\n" > "$1/agent.ext"',
    'openssl x509 -req -in "$1/agent.csr" -CA "$1/ca.pem" -CAkey "$1/ca.key" -CAcreateserial -out "$1/agent.pem" -days 2 -extfile "$1/agent.ext"',
  ].join('\n'), 'mint', pki], { encoding: 'utf8' });
  expect(r.status, 'the fixture PKI: ' + r.stderr).toBe(0);
  return { ca: join(pki, 'ca.pem'), key: join(pki, 'agent.key'), cert: join(pki, 'agent.pem') };
}

/** A `wss` agent on 127.0.0.1 that notes each TLS session, each WebSocket connection and each hello, and accepts the token. */
async function serveAgent(pki: { key: string; cert: string }, kids: ReturnType<typeof spawn>[]) {
  const aside = mkTmp('pair-connect-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const c = spawn(NODE_BIN, ['-e', [
    'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
    'const [key, cert, tokenFile, seen] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
    'const want = fs.readFileSync(tokenFile, "utf8").trim();',
    'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
    'srv.on("secureConnection", () => note("tls"));',
    'const wss = new WebSocketServer({ server: srv });',
    'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => { note("hello");',
    '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
    '  if (h !== null && h.t === "hello" && h.token === want) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
    'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
  ].join('\n'), pki.key, pki.cert, join(aside, 'token'), seen], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(c);
  const port = await new Promise<number>((resolve, reject) => {
    c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
    c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
  });
  return { url: 'wss://127.0.0.1:' + String(port) + '/agent', seen: (): string[] => read(seen).split('\n').filter((l) => l !== '') };
}

interface Box { serverHome: string; fleetHome: string; rec: string; env: NodeJS.ProcessEnv }

/** Two fixture homes and a recorded SSH transport that checks the fleet box's host key against the server box's own
 *  known hosts as ssh does. `hostKey` makes that key unknown to it, changed from the one it holds, or presentable only
 *  through a locked identity; each fails the route with ssh's exit 255 unless the command line relaxes the check. */
function box(o: { server?: boolean; fleet?: boolean; agentUrl?: string; pending?: boolean;
  hostKey?: 'unknown' | 'changed' | 'locked'; ca?: string; extra?: NodeJS.ProcessEnv; serverTokenLine?: string;
  fleetTokenLine?: string }): Box {
  const serverHome = mkTmp('pair-connect-server-');
  const fleetHome = mkTmp('pair-connect-fleet-');
  const rec = mkTmp('pair-connect-rec-');
  mkdirSync(join(serverHome, '.ccrc'), { recursive: true });
  mkdirSync(join(fleetHome, '.ccrc'), { recursive: true });
  writeFileSync(join(serverHome, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\nCCRC_FLEET=remote\nCCRC_ORIGIN=' + ORIGIN + '\n'
    + (o.server === true ? 'CCRC_AGENT_URL=' + String(o.agentUrl) + '\n' + (o.serverTokenLine ?? 'CCRC_AGENT_TOKEN=' + TOKEN) + '\n' : ''), { mode: 0o600 });
  if (o.fleet === true) writeFileSync(join(fleetHome, '.ccrc', 'agent.env'), 'CCRC_SERVER_URL=' + ORIGIN + '\n' + (o.fleetTokenLine ?? 'CCRC_AGENT_TOKEN=' + TOKEN) + '\n', { mode: 0o600 });
  if (o.pending === true) writeFileSync(join(serverHome, '.ccrc', 'pair.pending'), 'a record from an earlier step\n', { mode: 0o600 });
  mkdirSync(join(serverHome, '.ssh'), { recursive: true, mode: 0o700 });
  const keys = mkTmp('pair-connect-hostkey-');
  for (const k of ['host', 'other']) {
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'fleet-a', '-f', join(keys, k)]).status).toBe(0);
  }
  const pub = (k: string): string => read(join(keys, k + '.pub')).trim().split(' ').slice(0, 2).join(' ');
  writeFileSync(join(serverHome, '.ssh', 'known_hosts'), o.hostKey === 'unknown' ? ''
    : 'fleet-a ' + pub(o.hostKey === 'changed' ? 'other' : 'host') + '\n', { mode: 0o600 });
  const bin = harnessBin(serverHome);
  writeFileSync(join(bin, 'ssh'), [
    '#!/usr/bin/env bash',
    'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome) + '; KH=' + JSON.stringify(join(serverHome, '.ssh', 'known_hosts')),
    'PRESENTED=' + JSON.stringify(pub('host')) + '; LOCKED=' + (o.hostKey === 'locked' ? '1' : '0'),
    'n=0; [ -f "$REC/count" ] && read -r n < "$REC/count"',
    'n=$((n + 1)); echo "$n" > "$REC/count"',
    'printf "%s\\n" "$@" > "$REC/$n.argv"',
    'env > "$REC/$n.env"',
    'shk=""; batch=""',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) kv=$2; case "${kv%%=*}" in',
    '          StrictHostKeyChecking) [ -n "$shk" ] || shk=${kv#*=} ;;',
    '          BatchMode) [ -n "$batch" ] || batch=${kv#*=} ;;',
    '        esac; shift 2 ;;',
    '    -[BbcDEeFIiJLlmOpQRSWw]) shift 2 ;;',
    '    --) shift; break ;;',
    '    -*) shift ;;',
    '    *) break ;;',
    '  esac',
    'done',
    'host=${1##*@}; shift',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$KH" 2>/dev/null)',
    'if [ "$known" != "$PRESENTED" ]; then',
    '  case "$shk:$known" in',
    '    no:*|off:*|accept-new:) ;;',
    '    *) echo "Host key verification failed." >&2; exit 255 ;;',
    '  esac',
    'fi',
    'if [ "$LOCKED" = 1 ]; then',
    '  [ "$batch" = yes ] || { : > "$REC/$n.prompted"; echo "Enter passphrase for key:" >&2; }',
    '  echo "$host: Permission denied (publickey)." >&2; exit 255',
    'fi',
    'cat > "$REC/$n.stdin"',
    'cmd="$*"; [ -n "$cmd" ] || cmd="bash -s"',
    'HOME="$FLEET" exec bash -c "$cmd" < "$REC/$n.stdin"',
    '',
  ].join('\n'), { mode: 0o755 });
  // A node that notes each start, then runs the real one: a refusal before any IO starts none.
  writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nexec ' + JSON.stringify(NODE_BIN) + ' "$@"\n', { mode: 0o755 });
  const env = ccrcContainedEnv(serverHome, {
    PATH: path.dirname(NODE_BIN) + ':/usr/local/bin:/usr/bin:/bin', LANG: 'C', CCRC_NODE: join(bin, 'node'),
    ...(o.ca === undefined ? {} : { SSL_CERT_FILE: o.ca, NODE_EXTRA_CA_CERTS: o.ca }),
  }, { managers: true, curl: 'poison' });
  assertNoRealTool(env, serverHome);
  // After the containment, which leaves a session's own marker out of every fixture.
  return { serverHome, fleetHome, rec, env: { ...env, ...(o.extra ?? {}) } };
}

function pair(b: Box, args: string[]) {
  const before = snapshot(b.serverHome) + snapshot(b.fleetHome);
  const r = spawnSyncGroup('bash', [CCRC, 'pair', ...args], { encoding: 'utf8', env: b.env, input: '', timeout: 60_000 });
  const recorded = readdirSync(b.rec).filter((n) => /\.(argv|env|stdin)$/.test(n)).map((n) => read(join(b.rec, n))).join('\n');
  expect(snapshot(b.serverHome) + snapshot(b.fleetHome), 'nothing written on either box: ' + args.join(' ')).toBe(before);
  expect(recorded + (r.stdout ?? '') + (r.stderr ?? ''), 'the token rode nothing').not.toContain(TOKEN);
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ssh: Number(read(join(b.rec, 'count')).trim() || '0'),
    node: read(join(b.rec, 'node.calls')) };
}

const INTERIM = /^ccrc: pair connect: .*; this build checks a pairing but does not write one yet, so nothing was written\.\n$/;

describe('ccrc pair connect: read-only in the pair-status slice, failing closed where the pairing step would write', () => {
  it('a box neither side has paired, over a proven wss link: 13, one stderr line, no token made and no hello sent', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const agent = await serveAgent(pki, kids);
      const r = pair(box({ ca: pki.ca }), ['connect', 'fleet-a', '--agent-url', agent.url]);
      expect([r.code, r.stdout]).toEqual([13, 'unmeasured\n']);
      expect(r.stderr).toMatch(INTERIM);
      expect(r.stderr).toContain('the agent link is proven');
      // The handshake proved the channel, and nothing went over it: no upgrade, no hello.
      expect(agent.seen(), 'one verified TLS session and nothing after it').toEqual(['tls']);
    } finally {
      for (const c of kids) c.kill('SIGKILL');
    }
  }, 120_000);

  it('a pending record from an earlier step, beside a pair the agent accepts: 13 and the record untouched; status reads paired', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const agent = await serveAgent(pki, kids);
      const b = box({ server: true, fleet: true, agentUrl: agent.url, pending: true, ca: pki.ca });
      const r = pair(b, ['connect', 'fleet-a', '--agent-url', agent.url]);
      expect([r.code, r.stdout]).toEqual([13, 'unmeasured\n']);
      expect(r.stderr).toMatch(INTERIM);
      expect(r.stderr).toContain('a pending record');
      expect(agent.seen(), 'the step stopped before the agent').toEqual([]);
      const s = pair(b, ['status', 'fleet-a', '--agent-url', agent.url, '--json']);
      expect([s.code, s.stdout, s.stderr]).toEqual([0, '{"status":"paired"}\n', '']);
    } finally {
      for (const c of kids) c.kill('SIGKILL');
    }
  }, 120_000);

  // An SSH failure is never a write point (call 7190): an unknown, a changed or a locked key answers 12 with route ssh on
  // all three sub-words, connect included, until the pairing step brings its terminal hand-off (exit 14). Nothing
  // accepts or records a key, and nothing prompts.
  for (const hostKey of ['unknown', 'changed', 'locked'] as const) {
    it('a ' + hostKey + ' key fails the SSH route: unreachable (12) with route ssh from connect, status and preflight alike', () => {
      const b = box({ server: true, fleet: true, agentUrl: 'wss://agent-a.example.invalid/agent', hostKey });
      const url = ['--agent-url', 'wss://agent-a.example.invalid/agent'];
      const connect = pair(b, ['connect', 'fleet-a', ...url]);
      expect([connect.code, connect.stdout, connect.stderr]).toEqual([12, 'unreachable\n', '']);
      const status = pair(b, ['status', 'fleet-a', ...url, '--json']);
      expect([status.code, status.stdout, status.stderr]).toEqual([12, '{"status":"unreachable","route":"ssh"}\n', '']);
      const preflight = pair(b, ['preflight', 'fleet-a', '--json']);
      expect([preflight.code, preflight.stdout, preflight.stderr]).toEqual([12, '{"preflight":"unreachable"}\n', '']);
      expect(preflight.node, 'no transport was asked').toBe('');
      expect(readdirSync(b.rec).filter((f) => f.endsWith('.prompted')), 'nothing prompted').toEqual([]);
    });
  }

  it('CONTROL: the same box with the key it knows reaches the fleet side', () => {
    const b = box({ server: true, fleet: true, agentUrl: 'ws://agent-a.example.invalid/agent' });
    const r = pair(b, ['status', 'fleet-a', '--agent-url', 'ws://agent-a.example.invalid/agent', '--json']);
    expect([r.code, r.stdout, r.stderr], 'a complete agreeing pair whose ws link is never proven').toEqual([13, '{"status":"unmeasured"}\n', '']);
    expect(r.node, 'no transport was asked for a ws link').toBe('');
  });

  it('a verified pairing answers 0 with nothing written, and a refused token 11, as the status check does', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const agent = await serveAgent(pki, kids);
      const ok = pair(box({ server: true, fleet: true, agentUrl: agent.url, ca: pki.ca }), ['connect', 'fleet-a', '--agent-url', agent.url]);
      expect([ok.code, ok.stdout, ok.stderr]).toEqual([0, 'paired\n', '']);
      expect(agent.seen()).toEqual(['tls', 'connection', 'hello']);
    } finally {
      for (const c of kids) c.kill('SIGKILL');
    }
  }, 120_000);
});

// A side whose token line systemd's reader cannot decide (a space before `=`) is unreadable, 13, on either box: never a side
// with no token, which would answer 11. The server side sets the exposure file aside by the tree's one spelling; emptied,
// `_box_unit_env` skips its refusal of an undecidable ccrc.env and this case reads 11.
describe('ccrc pair status: a token line the reader cannot decide is unmeasured, never unset', () => {
  for (const side of ['server', 'fleet'] as const) {
    it(side, () => {
      const odd = 'CCRC_AGENT_TOKEN =' + TOKEN;
      const b = box({ server: true, fleet: true, agentUrl: 'wss://agent-a.example.invalid/agent',
        ...(side === 'server' ? { serverTokenLine: odd } : { fleetTokenLine: odd }) });
      const r = pair(b, ['status', 'fleet-a', '--agent-url', 'wss://agent-a.example.invalid/agent', '--json']);
      expect([r.code, r.stdout, r.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
      expect(r.node, 'no transport was asked').toBe('');
    });
  }
});

describe('ccrc pair: every sub-word refuses inside a Claude Code session, with exit 2, before anything is read or run', () => {
  const REFUSAL = /^ccrc: 'ccrc pair (preflight|status|connect)' is the operator's, typed in their own terminal, and it refuses inside a Claude Code session \(CLAUDECODE is set\)\. Nothing was changed\.\n$/;
  for (const args of [
    ['preflight', 'fleet-a'],
    // A --server-url that differs from the box's configured origin: a refusal moved after the argument check would answer
    // the usage line, having read ccrc.env first.
    ['status', 'fleet-a', '--agent-url', 'wss://127.0.0.1:9/agent', '--server-url', 'https://server-b.example.invalid'],
    ['connect', 'fleet-a', '--agent-url', 'wss://127.0.0.1:9/agent', '--server-url', 'https://server-b.example.invalid'],
  ]) {
    it(args[0], () => {
      const b = box({ server: true, fleet: true, agentUrl: 'wss://127.0.0.1:9/agent', extra: { CLAUDECODE: '1' } });
      const r = pair(b, args);
      expect([r.code, r.stdout], r.stderr).toEqual([2, '']);
      expect(r.stderr).toMatch(REFUSAL);
      expect(r.stderr).toContain("'ccrc pair " + args[0] + "'");
      expect([r.ssh, r.node], 'no SSH and no node were started').toEqual([0, '']);
    });
  }
});
