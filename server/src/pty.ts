import { spawn, type IPty } from 'node-pty';
import { tmuxCommand, tmuxTarget } from '../../shared/tmux-target.js';
import { hostTmuxSocket } from './exec.js';

/**
 * Subset of node-pty's IPty the WS drawer bridge uses. Typing the injected
 * `spawnPty` dep against this lets tests stub the pty without pulling in the
 * native module; the real `attachPty` returns a full IPty, which satisfies it.
 */
export interface PtyLike {
  onData(listener: (data: string) => void): { dispose(): void };
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  /** Optional: the drawer bridge closes its socket when the pty exits (D-6368). node-pty's `IPty.onExit` is an event
   *  taking a listener, so it satisfies this as is; `RemotePty` implements it. A stub without it still bridges. */
  onExit?(listener: () => void): { dispose(): void };
}

export type SpawnPty = (id: string, cols: number, rows: number) => PtyLike;

/** The server's ONE pty spawner (Kit wave 23: the spawner census holds `server/src` at its ceiling, so the twg sign-in uses
 *  this rather than a second `node-pty` call): a file and its argv, no shell, the environment the caller built. `node-pty`
 *  adds `PWD` and `TERM` to that environment itself; a caller that needs an exact environment for its program runs it through
 *  the system's `env` program with `-i` (`kit/twgPolicy.ts#twgExecOf`). The child leads its own session and process group. */
export function ptySpawn(file: string, args: readonly string[], opts: {
  name: string; cols: number; rows: number; env: NodeJS.ProcessEnv | Readonly<Record<string, string>>;
}): IPty {
  return spawn(file, [...args], { name: opts.name, cols: opts.cols, rows: opts.rows, env: opts.env as NodeJS.ProcessEnv });
}

/** Attach a real pty to the session's tmux window for the terminal drawer.
 *  EXACTLY that session (D-3525): a bare `cc-<id>` is a tmux prefix search, and
 *  with `cc-<id>` gone it attached the drawer to a live `cc-<id>-…` sibling. */
export function attachPty(id: string, cols: number, rows: number): IPty {
  const t = tmuxCommand(hostTmuxSocket(), ['attach', '-t', tmuxTarget(id)]);   // D-8270: on the fleet's socket
  return ptySpawn(t.file, t.args, { name: 'xterm-256color', cols, rows, env: process.env });
}
