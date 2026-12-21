// `compactThresholdFor`'s oracle and mutant set (Overlord W1a launch profiles, Task 4: w1a-launch-profiles.md). Its cases
// are written ONCE here, as suite cases over a module: `continuity-launch-profile.test.ts` runs them against the real
// module, and `mutation-floors.test.ts` runs them against each textual mutant (D-8217's every-run floors).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { FLEET_ROLES, FLEET_ROLE_NAMES } from '../../../shared/fleetRoles.js';
import type { FleetRole, LaunchProfile } from '../../../shared/fleetRoles.js';
import type { RoleReading } from '../../src/roleOf.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type LaunchProfileModule = typeof import('../../src/continuity/launchProfile.js');
/** The launch row's composer, in `shared/` since own lists W1a; `launchProfile.ts` re-exports both members. */
export type LaunchRowModule = Pick<typeof import('../../../shared/launchRow.js'), 'launchRowOf' | 'launchRowTextOf'>;
export type ProfileForModule = typeof import('../../src/continuity/profileFor.js');

/** The C39 profile, +10 points above the cap: the Overlord's. Since coordinator unattended work C1-1 the coordinator steps -10
 *  (compaction first, spec §9.1), so the oracle's +10 cases read the Overlord's profile, and the coordinator has its own set. */
const OVERLORD = FLEET_ROLES.overlord.launchProfile;
const COORDINATOR = FLEET_ROLES.coordinator.launchProfile;
/** A profile with a large step above the cap, to reach the 95% ceiling (at 850,000 tokens the ceiling still fires in time). */
const STEEP: LaunchProfile = { ...OVERLORD, compaction: { settings: { idleCompaction: false }, aboveHardCapPts: 66 } };
/** The windows where Claude Code, with the variable clamped to its range, still fires at or after the compact point:
 *  85,000 to 6,900,000 tokens, written out (review 2024 F4) so this oracle does not read the code it judges. */
const BAND_MIN = 85_000;
const BAND_MAX = 6_900_000;
/** The coordinator's band at -10 (C1-1, measured through the real function on this branch): a point is written from 56,667 to
 *  1,315,789 tokens, with no gap. Below it the variable's 100,000-token floor would fire Claude Code before the point; above it
 *  the percent falls under ccd's 10 percent floor. Written out, as the +10 band is. */
const COORD_BAND_MIN = 56_667;
const COORD_BAND_MAX = 1_315_789;
/** Inside the coordinator's band Claude Code fires at or below the hard cap, except here, where the variable's 100,000-token
 *  floor lifts it above the cap (with `BUFFER_MEASURED_MAX`; the hard cap then renews first, as C39 does today). */
const COORD_ABOVE_CAP_MIN = 67_001;
const COORD_ABOVE_CAP_MAX = 132_999;
/** Windows inside the coordinator's band, its edges and odd ones included. */
const COORD_WINDOWS = [56_667, 67_000, 67_001, 84_999, 85_000, 100_000, 132_999, 133_000, 200_000, 333_333, 400_000, 750_000,
  1_000_000, 1_250_000, 1_315_789];
/** Windows outside it: each answers null for the coordinator. */
const COORD_OUTSIDE = [1_000, 50_000, 56_666, 1_315_790, 2_000_000, 6_900_000, 12_000_000];
/** Windows inside the band, odd ones included. */
const WINDOWS = [85_000, 100_000, 150_000, 199_999, 200_000, 333_333, 400_000, 500_000, 500_001, 520_833, 520_834,
  750_000, 1_000_000, 2_000_000, 6_900_000];
/** Windows outside it: each answers null. */
const OUTSIDE = [1_000, 50_000, 84_999, 6_900_001, 10_000_000, 12_000_000];
/** The hard cap, written out (Table 3.3.11b) so this oracle does not read the code it judges. */
const cap = (w: number): number => Math.min(250_000, w / 2);
/** How far below `CLAUDE_CODE_AUTO_COMPACT_WINDOW` Claude Code fires its auto-compaction, at most: measured between 33,000
 *  and 33,500 tokens on 2.1.325 in the W0 rig, with the variable at 120,000 and at 200,000 (review 1945 F2; the departure
 *  `compact-window-carries-the-buffer`). Written out, so this oracle does not read the code's constant. */
