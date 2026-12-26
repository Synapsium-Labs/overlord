// The terminal module of the test box's own release (Kit wave 23 PR B, slice 3, task 9; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.1): when a build is due, what the card says of one that failed,
// and what `install-post` refuses. The pinned scenarios (OVD-S211 to OVD-S213) hold the build and the placement end to end; these are the
// arms they leave open. Every program runs as this test's own user over fixture directories, with stand-ins for `setpriv`, `id` and `ls`.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { modelsEnv } from '../src/modelsop.js';
import { boundedExec } from '../src/testbox/exec.js';
import { TestboxService, type ServiceDeps } from '../src/testbox/service.js';
import { buildTerminalSpec, encodeInstallSpec } from '../src/testbox/spec.js';
import { TERMINAL_INPUTS, terminalDue, terminalEnded, terminalInputs, terminalModuleOf, terminalNoteOf, terminalStands } from '../src/testbox/terminalModule.js';
import { mkTmp } from './tmpHelpers.js';

const TAG = 'v1.2.3';
const NODE = '22.16.0';
const SETTINGS = (root: string) => ({
  root, workers: 1, runTmpdir: path.join(root, 'tmp'), toolsDir: path.join(root, 'tools'), envForward: [], runUserPrefix: 'ccrc-tb-', reportMaxBytes: 1024, serviceUser: 'ccrc-tb-svc',
});
/** A file and its folders at modes of their own, never the caller's umask: `install-post` refuses a folder its group may write. */
const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(path.dirname(file), { recursive: true, mode: 0o755 }); writeFileSync(file, text, { mode }); chmodSync(file, mode); };
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

/** A release tree and a finished build beside it, and one run of `install-post` over them. */
function placement() {
  const root = mkTmp('ccrc-terminal-');
  const releases = path.join(root, 'tools', 'release');
  const tree = path.join(releases, TAG);
  put(path.join(tree, 'deploy', 'testbox', 'bin', 'install-post'), readFileSync(path.resolve('..', 'deploy', 'testbox', 'bin', 'install-post'), 'utf8'), 0o755);
  put(path.join(tree, 'server', 'node_modules', 'node-pty', 'package.json'), '{}\n');
  symlinkSync(TAG, path.join(releases, 'installed'));
  mkdirSync(path.join(root, 'box', 'pristine'), { recursive: true });
  const built = path.join(root, 'box', 'install', 'run', 'build', 'server', 'node_modules', 'node-pty', 'build', 'Release', 'pty.node');
  put(built, 'the module');
  const stubs = path.join(root, 'stubs');
  put(path.join(stubs, 'id'), '#!/usr/bin/env bash\ncase " $* " in *ccrc-tb-install*) echo "${INSTALL_UID:-4321}" ;; *) exec /usr/bin/id "$@" ;; esac\n', 0o755);
  put(path.join(stubs, 'setpriv'), '#!/usr/bin/env bash\nwhile [ "$#" -gt 0 ]; do a=$1; shift; [ "$a" != -- ] || break; done\nexec "$@"\n', 0o755);
  // `ls` says another user owns a path whose end is $FOREIGN, and is the real one for everything else.
  put(path.join(stubs, 'ls'), '#!/usr/bin/env bash\nout=$(/bin/ls "$@") || exit\np=${!#}\nif [ -n "${FOREIGN:-}" ] && [[ $p == *"$FOREIGN" ]]; then read -r m l u r <<< "$out"; out="$m $l 4321 $r"; fi\nprintf \'%s\\n\' "$out"\n', 0o755);
  const spec = path.join(root, 'box', 'specs', 'install');
  const records = (tag = TAG, node = NODE): string => encodeInstallSpec(buildTerminalSpec('terminal', 'server', tag, node, [], SETTINGS(path.join(root, 'box')))).toString('utf8');
  put(spec, records());
  const post = (env: Record<string, string> = {}) => boundedExec({ PATH: `${stubs}:${modelsEnv(root).PATH}`, LANG: 'C', HOME: root, ...env }, 60_000)(
    path.join(releases, 'installed', 'deploy', 'testbox', 'bin', 'install-post'), [spec]);
  const pty = path.join(tree, 'server', 'node_modules', 'node-pty');
  return { root, tree, built, spec, records, post, pty, left: () => readdirSync(pty, { recursive: true }).map(String).sort() };
}

