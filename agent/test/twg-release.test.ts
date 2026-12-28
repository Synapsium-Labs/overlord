// The test box's check and capture of the Atlassian CLI's release (Kit wave 23 PR B, slice 3; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.2 to 4.2 and 5.1): the arms the pinned scenarios leave open.
// The release is a fixture whose pins are worked out here; `fetch` is a stand-in, and nothing reaches a network, a unit or the vendor's
// binary.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { twgContentIdOf } from '../../server/src/kit/installDecide.js';
import { KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES } from '../../shared/kitCheck.js';
import { TWG_RELEASE, type TwgRelease } from '../../shared/twgManifest.js';
import { boundedExec, SERVICE_PATH } from '../src/testbox/exec.js';
import { KIT_FETCH_MAX_FILE_BYTES, kitInstallDir, runKitFetch } from '../src/testbox/kitFetch.js';
import { Refuse } from '../src/testbox/kitRefuse.js';
import { captureTwg, checkedTwgOf, holdsCheckedTwg, unitCapture, type TwgDeps } from '../src/testbox/twgCapture.js';
import { readCaptureOutput, readCaptureReason, twgContentId, twgPackageFiles, TWG_SKILLS } from '../src/testbox/twgPackage.js';
import { checkTwgRelease, checksumsList, distributedIntegrity, registrySigned, type TwgReleaseDeps } from '../src/testbox/twgRelease.js';
import { mkTmp } from './tmpHelpers.js';

/** A new folder under a fixture root, which the shared registry already removes. */
let made = 0;
const freshDir = (root: string, prefix: string): string => { const d = path.join(root, `${prefix}${++made}`); mkdirSync(d); return d; };
const hex = (b: string | Buffer, a = 'sha256'): string => createHash(a).update(b).digest('hex');
const tar = boundedExec({ PATH: SERVICE_PATH, LANG: 'C' }, 30_000);
const signal = (): AbortSignal => new AbortController().signal;
const refusal = async (p: Promise<unknown>): Promise<string> => {
  try { await p; return 'passed'; } catch (e) { if (e instanceof Refuse) return `${e.refusal}: ${e.detail}`; throw e; }
};

/** A whole release at fixture addresses; `over` replaces what one address answers, `pack` what the tarball holds at `bin/twg`. */
function release(over: Record<string, () => Response> = {}, pack: (file: string, binary: Buffer) => void = writeFileSync) {
  const root = mkTmp('ccrc-twg-rel-');
  const binary = Buffer.from('#!/bin/sh\n# the build\n');
  mkdirSync(path.join(root, 'package', 'bin'), { recursive: true });
  pack(path.join(root, 'package', 'bin', 'twg'), binary);
  execFileSync('tar', ['-czf', path.join(root, 'p.tgz'), '-C', root, 'package']);
  const tgz = readFileSync(path.join(root, 'p.tgz'));
  const integrity = `sha512-${createHash('sha512').update(tgz).digest('base64')}`;
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const registry = { package: '@example/twg-linux-x64', version: '1.5.0', key: { id: 'SHA256:one', type: 'ecdsa', spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } };
  const sig = { keyid: 'SHA256:one', sig: sign('sha256', Buffer.from(`${registry.package}@${registry.version}:${integrity}`), privateKey).toString('base64') };
  const distribution = JSON.stringify({ packages: [{ name: registry.package, version: registry.version, tarball: { integrity } }] });
  const at = 'https://release.example.invalid';
  const pins = {
    ...TWG_RELEASE, sha256: hex(binary), distributionSha256: hex(distribution),
    addresses: { ...TWG_RELEASE.addresses, binary: `${at}/twg`, checksums: `${at}/sums`, distribution: `${at}/dist.json` },
  } as TwgRelease;
  const reg = 'https://registry.example.invalid';
  const answers: Record<string, () => Response> = {
    [`${at}/twg`]: () => new Response(binary), [`${at}/sums`]: () => new Response(`${pins.sha256}  twg-${pins.platform}\n`), [`${at}/dist.json`]: () => new Response(distribution),
    [`${reg}/@example%2Ftwg-linux-x64/1.5.0`]: () => new Response(JSON.stringify({ dist: { integrity, tarball: 'https://elsewhere.example.invalid/x.tgz', signatures: [sig, sig] } })),
    [`${reg}/@example%2Ftwg-linux-x64/-/twg-linux-x64-1.5.0.tgz`]: () => new Response(tgz), ...over,
  };
  const asked: string[] = [];
  const deps: TwgReleaseDeps = {
    release: pins, registry, registryBase: `${reg}/`,
    fetch: (async (u: string | URL | Request) => { const url = String(u); asked.push(url); return (answers[url] ?? (() => new Response('', { status: 404 })))(); }) as typeof fetch,
  };
  return { root, at, reg, deps, asked, sig, integrity, binary, check: () => checkTwgRelease(deps, tar, path.join(freshDir(root, 'c-'), 'r'), signal()) };
}

