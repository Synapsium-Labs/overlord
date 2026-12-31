// Kit W25, Task 4 (plan docs/superpowers/plans/2026-12-18-kit-w25-install.md; decisions 8 and 11): the test box's kit desk: the role and
// the one-at-a-time refusals, the release and drop acts, the reaper's released and unreleased split, and the service's two routes.
import { chmodSync, mkdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { KIT_INSTALL_TTL_MS, type KitInstallSource, type KitStateFrame, type KitSubmit } from '../../shared/kitInstall.js';
import { readTestboxFrame } from '../../shared/testbox.js';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import type { MirrorOps } from '../src/testbox/mirror.js';
import { FRAME_HANDLERS, TestboxService, type Conn, type ServiceSettings } from '../src/testbox/service.js';
import type { SystemManager } from '../src/testbox/systemd.js';
import { KIT_BOX_KEEP_MS, KIT_REAP_EVERY_MS, KitActFailed, KitDesk } from '../src/testbox/kitDesk.js';
import { kitInstallDir } from '../src/testbox/kitFetch.js';
import type { TestboxConfig } from '../src/testbox/config.js';
import { kitDeskFor, serviceFor } from '../src/testbox/main.js';
import { PRISTINE_KNOBS } from '../src/testbox/pristine.js';
import { TOOLS_KNOBS } from '../src/testbox/tools.js';
import { mkTmp } from './tmpHelpers.js';

const ID = (n: number): string => n.toString(16).padStart(32, '0');
const SOURCE: KitInstallSource = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };
const SUBMIT = (n: number): KitSubmit => ({ t: 'kit.submit', installId: ID(n), source: SOURCE });
const T0 = 1_800_000_000_000;
const MIN = 60_000; const HOUR = 3_600_000;
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

const endedFrame = (n: number): KitStateFrame => ({ t: 'kit.state', installId: ID(n), state: 'ended', refusal: 'not-found', detail: 'none', check: null });

function desk(role: 'test-box' | 'not-test-box' = 'test-box', run: (id: string) => Promise<KitStateFrame> = async (id) => endedFrame(parseInt(id, 16))): { d: KitDesk; root: string } {
  const root = mkTmp('kit-desk-');
  return { root, d: new KitDesk({ role, run: (id) => run(id), root }) };
}

/** An install directory: a tar of known bytes, and its check time. */
function install(root: string, n: number, o: { tar?: string; at?: number | null; released?: boolean } = {}): string {
  const dir = kitInstallDir(root, ID(n));
  mkdirSync(dir, { recursive: true });
  if (o.tar !== undefined) writeFileSync(path.join(dir, 'package.tar'), o.tar);
  if (o.at !== null) writeFileSync(path.join(dir, 'checked-at'), `${o.at ?? T0}\n`);
  if (o.released === true) writeFileSync(path.join(dir, 'released'), 'x\n');
  return dir;
}