describe('the placement in the release tree', () => {
  it('places the bytes and their note, which the service then reads as standing', async () => {
    const p = placement();
    const r = await p.post();
    expect(r.status, r.stderr).toBe(0);
    expect(p.left()).toEqual(['build', 'build/Release', 'build/Release/pty.node', 'build/Release/pty.node.json', 'package.json']);
    expect(JSON.parse(readFileSync(terminalNoteOf(p.tree), 'utf8'))).toEqual({ release: TAG, node: NODE, sha256: sha('the module') });
    expect(terminalStands(p.tree, TAG, NODE)).toBe(true);
    expect(terminalStands(p.tree, 'v1.2.4', NODE), 'another release').toBe(false);
    expect(terminalStands(p.tree, TAG, '24.1.0'), 'another Node version').toBe(false);
    writeFileSync(terminalModuleOf(p.tree), 'other bytes');
    expect(terminalStands(p.tree, TAG, NODE), 'altered').toBe(false);
  });

  it('leaves the module and its note readable by the service, which is not root', async () => {
    const p = placement();
    expect((await p.post()).status).toBe(0);
    const modes = [terminalModuleOf(p.tree), terminalNoteOf(p.tree)].map((f) => (lstatSync(f).mode & 0o777).toString(8));
    expect(modes).toEqual(['644', '644']);
  });

  it('refuses when what it placed is another user\'s, and takes it away again', async () => {
    for (const foreign of ['/build/Release/pty.node', '/build/Release/pty.node.json', '/node-pty/build/Release']) {
      const p = placement();
      const r = await p.post({ FOREIGN: foreign });
      expect([foreign, r.status]).toEqual([foreign, 1]);
      expect(r.stderr).toMatch(/root's alone/);
      expect(p.left(), foreign).toEqual(['package.json']);
    }
  });

  it('refuses a release tree with a folder another user owns or may write, before it writes anything', async () => {
    for (const folder of ['', '/server', '/server/node_modules', '/server/node_modules/node-pty']) {
      const theirs = placement();
      expect((await theirs.post({ FOREIGN: `/${TAG}${folder}` })).status, `${folder} owned by another`).toBe(1);
      expect(theirs.left()).toEqual(['package.json']);
      for (const mode of [0o775, 0o757]) {
        const open = placement();
        chmodSync(`${open.tree}${folder}`, mode);
        const r = await open.post();
        expect([folder, mode, r.status]).toEqual([folder, mode, 1]);
        expect(r.stderr).toMatch(/root's alone/);
        expect(open.left()).toEqual(['package.json']);
      }
    }
    // A module that stands is not touched when one of its own folders was opened since.
    for (const folder of ['build', 'build/Release']) {
      const again = placement();
      expect((await again.post()).status).toBe(0);
      chmodSync(path.join(again.pty, folder), 0o775);
      put(again.built, 'the next module');
      expect((await again.post()).status, folder).toBe(1);
      expect(readFileSync(terminalModuleOf(again.tree), 'utf8'), folder).toBe('the module');
    }
    const linked = placement();
    mkdirSync(path.join(linked.root, 'elsewhere'));
    symlinkSync(path.join(linked.root, 'elsewhere'), path.join(linked.pty, 'build'));
    expect((await linked.post()).status, 'a link in the tree').toBe(1);
    expect(readdirSync(path.join(linked.root, 'elsewhere'))).toEqual([]);
  });

  it('refuses a named pipe without opening it, an empty module, one over the limit, and one the install user cannot read', async () => {
    const cases: [string, (built: string) => string][] = [
      ['a pipe', (b) => `rm '${b}'; mkfifo '${b}'`], ['empty', (b) => `: > '${b}'`], ['over the limit', (b) => `truncate -s 33554433 '${b}' || mkfile 33554433 '${b}'`], ['unreadable', (b) => `chmod 0 '${b}'`],
    ];
    for (const [what, make] of cases) {
      const p = placement();
      expect((await boundedExec({ PATH: modelsEnv(p.root).PATH }, 10_000)('bash', ['-c', make(p.built)])).status, what).toBe(0);
      const r = await p.post();
      expect([what, r.status, r.killed]).toEqual([what, 1, false]);
      expect(p.left(), what).toEqual(['package.json']);
    }
  });

  it('refuses an install user that is root, a tag or a Node version that is not one, and a spec that names a key too', async () => {
    const p = placement();
    expect((await p.post({ INSTALL_UID: '0' })).stderr).toContain('not an ordinary user');
    for (const [tag, node] of [['v1.2', NODE], ['v01.2.3', NODE], ['v1.2.3-rc.1', NODE], ['installed', NODE], ['v1.2.3\n', NODE], [TAG, 'v22.16.0'], [TAG, '22"16.0'], [TAG, '']] as const) {
      writeFileSync(p.spec, p.records(tag, node));
      expect([tag, node, (await p.post()).status]).toEqual([tag, node, 1]);
    }
    writeFileSync(p.spec, `${p.records()}Y${'a'.repeat(64)}\0`);
    expect((await p.post()).stderr).toContain('a key and a release');
    expect(p.left()).toEqual(['package.json']);
    expect(readdirSync(path.join(p.root, 'box', 'pristine'))).toEqual([]);
  });

  it('makes the module the only thing it takes from the build: no copy, move or archive of a file there, and no other owner', () => {
    const text = readFileSync(path.resolve('..', 'deploy', 'testbox', 'bin', 'install-post'), 'utf8');
    const arm = text.slice(text.indexOf('if [ -n "$tag" ]; then'), text.indexOf('\nfi\n\n[[ $key'));
    const code = arm.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n').replace(/die "[^"]*"/g, 'die');
    expect(code.length).toBeGreaterThan(1000);
    expect(code).not.toMatch(/\b(cp|tar|rsync|install|ln|chown|cat)\s/);
    expect(code.match(/\bmv\b.*/g)).toEqual(['mv -f -- "$tmp" "$dst"', 'mv -f -- "$note" "$dst.json"']);
  });
});

describe('when the module is built', () => {
  const due = { held: true, stands: false, failure: null, node: NODE, now: 1000 };
  it('is due when a binary is held and no module stands, and waits out a failure under the same Node version only', () => {
    expect(terminalDue(due)).toBe(true);
    expect(terminalDue({ ...due, held: false })).toBe(false);
    expect(terminalDue({ ...due, stands: true })).toBe(false);
    const first = terminalEnded(null, NODE, 7, 1000, [100, 500])!;
    expect(first).toEqual({ node: NODE, exit: 7, attempts: 1, nextAttemptAt: 1100 });
    expect([1099, 1100].map((now) => terminalDue({ ...due, failure: first, now }))).toEqual([false, true]);
    expect(terminalDue({ ...due, failure: first, node: '24.1.0' })).toBe(true);
    const second = terminalEnded(first, NODE, 7, 2000, [100, 500])!;
    expect([second.attempts, second.nextAttemptAt]).toEqual([2, 2500]);
    expect(terminalEnded(second, '24.1.0', 7, 3000, [100, 500])!.attempts).toBe(1);
    expect(terminalEnded(second, NODE, 0, 3000, [100, 500])).toBeNull();
  });

  it('reads its four inputs from the release tree, or none of them', () => {
    const tree = mkTmp('ccrc-terminal-inputs-');
    for (const f of TERMINAL_INPUTS) { expect(terminalInputs(tree)).toBeNull(); put(path.join(tree, f), f); }
    expect(terminalInputs(tree)!.map((i) => Buffer.from(i.bytes).toString())).toEqual([...TERMINAL_INPUTS]);
  });

  /** A service over a system manager that only counts: the install unit ends `end`. */
  const service = (over: Record<string, unknown>, end = { exit: 3, result: 'exit-code' }) => {
    const root = mkTmp('ccrc-terminal-svc-');
    const tree = path.join(root, 'tree');
    for (const f of TERMINAL_INPUTS) put(path.join(tree, f), '{}');
    const ran: string[] = [];
    const live = { now: 1_700_000_000_000 };
    const svc = new TestboxService({
      settings: { ...SETTINGS(root), runs: 1, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000 },
      rows: [], sys: { run: async (u: string) => { ran.push(u); return end; }, stop: async () => undefined, active: async () => false, loaded: async () => true },
      probe: async () => ({ ok: true }), mirror: {}, now: () => live.now, chrome: '', release: TAG, serviceVersion: '1.2.3',
      pristine: { settings: { retryMs: [120_000], keepMs: 604_800_000 }, inputs: async () => null, node: () => NODE, platform: 'linux-x64' },
      terminal: { tree, held: () => true }, log: () => undefined, ...over,
    } as unknown as ServiceDeps);
    return { svc, ran, live, tick: async () => { await svc.tick(); await svc.idle(); }, installs: () => ran.filter((u) => u === 'ccrc-testbox-install.service').length };
  };

  it('shows a failed build on the card as one more failed install, with its next attempt', async () => {
    const s = service({});
    await s.svc.start();
    await s.tick();
    expect(s.svc.status().failedKeys).toEqual([{ repository: 'release', package: 'server', key: 'terminal', exit: 3, attempts: 1, nextAttempt: '2023-11-14T22:15:20Z' }]);
    expect(s.svc.status().reason).toContain('pristine install failed (server terminal, exit 3)');
    expect(s.ran.at(-1), 'cleaned up whatever the end').toBe('ccrc-testbox-clean@install.service');
  });

  it('counts a unit that ended well and left no module as a failure, so it is not built on every tick', async () => {
    const s = service({}, { exit: 0, result: 'success' });
    await s.tick();
    await s.tick();
    expect(s.installs()).toBe(1);
    expect(s.svc.status().failedKeys).toHaveLength(1);
  });

  it('builds nothing on a box that does not know its release, that is not wired for it, or that closed its admission', async () => {
    for (const over of [{ release: null }, { terminal: undefined }, { pristine: undefined }, { admitting: () => false }]) {
      const s = service(over);
      await s.tick();
      expect([Object.keys(over), s.installs()]).toEqual([Object.keys(over), 0]);
    }
  });
});