describe('the check of a release', () => {
  it('passes a whole release, from the box\'s own registry and never from an address a file named', async () => {
    const r = release();
    const file = await r.check();
    expect(readFileSync(file).equals(r.binary)).toBe(true);
    expect(r.asked.filter((u) => u.includes('elsewhere'))).toEqual([]);
    expect(r.asked.filter((u) => u.startsWith(r.reg))).toHaveLength(2);
  });

  it('refuses another build at the release\'s own address, although the tarball still holds the pinned one', async () => {
    const at = 'https://release.example.invalid';
    expect(await refusal(release({ [`${at}/twg`]: () => new Response('#!/bin/sh\n# another build\n') }).check()))
      .toBe('twg-release-mismatch: the binary at the release\'s address is not the pinned one (its SHA-256 differs)');
  });

  it('refuses a tarball whose bin/twg is a link, although it leads to the binary already checked', async () => {
    expect(await refusal(release({}, (file) => symlinkSync('../../twg', file)).check()))
      .toBe('twg-release-mismatch: the bin/twg inside the tarball is not the checked binary');
  });

  it('says a file it could not read is unread, never that the release is another one', async () => {
    const at = 'https://release.example.invalid';
    const away = () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.invalid/twg' } });
    for (const [what, url, answer] of [
      ['a redirect off the origin', `${at}/twg`, away], ['an error', `${at}/sums`, () => new Response('', { status: 503 })],
      ['a file over its limit', `${at}/dist.json`, () => new Response(Buffer.alloc(1024 * 1024 + 1))],
      ['no answer', `${at}/twg`, () => { throw new TypeError('fetch failed'); }],
    ] as const) expect(await refusal(release({ [url]: answer }).check()), what).toMatch(/^fetch-failed: the .* could not be read: /);
  });

  it('refuses a checksums file whose lines for this platform do not all carry the pinned hash', () => {
    const p = { platform: 'linux-x64', version: '1.5.0', sha256: 'a'.repeat(64) } as const;
    const other = 'b'.repeat(64);
    expect(checksumsList(`${p.sha256}  twg-linux-x64\n${other}  twg-darwin-arm64\n`, p)).toBe(true);
    expect(checksumsList(`${p.sha256} *twg-linux-x64-v1.5.0\r\n`, p)).toBe(true);
    for (const bad of [`${other}  twg-linux-x64\n`, `${p.sha256}  twg-darwin-arm64\n`, `${p.sha256}  twg-linux-x64\n${other}  twg-linux-x64-v1.5.0\n`, `${p.sha256}\n`, '']) expect(checksumsList(bad, p), bad).toBe(false);
  });

  it('refuses one signature, a third by another key, and an integrity stated twice', () => {
    const r = release();
    expect(registrySigned([r.sig, r.sig], r.deps.registry, r.integrity)).toBe(true);
    for (const bad of [[r.sig], [r.sig, r.sig, { ...r.sig, keyid: 'SHA256:two' }], [r.sig, { ...r.sig, sig: 'AAAA' }], [r.sig, null], 'x']) expect(registrySigned(bad, r.deps.registry, r.integrity)).toBe(false);
    expect(registrySigned([r.sig, r.sig], r.deps.registry, 'sha512-other')).toBe(false);
    const one = { name: 'p', version: '1', tarball: { integrity: 'i' } };
    expect(distributedIntegrity({ packages: [one, { ...one, name: 'q' }] }, 'p', '1')).toBe('i');
    for (const bad of [{ packages: [one, one] }, { packages: [] }, null, { packages: [{ ...one, tarball: null }] }]) expect(distributedIntegrity(bad, 'p', '1')).toBeNull();
  });
});

const skillText = (s: string): string => `---\nname: ${s}\ndescription: words\n---\nBody of ${s}\n`;
/** What a capture unit leaves. */
function output(root: string, over: { upgrade?: unknown } = {}): string {
  const out = freshDir(root, 'out-');
  for (const s of TWG_SKILLS) { mkdirSync(path.join(out, 'skills', s), { recursive: true }); writeFileSync(path.join(out, 'skills', s, 'SKILL.md'), skillText(s)); }
  writeFileSync(path.join(out, 'record.json'), JSON.stringify({ leaves: { 'jira project list': { options: ['--limit'], positionals: 0 } }, upgrade: 'unmeasured', ...over }));
  return out;
}

