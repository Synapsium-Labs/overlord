// The server's public key on the test box, below the acts that carry it (Kit wave 23, slice twg-box-key; ccd/testbox-box-key and
// server/src/testboxAdmin.ts). The acts themselves, over the whole verb, are held by the pinned cases of OVD-S188 to OVD-S193 in
// testbox-admin-acts, -connect, -routes and testbox-box-package. What is held here:
//   - the box's program asks for root as the owner and the group, in every spelling, and leaves mode 0644. A test cannot run as
//     root, so `chown` and `chgrp` write down what they are asked; each wrong program review 6629 named runs through the same check;
//   - it refuses what is not one whole key, and a step that fails leaves the key placed earlier and no temporary file;
//   - the lane's step asks the box nothing for an act with no key, and says why it failed: the caller's code, or ssh's own;
//   - the route runs none of the three acts when the server cannot read its own key.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import { TESTBOX_ADMIN_CAP } from '../../shared/api.js';
import { TESTBOX_SERVER_KEY_CAP } from '../../shared/testbox-admin.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { registerTestboxAdminRoutes, type TestboxAdminRouteDeps } from '../src/testboxAdmin.js';
import type { TestboxEventInput } from '../src/testboxAudit.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { describeLinuxOnly } from './platformFixtures.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERB = join(REPO, 'ccd', 'ccrc-testbox-admin');
const FILE = join(REPO, 'ccd', 'testbox-box-key');
const KEY = `MCowBQYDK2VwAyEA${Buffer.alloc(32, 0xfb).toString('base64')}`;
const OLD = `MCowBQYDK2VwAyEA${Buffer.alloc(32, 1).toString('base64')}`;
const SVC = 'ccrc-tb-svc';

/** One string constant of the sourced file. */
const constant = (name: string): string => spawnSync('bash', ['-c', '. "$1"; printf %s "${!2}"', '_', FILE, name], { encoding: 'utf8' }).stdout;
const PROGRAM = constant('TBA_SERVER_KEY_PUT_SH');
const GRAMMAR = constant('TBA_SERVER_KEY_RE');

