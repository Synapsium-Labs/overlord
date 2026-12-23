'use strict';

const { isIP } = require('node:net');

function domain(value) {
  const name = value?.toLowerCase();
  if (!name || name.length > 253 || !/\.[a-z][a-z0-9-]*$/.test(name) ||
      !name.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)) ||
      /(?:^|\.)(localhost|local|internal|home\.arpa|ts\.net)$/.test(name)) throw new Error('Invalid public hostname');
  return name;
}

// Reject non-unicast, shared, private, loopback, link-local and benchmark networks.
function reservedIPv4(value) {
  const [first, second] = value.split('.').map(Number);
  return [0, 10, 127].includes(first) || first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 198 && [18, 19].includes(second));
}

function normalized(value) {
  return isIP(value) === 6 ? new URL('https://[' + value + ']').hostname.slice(1, -1) : value;
}

// @promise docs/promise/requirements/console-address/OADR-1.md
function planAddress(input) {
  const { mode, address, label, ipv4, ipv6 } = input;
  const allowed = { local: [], private: ['address'], duckdns: ['label', 'ipv4', 'ipv6'], byo: ['name', 'zone', 'ipv4', 'ipv6'] };
  if (!Object.hasOwn(allowed, mode) || Object.keys(input).some(k => k !== 'mode' && !allowed[mode].includes(k))) {
    throw new Error('Unexpected address field');
  }
  if (mode === 'local') return { address: 'http://127.0.0.1:7788' };
  if (mode === 'private') {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.origin !== address.replace(/\/$/, '')) throw new Error('Expected HTTPS origin');
    return { address: url.origin };
  }
  if (mode === 'duckdns' && (!label || label.includes('.'))) throw new Error('Expected DuckDNS label');
  const name = domain(mode === 'duckdns' ? label + '.duckdns.org' : input.name);
  const zone = input.zone ? domain(input.zone) : undefined;
  if (zone && name !== zone && !name.endsWith('.' + zone)) throw new Error('Check zone');
  const host = zone && (name === zone ? '@' : name.slice(0, -zone.length - 1));
  const records = [];
  if (ipv4) {
    if (isIP(ipv4) !== 4 || reservedIPv4(ipv4)) throw new Error('Check public IPv4');
    records.push({ type: 'A', name, host, value: ipv4 });
  }
  if (ipv6) {
    if (isIP(ipv6) !== 6 || !/^[23][\da-f]{3}:/i.test(ipv6)) throw new Error('Check public IPv6');
    records.push({ type: 'AAAA', name, host, value: normalized(ipv6) });
  }
  if (!records.length && mode === 'byo') throw new Error('Confirm a public target');
  return { exposure: mode, address: 'https://' + name, name, records, requiresApproval: true };
}

const remedies = {
  exposure: 'Check the origin and finish the exposure steps on Server.',
  dns: 'Check the dedicated records and allow cached answers to expire. Leave unrelated records intact.',
  route: 'Check the console, proxy and route from this device. Redirects are not followed.',
  certificate: 'Check the certificate chain, expiry and hostname on the HTTPS proxy.',
  authentication: 'Enable sign-in on Server and verify the configured console origin.',
};
function pending(step, status = 'pending') {
  return { step, status, remedy: remedies[step] };
}

async function checkAddress(plan, ports) {
  if (plan.exposure) {
    const state = await ports.exposureStatus().catch(() => null);
    if (!state?.configured || state.address !== plan.address) return pending('exposure');
    const answers = await ports.lookup(plan.name).catch(() => null);
    if (!answers) return pending('dns', 'unavailable');
    const matches = (a, b) => a.type === b.type && normalized(a.value) === normalized(b.value);
    if (answers.some(a => !plan.records.some(r => matches(r, a)))) return pending('dns', 'conflict');
    if (!plan.records.length || plan.records.some(r => !answers.some(a => matches(r, a)))) return pending('dns');
  }
  const result = await ports.probe(plan.address).catch(() => null);
  if (!result?.ok) return pending(['authentication', 'certificate'].includes(result?.step) ? result.step : 'route');
  return { status: 'ready', address: plan.address };
}

module.exports = { planAddress, checkAddress };
