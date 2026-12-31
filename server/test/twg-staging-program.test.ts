// Kit wave 23 PR B, slice 4 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.3): the staging program called in this
// process over a stand-in CLI of a few lines, for what the pinned cases, which start it as its unit does, do not measure: that the binary is
// held to its pin before EVERY run, that a limited run is one read and one write, the prompt's expiry, and the modes of what it makes.
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TWG_MANIFEST, type TwgOpName } from '../../shared/twgManifest.js';
import { twgGrantMayRemain, twgStagingInputText } from '../../shared/twgStaging.js';
import { twgArgvOf, twgEnvOf } from '../src/kit/twgPolicy.js';
import { twgStagingReasonsOf } from '../src/kit/twgStagingJudge.js';
import { main as launch } from '../src/kit/twgStagingLauncher.js';
import { STAGING_SLOTS, STAGING_STATE, stagingProgram, type TwgStagingMeasured } from '../src/kit/twgStagingProgram.js';
import { passingReport, STAGING_START } from './twgStagingFixture.js';
import { mkTmp } from './tmpHelpers.js';

const LINUX = process.platform === 'linux';
const CODE = 'WXYZ-2345';
/** Signs in once `approved` stands, answers every call, and writes down its words and what it was run with. With `swap` it changes the checked
 *  binary's bytes at the run that begins so, as another program that reached the file would. `more` is the case's own code, which every run
 *  goes through first; it sees \`slot\`, the slot's name, \`before\`, the slot and words of every earlier run, and sets \`done\` to answer itself. */
const cli = (dir: string, binary: string, swap: string, more: string): string => String.raw`#!${process.execPath}
const fs = require('node:fs'); const path = require('node:path');
const D = ${JSON.stringify(dir)}; const words = process.argv.slice(2).filter((a) => !a.startsWith('-')).join(' ');
const slot = path.basename(path.dirname(process.env.TWG_CONFIG_DIR)); let done = false;
let before = []; try { before = fs.readFileSync(D + '/execs', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((e) => e.slot + ' ' + e.words); } catch {}
fs.appendFileSync(D + '/execs', JSON.stringify({ slot, words, argv: process.argv.slice(2), env: process.env, cwd: process.cwd() }) + '\n');
fs.appendFileSync(D + '/runs', words + '\n'); fs.appendFileSync(D + '/bins', fs.realpathSync(process.argv[1]) + '\n');
const conf = process.env.TWG_CONFIG_DIR + '/auth.conf';
const token = (t) => fs.writeFileSync(conf, JSON.stringify({ access_token: t, expires_at: Date.now() + 3600e3 }));
${more}
if (done) return;
if (${JSON.stringify(swap)} !== '' && words.startsWith(${JSON.stringify(swap)})) { fs.chmodSync(${JSON.stringify(binary)}, 0o755); fs.appendFileSync(${JSON.stringify(binary)}, '// other bytes\n'); }
if (words === 'login') {
  process.stdout.write('Visit: https://auth.atlassian.com/oauth/activate?user_code=${CODE}\nCode: ${CODE}\nOpen in browser? [Y/n] ');
  setInterval(() => { if (!fs.existsSync(D + '/approved')) return; fs.mkdirSync(path.dirname(conf), { recursive: true }); fs.writeFileSync(conf, JSON.stringify({ access_token: 'a' })); process.exit(0); }, 20);
} else if (words === 'logout') { fs.rmSync(conf, { force: true }); process.stdout.write('{"ok":true}\n'); }
else process.stdout.write(JSON.stringify({ ok: true, data: [{ key: 'PROJA-1', id: '101', name: 'To do' }] }) + '\n');
`;

const closing: (() => void)[] = [];
afterEach(() => { for (const c of closing.splice(0)) c(); });