const BUFFER_MEASURED_MAX = 33_500;
/** Where Claude Code fires on a window `w` with the variable at `v`: the variable never widens the model's own window. */
const firesAt = (v: number, w: number): number => Math.min(v, w) - BUFFER_MEASURED_MAX;

export function compactThresholdCases(m: LaunchProfileModule): Record<string, SuiteCase> {
  return {
    "the plan's examples, plus Claude Code's 34,000-token buffer: 1M is 35%, 384,000; 200k is 60%, 154,000; 400k is 60%, 274,000": () => {
      expect(m.compactThresholdFor(OVERLORD, 1_000_000)).toStrictEqual({ pct: 35, windowTokens: 384_000 });
      expect(m.compactThresholdFor(OVERLORD, 200_000)).toStrictEqual({ pct: 60, windowTokens: 154_000 });
      expect(m.compactThresholdFor(OVERLORD, 400_000)).toStrictEqual({ pct: 60, windowTokens: 274_000 });
    },
    'a role with no compaction column, an unmeasured window, or a window outside 85,000 to 6,900,000 answers null': () => {
      for (const r of FLEET_ROLE_NAMES.filter((x) => FLEET_ROLES[x].launchProfile.compaction === null)) {
        expect(m.compactThresholdFor(FLEET_ROLES[r].launchProfile, 1_000_000), r).toBeNull();
      }
      for (const w of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(m.compactThresholdFor(OVERLORD, w), String(w)).toBeNull();
      for (const w of OUTSIDE) expect(m.compactThresholdFor(OVERLORD, w), String(w)).toBeNull();
    },
    'the percent rounds up from the cap, then adds the points, never above 95': () => {
      for (const w of WINDOWS) {
        const t = m.compactThresholdFor(OVERLORD, w)!;
        expect(t.pct, String(w)).toBe(Math.min(95, Math.ceil((100 * cap(w)) / w) + 10));
        const steep = m.compactThresholdFor(STEEP, w);
        if (steep !== null) expect(steep.pct, String(w)).toBeLessThanOrEqual(95);
      }
      expect(m.compactThresholdFor(STEEP, 850_000)).toStrictEqual({ pct: 95, windowTokens: 841_500 });
      expect(m.compactThresholdFor(OVERLORD, 333_333)!.pct).toBe(60);
      expect(m.compactThresholdFor(OVERLORD, 750_000)!.pct).toBe(44);
    },
    'the token window is the percent of the window rounded up, plus 34,000, clamped to 100,000 to 1,000,000': () => {
      for (const w of WINDOWS) {
        const t = m.compactThresholdFor(OVERLORD, w)!;
        expect(t.windowTokens, String(w)).toBe(Math.min(1_000_000, Math.max(100_000, Math.ceil((t.pct * w) / 100) + 34_000)));
      }
      expect(m.compactThresholdFor(OVERLORD, 100_000)!.windowTokens).toBe(100_000);
      expect(m.compactThresholdFor(OVERLORD, 85_000)!.windowTokens).toBe(100_000);
      expect(m.compactThresholdFor(OVERLORD, 6_900_000)!.windowTokens).toBe(1_000_000);
      expect(m.compactThresholdFor(OVERLORD, 333_333)!.windowTokens).toBe(234_000);
      expect(m.compactThresholdFor(OVERLORD, 750_000)!.windowTokens).toBe(364_000);
    },
    'from 1,000 to 12,000,000 tokens: monotonic in percent, and Claude Code fires above the hard cap and at or after the compact point, or no point is written (C39, reviews 1945 F2 and 2024 F4)': () => {
      let prev = Number.POSITIVE_INFINITY;
      for (let w = 1_000; w <= 12_000_000; w += 7_919) {
        const t = m.compactThresholdFor(OVERLORD, w);
        const inBand = w >= BAND_MIN && w <= BAND_MAX;
        expect(t === null, `${w} answers null exactly outside the band`).toBe(!inBand);
        if (t === null) continue;
        expect(t.pct, String(w)).toBeLessThanOrEqual(prev);
        prev = t.pct;
        expect(t.windowTokens, String(w)).toBeGreaterThanOrEqual(100_000);
        expect(t.windowTokens, String(w)).toBeLessThanOrEqual(1_000_000);
        expect(firesAt(t.windowTokens, w), String(w)).toBeGreaterThan(cap(w));
        expect(firesAt(t.windowTokens, w), String(w)).toBeGreaterThanOrEqual(Math.ceil((t.pct * w) / 100));
      }
      // The 200k window review 1945 named: the plan's 120,000 fired near 87,000, under the 100,000 hard cap.
      expect(firesAt(m.compactThresholdFor(OVERLORD, 200_000)!.windowTokens, 200_000)).toBeGreaterThan(100_000);
    },
    // ── The coordinator at -10 (coordinator unattended work C1-1, spec §9.1): compaction first, below its hard cap ──────────────
    "the coordinator's examples: 85,000 and 84,999 give 40% and 100,000; 200k 40%, 114,000; 333,333 40%, 167,334; 400k 40%, 194,000; 750k 24%, 214,000; 1M 15%, 184,000; 1.25M 10%, 159,000; 1,315,789 10%, 165,579": () => {
      const want: [number, number, number][] = [[84_999, 40, 100_000], [85_000, 40, 100_000], [100_000, 40, 100_000], [200_000, 40, 114_000],
        [333_333, 40, 167_334], [400_000, 40, 194_000], [750_000, 24, 214_000], [1_000_000, 15, 184_000], [1_250_000, 10, 159_000],
        [1_315_789, 10, 165_579]];
      for (const [w, pct, windowTokens] of want) expect(m.compactThresholdFor(COORDINATOR, w), String(w)).toStrictEqual({ pct, windowTokens });
    },
    "the coordinator's band: a point from 56,667 to 1,315,789 tokens, null outside it (under 10% at the far end: 1,315,790, 2M and 6.9M)": () => {
      for (const w of COORD_OUTSIDE) expect(m.compactThresholdFor(COORDINATOR, w), String(w)).toBeNull();
      for (const w of COORD_WINDOWS) {
        const t = m.compactThresholdFor(COORDINATOR, w)!;
        expect(t, String(w)).not.toBeNull();
        expect(t.pct, String(w)).toBe(Math.ceil((100 * cap(w)) / w) - 10);
        expect(t.pct, String(w)).toBeGreaterThanOrEqual(10);
        expect(t.windowTokens, String(w)).toBe(Math.min(1_000_000, Math.max(100_000, Math.ceil((t.pct * w) / 100) + 34_000)));
      }
    },
    "from 1,000 to 12,000,000 tokens, the coordinator: monotonic in percent, a point exactly inside its band, Claude Code firing at or after the point everywhere and at or below the hard cap but for 67,001 to 132,999 (C39 inverted on purpose, spec §9.1)": () => {
      let prev = Number.POSITIVE_INFINITY;
      const sweep: number[] = [];
      for (let w = 1_000; w <= 12_000_000; w += 7_919) sweep.push(w);
      for (const w of [...sweep, ...COORD_WINDOWS, ...COORD_OUTSIDE].sort((a, b) => a - b)) {
        const t = m.compactThresholdFor(COORDINATOR, w);
        const inBand = w >= COORD_BAND_MIN && w <= COORD_BAND_MAX;
        expect(t === null, `${w} answers null exactly outside the coordinator's band`).toBe(!inBand);
        if (t === null) continue;
        expect(t.pct, String(w)).toBeLessThanOrEqual(prev);
        prev = t.pct;
        expect(firesAt(t.windowTokens, w), String(w)).toBeGreaterThanOrEqual(Math.ceil((t.pct * w) / 100));
        const aboveCap = w >= COORD_ABOVE_CAP_MIN && w <= COORD_ABOVE_CAP_MAX;
        if (aboveCap) expect(firesAt(t.windowTokens, w), String(w)).toBeGreaterThan(cap(w));
        else expect(firesAt(t.windowTokens, w), String(w)).toBeLessThanOrEqual(cap(w));
      }
    },
  };
}

/** `compactThresholdFor`'s mutants (the plan's four, two more on the clamp, two on Claude Code's buffer: review 1945 F2, and
 *  two on the band: review 2024 F4). */
const COMPACT_THRESHOLD_SET: MutantSet<LaunchProfileModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/launchProfile.ts'),
  mutants: [
    { id: 'T1', old: 'Math.ceil((100 * hardCapTokens(windowTokens)) / windowTokens)', new: 'Math.floor((100 * hardCapTokens(windowTokens)) / windowTokens)' },
    { id: 'T2', old: 'const pct = Math.min(COMPACT_PCT_MAX,\n    Math.ceil(', new: 'const pct = Math.min(Infinity,\n    Math.ceil(' },
    { id: 'T3', old: ' || windowTokens <= 0) return null;', new: ') return null;' },
    { id: 'T4', old: '/ windowTokens) + profile.compaction.aboveHardCapPts);', new: '/ windowTokens) + 2 * profile.compaction.aboveHardCapPts);' },
    { id: 'T5', old: 'Math.min(COMPACT_WINDOW_MAX_TOKENS, Math.max(COMPACT_WINDOW_MIN_TOKENS, point + AUTO_COMPACT_BUFFER_TOKENS))', new: 'Math.max(COMPACT_WINDOW_MIN_TOKENS, point + AUTO_COMPACT_BUFFER_TOKENS)' },
    { id: 'T6', old: 'Math.min(COMPACT_WINDOW_MAX_TOKENS, Math.max(COMPACT_WINDOW_MIN_TOKENS, point + AUTO_COMPACT_BUFFER_TOKENS))', new: 'Math.min(COMPACT_WINDOW_MAX_TOKENS, point + AUTO_COMPACT_BUFFER_TOKENS)' },
    { id: 'T7', old: 'const point = Math.ceil((pct * windowTokens) / 100);', new: 'const point = Math.floor((pct * windowTokens) / 100);' },
    { id: 'T9', old: 'point + AUTO_COMPACT_BUFFER_TOKENS));', new: 'point));' },
    { id: 'T10', old: 'export const AUTO_COMPACT_BUFFER_TOKENS = 34_000;', new: 'export const AUTO_COMPACT_BUFFER_TOKENS = 33_000;' },
    { id: 'T8', old: 'if (profile.compaction === null ||', new: 'if (' },
    { id: 'T11', old: 'if (Math.min(tokens, windowTokens) - AUTO_COMPACT_BUFFER_TOKENS < point) return null;', new: '' },
    { id: 'T12', old: 'if (Math.min(tokens, windowTokens) - AUTO_COMPACT_BUFFER_TOKENS < point)', new: 'if (tokens - AUTO_COMPACT_BUFFER_TOKENS < point)' },
    // C1-1's floor (spec §9.1): dropped, 1,315,790 tokens answers a 9 percent point ccd refuses; moved by one, 1,315,789 loses
    // its 10 percent point.
    { id: 'T13 floor dropped', old: '  if (pct < COMPACT_PCT_MIN) return null;\n', new: '' },
    { id: 'T14 floor moved by one', old: 'if (pct < COMPACT_PCT_MIN) return null;', new: 'if (pct <= COMPACT_PCT_MIN) return null;' },
  ],
  suite: compactThresholdCases,
};

