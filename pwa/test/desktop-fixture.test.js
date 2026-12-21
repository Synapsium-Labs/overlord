import { it } from 'vitest';
import assert from 'node:assert/strict';
import { desktopModule } from './desktopFixture.js';

it('loads desktop helpers without launching the companion', () => {
  const platform = desktopModule('platform');
  assert.deepEqual(platform.size, { width: 360, height: 420 });
});

it('reports an absent desktop helper without guessing another path', () => {
  assert.throws(() => desktopModule('missing'), /Missing desktop module: missing/);
  assert.throws(() => desktopModule('../desktop/main'), /Missing desktop module/);
});

// @promise OVD-S73
it.fails('offers native launcher integration from the same desktop bundle on each supported system', () => {
  const installer = desktopModule('installation');
  const plan = (platform, arch = 'x64', version = '1.2.3') => installer.installationPlan({ platform, arch, version });
  const windows = plan('win32');
  assert.match(windows.script, /RequestExecutionLevel user/i);
  assert.match(windows.script, /CreateShortCut "\$SMPROGRAMS\\Overlord\.lnk" "\$INSTDIR\\Overlord\.exe"/i);
  assert.match(windows.script, /WriteRegStr HKCU .*\\Uninstall\\Overlord"/i);
  assert.match(windows.outputs[0], /win32-x64.*Setup\.exe$/i);
  for (const arch of ['arm64', 'x64']) {
    const mac = plan('darwin', arch);
    assert.deepEqual(mac.applicationsLink, { name: 'Applications', target: '/Applications' });
    assert.ok(mac.outputs[0].includes('darwin-' + arch));
    assert.ok(mac.outputs[0].endsWith('.dmg'));
  }
  const linux = plan('linux');
  assert.match(linux.desktopEntry, /^Exec=\/opt\/overlord\/Overlord$/m);
  assert.match(linux.desktopEntry, /^Type=Application$/m);
  assert.deepEqual(linux.outputs.map(name => name.split('.').pop()).sort(), ['deb', 'rpm']);
});

// @promise OVD-S74
it.fails('uses the release version in native metadata while keeping a stable app identity across upgrades', () => {
  const installer = desktopModule('installation');
  const plan = (platform, arch = 'x64', version = '1.2.3') => installer.installationPlan({ platform, arch, version });
  for (const platform of ['win32', 'darwin', 'linux']) {
    const before = plan(platform);
    const after = plan(platform, 'x64', '1.2.4');
    assert.equal(before.bundleId, 'com.synapsiumlabs.overlord');
    assert.equal(after.bundleId, before.bundleId);
    assert.equal(after.appName, 'Overlord');
    assert.equal(after.version, '1.2.4');
    assert.ok(after.outputs.every(name => name.includes('1.2.4')));
    if (platform === 'win32') {
      assert.match(after.script, /"DisplayVersion" "1\.2\.4"/);
      assert.match(after.script, /IfFileExists|FindWindow|nsProcess|FileOpen/i);
    }
    if (platform === 'linux') {
      assert.match(after.debianControl, /^Version: 1\.2\.4$/m);
      assert.match(after.rpmSpec, /^Version:\s+1\.2\.4$/m);
    }
  }
});

// @promise OVD-S75
it.fails('limits removal to client payload and its registration, leaving the profile and server alone', () => {
  const installer = desktopModule('installation');
  const plan = (platform, arch = 'x64', version = '1.2.3') => installer.installationPlan({ platform, arch, version });
  const windows = plan('win32');
  const uninstall = windows.script.split(/Section "Uninstall"/i)[1];
  assert.ok(uninstall);
  assert.match(uninstall, /Delete "\$SMPROGRAMS\\Overlord\.lnk"/i);
  assert.match(uninstall, /DeleteRegKey HKCU .*\\Uninstall\\Overlord"/i);
  assert.doesNotMatch(uninstall, /RMDir\s+\/r\s+"\$INSTDIR"|\\server\.txt|\.ccrc|\\AppData\\|\$APPDATA/i);
  const linux = plan('linux');
  assert.doesNotMatch(linux.rpmSpec, /%preun|%postun|\/home\/|\.ccrc/);
  assert.doesNotMatch(linux.debianControl, /Conflicts:.*ccrc|Replaces:.*ccrc/i);
});

// @promise OVD-S76
it.fails('rejects unsupported builds, unsafe versions and missing, empty or mislabeled packages', () => {
  const installer = desktopModule('installation');
  const plan = (platform, arch = 'x64', version = '1.2.3') => installer.installationPlan({ platform, arch, version });
  assert.equal(typeof installer.validateInstaller, 'function', 'native output validation is missing');
  assert.throws(() => plan('linux', 'arm64'), /linux.*arm64/i);
  assert.throws(() => plan('win32', 'x64', '../escape'), /version/i);
  for (const platform of ['win32', 'darwin', 'linux']) {
    for (const name of plan(platform).outputs) {
      for (const bytes of [undefined, Buffer.alloc(0), Buffer.from('PK\x03\x04archive')]) {
        assert.throws(() => installer.validateInstaller(name, bytes), error => error.message.includes(name));
      }
    }
  }
});
