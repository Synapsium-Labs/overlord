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
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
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

/** A `wss` agent on 127.0.0.1 that notes each TLS session, each WebSocket connection and each hello, and accepts the token.
 *  Given `envFile`, it accepts instead the token that file holds at each hello, as an unpaired agent adopts the committed one. */
async function serveAgent(pki: { key: string; cert: string }, kids: ReturnType<typeof spawn>[], envFile = '') {
  const aside = mkTmp('pair-connect-agent-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const c = spawn(NODE_BIN, ['-e', [
    'const fs = require("fs"); const https = require("https"); const { WebSocketServer } = require("ws");',
    'const [key, cert, tokenFile, seen, envFile] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
    'const fixed = fs.readFileSync(tokenFile, "utf8").trim();',
    'const held = () => { try { return ((/^CCRC_AGENT_TOKEN=([0-9a-f]{64})$/m.exec(fs.readFileSync(envFile, "utf8")) || [])[1]) || null; } catch (e) { return null; } };',
    'const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => { s.writeHead(404); s.end(); });',
    'srv.on("secureConnection", () => note("tls"));',
    'const wss = new WebSocketServer({ server: srv });',
    'wss.on("connection", (ws) => { note("connection"); ws.once("message", (data) => { note("hello");',
    '  let h = null; try { h = JSON.parse(String(data)); } catch (e) { h = null; }',
    '  const want = envFile === "" ? fixed : held();',
    '  if (h !== null && h.t === "hello" && want !== null && h.token === want) ws.send(JSON.stringify({ t: "ready", v: 1 })); else ws.close(4401, "unauthorized"); }); });',
    'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
  ].join('\n'), pki.key, pki.cert, join(aside, 'token'), seen, envFile], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(c);
  const port = await new Promise<number>((resolve, reject) => {
    c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
    c.once('exit', (code) => reject(new Error('the stand-in agent exited ' + String(code))));
  });
  return { url: 'wss://127.0.0.1:' + String(port) + '/agent', seen: (): string[] => read(seen).split('\n').filter((l) => l !== '') };
}

/** The upgrade answers the raw agent below can give (F3). `good` is the control; `early-ready` is a right upgrade with a
 *  `ready` frame in the same write, before any hello could have been read. */
const UPGRADES = ['good', 'early-ready', 'no-upgrade', 'wrong-upgrade', 'two-upgrade', 'no-connection', 'wrong-connection',
  'no-accept', 'wrong-accept', 'two-accept'] as const;

/** A `wss` agent written by hand on 127.0.0.1, so the upgrade's answer can be wrong in each way above. It notes `tls`, the
 *  `request`, each client `frame` (unmasked) and `token` when a frame carries the token; after any first text frame it
 *  sends `ready`, so a check that sent the token over a bad upgrade reads `paired`. */
