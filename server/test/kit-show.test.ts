// Kit W26, slice kit-document-read (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §7 and §9): the unpinned cases of
// `ccrc kit show`: what it says when there is no document to print. The pinned case (`kit-document-show.test.ts`) runs it against the
// real server. Here the real `ccd/ccrc` asks a stub `ccrc-api` in a fixture HOME, or the real client asks a loopback stand-in
// for an older server, so nothing reaches a live server. The client exits 0 on any HTTP answer, so the verb must judge the answer.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { boundedExec } from '../../agent/src/testbox/exec.js';
import { CHILD_DENY_RULES } from '../../shared/api.js';
import { KIT_DOCUMENT_MAX_BYTES } from '../../shared/kitDocument.js';
import { loadConfig } from '../src/config.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { CCRC_API } from './ccdWsHelpers.js';
import { writeClientHome } from './ccrcApiClient.js';
import { mkTmp } from './tmpHelpers.js';

const CCRC = path.resolve(__dirname, '../../ccd/ccrc');
const DOC = { version: 1, storeDigest: 'a'.repeat(64), sources: [], packages: [{ name: 'bare-tool', source: '', version: '0.9.0' }], layers: { role: {}, project: {} } };

/** A fixture HOME whose `ccrc-api` is this script. */
function box(script: string): string {
  const home = mkTmp('ccrc-kit-show-');
  mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), script, { mode: 0o755 });
  return home;
}
const answering = (body: string, exit = 0): string => `#!/bin/sh\ncat <<'EOF'\n${body}\nEOF\necho 'http 200' >&2\nexit ${exit}\n`;
const show = async (home: string, args: string[] = ['kit', 'show'], curl: 'poison' | 'loopback' = 'poison') => {
  const env = ccrcContainedEnv(home, process.env, { managers: false, curl }) as Record<string, string>;
  return boundedExec({ ...env, CLAUDECODE: '1' }, 60_000)('/bin/bash', [CCRC, ...args]);
};

describe('ccrc kit show, when there is no document to print', () => {
  it('prints the document and nothing else when there is one', async () => {
    const r = await show(box(answering(JSON.stringify({ ok: true, document: DOC }))));
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(DOC);
  });

  it('prints a kit over the limit of a given text whole (review 6718 R1)', async () => {
    const packages = Array.from({ length: 3000 }, (_, i) => ({ name: `pkg-${i}-${'x'.repeat(40)}`, source: '', version: '0.9.0' }));
    const body = JSON.stringify({ ok: true, document: { ...DOC, packages } });
    expect(body.length, 'the kit is small, so this case proves nothing').toBeGreaterThan(KIT_DOCUMENT_MAX_BYTES);
    const r = await show(box(answering(body)));
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ ...DOC, packages });
  });

  it.each<[string, string, number, RegExp]>([
    ['the store cannot be read', '{"ok":false,"error":"store-unreadable","detail":"kit_packages row"}', 0, /the read was refused: store-unreadable: kit_packages row/],
    ['the box token is refused', '{"ok":false,"error":"unauthenticated","verdict":"no-session","detail":"GET /api/kit/document takes a session cookie OR the box token"}', 0, /the read was refused: unauthenticated: GET/],
    ['a refusal carries a document all the same', JSON.stringify({ ok: false, error: 'store-unreadable', document: DOC }), 0, /the read was refused: store-unreadable/],
    ['an older server, sign-in dark', '{"ok":false,"error":"not-found"}', 0, /the server is older than this command/],
    ['an older server with no console bundle, sign-in dark', '{"message":"Route GET:/api/kit/document not found","error":"Not Found","statusCode":404}', 0, /the server is older than this command/],
    ['an older server, sign-in armed', '{"ok":false,"error":"unauthenticated","verdict":"no-session"}', 0, /the server is older than this command/],
    ['an older ccrc-api', '{"ok":false,"error":"unknown-verb","detail":"no such verb: kit show"}', 2, /ccrc-api is older than this command/],
    ['no server answers', '{"ok":false,"error":"transport","detail":"no response from the server (curl rc 7)"}', 3, /the server could not be reached/],
    ['the answer is no JSON', '<html>proxy</html>', 0, /answer could not be read/],
    ['the answer is empty', '', 0, /answer could not be read/],
    ['the document is missing', '{"ok":true}', 0, /answer could not be read/],
    ['the document is a list', '{"ok":true,"document":[]}', 0, /answer could not be read/],
  ])('%s: it fails, says so on stderr and prints nothing (review 6707 F12)', async (_what, body, exit, said) => {
    const r = await show(box(answering(body, exit)));
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(said);
  });

  it('a refusal\'s text reaches the terminal with no control byte', async () => {
    const r = await show(box(answering('{"ok":false,"error":"store-unreadable","detail":"a\\u001b[2Jb"}')));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('store-unreadable: a?[2Jb');
  });

  it('a box with no ccrc-api says so', async () => {
    const r = await show(mkTmp('ccrc-kit-show-none-'));
    expect([r.status, r.stdout]).toEqual([1, '']);
    expect(r.stderr).toMatch(/is not on this box/);
  });

  it('kit with no subcommand, another one or an argument is a usage error', async () => {
    const home = box(answering(JSON.stringify({ ok: true, document: DOC })));
    for (const args of [['kit'], ['kit', 'apply'], ['kit', 'show', 'x']]) {
      const r = await show(home, args);
      expect([args, r.status, r.stdout]).toEqual([args, 2, '']);
    }
  });
});

describe('ccrc kit show against a server from before the document', () => {
  // What such a server answers is measured on this tree's own: a path under `/api/kit` that no door registers.
  it.each([false, true])('its answer to a door it lacks reads as an older server (sign-in armed: %s)', async (armed) => {
    const root = mkTmp('ccrc-kit-show-old-');
    const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
    const token = 'b'.repeat(64);
    const app = await buildServer({
      cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: armed, cookieSecure: false },
      mailToken: token, tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
      runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
    });
    const lacking = await app.inject({ method: 'GET', url: '/api/kit/no-such-door', headers: { 'x-ccrc-mail-token': token } });
    await app.close();
    expect(lacking.statusCode).toBe(armed ? 401 : 404);
    const old = createServer((_req, res) => { res.writeHead(lacking.statusCode, { 'content-type': 'application/json' }); res.end(lacking.body); });
    await new Promise<void>((done) => { old.listen(0, '127.0.0.1', done); });
    try {
      const home = box(`#!/bin/sh\nexec bash '${CCRC_API}' "$@"\n`);
      const port = (old.address() as AddressInfo).port;
      writeClientHome(home, `http://127.0.0.1:${port}`, token);
      writeFileSync(path.join(home, 'curl-allow-ports'), `${port}\n`);   // the loopback curl front reaches only a listed port
      const r = await show(home, ['kit', 'show'], 'loopback');
      expect([r.status, r.stdout], r.stderr).toEqual([1, '']);
      expect(r.stderr).toMatch(/the server is older than this command and has no kit document/);
    } finally { await new Promise((done) => { old.close(done); }); }
  });
});

describe('ccrc kit show is a read, open to every session', () => {
  it('no child deny rule names it (review 6707 F6)', () => {
    expect(CHILD_DENY_RULES.length).toBeGreaterThan(0);
    expect(CHILD_DENY_RULES.filter((r) => /\bkit[ :]+show\b|(?:ccrc|overlord)(?:-api)? kit(?::|\b(?! ))/.test(r))).toEqual([]);
  });
});