/** The ten role readings `roleOf` can answer: each role, and the two undecided pairs. */
const READINGS: readonly RoleReading[] = [
  ...FLEET_ROLE_NAMES.map((role): RoleReading => ({ kind: 'role', role })),
  { kind: 'undecided', between: 'worker-or-reviewer' },
  { kind: 'undecided', between: 'coordinator-or-plain' },
];
/** The member each undecided reading takes, written out (C49: the member that does less). */
const LESS: Readonly<Record<string, FleetRole>> = { 'worker-or-reviewer': 'worker', 'coordinator-or-plain': 'plain' };
/** The roles whose profile has compaction, written out (Task 1's rows). */
const LONG_LIVED: readonly FleetRole[] = ['overlord', 'coordinator'];
/** The roles whose profile has a surface, so whose route carries `profiledigest`, written out (W1 sandbox; W2r PR 2). */
const SURFACED_ROLES: readonly FleetRole[] = ['overlord', 'researcher'];
/** The compaction fields each window answers for each long-lived role, written out from the threshold cases above: the
 *  Overlord's +10 and the coordinator's -10 (C1-1), one map per role. */
type CompactAt = ReadonlyMap<number | null, { compact: number; compactwindow: number } | null>;
const COMPACT_AT: Readonly<Record<'overlord' | 'coordinator', CompactAt>> = {
  overlord: new Map([[null, null], [200_000, { compact: 60, compactwindow: 154_000 }], [1_000_000, { compact: 35, compactwindow: 384_000 }]]),
  coordinator: new Map([[null, null], [200_000, { compact: 40, compactwindow: 114_000 }], [1_000_000, { compact: 15, compactwindow: 184_000 }]]),
};
/** The windows the readings case asks, the same for every role. */
const COMPACT_WINDOWS: readonly (number | null)[] = [null, 200_000, 1_000_000];

