// D-9717: doctor compares the bridge's request markers across Codex lanes. Each marker is an existence-only file an
// operator touches by hand and no ccrc code writes, so one lane can silently run without what another has (measured
// 2026-12-14: a lane had lacked the all-turns reasoning and Fast-mode markers for a month). These cases run the real
// doctor over two healthy lanes in a fixture HOME and plant markers by hand, as an operator would.
import { expect } from 'vitest';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { itLinux } from './platformFixtures.js';
import { installDoctorHooks, REPO, CCRC_SRC, describeCodex, runDoctor, healthyCodexBox, lineFor, noRunnerBugLine } from './ccrc-doctorFixture.js';
import { remedyAfter } from './ccrc-doctor-codexFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

/** `CODEX_REQUEST_MARKERS` as ccd/ccrc spells it. */
const ccrcMarkers = (): string[] => {
  const m = /^CODEX_REQUEST_MARKERS="([^"]*)"$/m.exec(readFileSync(CCRC_SRC, 'utf8'));
  if (m === null) throw new Error('ccd/ccrc has no CODEX_REQUEST_MARKERS="…" line at column 0');
  return m[1]!.split(' ');
};

/** The bridge's `MARKERS` tuple, resolved through its named constants. */
const bridgeMarkers = (): string[] => {
  const src = readFileSync(join(REPO, 'ccd', 'codexbridge', 'backend.py'), 'utf8');
  const tuple = /^MARKERS = \(([^)]*)\)/m.exec(src);
  if (tuple === null) throw new Error('ccd/codexbridge/backend.py has no MARKERS = (…) line');
  return tuple[1]!.split(',').map((n) => n.trim()).filter(Boolean).map((name) => {
    const v = new RegExp(`^${name} = "([^"]+)"`, 'm').exec(src);
    if (v === null) throw new Error(`backend.py names ${name} in MARKERS but defines no string for it`);
    return v[1]!;
  });
};

const laneDir = (home: string, id: string): string => join(home, '.ccrc', 'codex', id);
const touch = (home: string, id: string, m: string): void => writeFileSync(join(laneDir(home, id), m), '');
const DRIFT = (m: string, have: string, lack: string): string =>
  `WARN codex: the Codex lanes' request markers differ: ${m} is set on ${have} and not on ${lack}, so the same model is asked differently on each — a lane-wide setting drifted, not a fact about one session`;

describeCodex('ccrc doctor: the Codex lanes\' request markers are compared (D-9717)', () => {
  itLinux('ccrc names exactly the bridge\'s MARKERS, in its order', () => {
    expect(ccrcMarkers()).toEqual(bridgeMarkers());
  });

  itLinux('two lanes with the same markers: no drift line, and the codex verdict passes', async () => {
    const home = await healthyCodexBox('ccrc-doctor-codex-markers-same-', ['codex-a', 'codex-b']);
    for (const id of ['codex-a', 'codex-b']) touch(home, id, 'bridge-reasoning-all-turns');
    const r = runDoctor(home);
    expect(r.stdout).not.toMatch(/request markers differ/);
    expect(lineFor(r.stdout, 'codex') ?? '', r.stdout).toMatch(/^PASS codex: 2 Codex lane\(s\)/);
    noRunnerBugLine(r.stdout, 'codex');
  });

  itLinux('a marker on one lane only WARNs, naming the marker and both sides, with a hand remedy', async () => {
    const home = await healthyCodexBox('ccrc-doctor-codex-markers-drift-', ['codex-a', 'codex-b']);
    touch(home, 'codex-b', 'bridge-reasoning-all-turns');
    touch(home, 'codex-b', 'bridge-service-tier-fast');
    const r = runDoctor(home);
    expect(r.stdout).toContain(DRIFT('bridge-reasoning-all-turns', 'codex-b', 'codex-a'));
    expect(r.stdout).toContain(DRIFT('bridge-service-tier-fast', 'codex-b', 'codex-a'));
    expect(r.stdout).not.toMatch(/bridge-verbosity is set on/);
    expect(remedyAfter(r.stdout, /bridge-reasoning-all-turns is set on codex-b/))
      .toMatch(/touch .*\/\.ccrc\/codex\/<lane>\/bridge-reasoning-all-turns for each of codex-a; .*No ccrc code writes these markers/);
    noRunnerBugLine(r.stdout, 'codex');
  });

  itLinux('a lane directory that cannot be listed is unmeasured, never read as lacking a marker', async () => {
    const home = await healthyCodexBox('ccrc-doctor-codex-markers-unread-', ['codex-a', 'codex-b']);
    touch(home, 'codex-b', 'bridge-reasoning-all-turns');
    chmodSync(laneDir(home, 'codex-a'), 0o000);
    try {
      const r = runDoctor(home);
      expect(r.stdout).toMatch(/request markers could not be compared across the Codex lanes: the lane directory of codex-a cannot be listed/);
      expect(r.stdout).not.toMatch(/request markers differ/);
    } finally {
      chmodSync(laneDir(home, 'codex-a'), 0o700);
    }
  });
});
