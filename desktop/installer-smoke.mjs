// Only used by the desktop workflow on fresh, single-use hosted runners.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installationPlan } from './installation.cjs';

const { platform, arch, env } = process;
const output = join(import.meta.dirname, 'out');
const windows = platform === 'win32';
const mac = platform === 'darwin';
const installed = windows ? join(env.LOCALAPPDATA, 'Programs', 'Overlord')
  : mac ? '/Applications/Overlord.app' : '/opt/overlord';
const entry = windows ? join(env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Overlord.lnk')
  : mac ? installed : '/usr/share/applications/overlord.desktop';
const registry = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Overlord';
const run = (tool, ...args) => execFileSync(tool, args, { encoding: 'utf8', timeout: 120000 }).trim();

export function lifecycle() {
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted');
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.ok(!existsSync(installed) && !existsSync(entry), 'requires a fresh hosted runner');
  // Windows hosted runners put TEMP and the workspace on different drives.
  const work = mkdtempSync(join(output, 'install-check-'));
  const sentinel = join(work, 'unrelated.txt');
  writeFileSync(sentinel, 'preserve');
  function install(version) {
    const plan = installationPlan({ platform, arch, version });
    const media = join(output, plan.outputs[0]);
    let executable;
    if (windows) {
      run(media, '/S');
      assert.ok(run('reg.exe', 'query', registry, '/v', 'DisplayVersion').endsWith(version));
      executable = run('powershell.exe', '-NoProfile', '-Command',
        "(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Overlord.lnk')).TargetPath");
      assert.equal(executable.toLowerCase(), join(installed, 'Overlord.exe').toLowerCase());
    } else if (mac) {
      const mount = join(work, 'volume');
      run('hdiutil', 'attach', '-nobrowse', '-mountpoint', mount, media);
      try {
        if (existsSync(installed)) renameSync(installed, join(work, 'previous.app'));
        run('ditto', join(mount, 'Overlord.app'), installed);
      } finally {
        run('hdiutil', 'detach', mount);
      }
      executable = join(installed, 'Contents/MacOS/Overlord');
    } else {
      run('sudo', 'apt-get', 'install', '-y', media);
      assert.equal(run('dpkg-query', '-W', '-f=${Version}', 'overlord-desktop'), version);
      executable = readFileSync(entry, 'utf8').match(/^Exec=(.+)$/m)?.[1];
      assert.equal(executable, join(installed, 'Overlord'));
    }
    assert.ok(existsSync(entry), 'Missing launcher: ' + entry);
    accessSync(executable, constants.X_OK);
    renameSync(media, join(work, plan.outputs[0]));
    return executable;
  }
  function remove() {
    if (windows) {
      run(join(installed, 'Uninstall.exe'), '/S', '_?=' + installed);
      assert.throws(() => run('reg.exe', 'query', registry), error => error.status === 1);
    } else if (mac) {
      renameSync(installed, join(work, 'removed.app'));
    } else {
      run('sudo', 'apt-get', 'remove', '-y', 'overlord-desktop');
    }
    assert.ok(!existsSync(entry));
    assert.equal(readFileSync(sentinel, 'utf8'), 'preserve');
    if (!mac) assert.ok(!existsSync(join(installed, windows ? 'Overlord.exe' : 'Overlord')));
    for (const name of readdirSync(work)) {
      if (name.startsWith('Overlord-0.0.2-')) renameSync(join(work, name), join(output, name));
    }
  }
  return { install, remove };
}