describe('the desk answers a submission', () => {
  it('runs it: a running state, then the runner\'s ended state', async () => {
    const { d } = desk();
    const got: KitStateFrame[] = [];
    d.submit(SUBMIT(1), (s) => got.push(s));
    expect(got.map((s) => s.state)).toEqual(['running']);
    await new Promise((r) => setTimeout(r, 5));
    expect(got.map((s) => s.state)).toEqual(['running', 'ended']);
    expect(got[1]).toEqual(endedFrame(1));
    expect(d.idle()).toBe(true);
  });

  it('refuses a second submit while one runs, box-busy, and takes the next after', async () => {
    let release!: () => void;
    const { d } = desk('test-box', (id) => new Promise((r) => { release = () => r(endedFrame(parseInt(id, 16))); }));
    const first: KitStateFrame[] = []; const second: KitStateFrame[] = [];
    d.submit(SUBMIT(1), (s) => first.push(s));
    d.submit(SUBMIT(2), (s) => second.push(s));
    expect(second).toEqual([{ t: 'kit.state', installId: ID(2), state: 'refused', refusal: 'box-busy', detail: null, check: null }]);
    expect(d.idle()).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 5));
    expect(first.map((s) => s.state)).toEqual(['running', 'ended']);
    expect(d.idle()).toBe(true);
    const third: KitStateFrame[] = [];
    d.submit(SUBMIT(3), (s) => third.push(s));
    expect(third[0]!.state).toBe('running');
  });

  it('refuses on a node whose config is not the test box\'s, not-test-box, and runs nothing', () => {
    let ran = 0;
    const { d } = desk('not-test-box', async (id) => { ran += 1; return endedFrame(parseInt(id, 16)); });
    const got: KitStateFrame[] = [];
    d.submit(SUBMIT(1), (s) => got.push(s));
    expect(got).toEqual([{ t: 'kit.state', installId: ID(1), state: 'refused', refusal: 'not-test-box', detail: null, check: null }]);
    expect(ran).toBe(0);
  });

  it('a runner that throws ends the install fetch-failed and frees the desk', async () => {
    const { d } = desk('test-box', async () => { throw new Error('boom\nsecond'); });
    const got: KitStateFrame[] = [];
    d.submit(SUBMIT(1), (s) => got.push(s));
    await new Promise((r) => setTimeout(r, 5));
    expect(got[1]).toMatchObject({ state: 'ended', refusal: 'fetch-failed', check: null });
    expect(got[1]!.detail).not.toMatch(/\n/);
    expect(d.idle()).toBe(true);
  });
});

describe('the acts', () => {
  const TAR = 'tar bytes';

  it('release with the right hash writes released: the hash and one newline, and nothing else', async () => {
    const { d, root } = desk(); const dir = install(root, 1, { tar: TAR });
    expect(await d.act({ t: 'kit.act', installId: ID(1), act: 'release', tarSha256: sha(TAR) })).toEqual({ t: 'kit.acted', installId: ID(1), act: 'release', outcome: 'done' });
    expect(readFileSync(path.join(dir, 'released'), 'utf8')).toBe(`${sha(TAR)}\n`);
    expect(statSync(path.join(dir, 'released')).mode & 0o777).toBe(0o640);
  });

  it('release with another hash answers mismatch and writes nothing', async () => {
    const { d, root } = desk(); const dir = install(root, 1, { tar: TAR });
    expect((await d.act({ t: 'kit.act', installId: ID(1), act: 'release', tarSha256: sha('other') })).outcome).toBe('mismatch');
    expect(existsSync(path.join(dir, 'released'))).toBe(false);
  });

  it('release on a dropped id, or an install with no tar, answers absent', async () => {
    const { d, root } = desk();
    expect((await d.act({ t: 'kit.act', installId: ID(1), act: 'release', tarSha256: sha(TAR) })).outcome).toBe('absent');
    install(root, 2);
    expect((await d.act({ t: 'kit.act', installId: ID(2), act: 'release', tarSha256: sha(TAR) })).outcome).toBe('absent');
  });

  it('drop removes the install\'s directory, and a second drop answers absent', async () => {
    const { d, root } = desk(); const dir = install(root, 1, { tar: TAR, released: true });
    expect(await d.act({ t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null })).toEqual({ t: 'kit.acted', installId: ID(1), act: 'drop', outcome: 'done' });
    expect(existsSync(dir)).toBe(false);
    expect((await d.act({ t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null })).outcome).toBe('absent');
  });

  it('a failure that is not absence is not "absent": an unreadable install rejects, for a release and for a drop', async () => {
    const { d, root } = desk(); const dir = install(root, 1, { tar: TAR });
    chmodSync(dir, 0o000);
    try {
      await expect(d.act({ t: 'kit.act', installId: ID(1), act: 'release', tarSha256: sha(TAR) })).rejects.toBeInstanceOf(KitActFailed);
      await expect(d.act({ t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null })).rejects.toBeInstanceOf(KitActFailed);
    } finally { chmodSync(dir, 0o755); }
    expect(existsSync(path.join(dir, 'package.tar'))).toBe(true);
    expect(existsSync(path.join(dir, 'released'))).toBe(false);
  });

  it('the install being fetched now is neither released nor dropped: absent, and the run is undisturbed', async () => {
    let release!: () => void;
    const { d, root } = desk('test-box', (id) => new Promise((r) => { release = () => r(endedFrame(parseInt(id, 16))); }));
    d.submit(SUBMIT(7), () => {});
    const dir = install(root, 7, { tar: TAR, at: null });
    expect(await d.act({ t: 'kit.act', installId: ID(7), act: 'drop', tarSha256: null })).toEqual({ t: 'kit.acted', installId: ID(7), act: 'drop', outcome: 'absent' });
    expect((await d.act({ t: 'kit.act', installId: ID(7), act: 'release', tarSha256: sha(TAR) })).outcome).toBe('absent');
    expect(existsSync(path.join(dir, 'package.tar'))).toBe(true);
    expect(existsSync(path.join(dir, 'released'))).toBe(false);
    expect(d.idle()).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 5));
    expect(d.idle()).toBe(true);
    // Once it has ended, the same drop is a drop.
    expect((await d.act({ t: 'kit.act', installId: ID(7), act: 'drop', tarSha256: null })).outcome).toBe('done');
  });

  it('a link at an install id is no install: drop leaves its target', async () => {
    const { d, root } = desk(); const elsewhere = mkTmp('kit-elsewhere-');
    writeFileSync(path.join(elsewhere, 'keep'), 'k');
    mkdirSync(path.join(root, 'captures', 'kit'), { recursive: true });
    symlinkSync(elsewhere, kitInstallDir(root, ID(1)));
    expect((await d.act({ t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null })).outcome).toBe('absent');
    expect(existsSync(path.join(elsewhere, 'keep'))).toBe(true);
  });
});

