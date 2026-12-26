// The Atlassian CLI's capture program and what it reads of the CLI's answers (Kit wave 23 PR B, slice 3; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.3 and 5.1). The binary is a shell script that writes what
// wave 22 recorded of the real one; nothing here is the vendor's, and nothing reaches a network.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTwgMeasured } from '../../shared/kitInstall.js';
import { TWG_ENV_NAMES, TWG_MANIFEST, TWG_OPS, TWG_RELEASE } from '../../shared/twgManifest.js';
import { captureProgram, main } from '../src/kit/twgCaptureProgram.js';
import { TWG_DESCRIBE_BATCH, twgDescribeArgvs, twgLeavesOf, twgUpgradeOf, twgUpgradeSeed } from '../src/kit/twgContract.js';
import { twgContractHolds } from '../src/kit/twgOutcome.js';
import { mkTmp } from './tmpHelpers.js';

const PATHS = Object.values(TWG_OPS).map((o) => o.path.join(' '));
const entryOf = (p: string) => {
  const op = Object.values(TWG_OPS).find((o) => o.path.join(' ') === p)!;
  return {
    path: p, access: 'read', arguments: op.inputs.filter((i) => i.flag === null).map((i) => ({ name: i.name, required: true })),
    options: [...op.inputs.flatMap((i) => (i.flag === null ? [] : [{ flags: `${i.flag} <${i.name}>`, description: 'one' }])), { flags: '-o, --output <format>' }],
    agent_guidance: 'words for an agent',
  };
};

interface Rig { store: string; runtime: string; scratch: string; log: string; binary: string; sha256: string }
/** A stand-in twg and the directories of its unit. `more` runs before each command, `describe` replaces its answer. */
function rig(o: { more?: string; describe?: unknown; refusal?: string } = {}): Rig {
  const root = mkTmp('ccrc-twg-program-');
  const store = path.join(root, 'store');
  const [runtime, scratch, log, answers] = ['runtime', 'scratch', 'log', 'answers'].map((d) => path.join(root, d)) as [string, string, string, string];
  for (const d of [path.join(store, TWG_MANIFEST.id), runtime, scratch, log, answers]) mkdirSync(d, { recursive: true });
  const batches = [PATHS.slice(0, TWG_DESCRIBE_BATCH), PATHS.slice(TWG_DESCRIBE_BATCH)];
  batches.forEach((b, i) => writeFileSync(path.join(answers, `${i}.json`), JSON.stringify(o.describe ?? { type: 'describe_batch', commands: b.map(entryOf) })));
  const binary = path.join(store, TWG_MANIFEST.id, 'twg');
  // Each run logs its directory, its words, and the NAMES of what it was given.
  writeFileSync(binary, `#!/bin/bash
n=$(ls '${log}' | wc -l)
{ pwd; printf '%s\\n' "$*"; compgen -e | sort | tr '\\n' ' '; } > '${log}/'"$((n))"
${o.more ?? ''}
case "$*" in
  'skills install --yes')
    for s in twg twg-jira twg-confluence twg-setup; do
      mkdir -p "$TWG_CONFIG_DIR/skills/$s/references" "$HOME/.agents/skills"
      echo "skill $s" > "$TWG_CONFIG_DIR/skills/$s/SKILL.md"
      ln -s "$TWG_CONFIG_DIR/skills/$s" "$HOME/.agents/skills/$s"
    done
    umask 077; echo '{}' > "$TWG_CONFIG_DIR/skills/.remote-catalog.json"
    ln -s /etc "$TWG_CONFIG_DIR/skills/twg/etc"
    echo '{"method":"direct","cache":{"policy":{"mode":"warn","minimumVersion":"1.4.4"}}}' > "$TWG_CONFIG_DIR/install.json" ;;
  *'help describe'*) case "$*" in *'${batches[1]![0]}'*) cat '${answers}/1.json' ;; *) cat '${answers}/0.json' ;; esac ;;
  *) cp "$TWG_CONFIG_DIR/install.json" '${log}/../seeded'
     ${o.refusal ?? 'echo "Upgrade required: $0 is 1.5.0 and the service needs 999.0.0. Run twg upgrade." >&2; exit 78'} ;;
esac
`);
  chmodSync(binary, 0o555);
  return { store, runtime, scratch, log, binary, sha256: createHash('sha256').update(readFileSync(binary)).digest('hex') };
}
const inputOf = (r: Rig) => ({ store: r.store, runtime: r.runtime, scratch: r.scratch, manifest: TWG_MANIFEST.id, sha256: r.sha256, paths: PATHS });
const runsOf = (r: Rig): string[][] => readdirSync(r.log).sort().map((f) => readFileSync(path.join(r.log, f), 'utf8').split('\n'));
const recordOf = (r: Rig) => JSON.parse(readFileSync(path.join(r.runtime, 'out', 'record.json'), 'utf8')) as { leaves: unknown; upgrade: unknown };

