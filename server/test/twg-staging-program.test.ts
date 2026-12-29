// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): the staging program called in this
// process over a stand-in CLI of a few lines, for what the pinned cases, which start it as its unit does, do not measure: that the binary is
// held to its pin before EVERY run, that a limited run is one read and one write, the prompt's expiry, and the modes of what it makes.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TWG_MANIFEST } from '../../shared/twgManifest.js';
import { twgStagingInputText } from '../../shared/twgStaging.js';
import { main as launch } from '../src/kit/twgStagingLauncher.js';
import { STAGING_SLOTS, STAGING_STATE, stagingProgram } from '../src/kit/twgStagingProgram.js';
import { STAGING_START } from './twgStagingFixture.js';
import { mkTmp } from './tmpHelpers.js';

const LINUX = process.platform === 'linux';
const CODE = 'WXYZ-2345';
/** Signs in once `approved` stands, answers every call, and writes down its words. With `swap` it changes the checked binary's bytes at the
 *  run that begins so, as another program that reached the file would. */
const cli = (dir: string, binary: string, swap: string): string => String.raw`#!${process.execPath}
const fs = require('node:fs'); const path = require('node:path');
const D = ${JSON.stringify(dir)}; const words = process.argv.slice(2).filter((a) => !a.startsWith('-')).join(' ');
fs.appendFileSync(D + '/runs', words + '\n'); fs.appendFileSync(D + '/bins', fs.realpathSync(process.argv[1]) + '\n');
const conf = process.env.TWG_CONFIG_DIR + '/auth.conf';
if (${JSON.stringify(swap)} !== '' && words.startsWith(${JSON.stringify(swap)})) { fs.chmodSync(${JSON.stringify(binary)}, 0o755); fs.appendFileSync(${JSON.stringify(binary)}, '// other bytes\n'); }
if (words === 'login') {
  process.stdout.write('Visit: https://auth.atlassian.com/oauth/activate?user_code=${CODE}\nCode: ${CODE}\nOpen in browser? [Y/n] ');
  setInterval(() => { if (!fs.existsSync(D + '/approved')) return; fs.mkdirSync(path.dirname(conf), { recursive: true }); fs.writeFileSync(conf, JSON.stringify({ access_token: 'a' })); process.exit(0); }, 20);
} else if (words === 'logout') { fs.rmSync(conf, { force: true }); process.stdout.write('{"ok":true}\n'); }
else process.stdout.write(JSON.stringify({ ok: true, data: [{ key: 'PROJA-1', id: '101', name: 'To do' }] }) + '\n');
`;

const closing: (() => void)[] = [];
afterEach(() => { for (const c of closing.splice(0)) c(); });

function rig(o: { swap?: string; pin?: string; approve?: boolean } = {}) {
  const dir = mkTmp('ccrc-twg-program-');
  const [store, runtime] = [path.join(dir, 'twg'), path.join(dir, 'run')];
  const binary = path.join(store, TWG_MANIFEST.id, 'twg');
  mkdirSync(path.dirname(binary), { recursive: true });
  mkdirSync(runtime, { mode: 0o710 });
  const text = cli(dir, binary, o.swap ?? '');
  writeFileSync(binary, text);
  chmodSync(binary, 0o555);
  if (o.approve !== false) writeFileSync(path.join(dir, 'approved'), '');
  const notes: string[] = [];
  const stop = new AbortController();
  closing.push(() => stop.abort());
  return {
    runtime, notes, stop, approve: () => writeFileSync(path.join(dir, 'approved'), ''),
    go: (run: 'full' | 'limited') => stagingProgram({
      store, runtime, manifest: TWG_MANIFEST.id, start: { ...STAGING_START, run }, pin: { version: TWG_MANIFEST.release.version, sha256: o.pin ?? createHash('sha256').update(text).digest('hex') },
    }, stop.signal, (l) => notes.push(l)),
    binary, bins: (): string[] => [...new Set(readFileSync(path.join(dir, 'bins'), 'utf8').split('\n').filter((l) => l !== ''))],
    runs: (): string[] => (existsSync(path.join(dir, 'runs')) ? readFileSync(path.join(dir, 'runs'), 'utf8').split('\n').filter((l) => l !== '') : []),
    state: () => { try { return JSON.parse(readFileSync(path.join(runtime, STAGING_STATE), 'utf8')) as { step: string; prompt: { expiresAt: number } | null }; } catch { return null; } },
  };
}
const OPS = Object.values(TWG_MANIFEST.ops);
const isWrite = (words: string): boolean => OPS.filter((op) => words.startsWith(op.path.join(' '))).sort((a, b) => b.path.length - a.path.length).at(0)?.write === true;