describe('the reaper', () => {
  it('removes an unreleased install at 24 h and 1 min, keeps one at 23 h 59 min', () => {
    const { d, root } = desk(); const a = install(root, 1); const b = install(root, 2);
    d.reap(T0 + KIT_INSTALL_TTL_MS - MIN);
    expect([existsSync(a), existsSync(b)]).toEqual([true, true]);
    d.reap(T0 + KIT_INSTALL_TTL_MS + MIN);
    expect([existsSync(a), existsSync(b)]).toEqual([false, false]);
  });

  it('keeps a released install at 25 h and removes it at 27 h', () => {
    const { d, root } = desk(); const dir = install(root, 1, { released: true });
    d.reap(T0 + 25 * HOUR);
    expect(existsSync(dir)).toBe(true);
    d.reap(T0 + 27 * HOUR);
    expect(existsSync(dir)).toBe(false);
    expect(KIT_BOX_KEEP_MS).toBe(26 * HOUR);
    expect(KIT_REAP_EVERY_MS).toBe(60_000);
  });

  it('a directory with no readable checked-at goes 26 h after its mtime, not before', () => {
    const { d, root } = desk(); const none = install(root, 1, { at: null }); const junk = install(root, 2, { at: null });
    writeFileSync(path.join(junk, 'checked-at'), 'not a time');
    for (const dir of [none, junk]) utimesSync(dir, new Date(T0), new Date(T0));
    d.reap(T0 + 25 * HOUR);
    expect([existsSync(none), existsSync(junk)]).toEqual([true, true]);
    d.reap(T0 + 27 * HOUR);
    expect([existsSync(none), existsSync(junk)]).toEqual([false, false]);
  });

  it('never touches a name that is not an all-hex id, or a link', () => {
    const { d, root } = desk(); const base = path.join(root, 'captures', 'kit');
    mkdirSync(path.join(base, 'builds'), { recursive: true });
    mkdirSync(path.join(base, `${ID(1).slice(0, 31)}G`), { recursive: true });
    mkdirSync(path.join(base, ID(1).toUpperCase().replace(/0/g, 'A')), { recursive: true });
    writeFileSync(path.join(base, 'stray-file'), 'x');
    const target = mkTmp('kit-target-'); writeFileSync(path.join(target, 'keep'), 'k');
    symlinkSync(target, path.join(base, ID(9)));
    for (const n of ['builds', `${ID(1).slice(0, 31)}G`, ID(1).toUpperCase().replace(/0/g, 'A')]) utimesSync(path.join(base, n), new Date(0), new Date(0));
    d.reap(T0 + 1000 * HOUR);
    expect(existsSync(path.join(base, 'builds'))).toBe(true);
    expect(existsSync(path.join(base, `${ID(1).slice(0, 31)}G`))).toBe(true);
    expect(existsSync(path.join(base, ID(1).toUpperCase().replace(/0/g, 'A')))).toBe(true);
    expect(existsSync(path.join(base, 'stray-file'))).toBe(true);
    expect(existsSync(path.join(target, 'keep'))).toBe(true);
  });

  it('an absent kit directory is nothing to do, and a fetch in progress is never reaped', () => {
    const { d, root } = desk();
    d.reap(T0);
    let release!: () => void;
    const slow = new KitDesk({ role: 'test-box', root, run: (id) => new Promise((r) => { release = () => r(endedFrame(parseInt(id, 16))); }) });
    slow.submit(SUBMIT(5), () => {});
    const dir = install(root, 5, { at: null });
    utimesSync(dir, new Date(0), new Date(0));
    slow.reap(T0 + 1000 * HOUR);
    expect(existsSync(dir)).toBe(true);
    release();
  });
});