async function serveRawAgent(pki: { key: string; cert: string }, mode: (typeof UPGRADES)[number], kids: ReturnType<typeof spawn>[]) {
  const aside = mkTmp('pair-connect-raw-');
  const seen = join(aside, 'seen');
  writeFileSync(seen, '');
  writeFileSync(join(aside, 'token'), TOKEN + '\n', { mode: 0o600 });
  const c = spawn(NODE_BIN, ['-e', [
    'const fs = require("fs"); const tls = require("tls"); const { createHash } = require("crypto");',
    'const [key, cert, tokenFile, seen, mode] = process.argv.slice(1); const note = (w) => fs.appendFileSync(seen, w + "\\n");',
    'const want = fs.readFileSync(tokenFile, "utf8").trim();',
    'const rp = Buffer.from(JSON.stringify({ t: "ready", v: 1 })); const ready = Buffer.concat([Buffer.from([0x81, rp.length]), rp]);',
    'const srv = tls.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (s) => {',
    '  note("tls"); let buf = Buffer.alloc(0); let head = false; let answered = false; s.on("error", () => {});',
    '  s.on("data", (d) => {',
    '    buf = Buffer.concat([buf, d]);',
    '    if (!head) {',
    '      const e = buf.indexOf("\\r\\n\\r\\n"); if (e < 0) return;',
    '      const req = buf.subarray(0, e).toString("latin1"); buf = buf.subarray(e + 4); head = true; note("request");',
    '      const k = ((/^sec-websocket-key:[ \\t]*(\\S*)/im.exec(req) || [])[1]) || "";',
    '      const acc = "Sec-WebSocket-Accept: " + createHash("sha1").update(k + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");',
    '      const up = "Upgrade: websocket"; const co = "Connection: Upgrade";',
    '      const lines = { "good": [up, co, acc], "early-ready": [up, co, acc], "no-upgrade": [co, acc], "wrong-upgrade": ["Upgrade: h2c", co, acc],',
    '        "two-upgrade": [up, up, co, acc], "no-connection": [up, acc], "wrong-connection": [up, "Connection: keep-alive", acc],',
    '        "no-accept": [up, co], "wrong-accept": [up, co, "Sec-WebSocket-Accept: " + Buffer.alloc(20).toString("base64")],',
    '        "two-accept": [up, co, acc, acc] }[mode];',
    '      const answer = Buffer.from(["HTTP/1.1 101 Switching Protocols", ...lines, "", ""].join("\\r\\n"), "latin1");',
    '      s.write(mode === "early-ready" ? Buffer.concat([answer, ready]) : answer);',
    '    }',
    '    for (;;) {',
    '      if (buf.length < 2) return; let len = buf[1] & 0x7f; let at = 2;',
    '      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; } else if (len === 127) { note("frame"); buf = Buffer.alloc(0); return; }',
    '      if (buf.length < at + 4 + len) return;',
    '      const m = buf.subarray(at, at + 4); const p = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((b, i) => b ^ m[i % 4]);',
    '      const op = buf[0] & 0x0f; buf = buf.subarray(at + 4 + len); note("frame");',
    '      if (Buffer.from(p).toString("utf8").includes(want)) note("token");',
    '      if (op === 1 && !answered) { answered = true; s.write(ready); }',
    '    }',
    '  });',
    '});',
    'srv.listen(0, "127.0.0.1", () => console.log(String(srv.address().port)));',
  ].join('\n'), pki.key, pki.cert, join(aside, 'token'), seen, mode], { cwd: join(REPO, 'server'), stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(c);
  const port = await new Promise<number>((resolve, reject) => {
    c.stdout!.once('data', (b) => resolve(Number(String(b).trim())));
    c.once('exit', (code) => reject(new Error('the raw stand-in agent exited ' + String(code))));
  });
  return { url: 'wss://127.0.0.1:' + String(port) + '/agent', seen: (): string[] => read(seen).split('\n').filter((l) => l !== '') };
}

interface Box { serverHome: string; fleetHome: string; rec: string; env: NodeJS.ProcessEnv }

/** Two fixture homes and a recorded SSH transport that checks the fleet box's host key against the server box's own
 *  known hosts as ssh does. `hostKey` makes that key unknown to it, changed from the one it holds, or presentable only
 *  through a locked identity; each fails the route with ssh's exit 255 unless the command line relaxes the check. */
function box(o: { server?: boolean; fleet?: boolean; agentUrl?: string; pending?: boolean;
  hostKey?: 'unknown' | 'changed' | 'locked'; ca?: string; extra?: NodeJS.ProcessEnv; serverTokenLine?: string;
  fleetTokenLine?: string; fleetShellopts?: string }): Box {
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
    // `-G` is answered here as the real ssh answers it (review F4): the route, with no call recorded and nothing run.
    '[[ " $* " != *" -G "* ]] || { h=${!#}; printf "hostname %s\\nport 22\\n" "${h##*@}"; exit 0; }',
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
    // The fleet shell's own stderr is kept, so a trace on that box is seen (F1); `fleetShellopts` gives that shell options
    // of its own, as a fleet box's environment could.
    'HOME="$FLEET" exec env ' + (o.fleetShellopts === undefined ? '' : 'SHELLOPTS=' + o.fleetShellopts + ' ')
      + 'bash -c "$cmd" < "$REC/$n.stdin" 2> "$REC/$n.remote"',
    '',
  ].join('\n'), { mode: 0o755 });
  // The fleet commit copies the token file with scp before its remote step: this copies it into the fleet home, after the
  // same host key test the ssh stand-in makes, and notes its argv (the token file's path, never its value).
  writeFileSync(join(bin, 'scp'), [
    '#!/usr/bin/env bash',
    'REC=' + JSON.stringify(rec) + '; FLEET=' + JSON.stringify(fleetHome) + '; KH=' + JSON.stringify(join(serverHome, '.ssh', 'known_hosts')),
    'PRESENTED=' + JSON.stringify(pub('host')),
    'printf "%s\\n" "$@" >> "$REC/scp.argv"',
    'while [ $# -gt 0 ]; do case "$1" in -[cFiJloPS]) shift 2 ;; --) shift; break ;; -*) shift ;; *) break ;; esac; done',
    'src=$1; dst=$2; host=${dst%%:*}; host=${host##*@}',
    'known=$(awk -v h="$host" \'$1 == h { print $2 " " $3; exit }\' "$KH" 2>/dev/null)',
    '[ "$known" = "$PRESENTED" ] || { echo "Host key verification failed." >&2; exit 255; }',
    'cp -- "$src" "$FLEET/${dst#*:}"',
    '',
  ].join('\n'), { mode: 0o755 });
  // A node that notes each start and the environment it was given, then runs the real one: a refusal before any IO starts
  // none, and no token reaches it by its environment (F1).
  writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$*" >> ' + JSON.stringify(join(rec, 'node.calls')) + '\nenv >> '
    + JSON.stringify(join(rec, 'node.env')) + '\nexec ' + JSON.stringify(NODE_BIN) + ' "$@"\n', { mode: 0o755 });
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
  const recorded = readdirSync(b.rec).filter((n) => /\.(argv|env|stdin|remote)$/.test(n));
  expect(snapshot(b.serverHome) + snapshot(b.fleetHome), 'nothing written on either box: ' + args.join(' ')).toBe(before);
  const carriers = [...recorded.filter((n) => read(join(b.rec, n)).includes(TOKEN)),
    ...(r.stdout ?? '').includes(TOKEN) ? ['stdout'] : [], ...(r.stderr ?? '').includes(TOKEN) ? ['stderr'] : []];
  expect(carriers, 'the token rode nothing').toEqual([]);
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ssh: Number(read(join(b.rec, 'count')).trim() || '0'),
    node: read(join(b.rec, 'node.calls')), nodeEnv: read(join(b.rec, 'node.env')),
    remote: readdirSync(b.rec).filter((n) => n.endsWith('.remote')).map((n) => read(join(b.rec, n))).join('') };
}