/** ccd's copy of the role table (W1 sandbox Task 2): the committed file, read as text. */
const LAUNCH_PROFILES_FILE = path.join(ROOT, 'ccd/lib/launch-profiles.json');
/** What real `jq -cS` prints for one role's committed row, its trailing newline included: the bytes ccd hashes. */
export function jqRowBytes(role: string): string {
  const r = spawnSync('jq', ['-cS', `.["${role}"]`, LAUNCH_PROFILES_FILE], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`jq failed: ${r.stderr}`);
  return r.stdout;
}
/** The sha256 ccd computes over a role's committed row (Review Focus 4): an oracle that never calls the code it judges. */
export const committedDigest = (role: string): string => createHash('sha256').update(jqRowBytes(role), 'utf8').digest('hex');

/** `launchRowOf`'s cases (W1 sandbox Task 2): the projection is the committed file's row, for every role, and its hashed text
 *  is real `jq -cS`'s; a surfaced row carries each part of the surface. Since own lists W1a they run on `shared/launchRow.ts`;
 *  `continuity-launch-profile.test.ts` holds the server file's re-export to the same bindings by identity (review 6046 F3), and
 *  `launchDigestOf`, which stays on the server, to `committedDigest`. */
export function launchRowCases(m: LaunchRowModule): Record<string, SuiteCase> {
  return {
    'launchRowOf is the committed file row, for every role, and launchRowTextOf is what jq -cS prints for it (Review Focus 4)': () => {
      const file = JSON.parse(fs.readFileSync(LAUNCH_PROFILES_FILE, 'utf8')) as Record<string, unknown>;
      for (const role of FLEET_ROLE_NAMES) {
        expect(m.launchRowOf(role), role).toStrictEqual(file[role]);
        expect(`${JSON.stringify(m.launchRowOf(role))}\n`, role).toBe(jqRowBytes(role));
        expect(m.launchRowTextOf(role), role).toBe(jqRowBytes(role));
        expect(createHash('sha256').update(m.launchRowTextOf(role), 'utf8').digest('hex'), role).toBe(committedDigest(role));
      }
    },
    'the overlord row carries every flag, every deny word, ccrc hook on every event and remote control off': () => {
      const row = m.launchRowOf('overlord') as { flags: string[]; remoteControl: string;
        surfaceSettings: { permissions: { deny: string[] }; hooks: Record<string, Array<{ matcher?: string }>> } };
      expect(row.flags.slice(0, 5)).toStrictEqual(['--setting-sources', 'project', '--tools', 'Agent,Skill', '--strict-mcp-config']);
      expect(row.flags[5]).toBe('--agents');
      expect(JSON.parse(row.flags[6] as string)).toStrictEqual({ 'overlord-reader': {
        description: FLEET_ROLES.overlord.launchProfile.surface!.readerTypes['overlord-reader']!.description,
        model: 'sonnet', prompt: FLEET_ROLES.overlord.launchProfile.surface!.readerTypes['overlord-reader']!.prompt,
        tools: ['mcp__door__read'] } });
      expect(row.surfaceSettings.permissions.deny).toStrictEqual(['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch',
        'SendMessage', 'ListAgents', 'Workflow', 'CronCreate', 'CronList', 'CronDelete', 'EndConversation']);
      expect(Object.keys(row.surfaceSettings.hooks).sort()).toStrictEqual(['PermissionRequest', 'PostCompact', 'PostModelSwitch',
        'PostToolUse', 'PreCompact', 'PreModelSwitch', 'PreToolUse', 'SessionEnd', 'SessionStart', 'Stop', 'StopFailure',
        'SubagentStart', 'SubagentStop', 'UserPromptSubmit']);
      expect(row.surfaceSettings.hooks.PreToolUse?.[0]?.matcher).toBe('*');
      expect(row.remoteControl).toBe('off');
    },
    'the researcher row (W2r PR 2, C89): no --agents flag, the web search tool alone, every deny word, ccrc hook and remote control off': () => {
      const row = m.launchRowOf('researcher') as { flags: string[]; remoteControl: string; memory: string; stagedSkills: unknown;
        surfaceSettings: { permissions: { deny: string[] }; hooks: Record<string, unknown> } };
      expect(row.flags).toStrictEqual(['--setting-sources', 'project', '--tools', 'WebSearch', '--strict-mcp-config']);
      expect(row.surfaceSettings.permissions.deny).toStrictEqual([...FLEET_ROLES.researcher.launchProfile.surface!.deny]);
      expect(row.surfaceSettings.permissions.deny).toContain('WebFetch');
      expect(Object.keys(row.surfaceSettings.hooks).sort()).toStrictEqual(Object.keys((m.launchRowOf('overlord') as typeof row).surfaceSettings.hooks).sort());
      expect(row.memory).toBe('lib/researcher-constitution.md');
      expect(row.stagedSkills).toStrictEqual({});
      expect(row.remoteControl).toBe('off');
    },
    'a row with no surface keeps the five keys W1a ships, and longLived (Overlord W1 ccd arms, Task 4)': () => {
      for (const role of FLEET_ROLE_NAMES.filter((r) => r !== 'overlord' && r !== 'researcher')) {
        expect(Object.keys(m.launchRowOf(role)), role).toStrictEqual(['autoMemory', 'compactText', 'compactionSettings', 'env', 'longLived', 'settings']);
      }
    },
    'every row carries the longLived column of FLEET_ROLES, a boolean, which ccd reads (slug long-lived-is-projected)': () => {
      for (const role of FLEET_ROLE_NAMES) expect(m.launchRowOf(role)['longLived'], role).toBe(FLEET_ROLES[role].longLived);
    },
  };
}