describe('the service routes the two frames', () => {
  const SETTINGS = (root: string): ServiceSettings => ({
    root, workers: 2, runTmpdir: '/tmp', toolsDir: path.join(root, 'tools'), envForward: [], runUserPrefix: 'ccrc-tb-',
    reportMaxBytes: 1024, serviceUser: 'svc', runs: 2, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000,
  });
  const service = (kits?: KitDesk, log?: (line: string) => void): TestboxService => new TestboxService({
    settings: SETTINGS('/nonexistent-root'), rows: [], sys: {} as SystemManager, probe: async () => ({ ok: true }), mirror: {} as MirrorOps,
    now: () => T0, chrome: '/x/chrome', release: 'v1.2.3', serviceVersion: '1.2.3', ...(kits === undefined ? {} : { kits }), ...(log === undefined ? {} : { log }),
  });
  const conn = (): { c: Conn; sent: unknown[]; refused: string[] } => {
    const sent: unknown[] = []; const refused: string[] = [];
    return { sent, refused, c: { send: (f) => { sent.push(f); }, refuse: (r) => { refused.push(r); } } };
  };

  it('kit.submit goes to the desk, whose frames pass the frame family\'s one reader', async () => {
    const { d } = desk();
    const { c, sent, refused } = conn();
    await FRAME_HANDLERS['kit.submit']!(service(d), SUBMIT(1), c);
    await new Promise((r) => setTimeout(r, 5));
    expect(refused).toEqual([]);
    expect((sent as KitStateFrame[]).map((s) => s.state)).toEqual(['running', 'ended']);
    for (const f of sent) expect(readTestboxFrame(JSON.stringify(f)).ok).toBe(true);
  });

  it('kit.act is answered with kit.acted over the connection', async () => {
    const { d, root } = desk(); install(root, 1, { tar: 'tar bytes' });
    const { c, sent } = conn();
    await FRAME_HANDLERS['kit.act']!(service(d), { t: 'kit.act', installId: ID(1), act: 'release', tarSha256: sha('tar bytes') }, c);
    expect(sent).toEqual([{ t: 'kit.acted', installId: ID(1), act: 'release', outcome: 'done' }]);
    expect(readTestboxFrame(JSON.stringify(sent[0])).ok).toBe(true);
  });

  it('a kit act that fails is logged and answered with nothing: no frame and no refusal (a refusal reads as an old box)', async () => {
    const { d, root } = desk(); const dir = install(root, 1, { tar: 'tar bytes' });
    const lines: string[] = [];
    const { c, sent, refused } = conn();
    chmodSync(dir, 0o000);
    try { await FRAME_HANDLERS['kit.act']!(service(d, (l) => lines.push(l)), { t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null }, c); } finally { chmodSync(dir, 0o755); }
    expect([sent, refused]).toEqual([[], []]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/kit drop of 0+1 failed/);
  });

  it('a service with no kit desk refuses both frames, as the capture arm does', async () => {
    const { c, sent, refused } = conn();
    await FRAME_HANDLERS['kit.submit']!(service(), SUBMIT(1), c);
    await FRAME_HANDLERS['kit.act']!(service(), { t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null }, c);
    expect(refused).toEqual(['kit.submit is not a frame this service takes', 'kit.act is not a frame this service takes']);
    expect(sent).toEqual([]);
  });

  it('a drain waits for a fetch in progress, and the service reaps through its desk', async () => {
    let release!: () => void;
    const { d, root } = desk('test-box', (id) => new Promise((r) => { release = () => r(endedFrame(parseInt(id, 16))); }));
    const svc = service(d);
    expect(svc.quiet()).toBe(true);
    d.submit(SUBMIT(1), () => {});
    expect(svc.quiet()).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 5));
    expect(svc.quiet()).toBe(true);
    const dir = install(root, 2);
    svc.reapKits(T0 + KIT_INSTALL_TTL_MS + MIN);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('the entry point composes the kit desk (main.ts)', () => {
  /** A fixture box config: nothing on disk the service reads at construction but an empty tools and repos directory. `testBox`
   *  adds the one line `probeRole` reads as "this node's install config named a box key". */
  function cfgOf(testBox: boolean): { cfg: TestboxConfig; root: string } {
    const dir = mkTmp('kit-main-');
    for (const d of ['tools', 'repos', 'run']) mkdirSync(path.join(dir, d), { recursive: true });
    const lines = new Map<string, unknown>([
      [TOOLS_KNOBS[0], { value: '2m 10m' }], [TOOLS_KNOBS[1], { value: '127.0.0.1:4873' }], [TOOLS_KNOBS[2], { value: '' }], [PRISTINE_KNOBS[1], { value: '7d' }],
      ...(testBox ? [['A_BOX_LINE', { key: 'A_BOX_LINE', def: '', value: dir, from: 'file' }] as [string, unknown]] : []),
    ]);
    const root = path.join(dir, 'box');
    const cfg: TestboxConfig = {
      runs: 1, sessionRuns: 1, workers: 1, runTmpdir: '/tmp', root, repos: path.join(dir, 'repos'), fetchEveryMs: 60_000, retentionMs: 3_600_000,
      registryKeepMs: 86_400_000, reportMaxBytes: 1024, toolsDir: path.join(dir, 'tools'), envForward: [], runUserPrefix: 'ccrc-tb-', logTail: 5,
      serviceUser: 'ccrc-tb-svc', listen: { host: '127.0.0.1', port: 0 }, tokenFile: path.join(dir, 'no-token'), unitMaxMs: 60_000,
      lines: lines as unknown as TestboxConfig['lines'],
    };
    return { cfg, root };
  }
  const conn = (): { c: Conn; sent: unknown[]; refused: string[] } => {
    const sent: unknown[] = []; const refused: string[] = [];
    return { sent, refused, c: { send: (f) => { sent.push(f); }, refuse: (r) => { refused.push(r); } } };
  };

  it('serviceFor wires the kit desk: a kit.act is answered, never refused as a frame the service does not take', async () => {
    const { cfg } = cfgOf(true);
    const dir = mkTmp('kit-main-run-');
    const svc = serviceFor(cfg, path.join(dir, 'release'), () => undefined, { sys: {} as SystemManager, box: { runtimeDir: path.join(dir, 'svc'), drainRequest: path.join(dir, 'request'), now: () => T0 } });
    const { c, sent, refused } = conn();
    await FRAME_HANDLERS['kit.act']!(svc, { t: 'kit.act', installId: ID(1), act: 'drop', tarSha256: null }, c);
    expect(refused).toEqual([]);
    expect(sent).toEqual([{ t: 'kit.acted', installId: ID(1), act: 'drop', outcome: 'absent' }]);
  });

  it('serviceFor wires the Atlassian CLI\'s capture and the terminal module: the unit is asked for before a fetch, and a held binary starts the build', async () => {
    const { cfg, root } = cfgOf(true);
    const dir = mkTmp('kit-main-twg-');
    const release = path.join(dir, 'release');
    for (const f of ['server/package.json', 'server/package-lock.json', 'server/scripts/fix-node-pty-helper.mjs', 'agent/package.json']) {
      mkdirSync(path.dirname(path.join(release, f)), { recursive: true });
      writeFileSync(path.join(release, f), '{}');
    }
    writeFileSync(path.join(release, 'build.json'), '{"version":"v1.2.3"}');
    const asked: string[] = [];
    const ran: string[] = [];
    const sys = {
      loaded: async (u: string) => { asked.push(u); return false; }, run: async (u: string) => { ran.push(u); return { exit: 1, result: 'exit-code' }; },
      active: async () => false, stop: async () => undefined,
    } as SystemManager;
    const svc = serviceFor(cfg, release, () => undefined, { sys, box: { runtimeDir: path.join(dir, 'svc'), drainRequest: path.join(dir, 'request'), now: () => T0 } });
    const { c, sent } = conn();
    await FRAME_HANDLERS['kit.submit']!(svc, { t: 'kit.submit', installId: ID(1), source: { kind: 'twg-release', manifest: TWG_MANIFEST.id } }, c);
    await vi.waitFor(() => { expect(sent.at(-1)).toMatchObject({ state: 'ended', refusal: 'twg-box-not-applied', check: null }); });
    expect(asked).toEqual(['ccrc-testbox-twg-capture.service']);

    await svc.tick();
    await svc.idle();
    expect(ran, 'no binary is held').toEqual([]);
    mkdirSync(path.join(root, 'twg', TWG_MANIFEST.id), { recursive: true });
    writeFileSync(path.join(root, 'twg', TWG_MANIFEST.id, 'twg'), 'held');
    await svc.tick();
    await svc.idle();
    expect(ran).toContain('ccrc-testbox-install.service');
    const spec = readFileSync(path.join(root, 'specs', 'install'), 'utf8').split('\0');
    expect(spec).toContain('Lv1.2.3');
    expect(spec).toContain(`Q${process.versions.node}`);
    expect(spec.filter((r) => /^[YZ]/.test(r))).toEqual([]);
  });

  it('kitDeskFor reads the role from the box\'s own lines: a node with no box key refuses not-test-box, a test box runs', async () => {
    const run = async (id: string): Promise<KitStateFrame> => endedFrame(parseInt(id, 16));
    const plain = kitDeskFor(cfgOf(false).cfg, () => T0, run);
    const got: KitStateFrame[] = [];
    plain.submit(SUBMIT(1), (s) => got.push(s));
    expect(got.map((s) => [s.state, s.refusal])).toEqual([['refused', 'not-test-box']]);
    const box = kitDeskFor(cfgOf(true).cfg, () => T0, run);
    const ran: KitStateFrame[] = [];
    box.submit(SUBMIT(2), (s) => ran.push(s));
    await new Promise((r) => setTimeout(r, 5));
    expect(ran.map((s) => s.state)).toEqual(['running', 'ended']);
  });
});