describe('the capture program', () => {
  it('runs the binary under the server\'s own seven names, records a contract that holds, and leaves the skills readable', async () => {
    const r = rig();
    mkdirSync(path.join(r.runtime, 'out', 'skills', 'stale'), { recursive: true });
    writeFileSync(path.join(r.runtime, 'reason'), 'an earlier failure\n');
    await captureProgram(inputOf(r));
    const runs = runsOf(r);
    expect(runs.map((l) => l[1])).toEqual(['skills install --yes', ...twgDescribeArgvs(PATHS).map((a) => a.join(' ')), 'jira project list -o json']);
    // The shell adds its own three, and nothing else is there that the server's own runs do not have.
    for (const l of runs) expect(l[2]!.trim().split(' ').filter((n) => !['PWD', 'OLDPWD', 'SHLVL', '_'].includes(n)).sort()).toEqual([...TWG_ENV_NAMES].sort());
    for (const l of runs) expect(l[0]!.startsWith(r.scratch)).toBe(true);

    const record = recordOf(r);
    const measured = readTwgMeasured(record.leaves, record.upgrade)!;
    expect(measured, 'the box reads the record').not.toBeNull();
    expect(twgContractHolds({ v: 1, manifest: TWG_MANIFEST.id, version: TWG_RELEASE.version, sha256: TWG_RELEASE.sha256, leaves: measured.leaves }, TWG_OPS)).toEqual({ holds: true });
    expect(measured.upgrade).toEqual({ exit: 78, code: null, message: 'Upgrade required: <path> is 1.5.0 and the service needs 999.0.0. Run twg upgrade.' });
    expect(JSON.parse(readFileSync(path.join(r.log, '..', 'seeded'), 'utf8'))).toEqual({ method: 'direct', cache: { policy: { mode: 'required', minimumVersion: '999.0.0' } } });

    // Another user reads these: folders 0755, files 0644, no link, and nothing of the earlier run.
    const left = readdirSync(path.join(r.runtime, 'out'), { recursive: true }).map(String).sort();
    expect(left).toContain('skills/twg-jira/SKILL.md');
    expect(left.filter((f) => /stale|etc/.test(f))).toEqual([]);
    for (const f of left) {
      const st = lstatSync(path.join(r.runtime, 'out', f));
      expect([f, (st.mode & 0o777).toString(8)]).toEqual([f, st.isDirectory() ? '755' : '644']);
    }
    expect(existsSync(path.join(r.runtime, 'reason'))).toBe(false);
    expect(readdirSync(r.scratch), 'the vendor\'s scratch home is gone').toEqual([]);
  });

  it('holds the binary to the pin before every run, so one that changed on the way is not run again', async () => {
    const wrong = rig();
    await expect(captureProgram({ ...inputOf(wrong), sha256: 'a'.repeat(64) })).rejects.toThrow('the binary is not the pinned one');
    expect(runsOf(wrong)).toEqual([]);

    const changes = rig({ more: 'chmod u+w "$0"; echo "# changed" >> "$0"' });
    await expect(captureProgram(inputOf(changes))).rejects.toThrow('the binary is not the pinned one');
    expect(runsOf(changes)).toHaveLength(1);
    expect(existsSync(path.join(changes.runtime, 'out', 'record.json'))).toBe(false);
    expect(readdirSync(changes.scratch)).toEqual([]);

    // Changed by its last describe: only the upgrade probe is left, and it does not run.
    const late = rig({ more: `case "$*" in *'${PATHS[TWG_DESCRIBE_BATCH]!}'*) chmod u+w "$0"; echo "# changed" >> "$0" ;; esac` });
    await expect(captureProgram(inputOf(late))).rejects.toThrow('the binary is not the pinned one');
    expect(runsOf(late).map((l) => l[1])).toEqual(['skills install --yes', ...twgDescribeArgvs(PATHS).map((a) => a.join(' '))]);
    expect(existsSync(path.join(late.runtime, 'out', 'record.json'))).toBe(false);
  });

  it('fails with a reason of its own, and leaves no record, when a step fails or an answer has a shape it does not read', async () => {
    const cases = [
      [{ more: 'exit 3' }, 'skills install ended 3'],
      [{ describe: { ok: true, data: 'words' } }, 'help describe answered a shape this program does not read (ok, data, ok, data)'],
      [{ describe: { commands: [{ path: PATHS[0], options: 'none', arguments: [] }] } }, `help describe answered options or arguments of ${PATHS[0]} in a shape this program does not read`],
      [{ more: `case "$*" in *describe*) echo '${JSON.stringify({ commands: PATHS.slice(0, 1).map(entryOf) })}'; exit 4 ;; esac` }, 'help describe ended 4'],
      [{ more: 'case "$*" in *describe*) echo prose; exit 0 ;; esac' }, 'help describe answered no JSON, or more of it than this program reads'],
    ] as const;
    for (const [o, why] of cases) {
      const r = rig(o);
      await expect(captureProgram(inputOf(r)), why).rejects.toThrow(why);
      expect(existsSync(path.join(r.runtime, 'out', 'record.json')), why).toBe(false);
    }
  });

  it('refuses skills that hold a named pipe, without opening it', async () => {
    const r = rig({ more: 'case "$*" in *describe*) [ -p "$TWG_CONFIG_DIR/skills/twg/pipe" ] || mkfifo "$TWG_CONFIG_DIR/skills/twg/pipe" ;; esac' });
    await expect(captureProgram(inputOf(r))).rejects.toThrow('neither a file nor a folder');
    expect(existsSync(path.join(r.runtime, 'out', 'record.json'))).toBe(false);
  });

  it('as a program: one argument and a runtime directory, a reason left for the service, and started through a link too', async () => {
    const root = mkTmp('ccrc-twg-main-');
    expect(await main([root], undefined)).toBe(2);
    expect(await main([root], 'relative')).toBe(2);
    expect(await main([], root)).toBe(1);
    expect(readFileSync(path.join(root, 'reason'), 'utf8')).toBe('usage: twgCaptureProgram <store>\n');
    expect(await main([path.join(root, 'nothing-here')], root)).toBe(1);
    expect(readFileSync(path.join(root, 'reason'), 'utf8')).toBe('a file could not be read or written (ENOENT)\n');

    // Compiled and named through the box's `installed` link, as the unit names it: it runs, and does not end 0 having done nothing.
    const tree = path.join(root, 'v1.2.3');
    writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
      extends: path.resolve('tsconfig.json'),
      compilerOptions: { rootDir: path.resolve('..'), outDir: tree, typeRoots: [path.resolve('node_modules', '@types')], types: ['node'] },
      include: [path.resolve('src', 'kit', 'twgCaptureProgram.ts'), path.resolve('..', 'shared', '*.mjs')],
    }));
    execFileSync(path.resolve('node_modules', '.bin', 'tsc'), ['-p', path.join(root, 'tsconfig.json')]);
    writeFileSync(path.join(tree, 'package.json'), '{"type":"module"}\n');
    symlinkSync('v1.2.3', path.join(root, 'installed'));
    const run = spawnSync(process.execPath, [path.join(root, 'installed', 'server', 'src', 'kit', 'twgCaptureProgram.js')], { env: { RUNTIME_DIRECTORY: root }, encoding: 'utf8' });
    expect([run.status, run.stderr]).toEqual([1, 'ccrc-twg-capture: usage: twgCaptureProgram <store>\n']);
  }, 60_000);

  it('neither the program nor its reader on the box writes a literal temporary path: a unit\'s own is the system\'s to name', () => {
    for (const f of ['src/kit/twgCaptureProgram.ts', 'src/kit/twgContract.ts', '../agent/src/testbox/twgPackage.ts', '../agent/src/testbox/twgCapture.ts', '../agent/src/testbox/twgRelease.ts']) {
      expect(readFileSync(path.resolve(f), 'utf8'), f).not.toMatch(/\/tmp\b/);
    }
  });
});

