#!/usr/bin/env node
// deploy/pair-op.mjs — the agent link's one transport for `ccrc pair status` (host pairing spec 2026-12-21, sections 2.3
// and 3.5). `ccd/ccrc` decides every word; this file only opens the one connection and reports what it saw.
//
//   pair-op.mjs hello <wss-url>       a verified TLS connection, the WebSocket upgrade, then the `hello` frame carrying the
//                                     token, read from file descriptor 3 (never an argument, the environment or standard
//                                     input); one word on stdout: accepted | refused | no-answer | unproven | unclassified
//   pair-op.mjs handshake <wss-url>   the verified TLS handshake alone, closed at once with nothing sent; one word:
//                                     proven | no-answer | unproven
//
// What the connection does, and does not do:
//  - It connects directly to the URL's own host and port. No proxy variable is read, and nothing resolves a name except
//    the one connection's own lookup.
//  - TLS verification is on: the chain against the box's trust store (Node's default list with the system store added,
//    and NODE_EXTRA_CA_CERTS), and the certificate's name against the URL's host. Nothing turns it off and nothing falls
//    back to ws, which ccd/ccrc refuses before this file is started at all.
//  - The upgrade request carries no token. The token rides the first frame after the upgrade, the `hello` frame
//    `server/src/remote/client.ts#FleetClient` sends, and only once the handshake has verified.
//  - It follows no redirect: any answer to the upgrade other than one 101 with its Upgrade and Connection headers and one
//    right accept key is `unclassified`, and so is a frame that came with the 101, before the hello was sent.
//
// Exit codes: 0 with the word on stdout, 2 a usage error. It writes no file.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import * as tls from 'node:tls';

const USAGE = 'usage: pair-op.mjs hello <wss-url> | pair-op.mjs handshake <wss-url>';
const DEADLINE_MS = 15000;   // the agent link's own default (FleetClient's connect clock)
const MAX_HEAD = 16384;
const MAX_FRAME = 1 << 20;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const AUTH_CLOSE_CODE = 4401;
// A connection that never opened: the agent does not answer (spec 2.3). Every other failure before the handshake has
// verified is a channel that is not proven.
const NO_ANSWER = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EHOSTDOWN', 'ENETDOWN', 'ENOTFOUND', 'EAI_AGAIN']);

/** The URL's parts, or null. ccd/ccrc has already checked the form; this is the same check, so a call by hand cannot
 *  reach a connection with anything else. */
export function wssTarget(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'wss:' || u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') return null;
  // A host the parser rewrote (a short, hex or integer IPv4 form, which it reads as another address) is not the one
  // written, so it is refused rather than reached (fix round 1, F2). A bracketed IPv6 address keeps its own check in
  // ccd/ccrc; the parser only normalises its spelling.
  const auth = /^wss:\/\/([^/?#]*)/i.exec(raw)?.[1] ?? '';
  const written = auth.startsWith('[') ? auth.slice(0, auth.indexOf(']') + 1) : auth.replace(/:[0-9]*$/, '');
  if (!written.startsWith('[') && written.toLowerCase() !== u.hostname) return null;
  const host = u.hostname.startsWith('[') ? u.hostname.slice(1, -1) : u.hostname;
  if (host === '') return null;
  return { host, port: u.port === '' ? 443 : Number(u.port), path: u.pathname === '' ? '/' : u.pathname, hostHeader: u.host };
}

/** The trust store: Node's default list (its bundled roots and NODE_EXTRA_CA_CERTS) with the system store added. */
function trustStore() {
  try {
    const all = [...tls.getCACertificates('default')];
    try { all.push(...tls.getCACertificates('system')); } catch { /* no system store on this build: the default list */ }
    return all;
  } catch {
    return undefined;   // an older Node: its default list, which is what `ca` left out means
  }
}

/** One masked client frame (RFC 6455 5.3): a client masks every frame it sends. */
export function clientFrame(opcode, payload) {
  const mask = randomBytes(4);
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0x80 | opcode, 0x80 | len])
    : len < 65536 ? Buffer.from([0x80 | opcode, 0x80 | 126, len >> 8, len & 0xff])
      : Buffer.concat([Buffer.from([0x80 | opcode, 0x80 | 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = payload[i] ^ mask[i % 4];
  return Buffer.concat([head, mask, body]);
}

/** The first whole server frame in `buf`: `{ fin, opcode, payload, rest }`, null when more bytes are needed, or
 *  `'bad'` for a frame no server sends (masked, or longer than this reader takes). */
export function serverFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const opcode = buf[0] & 0x0f;
  if ((buf[1] & 0x80) !== 0) return 'bad';
  let len = buf[1] & 0x7f;
  let at = 2;
  if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); at = 4; }
  else if (len === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(MAX_FRAME)) return 'bad';
    len = Number(big); at = 10;
  }
  if (len > MAX_FRAME) return 'bad';
  if (buf.length < at + len) return null;
  return { fin, opcode, payload: buf.subarray(at, at + len), rest: buf.subarray(at + len) };
}

