'use strict';

const { planAddress } = require('./console-address.cjs');

const links = {
  devices: 'https://tailscale.com/download',
  serve: 'https://tailscale.com/docs/features/tailscale-serve',
  duckdns: 'https://www.duckdns.org/',
};

// @promise docs/promise/requirements/access-choice/OACH-1.md
function recommendAccess({ server, audience }) {
  if (!['local', 'remote'].includes(server)) throw new Error('Choose a Server location');
  if (audience === 'this-device' && server === 'local') {
    return { choices: ['local'], reason: 'Use loopback on this computer. No provider is needed.' };
  }
  if (audience === 'public') {
    return { choices: ['duckdns', 'byo'], reason: 'Anyone online could reach the sign-in page. Public access requires separate approval.' };
  }
  if (!['this-device', 'devices'].includes(audience)) throw new Error('Choose who needs access');
  const reason = audience === 'this-device' ? 'Loopback points to this computer. Server runs elsewhere, so use a private address.' :
    'Keep the console on your private network. Each device still needs permission to sign in.';
  return { choices: ['tailscale', 'private'], reason };
}

const instructions = {
  tailscale: {
    links: [links.devices, links.serve],
    steps: [
      'On Server and each connecting device, install Tailscale if needed. Sign in and confirm that the network policy permits access.',
      'Before requesting HTTPS, review the machine name. Certificate transparency logs can make the full name public.',
      'On Server, review existing routes. Use Tailscale Serve to reach the console on 127.0.0.1:7788 privately. Keep existing routes intact.',
      'Confirm the HTTPS address matches the configured console origin and sign-in is enabled. If it differs, ask the Server administrator before switching.',
      'Paste the full HTTPS machine address below. Check it here, then open it and sign in separately on each additional device.',
    ],
  },
  duckdns: {
    links: [links.duckdns],
    steps: [
      'Sign in at DuckDNS and register a dedicated name. Confirm it appears in your account. Enter only its label here.',
      'Review the public address and records. Keep the token for the hidden prompt in the Server terminal.',
    ],
  },
};

function guideAccess(input) {
  const { server, audience, choice, address, label, ipv4, ipv6, name, zone } = input;
  if ('token' in input || !recommendAccess({ server, audience }).choices.includes(choice)) {
    throw new Error('Choose a compatible access method');
  }
  const route = choice === 'tailscale' || choice === 'private' ? { mode: 'private', address } :
    choice === 'duckdns' ? { mode: choice, label, ipv4, ipv6 } :
      choice === 'byo' ? { mode: choice, name, zone, ipv4, ipv6 } : { mode: 'local' };
  const plan = planAddress(route);
  const resume = { server, audience, choice };
  if (route.mode === 'private') resume.address = plan.address;
  return { ...instructions[choice], resume, plan };
}

function accessOptions() {
  const options = {};
  for (const server of ['local', 'remote']) {
    options[server] = Object.fromEntries(['this-device', 'devices', 'public'].map(audience =>
      [audience, recommendAccess({ server, audience })]));
  }
  return { options, instructions };
}

module.exports = { recommendAccess, guideAccess, accessOptions, links };
