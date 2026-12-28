// Kit wave 26, slice `kit-document-read` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, section 7; plan
// docs/superpowers/plans/2026-12-25-kit-json-document.md, Task 1): `overlord kit show` prints the kit document. A strict expected
// failure until the slice's implementation lands, whose pull request removes only the `.fails` marker.
//
// The command is the real `ccd/ccrc` and `ccd/ccrc-api`, run in a fixture HOME against the real server on a loopback port of its
// own, over a fixture coordination database. Nothing here reads the live HOME, a live store or a secret slot.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { modelsEnv } from '../../agent/src/modelsop.js';
import { boundedExec } from '../../agent/src/testbox/exec.js';
import type { SeedPlan } from '../../shared/kit.js';
import { loadConfig } from '../src/config.js';
import { FORBIDDEN_PATTERNS } from '../src/coord/approvalguard.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { applySeed, kitEvents, setLayer } from '../src/kit/kitStore.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';

describe('overlord kit show (a strict expected failure until the implementation pull request)', () => {
  // @promise OVD-S231
  it.fails('prints the document the console reads, under both names, inside a session and outside one, and writes nothing', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-show-'));
    const apps: FastifyInstance[] = [];
    try {
      const box = path.join(root, 'server-box');
      const home = path.join(root, 'fleet-box');
      const coord = new CoordStore(openCoordDb(path.join(box, '.ccrc', 'coord.db')));
      const parts = { skills: ['skill-a'], agents: [], mcpServers: [], hookEvents: ['Stop'] };
      expect(applySeed(coord.db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [
          { name: 'review-tools@market-a', source: 'market-a', version: '1.4.0', kind: 'claude-code-plugin', parts }, { name: 'bare-tool', source: '', version: '0.9.0', kind: 'claude-code-plugin', parts },
        ],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['bare-tool', 'review-tools@market-a'] }, { scope: 'role', key: 'coordinator', packages: [] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(coord.db, { scope: 'project', key: 'project-a', packages: ['review-tools@market-a'] }, 'actor-a', 2);
      const token = 'b'.repeat(64);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      // Sign-in is armed, so the box token alone opens the read.
      const cfg = { ...loadConfig({ CCRC_HOME: box, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false };
      const app = await buildServer({
        cfg, coord, mailToken: token, tmux: new Tmux(run), io: localIOFor(box), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const url = await app.listen({ port: 0, host: '127.0.0.1' });

      // The fleet box as an install leaves it: a launcher for each command, its second name a link beside it, the server's address
      // and the box token.
      const bin = path.join(home, '.local', 'bin');
      for (const d of [bin, path.join(home, '.ccrc'), path.join(home, '.cc-secrets'), path.join(home, 'tmp')]) mkdirSync(d, { recursive: true });
      for (const [name, second] of [['ccrc', 'overlord'], ['ccrc-api', 'overlord-api']] as const) {
        writeFileSync(path.join(bin, name), `#!/bin/sh\nexec bash '${path.resolve('..', 'ccd', name)}' "$@"\n`, { mode: 0o755 });
        symlinkSync(name, path.join(bin, second));
      }
      writeFileSync(path.join(home, '.ccrc', 'agent.env'), `CCRC_SERVER_URL=${url}\n`, { mode: 0o600 });
      writeFileSync(path.join(home, '.cc-secrets', 'ccrc-mail.token'), `${token}\n`, { mode: 0o600 });
      /** Every entry of the fleet box, but its temp folder, with its bytes and its times. */
      const standing = (): string[] => readdirSync(home, { recursive: true, encoding: 'utf8' }).filter((f) => f !== 'tmp' && !f.startsWith(`tmp${path.sep}`)).sort().map((f) => {
        const st = lstatSync(path.join(home, f));
        return `${f} ${st.mode} ${st.mtimeMs} ${st.isFile() ? createHash('sha256').update(readFileSync(path.join(home, f))).digest('hex') : ''}`;
      });

      const read = async () => {
        const res = await app.inject({ method: 'GET', url: '/api/kit/document', headers: { [MAIL_TOKEN_HEADER]: token } });
        return { status: res.statusCode, document: (res.json() as { document?: Record<string, unknown> }).document };
      };
      const before = { files: standing(), events: kitEvents(coord.db, 50) };
      const env = { PATH: `${bin}:${modelsEnv(home).PATH}`, LANG: 'C', HOME: home, TMPDIR: path.join(home, 'tmp') };
      const places: { where: string; extra: Record<string, string> }[] = [{ where: 'inside a session', extra: { CLAUDECODE: '1' } }, { where: 'outside one', extra: {} }];
      for (const { where, extra } of places) {
        for (const name of ['overlord', 'ccrc']) {
          const shown = await boundedExec({ ...env, ...extra }, 60_000)(path.join(bin, name), ['kit', 'show']);
          expect(shown.status, `${name} kit show, ${where}: ${shown.stderr}`).toBe(0);
          const { status, document } = await read();
          expect(status).toBe(200);
          expect(document).toMatchObject({ version: 1, layers: { role: { worker: ['bare-tool', 'review-tools@market-a'], coordinator: [] }, project: { 'project-a': ['review-tools@market-a'] } } });
          expect(JSON.parse(shown.stdout), `${name} kit show, ${where}`).toEqual(document);
        }
      }
      // It only reads: no file of the box and no fact of the store moved, and no approval surface calls it the operator's.
      expect(standing()).toEqual(before.files);
      expect(kitEvents(coord.db, 50)).toEqual(before.events);
      for (const command of ['overlord kit show', 'ccrc kit show']) expect(FORBIDDEN_PATTERNS.filter((p) => p.test(command)).map((p) => p.why), command).toEqual([]);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 300_000);
});