/** One run of a box program under `sh` against a fixture folder holding an old key (or what `at` makes), the owner tools stood in. */
function place(program: string, o: { input?: string; at?: (file: string) => void } = {}) {
  const home = mkTmp('ccrc-testbox-box-key-');
  const etc = join(home, 'etc');
  const bin = join(home, 'bin');
  const log = join(home, 'owners');
  const file = join(etc, 'server-key.pub');
  mkdirSync(etc);
  mkdirSync(bin);
  writeFileSync(log, '');
  // Each word in brackets of its own, so an empty one is seen. A lookup of any user fails, as of one that does not exist.
  for (const tool of ['chown', 'chgrp']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\n{ printf '${tool}'; for a; do printf ' [%s]' "$a"; done; echo; } >>'${log}'\n`, { mode: 0o755 });
  }
  writeFileSync(join(bin, 'id'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  if (o.at) o.at(file); else writeFileSync(file, `${OLD}\n`);
  const r = spawnSync('sh', ['-c', program, 'sh', file, GRAMMAR], {
    env: { PATH: `${bin}:${process.env['PATH']}`, HOME: home, LANG: 'C' }, encoding: 'utf8', input: o.input ?? `${KEY}\n`,
  });
  return { rc: r.status ?? -1, out: r.stdout ?? '', file, etc, asked: readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') };
}

/** What is wrong with the owners a program asked for: nothing, when it asked for root as owner and group and for nobody else. */
function ownerFaults(asked: string[]): string[] {
  const ROOT = '(root|0)';
  const chown = new RegExp(`^chown( \\[-[^\\]]*\\])* \\[(${ROOT}(:${ROOT}?)?|:${ROOT})\\]( \\[[^\\]]+\\])+$`);
  const chgrp = new RegExp(`^chgrp( \\[-[^\\]]*\\])* \\[${ROOT}\\]( \\[[^\\]]+\\])+$`);
  const faults = asked.filter((l) => !(l.startsWith('chown ') ? chown : chgrp).test(l));
  return asked.some((l) => /^chown.* \[(root|0):(root|0)?\]/.test(l)) ? faults : [...faults, 'root was never asked for as owner and group'];
}

describeLinuxOnly('test-box')('the box\'s program asks for root\'s file (review 6629, R2-F1 and R2-F2)', () => {
  const ASK = 'chown root:root -- "$t"';
  const wrong = (ask: string): string => PROGRAM.replace(ASK, () => ask);

  it('the program the lane sends gives the file to root and root\'s group, at 0644, and to nobody else', () => {
    const r = place(PROGRAM);
    expect([r.rc, r.out]).toEqual([0, '']);
    expect(ownerFaults(r.asked)).toEqual([]);
    expect(readFileSync(r.file, 'utf8')).toBe(`${KEY}\n`);
    expect(statSync(r.file).mode & 0o7777).toBe(0o644);
    expect(readdirSync(r.etc)).toEqual(['server-key.pub']);
  });

  it.each([
    ['R2-F1: an unchecked lookup of a user that does not exist, which leaves the owner empty', `chown "$(id -u ${SVC}):$(id -g ${SVC})" "$t"`],
    ['R2-F1: the same lookup after root was asked for', `chown root:root "$t" && chown "$(id -u ${SVC}):" "$t"`],
    ['an empty owner alone', 'chown "" "$t"'],
    ['R2-F2: root\'s, then its group given to the service, the failure ignored', `chown root:root "$t" && { chgrp ${SVC} "$t" || :; }`],
    ['R2-F2: root\'s, then a group from an unchecked lookup', `chown root:root "$t" && chgrp "$(id -g ${SVC})" "$t"`],
    ['the service as owner', `chown ${SVC}:${SVC} "$t"`],
    ['the service as group', `chown root:${SVC} "$t"`],
    ['the owner of the file already there', 'chown --reference="$f" "$t"'],
    ['no owner asked for', ':'],
    ['an owner with no group', 'chown root "$t"'],
  ])('CONTROL: the check is red against a wrong program: %s', (_name, ask) => {
    expect(PROGRAM.split(ASK)).toHaveLength(2);
    const r = place(wrong(ask));
    expect(r.rc, 'the wrong program itself runs to its end, so only the owners tell').toBe(0);
    expect(ownerFaults(r.asked)).not.toEqual([]);
  });

  it('CONTROL: the check takes root\'s other spellings', () => {
    for (const ask of ['chown 0:0 "$t"', 'chown -h root:root "$t"', 'chown root: "$t"', 'chown root:root "$t" && chgrp root "$t"', 'chown root:root "$t" && chgrp 0 "$t"']) {
      expect(ownerFaults(place(wrong(ask)).asked), ask).toEqual([]);
    }
  });
});

describeLinuxOnly('test-box')('the box\'s program refuses, and then changes nothing', () => {
  it.each([
    ['nothing', ''], ['a key cut short', KEY.slice(0, 30)], ['a key and a second line', `${KEY}\n${OLD}\n`], ['a key and more', `${KEY}AAAA\n`],
    ['two halves on two lines', `${KEY.slice(0, 29)}\n${KEY.slice(30)}\n`], ['another kind of key', `${KEY.replace('K2Vw', 'K2Vu')}\n`],
    ['a line of its length', `${'x'.repeat(60)}\n`],
  ])('%s is refused by its shape', (_name, input) => {
    const r = place(PROGRAM, { input });
    expect([r.rc, r.out]).toEqual([1, 'key-shape\n']);
    expect(readFileSync(r.file, 'utf8')).toBe(`${OLD}\n`);
    expect(readdirSync(r.etc)).toEqual(['server-key.pub']);
    expect(r.asked).toEqual([]);
  });

  it('a folder at the key\'s name is refused, and the key is not put inside it', () => {
    const r = place(PROGRAM, { at: (f) => mkdirSync(f) });
    expect([r.rc, r.out]).toEqual([1, 'key-write\n']);
    expect(readdirSync(r.file)).toEqual([]);
    expect(readdirSync(r.etc)).toEqual(['server-key.pub']);
  });

  it('an owner or a mode that cannot be given places nothing and leaves no temporary file', () => {
    for (const step of ['chown root:root', 'chmod 0644']) {
      expect(PROGRAM.split(step), step).toHaveLength(2);
      const r = place(PROGRAM.replace(step, 'false'));
      expect([r.rc, r.out], step).toEqual([1, 'key-write\n']);
      expect(readFileSync(r.file, 'utf8'), step).toBe(`${OLD}\n`);
      expect(readdirSync(r.etc), step).toEqual(['server-key.pub']);
    }
  });
});

describe('the lane\'s step (_tba_server_key_put)', () => {
  // The verb sourced as a library, its own error mapping included. Only the one way to the box is stood in: it writes down its
  // words and its stdin, and answers BOX_RC and BOX_OUT.
  const RIG = '. "$1" || exit 90; _tba_log() { printf "log: %s\\n" "$*"; }; '
    + '_tba_cx_out() { { printf "%s\\n" "$#" "$1" "$2" "${@:4}"; [ "$3" = "$TBA_SERVER_KEY_PUT_SH" ] && echo its-program; cat; } >>"$ASKED"; CX_RC=$BOX_RC; CX_OUT=$BOX_OUT; }; '
    + 'TBA_CODE=""; TBA_SERVER_KEY="$2"; _tba_server_key_put install-failed; echo "rc=$? code=$TBA_CODE"';
  const step = (key: string, boxRc: number, boxOut = ''): { out: string; asked: string } => {
    const home = mkTmp('ccrc-testbox-box-key-lane-');
    mkdirSync(join(home, '.ccrc'));
    const asked = join(home, 'asked');
    const r = spawnSync('bash', ['-c', RIG, '_', VERB, key], {
      env: ghContainedEnv(home, { PATH: process.env['PATH'], HOME: home, LANG: 'C', ASKED: asked, BOX_RC: String(boxRc), BOX_OUT: boxOut }, { systemd: true, tmux: true }),
      encoding: 'utf8', cwd: home,
    });
    return { out: r.stdout ?? '', asked: existsSync(asked) ? readFileSync(asked, 'utf8') : '' };
  };

  it('asks the box nothing when the act carries no key', () => {
    expect(step('', 1)).toEqual({ out: 'rc=0 code=\n', asked: '' });
  });
  it('sends its one program the file\'s path and the grammar as words, and the key on stdin only', () => {
    const r = step(KEY, 0);
    expect(r.out).toBe('rc=0 code=\n');
    expect(r.asked).toBe(`6\nsh\n-c\nsh\n/etc/ccrc-testbox/server-key.pub\n${GRAMMAR}\nits-program\n${KEY}\n`);
  });
  it('a refusal on the box is the caller\'s own code, and a box that was not reached is ssh\'s (D-10072)', () => {
    expect(step(KEY, 1, 'key-write').out).toBe('log: server key: not placed (rc 1: key-write)\nrc=1 code=install-failed\n');
    for (const rc of [97, 255]) expect(step(KEY, rc).out).toContain('rc=1 code=unreachable\n');
  });
});

describe('a key the server cannot read (D-10073)', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { vi.restoreAllMocks(); await app?.close(); app = undefined; });
  const FIELDS: Record<string, Record<string, unknown>> = {
    connect: {
      settings: { CCRC_TESTBOX_WORKERS: '3' },
      repos: [{
        name: 'project-a', fetchUrl: 'https://testbox.invalid/project-a.git', mirrorPath: '/srv/mirror/project-a.git',
        packages: [{ name: 'server', installInputs: ['server/package.json'], commands: ['./node_modules/.bin/vitest'] }], buildOutputs: [], systemTools: [],
      }],
    },
    'apply-release': {}, repair: {}, 'settings-box': { settings: { CCRC_TESTBOX_WORKERS: '3' } },
  };
  const THREE = ['connect', 'apply-release', 'repair'];

  async function rig(caps: string[]) {
    const ran: string[] = [];
    const rows: TestboxEventInput[] = [];
    const signer = vi.fn((): never => { throw new Error('no key here'); });
    app = Fastify({ logger: false });
    const audit = { write: (e: TestboxEventInput) => { rows.push(e); }, recent: () => [], stage: () => {} };
    registerTestboxAdminRoutes(app, {
      gate: (() => ({ pass: true, actor: { label: 'test' }, sessionIdHash: '' })) as unknown as AccountGate,
      ops: { run: async (sub) => { if (sub !== 'status' && sub !== 'read') ran.push(sub); return { kind: 'not-started' }; } },
      audit: audit as unknown as NonNullable<TestboxAdminRouteDeps['audit']>,
      fleetIdentity: () => null, fleetState: () => ({ ccdVerbs: caps }), signer,
    });
    await app.ready();
    const post = (sub: string) => app!.inject({ method: 'POST', url: `/api/testbox/admin/${sub}`, payload: { fields: FIELDS[sub]! } });
    return { post, ran, rows, signer };
  }

  it('refuses Connect, Apply release and Repair as internal, runs nothing and records each', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await rig([TESTBOX_ADMIN_CAP, TESTBOX_SERVER_KEY_CAP]);
    for (const sub of THREE) {
      const res = await r.post(sub);
      expect([res.statusCode, res.json()], sub).toMatchObject([500, { ok: false, error: 'internal' }]);
    }
    expect(r.ran).toEqual([]);
    expect(r.rows.map((e) => [e.act, e.outcome, e.code])).toEqual(THREE.map((act) => [act, 'failed', 'internal']));
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('does not ask for the key for an act that carries none, or for an older fleet box, and runs those acts', async () => {
    const now = await rig([TESTBOX_ADMIN_CAP, TESTBOX_SERVER_KEY_CAP]);
    await now.post('settings-box');
    expect(now.ran).toEqual(['settings-box']);
    expect(now.signer).not.toHaveBeenCalled();
    await app!.close();
    const older = await rig([TESTBOX_ADMIN_CAP]);
    for (const sub of THREE) await older.post(sub);
    expect(older.ran).toEqual(THREE);
    expect(older.signer).not.toHaveBeenCalled();
  });
});
