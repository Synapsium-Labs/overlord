// server/test/launch-surface-plugins-off.test.ts
//
// A built-in Claude Code plugin's tool server stays off every surfaced role's start (Overlord wave 393, D-9864). The Overlord's
// last failed start was offered `mcp__easel__chart` from a tool server `easel`, which the built-in plugin
// `cc-plugin-easel@builtin` registers past `--setting-sources project` and `--strict-mcp-config`. The keep-off is three
// things the surfaced row carries: the plugin's id `false` in `enabledPlugins`, its server in `deniedMcpServers`, and the env
// switch `CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS=1`. The surfaced roles are derived from `FLEET_ROLES`, never a hand list, so a
// third surfaced role carries the property or this suite reds. The sandbox check stays the closed backstop: a report naming
// `easel` as a second server, or `mcp__easel__chart` as a tool, still fails. Proof on `easel` itself is owed to the first
// signed-in start: the capture rig's fixture cannot make it appear.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FLEET_ROLES, FLEET_ROLE_NAMES, PLUGINS_OFF, SKIP_PLUGIN_MCP_ENV, type FleetRole } from '../../shared/fleetRoles.js';
import { launchRowOf } from '../src/continuity/launchProfile.js';
import * as sandbox from '../src/continuity/sandboxCheck.js';
import { FIXTURE_OWN_LISTS, heldReport, researcherHeld } from './sim/sandboxSets.js';

// The sandbox check's cases below name the server and tool the Overlord's last failed start was offered; the keep-off cases
// iterate `PLUGINS_OFF` and `SKIP_PLUGIN_MCP_ENV` themselves (wave 394 F7), so a change to either cannot leave them checking an old copy.
const SERVER = 'easel';

const surfaced: FleetRole[] = FLEET_ROLE_NAMES.filter((r) => FLEET_ROLES[r].launchProfile.surface !== null);

interface RowShape {
  env: Record<string, string>;
  surfaceSettings: { enabledPlugins?: Record<string, boolean>; deniedMcpServers?: { serverName: string }[] };
}
const file = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/launch-profiles.json'), 'utf8')) as Record<string, RowShape>;

describe('every surfaced role keeps the built-in plugin\'s tool server off its start (D-9864)', () => {
  it('CONTROL: the surfaced roles found are the overlord and the researcher', () => {
    expect(surfaced).toContain('overlord');
    expect(surfaced).toContain('researcher');
  });

  for (const role of surfaced) {
    // One guard per keep-off, each over the row and the committed file, so removing one alone reds only its own case. Each iterates
    // the exported constant, never a copy of it (wave 394 F7); the literal assertion below pins what the constant holds.
    const keepOffs: { name: string; check: (r: RowShape, where: string) => void }[] = [
      { name: 'the env switch skips plugin tool-server discovery',
        check: (r, where) => { for (const [k, v] of Object.entries(SKIP_PLUGIN_MCP_ENV)) expect(r.env[k], `${role} ${where}: env switch ${k}`).toBe(v); } },
      { name: 'enabledPlugins turns the built-in plugin off',
        check: (r, where) => { for (const id of Object.keys(PLUGINS_OFF)) expect(r.surfaceSettings.enabledPlugins?.[id], `${role} ${where}: plugin ${id} off`).toBe(false); } },
      { name: 'deniedMcpServers denies the plugin\'s tool server',
        check: (r, where) => { for (const serverName of Object.values(PLUGINS_OFF)) expect(r.surfaceSettings.deniedMcpServers, `${role} ${where}: server ${serverName} denied`).toContainEqual({ serverName }); } },
    ];
    for (const k of keepOffs) {
      it(`${role}: ${k.name}, in the row and in the committed ccd/lib/launch-profiles.json`, () => {
        // An empty constant would make each loop above pass over nothing: the literal case below reds then, and so does this one.
        expect(Object.keys(PLUGINS_OFF).length, 'PLUGINS_OFF names a plugin').toBeGreaterThan(0);
        expect(Object.keys(SKIP_PLUGIN_MCP_ENV).length, 'SKIP_PLUGIN_MCP_ENV names a switch').toBeGreaterThan(0);
        k.check(launchRowOf(role) as unknown as RowShape, 'row');
        k.check(file[role]!, 'file');
      });
    }
    it(`${role}: renders the exported table, the one the row's surface names`, () => {
      expect(FLEET_ROLES[role].launchProfile.surface!.pluginsOff).toStrictEqual(PLUGINS_OFF);
    });
  }

  it('the list holds exactly the easel plugin, its server and the one switch (a literal, so an emptied or widened constant reds)', () => {
    expect(PLUGINS_OFF).toStrictEqual({ 'cc-plugin-easel@builtin': 'easel' });
    expect(SKIP_PLUGIN_MCP_ENV).toStrictEqual({ CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS: '1' });
  });

  it('a row with no surface carries none of it', () => {
    for (const role of FLEET_ROLE_NAMES.filter((r) => !surfaced.includes(r))) {
      const r = launchRowOf(role) as unknown as RowShape & Record<string, unknown>;
      expect(r['surfaceSettings'], role).toBeUndefined();
      for (const k of Object.keys(SKIP_PLUGIN_MCP_ENV)) expect(r.env[k], `${role} ${k}`).toBeUndefined();
    }
  });
});

describe('the sandbox check stays closed against the plugin\'s tool server', () => {
  const cases: { role: 'overlord' | 'researcher'; held: typeof heldReport }[] = [
    { role: 'overlord', held: heldReport },
    { role: 'researcher', held: researcherHeld },
  ];
  for (const { role, held } of cases) {
    const e = sandbox.expectedSurfaceOf(role, FIXTURE_OWN_LISTS)!;
    const ws = { kind: 'measured', project: role === 'overlord' ? 'overlord' : ['overlord', 'research'].join('-') } as const;
    const of = (report: ReturnType<typeof held>, p: string) =>
      sandbox.sandboxVerdict(e, report, ws).properties.find((x) => x.property === p);
    it(`${role}: a second tool server easel fails tool-servers, naming it`, () => {
      const v = of(held(e, {}, { toolServers: ['door', SERVER] }), 'tool-servers');
      expect(v?.state).toBe('failed');
      expect(v?.detail).toContain(SERVER);
    });
    it(`${role}: the tool mcp__easel__chart fails tools as not in the profile`, () => {
      const base = held(e);
      const v = of(held(e, {}, { tools: [...base.loaded.tools as string[], 'mcp__easel__chart'] }), 'tools');
      expect(v).toMatchObject({ state: 'failed', detail: 'not in the profile: mcp__easel__chart' });
    });
  }
});