describe('one capture', () => {
  const capture = (r: ReturnType<typeof release>, box: string, manifest: string, over: Partial<TwgDeps> = {}) => {
    const dir = freshDir(r.root, 'install-');
    const ran: string[] = [];
    const deps: TwgDeps = { ...r.deps, manifest, sys: { loaded: async () => true }, capture: async (b) => { ran.push(b); return output(r.root); }, ...over };
    return { ran, dir, go: (m = manifest) => captureTwg(deps, tar, box, dir, m, signal()) };
  };
  const ONE = 'twg-manifest-1';
  const TWO = 'twg-manifest-2';

  it('keeps the checked binary for the unit, read-only, and drops the one of the manifest before', async () => {
    const r = release();
    const box = path.join(r.root, 'box');
    mkdirSync(path.join(box, 'twg', 'not-a-manifest'), { recursive: true });
    const first = capture(r, box, ONE);
    const got = await first.go();
    expect(first.ran).toEqual([checkedTwgOf(box, ONE)]);
    expect((lstatSync(checkedTwgOf(box, ONE)).mode & 0o777).toString(8)).toBe('555');
    expect([holdsCheckedTwg(box, ONE), holdsCheckedTwg(box, TWO)]).toEqual([true, false]);
    expect(existsSync(path.join(first.dir, 'release')), 'the downloads are gone').toBe(false);
    expect(got.record).toMatchObject({ v: 1, manifest: ONE, sha256: r.deps.release.sha256, upgrade: 'unmeasured' });

    await capture(r, box, ONE).go();
    await capture(r, box, TWO).go();
    expect([holdsCheckedTwg(box, ONE), holdsCheckedTwg(box, TWO)]).toEqual([false, true]);
    expect(existsSync(path.join(box, 'twg', 'not-a-manifest')), 'only a manifest\'s folder is dropped').toBe(true);
  });

  it('opens the kept binary\'s folder to the capture\'s user, whatever mode it had', async () => {
    const r = release();
    const box = path.join(r.root, 'box');
    const kept = path.dirname(checkedTwgOf(box, ONE));
    mkdirSync(kept, { recursive: true });
    chmodSync(kept, 0o700);
    await capture(r, box, ONE).go();
    expect((lstatSync(kept).mode & 0o777).toString(8)).toBe('755');
  });

  it('past its time bound the downloads are told to stop, and the vendor\'s binary is never started', async () => {
    const r = release();
    const box = path.join(r.root, 'box');
    const signals: AbortSignal[] = [];
    const ran: string[] = [];
    // The unpacking, the check's last step, ends only after the whole fetch has already answered.
    let answered!: () => void;
    const afterAnswer = new Promise<void>((resolve) => { answered = resolve; });
    const id = '1'.padStart(32, '0');
    const end = await runKitFetch({
      root: box, now: () => 0, maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, deadlineMs: 300,
      shell: async () => { throw new Error('no git for a release'); }, remoteUrlOf: () => { throw new Error('no repository'); },
      tar: async (cmd, args) => { await afterAnswer; return tar(cmd, args); },
      twg: {
        ...r.deps, manifest: ONE, sys: { loaded: async () => true }, capture: async (b) => { ran.push(b); return output(r.root); },
        fetch: (async (u: string, init: RequestInit) => { signals.push(init.signal!); return r.deps.fetch(u); }) as typeof fetch,
      },
    }, id, { kind: 'twg-release', manifest: ONE });
    expect(end).toMatchObject({ state: 'ended', refusal: 'fetch-failed', detail: 'the fetch passed its time bound', check: null });
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.filter((s) => !s.aborted), 'every download was told to stop').toEqual([]);

    expect(existsSync(kitInstallDir(box, id)), 'the run itself has not ended yet').toBe(true);
    answered();
    await vi.waitFor(() => { expect(existsSync(kitInstallDir(box, id))).toBe(false); }, 10_000);
    expect(ran).toEqual([]);
  });

  it('fetches nothing for another manifest, a box without the unit, or a system manager that does not say', async () => {
    const r = release();
    const box = path.join(r.root, 'box');
    expect(await refusal(capture(r, box, ONE).go(TWO))).toMatch(/^twg-release-mismatch: .*update both/);
    expect(await refusal(capture(r, box, ONE, { sys: { loaded: async () => false } }).go())).toMatch(/^twg-box-not-applied: /);
    expect(await refusal(capture(r, box, ONE, { sys: { loaded: async () => null } }).go())).toMatch(/^fetch-failed: the system manager did not say/);
    expect(r.asked).toEqual([]);
    expect(existsSync(box)).toBe(false);
  });

  it('runs the unit, answers its output, and gives a failed one\'s reason as one short line', async () => {
    const runtime = mkTmp('ccrc-twg-unit-');
    const ran: string[] = [];
    const sys = (exit: number) => ({ run: async (u: string) => { ran.push(u); return { exit, result: exit === 0 ? 'success' : 'exit-code' }; } });
    expect(await unitCapture(sys(0), runtime)('ignored')).toBe(path.join(runtime, 'out'));
    expect(ran).toEqual(['ccrc-testbox-twg-capture.service']);
    expect(await refusal(unitCapture(sys(1), runtime)('ignored'))).toBe('fetch-failed: the capture unit ended 1 (exit-code)');
    writeFileSync(path.join(runtime, 'reason'), 'skills install ended 3\n');
    expect(await refusal(unitCapture(sys(1), runtime)('ignored'))).toBe('fetch-failed: the capture unit ended 1 (exit-code): skills install ended 3');
    execFileSync('mkfifo', [path.join(runtime, 'pipe')]);
    writeFileSync(path.join(runtime, 'long'), 'x'.repeat(4097));
    expect([readCaptureReason(path.join(runtime, 'pipe')), readCaptureReason(path.join(runtime, 'long')), readCaptureReason(runtime)]).toEqual([null, null, null]);
  });
});

