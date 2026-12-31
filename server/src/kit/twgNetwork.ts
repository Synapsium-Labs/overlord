// Context C12 (Kit), L3: whether this server reaches the hosts a staging pass used (Kit wave 23 PR B, slice 4; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.5). The test box and the server are two boxes with two networks, so a
// pass there does not say that a session's call gets out from here. It opens a TLS connection to each fixed host the pass names and sends
// nothing on it. The operator's own site is not tried: the report does not hold its name.
//
// THE RECORD IS ONE PASS'S. It carries the moment of the pass it was made for, so an earlier pass's answer never stands for a later one.
import { connect as tlsConnect } from 'node:tls';
import { TWG_STAGING_HOSTS } from '../../../shared/twgStaging.js';
import { readTwgJudged } from './twgStagingJudge.js';
import type { TwgNetworkFact } from './twgArm.js';
import type { TwgRecords } from './twgRecords.js';

/** The longest one connection may take. CHOSEN, not measured. */
const CONNECT_MS = 10_000;

/** Whether a TLS connection to `host` opens, its certificate checked. It never throws. */
export function twgTlsConnect(host: string): Promise<boolean> {
  return new Promise((done) => {
    const socket = tlsConnect({ host, port: 443, servername: host });
    const over = (ok: boolean): void => { clearTimeout(late); socket.destroy(); done(ok); };
    const late = setTimeout(() => over(false), CONNECT_MS);
    socket.once('secureConnect', () => over(true));
    // Kept after the answer too: a destroyed socket may still say that it failed.
    socket.on('error', () => over(false));
  });
}

export interface TwgNetworkRecord { v: 1; pass: number; at: number; hosts: { host: string; answered: boolean }[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** The moment of the pass a `staging` record holds: its name here. */
const passOf = (staging: unknown): number | null => (isObj(staging) && staging['verdict'] === 'passed' && typeof staging['at'] === 'number' ? staging['at'] : null);

/** What the record says for the pass that stands. No record, one of another pass and one of another shape are all not measured. */
export function twgNetworkOf(record: unknown, staging: unknown): TwgNetworkFact {
  const pass = passOf(staging);
  if (pass === null || !isObj(record) || record['v'] !== 1 || record['pass'] !== pass || !Array.isArray(record['hosts'])) return { kind: 'unmeasured' };
  const hosts = record['hosts'] as unknown[];
  if (!hosts.every((h): h is { host: string; answered: boolean } => isObj(h) && typeof h['host'] === 'string' && typeof h['answered'] === 'boolean')) return { kind: 'unmeasured' };
  const silent = hosts.filter((h) => !h.answered).map((h) => h.host);
  return silent.length === 0 ? { kind: 'answered' } : { kind: 'unreachable', hosts: silent };
}

/** Tries each fixed host the standing pass names and keeps the answer. No pass: nothing is tried. An older pass that kept no report names
 *  none, so every fixed host is tried for it. */
export async function checkTwgNetwork(d: { records: TwgRecords; connect: (host: string) => Promise<boolean>; now: () => number }): Promise<void> {
  const read = d.records.read('staging');
  const staging = read.kind === 'read' ? read.value : undefined;
  const pass = passOf(staging);
  if (pass === null) return;
  const named = readTwgJudged(staging)?.report.trace.hosts ?? TWG_STAGING_HOSTS;
  const hosts = await Promise.all(TWG_STAGING_HOSTS.filter((h) => named.includes(h)).map(async (host) => ({ host, answered: await d.connect(host).catch(() => false) })));
  const record: TwgNetworkRecord = { v: 1, pass, at: d.now(), hosts };
  d.records.write('network', record);
}