describe('what is read of the CLI\'s answers', () => {
  it('asks for every path of the manifest, at most ten at a time', () => {
    const argvs = twgDescribeArgvs(PATHS);
    expect(argvs.flatMap((a) => a.slice(6))).toEqual(PATHS);
    for (const a of argvs) { expect(a.slice(0, 6)).toEqual(['-o', 'json', 'help', 'describe', '--detail', 'full']); expect(a.length).toBeLessThanOrEqual(6 + 10); }
    expect(PATHS.length, 'more than one call is needed').toBeGreaterThan(10);
  });

  it('finds a command by its path in any of the forms an answer may take, and leaves out one the answer does not hold', () => {
    const want = { ok: true, leaves: { 'jira workitem get': { options: ['--fields', '--output', '-o'], positionals: 1 } } };
    const forms: unknown[] = [
      { describe_batch: [{ path: 'jira workitem get', arguments: ['<key>'], options: ['--fields <list>', '-o, --output <format>'] }] },
      { results: { 'jira workitem get': { command: 'twg jira  workitem get', args: [{ name: 'key' }], options: [{ long: '--fields' }, { long: 'output', short: 'o' }] } } },
      [{ name: ['jira', 'workitem', 'get'], positionals: [{}], flags: [{ name: 'fields' }, { name: 'output', aliases: ['-o'] }] }],
    ];
    for (const f of forms) expect(twgLeavesOf([f], ['jira workitem get', 'jira project get'])).toEqual(want);
    expect(twgLeavesOf([{ list: [{ path: 'jira workitem get', options: [{ description: 'no name' }] }] }], ['jira workitem get'])).toMatchObject({ ok: false });
    // A mention with neither options nor arguments (an example, a related command) is no contract.
    expect(twgLeavesOf([{ related: [{ path: 'jira workitem get' }] }], ['jira workitem get'])).toMatchObject({ ok: false });
  });

  it('reads the upgrade refusal by its exit, code and words, and calls any other end unmeasured', () => {
    const json = JSON.stringify({ ok: false, error: { code: 'UPGRADE_REQUIRED', message: 'Upgrade required\u001b[0m now', statusCode: 426 } });
    expect(twgUpgradeOf({ exit: 4, stdout: json, stderr: '' }, [])).toEqual({ exit: 4, code: 'UPGRADE_REQUIRED', message: 'Upgrade required [0m now' });
    expect(twgUpgradeOf({ exit: 77, stdout: '{"error":{"code":"AUTH_REQUIRED"}}', stderr: '' }, [])).toBe('unmeasured');
    expect(twgUpgradeOf({ exit: 0, stdout: 'Upgrade required', stderr: '' }, [])).toBe('unmeasured');
    expect((twgUpgradeOf({ exit: 1, stdout: '', stderr: `Upgrade required ${'x'.repeat(5000)}` }, []) as { message: string }).message).toHaveLength(1024);
  });

  it('seeds the policy where the CLI keeps it, or as a new one, and keeps the rest of the file', () => {
    expect(twgUpgradeSeed({ a: 1, updatePolicy: { mode: 'warn', minimumVersion: '1.4.4', note: 'kept' } })).toEqual({ a: 1, updatePolicy: { mode: 'required', minimumVersion: '999.0.0', note: 'kept' } });
    expect(twgUpgradeSeed({ method: 'direct' })).toEqual({ method: 'direct', updatePolicy: { mode: 'required', minimumVersion: '999.0.0' } });
    expect(twgUpgradeSeed(null)).toEqual({ updatePolicy: { mode: 'required', minimumVersion: '999.0.0' } });
  });
});