/** What the agent's first frame after the hello says: its `ready` frame, its refusal, or anything else. */
export function classifyFrame(frame) {
  if (frame.opcode === 0x8) {
    const code = frame.payload.length >= 2 ? frame.payload.readUInt16BE(0) : 0;
    return code === AUTH_CLOSE_CODE ? 'refused' : 'unclassified';
  }
  if (frame.opcode !== 0x1 || !frame.fin) return 'unclassified';
  let msg;
  try { msg = JSON.parse(frame.payload.toString('utf8')); } catch { return 'unclassified'; }
  return msg !== null && typeof msg === 'object' && msg.t === 'ready' ? 'accepted' : 'unclassified';
}

/** Whether the answer's head, its lines without the blank one, is the upgrade RFC 6455 4.1 asks for: status 101, one
 *  Upgrade header naming `websocket`, a Connection header listing `upgrade`, and exactly one Sec-WebSocket-Accept header
 *  carrying the digest of `key`. Anything else is not a WebSocket this check can send a token over. */
export function upgradeHeadOk(head, key) {
  if (!/^HTTP\/1\.1 101( |$)/.test(head[0] ?? '')) return false;
  const named = (name) => head.slice(1).map((l) => /^([^:]+):[ \t]*(.*?)[ \t]*$/.exec(l))
    .filter((m) => m !== null && m[1].toLowerCase() === name).map((m) => m[2]);
  const upgrade = named('upgrade');
  const connection = named('connection').flatMap((v) => v.split(',').map((t) => t.trim().toLowerCase()));
  const accept = named('sec-websocket-accept');
  return upgrade.length === 1 && upgrade[0].toLowerCase() === 'websocket'
    && connection.includes('upgrade')
    && accept.length === 1 && accept[0] === createHash('sha1').update(key + WS_GUID).digest('base64');
}

/** Runs one probe and resolves to its word. `token` is null for `handshake`. */
export function probe(target, token, deadlineMs = DEADLINE_MS) {
  return new Promise((resolve) => {
    let done = false;
    let secure = false;
    const key = randomBytes(16).toString('base64');
    const finish = (word) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.destroy();
      resolve(word);
    };
    const opts = {
      host: target.host, port: target.port, rejectUnauthorized: true, ALPNProtocols: ['http/1.1'],
      ...(isIP(target.host) === 0 ? { servername: target.host } : {}),
    };
    const ca = trustStore();
    if (ca !== undefined) opts.ca = ca;
    const sock = tls.connect(opts);
    // `handshake` ends its verified connection gracefully and answers once it has closed, so the far end completes its
    // side of the handshake too and sees a clean close, never a reset.
    const afterSecure = () => (token === null ? 'proven' : 'unclassified');
    const timer = setTimeout(() => finish(secure ? (token === null ? 'proven' : 'no-answer') : 'no-answer'), deadlineMs);
    sock.on('error', (e) => finish(secure ? afterSecure() : (NO_ANSWER.has(e?.code) ? 'no-answer' : 'unproven')));
    sock.on('close', () => finish(secure ? afterSecure() : 'unproven'));
    sock.once('secureConnect', () => {
      // `rejectUnauthorized` has already refused an unverified peer; this is the same answer asked again, so nothing
      // below runs on a connection the handshake did not prove.
      if (!sock.authorized) { finish('unproven'); return; }
      secure = true;
      if (token === null) { sock.end(); return; }
      sock.write(['GET ' + target.path + ' HTTP/1.1', 'Host: ' + target.hostHeader, 'Upgrade: websocket', 'Connection: Upgrade',
        'Sec-WebSocket-Key: ' + key, 'Sec-WebSocket-Version: 13', '', ''].join('\r\n'));
    });
    let buf = Buffer.alloc(0);
    let upgraded = false;
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) { if (buf.length > MAX_HEAD) finish('unclassified'); return; }
        const head = buf.subarray(0, end).toString('latin1').split('\r\n');
        buf = buf.subarray(end + 4);
        // A redirect, an error page or any other status is an answer this check cannot classify (spec 3.5): no second
        // request is made, so the place a redirect names sees nothing. So is an upgrade that is not exactly one
        // (fix round 1, F3), or one with bytes behind it, which the agent sent before it could have read a hello.
        if (!upgradeHeadOk(head, key) || buf.length > 0) { finish('unclassified'); return; }
        upgraded = true;
        sock.write(clientFrame(0x1, Buffer.from(JSON.stringify({ t: 'hello', token }), 'utf8')));
      }
      for (;;) {
        const f = serverFrame(buf);
        if (f === null) return;
        if (f === 'bad') { finish('unclassified'); return; }
        buf = f.rest;
        if (f.opcode === 0x9 || f.opcode === 0xa) continue;   // a ping or a pong says nothing about the hello
        const word = classifyFrame(f);
        if (word === 'accepted') sock.write(clientFrame(0x8, Buffer.from([0x03, 0xe8])));
        finish(word);
        return;
      }
    });
  });
}

async function main(argv) {
  const [mode, url, ...extra] = argv;
  const target = typeof url === 'string' ? wssTarget(url) : null;
  if ((mode !== 'hello' && mode !== 'handshake') || target === null || extra.length > 0) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  let token = null;
  if (mode === 'hello') {
    try { token = readFileSync(3, 'utf8'); } catch { token = ''; }
    if (token === '') { process.stderr.write('pair-op.mjs hello: no token on file descriptor 3\n'); return 2; }
  }
  process.stdout.write(await probe(target, token) + '\n');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv.slice(2));
}
