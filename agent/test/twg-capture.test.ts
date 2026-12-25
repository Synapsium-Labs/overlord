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
