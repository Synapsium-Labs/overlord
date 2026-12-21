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
it('offers native launcher integration from the same desktop bundle on each supported system', () => {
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
it('uses the release version in native metadata while keeping a stable app identity across upgrades', () => {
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
it('limits removal to client payload and its registration, leaving the profile and server alone', () => {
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
it('rejects unsupported builds, unsafe versions and missing, empty or mislabeled packages', () => {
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
it('plans one role per verified host and leaves existing connections alone', () => {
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
it('rechecks host trust and placement before any write, including after approval', async () => {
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
it('uses one verified release and withholds the console until all role checks pass', async () => {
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
it('reconciles an interrupted installation before retrying any approved work', async () => {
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
it('rejects unsafe SSH inputs and keeps credentials and connection details out of errors', async () => {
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

// @promise OVD-S90
it.fails('keeps private console checks independent of public DNS and Fleet placement', async () => {
  const { planAddress, checkAddress } = desktopModule('guided-setup');
  const calls = [];
  const ports = {
    lookup: async () => calls.push('external'),
    probe: async address => {
      calls.push(address);
      return { ok: true };
    },
  };
  for (const choice of [{ mode: 'local' }, { mode: 'private', address: 'https://console.example.org' }]) {
    const plan = planAddress(choice);
    assert.equal(plan.exposure, undefined);
    const result = await checkAddress(plan, ports);
    assert.equal(result.status, 'ready');
  }
  assert.deepEqual(calls, ['http://127.0.0.1:7788', 'https://console.example.org']);
  assert.throws(() => planAddress({ mode: 'private', address: 'http://console.example.org' }));
});

// @promise OVD-S91
it.fails('requires separate approval for DuckDNS and distinguishes printed instructions from completed setup', async () => {
  const { planAddress, checkAddress } = desktopModule('guided-setup');
  const plan = planAddress({ mode: 'duckdns', label: 'my-console' });
  assert.equal(plan.exposure, 'duckdns');
  assert.equal(plan.requiresApproval, true);
  assert.ok(plan.address.startsWith('https://my-console.'));
  assert.throws(() => planAddress({ mode: 'duckdns', label: 'my-console', token: 'synthetic-secret' }));
  const result = await checkAddress(plan, {
    exposureStatus: async () => ({ configured: false, detail: 'synthetic-secret' }),
  });
  assert.equal(result.status, 'pending');
  assert.equal(result.step, 'exposure');
  assert.doesNotMatch(JSON.stringify(result), /synthetic-secret/);
});

// @promise OVD-S92
it.fails('offers confirmed DNS records and reports conflicting aliases or stale IPv6 without guessing the zone', async () => {
  const { planAddress, checkAddress } = desktopModule('guided-setup');
  const name = 'console.team.example.org';
  const target = '192.0.2.8';
  const plan = planAddress({ mode: 'byo', name, ipv4: target });
  assert.deepEqual(plan.records.map(r => [r.type, r.name, r.value]), [['A', name, target]]);
  assert.equal(plan.records[0].host, undefined);
  const zoned = planAddress({ mode: 'byo', name, zone: 'team.example.org', ipv4: target });
  assert.equal(zoned.records[0].host, 'console');
  assert.throws(() => planAddress({ mode: 'byo', name, ipv4: '127.0.0.1' }));
  for (const conflict of [{ type: 'AAAA', value: '2001:db8::2' }, { type: 'CNAME', value: 'elsewhere.example.org' }]) {
    const result = await checkAddress(plan, {
      exposureStatus: async () => ({ configured: true, address: plan.address }),
      lookup: async () => [{ type: 'A', value: target }, conflict],
    });
    assert.equal(result.step, 'dns');
    assert.equal(result.status, 'conflict');
  }
});

// @promise OVD-S93
it.fails('retries only verification and preserves the prior console until all checks succeed', async () => {
  const { planAddress, checkAddress } = desktopModule('guided-setup');
  const target = '192.0.2.9';
  const plan = planAddress({ mode: 'byo', name: 'new.example.org', ipv4: target });
  const calls = [];
  for (const step of ['dns', 'route', 'certificate', 'authentication', 'ready']) {
    const result = await checkAddress(plan, {
      exposureStatus: async () => ({ configured: true, address: plan.address }),
      lookup: async () => step === 'dns' ? [] : [{ type: 'A', value: target }],
      probe: async address => {
        calls.push(address);
        return step === 'ready' ? { ok: true } : { ok: false, step };
      },
    });
    if (step === 'ready') {
      assert.equal(result.address, plan.address);
      assert.equal(result.status, 'ready');
    } else {
      assert.equal(result.step, step);
      assert.ok(result.remedy.length > 0);
      assert.equal(result.address, undefined);
    }
  }
  assert.deepEqual(calls, Array(4).fill(plan.address));
});

// @promise OVD-S94
it.fails('recommends only applicable routes without granting approval', () => {
  const { recommendAccess } = desktopModule('guided-setup');
  for (const [server, audience, choices] of [
    ['local', 'this-device', ['local']],
    ['remote', 'this-device', ['tailscale', 'private']],
    ['local', 'devices', ['tailscale', 'private']],
    ['remote', 'public', ['duckdns', 'byo']],
  ]) {
    const result = recommendAccess({ server, audience });
    assert.deepEqual(result.choices, choices);
    assert.equal(result.approved, undefined);
    if (server === 'remote' && audience === 'this-device') assert.ok(result.reason.toLowerCase().includes('loopback'));
  }
});

// @promise OVD-S95
it.fails('guides external Serve setup and probes the private address only on this device', async () => {
  const { guideAccess, checkAddress } = desktopModule('guided-setup');
  const address = 'https://console.example.org';
  const guide = guideAccess({ server: 'remote', audience: 'devices', choice: 'tailscale', address });
  const instructions = guide.steps.join(' ');
  for (const term of ['server', 'connecting device', 'certificate', 'serve', 'sign in']) assert.ok(instructions.toLowerCase().includes(term));
  assert.ok(guide.links.includes('https://tailscale.com/docs/features/tailscale-serve'));
  const calls = [];
  const result = await checkAddress(guide.plan, {
    probe: async value => { calls.push(value); return { ok: true }; },
    lookup: async () => calls.push('public'),
  });
  assert.deepEqual(calls, [address]);
  assert.equal(result.status, 'ready');
});

// @promise OVD-S96
it.fails('hands public access to existing exposure setup with separate consent', () => {
  const { guideAccess } = desktopModule('guided-setup');
  const input = { server: 'remote', audience: 'public', choice: 'duckdns', label: 'console' };
  const guide = guideAccess(input);
  assert.ok(guide.links.includes('https://www.duckdns.org/'));
  assert.ok(guide.steps.join(' ').toLowerCase().includes('public'));
  assert.equal(guide.plan.exposure, 'duckdns');
  assert.equal(guide.plan.requiresApproval, true);
  assert.throws(() => guideAccess({ ...input, token: 'synthetic-secret' }));
});

// @promise OVD-S97
it.fails('resumes with selections only and rechecks authentication before offering a replacement', async () => {
  const { guideAccess, checkAddress } = desktopModule('guided-setup');
  const selection = { server: 'remote', audience: 'devices', choice: 'private', address: 'https://console.example.org' };
  const { resume } = guideAccess({ ...selection, approved: true, status: 'ready', loginLink: 'synthetic-secret' });
  assert.deepEqual(resume, selection);
  assert.throws(() => guideAccess({ ...resume, audience: 'public' }));
  const { plan } = guideAccess(resume);
  const result = await checkAddress(plan, { probe: async () => ({ ok: false, step: 'authentication' }) });
  assert.equal(result.step, 'authentication');
  assert.equal(result.address, undefined);
});