describe.runIf(LINUX)('the staging program', () => {
  it('runs nothing of a binary that is not the pinned one, and never again one whose bytes change after a run', async () => {
    const wrong = rig({ pin: '0'.repeat(64) });
    const none = await wrong.go('full');
    expect(wrong.runs()).toEqual([]);
    expect(none).toMatchObject({ signIn: { completed: false }, calls: [], refresh: null, logout: [] });
    expect(wrong.notes.join('\n')).toContain('not the pinned one');
    // The sign-in is a limited run's first run, so nothing before it has looked at the bytes.
    const limited = rig({ pin: '0'.repeat(64) });
    expect((await limited.go('limited')).signIn.completed).toBe(false);
    expect(limited.runs()).toEqual([]);
    expect(limited.notes.join('\n')).toContain('twg-binary-mismatch');

    const swapped = rig({ swap: 'jira project list' });
    const cut = await swapped.go('full');
    expect(swapped.runs().at(-1)).toMatch(/^jira project list/);
    expect(cut.calls.map((c) => c.op)).toEqual(['jira.project.list']);
    // Not even a sign-out runs bytes nobody checked, and the report says that the slot did not answer.
    expect(cut.logout).toEqual([{ slot: 'first', answered: false, exit: null }]);
  }, 60_000);

  it('starts every run, the sign-in too, from the checked binary\'s own place, and copies it nowhere: a box\'s /run lets nothing run from it', async () => {
    const r = rig();
    const report = await r.go('full');
    expect(report.signIn.completed).toBe(true);
    expect(r.bins()).toEqual([r.binary]);
    const files = readdirSync(r.runtime, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(statSync(f).mode & 0o111, f).toBe(0);
  }, 60_000);

  it('makes one read and one write in a limited run, and signs out', async () => {
    const r = rig();
    const report = await r.go('limited');
    expect(report.signIn.completed).toBe(true);
    expect(report.calls.map((c) => c.op)).toEqual(['jira.workitem.search', 'jira.workitem.comment.add']);
    const runs = r.runs();
    expect(runs[0]).toBe('login');
    expect(runs.at(-1)).toBe('logout');
    expect(runs).toHaveLength(4);
    expect(runs.filter(isWrite)).toHaveLength(1);
    expect(report).toMatchObject({ errors: null, refresh: null, skills: null, cursors: [], logout: [{ slot: 'first', answered: true, exit: 0 }] });
  }, 60_000);

  it('shows the prompt with a moment it expires at, still to come, and takes it away once the sign-in is done', async () => {
    const r = rig({ approve: false });
    const before = Date.now();
    const going = r.go('limited');
    for (const end = Date.now() + 30_000; r.state()?.prompt == null;) { if (Date.now() > end) throw new Error('no prompt'); await new Promise((d) => setTimeout(d, 20)); }
    const { step, prompt } = r.state()!;
    expect(step).toBe('sign-in');
    expect(prompt).toEqual({ url: `https://auth.atlassian.com/oauth/activate?user_code=${CODE}`, code: CODE, expiresAt: expect.any(Number) });
    expect(prompt!.expiresAt).toBeGreaterThan(before);
    expect(prompt!.expiresAt).toBeLessThan(before + 3_600_000);
    r.approve();
    await going;
    expect(r.state()).toEqual({ step: 'sign-out', prompt: null });
  }, 60_000);

  it('makes no slot or file of one with a bit for its group or anybody else, under a loose umask too, and the shown file is its group\'s to read alone', async () => {
    const was = process.umask(0o002);
    closing.push(() => { process.umask(was); });
    const r = rig({ approve: false });
    const going = r.go('limited');
    for (const end = Date.now() + 30_000; r.state()?.prompt == null;) { if (Date.now() > end) throw new Error('no prompt'); await new Promise((d) => setTimeout(d, 20)); }
    const mode = (p: string): string => (statSync(p).mode & 0o777).toString(8);
    expect(mode(path.join(r.runtime, STAGING_STATE))).toBe('640');
    const slot = path.join(r.runtime, STAGING_SLOTS, 'first');
    expect(readdirSync(slot).length).toBeGreaterThan(0);
    for (const p of [slot, ...readdirSync(slot).map((f) => path.join(slot, f))]) expect(statSync(p).mode & 0o077, `${path.basename(p)} is ${mode(p)}`).toBe(0);
    r.approve();
    await going;
  }, 60_000);

  it('is started, and traced, under a umask that keeps every file it makes its own, whatever the system manager gave', async () => {
    const dir = mkTmp('ccrc-twg-launcher-');
    const [runtime, bin, input] = [path.join(dir, 'run'), path.join(dir, 'bin'), path.join(dir, 'input')];
    for (const d of [runtime, bin]) mkdirSync(d);
    writeFileSync(input, twgStagingInputText(STAGING_START));
    // In the place of `strace`: says its umask, and makes the file it was told to write the trace to.
    writeFileSync(path.join(bin, 'strace'), '#!/bin/sh\numask > "$RUNTIME_DIRECTORY/umask"\nwhile [ "$1" != -o ]; do shift; done\n: > "$2"\n');
    chmodSync(path.join(bin, 'strace'), 0o755);
    vi.stubEnv('PATH', `${bin}:/usr/bin:/bin`);
    const said = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const was = process.umask(0o002);
    closing.push(() => { process.umask(was); said.mockRestore(); vi.unstubAllEnvs(); });
    expect(await launch([path.join(dir, 'twg'), input], runtime)).toBe(0);
    expect(readFileSync(path.join(runtime, 'umask'), 'utf8').trim()).toBe('0077');
    expect(statSync(path.join(runtime, 'trace')).mode & 0o777).toBe(0o600);
    // Nothing ran, and the report says so rather than that nothing was found.
    expect(JSON.parse(said.mock.calls.map(([t]) => String(t)).join(''))).toMatchObject({ trace: { state: 'not-started' }, calls: [], signIn: { completed: false } });
  }, 60_000);
});