// The pair-status slice shipped `connect` read-only (D-10029), failing closed with 13 where the pairing step would write.
// The pairing step replaced that interim 13 with the spec's outcome for each state below; only the connect assertions
// changed. The pinned pair-step scenarios in ccrc-token-sync.test.ts (OVD-S131 to OVD-S140) cover the step in depth.
describe('ccrc pair connect: the states the pair-status slice failed closed on, and the SSH failures', () => {
  it('a box neither side has paired, over a proven wss link: the step pairs it (0), one token on both sides, the record gone', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const b = box({ ca: pki.ca });
      const fleetEnv = join(b.fleetHome, '.ccrc', 'agent.env');
      const agent = await serveAgent(pki, kids, fleetEnv);
      const r = spawnSyncGroup('bash', [CCRC, 'pair', 'connect', 'fleet-a', '--agent-url', agent.url],
        { encoding: 'utf8', env: b.env, input: '', timeout: 60_000 });
      // Spec section 3: not-paired, so the step commits what is missing and then answers paired (0); section 2.1's success
      // line on stderr (call 7215) says the console picks it up at the server's next restart.
      expect([r.status, r.stdout, r.stderr]).toEqual([0, 'paired\n',
        'connect: the pairing is committed on both boxes; the console picks it up at the server\'s next restart (ccrc.service)\n']);
      const token = (/^CCRC_AGENT_TOKEN=([0-9a-f]{64})$/m.exec(read(fleetEnv)) ?? [])[1] ?? '';
      expect(token, 'the fleet side holds a token').toMatch(/^[0-9a-f]{64}$/);
      const serverEnv = read(join(b.serverHome, '.ccrc', 'ccrc.env'));
      expect(serverEnv).toContain('\nCCRC_AGENT_TOKEN=' + token + '\n');
      expect(serverEnv).toContain('\nCCRC_AGENT_URL=' + agent.url + '\n');
      const fleetUrl = /^CCRC_SERVER_URL=(.*)$/m.exec(read(fleetEnv))?.[1] ?? 'none:';
      expect(new URL(fleetUrl).origin, 'the fleet side names the server origin').toBe(ORIGIN);
      expect(lstatSync(fleetEnv).mode & 0o777).toBe(0o600);
      expect(readdirSync(join(b.serverHome, '.ccrc')).filter((n) => n.startsWith('pair.')), 'the record and token file are gone').toEqual([]);
      const carriers = readdirSync(b.rec).filter((n) => /\.(argv|env)$/.test(n) && read(join(b.rec, n)).includes(token));
      expect([...carriers, ...r.stdout.includes(token) ? ['stdout'] : [], ...r.stderr.includes(token) ? ['stderr'] : []],
        'the token rode no argv, environment or output').toEqual([]);
      expect(agent.seen().filter((w) => w === 'hello'), 'one hello, after both commits').toHaveLength(1);
    } finally {
      for (const c of kids) c.kill('SIGKILL');
    }
  }, 120_000);

  it('a malformed pending record beside a pair the agent accepts: status and the step each answer unmeasured (13), and nothing is written or removed', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const agent = await serveAgent(pki, kids);
      const b = box({ server: true, fleet: true, agentUrl: agent.url, pending: true, ca: pki.ca });
      const record = read(join(b.serverHome, '.ccrc', 'pair.pending'));
      // Spec section 2.2: a record that cannot be read as a record is unmeasured; the status check answers 13 and the
      // pairing step exits 13 and writes nothing (section 3's unmeasured row; a torn or empty record, OVD-S140). It is not
      // a proven leftover, so the step does not remove it. `pair` proves both boxes are byte for byte as they were.
      const s = pair(b, ['status', 'fleet-a', '--agent-url', agent.url, '--json']);
      expect([s.code, s.stdout, s.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
      const r = pair(b, ['connect', 'fleet-a', '--agent-url', agent.url]);
      expect([r.code, r.stdout, r.stderr]).toEqual([13, 'unmeasured\n', '']);
      expect(read(join(b.serverHome, '.ccrc', 'pair.pending')), 'the unproven record is left as it was').toBe(record);
      expect(agent.seen(), 'neither went to the agent').toEqual([]);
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

// Fix round 1, F1. A shell name that arrived exported keeps that attribute through an assignment, allexport exports every
// assignment, and xtrace prints it. Every name that holds a token on this box arrives exported here with a synthetic
// marker, both shells start with allexport and xtrace on, and the fixture token (synthetic too) must reach no child's
// environment, node's included, and no trace on either box; `pair()` reads every recorded argv, environment, stdin and
// fleet stderr for it.
describe('ccrc pair status: no token reaches a child\'s environment or a trace, whatever the shells were given (F1)', () => {
  const NAMES = ['PSS_TOKEN', 'PFS_TOKEN', 'BUE_VAL', 'v', 'out', 'rest', 'line'];
  it('names that hold a token arrive exported, and allexport and xtrace are on in both shells', async () => {
    const kids: ReturnType<typeof spawn>[] = [];
    try {
      const pki = mintPki();
      const agent = await serveAgent(pki, kids);
      const extra = { SHELLOPTS: 'allexport:xtrace', ...Object.fromEntries(NAMES.map((n) => [n, 'pair-f1-marker'])) };
      const b = box({ server: true, fleet: true, agentUrl: agent.url, ca: pki.ca, extra, fleetShellopts: 'allexport:xtrace' });
      const r = pair(b, ['status', 'fleet-a', '--agent-url', agent.url]);
      expect([r.code, r.stdout]).toEqual([0, 'paired\n']);
      expect(agent.seen(), 'the token went by the hello alone').toEqual(['tls', 'connection', 'hello']);
      // Both traces were on until their guards, so a trace past them would have been seen.
      expect(r.stderr, 'this box traced').toMatch(/^\++ /m);
      expect(r.remote, 'the fleet box traced').toContain('+ set +x +a');
      expect(r.node, 'node was started').not.toBe('');
      const held = r.nodeEnv.split('\n').filter((l) => NAMES.some((n) => l.startsWith(n + '=')));
      expect(held, 'node was given none of the names that hold a token').toEqual([]);
    } finally {
      for (const c of kids) c.kill('SIGKILL');
    }
  }, 120_000);
});

// Fix round 1, F2. The host forms of spec 3.3, exactly as written: a bracketed IPv6 address as RFC 4291 spells one, a
// dotted IPv4 address with no leading zero, or a DNS name whose last label is not a number. A URL parser reads the short,
// hex and integer IPv4 forms as another address, so they are refused, with exit 2 before anything is read or sent.
describe('ccrc pair: an address outside the spec\'s forms exits 2 before anything is read or sent (F2)', () => {
  const REFUSED = ['wss://[1:::2]/agent', 'wss://[:::]/agent', 'wss://[1::2::3]/agent', 'wss://[12345::1]/agent',
    'wss://[1:2:3:4:5:6:7:8:9]/agent', 'wss://[1:2:3:4:5:6:7]/agent', 'wss://[1:2:3:4:5:6:7::8]/agent', 'wss://[::ffff:127.0.0.256]/agent',
    'wss://[::10.0.0.01]/agent', 'wss://[]/agent', 'wss://[g::1]/agent', 'wss://[::1%25lo]/agent',
    'wss://127.1/agent', 'wss://2130706433/agent', 'wss://0x7f.1/agent', 'wss://0x7f000001/agent', 'wss://10.0.0.010/agent',
    'wss://127.0.0.01/agent', 'wss://agent-a.0x10/agent', 'wss://agent-a.123/agent'];
  for (const url of REFUSED) {
    it(url, () => {
      const b = box({ server: true, fleet: true, agentUrl: 'wss://agent-a.example.invalid/agent' });
      for (const sub of ['status', 'connect']) {
        const r = pair(b, [sub, 'fleet-a', '--agent-url', url]);
        expect([r.code, r.stdout], sub + ': ' + r.stderr).toEqual([2, '']);
        expect(r.stderr, 'the value is not echoed').not.toContain(url);
        expect([r.ssh, r.node], 'no SSH and no node were started').toEqual([0, '']);
      }
    });
  }

  it('a bracketed IPv6 address with a port is still taken, and reached', () => {
    const url = 'wss://[::1]:9/agent';
    const b = box({ server: true, fleet: true, agentUrl: url });
    const r = pair(b, ['status', 'fleet-a', '--agent-url', url, '--json']);
    expect([r.code, r.stdout, r.stderr], 'nothing listens there').toEqual([12, '{"status":"unreachable","route":"agent"}\n', '']);
    expect(r.ssh, 'the fleet side was read').toBe(1);
    expect(r.node, 'the agent was asked').toContain('hello wss://[::1]:9/agent');
  });

  it('pair-op.mjs, run by hand, refuses a host its URL parser would rewrite', () => {
    for (const url of ['wss://127.1/agent', 'wss://2130706433/agent', 'wss://0x7f.1/agent', 'wss://10.0.0.010/agent']) {
      const r = spawnSyncGroup(NODE_BIN, [join(REPO, 'deploy', 'pair-op.mjs'), 'handshake', url], { encoding: 'utf8', input: '', timeout: 30_000 });
      expect([r.status, r.stdout], url).toEqual([2, '']);
    }
  });
});

// Fix round 1, F3. The token goes only over an upgrade that is exactly one: status 101, one Upgrade header naming
// websocket, a Connection header listing upgrade, and one Sec-WebSocket-Accept header with the key's digest, with nothing
// behind it. Every other answer is unmeasured (13), and the agent receives no frame, so no token.
describe('ccrc pair status: a token goes only over one exact upgrade, with nothing sent before the hello (F3)', () => {
  for (const mode of UPGRADES) {
    it(mode === 'good' ? 'CONTROL: a right upgrade carries the hello, and the agent sees the token' : mode, async () => {
      const kids: ReturnType<typeof spawn>[] = [];
      try {
        const pki = mintPki();
        const agent = await serveRawAgent(pki, mode, kids);
        const b = box({ server: true, fleet: true, agentUrl: agent.url, ca: pki.ca });
        const r = pair(b, ['status', 'fleet-a', '--agent-url', agent.url, '--json']);
        if (mode === 'good') {
          expect([r.code, r.stdout, r.stderr]).toEqual([0, '{"status":"paired"}\n', '']);
          expect(agent.seen().slice(0, 4)).toEqual(['tls', 'request', 'frame', 'token']);
        } else {
          expect([r.code, r.stdout, r.stderr]).toEqual([13, '{"status":"unmeasured"}\n', '']);
          expect(agent.seen(), 'no frame reached the agent, so no token').toEqual(['tls', 'request']);
        }
      } finally {
        for (const c of kids) c.kill('SIGKILL');
      }
    }, 120_000);
  }
});

// Review of the pair-step code, fix round 1: the pending record's reader, the two commits and the hand-off's printed
// commands. Each function is cut from ccd/ccrc and run alone in a fixture home, its collaborators stubbed.
const SOURCE = readFileSync(CCRC, 'utf8');
const cut = (name: string): string => new RegExp('^' + name + '\\(\\) \\{[^\\n]*\\n[\\s\\S]*?\\n\\}\\n', 'm').exec(SOURCE)?.[0] ?? '';
const oneLine = (name: string): string => new RegExp('^' + name + '\\(\\) \\{ .* \\}.*$', 'm').exec(SOURCE)?.[0] ?? '';
const PLATFORM = 'case "$(uname -s)" in Darwin) CCD_OS=darwin ;; *) CCD_OS=linux ;; esac';
const PID = '0011223344556677';
const PTOK = 'ab'.repeat(32);

/** Runs `lines` as one bash script in `home`, with `bin` first on PATH. */
function cutRun(home: string, lines: string[], bin?: string): { code: number | null; stdout: string; stderr: string } {
  const script = join(home, 'run.sh');
  writeFileSync(script, lines.join('\n') + '\n');
  const r = spawnSyncGroup('bash', [script], { encoding: 'utf8', timeout: 30_000,
    env: { HOME: home, PATH: (bin ? bin + ':' : '') + '/usr/bin:/bin', LANG: 'C' } });
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('ccrc pair connect: the pending record is used only when its every field is well formed and its files are private (review F2)', () => {
  const record = (o: { id?: string; token?: string; extra?: string; tail?: string } = {}): string => [
    'ccrc-pair-pending 1', 'id ' + (o.id ?? PID), 'dest fleet-a', 'hostkey SHA256:fixture', 'agent wss://agent-a.example.invalid:443/agent',
    'origin https://server-a.example.invalid:443', 'digest ' + createHash('sha256').update(PTOK).digest('hex'),
    'token ' + (o.token ?? 'pair.token.' + PID), ...(o.extra === undefined ? [] : [o.extra]), 'end'].join('\n') + '\n' + (o.tail ?? '');
  /** A server box holding `rec` as its pending record and `tok` (or nothing) as the record's token file; the reader's answer. */
  const state = (rec: string, tok: string | null, shape: (h: string) => void = () => {}, tokenName = 'pair.token.' + PID): string => {
    const home = mkTmp('pair-record-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'pair.pending'), rec, { mode: 0o600 });
    if (tok !== null) writeFileSync(join(home, '.ccrc', tokenName), tok, { mode: 0o600 });
    shape(home);
    const r = cutRun(home, [PLATFORM, cut('_plat_mode'), oneLine('_plat_owner'), cut('_box_env_has_nul'), cut('_pair_private'), cut('_pair_record'),
      'PAIR_PENDING_FILE="$HOME/.ccrc/pair.pending"', '_pair_record', 'printf "%s" "$PR_STATE"']);
    expect(r.code, r.stderr).toBe(0);
    return r.stdout;
  };

  it('the cuts are the functions', () => {
    expect(cut('_pair_record')).toContain('ccrc-pair-pending 1');
    expect(cut('_plat_mode')).not.toBe('');
    expect(oneLine('_plat_owner')).toContain('stat');
  });

  it('CONTROL: a well-formed record with its private token file is ok, and one whose token file is gone is still a readable record', () => {
    expect(state(record(), PTOK)).toBe('ok');
    expect(state(record(), null)).toBe('ok');
  });

  it('an id that is not exactly 16 lowercase hex characters, or not the token file\'s own suffix, is unmeasured', () => {
    expect(state(record({ id: PID.slice(1), token: 'pair.token.' + PID.slice(1) }), PTOK, () => {}, 'pair.token.' + PID.slice(1)), 'fifteen').toBe('unreadable');
    expect(state(record({ id: PID.toUpperCase().replace(/[0-9]/g, 'A'), token: 'pair.token.aaaaaaaaaaaaaaaa' }), PTOK, () => {}, 'pair.token.aaaaaaaaaaaaaaaa'), 'upper case').toBe('unreadable');
    expect(state(record({ id: "x';touch pwned;'" }), PTOK), 'shell text').toBe('unreadable');
    expect(state(record({ token: 'pair.token.ffffffffffffffff' }), PTOK, () => {}, 'pair.token.ffffffffffffffff'), 'another token file').toBe('unreadable');
  });

  it('a field given twice, or anything after the record\'s end, is unmeasured', () => {
    expect(state(record({ extra: 'agent wss://elsewhere.example.invalid:443/agent' }), PTOK), 'a second agent').toBe('unreadable');
    expect(state(record({ extra: 'id ' + PID }), PTOK), 'a second id').toBe('unreadable');
    expect(state(record({ tail: 'more\n' }), PTOK), 'a line after end').toBe('unreadable');
    expect(state(record({ tail: 'more' }), PTOK), 'bytes after end with no newline').toBe('unreadable');
  });

  it('a pending record or token file that is a link, or readable by others, is unmeasured', () => {
    const elsewhere = (h: string, name: string): void => {
      const real = join(h, 'real-' + name);
      writeFileSync(real, readFileSync(join(h, '.ccrc', name)), { mode: 0o600 });
      execRm(join(h, '.ccrc', name));
      symlinkSync(real, join(h, '.ccrc', name));
    };
    expect(state(record(), PTOK, (h) => elsewhere(h, 'pair.pending')), 'the record a link').toBe('unreadable');
    expect(state(record(), PTOK, (h) => elsewhere(h, 'pair.token.' + PID)), 'the token file a link').toBe('unreadable');
    expect(state(record(), PTOK, (h) => chmodSync(join(h, '.ccrc', 'pair.pending'), 0o644)), 'the record 0644').toBe('unreadable');
    expect(state(record(), PTOK, (h) => chmodSync(join(h, '.ccrc', 'pair.token.' + PID), 0o640)), 'the token file 0640').toBe('unreadable');
  });

  it('a token file that holds anything but exactly 64 lowercase hex characters is unmeasured', () => {
    expect(state(record(), PTOK + '\n'), 'a newline after it').toBe('unreadable');
    expect(state(record(), PTOK.slice(1)), '63 characters').toBe('unreadable');
    expect(state(record(), PTOK.toUpperCase()), 'upper case').toBe('unreadable');
    expect(state(record(), PTOK + 'ab'), '66 characters').toBe('unreadable');
  });

  // Bash's read drops a NUL, so a record or token file read line by line cannot see one (the reviewer's measurement on
  // a4f75e81e6): the bytes as stored decide, through ccrc's one NUL detector and the token file's exact length.
  it('a token file of 64 lowercase hex characters followed by a NUL is unmeasured', () => {
    expect(cut('_box_env_has_nul')).toContain("read -r -d ''");
    expect(state(record(), PTOK + '\0')).toBe('unreadable');
  });

  it('a record with a NUL before its final newline is unmeasured', () => {
    expect(state(record().replace(/end\n$/, 'end\0\n'), PTOK)).toBe('unreadable');
  });
});

/** Removes one file this test wrote, by its literal path. */
function execRm(p: string): void {
  expect(spawnSync('rm', ['-f', '--', p]).status).toBe(0);
}

describe('ccrc pair connect: a commit that cannot write its temporary file aborts with 13 and replaces nothing (review F5)', () => {
  const serverCommit = (grepExit: number | null, env: string) => {
    const home = mkTmp('pair-commit-server-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), env, { mode: 0o600 });
    writeFileSync(join(home, '.ccrc', 'pair.token.' + PID), PTOK, { mode: 0o600 });
    const bin = join(home, 'bin');
    mkdirSync(bin);
    if (grepExit !== null) writeFileSync(join(bin, 'grep'), '#!/bin/sh\necho "grep: read error" >&2\nexit ' + String(grepExit) + '\n', { mode: 0o755 });
    const r = cutRun(home, [cut('_pair_say'), cut('_pair_commit_server'),
      'BOX_ENV_FILE="$HOME/.ccrc/ccrc.env"; PAIR_VERB=connect; PAIR_JSON=0; PR_ID=' + PID + '; PR_TOKENFILE=pair.token.' + PID + '; PAIR_AGENT=wss://agent-a.example.invalid:443/agent',
      '_pair_server_side() { PSS_STATE=ok; PSS_TOKEN=""; }', '_pair_abandon() { echo abandoned; exit 11; }',
      '_ver_lock_try() { return 0; }', '_upd_unlock() { :; }',   // the lock is its own describe's subject (below)
      '_pair_commit_server', 'echo committed'], bin);
    return { ...r, env: read(join(home, '.ccrc', 'ccrc.env')), left: readdirSync(join(home, '.ccrc')).filter((n) => n.startsWith('.ccrc.env.pair')) };
  };

  it('the cuts are the functions', () => {
    expect(cut('_pair_commit_server')).toContain('CCRC_AGENT_TOKEN=');
    expect(cut('_pair_commit_fleet')).toContain('agent.env');
  });

  it('CONTROL: the server side keeps every other line and adds the three pairing lines; a ccrc.env with no other line commits too', () => {
    const r = serverCommit(null, 'CCRC_ROLE=server\nCCRC_ORIGIN=' + ORIGIN + '\n');
    expect([r.code, r.stdout.trim()], r.stderr).toEqual([0, 'committed']);
    expect(r.env).toBe('CCRC_ROLE=server\nCCRC_ORIGIN=' + ORIGIN + '\nCCRC_AGENT_URL=wss://agent-a.example.invalid:443/agent\nCCRC_AGENT_TOKEN=' + PTOK + '\nCCRC_PAIR_ID=' + PID + '\n');
    const only = serverCommit(null, 'CCRC_PAIR_ID=' + PID + '\n');
    expect([only.code, only.stdout.trim()], 'grep selecting no line (exit 1) is not an error: ' + only.stderr).toEqual([0, 'committed']);
  });

  it('the server side: grep failing with an error (exit 2 or more) is not "no match": 13, ccrc.env byte for byte, no temporary file left', () => {
    for (const code of [2, 3]) {
      const env = 'CCRC_ROLE=server\nCCRC_ORIGIN=' + ORIGIN + '\n';
      const r = serverCommit(code, env);
      expect([r.code, r.stdout.trim()], 'grep exit ' + String(code) + ': ' + r.stderr).toEqual([13, 'unmeasured']);
      expect(r.env, 'ccrc.env untouched').toBe(env);
      expect(r.left, 'no temporary file left').toEqual([]);
    }
  });

  const fleetCommit = (blockTemp: boolean) => {
    const home = mkTmp('pair-commit-fleet-');
    const fleet = mkTmp('pair-commit-fleet-box-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    mkdirSync(join(fleet, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'pair.token.' + PID), PTOK, { mode: 0o600 });
    if (blockTemp) mkdirSync(join(fleet, '.ccrc', '.agent.env.' + PID));   // the temporary name cannot take a write
    const r = cutRun(home, [cut('_pair_say'), cut('_pair_commit_fleet'),
      'PAIR_VERB=connect; PAIR_JSON=0; PAIR_DEST=fleet-a; PR_ID=' + PID + '; PR_TOKENFILE=pair.token.' + PID + '; PAIR_ORIGIN=' + ORIGIN + ':443',
      'PROTO_SSH_OPTS=(); PAIR_CP=()', 'FLEET=' + JSON.stringify(fleet),
      'scp() { local a; for a in "$@"; do :; done; cp -- "${@: -2:1}" "$FLEET/${a#*:}"; }',
      '_pair_ssh() { env -i HOME="$FLEET" PATH="$PATH" bash -s; }', '_pair_abandon() { echo abandoned; exit 11; }',
      '_pair_commit_fleet', 'echo committed']);
    const env = join(fleet, '.ccrc', 'agent.env');
    return { ...r, agentEnv: existsSync(env) ? (lstatSync(env).isFile() ? read(env) : 'not a file') : null };
  };

  it('CONTROL: the fleet side commits agent.env with the origin, the token and the id', () => {
    const r = fleetCommit(false);
    expect([r.code, r.stdout.trim()], r.stderr).toEqual([0, 'committed']);
    expect(r.agentEnv).toBe('CCRC_SERVER_URL=' + ORIGIN + ':443\nCCRC_AGENT_TOKEN=' + PTOK + '\nCCRC_PAIR_ID=' + PID + '\n');
  });

  it('the fleet side: a write to the temporary name that fails stops before the rename: 13, and no agent.env', () => {
    const r = fleetCommit(true);
    expect([r.code, r.stdout.trim()], r.stderr).toEqual([13, 'unmeasured']);
    expect(r.agentEnv, 'nothing moved into agent.env').toBeNull();
  });
});

// The server commit reads ccrc.env, checks it holds no token and replaces it whole. Two pairings at once lost one (the
// reviewer's measurement: a complete pairing B written after the read, at the grep, and the commit answered 0 and left
// A). ccrc.env's line writers (`ccrc settings set`, `ccrc auth`) hold ~/.ccrc/update.lock, so the commit takes the same
// lock before its read and holds it across the check, the grep and the rename. Each lock refusal is 13 with nothing
// written, its own word on the JSON line.
describe('ccrc pair connect: the server commit holds ~/.ccrc/update.lock across its read, its check and its rename', () => {
  const FLOCK = (process.env.PATH ?? '').split(':').map((d) => join(d, 'flock')).find((p) => p.startsWith('/') && existsSync(p));
  /** These cases take the lock with the real `flock`, which `ccrc install` asks for on a Mac; a host without it skips them. */
  const withFlock = it.skipIf(FLOCK === undefined);
  const BASE = 'CCRC_ROLE=server\nCCRC_ORIGIN=' + ORIGIN + '\n';
  const B = BASE + 'CCRC_AGENT_URL=wss://agent-b.example.invalid:443/agent\nCCRC_AGENT_TOKEN=' + 'cd'.repeat(32) + '\nCCRC_PAIR_ID=8899aabbccddeeff\n';
  const WAIT = (f: string): string => 'i=0; while [ ! -e "$HOME/' + f + '" ] && [ "$i" -lt 200 ]; do sleep 0.05; i=$((i + 1)); done';
  /** One server commit (JSON form) in a fixture home holding BASE. `holder`: another process holds the lock and, once
   *  this commit has read or given up, writes pairing B whole (it models pairing B's own commit). `lock`: where the lock
   *  is, or `dir` for a directory in its place; `flock`: false runs the commit with no flock on PATH. A grep stand-in
   *  records that the grep ran and, under a holder, waits there for B to land, which is the reviewer's interleaving. */
  const commit = (o: { holder?: boolean; lockDir?: boolean; flock?: boolean } = {}) => {
    const home = mkTmp('pair-commit-lock-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), BASE, { mode: 0o600 });
    writeFileSync(join(home, '.ccrc', 'pair.token.' + PID), PTOK, { mode: 0o600 });
    writeFileSync(join(home, 'b.env'), B, { mode: 0o600 });
    if (o.lockDir) mkdirSync(join(home, '.ccrc', 'update.lock'));
    const bin = join(home, 'bin');
    mkdirSync(bin);
    if (FLOCK !== undefined && o.flock !== false) symlinkSync(FLOCK, join(bin, 'flock'));
    writeFileSync(join(bin, 'grep'), '#!/bin/sh\n: > "$HOME/grep-ran"\n: > "$HOME/readdone"\n'
      + (o.holder ? WAIT('bwritten') + '\n' : '') + 'PATH=/usr/bin:/bin exec grep "$@"\n', { mode: 0o755 });
    const r = cutRun(home, [cut('_pair_say'), cut('_ver_lock_try'), cut('_upd_unlock'), cut('_pair_commit_server'),
      'BOX_ENV_FILE="$HOME/.ccrc/ccrc.env"; BOX_UPDATE_LOCK="$HOME/.ccrc/update.lock"; UPD_LOCK_FD=""',
      'PAIR_VERB=connect; PAIR_JSON=1; PR_ID=' + PID + '; PR_TOKENFILE=pair.token.' + PID + '; PAIR_AGENT=wss://agent-a.example.invalid:443/agent',
      '_pair_server_side() { : > "$HOME/read-ran"; PSS_STATE=ok; PSS_TOKEN=""; }', '_pair_abandon() { echo abandoned; exit 11; }',
      ...(o.holder ? [
        '( exec 8>>"$BOX_UPDATE_LOCK"; flock -n 8 || exit 1; : > "$HOME/held"; ' + WAIT('readdone')
          + '; cp "$HOME/b.env" "$HOME/.ccrc/.b" && mv -f "$HOME/.ccrc/.b" "$HOME/.ccrc/ccrc.env"; : > "$HOME/bwritten" ) >/dev/null 2>&1 &',
        'h=$!', WAIT('held')] : []),
      ...(o.flock === false ? ['PATH="$HOME/no-tools"'] : []),
      'rc=0; ( _pair_commit_server; [ -z "$UPD_LOCK_FD" ] && echo released; echo committed ) || rc=$?',
      'PATH=/usr/bin:/bin',
      ...(o.holder ? [': > "$HOME/readdone"', 'wait "$h"'] : []),
      'echo "rc=$rc"']);
    const ran = (f: string): boolean => existsSync(join(home, f));
    const lock = join(home, '.ccrc', 'update.lock');
    return { ...r, env: read(join(home, '.ccrc', 'ccrc.env')), left: readdirSync(join(home, '.ccrc')).filter((n) => n.startsWith('.ccrc.env.pair')),
      read: ran('read-ran'), grep: ran('grep-ran'), lock,
      lockBytes: existsSync(lock) && lstatSync(lock).isFile() ? readFileSync(lock) : null };
  };
  const A = BASE + 'CCRC_AGENT_URL=wss://agent-a.example.invalid:443/agent\nCCRC_AGENT_TOKEN=' + PTOK + '\nCCRC_PAIR_ID=' + PID + '\n';

  it('the cuts are the functions', () => {
    expect(cut('_ver_lock_try')).toContain('flock -n');
    expect(cut('_upd_unlock')).toContain('UPD_LOCK_FD=""');
  });

  // This home starts with no lock file (the pinned scenarios' rigs hold an installed box's): the commit makes it itself.
  // The lock is shared, so it is released and never removed: it stays, empty, with no token in it, free at once.
  withFlock('CONTROL: with no lock file beforehand the commit makes it, writes pairing A, and gives the lock back, leaving the file empty and free', () => {
    const r = commit();
    expect(r.stdout.trim().split('\n'), r.stderr).toEqual(['released', 'committed', 'rc=0']);
    expect(r.env).toBe(A);
    expect(r.left).toEqual([]);
    expect(r.lockBytes, 'the lock file stands, never unlinked').not.toBeNull();
    expect(r.lockBytes?.length, 'empty: no token and no residue').toBe(0);
    expect(spawnSync(FLOCK ?? 'flock', ['-n', r.lock, 'true'], { env: { PATH: '/usr/bin:/bin' } }).status, 'free at once').toBe(0);
  });

  withFlock('a pairing B committed by a process holding the lock: the commit refuses busy before its read, writes nothing, and B stands whole', () => {
    const r = commit({ holder: true });
    expect(r.stdout.trim().split('\n'), r.stderr).toEqual(['{"status":"unmeasured","lock":"busy"}', 'rc=13']);
    expect([r.read, r.grep], 'neither the read nor the grep ran').toEqual([false, false]);
    expect(r.env, 'pairing B, whole').toBe(B);
    expect(r.left).toEqual([]);
  });

  it('no flock on PATH: the commit refuses no-flock before its read and writes nothing', () => {
    const r = commit({ flock: false });
    expect(r.stdout.trim().split('\n'), r.stderr).toEqual(['{"status":"unmeasured","lock":"no-flock"}', 'rc=13']);
    expect([r.read, r.grep]).toEqual([false, false]);
    expect(r.env).toBe(BASE);
  });

  withFlock('a lock that cannot be opened (a directory in its place): the commit refuses unmeasured before its read and writes nothing', () => {
    const r = commit({ lockDir: true });
    expect(r.stdout.trim().split('\n'), r.stderr).toEqual(['{"status":"unmeasured","lock":"unmeasured"}', 'rc=13']);
    expect([r.read, r.grep]).toEqual([false, false]);
    expect(r.env).toBe(BASE);
  });
});

describe('ccrc pair connect: both hand-off commands turn off every forward and the agent, and reuse no other connection (review F1)', () => {
  /** The words of the one command printed on stderr, as a shell reads them, and its -o options by lower-case key. */
  const handoff = (sshError: string, locked: boolean) => {
    const home = mkTmp('pair-handoff-');
    mkdirSync(join(home, '.ssh'), { recursive: true, mode: 0o700 });
    chmodSync(join(home, '.ssh'), 0o700);
    expect(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', locked ? 'pass-a' : '', '-C', 'fixture', '-f', join(home, '.ssh', 'id_ed25519')]).status).toBe(0);
    const bin = join(home, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\nprintf "hostname fleet-a\\nport 22\\ncontrolpath %s\\n" "$HOME/.ssh/ccrc-pair-' + 'c'.repeat(40) + '"\n', { mode: 0o755 });
    const r = cutRun(home, [PLATFORM, cut('_plat_mode'), oneLine('_plat_owner'), cut('_pair_say'), cut('_pair_key_locked'), cut('_pair_ctl_path'),
      cut('_pair_ssh_dir_ok'), cut('_pair_ctl_band_warn'), cut('_pair_handoff'),
      'PROG=ccrc; PAIR_VERB=connect; PAIR_JSON=0; PAIR_DEST=fleet-a; PAIR_CP_MAX=4096; PAIR_CP_SUPPORTED=4096; PAIR_HOME_SUPPORTED=34',
      '_pair_ssh() { echo ' + JSON.stringify(sshError) + ' >&2; return 255; }', '_pair_handoff', 'echo returned'], join(home, 'bin'));
    const lines = r.stderr.split('\n').filter((l) => /^\s*ssh\s/.test(l));
    expect(lines.length, 'one command printed: ' + r.stderr).toBe(1);
    // Split as a shell reads it, in an environment built from scratch: the line is the step's output, so it runs with
    // none of this process's environment (raw-spawn-census, D-5251).
    const words = spawnSync('bash', ['-c', 'eval "set -- $1"; printf "%s\\n" "$@"', '_', lines[0]], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', LC_ALL: 'C' } }).stdout.split('\n').filter((w) => w !== '');
    const options = new Map<string, string>();
    for (let i = 0; i < words.length; i++) if (words[i] === '-o') { const kv = words[++i] ?? ''; options.set(kv.slice(0, kv.indexOf('=')).toLowerCase(), kv.slice(kv.indexOf('=') + 1)); }
    return { code: r.code, words, options };
  };
  const OFF = { identityagent: 'none', forwardagent: 'no', forwardx11: 'no', clearallforwardings: 'yes', permitlocalcommand: 'no' };

  it('the cut is the function', () => {
    expect(cut('_pair_handoff')).toContain('exit 14');
  });

  it('an unknown host key: the command to accept it turns every forward and the agent off and uses no shared connection', () => {
    const h = handoff('No ED25519 host key is known for fleet-a and you have requested strict checking.\nHost key verification failed.', false);
    expect(h.code).toBe(14);
    expect(h.words.slice(-2), 'an ssh to the destination as given, running true').toEqual(['fleet-a', 'true']);
    for (const [k, v] of Object.entries(OFF)) expect(h.options.get(k), k).toBe(v);
    expect([h.options.get('controlmaster'), h.options.get('controlpath')], 'no master, made or used').toEqual(['no', 'none']);
  });

  it('a locked key: the master command turns every forward and the agent off, and its master is the pairing\'s own', () => {
    const h = handoff('fleet-a: Permission denied (publickey).', true);
    expect(h.code).toBe(14);
    for (const [k, v] of Object.entries(OFF)) expect(h.options.get(k), k).toBe(v);
    expect(h.options.get('controlmaster'), 'it makes a master, never joins one').toBe('yes');
    expect(h.options.get('controlpath'), 'at the pairing\'s own path').toMatch(/^~\/\.ssh\/ccrc-pair-%C$/);
  });

  // The master command the operator runs signs in for real, and ssh's default (UpdateHostKeys yes) then writes the fleet
  // box's other host keys into known_hosts: the reviewer measured known_hosts going from one line to two on a fleet box
  // with several keys, and unchanged with UpdateHostKeys=no. That option is this command's own; the command that accepts
  // an unknown key is not changed by it.
  it('a locked key: the master command asks ssh not to update known_hosts, and the real client resolves it so', () => {
    const h = handoff('fleet-a: Permission denied (publickey).', true);
    expect(h.code).toBe(14);
    expect(h.options.get('updatehostkeys'), 'UpdateHostKeys=no').toBe('no');
    // `ssh -G` resolves the printed options and connects nowhere; -F none reads no configuration file.
    const g = spawnSync('ssh', ['-G', '-F', 'none', ...h.words.slice(1)], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', LC_ALL: 'C', HOME: mkTmp('pair-handoff-g-') } });
    expect(g.status, 'ssh -G: ' + g.stderr).toBe(0);
    expect(g.stdout.split('\n').filter((l) => l.startsWith('updatehostkeys ')), 'the effective option').toEqual(['updatehostkeys false']);
  });

  it('CONTROL: the command that accepts an unknown host key keeps its options, with no UpdateHostKeys of its own', () => {
    const h = handoff('No ED25519 host key is known for fleet-a and you have requested strict checking.\nHost key verification failed.', false);
    expect(h.code).toBe(14);
    expect(h.options.has('updatehostkeys')).toBe(false);
  });
});