interface Exec { slot: string; words: string; argv: string[]; env: Record<string, string>; cwd: string }
function rig(o: { swap?: string; pin?: string; approve?: boolean; more?: string } = {}) {
  const dir = mkTmp('ccrc-twg-program-');
  const [store, runtime] = [path.join(dir, 'twg'), path.join(dir, 'run')];
  const binary = path.join(store, TWG_MANIFEST.id, 'twg');
  mkdirSync(path.dirname(binary), { recursive: true });
  mkdirSync(runtime, { mode: 0o710 });
  const text = cli(dir, binary, o.swap ?? '', o.more ?? '');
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
    /** Every run's slot, words, arguments, environment and folder, and the same as `slot words` lines. */
    execs: (): Exec[] => readFileSync(path.join(dir, 'execs'), 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Exec),
    lines(): string[] { return this.execs().map((e) => `${e.slot} ${e.words}`); },
    hung: async (): Promise<void> => { for (const end = Date.now() + 30_000; !existsSync(path.join(dir, 'hung'));) { if (Date.now() > end) throw new Error('nothing hung'); await new Promise((d) => setTimeout(d, 20)); } },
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

  it('runs the CLI with the arguments and the seven variables the builders give and nothing else, DO_NOT_TRACK among them, so the run digest speaks for what ran', async () => {
    const r = rig();
    await r.go('full');
    const op = (name: TwgOpName, inputs: Record<string, string>): string[] => twgArgvOf({ kind: 'op', op: name, inputs });
    const act = (a: 'login' | 'refresh' | 'logout'): string[] => twgArgvOf({ kind: 'act', act: a });
    const { project, hidden } = STAGING_START;
    const [key, page, limit] = ['PROJA-1', '101', '1'];
    // The stand-in answers one item to everything, keeps no expiry and gives no page token.
    expect(r.execs().map((e) => [e.slot, e.argv])).toEqual([
      ['first', act('refresh')], ['first', act('login')],
      ['first', op('jira.project.list', { limit })], ['first', op('jira.project.get', { project })],
      ['first', op('jira.workitem.search', { jql: `project = "${project}" ORDER BY created DESC`, limit })], ['first', op('jira.workitem.get', { key })],
      ['first', op('jira.workitem.comments', { key, limit })], ['first', op('jira.workitem.transitions', { key })],
      ['first', op('confluence.space.list', { limit })], ['first', op('confluence.page.search', { cql: 'type = page', limit })],
      ['first', op('confluence.page.get', { page })], ['first', op('confluence.page.children', { page, limit })], ['first', op('confluence.page.comments', { page, limit })],
      ['first', op('jira.workitem.comment.add', { key, body: 'A comment of the staging run.' })],
      ['first', op('jira.workitem.create', { project, type: 'Task', summary: 'A work item of the staging run', description: 'Made by the staging run.' })],
      ['first', op('jira.workitem.transition', { key, to: 'To do' })],
      ['first', op('jira.workitem.get', { key: `${project}-99999999` })], ['first', op('jira.workitem.get', { key: hidden })],
      ['skills', ['skills', 'refresh']], ['copy', act('logout')],
      ['copy', op('jira.project.list', { limit })], ['first', op('jira.project.list', { limit })], ['copy', act('refresh')],
      // It refuses nothing after a sign-out either, and shows no token: the copy may be signed in again.
      ['copy', act('logout')], ['first', act('logout')],
    ]);
    for (const e of r.execs()) {
      const slot = path.join(r.runtime, STAGING_SLOTS, e.slot);
      const call = e.env['TMPDIR']!;
      expect(call.startsWith(path.join(slot, 'tmp', 'call-')), call).toBe(true);
      expect(e.env, e.words).toEqual({ ...twgEnvOf(slot, call) });
      expect(e.env['DO_NOT_TRACK']).toBe('1');
      expect(e.cwd).toBe(call);
    }
  }, 60_000);

  /** Leaves a file anybody may read in the run's slot. */
  const LOOSE = "fs.writeFileSync(process.env.TWG_CACHE_DIR + '/late', 'x'); fs.chmodSync(process.env.TWG_CACHE_DIR + '/late', 0o644);";
  const own = (): void => { const was = process.umask(0o077); closing.push(() => { process.umask(was); }); };
  /** What the judge says of the files a report lists. */
  const readable = (slot: TwgStagingMeasured['slot']): boolean => twgStagingReasonsOf(passingReport('a'.repeat(32), { slot })).includes('file-readable');

  it.each<[string, 'full' | 'limited', string]>([
    ['right after the sign-in, and gone by the last listing', 'limited', `if (words === 'login') { ${LOOSE} } else if (words.startsWith('jira workitem comment add')) fs.rmSync(process.env.TWG_CACHE_DIR + '/late');`],
    ['the first slot, once the copy has signed out', 'full', `if (slot === 'first' && words.startsWith('jira project list') && before.includes('copy logout')) { ${LOOSE} }`],
    ['the copy, which the third slot does not show', 'full', `if (slot === 'copy' && words.startsWith('jira project list') && !before.includes('copy logout')) { ${LOOSE} } if (slot === 'skills') fs.rmSync(process.env.TWG_CACHE_DIR + '/late', { force: true });`],
    ['the third slot, before it is removed', 'full', `if (slot === 'skills') { ${LOOSE} }`],
    ['the first slot of a limited run, in its last call', 'limited', `if (words.startsWith('jira workitem comment add')) { ${LOOSE} }`],
  ])('lists the files after the sign-in and again before each sign-out, so one readable at either is a failed check: %s', async (_name, run, more) => {
    own();
    // A token with an expiry, so that the copy has a last use before its sign-out.
    const renewing = "if (slot === 'first' && words.startsWith('jira project get')) token('a');";
    const clean = await rig({ more: renewing }).go(run);
    expect(clean.slot.length).toBeGreaterThan(0);
    expect(readable(clean.slot), JSON.stringify(clean.slot)).toBe(false);
    const report = await rig({ more: `${renewing}\n${more}` }).go(run);
    expect(report.slot).toContainEqual({ file: 'cache/late', mode: '644', keys: [] });
    expect(readable(report.slot)).toBe(true);
    // An entry both listings found is there once.
    expect(new Set(report.slot.map((f) => JSON.stringify(f))).size).toBe(report.slot.length);
  }, 60_000);

  it.each([
    ['is empty', "fs.rmSync(conf);"],
    ['cannot be made', "fs.rmSync(process.env.TWG_CACHE_DIR, { recursive: true }); fs.writeFileSync(process.env.TWG_CACHE_DIR, 'x');"],
  ])('takes a second listing that %s as a failed check, whatever the first one found, and signs out all the same', async (_name, spoil) => {
    own();
    const report = await rig({ more: `if (words.startsWith('jira workitem comment add')) { ${spoil} }` }).go('limited');
    expect(report.signIn.completed).toBe(true);
    expect(report.slot).toEqual([]);
    expect(readable(report.slot)).toBe(true);
    expect(report.logout).toEqual([{ slot: 'first', answered: true, exit: 0 }]);
  }, 60_000);

  const NO_LIST = "fs.rmSync(process.env.TWG_CACHE_DIR, { recursive: true }); fs.writeFileSync(process.env.TWG_CACHE_DIR, 'x');";
  it.each([
    ['the third slot\'s, which is empty', "if (slot === 'skills') fs.rmSync(conf);"],
    ['the third slot\'s, which cannot be made after a skill refresh that failed', `if (slot === 'skills') { ${NO_LIST} done = true; process.exitCode = 1; }`],
    ['the copy\'s, which is empty before its sign-out', "if (slot === 'first' && words.startsWith('jira project get')) token('a'); if (slot === 'copy' && !before.includes('copy logout')) fs.rmSync(conf);"],
    ['the copy\'s, which cannot be made once it has signed out', `if (slot === 'copy' && words === 'auth refresh' && before.includes('copy logout')) { ${NO_LIST} }`],
  ])('a full run in which one listing brings nothing ends with no list and a failed check, though a later listing works: %s', async (_name, more) => {
    own();
    const r = rig({ more });
    const report = await r.go('full');
    // The first slot is listed last, and its files stand there.
    expect(r.lines().at(-1)).toBe('first logout');
    expect(report.slot).toEqual([]);
    expect(readable(report.slot)).toBe(true);
    expect(twgGrantMayRemain(report)).toBe(false);
  }, 60_000);

  it.each([
    ['the first slot\'s, emptied after the copy has signed out', "if (slot === 'first' && words.startsWith('jira project list') && before.includes('copy logout')) fs.rmSync(conf);", { slot: 'first', answered: true, exit: 0 }],
    ['the copy\'s, left empty by a first sign-out that failed', "if (slot === 'copy' && words === 'logout' && !before.includes('copy logout')) { fs.rmSync(conf); done = true; process.exitCode = 1; }", { slot: 'copy', answered: true, exit: 0 }],
  ])('excuses an empty listing only of a slot that has itself answered a sign-out: %s', async (_name, more, out) => {
    own();
    const report = await rig({ more }).go('full');
    expect(report.slot).toEqual([]);
    expect(readable(report.slot)).toBe(true);
    // The sign-out that follows the empty listing runs all the same.
    expect(report.logout).toContainEqual(out);
  }, 60_000);

  const HANGS = "done = true; fs.writeFileSync(D + '/hung', ''); setInterval(() => {}, 1000);";
  it('signs out of every open slot and sends the report where the last step cannot be shown', async () => {
    const r = rig({ more: `if (slot === 'skills') { fs.rmSync(D + '/run/state.json'); fs.mkdirSync(D + '/run/state.json'); ${HANGS} }` });
    const going = r.go('full');
    await r.hung();
    r.stop.abort();
    const report = await going;
    expect(statSync(path.join(r.runtime, STAGING_STATE)).isDirectory()).toBe(true);
    expect(r.notes.join('\n')).toContain('the step could not be shown');
    expect(r.lines().slice(-2)).toEqual(['copy logout', 'first logout']);
    expect(report.logout).toEqual([{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }]);
  }, 60_000);

  it('asks the copy to sign out once more at the end where its first sign-out failed, though its refresh brought nothing', async () => {
    const r = rig({ more: "if (slot === 'copy' && words === 'logout' && !before.includes('copy logout')) { done = true; process.exitCode = 1; }" });
    const report = await r.go('full');
    expect(r.lines().slice(-2)).toEqual(['copy logout', 'first logout']);
    expect(report.logout).toEqual([{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }]);
  }, 60_000);

  describe('the copy after its own sign-out', () => {
    /** The copy's read and its refresh once it has signed out: each refused as a signed-out CLI refuses, unless the case says otherwise. */
    const after = (o: { read?: string; refresh?: string; logout?: string }): string => {
      const REFUSES = 'done = true; process.exitCode = 77;';
      return `if (slot === 'copy' && before.includes('copy logout')) { if (words === 'logout') { ${o.logout ?? ''} } else if (words === 'auth refresh') { ${o.refresh ?? REFUSES} } else { ${o.read ?? REFUSES} } }`;
    };
    const ofCopy = (lines: string[]): string[] => lines.slice(lines.indexOf('copy logout')).filter((l) => l.startsWith('copy ')).map((l) => l.replace(/^copy (\S+ \S+).*$/, '$1').replace('copy ', ''));
    const [READ, REFRESH, OUT] = ['jira project', 'auth refresh', 'logout'];
    const REFUSED = { kind: 'error', code: null, exit: 77 };
    const NO_EXPIRY = "fs.writeFileSync(conf, JSON.stringify({ access_token: 'b' }));";
    const renewed: [string, { read?: string; refresh?: string }, string[], object][] = [
      ['its read brought a new token, and the refresh that followed failed', { read: "token('b');" }, [OUT, READ, REFRESH, OUT], REFUSED],
      ['its read brought a new token with no expiry, so nothing was due and no refresh ran', { read: NO_EXPIRY }, [OUT, READ, OUT], { kind: 'unmeasured' }],
      ['its refresh brought a new token', { refresh: "token('b');" }, [OUT, READ, REFRESH, OUT], { kind: 'changed' }],
      ['its refresh was answered, and no token can be read', { refresh: '' }, [OUT, READ, REFRESH, OUT], { kind: 'unmeasured' }],
      ['its read was answered, and no token can be read', { read: '' }, [OUT, READ, REFRESH, OUT], REFUSED],
    ];
    it.each(renewed)('is signed out once more where %s', async (_name, o, ran, seen) => {
      own();
      const r = rig({ more: after(o) });
      const report = await r.go('full');
      expect(ofCopy(r.lines())).toEqual(ran);
      expect(report.refresh?.copyAfterLogout).toEqual(seen);
      expect(report.logout).toEqual([{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: true, exit: 0 }]);
      expect(twgGrantMayRemain(report)).toBe(false);
      // A sign-out leaves no file in the stand-in's slot, which is no failed listing.
      expect(readable(report.slot), JSON.stringify(report.slot)).toBe(false);
    }, 60_000);
    it.each(renewed)('and the report says that the grant may remain when that sign-out fails: %s', async (_name, o) => {
      const report = await rig({ more: after({ ...o, logout: 'done = true; process.exitCode = 1;' }) }).go('full');
      expect(report.logout).toEqual([{ slot: 'copy', answered: false, exit: 1 }, { slot: 'first', answered: true, exit: 0 }]);
      expect(twgGrantMayRemain(report)).toBe(true);
    }, 60_000);
    it.each([
      ['both were refused', '', [OUT, READ, REFRESH], REFUSED],
      // It holds no expiry, so no refresh runs on it.
      ['both left the token its sign-out had left', "if (slot === 'copy' && words === 'logout') { done = true; }", [OUT, READ], { kind: 'unmeasured' }],
    ])('is not signed out twice where nothing was renewed: %s', async (_name, more, ran, seen) => {
      const r = rig({ more: `${after({})}\n${more}` });
      const report = await r.go('full');
      expect(ofCopy(r.lines())).toEqual(ran);
      expect(report.refresh?.copyAfterLogout).toEqual(seen);
      expect(twgGrantMayRemain(report)).toBe(false);
    }, 60_000);
    it.each([['read', READ], ['refresh', REFRESH]] as const)('is signed out once more after a stop before its %s answered', async (which, last) => {
      const r = rig({ more: after({ [which]: `token('b'); ${HANGS}` }) });
      const going = r.go('full');
      await r.hung();
      r.stop.abort();
      await going;
      expect(ofCopy(r.lines()).slice(-2)).toEqual([last, OUT]);
    }, 60_000);
  });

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

  it.each<[string, object, number]>([
    ['nothing it may not', {}, 0],
    ['an entered value', { slot: [{ file: `config/${STAGING_START.project}`, mode: '600', keys: [] }] }, 1],
    ['a word outside the closed list', { slot: [{ file: 'config/a', mode: '600', keys: ['two words of its own'] }] }, 1],
  ])('its launcher prints a report only when it holds %s, and says what it refused nowhere', async (_name, over, code) => {
    const dir = mkTmp('ccrc-twg-launcher-');
    const [runtime, bin, input] = [path.join(dir, 'run'), path.join(dir, 'bin'), path.join(dir, 'input')];
    for (const d of [runtime, bin]) mkdirSync(d);
    writeFileSync(input, twgStagingInputText(STAGING_START));
    const { jobId: _j, dropped: _d, removed: _r, trace: _t, ...measured } = passingReport('a'.repeat(32));
    writeFileSync(path.join(dir, 'left'), JSON.stringify({ ...measured, ...over }));
    // In the place of `strace`: leaves the two files the program would.
    writeFileSync(path.join(bin, 'strace'), `#!/bin/sh\nprintf '{"step":"sign-out","prompt":null}' > "$RUNTIME_DIRECTORY/state.json"\ncp '${path.join(dir, 'left')}' "$RUNTIME_DIRECTORY/report.json"\nwhile [ "$1" != -o ]; do shift; done\n: > "$2"\n`);
    chmodSync(path.join(bin, 'strace'), 0o755);
    vi.stubEnv('PATH', `${bin}:/usr/bin:/bin`);
    const [out, err] = [vi.spyOn(process.stdout, 'write').mockReturnValue(true), vi.spyOn(process.stderr, 'write').mockReturnValue(true)];
    const was = process.umask();
    closing.push(() => { process.umask(was); out.mockRestore(); err.mockRestore(); vi.unstubAllEnvs(); });
    expect(await launch([path.join(dir, 'twg'), input], runtime)).toBe(code);
    const said = (s: typeof out): string => s.mock.calls.map(([t]) => String(t)).join('');
    if (code === 0) expect(JSON.parse(said(out))).toMatchObject({ slot: measured.slot });
    else {
      expect(said(out)).toBe('');
      expect(said(err)).toContain('something no report may hold');
    }
    expect(said(out) + said(err)).not.toMatch(/PROJA|two words of its own/);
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