/** `launchRowOf`'s mutants (W1 sandbox Task 2): drop a flag, a deny word, the hook's matcher, and `remoteControl`. Since own
 *  lists W1a they run on `shared/launchRow.ts`, where the composer moved; the floor keeps its key,
 *  `server/src/continuity/launchProfile.ts#launchRowOf`, because the ratchet reads a renamed key as a fallen floor. R5 and R6
 *  are the move's own: the hashed text loses its newline, and the compaction text read inline is another column. */
const LAUNCH_ROW_SET: MutantSet<LaunchRowModule> = {
  modulePath: path.join(ROOT, 'shared/launchRow.ts'),
  mutants: [
    { id: 'R1', old: "'--strict-mcp-config',\n      ...(Object", new: "\n      ...(Object" },
    // W2r PR 2: a surface with no reader types renders no `--agents` flag, never `--agents {}`.
    { id: 'RA-ROLE-6 --agents {} rendered', old: "Object.keys(s.readerTypes).length > 0 ? ['--agents'", new: "true ? ['--agents'" },
    // W2r PR 2 (Task 14's rig run): such a surface names its tool server itself, which the hook's surface arm reads.
    { id: 'RA-ROLE-5 the tool server not named', old: '{ toolServer: s.toolServer }', new: '{}' },
    { id: 'R2', old: 'surfaceSettings: { permissions: { deny: s.deny }', new: 'surfaceSettings: { permissions: { deny: s.deny.slice(1) }' },
    { id: 'R3', old: "ev === 'PreToolUse' ? { matcher: '*', hooks: [hook] } : { hooks: [hook] }", new: '{ hooks: [hook] }' },
    { id: 'R4', old: "    remoteControl: 'off',\n", new: '' },
    { id: 'R5', old: 'return `${JSON.stringify(launchRowOf(role))}\\n`;', new: 'return JSON.stringify(launchRowOf(role));' },
    { id: 'R6', old: 'compactText: FLEET_ROLES[role].compactInstructions,', new: "compactText: FLEET_ROLES.plain.compactInstructions," },
  ],
  suite: launchRowCases,
};

