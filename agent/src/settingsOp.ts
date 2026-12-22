import { spawn } from 'node:child_process';
import { constants as osConstants } from 'node:os';
import { updateLauncherPath } from '../../shared/agent-protocol.js';
import { boundedStdinSpawn } from '../../shared/spawn.mjs';
import {
  SETTINGS_WRITE_KILL_GRACE_MS, SETTINGS_WRITE_OP_DRAIN_MS, SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES, SETTINGS_WRITE_SPAWN_TIMEOUT_MS,
  buildSettingsWriteArgv, type SettingsWriteOpOutcome,
} from '../../shared/settings-write.js';
import type { TokenSyncEnv } from './tokensync.js';

/**
 * The `settings-write` op's spawn port (settings plan 2026-12-13, wave S6, Task 1). The SEVENTH wire-triggered spawn
 * outside the exec whitelist, `./modelsop.ts`'s shape through the shared bounded body (`shared/spawn.mjs#boundedStdinSpawn`)
 * with NO stdin, the stdin empty and then EOF:
 *  - argv is `settings --json` or `settings set <KEY> <VALUE>|--unset --expect <old> --from console`, built ONLY by
 *    `buildSettingsWriteArgv` (`shared/settings-write.ts`), after the absolute launcher `updateLauncherPath(home)`;
 *  - the environment is the explicit `{HOME, PATH, LANG}` the factory is given, never `process.env`. It is the models
 *    op's own three names (`modelsEnv`, reused so the environment rule is spelled once), PATH led by this node's directory;
 *  - stdout is kept up to 256 KiB; one byte more kills the group and answers `too-large`. stderr is drained and dropped;
 *  - the bound is 40 s, then SIGTERM to the child's group and SIGKILL 5 s later, never cancelled once the TERM went.
 * The agent never parses the verb's stdout: the server reads it. Production is the port the agent builds from
 * `makeSettingsWriteSpawn(modelsEnv(home))`; tests inject a recorder. The server's local arm runs this module's
 * `runSettingsWriteOp` on its own box.
 */
export interface SettingsWriteSpawnBounds { timeoutMs: number; killGraceMs: number; maxOutputBytes: number }

/** The one call's bounds: the three constants of the protocol, frozen. */
export const SETTINGS_WRITE_SPAWN_BOUNDS: Readonly<SettingsWriteSpawnBounds> = Object.freeze({
  timeoutMs: SETTINGS_WRITE_SPAWN_TIMEOUT_MS, killGraceMs: SETTINGS_WRITE_KILL_GRACE_MS, maxOutputBytes: SETTINGS_WRITE_OP_OUTPUT_MAX_BYTES,
});

/** Every outcome but `refused` (the builder answers it before any spawn) and `busy` (the agent's gate answers it). */
export type SettingsWriteSpawnOutcome = Exclude<SettingsWriteOpOutcome, { kind: 'refused' } | { kind: 'busy' }>;

export type SettingsWriteOpSpawn = (file: string, argv: readonly string[], bounds: SettingsWriteSpawnBounds) => Promise<SettingsWriteSpawnOutcome>;

/** The bounded verb. Answers once: when the child has closed, or at ONE drain deadline after the SIGKILL. */
export function makeSettingsWriteSpawn(env: TokenSyncEnv): SettingsWriteOpSpawn {
  // Copied name by name, so a caller's object with more fields still hands the child exactly three.
  const childEnv: NodeJS.ProcessEnv = { HOME: env.HOME, PATH: env.PATH, LANG: env.LANG };
  return (file, argv, bounds) => boundedStdinSpawn({ spawn, signals: osConstants.signals }, file, argv, null, {
    env: childEnv, timeoutMs: bounds.timeoutMs, killGraceMs: bounds.killGraceMs, maxOutputBytes: bounds.maxOutputBytes,
    drainMs: SETTINGS_WRITE_OP_DRAIN_MS,
  });
}

/** The one body both the agent's case and the server's local arm run: buildSettingsWriteArgv AGAIN (a refusal answers
 *  `refused`, nothing spawned), updateLauncherPath(home) (a throw answers `not-started`), then the port. A port that
 *  rejects is passed through, so the agent's gate is freed by its `finally` and the local arm's `catch` answers
 *  `not-started`. */
export async function runSettingsWriteOp(spawnSettings: SettingsWriteOpSpawn, home: string, sub: unknown,
  fields: { key?: unknown; value?: unknown; unset?: unknown; expect?: unknown },
  bounds: SettingsWriteSpawnBounds = SETTINGS_WRITE_SPAWN_BOUNDS): Promise<Exclude<SettingsWriteOpOutcome, { kind: 'busy' }>> {
  const built = buildSettingsWriteArgv(sub, fields);
  if (!built.ok) return { kind: 'refused', why: built.why };
  let file: string;
  try { file = updateLauncherPath(home); } catch { return { kind: 'not-started' }; }
  return spawnSettings(file, built.argv, bounds);
}
