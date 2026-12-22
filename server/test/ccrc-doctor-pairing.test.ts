// `ccrc doctor` on a fleet box that is not paired yet (host pairing, pair-step; spec 2026-12-21 section 2.1): a fleet
// install writes no agent.env, so until the pairing step runs on the server box this box holds no agent token, and its
// agent refuses every connection. Doctor reads that as not-paired, with the step that pairs it, never as a fault of the
// box and never as a crash. The `fleet` check owns it: on a fleet box it otherwise SKIPs (no server address here).
import { describe, it, expect } from 'vitest';
import { writeFileSync, rmSync, chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { installDoctorHooks, writeUnitFile, removeUnitFile, writeCcrcEnv, runDoctor, healthy, anyVerdictFor } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const TOKEN = ['9c0f', 'fee1'].join('').repeat(8);

/** A fleet-role box as `ccrc install --role fleet` leaves it before its pairing: the role recorded in ccrc.env, the
 *  agent's unit, and no agent.env. */
const unpairedFleet = (prefix: string): string => {
  const home = healthy(prefix);
  writeCcrcEnv(home, 'CCRC_ROLE=fleet\n');
  removeUnitFile(home, 'ccrc.service');
  writeUnitFile(home, 'ccrc-agent.service');
  writeFileSync(join(home, 'fixture-unit-ccrc-agent.service'), 'active\n');
  rmSync(join(home, '.ccrc', 'agent.env'), { force: true });
  return home;
};
const agentEnv = (home: string, text: string, mode = 0o600): void => {
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'agent.env'), text, { mode });
  chmodSync(join(home, '.ccrc', 'agent.env'), mode);
};
const NOT_PAIRED = /^WARN fleet: not-paired — this fleet box holds no agent token yet \(no CCRC_AGENT_TOKEN in .*\/\.ccrc\/agent\.env\), so its agent runs and refuses every connection until the pairing step commits one$/m;
const REMEDY = /^ {2}remedy: on the server box, run ccrc pair connect <this box's SSH destination> --agent-url <this agent's wss:\/\/ address>; ccrc pair status there then reads paired$/m;

describe('ccrc doctor: a fleet box with no pairing yet reads not-paired', () => {
  it('no agent.env: WARN not-paired with the pairing step as its remedy, no FAIL, and doctor still exits 0', () => {
    const r = runDoctor(unpairedFleet('ccrc-doctor-unpaired-absent-'));
    expect(r.stdout, r.stdout).toMatch(NOT_PAIRED);
    expect(r.stdout).toMatch(REMEDY);
    expect(r.stdout.split('\n').filter((l) => l.startsWith('FAIL ')), 'nothing FAILs on an unpaired box').toEqual([]);
    expect(r.code, r.stdout).toBe(0);
  });

  it('an agent.env that holds no token (an address only, or an empty token line) is not-paired too, and its remedy says to move the file aside first, since the step never replaces one', () => {
    for (const text of ['CCRC_SERVER_URL=https://server-a.example.invalid\n', 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=\n']) {
      const home = unpairedFleet('ccrc-doctor-unpaired-empty-');
      agentEnv(home, text);
      const out = runDoctor(home).stdout;
      expect(out, text).toMatch(NOT_PAIRED);
      expect(out, text).toMatch(/^ {2}remedy: the pairing step never replaces a file that stands, so first move .*\/\.ccrc\/agent\.env aside on this box \(it holds no token\), then on the server box, run ccrc pair connect /m);
    }
  });

  it('CONTROL: a committed token is not read as not-paired, keeps the fleet check\'s SKIP, and is never printed', () => {
    const home = unpairedFleet('ccrc-doctor-paired-');
    agentEnv(home, 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + TOKEN + '\nCCRC_PAIR_ID=0123456789abcdef\n');
    const r = runDoctor(home);
    expect(anyVerdictFor(r.stdout, 'fleet') ?? '', r.stdout).toMatch(/^SKIP fleet: this box has no server address/);
    expect(r.stdout + r.stderr).not.toContain(TOKEN);
  });

  it('an agent.env this check cannot read is not read as not-paired: the SKIP stands, claiming nothing about the token', () => {
    const home = unpairedFleet('ccrc-doctor-unpaired-unreadable-');
    agentEnv(home, 'CCRC_AGENT_TOKEN=' + TOKEN + '\n', 0o000);
    const r = runDoctor(home);
    expect(r.stdout).not.toMatch(NOT_PAIRED);
    expect(anyVerdictFor(r.stdout, 'fleet') ?? '', r.stdout).toMatch(/^SKIP fleet: /);
    chmodSync(join(home, '.ccrc', 'agent.env'), 0o600);
  });

  it('a server box is never read as not-paired by this arm, whatever its agent.env', () => {
    const home = healthy('ccrc-doctor-server-not-fleet-');
    const r = runDoctor(home);
    expect(r.stdout).not.toMatch(/not-paired/);
  });
});