export function profileForCases(m: ProfileForModule): Record<string, SuiteCase> {
  return {
    'exhaustive: ten readings x two memory choices x three windows x continuity live or not (Task 5)': () => {
      for (const reading of READINGS) {
        const role = reading.kind === 'role' ? reading.role : LESS[reading.between]!;
        for (const mem of ['on', 'off'] as const) {
          for (const w of COMPACT_WINDOWS) {
            for (const continuityLive of [false, true]) {
              const label = `${JSON.stringify(reading)} ${mem} ${w} ${continuityLive}`;
              const at = role === 'overlord' || role === 'coordinator' ? COMPACT_AT[role].get(w) ?? null : null;
              const compact = continuityLive && LONG_LIVED.includes(role) ? at : null;
              expect(m.profileFor(reading, mem, w, continuityLive), label).toStrictEqual({
                profile: role, automem: role === 'plain' ? mem : 'off',
                compact: compact === null ? null : compact.compact, compactwindow: compact === null ? null : compact.compactwindow,
                ...(SURFACED_ROLES.includes(role) ? { profiledigest: committedDigest(role) } : {}),
              });
            }
          }
        }
      }
    },
    'with continuity in shadow, no role gets a compaction field, whatever its window (compaction-follows-continuity)': () => {
      for (const reading of READINGS) {
        for (const w of [100_000, 200_000, 1_000_000]) {
          const r = m.profileFor(reading, 'on', w, false);
          expect([r.compact, r.compactwindow], JSON.stringify(reading)).toStrictEqual([null, null]);
        }
      }
    },
    'an undecided reading takes the member that does less: worker, and plain (C49)': () => {
      expect(m.profileFor({ kind: 'undecided', between: 'coordinator-or-plain' }, 'on', 1_000_000, true))
        .toStrictEqual({ profile: 'plain', automem: 'on', compact: null, compactwindow: null });
      expect(m.profileFor({ kind: 'undecided', between: 'worker-or-reviewer' }, 'on', 1_000_000, true))
        .toStrictEqual({ profile: 'worker', automem: 'off', compact: null, compactwindow: null });
    },
    'profiledigest stands for a surfaced role alone, and is the digest of its committed row (W1 sandbox, Task 2; W2r PR 2)': () => {
      for (const role of SURFACED_ROLES) {
        expect(m.profileFor({ kind: 'role', role }, 'off', null, false).profiledigest, role).toBe(committedDigest(role));
      }
      for (const role of FLEET_ROLE_NAMES.filter((x) => !SURFACED_ROLES.includes(x))) {
        expect(Object.hasOwn(m.profileFor({ kind: 'role', role }, 'off', null, false), 'profiledigest'), role).toBe(false);
      }
    },
    'profileDigestWriteOf: write at build agreement, hold under skew or an unmeasured inventory, clear a standing field for a role with no surface': () => {
      const D = 'a'.repeat(64); const E = 'b'.repeat(64);
      expect(m.profileDigestWriteOf(D, undefined, 'agreed')).toStrictEqual({ act: 'write', value: D });
      expect(m.profileDigestWriteOf(D, E, 'agreed')).toStrictEqual({ act: 'write', value: D });
      expect(m.profileDigestWriteOf(D, D, 'agreed')).toStrictEqual({ act: 'none' });
      for (const b of ['skewed', 'unknown'] as const) {
        expect(m.profileDigestWriteOf(D, E, b), b).toStrictEqual({ act: 'hold' });
        expect(m.profileDigestWriteOf(D, undefined, b), b).toStrictEqual({ act: 'hold' });
        expect(m.profileDigestWriteOf(D, D, b), b).toStrictEqual({ act: 'none' });
      }
      for (const b of ['agreed', 'skewed', 'unknown'] as const) {
        expect(m.profileDigestWriteOf(undefined, D, b), b).toStrictEqual({ act: 'clear' });
        expect(m.profileDigestWriteOf(undefined, undefined, b), b).toStrictEqual({ act: 'none' });
      }
    },
    'the Settings row: a lost row is off (H14), a failed read or an unknown word is null': () => {
      expect(m.plainAutoMemoryOf({ kind: 'absent' })).toBe('off');
      expect(m.plainAutoMemoryOf({ kind: 'row', choice: 'on' })).toBe('on');
      expect(m.plainAutoMemoryOf({ kind: 'row', choice: 'off' })).toBe('off');
      for (const choice of ['ON', 'yes', '', null, 1]) expect(m.plainAutoMemoryOf({ kind: 'row', choice }), String(choice)).toBeNull();
      expect(m.plainAutoMemoryOf({ kind: 'unreadable', detail: 'x' })).toBeNull();
    },
  };
}

