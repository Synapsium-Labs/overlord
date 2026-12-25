// Kit wave 23 PR B, slice `twg-capture` (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 1.1, 2 and 11;
// plan docs/superpowers/plans/2026-12-23-kit-twg-test-box.md, slice 3): the test box's half. This file lands before the slice's own
// tests, with every import they need and two cases of what the box does today. Both stay true once the slice lands: neither lists
// every row or every unit. Fixture directories, a stand-in firewall and stand-in user commands: nothing runs `nft`, `systemctl` or
// `useradd`, reaches a network or runs as root.
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES } from '../../shared/kitCheck.js';
import { readKitCheck, type KitInstallSource } from '../../shared/kitInstall.js';
import { TWG_OPS, TWG_REGISTRY, TWG_RELEASE } from '../../shared/twgManifest.js';
import { modelsEnv } from '../src/modelsop.js';
import { boundedExec } from '../src/testbox/exec.js';
import { KIT_FETCH_MAX_FILE_BYTES, kitInstallDir, kitShell, runKitFetch, type KitFetchDeps } from '../src/testbox/kitFetch.js';
import { TestboxService, type ServiceDeps } from '../src/testbox/service.js';
import { checkUnit, systemctlManager, UNIT_NAME } from '../src/testbox/systemd.js';
import { mkTmp } from './tmpHelpers.js';

describe('the test box before the capture unit', () => {
  it('the address refresh replaces both sets of every row the box holds, in one transaction', async () => {
    const root = mkTmp('ccrc-twg-egress-');
    const rows = ['github', 'registry', 'release', 'nodejs', 'chrome', 'osmirror'];
    const held = path.join(root, 'held');
    mkdirSync(held);
    for (const r of rows) for (const v of ['v4', 'v6']) writeFileSync(path.join(held, `${r}_${v}`), 'old\n');
    writeFileSync(path.join(root, 'names'), `${rows.map((r, i) => `${r}\tn${String(i + 1)}.example.invalid`).join('\n')}\n`);

    // The stand-in system: the name `n<i>` resolves to two addresses that end in <i>, `list` prints the sets held, and a batch is
    // applied to the files that hold them. One that names a set the table does not hold is refused whole, as the real one refuses it.
    const sys = path.join(root, 'sys');
    writeFileSync(sys, `#!/usr/bin/env bash
set -u
n=\${3:-}; n=\${n%%.*}; n=\${n#n}
case "$1 \${2:-}" in
  'getent ahostsv4') echo "192.0.2.\$n      STREAM"; exit 0 ;;
  'getent ahostsv6') echo "2001:db8::\$n      STREAM"; exit 0 ;;
esac
[ "$1" = nft ] || exit 97
shift
case " $* " in
  *' list '*)
    echo 'table inet ccrc_testbox {'
    for f in "$FX"/held/*; do printf '\\tset %s {\\n\\t\\telements = { %s }\\n\\t}\\n' "\${f##*/}" "$(cat "$f")"; done
    echo '}' ;;
  ' -f - ')
    batch=$(cat)
    while read -r -a w; do [ -e "$FX/held/\${w[4]}" ] || exit 1; done <<< "$batch"
    echo batch >> "$FX/batches"
    while read -r -a w; do
      case "\${w[0]} \${w[1]}" in
        'flush set') : > "$FX/held/\${w[4]}" ;;
        'add element') echo "\${w[*]:6:\${#w[@]}-7}" >> "$FX/held/\${w[4]}" ;;
        *) exit 97 ;;
      esac
    done <<< "$batch" ;;
  *) exit 97 ;;
esac
`, { mode: 0o755 });

    const refresh = await boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C', TB_SYS: sys, FX: root }, 60_000)(
      path.resolve('..', 'deploy', 'testbox', 'bin', 'egress'), [path.join(root, 'names')]);
    expect(refresh.status, refresh.stderr).toBe(0);
    expect(Object.fromEntries(readdirSync(held).map((s) => [s, readFileSync(path.join(held, s), 'utf8').trim()])))
      .toEqual(Object.fromEntries(rows.flatMap((r, i) => [[`${r}_v4`, `192.0.2.${String(i + 1)}`], [`${r}_v6`, `2001:db8::${String(i + 1)}`]])));
    expect(readFileSync(path.join(root, 'batches'), 'utf8')).toBe('batch\n');
  }, 60_000);

  it('the installer places each unit with its user, and makes that user', async () => {
    const root = mkTmp('ccrc-twg-units-');
    const tree = path.join(root, 'tools', 'release', 'installed');
    mkdirSync(path.dirname(tree), { recursive: true });
    mkdirSync(path.join(root, 'work'));
    symlinkSync(path.resolve('..'), tree);
    // The stand-in system: no account exists yet, and every other call is recorded and does nothing.
    const calls = path.join(root, 'calls');
    const sys = path.join(root, 'sys');
    writeFileSync(sys, '#!/usr/bin/env bash\nprintf \'%s\\n\' "$*" >> "$CALLS"\n[ "$1" != getent ] || exit 2\n', { mode: 0o755 });
    const installed = await boundedExec({
      PATH: modelsEnv(root).PATH, LANG: 'C', TB_SYS: sys, CALLS: calls, TREE: tree, TOOLS: path.join(root, 'tools'), ROOT: '/srv/testbox', ETC: '/etc/ccrc',
      SYSROOT: path.join(root, 'system'), WORK: path.join(root, 'work'), BOXFILE: path.join(root, 'box.env'),
    }, 60_000)('bash', ['-c', `set -euo pipefail
refuse() { echo "refused: $*" >&2; exit 3; }; fail() { echo "failed: $*" >&2; exit 4; }; say() { :; }
dir() { mkdir -p -- "$4"; }; put() { cp -- "$2" "$3"; }
declare -A TBK=([CCRC_TESTBOX_UNIT_MAX]=2h [CCRC_TESTBOX_RUN_MEMORY_MAX]=8G [CCRC_TESTBOX_RUN_SWAP_MAX]=0 [CCRC_TESTBOX_RUN_CPU_QUOTA]=400%)
. "$TREE/deploy/testbox/box-steps"
SVC=box-svc PUSH=box-push PREFIX=box- RUNS=2 LISTEN_IP=192.0.2.1 LISTEN_FAM=4 LISTEN_PORT=7790 PROXY_IP=127.0.0.1 PROXY_FAM=4
tbs_users
tbs_units`]);
    expect(installed.status, installed.stderr).toBe(0);

    // The user the system manager would read: the unit's, then its drop-in's, the last line winning.
    const placed = path.join(root, 'system', 'etc', 'systemd', 'system');
    const userOf = (unit: string): string | undefined => [path.join(placed, unit), path.join(placed, `${unit}.d`, '50-ccrc-testbox.conf')]
      .filter((f) => existsSync(f)).flatMap((f) => readFileSync(f, 'utf8').split('\n')).filter((l) => l.startsWith('User=')).at(-1)?.slice('User='.length);
    const units = { 'ccrc-testbox.service': 'box-svc', 'ccrc-testbox-prepare@.service': 'box-%i', 'ccrc-testbox-run@.service': 'box-%i', 'ccrc-testbox-install.service': 'box-install' };
    expect(Object.keys(units).filter((u) => !existsSync(path.join(placed, u)))).toEqual([]);
    expect(Object.fromEntries(Object.keys(units).map((u) => [u, userOf(u)]))).toEqual(units);

    const made = readFileSync(calls, 'utf8').split('\n').filter((l) => l.startsWith('useradd ')).map((l) => l.split(' ').at(-1));
    expect(made).toEqual(expect.arrayContaining(['box-svc', 'box-push', 'box-1', 'box-2', 'box-install']));
  }, 60_000);
});

