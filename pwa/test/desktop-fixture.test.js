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

// @promise OVD-S85
it.fails('plans one role per verified host and leaves existing connections alone', () => {
  const { planSetup } = desktopModule('guided-setup');
  const here = { id: 'local', transport: 'local' };
  const a = { id: 'alpha', transport: 'ssh', host: 'alpha.example.org', user: 'operator' };
  const b = { id: 'beta', transport: 'ssh', host: 'beta.example.org', user: 'operator' };
  assert.deepEqual(planSetup({ mode: 'connect' }).hosts, []);
  for (const [server, fleet, expected] of [
    [here, here, ['local:both']], [a, a, ['alpha:both']],
    [here, b, ['local:server', 'beta:fleet']], [a, here, ['alpha:server', 'local:fleet']],
    [a, b, ['alpha:server', 'beta:fleet']],
  ]) {
    const plan = planSetup({ mode: 'install', server, fleet });
    assert.deepEqual(plan.hosts.map(h => h.id + ':' + h.role), expected);
  }
  assert.throws(() => planSetup({ mode: 'install', server: a, fleet: { ...a, user: 'other' } }), /identity|account/i);
});

// @promise OVD-S86
it.fails('rechecks host trust and placement before any write, including after approval', async () => {
  const { runSetup } = desktopModule('guided-setup');
  const host = { id: 'alpha', transport: 'ssh', host: 'alpha.example.org', user: 'operator', role: 'both' };
  const plan = { hosts: [host], version: '1.2.3' };
  const changes = [];
  for (const fault of ['identity', 'unsupported', 'route', 'role', 'version']) {
    const result = await runSetup(plan, {
      recheck: async () => ({ ok: false, reason: fault, id: host.id }),
      install: async h => changes.push(h),
      close: async () => {},
    });
    assert.equal(result.status, 'blocked');
    assert.equal(result.reason, fault);
    assert.equal(result.id, 'alpha');
  }
  assert.deepEqual(changes, []);
});

// @promise OVD-S87
it.fails('uses one verified release and withholds the console until all role checks pass', async () => {
  const { runSetup } = desktopModule('guided-setup');
  const hosts = [
    { id: 'local', transport: 'local', role: 'server' },
    { id: 'beta', transport: 'ssh', host: 'beta.example.org', user: 'operator', role: 'fleet' },
  ];
  for (const healthy of [false, true]) {
    const calls = [];
    const result = await runSetup({ hosts, version: '1.2.3' }, {
      recheck: async () => ({ ok: true }),
      install: async (host, version) => calls.push([host.role, version]),
      pair: async () => calls.push('pair'),
      verify: async () => ({ ok: healthy, address: 'https://console.example.org' }),
      close: async () => calls.push('closed'),
    });
    assert.deepEqual(calls, [['server', '1.2.3'], ['fleet', '1.2.3'], 'pair', 'closed']);
    assert.equal(result.status, healthy ? 'ready' : 'incomplete');
    assert.equal(result.address, healthy ? 'https://console.example.org' : undefined);
  }
});

// @promise OVD-S88
it.fails('reconciles an interrupted installation before retrying any approved work', async () => {
  const { runSetup } = desktopModule('guided-setup');
  const hosts = [
    { id: 'local', transport: 'local', role: 'server' },
    { id: 'beta', transport: 'ssh', host: 'beta.example.org', user: 'operator', role: 'fleet' },
  ];
  const calls = [];
  const ports = {
    recheck: async () => ({ ok: true }),
    install: async h => {
      calls.push(h.id);
      if (h.id === 'beta') throw new Error('connection lost');
    },
    pair: async () => calls.push('pair'),
    verify: async () => ({ ok: true, address: 'https://console.example.org' }),
    close: async () => calls.push('closed'),
  };
  const first = await runSetup({ hosts, version: '1.2.3' }, ports);
  assert.equal(first.status, 'incomplete');
  assert.deepEqual(first.completed, ['local']);
  assert.equal(first.uncertain, 'beta');
  const reviewed = hosts.map(h => ({ ...h, current: true }));
  const retry = await runSetup({ hosts: reviewed, version: '1.2.3' }, ports);
  assert.equal(retry.status, 'ready');
  assert.deepEqual(calls, ['local', 'beta', 'closed', 'pair', 'closed']);
});

// @promise OVD-S89
it.fails('rejects unsafe SSH inputs and keeps credentials and connection details out of errors', async () => {
  const { planSetup, runSetup } = desktopModule('guided-setup');
  const remote = { id: 'beta', transport: 'ssh', host: 'beta.example.org', user: 'operator' };
  for (const bad of [{ host: '-bad' }, { user: 'a;b' }, { port: 65536 }, { command: 'custom' }]) {
    const target = { ...remote, ...bad };
    assert.throws(() => planSetup({ mode: 'install', server: target, fleet: target }));
  }
  let closed = false;
  const result = await runSetup({ hosts: [{ ...remote, role: 'both' }], version: '1.2.3' }, {
    recheck: async () => ({ ok: true }),
    install: async () => { throw new Error('synthetic-secret beta.example.org'); },
    close: async () => { closed = true; },
  });
  assert.equal(closed, true);
  assert.equal(result.status, 'incomplete');
  assert.doesNotMatch(JSON.stringify(result), /synthetic-secret|beta\.example\.org/);
});