/** `profileFor`'s mutants: the plan's three (ignore the memory value; give `plain` the long-lived profile; answer the
 *  other member for an undecided reading) and one more on `continuityLive`. */
const PROFILE_FOR_SET: MutantSet<ProfileForModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/profileFor.ts'),
  mutants: [
    { id: 'P1', old: "const automem = row.autoMemory === 'switch' ? plainAutoMemory : 'off';", new: "const automem = row.autoMemory === 'switch' ? 'off' : 'off';" },
    { id: 'P2', old: "const row = FLEET_ROLES[profile].launchProfile;", new: "const row = FLEET_ROLES[profile === 'plain' ? 'coordinator' : profile].launchProfile;" },
    { id: 'P3', old: "  'coordinator-or-plain': 'plain',\n};", new: "  'coordinator-or-plain': 'coordinator',\n};" },
    { id: 'P4', old: 'const t = continuityLive ? compactThresholdFor(row, windowTokens) : null;', new: 'const t = compactThresholdFor(row, windowTokens);' },
    { id: 'P5', old: "  'worker-or-reviewer': 'worker',", new: "  'worker-or-reviewer': 'reviewer'," },
    // W1 sandbox Task 2: drop `profiledigest`.
    { id: 'P6', old: 'return row.surface === null ? base : { ...base, profiledigest: launchDigestOf(profile) };', new: 'return base;' },
  ],
  suite: profileForCases,
};

