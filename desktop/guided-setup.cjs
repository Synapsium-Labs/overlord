'use strict';

function destination(input) {
  if (!input || typeof input.id !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(input.id)) {
    throw new Error('Invalid host identity');
  }
  const { id, transport, host, user, port = 22 } = input;
  if (transport === 'local' && Object.keys(input).every(k => ['id', 'transport'].includes(k))) {
    return { id, transport };
  }
  if (transport !== 'ssh' || Object.keys(input).some(k => !['id', 'transport', 'host', 'user', 'port'].includes(k)) ||
      typeof host !== 'string' || host.length > 253 || !host.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s)) ||
      typeof user !== 'string' || !/^[a-z_][a-z0-9_-]{0,31}$/i.test(user) || user === 'root' ||
      !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SSH destination');
  return { id, transport, host: host.toLowerCase(), user, port };
}

// @promise docs/promise/requirements/guided-setup/OGST-1.md
function planSetup({ mode, server, fleet }) {
  if (mode === 'connect') return { hosts: [] };
  if (mode !== 'install') throw new Error('Unknown setup mode');
  const first = destination(server);
  const second = destination(fleet);
  if (first.id === second.id) {
    if (first.transport !== second.transport || first.user !== second.user || first.host !== second.host ||
        first.port !== second.port) throw new Error('Ambiguous host identity or account');
    return { hosts: [{ ...first, role: 'both' }] };
  }
  if (first.transport === second.transport && first.host === second.host && first.port === second.port) {
    throw new Error('Conflicting host identity');
  }
  return { hosts: [{ ...first, role: 'server' }, { ...second, role: 'fleet' }] };
}

// Only the main process supplies a reviewed plan and operations. Check all
// destinations before mutating any host, even when continuing a previous run.
async function runSetup(plan, ports, signal) {
  const completed = [];
  let uncertain;
  let step = 'inventory';
  const interrupted = () => ({ status: 'incomplete', completed, uncertain, step });
  try {
    const { hosts, version } = plan;
    if (!hosts.length || !/^\d+\.\d+\.\d+$/.test(version)) return { status: 'blocked', reason: 'version' };
    const split = hosts.length === 2;
    if (split && !ports.pair) return { status: 'blocked', reason: 'pairing' };
    const check = await ports.recheck(plan, signal);
    if (!check.ok) return { status: 'blocked', reason: check.reason, id: check.id };
    for (const host of hosts) {
      if (signal?.aborted) return interrupted();
      if (!host.current) {
        step = 'install';
        uncertain = host.id;
        await ports.install(host, version, signal);
        uncertain = undefined;
      }
      completed.push(host.id);
    }
    if (signal?.aborted) return interrupted();
    if (split && !plan.paired) {
      step = 'pair';
      await ports.pair(hosts, signal);
    }
    step = 'verify';
    if (signal?.aborted) return interrupted();
    const health = await ports.verify(plan, signal);
    return health.ok && !signal?.aborted
      ? { status: 'ready', address: health.address, completed } : interrupted();
  } catch {
    return interrupted();
  } finally {
    await ports.close();
  }
}

module.exports = { ...require('./console-address.cjs'), ...require('./access-choice.cjs'), destination, planSetup, runSetup };