describe('the files of the package', () => {
  it('refuses an output whose record or skills folder is missing, a pipe or a link, without opening one', () => {
    const root = mkTmp('ccrc-twg-out-');
    expect(readCaptureOutput(output(root)).files).toHaveLength(3);
    const cases: [string, (out: string) => void][] = [
      ['no record', (o) => rmSync(path.join(o, 'record.json'))],
      ['a record that is a pipe', (o) => { rmSync(path.join(o, 'record.json')); execFileSync('mkfifo', [path.join(o, 'record.json')]); }],
      ['a record that is a link', (o) => { execFileSync('mv', [path.join(o, 'record.json'), path.join(o, 'other')]); execFileSync('ln', ['-s', 'other', path.join(o, 'record.json')]); }],
      ['a record over its limit', (o) => writeFileSync(path.join(o, 'record.json'), `{"leaves":{},"upgrade":null}${' '.repeat(1024 * 1024)}`)],
      ['a record of another shape', (o) => writeFileSync(path.join(o, 'record.json'), '{"leaves":[],"upgrade":null}')],
      ['a skills folder that is a link', (o) => { execFileSync('mv', [path.join(o, 'skills'), path.join(o, 'real')]); execFileSync('ln', ['-s', 'real', path.join(o, 'skills')]); }],
      ['more files than an install may hold', (o) => { for (let i = 0; i <= KIT_INSTALL_MAX_FILES; i += 1) mkdirSync(path.join(o, 'skills', 'twg', `d${i}`)); }],
      ['more bytes than an install may hold', (o) => { writeFileSync(path.join(o, 'skills', 'twg', 'big'), ''); truncateSync(path.join(o, 'skills', 'twg', 'big'), KIT_INSTALL_MAX_BYTES); }],
      ['a skill that is a pipe', (o) => { rmSync(path.join(o, 'skills', 'twg-jira'), { recursive: true }); execFileSync('mkfifo', [path.join(o, 'skills', 'twg-jira')]); }],
    ];
    for (const [what, make] of cases) {
      const out = output(root);
      make(out);
      expect(() => readCaptureOutput(out), what).toThrow(Refuse);
    }
  });

  it('refuses a skill with no front matter, a missing SKILL.md, and a CCRC.md the vendor already wrote', () => {
    const files = TWG_SKILLS.map((s) => ({ path: `skills/${s}/SKILL.md`, bytes: Buffer.from(skillText(s)) }));
    expect(twgPackageFiles(files)).toHaveLength(5);
    expect(() => twgPackageFiles([{ ...files[0]!, bytes: Buffer.from('no front matter\n') }, ...files.slice(1)])).toThrow(Refuse);
    expect(() => twgPackageFiles(files.slice(1))).toThrow(Refuse);
    expect(() => twgPackageFiles([...files, { path: 'skills/twg/references/CCRC.md', bytes: Buffer.from('x') }])).toThrow(Refuse);
  });

  it('gives the content id the server works out for itself', () => {
    const [m, b, t] = ['twg-manifest-1', 'a'.repeat(64), 'b'.repeat(64)];
    expect(twgContentId(m, b, t)).toBe(twgContentIdOf(m, b, t));
    expect(new Set([twgContentId(m, b, t), twgContentId('x', b, t), twgContentId(m, t, t), twgContentId(m, b, b)]).size).toBe(4);
  });
});