/** `profileDigestWriteOf`'s mutants (W1 sandbox Task 2): write under skew, and never clear. */
const PROFILE_DIGEST_WRITE_SET: MutantSet<ProfileForModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/profileFor.ts'),
  mutants: [
    { id: 'W1', old: "return builds === 'agreed' ? { act: 'write', value: target } : { act: 'hold' };", new: "return { act: 'write', value: target };" },
    { id: 'W2', old: "if (target === undefined) return standing !== undefined ? { act: 'clear' } : { act: 'none' };", new: "if (target === undefined) return { act: 'none' };" },
    { id: 'W3', old: "if (standing === target) return { act: 'none' };", new: '' },
  ],
  suite: profileForCases,
};

/** `plainAutoMemoryOf`'s mutants: a lost row read as on, a failed read read as the default, an unknown word let through. */
const PLAIN_AUTO_MEMORY_SET: MutantSet<ProfileForModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/profileFor.ts'),
  mutants: [
    { id: 'M1', old: "if (r.kind === 'absent') return PLAIN_AUTO_MEMORY_DEFAULT;", new: "if (r.kind === 'absent') return 'on';" },
    { id: 'M2', old: "if (r.kind === 'unreadable') return null;", new: "if (r.kind === 'unreadable') return PLAIN_AUTO_MEMORY_DEFAULT;" },
    { id: 'M3', old: 'return isPlainAutoMemoryChoice(r.choice) ? r.choice : null;', new: 'return r.choice as PlainAutoMemoryChoice;' },
  ],
  suite: profileForCases,
};

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const LAUNCH_PROFILE_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/continuity/launchProfile.ts#compactThresholdFor': COMPACT_THRESHOLD_SET as MutantSet<never>,
  'server/src/continuity/profileFor.ts#profileFor': PROFILE_FOR_SET as MutantSet<never>,
  'server/src/continuity/profileFor.ts#plainAutoMemoryOf': PLAIN_AUTO_MEMORY_SET as MutantSet<never>,
  'server/src/continuity/profileFor.ts#profileDigestWriteOf': PROFILE_DIGEST_WRITE_SET as MutantSet<never>,
  'server/src/continuity/launchProfile.ts#launchRowOf': LAUNCH_ROW_SET as MutantSet<never>,
};
