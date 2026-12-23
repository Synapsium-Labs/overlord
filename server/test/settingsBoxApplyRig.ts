// The rig of the box-side settings verbs `ccrc settings export` and `ccrc settings apply <file> --box-only` (settings plan S6,
// Task 4): a fixture HOME, a fixture TREE and the runs of the REAL `ccd/ccrc` in them. Shared by `ccrc-settings-box-apply.test.ts`
// and `ccrc-settings-export.test.ts`, so the two measure the same shape. Nothing here reaches the live HOME.
//
// The tree: `deploy/settings-op.mjs` imports the placed tree's BUILT modules (`server/dist/shared/*.js`). A test does not build, so
// the fixture tree's `server/dist/shared/` holds shims that re-export the TypeScript sources, and a `node` first on PATH loads tsx
// (the way `ccrc-doctor-overlord-journals.test.ts` runs its helper). `ccd/` of the tree is a link to the real `ccd/`: ccrc finds its
// own tree from the path it was run by (`CCRC_HERE`, kept logical), so `$CCRC_HERE/../deploy` is the fixture's. Neutral names only.
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pty from 'node-pty';
import { mkTmp } from './tmpHelpers.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { ccrcSettingsNames } from './ccrcSettingsLine.js';
import { spawnSyncGroup } from './spawnGroup.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(here, '..', '..');
export const REAL_CCRC = join(REPO, 'ccd', 'ccrc');
export const REAL_HELPER = join(REPO, 'deploy', 'settings-op.mjs');
const SRC = readFileSync(REAL_CCRC, 'utf8');
export const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
const TSX = join(REPO, 'server', 'node_modules', 'tsx', 'dist', 'loader.mjs');
const shq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

export interface Result { code: number; out: string; stdout: string }

/** A fixture box: ~/.ccrc made, and ccrc.env planted when `envText` is given. */
export function boxHome(prefix: string, envText: string | null = null): string {
  const home = mkTmp(prefix);
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  mkdirSync(join(home, 'tmp'), { recursive: true });
  if (envText !== null) { writeFileSync(join(home, '.ccrc', 'ccrc.env'), envText); chmodSync(join(home, '.ccrc', 'ccrc.env'), 0o600); }
  return home;
}
export const envFile = (home: string): string => join(home, '.ccrc', 'ccrc.env');
export const readEnv = (home: string): string | null => (existsSync(envFile(home)) ? readFileSync(envFile(home), 'utf8') : null);
export const consoleFile = (home: string): string => join(home, '.ccrc', 'settings-console.json');

/** The fixture tree under `home`: ccd linked, the real helper copied, the built modules shimmed (`build: false`: none). */
export function plantTree(home: string, o: { build?: boolean; helper?: boolean } = {}): string {
  const tree = join(home, 'tree');
  mkdirSync(join(tree, 'deploy'), { recursive: true });
  symlinkSync(join(REPO, 'ccd'), join(tree, 'ccd'));
  if (o.helper !== false) copyFileSync(REAL_HELPER, join(tree, 'deploy', 'settings-op.mjs'));
  if (o.build !== false) {
    const dist = join(tree, 'server', 'dist', 'shared');
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(tree, 'server', 'dist', 'package.json'), '{"type":"module"}\n');
    for (const m of ['settingsDoc', 'settingsCatalogue', 'settings-write']) {
      writeFileSync(join(dist, `${m}.js`), `export * from ${JSON.stringify(join(REPO, 'shared', `${m}.ts`))};\n`);
    }
  }
  const bin = join(home, 'node-bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'node'), `#!${BASH}\nexec ${shq(process.execPath)} --import ${shq(TSX)} "$@"\n`, { mode: 0o755 });
  return join(tree, 'ccd', 'ccrc');
}

/** The environment of a case: contained, no session, no pane, every ccrc setting unset, TMPDIR inside the fixture, the tree's
 *  `node` first on PATH, and, when the case plants `<home>/tmux-session`, a tmux that answers the pane guard's one read. */
export function envOf(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const e = ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' });
  for (const k of [...(ccrcSettingsNames(SRC) ?? []), 'CCRC_EXPOSURE_FILE', 'CLAUDECODE', 'TMUX', 'TMUX_PANE', 'CCRC_NODE']) delete e[k];
  e['TMPDIR'] = join(home, 'tmp');
  const nodeBin = join(home, 'node-bin');
  if (existsSync(nodeBin)) e['PATH'] = `${nodeBin}:${e['PATH'] ?? ''}`;
  const session = join(home, 'tmux-session');
  if (existsSync(session)) {
    mkdirSync(join(home, '.local', 'bin'), { recursive: true });
    writeFileSync(join(home, '.local', 'bin', 'tmux'), '#!/bin/sh\n'
      + '[ "$1 $2 $3 $4 $5" = "display-message -p -t %7 #S" ] || { echo "fixture tmux: $*" >&2; exit 90; }\n'
      + `cat ${JSON.stringify(session)}\n`, { mode: 0o755 });
  }
  assertNoRealTool(e, home);
  return { ...(e as Record<string, string>), ...extra };
}

/** `ccrc settings <args>` with stdin a pipe: the shape a session's tool, a script and the install spine have. */
export function piped(ccrc: string, home: string, args: string[], extra: Record<string, string> = {}): Result {
  const r = spawnSyncGroup(BASH, [ccrc, 'settings', ...args], { env: envOf(home, extra), encoding: 'utf8', input: '', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
}
/** `ccrc settings <args>` on a real terminal (node-pty), the operator's shape. A pty merges the two streams. */
export function tty(ccrc: string, home: string, args: string[], extra: Record<string, string> = {}): Promise<Result> {
  const p = pty.spawn(BASH, [ccrc, 'settings', ...args], { name: 'xterm-color', cols: 400, rows: 60, cwd: home, env: envOf(home, extra) });
  return new Promise<Result>((resolve) => {
    let out = '';
    const t = setTimeout(() => { p.kill(); resolve({ code: -1, out, stdout: out }); }, 60_000);
    p.onData((d) => { out += d; });
    p.onExit(({ exitCode }) => { clearTimeout(t); const o = out.replace(/\r/g, ''); resolve({ code: exitCode, out: o, stdout: o }); });
  });
}
/** A sourced shell calling a function of ccrc directly, with no terminal: the install spine's shape (`$0` is not the file, so the
 *  dispatch is skipped). */
export function sourced(ccrc: string, home: string, call: string, extra: Record<string, string> = {}): Result {
  const r = spawnSyncGroup(BASH, ['-c', `. ${shq(ccrc)}; ${call}`, 'sourced'], { env: envOf(home, extra), encoding: 'utf8', input: '', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
}

/** A `ccrc-api` on the fixture's PATH that prints `body` (a file's bytes) and exits `rc`. */
export function stubApi(home: string, body: string, rc = 0): void {
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(home, 'api-answer.json'), body);
  writeFileSync(join(bin, 'ccrc-api'), `#!/bin/sh\n[ "$1 $2" = "settings show" ] || { echo "fixture ccrc-api: $*" >&2; exit 90; }\ncat ${JSON.stringify(join(home, 'api-answer.json'))}\nexit ${rc}\n`, { mode: 0o755 });
}

/** This box's node id, as the installer records it. */
export function plantNodeId(home: string, id: string): void { writeFileSync(join(home, '.ccrc', 'node-id'), `${id}\n`); }
