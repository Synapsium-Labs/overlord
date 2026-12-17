// The row ccd reads for a role's launch, composed from the role table (Overlord W1 sandbox, Task 2; spec §3.6 H1, index
// question 12). Ring L0, context C3 (Session Conversation): pure, it imports only its `./` siblings (`fleetRoles.ts`, the
// role table, and `hook-events.ts`, the hook's events) and nothing from `node:*`.
//
// It moved here from `server/src/continuity/launchProfile.ts` in own lists W1a (spec
// `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md` §4.2), unchanged, so the test box's agent,
// whose tsconfig takes only `agent/src` and `shared/`, can compose the same row at its own release. The server file keeps
// re-exporting everything here, so its callers are unchanged. `launchDigestOf` stays there, because a sha256 needs
// `node:crypto`: it hashes `launchRowTextOf`, the one text both sides hash, so another host repeats only the hash call and
// never the digest rule. `server/test/launch-row-characterization.test.ts` pins every role's digest as measured before the
// move.
//
// `launchRowOf` is the ONE projection of a role's launch profile into the row ccd reads from `ccd/lib/launch-profiles.json`:
// the JSON file's test, the digest, the route field `profiledigest` and the sandbox check all call it (Review Focus 4). A row
// with no surface keeps W1a's five keys and `longLived`; a surfaced row adds `flags`, `surfaceSettings`, `stagedSkills`,
// `memory` and `remoteControl`, which ccd renders whole or not at all while the route carries `profiledigest`.
// `longLived` is `FLEET_ROLES`'s column of that name, the one definition ccd reads it from (Overlord W1 ccd arms, Task 4,
// slug long-lived-is-projected): `_role_long_lived` asks it for the hold-down and the `/model` skip, and no role-name list
// in ccd restates it. Adding it changed every row's digest, the same on both sides.
import { FLEET_ROLES, type FleetRole } from './fleetRoles.js';
import { HOOK_EVENTS } from './hook-events.js';

/** ccrc's own hook command, as `ccd/install-session-hooks.sh` registers it (`HOOK_CMD`). Pinned setting sources drop the
 *  account's settings, so the surfaced profile registers the hook itself (proposal 4); `launch-surface-installer.test.ts`
 *  holds the two equal by running the installer. */
export const LAUNCH_HOOK_COMMAND = 'bash "$HOME/.cc-sessions/session-hook.sh"';
/** The installer's `HOOK_TIMEOUT_S`, on every event but `SessionEnd`. */
export const LAUNCH_HOOK_TIMEOUT_S = 600;
/** ccrc's status line, as the installer registers it (`STATUSLINE_CMD`), so the context sidecar keeps its writer (slug
 *  `statusline-registered-by-the-profile`). */
export const LAUNCH_STATUSLINE_COMMAND = 'bash "$HOME/.claude/statusline-command.sh"';

/** A JSON value with every object's keys sorted, recursively: `JSON.stringify` of it is `jq -cS`'s spelling of the same
 *  value for the strings and numbers the row holds (printable ASCII, integers; the JSON file's test holds both). */
function sortedJson(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortedJson);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortedJson((v as Record<string, unknown>)[k])]));
}

/** ccrc's hook on every event the hook handles, with the installer's timeout and matcher rules, and its status line. */
function surfaceHooks(): Record<string, unknown> {
  return Object.fromEntries(HOOK_EVENTS.map((ev) => {
    const hook = { type: 'command', command: LAUNCH_HOOK_COMMAND, ...(ev === 'SessionEnd' ? {} : { timeout: LAUNCH_HOOK_TIMEOUT_S }) };
    return [ev, [ev === 'PreToolUse' ? { matcher: '*', hooks: [hook] } : { hooks: [hook] }]];
  }));
}

/** The row ccd reads for `role`, keys sorted. `compactText` is the role's `compactInstructions` column, read here directly:
 *  `server/src/continuity/compaction.ts#compactInstructionsFor` answers the same read for its own callers, and an L0 file
 *  may not import it. */
export function launchRowOf(role: FleetRole): Record<string, unknown> {
  const p = FLEET_ROLES[role].launchProfile;
  const base = { env: p.env, settings: p.settings, autoMemory: p.autoMemory, compactionSettings: p.compaction?.settings ?? {},
    compactText: FLEET_ROLES[role].compactInstructions, longLived: FLEET_ROLES[role].longLived };
  const s = p.surface;
  if (s === null) return sortedJson(base) as Record<string, unknown>;
  return sortedJson({
    ...base,
    // A surface with no reader types (the research body's, W2r PR 2) renders no `--agents` flag at all, never `--agents {}`.
    flags: ['--setting-sources', s.settingSources.join(','), '--tools', s.tools.join(','), '--strict-mcp-config',
      ...(Object.keys(s.readerTypes).length > 0 ? ['--agents', JSON.stringify(sortedJson(s.readerTypes))] : [])],
    surfaceSettings: { permissions: { deny: s.deny }, hooks: surfaceHooks(),
      statusLine: { type: 'command', command: LAUNCH_STATUSLINE_COMMAND },
      // #4932: the instruction files above the workspace the start must not load; no key for an empty list, so that row's digest stays.
      ...(s.instructionExcludes.length > 0 ? { claudeMdExcludes: s.instructionExcludes } : {}),
      // D-9864: a built-in plugin kept off (its id false) and its tool server denied; no keys for an empty table.
      ...(Object.keys(s.pluginsOff).length > 0 ? {
        enabledPlugins: Object.fromEntries(Object.keys(s.pluginsOff).map((id) => [id, false])),
        deniedMcpServers: [...new Set(Object.values(s.pluginsOff))].map((serverName) => ({ serverName })) } : {}) },
    stagedSkills: s.stagedSkills,
    memory: s.memory,
    remoteControl: 'off',
    // With no reader types the row has no `--agents` to name its door through, so it names its tool server itself, which the
    // session hook's surface arm reads (W2r PR 2: Task 14's rig run found every call of such a row's session refused).
    ...(Object.keys(s.readerTypes).length > 0 ? {} : { toolServer: s.toolServer }),
  }) as Record<string, unknown>;
}

/** The exact text a role's digest hashes: the bytes `jq -cS ".[\"$role\"]"` prints for its row, the trailing newline
 *  included. `server/src/continuity/launchProfile.ts#launchDigestOf` is its sha256; a host that holds this file hashes the
 *  same text, so the digest rule is written once, here. */
export function launchRowTextOf(role: FleetRole): string {
  return `${JSON.stringify(launchRowOf(role))}\n`;
}