describe('the firewall refresh over the install before it', () => {
  // @promise OVD-S196
  it.fails('refreshes every row the box holds, leaves a row the box does not hold yet alone, and fills it after Apply release', async () => {
    const root = mkTmp('ccrc-twg-egress-');
    try {
      const box = path.resolve('..', 'deploy', 'testbox');
      const earlier = ['github', 'registry', 'release', 'nodejs', 'chrome', 'osmirror'];
      // The stand-in system. `getent` answers from fixture files; `nft -f <file>` loads the sets a file declares; `nft … list …` prints
      // the loaded table in nft's own text; a batch naming a set the table does not hold is refused whole, as the real one refuses it.
      const sys = path.join(root, 'sys');
      writeFileSync(sys, `#!/usr/bin/env bash
set -u
[ "$1" != getent ] || { cat -- "$FX/hosts/$2-$3" 2>/dev/null || exit 2; exit 0; }
[ "$1" = nft ] || exit 97
shift
case " $* " in
  *' list '*)
    [ -s "$FX/sets" ] || { echo 'Error: No such file or directory' >&2; exit 1; }
    echo 'table inet ccrc_testbox {'
    while read -r s; do
      printf '\\tset %s {\\n\\t\\ttype ipv4_addr\\n\\t\\tflags interval\\n' "$s"
      [ ! -s "$FX/held/$s" ] || printf '\\t\\telements = { %s }\\n' "$(cat "$FX/held/$s")"
      printf '\\t}\\n\\n'
    done < "$FX/sets"
    echo '}' ;;
  ' -f - ')
    batch=$(cat)
    while read -r -a w; do grep -qxF -- "\${w[4]}" "$FX/sets" || { echo "Error: No such file or directory: \${w[4]}" >&2; exit 1; }; done <<< "$batch"
    echo batch >> "$FX/batches"
    while read -r -a w; do
      case "\${w[0]} \${w[1]}" in
        'flush set') : > "$FX/held/\${w[4]}" ;;
        'add element') echo "\${w[*]:6:\${#w[@]}-7}" >> "$FX/held/\${w[4]}" ;;
        *) exit 97 ;;
      esac
    done <<< "$batch" ;;
  ' -f '*) sed -n 's/^ *set \\([a-z0-9_]*\\) .*/\\1/p' "$2" >> "$FX/sets"; sort -u -o "$FX/sets" "$FX/sets" ;;
  *) exit 97 ;;
esac
`, { mode: 0o755 });
      const env = { PATH: modelsEnv(root).PATH, LANG: 'C' };
      /** One box: a firewall that declares `rows`, each holding an old address, and a names file. */
      const install = async (name: string, rows: readonly string[], names: string) => {
        const fx = path.join(root, name);
        mkdirSync(path.join(fx, 'hosts'), { recursive: true });
        mkdirSync(path.join(fx, 'held'));
        writeFileSync(path.join(fx, 'names'), names);
        const run = boundedExec({ ...env, TB_SYS: sys, FX: fx }, 60_000);
        const load = async (file: string) => { expect((await run(sys, ['nft', '-f', file])).status, 'the stand-in loads the table').toBe(0); };
        writeFileSync(path.join(fx, 'rules.nft'), `${rows.flatMap((r) => [`set ${r}_v4 {}`, `set ${r}_v6 {}`]).join('\n')}\n`);
        await load(path.join(fx, 'rules.nft'));
        for (const r of rows) writeFileSync(path.join(fx, 'held', `${r}_v4`), '192.0.2.1\n');
        return {
          load,
          resolve: (host: string, v4: string) => { writeFileSync(path.join(fx, 'hosts', `ahostsv4-${host}`), `${v4}      STREAM ${host}\n`); },
          rename: (text: string) => { writeFileSync(path.join(fx, 'names'), text); },
          refresh: () => run(path.join(box, 'bin', 'egress'), [path.join(fx, 'names')]),
          held: (set: string) => readFileSync(path.join(fx, 'held', set), 'utf8').trim(),
          batches: () => (existsSync(path.join(fx, 'batches')) ? readFileSync(path.join(fx, 'batches'), 'utf8').split('\n').length - 1 : 0),
        };
      };
      const namesOf = (rows: readonly string[]) => `${rows.map((r) => `${r}\t${r}.example.invalid`).join('\n')}\n`;

      // Today's six rows, as the install before this release left them: the row the new script knows beside them costs them nothing.
      const six = await install('six', earlier, namesOf(earlier));
      earlier.forEach((r, i) => six.resolve(`${r}.example.invalid`, `198.51.100.${String(i + 1)}`));
      expect(await six.refresh(), 'the six rows of the install before it').toMatchObject({ status: 0 });
      expect(earlier.map((r) => six.held(`${r}_v4`))).toEqual(earlier.map((_, i) => `198.51.100.${String(i + 1)}`));
      expect(six.batches(), 'one transaction').toBe(1);

      // The same for any row the script knows while the box holds neither a name nor a set for it.
      for (const late of earlier) {
        const rest = earlier.filter((r) => r !== late);
        const b = await install(`without-${late}`, rest, namesOf(rest));
        rest.forEach((r, i) => b.resolve(`${r}.example.invalid`, `203.0.113.${String(i + 1)}`));
        expect(await b.refresh(), `a box that does not hold ${late} yet`).toMatchObject({ status: 0 });
        expect(rest.map((r) => b.held(`${r}_v4`)), `the rows beside ${late}`).toEqual(rest.map((_, i) => `203.0.113.${String(i + 1)}`));
        expect(b.batches()).toBe(1);
      }

      // The release's own row: its name among the installer's, and its two sets open to the service on 443 and to nobody else.
      const installer = await boundedExec(env, 60_000)('bash', ['-c', `
        declare -A TBK=([CCRC_TESTBOX_EGRESS_ALLOW]='github.com nodejs.org storage.googleapis.com' [CCRC_TESTBOX_REGISTRY_UPSTREAM]='https://registry.example.invalid/' [CCRC_TESTBOX_OS_MIRROR]='https://osmirror.example.invalid/')
        refuse() { echo "$*" >&2; exit 9; }
        _tb_release_base() { KNOB=https://release.example.invalid/r; }
        SYSROOT=$2
        . "$1" && tbs_egress_names && printf '%s\\n' "\${EGRESS[@]}"`, 'bash', path.join(box, 'box-steps'), root]);
      expect(installer.status, installer.stderr).toBe(0);
      const lines = installer.stdout.trim().split('\n');
      const row = lines.find((l) => l.endsWith('\tteamwork-graph.atlassian.com'))?.split('\t')[0];
      expect(row, 'the installer names the release origin').toMatch(/^[a-z0-9]+$/);
      expect(earlier, 'under a row of its own').not.toContain(row);
      const rules = readFileSync(path.join(box, 'nft', 'ccrc-testbox.nft'), 'utf8');
      expect(rules.split('\n').filter((l) => l.includes(`@${String(row)}_v`)).map((l) => l.trim())).toEqual([
        `socket cgroupv2 level 2 @service_cg ip daddr @${String(row)}_v4 tcp dport 443 accept`,
        `socket cgroupv2 level 2 @service_cg ip6 daddr @${String(row)}_v6 tcp dport 443 accept`,
      ]);

      // After Apply release the box holds the row's sets and its name, and the same script fills it with the others.
      const hosts = [...new Set(lines.map((l) => l.split('\t')[1] ?? ''))];
      hosts.forEach((h, i) => six.resolve(h, `198.51.100.${String(i + 101)}`));
      await six.load(path.join(box, 'nft', 'ccrc-testbox.nft'));
      six.rename(`${lines.join('\n')}\n`);
      expect(await six.refresh(), 'after Apply release').toMatchObject({ status: 0 });
      for (const l of lines) {
        const [r, h] = l.split('\t');
        expect(six.held(`${String(r)}_v4`), l).toContain(`198.51.100.${String(hosts.indexOf(String(h)) + 101)}`);
      }
      expect(six.batches(), 'one transaction each time').toBe(2);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S197
  it.fails('refreshes the other rows and names a row that lacks either of its sets, and changes nothing when the table cannot be read', async () => {
    const root = mkTmp('ccrc-twg-egress-');
    try {
      const rows = ['github', 'registry', 'release', 'nodejs', 'chrome', 'osmirror'];
      // The stand-in of the case above, with a table that cannot be listed while `$FX/unlistable` stands.
      const sys = path.join(root, 'sys');
      writeFileSync(sys, `#!/usr/bin/env bash
set -u
[ "$1" != getent ] || { cat -- "$FX/hosts/$2-$3" 2>/dev/null || exit 2; exit 0; }
[ "$1" = nft ] || exit 97
shift
case " $* " in
  *' list '*)
    [ ! -e "$FX/unlistable" ] || { echo 'Error: Could not process rule: Operation not permitted' >&2; exit 1; }
    echo 'table inet ccrc_testbox {'
    while read -r s; do
      printf '\\tset %s {\\n\\t\\ttype ipv4_addr\\n\\t\\tflags interval\\n' "$s"
      [ ! -s "$FX/held/$s" ] || printf '\\t\\telements = { %s }\\n' "$(cat "$FX/held/$s")"
      printf '\\t}\\n\\n'
    done < "$FX/sets"
    echo '}' ;;
  ' -f - ')
    batch=$(cat)
    while read -r -a w; do grep -qxF -- "\${w[4]}" "$FX/sets" || { echo "Error: No such file or directory: \${w[4]}" >&2; exit 1; }; done <<< "$batch"
    echo batch >> "$FX/batches"
    while read -r -a w; do
      case "\${w[0]} \${w[1]}" in
        'flush set') : > "$FX/held/\${w[4]}" ;;
        'add element') echo "\${w[*]:6:\${#w[@]}-7}" >> "$FX/held/\${w[4]}" ;;
        *) exit 97 ;;
      esac
    done <<< "$batch" ;;
  *) exit 97 ;;
esac
`, { mode: 0o755 });
      /** A box whose names file holds every row, whose firewall declares `sets`, each holding an old address, and whose names resolve. */
      const refresh = async (name: string, sets: readonly string[], o: { unlistable?: boolean; unresolved?: string } = {}) => {
        const fx = path.join(root, name);
        mkdirSync(path.join(fx, 'hosts'), { recursive: true });
        mkdirSync(path.join(fx, 'held'));
        writeFileSync(path.join(fx, 'names'), `${rows.map((r) => `${r}\t${r}.example.invalid`).join('\n')}\n`);
        writeFileSync(path.join(fx, 'sets'), `${sets.join('\n')}\n`);
        for (const s of sets) writeFileSync(path.join(fx, 'held', s), 'old\n');
        if (o.unlistable === true) writeFileSync(path.join(fx, 'unlistable'), '');
        rows.filter((r) => r !== o.unresolved).forEach((r) => {
          writeFileSync(path.join(fx, 'hosts', `ahostsv4-${r}.example.invalid`), '198.51.100.7      STREAM\n');
          writeFileSync(path.join(fx, 'hosts', `ahostsv6-${r}.example.invalid`), '2001:db8::7      STREAM\n');
        });
        const r = await boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C', TB_SYS: sys, FX: fx }, 60_000)(
          path.resolve('..', 'deploy', 'testbox', 'bin', 'egress'), [path.join(fx, 'names')]);
        return {
          status: r.status, stderr: r.stderr, batches: existsSync(path.join(fx, 'batches')) ? readFileSync(path.join(fx, 'batches'), 'utf8') : '',
          held: Object.fromEntries(sets.map((s) => [s, readFileSync(path.join(fx, 'held', s), 'utf8').trim()])),
        };
      };
      const both = (r: string) => [`${r}_v4`, `${r}_v6`];
      const fresh = (sets: readonly string[]) => Object.fromEntries(sets.map((s) => [s, s.endsWith('_v4') ? '198.51.100.7' : '2001:db8::7']));

      // A row with a name and no sets, then with one of its two sets: the others are refreshed, and it fails and names the row.
      for (const kept of [[], ['nodejs_v4'], ['nodejs_v6']]) {
        const others = rows.filter((r) => r !== 'nodejs').flatMap(both);
        const r = await refresh(`sets-${kept.join('')}`, [...others, ...kept]);
        const what = `nodejs with ${kept.length === 0 ? 'no sets' : `only ${String(kept[0])}`}`;
        expect(r.status, what).toBe(1);
        expect(r.stderr, what).toMatch(/\bnodejs\b/);
        expect(r.stderr, `${what}: no other row is blamed`).not.toMatch(/\b(?:registry|chrome|osmirror)\b/);
        expect(r.held, what).toEqual({ ...fresh(others), ...Object.fromEntries(kept.map((s) => [s, 'old'])) });
        expect(r.batches, `${what}: one transaction`).toBe('batch\n');
      }

      // A name that did not resolve still fails as it does today, beside a row the box does not hold.
      const unresolved = await refresh('unresolved', rows.filter((r) => r !== 'nodejs').flatMap(both), { unresolved: 'chrome' });
      expect(unresolved.status).toBe(1);
      expect(unresolved.stderr).toMatch(/chrome\.example\.invalid[\s\S]*nodejs|nodejs[\s\S]*chrome\.example\.invalid/);
      expect(unresolved.held).toEqual({ ...fresh(rows.filter((r) => r !== 'nodejs').flatMap(both)), chrome_v4: 'old', chrome_v6: 'old' });

      // A table that cannot be listed is never read as one with no sets: nothing is changed, and it fails.
      const blind = await refresh('blind', rows.flatMap(both), { unlistable: true });
      expect(blind.status, 'the table cannot be read').toBe(2);
      expect(blind.batches, 'no batch is sent').toBe('');
      expect(blind.held).toEqual(Object.fromEntries(rows.flatMap(both).map((s) => [s, 'old'])));
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);
});

describe('the release check and the package', () => {
  // @promise OVD-S188
  it.fails('refuses a release that fails any one of the five checks, names the check, and captures and packs nothing', async () => {
    const root = mkTmp('ccrc-twg-check-');
    try {
      const exec = boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C' }, 60_000);
      const hex = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
      const integrityOf = (b: Uint8Array): string => `sha512-${createHash('sha512').update(b).digest('base64')}`;
      const pkg = '@atlassian/twg-cli-linux-x64';
      const binary = Buffer.from('a stand-in for the pinned release, never run\n'.repeat(40));
      const pinned = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const stranger = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const keyId = 'SHA256:a-stand-in-key';
      const registry = {
        package: pkg, version: '1.5.0',
        key: { id: keyId, type: 'ecdsa-sha2-nistp256', spki: pinned.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') },
      };
      const at = (file: string): string => `https://release.example.invalid/cli/${file}`;
      const addresses = { binary: at('twg-linux-x64-v1.5.0'), checksums: at('SHA256SUMS-v1.5.0'), policy: at('manifest.json'), distribution: at('candidates/1.5.0/npm-distribution-v1.5.0.json') };

      /** The registry's tarball, holding `inside` as `bin/twg`. */
      const tarballOf = async (name: string, inside: Uint8Array): Promise<Buffer> => {
        const dir = path.join(root, `pack-${name}`);
        mkdirSync(path.join(dir, 'package', 'bin'), { recursive: true });
        writeFileSync(path.join(dir, 'package', 'package.json'), JSON.stringify({ name: pkg, version: '1.5.0' }));
        writeFileSync(path.join(dir, 'package', 'bin', 'twg'), inside);
        const made = await exec('tar', ['-czf', path.join(dir, 'out.tgz'), '-C', dir, 'package']);
        expect(made.status, made.stderr).toBe(0);
        return readFileSync(path.join(dir, 'out.tgz'));
      };
      /** One capture of one published release. What `o` does not name is as a good release has it, every hash and signature remade
       *  over what it changes, so one check alone fails. */
      const capture = async (name: string, id: number, o: {
        binary?: Uint8Array; listed?: string; distributed?: string; unpinnedDistribution?: boolean; stated?: string;
        inside?: Uint8Array; signers?: { first: KeyObject; second: KeyObject }; signedText?: string; signatures?: 'none' | 'one' | 'another id'; elsewhere?: boolean; manifest?: string;
      } = {}) => {
        const box = path.join(root, name);
        const tarball = await tarballOf(name, o.inside ?? binary);
        const stated = o.stated ?? integrityOf(tarball);
        const platform = (p: string, integrity: string) => ({ name: `@atlassian/twg-cli-${p}`, version: '1.5.0', kind: 'platform', tarball: { file: `tarballs/${p}.tgz`, integrity } });
        const distribution = Buffer.from(JSON.stringify({
          schema: 'twg-cli-npm-distribution@v1', version: '1.5.0',
          packages: [platform('darwin-arm64', integrityOf(o.elsewhere === true ? tarball : Buffer.from('another platform'))), platform('linux-x64', o.distributed ?? integrityOf(tarball))],
        }));
        const { first, second } = o.signers ?? { first: pinned.privateKey, second: pinned.privateKey };
        const signed = (key: KeyObject): string => sign('sha256', Buffer.from(o.signedText ?? `${pkg}@1.5.0:${stated}`), key).toString('base64');
        const both = [{ keyid: keyId, sig: signed(first) }, { keyid: o.signatures === 'another id' ? 'SHA256:another-key' : keyId, sig: signed(second) }];
        const signatures = both.slice(0, o.signatures === 'none' ? 0 : o.signatures === 'one' ? 1 : 2);
        const doc = { name: pkg, version: '1.5.0', dist: { integrity: stated, tarball: `https://registry.example.invalid/${pkg}/-/twg-cli-linux-x64-1.5.0.tgz`, signatures } };
        const files = new Map<string, Uint8Array>([
          [addresses.binary, o.binary ?? binary],
          [addresses.checksums, Buffer.from(`${o.elsewhere === true ? hex(binary) : '0'.repeat(64)}  twg-darwin-arm64\n${o.listed ?? hex(binary)}  twg-linux-x64\n`)],
          [addresses.distribution, distribution],
        ]);
        const asked: string[] = [];
        const fetch = async (address: unknown): Promise<Response> => {
          const url = String(address);
          asked.push(url);
          const file = files.get(url);
          if (file !== undefined) return new Response(new Uint8Array(Buffer.from(file)));
          const wanted = decodeURIComponent(new URL(url).pathname);
          if (wanted.endsWith('.tgz')) return new Response(new Uint8Array(tarball));
          if (wanted === `/${pkg}/1.5.0`) return Response.json(doc);
          if (wanted === `/${pkg}`) return Response.json({ name: pkg, versions: { '1.5.0': doc } });
          return new Response(null, { status: 404 });
        };
        const captured: { bytes: string; inInstall: boolean }[] = [];
        const installDir = kitInstallDir(box, id.toString(16).padStart(32, '0'));
        const twg = {
          manifest: 'twg-manifest-2',
          release: { version: '1.5.0', platform: 'linux-x64', sha256: hex(binary), addresses, distributionSha256: o.unpinnedDistribution === true ? hex(Buffer.from('another file')) : hex(distribution) },
          registry, fetch,
          sys: systemctlManager(
            async () => ({ status: 0, stdout: 'LoadState=loaded\nActiveState=inactive\n', stderr: '', killed: false }),
            async () => ({ status: 0, stdout: '', stderr: '', killed: false }),
          ),
          /** The capture unit's stand-in: it is given the checked binary's path and answers the directory the unit left. */
          capture: async (file: string): Promise<string> => {
            captured.push({ bytes: hex(readFileSync(file)), inInstall: file.startsWith(`${installDir}${path.sep}`) });
            const out = path.join(box, 'unit-output');
            for (const s of ['twg', 'twg-jira', 'twg-confluence']) {
              mkdirSync(path.join(out, 'skills', s), { recursive: true });
              writeFileSync(path.join(out, 'skills', s, 'SKILL.md'), `---\nname: ${s}\ndescription: A stand-in skill.\n---\n\n# ${s}\n`);
            }
            writeFileSync(path.join(out, 'record.json'), JSON.stringify({ leaves: { 'jira workitem get': { options: ['--fields'], positionals: 1 } }, upgrade: null }));
            return out;
          },
        };
        const deps = { shell: kitShell(exec), remoteUrlOf: () => 'file:///no-repository', root: box, tar: exec, now: () => 1_700_000_000_000, maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, twg };
        const state = await runKitFetch(deps as unknown as KitFetchDeps, id.toString(16).padStart(32, '0'), { kind: 'twg-release', manifest: o.manifest ?? 'twg-manifest-2' } as unknown as KitInstallSource);
        return { state, asked, captured, packed: existsSync(installDir) };
      };

      const otherBytes = Buffer.from('other bytes under the same address\n');
      const cases = [
        ['the binary is not the pinned one', /binary/i, { binary: otherBytes, inside: otherBytes }],
        ['the checksums file lists another SHA-256', /checksums?/i, { listed: hex(otherBytes) }],
        ['the checksums file lists the pinned SHA-256 for another platform alone', /checksums?/i, { listed: hex(otherBytes), elsewhere: true }],
        ['the distribution file states another tarball', /distribution/i, { distributed: integrityOf(otherBytes) }],
        ['the distribution file states the tarball for another platform alone', /distribution/i, { distributed: integrityOf(otherBytes), elsewhere: true }],
        ['the distribution file is not the pinned one', /distribution/i, { unpinnedDistribution: true }],
        ['the registry states another tarball', /^(?!.*signature).*registry/i, { stated: integrityOf(otherBytes) }],
        ['the first signature is by another key', /signature/i, { signers: { first: stranger.privateKey, second: pinned.privateKey } }],
        ['the second signature is by another key', /signature/i, { signers: { first: pinned.privateKey, second: stranger.privateKey } }],
        ['the registry lists no signature', /signature/i, { signatures: 'none' }],
        ['the registry lists one signature, a good one', /signature/i, { signatures: 'one' }],
        ['the second signature names another key', /signature/i, { signatures: 'another id' }],
        ['the signatures are over another version', /signature/i, { signedText: `${pkg}@1.4.9:sha512-another` }],
        ['the tarball holds another binary', /tarball|bin\/twg/i, { inside: otherBytes }],
      ] as const;
      for (const [i, [what, names, o]] of cases.entries()) {
        const r = await capture(`case-${i}`, i + 1, o as Parameters<typeof capture>[2]);
        expect(r.state, what).toMatchObject({ state: 'ended', refusal: 'twg-release-mismatch', check: null });
        expect(r.state.detail, what).toMatch(names);
        expect(r.captured, `${what}: nothing is run`).toEqual([]);
        expect(r.packed, `${what}: nothing is packed`).toBe(false);
      }

      // A console on another manifest: refused before any file is asked for.
      const otherId = await capture('other-manifest', 30, { manifest: 'twg-manifest-1' });
      expect(otherId.state).toMatchObject({ state: 'ended', refusal: 'twg-release-mismatch', check: null });
      expect(otherId.asked).toEqual([]);
      expect(otherId.captured).toEqual([]);

      // The same release with nothing wrong is captured, from the bytes that were checked, kept outside the install that expires.
      const good = await capture('good', 40);
      expect(good.state.refusal, good.state.detail ?? '').toBeNull();
      expect(good.captured).toEqual([{ bytes: hex(binary), inInstall: false }]);
      expect(good.packed).toBe(true);

      // The pins this release is checked against: compared here, never asked.
      expect(TWG_RELEASE as unknown).toMatchObject({
        addresses: { distribution: 'https://teamwork-graph.atlassian.com/cli/candidates/1.5.0/npm-distribution-v1.5.0.json' },
        distributionSha256: '22fdbf510ec6c114e52b42034ed5c501fe99916345071640dae98b1ec0ea2742',
      });
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S193
  it.fails('packs the three skills and CCRC.md under a content id, with no binary, setup skill, link or installer text', async () => {
    const root = mkTmp('ccrc-twg-package-');
    try {
      const exec = boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C' }, 60_000);
      const hex = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
      const pkg = '@atlassian/twg-cli-linux-x64';
      const binary = Buffer.from('a stand-in for the pinned release, never run\n'.repeat(40));
      const pinned = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const at = (file: string): string => `https://release.example.invalid/cli/${file}`;
      const addresses = { binary: at('binary'), checksums: at('checksums'), policy: at('policy'), distribution: at('distribution') };
      mkdirSync(path.join(root, 'pack', 'package', 'bin'), { recursive: true });
      writeFileSync(path.join(root, 'pack', 'package', 'bin', 'twg'), binary);
      expect((await exec('tar', ['-czf', path.join(root, 'out.tgz'), '-C', path.join(root, 'pack'), 'package'])).status).toBe(0);
      const tarball = readFileSync(path.join(root, 'out.tgz'));
      const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;
      const distribution = Buffer.from(JSON.stringify({ schema: 'twg-cli-npm-distribution@v1', version: '1.5.0', packages: [{ name: pkg, version: '1.5.0', kind: 'platform', tarball: { file: 'tarballs/a.tgz', integrity } }] }));
      const signatures = [1, 2].map(() => ({ keyid: 'SHA256:a-stand-in-key', sig: sign('sha256', Buffer.from(`${pkg}@1.5.0:${integrity}`), pinned.privateKey).toString('base64') }));
      const doc = { name: pkg, version: '1.5.0', dist: { integrity, tarball: `https://registry.example.invalid/${pkg}/-/a-1.5.0.tgz`, signatures } };
      const fetch = async (address: unknown): Promise<Response> => {
        const url = String(address);
        const wanted = decodeURIComponent(new URL(url).pathname);
        if (url === addresses.binary) return new Response(binary);
        if (url === addresses.checksums) return new Response(`${hex(binary)}  twg-linux-x64\n`);
        if (url === addresses.distribution) return new Response(distribution);
        if (wanted.endsWith('.tgz')) return new Response(tarball);
        if (wanted === `/${pkg}/1.5.0`) return Response.json(doc);
        if (wanted === `/${pkg}`) return Response.json({ name: pkg, versions: { '1.5.0': doc } });
        return new Response(null, { status: 404 });
      };

      // What `twg skills install --yes` leaves: four skills, its install records, and links; one link leads out of the directory.
      const front = (s: string): string => `---\nname: ${s}\ndescription: A stand-in skill.\n---\n`;
      const body = (s: string): string => `\n# ${s}\n\nRun \`twg ${s} --help\`.\n`;
      const leaves = { 'jira workitem get': { options: ['--fields', '--output'], positionals: 1 }, 'confluence page get': { options: ['--output'], positionals: 1 } };
      const upgrade = { exit: 4, code: 'UPGRADE_REQUIRED', message: 'This version is no longer supported.' };
      writeFileSync(path.join(root, 'outside.md'), 'a file outside what the unit left\n');
      const leave = (out: string, o: { extra?: string; reference?: string; reversed?: boolean }): void => {
        const files = ['twg', 'twg-jira', 'twg-confluence'].flatMap((s) => [
          { rel: `skills/${s}/SKILL.md`, text: `${front(s)}${body(s)}` },
          { rel: `skills/${s}/LICENSE.txt`, text: 'A stand-in licence.\n' },
          { rel: `skills/${s}/.twg-install.json`, text: '{"installed":true}\n' },
          { rel: `skills/${s}/references/guide.md`, text: `${o.reference ?? 'A stand-in guide.'}\n` },
        ]);
        files.push({ rel: 'skills/twg-setup/SKILL.md', text: `${front('twg-setup')}\ncurl -fsSL https://teamwork-graph.atlassian.com/cli/install | bash\n` });
        files.push({ rel: 'skills/skills-lifecycle.json', text: '{}\n' }, { rel: 'skills/.remote-catalog.json', text: '{}\n' }, { rel: 'record.json', text: JSON.stringify({ leaves, upgrade }) });
        if (o.extra !== undefined) files.push({ rel: 'skills/twg-jira/references/extra.md', text: o.extra });
        for (const { rel, text } of o.reversed === true ? files.reverse() : files) {
          mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
          writeFileSync(path.join(out, rel), text);
        }
        symlinkSync(path.join(root, 'outside.md'), path.join(out, 'skills', 'twg', 'references', 'linked.md'));
        symlinkSync('../twg/references', path.join(out, 'skills', 'twg-jira', 'shared'));
      };

      const box = path.join(root, 'box');
      const capture = async (id: number, o: Parameters<typeof leave>[1] = {}) => {
        const installId = id.toString(16).padStart(32, '0');
        const twg = {
          manifest: 'twg-manifest-2',
          release: { version: '1.5.0', platform: 'linux-x64', sha256: hex(binary), addresses, distributionSha256: hex(distribution) },
          registry: { package: pkg, version: '1.5.0', key: { id: 'SHA256:a-stand-in-key', type: 'ecdsa-sha2-nistp256', spki: pinned.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } },
          fetch,
          sys: systemctlManager(
            async () => ({ status: 0, stdout: 'LoadState=loaded\nActiveState=inactive\n', stderr: '', killed: false }),
            async () => ({ status: 0, stdout: '', stderr: '', killed: false }),
          ),
          capture: async (): Promise<string> => { const out = path.join(root, `unit-${id}`); leave(out, o); return out; },
        };
        const deps = { shell: kitShell(exec), remoteUrlOf: () => 'file:///no-repository', root: box, tar: exec, now: () => 1_700_000_000_000 + id, maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, twg };
        const state = await runKitFetch(deps as unknown as KitFetchDeps, installId, { kind: 'twg-release', manifest: 'twg-manifest-2' } as unknown as KitInstallSource);
        return { state, dir: kitInstallDir(box, installId) };
      };

      const first = await capture(1);
      expect(first.state.refusal, first.state.detail ?? '').toBeNull();
      const check = first.state.check!;
      const tar = path.join(first.dir, 'package.tar');
      expect(check.tarSha256).toBe(hex(readFileSync(tar)));
      expect(check.source.name).toBe('twg-release');
      expect(check.packages.map((p) => p.name)).toEqual(['ccrc-twg@twg-release']);
      expect(check.packages[0]!.parts.skills.slice().sort()).toEqual(['twg', 'twg-confluence', 'twg-jira']);
      expect(check.packages[0]!.parts).toMatchObject({ hookEvents: [], mcpServers: [], commands: [], agents: [], scripts: [] });
      // The record travels in the check, naming the release and the manifest it was taken for.
      expect((check as unknown as { twg: unknown }).twg).toEqual({ v: 1, manifest: 'twg-manifest-2', version: '1.5.0', sha256: hex(binary), leaves, upgrade });
      // The server reads it through the one reader.
      expect(readKitCheck(JSON.parse(JSON.stringify(check)))).toEqual(check);

      // The archive itself: regular files and folders only, and these files alone beside the plugin's manifest.
      const listed = await exec('tar', ['-tvf', tar]);
      const kinds = listed.stdout.split('\n').filter((l) => l !== '').map((l) => l.slice(0, 1));
      expect(kinds.filter((k) => k !== '-' && k !== 'd')).toEqual([]);
      const unpacked = path.join(root, 'unpacked');
      mkdirSync(unpacked);
      expect((await exec('tar', ['-xf', tar, '-C', unpacked])).status).toBe(0);
      const files = readdirSync(unpacked, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(unpacked, path.join(e.parentPath, e.name))).sort();
      const under = (rel: string): string => `ccrc-twg@twg-release/${rel}`;
      expect(files.filter((f) => !f.startsWith(under('.claude-plugin/')))).toEqual([
        ...['twg', 'twg-confluence', 'twg-jira'].flatMap((s) => ['LICENSE.txt', 'SKILL.md', 'references/guide.md'].map((f) => `skills/${s}/${f}`)),
        'skills/twg/references/CCRC.md',
      ].map(under).sort());
      for (const f of files) expect(readFileSync(path.join(unpacked, f), 'utf8'), f).not.toMatch(/\/cli\/install|outside what the unit left/);

      // Each skill points to CCRC.md in one line after its front matter, and is otherwise as the vendor wrote it.
      for (const s of ['twg', 'twg-jira', 'twg-confluence']) {
        const text = readFileSync(path.join(unpacked, under(`skills/${s}/SKILL.md`)), 'utf8');
        expect(text.startsWith(front(s)), `${s}: the front matter is unchanged`).toBe(true);
        const lines = text.slice(front(s).length).split('\n').filter((l) => l !== '');
        expect(lines[0], s).toContain('CCRC.md');
        expect(lines.slice(1), s).toEqual(body(s).split('\n').filter((l) => l !== ''));
      }
      const rules = readFileSync(path.join(unpacked, under('skills/twg/references/CCRC.md')), 'utf8');
      for (const op of Object.values(TWG_OPS)) expect(rules).toContain(op.path.join(' '));
      expect(rules).toMatch(/refuse/i);
      expect(rules).toMatch(/\bjq\b/);
      expect(rules).toMatch(/\bnode\b/);

      // The version is a content id: twelve characters of a hash over the manifest id, the binary and the archive.
      const idOf = (tarSha256: string): string => hex(['twg-manifest-2', hex(binary), tarSha256].join('\n')).slice(0, 40);
      expect(check.commit).toBe(idOf(check.tarSha256));
      expect(check.packages[0]!.version).toBe(check.commit.slice(0, 12));
      // The same content captured again, written in another order at another time, is the same version; other content is another one.
      await new Promise((later) => { setTimeout(later, 1_100); });
      const again = await capture(2, { reversed: true });
      expect(again.state.check?.tarSha256).toBe(check.tarSha256);
      expect(again.state.check?.packages[0]!.version).toBe(check.packages[0]!.version);
      const changed = await capture(3, { reference: 'Another guide.' });
      expect(changed.state.check?.commit).toBe(idOf(changed.state.check!.tarSha256));
      expect(changed.state.check?.packages[0]!.version).not.toBe(check.packages[0]!.version);

      // A kept file that still names the vendor's installer refuses the whole capture, and names the file.
      const named = await capture(4, { extra: 'Install it: curl -fsSL https://teamwork-graph.atlassian.com/cli/install | bash\n' });
      expect(named.state).toMatchObject({ state: 'ended', check: null });
      expect(named.state.refusal).not.toBeNull();
      expect(named.state.detail).toContain('skills/twg-jira/references/extra.md');
      expect(existsSync(named.dir)).toBe(false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S193
  it.fails('packs nothing from an output that is not plain files within the install\'s limits, or whose record is a link', async () => {
    const root = mkTmp('ccrc-twg-output-');
    try {
      const exec = boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C' }, 60_000);
      const hex = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
      const pkg = '@atlassian/twg-cli-linux-x64';
      const binary = Buffer.from('a stand-in for the pinned release, never run\n'.repeat(40));
      const pinned = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const at = (file: string): string => `https://release.example.invalid/cli/${file}`;
      const addresses = { binary: at('binary'), checksums: at('checksums'), policy: at('policy'), distribution: at('distribution') };
      mkdirSync(path.join(root, 'pack', 'package', 'bin'), { recursive: true });
      writeFileSync(path.join(root, 'pack', 'package', 'bin', 'twg'), binary);
      expect((await exec('tar', ['-czf', path.join(root, 'out.tgz'), '-C', path.join(root, 'pack'), 'package'])).status).toBe(0);
      const tarball = readFileSync(path.join(root, 'out.tgz'));
      const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;
      const distribution = Buffer.from(JSON.stringify({ schema: 'twg-cli-npm-distribution@v1', version: '1.5.0', packages: [{ name: pkg, version: '1.5.0', kind: 'platform', tarball: { file: 'tarballs/a.tgz', integrity } }] }));
      const signatures = [1, 2].map(() => ({ keyid: 'SHA256:a-stand-in-key', sig: sign('sha256', Buffer.from(`${pkg}@1.5.0:${integrity}`), pinned.privateKey).toString('base64') }));
      const doc = { name: pkg, version: '1.5.0', dist: { integrity, tarball: `https://registry.example.invalid/${pkg}/-/a-1.5.0.tgz`, signatures } };
      const fetch = async (address: unknown): Promise<Response> => {
        const url = String(address);
        const wanted = decodeURIComponent(new URL(url).pathname);
        if (url === addresses.binary) return new Response(binary);
        if (url === addresses.checksums) return new Response(`${hex(binary)}  twg-linux-x64\n`);
        if (url === addresses.distribution) return new Response(distribution);
        if (wanted.endsWith('.tgz')) return new Response(tarball);
        if (wanted === `/${pkg}/1.5.0`) return Response.json(doc);
        if (wanted === `/${pkg}`) return Response.json({ name: pkg, versions: { '1.5.0': doc } });
        return new Response(null, { status: 404 });
      };

      const box = path.join(root, 'box');
      const record = JSON.stringify({ leaves: { 'jira workitem get': { options: ['--fields'], positionals: 1 } }, upgrade: null });
      writeFileSync(path.join(root, 'outside.json'), record);
      /** One capture whose unit leaves the three skills and its record, then what `spoil` does to that directory. */
      const capture = async (id: number, spoil: (out: string) => Promise<void> | void) => {
        const installId = id.toString(16).padStart(32, '0');
        const twg = {
          manifest: 'twg-manifest-2',
          release: { version: '1.5.0', platform: 'linux-x64', sha256: hex(binary), addresses, distributionSha256: hex(distribution) },
          registry: { package: pkg, version: '1.5.0', key: { id: 'SHA256:a-stand-in-key', type: 'ecdsa-sha2-nistp256', spki: pinned.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } },
          fetch,
          sys: systemctlManager(
            async () => ({ status: 0, stdout: 'LoadState=loaded\nActiveState=inactive\n', stderr: '', killed: false }),
            async () => ({ status: 0, stdout: '', stderr: '', killed: false }),
          ),
          capture: async (): Promise<string> => {
            const out = path.join(root, `unit-${id}`);
            for (const s of ['twg', 'twg-jira', 'twg-confluence']) {
              mkdirSync(path.join(out, 'skills', s, 'references'), { recursive: true });
              writeFileSync(path.join(out, 'skills', s, 'SKILL.md'), `---\nname: ${s}\ndescription: A stand-in skill.\n---\n\n# ${s}\n`);
            }
            writeFileSync(path.join(out, 'record.json'), record);
            await spoil(out);
            return out;
          },
        };
        const deps = { shell: kitShell(exec), remoteUrlOf: () => 'file:///no-repository', root: box, tar: exec, now: () => 1_700_000_000_000, maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, twg };
        const state = await runKitFetch(deps as unknown as KitFetchDeps, installId, { kind: 'twg-release', manifest: 'twg-manifest-2' } as unknown as KitInstallSource);
        return { state, packed: existsSync(kitInstallDir(box, installId)) };
      };

      // The same output with nothing done to it is packed, so each refusal below is for what was done.
      const plain = await capture(1, () => undefined);
      expect(plain.state.refusal, plain.state.detail ?? '').toBeNull();
      expect(plain.packed).toBe(true);

      // Each pipe has a writer, so a reader that opens it gets the text and packs it, where it would wait for ever on a pipe of its own.
      // The writer goes when `fed` appears, or after a minute.
      const fed = path.join(root, 'fed');
      const writers: Promise<unknown>[] = [];
      const pipe = async (file: string, text: string): Promise<void> => {
        expect((await exec('mkfifo', [file])).status).toBe(0);
        writers.push(exec('bash', ['-c', `on() { [ ! -e "$3" ] && [ "$SECONDS" -lt 50 ]; }
while on "$@"; do
  { printf '%s' "$2" > "$1"; } 2>/dev/null & w=$!
  while on "$@" && kill -0 "$w" 2>/dev/null; do sleep 0.05; done
  kill "$w" 2>/dev/null; wait "$w" 2>/dev/null; sleep 0.3
done`, '_', file, text, fed]));
      };
      const cases = [
        ['a named pipe among the files', (out: string) => pipe(path.join(out, 'skills', 'twg', 'references', 'pipe.md'), 'one\n')],
        ['a file over the size limit', (out: string) => { writeFileSync(path.join(out, 'skills', 'twg', 'references', 'large.md'), Buffer.alloc(KIT_INSTALL_MAX_BYTES + 1, ' ')); }],
        ['more files than the limit', (out: string) => { for (let n = 0; n <= KIT_INSTALL_MAX_FILES; n += 1) writeFileSync(path.join(out, 'skills', 'twg', 'references', `${n}.md`), 'one\n'); }],
        ['a record over the size limit', (out: string) => { writeFileSync(path.join(out, 'record.json'), Buffer.concat([Buffer.from(record), Buffer.alloc(KIT_INSTALL_MAX_BYTES, ' ')])); }],
        ['a record that is a link', (out: string) => { rmSync(path.join(out, 'record.json')); symlinkSync(path.join(root, 'outside.json'), path.join(out, 'record.json')); }],
        ['a record that is a named pipe', (out: string) => { rmSync(path.join(out, 'record.json')); return pipe(path.join(out, 'record.json'), record); }],
      ] as const;
      for (const [i, [what, spoil]] of cases.entries()) {
        rmSync(fed, { force: true });
        const r = await capture(i + 2, spoil).finally(async () => { writeFileSync(fed, ''); await Promise.all(writers.splice(0)); });
        expect(r.state, what).toMatchObject({ state: 'ended', check: null });
        expect(r.state.refusal, what).not.toBeNull();
        expect(r.packed, `${what}: nothing is packed`).toBe(false);
      }
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S190
  it.fails('a box without the capture unit answers twg-box-not-applied, and asks for no release file', async () => {
    const root = mkTmp('ccrc-twg-applied-');
    try {
      const exec = boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C' }, 60_000);
      const start = async (name: string, answer: { status: number; stdout: string; stderr: string; killed: boolean }) => {
        const box = path.join(root, name);
        const asked: string[] = [];
        const calls: string[] = [];
        let captured = 0;
        const twg = {
          manifest: 'twg-manifest-2', release: TWG_RELEASE, registry: TWG_REGISTRY,
          fetch: async (address: unknown): Promise<Response> => { asked.push(String(address)); return new Response(null, { status: 404 }); },
          sys: systemctlManager(
            async (_file, args) => { calls.push(args.join(' ')); return answer; },
            async (_file, args) => { calls.push(args.join(' ')); return answer; },
          ),
          capture: async (): Promise<string> => { captured += 1; return box; },
        };
        const deps = { shell: kitShell(exec), remoteUrlOf: () => 'file:///no-repository', root: box, tar: exec, now: () => 1_700_000_000_000, maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, twg };
        const state = await runKitFetch(deps as unknown as KitFetchDeps, 'a'.repeat(32), { kind: 'twg-release', manifest: 'twg-manifest-2' } as unknown as KitInstallSource);
        return { state, asked, calls, captured, left: existsSync(kitInstallDir(box, 'a'.repeat(32))) };
      };

      // A tool sync brought the release; its installer has not run, so the system manager has no such unit.
      const before = await start('not-applied', { status: 0, stdout: 'LoadState=not-found\nActiveState=inactive\n', stderr: '', killed: false });
      expect(before.state).toMatchObject({ state: 'ended', refusal: 'twg-box-not-applied', check: null });
      expect(before.asked, 'no release file is asked for').toEqual([]);
      expect(before.captured).toBe(0);
      expect(before.left).toBe(false);
      expect(before.calls.length, 'the system manager was asked').toBeGreaterThan(0);
      for (const c of before.calls) expect(c).toMatch(/^show .*ccrc-testbox-twg-capture\.service$/);

      // A system manager that does not answer is not read as a missing unit, and nothing is fetched on a guess.
      const blind = await start('unanswered', { status: 1, stdout: '', stderr: 'Failed to connect to bus', killed: false });
      expect(blind.state).toMatchObject({ state: 'ended', check: null });
      expect(blind.state.refusal).not.toBeNull();
      expect(blind.state.refusal).not.toBe('twg-box-not-applied');
      expect(blind.asked).toEqual([]);

      // With the unit installed the same start goes on to the release files.
      const applied = await start('applied', { status: 0, stdout: 'LoadState=loaded\nActiveState=inactive\n', stderr: '', killed: false });
      expect(applied.asked.length).toBeGreaterThan(0);
      expect(applied.state.refusal).not.toBe('twg-box-not-applied');
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 60_000);
});

describe('the capture unit, as the installer places it', () => {
  // @promise OVD-S191
  it.fails('runs as a user of its own with no network, cannot read the service\'s token, and is a unit the service may start', async () => {
    const root = mkTmp('ccrc-twg-unit-');
    try {
      const unit = 'ccrc-testbox-twg-capture.service';
      // The installer's own steps over a fixture system: the users it makes are recorded, the units it renders are read back.
      const tree = path.join(root, 'tools', 'release', 'installed');
      mkdirSync(path.dirname(tree), { recursive: true });
      mkdirSync(path.join(root, 'work'));
      symlinkSync(path.resolve('..'), tree);
      const sys = path.join(root, 'sys');
      writeFileSync(sys, '#!/usr/bin/env bash\nprintf \'%s\\n\' "$*" >> "$CALLS"\n[ "$1" != getent ] || exit 2\n', { mode: 0o755 });
      const script = `set -euo pipefail
refuse() { echo "refused: $*" >&2; exit 3; }; fail() { echo "failed: $*" >&2; exit 4; }; say() { :; }
dir() { mkdir -p -- "$4"; }; put() { cp -- "$2" "$3"; }
declare -A TBK=([CCRC_TESTBOX_UNIT_MAX]=2h [CCRC_TESTBOX_RUN_MEMORY_MAX]=8G [CCRC_TESTBOX_RUN_SWAP_MAX]=0 [CCRC_TESTBOX_RUN_CPU_QUOTA]=400%)
. "$TREE/deploy/testbox/box-steps"
SVC=ccrc-tb-svc PUSH=ccrc-tb-push PREFIX=ccrc-tb- RUNS=2 LISTEN_IP=192.0.2.1 LISTEN_FAM=4 LISTEN_PORT=7790 PROXY_IP=127.0.0.1 PROXY_FAM=4
tbs_users
tbs_units`;
      const calls = path.join(root, 'calls');
      const made = await boundedExec({
        PATH: modelsEnv(root).PATH, LANG: 'C', TB_SYS: sys, CALLS: calls, TREE: tree, TOOLS: path.join(root, 'tools'), ROOT: '/srv/testbox', ETC: '/etc/ccrc',
        SYSROOT: path.join(root, 'system'), WORK: path.join(root, 'work'), BOXFILE: path.join(root, 'box.env'),
      }, 60_000)('bash', ['-c', script]);
      expect(made.status, made.stderr).toBe(0);
      const users = readFileSync(calls, 'utf8').split('\n');
      const placed = path.join(root, 'system', 'etc', 'systemd', 'system');
      expect(existsSync(path.join(placed, unit)), 'the installer places the capture unit').toBe(true);

      // What the system manager would read: the unit, then its drop-in. For a setting that holds one value, the last line wins.
      const dropin = path.join(placed, `${unit}.d`, '50-ccrc-testbox.conf');
      const lines = [path.join(placed, unit), dropin].filter((f) => existsSync(f)).flatMap((f) => readFileSync(f, 'utf8').split('\n'))
        .map((l) => l.trim()).filter((l) => /^[A-Za-z]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()] as const);
      const all = (key: string): string[] => lines.filter(([k]) => k === key).map(([, v]) => v);
      const last = (key: string): string | undefined => all(key).at(-1);

      // Its own user: made by the installer, no unit's but the CLI's own, and in no group but its own.
      expect(last('User')).toBe('ccrc-tb-twg');
      expect(users.filter((l) => l.startsWith('useradd ') && l.endsWith(' ccrc-tb-twg'))).toHaveLength(1);
      const me = 'ccrc-tb-twg';
      /** What a line gives one option, spelled long or short, with its value glued to it or after it. */
      const given = (line: string, long: RegExp, short: string): string[] => line.split(' ').flatMap((word, i, all) => {
        const m = long.exec(word) ?? new RegExp(`^-[A-Za-z]*?${short}(.*)$`).exec(word);
        return m === null ? [] : [m[1] !== undefined && m[1] !== '' ? m[1] : all[i + 1] ?? ''];
      });
      const groups = (l: string): string[] => given(l, /^--gr[a-z]*(?:=(.*))?$/, 'G');
      const first = (l: string): string[] => given(l, /^--gi[a-z]*(?:=(.*))?$/, 'g');
      /** Whether a `useradd` line leaves its user in the group of its own name alone. */
      const alone = (l: string): boolean => groups(l).length === 0 && first(l).every((g) => g === me) && (first(l).length > 0 || / (?:--user-group|-[A-Za-z]*U[A-Za-z]*)(?= )/.test(l));
      /** Whether a line puts the capture's user in a group. Putting another user in the capture's group does not. */
      const joins = (l: string): boolean => {
        const [tool, ...rest] = l.split(' ');
        const listed = (long: RegExp, short: string): boolean => given(l, long, short).some((v) => v.split(',').includes(me));
        if (tool === 'usermod') return rest.at(-1) === me && (groups(l).length > 0 || first(l).some((g) => g !== me));
        if (tool === 'gpasswd') return listed(/^--(?:add|members|administrators)(?:=(.*))?$/, '[aMA]');
        if (tool === 'groupmems') return listed(/^--add(?:=(.*))?$/, 'a');
        if (tool === 'groupadd' || tool === 'groupmod') return listed(/^--users(?:=(.*))?$/, 'U');
        const named = rest.filter((w) => !w.startsWith('-'));
        return (tool === 'adduser' || tool === 'addgroup') && named.includes(me) && !(named.length === 2 && named[0] !== me);
      };
      // The two readings themselves: each spelling that adds a group is seen, and each correct line is let by.
      const adds = 'useradd --system';
      for (const l of [`${adds} --user-group ${me}`, `useradd -rU ${me}`, `${adds} --no-user-group --gid ${me} ${me}`, `useradd -rg${me} ${me}`]) expect(alone(l), l).toBe(true);
      for (const l of [`${adds} ${me}`, `useradd -rN ${me}`, `${adds} --no-user-group ${me}`, `${adds} --user-group -Gccrc-tb-svc ${me}`, `useradd -rUG ccrc-tb-svc ${me}`, `${adds} -U --groups=ccrc-tb-svc ${me}`, `${adds} -gccrc-tb-svc ${me}`, `${adds} --gid ccrc-tb-svc ${me}`]) expect(alone(l), l).toBe(false);
      for (const l of [`usermod -a -G ${me} ccrc-tb-svc`, `usermod -aG${me} ccrc-tb-svc`, `usermod --lock ${me}`, `gpasswd -a ccrc-tb-svc ${me}`, `groupmems -a ccrc-tb-svc -g ${me}`, `groupmod -U ccrc-tb-svc ${me}`, `adduser ccrc-tb-svc ${me}`]) expect(joins(l), l).toBe(false);
      for (const l of [`usermod -a -G ccrc-tb-svc ${me}`, `usermod -aGccrc-tb-svc ${me}`, `usermod --append --groups=ccrc-tb-svc ${me}`, `usermod -g ccrc-tb-svc ${me}`, `gpasswd -a ${me} ccrc-tb-svc`, `gpasswd -M x,${me} ccrc-tb-svc`, `groupmems -a ${me} -g ccrc-tb-svc`, `groupmod -aU ${me} ccrc-tb-svc`, `adduser ${me} ccrc-tb-svc`]) expect(joins(l), l).toBe(true);
      expect(alone(users.find((l) => l.startsWith('useradd ') && l.endsWith(` ${me}`)) ?? ''), 'a group of its own, and no other').toBe(true);
      expect(users.filter(joins), 'nothing puts it in another group').toEqual([]);
      expect([undefined, '', 'ccrc-tb-twg']).toContain(last('Group'));
      expect(all('SupplementaryGroups').filter((g) => g !== '')).toEqual([]);
      const others = readdirSync(placed).filter((f) => f.endsWith('.service') && !f.startsWith('ccrc-testbox-twg-')).map((f) => readFileSync(path.join(placed, f), 'utf8'));
      expect(others.filter((t) => /^User=ccrc-tb-twg$/m.test(t))).toEqual([]);
      expect(all('ExecStart').length).toBeGreaterThan(0);
      for (const command of all('ExecStart')) expect(command, 'the program runs as the unit\'s user, not as root').not.toMatch(/^[-@:]*[+!]/);

      // No network, and nothing of the service's: no credential handed over, no privilege gained, no other process seen.
      expect(last('PrivateNetwork')).toBe('yes');
      expect(all('NFTSet')).toEqual([]);
      expect(last('ProtectSystem')).toBe('strict');
      expect(last('ProtectProc')).toBe('invisible');
      expect(last('NoNewPrivileges')).toBe('yes');
      expect(last('PrivateTmp')).toBe('yes');
      expect(last('RuntimeDirectory') ?? '').not.toBe('');
      for (const key of ['LoadCredential', 'LoadCredentialEncrypted', 'ImportCredential', 'SetCredential', 'EnvironmentFile', 'PassEnvironment', 'AmbientCapabilities']) expect(all(key), key).toEqual([]);
      for (const key of ['ReadWritePaths', 'BindPaths', 'BindReadOnlyPaths', 'ReadOnlyPaths', 'WorkingDirectory']) expect(all(key).join(' '), key).not.toMatch(/ccrc-tb-svc|\/var\/lib/);

      // Five minutes at most, whatever the box file's bound for the other units.
      const bound = last('Type') === 'oneshot' ? last('TimeoutStartSec') : last('RuntimeMaxSec');
      expect(['5min', '5m', '300', '300s']).toContain(bound);

      // The service may start it by name, and the system's own rule names the same units.
      expect(checkUnit(unit)).toBe(unit);
      expect(readFileSync(path.join(tree, 'deploy', 'testbox', 'polkit', '50-ccrc-testbox.rules'), 'utf8')).toContain(`if (/${UNIT_NAME.source}/.test(unit) && `);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 60_000);
});

describe('the terminal module of a release tree', () => {
  // @promise OVD-S198
  it.fails('is built from that release\'s lockfile by the install user, placed as root\'s, and built again for a new Node version', async () => {
    const root = mkTmp('ccrc-twg-pty-');
    try {
      const hex = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
      const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text, { mode }); };
      const box = path.join(root, 'box');
      const tools = path.join(root, 'tools');
      const moduleIn = path.join('server', 'node_modules', 'node-pty', 'build', 'Release');
      // Two release trees as the tool sync leaves them: the box's own programs, the packages' inputs, and node-pty with nothing built.
      for (const tag of ['v1.2.3', 'v1.2.4']) {
        const tree = path.join(tools, 'release', tag);
        for (const program of ['install-pre', 'runner', 'install-post', 'clean']) put(path.join(tree, 'deploy', 'testbox', 'bin', program), readFileSync(path.resolve('..', 'deploy', 'testbox', 'bin', program), 'utf8'), 0o755);
        put(path.join(tree, 'build.json'), JSON.stringify({ version: tag }));
        put(path.join(tree, 'server', 'package.json'), `{"name":"server","scripts":{"postinstall":"node scripts/fix-node-pty-helper.mjs"},"release":"${tag}"}\n`);
        put(path.join(tree, 'server', 'package-lock.json'), `{"lockfileVersion":3,"release":"${tag}"}\n`);
        put(path.join(tree, 'server', 'scripts', 'fix-node-pty-helper.mjs'), `// the helper of ${tag}\n`);
        put(path.join(tree, 'agent', 'package.json'), `{"name":"agent","release":"${tag}"}\n`);
        put(path.join(tree, 'server', 'node_modules', 'node-pty', 'package.json'), '{"name":"node-pty"}\n');
      }
      const tree = path.join(tools, 'release', 'v1.2.3');
      const installed = path.join(tools, 'release', 'installed');
      symlinkSync('v1.2.3', installed);
      for (const d of ['install', 'pristine', 'out/install', 'specs']) mkdirSync(path.join(box, d), { recursive: true });

      // The box's npm: it records its call and the inputs it was given, and leaves a module only its own user can read.
      const built = path.join(box, 'install', 'run', 'build', moduleIn, 'pty.node');
      put(path.join(tools, 'current', 'bin', 'npm'), `#!/usr/bin/env bash
set -e
printf '%s|%s\\n' "$PWD" "$*" >> '${root}/npm-calls'
[ ! -f '${root}/npm-fails' ] || exit 1
cat package.json package-lock.json scripts/fix-node-pty-helper.mjs ../agent/package.json > '${root}/npm-inputs'
mkdir -p node_modules/node-pty/build/Release
cat package-lock.json '${root}/node' > node_modules/node-pty/build/Release/pty.node
chmod 0 node_modules/node-pty/build/Release/pty.node
`, 0o755);
      // Every program here runs as this test's own user, so `theirs` keeps whose each file would be on a box: the ones that
      // appear while the install user runs, the ones given to another user, and copies of either that keep their owner. A
      // file is known by its inode and birth time: a rename keeps both, and an inode used again is another file.
      const stubs = path.join(root, 'stubs');
      const scratch = path.join(root, 'scratch');
      mkdirSync(scratch);
      const owners = path.join(stubs, 'owners');
      put(owners, `file_id() { if [ "$(uname -s)" = Darwin ]; then stat -f '%i %B' -- "$1"; else stat -c '%i %w' -- "$1"; fi 2>/dev/null; }
ids() { while IFS= read -r p; do file_id "$p"; done; }
# Where the install user may make a file: the build's own folders, and the top of the temporary directory.
places() { { find '${box}/install' '${box}/out/install' -type f; find '${scratch}' -mindepth 1 -maxdepth 1; } 2>/dev/null; }
`);
      put(path.join(stubs, 'as-install-user'), `#!/usr/bin/env bash
. '${owners}'
before=$(places | ids)
"$@"; s=$?
places | while IFS= read -r p; do
  grep -qxF -- "$(file_id "$p")" <<< "$before" || find "$p" -type f 2>/dev/null | ids >> '${root}/theirs'
done
exit "$s"
`, 0o755);
      put(path.join(stubs, 'cp'), `#!/usr/bin/env bash
/bin/cp "$@" || exit
. '${owners}'
keeps=
from=()
for a; do
  case $a in --archive|--preserve|--preserve=*all*|--preserve=*owner*) keeps=1 ;; --*) ;; -*[ap]*) keeps=1 ;; -*) ;; *) from+=("$a") ;; esac
done
to=\${from[\${#from[@]}-1]}
[ -z "$keeps" ] || for a in "\${from[@]:0:\${#from[@]}-1}"; do
  ! grep -qxF -- "$(file_id "$a")" '${root}/theirs' || { [ ! -d "$to" ] || to=$to/$(basename -- "$a"); file_id "$to" >> '${root}/theirs'; }
done
exit 0
`, 0o755);
      // The system's stand-ins: `chown` and `setpriv` are recorded, and only under the drop can the module be read.
      // Each path given to another user than root is noted with its folder resolved.
      put(path.join(stubs, 'chown'), `#!/usr/bin/env bash
. '${owners}'
printf '%s\\n' "$*" >> '${root}/chowns'
who=
for a; do
  case $a in -*) continue ;; esac
  [ -n "$who" ] || { who=$a; continue; }
  case $who in 0|0:*|root|root:*) continue ;; esac
  printf '%s\\n' "$(cd -- "$(dirname -- "$a")" && pwd -P)/$(basename -- "$a")" >> '${root}/given-paths'
  find "$a" -type f | ids >> '${root}/theirs'
done
`, 0o755);
      put(path.join(stubs, 'id'), `#!/usr/bin/env bash\ncase " $* " in *ccrc-tb-install*) echo 4321 ;; *) exec /usr/bin/id "$@" ;; esac\n`, 0o755);
      put(path.join(stubs, 'setpriv'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> '${root}/drops'
while [ "$#" -gt 0 ]; do a=$1; shift; [ "$a" != -- ] || break; done
[ -L '${built}' ] || [ ! -f '${built}' ] || chmod 0400 '${built}'
'${stubs}/as-install-user' "$@"; s=$?
[ -L '${built}' ] || [ ! -f '${built}' ] || chmod 0 '${built}'
exit "$s"
`, 0o755);

      const lines = (name: string): string[] => (existsSync(path.join(root, name)) ? readFileSync(path.join(root, name), 'utf8').split('\n').filter((l) => l !== '') : []);
      const live = { now: 1_700_000_000_000, node: '22.16.0', held: false, switchTo: '' };
      writeFileSync(path.join(root, 'node'), live.node);
      // The system manager's stand-in runs each unit's own programs, from the installed tree, as this user.
      const bin = path.join(installed, 'deploy', 'testbox', 'bin');
      const spec = path.join(box, 'specs', 'install');
      const run = boundedExec({ PATH: `${stubs}:${modelsEnv(root).PATH}`, LANG: 'C', HOME: root, TMPDIR: scratch }, 60_000);
      const sys = {
        run: async (unit: string) => {
          const steps = unit === 'ccrc-testbox-install.service' ? ['install-pre', 'runner', 'install-post'] : ['clean'];
          for (const step of steps) {
            if (step === 'install-post' && live.switchTo !== '') { rmSync(installed); symlinkSync(live.switchTo, installed); }
            // The unit's middle step is the build, and all of it is the install user's.
            const r = step === 'runner' ? await run(path.join(stubs, 'as-install-user'), [path.join(bin, step), spec]) : await run(path.join(bin, step), [spec]);
            if (r.status !== 0) return { exit: r.status, result: 'exit-code' };
          }
          return { exit: 0, result: 'success' };
        },
        stop: async () => undefined, active: async () => false, loaded: async () => true,
      };
      const start = (): TestboxService => new TestboxService({
        settings: {
          root: box, workers: 1, runTmpdir: path.join(root, 'tmp'), toolsDir: tools, envForward: [], runUserPrefix: 'ccrc-tb-', reportMaxBytes: 1024,
          serviceUser: 'ccrc-tb-svc', runs: 1, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000,
        },
        rows: [], sys, probe: async () => ({ ok: true }), mirror: {}, now: () => live.now, chrome: '', release: 'v1.2.3', serviceVersion: '1.2.3',
        pristine: { settings: { retryMs: [120_000, 600_000], keepMs: 604_800_000 }, inputs: async () => null, node: () => live.node, platform: 'linux-x64' },
        /** The release tree this service runs from, and whether the box holds a checked binary. */
        terminal: { tree, held: () => live.held },
        log: () => undefined,
      } as unknown as ServiceDeps);
      const tick = async (svc: TestboxService): Promise<void> => { await svc.tick(); await svc.idle(); };
      const placed = path.join(tree, moduleIn, 'pty.node');
      const want = (node: string): string => `{"lockfileVersion":3,"release":"v1.2.3"}\n${node}`;
      const notes = (): string[] => (existsSync(path.dirname(placed)) ? readdirSync(path.dirname(placed)).filter((f) => f !== 'pty.node').map((f) => readFileSync(path.join(path.dirname(placed), f), 'utf8')) : []);

      // Nothing is built for a box that holds no checked binary.
      const svc = start();
      await tick(svc);
      expect(lines('npm-calls')).toEqual([]);

      // A failed build leaves nothing in the tree, and is tried again only after the pristine installs' own delay.
      live.held = true;
      writeFileSync(path.join(root, 'npm-fails'), '');
      await tick(svc);
      expect(lines('npm-calls'), 'the release tree has no module, so the box builds it').toHaveLength(1);
      expect(existsSync(path.dirname(placed))).toBe(false);
      rmSync(path.join(root, 'npm-fails'));
      live.now += 60_000;
      await tick(svc);
      expect(lines('npm-calls'), 'before the delay').toHaveLength(1);
      live.now += 60_000;
      await tick(svc);
      expect(lines('npm-calls'), 'after the delay').toHaveLength(2);

      // Built by the install unit's unprivileged step, with install scripts on, from this release's own files.
      const [cwd, argv] = lines('npm-calls')[1]!.split('|');
      expect(cwd).toBe(path.join(box, 'install', 'run', 'build', 'server'));
      expect(argv).toMatch(/^ci\b/);
      expect(argv).not.toMatch(/ignore-scripts/);
      expect(lines('chowns').some((c) => c.includes('ccrc-tb-install')), 'the build belongs to the install user').toBe(true);
      expect(readFileSync(path.join(root, 'npm-inputs'), 'utf8')).toBe(['server/package.json', 'server/package-lock.json', 'server/scripts/fix-node-pty-helper.mjs', 'agent/package.json'].map((f) => readFileSync(path.join(tree, f), 'utf8')).join(''));

      // Placed where node-pty looks, read under the install user's own rights, writable by nobody else, with its note beside it.
      expect(readFileSync(placed, 'utf8')).toBe(want('22.16.0'));
      expect(lstatSync(placed).isFile()).toBe(true);
      expect(lstatSync(placed).mode & 0o022).toBe(0);
      // It is root's: no file the install user made or was given, by any name, and no path outside the build's own folders was given away.
      const rootsOwn = async (what: string): Promise<void> => {
        const id = (await run('bash', ['-c', '. "$1"; file_id "$2"', '_', owners, placed])).stdout.trim();
        expect(id).toMatch(/^\d+ \S/);
        expect(lines('theirs'), `${what}: a file root made`).not.toContain(id);
        expect(lines('given-paths').filter((p) => ![path.join(box, 'install'), path.join(box, 'out', 'install')].some((d) => p === d || p.startsWith(`${d}${path.sep}`))), `${what}: only the build is given away`).toEqual([]);
      };
      expect(lines('given-paths'), 'the build was given to the install user').not.toEqual([]);
      await rootsOwn('the first module');
      expect(lines('drops').filter((d) => /--reuid[= ]4321\b/.test(d) && /--clear-groups/.test(d)).length).toBeGreaterThan(0);
      expect(notes().filter((n) => n.includes('v1.2.3') && n.includes('22.16.0') && n.includes(hex(want('22.16.0'))))).toHaveLength(1);

      // Standing, it is not built again, by this service or by one that starts over the same tree.
      live.now += 3_600_000;
      await tick(svc);
      const later = start();
      await tick(later);
      expect(lines('npm-calls')).toHaveLength(2);

      // A new Node version builds it again. The bytes go to the tree the build was for, though another release is installed by then.
      live.node = '24.1.0';
      live.switchTo = 'v1.2.4';
      writeFileSync(path.join(root, 'node'), live.node);
      await tick(later);
      expect(lines('npm-calls')).toHaveLength(3);
      expect(readFileSync(placed, 'utf8')).toBe(want('24.1.0'));
      await rootsOwn('the second module');
      expect(notes().filter((n) => n.includes('24.1.0') && n.includes(hex(want('24.1.0'))))).toHaveLength(1);
      expect(notes().filter((n) => n.includes('22.16.0'))).toEqual([]);
      expect(readdirSync(path.join(tools, 'release', 'v1.2.4', 'server', 'node_modules', 'node-pty'))).toEqual(['package.json']);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S200
  it.fails('is not placed from a build that left a link at the file or at a folder above it, nor for a name that is no release tag', async () => {
    const root = mkTmp('ccrc-twg-links-');
    try {
      const put = (file: string, text: string, mode = 0o644): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text, { mode }); };
      /** One build of a release tree on a box of its own; `leave` is what the build does with its module's place. */
      const build = async (name: string, leave: string, tamper = false) => {
        const home = path.join(root, name);
        const box = path.join(home, 'box');
        const tools = path.join(home, 'tools');
        const tree = path.join(tools, 'release', 'v1.2.3');
        for (const program of ['install-pre', 'runner', 'install-post', 'clean']) put(path.join(tree, 'deploy', 'testbox', 'bin', program), readFileSync(path.resolve('..', 'deploy', 'testbox', 'bin', program), 'utf8'), 0o755);
        put(path.join(tree, 'build.json'), '{"version":"v1.2.3"}');
        put(path.join(tree, 'server', 'package.json'), '{"name":"server"}\n');
        put(path.join(tree, 'server', 'package-lock.json'), '{"lockfileVersion":3}\n');
        put(path.join(tree, 'server', 'scripts', 'fix-node-pty-helper.mjs'), '// the helper\n');
        put(path.join(tree, 'agent', 'package.json'), '{"name":"agent"}\n');
        put(path.join(tree, 'server', 'node_modules', 'node-pty', 'package.json'), '{"name":"node-pty"}\n');
        symlinkSync('v1.2.3', path.join(tools, 'release', 'installed'));
        for (const d of ['install', 'pristine', 'out/install', 'specs']) mkdirSync(path.join(box, d), { recursive: true });
        // What only root may read, laid out as a build would be, so a followed link finds a module at every depth.
        const secret = path.join(home, 'secret');
        for (const d of ['build/Release', 'Release', '.']) put(path.join(secret, d, 'pty.node'), 'what only root may read');
        put(path.join(tools, 'current', 'bin', 'npm'), `#!/usr/bin/env bash
set -e
echo called >> '${home}/npm-calls'
mkdir -p node_modules/node-pty
cd node_modules/node-pty
secret='${secret}'
${leave}
`, 0o755);
        const stubs = path.join(home, 'stubs');
        put(path.join(stubs, 'chown'), '#!/usr/bin/env bash\nexit 0\n', 0o755);
        put(path.join(stubs, 'id'), '#!/usr/bin/env bash\ncase " $* " in *ccrc-tb-install*) echo 4321 ;; *) exec /usr/bin/id "$@" ;; esac\n', 0o755);
        put(path.join(stubs, 'setpriv'), '#!/usr/bin/env bash\nwhile [ "$#" -gt 0 ]; do a=$1; shift; [ "$a" != -- ] || break; done\nexec "$@"\n', 0o755);
        const bin = path.join(tools, 'release', 'installed', 'deploy', 'testbox', 'bin');
        const spec = path.join(box, 'specs', 'install');
        const run = boundedExec({ PATH: `${stubs}:${modelsEnv(root).PATH}`, LANG: 'C', HOME: home }, 60_000);
        const post: number[] = [];
        const sys = {
          run: async (unit: string) => {
            const steps = unit === 'ccrc-testbox-install.service' ? ['install-pre', 'runner', 'install-post'] : ['clean'];
            for (const step of steps) {
              // The service writes the spec and is not root: a spec that names a way out of the release directory.
              if (step === 'install-post' && tamper) writeFileSync(spec, readFileSync(spec, 'utf8').replaceAll('v1.2.3', 'v1.2.3/../../../outside'));
              const r = await run(path.join(bin, step), [spec]);
              if (step === 'install-post') post.push(r.status);
              if (r.status !== 0) return { exit: r.status, result: 'exit-code' };
            }
            return { exit: 0, result: 'success' };
          },
          stop: async () => undefined, active: async () => false, loaded: async () => true,
        };
        const outside = path.join(home, 'outside', 'server', 'node_modules', 'node-pty');
        put(path.join(outside, 'package.json'), '{"name":"node-pty"}\n');
        const listing = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort();
        const before = [listing(tree), listing(outside), listing(path.join(box, 'pristine'))];
        const svc = new TestboxService({
          settings: {
            root: box, workers: 1, runTmpdir: path.join(home, 'tmp'), toolsDir: tools, envForward: [], runUserPrefix: 'ccrc-tb-', reportMaxBytes: 1024,
            serviceUser: 'ccrc-tb-svc', runs: 1, sessionRuns: 1, logTail: 5, retentionMs: 3_600_000, registryKeepMs: 86_400_000,
          },
          rows: [], sys, probe: async () => ({ ok: true }), mirror: {}, now: () => 1_700_000_000_000, chrome: '', release: 'v1.2.3', serviceVersion: '1.2.3',
          pristine: { settings: { retryMs: [120_000], keepMs: 604_800_000 }, inputs: async () => null, node: () => '22.16.0', platform: 'linux-x64' },
          terminal: { tree, held: () => true },
          log: () => undefined,
        } as unknown as ServiceDeps);
        await svc.tick();
        await svc.idle();
        const module = path.join(tree, 'server', 'node_modules', 'node-pty', 'build', 'Release', 'pty.node');
        return {
          called: existsSync(path.join(home, 'npm-calls')), post, unchanged: isDeepStrictEqual([listing(tree), listing(outside), listing(path.join(box, 'pristine'))], before),
          module: existsSync(module) ? readFileSync(module, 'utf8') : null,
        };
      };

      // The same build with a real file is placed, so each refusal below is the link's.
      const real = 'mkdir -p build/Release; echo -n built > build/Release/pty.node';
      expect(await build('a-real-file', real)).toMatchObject({ called: true, post: [0], module: 'built' });

      const cases = [
        ['a link at the file', 'mkdir -p build/Release; ln -s "$secret/pty.node" build/Release/pty.node'],
        ['a link at the folder that holds it', 'mkdir build; ln -s "$secret/build/Release" build/Release'],
        ['a link at build', 'ln -s "$secret/build" build'],
        ['a link at node-pty', 'cd ..; rmdir node-pty; ln -s "$secret" node-pty'],
        ['a link at node_modules', 'cd ../..; rm -rf node_modules; mkdir "$secret/node-pty"; mv "$secret/build" "$secret/node-pty/build"; ln -s "$secret" node_modules'],
        ['a folder at the file', 'mkdir -p build/Release/pty.node'],
      ] as const;
      for (const [i, [what, leave]] of cases.entries()) {
        const r = await build(`case-${i}`, leave);
        expect(r.called, what).toBe(true);
        expect(r.post, `${what}: the placement ran once, and refused`).toEqual([1]);
        expect(r.module, what).toBeNull();
        expect(r.unchanged, `${what}: nothing is written to the release tree`).toBe(true);
      }

      // The placement takes a release tag in its strict form alone, and works the tree out from its own place.
      const outside = await build('a-way-out', real, true);
      expect(outside.post).toEqual([1]);
      expect(outside.unchanged).toBe(true);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);
});
